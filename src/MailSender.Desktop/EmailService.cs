using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using MimeKit.Utils;

namespace MailSender.Desktop;

public sealed class OutgoingMessage
{
    public List<Recipient> To { get; set; } = new();
    public List<Recipient> Cc { get; set; } = new();
    public List<Recipient> Bcc { get; set; } = new();
    public string Subject { get; set; } = "";
    public string BodyHtml { get; set; } = "";
    public List<AttachmentMeta> Attachments { get; set; } = new();
    public bool IncludeSignature { get; set; } = true;
    public string Importance { get; set; } = "normal";
}

public sealed class BuiltEmail : IDisposable
{
    public MimeMessage Message { get; init; } = null!;
    public string RenderedFragment { get; init; } = "";
    public string FullHtml { get; init; } = "";
    public long EstimatedSize { get; init; }
    public void Dispose() => Message?.Dispose();
}

public sealed class SendReceipt
{
    public string MessageId { get; init; } = "";
    public string RenderedFragment { get; init; } = "";
    public string FullHtml { get; init; } = "";
    public long EstimatedSize { get; init; }
}

public static class EmailService
{
    public const long MaxAttachmentBytes = 25L * 1024 * 1024;
    public static readonly Regex EmailRegex = new(@"^[^\s@<>()\[\],;:""\\]+@[^\s@<>()\[\],;:""\\]+\.[^\s@<>()\[\],;:""\\]{2,}$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private sealed record Endpoint(string Host, int Port, SecureSocketOptions Security, bool IsTestMode);

    private static Endpoint GetEndpoint()
    {
        var hostOverride = Environment.GetEnvironmentVariable("MAILSENDER_SMTP_HOST");
        if (string.IsNullOrWhiteSpace(hostOverride))
            return new Endpoint("smtp.gmail.com", 465, SecureSocketOptions.SslOnConnect, false);

        var host = hostOverride.Trim();
        var port = int.TryParse(Environment.GetEnvironmentVariable("MAILSENDER_SMTP_PORT"), out var p) ? p : 2525;
        var sec = (Environment.GetEnvironmentVariable("MAILSENDER_SMTP_SECURITY") ?? "none").ToLowerInvariant();
        var security = sec switch
        {
            "ssl" => SecureSocketOptions.SslOnConnect,
            "starttls" => SecureSocketOptions.StartTls,
            _ => SecureSocketOptions.None
        };
        return new Endpoint(host, port, security, true);
    }

    public static bool IsTestMode => GetEndpoint().IsTestMode;

    public static bool IsValidEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return false;
        var e = email.Trim();
        if (e.Length > 254 || !EmailRegex.IsMatch(e)) return false;
        try { return new MailboxAddress("", e).Address.Equals(e, StringComparison.OrdinalIgnoreCase); }
        catch { return false; }
    }

    public static string CleanAppPassword(string? password)
        => Regex.Replace(password ?? "", @"\s+", "");

    /// <summary>Fixed text that is appended to every outgoing email.</summary>
    public const string ServiceFooterText = "נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים";

    private static MailboxAddress ToMailbox(Recipient r)
    {
        var email = (r.Email ?? "").Trim();
        if (!IsValidEmail(email)) throw new InvalidOperationException($"כתובת המייל \"{email}\" אינה תקינה.");
        var name = (r.Name ?? "").Trim();
        return name.Length == 0 ? new MailboxAddress("", email) : new MailboxAddress(name, email);
    }

