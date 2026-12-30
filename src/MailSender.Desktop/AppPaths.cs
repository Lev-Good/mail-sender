namespace MailSender.Desktop;

/// <summary>
/// Resolves where the app keeps its data. In normal mode data lives in %APPDATA%\MailSender.
/// In portable mode (a portable.flag file beside the exe, running from a removable drive,
/// or MAILSENDER_PORTABLE=1) every file is kept in a Data folder beside the exe.
/// </summary>
public static class AppPaths
{
    public const string PortableFlagName = "portable.flag";

    public static string BaseDir =>
        Path.GetFullPath(AppContext.BaseDirectory)
            .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);

    public static bool IsPortable
    {
        get
        {
            var env = Environment.GetEnvironmentVariable("MAILSENDER_PORTABLE")?.Trim();
            if (!string.IsNullOrEmpty(env))
            {
                if (env is "1" or "true" or "TRUE" or "yes" or "on") return true;
                if (env is "0" or "false" or "FALSE" or "no" or "off") return false;
            }
            try
            {
                if (File.Exists(Path.Combine(BaseDir, PortableFlagName))) return true;
            }
            catch { /* ignore unreadable locations */ }
            try
            {
                var root = Path.GetPathRoot(BaseDir);
                if (!string.IsNullOrEmpty(root))
                    return new DriveInfo(root).DriveType == DriveType.Removable;
            }
            catch { /* ignore drives we cannot query */ }
            return false;
        }
    }

    public static string DataDir
    {
        get
        {
            var custom = Environment.GetEnvironmentVariable("MAILSENDER_DATA_DIR");
            if (!string.IsNullOrWhiteSpace(custom)) return Path.GetFullPath(custom);
            return IsPortable
                ? Path.Combine(BaseDir, "Data")
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "MailSender");
        }
    }

    public static string WebViewDataDir
    {
        get
        {
            var custom = Environment.GetEnvironmentVariable("MAILSENDER_WEBVIEW_DIR");
            if (!string.IsNullOrWhiteSpace(custom)) return Path.GetFullPath(custom);
            return IsPortable
                ? Path.Combine(DataDir, "WebView2")
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MailSender", "WebView2");
        }
    }
}
