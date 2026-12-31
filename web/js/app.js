// דואר יוצא — shared UI logic (Windows WebView2 today, Android WebView later).
import { bridge } from './bridge.js';
import { icon } from './icons.js';
import { createEditor, FONT_FAMILIES, FONT_SIZES } from './editor.js';
import * as U from './utils.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const MAX_TOTAL = 25 * 1024 * 1024;

// Windows 11 accent palette
const ACCENTS = {
  blue: { a: '#0067C0', b: '#005A9E', label: 'כחול' },
  violet: { a: '#8764B8', b: '#6B4FA0', label: 'סגול' },
  teal: { a: '#038387', b: '#026B6E', label: 'טורקיז' },
  rose: { a: '#C239B3', b: '#A02A93', label: 'ורוד' },
  amber: { a: '#CA5010', b: '#A8430D', label: 'כתום' },
  slate: { a: '#69797E', b: '#4F5D61', label: 'אפור' }
};
const LABEL_COLORS = ['#0067C0', '#8764B8', '#C239B3', '#C42B1C', '#CA5010', '#9D5D00', '#107C10', '#038387', '#0F7B6C', '#0099BC', '#4F52B2', '#69797E'];
const IMPORTANCE_LABELS = { normal: 'חשיבות רגילה', high: 'חשיבות גבוהה', low: 'חשיבות נמוכה' };
const SERVICE_FOOTER_TEXT = "נשלח באמצעות 'דואר יוצא' שירות לשליחת מיילים בלבד, ללא קבלת מיילים";
const GMAIL_VACATION_URL = 'https://mail.google.com/mail/u/0/#settings/general';
const VACATION_REPLY_TEXT = 'הודעה אוטומטית: כתובת זו משמשת לשליחת מיילים בלבד באמצעות "דואר יוצא" – שירות לשליחת מיילים בלבד, ללא קבלת מיילים. מיילים נכנסים אינם נקראים ואינם מקבלים מענה. לפניות דחופות אפשר ליצור קשר בדרך אחרת.';

let S = null;
let view = 'home';
let viewParam = null;
let filters = { sent: null, drafts: null, templates: null, contacts: null, contactsFav: false };
let settingsTab = 'account';
let searchQuery = '';
let sentDrawerId = null;
let compose = null;
let composeEl = null;
let composeEditor = null;
let scheduleLayer = null;
let confirmResolver = null;
let searchResultsCache = null;
let activeTemplateEditor = null;
let activeSettingsEditor = null;
let activeContactLayer = null;
let activeLabelLayer = null;
let labelEditorColor = '#2563eb';
const els = {};

function applyAppearance() {
  if (!S) return;
  const s = S.settings;
  const pref = s.theme || 'light';
  const systemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.density = s.density || 'comfortable';
  const uiStyle = localStorage.getItem('doryotze_ui_style') || 'win11';
  document.documentElement.dataset.uiStyle = uiStyle;
  const a = ACCENTS[s.accent] || ACCENTS.blue;
  document.documentElement.style.setProperty('--accent', a.a);
  document.documentElement.style.setProperty('--accent-2', a.b);
}

function applyState(data) {
  S = data;
  applyAppearance();
  renderShell();
}

const hasAccount = () => !!(S && U.emailValid(S.settings.email) && S.hasPassword);
const labelById = (id) => S.labels.find((l) => l.id === id);
const fullName = (c) => (c && (c.name || c.email)) || '';
const emailOf = (r) => (r && r.email) || '';

function getLabel(id) { return S.labels.find((l) => l.id === id) || null; }

function labelPills(ids) {
  return (ids || []).map((id) => getLabel(id)).filter(Boolean)
    .map((l) => `<span class="label-pill" style="--lc:${U.esc(l.color)}">${U.esc(l.name)}</span>`).join('');
}

function avatar(nameOrEmail, seed, cls = '') {
  return `<span class="avatar ${cls}" style="background:${U.avColor(seed || nameOrEmail)}">${U.esc(U.initials(nameOrEmail))}</span>`;
}

function emptyState(iconName, title, text, actionHtml = '') {
  return `<div class="empty-state"><div class="empty-icon">${icon(iconName, 30)}</div><h3>${U.esc(title)}</h3><p>${U.esc(text)}</p>${actionHtml}</div>`;
}

function viewHeader(title, subtitle = '', actions = '', count = null) {
  return `<div class="view-head"><div><div class="view-title-row"><h1>${U.esc(title)}</h1>${count !== null ? `<span class="count-badge">${count}</span>` : ''}</div>${subtitle ? `<p class="view-sub">${U.esc(subtitle)}</p>` : ''}</div>${actions ? `<div class="view-actions">${actions}</div>` : ''}</div>`;
}

function labelFilterBar(kind, withFav = false) {
  if (!S.labels.length && !withFav) return '';
  const active = filters[kind];
  let html = `<div class="filter-bar"><span class="filter-label">${icon('tags', 14)} סינון:</span>`;
  html += `<button type="button" class="chip chip-sm ${!active && !(withFav && filters.contactsFav) ? 'active' : ''}" data-action="filter" data-kind="${kind}" data-label="">הכל</button>`;
  for (const l of S.labels) {
    html += `<button type="button" class="chip chip-sm ${active === l.id ? 'active' : ''}" data-action="filter" data-kind="${kind}" data-label="${U.esc(l.id)}" style="--lc:${U.esc(l.color)}"><span class="label-dot"></span>${U.esc(l.name)}</button>`;
  }
  if (withFav) html += `<button type="button" class="chip chip-sm ${filters.contactsFav ? 'active' : ''}" data-action="filter-fav">${icon('star', 13)} מועדפים</button>`;
  return html + '</div>';
}

/* ================= Toasts & confirm ================= */
function showToast(message, type = 'success', duration = 4200, action = null) {
  const root = els.toastRoot;
  if (!root) return;
  while (root.children.length >= 4) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = type === 'success' ? 'circle-check' : type === 'error' ? 'circle-alert' : type === 'warning' ? 'clock-alert' : 'info';
  el.innerHTML = `<span class="toast-icon">${icon(ic, 18)}</span><span class="toast-msg"></span>${action ? '<button type="button" class="toast-action"></button>' : ''}<button type="button" class="toast-close" aria-label="סגירה">${icon('x', 14)}</button>`;
  $('.toast-msg', el).textContent = message;
  if (action) {
    const b = $('.toast-action', el);
    b.textContent = action.label;
    b.addEventListener('click', () => { remove(); try { action.onClick(); } catch (err) { console.error(err); } });
  }
  let timer = null;
  const remove = () => {
    if (!el.isConnected) return;
    clearTimeout(timer);
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 190);
  };
  $('.toast-close', el).addEventListener('click', remove);
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { if (duration > 0) timer = setTimeout(remove, 1800); });
  root.appendChild(el);
  if (duration > 0) timer = setTimeout(remove, duration);
}

function confirmDialog({ title, message = '', confirmLabel = 'אישור', cancelLabel = 'ביטול', danger = false, iconName = 'circle-alert' }) {
  return new Promise((resolve) => {
    if (confirmResolver) { confirmResolver(false); confirmResolver = null; }
    const layer = document.createElement('div');
    layer.className = 'modal-layer top-layer';
    layer.dataset.layer = 'confirm';
    layer.innerHTML = `<div class="modal modal-sm" role="alertdialog" aria-modal="true">
      <div class="modal-body" style="padding-top:20px">
        <div class="confirm-body">
          <span class="confirm-icon ${danger ? 'danger' : ''}">${icon(iconName, 22)}</span>
          <div class="confirm-text"><h3>${U.esc(title)}</h3>${message ? `<p>${U.esc(message).replace(/\n/g, '<br>')}</p>` : ''}</div>
        </div>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-cf="cancel">${U.esc(cancelLabel)}</button><button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-cf="ok">${U.esc(confirmLabel)}</button></div>
    </div>`;
    const finish = (val) => {
      if (!layer.isConnected) return;
      layer.remove();
      if (confirmResolver === finish) confirmResolver = null;
      resolve(val);
    };
    confirmResolver = finish;
    layer._onEscape = () => finish(false);
    layer.addEventListener('click', (e) => { if (e.target === layer) finish(false); });
    layer.querySelector('[data-cf="cancel"]').addEventListener('click', () => finish(false));
    layer.querySelector('[data-cf="ok"]').addEventListener('click', () => finish(true));
    els.overlayRoot.appendChild(layer);
    setTimeout(() => layer.querySelector('[data-cf="ok"]')?.focus(), 30);
  });
}

/* ================= Shell & routing ================= */
function renderShell() {
  const counts = {
    sent: S.sent.length,
    drafts: S.drafts.length,
    scheduled: S.scheduled.filter((x) => x.status === 'scheduled' || x.status === 'failed').length,
    templates: S.templates.length,
    contacts: S.contacts.length
  };
  const activeFor = (id) => view === id ? 'active' : '';
  const items = [
    { id: 'home', label: 'סקירה', iconName: 'house' },
    { id: 'sent', label: 'דואר יוצא', iconName: 'send', count: counts.sent },
    { id: 'drafts', label: 'טיוטות', iconName: 'file-pen-line', count: counts.drafts },
    { id: 'scheduled', label: 'מתוזמנות', iconName: 'calendar-clock', count: counts.scheduled },
    { id: 'templates', label: 'תבניות', iconName: 'layout-template', count: counts.templates },
    { id: 'contacts', label: 'אנשי קשר', iconName: 'users', count: counts.contacts },
    { id: 'labels', label: 'תוויות', iconName: 'tags', count: S.labels.length },
    { id: 'settings', label: 'הגדרות', iconName: 'settings' }
  ];
  els.nav.innerHTML = items.map((it) => `<button type="button" class="nav-item ${activeFor(it.id)}" data-action="go-view" data-view="${it.id}" title="${it.label}">${icon(it.iconName, 19)}<span class="nav-label">${it.label}</span>${it.count ? `<span class="nav-count">${it.count}</span>` : ''}</button>`).join('');

  const sortedLabels = [...S.labels].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  els.labels.innerHTML = `<div class="side-title"><span>תוויות</span><button type="button" data-action="new-label" title="תווית חדשה" aria-label="תווית חדשה">${icon('plus', 15)}</button></div>` +
    (sortedLabels.length ? sortedLabels.map((l) => {
      const n = countLabelUsage(l.id);
      return `<button type="button" class="side-label ${view === 'label' && viewParam === l.id ? 'active' : ''}" data-action="open-label" data-id="${U.esc(l.id)}" title="${U.esc(l.name)}"><span class="label-dot" style="--lc:${U.esc(l.color)}"></span><span class="side-label-name">${U.esc(l.name)}</span><span class="side-label-count">${n || ''}</span></button>`;
    }).join('') : '<div class="sidebar-empty-note">אין תוויות עדיין. תווית עוזרת לסנן שליחות, טיוטות, תבניות ואנשי קשר.</div>');

  els.footer.innerHTML = !hasAccount()
    ? `<div class="sidebar-tip">${icon('key-round', 16)}<div><strong>החשבון עוד לא מוגדר</strong>הזן כתובת Gmail וסיסמת אפליקציה כדי להתחיל לשלוח.<div style="margin-top:7px"><button type="button" class="btn btn-secondary btn-xs" data-action="go-account">הגדרת חשבון</button></div></div></div>`
    : `<div class="sidebar-tip">${icon('shield-check', 16)}<div><strong>הכול נשמר אצלך</strong>טיוטות, אנשי קשר והיסטוריית שליחה נשמרים במחשב. הסיסמה מוצפנת.</div></div>`;

  const displayName = S.settings.displayName || (S.settings.email ? S.settings.email.split('@')[0] : '');
  els.accountChip.innerHTML = S.settings.email
    ? `${avatar(displayName || S.settings.email, S.settings.email)}<span class="account-meta"><strong>${U.esc(displayName || 'החשבון שלי')}</strong><small>${U.esc(S.settings.email)}</small></span>`
    : `<span class="avatar" style="background:var(--accent)">${icon('user-round', 18)}</span><span class="account-meta"><strong>הגדרת חשבון</strong><small>נדרשת סיסמת אפליקציה</small></span>`;
  const resolvedDark = document.documentElement.dataset.theme === 'dark';
  els.themeToggle.innerHTML = icon(resolvedDark ? 'sun' : 'moon', 19);
  els.composeBtnIcon.innerHTML = icon('pen-line', 19);
}

function countLabelUsage(id) {
  let n = 0;
  for (const key of ['contacts', 'drafts', 'templates', 'sent']) for (const x of S[key]) if ((x.labelIds || []).includes(id)) n++;
  return n;
}

function destroyViewEditors() {
  if (typeof cleanupSettingsEditor === 'function') cleanupSettingsEditor();
}

function navigate(next, param = null) {
  closeSentDrawer();
  hideSearchPanel();
  view = next;
  viewParam = param;
  if (next !== 'search') {
    searchQuery = '';
    els.search.value = '';
    els.searchClear.hidden = true;
  } else {
    els.search.value = searchQuery;
    els.searchClear.hidden = !searchQuery;
  }
  els.content.scrollTop = 0;
  renderView();
  renderShell();
}

function renderView() {
  if (!S) return;
  destroyViewEditors();
  const map = {
    home: renderHome, sent: renderSent, drafts: renderDrafts, scheduled: renderScheduled,
    templates: renderTemplates, contacts: renderContacts, labels: renderLabels,
    label: renderLabelDetail, settings: renderSettings, search: renderSearchView
  };
  els.content.innerHTML = (map[view] || renderHome)();
  if (view === 'settings') mountSettingsEditor();
  els.content.scrollTop = 0;
}

/* ================= Home ================= */
function renderHome() {
  const s = S.settings;
  const name = (s.displayName || (s.email ? s.email.split('@')[0] : '')).trim();
  const greeting = U.greeting();
  const pending = S.scheduled.filter((x) => x.status === 'scheduled');
  const failed = S.scheduled.filter((x) => x.status === 'failed');
  const recent = S.sent.slice(0, 5);
  const favs = S.contacts.filter((c) => c.favorite).slice(0, 4);
  const setup = !hasAccount();
  const incomplete = !setup && !s.onboardingDone ? false : false;

  const banner = setup ? `<div class="status-strip warn" style="margin-bottom:16px">${icon('key-round', 18)}<div style="flex:1"><strong>עוד רגע מתחילים לשלוח</strong>כדי לשלוח מיילים דרך Gmail צריך להזין כתובת Gmail וסיסמת אפליקציה בת 16 תווים.<div style="margin-top:7px"><button type="button" class="btn btn-secondary btn-xs" data-action="go-account">${icon('settings', 14)} להגדרת החשבון</button></div></div></div>` : '';

  const statCards = [
    { v: 'sent', label: 'מיילים נשלחו', value: S.sent.length, ic: 'send', tone: '#2563eb' },
    { v: 'drafts', label: 'טיוטות פתוחות', value: S.drafts.length, ic: 'file-pen-line', tone: '#d97706' },
    { v: 'scheduled', label: 'מתוזמנות לשליחה', value: pending.length + failed.length, ic: 'calendar-clock', tone: '#7c3aed' },
    { v: 'contacts', label: 'אנשי קשר', value: S.contacts.length, ic: 'users', tone: '#0d9488' }
  ].map((x) => `<button type="button" class="stat-card" data-action="go-view" data-view="${x.v}" style="--tone:${x.tone}"><span class="stat-icon">${icon(x.ic, 20)}</span><span class="stat-info"><strong>${x.value}</strong><small>${x.label}</small></span><span class="stat-arrow">${icon('chevron-left', 17)}</span></button>`).join('');

  const recentHtml = recent.length ? recent.map((x) => {
    const r = x.to[0] || x.cc[0] || x.bcc[0] || { email: '' };
    return `<button type="button" class="mini-row" data-action="open-sent" data-id="${U.esc(x.id)}">${avatar(fullName(r), r.email, 'avatar-sm')}<span class="mini-main"><strong>${U.esc(x.subject || '(ללא נושא)')}</strong><span>אל: ${U.esc(U.recipientNames(x.to) || U.recipientNames(x.cc) || '—')}</span></span><span class="mini-time">${U.esc(U.formatListDate(x.sentAt))}</span></button>`;
  }).join('') : `<div class="panel-empty">עוד לא נשלחו מיילים מהחשבון הזה.<br><button type="button" class="btn btn-primary btn-sm" data-action="compose">${icon('pen-line', 15)} כתיבת המייל הראשון</button></div>`;

  const schedHtml = (pending.length || failed.length) ? [...pending, ...failed].slice(0, 4).map((x) => `<button type="button" class="mini-row" data-action="go-view" data-view="scheduled"><span class="stat-icon" style="width:34px;height:34px;border-radius:10px;--tone:${x.status === 'failed' ? 'var(--danger)' : 'var(--accent)'}">${icon(x.status === 'failed' ? 'circle-alert' : 'clock', 17)}</span><span class="mini-main"><strong>${U.esc(x.subject || '(ללא נושא)')}</strong><span>${U.esc(U.formatWeekdayDate(x.scheduledAt))}</span></span><span class="status-badge ${x.status === 'failed' ? 'status-failed' : 'status-scheduled'}">${x.status === 'failed' ? 'נכשל' : 'מתוזמן'}</span></button>`).join('')
    : `<div class="panel-empty">אין הודעות מתוזמנות.<br><button type="button" class="btn btn-ghost btn-sm" data-action="go-view" data-view="scheduled">לניהול שליחות מתוזמנות ${icon('chevron-left', 14)}</button></div>`;

  const favHtml = favs.length ? favs.map((c) => `<button type="button" class="mini-row" data-action="compose-to-contact" data-id="${U.esc(c.id)}">${avatar(c.name || c.email, c.email, 'avatar-sm')}<span class="mini-main"><strong>${U.esc(c.name || c.email)}</strong><span style="direction:ltr;text-align:right">${U.esc(c.email)}</span></span><span class="mini-time">${icon('mail-plus', 16)}</span></button>`).join('')
    : `<div class="panel-empty">סמן אנשי קשר בכוכב כדי לראות אותם כאן לשליחה מהירה.<br><button type="button" class="btn btn-ghost btn-sm" data-action="go-view" data-view="contacts">לאנשי הקשר ${icon('chevron-left', 14)}</button></div>`;

  return `<div class="view">
    ${banner}
    <section class="hero-card">
      <div class="hero-copy">
        <span class="hero-eyebrow">${icon('sparkles', 14)} ${U.esc(greeting)}${name ? ', ' + U.esc(name) : ''}</span>
        <h1>מה נשלח היום?</h1>
        <p>מיילים יוצאים מ-Gmail בעיצוב שלך, עם קבצים מצורפים, אנשי קשר ותוויות. הכול במקום אחד, בלי תיבת דואר נכנס ובלי הסחות דעת.</p>
        <div class="hero-actions">
          <button type="button" class="btn btn-light" data-action="compose">${icon('pen-line', 17)} כתיבת מייל חדש</button>
          <button type="button" class="btn btn-outline-light" data-action="go-view" data-view="templates">${icon('layout-template', 17)} שימוש בתבנית</button>
        </div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="art-card art-back b1"></div><div class="art-card art-back b2"></div>
        <div class="art-card art-front">
          <div class="art-head"><span class="art-avatar">א</span><div><b>הצעת מחיר</b><small>נשלח בהצלחה</small></div><span class="art-check">✓</span></div>
          <div class="art-line w80"></div><div class="art-line w60"></div><div class="art-line w70"></div>
          <div class="art-foot"><span class="art-chip">📎 מצורף</span><span class="art-chip">נשלח</span></div>
        </div>
        <div class="art-plane">${icon('send', 23)}</div><span class="art-dot d1"></span><span class="art-dot d2"></span>
      </div>
    </section>
    <div class="stat-grid">${statCards}</div>
    <div class="dashboard-grid">
      <div class="dash-col">
        <section class="panel">
          <div class="panel-head"><h2>${icon('send', 17)} שליחות אחרונות</h2><button type="button" class="panel-link" data-action="go-view" data-view="sent">הצג הכול ${icon('chevron-left', 14)}</button></div>
          <div class="panel-body">${recentHtml}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>${icon('circle-check', 17)} מה אפשר לעשות כאן?</h2></div>
          <div class="panel-body" style="padding:0 16px 16px">
            <div class="info-list">
              <div class="info-row"><span class="info-key">שליחה בלבד</span><span class="info-val">האפליקציה שולחת מיילים בלבד. אין קבלה, אין קריאת תיבת דואר ואין גישה להודעות נכנסות.</span></div>
              <div class="info-row"><span class="info-key">סיסמת אפליקציה</span><span class="info-val">החיבור ל-Gmail נעשה באמצעות סיסמת אפליקציה בת 16 תווים, לא באמצעות סיסמת החשבון.</span></div>
              <div class="info-row"><span class="info-key">הכול מקומי</span><span class="info-val">טיוטות, אנשי קשר, תבניות והיסטוריה נשמרים במחשב שלך. אפשר לייצא גיבוי מלא בכל רגע.</span></div>
              <div class="info-row"><span class="info-key">מיילים נכנסים</span><span class="info-val">כדי שמי ששולח אליך יקבל מענה, מומלץ להפעיל ב-Gmail <a data-action="open-gmail-vacation">מענה אוטומטי לחופשה</a> עם הסבר שהכתובת משמשת לשליחת מיילים בלבד.</span></div>
            </div>
          </div>
        </section>
      </div>
      <div class="dash-col">
        <section class="panel">
          <div class="panel-head"><h2>${icon('calendar-clock', 17)} מתוזמנות בקרוב</h2><button type="button" class="panel-link" data-action="go-view" data-view="scheduled">ניהול ${icon('chevron-left', 14)}</button></div>
          <div class="panel-body">${schedHtml}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>${icon('star', 17)} אנשי קשר מועדפים</h2><button type="button" class="panel-link" data-action="go-view" data-view="contacts">לכולם ${icon('chevron-left', 14)}</button></div>
          <div class="panel-body">${favHtml}</div>
        </section>
      </div>
    </div>
  </div>`;
}

/* ================= Sent ================= */
function sentRow(x) {
  const r = x.to[0] || x.cc[0] || x.bcc[0] || { email: '' };
  const atts = (x.attachments || []).filter((a) => !a.inline);
  return `<div class="mail-row" role="button" tabindex="0" data-action="open-sent" data-id="${U.esc(x.id)}" aria-label="${U.esc('מייל אל ' + (U.recipientNames(x.to) || '—') + ', נושא ' + (x.subject || '(ללא נושא)'))}">
    ${avatar(fullName(r), r.email, 'mail-avatar')}
    <div class="mail-main">
      <div class="mail-top"><span class="mail-peer">אל: ${U.esc(U.recipientNames(x.to) || U.recipientNames(x.cc) || U.recipientNames(x.bcc) || '(ללא נמען)')}</span>${(x.cc && x.cc.length) ? '<span class="status-badge status-draft">עותק</span>' : ''}<span class="mail-time" title="${U.esc(U.formatDateTime(x.sentAt))}">${U.esc(U.formatListDate(x.sentAt))}</span></div>
      <div class="mail-subject">${U.esc(x.subject || '(ללא נושא)')}</div>
      <div class="mail-snippet">${U.esc(U.truncate(U.stripHtml(x.renderedHtml || x.bodyHtml), 150)) || '—'}</div>
      ${((x.labelIds || []).length || atts.length) ? `<div class="mail-meta">${labelPills(x.labelIds)}${atts.length ? `<span class="attachment-mini">${icon('paperclip', 13)} ${atts.length} ${atts.length === 1 ? 'קובץ מצורף' : 'קבצים מצורפים'}</span>` : ''}</div>` : ''}
    </div>
    <div class="row-actions">
      <button type="button" class="row-icon-btn" data-action="sent-to-draft" data-id="${U.esc(x.id)}" title="פתיחה לעריכה ושליחה מחדש" aria-label="פתיחה לעריכה">${icon('file-pen-line', 16)}</button>
      <button type="button" class="row-icon-btn danger" data-action="delete-sent" data-id="${U.esc(x.id)}" title="מחיקה" aria-label="מחיקה">${icon('trash-2', 16)}</button>
    </div>
  </div>`;
}

