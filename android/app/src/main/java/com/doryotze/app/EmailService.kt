package com.doryotze.app

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import jakarta.activation.DataHandler
import jakarta.mail.AuthenticationFailedException
import jakarta.mail.Message
import jakarta.mail.MessagingException
import jakarta.mail.Session
import jakarta.mail.Transport
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeBodyPart
import jakarta.mail.internet.MimeMessage
import jakarta.mail.internet.MimeMultipart
import jakarta.mail.internet.MimeUtility
import jakarta.mail.util.ByteArrayDataSource
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.Properties
import java.util.UUID

class SmtpEndpoint(val host: String, val port: Int, val ssl: Boolean, val isTestMode: Boolean)

class BuiltEmail(
    val message: MimeMessage,
    val renderedFragment: String,
    val fullHtml: String,
    val estimatedSize: Long,
    val envelopeFrom: String,
    val envelopeRecipients: Array<String>,
    val messageId: String,
)

class SendReceipt(val messageId: String, val renderedFragment: String, val estimatedSize: Long)

object EmailService {
    /** Same limits and wording as the Windows version (src/MailSender.Desktop/EmailService.cs). */
    const val MAX_ATTACHMENT_BYTES: Long = 25L * 1024 * 1024

    /** Fixed text that is appended to every outgoing email. */
    const val SERVICE_FOOTER_TEXT = "נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים"

    val EMAIL_REGEX = Regex("^[^\\s@<>()\\[\\],;:\"\\\\]+@[^\\s@<>()\\[\\],;:\"\\\\]+\\.[^\\s@<>()\\[\\],;:\"\\\\]{2,}$", RegexOption.IGNORE_CASE)

    fun isValidEmail(email: String?): Boolean {
        val e = email?.trim() ?: return false
        if (e.isEmpty() || e.length > 254 || !EMAIL_REGEX.matches(e)) return false
        return try { InternetAddress(e, true).address.equals(e, ignoreCase = true) } catch (_: Exception) { false }
    }

    fun cleanAppPassword(password: String?): String = Regex("\\s+").replace(password ?: "", "")

    /**
     * Endpoint resolution, same env hooks as Windows. Debug builds can point the app at a local
     * test SMTP server (MAILSENDER_SMTP_HOST / MAILSENDER_SMTP_PORT / MAILSENDER_SMTP_SECURITY);
     * release builds always use Gmail.
     */
    fun endpoint(): SmtpEndpoint {
        // Unit tests (JVM) set the switch explicitly because Android's BuildConfig is not available there.
        if (smtpOverride != null) return smtpOverride!!
        if (BuildConfig.DEBUG) {
            val host = System.getenv("MAILSENDER_SMTP_HOST")
            if (!host.isNullOrBlank()) {
                val port = System.getenv("MAILSENDER_SMTP_PORT")?.toIntOrNull() ?: 2525
                val sec = (System.getenv("MAILSENDER_SMTP_SECURITY") ?: "none").lowercase(Locale.US)
                return SmtpEndpoint(host.trim(), port, sec == "ssl", true)
            }
        }
        return SmtpEndpoint("smtp.gmail.com", 465, true, false)
    }

    /** Test-only override of the SMTP endpoint (set from JVM unit tests). */
    @Volatile var smtpOverride: SmtpEndpoint? = null

    fun isTestMode(): Boolean = endpoint().isTestMode

