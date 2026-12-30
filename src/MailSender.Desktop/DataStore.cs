using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace MailSender.Desktop;

/// <summary>
/// Local storage for the Windows host. All data stays on this computer.
/// The Gmail app password is encrypted with Windows DPAPI (current user only)
/// and is stored separately from the regular data file.
/// </summary>
public sealed class DataStore
{
    public static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false
    };

    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("MailSender.GmailAppPassword.v1");
    private static readonly Regex IdRegex = new("^[a-f0-9]{32}$", RegexOptions.Compiled);

    private readonly string _dataFile;
    private readonly string _secretFile;
    private string _password = "";

    public string DataDir { get; }
    public string AttachmentsDir { get; }
    public bool IsPortable => AppPaths.IsPortable;
    public AppData Data { get; private set; } = new();
    public bool HasPassword => !string.IsNullOrEmpty(_password);
    public string PasswordForHost => _password;

    public DataStore()
    {
        DataDir = AppPaths.DataDir;
        AttachmentsDir = Path.Combine(DataDir, "attachments");
        _dataFile = Path.Combine(DataDir, "data.json");
        _secretFile = Path.Combine(DataDir, "secret.dat");
        Directory.CreateDirectory(DataDir);
        Directory.CreateDirectory(AttachmentsDir);
        Load();
    }

    public void Load()
    {
        try
        {
            if (File.Exists(_dataFile))
            {
                var json = File.ReadAllText(_dataFile, Encoding.UTF8);
                var loaded = JsonSerializer.Deserialize<AppData>(json, JsonOpts);
                if (loaded != null) Data = loaded;
            }
        }
        catch
        {
            // A damaged data file must not block the app from starting.
            // Keep the damaged file next to the data so the user can recover it.
            try
            {
                if (File.Exists(_dataFile))
                    File.Copy(_dataFile, _dataFile + ".damaged-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"), true);
            }
            catch { /* ignore */ }
            Data = new AppData();
        }
        Normalize(Data);
        LoadPassword();
    }

    public void Save()
    {
        Normalize(Data);
        var json = JsonSerializer.Serialize(Data, JsonOpts);
        var tmp = _dataFile + ".tmp";
        File.WriteAllText(tmp, json, new UTF8Encoding(false));
        File.Move(tmp, _dataFile, true);
    }

    public void ReplaceData(AppData data)
    {
        Normalize(data);
        Data = data;
        Save();
    }

    private static string Clean(string? value, int max = 20000)
    {
        var s = value ?? "";
        return s.Length > max ? s[..max] : s;
    }

    public static void Normalize(AppData d)
    {
        d.Version = 1;
        d.Settings ??= new Settings();
        var s = d.Settings;
        s.DisplayName = Clean(s.DisplayName, 120).Trim();
        s.Email = Clean(s.Email, 254).Trim();
        s.ReplyTo = Clean(s.ReplyTo, 254).Trim();
        s.SignatureHtml = Clean(s.SignatureHtml, 300000);
        if (s.Theme is not ("light" or "dark" or "system")) s.Theme = "light";
        if (s.Accent is not ("blue" or "violet" or "teal" or "rose" or "amber" or "slate")) s.Accent = "blue";
        if (s.Density is not ("comfortable" or "compact")) s.Density = "comfortable";
        if (s.DefaultFont is not ("Arial" or "Segoe UI" or "Tahoma" or "David" or "Gisha" or "Times New Roman" or "Courier New")) s.DefaultFont = "Arial";
        if (s.DefaultFontSize < 11 || s.DefaultFontSize > 24) s.DefaultFontSize = 14;
        if (s.DefaultImportance is not ("normal" or "high" or "low")) s.DefaultImportance = "normal";
        s.DefaultCc = Clean(s.DefaultCc, 2000);
        s.DefaultBcc = Clean(s.DefaultBcc, 2000);

        d.Contacts ??= new();
        d.Labels ??= new();
        d.Drafts ??= new();
        d.Templates ??= new();
        d.Sent ??= new();
        d.Scheduled ??= new();

        var now = DateTimeOffset.Now.ToString("O");
        var labelIds = new HashSet<string>(d.Labels.Select(l => l.Id));

        d.Labels.RemoveAll(l => string.IsNullOrWhiteSpace(l.Id));
        foreach (var l in d.Labels)
        {
            l.Name = Clean(l.Name, 60).Trim();
            l.Color = Clean(l.Color, 16).Trim();
            l.Description = Clean(l.Description, 300).Trim();
            l.CreatedAt = string.IsNullOrWhiteSpace(l.CreatedAt) ? now : l.CreatedAt;
        }

        d.Contacts.RemoveAll(c => string.IsNullOrWhiteSpace(c.Id));
        foreach (var c in d.Contacts)
        {
            c.Name = Clean(c.Name, 160).Trim();
            c.Email = Clean(c.Email, 254).Trim();
            c.Phone = Clean(c.Phone, 60).Trim();
            c.Company = Clean(c.Company, 160).Trim();
            c.Notes = Clean(c.Notes, 4000);
            c.LabelIds = (c.LabelIds ?? new()).Where(labelIds.Contains).Distinct().ToList();
            c.CreatedAt = string.IsNullOrWhiteSpace(c.CreatedAt) ? now : c.CreatedAt;
            c.UpdatedAt = string.IsNullOrWhiteSpace(c.UpdatedAt) ? c.CreatedAt : c.UpdatedAt;
        }

        d.Drafts.RemoveAll(x => string.IsNullOrWhiteSpace(x.Id));
        foreach (var x in d.Drafts)
        {
            x.Subject = Clean(x.Subject, 1000);
            x.BodyHtml = Clean(x.BodyHtml, 5_000_000);
            x.To ??= new(); x.Cc ??= new(); x.Bcc ??= new();
            x.Attachments ??= new(); x.LabelIds = (x.LabelIds ?? new()).Where(labelIds.Contains).Distinct().ToList();
            if (x.Importance is not ("normal" or "high" or "low")) x.Importance = "normal";
            x.CreatedAt = string.IsNullOrWhiteSpace(x.CreatedAt) ? now : x.CreatedAt;
            x.UpdatedAt = string.IsNullOrWhiteSpace(x.UpdatedAt) ? x.CreatedAt : x.UpdatedAt;
        }

        d.Templates.RemoveAll(x => string.IsNullOrWhiteSpace(x.Id));
        foreach (var x in d.Templates)
        {
            x.Name = Clean(x.Name, 160).Trim();
            x.Description = Clean(x.Description, 600).Trim();
            x.Subject = Clean(x.Subject, 1000);
            x.BodyHtml = Clean(x.BodyHtml, 5_000_000);
            x.LabelIds = (x.LabelIds ?? new()).Where(labelIds.Contains).Distinct().ToList();
            x.CreatedAt = string.IsNullOrWhiteSpace(x.CreatedAt) ? now : x.CreatedAt;
            x.UpdatedAt = string.IsNullOrWhiteSpace(x.UpdatedAt) ? x.CreatedAt : x.UpdatedAt;
        }

        d.Sent.RemoveAll(x => string.IsNullOrWhiteSpace(x.Id));
        foreach (var x in d.Sent)
        {
            x.Subject = Clean(x.Subject, 1000);
            x.BodyHtml = Clean(x.BodyHtml, 5_000_000);
            x.RenderedHtml = Clean(string.IsNullOrEmpty(x.RenderedHtml) ? x.BodyHtml : x.RenderedHtml, 5_500_000);
            x.To ??= new(); x.Cc ??= new(); x.Bcc ??= new();
            x.Attachments ??= new(); x.LabelIds = (x.LabelIds ?? new()).Where(labelIds.Contains).Distinct().ToList();
            if (x.Importance is not ("normal" or "high" or "low")) x.Importance = "normal";
            x.Status = string.IsNullOrWhiteSpace(x.Status) ? "sent" : x.Status;
            x.MessageId = Clean(x.MessageId, 300);
            x.SentAt = string.IsNullOrWhiteSpace(x.SentAt) ? now : x.SentAt;
        }

        d.Scheduled.RemoveAll(x => string.IsNullOrWhiteSpace(x.Id));
        foreach (var x in d.Scheduled)
        {
            x.Subject = Clean(x.Subject, 1000);
            x.BodyHtml = Clean(x.BodyHtml, 5_000_000);
            x.To ??= new(); x.Cc ??= new(); x.Bcc ??= new();
            x.Attachments ??= new(); x.LabelIds = (x.LabelIds ?? new()).Where(labelIds.Contains).Distinct().ToList();
            if (x.Importance is not ("normal" or "high" or "low")) x.Importance = "normal";
            if (x.Status is not ("scheduled" or "failed")) x.Status = "failed";
            x.Error = Clean(x.Error, 1000);
            if (x.Status == "failed" && string.IsNullOrEmpty(x.Error)) x.Error = "השליחה המתוזמנת נכשלה.";
            x.CreatedAt = string.IsNullOrWhiteSpace(x.CreatedAt) ? now : x.CreatedAt;
        }
    }

    // ---------- Password (Windows DPAPI) ----------

    private void LoadPassword()
    {
        _password = "";
        try
        {
            if (!File.Exists(_secretFile)) return;
            var protectedBytes = Convert.FromBase64String(File.ReadAllText(_secretFile, Encoding.UTF8).Trim());
            var plain = ProtectedData.Unprotect(protectedBytes, Entropy, DataProtectionScope.CurrentUser);
            _password = Encoding.UTF8.GetString(plain);
        }
        catch
        {
            _password = "";
        }
    }

    public void SavePassword(string password)
    {
        var plain = Encoding.UTF8.GetBytes(password);
        var protectedBytes = ProtectedData.Protect(plain, Entropy, DataProtectionScope.CurrentUser);
        File.WriteAllText(_secretFile, Convert.ToBase64String(protectedBytes), new UTF8Encoding(false));
        _password = password;
    }

    public void ClearPassword()
    {
        _password = "";
        try { if (File.Exists(_secretFile)) File.Delete(_secretFile); } catch { /* ignore */ }
    }

    // ---------- Attachments ----------

    private static bool ValidId(string? id) => !string.IsNullOrEmpty(id) && IdRegex.IsMatch(id);

    private string BinPath(string id) => Path.Combine(AttachmentsDir, id + ".bin");
    private string MetaPath(string id) => Path.Combine(AttachmentsDir, id + ".json");

    private static string CleanFileName(string? name)
    {
        var n = Path.GetFileName((name ?? "").Replace('\\', '/'));
        foreach (var ch in Path.GetInvalidFileNameChars()) n = n.Replace(ch, '_');
        n = n.Trim().TrimEnd('.');
        if (string.IsNullOrWhiteSpace(n)) n = "attachment";
        return n.Length > 180 ? n[..180] : n;
    }

    private static string CleanMime(string? mime)
    {
        if (string.IsNullOrWhiteSpace(mime) || !Regex.IsMatch(mime, @"^[\w.+-]+/[\w.+-]+$")) return "application/octet-stream";
        return mime.Length > 120 ? "application/octet-stream" : mime;
    }

    public AttachmentMeta StoreAttachment(string? name, string? mimeType, byte[] bytes, bool inline)
    {
        var id = Guid.NewGuid().ToString("N");
        var meta = new AttachmentMeta
        {
            Id = id,
            Name = CleanFileName(name),
            Size = bytes.LongLength,
            MimeType = CleanMime(mimeType),
            Inline = inline,
            Cid = inline ? $"img-{id}@mailsender.local" : ""
        };
        File.WriteAllBytes(BinPath(id), bytes);
        File.WriteAllText(MetaPath(id), JsonSerializer.Serialize(meta, JsonOpts), new UTF8Encoding(false));
        return meta;
    }

    public AttachmentMeta? TryGetAttachmentMeta(string? id)
    {
        if (!ValidId(id)) return null;
        try
        {
            if (!File.Exists(BinPath(id!)) || !File.Exists(MetaPath(id!))) return null;
            var meta = JsonSerializer.Deserialize<AttachmentMeta>(File.ReadAllText(MetaPath(id!), Encoding.UTF8), JsonOpts);
            if (meta == null) return null;
            meta.Id = id!;
            var info = new FileInfo(BinPath(id!));
            meta.Size = info.Length;
            meta.Name = CleanFileName(meta.Name);
            meta.MimeType = CleanMime(meta.MimeType);
            if (!meta.Inline) meta.Cid = "";
            else if (string.IsNullOrWhiteSpace(meta.Cid)) meta.Cid = $"img-{id}@mailsender.local";
            return meta;
        }
        catch { return null; }
    }

    public byte[]? ReadAttachmentBytes(string id)
    {
        if (!ValidId(id)) return null;
        var path = BinPath(id);
        return File.Exists(path) ? File.ReadAllBytes(path) : null;
    }

    public AttachmentMeta CopyAttachment(AttachmentMeta source)
    {
        var id = Guid.NewGuid().ToString("N");
        var copy = new AttachmentMeta
        {
            Id = id,
            Name = source.Name,
            Size = source.Size,
            MimeType = source.MimeType,
            Inline = source.Inline,
            Cid = source.Inline ? $"img-{id}@mailsender.local" : ""
        };
        var bytes = ReadAttachmentBytes(source.Id) ?? throw new InvalidOperationException($"הקובץ המצורף \"{source.Name}\" חסר בדיסק.");
        File.WriteAllBytes(BinPath(id), bytes);
        File.WriteAllText(MetaPath(id), JsonSerializer.Serialize(copy, JsonOpts), new UTF8Encoding(false));
        copy.Size = bytes.LongLength;
        return copy;
    }

    public void DeleteAttachment(string? id)
    {
        if (!ValidId(id)) return;
        try { if (File.Exists(BinPath(id!))) File.Delete(BinPath(id!)); } catch { /* ignore */ }
        try { if (File.Exists(MetaPath(id!))) File.Delete(MetaPath(id!)); } catch { /* ignore */ }
    }

    public List<AttachmentMeta> GetAllAttachmentMetas()
    {
        var result = new List<AttachmentMeta>();
        foreach (var file in Directory.EnumerateFiles(AttachmentsDir, "*.json"))
        {
            var id = Path.GetFileNameWithoutExtension(file);
            var meta = TryGetAttachmentMeta(id);
            if (meta != null) result.Add(meta);
        }
        return result;
    }

    public void WriteAttachmentRaw(AttachmentMeta meta, byte[] bytes)
    {
        if (!ValidId(meta.Id)) throw new InvalidOperationException("מזהה קובץ מצורף לא תקין בגיבוי.");
        File.WriteAllBytes(BinPath(meta.Id), bytes);
        File.WriteAllText(MetaPath(meta.Id), JsonSerializer.Serialize(meta, JsonOpts), new UTF8Encoding(false));
    }
}
