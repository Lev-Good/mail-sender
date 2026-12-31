package com.doryotze.app

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/** Host actions the bridge needs from the Activity (file pickers, share sheet, UI wake-up). */
interface HostUi {
    /** Opens the system "Save as" dialog; returns the picked URI string, or null when cancelled. */
    fun pickSaveFile(suggestedName: String, mime: String, onPicked: (String?) -> Unit)
    /** Opens the system document picker; returns the picked URI string, or null when cancelled. */
    fun pickOpenFile(mime: String, onPicked: (String?) -> Unit)
    fun openExternal(url: String)
    fun shareText(subject: String, text: String)
    fun toast(message: String)
    /** The web layer may be frozen while backgrounded; nudge it to drain pending promises. */
    fun wakeWeb()
    /** Requests READ_CONTACTS runtime permission and invokes callback with granted status. */
    fun requestContactsPermission(onResult: (Boolean) -> Unit)
    /** Launches the Android package installer for a downloaded APK file. */
    fun installApk(apkFile: java.io.File)
}

/**
 * window.AndroidMailBridge.postMessage(json) — called from JavaScript.
 * Replies are delivered as CustomEvent('mailsender-message') with a JSON string as detail, on the main thread.
 */
class MailBridge(
    private val context: Context,
    private val engine: MailEngine,
    private val host: HostUi,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "doryotze-bridge").apply { isDaemon = true } }
    @Volatile private var webView: WebView? = null
    private var webReady = false
    private val queuedReplies = ArrayList<String>()

    fun attachWebView(wv: WebView) { webView = wv }

    /** Called from onPageFinished: the document and its bridge listener exist. */
    fun markPageReady() {
        val pending = synchronized(this) { webReady = true; queuedReplies.toList().also { queuedReplies.clear() } }
        for (r in pending) deliverNow(r)
    }
    fun markPageGone() { synchronized(this) { webReady = false } }

    @JavascriptInterface
    fun postMessage(raw: String?) {
        if (raw.isNullOrBlank()) return
        val req = try { JSONObject(raw) } catch (_: Exception) { return }
        val id = req.optString("id")
        val method = req.optString("method")
        val params = req.optJSONObject("params") ?: JSONObject()
        if (id.isEmpty()) return
        worker.execute { process(id, method, params) }
    }

    private fun process(id: String, method: String, params: JSONObject) {
        try {
            when (method) {
                "shell.openExternal" -> {
                    val url = params.optString("url").trim()
                    if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(url))
                        throw IllegalStateException("אפשר לפתוח רק קישורי אינטרנט מאובטחים.")
                    mainHandler.post { host.openExternal(url) }
                    replyOk(id, JSONObject().put("ok", true))
                }
                "app.openDataFolder" -> {
                    mainHandler.post { host.toast("הנתונים של דואר יוצא נשמרים באחסון הפרטי של האפליקציה.") }
                    replyOk(id, JSONObject().put("ok", true))
                }
                "contacts.importFromDevice" -> {
                    mainHandler.post {
                        host.requestContactsPermission { granted ->
                            worker.execute {
                                if (!granted) {
                                    replyError(id, "לא ניתנה הרשאה לגשת לאנשי הקשר של המכשיר.")
                                    return@execute
                                }
                                try {
                                    val res = importDeviceContacts()
                                    replyOk(id, res)
                                } catch (e: Exception) {
                                    replyError(id, "לא ניתן לקרוא את אנשי הקשר מהמכשיר: " + (e.message ?: e.javaClass.simpleName))
                                }
                            }
                        }
                    }
                }
                "app.checkUpdate" -> {
                    try {
                        replyOk(id, checkAppUpdate())
                    } catch (e: Exception) {
                        replyError(id, "בדיקת העדכון נכשלה: " + (e.message ?: e.javaClass.simpleName))
                    }
                }
                "app.installUpdate" -> {
                    val url = params.optString("url").trim()
                    if (!url.startsWith("https://")) {
                        replyError(id, "קישור עדכון לא תקין.")
                        return
                    }
                    try {
                        val file = downloadUpdateApk(url)
                        mainHandler.post { host.installApk(file) }
                        replyOk(id, JSONObject().put("ok", true))
                    } catch (e: Exception) {
                        replyError(id, "הורדת העדכון נכשלה: " + (e.message ?: e.javaClass.simpleName))
                    }
                }
                "file.exportText" -> {
                    val ext = Regex("[^a-zA-Z0-9]").replace(params.optString("filterExt", "txt").ifBlank { "txt" }, "").ifBlank { "txt" }
                    var name = params.optString("suggestedName").trim().take(120).ifBlank { "export.$ext" }
                    if (!name.contains('.')) name += ".$ext"
                    val content = params.optString("content", "")
                    mainHandler.post {
                        host.pickSaveFile(name, mimeFor(ext)) { uri ->
                            worker.execute {
                                if (uri == null) replyOk(id, JSONObject().put("saved", false))
                                else try {
                                    writeUri(uri, content.toByteArray(Charsets.UTF_8))
                                    replyOk(id, JSONObject().put("saved", true).put("path", displayName(uri)))
                                } catch (e: Exception) { replyError(id, "לא ניתן לשמור את הקובץ: " + (e.message ?: e.javaClass.simpleName)) }
                            }
                        }
                    }
                }
                "file.importText" -> {
                    val ext = Regex("[^a-zA-Z0-9]").replace(params.optString("filterExt", "txt").ifBlank { "txt" }, "").ifBlank { "txt" }
                    mainHandler.post {
                        host.pickOpenFile(mimeFor(ext)) { uri ->
                            worker.execute {
                                if (uri == null) replyOk(id, JSONObject().put("opened", false).put("content", JSONObject.NULL).put("fileName", JSONObject.NULL))
                                else try {
                                    val text = String(readUri(uri) ?: ByteArray(0), Charsets.UTF_8)
                                    replyOk(id, JSONObject().put("opened", true).put("content", text).put("fileName", displayName(uri)))
                                } catch (e: Exception) { replyError(id, "לא ניתן לקרוא את הקובץ שנבחר.") }
                            }
                        }
                    }
                }
                "backup.export" -> {
                    val backup = engine.buildBackup().toString().toByteArray(Charsets.UTF_8)
                    val name = "mail-sender-backup-" + SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(Date()) + ".json"
                    mainHandler.post {
                        host.pickSaveFile(name, "application/json") { uri ->
                            worker.execute {
                                if (uri == null) replyOk(id, JSONObject().put("saved", false))
                                else try {
                                    writeUri(uri, backup)
                                    replyOk(id, JSONObject().put("saved", true).put("path", displayName(uri)))
                                } catch (e: Exception) { replyError(id, "לא ניתן לשמור את הגיבוי.") }
                            }
                        }
                    }
                }
                "backup.import" -> {
                    mainHandler.post {
                        host.pickOpenFile("application/json") { uri ->
                            worker.execute {
                                if (uri == null) { replyOk(id, JSONObject().put("imported", false)); return@execute }
                                try {
                                    val res = engine.restoreBackup(String(readUri(uri) ?: ByteArray(0), Charsets.UTF_8))
                                    scheduleAll()
                                    replyOk(id, res)
                                } catch (e: Exception) { replyError(id, errorText(e)) }
                            }
                        }
                    }
                }
                else -> {
                    // Slow calls (email.send, scheduled.sendNow, account.test) run here, off the UI thread,
                    // so the web layer can keep showing its "שולח…" state until the reply arrives.
                    val result = engine.handle(method, params)
                    replyOk(id, result)
                    if (method.startsWith("email.") || method.startsWith("scheduled.") || method.startsWith("maintenance.")) scheduleAll()
                }
            }
        } catch (e: Exception) {
            replyError(id, errorText(e))
        }
    }

    private fun scheduleAll() { Scheduler.scheduleAll(context) }

    private fun mimeFor(ext: String): String = when (ext.lowercase(Locale.US)) {
        "csv" -> "text/csv"
        "json" -> "application/json"
        else -> "text/plain"
    }

    private fun errorText(e: Throwable): String {
        val m = e.message
        if (e is IllegalStateException && !m.isNullOrBlank()) return m
        if (!m.isNullOrBlank() && m.any { it in '\u0590'..'\u05FF' }) return m
        Log.w("DorYotze", "bridge error", e)
        return "אירעה שגיאה לא ידועה. נסה שוב."
    }

    // ---------- Device contacts & in-app updates ----------

    private fun importDeviceContacts(): JSONObject {
        val resolver = context.contentResolver
        val existingEmails = HashSet<String>()
        val state = engine.handle("app.getState", JSONObject()) as? JSONObject
        val existingArr = state?.optJSONArray("contacts")
        if (existingArr != null) {
            for (i in 0 until existingArr.length()) {
                val e = existingArr.optJSONObject(i)?.optString("email")?.trim()?.lowercase(Locale.US) ?: ""
                if (e.isNotEmpty()) existingEmails.add(e)
            }
        }
        val projection = arrayOf(
            android.provider.ContactsContract.CommonDataKinds.Email.DISPLAY_NAME_PRIMARY,
            android.provider.ContactsContract.CommonDataKinds.Email.ADDRESS,
        )
        var added = 0
        var skipped = 0
        resolver.query(
            android.provider.ContactsContract.CommonDataKinds.Email.CONTENT_URI,
            projection,
            null,
            null,
            null,
        )?.use { c ->
            val nameIdx = c.getColumnIndex(android.provider.ContactsContract.CommonDataKinds.Email.DISPLAY_NAME_PRIMARY)
            val emailIdx = c.getColumnIndex(android.provider.ContactsContract.CommonDataKinds.Email.ADDRESS)
            while (c.moveToNext()) {
                val email = if (emailIdx >= 0) c.getString(emailIdx)?.trim().orEmpty() else ""
                if (email.isEmpty() || !email.contains("@")) { skipped++; continue }
                val key = email.lowercase(Locale.US)
                if (existingEmails.contains(key)) { skipped++; continue }
                existingEmails.add(key)
                val name = (if (nameIdx >= 0) c.getString(nameIdx)?.trim().orEmpty() else "").ifEmpty { email.substringBefore("@") }
                engine.handle(
                    "contacts.save",
                    JSONObject().put("name", name).put("email", email),
                )
                added++
            }
        }
        return JSONObject().put("added", added).put("skipped", skipped).put("total", added + skipped)
    }

    private fun checkAppUpdate(): JSONObject {
        val current = BuildConfig.VERSION_NAME
        val url = java.net.URL("https://api.github.com/repos/Lev-Good/mail-sender/releases/latest")
        val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 12000
            readTimeout = 12000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "DorYotze-Android/$current")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) throw IllegalStateException("שגיאת שרת ($code)")
            val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            val json = JSONObject(body)
            val tag = json.optString("tag_name").removePrefix("v").trim()
            val assets = json.optJSONArray("assets")
            var apkUrl = ""
            var apkName = ""
            if (assets != null) {
                for (i in 0 until assets.length()) {
                    val a = assets.optJSONObject(i) ?: continue
                    val n = a.optString("name")
                    if (n.endsWith(".apk", ignoreCase = true) && !n.contains("debug", ignoreCase = true)) {
                        apkUrl = a.optString("browser_download_url")
                        apkName = n
                        break
                    }
                }
            }
            val hasUpdate = apkUrl.isNotEmpty() && compareVersions(tag, current) > 0
            return JSONObject()
                .put("currentVersion", current)
                .put("latestVersion", tag.ifEmpty { current })
                .put("hasUpdate", hasUpdate)
                .put("apkUrl", apkUrl)
                .put("apkName", apkName)
                .put("notes", json.optString("body").take(500))
        } finally {
            conn.disconnect()
        }
    }

    private fun compareVersions(a: String, b: String): Int {
        val pa = a.split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
        val max = maxOf(pa.size, pb.size)
        for (i in 0 until max) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }

    private fun downloadUpdateApk(apkUrl: String): java.io.File {
        val dir = java.io.File(context.cacheDir, "updates").apply { mkdirs() }
        val out = java.io.File(dir, "DorYotze-update.apk")
        val conn = (java.net.URL(apkUrl).openConnection() as java.net.HttpURLConnection).apply {
            instanceFollowRedirects = true
            connectTimeout = 15000
            readTimeout = 30000
            setRequestProperty("User-Agent", "DorYotze-Android/${BuildConfig.VERSION_NAME}")
        }
        try {
            if (conn.responseCode !in 200..299) throw IllegalStateException("שגיאת הורדה (${conn.responseCode})")
            conn.inputStream.use { input -> out.outputStream().use { input.copyTo(it) } }
        } finally {
            conn.disconnect()
        }
        return out
    }

    // ---------- SAF helpers ----------

    private fun writeUri(uri: String, bytes: ByteArray) {
        val u = android.net.Uri.parse(uri)
        val out = context.contentResolver.openOutputStream(u, "wt") ?: throw java.io.IOException("cannot open output")
        out.use { it.write(bytes); it.flush() }
    }

    private fun readUri(uri: String): ByteArray? {
        val u = android.net.Uri.parse(uri)
        return context.contentResolver.openInputStream(u)?.use { it.readBytes() }
    }

    private fun displayName(uri: String): String {
        val u = android.net.Uri.parse(uri)
        return uri.substringAfterLast('/').ifBlank { "export" }
    }

    // ---------- Replies ----------

    private fun replyOk(id: String, result: Any?) {
        val o = JSONObject()
        o.put("id", id); o.put("ok", true); o.put("result", result ?: JSONObject.NULL)
        deliver(o.toString())
    }

    private fun replyError(id: String, message: String) {
        val o = JSONObject()
        o.put("id", id); o.put("ok", false); o.put("error", message)
        deliver(o.toString())
    }

    private fun deliver(replyJson: String) {
        val queued = synchronized(this) {
            if (!webReady) { queuedReplies.add(replyJson); true } else false
        }
        if (!queued) deliverNow(replyJson)
    }

    private fun deliverNow(replyJson: String) {
        mainHandler.post {
            val wv = webView ?: return@post
            val js = "window.dispatchEvent(new CustomEvent('mailsender-message',{detail:" + JSONObject.quote(replyJson) + "}));"
            try { wv.evaluateJavascript(js, null) } catch (e: Exception) { Log.w("DorYotze", "evaluateJavascript failed", e) }
        }
    }
}
