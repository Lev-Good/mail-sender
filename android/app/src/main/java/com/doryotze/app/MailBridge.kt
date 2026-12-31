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
