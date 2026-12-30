/* End-to-end UI flow for Dor Yotze: onboarding, signature, labels, contacts,
   templates, compose/send with inline image + attachments, schedule, draft,
   vacation card check, portable indicator check, and test screenshots. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { attach } = require('./cdp.cjs');

const TMP = path.join(os.tmpdir(), 'ms-e2e');
const SHOTS = path.join(TMP, 'shots');
const FILES = path.join(TMP, 'files');
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let stepNo = 0;

async function main() {
  const { browser, page } = await attach();
  const log = (...a) => console.log(`[${++stepNo}]`, ...a);
  const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const waitLayerGone = async (sel, timeout = 8000) => {
    await page.waitForFunction((s) => !document.querySelector(s), sel, { timeout, polling: 120 });
    await sleep(350);
  };
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()); });

  // ---------- Onboarding ----------
  await page.waitForSelector('#onboardingLayer', { timeout: 15000 });
  await sleep(400);
  await shot('01-onboarding');
  log('onboarding visible; vacation note present:', await page.locator('.ob-vacation-note').innerText().then((t) => t.includes('מענה אוטומטי לחופשה')));
  await page.fill('#obName', 'דנה כהן');
  await page.fill('#obEmail', 'dana.cohen@gmail.com');
  await page.fill('#obPassword', 'abcdefghijklmnop');
  await page.click('[data-action="ob-test-save"]');
  await waitLayerGone('#onboardingLayer', 12000);
  await sleep(600);
  log('onboarding saved with SMTP test connection');
  await shot('02-home-after-onboarding');

  // ---------- Signature ----------
  await page.click('#accountChip');
  await sleep(350);
  await page.click('[data-action="settings-tab"][data-tab="signature"]');
  await sleep(400);
  await page.evaluate(() => {
    const b = document.querySelector('#sigBody');
    b.innerHTML = '<p style="margin:0 0 3px"><strong style="font-size:15px;color:#0067c0">דנה כהן</strong></p><p style="margin:0 0 2px">מנהלת לקוחות · סטודיו אור</p><p style="margin:0;color:#5d5d5d">טלפון: 050-1234567 · <a href="https://example.com">www.example.com</a></p>';
    b.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await page.click('[data-action="save-signature"]');
  await sleep(500);
  log('signature saved');
  await shot('03-settings-signature');

  // ---------- Labels ----------
  await page.click('.nav-item[data-view="labels"]');
  await sleep(350);
  const labels = [
    { name: 'לקוחות', desc: 'אנשי קשר ומיילים ללקוחות פעילים.', color: '#0067C0' },
    { name: 'הצעות מחיר', desc: 'הצעות מחיר, תבניות וטיוטות שנשלחות ללקוחות.', color: '#8764B8' },
    { name: 'ספקים', desc: 'ספקים, הזמנות ורכש.', color: '#038387' },
    { name: 'תזכורות', desc: 'מיילים שנשלחים בתזכורת לפני פגישה או תשלום.', color: '#CA5010' }
  ];
  for (const l of labels) {
    await page.locator('[data-action="new-label"]').first().click();
    await page.waitForSelector('.modal-layer[data-layer="label"]');
    await page.fill('#labelName', l.name);
    await page.fill('#labelDesc', l.desc);
    await page.click(`#labelColors [data-color="${l.color}"]`);
    await page.click('[data-action="save-label"]');
    await waitLayerGone('.modal-layer[data-layer="label"]');
  }
  log('labels created:', labels.map((l) => l.name).join(', '));
  await shot('04-labels');

  // ---------- Contacts ----------
  await page.click('.nav-item[data-view="contacts"]');
  await sleep(350);
  const contacts = [
    { name: 'יוסי לוי', email: 'yossi.levi@example.com', phone: '052-5551234', company: 'חברת אופק בע"מ', notes: 'לקוח קבוע. מעדיף הצעות מחיר מסודרות.', labels: ['לקוחות', 'הצעות מחיר'], fav: true },
    { name: 'מיכל אברהם', email: 'michal.avraham@example.com', phone: '054-5559876', company: 'סטודיו מיכל', notes: 'אחראית שיווק. זמינה בבוקר.', labels: ['לקוחות'], fav: true },
    { name: 'אבי מזרחי', email: 'avi.mizrahi@example.com', phone: '050-5554321', company: 'מזרחי שיווק', notes: 'ספק שירותי הדפסה.', labels: ['ספקים'], fav: false },
    { name: 'רותם ברק', email: 'rotem.barak@example.com', phone: '053-5556789', company: 'קרן ברק', notes: 'לקוחה חדשה.', labels: ['לקוחות'], fav: true },
    { name: 'עומר שגב', email: 'omer.segev@example.com', phone: '058-5552468', company: 'שגב טכנולוגיות', notes: 'איש קשר לפרויקטים מיוחדים.', labels: ['לקוחות'], fav: false }
  ];
  for (const c of contacts) {
    await page.locator('[data-action="new-contact"]').first().click();
    await page.waitForSelector('.modal-layer[data-layer="contact"]');
    await page.fill('#contactName', c.name);
    await page.fill('#contactEmail', c.email);
    await page.fill('#contactPhone', c.phone);
    await page.fill('#contactCompany', c.company);
    await page.fill('#contactNotes', c.notes);
    for (const ln of c.labels) {
      const row = page.locator('#contactLabels label.label-check', { hasText: ln });
      await row.click();
    }
    if (c.fav) await page.check('#contactFav');
    await page.click('[data-action="save-contact"]');
    await waitLayerGone('.modal-layer[data-layer="contact"]');
  }
  log('contacts created:', contacts.length);
  await sleep(300);
  await shot('05-contacts');

  // ---------- Templates ----------
  await page.click('.nav-item[data-view="templates"]');
  await sleep(350);
  const templates = [
    {
      name: 'הצעת מחיר – לקוח חדש', subject: 'הצעת מחיר עבור הפרויקט שלך', desc: 'מייל פתיחה מנומס עם מבנה ברור להצעת מחיר.', labels: ['הצעות מחיר'],
      body: '<p>שלום רב,</p><p>תודה שפנית אלינו. להלן עיקרי הצעת המחיר:</p><ul><li>אפיון ותכנון — 3 ימי עבודה</li><li>עיצוב ובנייה — 7 ימי עבודה</li><li>בדיקות והעלאה לאוויר — יום עבודה</li></ul><p>אשמח לתאם שיחה קצרה להתאמת הפרטים.</p><p>בברכה,<br>דנה</p>'
    },
    {
      name: 'תזכורת לפגישה', subject: 'תזכורת: פגישת המשך', desc: 'תזכורת קצרה לפני פגישה או שיחה.', labels: ['תזכורות'],
      body: '<p>שלום,</p><p>רק תזכורת קצרה לפגישה שלנו. אשמח לאישור שהמועד עדיין מתאים.</p><p>נתראה בקרוב,<br>דנה</p>'
    },
    {
      name: 'בקשת הצעת מחיר מספק', subject: 'בקשת הצעת מחיר', desc: 'פנייה מסודרת לספק עם פירוט הדרישות.', labels: ['ספקים'],
      body: '<p>שלום רב,</p><p>נשמח לקבל הצעת מחיר עבור השירותים הבאים:</p><ol><li>הדפסת חומרי שיווק</li><li>אריזה ומשלוח</li></ol><p>תודה,<br>צוות סטודיו אור</p>'
    }
  ];
  for (const t of templates) {
    await page.locator('[data-action="new-template"]').first().click();
    await page.waitForSelector('.modal-layer[data-layer="template"]');
    await page.fill('#tplName', t.name);
    await page.fill('#tplSubject', t.subject);
    await page.fill('#tplDesc', t.desc);
    await page.evaluate((html) => {
      const b = document.querySelector('#tplBody');
      b.innerHTML = html;
      b.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }, t.body);
    for (const ln of t.labels) await page.locator('#tplLabels label.label-check', { hasText: ln }).click();
    await page.click('[data-action="save-template"]');
    await waitLayerGone('.modal-layer[data-layer="template"]');
  }
  log('templates created:', templates.length);
  await sleep(300);
  await shot('06-templates');

  // ---------- Compose helpers ----------
  async function fillCompose({ to, subject, body, labels = [], inline = false, attach = false, signature = true }) {
    await page.waitForSelector('.compose-dialog');
    await sleep(350);
    await page.fill('.chips-input[data-field="to"] input', to);
    await page.keyboard.press('Enter');
    await page.fill('#composeSubject', subject);
    await page.evaluate((html) => {
      const b = document.querySelector('#composeBody');
      b.innerHTML = html;
      b.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }, body);
    if (labels.length) {
      await page.click('[data-action="compose-labels"]');
      await page.waitForSelector('.modal-layer[data-layer="compose-labels"]');
      for (const ln of labels) await page.locator('#composeLabelChecks label.label-check', { hasText: ln }).click();
      await page.click('[data-action="apply-compose-labels"]');
      await waitLayerGone('.modal-layer[data-layer="compose-labels"]');
    }
    if (inline) {
      await page.click('#composeBody');
      await page.keyboard.press('Control+End');
      await sleep(150);
      await page.setInputFiles('#inlineImageInput', path.join(FILES, 'banner.png'));
      await page.waitForSelector('.attachment-chip.inline-chip');
      await sleep(500);
    }
    if (attach) {
      await page.setInputFiles('#attachInput', [path.join(FILES, 'הצעת-מחיר-2026.pdf'), path.join(FILES, 'נספח-פרויקט.xlsx')]);
      await page.waitForFunction(() => document.querySelectorAll('.attachment-chip:not(.inline-chip)').length >= 2, null, { timeout: 8000, polling: 120 });
      await sleep(350);
    }
    if (!signature) await page.uncheck('#composeIncludeSig');
    await sleep(250);
  }

  async function sendCompose(opts) {
    await page.click('.compose-btn');
    await page.waitForSelector('.compose-dialog');
    await fillCompose(opts);
    await sleep(450);
    await page.click('.send-btn');
    await waitLayerGone('.modal-layer[data-layer="compose"]', 20000);
    await sleep(450);
  }

  // ---------- Email 1: rich message, inline image, attachments, labels, signature ----------
  await page.click('.nav-item[data-view="home"]');
  await sleep(350);
  await page.click('.compose-btn');
  await page.waitForSelector('.compose-dialog');
  await fillCompose({
    to: 'yossi.levi@example.com',
    subject: 'הצעת מחיר – פרויקט מיתוג 2026',
    labels: ['הצעות מחיר', 'לקוחות'],
    inline: true,
    attach: true,
    body: '<h2 style="color:#0a4a9a">הצעת מחיר – פרויקט מיתוג 2026</h2><p>שלום יוסי,</p><p>תודה על השיחה הנעימה. מצורפת הצעת המחיר המלאה לפרויקט המיתוג, ולהלן עיקרי הדברים:</p><ul><li><strong>אפיון ומיתוג</strong> — לוגו, פלטת צבעים וטיפוגרפיה</li><li><strong>חומרי שיווק</strong> — כרטיסי ביקור, מצגת וחתימת מייל</li><li><strong>ליווי השקה</strong> — 30 ימי תמיכה לאחר המסירה</li></ul><blockquote>ההצעה בתוקף ל-30 יום. אפשר להתחיל בעבודה תוך שבוע מחתימת ההזמנה.</blockquote><p>אשמח לענות על כל שאלה,<br>דנה</p>'
  });
  await page.evaluate(() => { const s = document.querySelector('.compose-editor-wrap .editor-scroll'); if (s) s.scrollTop = 0; });
  await sleep(400);
  await shot('07-compose-rich');
  // verify footer preview is visible in compose
  const footerPreview = await page.locator('.signature-service-footer').innerText();
  log('compose footer preview:', footerPreview.includes("נשלח באמצעות 'דואר יוצא'") ? 'OK' : footerPreview);
  await page.click('.send-btn');
  await waitLayerGone('.modal-layer[data-layer="compose"]', 20000);
  await sleep(500);
  log('email 1 sent');

  // ---------- Email 2 ----------
  await sendCompose({
    to: 'michal.avraham@example.com',
    subject: 'סיכום פגישה – קמפיין קיץ',
    labels: ['לקוחות'],
    body: '<h2 style="color:#0a4a9a">סיכום פגישת התכנון</h2><p>שלום מיכל,</p><p>תודה על הפגישה. סיכמנו על שלושה מהלכים מרכזיים לקמפיין הקיץ:</p><ol><li>בניית דף נחיתה חדש עד סוף החודש</li><li>צילום מוצרים בשבוע הבא</li><li>השקת קמפיין ברשתות בתחילת יולי</li></ol><p>אשמח לאישורך לפני שנצא לדרך.</p><p>בברכה,<br>דנה</p>'
  });
  log('email 2 sent');

  // ---------- Email 3: signature unchecked, footer must still show and be attached ----------
  await sendCompose({
    to: 'avi.mizrahi@example.com',
    subject: 'הזמנת שירותי הדפסה – 500 ערכות',
    labels: ['ספקים'],
    signature: false,
    body: '<p>שלום אבי,</p><p>נשמח להזמין 500 ערכות דפוס לחומרי השיווק של הלקוח. הפרטים המלאים בקובץ המצורף בבקשה.</p><p>נשמח לקבל אישור זמנים ומחיר סופי עד יום חמישי.</p><p>תודה,<br>דנה</p>'
  });
  log('email 3 sent (signature off)');

  // ---------- Scheduled email ----------
  await page.click('.compose-btn');
  await page.waitForSelector('.compose-dialog');
  await fillCompose({
    to: 'rotem.barak@example.com',
    subject: 'תזכורת: שיחת היכרות מחר ב-10:00',
    labels: ['תזכורות'],
    body: '<p>שלום רותם,</p><p>רק תזכורת קצרה לשיחת ההיכרות שלנו מחר בשעה 10:00. שלחתי זימון ביומן עם קישור לשיחה.</p><p>מחכה לדבר,<br>דנה</p>'
  });
  await page.click('[data-action="compose-schedule"]');
  await page.waitForSelector('.schedule-dialog');
  await page.click('.quick-times [data-quick="morning"]');
  await sleep(250);
  await shot('08-schedule-dialog');
  await page.click('[data-action="schedule-confirm"]');
  await waitLayerGone('.schedule-dialog', 8000).catch(() => {});
  await sleep(600);
  log('scheduled email created; current view scheduled:', await page.locator('.scheduled-card').count());
  await shot('09-scheduled');

  // ---------- Draft ----------
  await page.click('.compose-btn');
  await page.waitForSelector('.compose-dialog');
  await fillCompose({
    to: 'omer.segev@example.com',
    subject: 'עדכון מחירון קיץ 2026',
    body: '<p>שלום עומר,</p><p>מצרפת כאן טיוטה ראשונית של מחירון הקיץ. נשמח לעדכון שלך לפני שנפיץ אותו ללקוחות.</p>'
  });
  await page.click('[data-action="compose-save"]');
  await sleep(1100);
  await page.click('[data-action="compose-close"]');
  await sleep(600);
  if (await page.locator('.modal-layer[data-layer="compose"]').count()) {
    // a confirm dialog may ask to keep draft
    const keep = page.locator('.modal-layer button', { hasText: 'שמירה' }).last();
    if (await keep.count()) await keep.click();
  }
  await waitLayerGone('.modal-layer[data-layer="compose"]', 6000).catch(() => {});
  await sleep(500);
  log('draft saved; layer present:', await page.locator('.modal-layer[data-layer="compose"]').count());

  // ---------- Views for screenshots ----------
  await page.click('.nav-item[data-view="home"]');
  await sleep(800);
  await shot('10-home-light');

  await page.click('.nav-item[data-view="sent"]');
  await sleep(600);
  await shot('11-sent-list');
  await page.locator('.mail-row').first().click();
  await page.waitForSelector('.drawer');
  await sleep(1100);
  await shot('12-sent-drawer');
  // check rendered preview contains footer text
  const frame = page.frameLocator('.drawer-preview iframe');
  const frameText = await frame.locator('body').innerText();
  log('sent preview has footer:', frameText.includes('נשלח באמצעות') && frameText.includes('ללא קבלת מיילים'));
  await page.click('[data-action="close-sent"]');
  await sleep(500);

  await page.click('.nav-item[data-view="drafts"]');
  await sleep(500);
  await shot('13-drafts');

  // ---------- Settings: account + vacation card ----------
  await page.click('#accountChip');
  await sleep(500);
  await page.click('[data-action="settings-tab"][data-tab="account"]');
  await sleep(500);
  await shot('14-settings-account');
  await page.locator('.vacation-card').scrollIntoViewIfNeeded();
  await sleep(500);
  await shot('15-settings-vacation');
  log('vacation card text:', (await page.locator('.vacation-card').innerText()).slice(0, 80).replace(/\n/g, ' | '));
  await page.locator('.vacation-card [data-action="copy-vacation-text"]').click();
  await sleep(500);
  log('copy vacation toast:', await page.locator('.toast').last().innerText().catch(() => 'no toast'));

  // ---------- Settings: appearance, data, about ----------
  await page.click('[data-action="settings-tab"][data-tab="appearance"]');
  await sleep(500);
  await shot('16-settings-appearance');
  await page.click('[data-action="settings-tab"][data-tab="data"]');
  await sleep(500);
  await shot('17-settings-data');
  log('portable strip visible (normal mode expected false):', await page.locator('.portable-strip').count());
  const dataDirText = await page.locator('.settings-card .code-line code').first().innerText();
  log('data dir:', dataDirText);
  await page.click('[data-action="settings-tab"][data-tab="about"]');
  await sleep(500);
  await page.locator('.settings-panel').evaluate((el) => el.closest('.content').scrollTo(0, 0));
  await sleep(250);
  await shot('18-settings-about');

  // ---------- Dark theme ----------
  await page.click('.nav-item[data-view="home"]');
  await sleep(350);
  await page.click('#themeToggle');
  await sleep(600);
  await page.locator('#content').evaluate((el) => el.scrollTo(0, 0));
  await sleep(450);
  await shot('19-home-dark');
  await page.click('.compose-btn');
  await page.waitForSelector('.compose-dialog');
  await fillCompose({
    to: 'michal.avraham@example.com',
    subject: 'רעיונות לקמפיין סתיו',
    body: '<p>שלום מיכל,</p><p>כמה רעיונות ראשוניים לקמפיין הסתיו. נשמח לשמוע מה דעתך לפני שנבחר כיוון.</p><ul><li>סדרת סרטונים קצרים</li><li>שיתוף פעולה עם יוצרי תוכן</li></ul><p>דנה</p>'
  });
  await sleep(500);
  await shot('20-compose-dark');
  await page.click('[data-action="compose-discard"]');
  await sleep(500);
  if (await page.locator('.modal-layer.top-layer').count()) {
    const btn = page.locator('.modal-layer.top-layer .btn-danger').last();
    if (await btn.count()) await btn.click();
  }
  await sleep(700);
  // back to light for the remaining screenshots
  await page.click('#themeToggle');
  await sleep(500);
  log('DONE seed flow');

  console.log('STATE_DIR=' + TMP);
  await Promise.race([browser.close().catch(() => {}), sleep(2500)]);
  process.exit(0);
}

main().catch((e) => { console.error('E2E FAILED:', e); process.exit(1); });