    public static BuiltEmail Build(Settings settings, OutgoingMessage m, DataStore store)
    {
        if (!IsValidEmail(settings.Email))
            throw new InvalidOperationException("כתובת השולח אינה מוגדרת או אינה תקינה. עדכן את החשבון בהגדרות.");
        var from = new MailboxAddress(string.IsNullOrWhiteSpace(settings.DisplayName) ? settings.Email : settings.DisplayName.Trim(), settings.Email.Trim());

        var message = new MimeMessage();
        message.From.Add(from);
        foreach (var r in m.To ?? new()) message.To.Add(ToMailbox(r));
        foreach (var r in m.Cc ?? new()) message.Cc.Add(ToMailbox(r));
        foreach (var r in m.Bcc ?? new()) message.Bcc.Add(ToMailbox(r));
        if (message.To.Count + message.Cc.Count + message.Bcc.Count == 0)
            throw new InvalidOperationException("יש להזין לפחות נמען אחד (אל, עותק או עותק מוסתר).");
        if (!string.IsNullOrWhiteSpace(settings.ReplyTo))
        {
            if (!IsValidEmail(settings.ReplyTo)) throw new InvalidOperationException("כתובת ה-Reply-To בהגדרות אינה תקינה.");
            message.ReplyTo.Add(new MailboxAddress("", settings.ReplyTo.Trim()));
        }

        message.Subject = string.IsNullOrWhiteSpace(m.Subject) ? "(ללא נושא)" : m.Subject.Trim();
        message.Date = DateTimeOffset.Now;
        message.MessageId = MimeUtils.GenerateMessageId();
        message.Headers.Add("X-Mailer", "DorYotze for Windows 1.1");
        var importance = m.Importance is "high" or "low" ? m.Importance : "normal";
        if (importance == "high")
        {
            message.Headers.Add("X-Priority", "1 (Highest)");
            message.Headers.Add("Importance", "high");
        }
        else if (importance == "low")
        {
            message.Headers.Add("X-Priority", "5 (Lowest)");
            message.Headers.Add("Importance", "low");
        }

        var body = string.IsNullOrWhiteSpace(m.BodyHtml) ? "<p></p>" : m.BodyHtml;
        var signature = "";
        if (m.IncludeSignature && !string.IsNullOrWhiteSpace(settings.SignatureHtml))
            signature = "<div class=\"ms-signature\" style=\"margin-top:24px;padding-top:14px;border-top:1px solid #dbe2ea\">" + settings.SignatureHtml + "</div>";
        // Only escape characters that are special in HTML. Keeping apostrophes literal keeps the footer text
        // identical to the required wording in the raw HTML as well as in the rendered mail.
        var footerHtmlText = ServiceFooterText.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");
        var footer = "<div class=\"ms-service-footer\" style=\"margin-top:18px;padding-top:10px;border-top:1px solid #dbe2ea;font-size:12px;line-height:1.6;color:#64748b;\">" + footerHtmlText + "</div>";
        var fragment = body + signature + footer;

        var font = settings.DefaultFont;
        var size = Math.Clamp(settings.DefaultFontSize, 11, 24);
        var fullHtml = "<!DOCTYPE html><html lang=\"he\" dir=\"rtl\"><head><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>" + WebUtility.HtmlEncode(message.Subject) + "</title>" +
            "<style>body{margin:0;padding:0;font-family:'" + font + "',Arial,sans-serif;font-size:" + size + "px;line-height:1.65;color:#111827;direction:rtl;text-align:right;}" +
            "p{margin:0 0 12px;}h1{font-size:26px;line-height:1.3;margin:18px 0 10px;}h2{font-size:21px;line-height:1.35;margin:16px 0 8px;}h3{font-size:17px;line-height:1.4;margin:14px 0 6px;}" +
            "blockquote{margin:12px 0;padding:8px 16px;border-right:3px solid #cbd5e1;color:#475569;background:#f8fafc;}" +
            "pre{background:#f1f5f9;padding:12px;border-radius:8px;direction:ltr;text-align:left;overflow:auto;font-family:Consolas,'Courier New',monospace;font-size:13px;}" +
            "code{font-family:Consolas,'Courier New',monospace;}a{color:#1d4ed8;}img{max-width:100%;height:auto;}ul,ol{margin:8px 0 12px;padding-right:24px;}" +
            "hr{border:0;border-top:1px solid #e2e8f0;margin:18px 0;}table{border-collapse:collapse;}td,th{padding:6px 10px;border:1px solid #e2e8f0;}</style></head><body>" +
            fragment + "</body></html>";

        var builder = new BodyBuilder
        {
            HtmlBody = fullHtml,
            TextBody = HtmlToText(fragment)
        };

        long attachmentBytes = 0;
        foreach (var meta in m.Attachments ?? new())
        {
            var stored = store.TryGetAttachmentMeta(meta.Id) ?? throw new InvalidOperationException($"הקובץ המצורף \"{meta.Name}\" חסר בדיסק. הסר אותו וצרף אותו מחדש.");
            if (stored.Inline && stored.Cid.Contains("cid:")) stored.Cid = stored.Cid.Replace("cid:", "");
            var bytes = store.ReadAttachmentBytes(stored.Id) ?? throw new InvalidOperationException($"הקובץ המצורף \"{stored.Name}\" חסר בדיסק.");
            attachmentBytes += bytes.LongLength;
            if (attachmentBytes > MaxAttachmentBytes)
                throw new InvalidOperationException("סך הקבצים המצורפים גדול מ-25MB, המגבלה של Gmail. הסר קבצים או שלח אותם בקישור.");
            var contentType = ContentType.Parse(string.IsNullOrWhiteSpace(stored.MimeType) ? "application/octet-stream" : stored.MimeType);
            if (stored.Inline && !string.IsNullOrWhiteSpace(stored.Cid))
            {
                var resource = builder.LinkedResources.Add(stored.Name, bytes, contentType);
                resource.ContentId = stored.Cid.Trim('<', '>');
            }
            else
            {
                builder.Attachments.Add(stored.Name, bytes, contentType);
            }
        }
        message.Body = builder.ToMessageBody();

        long estimated = Encoding.UTF8.GetByteCount(fullHtml) + attachmentBytes;
        return new BuiltEmail { Message = message, RenderedFragment = fragment, FullHtml = fullHtml, EstimatedSize = estimated };
    }

