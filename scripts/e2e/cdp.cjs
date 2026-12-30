const { chromium } = require('playwright');

async function attach() {
  const browser = await chromium.connectOverCDP('http://localhost:9334');
  let page = null;
  for (let i = 0; i < 60; i++) {
    for (const ctx of browser.contexts()) {
      for (const p of ctx.pages()) {
        if (p.url().includes('app.local')) page = p;
      }
    }
    if (page) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error('app page not found over CDP');
  await page.waitForSelector('#bootScreen.done', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(900);
  return { browser, page };
}

module.exports = { attach };
