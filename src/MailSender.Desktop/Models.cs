using System.Text.Json;

namespace MailSender.Desktop;

public sealed class AppData
{
    public int Version { get; set; } = 1;
    public Settings Settings { get; set; } = new();
    public List<Contact> Contacts { get; set; } = new();
    public List<Label> Labels { get; set; } = new();
    public List<Draft> Drafts { get; set; } = new();
    public List<Template> Templates { get; set; } = new();
    public List<SentItem> Sent { get; set; } = new();
    public List<ScheduledItem> Scheduled { get; set; } = new();
}

public sealed class Settings
{
    public string DisplayName { get; set; } = "";
    public string Email { get; set; } = "";
    public string ReplyTo { get; set; } = "";
    public string SignatureHtml { get; set; } = "";
    public bool IncludeSignature { get; set; } = true;
    public string Theme { get; set; } = "light";
    public string Accent { get; set; } = "blue";
    public string Density { get; set; } = "comfortable";
    public string DefaultFont { get; set; } = "Arial";
    public int DefaultFontSize { get; set; } = 14;
    public string DefaultImportance { get; set; } = "normal";
    public string DefaultCc { get; set; } = "";
    public string DefaultBcc { get; set; } = "";
    public bool ConfirmSend { get; set; } = false;
    public bool AutoSave { get; set; } = true;
    public bool DesktopNotifications { get; set; } = true;
    public bool OnboardingDone { get; set; } = false;
}

public sealed class Recipient
{
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
}

public sealed class Contact
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Company { get; set; } = "";
    public string Notes { get; set; } = "";
    public List<string> LabelIds { get; set; } = new();
    public bool Favorite { get; set; }
    public string CreatedAt { get; set; } = "";
    public string UpdatedAt { get; set; } = "";
}

public sealed class Label
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Color { get; set; } = "#2563eb";
    public string Description { get; set; } = "";
    public string CreatedAt { get; set; } = "";
}

public sealed class AttachmentMeta
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public long Size { get; set; }
    public string MimeType { get; set; } = "application/octet-stream";
    public bool Inline { get; set; }
    public string Cid { get; set; } = "";
}

public sealed class Draft
{
    public string Id { get; set; } = "";
    public List<Recipient> To { get; set; } = new();
    public List<Recipient> Cc { get; set; } = new();
    public List<Recipient> Bcc { get; set; } = new();
    public string Subject { get; set; } = "";
    public string BodyHtml { get; set; } = "";
    public List<AttachmentMeta> Attachments { get; set; } = new();
    public List<string> LabelIds { get; set; } = new();
    public bool IncludeSignature { get; set; } = true;
    public string Importance { get; set; } = "normal";
    public string CreatedAt { get; set; } = "";
    public string UpdatedAt { get; set; } = "";
}

public sealed class Template
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Subject { get; set; } = "";
    public string BodyHtml { get; set; } = "";
    public List<string> LabelIds { get; set; } = new();
    public string CreatedAt { get; set; } = "";
    public string UpdatedAt { get; set; } = "";
}

public sealed class SentItem
{
    public string Id { get; set; } = "";
    public List<Recipient> To { get; set; } = new();
    public List<Recipient> Cc { get; set; } = new();
    public List<Recipient> Bcc { get; set; } = new();
    public string Subject { get; set; } = "";
    public string BodyHtml { get; set; } = "";
    public string RenderedHtml { get; set; } = "";
    public List<AttachmentMeta> Attachments { get; set; } = new();
    public List<string> LabelIds { get; set; } = new();
    public bool IncludeSignature { get; set; }
    public string Importance { get; set; } = "normal";
    public string SentAt { get; set; } = "";
    public string MessageId { get; set; } = "";
    public string Status { get; set; } = "sent";
    public long Size { get; set; }
}

public sealed class ScheduledItem
{
    public string Id { get; set; } = "";
    public List<Recipient> To { get; set; } = new();
    public List<Recipient> Cc { get; set; } = new();
    public List<Recipient> Bcc { get; set; } = new();
    public string Subject { get; set; } = "";
    public string BodyHtml { get; set; } = "";
    public List<AttachmentMeta> Attachments { get; set; } = new();
    public List<string> LabelIds { get; set; } = new();
    public bool IncludeSignature { get; set; }
    public string Importance { get; set; } = "normal";
    public string ScheduledAt { get; set; } = "";
    public string CreatedAt { get; set; } = "";
    public string Status { get; set; } = "scheduled";
    public string Error { get; set; } = "";
    public string LastAttemptAt { get; set; } = "";
}

public sealed class BridgeRequest
{
    public string Id { get; set; } = "";
    public string Method { get; set; } = "";
    public JsonElement Params { get; set; }
}

public sealed class DraftInput
{
    public string? Id { get; set; }
    public List<Recipient>? To { get; set; }
    public List<Recipient>? Cc { get; set; }
    public List<Recipient>? Bcc { get; set; }
    public string? Subject { get; set; }
    public string? BodyHtml { get; set; }
    public List<AttachmentMeta>? Attachments { get; set; }
    public List<string>? LabelIds { get; set; }
    public bool IncludeSignature { get; set; } = true;
    public string? Importance { get; set; }
}

public sealed class TemplateInput
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public string? Description { get; set; }
    public string? Subject { get; set; }
    public string? BodyHtml { get; set; }
    public List<string>? LabelIds { get; set; }
}

public sealed class ContactInput
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Company { get; set; }
    public string? Notes { get; set; }
    public List<string>? LabelIds { get; set; }
    public bool Favorite { get; set; }
}

public sealed class ImportContactsInput
{
    public List<ContactInput>? Contacts { get; set; }
}

public sealed class SendInput
{
    public string? DraftId { get; set; }
}

public sealed class ScheduleInput
{
    public string? DraftId { get; set; }
    public string? ScheduledAt { get; set; }
}

public sealed class IdInput
{
    public string? Id { get; set; }
}

public sealed class LabelInput
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public string? Color { get; set; }
    public string? Description { get; set; }
}

public sealed class LabelIdsInput
{
    public string? Id { get; set; }
    public List<string>? LabelIds { get; set; }
}

public sealed class AccountInput
{
    public string? DisplayName { get; set; }
    public string? Email { get; set; }
    public string? ReplyTo { get; set; }
    public string? AppPassword { get; set; }
}

public sealed class TestAccountInput
{
    public string? DisplayName { get; set; }
    public string? Email { get; set; }
    public string? AppPassword { get; set; }
}

public sealed class AttachmentInput
{
    public string? Name { get; set; }
    public string? MimeType { get; set; }
    public string? DataBase64 { get; set; }
    public bool Inline { get; set; }
}

public sealed class ExternalInput
{
    public string? Url { get; set; }
}

public sealed class TextFileInput
{
    public string? SuggestedName { get; set; }
    public string? Content { get; set; }
    public string? FilterName { get; set; }
    public string? FilterExt { get; set; }
}

public sealed class TextFileOpenInput
{
    public string? FilterName { get; set; }
    public string? FilterExt { get; set; }
}
