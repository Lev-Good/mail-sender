# התאמה ל-Android

הממשק ב-`web/` נכתב מראש כ**שכבה משותפת** (HTML/CSS/ES Modules, ללא תלות ב-Windows) ומדבר עם המארח דרך גשר אחד. ב-Windows המארח הוא WebView2 + C#; ב-Android די לארוז את אותה תיקיית `web/` ב-WebView של Kotlin/Linux ולממש מארח שמספק את אותן פעולות. **אין צורך לשנות קוד UI.**

מדריך זה מפרט את החוזה המדויק, מה לממש ב-Kotlin, ואיך לארוז את הקבצים.

---

## 1. מה משותף ומה צריך לממש

| שכבה | Windows (קיים) | Android (לממש) |
|---|---|---|
| ממשק | `web/**` ב-WebView2 | **אותה תיקיית `web/**`** ב-WebView |
| גשר | `window.chrome.webview` (ב-`MainForm.cs`) | `@JavascriptInterface` בשם `AndroidMailBridge` + אירוע `mailsender-message` |
| לוגיקה | `Backend.cs` | מחלקת `Backend` ב-Kotlin עם אותן שיטות |
| אחסון | `DataStore.cs` (JSON + DPAPI) | JSON ב-`filesDir` + `EncryptedSharedPreferences`/Keystore |
| שליחה | `EmailService.cs` (MailKit, SMTP SSL 465) | Jakarta Mail (Angus Mail) או SMTP client, SMTP SSL 465 |
| תזמון | טיימר ב-`Backend.StartScheduler` | WorkManager / AlarmManager |
| קבצים | `OpenFileDialog`/`SaveFileDialog` | Storage Access Framework (SAF) |

`web/js/bridge.js` כבר תומך ב-Android:

```js
// אם אין chrome.webview, מחפש:
window.AndroidMailBridge.postMessage(jsonString)
// ותשובות/אירועים מגיעים כ:
window.dispatchEvent(new CustomEvent('mailsender-message', { detail: jsonString }))
```

---

## 2. פרוטוקול הגשר

**בקשה (JS → Android):** מחרוזת JSON אחת:

```json
{ "id": "req_12", "method": "contacts.save", "params": { "name": "דנה", "email": "dana@example.com" } }
```

**תשובה (Android → JS):**

```json
{ "id": "req_12", "ok": true, "result": { "...": "..." } }
{ "id": "req_12", "ok": false, "error": "הודעה בעברית للمستخدم" }
```

**אירוע (Android → JS, ללא `id`):**

```json
{ "event": "state", "data": { "settings": {}, "contacts": [], "...": "..." } }
```

`data` הוא אובייקט ה-State המלא (ראו סעיף 4). JS מחליף את כל ה-State בכל אירוע כזה, ולכן יש לשלוח State מלא ועדכני (למשל אחרי שמירה, שליחה מוצלחת או שליחה מתוזמנת).

`handleMessage` ב-`bridge.js` מקבל גם מחרוזת JSON וגם אובייקט; לכן אפשר לשלוח `CustomEvent.detail` כמחרוזת JSON.

### שלד Kotlin לגשר

```kotlin
class AndroidMailBridge(
    private val webView: WebView,
    private val backend: Backend,
    private val scope: CoroutineScope
) {
    @JavascriptInterface
    fun postMessage(json: String) {
        // נקרא ב-thread של WebView; לא חוסמים אותו.
        scope.launch(Dispatchers.IO) {
            var id = ""
            try {
                val req = JSONObject(json)
                id = req.optString("id")
                val method = req.getString("method")
                val params = req.optJSONObject("params") ?: JSONObject()
                val result = backend.handle(method, params) // מחזיר JSONObject / JSONArray / primitive
                reply(JSONObject().put("id", id).put("ok", true).put("result", result ?: JSONObject.NULL))
            } catch (e: Exception) {
                reply(JSONObject().put("id", id).put("ok", false)
                    .put("error", e.message ?: "אירעה שגיאה לא ידועה."))
            }
        }
    }

    private fun reply(obj: JSONObject) {
        val js = "window.dispatchEvent(new CustomEvent('mailsender-message',{detail:${JSONObject.quote(obj.toString())}}))"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    /** קריאה מלוגיקת הליבה אחרי כל שינוי שמצריך רענון UI. */
    fun emitState(state: JSONObject) {
        reply(JSONObject().put("event", "state").put("data", state))
    }
}

// בהקמת ה-WebView:
webView.addJavascriptInterface(AndroidMailBridge(webView, backend, lifecycleScope), "AndroidMailBridge")
```

