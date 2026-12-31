package com.doryotze.app

import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64 as JBase64
import java.util.UUID

/**
 * Platform-independent business logic — a direct port of src/MailSender.Desktop/Backend.cs.
 * All methods are synchronous and throw IllegalStateException with a Hebrew message on user errors.
 * The Android host (MailBridge / ScheduledReceiver) wraps this with the UI bridge and the scheduler.
 */
class MailEngine(val store: DataStore, private val context: Context?) {
    @Volatile
    var webViewVersion: String = "WebView " + Build.VERSION.RELEASE

    private fun now(): String = Times.nowIso()
    private fun newId(): String = UUID.randomUUID().toString().replace("-", "")
    private fun clean(s: String?, max: Int): String = if (s == null) "" else if (s.length > max) s.substring(0, max) else s
    private fun requireId(id: String?, what: String): String {
        if (id.isNullOrBlank()) throw IllegalStateException("מזהה חסר עבור $what.")
        return id.trim()
    }

    // ---------- State ----------

    fun stateObject(): JSONObject {
        val d = store.data
        val drafts = sorted(d.optJSONArray("drafts"), "updatedAt", desc = true)
        val templates = sorted(d.optJSONArray("templates"), "updatedAt", desc = true)
        val sent = sorted(d.optJSONArray("sent"), "sentAt", desc = true)
        val scheduled = sorted(d.optJSONArray("scheduled"), "scheduledAt", desc = false)
        val info = JSONObject()
            .put("version", BuildConfig.VERSION_NAME)
            .put("dataDir", store.dataDir.absolutePath)
            .put("attachmentsDir", store.attachmentsDir.absolutePath)
            .put("portable", store.isPortable)
            .put("webViewVersion", webViewVersion)
            .put("testMode", EmailService.isTestMode())
        return JSONObject()
            .put("settings", d.optJSONObject("settings") ?: JSONObject())
            .put("contacts", d.optJSONArray("contacts") ?: JSONArray())
            .put("labels", d.optJSONArray("labels") ?: JSONArray())
            .put("drafts", drafts)
            .put("templates", templates)
            .put("sent", sent)
            .put("scheduled", scheduled)
            .put("hasPassword", store.hasPassword)
            .put("info", info)
    }

    private fun sorted(a: JSONArray?, key: String, desc: Boolean): JSONArray {
        val list = ArrayList<JSONObject>()
        if (a != null) for (i in 0 until a.length()) a.optJSONObject(i)?.let { list.add(it) }
        list.sortWith { x, y ->
            val c = Times.parse(x.string(key)).compareTo(Times.parse(y.string(key)))
            if (desc) -c else c
        }
        return JSONArray(list)
    }

    // ---------- Helpers ----------

    private fun cleanRecipients(list: List<JSONObject>?): JSONArray {
        val seen = HashSet<String>()
        val out = JSONArray()
        for (r in list ?: emptyList()) {
            val email = r.string("email").trim()
            if (email.isEmpty()) continue
            if (!EmailService.isValidEmail(email)) throw IllegalStateException("כתובת המייל \"" + email + "\" אינה תקינה.")
            val key = email.lowercase()
            if (!seen.add(key)) continue
            out.put(JSONObject().put("name", clean(r.string("name"), 160).trim()).put("email", email))
        }
        return out
    }

    private fun recipientsOf(o: JSONObject, key: String): List<JSONObject> {
        val a = o.optJSONArray(key) ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { out.add(it) }
        return out
    }

    private fun cloneRecipients(a: JSONArray?): JSONArray {
        val out = JSONArray()
        if (a != null) for (i in 0 until a.length()) a.optJSONObject(i)?.let { out.put(JSONObject().put("name", it.string("name")).put("email", it.string("email"))) }
        return out
    }

    private fun cleanLabelIds(a: JSONArray?): JSONArray {
        val valid = HashSet<String>()
        val labels = store.data.optJSONArray("labels") ?: JSONArray()
        for (i in 0 until labels.length()) labels.optJSONObject(i)?.let { valid.add(it.string("id")) }
        val out = JSONArray(); val seen = HashSet<String>()
        if (a != null) for (i in 0 until a.length()) {
            val id = a.optString(i, "")
            if (id.isNotBlank() && id in valid && seen.add(id)) out.put(id)
        }
        return out
    }

    private fun resolveAttachmentRefs(a: JSONArray?): JSONArray {
        val out = JSONArray(); val seen = HashSet<String>()
        if (a != null) for (i in 0 until a.length()) {
            val r = a.optJSONObject(i) ?: continue
            val id = r.string("id")
            if (id.isBlank() || !seen.add(id)) continue
            val meta = store.tryGetAttachmentMeta(id)
                ?: throw IllegalStateException("הקובץ המצורף \"" + r.string("name") + "\" חסר בדיסק. הסר אותו וצרף אותו מחדש.")
            out.put(meta)
        }
        return out
    }

