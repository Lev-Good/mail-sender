# דואר יוצא (DorYotze) — שליחת מיילים ב-Gmail

אפליקציית שולחן עבודה בעברית (RTL) ל-Windows בסגנון **Windows 11** (כולל מצב בהיר וכהה) לכתיבה, עיצוב ושליחת מיילים בלבד דרך חשבון Gmail, עם **סיסמת אפליקציה** של Google. אין קבלת מיילים, אין תיבת דואר נכנס ואין קריאת הודעות.

הממשק בנוי כולו ב-HTML/CSS/JavaScript ורץ בתוך **WebView2** המובנה ב-Windows. שכבת הממשק משותפת ומותאמת להרצה בעתיד גם ב-Android WebView — ראו [docs/ANDROID.md](docs/ANDROID.md).

---

## גרסאות והורדה (v1.0.0)

| גרסה | קובץ / תיקייה | גודל | דרישות מערכת |
|---|---|---|---|
| **קובץ התקנה (מומלץ)** | `DorYotze-Setup-1.0.0.exe` | מתוך `dist\` | Windows 10/11 (64-bit) + WebView2 Runtime. כולל את סביבת ‎.NET ארוזה בפנים — אין צורך בהתקנת ‎.NET. |
| **גרסה ניידת מלאה (Full)** | `dist/DorYotze-win-x64/` | ~118.85 MB | Windows 10/11 (64-bit) + WebView2 Runtime. כוללת את סביבת ‎.NET ארוזה בפנים. |
| **גרסה קטנה / דחוסה (Slim)** | `dist/DorYotze-Slim-win-x64/` | ~10.53 MB (`DorYotze.exe` ~8.74 MB) | Windows 10/11 (64-bit) + **‎.NET 10 Desktop Runtime (x64)** + **Microsoft Edge WebView2 Runtime**. |

### מה צריך להיות מותקן במחשב כדי שהגרסה הקטנה (Slim) תרוץ?
1. **‎.NET 10 Desktop Runtime (x64)** — ניתן להוריד ישירות מ-[אתר Microsoft (.NET 10)](https://dotnet.microsoft.com/en-us/download/dotnet/10.0) (תחת "Run desktop apps" ← x64).
2. **Microsoft Edge WebView2 Runtime** — מותקן כברירת מחדל ב-Windows 11 וברוב מחשבי Windows 10. אם חסר, ניתן להוריד את ה-Evergreen Bootstrapper מ-[אתר Microsoft Edge WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).

> **טיפ:** אם אתם מעדיפים שלא להתקין ‎.NET 10 בנפרד, השתמשו ב**קובץ ההתקנה (`DorYotze-Setup-1.0.0.exe`)** או ב**גרסה המלאה (`DorYotze-win-x64`)**.

---

## הפעלה מהירה

**באמצעות קובץ ההתקנה (מומלץ):**
1. הורידו והריצו את `DorYotze-Setup-1.0.0.exe` (מעמוד ה-Releases ב-GitHub).
2. עקבו אחר אשף ההתקנה בעברית (אינו דורש הרשאות מנהל).
3. הפעילו את **דואר יוצא** מתפריט ההתחלה או משולחן העבודה.

**מצב נייד (Portable):**
1. חלצו את `DorYotze-win-x64` (או `DorYotze-Slim-win-x64`).
2. הפעילו את `DorYotze.exe`.
3. כל הנתונים (`data.json`, קבצים מצורפים, `secret.dat`, ונתוני WebView2) נשמרים בתיקיית `Data` שליד קובץ התוכנה (`DorYotze.exe`).

**הפעלה מתוך הקוד (למפתחים):**

```powershell
dotnet build src/MailSender.Desktop/MailSender.Desktop.csproj -c Debug
dotnet run --project src/MailSender.Desktop/MailSender.Desktop.csproj
```

נדרשים ‎.NET 10 SDK ו-WebView2 Runtime. לבנייה:

```powershell
# גרסה מלאה (Self-contained)
dotnet publish src/MailSender.Desktop/MailSender.Desktop.csproj -c Release -r win-x64 --self-contained true -o dist/DorYotze-win-x64