חשוב: כל השיטות שמופיעות ב-`Backend.cs` (סעיף 3) חייבות להתקיים גם ב-Android ולהחזיר את אותו מבנה (או לפחות את השדות שה-UI קורא). `Backend.cs` הוא מקור האמת למבנים המדויקים.

---

## 3. שיטות ה-RPC שצריך לממש

הרשימה המלאה לפי `Backend.cs`:

**אפליקציה וקבצים**
- `app.getState` → State מלא (כולל `hasPassword`, `info`).
- `shell.openExternal` `{url}` — פתיחת `https?://` ב-Intent.ACTION_VIEW בלבד.
- `app.openDataFolder` — לפתוח את תיקיית האחסון (או הצגת הודעה מתאימה).
- `file.exportText` `{suggestedName, content, filterName, filterExt}` → `{saved, path?}` — יצירת מסמך ב-SAF (למשל ייצוא אנשי קשר CSV).
- `file.importText` `{filterName, filterExt}` → `{opened, content?, fileName?}` — פתיחת מסמך ב-SAF.
- `backup.export` → `{saved}`; `backup.import` → `{imported, state?, warning?}`. ה-UI מצפה שהמארח פותח את הדיאלוג בעצמו. ב-Android השתמשו ב-SAF (`CreateDocument("application/json")` / `OpenDocument`), והמתינו לתוצאת ה-Activity לפני החזרת התשובה (suspendCoroutine / ActivityResultLauncher).

**חשבון והגדרות**
- `account.test` `{displayName, email, appPassword?}` → `{ok, message}` — בדיקת התחברות ואימות מול `smtp.gmail.com:465` (בלי לשלוח מייל).
- `account.save` `{displayName, email, replyTo, appPassword?}` → State. סיסמה ריקה = השאר את הקיימת; אם הכתובת משתנה יש לדרוש סיסמה חדשה (ב-Windows `SaveAccount` מנקה סיסמה בעת החלפת כתובת ללא סיסמה חדשה).
- `account.clearPassword` → State.
- `settings.save` (אובייקט Settings מלא) → State.

**אנשי קשר, תוויות, טיוטות, תבניות**
- `contacts.save` `{id?, name, email, phone?, company?, notes?, labelIds?, favorite?}` → State; `contacts.delete` `{id}` → State; `contacts.import` `{contacts:[...]}` → `{state, added, skipped}`.
- `labels.save` `{id?, name, color, description?}` → State; `labels.delete` `{id}` → State (הסרת התווית מפריטים בלבד).
- `drafts.save` `{id?, to, cc, bcc, subject, bodyHtml, attachments, labelIds, includeSignature, importance}` → `{state, draftId}`; `drafts.delete` `{id}` → State; `drafts.duplicate` `{id}` → State.
- `templates.save` `{id?, name, description, subject, bodyHtml, labelIds}` → State; `templates.delete` `{id}` → State; `templates.duplicate` `{id}` → State.

**קבצים מצורפים**
- `attachments.save` `{name, mimeType, dataBase64, inline}` → `AttachmentMeta` (`id`, `name`, `size`, `mimeType`, `inline`, `cid`). קבצים inline מקבלים `cid = "img-<id>@mailsender.local"`.
- `attachments.read` `{id}` → `{id, name, mimeType, dataBase64}` — משמש את ה-UI להצגת תמונות inline בעורך ובתצוגה המקדימה (הגוף עצמו נשמר עם `cid:`).
- `attachments.delete` `{id}` → `{ok}` או `{ok, kept:true}` אם הקובץ עדיין משויך לטיוטה/נשלח/מתוזמן.

