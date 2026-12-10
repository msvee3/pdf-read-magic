const { chromium, startServer, URL, importFile } = require('./helpers.cjs');
(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.on('console', m => console.log('console', m.text()));
  await page.goto(URL);
  await importFile(page, 'sample.pdf');
  await page.locator('[data-testid=doc-card]').first().waitFor();
  await page.locator('[data-testid=doc-card] a').first().click();
  await page.locator('.reader-block').first().waitFor();
  await page.getByLabel('Contents, bookmarks and notes').click();
  await page.locator('[role=dialog]').getByText('Chapter 4: Beginnings of part 4').click();
  await page.waitForTimeout(1000);
  console.log(await page.evaluate(() => {
    const sc = document.querySelector('[data-testid=reader] main > div');
    const r = sc.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width/2, r.top + 70);
    return JSON.stringify({ st: sc.scrollTop, hit: el && el.outerHTML.slice(0,120), footer: document.querySelector('footer').innerText.slice(0,40) });
  }));
  await browser.close(); server.kill();
})();
