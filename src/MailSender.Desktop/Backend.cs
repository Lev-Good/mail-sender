using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace MailSender.Desktop;

public sealed class Backend
{
    private readonly DataStore _store;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly Action<object> _emit;
    private readonly CancellationTokenSource _cts = new();

    /// <summary>Returns a path, or null when the user cancels. Arguments: suggested name, filter name, extension.</summary>
    public Func<string, string, string, string?>? SaveFilePicker { get; set; }
    /// <summary>Returns a path, or null when the user cancels. Arguments: filter name, extension.</summary>
    public Func<string, string, string?>? OpenFilePicker { get; set; }
    public string WebViewVersion { get; set; } = "";

    public Backend(DataStore store, Action<object> emit)
    {
        _store = store;
        _emit = emit;
    }

    private static string Now() => DateTimeOffset.Now.ToString("O");
    private static string NewId() => Guid.NewGuid().ToString("N");

    private static string Clean(string? value, int max = 2000)
    {
        var s = value ?? "";
        return s.Length > max ? s[..max] : s;
    }

    private static DateTimeOffset ParseTime(string? value)
        => DateTimeOffset.TryParse(value, null, System.Globalization.DateTimeStyles.RoundtripKind, out var dt) ? dt : DateTimeOffset.MinValue;

    private static T P<T>(JsonElement p) where T : new()
    {
        if (p.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null) return new T();
        return p.Deserialize<T>(DataStore.JsonOpts) ?? new T();
    }

    private static string RequireId(string? id, string what)
    {
        if (string.IsNullOrWhiteSpace(id)) throw new InvalidOperationException(what + " לא נמצא.");
        return id;
    }

    private object StateObject()
    {
        var d = _store.Data;
        return new
        {
            settings = d.Settings,
            contacts = d.Contacts,
            labels = d.Labels,
            drafts = d.Drafts.OrderByDescending(x => ParseTime(x.UpdatedAt)).ToList(),
            templates = d.Templates.OrderByDescending(x => ParseTime(x.UpdatedAt)).ToList(),
            sent = d.Sent.OrderByDescending(x => ParseTime(x.SentAt)).ToList(),
            scheduled = d.Scheduled.OrderBy(x => ParseTime(x.ScheduledAt)).ToList(),
            hasPassword = _store.HasPassword,
            info = new
            {
                version = "1.1.0",
                dataDir = _store.DataDir,
                attachmentsDir = _store.AttachmentsDir,
                portable = _store.IsPortable,
                webViewVersion = WebViewVersion,
                testMode = EmailService.IsTestMode
            }
        };
    }

    private void Emit() => _emit(StateObject());

    // ---------- Validation helpers ----------

