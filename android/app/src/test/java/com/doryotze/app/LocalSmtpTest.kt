package com.doryotze.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.net.Socket
import java.nio.file.Files
import java.util.Date
import java.util.Properties
/**
 * End-to-end test of the Android mail engine against the repository's local SMTP sink
 * (scripts/e2e/smtp_server.py). Runs on the JVM; covers the RPC surface, storage, the SMTP
 * send path, scheduling and backup. The test is skipped (not failed) if the sink is not running.
 */
class LocalSmtpTest {
    private lateinit var workDir: File
    private val sinkHost = System.getenv("MAILSENDER_SMTP_HOST") ?: "127.0.0.1"
    private val sinkPort = (System.getenv("MAILSENDER_SMTP_PORT") ?: "2526").toInt()
    private var smtpReady = false

    private fun portFor(dir: File): File = File(dir, "data")

    @Before fun setUp() {
        smtpReady = try { Socket(sinkHost, sinkPort).use { true } } catch (_: Exception) { false }
        if (!smtpReady) return
        workDir = Files.createTempDirectory("doryotze-test-").toFile()
        EmailService.smtpOverride = SmtpEndpoint(sinkHost, sinkPort, false, true)
    }

    @After fun tearDown() {
        EmailService.smtpOverride = null
        if (::workDir.isInitialized) workDir.deleteRecursively()
    }

    private fun newEngine(store: DataStore): MailEngine {
        store.replaceData(JSONObject())
        val e = MailEngine(store, null)
        return e
    }

    @Test fun accountSettingsAndValidation() {
        if (!smtpReady) return
        val store = DataStore(null, portFor(workDir))
        val eng = newEngine(store)

        // account.test with a bad e-mail -> Hebrew error
        try { eng.handle("account.test", JSONObject().put("email", "not-an-email")); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertEquals("יש להזין כתובת Gmail תקינה.", e.message) }

        // account.test against the local sink with a 16-char app password (test mode skips format check)
        val ok = eng.handle("account.test", JSONObject().put("email", "me@gmail.com").put("appPassword", "abcd efgh ijkl mnop")) as JSONObject
        assertTrue(ok.getBoolean("ok"))
        assertTrue(ok.getString("message").contains("הצליח"))

        // account.save rejects a short 16-char password outside test mode? (test mode skips the length check) -> save anyway
        val st = eng.handle("account.save", JSONObject().put("email", "me@gmail.com").put("displayName", "אבי").put("appPassword", "abcd efgh ijkl mnop")) as JSONObject
        assertEquals("me@gmail.com", st.getJSONObject("settings").getString("email"))
        assertTrue(st.getBoolean("hasPassword"))
        assertTrue(st.getJSONObject("settings").getBoolean("onboardingDone"))
        assertTrue(store.passwordForHost == "abcdefghijklmnop")
        // password must not be in data.json
        assertFalse(File(store.rootDir, "data.json").readText().contains("abcdefghijklmnop"))
        // reload from disk keeps everything
        val store2 = DataStore(null, portFor(workDir))
        assertEquals("me@gmail.com", store2.data.getJSONObject("settings").getString("email"))

        // settings.save validates sender
        try { eng.handle("settings.save", JSONObject().put("email", "bad")); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertEquals("כתובת השולח בהגדרות אינה תקינה.", e.message) }
        val settings = JSONObject(store.data.getJSONObject("settings").toString())
        settings.put("signatureHtml", "<p>--<br>אבי</p>")
        eng.handle("settings.save", settings)
        assertEquals("<p>--<br>אבי</p>", store.data.getJSONObject("settings").getString("signatureHtml"))
    }

