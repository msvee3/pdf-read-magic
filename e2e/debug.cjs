const { chromium, startServer, URL, importFile } = require('./helpers.cjs');
(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto(URL);
  await importFile(page, process.argv[2] || 'sample.pdf');
  await page.locator('[data-testid=doc-card]').first().waitFor({ timeout: 20000 });
  await page.locator('[data-testid=doc-card] a').first().click();
  await page.locator('.reader-block').first().waitFor();
  const rows = await page.locator('.reader-block').evaluateAll((els) => els.map((e) => e.className.replace('reader-block ', '') + ' | p' + e.dataset.page + ' | ' + e.textContent.slice(0, 70).replace(/\n/g, ' ')));
  console.log(rows.join('\n'));
  await browser.close(); server.kill();
})();
