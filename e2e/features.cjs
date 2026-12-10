const { chromium, startServer, URL, step, log, failed, importFile } = require('./helpers.cjs');
const fs = require('fs');
const shots = process.env.SHOTS || '/tmp/claude-0/s/118293352281/scratchpad/shots';

(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.name + ' ' + e.message));
  await page.goto(URL);

  log('OCR');
  await step('scanned PDF is detected and OCR runs locally', async () => {
    await importFile(page, 'scanned.pdf');
    await page.locator('[data-testid=doc-card]').first().waitFor({ timeout: 20000 });
    await page.getByText(/looks scanned/).waitFor();
    await page.screenshot({ path: `${shots}/m1-home.png` });
    await page.locator('[data-testid=doc-card] a').first().click();
    await page.getByText('No selectable text found').waitFor({ timeout: 10000 }).catch(() => {});
    // scanned docs open in original mode by default; switch to clean to see the empty state
    await page.getByRole('radio', { name: /Clean/ }).click();
    await page.getByText('No selectable text found').waitFor();
    await page.getByRole('button', { name: 'Run OCR' }).click();
    await page.getByRole('button', { name: /Start OCR/ }).click();
    await page.getByRole('progressbar', { name: 'OCR progress' }).waitFor({ timeout: 20000 });
    await page.locator('.reader-block').first().waitFor({ timeout: 120000 });
    const txt = (await page.locator('.reader-block').evaluateAll((e) => e.map((x) => x.textContent))).join(' ').toLowerCase();
    if (!/quick brown fox/.test(txt)) throw new Error('OCR text wrong: ' + txt.slice(0, 200));
    await page.screenshot({ path: `${shots}/m2-ocr-result.png` });
  });

  log('Offline');
  await step('app works offline after first load (service worker)', async () => {
    await page.goto(URL + '#/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    await page.locator('[data-testid=doc-card]').first().waitFor();
    await page.locator('[data-testid=doc-card] a').first().click();
    await page.locator('.reader-block').first().waitFor();
    await page.screenshot({ path: `${shots}/m3-offline-reader.png` });
    await ctx.setOffline(false);
  });

  log('Mobile layout');
  await step('mobile screenshots (home with doc, settings, reader menus)', async () => {
    await page.goto(URL + '#/');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${shots}/m4-home.png` });
    await page.goto(URL + '#/settings');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/m5-settings.png` });
  });

  log('Large document');
  await step('150-page PDF imports and opens quickly', async () => {
    await page.goto(URL + '#/library');
    const t = Date.now();
    await importFile(page, 'large.pdf');
    await page.locator('[data-testid=doc-card]').nth(1).waitFor({ timeout: 90000 });
    log('      import time ms:', Date.now() - t);
    await page.locator('[data-testid=doc-card] a').first().click();
    await page.locator('.reader-block').first().waitFor();
    const n = await page.locator('.reader-block').count();
    if (n < 400) throw new Error('too few blocks ' + n);
    await page.getByRole('radio', { name: /PDF/ }).click();
    await page.locator('.pdf-page canvas').first().waitFor();
    const mounted = await page.locator('.pdf-page').count();
    if (mounted > 8) throw new Error('virtualisation failed: ' + mounted + ' pages mounted');
  });

  log(errors.length ? 'Errors:\n  ' + errors.join('\n  ') : 'No page errors');
  await browser.close(); server.kill();
  process.exit(failed() || errors.length ? 1 : 0);
})();