    private fun referencedAttachmentIds(): Set<String> {
        val ids = HashSet<String>()
        for (key in listOf("drafts", "sent", "scheduled")) {
            val a = store.data.optJSONArray(key) ?: continue
            for (i in 0 until a.length()) {
                val atts = a.optJSONObject(i)?.optJSONArray("attachments") ?: continue
                for (j in 0 until atts.length()) atts.optJSONObject(j)?.let { ids.add(it.string("id")) }
            }
        }
        return ids
    }

    private fun cleanupOrphanAttachments(): Int {
        val referenced = referencedAttachmentIds()
        var removed = 0
        for (meta in store.allAttachmentMetas()) {
            if (meta.string("id") in referenced) continue
            store.deleteAttachment(meta.string("id")); removed++
        }
        return removed
    }

    /** Copies the attachments of a duplicated draft/email and rewrites inline cid: references. */
    private fun cloneAttachments(source: JSONArray?, html: String): Pair<JSONArray, String> {
        val out = JSONArray(); var newHtml = html
        if (source != null) for (i in 0 until source.length()) {
            val a = source.optJSONObject(i) ?: continue
            val copy = store.copyAttachment(a)
            if (copy.bool("inline") && copy.string("cid").isNotBlank())
                newHtml = newHtml.replace("cid:" + a.string("cid"), "cid:" + copy.string("cid"))
            out.put(copy)
        }
        return out to newHtml
    }

    private fun deleteAttachments(atts: JSONArray?) {
        if (atts == null) return
        for (i in 0 until atts.length()) atts.optJSONObject(i)?.let { store.deleteAttachment(it.string("id")) }
    }

    private fun listOf(data: JSONObject, key: String): MutableList<JSONObject> {
        val a = data.optJSONArray(key) ?: return mutableListOf<JSONObject>().also { data.put(key, JSONArray(it)) }
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            .filter { it.string("id").isNotBlank() }.toMutableList()
    }

    private fun setList(data: JSONObject, key: String, items: List<JSONObject>) {
        val a = JSONArray(); items.forEach { a.put(it) }; data.put(key, a)
    }

    private fun findDraft(id: String?): JSONObject {
        val draftId = requireId(id, "הטיוטה")
        return listOf(store.data, "drafts").firstOrNull { it.string("id") == draftId }
            ?: throw IllegalStateException("הטיוטה לא נמצאה. ייתכן שהיא נשלחה או נמחקה.")
    }
    private fun findTemplate(id: String?): JSONObject {
        val tid = requireId(id, "התבנית")
        return listOf(store.data, "templates").firstOrNull { it.string("id") == tid }
            ?: throw IllegalStateException("התבנית לא נמצאה. ייתכן שהיא נמחקה.")
    }
    private fun findScheduled(id: String?): JSONObject {
        val sid = requireId(id, "ההודעה המתוזמנת")
        return listOf(store.data, "scheduled").firstOrNull { it.string("id") == sid }
            ?: throw IllegalStateException("ההודעה המתוזמנת לא נמצאה. ייתכן שהיא נשלחה או בוטלה.")
    }
    private fun findSent(id: String?): JSONObject {
        val sid = requireId(id, "המייל שנשלח")
        return listOf(store.data, "sent").firstOrNull { it.string("id") == sid }
            ?: throw IllegalStateException("המייל שנשלח לא נמצא. ייתכן שהוא נמחק.")
    }

    private fun toOutgoing(d: JSONObject): JSONObject = JSONObject()
        .put("to", cloneRecipients(d.optJSONArray("to")))
        .put("cc", cloneRecipients(d.optJSONArray("cc")))
        .put("bcc", cloneRecipients(d.optJSONArray("bcc")))
        .put("subject", d.string("subject"))
        .put("bodyHtml", d.string("bodyHtml"))
        .put("attachments", d.optJSONArray("attachments") ?: JSONArray())
        .put("includeSignature", d.bool("includeSignature", true))
        .put("importance", d.string("importance").ifEmpty { "normal" })

    private fun cloneRecipientsOf(a: JSONArray?): JSONArray {
        val out = JSONArray()
        if (a != null) for (i in 0 until a.length()) { val r = a.optJSONObject(i) ?: continue; out.put(JSONObject().put("name", r.string("name")).put("email", r.string("email"))) }
        return out
    }

    // ---------- Request handling ----------

