/* Promotional screenshots from the seeded test data. Run while the app is running against data6. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { attach } = require('./cdp.cjs');

const TMP = path.join(os.tmpdir(), 'ms-e2e');
const SHOTS = path.join(TMP, 'shots');
const FILES = path.join(TMP, 'files');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { browser, page } = await attach();
  const shot = async (name) => { console.log('  shot ->', name); try { await page.screenshot({ path: path.join(SHOTS, name + '.png'), timeout: 20000 }); } catch (e) { console.log('  SHOT FAILED:', name, String(e.message).split(String.fromCharCode(10))[0]); throw e; } };
  const clearToasts = async () => { await page.evaluate(() => document.querySelectorAll('#toastRoot .toast').forEach((t) => t.remove())); };
  const top = async () => { await page.evaluate(() => { const c = document.querySelector('#content'); if (c) c.scrollTop = 0; }); };
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));

  console.log('layers at start:', await page.locator('.modal-layer, .drawer-layer').count(), 'theme:', await page.evaluate(() => document.documentElement.dataset.theme));

  // Light theme + home
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark') {
    await page.click('#themeToggle'); await sleep(700);
  }
  await page.click('.nav-item[data-view="home"]');
  await sleep(600); await clearToasts(); await top(); await sleep(600);
  await shot('promo-home-light');

  // Sent drawer (rich email) + scrolled footer
  await page.click('.nav-item[data-view="sent"]');
  await sleep(600); await clearToasts();
  await shot('promo-sent-list');
  await page.locator('.mail-row', { hasText: 'הצעת מחיר – פרויקט מיתוג 2026' }).first().click();
  await page.waitForSelector('.drawer');
  await sleep(1600);
  await shot('promo-sent-preview');
  const frames = page.frames().filter((f) => f !== page.mainFrame());
  let previewFrame = null;
  for (const f of frames) {
    try {
      const txt = await f.locator('body').innerText({ timeout: 800 });
      if (txt.includes('הצעת מחיר') && txt.includes('פרויקט מיתוג')) { previewFrame = f; break; }
    } catch (_) { /* not the preview */ }
  }
  if (previewFrame) {
    await previewFrame.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await sleep(600);
    await shot('promo-sent-preview-footer');
    console.log('footer visible in preview frame:', (await previewFrame.locator('body').innerText()).includes('נשלח באמצעות'));
  } else console.log('preview frame not found');
  await page.click('[data-action="close-sent"]');
  await sleep(500);

  // Compose (light)
  await page.click('.nav-item[data-view="home"]');
  await sleep(400);
  await page.click('.compose-btn');
  await page.waitForSelector('.compose-dialog');
  await sleep(400);
  await page.fill('.chips-input[data-field="to"] input', 'yossi.levi@example.com');
  await page.keyboard.press('Enter');
  await page.fill('#composeSubject', 'הצעת מחיר – פרויקט מיתוג 2026');
  await page.evaluate(() => {
    const b = document.querySelector('#composeBody');
    b.innerHTML = '<h2 style="color:#0a4a9a">הצעת מחיר – פרויקט מיתוג 2026</h2><p>שלום יוסי,</p><p>תודה על השיחה הנעימה. מצורפת הצעת המחיר המלאה לפרויקט המיתוג, ולהלן עיקרי הדברים:</p><ul><li><strong>אפיון ומיתוג</strong> — לוגו, פלטת צבעים וטיפוגרפיה</li><li><strong>חומרי שיווק</strong> — כרטיסי ביקור, מצגת וחתימת מייל</li><li><strong>ליווי השקה</strong> — 30 ימי תמיכה לאחר המסירה</li></ul><blockquote>ההצעה בתוקף ל-30 יום. אפשר להתחיל בעבודה תוך שבוע מחתימת ההזמנה.</blockquote><p>אשמח לענות על כל שאלה,<br>דנה</p>';
    b.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await page.click('[data-action="compose-labels"]');
  await page.waitForSelector('.modal-layer[data-layer="compose-labels"]');
  for (const ln of ['הצעות מחיר', 'לקוחות']) await page.locator('#composeLabelChecks label.label-check', { hasText: ln }).click();
  await page.click('[data-action="apply-compose-labels"]');
  await sleep(500);
  await page.click('#composeBody');
  await page.keyboard.press('Control+End');
  await sleep(200);
  await page.setInputFiles('#inlineImageInput', path.join(FILES, 'banner.png'));
  await page.waitForSelector('.attachment-chip.inline-chip');
  await sleep(600);
  await page.setInputFiles('#attachInput', [path.join(FILES, 'הצעת-מחיר-2026.pdf'), path.join(FILES, 'נספח-פרויקט.xlsx')]);
  await page.waitForFunction(() => document.querySelectorAll('.attachment-chip:not(.inline-chip)').length >= 2, null, { timeout: 8000, polling: 120 });
  await sleep(500);
  await page.evaluate(() => { const s = document.querySelector('.compose-editor-wrap .editor-scroll'); if (s) s.scrollTop = 0; });
  await clearToasts();
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await sleep(500);
  await shot('promo-compose-light');
  await page.click('[data-action="compose-discard"]');
  await page.waitForSelector('.modal-layer[data-layer="confirm"]', { timeout: 6000 });
  await page.click('.modal-layer[data-layer="confirm"] [data-cf="ok"]');
  await page.waitForFunction(() => !document.querySelector('.modal-layer[data-layer="compose"]'), null, { timeout: 8000, polling: 120 });
  await sleep(600);
  await clearToasts();

  // Settings: account, vacation, appearance
  await page.click('#accountChip');
  await sleep(500);
  await page.click('[data-action="settings-tab"][data-tab="account"]');
  await sleep(500); await clearToasts(); await top(); await sleep(500);
  await shot('promo-settings-account');
  await page.evaluate(() => { const c = document.querySelector('.vacation-card'); c.scrollIntoView({ block: 'start' }); });
  await page.evaluate(() => { const c = document.querySelector('#content'); c.scrollTop -= 14; });
  await clearToasts(); await sleep(500);
  await shot('promo-settings-vacation');
  await page.click('[data-action="settings-tab"][data-tab="appearance"]');
  await sleep(500); await clearToasts(); await top(); await sleep(500);
  await shot('promo-settings-appearance');

  // Dark theme: home + compose
  await page.click('.nav-item[data-view="home"]');
  await sleep(400);
  await page.click('#themeToggle');
  await sleep(800); await clearToasts(); await top(); await sleep(600);
  await shot('promo-home-dark');
  await page.click('.compose-btn');
  await page.waitForSelector('.compose-dialog');
  await sleep(400);
  await page.fill('.chips-input[data-field="to"] input', 'michal.avraham@example.com');
  await page.keyboard.press('Enter');
  await page.fill('#composeSubject', 'רעיונות לקמפיין סתיו');
  await page.evaluate(() => {
    const b = document.querySelector('#composeBody');
    b.innerHTML = '<p>שלום מיכל,</p><p>כמה רעיונות ראשוניים לקמפיין הסתיו. נשמח לשמוע מה דעתך לפני שנבחר כיוון:</p><ul><li>סדרת סרטונים קצרים ברשתות</li><li>שיתוף פעולה עם יוצרי תוכן</li><li>מבצע השקה לרשימת התפוצה</li></ul><p>אשמח לשיחה קצרה בהמשך השבוע.</p><p>דנה</p>';
    b.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await sleep(500);
  await page.evaluate(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); const s = document.querySelector('.compose-editor-wrap .editor-scroll'); if (s) s.scrollTop = 20; });
  await clearToasts(); await sleep(500);
  await shot('promo-compose-dark');
  await page.click('[data-action="compose-discard"]');
  await page.waitForSelector('.modal-layer[data-layer="confirm"]', { timeout: 6000 });
  await page.click('.modal-layer[data-layer="confirm"] [data-cf="ok"]');
  await page.waitForFunction(() => !document.querySelector('.modal-layer[data-layer="compose"]'), null, { timeout: 8000, polling: 120 });
  await sleep(500);
  await clearToasts();
  await page.click('#themeToggle');
  await sleep(600);
  console.log('PROMO DONE');
  await Promise.race([browser.close().catch(() => {}), sleep(2500)]);
  process.exit(0);
}

main().catch((e) => { console.error('PROMO FAILED:', e); process.exit(1); });