**שליחה ותזמון**
- `email.send` `{draftId}` → `{state, sent, sentId}` — שולח את הטיוטה, מעביר אותה ל-`sent`, מוחק את הטיוטה, ושומר `messageId`.
- `email.schedule` `{draftId, scheduledAt}` → `{state, scheduled, scheduledId}` — מועד ISO-8601 עתידי (לפחות ~20 שניות מעכשיו).
- `scheduled.sendNow` `{id}` → `{state, sent, sentId}`; `scheduled.cancel` `{id}` → State; `scheduled.toDraft` `{id}` → `{state, draftId}`.
- `sent.toDraft` `{id}` (`sentId`) → `{state, draftId}` — מעתיק קובץ מצורף ומעדכן `cid:` בגוף; `sent.delete` `{id}` → State; `sent.updateLabels` `{id, labelIds}` → State.
- `maintenance.cleanupAttachments` → `{state, removed}`; `maintenance.clearSent` → State; `maintenance.clearDrafts` → State; `maintenance.resetAll` → State (מוחק הכול כולל הסיסמה; האשף ייפתח מחדש כי `onboardingDone=false` ו-`hasPassword=false`).

ה-State שה-UI מצפה לו:

```json
{
  "settings": { "displayName": "", "email": "", "replyTo": "", "signatureHtml": "", "includeSignature": true,
                "theme": "light", "accent": "blue", "density": "comfortable", "defaultFont": "Arial",
                "defaultFontSize": 14, "defaultImportance": "normal", "defaultCc": "", "defaultBcc": "",
                "confirmSend": false, "autoSave": true, "desktopNotifications": true, "onboardingDone": false },
  "contacts": [], "labels": [], "drafts": [], "templates": [], "sent": [], "scheduled": [],
  "hasPassword": false,
  "info": { "version": "1.0.0", "dataDir": "/data/.../files", "attachmentsDir": "/data/.../files/attachments",
            "webViewVersion": "Android WebView ...", "testMode": false }
}
```

מזהי ישויות: מחרוזת באורך 32 תווים הקס-קטנים (Guid ללא מקפים). `drafts` ו-`templates` ממוינים לפי `updatedAt` יורד, `sent` לפי `sentAt` יורד, `scheduled` לפי `scheduledAt` עולה.

---

## 4. אריזת הממשק ב-Android

1. העתיקו את כל תיקיית `web/` אל `app/src/main/assets/web/` (כולל `vendor/`, `assets/`, `css/`, `js/`). אין תלות בקבצים מחוץ לתיקייה.
2. הגישו אותה דרך `WebViewAssetLoader` (חשוב: סכימת `https://` ולא `file://`, כדי ש-ES Modules ו-`localStorage` יעבדו):

```kotlin
val assetLoader = WebViewAssetLoader.Builder()
    .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
    .build()

webView.webViewClient = object : WebViewClientCompat() {
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
        assetLoader.shouldInterceptRequest(request.url)
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val uri = request.url
        if (uri.host == "appassets.androidplatform.net") return false
        if (uri.scheme == "http" || uri.scheme == "https") {
            startActivity(Intent(Intent.ACTION_VIEW, uri)); return true
        }
        return true // חסימת סכימות אחרות (כולל cid: ו-intent:)
    }
}
webView.loadUrl("https://appassets.androidplatform.net/assets/web/index.html")
```