    fun handle(method: String, p: JSONObject): Any {
        return when (method) {
            "app.getState" -> stateObject()
            "account.test" -> testAccount(p)
            "settings.save" -> saveSettings(p)
            "account.save" -> saveAccount(p)
            "account.clearPassword" -> { store.clearPassword(); stateObject() }
            "contacts.save" -> saveContact(p)
            "contacts.delete" -> deleteContact(p)
            "contacts.import" -> importContacts(p)
            "labels.save" -> saveLabel(p)
            "labels.delete" -> deleteLabel(p)
            "drafts.save" -> saveDraft(p)
            "drafts.delete" -> deleteDraft(p)
            "drafts.duplicate" -> duplicateDraft(p)
            "templates.save" -> saveTemplate(p)
            "templates.delete" -> deleteTemplate(p)
            "templates.duplicate" -> duplicateTemplate(p)
            "attachments.save" -> saveAttachment(p)
            "attachments.read" -> readAttachment(p)
            "attachments.delete" -> deleteAttachment(p)
            "email.send" -> sendDraft(p)
            "email.schedule" -> scheduleDraft(p)
            "scheduled.cancel" -> cancelScheduled(p)
            "scheduled.sendNow" -> sendScheduledNow(p)
            "scheduled.toDraft" -> scheduledToDraft(p)
            "sent.delete" -> deleteSent(p)
            "sent.updateLabels" -> updateSentLabels(p)
            "sent.toDraft" -> sentToDraft(p)
            "maintenance.cleanupAttachments" -> JSONObject().put("state", stateObject()).put("removed", cleanupOrphanAttachments())
            "maintenance.clearSent" -> clearSent()
            "maintenance.clearDrafts" -> clearDrafts()
            "maintenance.resetAll" -> resetAll()
            else -> throw IllegalStateException("פעולה לא מוכרת: " + method)
        }
    }

    // ---------- Account ----------

    private fun testAccount(p: JSONObject): JSONObject {
        val email = p.string("email").trim()
        if (!EmailService.isValidEmail(email)) throw IllegalStateException("יש להזין כתובת Gmail תקינה.")
        var password = EmailService.cleanAppPassword(p.string("appPassword"))
        if (password.isEmpty()) password = store.passwordForHost
        if (!EmailService.isTestMode() && password.isEmpty()) throw IllegalStateException("יש להזין סיסמת אפליקציה של Google.")
        val message = EmailService.testConnection(email, password)
        return JSONObject().put("ok", true).put("message", message)
    }

    private fun saveAccount(p: JSONObject): JSONObject {
        val d = store.data
        val email = p.string("email").trim()
        val replyTo = p.string("replyTo").trim()
        if (!EmailService.isValidEmail(email)) throw IllegalStateException("יש להזין כתובת Gmail תקינה.")
        if (replyTo.isNotEmpty() && !EmailService.isValidEmail(replyTo)) throw IllegalStateException("כתובת ה-Reply-To אינה תקינה.")
        val password = EmailService.cleanAppPassword(p.string("appPassword"))
        if (password.isNotEmpty() && !EmailService.isTestMode() && password.length != 16)
            throw IllegalStateException("סיסמת אפליקציה של Google חייבת להכיל 16 תווים. אפשר להזין אותה עם רווחים.")
        val st = d.optJSONObject("settings") ?: JSONObject().also { d.put("settings", it) }
        val emailChanged = !st.string("email").trim().equals(email, ignoreCase = true)
        st.put("email", email)
        st.put("displayName", clean(p.string("displayName"), 120).trim())
        st.put("replyTo", replyTo)
        st.put("onboardingDone", true)
        if (password.isNotEmpty()) store.savePassword(password) else if (emailChanged) store.clearPassword()
        store.save()
        return stateObject()
    }

    private fun saveSettings(p: JSONObject): JSONObject {
        val st = JSONObject(p.toString())
        if (st.string("email").isNotBlank() && !EmailService.isValidEmail(st.string("email"))) throw IllegalStateException("כתובת השולח בהגדרות אינה תקינה.")
        if (st.string("replyTo").isNotBlank() && !EmailService.isValidEmail(st.string("replyTo"))) throw IllegalStateException("כתובת ה-Reply-To אינה תקינה.")
        st.put("email", st.string("email").trim())
        st.put("replyTo", st.string("replyTo").trim())
        st.put("displayName", st.string("displayName").trim())
        store.data.put("settings", st)
        store.save()
        return stateObject()
    }

    // ---------- Contacts ----------

    private fun saveContact(p: JSONObject): JSONObject {
        val email = p.string("email").trim()
        if (!EmailService.isValidEmail(email)) throw IllegalStateException("יש להזין כתובת מייל תקינה.")
        val d = store.data
        val id = p.string("id")
        val contacts = listOf(d, "contacts")
        if (contacts.any { it.string("id") != id && it.string("email").equals(email, ignoreCase = true) })
            throw IllegalStateException("כבר קיים איש קשר עם כתובת המייל הזו.")
        val now = now()
        var name = clean(p.string("name"), 160).trim()
        if (name.isEmpty()) name = email.substringBefore('@')
        var existing = contacts.firstOrNull { it.string("id") == id }
        if (existing == null) {
            existing = JSONObject().put("id", newId()).put("createdAt", now)
            contacts.add(0, existing)
        }
        existing.put("name", name).put("email", email)
            .put("phone", clean(p.string("phone"), 60).trim())
            .put("company", clean(p.string("company"), 160).trim())
            .put("notes", clean(p.string("notes"), 4000))
            .put("labelIds", cleanLabelIds(p.optJSONArray("labelIds")))
            .put("favorite", p.optBoolean("favorite", false))
            .put("updatedAt", now)
        setList(d, "contacts", contacts)
        store.save()
        return stateObject()
    }

