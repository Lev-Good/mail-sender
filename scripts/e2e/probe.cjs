const { attach } = require('./cdp.cjs');
const path = require('path'); const os = require('os');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { browser, page } = await attach();
  console.log('visibility:', await page.evaluate(() => document.visibilityState), 'hasFocus:', await page.evaluate(() => document.hasFocus()));
  try { await page.bringToFront(); console.log('bringToFront ok'); } catch (e) { console.log('bringToFront fail', e.message.split('\n')[0]); }
  await sleep(800);
  console.log('visibility after:', await page.evaluate(() => document.visibilityState));
  const cdp = await page.context().newCDPSession(page);
  const t0 = Date.now();
  try {
    const r = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
      sleep(10000).then(() => ({ timeout: true }))
    ]);
    console.log('raw screenshot:', r.timeout ? 'TIMEOUT' : ('ok bytes-base64=' + r.data.length), Date.now() - t0);
    if (!r.timeout) require('fs').writeFileSync(path.join(os.tmpdir(), 'ms-e2e', 'shots', 'probe.png'), Buffer.from(r.data, 'base64'));
  } catch (e) { console.log('raw screenshot error:', e.message.split('\n')[0]); }
  await Promise.race([browser.close().catch(() => {}), sleep(2000)]);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