3. הגדרות WebView:
   - `settings.javaScriptEnabled = true`, `domStorageEnabled = true`, `allowFileAccess = false`, `allowContentAccess = false`, `mediaPlaybackRequiresUserGesture = true`, `javaScriptCanOpenWindowsAutomatically = false`.
   - `WebChromeClient.onShowFileChooser` — חובה עבור כפתורי הצירוף, התמונה בגוף והייבוא CSV (`<input type="file">`). החזירו URI/ים מ-SAF (`OpenMultipleDocuments` ל-`attachInput`, `OpenDocument` עם `image/*` ל-`inlineImageInput`, `OpenDocument` עם `text/csv` / `text/*` ל-`csvImportInput`) דרך `ValueCallback<Array<Uri>>`.
   - `webView.setSupportMultipleWindows(false)`; קישורים נפתחים דרך `shouldOverrideUrlLoading` בלבד.
   - `WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)`.
   - `WebChromeClient.onConsoleMessage` אפשרי ללוגים בזמן פיתוח.
4. כפתור "אחורה": ה-UI סוגר מודאל/תפריט באירוע `Escape` על `document`:
   ```kotlin
   override fun onBackPressed() {
       webView.evaluateJavascript(
           "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"
       ) { /* אם לא היה מודאל פתוח — סוגרים Activity / מעבירים ל-onBackPressedDispatcher */ }
   }
   ```
   (אפשר לבדוק ב-JS אם קיים `.modal-layer, .drawer-layer` פתוח כדי להחליט אם לסגור Activity.)
5. RTL ובטיחות מסך: `web/` כבר `dir="rtl"` ומותאם לרוחב צר (כולל `viewport-fit=cover` ו-`env(safe-area-inset-bottom)` בסרגל ובחלון הכתיבה). אין צורך במידע נוסף, מלבד `WindowCompat.setDecorFitsSystemWindows(false)` אם תרצו edge-to-edge.
6. אין צורך להעביר קבצים דרך `file://`; כל קריאות הקבצים ב-JS עוברות דרך הגשר (`attachments.save/read`, `backup.*`, `file.*`).

---

## 5. שכבת הליבה ב-Android — מיפוי מ-Windows

### 5.1 אחסון
- תיקיית נתונים: `context.filesDir` (למשל `.../files/MailSender`), עם `data.json`, `attachments/<id>.bin` + `<id>.json`, ו-`secret` נפרד.
- סיסמת האפליקציה: `EncryptedSharedPreferences` (MasterKey מ-Android Keystore) או `EncryptedFile`; **לא** בתוך `data.json`, **לא** בגיבוי. הגדירו `android:allowBackup="false"` או כללי `dataExtractionRules` שמחריגים את קובץ הסיסמה.
- שמרו `data.json` בכתיבה אטומית (קובץ זמני + rename) ובנו גיבוי מנתונים מנורמלים (כמו `DataStore.Normalize`).
- העתיקו את `Models.cs` למחלקות `data class` עם `@SerializedName`/Moshi/Gson או `org.json` (מומלץ Moshi/kotlinx.serialization עם שמות camelCase).