    public static string HtmlToText(string html)
    {
        if (string.IsNullOrWhiteSpace(html)) return "";
        var s = Regex.Replace(html, @"<(script|style)[^>]*>[\s\S]*?</\1>", "", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"<br\s*/?>", "\n", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"</(p|div|h[1-6]|li|tr|blockquote|pre)>", "\n", RegexOptions.IgnoreCase);
        // Keep a line break between adjacent blocks (for example between the body and the signature).
        s = Regex.Replace(s, @"<(div|p|h[1-6]|li|tr|blockquote|pre)\b[^>]*>", "\n", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"<li[^>]*>", "• ", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"<[^>]+>", "");
        s = WebUtility.HtmlDecode(s).Replace("\u00a0", " ");
        s = Regex.Replace(s, @"[ \t]+\n", "\n");
        s = Regex.Replace(s, @"\n{3,}", "\n\n");
        return s.Trim();
    }

    private static string TranslateException(Exception ex)
    {
        if (ex is MailKit.Security.AuthenticationException)
            return "האימות ל-Gmail נכשל. ודא שהזנת סיסמת אפליקציה בת 16 תווים (לא את סיסמת החשבון), ושהאימות הדו־שלבי פעיל בחשבון Google.";
        if (ex is SmtpCommandException sce)
        {
            if (sce.ErrorCode == SmtpErrorCode.RecipientNotAccepted)
                return "שרת Gmail דחה אחד מהנמענים. בדוק שכתובות המייל תקינות ונסה שוב.";
            if (sce.ErrorCode == SmtpErrorCode.MessageNotAccepted)
                return "שרת Gmail דחה את ההודעה. ייתכן שהתוכן או הקבצים המצורפים אינם מקובלים, או שהחשבון מוגבל לשליחה.";
            return "שרת המייל דחה את הבקשה: " + sce.Message;
        }
        if (ex is SslHandshakeException)
            return "לא ניתן ליצור חיבור מאובטח עם שרת Gmail. בדוק את החיבור לאינטרנט או את תאריך ושעת המחשב.";
        if (ex is SmtpProtocolException || ex is IOException || ex is SocketException)
            return "לא ניתן להתחבר לשרת Gmail. בדוק את החיבור לאינטרנט ונסה שוב.";
        if (ex is OperationCanceledException || ex is TimeoutException)
            return "החיבור לשרת Gmail ארך זמן רב מדי. בדוק את החיבור לאינטרנט ונסה שוב.";
        return ex.Message;
    }

    public static async Task TestConnectionAsync(string? displayName, string email, string password, CancellationToken ct = default)
    {
        var ep = GetEndpoint();
        using var client = new SmtpClient { Timeout = 30000 };
        try
        {
            await client.ConnectAsync(ep.Host, ep.Port, ep.Security, ct);
            if (client.Capabilities.HasFlag(SmtpCapabilities.Authentication))
            {
                if (string.IsNullOrEmpty(password))
                    throw new InvalidOperationException("יש להזין סיסמת אפליקציה של Google.");
                await client.AuthenticateAsync(email, password, ct);
            }
            else if (!ep.IsTestMode)
            {
                throw new InvalidOperationException("שרת Gmail לא הציע אימות. נסה שוב מאוחר יותר.");
            }
            await client.DisconnectAsync(true, ct);
        }
        catch (InvalidOperationException) { throw; }
        catch (Exception ex) { throw new InvalidOperationException(TranslateException(ex)); }
    }

    public static async Task<SendReceipt> SendAsync(Settings settings, string password, OutgoingMessage outgoing, DataStore store, CancellationToken ct = default)
    {
        var ep = GetEndpoint();
        using var built = Build(settings, outgoing, store);
        using var client = new SmtpClient { Timeout = 30000 };
        try
        {
            await client.ConnectAsync(ep.Host, ep.Port, ep.Security, ct);
            if (client.Capabilities.HasFlag(SmtpCapabilities.Authentication))
            {
                if (!ep.IsTestMode && string.IsNullOrEmpty(password))
                    throw new InvalidOperationException("לא הוגדרה סיסמת אפליקציה. עבור להגדרות > חשבון והזן סיסמת אפליקציה של Google.");
                if (!string.IsNullOrEmpty(password))
                    await client.AuthenticateAsync(settings.Email.Trim(), password, ct);
                else if (!ep.IsTestMode)
                    throw new InvalidOperationException("לא הוגדרה סיסמת אפליקציה. עבור להגדרות > חשבון והזן סיסמת אפליקציה של Google.");
            }
            else if (!ep.IsTestMode)
            {
                throw new InvalidOperationException("שרת Gmail לא הציע אימות. נסה שוב מאוחר יותר.");
            }
            await client.SendAsync(built.Message, ct);
            await client.DisconnectAsync(true, ct);
            return new SendReceipt
            {
                MessageId = built.Message.MessageId ?? "",
                RenderedFragment = built.RenderedFragment,
                FullHtml = built.FullHtml,
                EstimatedSize = built.EstimatedSize
            };
        }
        catch (InvalidOperationException) { throw; }
        catch (Exception ex) { throw new InvalidOperationException(TranslateException(ex)); }
    }
}