    private static List<Recipient> CleanRecipients(IEnumerable<Recipient>? list)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<Recipient>();
        foreach (var r in list ?? Enumerable.Empty<Recipient>())
        {
            if (r == null) continue;
            var email = (r.Email ?? "").Trim();
            if (email.Length == 0) continue;
            if (!EmailService.IsValidEmail(email)) throw new InvalidOperationException($"כתובת המייל \"{email}\" אינה תקינה.");
            if (!seen.Add(email)) continue;
            result.Add(new Recipient { Name = Clean(r.Name, 160).Trim(), Email = email });
        }
        return result;
    }

    private static List<Recipient> CloneRecipients(IEnumerable<Recipient> list)
        => list.Select(r => new Recipient { Name = r.Name, Email = r.Email }).ToList();

    private List<string> CleanLabelIds(IEnumerable<string>? ids)
    {
        var valid = new HashSet<string>(_store.Data.Labels.Select(l => l.Id));
        return (ids ?? Enumerable.Empty<string>()).Where(id => !string.IsNullOrWhiteSpace(id) && valid.Contains(id)).Distinct().ToList();
    }

    private List<AttachmentMeta> ResolveAttachmentRefs(IEnumerable<AttachmentMeta>? refs)
    {
        var result = new List<AttachmentMeta>();
        var seen = new HashSet<string>();
        foreach (var r in refs ?? Enumerable.Empty<AttachmentMeta>())
        {
            if (r == null || string.IsNullOrWhiteSpace(r.Id) || !seen.Add(r.Id)) continue;
            var meta = _store.TryGetAttachmentMeta(r.Id) ?? throw new InvalidOperationException($"הקובץ המצורף \"{r.Name}\" חסר בדיסק. הסר אותו וצרף אותו מחדש.");
            result.Add(meta);
        }
        return result;
    }

    private HashSet<string> ReferencedAttachmentIds()
    {
        var ids = new HashSet<string>();
        var d = _store.Data;
        foreach (var x in d.Drafts) foreach (var a in x.Attachments ?? new()) ids.Add(a.Id);
        foreach (var x in d.Sent) foreach (var a in x.Attachments ?? new()) ids.Add(a.Id);
        foreach (var x in d.Scheduled) foreach (var a in x.Attachments ?? new()) ids.Add(a.Id);
        return ids;
    }

    private int CleanupOrphanAttachments()
    {
        var referenced = ReferencedAttachmentIds();
        var removed = 0;
        foreach (var meta in _store.GetAllAttachmentMetas())
        {
            if (referenced.Contains(meta.Id)) continue;
            _store.DeleteAttachment(meta.Id);
            removed++;
        }
        return removed;
    }

    private List<AttachmentMeta> CloneAttachments(List<AttachmentMeta> source, ref string html)
    {
        var result = new List<AttachmentMeta>();
        foreach (var a in source ?? new())
        {
            var copy = _store.CopyAttachment(a);
            if (a.Inline && !string.IsNullOrWhiteSpace(a.Cid))
                html = html.Replace("cid:" + a.Cid, "cid:" + copy.Cid);
            result.Add(copy);
        }
        return result;
    }

    private void DeleteAttachments(IEnumerable<AttachmentMeta> attachments)
    {
        foreach (var a in attachments ?? Enumerable.Empty<AttachmentMeta>()) _store.DeleteAttachment(a.Id);
    }

    private Draft FindDraft(string? id)
    {
        var draftId = RequireId(id, "הטיוטה");
        return _store.Data.Drafts.FirstOrDefault(x => x.Id == draftId)
            ?? throw new InvalidOperationException("הטיוטה לא נמצאה. ייתכן שהיא נשלחה או נמחקה.");
    }

    private Template FindTemplate(string? id)
    {
        var tid = RequireId(id, "התבנית");
        return _store.Data.Templates.FirstOrDefault(x => x.Id == tid)
            ?? throw new InvalidOperationException("התבנית לא נמצאה. ייתכן שהיא נמחקה.");
    }

    private ScheduledItem FindScheduled(string? id)
    {
        var sid = RequireId(id, "ההודעה המתוזמנת");
        return _store.Data.Scheduled.FirstOrDefault(x => x.Id == sid)
            ?? throw new InvalidOperationException("ההודעה המתוזמנת לא נמצאה. ייתכן שהיא נשלחה או בוטלה.");
    }

    private static OutgoingMessage ToOutgoing(Draft d) => new()
    {
        To = CloneRecipients(d.To), Cc = CloneRecipients(d.Cc), Bcc = CloneRecipients(d.Bcc),
        Subject = d.Subject, BodyHtml = d.BodyHtml, Attachments = d.Attachments.ToList(),
        IncludeSignature = d.IncludeSignature, Importance = d.Importance
    };

    private static OutgoingMessage ToOutgoing(ScheduledItem d) => new()
    {
        To = CloneRecipients(d.To), Cc = CloneRecipients(d.Cc), Bcc = CloneRecipients(d.Bcc),
        Subject = d.Subject, BodyHtml = d.BodyHtml, Attachments = d.Attachments.ToList(),
        IncludeSignature = d.IncludeSignature, Importance = d.Importance
    };

    // ---------- Request handling ----------

    public async Task<object> HandleAsync(string method, JsonElement p, CancellationToken ct = default)
    {
        switch (method)
        {
            case "app.getState":
                return StateObject();
            case "account.test":
                return await TestAccountAsync(p, ct);
            case "shell.openExternal":
                OpenExternal(P<ExternalInput>(p));
                return new { ok = true };
            case "app.openDataFolder":
                OpenDataFolder();
                return new { ok = true };
            case "file.exportText":
                return await ExportTextAsync(p);
            case "file.importText":
                return ImportText(p);
            case "backup.export":
                return await ExportBackupAsync();
            case "backup.import":
                return await ImportBackupAsync();
        }

        await _gate.WaitAsync(ct);
        try
        {
            switch (method)
            {
                case "settings.save": return SaveSettings(p);
                case "account.save": return SaveAccount(p);
                case "account.clearPassword":
                    _store.ClearPassword();
                    return StateObject();
                case "contacts.save": return SaveContact(p);
                case "contacts.delete": return DeleteContact(p);
                case "contacts.import": return ImportContacts(p);
                case "labels.save": return SaveLabel(p);
                case "labels.delete": return DeleteLabel(p);
                case "drafts.save": return SaveDraft(p);
                case "drafts.delete": return DeleteDraft(p);
                case "drafts.duplicate": return DuplicateDraft(p);
                case "templates.save": return SaveTemplate(p);
                case "templates.delete": return DeleteTemplate(p);
                case "templates.duplicate": return DuplicateTemplate(p);
                case "attachments.save": return SaveAttachment(p);
                case "attachments.read": return ReadAttachment(p);
                case "attachments.delete": return DeleteAttachment(p);
                case "email.send": return await SendDraftAsync(p, ct);
                case "email.schedule": return ScheduleDraft(p);
                case "scheduled.cancel": return CancelScheduled(p);
                case "scheduled.sendNow": return await SendScheduledNowAsync(p, ct);
                case "scheduled.toDraft": return ScheduledToDraft(p);
                case "sent.delete": return DeleteSent(p);
                case "sent.updateLabels": return UpdateSentLabels(p);
                case "sent.toDraft": return SentToDraft(p);
                case "maintenance.cleanupAttachments":
                    var removed = CleanupOrphanAttachments();
                    return new { state = StateObject(), removed };
                case "maintenance.clearSent": return ClearSent();
                case "maintenance.clearDrafts": return ClearDrafts();
                case "maintenance.resetAll": return ResetAll();
                default:
                    throw new InvalidOperationException("פעולה לא מוכרת: " + method);
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    // ---------- Account ----------

    private async Task<object> TestAccountAsync(JsonElement p, CancellationToken ct)
    {
        var inc = P<TestAccountInput>(p);
        var email = (inc.Email ?? "").Trim();
        if (!EmailService.IsValidEmail(email)) throw new InvalidOperationException("יש להזין כתובת Gmail תקינה.");
        var password = EmailService.CleanAppPassword(inc.AppPassword);
        if (password.Length == 0) password = _store.PasswordForHost;
        if (!EmailService.IsTestMode && password.Length == 0)
            throw new InvalidOperationException("יש להזין סיסמת אפליקציה של Google.");
        await EmailService.TestConnectionAsync(inc.DisplayName, email, password, ct);
        var message = EmailService.IsTestMode ? "החיבור לשרת הבדיקה עבר בהצלחה." : "החיבור ל-Gmail והאימות עברו בהצלחה. אפשר לשלוח מיילים.";
        return new { ok = true, message };
    }

    private object SaveAccount(JsonElement p)
    {
        var inc = P<AccountInput>(p);
        var d = _store.Data;
        var email = (inc.Email ?? "").Trim();
        var replyTo = (inc.ReplyTo ?? "").Trim();
        if (!EmailService.IsValidEmail(email)) throw new InvalidOperationException("יש להזין כתובת Gmail תקינה.");
        if (replyTo.Length > 0 && !EmailService.IsValidEmail(replyTo)) throw new InvalidOperationException("כתובת ה-Reply-To אינה תקינה.");
        var password = EmailService.CleanAppPassword(inc.AppPassword);
        if (password.Length > 0 && !EmailService.IsTestMode && password.Length != 16)
            throw new InvalidOperationException("סיסמת אפליקציה של Google חייבת להכיל 16 תווים. אפשר להזין אותה עם רווחים.");
        var emailChanged = !d.Settings.Email.Trim().Equals(email, StringComparison.OrdinalIgnoreCase);
        d.Settings.Email = email;
        d.Settings.DisplayName = Clean(inc.DisplayName, 120).Trim();
        d.Settings.ReplyTo = replyTo;
        d.Settings.OnboardingDone = true;
        if (password.Length > 0) _store.SavePassword(password);
        else if (emailChanged) _store.ClearPassword();
        _store.Save();
        return StateObject();
    }

    private object SaveSettings(JsonElement p)
    {
        var inc = P<Settings>(p);
        if (!string.IsNullOrWhiteSpace(inc.Email) && !EmailService.IsValidEmail(inc.Email))
            throw new InvalidOperationException("כתובת השולח בהגדרות אינה תקינה.");
        if (!string.IsNullOrWhiteSpace(inc.ReplyTo) && !EmailService.IsValidEmail(inc.ReplyTo))
            throw new InvalidOperationException("כתובת ה-Reply-To אינה תקינה.");
        var d = _store.Data;
        inc.Email = (inc.Email ?? "").Trim();
        inc.ReplyTo = (inc.ReplyTo ?? "").Trim();
        inc.DisplayName = (inc.DisplayName ?? "").Trim();
        d.Settings = inc;
        DataStore.Normalize(d);
        _store.Save();
        return StateObject();
    }

    // ---------- Contacts ----------

    private object SaveContact(JsonElement p)
    {
        var inc = P<ContactInput>(p);
        var email = (inc.Email ?? "").Trim();
        if (!EmailService.IsValidEmail(email)) throw new InvalidOperationException("יש להזין כתובת מייל תקינה.");
        var d = _store.Data;
        var id = inc.Id ?? "";
        var existing = d.Contacts.FirstOrDefault(c => c.Id == id);
        if (d.Contacts.Any(c => c.Id != id && c.Email.Equals(email, StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException("כבר קיים איש קשר עם כתובת המייל הזו.");
        var now = Now();
        var name = Clean(inc.Name, 160).Trim();
        if (name.Length == 0) name = email.Split('@')[0];
        if (existing == null)
        {
            existing = new Contact { Id = NewId(), CreatedAt = now };
            d.Contacts.Insert(0, existing);
        }
        existing.Name = name;
        existing.Email = email;
        existing.Phone = Clean(inc.Phone, 60).Trim();
        existing.Company = Clean(inc.Company, 160).Trim();
        existing.Notes = Clean(inc.Notes, 4000);
        existing.LabelIds = CleanLabelIds(inc.LabelIds);
        existing.Favorite = inc.Favorite;
        existing.UpdatedAt = now;
        _store.Save();
        return StateObject();
    }

    private object DeleteContact(JsonElement p)
    {
        var id = RequireId(P<IdInput>(p).Id, "איש הקשר");
        var removed = _store.Data.Contacts.RemoveAll(c => c.Id == id);
        if (removed == 0) throw new InvalidOperationException("איש הקשר לא נמצא.");
        _store.Save();
        return StateObject();
    }

    private object ImportContacts(JsonElement p)
    {
        var inc = P<ImportContactsInput>(p);
        var d = _store.Data;
        var emails = new HashSet<string>(d.Contacts.Select(c => c.Email), StringComparer.OrdinalIgnoreCase);
        var now = Now();
        int added = 0, skipped = 0;
        foreach (var c in inc.Contacts ?? new())
        {
            var email = (c?.Email ?? "").Trim();
            if (!EmailService.IsValidEmail(email) || emails.Contains(email)) { skipped++; continue; }
            var name = Clean(c!.Name, 160).Trim();
            if (name.Length == 0) name = email.Split('@')[0];
            d.Contacts.Add(new Contact
            {
                Id = NewId(), Name = name, Email = email, Phone = Clean(c.Phone, 60).Trim(),
                Company = Clean(c.Company, 160).Trim(), Notes = Clean(c.Notes, 4000),
                LabelIds = new(), Favorite = c.Favorite, CreatedAt = now, UpdatedAt = now
            });
            emails.Add(email);
            added++;
        }
        if (added > 0) _store.Save();
        return new { state = StateObject(), added, skipped };
    }

    // ---------- Labels ----------

    private object SaveLabel(JsonElement p)
    {
        var inc = P<LabelInput>(p);
        var name = Clean(inc.Name, 40).Trim();
        if (name.Length == 0) throw new InvalidOperationException("יש להזין שם לתווית.");
        var color = (inc.Color ?? "").Trim();
        if (!Regex.IsMatch(color, "^#[0-9a-fA-F]{6}$")) throw new InvalidOperationException("צבע התווית אינו תקין.");
        var d = _store.Data;
        var id = inc.Id ?? "";
        if (d.Labels.Any(l => l.Id != id && l.Name.Equals(name, StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException("כבר קיימת תווית בשם הזה.");
        var label = d.Labels.FirstOrDefault(l => l.Id == id);
        if (label == null)
        {
            label = new Label { Id = NewId(), CreatedAt = Now() };
            d.Labels.Add(label);
        }
        label.Name = name;
        label.Color = color;
        label.Description = Clean(inc.Description, 300).Trim();
        _store.Save();
        return StateObject();
    }

    private object DeleteLabel(JsonElement p)
    {
        var id = RequireId(P<IdInput>(p).Id, "התווית");
        var d = _store.Data;
        if (d.Labels.RemoveAll(l => l.Id == id) == 0) throw new InvalidOperationException("התווית לא נמצאה.");
        foreach (var c in d.Contacts) c.LabelIds.Remove(id);
        foreach (var x in d.Drafts) x.LabelIds.Remove(id);
        foreach (var x in d.Templates) x.LabelIds.Remove(id);
        foreach (var x in d.Sent) x.LabelIds.Remove(id);
        foreach (var x in d.Scheduled) x.LabelIds.Remove(id);
        _store.Save();
        return StateObject();
    }

    // ---------- Drafts ----------

    private object SaveDraft(JsonElement p)
    {
        var inc = P<DraftInput>(p);
        var d = _store.Data;
        var now = Now();
        var body = Clean(inc.BodyHtml, 5_000_000);
        if (Encoding.UTF8.GetByteCount(body) > 4_800_000) throw new InvalidOperationException("תוכן המייל גדול מדי. הסר תמונות או תוכן מיותר.");
        var to = CleanRecipients(inc.To);
        var cc = CleanRecipients(inc.Cc);
        var bcc = CleanRecipients(inc.Bcc);
        var attachments = ResolveAttachmentRefs(inc.Attachments);
        var labelIds = CleanLabelIds(inc.LabelIds);
        var subject = Clean(inc.Subject, 1000);
        var importance = inc.Importance is "high" or "low" ? inc.Importance! : "normal";

        Draft? draft = null;
        if (!string.IsNullOrWhiteSpace(inc.Id))
        {
            draft = d.Drafts.FirstOrDefault(x => x.Id == inc.Id)
                ?? throw new InvalidOperationException("הטיוטה לא נמצאה. ייתכן שהיא נשלחה או נמחקה.");
        }
        if (draft == null)
        {
            draft = new Draft { Id = NewId(), CreatedAt = now };
            d.Drafts.Insert(0, draft);
        }
        draft.To = to; draft.Cc = cc; draft.Bcc = bcc;
        draft.Subject = subject; draft.BodyHtml = body;
        draft.Attachments = attachments; draft.LabelIds = labelIds;
        draft.IncludeSignature = inc.IncludeSignature; draft.Importance = importance;
        draft.UpdatedAt = now;
        _store.Save();
        return new { state = StateObject(), draftId = draft.Id };
    }

    private object DeleteDraft(JsonElement p)
    {
        var draft = FindDraft(P<IdInput>(p).Id);
        DeleteAttachments(draft.Attachments);
        _store.Data.Drafts.Remove(draft);
        _store.Save();
        return StateObject();
    }

    private object DuplicateDraft(JsonElement p)
    {
        var src = FindDraft(P<IdInput>(p).Id);
        var html = src.BodyHtml;
        var attachments = CloneAttachments(src.Attachments, ref html);
        var now = Now();
        var copy = new Draft
        {
            Id = NewId(), To = CloneRecipients(src.To), Cc = CloneRecipients(src.Cc), Bcc = CloneRecipients(src.Bcc),
            Subject = src.Subject, BodyHtml = html, Attachments = attachments, LabelIds = src.LabelIds.ToList(),
            IncludeSignature = src.IncludeSignature, Importance = src.Importance, CreatedAt = now, UpdatedAt = now
        };
        _store.Data.Drafts.Insert(0, copy);
        _store.Save();
        return StateObject();
    }

    // ---------- Templates ----------

    private object SaveTemplate(JsonElement p)
    {
        var inc = P<TemplateInput>(p);
        var name = Clean(inc.Name, 160).Trim();
        if (name.Length == 0) throw new InvalidOperationException("יש להזין שם לתבנית.");
        var body = Clean(inc.BodyHtml, 5_000_000);
        if (Encoding.UTF8.GetByteCount(body) > 4_800_000) throw new InvalidOperationException("תוכן התבנית גדול מדי.");
        var d = _store.Data;
        var now = Now();
        Template? tpl = null;
        if (!string.IsNullOrWhiteSpace(inc.Id))
            tpl = d.Templates.FirstOrDefault(t => t.Id == inc.Id) ?? throw new InvalidOperationException("התבנית לא נמצאה.");
        if (tpl == null)
        {
            tpl = new Template { Id = NewId(), CreatedAt = now };
            d.Templates.Insert(0, tpl);
        }
        tpl.Name = name;
        tpl.Description = Clean(inc.Description, 600).Trim();
        tpl.Subject = Clean(inc.Subject, 1000);
        tpl.BodyHtml = body;
        tpl.LabelIds = CleanLabelIds(inc.LabelIds);
        tpl.UpdatedAt = now;
        _store.Save();
        return StateObject();
    }

    private object DeleteTemplate(JsonElement p)
    {
        var tpl = FindTemplate(P<IdInput>(p).Id);
        _store.Data.Templates.Remove(tpl);
        _store.Save();
        return StateObject();
    }

    private object DuplicateTemplate(JsonElement p)
    {
        var src = FindTemplate(P<IdInput>(p).Id);
        var now = Now();
        var copy = new Template
        {
            Id = NewId(), Name = (src.Name + " (עותק)").Trim(), Description = src.Description, Subject = src.Subject,
            BodyHtml = src.BodyHtml, LabelIds = src.LabelIds.ToList(), CreatedAt = now, UpdatedAt = now
        };
        _store.Data.Templates.Insert(0, copy);
        _store.Save();
        return StateObject();
    }

    // ---------- Attachment upload (called while composing) ----------

    private object SaveAttachment(JsonElement p)
    {
        var inc = P<AttachmentInput>(p);
        byte[] bytes;
        try { bytes = Convert.FromBase64String(inc.DataBase64 ?? ""); }
        catch { throw new InvalidOperationException("לא ניתן לקרוא את הקובץ שנבחר."); }
        if (bytes.Length == 0) throw new InvalidOperationException("הקובץ ריק ולא ניתן לצרף אותו.");
        if (bytes.LongLength > EmailService.MaxAttachmentBytes)
            throw new InvalidOperationException("קובץ בודד גדול מ-25MB, המגבלה של Gmail.");
        return _store.StoreAttachment(inc.Name, inc.MimeType, bytes, inc.Inline);
    }

    private object ReadAttachment(JsonElement p)
    {
        var id = P<IdInput>(p).Id;
        var meta = _store.TryGetAttachmentMeta(id) ?? throw new InvalidOperationException("הקובץ המצורף לא נמצא.");
        var bytes = _store.ReadAttachmentBytes(meta.Id) ?? throw new InvalidOperationException("הקובץ המצורף חסר בדיסק.");
        return new { id = meta.Id, name = meta.Name, mimeType = meta.MimeType, dataBase64 = Convert.ToBase64String(bytes) };
    }

    private object DeleteAttachment(JsonElement p)
    {
        var id = P<IdInput>(p).Id;
        if (string.IsNullOrWhiteSpace(id)) return new { ok = true };
        // Never delete a file that is still referenced by a saved draft, sent item or scheduled message.
        if (ReferencedAttachmentIds().Contains(id)) return new { ok = true, kept = true };
        _store.DeleteAttachment(id);
        return new { ok = true };
    }

    // ---------- Sending ----------

    private async Task<object> SendDraftAsync(JsonElement p, CancellationToken ct)
    {
        var draft = FindDraft(P<SendInput>(p).DraftId);
        var d = _store.Data;
        var receipt = await EmailService.SendAsync(d.Settings, _store.PasswordForHost, ToOutgoing(draft), _store, ct);
        var sent = new SentItem
        {
            Id = NewId(), To = CloneRecipients(draft.To), Cc = CloneRecipients(draft.Cc), Bcc = CloneRecipients(draft.Bcc),
            Subject = draft.Subject, BodyHtml = draft.BodyHtml, RenderedHtml = receipt.RenderedFragment,
            Attachments = draft.Attachments.ToList(), LabelIds = draft.LabelIds.ToList(),
            IncludeSignature = draft.IncludeSignature, Importance = draft.Importance, SentAt = Now(),
            MessageId = receipt.MessageId, Status = "sent", Size = receipt.EstimatedSize
        };
        d.Sent.Insert(0, sent);
        d.Drafts.Remove(draft);
        _store.Save();
        return new { state = StateObject(), sent, sentId = sent.Id };
    }

    private object ScheduleDraft(JsonElement p)
    {
        var inc = P<ScheduleInput>(p);
        var draft = FindDraft(inc.DraftId);
        if (!DateTimeOffset.TryParse(inc.ScheduledAt, null, System.Globalization.DateTimeStyles.RoundtripKind, out var when))
            throw new InvalidOperationException("המועד שנבחר אינו תקין.");
        if (when <= DateTimeOffset.Now.AddSeconds(20))
            throw new InvalidOperationException("המועד שנבחר כבר עבר או קרוב מדי. בחר מועד עתידי.");
        var d = _store.Data;
        if (!EmailService.IsValidEmail(d.Settings.Email))
            throw new InvalidOperationException("יש להגדיר כתובת שולח לפני תזמון שליחה.");
        if (!EmailService.IsTestMode && !_store.HasPassword)
            throw new InvalidOperationException("יש להגדיר סיסמת אפליקציה לפני תזמון שליחה.");
        var item = new ScheduledItem
        {
            Id = NewId(), To = CloneRecipients(draft.To), Cc = CloneRecipients(draft.Cc), Bcc = CloneRecipients(draft.Bcc),
            Subject = draft.Subject, BodyHtml = draft.BodyHtml, Attachments = draft.Attachments.ToList(),
            LabelIds = draft.LabelIds.ToList(), IncludeSignature = draft.IncludeSignature, Importance = draft.Importance,
            ScheduledAt = when.ToString("O"), CreatedAt = Now(), Status = "scheduled", Error = ""
        };
        d.Scheduled.Add(item);
        d.Drafts.Remove(draft);
        _store.Save();
        return new { state = StateObject(), scheduled = item, scheduledId = item.Id };
    }

    private object CancelScheduled(JsonElement p)
    {
        var item = FindScheduled(P<IdInput>(p).Id);
        DeleteAttachments(item.Attachments);
        _store.Data.Scheduled.Remove(item);
        _store.Save();
        return StateObject();
    }

    private object ScheduledToDraft(JsonElement p)
    {
        var item = FindScheduled(P<IdInput>(p).Id);
        var d = _store.Data;
        var now = Now();
        var draft = new Draft
        {
            Id = NewId(), To = CloneRecipients(item.To), Cc = CloneRecipients(item.Cc), Bcc = CloneRecipients(item.Bcc),
            Subject = item.Subject, BodyHtml = item.BodyHtml, Attachments = item.Attachments.ToList(),
            LabelIds = item.LabelIds.ToList(), IncludeSignature = item.IncludeSignature, Importance = item.Importance,
            CreatedAt = now, UpdatedAt = now
        };
        d.Drafts.Insert(0, draft);
        d.Scheduled.Remove(item);
        _store.Save();
        return new { state = StateObject(), draftId = draft.Id };
    }

    private async Task<(SentItem? sent, string? error)> AttemptScheduledAsync(ScheduledItem item, CancellationToken ct)
    {
        try
        {
            var d = _store.Data;
            var receipt = await EmailService.SendAsync(d.Settings, _store.PasswordForHost, ToOutgoing(item), _store, ct);
            var sent = new SentItem
            {
                Id = NewId(), To = CloneRecipients(item.To), Cc = CloneRecipients(item.Cc), Bcc = CloneRecipients(item.Bcc),
                Subject = item.Subject, BodyHtml = item.BodyHtml, RenderedHtml = receipt.RenderedFragment,
                Attachments = item.Attachments.ToList(), LabelIds = item.LabelIds.ToList(),
                IncludeSignature = item.IncludeSignature, Importance = item.Importance, SentAt = Now(),
                MessageId = receipt.MessageId, Status = "sent", Size = receipt.EstimatedSize
            };
            d.Sent.Insert(0, sent);
            d.Scheduled.Remove(item);
            _store.Save();
            return (sent, null);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            return (null, null);
        }
        catch (Exception ex)
        {
            item.Status = "failed";
            item.Error = Clean(ex.Message, 900);
            item.LastAttemptAt = Now();
            _store.Save();
            return (null, ex.Message);
        }
    }

    private async Task<object> SendScheduledNowAsync(JsonElement p, CancellationToken ct)
    {
        var item = FindScheduled(P<IdInput>(p).Id);
        var (sent, error) = await AttemptScheduledAsync(item, ct);
        Emit();
        if (error != null) throw new InvalidOperationException(error);
        return new { state = StateObject(), sent, sentId = sent?.Id };
    }

    // ---------- Sent ----------

    private SentItem FindSent(string? id)
    {
        var sid = RequireId(id, "המייל שנשלח");
        return _store.Data.Sent.FirstOrDefault(x => x.Id == sid)
            ?? throw new InvalidOperationException("המייל שנשלח לא נמצא. ייתכן שהוא נמחק.");
    }

    private object DeleteSent(JsonElement p)
    {
        var item = FindSent(P<IdInput>(p).Id);
        DeleteAttachments(item.Attachments);
        _store.Data.Sent.Remove(item);
        _store.Save();
        return StateObject();
    }

    private object UpdateSentLabels(JsonElement p)
    {
        var inc = P<LabelIdsInput>(p);
        var item = FindSent(inc.Id);
        item.LabelIds = CleanLabelIds(inc.LabelIds);
        _store.Save();
        return StateObject();
    }

    private object SentToDraft(JsonElement p)
    {
        var item = FindSent(P<IdInput>(p).Id);
        var html = item.BodyHtml;
        var attachments = CloneAttachments(item.Attachments, ref html);
        var now = Now();
        var draft = new Draft
        {
            Id = NewId(), To = CloneRecipients(item.To), Cc = CloneRecipients(item.Cc), Bcc = CloneRecipients(item.Bcc),
            Subject = item.Subject, BodyHtml = html, Attachments = attachments, LabelIds = item.LabelIds.ToList(),
            IncludeSignature = item.IncludeSignature, Importance = item.Importance, CreatedAt = now, UpdatedAt = now
        };
        _store.Data.Drafts.Insert(0, draft);
        _store.Save();
        return new { state = StateObject(), draftId = draft.Id };
    }

    // ---------- Maintenance ----------

    private object ClearSent()
    {
        var d = _store.Data;
        foreach (var item in d.Sent) DeleteAttachments(item.Attachments);
        d.Sent.Clear();
        _store.Save();
        return StateObject();
    }

    private object ClearDrafts()
    {
        var d = _store.Data;
        foreach (var item in d.Drafts) DeleteAttachments(item.Attachments);
        d.Drafts.Clear();
        _store.Save();
        return StateObject();
    }

    private object ResetAll()
    {
        foreach (var meta in _store.GetAllAttachmentMetas()) _store.DeleteAttachment(meta.Id);
        _store.ClearPassword();
        _store.ReplaceData(new AppData());
        return StateObject();
    }

    // ---------- Scheduler ----------

    public void StartScheduler() => _ = Task.Run(SchedulerLoopAsync);

    public void Stop() => _cts.Cancel();

    private async Task SchedulerLoopAsync()
    {
        while (!_cts.IsCancellationRequested)
        {
            try { await ProcessDueScheduledAsync(_cts.Token); }
            catch (OperationCanceledException) { break; }
            catch { /* keep the scheduler alive; errors are stored per item */ }
            try { await Task.Delay(7000, _cts.Token); }
            catch { break; }
        }
    }

    private async Task ProcessDueScheduledAsync(CancellationToken ct)
    {
        var changed = false;
        await _gate.WaitAsync(ct);
        try
        {
            var due = _store.Data.Scheduled
                .Where(x => x.Status == "scheduled" && ParseTime(x.ScheduledAt) <= DateTimeOffset.Now)
                .OrderBy(x => ParseTime(x.ScheduledAt)).ToList();
            foreach (var item in due)
            {
                if (ct.IsCancellationRequested) break;
                await AttemptScheduledAsync(item, ct);
                changed = true;
            }
        }
        finally { _gate.Release(); }
        if (changed) Emit();
    }

    // ---------- Files, backup, shell ----------

    private static void OpenExternal(ExternalInput inc)
    {
        var url = (inc.Url ?? "").Trim();
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
            throw new InvalidOperationException("אפשר לפתוח רק קישורי אינטרנט מאובטחים.");
        Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
    }

    private void OpenDataFolder()
    {
        var psi = new ProcessStartInfo { FileName = "explorer.exe", UseShellExecute = true };
        psi.ArgumentList.Add(_store.DataDir);
        Process.Start(psi);
    }

    private string PickSavePath(string suggestedName, string filterName, string ext)
    {
        var picker = SaveFilePicker ?? throw new InvalidOperationException("שמירת קבצים אינה זמינה כרגע.");
        return picker(suggestedName, filterName, ext) ?? "";
    }

    private string PickOpenPath(string filterName, string ext)
    {
        var picker = OpenFilePicker ?? throw new InvalidOperationException("פתיחת קבצים אינה זמינה כרגע.");
        return picker(filterName, ext) ?? "";
    }

    private async Task<object> ExportTextAsync(JsonElement p)
    {
        var inc = P<TextFileInput>(p);
        var ext = Regex.Replace(inc.FilterExt ?? "txt", "[^a-zA-Z0-9]", "");
        if (ext.Length == 0) ext = "txt";
        var path = PickSavePath(Clean(inc.SuggestedName, 120) is { Length: > 0 } n ? n : "export." + ext, string.IsNullOrWhiteSpace(inc.FilterName) ? "קובץ " + ext.ToUpperInvariant() : inc.FilterName!, ext);
        if (string.IsNullOrEmpty(path)) return new { saved = false };
        await File.WriteAllTextAsync(path, inc.Content ?? "", new UTF8Encoding(true));
        return new { saved = true, path };
    }

    private object ImportText(JsonElement p)
    {
        var inc = P<TextFileOpenInput>(p);
        var ext = Regex.Replace(inc.FilterExt ?? "txt", "[^a-zA-Z0-9]", "");
        var path = PickOpenPath(string.IsNullOrWhiteSpace(inc.FilterName) ? "קובץ " + ext.ToUpperInvariant() : inc.FilterName!, ext.Length == 0 ? "txt" : ext);
        if (string.IsNullOrEmpty(path)) return new { opened = false, content = (string?)null, fileName = (string?)null };
        return new { opened = true, content = File.ReadAllText(path, Encoding.UTF8), fileName = Path.GetFileName(path) };
    }

    private sealed class BackupFile
    {
        public string Format { get; set; } = "";
        public int Version { get; set; } = 1;
        public string ExportedAt { get; set; } = "";
        public AppData Data { get; set; } = new();
        public List<BackupAttachment> Attachments { get; set; } = new();
    }

    private sealed class BackupAttachment
    {
        public AttachmentMeta Meta { get; set; } = new();
        public string DataBase64 { get; set; } = "";
    }

    private BackupFile BuildBackup()
    {
        var backup = new BackupFile
        {
            Format = "mailsender-backup",
            Version = 1,
            ExportedAt = Now(),
            Data = _store.Data
        };
        foreach (var id in ReferencedAttachmentIds())
        {
            var meta = _store.TryGetAttachmentMeta(id);
            var bytes = _store.ReadAttachmentBytes(id);
            if (meta == null || bytes == null) continue;
            backup.Attachments.Add(new BackupAttachment { Meta = meta, DataBase64 = Convert.ToBase64String(bytes) });
        }
        return backup;
    }

    private async Task<object> ExportBackupAsync()
    {
        BackupFile backup;
        await _gate.WaitAsync();
        try { backup = BuildBackup(); }
        finally { _gate.Release(); }
        var path = PickSavePath("mail-sender-backup-" + DateTime.Now.ToString("yyyyMMdd-HHmm") + ".json", "גיבוי מלא", "json");
        if (string.IsNullOrEmpty(path)) return new { saved = false };
        var json = JsonSerializer.Serialize(backup, DataStore.JsonOpts);
        await File.WriteAllTextAsync(path, json, new UTF8Encoding(false));
        return new { saved = true, path };
    }

    private async Task<object> ImportBackupAsync()
    {
        var path = PickOpenPath("גיבוי מלא", "json");
        if (string.IsNullOrEmpty(path)) return new { imported = false };
        BackupFile? backup;
        try
        {
            backup = JsonSerializer.Deserialize<BackupFile>(await File.ReadAllTextAsync(path, Encoding.UTF8), DataStore.JsonOpts);
        }
        catch { throw new InvalidOperationException("קובץ הגיבוי אינו תקין או שאינו קריא."); }
        if (backup == null || backup.Format != "mailsender-backup" || backup.Data == null)
            throw new InvalidOperationException("הקובץ שנבחר אינו גיבוי של דואר יוצא.");

        await _gate.WaitAsync();
        try
        {
            var attachments = backup.Attachments ?? new();
            if (attachments.Count > 5000) throw new InvalidOperationException("קובץ הגיבוי מכיל יותר מדי קבצים מצורפים.");
            foreach (var att in attachments)
            {
                if (att?.Meta == null || string.IsNullOrWhiteSpace(att.Meta.Id) || !Regex.IsMatch(att.Meta.Id, "^[a-f0-9]{32}$"))
                    throw new InvalidOperationException("קובץ הגיבוי פגום: מזהה קובץ מצורף אינו תקין.");
                byte[] bytes;
                try { bytes = Convert.FromBase64String(att.DataBase64 ?? ""); }
                catch { throw new InvalidOperationException("קובץ הגיבוי פגום: תוכן קובץ מצורף אינו תקין."); }
                _store.WriteAttachmentRaw(att.Meta, bytes);
            }
            var oldEmail = _store.Data.Settings.Email;
            DataStore.Normalize(backup.Data);
            var passwordDropped = false;
            if (!oldEmail.Trim().Equals(backup.Data.Settings.Email.Trim(), StringComparison.OrdinalIgnoreCase) && _store.HasPassword)
            {
                _store.ClearPassword();
                passwordDropped = true;
            }
            _store.ReplaceData(backup.Data);
            CleanupOrphanAttachments();
            var warning = passwordDropped
                ? "הגיבוי שוחזר. כתובת השולח השתנתה והסיסמה לא נכללה בגיבוי — יש להזין סיסמת אפליקציה מחדש."
                : "הגיבוי שוחזר בהצלחה. סיסמת האפליקציה אינה נכללת בגיבויים.";
            return new { imported = true, state = StateObject(), warning };
        }
        finally { _gate.Release(); }
    }
}