    private fun deleteContact(p: JSONObject): JSONObject {
        val id = requireId(p.string("id"), "איש הקשר")
        val contacts = listOf(store.data, "contacts")
        if (!contacts.removeAll { it.string("id") == id }) throw IllegalStateException("איש הקשר לא נמצא.")
        setList(store.data, "contacts", contacts)
        store.save()
        return stateObject()
    }

    private fun importContacts(p: JSONObject): JSONObject {
        val d = store.data
        val emails = listOf(d, "contacts").map { it.string("email").lowercase() }.toHashSet()
        val now = now()
        var added = 0; var skipped = 0
        val contacts = listOf(d, "contacts")
        val incoming = p.optJSONArray("contacts") ?: JSONArray()
        for (i in 0 until incoming.length()) {
            val c = incoming.optJSONObject(i)
            val email = c?.string("email")?.trim() ?: ""
            if (email.isEmpty() || !EmailService.isValidEmail(email) || emails.contains(email.lowercase())) { skipped++; continue }
            var name = clean(c!!.string("name"), 160).trim()
            if (name.isEmpty()) name = email.substringBefore('@')
            contacts.add(JSONObject()
                .put("id", newId()).put("name", name).put("email", email)
                .put("phone", clean(c.string("phone"), 60).trim())
                .put("company", clean(c.string("company"), 160).trim())
                .put("notes", clean(c.string("notes"), 4000))
                .put("labelIds", JSONArray()).put("favorite", c.optBoolean("favorite", false))
                .put("createdAt", now).put("updatedAt", now))
            emails.add(email.lowercase()); added++
        }
        if (added > 0) { setList(d, "contacts", contacts); store.save() }
        return JSONObject().put("state", stateObject()).put("added", added).put("skipped", skipped)
    }

    // ---------- Labels ----------

    private fun saveLabel(p: JSONObject): JSONObject {
        val name = clean(p.string("name"), 40).trim()
        if (name.isEmpty()) throw IllegalStateException("יש להזין שם לתווית.")
        val color = p.string("color").trim()
        if (!Regex("^#[0-9a-fA-F]{6}$").matches(color)) throw IllegalStateException("צבע התווית אינו תקין.")
        val d = store.data
        val id = p.string("id")
        val labels = listOf(d, "labels")
        if (labels.any { it.string("id") != id && it.string("name").equals(name, ignoreCase = true) })
            throw IllegalStateException("כבר קיימת תווית בשם הזה.")
        var label = labels.firstOrNull { it.string("id") == id }
        if (label == null) {
            label = JSONObject().put("id", newId()).put("createdAt", now())
            labels.add(label)
        }
        label.put("name", name).put("color", color).put("description", clean(p.string("description"), 300).trim())
        setList(d, "labels", labels)
        store.save()
        return stateObject()
    }

    private fun deleteLabel(p: JSONObject): JSONObject {
        val id = requireId(p.string("id"), "התווית")
        val d = store.data
        val labels = listOf(d, "labels")
        if (!labels.removeAll { it.string("id") == id }) throw IllegalStateException("התווית לא נמצאה.")
        setList(d, "labels", labels)
        for (key in listOf("contacts", "drafts", "templates", "sent", "scheduled")) {
            for (item in listOf(d, key)) {
                val a = item.optJSONArray("labelIds") ?: continue
                val kept = JSONArray()
                for (i in 0 until a.length()) if (a.optString(i) != id) kept.put(a.optString(i))
                item.put("labelIds", kept)
            }
        }
        store.save()
        return stateObject()
    }

    // ---------- Drafts ----------

    private fun saveDraft(p: JSONObject): JSONObject {
        val d = store.data
        val now = now()
        val body = clean(p.string("bodyHtml"), 5_000_000)
        if (body.toByteArray(Charsets.UTF_8).size > 4_800_000) throw IllegalStateException("תוכן המייל גדול מדי. הסר תמונות או תוכן מיותר.")
        val to = cleanRecipients(recipientsOf(p, "to"))
        val cc = cleanRecipients(recipientsOf(p, "cc"))
        val bcc = cleanRecipients(recipientsOf(p, "bcc"))
        val attachments = resolveAttachmentRefs(p.optJSONArray("attachments"))
        val labelIds = cleanLabelIds(p.optJSONArray("labelIds"))
        val subject = clean(p.string("subject"), 1000)
        val importance = if (p.string("importance") == "high" || p.string("importance") == "low") p.string("importance") else "normal"
        val drafts = listOf(d, "drafts")
        var draft: JSONObject? = null
        val incId = p.string("id")
        if (incId.isNotBlank()) {
            draft = drafts.firstOrNull { it.string("id") == incId }
                ?: throw IllegalStateException("הטיוטה לא נמצאה. ייתכן שהיא נשלחה או נמחקה.")
        }
        if (draft == null) {
            draft = JSONObject().put("id", newId()).put("createdAt", now)
            drafts.add(0, draft)
        }
        draft.put("to", to).put("cc", cc).put("bcc", bcc)
            .put("subject", subject).put("bodyHtml", body)
            .put("attachments", attachments).put("labelIds", labelIds)
            .put("includeSignature", p.optBoolean("includeSignature", true))
            .put("importance", importance).put("updatedAt", now)
        setList(d, "drafts", drafts)
        store.save()
        return JSONObject().put("state", stateObject()).put("draftId", draft.string("id"))
    }