    fun htmlEncode(s: String?): String = (s ?: "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

    fun mailboxAddress(name: String?, email: String): InternetAddress {
        val e = (email ?: "").trim()
        if (!isValidEmail(e)) throw IllegalStateException("כתובת המייל \"" + e + "\" אינה תקינה.")
        val n = (name ?: "").trim()
        val a = InternetAddress(e, n, "UTF-8")
        if (n.isEmpty()) a.personal = null
        return a
    }

    fun recipients(o: JSONObject, key: String): List<JSONObject> {
        val a = o.optJSONArray(key) ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { out.add(it) }
        return out
    }

    fun build(settings: JSONObject, m: JSONObject, store: DataStore): BuiltEmail {
        val email = settings.string("email").trim()
        if (!isValidEmail(email)) throw IllegalStateException("כתובת השולח אינה מוגדרת או אינה תקינה. עדכן את החשבון בהגדרות.")
        val displayName = settings.string("displayName").trim()

        val props = Properties()
        props["mail.smtp.host"] = "smtp.gmail.com"
        props["mail.smtp.port"] = "465"
        props["mail.smtp.auth"] = "false"
        props["mail.smtp.timeout"] = "30000"
        props["mail.smtp.connectiontimeout"] = "30000"
        props["mail.mime.allowutf8"] = "true"
        val session = Session.getInstance(props)
        val message = MimeMessage(session)

        val to = recipients(m, "to").map { mailboxAddress(it.string("name"), it.string("email")) }
        val cc = recipients(m, "cc").map { mailboxAddress(it.string("name"), it.string("email")) }
        val bcc = recipients(m, "bcc").map { mailboxAddress(it.string("name"), it.string("email")) }
        if (to.size + cc.size + bcc.size == 0) throw IllegalStateException("יש להזין לפחות נמען אחד (אל, עותק או עותק מוסתר).")
        val replyTo = settings.string("replyTo").trim()
        if (replyTo.isNotEmpty() && !isValidEmail(replyTo)) throw IllegalStateException("כתובת ה-Reply-To בהגדרות אינה תקינה.")

        message.setFrom(InternetAddress(email, displayName, "UTF-8").also { if (displayName.isEmpty()) it.personal = null })
        if (to.isNotEmpty()) message.setRecipients(Message.RecipientType.TO, to.toTypedArray())
        if (cc.isNotEmpty()) message.setRecipients(Message.RecipientType.CC, cc.toTypedArray())
        if (bcc.isNotEmpty()) message.setRecipients(Message.RecipientType.BCC, bcc.toTypedArray())
        if (replyTo.isNotEmpty()) message.setReplyTo(arrayOf(InternetAddress(replyTo, false)))

        val subject = m.string("subject").trim().ifEmpty { "(ללא נושא)" }
        message.setSubject(subject, "UTF-8")
        message.setSentDate(Date())
        val messageId = "<" + UUID.randomUUID().toString() + "@doryotze.android>"
        // Header names: capital X-Mailer says it was made by the Android app; the Windows app uses "DorYotze for Windows 1.1".
        message.setHeader("X-Mailer", "DorYotze for Android 1.1")
        val importance = m.string("importance").ifEmpty { "normal" }
        when (importance) {
            "high" -> { message.setHeader("X-Priority", "1 (Highest)"); message.setHeader("Importance", "high") }
            "low" -> { message.setHeader("X-Priority", "5 (Lowest)"); message.setHeader("Importance", "low") }
        }

        val body = m.string("bodyHtml").ifBlank { "<p></p>" }
        val signatureHtml = settings.string("signatureHtml")
        val includeSignature = m.optBoolean("includeSignature", true)
        val signature = if (includeSignature && signatureHtml.isNotBlank())
            "<div class=\"ms-signature\" style=\"margin-top:24px;padding-top:14px;border-top:1px solid #dbe2ea\">" + signatureHtml + "</div>" else ""
        // Only escape characters that are special in HTML. Keeping apostrophes literal keeps the footer text
        // identical to the required wording in the raw HTML as well as in the rendered mail.
        val footerHtmlText = SERVICE_FOOTER_TEXT.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        // Fixed footer: added to every email, also when the signature is turned off.
        val footer = "<div class=\"ms-service-footer\" style=\"margin-top:18px;padding-top:10px;border-top:1px solid #dbe2ea;font-size:12px;line-height:1.6;color:#64748b;\">" + footerHtmlText + "</div>"
        val fragment = body + signature + footer

        val font = settings.string("defaultFont").ifBlank { "Arial" }
        val size = settings.int("defaultFontSize", 14).coerceIn(11, 24)
        val fullHtml = "<!DOCTYPE html><html lang=\"he\" dir=\"rtl\"><head><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>" + htmlEncode(subject) + "</title>" +
            "<style>body{margin:0;padding:0;font-family:'" + font + "',Arial,sans-serif;font-size:" + size + "px;line-height:1.65;color:#111827;direction:rtl;text-align:right;}" +
            "p{margin:0 0 12px;}h1{font-size:26px;line-height:1.3;margin:18px 0 10px;}h2{font-size:21px;line-height:1.35;margin:16px 0 8px;}h3{font-size:17px;line-height:1.4;margin:14px 0 6px;}" +
            "blockquote{margin:12px 0;padding:8px 16px;border-right:3px solid #cbd5e1;color:#475569;background:#f8fafc;}" +
            "pre{background:#f1f5f9;padding:12px;border-radius:8px;direction:ltr;text-align:left;overflow:auto;font-family:Consolas,'Courier New',monospace;font-size:13px;}" +
            "code{font-family:Consolas,'Courier New',monospace;}a{color:#1d4ed8;}img{max-width:100%;height:auto;}ul,ol{margin:8px 0 12px;padding-right:24px;}" +
            "hr{border:0;border-top:1px solid #e2e8f0;margin:18px 0;}table{border-collapse:collapse;}td,th{padding:6px 10px;border:1px solid #e2e8f0;}</style></head><body>" +
            fragment + "</body></html>"

        // ----- structure: mixed -> [related -> [html, inline images...], plain text, attachments...] -----
        val root = MimeMultipart("mixed")
        val inlineAtts = ArrayList<Pair<JSONObject, ByteArray>>()
        val regularAtts = ArrayList<Pair<JSONObject, ByteArray>>()
        var attachmentBytes = 0L
        val atts = m.optJSONArray("attachments") ?: JSONArray()
        for (i in 0 until atts.length()) {
            val meta = atts.optJSONObject(i) ?: continue
            val stored = store.tryGetAttachmentMeta(meta.string("id"))
                ?: throw IllegalStateException("הקובץ המצורף \"" + meta.string("name") + "\" חסר בדיסק. הסר אותו וצרף אותו מחדש.")
            if (stored.bool("inline") && stored.string("cid").contains("cid:")) stored.put("cid", stored.string("cid").replace("cid:", ""))
            val bytes = store.readAttachmentBytes(stored.string("id"))
                ?: throw IllegalStateException("הקובץ המצורף \"" + stored.string("name") + "\" חסר בדיסק.")
            attachmentBytes += bytes.size.toLong()
            if (attachmentBytes > MAX_ATTACHMENT_BYTES)
                throw IllegalStateException("סך הקבצים המצורפים גדול מ-25MB, המגבלה של Gmail. הסר קבצים או שלח אותם בקישור.")
            if (stored.bool("inline") && stored.string("cid").isNotBlank()) inlineAtts.add(stored to bytes) else regularAtts.add(stored to bytes)
        }

        val htmlPart = MimeBodyPart()
        htmlPart.setContent(fullHtml, "text/html; charset=UTF-8")
        if (inlineAtts.isNotEmpty()) {
            val related = MimeMultipart("related")
            related.addBodyPart(htmlPart)
            for ((stored, bytes) in inlineAtts) {
                val cid = "<" + stored.string("cid").trim('<', '>') + ">"
                val part = MimeBodyPart()
                val ds = ByteArrayDataSource(bytes, stored.string("mimeType").ifBlank { "application/octet-stream" })
                part.dataHandler = DataHandler(ds)
                part.setFileName(MimeUtility.encodeText(stored.string("name"), "UTF-8", null))
                part.setContentID(cid)
                part.setDisposition(MimeBodyPart.INLINE)
                related.addBodyPart(part)
            }
            val relatedPart = MimeBodyPart()
            relatedPart.setContent(related)
            root.addBodyPart(relatedPart)
        } else {
            root.addBodyPart(htmlPart)
        }
        val plainPart = MimeBodyPart()
        plainPart.setContent(htmlToText(fragment), "text/plain; charset=UTF-8")
        root.addBodyPart(plainPart)
        for ((stored, bytes) in regularAtts) {
            val part = MimeBodyPart()
            val ds = ByteArrayDataSource(bytes, stored.string("mimeType").ifBlank { "application/octet-stream" })
            part.dataHandler = DataHandler(ds)
            part.setFileName(MimeUtility.encodeText(stored.string("name"), "UTF-8", null))
            part.setDisposition(MimeBodyPart.ATTACHMENT)
            root.addBodyPart(part)
        }
        message.setContent(root)
        message.saveChanges()
        message.setHeader("Message-ID", messageId)

        val envelopeRecipients = ArrayList<String>()
        for (r in to + cc + bcc) if (r.address.isNotBlank()) envelopeRecipients.add(r.address)
        val estimated = fullHtml.toByteArray(StandardCharsets.UTF_8).size.toLong() + attachmentBytes
        return BuiltEmail(message, fragment, fullHtml, estimated, email, envelopeRecipients.toTypedArray(), messageId)
    }

    /** Same conversion as EmailService.HtmlToText on Windows. */
    fun htmlToText(html: String): String {
        if (html.isBlank()) return ""
        var s = Regex("<(script|style)[^>]*>[\\s\\S]*?</\\1>", RegexOption.IGNORE_CASE).replace(html, "")
        s = Regex("<br\\s*/?>", RegexOption.IGNORE_CASE).replace(s, "\n")
        s = Regex("</(p|div|h[1-6]|li|tr|blockquote|pre)>", RegexOption.IGNORE_CASE).replace(s, "\n")
        // Keep a line break between adjacent blocks (for example between the body and the signature).
        s = Regex("<(div|p|h[1-6]|li|tr|blockquote|pre)\\b[^>]*>", RegexOption.IGNORE_CASE).replace(s, "\n")
        s = Regex("<li[^>]*>", RegexOption.IGNORE_CASE).replace(s, "• ")
        s = Regex("<[^>]+>").replace(s, "")
        s = decodeEntities(s).replace('\u00a0', ' ')
        s = Regex("[ \\t]+\\n").replace(s, "\n")
        s = Regex("\\n{3,}").replace(s, "\n\n")
        return s.trim()
    }

    private fun decodeEntities(s: String): String {
        val named = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to "\u00a0")
        return Regex("&(#?[a-zA-Z0-9]+);").replace(s) { m ->
            val k = m.groupValues[1]
            val lower = k.lowercase(Locale.US)
            when {
                lower in named -> named[lower]!!
                k.startsWith("#x") || k.startsWith("#X") -> k.substring(2).toIntOrNull(16)?.let { code -> String(Character.toChars(code)) } ?: m.value
                k.startsWith("#") -> k.substring(1).toIntOrNull()?.let { code -> String(Character.toChars(code)) } ?: m.value
                else -> m.value
            }
        }
    }