    @Test fun contactsLabelsDraftsTemplatesRoundTrip() {
        if (!smtpReady) return
        val store = DataStore(null, portFor(workDir))
        val eng = newEngine(store)

        // label
        var state = eng.handle("labels.save", JSONObject().put("name", "לקוחות").put("color", "#2563eb")) as JSONObject
        val labelId = state.getJSONArray("labels").getJSONObject(0).getString("id")
        try { eng.handle("labels.save", JSONObject().put("name", "לקוחות").put("color", "#2563eb")); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertEquals("כבר קיימת תווית בשם הזה.", e.message) }
        try { eng.handle("labels.save", JSONObject().put("name", "אחר").put("color", "blue")); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertEquals("צבע התווית אינו תקין.", e.message) }

        // contact + duplicate email
        state = eng.handle("contacts.save", JSONObject().put("name", "דנה").put("email", "dana@example.com").put("phone", "050-1234567").put("favorite", true)) as JSONObject
        val contact = state.getJSONArray("contacts").getJSONObject(0)
        assertEquals("דנה", contact.getString("name"))
        // name defaults to the local part
        eng.handle("contacts.save", JSONObject().put("name", "").put("email", "noam@example.com"))
        val contactsAfter = (eng.handle("app.getState", JSONObject()) as JSONObject).getJSONArray("contacts")
        val names = (0 until contactsAfter.length()).map { contactsAfter.getJSONObject(it).getString("name") }
        assertTrue(names.contains("noam"))
        try { eng.handle("contacts.save", JSONObject().put("name", "X").put("email", "DANA@example.com")); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertEquals("כבר קיים איש קשר עם כתובת המייל הזו.", e.message) }

        // import contacts: duplicates skipped
        val imp = eng.handle("contacts.import", JSONObject().put("contacts", JSONArray()
            .put(JSONObject().put("name", "Dana").put("email", "dana@example.com"))
            .put(JSONObject().put("name", "יוסי").put("email", "yossi@example.com"))
            .put(JSONObject().put("name", "bad").put("email", "nope")))) as JSONObject
        assertEquals(1, imp.getInt("added")); assertEquals(2, imp.getInt("skipped"))

        // draft with label + attachment
        val bin = byteArrayOf(1, 2, 3, 4, 5)
        val meta = eng.handle("attachments.save", JSONObject().put("name", "report.txt").put("mimeType", "text/plain")
            .put("dataBase64", java.util.Base64.getEncoder().encodeToString(bin)).put("inline", false)) as JSONObject
        val saved = eng.handle("drafts.save", JSONObject()
            .put("to", JSONArray().put(JSONObject().put("name", "דנה").put("email", "dana@example.com")))
            .put("subject", "שלום").put("bodyHtml", "<p>היי דנה</p>")
            .put("attachments", JSONArray().put(meta)).put("labelIds", JSONArray().put(labelId))
            .put("includeSignature", true).put("importance", "high")) as JSONObject
        val draftId = saved.getString("draftId")
        // attachment lives on disk as <id>.bin + <id>.json, readable back
        assertTrue(File(store.attachmentsDir, meta.getString("id") + ".bin").exists())
        val read = eng.handle("attachments.read", JSONObject().put("id", meta.getString("id"))) as JSONObject
        assertTrue(java.util.Arrays.equals(bin, java.util.Base64.getDecoder().decode(read.getString("dataBase64"))))
        // referenced attachment is not deleted
        val del = eng.handle("attachments.delete", JSONObject().put("id", meta.getString("id"))) as JSONObject
        assertTrue(del.has("kept"))
        // updating the draft keeps its id
        val upd = eng.handle("drafts.save", JSONObject().put("id", draftId).put("subject", "שלום מעודכן")
            .put("to", JSONArray().put(JSONObject().put("email", "dana@example.com")))
            .put("attachments", JSONArray().put(meta)).put("bodyHtml", "<p>x</p>")) as JSONObject
        assertEquals(draftId, upd.getString("draftId"))
        assertEquals(1, upd.getJSONObject("state").getJSONArray("drafts").length())
        // unknown draft -> Hebrew error
        try { eng.handle("drafts.delete", JSONObject().put("id", "nope")); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertTrue(e.message!!.contains("הטיוטה לא נמצאה")) }
        // duplicate copies the attachment
        val dup = eng.handle("drafts.duplicate", JSONObject().put("id", draftId)) as JSONObject
        assertEquals(2, dup.getJSONArray("drafts").length())
        val origAtt = dup.getJSONArray("drafts").getJSONObject(1).getJSONArray("attachments").getJSONObject(0).getString("id")
        val copyAtt = dup.getJSONArray("drafts").getJSONObject(0).getJSONArray("attachments").getJSONObject(0).getString("id")
        assertTrue(origAtt != copyAtt)

        // template
        val tpl = eng.handle("templates.save", JSONObject().put("name", "הצעת מחיר").put("subject", "הצעה").put("bodyHtml", "<p>תבנית</p>")) as JSONObject
        val tplId = tpl.getJSONArray("templates").getJSONObject(0).getString("id")
        val tdup = eng.handle("templates.duplicate", JSONObject().put("id", tplId)) as JSONObject
        assertEquals("הצעת מחיר (עותק)", tdup.getJSONArray("templates").getJSONObject(0).getString("name"))
        eng.handle("templates.delete", JSONObject().put("id", tplId))

        // deleting a label removes it from drafts
        eng.handle("labels.delete", JSONObject().put("id", labelId))
        val after = eng.handle("app.getState", JSONObject()) as JSONObject
        assertEquals(0, after.getJSONArray("labels").length())
        for (i in 0 until after.getJSONArray("drafts").length())
            assertEquals(0, after.getJSONArray("drafts").getJSONObject(i).getJSONArray("labelIds").length())
    }