    private fun deleteDraft(p: JSONObject): JSONObject {
        val draft = findDraft(p.string("id"))
        deleteAttachments(draft.optJSONArray("attachments"))
        val drafts = listOf(store.data, "drafts")
        drafts.removeAll { it.string("id") == draft.string("id") }
        setList(store.data, "drafts", drafts)
        store.save()
        return stateObject()
    }

    private fun duplicateDraft(p: JSONObject): JSONObject {
        val src = findDraft(p.string("id"))
        val (atts, html) = cloneAttachments(src.optJSONArray("attachments"), src.string("bodyHtml"))
        val now = now()
        val copy = JSONObject()
            .put("id", newId())
            .put("to", cloneRecipients(src.optJSONArray("to")))
            .put("cc", cloneRecipients(src.optJSONArray("cc")))
            .put("bcc", cloneRecipients(src.optJSONArray("bcc")))
            .put("subject", src.string("subject")).put("bodyHtml", html)
            .put("attachments", atts)
            .put("labelIds", JSONArray(src.optJSONArray("labelIds")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList<String>()))
            .put("includeSignature", src.bool("includeSignature", true))
            .put("importance", src.string("importance").ifEmpty { "normal" })
            .put("createdAt", now).put("updatedAt", now)
        val drafts = listOf(store.data, "drafts"); drafts.add(0, copy)
        setList(store.data, "drafts", drafts)
        store.save()
        return stateObject()
    }

    // ---------- Templates ----------

    private fun saveTemplate(p: JSONObject): JSONObject {
        val name = clean(p.string("name"), 160).trim()
        if (name.isEmpty()) throw IllegalStateException("יש להזין שם לתבנית.")
        val body = clean(p.string("bodyHtml"), 5_000_000)
        if (body.toByteArray(Charsets.UTF_8).size > 4_800_000) throw IllegalStateException("תוכן התבנית גדול מדי.")
        val d = store.data
        val now = now()
        val templates = listOf(d, "templates")
        var tpl: JSONObject? = null
        val incId = p.string("id")
        if (incId.isNotBlank()) tpl = templates.firstOrNull { it.string("id") == incId } ?: throw IllegalStateException("התבנית לא נמצאה.")
        if (tpl == null) {
            tpl = JSONObject().put("id", newId()).put("createdAt", now)
            templates.add(0, tpl)
        }
        tpl.put("name", name).put("description", clean(p.string("description"), 600).trim())
            .put("subject", clean(p.string("subject"), 1000)).put("bodyHtml", body)
            .put("labelIds", cleanLabelIds(p.optJSONArray("labelIds"))).put("updatedAt", now)
        setList(d, "templates", templates)
        store.save()
        return stateObject()
    }

    private fun deleteTemplate(p: JSONObject): JSONObject {
        val tpl = findTemplate(p.string("id"))
        val templates = listOf(store.data, "templates")
        templates.removeAll { it.string("id") == tpl.string("id") }
        setList(store.data, "templates", templates)
        store.save()
        return stateObject()
    }

    private fun duplicateTemplate(p: JSONObject): JSONObject {
        val src = findTemplate(p.string("id"))
        val now = now()
        val copy = JSONObject()
            .put("id", newId()).put("name", (src.string("name") + " (עותק)").trim())
            .put("description", src.string("description")).put("subject", src.string("subject"))
            .put("bodyHtml", src.string("bodyHtml"))
            .put("labelIds", JSONArray(src.optJSONArray("labelIds")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList<String>()))
            .put("createdAt", now).put("updatedAt", now)
        val templates = listOf(store.data, "templates"); templates.add(0, copy)
        setList(store.data, "templates", templates)
        store.save()
        return stateObject()
    }

    // ---------- Attachments ----------

    private fun saveAttachment(p: JSONObject): JSONObject {
        val bytes = try { JBase64.getMimeDecoder().decode(p.string("dataBase64")) } catch (_: Exception) { throw IllegalStateException("לא ניתן לקרוא את הקובץ שנבחר.") }
        if (bytes.isEmpty()) throw IllegalStateException("הקובץ ריק ולא ניתן לצרף אותו.")
        if (bytes.size.toLong() > EmailService.MAX_ATTACHMENT_BYTES) throw IllegalStateException("קובץ בודד גדול מ-25MB, המגבלה של Gmail.")
        return store.storeAttachment(p.string("name"), p.string("mimeType"), bytes, p.optBoolean("inline", false))
    }

