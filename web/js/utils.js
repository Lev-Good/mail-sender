// Shared, platform-neutral helpers. Used by the Windows host and by a future Android wrapper.

export const EMAIL_RE = /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\]+\.[^\s@<>()[\]",;:\\]{2,}$/i;

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function stripHtml(html) {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('style,script,head').forEach((n) => n.remove());
    return (doc.body.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  } catch {
    return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

/** Sanitize user/imported rich HTML before putting it into the page or an editor. */
export function sanitizeHtml(html) {
  const raw = String(html ?? '');
  if (!window.DOMPurify) return esc(raw).replace(/\n/g, '<br>');
  const clean = window.DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'dir', 'style'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'srcdoc']
  });
  try {
    const doc = new DOMParser().parseFromString('<div id="ms-root">' + clean + '</div>', 'text/html');
    doc.querySelectorAll('a').forEach((a) => {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });
    return doc.getElementById('ms-root').innerHTML;
  } catch {
    return clean;
  }
}

/** A complete, self-contained HTML document for previewing an email in a sandboxed iframe. */
export function emailDocument(fragment, settings = {}) {
  const font = settings.defaultFont || 'Arial';
  const size = Number(settings.defaultFontSize) || 14;
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
html,body{margin:0;padding:0;background:#ffffff;}
body{padding:24px 26px 30px;font-family:'${esc(font)}',Arial,sans-serif;font-size:${size}px;line-height:1.65;color:#111827;direction:rtl;text-align:right;word-break:break-word;}
p{margin:0 0 12px;}h1{font-size:26px;line-height:1.3;margin:18px 0 10px;}h2{font-size:21px;line-height:1.35;margin:16px 0 8px;}h3{font-size:17px;line-height:1.4;margin:14px 0 6px;}
blockquote{margin:12px 0;padding:8px 16px;border-right:3px solid #cbd5e1;color:#475569;background:#f8fafc;}
pre{background:#f1f5f9;padding:12px;border-radius:8px;direction:ltr;text-align:left;overflow:auto;font-family:Consolas,'Courier New',monospace;font-size:13px;}
code{font-family:Consolas,'Courier New',monospace;}a{color:#1d4ed8;}img{max-width:100%;height:auto;}ul,ol{margin:8px 0 12px;padding-right:24px;}
hr{border:0;border-top:1px solid #e2e8f0;margin:18px 0;}table{border-collapse:collapse;max-width:100%;}td,th{padding:6px 10px;border:1px solid #e2e8f0;}
.ms-signature{margin-top:24px;padding-top:14px;border-top:1px solid #dbe2ea;}
</style></head><body>${fragment || '<p></p>'}</body></html>`;
}

/** Plain prose document for the compose editor iframe-free editor surface (not used for sending). */

export function formatListDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(d);
  if (d.getFullYear() === now.getFullYear()) return new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short' }).format(d);
  return new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: '2-digit' }).format(d);
}

export function formatDateTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatWeekdayDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatClock(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(d);
}

function unitHe(n, singular, plural) {
  return n === 1 ? singular : plural;
}

export function timeUntil(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  let diff = Math.round((d.getTime() - Date.now()) / 1000);
  const future = diff >= 0;
  const a = Math.abs(diff);
  let text;
  if (a < 45) text = 'פחות מדקה';
  else if (a < 3600) { const m = Math.round(a / 60); text = `${m} ${unitHe(m, 'דקה', 'דקות')}`; }
  else if (a < 86400) { const h = Math.round(a / 3600); text = `${h} ${unitHe(h, 'שעה', 'שעות')}`; }
  else if (a < 86400 * 30) { const days = Math.round(a / 86400); text = `${days} ${unitHe(days, 'יום', 'ימים')}`; }
  else { const mo = Math.round(a / (86400 * 30)); text = `${mo} ${unitHe(mo, 'חודש', 'חודשים')}`; }
  return future ? `בעוד ${text}` : `לפני ${text}`;
}

export function relativeTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const diff = Math.round((Date.now() - d.getTime()) / 1000);
  if (diff < 60) return 'עכשיו';
  return timeUntil(iso);
}

export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10485760 ? 1 : 0)} MB`;
}

export function formatDayStamp(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

export function emailValid(email) {
  return EMAIL_RE.test(String(email || '').trim());
}

/** Parse free text recipients: commas, semicolons or new lines; supports "Name <mail@x.com>". */
export function parseRecipientsText(text) {
  const valid = [];
  const invalid = [];
  const parts = String(text || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const m = part.match(/^(.*?)<\s*([^<>]+)\s*>$/);
    let name = '';
    let email = part;
    if (m) { name = m[1].trim().replace(/^["']|["']$/g, ''); email = m[2].trim(); }
    if (emailValid(email)) valid.push({ name, email });
    else invalid.push(part);
  }
  return { valid, invalid };
}

export function contactLabel(recipient) {
  if (!recipient) return '';
  return (recipient.name && recipient.name.trim()) ? `${recipient.name} <${recipient.email}>` : recipient.email;
}

export function recipientNames(list) {
  const arr = list || [];
  if (!arr.length) return '';
  const names = arr.map((r) => (r.name || '').trim() || r.email);
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} ועוד ${names.length - 2}`;
}

export function allRecipients(item) {
  return [...(item?.to || []), ...(item?.cc || []), ...(item?.bcc || [])];
}

export function avColor(seed) {
  const palette = ['#2563eb', '#7c3aed', '#0891b2', '#059669', '#d97706', '#dc2626', '#db2777', '#4f46e5', '#0d9488', '#b45309'];
  const s = String(seed || '?');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

export function initials(text) {
  const s = String(text || '').trim();
  if (!s) return '?';
  const base = s.includes('@') && !s.includes(' ') ? s.split('@')[0] : s;
  const words = base.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (Array.from(words[0])[0] + Array.from(words[1])[0]).toUpperCase();
  const chars = Array.from(base);
  return chars.slice(0, 2).join('').toUpperCase();
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function debounce(fn, ms = 300) {
  let t = null;
  const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}

export function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'בוקר טוב';
  if (h >= 12 && h < 17) return 'צהריים טובים';
  if (h >= 17 && h < 21) return 'אחר הצהריים טובים';
  return 'ערב טוב';
}

export function highlight(text, query) {
  const src = String(text ?? '');
  const q = String(query || '').trim();
  if (!q) return esc(src);
  try {
    const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return src.split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
  } catch {
    return esc(src);
  }
}

/** Parse CSV (handles quotes, commas and new lines inside quotes). */
export function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function contactsToCsv(contacts) {
  const lines = [['שם', 'אימייל', 'טלפון', 'חברה', 'הערות', 'מועדף'].join(',')];
  for (const c of contacts) {
    lines.push([c.name, c.email, c.phone, c.company, c.notes, c.favorite ? 'כן' : 'לא'].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

const CSV_HEADERS = {
  name: ['שם', 'שם מלא', 'name', 'full name', 'fullname'],
  email: ['אימייל', 'מייל', 'דוא"ל', 'דואל', 'כתובת מייל', 'email', 'e-mail', 'mail'],
  phone: ['טלפון', 'נייד', 'פלאפון', 'phone', 'mobile', 'tel'],
  company: ['חברה', 'ארגון', 'עסק', 'company', 'organization', 'organisation'],
  notes: ['הערות', 'הערה', 'notes', 'note']
};

export function contactsFromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/["׳״']/g, '').replace(/\s+/g, ' ');
  const headers = rows[0].map(norm);
  const indexOf = (key) => headers.findIndex((h) => CSV_HEADERS[key].some((alias) => norm(alias) === h));
  const idx = { name: indexOf('name'), email: indexOf('email'), phone: indexOf('phone'), company: indexOf('company'), notes: indexOf('notes') };
  if (idx.email < 0 || headers.length < 2) return [];
  const out = [];
  for (const r of rows.slice(1)) {
    const get = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const email = get(idx.email);
    if (!email) continue;
    out.push({ name: get(idx.name), email, phone: get(idx.phone), company: get(idx.company), notes: get(idx.notes), labelIds: [], favorite: false });
  }
  return out;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text ?? ''));
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text ?? '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }
}

export function truncate(text, max = 120) {
  const s = String(text ?? '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

export function toLocalInputValue(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
