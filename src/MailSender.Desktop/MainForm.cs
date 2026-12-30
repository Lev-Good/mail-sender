using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MailSender.Desktop;

public sealed class MainForm : Form
{
    private readonly WebView2 _webView = new();
    private readonly DataStore _store = new();
    private readonly Backend _backend;
    private readonly string _wwwroot;
    private bool _initializing;

    public MainForm()
    {
        Text = "דואר יוצא — שליחת מיילים ב-Gmail";
        ClientSize = new Size(1440, 900);
        MinimumSize = new Size(1040, 680);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(243, 243, 243);
        RightToLeft = RightToLeft.Yes;
        RightToLeftLayout = false;

        var iconPath = Path.Combine(AppContext.BaseDirectory, "app.ico");
        if (File.Exists(iconPath))
        {
            try { Icon = new Icon(iconPath); } catch { /* try the icon embedded in the exe below */ }
        }
        if (Icon == null)
        {
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { /* keep the default icon */ }
        }

        _wwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        _backend = new Backend(_store, EmitState)
        {
            SaveFilePicker = PickSaveFile,
            OpenFilePicker = PickOpenFile
        };

        _webView.Dock = DockStyle.Fill;
        _webView.DefaultBackgroundColor = Color.FromArgb(243, 243, 243);
        Controls.Add(_webView);

        Shown += async (_, _) => await InitializeWebViewAsync();
        FormClosing += (_, _) => _backend.Stop();
    }

    private async Task InitializeWebViewAsync()
    {
        if (_initializing) return;
        _initializing = true;
        try
        {
            var userDataFolder = AppPaths.WebViewDataDir;
            Directory.CreateDirectory(userDataFolder);
            _backend.WebViewVersion = CoreWebView2Environment.GetAvailableBrowserVersionString();
            var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder, new CoreWebView2EnvironmentOptions());
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDevToolsEnabled = Environment.GetEnvironmentVariable("MAILSENDER_DEVTOOLS") == "1";
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = true;
            core.Settings.IsZoomControlEnabled = true;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.SetVirtualHostNameToFolderMapping("app.local", _wwwroot, CoreWebView2HostResourceAccessKind.Allow);

            core.WebMessageReceived += OnWebMessageReceived;
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                OpenExternalSafe(e.Uri);
            };
            core.NavigationStarting += (_, e) =>
            {
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) return;
                if (uri.Host.Equals("app.local", StringComparison.OrdinalIgnoreCase)) return;
                e.Cancel = true;
                OpenExternalSafe(e.Uri);
            };
            core.PermissionRequested += (_, e) =>
            {
                e.State = e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead
                    ? CoreWebView2PermissionState.Allow
                    : CoreWebView2PermissionState.Deny;
            };

            _backend.StartScheduler();
            core.Navigate("https://app.local/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(this,
                "לא ניתן להפעיל את מנוע התצוגה של Windows (WebView2).\n\n" +
                "ודא שמותקן Microsoft Edge WebView2 Runtime (הוא מותקן כברירת מחדל ב-Windows 11).\n\n" +
                "פרטים: " + ex.Message,
                "דואר יוצא — שגיאה בהפעלה", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private static void OpenExternalSafe(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return;
        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp) return;
        try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch { /* ignore */ }
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        BridgeRequest? req;
        try
        {
            // The page posts a JSON string. WebView2 exposes it either as a JSON string literal
            // (WebMessageAsJson) or as the original string (TryGetWebMessageAsString).
            string raw;
            try { raw = e.TryGetWebMessageAsString(); }
            catch { raw = e.WebMessageAsJson; }
            if (raw.Length > 0 && raw[0] == '"') raw = JsonSerializer.Deserialize<string>(raw) ?? raw;
            req = JsonSerializer.Deserialize<BridgeRequest>(raw, DataStore.JsonOpts);
        }
        catch { return; }
        if (req == null || string.IsNullOrEmpty(req.Id)) return;

        try
        {
            var result = await _backend.HandleAsync(req.Method, req.Params);
            PostMessage(new { id = req.Id, ok = true, result });
        }
        catch (Exception ex)
        {
            PostMessage(new { id = req.Id, ok = false, error = ex.Message });
        }
    }

    private void PostMessage(object payload)
    {
        if (IsDisposed || _webView.IsDisposed || _webView.CoreWebView2 == null) return;
        try
        {
            var json = JsonSerializer.Serialize(payload, DataStore.JsonOpts);
            _webView.CoreWebView2.PostWebMessageAsJson(json);
        }
        catch { /* the window may be closing */ }
    }

    private void EmitState(object state)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            try { BeginInvoke(new Action(() => EmitState(state))); } catch { /* closing */ }
            return;
        }
        PostMessage(new { @event = "state", data = state });
    }

    private string? PickSaveFile(string suggestedName, string filterName, string ext)
    {
        // Automation hook for the end-to-end tests. It has no effect in normal use.
        var testDir = Environment.GetEnvironmentVariable("MAILSENDER_TEST_SAVE_DIR");
        if (!string.IsNullOrWhiteSpace(testDir))
        {
            Directory.CreateDirectory(testDir);
            return Path.Combine(testDir, Path.GetFileName(suggestedName));
        }
        using var dlg = new SaveFileDialog
        {
            Title = "שמירה בשם",
            FileName = suggestedName,
            Filter = $"{filterName} (*.{ext})|*.{ext}|כל הקבצים (*.*)|*.*",
            DefaultExt = ext,
            AddExtension = true,
            OverwritePrompt = true,
            RestoreDirectory = true
        };
        return dlg.ShowDialog(this) == DialogResult.OK ? dlg.FileName : null;
    }

    private string? PickOpenFile(string filterName, string ext)
    {
        // Automation hook for the end-to-end tests. It has no effect in normal use.
        var testFile = Environment.GetEnvironmentVariable("MAILSENDER_TEST_OPEN_" + ext.ToUpperInvariant());
        if (!string.IsNullOrWhiteSpace(testFile)) return testFile;
        using var dlg = new OpenFileDialog
        {
            Title = "בחירת קובץ",
            Filter = $"{filterName} (*.{ext})|*.{ext}|כל הקבצים (*.*)|*.*",
            CheckFileExists = true,
            Multiselect = false,
            RestoreDirectory = true
        };
        return dlg.ShowDialog(this) == DialogResult.OK ? dlg.FileName : null;
    }
}
