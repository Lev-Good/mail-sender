# דואר יוצא לאנדרואיד — בנייה והתקנה

גרסת Android של דואר יוצא (1.1.0) ארוזה ב-`android/` ומשתמשת באותה שכבת ממשק כמו גרסת Windows: התיקייה `web/` מועתקת ל-`assets/web` בכל בנייה (משימת `syncWebAssets`), והממשק רץ ב-WebView מול גשר Kotlin (`AndroidMailBridge`).

## מה יש במערכת

| רכיב | קובץ | תיאור |
|---|---|---|
| ממשק | `assets/web/index.html` | ה-UI המשותף (RTL, עברית) דרך `https://appassets.androidplatform.net/assets/web/` |
| גשר | `MailBridge.kt` | `@JavascriptInterface` בשם `AndroidMailBridge` + תשובות `mailsender-message` |
| לוגיקה | `MailEngine.kt` | פורט של `Backend.cs` — כל שיטות ה-RPC |
| אחסון | `DataStore.kt` | `filesDir/MailSender/data.json` + `attachments/<id>.bin|json`; הסיסמה מוצפנת AES-256-GCM במפתח Android Keystore (`secret.dat.json`) |
| שליחה | `EmailService.kt` | Gmail SMTP SSL 465 (Angus/Jakarta Mail), אימות סיסמת אפליקציה, אותה חתימה ואותו נוסח קבוע בתחתית בכל מייל |
| תזמון | `ScheduledReceiver.kt` | AlarmManager לכל פריט + WorkManager מחזורי (15 דקות) כגיבוי אחרי הפעלה מחדש; התראות תוצאה |
| מסך | `MainActivity.kt` | WebView מאובטח, SAF לייצוא/ייבוא קבצים וגיבויים, פתיחת קישורים בדפדפן, כפתור "חזרה" שסוגר שכבות קודם |

הרשאות: `INTERNET`, `ACCESS_NETWORK_STATE` (ו-WorkManager מוסיף `WAKE_LOCK`/`RECEIVE_BOOT_COMPLETED`/`FOREGROUND_SERVICE`). `allowBackup=false`, `usesCleartextTraffic=false`. `minSdk 24` (Android 7), `targetSdk 36`.

## בנייה

דרישות: JDK 17+ (נבנה עם JDK 21), Gradle 8.14.3 (או חדש יותר), ו-Android SDK עם `platforms;android-36` ו-`build-tools;36.0.0` (`ANDROID_HOME`).

```bash
cd android
gradle assembleDebug        # debug (חתום במפתח דיבאג, מתאים להתקנה ישירה)
gradle testDebugUnitTest    # בדיקות יחידה ללוגיקת המייל (JVM)
gradle assembleRelease      # release מוקטן (R8), חתימה ידנית
```

אפשר ליצור סקריפט wrapper עם `gradle wrapper --gradle-version 8.14.3` בתיקיית `android/`.

הערה: שם התיקייה בעברית; ב-Windows ה-Android Gradle Plugin דורש את `android.overridePathCheck=true` (כבר ב-`gradle.properties`). אם הבנייה עדיין נכשלת — העתיקו את `android/` ואת `web/` לתיקייה באנגלית.

חתימת release:

```bash
keytool -genkeypair -keystore doryotze.keystore -alias doryotze -keyalg RSA -keysize 2048 -validity 10000
zipalign -f -p 4 app-release-unsigned.apk aligned.apk
apksigner sign --ks doryotze.keystore --ks-key-alias doryotze --out DorYotze-1.1.0-android.apk aligned.apk
apksigner verify --print-certs DorYotze-1.1.0-android.apk
```

הקובץ המוכן נמצא ב-`dist/android/DorYotze-1.1.0-android.apk` — release מוקטן וחתום במפתח מקומי לצורכי הבנייה (ראו הערות). לצדו `DorYotze-1.1.0-android-debug.apk` לבדיקות.

## התקנה על המכשיר

1. העבירו את קובץ ה-APK לטלפון (כבל USB, Google Drive וכו').
2. פתחו אותו, ואשרו "התקנה ממקורות לא ידועים" עבור האפליקציה שדרכה פותחים (קבצים / Chrome).
3. פתחו את "דואר יוצא", הזינו כתובת Gmail וסיסמת אפליקציה בת 16 תווים (myaccount.google.com/apppasswords), ואשרו שליחת מייל בדיקה.

## מה נבדק ומה לא

נבדק (בבנייה על Windows):
- `assembleDebug` ו-`assembleRelease` עוברים; ה-APK נחתם ונבדק ב-`apksigner verify`.
- `testDebugUnitTest`: 10 בדיקות — 5 ללוגיקת המייל (`HtmlToTextTest.kt`) ו-5 לזרימות המלאות מול שרת בדיקה מקומי (`LocalSmtpTest.kt`): חשבון ואימות, אנשי קשר/תוויות/טיוטות/תבניות, שליחה אמיתית ב-SMTP לשרת `scripts/e2e/smtp_server.py` (עם קובץ `.eml` שנבדק לתחתית הקבועה ול-`X-Mailer`), תזמון/כשל/שליחה-עכשיו, גיבוי ושחזור. הבדיקות עוברות כשה-sink פועל; בלעדיו הן מדלגות.
- `dotnet build` של גרסת Windows — 0 שגיאות.
- `aapt2 dump badging`: חבילה `com.doryotze.app`, גרסה 1.1.0, `minSdk 24`, `targetSdk 36`, תווית "דואר יוצא".

לא נבדק:
- הרצה על מכשיר או אמולטור אמיתי (לא היה זמין בסביבה זו) — ודאו שהמסכים, המקלדת הרכה, כפתור "חזרה" ובחירת הקבצים עובדים בפועל.
- שליחה מול חשבון Gmail אמיתי עם סיסמת אפליקציה.
- שליחה מתוזמנת בזמן אמת (AlarmManager/WorkManager) והתראות.

## הערות

- קובץ `data.json` וקבצי המצורפים תואמים לפורמט של גרסת Windows (אותם שמות שדות). גיבוי שמיוצא מ-Windows ניתן לשחזור ב-Android ולהפך; הסיסמה אינה נכללת בגיבוי.
- ה-APK ב-`dist/android/` חתום במפתח לוקאלי שנוצר לצורך הבנייה (`/tmp/da-tools/keys` אינו נשמר בפרויקט). להפצה רחבה — צרו keystore משלכם ושמרו אותו בסוד.
- כפתור "חזרה" ב-Android סוגר קודם חלונות/מגירות פתוחים ואז יוצא מהאפליקציה; קישורי `http/https` נפתחים בדפדפן, וקישורי `mailto:` פותחים כתיבה עם נמען ממולא.
- ה-APK תומך גם בפתיחת כתיבת מייל מ-`mailto:` של אפליקציות אחרות (`ACTION_SENDTO`).
