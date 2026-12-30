const path = require('path'); const os = require('os');
const { attach } = require('./cdp.cjs');
const TMP = path.join(os.tmpdir(), 'ms-e2e'); const SHOTS = path.join(TMP, 'shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { browser, page } = await attach();
  const clearToasts = async () => { await page.evaluate(() => document.querySelectorAll('#toastRoot .toast').forEach((t) => t.remove())); };
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark') { await page.click('#themeToggle'); await sleep(700); }
  for (const [view, name] of [['contacts', 'promo-contacts'], ['labels', 'promo-labels'], ['templates', 'promo-templates'], ['scheduled', 'promo-scheduled'], ['sent', 'promo-sent-list'], ['drafts', 'promo-drafts']]) {
    await page.click(`.nav-item[data-view="${view}"]`); await sleep(700);
    await clearToasts();
    await page.evaluate(() => { const c = document.querySelector('#content'); if (c) c.scrollTop = 0; });
    await sleep(600);
    await page.screenshot({ path: path.join(SHOTS, name + '.png'), timeout: 20000 });
    console.log('shot', name);
  }
  await page.click('.nav-item[data-view="home"]'); await sleep(500); await clearToasts();
  await Promise.race([browser.close().catch(() => {}), sleep(2000)]);
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e); process.exit(1); });