### 5.2 SMTP (החלק הקריטי)
- שרת: `smtp.gmail.com`, פורט `465`, `SSLSocketFactory` ישיר (SMTPS), אימות `AUTH PLAIN`/`LOGIN` עם הכתובת והסיסמה הנקייה (16 תווים, בלי רווחים).
- ספריות מומלצות: `org.eclipse.angus:angus-mail` (Jakarta Mail) או `com.sun.mail:android-mail`; אפשר גם SMTP client ייעודי. קבעו timeouts סביב 30 שניות והריצו ב-`Dispatchers.IO`.
- מבנה ההודעה (זהה ל-`EmailService.cs`):
  - `From`: שם התצוגה + כתובת Gmail; `To`, `Cc`, `Bcc` כ-`InternetAddress` (שם + כתובת). לפחות נמען אחד.
  - `Subject` = הנושא או `(ללא נושא)`; `Date`; `Message-ID` ייחודי (`<...@...>`); `Reply-To` אם הוגדר.
  - `X-Mailer: MailSender for Windows 1.0` (או שם מקביל ל-Android); חשיבות גבוהה: `X-Priority: 1 (Highest)` + `Importance: high`; נמוכה: `X-Priority: 5 (Lowest)` + `Importance: low`.
  - גוף: HTML מלא (`<!DOCTYPE html><html lang="he" dir="rtl">...`) עם CSS כמו ב-`EmailService.cs` (גופן ברירת המחדל והגודל מההגדרות, RTL, סגנונות ל-`h1..h3`, `blockquote`, `pre`, `ul/ol`, `img`, `table`). אם `includeSignature` והחתימה קיימת — הוסיפו `<div class="ms-signature" style="margin-top:24px;padding-top:14px;border-top:1px solid #dbe2ea">SIGNATURE</div>` לסוף הגוף.
  - גרסת טקסט פשוט: המרת HTML כמו `HtmlToText` (הסרת תגיות, `<br>`/סוגרי בלוקים וגם פתיחי בלוקים לשורות חדשות, `<li>` ל-"• ", פענוח ישויות וצמצום שורות ריקות).
  - קבצים מצורפים: לכל `AttachmentMeta` קראו את הבייטים; `inline=true` → `MimeBodyPart` עם `Content-ID: <cid>` ו-`Content-Disposition: inline; filename=...` (Multipart/related סביב גוף ה-HTML); `inline=false` → `Content-Disposition: attachment; filename=...`. סך הכול עד 25MB (25 * 1024 * 1024) — בדקו לפני שליחה והחזירו שגיאה בעברית.
  - ה-HTML נשמר עם `<img src="cid:img-...@mailsender.local">`; אין להחליף ל-`data:` (Gmail מסיר `data:` מ-HTML). ה-UI כבר מטפל בהצגה מקומית.
- שגיאות: תרגמו לשגיאות בעברית דומות ל-`EmailService.TranslateException`: אימות נכשל (סיסמת אפליקציה/אימות דו-שלבי), נמען שנדחה, הודעה שנדחתה, SSL/רשת/פג תוקף, timeout. בדקו שכל שגיאה מוחזרת כ-`{ok:false,error}`.

### 5.3 בדיקת חיבור (`account.test`)
אותה התחברות + אימות ואז סגירה מסודרת (`QUIT`), בלי שליחת מייל. אם אין סיסמה חדשה — השתמשו בשמורה.

### 5.4 תזמון
- בכל `scheduled` יש `scheduledAt` (ISO-8601) ו-`status` (`scheduled` / `failed`).
- ב-Android אין דרישה שהאפליקציה תהיה פתוחה: השתמשו ב-WorkManager (מומלץ, גם אם דיוק מוגבל על ידי Doze) או `AlarmManager.setExactAndAllowWhileIdle` עם `POST_NOTIFICATIONS`/הרשאות מתאימות, ובדקו אם יש פריטים שהגיע זמנם (כולל אחרי הפעלה מחדש).
- אחרי כל ניסיון: הצלחה → הזיזו ל-`sent`, מחקו מ-`scheduled`, שמרו `messageId` ו-`size`, ושלחו `state`; כשל → `status="failed"`, `error`, `lastAttemptAt`, ושמרו (המשתמש יכול "נסה שוב" או "שחזור לטיוטה").
- אם ה-UI פתוח — שלחו אירוע `state` אחרי השינוי.