    /** Maps low-level failures to Hebrew messages the user can act on (mirrors TranslateException). */
    fun translateException(ex: Throwable): String {
        val msg = ex.message ?: ""
        return when {
            ex is AuthenticationFailedException || Regex("535|534|5\\.7\\.(8|9|35|57)|Authentication|Invalid login", RegexOption.IGNORE_CASE).containsMatchIn(msg) ->
                "האימות ל-Gmail נכשל. ודא שהזנת סיסמת אפליקציה בת 16 תווים (לא את סיסמת החשבון), ושהאימות הדו־שלבי פעיל בחשבון Google."
            ex is MessagingException && Regex("Recipient|550|551|553|5\\.1\\.1|No such user", RegexOption.IGNORE_CASE).containsMatchIn(msg) ->
                "שרת Gmail דחה אחד מהנמענים. בדוק שכתובות המייל תקינות ונסה שוב."
            ex is MessagingException && Regex("Message not accepted|554|5\\.7|552|5\\.2\\.1|Message size", RegexOption.IGNORE_CASE).containsMatchIn(msg) ->
                "שרת Gmail דחה את ההודעה. ייתכן שהתוכן או הקבצים המצורפים אינם מקובלים, או שהחשבון מוגבל לשליחה."
            ex is javax.net.ssl.SSLException ->
                "לא ניתן ליצור חיבור מאובטח עם שרת Gmail. בדוק את החיבור לאינטרנט או את תאריך ושעת המכשיר."
            ex is UnknownHostException || ex is SocketTimeoutException || ex is IOException ->
                "לא ניתן להתחבר לשרת Gmail. בדוק את החיבור לאינטרנט ונסה שוב."
            ex is MessagingException && Regex("timed? ?out", RegexOption.IGNORE_CASE).containsMatchIn(msg) ->
                "החיבור לשרת Gmail ארך זמן רב מדי. בדוק את החיבור לאינטרנט ונסה שוב."
            ex is MessagingException && Regex("server hello|handshake|protocol", RegexOption.IGNORE_CASE).containsMatchIn(msg) ->
                "לא ניתן ליצור חיבור מאובטח עם שרת Gmail. בדוק את החיבור לאינטרנט ונסה שוב."
            ex is MessagingException && msg.isNotBlank() -> "שרת המייל דחה את הבקשה: " + msg
            else -> if (msg.isNotBlank()) msg else "אירעה שגיאה בשליחה."
        }
    }