function renderSent() {
  const labelFilter = filters.sent;
  const items = S.sent.filter((x) => !labelFilter || (x.labelIds || []).includes(labelFilter));
  return `<div class="view">
    ${viewHeader('דואר יוצא', 'כל המיילים שנשלחו מהחשבון הזה. אפשר לפתוח, לשלוח מחדש, לתייג או למחוק.', `<button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} כתיבת מייל</button>`, S.sent.length)}
    ${labelFilterBar('sent')}
    ${items.length ? `<div class="mail-list">${items.map(sentRow).join('')}</div>` : (S.sent.length ? emptyState('search', 'אין שליחות עם התווית הזאת', 'נסה לבחור תווית אחרת או להציג את כל השליחות.', `<button type="button" class="btn btn-secondary" data-action="filter" data-kind="sent" data-label="">הצגת הכול</button>`) : emptyState('send', 'עדיין לא נשלחו מיילים', 'המייל הראשון שלך נמצא במרחק קליק. כתוב, עצב, צרף קובץ ושלח דרך Gmail.', `<button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} כתיבת מייל חדש</button>`))}
  </div>`;
}

function closeSentDrawer() {
  $$('.drawer-layer', els.overlayRoot).forEach((el) => el.remove());
  sentDrawerId = null;
}

function openSent(id) {
  const x = S.sent.find((it) => it.id === id);
  if (!x) { showToast('המייל לא נמצא. ייתכן שהוא נמחק.', 'error'); return; }
  closeSentDrawer();
  sentDrawerId = id;
  const layer = document.createElement('div');
  layer.className = 'drawer-layer';
  layer.dataset.layer = 'sent';
  const attHtml = (x.attachments || []).length ? `<div><div class="drawer-section-title">${icon('paperclip', 14)} קבצים מצורפים</div><div class="attachment-list">${x.attachments.map((a) => `<span class="attachment-chip ${a.inline ? 'inline-chip' : ''}">${icon('paperclip', 14)}<span class="name">${U.esc(a.name)}</span><span class="size">${U.formatSize(a.size)}</span>${a.inline ? '<span class="size">בתוך הגוף</span>' : ''}</span>`).join('')}</div></div>` : '';
  const labelsHtml = S.labels.length ? `<div class="drawer-labels">${S.labels.map((l) => `<button type="button" class="label-toggle ${(x.labelIds || []).includes(l.id) ? 'on' : ''}" data-action="sent-toggle-label" data-id="${U.esc(x.id)}" data-label="${U.esc(l.id)}" style="--lc:${U.esc(l.color)}"><span class="label-dot"></span>${U.esc(l.name)}</button>`).join('')}</div>` : `<div class="field-hint">אין תוויות מוגדרות. אפשר ליצור תוויות במסך התוויות ולשייך אותן למיילים.</div>`;
  const ccRow = (x.cc || []).length ? `<div class="meta-row"><span class="meta-key">עותק</span><span class="meta-val">${x.cc.map((r) => U.esc(U.contactLabel(r))).join(', ')}</span></div>` : '';
  const bccRow = (x.bcc || []).length ? `<div class="meta-row"><span class="meta-key">עותק מוסתר</span><span class="meta-val">${x.bcc.map((r) => U.esc(U.contactLabel(r))).join(', ')}</span></div>` : '';
  const fromLabel = (S.settings.displayName ? S.settings.displayName + ' <' + S.settings.email + '>' : S.settings.email) || '—';
  layer.innerHTML = `<aside class="drawer" role="dialog" aria-modal="true" aria-label="תצוגת מייל שנשלח">
    <div class="drawer-head">
      <div class="drawer-head-main">
        <h2>${U.esc(x.subject || '(ללא נושא)')}</h2>
        <div class="drawer-head-meta"><span class="status-badge status-sent">${icon('mail-check', 13)} נשלח בהצלחה</span><span>${U.esc(U.formatDateTime(x.sentAt))}</span><span>·</span><span>${U.formatSize(x.size || 0)}</span></div>
      </div>
      <button type="button" class="icon-btn bordered" data-action="close-sent" title="סגירה (Esc)" aria-label="סגירה">${icon('x', 18)}</button>
    </div>
    <div class="drawer-body">
      <div class="meta-card">
        <div class="meta-row"><span class="meta-key">מאת</span><span class="meta-val">${U.esc(fromLabel)}</span></div>
        <div class="meta-row"><span class="meta-key">אל</span><span class="meta-val">${(x.to || []).length ? x.to.map((r) => U.esc(U.contactLabel(r))).join(', ') : '<span class="muted">ללא נמענים ב״אל״</span>'}</span></div>
        ${ccRow}${bccRow}
        ${x.importance && x.importance !== 'normal' ? `<div class="meta-row"><span class="meta-key">חשיבות</span><span class="meta-val">${IMPORTANCE_LABELS[x.importance] || x.importance}</span></div>` : ''}
        <div class="meta-row"><span class="meta-key">מזהה</span><span class="meta-val ltr">${U.esc(x.messageId || '—')} <button type="button" class="row-icon-btn" style="display:inline-flex;vertical-align:middle" data-action="copy-message-id" data-id="${U.esc(x.id)}" title="העתקת המזהה" aria-label="העתקת המזהה">${icon('copy', 13)}</button></span></div>
      </div>
      <div><div class="drawer-section-title">${icon('tags', 14)} תוויות</div>${labelsHtml}</div>
      ${attHtml}
      <div class="drawer-preview"><iframe sandbox="allow-popups allow-popups-to-escape-sandbox" title="תצוגת תוכן המייל"></iframe></div>
    </div>
    <div class="drawer-foot">
      <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-sent" data-id="${U.esc(x.id)}">${icon('trash-2', 15)} מחיקה</button>
      <div class="drawer-foot-group"><button type="button" class="btn btn-secondary btn-sm" data-action="close-sent">סגירה</button><button type="button" class="btn btn-primary btn-sm" data-action="sent-to-draft" data-id="${U.esc(x.id)}">${icon('file-pen-line', 15)} פתיחה לעריכה ושליחה מחדש</button></div>
    </div>
  </aside>`;
  layer._onEscape = closeSentDrawer;
  layer.addEventListener('click', (e) => { if (e.target === layer) closeSentDrawer(); });
  els.overlayRoot.appendChild(layer);
  hydrateSentPreview(x, layer).catch(() => {});
  layer.querySelector('[data-action="close-sent"]')?.focus();
}

/** Render the sent-mail preview; inline cid images are resolved to local data URLs for display only. */
async function hydrateSentPreview(x, layer) {
  const frag = U.sanitizeHtml(x.renderedHtml || x.bodyHtml);
  const hydrated = await hydrateCidHtml(frag, x.attachments || []);
  if (sentDrawerId !== x.id || !layer.isConnected) return;
  const iframe = layer.querySelector('.drawer-preview iframe');
  if (iframe) iframe.srcdoc = U.emailDocument(hydrated, S.settings);
}

async function toggleSentLabel(id, labelId) {
  const x = S.sent.find((it) => it.id === id);
  if (!x) return;
  const ids = new Set(x.labelIds || []);
  if (ids.has(labelId)) ids.delete(labelId); else ids.add(labelId);
  try {
    const res = await bridge.call('sent.updateLabels', { id, labelIds: [...ids] });
    applyState(res);
    renderView();
    openSent(id);
  } catch (err) { showToast(err.message, 'error'); }
}

