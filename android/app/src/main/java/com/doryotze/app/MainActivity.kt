package com.doryotze.app

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

@SuppressLint("SetJavaScriptEnabled")
class MainActivity : AppCompatActivity(), HostUi {

    private lateinit var webView: WebView
    private lateinit var root: ViewGroup
    private lateinit var store: DataStore
    private lateinit var engine: MailEngine
    private lateinit var bridge: MailBridge
    private val assetLoader = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
        .build()

    private val startUrl = "https://appassets.androidplatform.net/assets/web/index.html"

    // ---- Pending callbacks ----
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null
    private var pendingSaf: ((String?) -> Unit)? = null
    private var pendingContactsPerm: ((Boolean) -> Unit)? = null
    private var pendingShareText: Pair<String, String>? = null
    private var pendingMailtoTo: String? = null
    private var pendingMailtoSent = false
    private var pageLoaded = false

    private val chooserLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val cb = pendingFileChooser; pendingFileChooser = null
        if (cb == null) return@registerForActivityResult
        val data = res.data
        val uris: Array<Uri>? = if (res.resultCode == RESULT_OK && data != null) {
            val clip = data.clipData
            if (clip != null && clip.itemCount > 0) Array(clip.itemCount) { clip.getItemAt(it).uri }
            else data.data?.let { arrayOf(it) }
        } else null
        cb.onReceiveValue(uris)
    }

    private val safLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val cb = pendingSaf; pendingSaf = null
        val uri = if (res.resultCode == RESULT_OK) res.data?.data?.toString() else null
        cb?.invoke(uri)
    }

    private val contactsPermLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val cb = pendingContactsPerm; pendingContactsPerm = null
        cb?.invoke(granted)
    }

    private val refreshReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) { pushStateToWeb() }
    }

    // ---------------- Lifecycle ----------------

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)
        applySystemBars()

        store = DataStore(this)
        engine = MailEngine(store, this)
        bridge = MailBridge(applicationContext, engine, this)

        root = findViewById(R.id.root)
        webView = findViewById(R.id.webView)
        setupWebView()
        applyInsets()

        handleMailto(intent)
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) webView.loadUrl(startUrl)

        // Re-arm pending scheduled sends on every app start; make sure the periodic safety net exists.
        Scheduler.channel(this)
        Scheduler.sync(this)
        DorYotzeWorker.enqueuePeriodic(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (handleMailto(intent)) maybeOpenMailto()
    }

    override fun onStart() {
        super.onStart()
        ContextCompat.registerReceiver(this, refreshReceiver, IntentFilter(ACTION_REFRESH), ContextCompat.RECEIVER_NOT_EXPORTED)
        if (pageLoaded) pushStateToWeb()
    }

    override fun onStop() {
        super.onStop()
        try { unregisterReceiver(refreshReceiver) } catch (_: Exception) { }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        try { webView.saveState(outState) } catch (_: Exception) { }
    }

    override fun onDestroy() {
        bridge.markPageGone()
        try { webView.removeJavascriptInterface("AndroidMailBridge") } catch (_: Exception) { }
        try { webView.destroy() } catch (_: Exception) { }
        super.onDestroy()
    }

    /** mailto: links from other apps open a compose window with the recipient prefilled. */
    private fun handleMailto(intent: Intent?): Boolean {
        if (intent?.action == Intent.ACTION_SENDTO && intent.dataString?.startsWith("mailto:", ignoreCase = true) == true) {
            pendingMailtoTo = intent.dataString!!.removePrefix("mailto:").substringBefore('?').ifBlank { null }
            pendingMailtoSent = false
            return pendingMailtoTo != null
        }
        return false
    }

    private fun maybeOpenMailto() {
        val to = pendingMailtoTo ?: return
        if (!pageLoaded || pendingMailtoSent) return
        try {
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('mailsender-compose-to',{detail:${JSONObject.quote(to)}}))", null)
            pendingMailtoSent = true
        } catch (_: Exception) { }
    }

    private fun pushStateToWeb() {
        if (!pageLoaded) return
        try {
            val state = JSONObject.quote(engine.stateObject().toString())
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('mailsender-message',{detail:JSON.stringify({event:'state',data:$state})}))", null)
        } catch (_: Exception) { }
    }

    // ---------------- Window & insets ----------------

    private fun applySystemBars() {
        val dark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = ContextCompat.getColor(this, R.color.window_bg)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
    }

    /**
     * Android 15+ enforces edge-to-edge, so the WebView sits behind the status bar, the navigation
     * bar and the soft keyboard. Add the missing insets as padding (never shrink the WebView).
     */
    private fun applyInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val bottom = maxOf(bars.bottom, ime.bottom)
            root.setPadding(bars.left, bars.top, bars.right, bottom)
            insets
        }
        ViewCompat.requestApplyInsets(root)
    }

    // ---------------- WebView ----------------

    private fun setupWebView() {
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.window_bg))
        val s = webView.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.setSupportZoom(false)
        s.builtInZoomControls = false
        s.displayZoomControls = false
        s.javaScriptCanOpenWindowsAutomatically = false
        s.setSupportMultipleWindows(false)
        s.setMediaPlaybackRequiresUserGesture(true)
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.cacheMode = WebSettings.LOAD_DEFAULT
        s.textZoom = Math.round(resources.configuration.fontScale * 100f)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) s.safeBrowsingEnabled = true
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        webView.addJavascriptInterface(bridge, "AndroidMailBridge")
        bridge.attachWebView(webView)

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                // The app is served from https://appassets.androidplatform.net/assets/... (assets/web).
                val res = assetLoader.shouldInterceptRequest(request.url)
                if (res != null) return res
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.host == "appassets.androidplatform.net") return false
                val scheme = url.scheme?.lowercase() ?: ""
                // In-page anchors, cid: images and data URLs stay inside the WebView.
                if (scheme == "cid" || scheme == "javascript" || scheme == "data" || scheme == "blob" || url.toString().startsWith("about:")) return false
                if (scheme == "mailto") { openIntent(url.toString()); return true }
                if (scheme == "http" || scheme == "https") { openIntent(url.toString()); return true }
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageLoaded = true
                bridge.markPageReady()
                maybeOpenMailto()
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(wv: WebView, filePathCallback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                pendingFileChooser?.onReceiveValue(null)
                pendingFileChooser = filePathCallback
                val intent = try { params.createIntent() } catch (_: Exception) {
                    Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "*/*" }
                }
                if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                try { chooserLauncher.launch(intent) } catch (e: Exception) {
                    pendingFileChooser = null
                    filePathCallback.onReceiveValue(null)
                    return false
                }
                return true
            }

            override fun onConsoleMessage(msg: ConsoleMessage): Boolean {
                if (BuildConfig.DEBUG) Log.d("DorYotzeWeb", msg.message() + " @" + msg.lineNumber() + " " + msg.sourceId())
                return true
            }
        }

        // Back gesture/button: close the top overlay first; on the home view leave the app.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ if (!window.__doryotzeCloseOverlay) return false; return !!window.__doryotzeCloseOverlay(); })()"
                ) { result ->
                    if (result != "true") finish()
                }
            }
        })
    }


    // ---------------- HostUi ----------------

    override fun pickSaveFile(suggestedName: String, mime: String, onPicked: (String?) -> Unit) {
        pendingSaf?.invoke(null)
        pendingSaf = onPicked
        try {
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = mime
                putExtra(Intent.EXTRA_TITLE, suggestedName)
            }
            safLauncher.launch(intent)
        } catch (_: Exception) {
            pendingSaf = null
            onPicked(null)
        }
    }

    override fun pickOpenFile(mime: String, onPicked: (String?) -> Unit) {
        pendingSaf?.invoke(null)
        pendingSaf = onPicked
        try {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = mime
            }
            safLauncher.launch(intent)
        } catch (_: Exception) {
            pendingSaf = null
            onPicked(null)
        }
    }

    override fun openExternal(url: String) { openIntent(url) }

    override fun shareText(subject: String, text: String) {
        try {
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, subject)
                putExtra(Intent.EXTRA_TEXT, text)
            }
            startActivity(Intent.createChooser(send, "שיתוף"))
        } catch (_: Exception) { toast("אין אפליקציה לשיתוף במכשיר.") }
    }

    override fun toast(message: String) { Toast.makeText(this, message, Toast.LENGTH_LONG).show() }

    override fun wakeWeb() {
        if (!pageLoaded) return
        try { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('mailsender-wake'))", null) } catch (_: Exception) { }
    }

    override fun requestContactsPermission(onResult: (Boolean) -> Unit) {
        val granted = ContextCompat.checkSelfPermission(this, android.Manifest.permission.READ_CONTACTS) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
        if (granted) {
            onResult(true)
            return
        }
        pendingContactsPerm?.invoke(false)
        pendingContactsPerm = onResult
        contactsPermLauncher.launch(android.Manifest.permission.READ_CONTACTS)
    }

    override fun installApk(apkFile: java.io.File) {
        try {
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.files", apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            toast("לא ניתן לפתוח את מתקין האפליקציות. בדוק הרשאת התקנה ממקורות לא ידועים.")
        }
    }

    private fun openIntent(url: String) {
        try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        catch (_: Exception) { toast("אין אפליקציה מתאימה במכשיר לפתיחת הקישור.") }
    }

    companion object {
        const val ACTION_REFRESH = "com.doryotze.app.REFRESH_STATE"
    }
}
