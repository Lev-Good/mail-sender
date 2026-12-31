package com.doryotze.app

import org.json.JSONArray
import org.json.JSONObject

// Data model — mirrors src/MailSender.Desktop/Models.cs (same JSON field names, camelCase).
// The files data.json and secret.dat are compatible with the Windows version.

fun JSONObject.string(key: String, fallback: String = ""): String {
    if (!has(key) || isNull(key)) return fallback
    return optString(key, fallback)
}
fun JSONObject.bool(key: String, fallback: Boolean = false): Boolean {
    if (!has(key) || isNull(key)) return fallback
    if (opt(key) is Boolean) return optBoolean(key, fallback)
    return optString(key, "").equals("true", ignoreCase = true)
}
fun JSONObject.int(key: String, fallback: Int = 0): Int {
    if (!has(key) || isNull(key)) return fallback
    return when (val v = opt(key)) {
        is Number -> v.toInt()
        is String -> v.toIntOrNull() ?: fallback
        else -> fallback
    }
}
fun JSONObject.long(key: String, fallback: Long = 0L): Long {
    if (!has(key) || isNull(key)) return fallback
    return when (val v = opt(key)) {
        is Number -> v.toLong()
        is String -> v.toLongOrNull() ?: fallback
        else -> fallback
    }
}

val EMPTY_JSON_OBJECT: JSONObject get() = JSONObject()
val EMPTY_JSON_ARRAY: JSONArray get() = JSONArray()

/** Mirrors DataStore.Normalize: safe defaults for every field the UI reads. */
object Normalizer {
    private val THEMES = setOf("light", "dark", "system")
    private val ACCENTS = setOf("blue", "violet", "teal", "rose", "amber", "slate")
    private val DENSITIES = setOf("comfortable", "compact")
    private val FONTS = setOf("Arial", "Segoe UI", "Tahoma", "David", "Gisha", "Times New Roman", "Courier New")
    private val IMPORTANCE = setOf("normal", "high", "low")

    private fun s(o: JSONObject, k: String, max: Int = 20000): String {
        if (!o.has(k) || o.isNull(k)) return ""
        val v = o.optString(k, "")
        return if (v.length > max) v.take(max) else v
    }
    private fun arr(o: JSONObject, k: String): JSONArray {
        val v = o.optJSONArray(k)
        if (v == null) { val a = JSONArray(); o.put(k, a); return a }
        return v
    }
    private fun objArray(o: JSONObject, k: String): MutableList<JSONObject> {
        val a = arr(o, k); val out = ArrayList<JSONObject>()
        for (i in 0 until a.length()) { val x = a.optJSONObject(i); if (x != null) out.add(x) }
        return out
    }
    private fun replaceArray(o: JSONObject, k: String, items: List<JSONObject>) {
        val a = JSONArray(); items.forEach { a.put(it) }; o.put(k, a)
    }
    private fun strings(a: JSONArray?): MutableList<String> {
        val out = ArrayList<String>()
        if (a != null) for (i in 0 until a.length()) { val v = a.optString(i, ""); if (v.isNotEmpty()) out.add(v) }
        return out
    }
    private fun setStrings(o: JSONObject, k: String, list: List<String>) {
        val a = JSONArray(); list.forEach { a.put(it) }; o.put(k, a)
    }
    private fun cleanIds(ids: MutableList<String>, valid: Set<String>): MutableList<String> {
        val out = ArrayList<String>(); val seen = HashSet<String>()
        for (id in ids) if (id in valid && seen.add(id)) out.add(id)
        return out
    }