    private fun readAttachment(p: JSONObject): JSONObject {
        val meta = store.tryGetAttachmentMeta(p.string("id")) ?: throw IllegalStateException("הקובץ המצורף לא נמצא.")
        val bytes = store.readAttachmentBytes(meta.string("id")) ?: throw IllegalStateException("הקובץ המצורף חסר בדיסק.")
        return JSONObject().put("id", meta.string("id")).put("name", meta.string("name"))
            .put("mimeType", meta.string("mimeType"))
            .put("dataBase64", JBase64.getEncoder().encodeToString(bytes))
    }

    private fun deleteAttachment(p: JSONObject): JSONObject {
        val id = p.string("id")
        if (id.isBlank()) return JSONObject().put("ok", true)
        // Never delete a file that is still referenced by a saved draft, sent item or scheduled message.
        if (id in referencedAttachmentIds()) return JSONObject().put("ok", true).put("kept", true)
        store.deleteAttachment(id)
        return JSONObject().put("ok", true)
    }

    // ---------- Sending ----------

    fun sendDraft(p: JSONObject): JSONObject {
        val draft = findDraft(p.string("draftId"))
        val d = store.data
        val receipt = EmailService.send(d.optJSONObject("settings") ?: JSONObject(), store.passwordForHost, toOutgoing(draft), store, context)
        val sent = JSONObject()
            .put("id", newId())
            .put("to", cloneRecipients(draft.optJSONArray("to")))
            .put("cc", cloneRecipients(draft.optJSONArray("cc")))
            .put("bcc", cloneRecipients(draft.optJSONArray("bcc")))
            .put("subject", draft.string("subject")).put("bodyHtml", draft.string("bodyHtml"))
            .put("renderedHtml", receipt.renderedFragment)
            .put("attachments", draft.optJSONArray("attachments") ?: JSONArray())
            .put("labelIds", draft.optJSONArray("labelIds") ?: JSONArray())
            .put("includeSignature", draft.bool("includeSignature", true))
            .put("importance", draft.string("importance").ifEmpty { "normal" })
            .put("sentAt", now()).put("messageId", receipt.messageId)
            .put("status", "sent").put("size", receipt.estimatedSize)
        val sentList = listOf(d, "sent"); sentList.add(0, sent)
        val drafts = listOf(d, "drafts"); drafts.removeAll { it.string("id") == draft.string("id") }
        setList(d, "sent", sentList); setList(d, "drafts", drafts)
        store.save()
        return JSONObject().put("state", stateObject()).put("sent", sent).put("sentId", sent.string("id"))
    }

    private fun scheduleDraft(p: JSONObject): JSONObject {
        val draft = findDraft(p.string("draftId"))
        val whenStr = p.string("scheduledAt")
        val whenMs = Times.parse(whenStr)
        if (whenMs == Long.MIN_VALUE) throw IllegalStateException("המועד שנבחר אינו תקין.")
        val nowMs = Times.parse(now())
        if (whenMs <= nowMs + 20_000) throw IllegalStateException("המועד שנבחר כבר עבר או קרוב מדי. בחר מועד עתידי.")
        val d = store.data
        if (!EmailService.isValidEmail(d.optJSONObject("settings")?.string("email"))) throw IllegalStateException("יש להגדיר כתובת שולח לפני תזמון שליחה.")
        if (!EmailService.isTestMode() && !store.hasPassword) throw IllegalStateException("יש להגדיר סיסמת אפליקציה לפני תזמון שליחה.")
        val item = JSONObject()
            .put("id", newId())
            .put("to", cloneRecipients(draft.optJSONArray("to")))
            .put("cc", cloneRecipients(draft.optJSONArray("cc")))
            .put("bcc", cloneRecipients(draft.optJSONArray("bcc")))
            .put("subject", draft.string("subject")).put("bodyHtml", draft.string("bodyHtml"))
            .put("attachments", draft.optJSONArray("attachments") ?: JSONArray())
            .put("labelIds", draft.optJSONArray("labelIds") ?: JSONArray())
            .put("includeSignature", draft.bool("includeSignature", true))
            .put("importance", draft.string("importance").ifEmpty { "normal" })
            .put("scheduledAt", whenStr).put("createdAt", now()).put("status", "scheduled").put("error", "")
        val scheduled = listOf(d, "scheduled"); scheduled.add(item)
        val drafts = listOf(d, "drafts"); drafts.removeAll { it.string("id") == draft.string("id") }
        setList(d, "scheduled", scheduled); setList(d, "drafts", drafts)
        store.save()
        return JSONObject().put("state", stateObject()).put("scheduled", item).put("scheduledId", item.string("id"))
    }

