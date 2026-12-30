const fs = require('fs');
const path = require('path');
const os = require('os');
const { attach } = require('./cdp.cjs');
const TMP = path.join(os.tmpdir(), 'ms-e2e');
const SHOTS = path.join(TMP, 'shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { browser, page } = await attach();
  const clearToasts = async () => { await page.evaluate(() => document.querySelectorAll('#toastRoot .toast').forEach((t) => t.remove())); };
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));

  if ((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark') { await page.click('#themeToggle'); await sleep(700); }
  await clearToasts();

  // Portable indicator in Settings -> Data
  await page.click('#accountChip'); await sleep(500);
  await page.click('[data-action="settings-tab"][data-tab="data"]'); await sleep(600);
  const stripCount = await page.locator('.portable-strip').count();
  const stripText = stripCount ? (await page.locator('.portable-strip').innerText()).replace(/\n/g, ' | ') : '';
  const dataDir = await page.locator('.settings-card .code-line code').first().innerText();
  console.log('portable strip count:', stripCount);
  console.log('portable strip:', stripText.slice(0, 120));
  console.log('data dir shown:', dataDir);
  await clearToasts();
  await page.evaluate(() => { const c = document.querySelector('#content'); if (c) c.scrollTop = 0; });
  await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, 'promo-portable-data.png'), timeout: 20000 });
  console.log('shot promo-portable-data');

  // About row should also say portable
  await page.click('[data-action="settings-tab"][data-tab="about"]'); await sleep(600);
  const aboutText = await page.locator('.settings-panel').innerText();
  console.log('about says portable:', aboutText.includes('נייד — כל הנתונים נשמרים בתיקיית Data'));

  // Send one email in portable mode
  await page.click('.nav-item[data-view="home"]'); await sleep(500); await clearToasts();
  await page.click('.compose-btn'); await page.waitForSelector('.compose-dialog'); await sleep(400);
  await page.fill('.chips-input[data-field="to"] input', 'rotem.barak@example.com'); await page.keyboard.press('Enter');
  await page.fill('#composeSubject', 'בדיקת מצב נייד – שמירה בתיקיית Data');
  await page.evaluate(() => {
    const b = document.querySelector('#composeBody');
    b.innerHTML = '<p>שלום רותם,</p><p>זוהי הודעת בדיקה שנשלחה מהגרסה הניידת. כל הנתונים נשמרים בתיקיית Data שליד קובץ התוכנה.</p><p>דנה</p>';
    b.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await sleep(700);
  await page.click('.send-btn');
  await page.waitForFunction(() => !document.querySelector('.modal-layer[data-layer="compose"]'), null, { timeout: 20000, polling: 150 });
  await sleep(900);
  console.log('sent in portable mode; toast:', await page.locator('.toast').last().innerText().catch(() => 'none'));
  await Promise.race([browser.close().catch(() => {}), sleep(2000)]);
  process.exit(0);
})().catch((e) => { console.error('PORTABLE TEST FAILED:', e); process.exit(1); });