# גרסה קטנה (Framework-dependent single-file)
dotnet publish src/MailSender.Desktop/MailSender.Desktop.csproj -c Release -r win-x64 --self-contained false -p:PublishSingleFile=true -o dist/DorYotze-Slim-win-x64
```

לבניית קובץ ההתקנה (באמצעות Inno Setup 6):

```powershell
ISCC.exe scripts/DorYotze.iss
```

---

## צילומי מסך

תיקיית [`screenshots/`](screenshots/) כוללת 17 צילומי מסך של התוכנה, כולל:
- אשף היכרות (`01-onboarding.png`)
- מסך ראשי במצב בהיר וכהה (`02-home-light.png`, `14-home-dark.png`)
- כתיבת מייל במצב בהיר וכהה (`03-compose-light.png`, `15-compose-dark.png`)
- תצוגה מקדימה של מייל שנשלח כולל חתימת המערכת (`04-sent-preview.png`, `05-sent-preview-footer.png`)
- אנשי קשר, תוויות, תבניות, מתוזמנות, דואר יוצא, טיוטות (`06`–`10`, `16`)
- הגדרות: חשבון, הסבר להגדרת הודעת חופשה בג'ימייל, מראה (`11`–`13`)
- שמירת נתונים במצב נייד (`17-portable-data.png`)

---

## השגת סיסמת אפליקציה של Gmail

1. נכנסים לחשבון Google ומפעילים **אימות דו־שלבי** (אם עוד לא פעיל).
2. פותחים את [דף סיסמאות האפליקציה](https://myaccount.google.com/apppasswords) (גם מתוך האפליקציה: הגדרות ← חשבון ושליחה ← פתיחת דף סיסמאות האפליקציה).
3. נותנים שם, למשל "דואר יוצא", ולוחצים **יצירה**.
4. מעתיקים את הסיסמה בת 16 התווים. אפשר להזין אותה עם רווחים — האפליקציה מסירה אותם.
5. הסיסמה נשמרת **מוצפנת** במחשב באמצעות Windows DPAPI (למשתמש הנוכחי בלבד), בקובץ נפרד `secret.dat`, ואינה נכללת בגיבויים ואינה נשלחת לשום מקום מלבד `smtp.gmail.com`.

החיבור לשליחה: `smtp.gmail.com`, פורט 465, SSL ישיר, אימות בסיסמת האפליקציה.

---

## מה האפליקציה כוללת

### חתימה אוטומטית והודעת חופשה
- בכל מייל שנשלח נוספת באופן אוטומטי החתימה (גם ב-HTML וגם בטקסט רגיל):
  > "נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים"
- בתוך התוכנה (הגדרות ← הודעת חופשה / מענה אוטומטי) מופיע **מדריך מפורט להגדרת הודעת חופשה אוטומטית בג'ימייל**, כדי ליידע שולחים שכתובת זו מיועדת לשליחה בלבד.

### כתיבת מייל ועיצוב
- עיצוב בסגנון **Windows 11** לכל התוכנה, כולל מצב בהיר וכהה.
- נמענים בשדות **אל**, **עותק (Cc)** ו**עותק מוסתר (Bcc)** עם השלמה אוטומטית מאנשי הקשר ובדיקת תקינות.
- נושא, **חשיבות** (רגילה / גבוהה / נמוכה — נשלחת גם בכותרת `X-Priority`), **תוויות** לשיוך המייל.
- עורך עשיר מלא, **תמונות בגוף המייל** (`cid:`), **קבצים מצורפים** מרובים עד 25MB, **חתימה** אישית, **שמירה אוטומטית של טיוטות**, **אישור לפני שליחה** ו**תזמון שליחה**.

### אנשי קשר, תוויות, טיוטות ותבניות
- **אנשי קשר** עם חיפוש, סינון, וייבוא/ייצוא CSV בעברית.
- **תוויות מקומיות** עם צבע ותיאור.
- **טיוטות** ו**תבניות** מעוצבות לשימוש חוזר.

### היסטוריית שליחה, חיפוש והגדרות
- **דואר יוצא** עם תצוגה מקדימה מעוצבת בתוך האפליקציה (כולל תמונות בגוף).
- **חיפוש גלובלי** (`Ctrl+K`) בכל התוכן.
- **גיבוי ושחזור** לקובץ JSON אחד (סיסמת האפליקציה אינה נכללת מטעמי אבטחה).

---

## מקשי קיצור

| פעולה | קיצור |
|---|---|
| כתיבת מייל חדש | `Ctrl+N` |
| חיפוש גלובלי | `Ctrl+K` |
| שליחת המייל הפתוח | `Ctrl+Enter` |
| שמירת טיוטה ידנית | `Ctrl+S` |
| סגירת חלון / ביטול | `Esc` |

---

## מבנה הפרויקט

```
src/MailSender.Desktop/     מארח Windows (C# WinForms + WebView2)
  AppPaths.cs               ניהול נתיבי נתונים ומצב נייד (Data\)
  MainForm.cs               חלון, WebView2, גשר הודעות, דיאלוגים
  Backend.cs                פעולות RPC, תזמון שליחה, גיבוי ושחזור
  DataStore.cs              שמירה מקומית, DPAPI, קבצים מצורפים
  EmailService.cs           בניית MIME, חתימה ושליחה ב-SMTP של Gmail
  Models.cs                 מודלים של הנתונים
web/                        ממשק HTML/CSS/JS משותף ל-Windows ול-Android
android/                    פרויקט Android (Kotlin, WebView) — ראו docs/ANDROID-BUILD.md
dist/android/               קובצי APK מוכנים להתקנה
docs/ANDROID.md             מדריך התאמה ל-Android ומפרט הגשר
docs/ANDROID-BUILD.md       גרסת Android: בנייה, חתימה והתקנה
screenshots/                17 צילומי מסך לפרסום
scripts/DorYotze.iss        סקריפט Inno Setup לבניית קובץ ההתקנה
scripts/make_icon.py        יצירת האייקון ונכסי התמונה
```

---

## מה נבדק ומה לא

- **מצב נייד:** נבדק ונשלח מייל ממצב נייד (תיקיית `Data` ליד קובץ התוכנה).
- **גרסה קטנה (Slim):** `dist/DorYotze-Slim-win-x64/DorYotze.exe` נבדקה מול שרת SMTP מקומי.
- **קובץ התקנה:** `DorYotze-Setup-1.0.0.exe` נבנה באמצעות Inno Setup 6.7.3 ונבדק בהתקנה שקטה והפעלת התוכנה.
- **לא נבדק:** שליחה מול חשבון Gmail אמיתי עם סיסמת אפליקציה אמיתית, והרצה על Android (ראו [docs/ANDROID.md](docs/ANDROID.md)).
