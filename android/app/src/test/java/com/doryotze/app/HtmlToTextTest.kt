package com.doryotze.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Pure-JVM checks of the Android port of the email building logic (no Android framework needed). */
class HtmlToTextTest {
    @Test fun htmlToTextKeepsFooterLine() {
        val html = "<p>שלום</p><div class=\"ms-service-footer\">נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים</div>"
        val text = EmailService.htmlToText(html)
        assertEquals("שלום\n\nנשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים", text)
    }

    @Test fun footerConstantIsExact() {
        assertEquals("נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים", EmailService.SERVICE_FOOTER_TEXT)
    }

    @Test fun emailValidation() {
        assertTrue(EmailService.isValidEmail("someone@gmail.com"))
        assertFalse(EmailService.isValidEmail("not-an-email"))
        assertFalse(EmailService.isValidEmail("a b@c.com"))
        assertTrue(EmailService.isValidEmail("רות.כהן+test@example.co.il"))
    }

    @Test fun appPasswordIsTrimmed() {
        assertEquals("abcdefghijklmnop", EmailService.cleanAppPassword("  abcd efgh ijkl mnop "))
    }

    @Test fun normalizeAddsDefaults() {
        val o = Normalizer.normalize(JSONObject())
        val st = o.getJSONObject("settings")
        assertEquals("light", st.getString("theme"))
        assertEquals(14, st.getInt("defaultFontSize"))
        assertTrue(st.getBoolean("autoSave"))
        assertTrue(EmailService.htmlEncode("a<b&c\"d") == "a&lt;b&amp;c&quot;d")
    }
}