    private fun cancelScheduled(p: JSONObject): JSONObject {
        val item = findScheduled(p.string("id"))
        deleteAttachments(item.optJSONArray("attachments"))
        val scheduled = listOf(store.data, "scheduled")
        scheduled.removeAll { it.string("id") == item.string("id") }
        setList(store.data, "scheduled", scheduled)
        store.save()
        return stateObject()
    }

    private fun scheduledToDraft(p: JSONObject): JSONObject {
        val item = findScheduled(p.string("id"))
        val d = store.data
        val now = now()
        val draft = JSONObject()
            .put("id", newId())
            .put("to", cloneRecipients(item.optJSONArray("to")))
            .put("cc", cloneRecipients(item.optJSONArray("cc")))
            .put("bcc", cloneRecipients(item.optJSONArray("bcc")))
            .put("subject", item.string("subject")).put("bodyHtml", item.string("bodyHtml"))
            .put("attachments", item.optJSONArray("attachments") ?: JSONArray())
            .put("labelIds", item.optJSONArray("labelIds") ?: JSONArray())
            .put("includeSignature", item.bool("includeSignature", true))
            .put("importance", item.string("importance").ifEmpty { "normal" })
            .put("createdAt", now).put("updatedAt", now)
        val drafts = listOf(d, "drafts"); drafts.add(0, draft)
        val scheduled = listOf(d, "scheduled"); scheduled.removeAll { it.string("id") == item.string("id") }
        setList(d, "drafts", drafts); setList(d, "scheduled", scheduled)
        store.save()
        return JSONObject().put("state", stateObject()).put("draftId", draft.string("id"))
    }

    /** Tries to send one scheduled item; on failure marks it failed with the Hebrew error. */
    @Synchronized
    fun attemptScheduled(id: String): Pair<JSONObject?, String?> {
        val items = listOf(store.data, "scheduled")
        val item = items.firstOrNull { it.string("id") == id } ?: return null to "ההודעה המתוזמנת לא נמצאה. ייתכן שהיא נשלחה או בוטלה."
        return try {
            val d = store.data
            val receipt = EmailService.send(d.optJSONObject("settings") ?: JSONObject(), store.passwordForHost, toOutgoing(item), store, context)
            val sent = JSONObject()
                .put("id", newId())
                .put("to", cloneRecipients(item.optJSONArray("to")))
                .put("cc", cloneRecipients(item.optJSONArray("cc")))
                .put("bcc", cloneRecipients(item.optJSONArray("bcc")))
                .put("subject", item.string("subject")).put("bodyHtml", item.string("bodyHtml"))
                .put("renderedHtml", receipt.renderedFragment)
                .put("attachments", item.optJSONArray("attachments") ?: JSONArray())
                .put("labelIds", item.optJSONArray("labelIds") ?: JSONArray())
                .put("includeSignature", item.bool("includeSignature", true))
                .put("importance", item.string("importance").ifEmpty { "normal" })
                .put("sentAt", now()).put("messageId", receipt.messageId)
                .put("status", "sent").put("size", receipt.estimatedSize)
            val sentList = listOf(d, "sent"); sentList.add(0, sent)
            items.removeAll { it.string("id") == id }
            setList(d, "sent", sentList); setList(d, "scheduled", items)
            store.save()
            sent to null
        } catch (ex: Exception) {
            val msg = clean(ex.message ?: "השליחה המתוזמנת נכשלה.", 900)
            item.put("status", "failed").put("error", msg).put("lastAttemptAt", now())
            setList(store.data, "scheduled", items)
            store.save()
            null to msg
        }
    }

    private fun sendScheduledNow(p: JSONObject): JSONObject {
        val item = findScheduled(p.string("id"))
        val (sent, error) = attemptScheduled(item.string("id"))
        if (error != null) throw IllegalStateException(error)
        return JSONObject().put("state", stateObject()).put("sent", sent ?: JSONObject.NULL).put("sentId", sent?.string("id") ?: JSONObject.NULL)
    }

    // ---------- Sent ----------

    private fun deleteSent(p: JSONObject): JSONObject {
        val item = findSent(p.string("id"))
        deleteAttachments(item.optJSONArray("attachments"))
        val sent = listOf(store.data, "sent")
        sent.removeAll { it.string("id") == item.string("id") }
        setList(store.data, "sent", sent)
        store.save()
        return stateObject()
    }

    private fun updateSentLabels(p: JSONObject): JSONObject {
        val item = findSent(p.string("id"))
        item.put("labelIds", cleanLabelIds(p.optJSONArray("labelIds")))
        store.save()
        return stateObject()
    }

