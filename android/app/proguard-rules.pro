# דואר יוצא — release rules for R8.
# The Java bridge is called from JavaScript by name: keep it and its method names.
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.doryotze.app.MailBridge { *; }

# Jakarta / Angus Mail (SMTP) uses service loaders and reflection.
-keep class org.eclipse.angus.mail.** { *; }
-keep class jakarta.mail.** { *; }
-keep class jakarta.activation.** { *; }
-keep class org.eclipse.angus.activation.** { *; }
-keep class com.sun.mail.** { *; }
-keepnames class * implements jakarta.mail.Provider
-dontwarn jakarta.activation.**
-dontwarn org.eclipse.angus.**

# Kotlin coroutines (only used transitively)
-dontwarn kotlinx.coroutines.**
-keep class kotlinx.coroutines.android.** { *; }