### 5.5 קבצים ודיאלוגים
- `backup.export`: `CreateDocument("application/json")` → כתבו JSON → החזירו `{saved:true}`; אם המשתמש ביטל `{saved:false}`.
- `backup.import`: `OpenDocument("application/json")` → קראו ופרסרו → החליפו את כל הנתונים (פרטים: `Backend.ImportBackupAsync`) → החזירו `{imported:true, state}`. סיסמה נשמרת כפי שהיא.
- `file.exportText/importText`: אותו רעיון עם MIME/types לפי `filterExt` (`csv`, `txt`, `html` וכו').
- ייצוא/שחזור צריכים לעבוד גם אם ה-Activity מושחתת/מסתובבת — החזיקו את ה-launcher ברמת Activity ושמרו `CompletableDeferred` לפי בקשה.

### 5.6 `info`
`dataDir` = נתיב תיקיית האחסון, `attachmentsDir` = תת-תיקיית attachments, `webViewVersion` = `WebSettings.getDefaultUserAgent(context)` או `WebViewCompat.getCurrentWebViewPackage(context)?.versionName`, `testMode=false` (אין מצב בדיקה ב-Android, או דגל build debug אם תרצו שרת בדיקה).

---

## 6. בדיקות מומלצות ב-Android

1. העלו את האפליקציה ל-WebView וודאו שהאשף נטען (אין שגיאות קונסול; `app.getState` מוחזר).
2. בדקו `account.test` מול שרת SMTP בדיקה (או חשבון Gmail אמיתי), ואז שמירה.
3. כתבו מייל עם: קישור, רשימה, תמונה בגוף (בחרו מהגלריה), שני קבצים מצורפים, תווית, חתימה, חשיבות גבוהה, Cc/Bcc — שלחו ובדקו ב-MIME שהתקבל: `cid:` בגוף, `Content-ID` תואם, קבצים מצורפים, קידוד עברית ונושא.
4. סגרו ופתחו מחדש את האפליקציה: טיוטה נשמרה, תמונת הגוף מוצגת, סיסמה נשמרה מוצפנת.
5. תזמנו מייל למועד קצר, סגרו את האפליקציה (או השאירו ברקע), ודאו שהשליחה התבצעה או שהסטטוס `failed` עם שגיאה ברורה.
6. ייצאו גיבוי, מחקו נתונים, שחזרו — ודאו שהסיסמה לא נפגעה ושכל הנתונים חזרו.
7. בדקו כפתור "אחורה" (Esc סוגר מודאל), סיבוב מסך, וכפתור "צור קשר" עם קישור חיצוני.

---

## 7. צ'ק-ליסט לפני פרסום ל-Play

- [ ] `android:allowBackup="false"` או החרגת קובץ הסיסמה מגיבוי אוטומטי.
- [ ] אין הרשאת `INTERNET`? — יש, ונחוצה ל-SMTP. אין הרשאת קריאת תיבה/אנשי קשר של המכשיר (האפליקציה מנהלת אנשי קשר משלה).
- [ ] `usesCleartextTraffic="false"` (החיבור הוא SSL בלבד).
- [ ] הצפנת סיסמה ב-Keystore; לא בלוגים, לא ב-`data.json`, לא בגיבוי.
- [ ] מדיניות פרטיות: האפליקציה שולחת מיילים בלבד דרך Gmail SMTP, שומרת נתונים מקומית, ואינה קוראת מיילים.
- [ ] בדיקת Google OAuth לא נדרשת כל עוד משתמשים בסיסמת אפליקציה; אם בעתיד תעברו ל-OAuth, יש להחליף רק את שכבת `account.*`/`EmailService` (ה-UI נשאר).

---

## 8. מגבלות ידועות של הממשק המשותף

- ה-UI מצפה לפעולות סינכרוניות-למראה דרך ה-Gשר (Promise לכל בקשה); כל פעולה ארוכה (SMTP, SAF, WorkManager) צריכה להיות אסינכרונית בצד Kotlin ולהחזיר תשובה כשמסתיימת.
- `desktopNotifications` קיים בהגדרות; ה-UI אינו מציג התראות מערכת כיום, כך שאין חובה לממש התראות ב-Android.
- תצוגה מקדימה של מיילים נשענת על `srcdoc` בתוך `iframe` עם `sandbox`; WebView Android תומך בכך, אך יש לבדוק שהתמונות המקומיות (`data:`) מוצגות (ברירת מחדל: כן).
- הגשר אינו מעביר קבצים בינאריים גולמיים אלא Base64 בתוך JSON (כמו ב-Windows). עבור קבצים גדולים (עד 25MB) ודאו שאין מגבלת אורך מחרוזת ב-`@JavascriptInterface`/`evaluateJavascript`; אם יש, פצלו או השתמשו ב-`WebMessagePort`.