    @Test fun sendThroughLocalSmtpSink() {
        if (!smtpReady) return
        val store = DataStore(null, portFor(workDir))
        val eng = newEngine(store)
        eng.handle("account.save", JSONObject().put("email", "me@gmail.com").put("displayName", "אבי").put("appPassword", "abcdefghijklmnop"))
        val settings = JSONObject(store.data.getJSONObject("settings").toString())
        settings.put("signatureHtml", "<p>חתימה</p>")
        eng.handle("settings.save", settings)

        val meta = eng.handle("attachments.save", JSONObject().put("name", "מסמך.txt").put("mimeType", "text/plain")
            .put("dataBase64", java.util.Base64.getEncoder().encodeToString("hello".toByteArray())).put("inline", false)) as JSONObject
        val draftId = (eng.handle("drafts.save", JSONObject()
            .put("to", JSONArray().put(JSONObject().put("name", "דנה").put("email", "dana@example.com")))
            .put("cc", JSONArray().put(JSONObject().put("email", "cc@example.com")))
            .put("subject", "בדיקה בעברית").put("bodyHtml", "<p>שלום רב,</p><p>זהו מייל בדיקה.</p>")
            .put("attachments", JSONArray().put(meta)).put("includeSignature", true)) as JSONObject).getString("draftId")

        val res = eng.handle("email.send", JSONObject().put("draftId", draftId)) as JSONObject
        val sent = res.getJSONObject("sent")
        assertEquals("sent", sent.getString("status"))
        assertTrue(sent.getString("messageId").startsWith("<"))
        val rendered = sent.getString("renderedHtml")
        assertTrue(rendered.contains("ms-signature"))
        assertTrue(rendered.contains("ms-service-footer"))
        assertTrue(rendered.contains("נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים"))
        assertEquals("sent", res.getJSONObject("state").getJSONArray("sent").getJSONObject(0).getString("status"))
        assertEquals(0, res.getJSONObject("state").getJSONArray("drafts").length())

        // the plain-text part contains the same footer line
        val draft = JSONObject().put("bodyHtml", "<p>היי</p>").put("includeSignature", false).put("to", JSONArray().put(JSONObject().put("email", "dana@example.com")))
        val built = EmailService.build(store.data.getJSONObject("settings"), draft, store)
        assertEquals("<p>היי</p><div class=\"ms-service-footer\" style=\"margin-top:18px;padding-top:10px;border-top:1px solid #dbe2ea;font-size:12px;line-height:1.6;color:#64748b;\">" + EmailService.SERVICE_FOOTER_TEXT + "</div>", built.renderedFragment)
        assertTrue(EmailService.htmlToText(built.renderedFragment).endsWith(EmailService.SERVICE_FOOTER_TEXT))

        // sent -> draft copies attachments; delete sent removes them
        val back = eng.handle("sent.toDraft", JSONObject().put("id", sent.getString("id"))) as JSONObject
        val backDrafts = back.getJSONObject("state").getJSONArray("drafts").length()
        assertTrue(backDrafts == 1)
        eng.handle("sent.delete", JSONObject().put("id", sent.getString("id")))
        val stateAfter = eng.handle("app.getState", JSONObject()) as JSONObject
        assertTrue(stateAfter.getJSONArray("sent").length() == 0)
    }

