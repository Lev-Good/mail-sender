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
  const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png'), timeout: 20000 }); console.log('shot', name); };
  const clearToasts = async () => { await page.evaluate(() => document.querySelectorAll('#toastRoot .toast').forEach((t) => t.remove())); };
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark') { await page.click('#themeToggle'); await sleep(700); }

  // Vacation card
  await page.click('#accountChip'); await sleep(500);
  await page.click('[data-action="settings-tab"][data-tab="account"]'); await sleep(500);
  const pos = await page.evaluate(() => {
    const c = document.querySelector('#content'); const card = document.querySelector('.vacation-card');
    if (!c || !card) return null;
    const top = card.getBoundingClientRect().top - c.getBoundingClientRect().top + c.scrollTop - 14;
    c.scrollTop = top;
    return { scrollTop: c.scrollTop, top, scrollHeight: c.scrollHeight };
  });
  console.log('vacation scroll:', JSON.stringify(pos));
  await clearToasts(); await sleep(600);
  await shot('promo-settings-vacation');

  // Compose (light) with a short intro so nothing is clipped under the signature
  await page.click('.nav-item[data-view="home"]'); await sleep(500);
  await page.click('.compose-btn'); await page.waitForSelector('.compose-dialog'); await sleep(400);
  await page.fill('.chips-input[data-field="to"] input', 'yossi.levi@example.com'); await page.keyboard.press('Enter');
  await page.fill('#composeSubject', 'הצעת מחיר – פרויקט מיתוג 2026');
  await page.evaluate(() => {
    const b = document.querySelector('#composeBody');
    b.innerHTML = '<h2 style="color:#0a4a9a">הצעת מחיר – פרויקט מיתוג 2026</h2><p>שלום יוסי,</p><p>תודה על השיחה. מצורפת הצעת המחיר המלאה:</p>';
    b.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await page.click('[data-action="compose-labels"]'); await page.waitForSelector('.modal-layer[data-layer="compose-labels"]');
  for (const ln of ['הצעות מחיר', 'לקוחות']) await page.locator('#composeLabelChecks label.label-check', { hasText: ln }).click();
  await page.click('[data-action="apply-compose-labels"]'); await sleep(500);
  await page.click('#composeBody'); await page.keyboard.press('Control+End'); await sleep(200);
  await page.setInputFiles('#inlineImageInput', path.join(FILES, 'banner.png'));
  await page.waitForSelector('.attachment-chip.inline-chip'); await sleep(600);
  await page.setInputFiles('#attachInput', [path.join(FILES, 'הצעת-מחיר-2026.pdf'), path.join(FILES, 'נספח-פרויקט.xlsx')]);
  await page.waitForFunction(() => document.querySelectorAll('.attachment-chip:not(.inline-chip)').length >= 2, null, { timeout: 8000, polling: 120 });
  await sleep(500);
  await page.evaluate(() => { const s = document.querySelector('.compose-editor-wrap .editor-scroll'); if (s) s.scrollTop = 0; });
  await clearToasts();
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await sleep(500);
  await shot('promo-compose-light');
  await page.click('[data-action="compose-discard"]'); await page.waitForSelector('.modal-layer[data-layer="confirm"]', { timeout: 6000 });
  await page.click('.modal-layer[data-layer="confirm"] [data-cf="ok"]');
  await page.waitForFunction(() => !document.querySelector('.modal-layer[data-layer="compose"]'), null, { timeout: 8000, polling: 120 });
  await sleep(600); await clearToasts();

  // Sent preview scrolled fully to the footer
  await page.click('.nav-item[data-view="sent"]'); await sleep(600); await clearToasts();
  await page.locator('.mail-row', { hasText: 'הצעת מחיר – פרויקט מיתוג 2026' }).first().click();
  await page.waitForSelector('.drawer'); await sleep(1600);
  const frames = page.frames().filter((f) => f !== page.mainFrame());
  let previewFrame = null;
  for (const f of frames) {
    try { const txt = await f.locator('body').innerText({ timeout: 800 }); if (txt.includes('הצעת מחיר') && txt.includes('פרויקט מיתוג')) { previewFrame = f; break; } } catch (_) {}
  }
  if (previewFrame) {
    await previewFrame.evaluate(() => window.scrollTo(0, 999999));
    await sleep(500);
    await page.evaluate(() => { const b = document.querySelector('.drawer-body'); if (b) b.scrollTop = b.scrollHeight; });
    await sleep(600);
    await shot('promo-sent-preview-footer');
  } else console.log('preview frame not found');
  await page.click('[data-action="close-sent"]'); await sleep(400);
  console.log('EXTRA DONE');
  await Promise.race([browser.close().catch(() => {}), sleep(2500)]);
  process.exit(0);
}
main().catch((e) => { console.error('EXTRA FAILED:', e); process.exit(1); });