async function deleteSent(id) {
  const x = S.sent.find((it) => it.id === id);
  if (!x) return;
  const ok = await confirmDialog({ title: 'למחוק את המייל מההיסטוריה?', message: `המייל "${x.subject || '(ללא נושא)'}" יימחק מהמחשב שלך. המייל שכבר נשלח לנמען לא יימחק.`, confirmLabel: 'מחיקה', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try {
    const res = await bridge.call('sent.delete', { id });
    applyState(res);
    if (sentDrawerId === id) closeSentDrawer();
    renderView();
    showToast('המייל הוסר מההיסטוריה.', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

async function sentToDraft(id) {
  try {
    const res = await bridge.call('sent.toDraft', { id });
    applyState(res.state);
    closeSentDrawer();
    openCompose(res.draftId);
  } catch (err) { showToast(err.message, 'error'); }
}

/* ================= Drafts ================= */
function draftRow(x) {
  const r = x.to[0] || x.cc[0] || x.bcc[0] || null;
  const atts = (x.attachments || []).filter((a) => !a.inline);
  return `<div class="mail-row" role="button" tabindex="0" data-action="open-draft" data-id="${U.esc(x.id)}" aria-label="${U.esc('טיוטה, נושא ' + (x.subject || '(ללא נושא)'))}">
    ${r ? avatar(fullName(r), r.email, 'mail-avatar') : `<span class="avatar mail-avatar" style="background:var(--surface-3);color:var(--muted)">${icon('file-pen-line', 18)}</span>`}
    <div class="mail-main">
      <div class="mail-top"><span class="mail-peer">${r ? 'אל: ' + U.esc(U.recipientNames(x.to) || U.recipientNames(x.cc) || U.recipientNames(x.bcc)) : 'טיוטה ללא נמען'}</span><span class="mail-time" title="${U.esc(U.formatDateTime(x.updatedAt))}">${U.esc(U.relativeTime(x.updatedAt))}</span></div>
      <div class="mail-subject">${U.esc(x.subject || '(ללא נושא)')}</div>
      <div class="mail-snippet">${U.esc(U.truncate(U.stripHtml(x.bodyHtml), 150)) || 'אין עדיין תוכן בגוף ההודעה'}</div>
      ${((x.labelIds || []).length || atts.length) ? `<div class="mail-meta"><span class="status-badge status-draft">טיוטה</span>${labelPills(x.labelIds)}${atts.length ? `<span class="attachment-mini">${icon('paperclip', 13)} ${atts.length}</span>` : ''}</div>` : '<div class="mail-meta"><span class="status-badge status-draft">טיוטה</span></div>'}
    </div>
    <div class="row-actions">
      <button type="button" class="row-icon-btn" data-action="duplicate-draft" data-id="${U.esc(x.id)}" title="שכפול הטיוטה" aria-label="שכפול הטיוטה">${icon('copy', 16)}</button>
      <button type="button" class="row-icon-btn danger" data-action="delete-draft" data-id="${U.esc(x.id)}" title="מחיקת הטיוטה" aria-label="מחיקת הטיוטה">${icon('trash-2', 16)}</button>
    </div>
  </div>`;
}

function renderDrafts() {
  const labelFilter = filters.drafts;
  const items = S.drafts.filter((x) => !labelFilter || (x.labelIds || []).includes(labelFilter));
  return `<div class="view">
    ${viewHeader('טיוטות', 'טיוטות נשמרות אוטומטית במחשב שלך. אפשר לחזור אליהן, להשלים ולשלוח בכל רגע.', `<button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} טיוטה חדשה</button>`, S.drafts.length)}
    ${labelFilterBar('drafts')}
    ${items.length ? `<div class="mail-list">${items.map(draftRow).join('')}</div>` : (S.drafts.length ? emptyState('search', 'אין טיוטות עם התווית הזאת', 'נסה לבחור תווית אחרת או להציג את כל הטיוטות.', `<button type="button" class="btn btn-secondary" data-action="filter" data-kind="drafts" data-label="">הצגת הכול</button>`) : emptyState('file-pen-line', 'אין טיוטות כרגע', 'כשמתחילים לכתוב מייל, הוא נשמר כאן אוטומטית. אפשר גם לסגור באמצע ולחזור אחר כך.', `<button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} כתיבת מייל חדש</button>`))}
  </div>`;
}

async function deleteDraft(id) {
  const x = S.drafts.find((it) => it.id === id);
  if (!x) return;
  const ok = await confirmDialog({ title: 'למחוק את הטיוטה?', message: `הטיוטה "${x.subject || '(ללא נושא)'}" והקבצים המצורפים שלה יימחקו לצמיתות.`, confirmLabel: 'מחיקת הטיוטה', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try {
    const res = await bridge.call('drafts.delete', { id });
    applyState(res);
    renderView();
    showToast('הטיוטה נמחקה.', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

async function duplicateDraft(id) {
  try {
    const res = await bridge.call('drafts.duplicate', { id });
    applyState(res);
    renderView();
    showToast('הטיוטה שוכפלה. העותק מופיע בראש הרשימה.', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

/* ================= Templates ================= */
function templateCard(t) {
  const excerpt = U.truncate(U.stripHtml(t.bodyHtml), 220);
  return `<article class="template-card">
    <div class="template-head"><span class="template-icon">${icon('layout-template', 20)}</span><div class="template-head-main"><h3>${U.esc(t.name)}</h3><div class="template-subject">${t.subject ? 'נושא: ' + U.esc(t.subject) : 'ללא נושא מוגדר'}</div></div></div>
    ${t.description ? `<p class="template-desc">${U.esc(t.description)}</p>` : ''}
    <div class="template-excerpt">${U.esc(excerpt) || 'תבנית ריקה'}</div>
    ${(t.labelIds || []).length ? `<div class="mail-meta">${labelPills(t.labelIds)}</div>` : ''}
    <div class="template-foot">
      <button type="button" class="btn btn-primary btn-sm" data-action="use-template" data-id="${U.esc(t.id)}">${icon('pen-line', 14)} שימוש בתבנית</button>
      <span class="spacer"></span>
      <button type="button" class="row-icon-btn" data-action="edit-template" data-id="${U.esc(t.id)}" title="עריכת התבנית" aria-label="עריכת התבנית">${icon('pen-line', 16)}</button>
      <button type="button" class="row-icon-btn" data-action="duplicate-template" data-id="${U.esc(t.id)}" title="שכפול התבנית" aria-label="שכפול התבנית">${icon('copy', 16)}</button>
      <button type="button" class="row-icon-btn danger" data-action="delete-template" data-id="${U.esc(t.id)}" title="מחיקת התבנית" aria-label="מחיקת התבנית">${icon('trash-2', 16)}</button>
    </div>
  </article>`;
}

function renderTemplates() {
  const lf = filters.templates;
  const items = S.templates.filter((t) => !lf || (t.labelIds || []).includes(lf));
  return `<div class="view">
    ${viewHeader('תבניות', 'טקסטים מוכנים לשליחה חוזרת: הצעות מחיר, תזכורות, ברכות ועוד. טען תבנית, ערוך ושלח.', `<button type="button" class="btn btn-primary" data-action="new-template">${icon('plus', 17)} תבנית חדשה</button>`, S.templates.length)}
    ${labelFilterBar('templates')}
    ${items.length ? `<div class="template-grid">${items.map(templateCard).join('')}</div>` : (S.templates.length ? emptyState('search', 'אין תבניות עם התווית הזאת', 'נסה לבחור תווית אחרת.', `<button type="button" class="btn btn-secondary" data-action="filter" data-kind="templates" data-label="">הצגת הכול</button>`) : emptyState('layout-template', 'אין עדיין תבניות', 'צור תבנית ראשונה למיילים שחוזרים על עצמם, וחסוך כתיבה מחדש בכל פעם.', `<button type="button" class="btn btn-primary" data-action="new-template">${icon('plus', 17)} יצירת תבנית ראשונה</button>`))}
  </div>`;
}

function closeTemplateEditor() {
  if (!activeTemplateEditor) return;
  try { activeTemplateEditor.editor.destroy(); } catch { /* ignore */ }
  activeTemplateEditor.layer.remove();
  activeTemplateEditor = null;
}

function openTemplateEditor(id = null) {
  closeTemplateEditor();
  const t = id ? S.templates.find((x) => x.id === id) : null;
  if (id && !t) { showToast('התבנית לא נמצאה.', 'error'); return; }
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.dataset.layer = 'template';
  layer.innerHTML = `<div class="modal modal-lg" role="dialog" aria-modal="true" aria-label="${t ? 'עריכת תבנית' : 'תבנית חדשה'}">
    <div class="modal-head"><div class="modal-head-main"><h2>${t ? 'עריכת תבנית' : 'תבנית חדשה'}</h2><p>התבנית נשמרת במחשב. אפשר לטעון אותה בכל מייל חדש.</p></div><button type="button" class="icon-btn" data-action="close-template" aria-label="סגירה">${icon('x', 18)}</button></div>
    <div class="modal-body">
      <div class="form-grid">
        <div class="form-field"><label for="tplName">שם התבנית <span class="req">*</span></label><input id="tplName" class="input" maxlength="160" placeholder="למשל: הצעת מחיר ללקוח חדש" value="${U.esc(t?.name || '')}"></div>
        <div class="form-field"><label for="tplSubject">נושא המייל</label><input id="tplSubject" class="input" maxlength="1000" placeholder="נושא שיופיע במייל" value="${U.esc(t?.subject || '')}"></div>
        <div class="form-field full"><label for="tplDesc">תיאור קצר (לא חובה)</label><input id="tplDesc" class="input" maxlength="600" placeholder="למה התבנית הזאת משמשת?" value="${U.esc(t?.description || '')}"></div>
      </div>
      <div class="form-field" style="margin-top:13px"><span class="form-label">תוכן התבנית</span><div class="template-editor-area"><div id="tplToolbar"></div><div class="editor-scroll"><div id="tplBody"></div></div></div></div>
      <div class="form-field" style="margin-top:13px"><span class="form-label">תוויות לתבנית</span><div class="label-check-grid" id="tplLabels">${labelCheckList(t?.labelIds || [])}</div></div>
      <div class="form-error hidden" id="tplError"></div>
    </div>
    <div class="modal-foot"><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="close-template">ביטול</button><button type="button" class="btn btn-primary" data-action="save-template" data-id="${U.esc(t?.id || '')}">${icon('save', 16)} ${t ? 'שמירת שינויים' : 'יצירת תבנית'}</button></div>
  </div>`;
  layer._onEscape = closeTemplateEditor;
  layer.addEventListener('click', (e) => { if (e.target === layer) closeTemplateEditor(); });
  layer.addEventListener('change', (e) => { const inp = e.target.closest('.label-check input'); if (inp) inp.closest('.label-check').classList.toggle('on', inp.checked); });
  els.overlayRoot.appendChild(layer);
  const editor = createEditor({ toolbar: $('#tplToolbar', layer), editor: $('#tplBody', layer), showImage: false, placeholder: 'כתוב כאן את תוכן התבנית…', onChange: () => { $('#tplError', layer)?.classList.add('hidden'); } });
  editor.setHTML(t?.bodyHtml || '');
  editor.setDefaultFont(S.settings.defaultFont, S.settings.defaultFontSize);
  activeTemplateEditor = { layer, editor, id: t?.id || null };
  setTimeout(() => $('#tplName', layer)?.focus(), 40);
}

async function saveTemplateFromModal(id) {
  if (!activeTemplateEditor) return;
  const layer = activeTemplateEditor.layer;
  const name = $('#tplName', layer).value.trim();
  const errEl = $('#tplError', layer);
  const body = activeTemplateEditor.editor.getHTML();
  if (!name) { errEl.textContent = 'יש להזין שם לתבנית.'; errEl.classList.remove('hidden'); $('#tplName', layer).focus(); return; }
  if (!body && !$('#tplSubject', layer).value.trim()) { errEl.textContent = 'יש להזין נושא או תוכן לתבנית.'; errEl.classList.remove('hidden'); return; }
  const labelIds = $$('#tplLabels input:checked', layer).map((i) => i.value);
  try {
    const res = await bridge.call('templates.save', { id: id || null, name, description: $('#tplDesc', layer).value, subject: $('#tplSubject', layer).value, bodyHtml: body, labelIds });
    applyState(res);
    closeTemplateEditor();
    renderView();
    showToast(id ? 'התבנית עודכנה.' : 'התבנית נוצרה.', 'success');
  } catch (err) { errEl.textContent = err.message; errEl.classList.remove('hidden'); }
}

async function deleteTemplate(id) {
  const t = S.templates.find((x) => x.id === id);
  if (!t) return;
  const ok = await confirmDialog({ title: 'למחוק את התבנית?', message: `התבנית "${t.name}" תימחק לצמיתות.`, confirmLabel: 'מחיקה', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try { const res = await bridge.call('templates.delete', { id }); applyState(res); renderView(); showToast('התבנית נמחקה.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function duplicateTemplate(id) {
  try { const res = await bridge.call('templates.duplicate', { id }); applyState(res); renderView(); showToast('התבנית שוכפלה.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

function useTemplate(id) {
  const t = S.templates.find((x) => x.id === id);
  if (!t) { showToast('התבנית לא נמצאה.', 'error'); return; }
  openCompose(null, { subject: t.subject || '', bodyHtml: t.bodyHtml || '' });
}

function labelCheckList(selectedIds = []) {
  if (!S.labels.length) return '<span class="field-hint">אין תוויות מוגדרות. אפשר ליצור תוויות במסך התוויות.</span>';
  return S.labels.map((l) => `<label class="label-check ${selectedIds.includes(l.id) ? 'on' : ''}" style="--lc:${U.esc(l.color)}"><input type="checkbox" value="${U.esc(l.id)}" ${selectedIds.includes(l.id) ? 'checked' : ''}><span class="label-dot"></span>${U.esc(l.name)}</label>`).join('');
}

/* ================= Contacts ================= */
function contactCard(c) {
  return `<article class="contact-card">
    <div class="contact-top">
      ${avatar(c.name || c.email, c.email, 'avatar-lg')}
      <div class="contact-info"><h3 title="${U.esc(c.name || c.email)}">${U.esc(c.name || c.email)}</h3><div class="contact-email">${U.esc(c.email)}</div></div>
      <button type="button" class="contact-fav ${c.favorite ? 'active' : ''}" data-action="toggle-favorite" data-id="${U.esc(c.id)}" title="${c.favorite ? 'הסרה מהמועדפים' : 'הוספה למועדפים'}" aria-label="${c.favorite ? 'הסרה מהמועדפים' : 'הוספה למועדפים'}" aria-pressed="${c.favorite ? 'true' : 'false'}">${icon('star', 18)}</button>
    </div>
    ${c.company ? `<div class="contact-line">${icon('building-2', 14)}<span>${U.esc(c.company)}</span></div>` : ''}
    ${c.phone ? `<div class="contact-line">${icon('phone', 14)}<span style="direction:ltr;unicode-bidi:isolate">${U.esc(c.phone)}</span></div>` : ''}
    <div class="contact-labels">${labelPills(c.labelIds)}</div>
    <div class="contact-actions">
      <button type="button" class="btn btn-primary btn-xs" data-action="compose-to-contact" data-id="${U.esc(c.id)}">${icon('mail-plus', 14)} כתיבת מייל</button>
      <span class="spacer"></span>
      <button type="button" class="row-icon-btn" data-action="edit-contact" data-id="${U.esc(c.id)}" title="עריכה" aria-label="עריכת איש קשר">${icon('pen-line', 16)}</button>
      <button type="button" class="row-icon-btn danger" data-action="delete-contact" data-id="${U.esc(c.id)}" title="מחיקה" aria-label="מחיקת איש קשר">${icon('trash-2', 16)}</button>
    </div>
  </article>`;
}

function renderContacts() {
  const lf = filters.contacts;
  const favOnly = filters.contactsFav;
  const items = S.contacts.filter((c) => (!lf || (c.labelIds || []).includes(lf)) && (!favOnly || c.favorite)).sort((a, b) => (Number(b.favorite) - Number(a.favorite)) || (a.name || a.email).localeCompare(b.name || b.email, 'he'));
  const isAndroid = !!window.AndroidMailBridge;
  const deviceBtn = isAndroid ? `<button type="button" class="btn btn-secondary" data-action="import-device-contacts">${icon('users', 16)} ייבוא מהמכשיר</button>` : '';
  return `<div class="view">
    ${viewHeader('אנשי קשר', 'כל אנשי הקשר נשמרים במכשיר. אפשר לייבא מהטלפון או מ-CSV, לתייג, לסמן במועדפים ולשלוח מייל בקליק.', `${deviceBtn}<button type="button" class="btn btn-secondary" data-action="import-contacts">${icon('upload', 16)} ייבוא CSV</button><button type="button" class="btn btn-secondary" data-action="export-contacts">${icon('download', 16)} ייצוא CSV</button><button type="button" class="btn btn-primary" data-action="new-contact">${icon('plus', 17)} איש קשר חדש</button>`, S.contacts.length)}
    ${labelFilterBar('contacts', true)}
    ${items.length ? `<div class="contact-grid">${items.map(contactCard).join('')}</div>` : (S.contacts.length ? emptyState('search', 'לא נמצאו אנשי קשר בסינון הזה', 'נסה להסיר את הסינון או לבחור תווית אחרת.', `<button type="button" class="btn btn-secondary" data-action="clear-contact-filters">הצגת כל אנשי הקשר</button>`) : emptyState('users', 'ספר הכתובות שלך מתחיל כאן', 'הוסף אנשי קשר ידנית או ייבא קובץ CSV. אחר כך אפשר יהיה לבחור אותם במהירות בכל מייל חדש.', `<div class="view-actions" style="justify-content:center"><button type="button" class="btn btn-primary" data-action="new-contact">${icon('plus', 17)} איש קשר חדש</button><button type="button" class="btn btn-secondary" data-action="import-contacts">${icon('upload', 16)} ייבוא CSV</button></div>`))}
  </div>`;
}

function closeContactEditor() {
  if (activeContactLayer) { activeContactLayer.remove(); activeContactLayer = null; }
}

function openContactEditor(id = null) {
  closeContactEditor();
  const c = id ? S.contacts.find((x) => x.id === id) : null;
  if (id && !c) { showToast('איש הקשר לא נמצא.', 'error'); return; }
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.dataset.layer = 'contact';
  layer.innerHTML = `<div class="modal modal-md" role="dialog" aria-modal="true" aria-label="${c ? 'עריכת איש קשר' : 'איש קשר חדש'}">
    <div class="modal-head"><div class="modal-head-main"><h2>${c ? 'עריכת איש קשר' : 'איש קשר חדש'}</h2><p>הפרטים נשמרים רק במחשב שלך ומשמשים להשלמה אוטומטית בעת כתיבת מייל.</p></div><button type="button" class="icon-btn" data-action="close-contact" aria-label="סגירה">${icon('x', 18)}</button></div>
    <div class="modal-body">
      <div class="form-grid">
        <div class="form-field"><label for="contactName">שם מלא</label><input id="contactName" class="input" maxlength="160" placeholder="למשל: דנה כהן" value="${U.esc(c?.name || '')}"></div>
        <div class="form-field"><label for="contactEmail">כתובת מייל <span class="req">*</span></label><input id="contactEmail" class="input field-ltr" type="email" maxlength="254" placeholder="name@example.com" value="${U.esc(c?.email || '')}"></div>
        <div class="form-field"><label for="contactPhone">טלפון</label><input id="contactPhone" class="input field-ltr" maxlength="60" placeholder="050-0000000" value="${U.esc(c?.phone || '')}"></div>
        <div class="form-field"><label for="contactCompany">חברה / ארגון</label><input id="contactCompany" class="input" maxlength="160" value="${U.esc(c?.company || '')}"></div>
        <div class="form-field full"><label for="contactNotes">הערות</label><textarea id="contactNotes" class="textarea" maxlength="4000" placeholder="פרטים נוספים על איש הקשר">${U.esc(c?.notes || '')}</textarea></div>
        <div class="form-field full"><span class="form-label">תוויות</span><div class="label-check-grid" id="contactLabels">${labelCheckList(c?.labelIds || [])}</div></div>
        <div class="form-field full"><label class="checkbox-row"><input type="checkbox" id="contactFav" ${c?.favorite ? 'checked' : ''}><span>איש קשר מועדף<small>מועדפים מופיעים בסקירה וניתנים לבחירה מהירה בשליחת מייל.</small></span></label></div>
      </div>
      <div class="form-error hidden" id="contactError"></div>
    </div>
    <div class="modal-foot">${c ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-contact" data-id="${U.esc(c.id)}">${icon('trash-2', 15)} מחיקה</button>` : ''}<span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="close-contact">ביטול</button><button type="button" class="btn btn-primary" data-action="save-contact" data-id="${U.esc(c?.id || '')}">${icon('save', 16)} ${c ? 'שמירת שינויים' : 'הוספת איש קשר'}</button></div>
  </div>`;
  layer._onEscape = closeContactEditor;
  layer.addEventListener('click', (e) => { if (e.target === layer) closeContactEditor(); });
  layer.addEventListener('change', (e) => { const inp = e.target.closest('.label-check input'); if (inp) inp.closest('.label-check').classList.toggle('on', inp.checked); });
  layer.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input') && !e.isComposing) { e.preventDefault(); $('[data-action="save-contact"]', layer)?.click(); } });
  els.overlayRoot.appendChild(layer);
  activeContactLayer = layer;
  setTimeout(() => $(c ? '#contactName' : '#contactEmail', layer)?.focus(), 40);
}

async function saveContactFromModal(id) {
  if (!activeContactLayer) return;
  const layer = activeContactLayer;
  const errEl = $('#contactError', layer);
  const email = $('#contactEmail', layer).value.trim();
  if (!U.emailValid(email)) { errEl.textContent = 'יש להזין כתובת מייל תקינה.'; errEl.classList.remove('hidden'); $('#contactEmail', layer).focus(); return; }
  try {
    const res = await bridge.call('contacts.save', { id: id || null, name: $('#contactName', layer).value, email, phone: $('#contactPhone', layer).value, company: $('#contactCompany', layer).value, notes: $('#contactNotes', layer).value, favorite: $('#contactFav', layer).checked, labelIds: $$('#contactLabels input:checked', layer).map((i) => i.value) });
    applyState(res); closeContactEditor(); renderView(); showToast(id ? 'איש הקשר עודכן.' : 'איש הקשר נוסף.', 'success');
  } catch (err) { errEl.textContent = err.message; errEl.classList.remove('hidden'); }
}

async function deleteContact(id) {
  const c = S.contacts.find((x) => x.id === id);
  if (!c) return;
  const ok = await confirmDialog({ title: 'למחוק את איש הקשר?', message: `"${c.name || c.email}" יימחק מספר הכתובות. מיילים שכבר נשלחו לא ייפגעו.`, confirmLabel: 'מחיקה', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try { const res = await bridge.call('contacts.delete', { id }); applyState(res); closeContactEditor(); renderView(); showToast('איש הקשר נמחק.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function toggleFavoriteContact(id) {
  const c = S.contacts.find((x) => x.id === id);
  if (!c) return;
  try { const res = await bridge.call('contacts.save', { ...c, favorite: !c.favorite }); applyState(res); renderView(); showToast(!c.favorite ? 'איש הקשר נוסף למועדפים.' : 'איש הקשר הוסר מהמועדפים.', 'success', 2400); } catch (err) { showToast(err.message, 'error'); }
}

function composeToContact(id) {
  const c = S.contacts.find((x) => x.id === id);
  if (!c) return;
  openCompose(null, { to: [{ name: c.name || '', email: c.email }] });
}

async function exportContactsCsv() {
  if (!S.contacts.length) { showToast('אין אנשי קשר לייצוא.', 'info'); return; }
  try {
    const res = await bridge.call('file.exportText', { suggestedName: `contacts-${U.formatDayStamp(new Date().toISOString())}.csv`, content: U.contactsToCsv(S.contacts), filterName: 'קובץ CSV', filterExt: 'csv' });
    if (res.saved) showToast(`יוצאו ${S.contacts.length} אנשי קשר לקובץ CSV.`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

async function importContactsCsvFile(file) {
  try {
    const text = await file.text();
    const contacts = U.contactsFromCsv(text);
    if (!contacts.length) { showToast('לא נמצאו אנשי קשר בקובץ. ודא שיש עמודות לשם וכתובת מייל (למשל: שם, אימייל).', 'error', 8000); return; }
    const res = await bridge.call('contacts.import', { contacts });
    applyState(res.state); renderView();
    showToast(`יובאו ${res.added} אנשי קשר${res.skipped ? `, ודולגו ${res.skipped} (כפולים או לא תקינים)` : ''}.`, res.added ? 'success' : 'info', 6000);
  } catch (err) { showToast(err.message, 'error', 7000); }
}

/* ================= Labels ================= */
function labelCard(l) {
  const ds = S.drafts.filter((x) => (x.labelIds || []).includes(l.id)).length;
  const ss = S.sent.filter((x) => (x.labelIds || []).includes(l.id)).length;
  const ts = S.templates.filter((x) => (x.labelIds || []).includes(l.id)).length;
  const cs = S.contacts.filter((x) => (x.labelIds || []).includes(l.id)).length;
  return `<article class="label-card" style="--lc:${U.esc(l.color)}">
    <div class="label-card-head"><span class="label-icon">${icon('tags', 19)}</span><h3>${U.esc(l.name)}</h3></div>
    <p class="label-desc">${U.esc(l.description) || 'אין תיאור לתווית הזאת.'}</p>
    <div class="label-counts"><span><b>${ss}</b> שליחות</span><span><b>${ds}</b> טיוטות</span><span><b>${ts}</b> תבניות</span><span><b>${cs}</b> אנשי קשר</span></div>
    <div class="label-card-actions"><button type="button" class="btn btn-secondary btn-xs" data-action="open-label" data-id="${U.esc(l.id)}">הצגת פריטים</button><span class="spacer"></span><button type="button" class="row-icon-btn" data-action="edit-label" data-id="${U.esc(l.id)}" title="עריכת תווית" aria-label="עריכת תווית">${icon('pen-line', 16)}</button><button type="button" class="row-icon-btn danger" data-action="delete-label" data-id="${U.esc(l.id)}" title="מחיקת תווית" aria-label="מחיקת תווית">${icon('trash-2', 16)}</button></div>
  </article>`;
}

function renderLabels() {
  const items = [...S.labels].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return `<div class="view">
    ${viewHeader('תוויות', 'תוויות מקומיות לסינון מהיר של שליחות, טיוטות, תבניות ואנשי קשר. מחיקת תווית לא מוחקת פריטים.', `<button type="button" class="btn btn-primary" data-action="new-label">${icon('plus', 17)} תווית חדשה</button>`, S.labels.length)}
    ${items.length ? `<div class="label-grid">${items.map(labelCard).join('')}</div>` : emptyState('tags', 'אין עדיין תוויות', 'צור תוויות כמו "לקוחות", "ספקים" או "הצעות מחיר", ושייך אותן לטיוטות, לתבניות ולאנשי קשר.', `<button type="button" class="btn btn-primary" data-action="new-label">${icon('plus', 17)} יצירת תווית ראשונה</button>`)}
  </div>`;
}

function closeLabelEditor() {
  if (activeLabelLayer) { activeLabelLayer.remove(); activeLabelLayer = null; }
}

function openLabelEditor(id = null) {
  closeLabelEditor();
  const l = id ? getLabel(id) : null;
  if (id && !l) { showToast('התווית לא נמצאה.', 'error'); return; }
  labelEditorColor = l?.color || LABEL_COLORS[0];
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.dataset.layer = 'label';
  layer.innerHTML = `<div class="modal modal-sm" role="dialog" aria-modal="true" aria-label="${l ? 'עריכת תווית' : 'תווית חדשה'}">
    <div class="modal-head"><div class="modal-head-main"><h2>${l ? 'עריכת תווית' : 'תווית חדשה'}</h2><p>בחר שם, צבע ותיאור קצר. התווית תופיע בסרגל הצד ובמסננים.</p></div><button type="button" class="icon-btn" data-action="close-label" aria-label="סגירה">${icon('x', 18)}</button></div>
    <div class="modal-body">
      <div class="form-field"><label for="labelName">שם התווית <span class="req">*</span></label><input id="labelName" class="input" maxlength="40" placeholder="למשל: לקוחות" value="${U.esc(l?.name || '')}"></div>
      <div class="form-field" style="margin-top:12px"><span class="form-label">צבע</span><div class="color-grid" id="labelColors">${LABEL_COLORS.map((c) => `<button type="button" class="color-swatch ${c === labelEditorColor ? 'active' : ''}" data-color="${c}" style="background:${c}" title="${c}" aria-label="בחירת צבע ${c}"></button>`).join('')}</div></div>
      <div class="form-field" style="margin-top:12px"><label for="labelDesc">תיאור (לא חובה)</label><textarea id="labelDesc" class="textarea" maxlength="300" placeholder="מה משויך לתווית הזאת?">${U.esc(l?.description || '')}</textarea></div>
      <div class="form-error hidden" id="labelError"></div>
    </div>
    <div class="modal-foot"><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="close-label">ביטול</button><button type="button" class="btn btn-primary" data-action="save-label" data-id="${U.esc(l?.id || '')}">${icon('save', 16)} ${l ? 'שמירת שינויים' : 'יצירת תווית'}</button></div>
  </div>`;
  layer._onEscape = closeLabelEditor;
  layer.addEventListener('click', (e) => {
    if (e.target === layer) { closeLabelEditor(); return; }
    const sw = e.target.closest('.color-swatch');
    if (sw) { labelEditorColor = sw.dataset.color; $$('.color-swatch', layer).forEach((s) => s.classList.toggle('active', s === sw)); }
  });
  layer.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'labelName') { e.preventDefault(); $('[data-action="save-label"]', layer)?.click(); } });
  els.overlayRoot.appendChild(layer);
  activeLabelLayer = layer;
  setTimeout(() => $('#labelName', layer)?.focus(), 40);
}

async function saveLabelFromModal(id) {
  if (!activeLabelLayer) return;
  const layer = activeLabelLayer;
  const name = $('#labelName', layer).value.trim();
  const errEl = $('#labelError', layer);
  if (!name) { errEl.textContent = 'יש להזין שם לתווית.'; errEl.classList.remove('hidden'); $('#labelName', layer).focus(); return; }
  try {
    const res = await bridge.call('labels.save', { id: id || null, name, color: labelEditorColor, description: $('#labelDesc', layer).value });
    applyState(res); closeLabelEditor(); renderView(); showToast(id ? 'התווית עודכנה.' : 'התווית נוצרה.', 'success');
  } catch (err) { errEl.textContent = err.message; errEl.classList.remove('hidden'); }
}

async function deleteLabel(id) {
  const l = getLabel(id);
  if (!l) return;
  const n = countLabelUsage(id);
  const ok = await confirmDialog({ title: 'למחוק את התווית?', message: `התווית "${l.name}" תוסר מ-${n} פריטים. הפריטים עצמם לא יימחקו.`, confirmLabel: 'מחיקת התווית', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try {
    const res = await bridge.call('labels.delete', { id });
    applyState(res);
    if (view === 'label' && viewParam === id) navigate('labels'); else renderView();
    showToast('התווית נמחקה.', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

function renderLabelDetail() {
  const l = getLabel(viewParam);
  if (!l) return `<div class="view">${emptyState('tags', 'התווית לא נמצאה', 'ייתכן שהיא נמחקה.', `<button type="button" class="btn btn-secondary" data-action="go-view" data-view="labels">לכל התוויות</button>`)}</div>`;
  const sent = S.sent.filter((x) => (x.labelIds || []).includes(l.id));
  const drafts = S.drafts.filter((x) => (x.labelIds || []).includes(l.id));
  const tpls = S.templates.filter((x) => (x.labelIds || []).includes(l.id));
  const cons = S.contacts.filter((x) => (x.labelIds || []).includes(l.id));
  const miniSent = sent.map((x) => `<button type="button" class="mini-row" data-action="open-sent" data-id="${U.esc(x.id)}">${icon('send', 16)}<span class="mini-main"><strong>${U.esc(x.subject || '(ללא נושא)')}</strong><span>אל: ${U.esc(U.recipientNames(x.to) || '—')}</span></span><span class="mini-time">${U.esc(U.formatListDate(x.sentAt))}</span></button>`).join('');
  const miniDrafts = drafts.map((x) => `<button type="button" class="mini-row" data-action="open-draft" data-id="${U.esc(x.id)}">${icon('file-pen-line', 16)}<span class="mini-main"><strong>${U.esc(x.subject || '(ללא נושא)')}</strong><span>${U.esc(U.recipientNames(x.to) || 'טיוטה ללא נמען')}</span></span><span class="mini-time">${U.esc(U.relativeTime(x.updatedAt))}</span></button>`).join('');
  const miniTpls = tpls.map((x) => `<button type="button" class="mini-row" data-action="edit-template" data-id="${U.esc(x.id)}">${icon('layout-template', 16)}<span class="mini-main"><strong>${U.esc(x.name)}</strong><span>${U.esc(x.subject || 'ללא נושא')}</span></span><span class="mini-time">${icon('pen-line', 14)}</span></button>`).join('');
  const miniCons = cons.map((c) => `<button type="button" class="mini-row" data-action="edit-contact" data-id="${U.esc(c.id)}">${avatar(c.name || c.email, c.email, 'avatar-sm')}<span class="mini-main"><strong>${U.esc(c.name || c.email)}</strong><span style="direction:ltr;text-align:right">${U.esc(c.email)}</span></span><span class="mini-time">${icon('pen-line', 14)}</span></button>`).join('');
  const sec = (title, ic, arr, html, empty) => `<section class="label-section"><h2 class="label-section-title">${icon(ic, 15)} ${title} <span class="count-badge">${arr.length}</span></h2>${arr.length ? `<div class="panel"><div class="panel-body" style="padding:6px">${html}</div></div>` : `<div class="panel"><div class="panel-empty">${empty}</div></div>`}</section>`;
  return `<div class="view">
    ${viewHeader(l.name, 'כל הפריטים שתויגו בתווית הזאת, במקום אחד.', `<button type="button" class="btn btn-secondary" data-action="edit-label" data-id="${U.esc(l.id)}">${icon('pen-line', 16)} עריכת תווית</button><button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} כתיבת מייל</button>`)}
    <div class="label-view-banner" style="--lc:${U.esc(l.color)}"><span class="label-view-dot"></span><p>${U.esc(l.description) || 'לתווית הזאת עדיין אין תיאור.'}</p></div>
    ${sec('דואר יוצא', 'send', sent, miniSent, 'אין שליחות עם התווית הזאת.')}
    ${sec('טיוטות', 'file-pen-line', drafts, miniDrafts, 'אין טיוטות עם התווית הזאת.')}
    ${sec('תבניות', 'layout-template', tpls, miniTpls, 'אין תבניות עם התווית הזאת.')}
    ${sec('אנשי קשר', 'users', cons, miniCons, 'אין אנשי קשר עם התווית הזאת.')}
  </div>`;
}

/* ================= Scheduled ================= */
function renderScheduled() {
  const items = S.scheduled;
  const list = items.map((x) => {
    const failed = x.status === 'failed';
    const count = (x.attachments || []).filter((a) => !a.inline).length;
    return `<article class="scheduled-card ${failed ? 'failed' : ''}">
      <span class="sched-icon">${icon(failed ? 'circle-alert' : 'calendar-clock', 20)}</span>
      <div class="sched-main">
        <div class="sched-top"><span class="status-badge ${failed ? 'status-failed' : 'status-scheduled'}">${failed ? 'השליחה נכשלה' : 'מתוזמן'}</span><h3 class="sched-subject">${U.esc(x.subject || '(ללא נושא)')}</h3></div>
        <div class="sched-peer">אל: ${U.esc(U.recipientNames(x.to) || U.recipientNames(x.cc) || U.recipientNames(x.bcc) || '—')}${count ? ` · ${icon('paperclip', 12)} ${count}` : ''}${(x.cc || []).length ? ' · כולל עותק' : ''}</div>
        <div class="sched-time">${icon('clock', 13)} ${U.esc(U.formatWeekdayDate(x.scheduledAt))} ${!failed ? `<span class="rel">· ${U.esc(U.timeUntil(x.scheduledAt))}</span>` : ''}</div>
        ${(x.labelIds || []).length ? `<div class="mail-meta" style="margin-top:7px">${labelPills(x.labelIds)}</div>` : ''}
        ${failed ? `<div class="sched-error"><strong>הסיבה:</strong> ${U.esc(x.error || 'שגיאה לא ידועה')}${x.lastAttemptAt ? `<br><span style="opacity:.8">ניסיון אחרון: ${U.esc(U.formatDateTime(x.lastAttemptAt))}</span>` : ''}</div>` : ''}
      </div>
      <div class="sched-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="scheduled-send-now" data-id="${U.esc(x.id)}">${icon(failed ? 'refresh-cw' : 'send-horizontal', 15)} ${failed ? 'נסה שוב' : 'שלח עכשיו'}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="scheduled-to-draft" data-id="${U.esc(x.id)}">${icon('file-pen-line', 15)} שחזור לטיוטה</button>
        <button type="button" class="btn btn-danger-ghost btn-sm" data-action="scheduled-cancel" data-id="${U.esc(x.id)}">${icon('trash-2', 15)} ${failed ? 'מחיקה' : 'ביטול'}</button>
      </div>
    </article>`;
  }).join('');
  return `<div class="view">
    ${viewHeader('מתוזמנות', 'מיילים שייצאו במועד שקבעת. השליחה מתבצעת אוטומטית כשהאפליקציה פתוחה ומחוברת לאינטרנט. אם השליחה נכשלת, מופיעה סיבת השגיאה וכאן אפשר לנסות שוב.', `<button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} תזמון מייל חדש</button>`, items.length)}
    ${items.length ? `<div class="schedule-list">${list}</div>` : emptyState('calendar-clock', 'אין הודעות מתוזמנות', 'בחר "תזמון שליחה" בחלון כתיבת המייל, וההודעה תחכה כאן עד למועד שיצאת אליו.', `<button type="button" class="btn btn-primary" data-action="compose">${icon('pen-line', 17)} כתיבת מייל לתזמון</button>`)}
  </div>`;
}

async function sendScheduledNow(id) {
  const x = S.scheduled.find((it) => it.id === id);
  if (!x) return;
  const failed = x.status === 'failed';
  const ok = await confirmDialog({ title: failed ? 'לנסות לשלוח שוב?' : 'לשלוח את המייל עכשיו?', message: `ההודעה "${x.subject || '(ללא נושא)'}" תישלח מיד אל: ${U.recipientNames(x.to) || U.recipientNames(x.cc) || U.recipientNames(x.bcc) || '—'}.`, confirmLabel: failed ? 'נסה לשלוח שוב' : 'שלח עכשיו', iconName: failed ? 'refresh-cw' : 'send' });
  if (!ok) return;
  const btn = document.querySelector(`[data-action="scheduled-send-now"][data-id="${CSS.escape(id)}"]`);
  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> שולח…`; }
  try {
    const res = await bridge.call('scheduled.sendNow', { id });
    applyState(res.state); renderView();
    showToast('המייל נשלח בהצלחה.', 'success', 5000, { label: 'הצג בדואר יוצא', onClick: () => { navigate('sent'); openSent(res.sentId); } });
  } catch (err) {
    try { const st = await bridge.call('app.getState'); applyState(st); } catch { /* ignore */ }
    renderView();
    showToast(err.message, 'error', 10000);
  }
}

async function cancelScheduled(id) {
  const x = S.scheduled.find((it) => it.id === id);
  if (!x) return;
  const ok = await confirmDialog({ title: x.status === 'failed' ? 'למחוק את ההודעה המתוזמנת?' : 'לבטל את השליחה המתוזמנת?', message: `"${x.subject || '(ללא נושא)'}" לא תישלח, והקבצים המצורפים שלה יימחקו. אפשר לשחזר אותה לטיוטה כדי לא לאבד את התוכן.`, confirmLabel: x.status === 'failed' ? 'מחיקה' : 'ביטול השליחה', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try { const res = await bridge.call('scheduled.cancel', { id }); applyState(res); renderView(); showToast('ההודעה המתוזמנת הוסרה.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function scheduledToDraft(id) {
  try {
    const res = await bridge.call('scheduled.toDraft', { id });
    applyState(res.state);
    renderView();
    openCompose(res.draftId);
  } catch (err) { showToast(err.message, 'error'); }
}

/* ================= Search ================= */
function searchAll(q) {
  const needle = String(q || '').trim().toLowerCase();
  const empty = { sent: [], drafts: [], contacts: [], templates: [], labels: [], scheduled: [] };
  if (!needle) return { ...empty, total: 0 };
  const has = (...vals) => vals.some((v) => String(v ?? '').toLowerCase().includes(needle));
  const labelNames = (ids) => (ids || []).map((id) => getLabel(id)?.name || '').join(' ');
  const res = { ...empty };
  res.sent = S.sent.filter((x) => has(x.subject, U.recipientNames(x.to), U.recipientNames(x.cc), U.recipientNames(x.bcc), U.stripHtml(x.renderedHtml || x.bodyHtml), labelNames(x.labelIds)));
  res.drafts = S.drafts.filter((x) => has(x.subject, U.recipientNames(x.to), U.recipientNames(x.cc), U.recipientNames(x.bcc), U.stripHtml(x.bodyHtml), labelNames(x.labelIds)));
  res.contacts = S.contacts.filter((c) => has(c.name, c.email, c.phone, c.company, c.notes, labelNames(c.labelIds)));
  res.templates = S.templates.filter((t) => has(t.name, t.description, t.subject, U.stripHtml(t.bodyHtml), labelNames(t.labelIds)));
  res.labels = S.labels.filter((l) => has(l.name, l.description));
  res.scheduled = S.scheduled.filter((x) => has(x.subject, U.recipientNames(x.to), U.recipientNames(x.cc), U.recipientNames(x.bcc), U.stripHtml(x.bodyHtml), x.error, labelNames(x.labelIds)));
  res.total = res.sent.length + res.drafts.length + res.contacts.length + res.templates.length + res.labels.length + res.scheduled.length;
  return res;
}

function searchItem(kind, x) {
  if (kind === 'sent') {
    const q = searchOverlayQuery || searchQuery;
    return { ic: 'send', title: U.highlight(x.subject || '(ללא נושא)', q), sub: U.highlight('אל: ' + (U.recipientNames(x.to) || U.recipientNames(x.cc) || '—'), q), avatarHtml: avatar(fullName(x.to[0] || x.cc[0] || { email: '' }), (x.to[0] || x.cc[0] || {}).email, 'avatar-sm') };
  }
  if (kind === 'drafts') {
    const q = searchOverlayQuery || searchQuery;
    return { ic: 'file-pen-line', title: U.highlight(x.subject || '(ללא נושא)', q), sub: 'טיוטה · ' + U.esc(U.recipientNames(x.to) || 'ללא נמען'), avatarHtml: `<span class="avatar avatar-sm" style="background:var(--surface-3);color:var(--muted)">${icon('file-pen-line', 15)}</span>` };
  }
  if (kind === 'contacts') return { title: U.esc(x.name || x.email), sub: U.esc(x.email), avatarHtml: avatar(x.name || x.email, x.email, 'avatar-sm') };
  if (kind === 'templates') return { ic: 'layout-template', title: U.esc(x.name), sub: U.esc(x.subject || 'תבנית ללא נושא'), avatarHtml: '' };
  if (kind === 'labels') return { title: U.esc(x.name), sub: U.esc(x.description || 'תווית'), avatarHtml: `<span class="search-item-icon" style="background:color-mix(in srgb, ${U.esc(x.color)} 16%, transparent);color:${U.esc(x.color)}">${icon('tags', 16)}</span>` };
  return { ic: 'calendar-clock', title: U.esc(x.subject || '(ללא נושא)'), sub: U.esc(U.formatWeekdayDate(x.scheduledAt)), avatarHtml: `<span class="avatar avatar-sm" style="background:var(--surface-3);color:var(--muted)">${icon('calendar-clock', 15)}</span>` };
}

function searchRow(kind, x) {
  const it = searchItem(kind, x);
  return `<button type="button" class="search-item" data-action="search-open" data-kind="${kind}" data-id="${U.esc(x.id)}">${it.avatarHtml || `<span class="search-item-icon">${icon(it.ic, 16)}</span>`}<span class="search-item-main"><strong>${it.title}</strong><span>${it.sub}</span></span>${icon('chevron-left', 15)}</button>`;
}

let searchOverlayQuery = '';

function hideSearchPanel() {
  if (!els.searchPanel) return;
  els.searchPanel.hidden = true;
  els.search?.setAttribute('aria-expanded', 'false');
}

function updateSearchUi() {
  const q = els.search.value.trim();
  searchOverlayQuery = q;
  els.searchClear.hidden = !q;
  if (!q) { hideSearchPanel(); return; }
  const res = searchAll(q);
  let html = '';
  const groups = [['sent', 'דואר יוצא'], ['drafts', 'טיוטות'], ['contacts', 'אנשי קשר'], ['templates', 'תבניות'], ['labels', 'תוויות'], ['scheduled', 'מתוזמנות']];
  for (const [kind, title] of groups) {
    if (!res[kind].length) continue;
    html += `<div class="search-group-title"><span>${title}</span><span>${res[kind].length}</span></div>` + res[kind].slice(0, 3).map((x) => searchRow(kind, x)).join('');
  }
  if (!res.total) html = `<div class="search-empty">לא נמצאו תוצאות עבור "${U.esc(q)}".<br>נסה מילה אחרת, שם נמען או כתובת מייל.</div>`;
  else html += `<div class="search-foot"><button type="button" data-action="search-all">הצג את כל ${res.total} התוצאות ${icon('chevron-left', 14)}</button></div>`;
  els.searchPanel.innerHTML = html;
  els.searchPanel.hidden = false;
  els.search.setAttribute('aria-expanded', 'true');
}

function renderSearchView() {
  const q = searchQuery;
  const res = searchAll(q);
  const groups = [['sent', 'דואר יוצא', 'send'], ['drafts', 'טיוטות', 'file-pen-line'], ['contacts', 'אנשי קשר', 'users'], ['templates', 'תבניות', 'layout-template'], ['labels', 'תוויות', 'tags'], ['scheduled', 'מתוזמנות', 'calendar-clock']];
  let html = '';
  for (const [kind, title, ic] of groups) {
    if (!res[kind].length) continue;
    html += `<section class="section-block"><div class="section-head"><h2>${icon(ic, 17)} ${title} <span class="count-badge">${res[kind].length}</span></h2></div><div class="panel"><div class="panel-body" style="padding:6px">${res[kind].slice(0, 40).map((x) => searchRow(kind, x)).join('')}</div></div></section>`;
  }
  return `<div class="view">
    ${viewHeader(`תוצאות חיפוש`, `עבור "${q}" נמצאו ${res.total} תוצאות. לחץ על תוצאה כדי לפתוח אותה.`, `<button type="button" class="btn btn-secondary" data-action="clear-search">${icon('x', 16)} חיפוש חדש</button>`)}
    ${res.total ? html : emptyState('search', 'לא נמצאו תוצאות', `לא מצאנו טיוטות, שליחות, אנשי קשר או תבניות שמתאימים ל־"${q}". נסה מילה אחרת.`, `<button type="button" class="btn btn-primary" data-action="clear-search">חיפוש חדש</button>`)}
  </div>`;
}

function doSearchAll() {
  const q = els.search.value.trim();
  if (!q) return;
  searchQuery = q;
  navigate('search');
  els.search.blur();
}

function clearSearch() {
  const wasSearchView = view === 'search';
  els.search.value = '';
  searchQuery = '';
  searchOverlayQuery = '';
  els.searchClear.hidden = true;
  hideSearchPanel();
  if (wasSearchView) navigate('home');
  els.search.focus();
}

function openSearchResult(kind, id) {
  hideSearchPanel();
  els.search.blur();
  if (kind === 'sent') openSent(id);
  else if (kind === 'drafts') openCompose(id);
  else if (kind === 'contacts') openContactEditor(id);
  else if (kind === 'templates') openTemplateEditor(id);
  else if (kind === 'labels') navigate('label', id);
  else if (kind === 'scheduled') navigate('scheduled');
}

/* ================= Settings ================= */
function cleanupSettingsEditor() {
  if (activeSettingsEditor) {
    try { activeSettingsEditor.destroy(); } catch { /* ignore */ }
    activeSettingsEditor = null;
  }
}

function mountSettingsEditor() {
  cleanupSettingsEditor();
  if (settingsTab !== 'signature') return;
  const toolbar = $('#sigToolbar');
  const body = $('#sigBody');
  if (!toolbar || !body) return;
  const editor = createEditor({ toolbar, editor: body, showImage: false, placeholder: 'כתוב כאן את החתימה שתצורף למיילים… אפשר להשתמש בעיצוב, בקישורים ובאימוג׳י.' });
  editor.setHTML(S.settings.signatureHtml || '');
  editor.setDefaultFont(S.settings.defaultFont, S.settings.defaultFontSize);
  activeSettingsEditor = editor;
}

function renderSettings() {
  const tabs = [
    { id: 'account', label: 'חשבון ושליחה', ic: 'key-round' },
    { id: 'signature', label: 'חתימה ופרופיל', ic: 'pen-line' },
    { id: 'appearance', label: 'מראה ועיצוב', ic: 'palette' },
    { id: 'compose', label: 'ברירת מחדל לכתיבה', ic: 'sliders-horizontal' },
    { id: 'data', label: 'נתונים וגיבוי', ic: 'database' },
    { id: 'about', label: 'אודות ומקשרים', ic: 'info' }
  ];
  return `<div class="view">
    ${viewHeader('הגדרות', 'ניהול מלא של החשבון, החתימה, המראה, ברירת המחדל לכתיבה והנתונים המקומיים.')}
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="אזורי הגדרות">${tabs.map((t) => `<button type="button" class="${settingsTab === t.id ? 'active' : ''}" data-action="settings-tab" data-tab="${t.id}">${icon(t.ic, 17)} ${t.label}</button>`).join('')}</nav>
      <div class="settings-panel">${renderSettingsPanel()}</div>
    </div>
  </div>`;
}

function renderSettingsPanel() {
  if (settingsTab === 'signature') return renderSignatureSettings();
  if (settingsTab === 'appearance') return renderAppearanceSettings();
  if (settingsTab === 'compose') return renderComposeSettings();
  if (settingsTab === 'data') return renderDataSettings();
  if (settingsTab === 'about') return renderAboutSettings();
  return renderAccountSettings();
}

function renderAccountSettings() {
  const s = S.settings;
  const ready = hasAccount();
  return `<div class="settings-two-col">
    <section class="settings-card">
      <div class="settings-card-head"><h3>${icon('key-round', 19)} חשבון Gmail ושליחה</h3><p class="card-desc">האפליקציה מתחברת ל-Gmail רק כדי לשלוח מיילים, באמצעות סיסמת אפליקציה.</p></div>
      <div class="status-strip ${ready ? 'ok' : 'warn'}">${icon(ready ? 'shield-check' : 'circle-alert', 18)}<div>${ready ? `<strong>החשבון מוכן לשליחה</strong>מיילים יישלחו מכתובת ${U.esc(s.email)} דרך SMTP מאובטח של Gmail.` : `<strong>השליחה עדיין לא מוכנה</strong>${!s.email ? 'יש להזין כתובת Gmail.' : 'יש להזין ולשמור סיסמת אפליקציה בת 16 תווים.'}`}</div></div>
      <div class="form-grid">
        <div class="form-field"><label for="accName">שם השולח (יופיע בשדה "מאת")</label><input id="accName" class="input" maxlength="120" placeholder="למשל: דנה כהן" value="${U.esc(s.displayName)}"></div>
        <div class="form-field"><label for="accEmail">כתובת Gmail <span class="req">*</span></label><input id="accEmail" class="input field-ltr" type="email" maxlength="254" placeholder="name@gmail.com" value="${U.esc(s.email)}" autocomplete="off"></div>
        <div class="form-field full"><label for="accReply">כתובת למענה (Reply-To) — לא חובה</label><input id="accReply" class="input field-ltr" type="email" maxlength="254" placeholder="אם רוצים שתשובות יגיעו לכתובת אחרת" value="${U.esc(s.replyTo)}"><span class="field-hint">כשנמען לוחץ "השב", התשובה תגיע לכתובת הזאת במקום לכתובת השולחת.</span></div>
        <div class="form-field full"><label for="accPassword">סיסמת אפליקציה של Google ${S.hasPassword ? '' : '<span class="req">*</span>'}</label><div class="input-wrap"><input id="accPassword" class="input field-ltr" type="password" maxlength="30" placeholder="${S.hasPassword ? 'שמורה במאובטח — השאר ריק כדי לא לשנות' : '16 תווים, אפשר להזין עם רווחים'}" autocomplete="new-password" spellcheck="false"><button type="button" class="input-eye" data-action="toggle-password" data-target="accPassword" title="הצגת או הסתרת הסיסמה" aria-label="הצגת או הסתרת הסיסמה">${icon('eye', 17)}</button></div><span class="field-hint">${S.hasPassword ? 'סיסמה שמורה במחשב. אם תזין סיסמה חדשה, היא תחליף את הקיימת.' : 'זאת לא סיסמת החשבון. מייצרים סיסמה נפרדת בת 16 תווים בחשבון Google.'}</span></div>
      </div>
      <div class="settings-actions"><button type="button" class="btn btn-primary" data-action="save-account">${icon('save', 16)} שמירת חשבון</button><button type="button" class="btn btn-secondary" data-action="test-account">${icon('zap', 16)} בדיקת חיבור</button>${S.hasPassword ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-action="remove-password">${icon('trash-2', 14)} הסרת הסיסמה השמורה</button>` : ''}</div>
      <div id="accountTestResult" class="test-result"></div>
    </section>
    <section class="settings-card">
      <div class="settings-card-head"><h3>${icon('key-round', 19)} איך משיגים סיסמת אפליקציה?</h3><p class="card-desc">סיסמת אפליקציה היא סיסמה חד־פעמית ש-Google מייצרת עבורך. היא מאפשרת לשלוח מיילים בלי לחשוף את סיסמת החשבון.</p></div>
      <ol class="help-steps">
        <li>היכנס לחשבון Google שלך והפעל <strong>אימות דו־שלבי</strong> (אם עוד לא פעיל).</li>
        <li>פתח את <a data-action="open-app-passwords">דף סיסמאות האפליקציה</a> בחשבון Google.</li>
        <li>הקלד שם לזיהוי, למשל "דואר יוצא", ולחץ על <strong>יצירה</strong>.</li>
        <li>העתק את הסיסמה בת 16 התווים שהתקבלה והדבק אותה בשדה שמשמאל. אפשר להזין אותה עם רווחים.</li>
      </ol>
      <button type="button" class="btn btn-secondary btn-sm" data-action="open-app-passwords">${icon('external-link', 15)} פתיחת דף סיסמאות האפליקציה</button>
      <div class="secure-note">${icon('shield-check', 15)}<span>הסיסמה נשמרת מוצפנת במחשב הזה בלבד (Windows DPAPI) ואינה נשלחת לשום מקום מלבד שרת Gmail. היא גם לא נכללת בקובצי גיבוי.</span></div>
      <div class="secure-note">${icon('info', 15)}<span>האפליקציה שולחת מיילים בלבד. אין כאן קבלת מיילים, אין תיבת דואר נכנס ואין קריאה של הודעות.</span></div>
    </section>
  </div>
  ${vacationCardHtml()}`;
}

function vacationCardHtml() {
  return `<section class="settings-card vacation-card">
    <div class="settings-card-head"><h3>${icon('calendar-clock', 19)} הודעת חופשה אוטומטית ב-Gmail — מומלץ להגדיר</h3><p class="card-desc">התוכנה שולחת מיילים בלבד ואינה קוראת מיילים נכנסים. מי ששולח אליך מייל לא יקבל ממך תשובה מהתוכנה. כדאי להפעיל ב-Gmail מענה אוטומטי לחופשה, שישלח לכל מייל נכנס הודעה קבועה שמסבירה שהכתובת משמשת לשליחת מיילים בלבד.</p></div>
    <div class="vacation-grid">
      <div class="vacation-how">
        <ol class="help-steps">
          <li>נכנסים ל-Gmail ולוחצים על סמל גלגל השיניים (⚙) ואז על <strong>הגדרות</strong>.</li>
          <li>נשארים בלשונית <strong>כללי</strong> וגוללים אל <strong>מענה אוטומטי לחופשה</strong>.</li>
          <li>מסמנים <strong>הפעלת מענה אוטומטי לחופשה</strong>, בוחרים תאריך התחלה (ואפשר גם תאריך סיום), ומדביקים את הנוסח המוצע.</li>
          <li>לוחצים על <strong>שמירת שינויים</strong>. מעכשיו כל מי שישלח אליך מייל יקבל את ההסבר אוטומטית.</li>
        </ol>
        <div class="vacation-actions">
          <button type="button" class="btn btn-primary" data-action="open-gmail-vacation">${icon('external-link', 16)} פתיחת הגדרות Gmail</button>
          <button type="button" class="btn btn-secondary" data-action="copy-vacation-text">${icon('copy', 16)} העתקת הנוסח המוצע</button>
        </div>
      </div>
      <div class="vacation-snippet">
        <span class="form-label">נוסח מוצע להודעה החוזרת</span>
        <div class="vacation-text" id="vacationText">${U.esc(VACATION_REPLY_TEXT)}</div>
      </div>
    </div>
    <div class="secure-note">${icon('info', 15)}<span><strong>חשוב לדעת:</strong> מענה אוטומטי ב-Gmail פועל רק על מיילים נכנסים לחשבון Gmail עצמו, ואינו קשור לשליחת מיילים מהתוכנה. אפשר להפעיל אותו גם בלי קשר לחופשה — הוא פשוט עונה לכל מי ששולח אליך.</span></div>
  </section>`;
}

function renderSignatureSettings() {
  const s = S.settings;
  return `<section class="settings-card">
    <div class="settings-card-head"><h3>${icon('pen-line', 19)} חתימת מייל</h3><p class="card-desc">החתימה מתווספת למיילים חדשים כשהאפשרות מסומנת. אפשר לעצב אותה, להוסיף קישורים ואימוג׳י, ולהפעיל או לכבות אותה לכל מייל בנפרד.</p></div>
    <div class="settings-editor"><div id="sigToolbar"></div><div class="editor-scroll"><div id="sigBody"></div></div></div>
    <label class="checkbox-row" style="margin-top:13px"><input type="checkbox" id="sigInclude" ${s.includeSignature ? 'checked' : ''}><span>צרף את החתימה כברירת מחדל למיילים חדשים<small>אפשר לשנות זאת בכל מייל בחלון הכתיבה.</small></span></label>
    <div class="settings-actions"><button type="button" class="btn btn-primary" data-action="save-signature">${icon('save', 16)} שמירת החתימה</button><button type="button" class="btn btn-ghost" data-action="clear-signature">${icon('eraser', 16)} ניקוי התוכן</button></div>
    <div class="secure-note">${icon('info', 15)}<span><strong>משפט קבוע בכל מייל:</strong> ${U.esc(SERVICE_FOOTER_TEXT)}. המשפט מתווסף אוטומטית לכל מייל שנשלח, גם אם החתימה כבויה.</span></div>
  </section>
  <section class="settings-card">
    <div class="settings-card-head"><h3>${icon('user-round', 19)} זהות השולח</h3></div>
    <div class="info-list"><div class="info-row"><span class="info-key">שם השולח</span><span class="info-val">${U.esc(s.displayName) || '<span class="muted">לא הוגדר</span>'}</span></div><div class="info-row"><span class="info-key">כתובת השולחת</span><span class="info-val" style="direction:ltr;text-align:right">${U.esc(s.email) || '<span class="muted">לא הוגדרה</span>'}</span></div><div class="info-row"><span class="info-key">שם וכתובת</span><span class="info-val">אפשר לעדכן אותם בלשונית "חשבון ושליחה".</span></div></div>
  </section>`;
}

function renderAppearanceSettings() {
  const s = S.settings;
  const themes = [{ id: 'light', label: 'בהיר', ic: 'sun', cls: '' }, { id: 'dark', label: 'כהה', ic: 'moon', cls: 'dark' }, { id: 'system', label: 'לפי המערכת', ic: 'monitor', cls: 'auto' }];
  const accent = ACCENTS[s.accent] || ACCENTS.blue;
  return `<section class="settings-card">
    <div class="settings-card-head"><h3>${icon('palette', 19)} מראה האפליקציה</h3><p class="card-desc">בחר מצב תצוגה, צבע ראשי וצפיפות מידע. השינויים חלים מיד ונשמרים אוטומטית.</p></div>
    <div class="form-field"><span class="form-label">מצב תצוגה</span><div class="theme-cards">${themes.map((t) => `<button type="button" class="theme-card ${s.theme === t.id ? 'active' : ''}" data-action="set-theme" data-theme-pick="${t.id}" aria-pressed="${s.theme === t.id ? 'true' : 'false'}"><span class="theme-preview ${t.cls}"><span class="tp-side"><span class="tp-bar"></span><span class="tp-bar" style="width:60%"></span></span><span class="tp-main"><span class="tp-bar" style="width:55%"></span><span class="tp-card"><span class="tp-dot"></span><span class="tp-line"></span></span></span></span><strong>${icon(t.ic, 15)} ${t.label}</strong></button>`).join('')}</div></div>
    <div class="form-field" style="margin-top:16px"><span class="form-label">צבע ראשי</span><div class="accent-grid">${Object.entries(ACCENTS).map(([id, a]) => `<button type="button" class="accent-swatch ${s.accent === id ? 'active' : ''}" data-action="set-accent" data-accent="${id}" style="--a:${a.a};--b:${a.b}" title="${a.label}" aria-label="צבע ${a.label}" aria-pressed="${s.accent === id ? 'true' : 'false'}"></button>`).join('')}</div></div>
    <div class="form-field" style="margin-top:16px"><span class="form-label">סגנון ממשק</span><div class="segmented"><button type="button" class="${(localStorage.getItem('doryotze_ui_style') || 'win11') === 'win11' ? 'active' : ''}" data-action="set-ui-style" data-ui-style="win11">Windows 11</button><button type="button" class="${localStorage.getItem('doryotze_ui_style') === 'gmail' ? 'active' : ''}" data-action="set-ui-style" data-ui-style="gmail">Gmail</button></div><span class="field-hint">בחר בין העיצוב המוכר של Windows 11 לבין עיצוב מלא בסגנון Gmail.</span></div>
    <div class="form-field" style="margin-top:16px"><span class="form-label">צפיפות תצוגה</span><div class="segmented"><button type="button" class="${s.density !== 'compact' ? 'active' : ''}" data-action="set-density" data-density="comfortable">נוח</button><button type="button" class="${s.density === 'compact' ? 'active' : ''}" data-action="set-density" data-density="compact">צפוף</button></div><span class="field-hint">מצב צפוף מציג יותר שורות במסך ומסתיר תקצירים.</span></div>
    <div class="settings-preview" style="--accent:${accent.a};--accent-2:${accent.b}"><div class="settings-preview-text"><strong>התצוגה המקדימה שלך</strong><small>כך ייראו כפתורים, תוויות והדגשות באפליקציה.</small></div><span class="status-badge status-scheduled">${icon('sparkles', 13)} תווית לדוגמה</span><button type="button" class="btn btn-primary btn-sm">${icon('send', 15)} שליחת מייל</button></div>
  </section>
  <section class="settings-card" style="margin-top:14px">
    <div class="settings-card-head"><h3>${icon('sparkles', 19)} תוסף עיצובימייל (Sigura)</h3><p class="card-desc">אפשר להפעיל את תבניות העיצוב של התוסף עיצובימייל ישירות בתוך התוכנה — אופציונלי לגמרי.</p></div>
    <div class="settings-row">
      <div class="settings-row-text"><strong>הפעלת עיצובימייל</strong><small>${localStorage.getItem('doryotze_sigura_enabled') === '1' ? 'פעיל — כפתור תבניות עיצובימייל זמין בחלון הכתיבה ובתצוגה.' : 'כבוי כברירת מחדל.'}</small></div>
      <div style="display:flex;gap:8px;align-items:center">
        <button type="button" class="btn ${localStorage.getItem('doryotze_sigura_enabled') === '1' ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="toggle-sigura">${localStorage.getItem('doryotze_sigura_enabled') === '1' ? 'השבת' : 'הפעלה'}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="open-sigura">${icon('layout-template', 15)} צפייה בתבניות</button>
      </div>
    </div>
  </section>`;
}

function renderComposeSettings() {
  const s = S.settings;
  return `<section class="settings-card">
    <div class="settings-card-head"><h3>${icon('sliders-horizontal', 19)} ברירת מחדל לכתיבת מייל</h3><p class="card-desc">ההגדרות האלה חלות על כל מייל חדש. אפשר לשנות אותן לכל מייל בנפרד בחלון הכתיבה.</p></div>
    <div class="form-grid">
      <div class="form-field"><label for="setFont">גופן ברירת מחדל</label><select id="setFont" class="select">${FONT_FAMILIES.map((f) => `<option value="${U.esc(f.value)}" ${s.defaultFont === f.value ? 'selected' : ''}>${U.esc(f.label)}</option>`).join('')}</select></div>
      <div class="form-field"><label for="setSize">גודל טקסט</label><select id="setSize" class="select">${FONT_SIZES.map((n) => `<option value="${n}" ${Number(s.defaultFontSize) === n ? 'selected' : ''}>${n} px</option>`).join('')}</select></div>
      <div class="form-field"><label for="setImportance">חשיבות ברירת מחדל</label><select id="setImportance" class="select">${Object.entries(IMPORTANCE_LABELS).map(([k, v]) => `<option value="${k}" ${s.defaultImportance === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="form-field"><label for="setConfirm">אישור לפני שליחה</label><select id="setConfirm" class="select"><option value="no" ${!s.confirmSend ? 'selected' : ''}>לא — שליחה מיידית</option><option value="yes" ${s.confirmSend ? 'selected' : ''}>כן — להציג אישור ונמענים</option></select></div>
      <div class="form-field"><label for="setCc">עותק (Cc) קבוע — לא חובה</label><input id="setCc" class="input" placeholder="למשל: office@example.com" value="${U.esc(s.defaultCc)}"><span class="field-hint">אפשר להזין כמה כתובות מופרדות בפסיק.</span></div>
      <div class="form-field"><label for="setBcc">עותק מוסתר (Bcc) קבוע — לא חובה</label><input id="setBcc" class="input" placeholder="למשל: archive@example.com" value="${U.esc(s.defaultBcc)}"><span class="field-hint">הנמענים בשדה הזה לא יראו זה את זה.</span></div>
    </div>
    <div style="margin-top:14px;display:flex;flex-direction:column;gap:9px">
      <label class="checkbox-row"><input type="checkbox" id="setAutoSave" ${s.autoSave ? 'checked' : ''}><span>שמירה אוטומטית של טיוטות<small>הטיוטה נשמרת בזמן הכתיבה. אם האפשרות כבויה, אפשר לשמור ידנית בכפתור "שמירת טיוטה".</small></span></label>
    </div>
    <div class="settings-actions"><button type="button" class="btn btn-primary" data-action="save-compose-settings">${icon('save', 16)} שמירת ברירות המחדל</button></div>
  </section>`;
}

function renderDataSettings() {
  const dir = S.info?.dataDir || '';
  const portableStrip = S.info?.portable ? `<div class="status-strip info portable-strip">${icon('hard-drive', 18)}<div><strong>מצב נייד פעיל</strong>כל הנתונים (הגדרות, טיוטות, אנשי קשר, קבצים מצורפים והסיסמה המוצפנת) נשמרים בתיקיית <code>Data</code> שליד קובץ התוכנה. אפשר להעביר את התיקייה עם דיסק און קי. במחשב אחר יש להזין מחדש את סיסמת האפליקציה.</div></div>` : '';
  const attCount = ['drafts', 'sent', 'scheduled'].reduce((n, k) => n + S[k].reduce((m, x) => m + (x.attachments || []).length, 0), 0);
  const clearBtn = (action, label, cls, disabled = false) => `<button type="button" class="btn ${cls} btn-sm" data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  return `<section class="settings-card">
    <div class="settings-card-head"><h3>${icon('database', 19)} גיבוי ושחזור</h3><p class="card-desc">גיבוי מלא שומר קובץ JSON אחד עם כל הנתונים והקבצים המצורפים. אפשר להעביר אותו למחשב אחר ולשחזר הכול.</p></div>
    <div class="status-strip info">${icon('shield-check', 18)}<div><strong>מה נכלל בגיבוי?</strong>הגדרות, אנשי קשר, תוויות, טיוטות, תבניות, היסטוריית שליחה, הודעות מתוזמנות וקבצים מצורפים. סיסמת האפליקציה אינה נכללת מטעמי אבטחה.</div></div>
    <div class="settings-actions" style="margin-top:0"><button type="button" class="btn btn-primary" data-action="export-backup">${icon('download', 16)} ייצוא גיבוי מלא</button><button type="button" class="btn btn-secondary" data-action="import-backup">${icon('upload', 16)} שחזור מגיבוי</button></div>
  </section>
  <section class="settings-card">
    <div class="settings-card-head"><h3>${icon('hard-drive', 19)} אחסון מקומי</h3><p class="card-desc">כל הנתונים נשמרים בתיקייה במחשב שלך. שום נתון לא נשלח לענן של האפליקציה.</p></div>
    ${portableStrip}
    <div class="info-list">
      <div class="info-row"><span class="info-key">תיקיית הנתונים</span><span class="info-val"><div class="code-line"><code>${U.esc(dir)}</code><button type="button" class="row-icon-btn" data-action="copy-data-dir" title="העתקת הנתיב" aria-label="העתקת הנתיב">${icon('copy', 14)}</button></div></span></div>
      <div class="info-row"><span class="info-key">מה שמור כרגע</span><span class="info-val">${S.sent.length} שליחות · ${S.drafts.length} טיוטות · ${S.scheduled.length} מתוזמנות · ${S.templates.length} תבניות · ${S.contacts.length} אנשי קשר · ${S.labels.length} תוויות · ${attCount} קבצים מצורפים</span></div>
    </div>
    <div class="settings-actions"><button type="button" class="btn btn-secondary btn-sm" data-action="open-data-folder">${icon('folder-open', 15)} פתיחת תיקיית הנתונים</button><button type="button" class="btn btn-secondary btn-sm" data-action="cleanup-attachments">${icon('sparkles', 15)} ניקוי קבצים מצורפים מיותרים</button></div>
  </section>
  <section class="settings-card danger-zone">
    <div class="settings-card-head"><h3>${icon('circle-alert', 19)} אזור מחיקה ואיפוס</h3><p class="card-desc">פעולות אלה בלתי הפיכות. לפני מחיקה או איפוס מומלץ לייצא גיבוי מלא.</p></div>
    <div class="danger-item"><div class="danger-item-text"><strong>מחיקת היסטוריית השליחה</strong><small>ימחק את כל המיילים שנשלחו מהאפליקציה, כולל הקבצים המצורפים שלהם. המיילים שכבר הגיעו לנמענים יישארו אצלם.</small></div>${clearBtn('clear-sent', 'מחיקת כל השליחות', 'btn-danger-ghost', !S.sent.length)}</div>
    <div class="danger-item"><div class="danger-item-text"><strong>מחיקת כל הטיוטות</strong><small>ימחק את כל הטיוטות והקבצים המצורפים שלהן.</small></div>${clearBtn('clear-drafts', 'מחיקת כל הטיוטות', 'btn-danger-ghost', !S.drafts.length)}</div>
    <div class="danger-item"><div class="danger-item-text"><strong>איפוס מלא של האפליקציה</strong><small>ימחק הכול: חשבון וסיסמה, אנשי קשר, תוויות, טיוטות, תבניות, שליחות ומתוזמנות. האפליקציה תחזור למצב התחלתי.</small></div>${clearBtn('reset-all', 'איפוס מלא', 'btn-danger')}</div>
  </section>`;
}

function renderAboutSettings() {
  const s = S.settings;
  return `<section class="settings-card">
    <div class="about-hero"><img src="assets/app-256.png" alt="לוגו דואר יוצא"><div><h4>דואר יוצא</h4><p>גרסה ${U.esc(S.info?.version || '1.1.0')} · שירות לשליחת מיילים בלבד, ללא קבלת מיילים</p></div></div>
    <p class="card-desc">אפליקציית שולחן עבודה בעברית לשליחת מיילים מעוצבים דרך חשבון Gmail, עם סיסמת אפליקציה, בעיצוב Windows 11. כל הנתונים נשמרים במחשב. הממשק בנוי ב-HTML, CSS ו-JavaScript ומרצה על מנוע WebView2 המובנה בווינדוס — אותה שכבת ממשק אפשר לארוז בעתיד גם לאנדרואיד.</p>
    <div class="info-list" style="margin-top:14px">
      <div class="info-row"><span class="info-key">גרסה</span><span class="info-val">${U.esc(S.info?.version || '1.1.0')}</span></div>
      <div class="info-row"><span class="info-key">מנוע תצוגה</span><span class="info-val">${S.info?.webViewVersion ? 'Microsoft Edge WebView2 ' + U.esc(S.info.webViewVersion) : 'WebView2'}</span></div>
      <div class="info-row"><span class="info-key">חשבון מוגדר</span><span class="info-val">${U.esc(s.email) || 'לא הוגדר'}${S.hasPassword ? ' · סיסמת אפליקציה שמורה' : ' · אין סיסמה שמורה'}</span></div>
      <div class="info-row"><span class="info-key">מצב שליחה</span><span class="info-val">${S.info?.testMode ? 'שרת SMTP מקומי לבדיקות (מצב פיתוח)' : 'Gmail SMTP מאובטח (smtp.gmail.com:465, SSL)'}</span></div>
      <div class="info-row"><span class="info-key">מצב הפעלה</span><span class="info-val">${S.info?.portable ? 'נייד — כל הנתונים נשמרים בתיקיית Data שליד קובץ התוכנה' : 'רגיל — הנתונים נשמרים בתיקיית AppData של המשתמש'}</span></div>
      <div class="info-row"><span class="info-key">תיקיית נתונים</span><span class="info-val"><div class="code-line"><code>${U.esc(S.info?.dataDir || '')}</code></div></span></div>
      ${window.AndroidMailBridge ? `<div class="info-row"><span class="info-key">עדכונים</span><span class="info-val"><button type="button" class="btn btn-secondary btn-sm" data-action="check-app-update">${icon('refresh-cw', 15)} בדיקת עדכונים</button></span></div>` : ''}
    </div>
  </section>
  <section class="settings-card">
    <div class="settings-card-head"><h3>${icon('shield-check', 19)} מה האפליקציה עושה — ומה לא</h3></div>
    <div class="info-list">
      <div class="info-row"><span class="info-key">כן</span><span class="info-val">כתיבה ועיצוב מיילים, קבצים מצורפים ותמונות בגוף, אנשי קשר, תוויות מקומיות, טיוטות, תבניות, תזמון שליחה, היסטוריית שליחה, גיבוי ושחזור.</span></div>
      <div class="info-row"><span class="info-key">לא</span><span class="info-val">אין קבלת מיילים, אין תיבת דואר נכנס, אין קריאת הודעות, אין סימון כנקרא ואין סנכרון תוויות עם Gmail. התוויות כאן מקומיות לאפליקציה.</span></div>
      <div class="info-row"><span class="info-key">מומלץ</span><span class="info-val">כדי שמי ששולח אליך יקבל מענה, הפעל ב-Gmail <a data-action="open-gmail-vacation">מענה אוטומטי לחופשה</a> שישיב לכל מייל נכנס שהכתובת משמשת לשליחת מיילים בלבד, ללא קבלת מיילים.</span></div>
      <div class="info-row"><span class="info-key">אבטחה</span><span class="info-val">הסיסמה שמורה בהצפנת Windows DPAPI למשתמש הנוכחי. החיבור ל-Gmail הוא ב-SSL ישיר (פורט 465) והאימות נעשה באמצעות סיסמת האפליקציה בלבד.</span></div>
    </div>
  </section>
  <section class="settings-card">
    <div class="settings-card-head"><h3>${icon('zap', 19)} מקשי קיצור</h3></div>
    <div class="shortcut-grid">
      <div class="shortcut-row"><span>כתיבת מייל חדש</span><kbd>Ctrl + N</kbd></div><div class="shortcut-row"><span>חיפוש בכל התוכן</span><kbd>Ctrl + K</kbd></div>
      <div class="shortcut-row"><span>שליחת המייל הפתוח</span><kbd>Ctrl + Enter</kbd></div><div class="shortcut-row"><span>סגירת חלון או ביטול</span><kbd>Esc</kbd></div>
      <div class="shortcut-row"><span>שמירת טיוטה ידנית</span><kbd>Ctrl + S</kbd></div><div class="shortcut-row"><span>פתיחת חיפוש מהתוצאות</span><kbd>Enter</kbd></div>
    </div>
  </section>
  <section class="settings-card"><div class="card-desc" style="text-align:center">נבנה עם .NET, WebView2, MailKit, Heebo, Lucide ו-DOMPurify. תודות לכל פרויקטי הקוד הפתוח.</div></section>`;
}

/* ================= Settings actions ================= */
async function patchSettings(patch, keepScroll = true) {
  const sc = els.content.scrollTop;
  try {
    const res = await bridge.call('settings.save', { ...S.settings, ...patch });
    applyState(res);
    renderView();
    if (keepScroll) els.content.scrollTop = sc;
  } catch (err) { showToast(err.message, 'error'); }
}

function accountResult(kind, html) {
  const el = $('#accountTestResult');
  if (!el) return;
  el.innerHTML = kind === 'loading' ? `<div class="status-strip info" style="margin-bottom:0"><span class="spinner"></span><div>${html}</div></div>` : kind === 'ok' ? `<div class="status-strip ok" style="margin-bottom:0">${icon('circle-check', 18)}<div>${html}</div></div>` : `<div class="form-error" style="margin-top:0">${html}</div>`;
}

async function testAccountFromSettings() {
  const email = $('#accEmail')?.value.trim() || '';
  const pwd = $('#accPassword')?.value || '';
  if (!U.emailValid(email)) { accountResult('error', 'יש להזין כתובת Gmail תקינה לפני הבדיקה.'); return; }
  const cleaned = pwd.replace(/\s+/g, '');
  if (cleaned && !S.info?.testMode && cleaned.length !== 16) { accountResult('error', 'סיסמת אפליקציה של Google חייבת להכיל 16 תווים.'); return; }
  if (!cleaned && !S.hasPassword && !S.info?.testMode) { accountResult('error', 'יש להזין סיסמת אפליקציה של Google.'); return; }
  const btn = document.querySelector('[data-action="test-account"]');
  let old = '';
  if (btn) { old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> בודק חיבור…`; }
  accountResult('loading', 'מתחבר לשרת Gmail ובודק את סיסמת האפליקציה…');
  try {
    const res = await bridge.call('account.test', { displayName: $('#accName')?.value || '', email, appPassword: cleaned || undefined });
    accountResult('ok', `<strong>החיבור עובד</strong>${U.esc(res.message || 'החיבור ל-Gmail עבר בהצלחה.')}`);
  } catch (err) {
    accountResult('error', U.esc(err.message));
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
  }
}

async function saveAccountFromSettings() {
  const email = $('#accEmail')?.value.trim() || '';
  const replyTo = $('#accReply')?.value.trim() || '';
  const pwd = ($('#accPassword')?.value || '').replace(/\s+/g, '');
  const name = $('#accName')?.value.trim() || '';
  if (!U.emailValid(email)) { accountResult('error', 'יש להזין כתובת Gmail תקינה.'); $('#accEmail')?.focus(); return; }
  if (replyTo && !U.emailValid(replyTo)) { accountResult('error', 'כתובת ה-Reply-To אינה תקינה.'); $('#accReply')?.focus(); return; }
  if (pwd && !S.info?.testMode && pwd.length !== 16) { accountResult('error', 'סיסמת אפליקציה של Google חייבת להכיל 16 תווים. אפשר להזין אותה עם רווחים.'); $('#accPassword')?.focus(); return; }
  const oldEmail = S.settings.email;
  try {
    const res = await bridge.call('account.save', { displayName: name, email, replyTo, appPassword: pwd });
    applyState(res);
    renderView();
    const changed = oldEmail && oldEmail.toLowerCase() !== email.toLowerCase();
    if (changed && !pwd && !S.hasPassword) showToast('החשבון נשמר. כתובת השולח השתנתה — יש להזין סיסמת אפליקציה חדשה.', 'warning', 7000);
    else showToast('החשבון נשמר בהצלחה.', 'success');
  } catch (err) { accountResult('error', U.esc(err.message)); }
}

async function removeStoredPassword() {
  const ok = await confirmDialog({ title: 'להסיר את הסיסמה השמורה?', message: 'הסיסמה תימחק מהמחשב. לא ניתן יהיה לשלוח מיילים עד שתזין סיסמת אפליקציה חדשה.', confirmLabel: 'הסרת הסיסמה', danger: true, iconName: 'key-round' });
  if (!ok) return;
  try { const res = await bridge.call('account.clearPassword'); applyState(res); renderView(); showToast('הסיסמה השמורה הוסרה.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function saveSignatureSettings() {
  if (!activeSettingsEditor) return;
  const html = activeSettingsEditor.getHTML();
  const include = $('#sigInclude')?.checked ?? true;
  try {
    const res = await bridge.call('settings.save', { ...S.settings, signatureHtml: html, includeSignature: include });
    applyState(res); renderView();
    showToast('החתימה נשמרה.', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

async function saveComposeSettingsFromPanel() {
  const patch = {
    defaultFont: $('#setFont')?.value || 'Arial',
    defaultFontSize: Number($('#setSize')?.value) || 14,
    defaultImportance: $('#setImportance')?.value || 'normal',
    confirmSend: $('#setConfirm')?.value === 'yes',
    autoSave: !!$('#setAutoSave')?.checked,
    defaultCc: $('#setCc')?.value.trim() || '',
    defaultBcc: $('#setBcc')?.value.trim() || ''
  };
  for (const key of ['defaultCc', 'defaultBcc']) {
    if (patch[key]) { const parsed = U.parseRecipientsText(patch[key]); if (parsed.invalid.length || parsed.valid.length === 0) { showToast(`הכתובת בשדה ${key === 'defaultCc' ? 'עותק קבוע' : 'עותק מוסתר קבוע'} אינה תקינה.`, 'error'); return; } }
  }
  try { const res = await bridge.call('settings.save', { ...S.settings, ...patch }); applyState(res); renderView(); showToast('ברירות המחדל נשמרו.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function openAppPasswords() {
  try { await bridge.call('shell.openExternal', { url: 'https://myaccount.google.com/apppasswords' }); } catch (err) { showToast(err.message, 'error'); }
}

async function openGmailVacation() {
  try { await bridge.call('shell.openExternal', { url: GMAIL_VACATION_URL }); } catch (err) { showToast(err.message, 'error'); }
}

async function copyVacationText() {
  const ok = await U.copyText(VACATION_REPLY_TEXT);
  showToast(ok ? 'נוסח ההודעה החוזרת הועתק. אפשר להדביק אותו בהגדרות Gmail.' : 'לא ניתן להעתיק את הנוסח.', ok ? 'success' : 'error', 3000);
}

async function copyDataDir() {
  const ok = await U.copyText(S.info?.dataDir || '');
  showToast(ok ? 'נתיב תיקיית הנתונים הועתק.' : 'לא ניתן להעתיק את הנתיב.', ok ? 'success' : 'error', 2600);
}

async function openDataFolder() {
  try { await bridge.call('app.openDataFolder'); } catch (err) { showToast(err.message, 'error'); }
}

async function cleanupAttachments() {
  try {
    const res = await bridge.call('maintenance.cleanupAttachments');
    applyState(res.state); renderView();
    showToast(res.removed ? `פונו ${res.removed} קבצים מצורפים שלא היו בשימוש.` : 'לא נמצאו קבצים מצורפים מיותרים.', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

async function exportBackup() {
  try {
    const res = await bridge.call('backup.export');
    if (res.saved) showToast('הגיבוי נשמר בהצלחה. שמור אותו במקום בטוח.', 'success', 5000);
  } catch (err) { showToast(err.message, 'error', 8000); }
}

async function importBackup() {
  const ok = await confirmDialog({ title: 'לשחזר גיבוי?', message: 'הנתונים הנוכחיים — טיוטות, אנשי קשר, תוויות, תבניות, היסטוריית שליחה, הודעות מתוזמנות והגדרות — יוחלפו בתוכן הגיבוי. סיסמת האפליקציה השמורה לא תוחלף.', confirmLabel: 'בחירת קובץ גיבוי', danger: true, iconName: 'database' });
  if (!ok) return;
  try {
    const res = await bridge.call('backup.import');
    if (!res.imported) return;
    applyState(res.state);
    closeSentDrawer();
    settingsTab = 'data';
    if (view !== 'settings') navigate('settings'); else renderView();
    showToast(res.warning || 'הגיבוי שוחזר בהצלחה.', 'success', 9000);
  } catch (err) { showToast(err.message, 'error', 9000); }
}

async function clearSentHistory() {
  if (!S.sent.length) return;
  const ok = await confirmDialog({ title: 'למחוק את כל היסטוריית השליחה?', message: `יפתרו ${S.sent.length} מיילים מההיסטוריה יחד עם הקבצים המצורפים שלהם. המיילים שכבר נשלחו לנמענים לא יימחקו.`, confirmLabel: 'מחיקת ההיסטוריה', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try { const res = await bridge.call('maintenance.clearSent'); applyState(res); renderView(); showToast('היסטוריית השליחה נמחקה.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function clearAllDrafts() {
  if (!S.drafts.length) return;
  const ok = await confirmDialog({ title: 'למחוק את כל הטיוטות?', message: `${S.drafts.length} טיוטות והקבצים המצורפים שלהן יימחקו לצמיתות.`, confirmLabel: 'מחיקת כל הטיוטות', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try { const res = await bridge.call('maintenance.clearDrafts'); applyState(res); renderView(); showToast('כל הטיוטות נמחקו.', 'success'); } catch (err) { showToast(err.message, 'error'); }
}

async function resetEverything() {
  const ok = await confirmDialog({ title: 'לאפס את כל האפליקציה?', message: 'כל הנתונים יימחקו לצמיתות: החשבון והסיסמה, אנשי קשר, תוויות, טיוטות, תבניות, היסטוריית שליחה והודעות מתוזמנות. לא ניתן לשחזר בלי גיבוי.', confirmLabel: 'איפוס מלא', danger: true, iconName: 'circle-alert' });
  if (!ok) return;
  try {
    const res = await bridge.call('maintenance.resetAll');
    applyState(res); closeSentDrawer(); navigate('home');
    showToast('האפליקציה אופסה למצב התחלתי.', 'success');
    setTimeout(() => openOnboarding(), 250);
  } catch (err) { showToast(err.message, 'error'); }
}

/* ================= Onboarding ================= */
function onboardingArtHtml() {
  const feats = [['send', 'שליחה בלבד דרך Gmail — בלי תיבת דואר נכנס'], ['palette', 'עיצוב עשיר, תמונות בגוף וקבצים מצורפים'], ['users', 'אנשי קשר, תוויות, טיוטות ותבניות'], ['calendar-clock', 'תזמון שליחה וגיבוי מלא של כל הנתונים']];
  return `<div class="onboarding-art">
    <div class="ob-brand"><span class="ob-mark"><img src="assets/app-256.png" alt=""></span> דואר יוצא</div>
    <h1>מיילים שיוצאים.<br>בלי רעש.</h1>
    <p>אפליקציה נקייה וממוקדת לשליחת מיילים מעוצבים מחשבון Gmail שלך. בלי הודעות נכנסות שמפריעות, עם כל מה שצריך כדי לשלוח נכון.</p>
    <div class="ob-features">${feats.map(([ic, txt]) => `<div class="ob-feature"><span class="ob-feature-icon">${icon(ic, 15)}</span>${txt}</div>`).join('')}</div>
    <div class="ob-art-card"><span class="ob-check">${icon('shield-check', 19)}</span><div><strong>הכול נשמר במחשב שלך</strong><small>הטיוטות, אנשי הקשר והסיסמה המוצפנת לא עוברים דרך שום שרת ביניים — רק דרך Gmail.</small></div></div>
  </div>`;
}

function openOnboarding() {
  if ($('#onboardingLayer')) return;
  const layer = document.createElement('div');
  layer.id = 'onboardingLayer';
  layer.className = 'modal-layer onboarding-layer';
  layer.dataset.layer = 'onboarding';
  layer.innerHTML = `<div class="onboarding" role="dialog" aria-modal="true" aria-label="הגדרת חשבון Gmail">
    ${onboardingArtHtml()}
    <div class="onboarding-form">
      <span class="ob-kicker">ברוכים הבאים</span>
      <h2>בוא נחבר את Gmail</h2>
      <p>כדי לשלוח מיילים, הזן את כתובת ה-Gmail שלך ואת סיסמת האפליקציה שיצרת בחשבון Google. זה לוקח דקה, והכול נשמר במחשב שלך.</p>
      <div class="ob-form">
        <div class="form-field"><label for="obName">שם השולח (יופיע בשדה "מאת")</label><input id="obName" class="input" maxlength="120" placeholder="למשל: דנה כהן" value="${U.esc(S.settings.displayName || '')}" autocomplete="name"></div>
        <div class="form-field"><label for="obEmail">כתובת Gmail <span class="req">*</span></label><input id="obEmail" class="input field-ltr" type="email" maxlength="254" placeholder="name@gmail.com" value="${U.esc(S.settings.email || '')}" autocomplete="email" spellcheck="false"></div>
        <div class="form-field"><label for="obPassword">סיסמת אפליקציה של Google <span class="req">*</span></label><div class="input-wrap"><input id="obPassword" class="input field-ltr" type="password" maxlength="30" placeholder="16 תווים, אפשר להזין עם רווחים" autocomplete="new-password" spellcheck="false"><button type="button" class="input-eye" data-action="toggle-password" data-target="obPassword" title="הצגת או הסתרת הסיסמה" aria-label="הצגת או הסתרת הסיסמה">${icon('eye', 17)}</button></div></div>
        <div class="form-error hidden" id="obError"></div>
        <div id="obResult"></div>
      </div>
      <div class="modal-actions" style="justify-content:flex-start;margin-top:14px"><button type="button" class="btn btn-primary btn-lg" data-action="ob-test-save">${icon('zap', 17)} בדיקת חיבור ושמירה</button><button type="button" class="btn btn-secondary" data-action="ob-save">שמירה בלי בדיקה</button><button type="button" class="btn btn-ghost" data-action="ob-skip">הגדר אחר כך</button></div>
      <details class="ob-steps"><summary>${icon('key-round', 15)} איך משיגים סיסמת אפליקציה של Google? ${icon('chevron-down', 15)}</summary><ol class="help-steps"><li>הפעל אימות דו־שלבי בחשבון Google (אם עוד לא פעיל).</li><li>פתח את <a data-action="open-app-passwords">דף סיסמאות האפליקציה</a>.</li><li>צור סיסמה חדשה בשם "דואר יוצא" והעתק את 16 התווים.</li><li>הדבק כאן בשדה סיסמת האפליקציה. זו לא סיסמת החשבון שלך.</li></ol></details>
      <div class="ob-footer">${icon('shield-check', 15)}<span>הסיסמה נשמרת מוצפנת במחשב הזה בלבד. האפליקציה אינה קוראת מיילים נכנסים ואינה ניגשת לתיבת הדואר שלך.</span></div>
      <div class="ob-vacation-note">${icon('calendar-clock', 15)}<span><strong>כדאי להגדיר גם:</strong> התיבה משמשת לשליחה בלבד. מומלץ להפעיל ב-Gmail <a data-action="open-gmail-vacation">מענה אוטומטי לחופשה</a> שישיב לכל מייל נכנס שהכתובת משמשת לשליחת מיילים בלבד, ללא קבלת מיילים.</span></div>
    </div>
  </div>`;
  layer._onEscape = () => {};
  els.overlayRoot.appendChild(layer);
  setTimeout(() => $(S.settings.email ? '#obPassword' : '#obEmail', layer)?.focus(), 60);
}

function closeOnboarding() { const el = $('#onboardingLayer'); if (el) el.remove(); }

function readOnboarding() {
  const layer = $('#onboardingLayer');
  if (!layer) return null;
  const err = $('#obError', layer);
  const name = $('#obName', layer).value.trim();
  const email = $('#obEmail', layer).value.trim();
  const pwdRaw = $('#obPassword', layer).value;
  const pwd = pwdRaw.replace(/\s+/g, '');
  const fail = (msg, focusSel) => { err.textContent = msg; err.classList.remove('hidden'); if (focusSel) $(focusSel, layer)?.focus(); return null; };
  err.classList.add('hidden');
  if (!U.emailValid(email)) return fail('יש להזין כתובת Gmail תקינה, למשל name@gmail.com.', '#obEmail');
  if (!pwd) return fail('יש להזין סיסמת אפליקציה של Google. אפשר להשיג אותה בדף סיסמאות האפליקציה.', '#obPassword');
  if (pwd.length !== 16) return fail('סיסמת אפליקציה של Google חייבת להכיל 16 תווים. אפשר להזין אותה עם רווחים.', '#obPassword');
  return { name, email, pwd };
}

function onboardingResult(kind, html) {
  const el = $('#obResult');
  if (!el) return;
  el.innerHTML = kind === 'loading' ? `<div class="status-strip info" style="margin:8px 0 0"><span class="spinner"></span><div>${html}</div></div>` : kind === 'ok' ? `<div class="status-strip ok" style="margin:8px 0 0">${icon('circle-check', 18)}<div>${html}</div></div>` : '';
}

async function onboardingTestAndSave() {
  const data = readOnboarding();
  if (!data) return;
  const layer = $('#onboardingLayer');
  const btn = $('[data-action="ob-test-save"]', layer);
  let old = '';
  if (btn) { old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> בודק חיבור…`; }
  onboardingResult('loading', 'מתחבר לשרת Gmail ובודק את סיסמת האפליקציה…');
  try {
    await bridge.call('account.test', { displayName: data.name, email: data.email, appPassword: data.pwd });
    const res = await bridge.call('account.save', { displayName: data.name, email: data.email, replyTo: S.settings.replyTo || '', appPassword: data.pwd });
    applyState(res); closeOnboarding(); navigate('home');
    showToast('החיבור עובד והחשבון מוכן לשליחה. אפשר להתחיל לכתוב!', 'success', 6000);
  } catch (err) {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
    onboardingResult('', '');
    const errEl = $('#obError', layer);
    if (errEl) { errEl.textContent = err.message; errEl.classList.remove('hidden'); }
  }
}

async function onboardingSaveWithoutTest() {
  const data = readOnboarding();
  if (!data) return;
  try {
    const res = await bridge.call('account.save', { displayName: data.name, email: data.email, replyTo: S.settings.replyTo || '', appPassword: data.pwd });
    applyState(res); closeOnboarding(); navigate('home');
    showToast('החשבון נשמר. מומלץ לבדוק חיבור בלשונית "חשבון ושליחה" בהגדרות.', 'info', 6500);
  } catch (err) { const errEl = $('#obError'); if (errEl) { errEl.textContent = err.message; errEl.classList.remove('hidden'); } }
}

async function onboardingSkip() {
  try { const res = await bridge.call('settings.save', { ...S.settings, onboardingDone: true }); applyState(res); } catch { /* keep going */ }
  closeOnboarding();
  showToast('אפשר להגדיר את החשבון בכל רגע מהסקירה או מההגדרות.', 'info', 5000);
}

function togglePasswordVisibility(targetId) {
  const input = document.getElementById(targetId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  const btn = document.querySelector(`[data-action="toggle-password"][data-target="${targetId}"]`);
  if (btn) btn.innerHTML = icon(show ? 'eye-off' : 'eye', 17);
}

/* ================= Compose ================= */
function recipientRowHtml(field, label, show, isTo = false) {
  const ph = field === 'to' ? 'שם או כתובת מייל' : field === 'cc' ? 'הוספת עותק' : 'הוספת עותק מוסתר';
  return `<div class="field-row ${show ? '' : 'hidden'}" data-row="${field}">
    <label class="field-label">${label}</label>
    <div class="chips-input" data-field="${field}"><span class="chips"></span><input type="text" inputmode="email" autocomplete="off" spellcheck="false" placeholder="${ph}" aria-label="${label}"></div>
    ${isTo ? `<div class="recipient-toggles"><button type="button" class="toggle-link" data-action="toggle-cc" title="הוספת שדה עותק (Cc)">עותק</button><button type="button" class="toggle-link" data-action="toggle-bcc" title="הוספת שדה עותק מוסתר (Bcc)">עותק מוסתר</button></div>` : ''}
    <div class="recipient-suggest" data-suggest="${field}" hidden></div>
  </div>`;
}

function composeEditorHasContent() {
  return !!(composeEditor && !composeEditor.isEmpty());
}

function isComposeBlank() {
  if (!compose) return true;
  return !compose.to.length && !compose.cc.length && !compose.bcc.length && !compose.subject.trim() && !composeEditorHasContent() && !compose.attachments.length;
}

function parseDefaultRecipients(text) {
  if (!text) return [];
  const parsed = U.parseRecipientsText(text);
  return parsed.invalid.length ? parsed.valid : parsed.valid;
}

function composeSnapshot() {
  if (!compose) return '';
  return JSON.stringify({
    to: compose.to, cc: compose.cc, bcc: compose.bcc, subject: compose.subject,
    body: composeEditor ? composeEditor.getHTML() : '',
    attachments: compose.attachments.map((a) => a.id), labelIds: compose.labelIds,
    includeSignature: compose.includeSignature, importance: compose.importance
  });
}

function updateDraftState(kind, text) {
  const el = $('#draftState');
  if (!el) return;
  el.className = 'save-state ' + kind;
  const ic = kind === 'saving' ? '<span class="spinner" style="width:12px;height:12px;border-width:2px"></span>' : kind === 'saved' ? icon('circle-check', 13) : kind === 'error' ? icon('circle-alert', 13) : icon('pen-line', 12);
  el.innerHTML = `${ic}<span>${U.esc(text)}</span>`;
}

function markComposeDirty() {
  if (!compose || compose.closed) return;
  compose.dirty = true;
  updateDraftState('unsaved', 'שינויים לא נשמרו');
  clearTimeout(compose.timer);
  if (S.settings.autoSave) {
    compose.timer = setTimeout(() => { saveCompose().catch(() => {}); }, 1000);
  }
}

function applyStateSoft(state) {
  S = state;
  applyAppearance();
  renderShell();
}

function renderComposeRecipients(field) {
  const box = composeEl?.querySelector(`.chips-input[data-field="${field}"] .chips`);
  if (!box || !compose) return;
  box.innerHTML = compose[field].map((r, i) => `<span class="recipient-chip" title="${U.esc(U.contactLabel(r))}"><span class="chip-name">${U.esc(r.name || r.email)}</span>${r.name ? `<span class="chip-email">${U.esc(r.email)}</span>` : ''}<button type="button" class="chip-x" data-action="remove-recipient" data-field="${field}" data-index="${i}" title="הסרת נמען" aria-label="הסרת ${U.esc(r.email)}">${icon('x', 12)}</button></span>`).join('');
}

function hideSuggestions() {
  if (!composeEl) return;
  $$('.recipient-suggest', composeEl).forEach((el) => { el.hidden = true; el.innerHTML = ''; });
  if (compose) compose.suggest = { field: null, items: [], index: -1 };
}

function anySuggestionOpen() {
  return !!(compose && compose.suggest && compose.suggest.field);
}

function selectedEmails() {
  return new Set([...(compose?.to || []), ...(compose?.cc || []), ...(compose?.bcc || [])].map((r) => r.email.toLowerCase()));
}

function updateSuggestions(field) {
  if (!compose || !composeEl) return;
  const input = composeEl.querySelector(`.chips-input[data-field="${field}"] input`);
  const panel = composeEl.querySelector(`.recipient-suggest[data-suggest="${field}"]`);
  if (!input || !panel) return;
  const q = input.value.trim().toLowerCase();
  if (!q) { panel.hidden = true; panel.innerHTML = ''; compose.suggest = { field: null, items: [], index: -1 }; return; }
  const used = selectedEmails();
  const items = S.contacts.filter((c) => !used.has(c.email.toLowerCase()) && ((c.name || '').toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (c.company || '').toLowerCase().includes(q))).slice(0, 6);
  compose.suggest = { field, items, index: items.length ? 0 : -1 };
  if (!items.length) { panel.hidden = true; panel.innerHTML = ''; return; }
  panel.innerHTML = items.map((c, i) => `<button type="button" class="suggest-item ${i === 0 ? 'active' : ''}" data-suggest-field="${field}" data-suggest-index="${i}" tabindex="-1">${avatar(c.name || c.email, c.email, 'avatar-sm')}<span class="suggest-main"><strong>${U.esc(c.name || c.email)}</strong><span>${U.esc(c.email)}</span></span></button>`).join('');
  panel.hidden = false;
}

function addRecipientToken(field, token) {
  if (!compose || !token || !token.trim()) return false;
  const parsed = U.parseRecipientsText(token);
  if (parsed.invalid.length) { showToast(`כתובת המייל "${parsed.invalid[0]}" אינה תקינה.`, 'error', 4200); return false; }
  const used = selectedEmails();
  let added = false;
  for (const r of parsed.valid) {
    const existsHere = compose[field].some((x) => x.email.toLowerCase() === r.email.toLowerCase());
    if (existsHere) continue;
    if (used.has(r.email.toLowerCase())) { showToast('הכתובת הזאת כבר מופיעה בשדה אחר.', 'info', 3200); continue; }
    compose[field].push({ name: r.name || '', email: r.email });
    used.add(r.email.toLowerCase());
    added = true;
  }
  if (added) { renderComposeRecipients(field); markComposeDirty(); }
  return true;
}

function commitRecipientInput(field) {
  if (!compose || !composeEl) return true;
  const input = composeEl.querySelector(`.chips-input[data-field="${field}"] input`);
  if (!input) return true;
  const val = input.value.trim();
  if (!val) return true;
  if (addRecipientToken(field, val)) { input.value = ''; hideSuggestions(); return true; }
  return false;
}

function commitAllRecipientInputs() {
  let ok = true;
  for (const field of ['to', 'cc', 'bcc']) {
    const input = composeEl?.querySelector(`.chips-input[data-field="${field}"] input`);
    if (input && input.value.trim()) {
      if (!commitRecipientInput(field)) { ok = false; if (compose) composeEl.querySelector(`.chips-input[data-field="${field}"] input`)?.focus(); break; }
    }
  }
  return ok;
}

function pickSuggestion(field, index) {
  if (!compose || !compose.suggest || compose.suggest.field !== field) return;
  const c = compose.suggest.items[index];
  if (!c) return;
  const input = composeEl.querySelector(`.chips-input[data-field="${field}"] input`);
  if (input) input.value = '';
  const used = selectedEmails();
  if (used.has(c.email.toLowerCase())) { hideSuggestions(); return; }
  compose[field].push({ name: c.name || '', email: c.email });
  renderComposeRecipients(field); hideSuggestions(); markComposeDirty();
  input?.focus();
}

function renderComposeLabels() {
  const box = $('#composeLabels');
  if (!box || !compose) return;
  box.innerHTML = compose.labelIds.length ? compose.labelIds.map((id) => getLabel(id)).filter(Boolean).map((l) => `<span class="label-pill" style="--lc:${U.esc(l.color)}">${U.esc(l.name)}</span>`).join('') : '';
  const btn = composeEl?.querySelector('[data-action="compose-labels"]');
  if (btn) btn.innerHTML = `${icon('tags', 13)} ${compose.labelIds.length ? 'עריכת תוויות' : 'תוויות'}`;
}

function renderComposeSignature() {
  const wrap = composeEl?.querySelector('.compose-editor-wrap');
  const preview = $('#composeSignature');
  if (!wrap || !preview || !compose) return;
  const show = compose.includeSignature;
  wrap.classList.toggle('no-signature', !show);
  const footer = `<div class="signature-service-footer">${icon('info', 12)}<span>${U.esc(SERVICE_FOOTER_TEXT)}</span></div>`;
  if (!show) { preview.innerHTML = footer; return; }
  const sig = U.sanitizeHtml(S.settings.signatureHtml || '');
  preview.innerHTML = `<div class="signature-label">${icon('pen-line', 12)} חתימה</div>${sig ? `<div class="signature-content">${sig}</div>` : '<div class="signature-empty">לא הוגדרה חתימה. אפשר להוסיף אותה בהגדרות ← חתימה ופרופיל.</div>'}${footer}`;
}

function composeAttachmentsTotal() {
  return (compose?.attachments || []).reduce((n, a) => n + (Number(a.size) || 0), 0);
}

function renderComposeAttachments() {
  const bar = $('#composeAttachments');
  if (!bar || !compose) return;
  if (!compose.attachments.length) { bar.innerHTML = ''; return; }
  const total = composeAttachmentsTotal();
  bar.innerHTML = compose.attachments.map((a) => `<span class="attachment-chip ${a.inline ? 'inline-chip' : ''}" title="${U.esc(a.name)}">${icon(a.inline ? 'image' : 'paperclip', 14)}<span class="name">${U.esc(a.name)}</span><span class="size">${U.formatSize(a.size)}</span>${a.inline ? '<span class="size">בתוך הגוף</span>' : ''}<button type="button" class="remove" data-action="remove-attachment" data-id="${U.esc(a.id)}" title="הסרת הקובץ" aria-label="הסרת ${U.esc(a.name)}">${icon('x', 12)}</button></span>`).join('') + `<span class="attachment-total ${total > MAX_TOTAL ? 'over' : ''}">${compose.attachments.length} ${compose.attachments.length === 1 ? 'קובץ' : 'קבצים'} · ${U.formatSize(total)} מתוך 25MB</span>`;
}

function setComposeFieldVisibility() {
  if (!composeEl || !compose) return;
  for (const field of ['cc', 'bcc']) {
    const row = composeEl.querySelector(`.field-row[data-row="${field}"]`);
    if (row) row.classList.toggle('hidden', !(field === 'cc' ? compose.showCc : compose.showBcc));
  }
  composeEl.querySelector('[data-action="toggle-cc"]')?.classList.toggle('active', !!compose.showCc);
  composeEl.querySelector('[data-action="toggle-bcc"]')?.classList.toggle('active', !!compose.showBcc);
}

function composeTemplateHtml() {
  return `<div class="compose-dialog" role="dialog" aria-modal="true" aria-labelledby="composeHeading">
    <div class="compose-head">
      <div class="compose-title"><span class="compose-title-icon">${icon('send', 17)}</span><h2 id="composeHeading">${compose.draftId ? 'עריכת טיוטה' : 'מייל חדש'}</h2><span id="draftState" class="save-state"></span></div>
      <button type="button" class="icon-btn" data-action="compose-close" title="סגירה ושמירת טיוטה (Esc)" aria-label="סגירה">${icon('x', 19)}</button>
    </div>
    <div class="compose-fields">
      ${recipientRowHtml('to', 'אל', true, true)}
      ${recipientRowHtml('cc', 'עותק', compose.showCc)}
      ${recipientRowHtml('bcc', 'עותק מוסתר', compose.showBcc)}
      <div class="field-row"><label class="field-label" for="composeSubject">נושא</label><input id="composeSubject" class="field-input field-subject" maxlength="1000" placeholder="נושא המייל" autocomplete="off" value="${U.esc(compose.subject)}"></div>
      <div class="compose-options-row">
        <div class="compose-labels" id="composeLabels"></div>
        <button type="button" class="chip-add" data-action="compose-labels">${icon('tags', 13)} תוויות</button>
        <select id="composeImportance" class="field-select" title="חשיבות ההודעה" aria-label="חשיבות ההודעה">${Object.entries(IMPORTANCE_LABELS).map(([k, v]) => `<option value="${k}" ${compose.importance === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      </div>
    </div>
    <div class="compose-editor-wrap">
      <div id="composeToolbar"></div>
      <div class="editor-scroll"><div id="composeBody"></div></div>
      <div class="signature-preview" id="composeSignature"></div>
      <div class="attachment-bar" id="composeAttachments"></div>
    </div>
    <div class="compose-foot">
      <div class="compose-foot-group">
        <button type="button" class="btn btn-primary send-btn" data-action="compose-send">${icon('send', 17)} שליחה</button>
        <button type="button" class="icon-btn bordered" data-action="compose-schedule" title="תזמון שליחה" aria-label="תזמון שליחה">${icon('calendar-clock', 18)}</button>
        <span class="divider"></span>
        <button type="button" class="icon-btn" data-action="compose-attach" title="צירוף קבצים (עד 25MB בסך הכול)" aria-label="צירוף קבצים">${icon('paperclip', 18)}</button>
        ${localStorage.getItem('doryotze_sigura_enabled') === '1' ? `<button type="button" class="icon-btn" data-action="open-sigura" title="עיצובימייל — תבניות מעוצבות" aria-label="עיצובימייל">${icon('sparkles', 18)}</button>` : ''}
        <button type="button" class="icon-btn danger" data-action="compose-discard" title="ביטול ומחיקת הטיוטה" aria-label="ביטול ומחיקת הטיוטה">${icon('trash-2', 18)}</button>
      </div>
      <div class="compose-foot-group">
        <label class="sig-toggle" title="צירוף החתימה למייל הזה"><input type="checkbox" id="composeIncludeSig" ${compose.includeSignature ? 'checked' : ''}> חתימה</label>
        <button type="button" class="btn btn-secondary btn-sm" data-action="compose-save">${icon('save', 15)} שמירת טיוטה</button>
      </div>
    </div>
  </div>`;
}

function openCompose(draftId = null, prefill = null) {
  if (compose) { cleanupComposeLayer(); }
  const s = S.settings;
  let draft = null;
  if (draftId) {
    draft = S.drafts.find((d) => d.id === draftId);
    if (!draft) { showToast('הטיוטה לא נמצאה. ייתכן שהיא נשלחה או נמחקה.', 'error'); return; }
  }
  const nowIso = new Date().toISOString();
  const defaultCc = parseDefaultRecipients(s.defaultCc);
  const defaultBcc = parseDefaultRecipients(s.defaultBcc);
  compose = {
    draftId: draft?.id || null,
    to: draft ? draft.to.map((r) => ({ ...r })) : [...(prefill?.to || []).map((r) => ({ ...r }))],
    cc: draft ? draft.cc.map((r) => ({ ...r })) : defaultCc.map((r) => ({ ...r })),
    bcc: draft ? draft.bcc.map((r) => ({ ...r })) : defaultBcc.map((r) => ({ ...r })),
    subject: draft ? draft.subject || '' : prefill?.subject || '',
    attachments: draft ? (draft.attachments || []).map((a) => ({ ...a })) : [],
    labelIds: draft ? [...(draft.labelIds || [])] : [],
    includeSignature: draft ? !!draft.includeSignature : (s.includeSignature !== false),
    importance: draft ? draft.importance || 'normal' : (s.defaultImportance || 'normal'),
    showCc: draft ? (draft.cc || []).length > 0 : defaultCc.length > 0,
    showBcc: draft ? (draft.bcc || []).length > 0 : defaultBcc.length > 0,
    dirty: false, force: false, saving: false, savePromise: null, saveQueued: false, timer: null, closed: false, sending: false,
    initialBody: draft ? draft.bodyHtml || '' : prefill?.bodyHtml || '',
    suggest: { field: null, items: [], index: -1 }
  };
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.dataset.layer = 'compose';
  layer.innerHTML = composeTemplateHtml();
  layer._onEscape = () => { requestCloseCompose(); };
  els.overlayRoot.appendChild(layer);
  composeEl = layer;

  // Editor
  const body = $('#composeBody', layer);
  body.style.fontFamily = `'${s.defaultFont || 'Arial'}', Arial, sans-serif`;
  body.style.fontSize = (Number(s.defaultFontSize) || 14) + 'px';
  composeEditor = createEditor({
    toolbar: $('#composeToolbar', layer), editor: body, showImage: true, placeholder: 'כתוב את המייל שלך כאן…',
    onChange: () => { markComposeDirty(); },
    onImage: () => { pickInlineImage(); },
    onLink: (info) => openLinkDialog(info)
  });
  composeEditor.setDefaultFont(s.defaultFont || 'Arial', Number(s.defaultFontSize) || 14);
  composeEditor.setHTML(compose.initialBody, compose.attachments);

  for (const field of ['to', 'cc', 'bcc']) renderComposeRecipients(field);
  setComposeFieldVisibility();
  renderComposeLabels();
  renderComposeSignature();
  renderComposeAttachments();
  hydrateComposeInlineImages().catch(() => {});

  // Events local to the compose dialog
  layer.addEventListener('click', (e) => {
    const chips = e.target.closest('.chips-input');
    if (chips && !e.target.closest('button')) chips.querySelector('input')?.focus();
    const row = e.target.closest('[data-row]');
    if (row && e.target === row) row.querySelector('input')?.focus();
  });
  layer.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'composeSubject') { compose.subject = t.value; markComposeDirty(); return; }
    const chips = t.closest?.('.chips-input');
    if (chips) updateSuggestions(chips.dataset.field);
  });
  layer.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'composeImportance') { compose.importance = t.value; markComposeDirty(); }
    else if (t.id === 'composeIncludeSig') { compose.includeSignature = t.checked; renderComposeSignature(); markComposeDirty(); }
  });
  layer.addEventListener('keydown', (e) => {
    const chips = e.target.closest?.('.chips-input');
    if (!chips) return;
    const field = chips.dataset.field;
    const hasSuggest = compose.suggest && compose.suggest.field === field && compose.suggest.items.length > 0;
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      e.preventDefault();
      if (hasSuggest && compose.suggest.index >= 0 && e.key === 'Enter') { pickSuggestion(field, compose.suggest.index); return; }
      if (commitRecipientInput(field)) hideSuggestions();
    } else if (e.key === 'Tab') {
      if (e.target.value.trim()) { const ok = commitRecipientInput(field); if (ok) e.preventDefault(); }
    } else if (e.key === 'ArrowDown' && hasSuggest) {
      e.preventDefault(); compose.suggest.index = (compose.suggest.index + 1) % compose.suggest.items.length; highlightSuggestion(field);
    } else if (e.key === 'ArrowUp' && hasSuggest) {
      e.preventDefault(); compose.suggest.index = (compose.suggest.index - 1 + compose.suggest.items.length) % compose.suggest.items.length; highlightSuggestion(field);
    } else if (e.key === 'Escape' && hasSuggest) {
      e.preventDefault(); e.stopPropagation(); hideSuggestions();
    } else if (e.key === 'Backspace' && !e.target.value) {
      if (compose[field].length) { compose[field].pop(); renderComposeRecipients(field); markComposeDirty(); }
    }
  });
  layer.addEventListener('focusout', (e) => {
    const chips = e.target.closest?.('.chips-input');
    if (!chips) return;
    setTimeout(() => {
      if (!compose || !composeEl) return;
      const active = document.activeElement;
      if (active && composeEl.contains(active) && active.closest('.chips-input') === chips) return;
      if (e.target.value.trim()) commitRecipientInput(chips.dataset.field);
      hideSuggestions();
    }, 120);
  });
  layer.addEventListener('mousedown', (e) => {
    const item = e.target.closest('.suggest-item');
    if (item) { e.preventDefault(); pickSuggestion(item.dataset.suggestField, Number(item.dataset.suggestIndex)); }
  });

  compose.savedSnapshot = composeSnapshot();
  updateDraftState('saved', draft ? 'נשמר ' + U.formatClock(draft.updatedAt) : 'טיוטה חדשה');
  setTimeout(() => {
    if (!compose || !composeEl) return;
    if (draft) { composeEditor.focusEnd(); }
    else if (prefill && (prefill.subject || prefill.bodyHtml)) { composeEditor.focusEnd(); }
    else layer.querySelector('.chips-input[data-field="to"] input')?.focus();
  }, 50);
}

function highlightSuggestion(field) {
  const panel = composeEl?.querySelector(`.recipient-suggest[data-suggest="${field}"]`);
  if (!panel || !compose?.suggest) return;
  $$('.suggest-item', panel).forEach((el, i) => el.classList.toggle('active', i === compose.suggest.index));
}

/* ================= Compose files, saving, sending, scheduling ================= */
function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => { const s = String(fr.result || ''); const i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : ''); };
    fr.onerror = () => reject(new Error('לא ניתן לקרוא את הקובץ שנבחר.'));
    fr.readAsDataURL(file);
  });
}

const inlinePreviewUrls = new Map();

async function inlineAttachmentDataUrl(att) {
  if (!att || !att.id) return '';
  try {
    const res = await bridge.call('attachments.read', { id: att.id });
    if (!res || !res.dataBase64) return '';
    return `data:${res.mimeType || att.mimeType || 'image/png'};base64,${res.dataBase64}`;
  } catch { return ''; }
}

/** Replace cid: references with local data URLs for display in the app only (never in outgoing mail). */
async function hydrateCidHtml(html, attachments) {
  let out = String(html || '');
  for (const a of (attachments || []).filter((x) => x.inline && x.cid)) {
    const key = 'cid:' + a.cid;
    if (!out.includes(key)) continue;
    const url = await inlineAttachmentDataUrl(a);
    if (url) out = out.split(key).join(url);
  }
  return out;
}

/** After a draft is loaded into the editor, show its inline images from the local attachment store. */
async function hydrateComposeInlineImages() {
  const myCompose = compose, myEl = composeEl;
  if (!myCompose || !myEl) return;
  const atts = myCompose.attachments.filter((a) => a.inline && a.cid);
  if (!atts.length) return;
  const body = myEl.querySelector('#composeBody');
  if (!body) return;
  for (const a of atts) {
    const img = Array.from(body.querySelectorAll('img')).find((i) => i.getAttribute('data-cid') === a.cid && (i.getAttribute('src') || '').startsWith('data:image/gif'));
    if (!img) continue;
    const url = await inlineAttachmentDataUrl(a);
    if (!url || compose !== myCompose || composeEl !== myEl || !img.isConnected) continue;
    img.setAttribute('data-cid', a.cid);
    img.setAttribute('data-attachment-id', a.id);
    img.setAttribute('src', url);
  }
}

function pickAttachments() {
  if (!compose) return;
  composeEditor?.saveSelection();
  els.attachInput.value = '';
  els.attachInput.click();
}

function pickInlineImage() {
  if (!compose) return;
  composeEditor?.saveSelection();
  els.inlineImageInput.value = '';
  els.inlineImageInput.click();
}

async function uploadComposeFile(file, inline = false) {
  if (!compose || !file) return null;
  if (file.size === 0) { showToast(`הקובץ "${file.name || 'ללא שם'}" ריק ולא ניתן לצרף אותו.`, 'error'); return null; }
  if (composeAttachmentsTotal() + file.size > MAX_TOTAL) { showToast('סך הקבצים המצורפים יעלה על 25MB, המגבלה של Gmail. הסר קובץ או צרף קובץ קטן יותר.', 'error', 5500); return null; }
  try {
    const dataBase64 = await readFileBase64(file);
    const meta = await bridge.call('attachments.save', { name: file.name || (inline ? 'image' : 'attachment'), mimeType: file.type || 'application/octet-stream', dataBase64, inline: !!inline });
    if (!compose || compose.closed) { bridge.call('attachments.delete', { id: meta.id }).catch(() => {}); return null; }
    compose.attachments.push(meta);
    if (inline) inlinePreviewUrls.set(meta.id, `data:${file.type || meta.mimeType || 'image/png'};base64,${dataBase64}`);
    renderComposeAttachments();
    markComposeDirty();
    return meta;
  } catch (err) { showToast(err.message, 'error', 6000); return null; }
}

async function removeComposeAttachment(attId) {
  if (!compose) return;
  const att = compose.attachments.find((a) => a.id === attId);
  if (!att) return;
  compose.attachments = compose.attachments.filter((a) => a.id !== attId);
  if (att.inline) {
    try { $('#composeBody')?.querySelectorAll(`img[data-attachment-id="${attId}"]`).forEach((img) => img.remove()); } catch { /* ignore */ }
  }
  renderComposeAttachments();
  markComposeDirty();
  try {
    if (compose.draftId) await saveCompose();
    await bridge.call('attachments.delete', { id: attId });
  } catch { /* an orphan file can be cleaned from Settings > Data */ }
}

function closeComposeLabelsPicker() {
  $$('.modal-layer[data-layer="compose-labels"]', els.overlayRoot).forEach((el) => el.remove());
}

function openComposeLabelsPicker() {
  if (!compose) return;
  closeComposeLabelsPicker();
  const layer = document.createElement('div');
  layer.className = 'modal-layer top-layer';
  layer.dataset.layer = 'compose-labels';
  layer.innerHTML = `<div class="modal modal-sm" role="dialog" aria-modal="true" aria-label="בחירת תוויות"><div class="modal-head"><div class="modal-head-main"><h2>תוויות לטיוטה</h2><p>התוויות עוזרות למצוא את הטיוטה ולסנן אותה. אפשר לבחור כמה תוויות.</p></div><button type="button" class="icon-btn" data-action="close-compose-labels" aria-label="סגירה">${icon('x', 18)}</button></div><div class="modal-body"><div class="label-check-grid" id="composeLabelChecks">${S.labels.length ? labelCheckList(compose.labelIds) : '<span class="field-hint">אין תוויות מוגדרות. אפשר ליצור תוויות במסך "תוויות" בסרגל הצד.</span>'}</div></div><div class="modal-foot"><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="close-compose-labels">ביטול</button><button type="button" class="btn btn-primary" data-action="apply-compose-labels">${icon('check', 16)} החלה</button></div></div>`;
  layer._onEscape = closeComposeLabelsPicker;
  layer.addEventListener('change', (e) => { const inp = e.target.closest('.label-check input'); if (inp) inp.closest('.label-check').classList.toggle('on', inp.checked); });
  els.overlayRoot.appendChild(layer);
}

function applyComposeLabelsPicker() {
  const layer = $('.modal-layer[data-layer="compose-labels"]', els.overlayRoot);
  if (!layer || !compose) return;
  compose.labelIds = $$('#composeLabelChecks input:checked', layer).map((i) => i.value);
  renderComposeLabels(); markComposeDirty(); closeComposeLabelsPicker();
}

let linkResolver = null;

function openLinkDialog({ text = '', hasSelection = false, existingUrl = '' } = {}) {
  return new Promise((resolve) => {
    if (linkResolver) { linkResolver(null); linkResolver = null; }
    const layer = document.createElement('div');
    layer.className = 'modal-layer top-layer';
    layer.dataset.layer = 'link';
    layer.innerHTML = `<div class="modal modal-sm" role="dialog" aria-modal="true" aria-label="הוספת קישור"><div class="modal-head"><div class="modal-head-main"><h2>הוספת קישור</h2><p>${hasSelection ? 'הקישור יושת על הטקסט שנבחר.' : 'הקישור יושת במקום הסמן בגוף המייל.'}</p></div><button type="button" class="icon-btn" data-action="link-cancel" aria-label="סגירה">${icon('x', 18)}</button></div><div class="modal-body"><div class="form-field"><label for="linkUrl">כתובת הקישור <span class="req">*</span></label><input id="linkUrl" class="input field-ltr" placeholder="https://example.com" value="${U.esc(existingUrl || '')}" spellcheck="false"><span class="field-hint">אפשר להזין כתובת אתר, כתובת מייל (יומר ל-mailto) או מספר טלפון (tel:).</span></div>${hasSelection ? `<div class="form-field" style="margin-top:11px"><span class="form-label">הטקסט שנבחר</span><div class="code-line" style="direction:rtl;text-align:right;font-family:var(--font-ui);font-size:12.5px">${U.esc(U.truncate(text, 160))}</div></div>` : `<div class="form-field" style="margin-top:11px"><label for="linkText">טקסט להצגה (לא חובה)</label><input id="linkText" class="input" maxlength="300" placeholder="אם ריק, יוצגו הכתובת עצמה"></div>`}<div class="form-error hidden" id="linkError"></div></div><div class="modal-foot"><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="link-cancel">ביטול</button><button type="button" class="btn btn-primary" data-action="link-ok">${icon('link', 16)} הוספת קישור</button></div></div>`;
    const finish = (val) => { if (!layer.isConnected) return; layer.remove(); if (linkResolver === finish) linkResolver = null; resolve(val); };
    linkResolver = finish;
    layer._onEscape = () => finish(null);
    layer.querySelector('[data-action="link-cancel"]').addEventListener('click', () => finish(null));
    layer.querySelector('[data-action="link-ok"]').addEventListener('click', () => {
      const raw = layer.querySelector('#linkUrl').value.trim();
      const errEl = layer.querySelector('#linkError');
      const showErr = (msg) => { errEl.textContent = msg; errEl.classList.remove('hidden'); layer.querySelector('#linkUrl').focus(); };
      if (!raw) { showErr('יש להזין כתובת קישור.'); return; }
      let url = raw;
      if (!/^(https?:|mailto:|tel:)/i.test(url)) {
        if (U.emailValid(url)) url = 'mailto:' + url;
        else url = 'https://' + url;
      }
      try {
        const u = new URL(url);
        if (!['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol)) throw new Error('bad');
      } catch { showErr('כתובת הקישור אינה תקינה. נסה לדוגמה https://example.com.'); return; }
      finish({ url, text: hasSelection ? '' : (layer.querySelector('#linkText')?.value.trim() || '') });
    });
    layer.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) { e.preventDefault(); layer.querySelector('[data-action="link-ok"]').click(); } });
    layer.addEventListener('click', (e) => { if (e.target === layer) finish(null); });
    els.overlayRoot.appendChild(layer);
    setTimeout(() => layer.querySelector('#linkUrl')?.focus(), 40);
  });
}

async function doSaveComposeOnce() {
  if (!compose || compose.closed) return compose?.draftId || null;
  const shouldSave = compose.dirty || compose.force || (!compose.draftId && !isComposeBlank());
  if (!shouldSave) { compose.force = false; return compose.draftId; }
  if (isComposeBlank()) {
    const oldId = compose.draftId;
    if (oldId) {
      updateDraftState('saving', 'שומר…');
      const res = await bridge.call('drafts.delete', { id: oldId });
      if (!compose || compose.closed) return null;
      applyStateSoft(res);
      compose.draftId = null; compose.attachments = []; compose.dirty = false; compose.force = false;
      compose.savedSnapshot = composeSnapshot();
      renderComposeAttachments();
      updateDraftState('saved', 'טיוטה ריקה לא נשמרת');
      return null;
    }
    compose.dirty = false; compose.force = false;
    return null;
  }
  updateDraftState('saving', 'שומר…');
  const bodyHtml = composeEditor.getHTML();
  const to = compose.to.map((r) => ({ name: (r.name || '').trim(), email: r.email.trim() }));
  const cc = compose.cc.map((r) => ({ name: (r.name || '').trim(), email: r.email.trim() }));
  const bcc = compose.bcc.map((r) => ({ name: (r.name || '').trim(), email: r.email.trim() }));
  const payload = { id: compose.draftId, to, cc, bcc, subject: compose.subject, bodyHtml, attachments: compose.attachments, labelIds: [...compose.labelIds], includeSignature: compose.includeSignature, importance: compose.importance };
  const snapAtStart = JSON.stringify({ to, cc, bcc, subject: payload.subject, body: bodyHtml, attachments: payload.attachments.map((a) => a.id), labelIds: payload.labelIds, includeSignature: payload.includeSignature, importance: payload.importance });
  try {
    const res = await bridge.call('drafts.save', payload);
    if (!compose || compose.closed) return res.draftId || null;
    applyStateSoft(res.state);
    compose.draftId = res.draftId;
    compose.force = false;
    compose.savedSnapshot = snapAtStart;
    compose.dirty = composeSnapshot() !== snapAtStart;
    updateDraftState('saved', 'נשמר ' + U.formatClock(new Date().toISOString()));
    return res.draftId;
  } catch (err) {
    if (compose) { compose.force = false; updateDraftState('error', 'השמירה נכשלה'); }
    throw err;
  }
}

async function saveCompose(force = false) {
  if (!compose || compose.closed) return compose?.draftId || null;
  clearTimeout(compose.timer);
  compose.force = compose.force || !!force;
  compose.saveQueued = true;
  if (compose.savePromise) return compose.savePromise;
  compose.savePromise = (async () => {
    let id = compose.draftId;
    while (compose && !compose.closed && compose.saveQueued) {
      compose.saveQueued = false;
      id = await doSaveComposeOnce();
    }
    return id;
  })().finally(() => { if (compose) compose.savePromise = null; });
  return compose.savePromise;
}

function cleanupComposeLayer() {
  if (compose?.timer) clearTimeout(compose.timer);
  closeScheduleDialog();
  closeComposeLabelsPicker();
  if (composeEditor) { try { composeEditor.destroy(); } catch { /* ignore */ } }
  if (composeEl) composeEl.remove();
  compose = null; composeEl = null; composeEditor = null;
}

async function dismissComposeKeepDraft() {
  if (!compose) return true;
  if (compose.sending) return false;
  try { await saveCompose(); } catch (err) { showToast('לא ניתן לשמור את הטיוטה: ' + err.message + ' נסה שוב.', 'error', 7000); return false; }
  cleanupComposeLayer();
  if (view === 'settings') renderView(); else renderView();
  return true;
}

async function requestCloseCompose() {
  if (!compose || compose.sending) return;
  if (anySuggestionOpen()) { hideSuggestions(); return; }
  await dismissComposeKeepDraft();
}

async function saveComposeManually() {
  if (!compose || compose.sending) return;
  if (!commitAllRecipientInputs()) return;
  try {
    const id = await saveCompose(true);
    if (!compose) return;
    if (!id) showToast('אין עדיין תוכן לשמירה. כתוב נושא, נמען או תוכן, והטיוטה תישמר אוטומטית.', 'info', 4500);
    else { compose.force = false; showToast('הטיוטה נשמרה.', 'success', 2600); }
  } catch (err) { showToast('שמירת הטיוטה נכשלה: ' + err.message, 'error', 7000); }
}

async function discardCompose() {
  if (!compose || compose.sending) return;
  const c = compose;
  const ok = await confirmDialog({ title: 'לבטל את כתיבת המייל?', message: c.draftId ? 'הטיוטה והקבצים המצורפים שלה יימחקו לצמיתות.' : 'התוכן שלא נשמר יימחק.', confirmLabel: 'ביטול ומחיקה', cancelLabel: 'המשך לכתוב', danger: true, iconName: 'trash-2' });
  if (!ok) return;
  try {
    if (c.draftId) await bridge.call('drafts.delete', { id: c.draftId });
    for (const a of c.attachments) { try { await bridge.call('attachments.delete', { id: a.id }); } catch { /* ignore */ } }
    const st = await bridge.call('app.getState');
    cleanupComposeLayer();
    applyState(st);
    renderView();
    showToast('הטיוטה בוטלה ונמחקה.', 'info', 3000);
  } catch (err) { showToast(err.message, 'error', 7000); }
}

function setComposeBusy(busy) {
  if (!composeEl) return;
  $$('[data-action="compose-send"], [data-action="compose-schedule"], [data-action="compose-save"], [data-action="compose-discard"], [data-action="compose-close"]', composeEl).forEach((b) => { b.disabled = !!busy; });
  const sendBtn = composeEl.querySelector('[data-action="compose-send"]');
  if (sendBtn) sendBtn.innerHTML = busy ? `<span class="spinner"></span> שולח…` : `${icon('send', 17)} שליחה`;
}

function isAuthError(msg) {
  return /סיסמ|אימות|Gmail|חשבון|הגדרות|App Password/i.test(String(msg || ''));
}

async function sendCompose() {
  if (!compose || compose.sending) return;
  closeComposeLabelsPicker();
  if (!commitAllRecipientInputs()) return;
  if (!compose.to.length && !compose.cc.length && !compose.bcc.length) {
    showToast('יש להוסיף לפחות נמען אחד: כתוב כתובת מייל בשדה "אל" ולחץ Enter.', 'error', 5000);
    composeEl.querySelector('.chips-input[data-field="to"] input')?.focus();
    return;
  }
  if (composeAttachmentsTotal() > MAX_TOTAL) { showToast('סך הקבצים המצורפים גדול מ-25MB. הסר קובץ לפני השליחה.', 'error', 5000); return; }

  if (!hasAccount()) {
    try { await saveCompose(true); } catch (err) { showToast('שמירת הטיוטה נכשלה: ' + err.message, 'error', 7000); return; }
    showToast('הטיוטה נשמרה. כדי לשלוח מייל, יש להשלים את הגדרות החשבון.', 'warning', 7500, { label: 'להגדרות', onClick: async () => { if (await dismissComposeKeepDraft()) { settingsTab = 'account'; navigate('settings'); } } });
    return;
  }

  if (S.settings.confirmSend) {
    const list = [...compose.to, ...compose.cc, ...compose.bcc].map((r) => r.email).join(', ');
    const ok = await confirmDialog({ title: 'לשלוח את המייל?', message: `נושא: ${compose.subject || '(ללא נושא)'}\nנמענים: ${list}`, confirmLabel: 'שליחה', cancelLabel: 'חזרה לכתיבה', iconName: 'send' });
    if (!ok) return;
  }

  compose.sending = true;
  setComposeBusy(true);
  updateDraftState('saving', 'שולח דרך Gmail…');
  try {
    const draftId = await saveCompose(true);
    if (!draftId) throw new Error('לא ניתן לשמור את הטיוטה לפני השליחה.');
    const res = await bridge.call('email.send', { draftId });
    cleanupComposeLayer();
    applyState(res.state);
    renderView();
    showToast('המייל נשלח בהצלחה!', 'success', 6500, { label: 'הצג בדואר יוצא', onClick: () => { navigate('sent'); openSent(res.sentId); } });
  } catch (err) {
    if (compose) {
      compose.sending = false;
      setComposeBusy(false);
      updateDraftState('error', 'השליחה נכשלה');
      showToast(err.message, 'error', 11000, isAuthError(err.message) ? { label: 'הגדרות', onClick: async () => { if (await dismissComposeKeepDraft()) { settingsTab = 'account'; navigate('settings'); } } } : null);
    } else showToast(err.message, 'error', 9000);
  }
}

function closeScheduleDialog() {
  if (scheduleLayer) { scheduleLayer.remove(); scheduleLayer = null; }
}

function openScheduleDialog() {
  if (!compose || scheduleLayer) return;
  commitAllRecipientInputs();
  const def = new Date(Date.now() + 3600 * 1000);
  def.setSeconds(0, 0);
  def.setMinutes(Math.ceil(def.getMinutes() / 15) * 15);
  const minVal = U.toLocalInputValue(new Date(Date.now() + 60000));
  const layer = document.createElement('div');
  layer.className = 'modal-layer top-layer';
  layer.dataset.layer = 'schedule';
  layer.innerHTML = `<div class="schedule-dialog" role="dialog" aria-modal="true" aria-label="תזמון שליחה">
    <div class="schedule-head"><h3>${icon('calendar-clock', 20)} תזמון שליחה</h3><button type="button" class="icon-btn" data-action="schedule-cancel" aria-label="סגירה">${icon('x', 18)}</button></div>
    <p>המייל יישמר ויישלח אוטומטית במועד שתבחר. השליחה מתבצעת כשהאפליקציה פתוחה ומחוברת לאינטרנט.</p>
    <input type="datetime-local" id="scheduleAt" class="schedule-input" min="${minVal}" value="${U.toLocalInputValue(def)}" aria-label="מועד השליחה">
    <div class="quick-times"><button type="button" class="chip chip-sm" data-quick="10m">בעוד 10 דקות</button><button type="button" class="chip chip-sm" data-quick="hour">בעוד שעה</button><button type="button" class="chip chip-sm" data-quick="morning">מחר ב־08:00</button><button type="button" class="chip chip-sm" data-quick="evening">מחר ב־18:00</button></div>
    <div class="dialog-error hidden" id="scheduleError"></div>
    <div class="modal-actions" style="margin-top:4px"><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="schedule-cancel">ביטול</button><button type="button" class="btn btn-primary" data-action="schedule-confirm">${icon('calendar-clock', 16)} תזמון השליחה</button></div>
  </div>`;
  layer._onEscape = closeScheduleDialog;
  layer.addEventListener('click', (e) => {
    if (e.target === layer) { closeScheduleDialog(); return; }
    const q = e.target.closest('[data-quick]');
    if (!q) return;
    const now = new Date();
    let d;
    if (q.dataset.quick === '10m') d = new Date(now.getTime() + 10 * 60000);
    else if (q.dataset.quick === 'hour') d = new Date(now.getTime() + 60 * 60000 + 60000);
    else { d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(q.dataset.quick === 'morning' ? 8 : 18, 0, 0, 0); }
    const inp = layer.querySelector('#scheduleAt');
    if (inp) inp.value = U.toLocalInputValue(d);
    layer.querySelector('#scheduleError')?.classList.add('hidden');
  });
  els.overlayRoot.appendChild(layer);
  scheduleLayer = layer;
  setTimeout(() => layer.querySelector('#scheduleAt')?.focus(), 50);
}

function scheduleError(msg) {
  const el = scheduleLayer?.querySelector('#scheduleError');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function confirmScheduleFromDialog() {
  if (!compose || !scheduleLayer) return;
  const input = scheduleLayer.querySelector('#scheduleAt');
  const dt = input && input.value ? new Date(input.value) : null;
  if (!dt || isNaN(dt.getTime())) { scheduleError('יש לבחור מועד שליחה תקין.'); return; }
  if (dt.getTime() <= Date.now() + 20000) { scheduleError('המועד שנבחר כבר עבר או קרוב מדי. בחר מועד עתידי, לפחות דקה מעכשיו.'); return; }
  if (!commitAllRecipientInputs()) { scheduleError('אחת מכתובות המייל שהוזנו אינה תקינה. תקן אותה قبل התזמון.'); return; }
  if (!compose.to.length && !compose.cc.length && !compose.bcc.length) { scheduleError('יש להוסיף לפחות נמען אחד לפני תזמון השליחה.'); return; }
  if (composeAttachmentsTotal() > MAX_TOTAL) { scheduleError('סך הקבצים המצורפים גדול מ-25MB. הסר קובץ לפני התזמון.'); return; }
  if (!hasAccount()) { scheduleError('כדי לתזמן שליחה, יש להשלים קודם את הגדרות החשבון: כתובת Gmail וסיסמת אפליקציה.'); return; }
  const btn = scheduleLayer.querySelector('[data-action="schedule-confirm"]');
  let old = '';
  if (btn) { old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> מתזמן…`; }
  compose.sending = true;
  try {
    const draftId = await saveCompose(true);
    if (!draftId) throw new Error('לא ניתן לשמור את הטיוטה לפני התזמון.');
    const res = await bridge.call('email.schedule', { draftId, scheduledAt: dt.toISOString() });
    cleanupComposeLayer();
    applyState(res.state);
    navigate('scheduled');
    showToast(`השליחה תוזמנה ל־${U.formatWeekdayDate(res.scheduled.scheduledAt)}.`, 'success', 6500);
  } catch (err) {
    if (compose) compose.sending = false;
    if (scheduleLayer) {
      if (btn) { btn.disabled = false; btn.innerHTML = old; }
      scheduleError(err.message);
    } else showToast(err.message, 'error', 9000);
  }
}

/* ================= Actions & events ================= */
function handleRowKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const row = e.target.closest('[role="button"][data-action]');
  if (row && e.target === row) { e.preventDefault(); row.click(); }
}

function handleEscape() {
  if (anySuggestionOpen()) { hideSuggestions(); return; }
  const layers = $$('.modal-layer, .drawer-layer', els.overlayRoot).filter((el) => el.isConnected);
  if (!layers.length) { hideSearchPanel(); return; }
  const top = layers[layers.length - 1];
  if (top.dataset.layer === 'onboarding') return;
  if (typeof top._onEscape === 'function') top._onEscape();
  else top.remove();
}

// Android hardware/gesture back: close the top overlay first and report whether anything was closed.
window.__doryotzeCloseOverlay = function () {
  if (anySuggestionOpen()) { hideSuggestions(); return true; }
  const layers = $$('.modal-layer, .drawer-layer', els.overlayRoot).filter((el) => el.isConnected);
  if (!layers.length) { if (els.search && document.activeElement === els.search) { els.search.blur(); hideSearchPanel(); return true; } return false; }
  const top = layers[layers.length - 1];
  if (top.dataset.layer === 'onboarding') return true;
  if (typeof top._onEscape === 'function') top._onEscape(); else top.remove();
  return true;
};

function handleAction(action, el, e) {
  if (e) e.preventDefault();
  switch (action) {
    case 'go-home': navigate('home'); break;
    case 'go-view': { const v = el.dataset.view; if (['home', 'sent', 'drafts', 'scheduled', 'templates', 'contacts', 'labels', 'settings'].includes(v)) navigate(v); break; }
    case 'import-device-contacts': importDeviceContactsAction(); break;
    case 'check-app-update': checkAppUpdateAction(); break;
    case 'go-account': settingsTab = 'account'; navigate('settings'); break;
    case 'toggle-theme': { const dark = document.documentElement.dataset.theme === 'dark'; patchSettings({ theme: dark ? 'light' : 'dark' }); break; }
    case 'compose': openCompose(); break;
    case 'open-label': { const id = el.dataset.id; if (id) navigate('label', id); break; }
    case 'new-label': openLabelEditor(null); break;
    case 'edit-label': openLabelEditor(el.dataset.id); break;
    case 'delete-label': deleteLabel(el.dataset.id); break;
    case 'save-label': saveLabelFromModal(el.dataset.id || null); break;
    case 'close-label': closeLabelEditor(); break;
    case 'filter': {
      const kind = el.dataset.kind;
      if (['sent', 'drafts', 'templates', 'contacts'].includes(kind)) {
        filters[kind] = el.dataset.label || null;
        if (kind === 'contacts') filters.contactsFav = false;
        renderView();
      }
      break;
    }
    case 'filter-fav': filters.contactsFav = !filters.contactsFav; if (filters.contactsFav) filters.contacts = null; renderView(); break;
    case 'clear-contact-filters': filters.contacts = null; filters.contactsFav = false; renderView(); break;
    case 'open-sent': openSent(el.dataset.id); break;
    case 'close-sent': closeSentDrawer(); break;
    case 'sent-to-draft': sentToDraft(el.dataset.id); break;
    case 'delete-sent': deleteSent(el.dataset.id); break;
    case 'sent-toggle-label': toggleSentLabel(el.dataset.id, el.dataset.label); break;
    case 'copy-message-id': {
      const x = S.sent.find((it) => it.id === el.dataset.id);
      if (x && x.messageId) U.copyText(x.messageId).then((ok) => showToast(ok ? 'מזהה ההודעה הועתק.' : 'לא ניתן להעתיק.', ok ? 'success' : 'error', 2400));
      break;
    }
    case 'open-draft': openCompose(el.dataset.id); break;
    case 'duplicate-draft': duplicateDraft(el.dataset.id); break;
    case 'delete-draft': deleteDraft(el.dataset.id); break;
    case 'new-template': openTemplateEditor(null); break;
    case 'edit-template': openTemplateEditor(el.dataset.id); break;
    case 'duplicate-template': duplicateTemplate(el.dataset.id); break;
    case 'delete-template': deleteTemplate(el.dataset.id); break;
    case 'use-template': useTemplate(el.dataset.id); break;
    case 'save-template': saveTemplateFromModal(el.dataset.id || null); break;
    case 'close-template': closeTemplateEditor(); break;
    case 'new-contact': openContactEditor(null); break;
    case 'edit-contact': openContactEditor(el.dataset.id); break;
    case 'delete-contact': deleteContact(el.dataset.id); break;
    case 'toggle-favorite': toggleFavoriteContact(el.dataset.id); break;
    case 'compose-to-contact': composeToContact(el.dataset.id); break;
    case 'save-contact': saveContactFromModal(el.dataset.id || null); break;
    case 'close-contact': closeContactEditor(); break;
    case 'import-contacts': els.csvImportInput.value = ''; els.csvImportInput.click(); break;
    case 'export-contacts': exportContactsCsv(); break;
    case 'scheduled-send-now': sendScheduledNow(el.dataset.id); break;
    case 'scheduled-cancel': cancelScheduled(el.dataset.id); break;
    case 'scheduled-to-draft': scheduledToDraft(el.dataset.id); break;
    case 'search-open': openSearchResult(el.dataset.kind, el.dataset.id); break;
    case 'search-all': doSearchAll(); break;
    case 'clear-search': clearSearch(); break;
    case 'settings-tab': settingsTab = el.dataset.tab || 'account'; renderView(); break;
    case 'save-account': saveAccountFromSettings(); break;
    case 'test-account': testAccountFromSettings(); break;
    case 'remove-password': removeStoredPassword(); break;
    case 'toggle-password': togglePasswordVisibility(el.dataset.target); break;
    case 'open-app-passwords': openAppPasswords(); break;
    case 'open-gmail-vacation': openGmailVacation(); break;
    case 'copy-vacation-text': copyVacationText(); break;
    case 'save-signature': saveSignatureSettings(); break;
    case 'clear-signature': if (activeSettingsEditor) { activeSettingsEditor.clear(); activeSettingsEditor.focus(); } break;
    case 'set-theme': patchSettings({ theme: el.dataset.themePick }); break;
    case 'set-accent': patchSettings({ accent: el.dataset.accent }); break;
    case 'set-density': patchSettings({ density: el.dataset.density }); break;
    case 'set-ui-style': { const st = el.dataset.uiStyle === 'gmail' ? 'gmail' : 'win11'; localStorage.setItem('doryotze_ui_style', st); applyAppearance(); renderView(); showToast(st === 'gmail' ? 'עברת לעיצוב Gmail.' : 'עברת לעיצוב Windows 11.', 'success'); break; }
    case 'toggle-sigura': { const on = localStorage.getItem('doryotze_sigura_enabled') !== '1'; localStorage.setItem('doryotze_sigura_enabled', on ? '1' : '0'); renderView(); showToast(on ? 'תוסף עיצובימייל הופעל.' : 'תוסף עיצובימייל הושבת.', 'info'); break; }
    case 'open-sigura': openSiguraModal(); break;
    case 'save-compose-settings': saveComposeSettingsFromPanel(); break;
    case 'export-backup': exportBackup(); break;
    case 'import-backup': importBackup(); break;
    case 'copy-data-dir': copyDataDir(); break;
    case 'open-data-folder': openDataFolder(); break;
    case 'cleanup-attachments': cleanupAttachments(); break;
    case 'clear-sent': clearSentHistory(); break;
    case 'clear-drafts': clearAllDrafts(); break;
    case 'reset-all': resetEverything(); break;
    case 'ob-test-save': onboardingTestAndSave(); break;
    case 'ob-save': onboardingSaveWithoutTest(); break;
    case 'ob-skip': onboardingSkip(); break;
    case 'compose-close': requestCloseCompose(); break;
    case 'compose-send': sendCompose(); break;
    case 'compose-schedule': openScheduleDialog(); break;
    case 'compose-attach': pickAttachments(); break;
    case 'compose-discard': discardCompose(); break;
    case 'compose-save': saveComposeManually(); break;
    case 'compose-labels': openComposeLabelsPicker(); break;
    case 'apply-compose-labels': applyComposeLabelsPicker(); break;
    case 'close-compose-labels': closeComposeLabelsPicker(); break;
    case 'remove-attachment': removeComposeAttachment(el.dataset.id); break;
    case 'remove-recipient': {
      if (!compose) break;
      const field = el.dataset.field;
      const idx = Number(el.dataset.index);
      if (['to', 'cc', 'bcc'].includes(field) && Number.isInteger(idx)) {
        compose[field].splice(idx, 1);
        renderComposeRecipients(field);
        markComposeDirty();
      }
      break;
    }
    case 'toggle-cc':
    case 'toggle-bcc': {
      if (!compose || !composeEl) break;
      const field = action === 'toggle-cc' ? 'cc' : 'bcc';
      const key = field === 'cc' ? 'showCc' : 'showBcc';
      if (compose[key] && !compose[field].length) compose[key] = false;
      else { compose[key] = true; setTimeout(() => composeEl?.querySelector(`.chips-input[data-field="${field}"] input`)?.focus(), 30); }
      setComposeFieldVisibility();
      break;
    }
    case 'schedule-cancel': closeScheduleDialog(); break;
    case 'schedule-confirm': confirmScheduleFromDialog(); break;
    default: break;
  }
}

function onDocumentClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (els.searchPanel && !els.searchPanel.hidden && !e.target.closest('#searchPanel') && !e.target.closest('#searchWrap')) hideSearchPanel();
    return;
  }
  handleAction(el.dataset.action, el, e);
}

function onGlobalKeyDown(e) {
  handleRowKey(e);
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    if (document.activeElement === els.search) { els.search.blur(); hideSearchPanel(); return; }
    const hasLayer = $$('.modal-layer, .drawer-layer', els.overlayRoot).length > 0;
    if (hasLayer || anySuggestionOpen()) { e.preventDefault(); handleEscape(); }
    return;
  }
  if (mod && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); els.search.focus(); els.search.select(); return; }
  if (mod && !e.altKey && !e.shiftKey && (e.key === 'n' || e.key === 'N')) {
    if ($$('.modal-layer, .drawer-layer', els.overlayRoot).length > 0) return;
    e.preventDefault(); openCompose(); return;
  }
  if (compose && !compose.sending && mod && !e.altKey) {
    if (e.key === 'Enter') { e.preventDefault(); if (scheduleLayer) confirmScheduleFromDialog(); else sendCompose(); return; }
    if ((e.key === 's' || e.key === 'S') && !e.shiftKey) { e.preventDefault(); saveComposeManually(); return; }
  }
}

function showBootError(err) {
  const boot = $('#bootScreen');
  if (!boot) return;
  boot.classList.remove('done');
  const bootHint = window.AndroidMailBridge
    ? 'יש לסגור את האפליקציה ולפתוח אותה מחדש.'
    : 'אם פתחת את הקובץ הזה בדפדפן רגיל, יש להפעיל את האפליקציה דרך קובץ ההפעלה של דואר יוצא (DorYotze.exe).';
  boot.innerHTML = `<div class="boot-error"><div class="boot-logo" style="margin:0 auto 12px"><img src="assets/app-256.png" alt=""></div><h2>לא ניתן לטעון את האפליקציה</h2><p>${U.esc(err && err.message ? err.message : 'שגיאה לא ידועה')}</p><p>${bootHint}</p><button type="button" class="btn btn-primary" id="bootRetry">ניסיון נוסף</button></div>`;
  $('#bootRetry')?.addEventListener('click', () => location.reload());
}

async function init() {
  els.nav = $('#mainNav');
  els.labels = $('#sidebarLabels');
  els.footer = $('#sidebarFooter');
  els.content = $('#content');
  els.search = $('#globalSearch');
  els.searchWrap = $('#searchWrap');
  els.searchPanel = $('#searchPanel');
  els.searchClear = $('#searchClear');
  els.overlayRoot = $('#overlayRoot');
  els.toastRoot = $('#toastRoot');
  els.accountChip = $('#accountChip');
  els.themeToggle = $('#themeToggle');
  els.composeBtnIcon = $('#composeBtnIcon');
  els.csvImportInput = $('#csvImportInput');
  els.attachInput = $('#attachInput');
  els.inlineImageInput = $('#inlineImageInput');
  els.boot = $('#bootScreen');
  els.searchIcon = $('#searchIcon');
  $('#bootLogo').innerHTML = '<img src="assets/app-256.png" alt="">';
  els.searchIcon.innerHTML = icon('search', 18);
  els.searchClear.innerHTML = icon('x', 14);

  // Android host hooks: "mailsender-wake" lets the native side nudge pending replies after a
  // background pause; "mailsender-compose-to" opens compose with a mailto: recipient prefilled.
  window.addEventListener('mailsender-wake', () => { try { document.dispatchEvent(new Event('mailsender-wake')); } catch { /* ignore */ } });
  window.addEventListener('mailsender-compose-to', (ev) => {
    const email = String((ev && ev.detail) || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) return;
    openCompose(undefined, { to: [{ name: '', email }] });
  });

  document.addEventListener('click', onDocumentClick);
  window.addEventListener('keydown', onGlobalKeyDown);

  els.search.addEventListener('input', updateSearchUi);
  els.search.addEventListener('focus', () => { if (els.search.value.trim()) updateSearchUi(); });
  els.search.addEventListener('blur', () => { setTimeout(() => { if (!els.searchPanel.contains(document.activeElement) && document.activeElement !== els.search) hideSearchPanel(); }, 170); });
  els.search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doSearchAll(); }
    else if (e.key === 'Escape') { hideSearchPanel(); els.search.blur(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); els.searchPanel.querySelector('.search-item')?.focus(); }
  });
  els.searchPanel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); hideSearchPanel(); els.search.focus(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = $$('.search-item, .search-foot button', els.searchPanel);
      const idx = items.indexOf(document.activeElement);
      if (idx >= 0) { e.preventDefault(); items[(idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
    }
  });
  els.searchClear.addEventListener('click', clearSearch);

  els.csvImportInput.addEventListener('change', async () => {
    const f = els.csvImportInput.files && els.csvImportInput.files[0];
    els.csvImportInput.value = '';
    if (f) await importContactsCsvFile(f);
  });
  els.attachInput.addEventListener('change', async () => {
    const files = Array.from(els.attachInput.files || []);
    els.attachInput.value = '';
    for (const f of files) { if (!compose) break; await uploadComposeFile(f, false); }
  });
  els.inlineImageInput.addEventListener('change', async () => {
    const f = els.inlineImageInput.files && els.inlineImageInput.files[0];
    els.inlineImageInput.value = '';
    if (!f) return;
    const meta = await uploadComposeFile(f, true);
    if (meta && compose && composeEditor) {
      composeEditor.insertImage(meta, inlinePreviewUrls.get(meta.id));
      inlinePreviewUrls.delete(meta.id);
    }
  });

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (S && S.settings.theme === 'system') { applyAppearance(); renderShell(); } };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
  }

  bridge.on('state', (data) => {
    const drawer = sentDrawerId;
    S = data;
    applyAppearance();
    renderShell();
    if (!compose) {
      renderView();
      if (drawer) { if (S.sent.some((x) => x.id === drawer)) openSent(drawer); else closeSentDrawer(); }
    }
  });

  try {
    const st = await bridge.call('app.getState');
    S = st;
    applyAppearance();
    renderShell();
    renderView();
    els.boot.classList.add('done');
    if (!S.settings.onboardingDone && !hasAccount()) setTimeout(() => openOnboarding(), 200);
    document.dispatchEvent(new Event('mailsender-ready'));
  } catch (err) {
    console.error(err);
    showBootError(err);
  }
}

async function importDeviceContactsAction() {
  try {
    showToast('מבקש הרשאה ומייבא אנשי קשר…', 'info');
    const res = await bridge.call('contacts.importFromDevice');
    await refreshState();
    renderShell();
    renderView();
    showToast(`יובאו ${res.added || 0} אנשי קשר (${res.skipped || 0} דולגו).`, 'success');
  } catch (err) {
    showToast(err?.message || 'ייבוא אנשי הקשר נכשל.', 'error');
  }
}

async function checkAppUpdateAction() {
  try {
    showToast('בודק עדכונים…', 'info');
    const res = await bridge.call('app.checkUpdate');
    if (!res.hasUpdate) {
      showToast(`האפליקציה מעודכנת (גרסה ${res.currentVersion}).`, 'success');
      return;
    }
    const ok = await confirmDialog({
      title: `זמין עדכון חדש (${res.latestVersion})`,
      message: `הגרסה המותקנת: ${res.currentVersion}\nהגרסה החדשה: ${res.latestVersion}\n\nלהוריד ולהתקין את העדכון מתוך האפליקציה?`,
      confirmLabel: 'הורדה והתקנה',
      cancelLabel: 'אחר כך',
    });
    if (!ok) return;
    showToast('מוריד את העדכון…', 'info');
    await bridge.call('app.installUpdate', { url: res.apkUrl });
  } catch (err) {
    showToast(err?.message || 'בדיקת העדכון נכשלה.', 'error');
  }
}

function openSiguraModal() {
  const db = window.SiguraDB || {};
  const sections = db.sections || {};
  const sectionEntries = Object.entries(sections);
  const templateEntries = Object.entries(db).filter(([k, v]) => k !== 'sections' && v && (v.html || v.body));
  const buttons = [
    { key: 'btn-blue', name: 'כפתור כחול (ראשי)', color: '#0b57d0', html: '<div style="margin:14px 0"><a href="https://" style="display:inline-block;padding:10px 22px;background:#0b57d0;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">לחץ כאן</a></div>' },
    { key: 'btn-green', name: 'כפתור ירוק (אישור)', color: '#15803d', html: '<div style="margin:14px 0"><a href="https://" style="display:inline-block;padding:10px 22px;background:#15803d;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">אישור והמשך</a></div>' },
    { key: 'btn-amber', name: 'כפתור כתום (הדגשה)', color: '#d97706', html: '<div style="margin:14px 0"><a href="https://" style="display:inline-block;padding:10px 22px;background:#d97706;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">לפרטים נוספים</a></div>' },
    { key: 'btn-outline', name: 'כפתור מסגרת נקי', color: '#334155', html: '<div style="margin:14px 0"><a href="https://" style="display:inline-block;padding:9px 22px;background:#ffffff;color:#0b57d0;border:1.5px solid #0b57d0;text-decoration:none;border-radius:8px;font-weight:bold">פתיחת הקישור</a></div>' },
  ];
  let activeTab = 'sections';
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.dataset.layer = 'sigura';

  const insertHtml = (html, subject = '') => {
    layer.remove();
    if (composeEditor) {
      const cur = composeEditor.getHTML() || '';
      composeEditor.setHTML(cur + html);
      composeEditor.focusEnd();
      if (typeof markComposeDirty === 'function') markComposeDirty();
      showToast('האלמנט נוסף לגוף המייל.', 'success');
    } else {
      openCompose(null, { subject, bodyHtml: html });
      showToast('נפתח מייל חדש עם התבנית.', 'success');
    }
  };

  const render = () => {
    let bodyHtml = '';
    if (activeTab === 'sections') {
      bodyHtml = sectionEntries.length
        ? sectionEntries.map(([k, s]) => `<div class="settings-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
              <div style="display:flex;align-items:center;gap:8px"><span style="width:12px;height:12px;border-radius:50%;background:${U.esc(s.color || '#0b57d0')};display:inline-block"></span><strong>${U.esc(s.name || k)}</strong></div>
              <button type="button" class="btn btn-primary btn-sm" data-sigura-sec="${U.esc(k)}">הוספה למייל</button>
            </div>
            <div style="border:1px solid var(--border);border-radius:8px;padding:8px;background:#fff;max-height:110px;overflow:hidden;pointer-events:none;font-size:12px">${s.html || ''}</div>
          </div>`).join('')
        : '<p class="card-desc">לא נטענו מקטעים.</p>';
    } else if (activeTab === 'buttons') {
      bodyHtml = buttons.map((b) => `<div class="settings-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
            <strong>${U.esc(b.name)}</strong>
            <button type="button" class="btn btn-primary btn-sm" data-sigura-btn="${U.esc(b.key)}">הוספה למייל</button>
          </div>
          <div style="border:1px solid var(--border);border-radius:8px;padding:4px 10px;background:#fff;pointer-events:none;text-align:center">${b.html}</div>
        </div>`).join('');
    } else {
      bodyHtml = templateEntries.length
        ? templateEntries.map(([k, t]) => `<div class="settings-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
              <strong>${U.esc(t.name || t.title || k)}</strong>
              <button type="button" class="btn btn-primary btn-sm" data-sigura-tpl="${U.esc(k)}">שימוש בתבנית</button>
            </div>
            <div style="border:1px solid var(--border);border-radius:8px;padding:8px;background:#fff;max-height:120px;overflow:hidden;pointer-events:none;font-size:12px">${t.html || t.body || ''}</div>
          </div>`).join('')
        : '<p class="card-desc">לא נמצאו תבניות נוספות.</p>';
    }
    layer.innerHTML = `<div class="modal modal-md" role="dialog" aria-modal="true" aria-label="עיצובימייל">
      <div class="modal-head"><div class="modal-head-main"><h2>עיצובימייל (Sigura)</h2><p>הוסף מקטעים, כפתורים ותבניות מעוצבות ישירות לגוף המייל.</p></div><button type="button" class="icon-btn" data-sigura-close aria-label="סגירה">${icon('x', 18)}</button></div>
      <div style="display:flex;gap:8px;padding:10px 18px 0;border-bottom:1px solid var(--border)">
        <button type="button" class="btn btn-sm ${activeTab === 'sections' ? 'btn-primary' : 'btn-ghost'}" data-sigura-tab="sections">מקטעים (${sectionEntries.length})</button>
        <button type="button" class="btn btn-sm ${activeTab === 'buttons' ? 'btn-primary' : 'btn-ghost'}" data-sigura-tab="buttons">כפתורים (${buttons.length})</button>
        <button type="button" class="btn btn-sm ${activeTab === 'templates' ? 'btn-primary' : 'btn-ghost'}" data-sigura-tab="templates">תבניות (${templateEntries.length})</button>
      </div>
      <div class="modal-body" style="display:grid;gap:8px;max-height:60vh;overflow-y:auto">${bodyHtml}</div>
    </div>`;
  };

  layer.addEventListener('click', (e) => {
    if (e.target === layer || e.target.closest('[data-sigura-close]')) { layer.remove(); return; }
    const tab = e.target.closest('[data-sigura-tab]');
    if (tab) { activeTab = tab.dataset.siguraTab; render(); return; }
    const sec = e.target.closest('[data-sigura-sec]');
    if (sec && sections[sec.dataset.siguraSec]) { insertHtml(sections[sec.dataset.siguraSec].html || ''); return; }
    const btn = e.target.closest('[data-sigura-btn]');
    if (btn) { const found = buttons.find((x) => x.key === btn.dataset.siguraBtn); if (found) insertHtml(found.html); return; }
    const tpl = e.target.closest('[data-sigura-tpl]');
    if (tpl && db[tpl.dataset.siguraTpl]) { const t = db[tpl.dataset.siguraTpl]; insertHtml(t.html || t.body || '', t.subject || t.name || ''); }
  });

  render();
  els.overlayRoot.appendChild(layer);
}

init();