    fun hasNetwork(context: Context?): Boolean {
        if (context == null) return true
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
            val net = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(net) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Exception) { true }
    }

    /**
     * Runs one SMTP session: connects to the endpoint (Gmail over implicit SSL on 465, the local
     * test sink in plain text), logs in with AUTH when the server offers it, then calls [body].
     * jakarta.mail authenticates during connect(host, user, password) with smtp.auth=true.
     */
    private fun runSession(ep: SmtpEndpoint, email: String, password: String, body: (Transport) -> Unit) {
        val props = Properties()
        props["mail.smtp.host"] = ep.host
        props["mail.smtp.port"] = ep.port.toString()
        props["mail.smtp.auth"] = if (password.isNotEmpty()) "true" else "false"
        props["mail.smtp.ssl.enable"] = if (ep.ssl) "true" else "false"
        props["mail.smtp.ssl.checkserveridentity"] = "true"
        props["mail.smtp.timeout"] = "30000"
        props["mail.smtp.connectiontimeout"] = "30000"
        props["mail.mime.allowutf8"] = "true"
        // Force SMTP AUTH (even if the server did not list it in EHLO) when we have a password.
        if (password.isNotEmpty()) props["mail.smtp.auth.mechanisms"] = "PLAIN LOGIN"
        val urlName = if (ep.ssl) "smtps" else "smtp"
        val transport = Session.getInstance(props).getTransport(urlName)
        try {
            if (password.isNotEmpty()) transport.connect(ep.host, ep.port, email, password)
            else transport.connect(ep.host, ep.port, null, null)
            body(transport)
        } finally {
            try { transport.close() } catch (_: Exception) { }
        }
    }

    fun testConnection(email: String, password: String): String {
        val ep = endpoint()
        try {
            runSession(ep, email, password) { }
            if (ep.isTestMode) return "החיבור לשרת בדיקה מקומי הצליח."
            return "החיבור לשרת Gmail והאימות הצליחו."
        } catch (ex: IllegalStateException) {
            throw ex
        } catch (ex: Exception) {
            throw IllegalStateException(translateException(ex))
        }
    }

    fun send(settings: JSONObject, password: String, outgoing: JSONObject, store: DataStore, context: Context?): SendReceipt {
        val ep = endpoint()
        val built = build(settings, outgoing, store)
        if (!ep.isTestMode && password.isEmpty())
            throw IllegalStateException("לא הוגדרה סיסמת אפליקציה. עבור להגדרות > חשבון והזן סיסמת אפליקציה של Google.")
        if (!ep.isTestMode && !hasNetwork(context))
            throw IllegalStateException("אין חיבור לאינטרנט. התחבר לרשת ונסה שוב.")
        try {
            runSession(ep, settings.string("email").trim(), password) { transport ->
                // Send a copy so the original keeps its content for the "sent" record.
                val copy = MimeMessage(built.message)
                copy.saveChanges()
                copy.setHeader("Message-ID", built.messageId)
                val rcpts = built.envelopeRecipients.map { jakarta.mail.internet.InternetAddress(it, false) }.toTypedArray()
                transport.sendMessage(copy, rcpts)
            }
            return SendReceipt(built.messageId, built.renderedFragment, built.estimatedSize)
        } catch (ex: IllegalStateException) {
            throw ex
        } catch (ex: Exception) {
            throw IllegalStateException(translateException(ex))
        }
    }
}