    @Test fun schedulingAndFailureHandling() {
        if (!smtpReady) return
        val store = DataStore(null, portFor(workDir))
        val eng = newEngine(store)
        eng.handle("account.save", JSONObject().put("email", "me@gmail.com").put("appPassword", "abcdefghijklmnop"))

        // past date is rejected with Hebrew message
        val draftId = (eng.handle("drafts.save", JSONObject()
            .put("to", JSONArray().put(JSONObject().put("email", "dana@example.com"))).put("subject", "מתוזמן")
            .put("bodyHtml", "<p>תזמון</p>")) as JSONObject).getString("draftId")
        val past = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US).format(Date(System.currentTimeMillis() - 60_000))
        try { eng.handle("email.schedule", JSONObject().put("draftId", draftId).put("scheduledAt", past)); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertTrue(e.message!!.contains("המועד שנבחר")) }

        val future = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US).format(Date(System.currentTimeMillis() + 3_600_000))
        val sched = eng.handle("email.schedule", JSONObject().put("draftId", draftId).put("scheduledAt", future)) as JSONObject
        val item = sched.getJSONObject("scheduled")
        val itemId = sched.getString("scheduledId")
        assertEquals("scheduled", item.getString("status"))
        assertEquals(0, sched.getJSONObject("state").getJSONArray("drafts").length())

        // a scheduled item whose attachments are missing fails with a Hebrew error and is marked failed
        val meta = eng.handle("attachments.save", JSONObject().put("name", "x.txt").put("mimeType", "text/plain")
            .put("dataBase64", java.util.Base64.getEncoder().encodeToString("x".toByteArray()))) as JSONObject
        val badDraft = (eng.handle("drafts.save", JSONObject()
            .put("to", JSONArray().put(JSONObject().put("email", "dana@example.com"))).put("subject", "חסר מצורף")
            .put("bodyHtml", "<p>x</p>").put("attachments", JSONArray().put(meta))) as JSONObject).getString("draftId")
        val badId = (eng.handle("email.schedule", JSONObject().put("draftId", badDraft).put("scheduledAt", future)) as JSONObject).getString("scheduledId")
        File(store.attachmentsDir, meta.getString("id") + ".bin").delete()
        val (sent, err) = eng.attemptScheduled(badId)
        assertTrue(sent == null)
        assertNotNull(err)
        assertTrue(err!!.contains("חסר בדיסק"))
        val failed = (eng.handle("app.getState", JSONObject()) as JSONObject).getJSONArray("scheduled")
        var foundFailed = false
        for (i in 0 until failed.length()) if (failed.getJSONObject(i).getString("id") == badId) {
            foundFailed = true
            assertEquals("failed", failed.getJSONObject(i).getString("status"))
            assertTrue(failed.getJSONObject(i).getString("error").contains("חסר בדיסק"))
            assertTrue(failed.getJSONObject(i).has("lastAttemptAt"))
        }
        assertTrue(foundFailed)

        // send-now on the good item succeeds and moves it to sent
        val now = eng.handle("scheduled.sendNow", JSONObject().put("id", itemId)) as JSONObject
        assertEquals(1, now.getJSONObject("state").getJSONArray("sent").length())
        assertEquals(1, now.getJSONObject("state").getJSONArray("scheduled").length())

        // scheduled -> draft and cancel
        val back = eng.handle("scheduled.toDraft", JSONObject().put("id", badId)) as JSONObject
        assertEquals(1, back.getJSONObject("state").getJSONArray("drafts").length())
        assertEquals(0, back.getJSONObject("state").getJSONArray("scheduled").length())
        val d2 = (eng.handle("drafts.save", JSONObject().put("to", JSONArray().put(JSONObject().put("email", "dana@example.com")))
            .put("bodyHtml", "<p>ביטול</p>")) as JSONObject).getString("draftId")
        val s2 = (eng.handle("email.schedule", JSONObject().put("draftId", d2).put("scheduledAt", future)) as JSONObject).getString("scheduledId")
        val cancelled = eng.handle("scheduled.cancel", JSONObject().put("id", s2)) as JSONObject
        assertEquals(0, cancelled.getJSONArray("scheduled").length())
    }

    @Test fun backupRoundTripAndMaintenance() {
        if (!smtpReady) return
        val dirA = File(workDir, "a"); val dirB = File(workDir, "b")
        val engA = newEngine(DataStore(null, File(dirA, "data")))
        val storeA = engA.store
        engA.handle("account.save", JSONObject().put("email", "me@gmail.com").put("appPassword", "abcdefghijklmnop"))
        val meta = engA.handle("attachments.save", JSONObject().put("name", "a.txt").put("mimeType", "text/plain")
            .put("dataBase64", java.util.Base64.getEncoder().encodeToString("data-A".toByteArray()))) as JSONObject
        engA.handle("contacts.save", JSONObject().put("name", "דנה").put("email", "dana@example.com"))
        engA.handle("drafts.save", JSONObject().put("to", JSONArray().put(JSONObject().put("email", "dana@example.com")))
            .put("subject", "גיבוי").put("bodyHtml", "<p>גיבוי</p>").put("attachments", JSONArray().put(meta)))
        val backup = engA.buildBackup().toString()
        assertTrue(backup.contains("mailsender-backup"))
        val saved = JSONObject(backup)

        val engB = newEngine(DataStore(null, File(dirB, "data")))
        val restored = engB.restoreBackup(backup)

        assertEquals(1, restored.getJSONObject("state").getJSONArray("contacts").length())
        assertEquals("דנה", restored.getJSONObject("state").getJSONArray("contacts").getJSONObject(0).getString("name"))
        assertEquals(1, restored.getJSONObject("state").getJSONArray("drafts").length())
        val attId = restored.getJSONObject("state").getJSONArray("drafts").getJSONObject(0).getJSONArray("attachments").getJSONObject(0).getString("id")
        val bytes = engB.handle("attachments.read", JSONObject().put("id", attId)) as JSONObject
        assertEquals("data-A", String(java.util.Base64.getDecoder().decode(bytes.getString("dataBase64"))))
        // invalid backup file -> Hebrew error
        try { engB.restoreBackup("{}"); throw AssertionError("expected failure") }
        catch (e: IllegalStateException) { assertEquals("הקובץ שנבחר אינו גיבוי של דואר יוצא.", e.message) }

        // maintenance: orphan cleanup removes attachments not referenced anywhere
        val orphan = engB.handle("attachments.save", JSONObject().put("name", "o.txt").put("mimeType", "text/plain")
            .put("dataBase64", java.util.Base64.getEncoder().encodeToString("o".toByteArray()))) as JSONObject
        val cleanup = engB.handle("maintenance.cleanupAttachments", JSONObject()) as JSONObject
        assertEquals(1, cleanup.getInt("removed"))
        assertFalse(File(storeA.rootDir, "never").exists())

        // export text / backup serialization are handled by the host; check backup JSON is valid UTF-8 data
        assertEquals("mailsender-backup", saved.getString("format"))
        val cleared = engB.handle("maintenance.resetAll", JSONObject()) as JSONObject
        assertEquals(0, cleared.getJSONArray("contacts").length())
        assertEquals(0, cleared.getJSONArray("drafts").length())
        assertFalse(engB.store.hasPassword)
    }
}
