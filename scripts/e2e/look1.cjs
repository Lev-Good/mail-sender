const { attach } = require('./cdp.cjs');

(async () => {
  const { browser, page } = await attach();
  const shots = process.env.SHOTS_DIR || 'C:/Users/משתמש/AppData/Local/Temp/ms-e2e/shots';
  console.log('url', page.url(), 'viewport', await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]));
  console.log('onboarding layers', await page.locator('#onboardingLayer').count());
  await page.screenshot({ path: shots + '/onboarding.png' });
  await page.click('[data-action="ob-skip"]').catch((e) => console.log('skip fail', e.message));
  await page.waitForTimeout(800);
  await page.screenshot({ path: shots + '/home-empty.png' });
  console.log('boot error:', await page.evaluate(() => document.querySelector('.boot-error')?.innerText || null));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