    fun normalize(o: JSONObject): JSONObject {
        o.put("version", 1)
        // ----- settings -----
        val st = o.optJSONObject("settings") ?: JSONObject().also { o.put("settings", it) }
        if (!st.has("displayName") || st.isNull("displayName")) st.put("displayName", "")
        if (!st.has("email") || st.isNull("email")) st.put("email", "")
        if (!st.has("replyTo") || st.isNull("replyTo")) st.put("replyTo", "")
        if (!st.has("signatureHtml") || st.isNull("signatureHtml")) st.put("signatureHtml", "")
        if (!st.has("includeSignature")) st.put("includeSignature", true)
        if (st.optString("theme", "") !in THEMES) st.put("theme", "light")
        if (st.optString("accent", "") !in ACCENTS) st.put("accent", "blue")
        if (st.optString("density", "") !in DENSITIES) st.put("density", "comfortable")
        if (st.optString("defaultFont", "") !in FONTS) st.put("defaultFont", "Arial")
        val fs = st.int("defaultFontSize", 14); if (fs < 11 || fs > 24) st.put("defaultFontSize", 14) else st.put("defaultFontSize", fs)
        if (st.optString("defaultImportance", "") !in IMPORTANCE) st.put("defaultImportance", "normal")
        if (!st.has("defaultCc") || st.isNull("defaultCc")) st.put("defaultCc", "")
        if (!st.has("defaultBcc") || st.isNull("defaultBcc")) st.put("defaultBcc", "")
        if (!st.has("confirmSend")) st.put("confirmSend", false)
        if (!st.has("autoSave")) st.put("autoSave", true)
        if (!st.has("desktopNotifications")) st.put("desktopNotifications", true)
        if (!st.has("onboardingDone")) st.put("onboardingDone", false)

        val now = Times.nowIso()
        // ----- labels -----
        val labels = objArray(o, "labels").filter { it.string("id").isNotBlank() }.toMutableList()
        val labelIds = HashSet<String>()
        for (l in labels) {
            val name = s(l, "name").trim().take(60); l.put("name", name)
            val color = s(l, "color").trim().take(16); l.put("color", color)
            l.put("description", s(l, "description").trim().take(300))
            if (l.string("createdAt").isBlank()) l.put("createdAt", now)
            l.put("id", l.string("id").trim().take(60)); l.put("label", "")
            l.remove("label")
            if (l.string("id").isNotBlank()) labelIds.add(l.string("id"))
        }
        replaceArray(o, "labels", labels)

        // ----- contacts -----
        val contacts = objArray(o, "contacts").filter { it.string("id").isNotBlank() }
        for (c in contacts) {
            c.put("id", c.string("id").trim())
            c.put("name", s(c, "name").trim().take(160))
            c.put("email", s(c, "email").trim().take(254))
            c.put("phone", s(c, "phone").trim().take(60))
            c.put("company", s(c, "company").trim().take(160))
            c.put("notes", s(c, "notes").take(4000))
            c.put("labelIds", JSONArray(cleanIds(strings(c.optJSONArray("labelIds")), labelIds)))
            if (!c.has("favorite")) c.put("favorite", false)
            if (c.string("createdAt").isBlank()) c.put("createdAt", now)
            if (c.string("updatedAt").isBlank()) c.put("updatedAt", c.string("createdAt"))
        }
        replaceArray(o, "contacts", contacts)

        // ----- drafts -----
        val drafts = objArray(o, "drafts").filter { it.string("id").isNotBlank() }
        for (d in drafts) {
            d.put("id", d.string("id").trim())
            d.put("subject", s(d, "subject").take(1000))
            d.put("bodyHtml", s(d, "bodyHtml", 5_000_000))
            for (k in listOf("to", "cc", "bcc")) arr(d, k)
            arr(d, "attachments")
            d.put("labelIds", JSONArray(cleanIds(strings(d.optJSONArray("labelIds")), labelIds)))
            if (!d.has("includeSignature")) d.put("includeSignature", true)
            if (d.optString("importance", "normal") !in IMPORTANCE) d.put("importance", "normal")
            if (d.string("createdAt").isBlank()) d.put("createdAt", now)
            if (d.string("updatedAt").isBlank()) d.put("updatedAt", d.string("createdAt"))
        }
        replaceArray(o, "drafts", drafts)

        // ----- templates -----
        val templates = objArray(o, "templates").filter { it.string("id").isNotBlank() }
        for (t in templates) {
            t.put("id", t.string("id").trim())
            t.put("name", s(t, "name").trim().take(160))
            t.put("description", s(t, "description").trim().take(600))
            t.put("subject", s(t, "subject").take(1000))
            t.put("bodyHtml", s(t, "bodyHtml", 5_000_000))
            t.put("labelIds", JSONArray(cleanIds(strings(t.optJSONArray("labelIds")), labelIds)))
            if (t.string("createdAt").isBlank()) t.put("createdAt", now)
            if (t.string("updatedAt").isBlank()) t.put("updatedAt", t.string("createdAt"))
        }
        replaceArray(o, "templates", templates)

        // ----- sent -----
        val sent = objArray(o, "sent").filter { it.string("id").isNotBlank() }
        for (x in sent) {
            x.put("id", x.string("id").trim())
            x.put("subject", s(x, "subject").take(1000))
            x.put("bodyHtml", s(x, "bodyHtml", 5_000_000))
            val rendered = x.string("renderedHtml"); x.put("renderedHtml", (if (rendered.isEmpty()) x.string("bodyHtml") else rendered).take(5_500_000))
            for (k in listOf("to", "cc", "bcc")) arr(x, k)
            arr(x, "attachments")
            x.put("labelIds", JSONArray(cleanIds(strings(x.optJSONArray("labelIds")), labelIds)))
            if (x.optString("importance", "normal") !in IMPORTANCE) x.put("importance", "normal")
            if (x.string("status").isBlank()) x.put("status", "sent")
            if (x.string("messageId").isBlank()) x.put("messageId", "")
            if (x.string("sentAt").isBlank()) x.put("sentAt", now)
        }
        replaceArray(o, "sent", sent)

        // ----- scheduled -----
        val scheduled = objArray(o, "scheduled").filter { it.string("id").isNotBlank() }
        for (x in scheduled) {
            x.put("id", x.string("id").trim())
            x.put("subject", s(x, "subject").take(1000))
            x.put("bodyHtml", s(x, "bodyHtml", 5_000_000))
            for (k in listOf("to", "cc", "bcc")) arr(x, k)
            arr(x, "attachments")
            x.put("labelIds", JSONArray(cleanIds(strings(x.optJSONArray("labelIds")), labelIds)))
            if (!x.has("includeSignature")) x.put("includeSignature", true)
            if (x.optString("importance", "normal") !in IMPORTANCE) x.put("importance", "normal")
            val status = x.string("status"); if (status != "scheduled" && status != "failed") x.put("status", "failed")
            val err = s(x, "error", 1000); x.put("error", if (err.isEmpty() && x.string("status") == "failed") "השליחה המתוזמנת נכשלה." else err)
            if (x.string("createdAt").isBlank()) x.put("createdAt", now)
            if (x.string("scheduledAt").isBlank()) x.put("scheduledAt", now)
        }
        replaceArray(o, "scheduled", scheduled)

        arr(o, "contacts"); arr(o, "labels"); arr(o, "drafts"); arr(o, "templates"); arr(o, "sent"); arr(o, "scheduled")
        return o
    }
}

object Times {
    fun nowIso(): String = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US).format(java.util.Date())
    fun parse(iso: String?): Long {
        if (iso.isNullOrBlank()) return Long.MIN_VALUE
        return try {
            val fmt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US)
            fmt.parse(iso.trim())?.time ?: parseBasic(iso)
        } catch (_: Exception) { parseBasic(iso) }
    }
    private fun parseBasic(iso: String): Long = try {
        val fmt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", java.util.Locale.US)
        fmt.parse(iso.trim())?.time ?: Long.MIN_VALUE
    } catch (_: Exception) { Long.MIN_VALUE }
}