    private fun sentToDraft(p: JSONObject): JSONObject {
        val item = findSent(p.string("id"))
        val (atts, html) = cloneAttachments(item.optJSONArray("attachments"), item.string("bodyHtml"))
        val now = now()
        val draft = JSONObject()
            .put("id", newId())
            .put("to", cloneRecipients(item.optJSONArray("to")))
            .put("cc", cloneRecipients(item.optJSONArray("cc")))
            .put("bcc", cloneRecipients(item.optJSONArray("bcc")))
            .put("subject", item.string("subject")).put("bodyHtml", html)
            .put("attachments", atts)
            .put("labelIds", JSONArray(item.optJSONArray("labelIds")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList<String>()))
            .put("includeSignature", item.bool("includeSignature", true))
            .put("importance", item.string("importance").ifEmpty { "normal" })
            .put("createdAt", now).put("updatedAt", now)
        val drafts = listOf(store.data, "drafts"); drafts.add(0, draft)
        setList(store.data, "drafts", drafts)
        store.save()
        return JSONObject().put("state", stateObject()).put("draftId", draft.string("id"))
    }

    // ---------- Maintenance ----------

    private fun clearSent(): JSONObject {
        val d = store.data
        for (item in listOf(d, "sent")) deleteAttachments(item.optJSONArray("attachments"))
        return clearList(d, "sent")
    }
    private fun clearDrafts(): JSONObject {
        val d = store.data
        for (item in listOf(d, "drafts")) deleteAttachments(item.optJSONArray("attachments"))
        return clearList(d, "drafts")
    }

    private fun clearList(d: JSONObject, key: String): JSONObject {
        val items = listOf(d, key)
        for (item in items) deleteAttachments(item.optJSONArray("attachments"))
        d.put(key, JSONArray())
        store.save()
        return stateObject()
    }

    private fun resetAll(): JSONObject {
        for (meta in store.allAttachmentMetas()) store.deleteAttachment(meta.string("id"))
        store.clearPassword()
        store.replaceData(JSONObject())
        return stateObject()
    }

    // ---------- Backup ----------

    fun buildBackup(): JSONObject {
        val backup = JSONObject()
            .put("format", "mailsender-backup")
            .put("version", 1)
            .put("exportedAt", now())
            .put("data", store.data)
        val atts = JSONArray()
        for (id in referencedAttachmentIds()) {
            val meta = store.tryGetAttachmentMeta(id) ?: continue
            val bytes = store.readAttachmentBytes(id) ?: continue
            atts.put(JSONObject().put("meta", meta).put("dataBase64", JBase64.getEncoder().encodeToString(bytes)))
        }
        backup.put("attachments", atts)
        return backup
    }

    fun restoreBackup(json: String): JSONObject {
        val backup = try { JSONObject(json) } catch (_: Exception) { throw IllegalStateException("קובץ הגיבוי אינו תקין או שאינו קריא.") }
        if (backup.optString("format") != "mailsender-backup" || backup.optJSONObject("data") == null)
            throw IllegalStateException("הקובץ שנבחר אינו גיבוי של דואר יוצא.")
        val atts = backup.optJSONArray("attachments") ?: JSONArray()
        if (atts.length() > 5000) throw IllegalStateException("קובץ הגיבוי מכיל יותר מדי קבצים מצורפים.")
        val parsed = ArrayList<Pair<JSONObject, ByteArray>>()
        for (i in 0 until atts.length()) {
            val att = atts.optJSONObject(i) ?: throw IllegalStateException("קובץ הגיבוי פגום: מזהה קובץ מצורף אינו תקין.")
            val meta = att.optJSONObject("meta") ?: throw IllegalStateException("קובץ הגיבוי פגום: מזהה קובץ מצורף אינו תקין.")
            val id = meta.string("id")
            if (!Regex("^[a-f0-9]{32}$").matches(id)) throw IllegalStateException("קובץ הגיבוי פגום: מזהה קובץ מצורף אינו תקין.")
            val bytes = try { JBase64.getMimeDecoder().decode(att.string("dataBase64")) } catch (_: Exception) { throw IllegalStateException("קובץ הגיבוי פגום: תוכן קובץ מצורף אינו תקין.") }
            parsed.add(meta to bytes)
        }
        for ((meta, bytes) in parsed) store.writeAttachment(meta, bytes)
        val incoming = backup.optJSONObject("data")!!
        Normalizer.normalize(incoming)
        val oldEmail = store.data.optJSONObject("settings")?.string("email") ?: ""
        var passwordDropped = false
        val newEmail = incoming.optJSONObject("settings")?.string("email") ?: ""
        if (!oldEmail.trim().equals(newEmail.trim(), ignoreCase = true) && store.hasPassword) { store.clearPassword(); passwordDropped = true }
        store.replaceData(incoming)
        cleanupOrphanAttachments()
        val warning = if (passwordDropped) "הגיבוי שוחזר. כתובת השולח השתנתה והסיסמה לא נכללה בגיבוי — יש להזין סיסמת אפליקציה מחדש."
            else "הגיבוי שוחזר בהצלחה. סיסמת האפליקציה אינה נכללת בגיבויים."
        return JSONObject().put("imported", true).put("state", stateObject()).put("warning", warning)
    }
}
