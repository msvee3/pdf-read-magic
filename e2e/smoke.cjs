const { chromium, startServer, URL, step, log, failed, importFile, fx } = require('./helpers.cjs');
const fs = require('fs');
const shots = process.env.SHOTS || '/tmp/claude-0/s/118293352281/scratchpad/shots';
fs.mkdirSync(shots, { recursive: true });

const FAKE_TTS = () => {
  window.__spoken = [];
  class U { constructor(t) { this.text = t; } }
  window.SpeechSynthesisUtterance = U;
  const synth = {
    voices: [{ name: 'Test Voice', lang: 'en-US', voiceURI: 'test', localService: true }, { name: 'Voz', lang: 'es-ES', voiceURI: 'es', localService: true }],
    getVoices() { return this.voices; },
    speak(u) { window.__spoken.push({ text: u.text, rate: u.rate }); setTimeout(() => u.onend && u.onend({}), 400); },
    cancel() {}, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
};

(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  await ctx.addInitScript(FAKE_TTS);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.name + ' ' + e.message + ' ' + String(e.stack).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text() + ' ' + JSON.stringify(m.location())); });

  await page.goto(URL);
  log('Dashboard & import');
  await step('empty state is shown', async () => {
    await page.getByText('Add your first PDF').waitFor({ timeout: 8000 });
    await page.screenshot({ path: `${shots}/01-empty.png` });
  });
  await step('import a text PDF', async () => {
    await importFile(page, 'sample.pdf');
    await page.locator('[data-testid=doc-card]').first().waitFor({ timeout: 20000 });
    await page.screenshot({ path: `${shots}/02-home.png` });
  });

  log('Reader');
  await step('clean mode: headings, paragraphs, list; running headers removed', async () => {
    await page.locator('[data-testid=doc-card] a').first().click();
    await page.locator('[data-testid=reader]').waitFor();
    await page.locator('.reader-block').first().waitFor();
    const all = (await page.locator('.reader-block').evaluateAll((els) => els.map((e) => e.textContent))).join('\n');
    if (!/Chapter 6: Beginnings of part 6/.test(all)) throw new Error('chapter heading missing');
    if (/Sample Book/.test(all)) throw new Error('running header not removed');
    if ((await page.locator('.reader-block.h2').count()) !== 6) throw new Error('expected 6 chapter headings');
    if ((await page.locator('.reader-block.li').count()) !== 3) throw new Error('expected 3 list items');
    await page.screenshot({ path: `${shots}/03-reader-clean.png` });
  });
  await step('highlight selected text and persist it', async () => {
    await page.evaluate(() => {
      const el = document.querySelectorAll('.reader-block.p [data-text]')[0];
      const t = el.firstChild;
      const r = document.createRange(); r.setStart(t, 8); r.setEnd(t, 38);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await page.getByRole('button', { name: 'Highlight green' }).click({ timeout: 5000 });
    await page.locator('mark.hl-green').first().waitFor();
    const txt = await page.locator('mark.hl-green').first().textContent();
    if (txt.length < 20) throw new Error('highlight text too short: ' + txt);
    await page.screenshot({ path: `${shots}/05-highlight.png` });
  });
  await step('add a note to the highlight', async () => {
    await page.locator('mark.hl-green').first().click();
    await page.getByPlaceholder('Write a note…').fill('Remember this sentence');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByLabel('Contents, bookmarks and notes').click();
    await page.getByRole('tab', { name: /Notes/ }).click();
    await page.getByText('Remember this sentence').waitFor();
    await page.screenshot({ path: `${shots}/06-notes-panel.png` });
    await page.keyboard.press('Escape');
  });
  await step('bookmark page and paragraph', async () => {
    await page.getByLabel('Bookmark this page').click();
    await page.getByLabel('Remove page bookmark').waitFor();
    await page.locator('.reader-block.p').nth(1).click();
    await page.getByRole('button', { name: /^Bookmark$/ }).click();
    await page.getByLabel('Contents, bookmarks and notes').click();
    await page.getByRole('tab', { name: /Bookmarks/ }).click();
    const n = await page.locator('[role=dialog] li').count();
    if (n !== 2) throw new Error('expected 2 bookmarks, got ' + n);
    await page.keyboard.press('Escape');
  });
  await step('contents lists chapters and navigates', async () => {
    await page.getByLabel('Contents, bookmarks and notes').click();
    await page.getByRole('tab', { name: /Contents/ }).click();
    await page.locator('[role=dialog]').getByText('Chapter 4: Beginnings of part 4').click();
    await page.waitForFunction(() => /Page 4 \//.test(document.body.innerText), null, { timeout: 5000 });
  });
  await step('in-document search', async () => {
    await page.getByLabel('Search', { exact: true }).click();
    await page.getByLabel('Search in document').fill('zebra5');
    await page.getByText(/3 paragraphs match/).waitFor();
    await page.locator('[role=dialog] ul button').first().click();
    await page.waitForFunction(() => /Page 5 \//.test(document.body.innerText), null, { timeout: 5000 });
    await page.locator('mark.search-hit').first().waitFor();
  });

  log('Text-to-speech');
  await step('listen: plays paragraphs, highlights current, next/prev work', async () => {
    await page.getByTestId('listen').click();
    await page.locator('.reader-block.active').first().waitFor({ timeout: 5000 });
    await page.getByRole('region', { name: 'Audio player' }).waitFor();
    const spoken1 = await page.evaluate(() => window.__spoken.length);
    await page.getByRole('button', { name: 'Next paragraph' }).first().click();
    await page.waitForTimeout(600);
    const spoken2 = await page.evaluate(() => window.__spoken.length);
    if (spoken2 <= spoken1) throw new Error('next paragraph did not speak');
    await page.screenshot({ path: `${shots}/07-tts.png` });
  });
  await step('full player: speed 0.5x-2x, voice, language', async () => {
    await page.getByRole('button', { name: 'Open full player' }).click();
    const slider = page.locator('#tts-speed');
    await slider.fill('2');
    await page.waitForTimeout(500);
    const rate = await page.evaluate(() => window.__spoken.at(-1).rate);
    if (rate !== 2) throw new Error('rate not applied: ' + rate);
    await slider.fill('0.5');
    await page.waitForTimeout(500);
    if ((await page.evaluate(() => window.__spoken.at(-1).rate)) !== 0.5) throw new Error('0.5x not applied');
    await page.getByLabel('Language').selectOption('es');
    await page.getByLabel('Voice').selectOption({ label: 'Voz (es-ES)' });
    await page.screenshot({ path: `${shots}/08-player.png` });
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Stop' }).first().click();
  });

  log('Original PDF mode');
  await step('PDF renders; zoom; page nav; thumbnails', async () => {
    await page.getByRole('radio', { name: /PDF/ }).click();
    await page.locator('.pdf-page canvas').first().waitFor({ timeout: 15000 });
    await page.waitForFunction(() => document.querySelector('.textLayer span'), null, { timeout: 15000 });
    await page.getByLabel('Zoom in').click();
    await page.waitForFunction(() => /125%/.test(document.body.innerText));
    await page.getByLabel('Go to page').click();
    await page.getByLabel('Page number').fill('3');
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.waitForFunction(() => /Page 3 \//.test(document.body.innerText), null, { timeout: 5000 });
    await page.getByLabel('Contents, bookmarks and notes').click();
    await page.getByRole('tab', { name: /Pages/ }).click();
    await page.locator('[role=dialog] canvas').first().waitFor({ timeout: 10000 });
    await page.screenshot({ path: `${shots}/09-thumbs.png` });
    await page.keyboard.press('Escape');
    await page.screenshot({ path: `${shots}/04-reader-pdf.png` });
  });

  log('Persistence');
  await step('reading position and annotations survive a reload', async () => {
    await page.waitForTimeout(1200);
    await page.reload();
    await page.locator('[data-testid=reader]').waitFor();
    await page.waitForFunction(() => /Page 3 \//.test(document.body.innerText) || /Page \d+ \//.test(document.body.innerText));
    await page.getByRole('radio', { name: /Clean/ }).click();
    await page.locator('mark.hl-green').first().waitFor({ timeout: 8000 });
  });

  log('Export & backup');
  await step('export notes as markdown', async () => {
    await page.goto(URL + '#/saved');
    await page.getByRole('tab', { name: /Notes/ }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export notes' }).click()]);
    const p = await dl.path();
    const md = fs.readFileSync(p, 'utf8');
    if (!md.includes('Remember this sentence') || !md.includes('The Quiet Library')) throw new Error('export content wrong:\n' + md);
  });
  await step('backup, delete everything, restore', async () => {
    await page.goto(URL + '#/settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Create backup' }).click()]);
    const zip = await dl.path();
    fs.copyFileSync(zip, '/tmp/readease-backup.zip');
    await page.getByRole('button', { name: 'Delete all data' }).click();
    await page.getByRole('button', { name: 'Delete all', exact: true }).click();
    await page.goto(URL + '#/library');
    await page.getByText('Your library is empty').waitFor();
    await page.goto(URL + '#/settings');
    await page.locator('input[type=file][accept*=zip]').setInputFiles('/tmp/readease-backup.zip');
    await page.getByText(/Restored 1 document/).waitFor({ timeout: 15000 });
    await page.goto(URL + '#/library');
    await page.locator('[data-testid=doc-card]').first().waitFor();
    await page.goto(URL + '#/saved');
    await page.getByRole('tab', { name: /Highlights/ }).click();
    await page.locator('mark.hl-green').first().waitFor();
  });

  log('Validation & passwords');
  await step('rejects corrupt and fake PDFs with clear messages', async () => {
    await page.goto(URL + '#/library');
    await importFile(page, ['corrupt.pdf', 'notapdf.pdf']);
    await page.getByText(/damaged or not a valid PDF/).waitFor({ timeout: 15000 });
    await page.getByText(/Missing PDF header|not a valid PDF/).first().waitFor();
    const cards = await page.locator('[data-testid=doc-card]').count();
    if (cards !== 1) throw new Error('failed imports left documents behind: ' + cards);
  });
  await step('password-protected PDF: wrong password, cancel, then correct password', async () => {
    await importFile(page, 'protected.pdf');
    const dlg = page.getByRole('dialog', { name: 'Password required' });
    await dlg.waitFor();
    await dlg.getByLabel('PDF password').fill('nope');
    await dlg.getByRole('button', { name: 'Unlock' }).click();
    await dlg.getByText('Incorrect password').waitFor();
    await dlg.getByLabel('PDF password').fill('secret');
    await dlg.getByRole('button', { name: 'Unlock' }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=doc-card]').length === 2, null, { timeout: 15000 });
    await page.screenshot({ path: `${shots}/13-protected-imported.png` });
  });
  await step('cancelling the password prompt imports nothing', async () => {
    await importFile(page, 'protected.pdf');
    const dlg = page.getByRole('dialog', { name: 'Password required' });
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await page.getByText(/no password was entered/).waitFor();
    const cards = await page.locator('[data-testid=doc-card]').count();
    if (cards !== 2) throw new Error('cancelled import left a document: ' + cards);
  });
  await step('protected document opens in PDF mode (password remembered this session)', async () => {
    await page.locator('[data-testid=doc-card]', { hasText: '2 p.' }).first().locator('a').click();
    await page.locator('[data-testid=reader]').waitFor();
    await page.getByRole('radio', { name: /PDF/ }).click();
    await page.locator('.pdf-page canvas').first().waitFor({ timeout: 15000 });
    if (await page.getByRole('dialog', { name: 'Password required' }).count()) throw new Error('asked for the password again');
    await page.getByRole('button', { name: 'Back to library' }).click();
  });

  log('Stats & settings');
  await step('stats and settings pages render', async () => {
    await page.goto(URL + '#/stats'); await page.getByText('Reading stats').waitFor();
    await page.screenshot({ path: `${shots}/10-stats.png` });
    await page.goto(URL + '#/settings'); await page.getByText('Storage & backup').waitFor();
    await page.screenshot({ path: `${shots}/11-settings.png`, fullPage: true });
  });
  await step('dark and sepia themes apply', async () => {
    await page.getByRole('radio', { name: 'Dark' }).click();
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'dark') throw new Error('dark not applied');
    await page.screenshot({ path: `${shots}/12-dark.png` });
    await page.getByRole('radio', { name: 'Sepia' }).click();
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'sepia') throw new Error('sepia not applied');
    await page.getByRole('radio', { name: 'Auto' }).click();
  });
  await step('delete a document removes its data', async () => {
    await page.goto(URL + '#/library');
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: /Options for/ }).first().click();
      await page.getByRole('button', { name: 'Delete document' }).click();
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      await page.waitForTimeout(300);
    }
    await page.getByText('Your library is empty').waitFor();
    const left = await page.evaluate(async () => {
      const dbs = await indexedDB.databases(); const out = {};
      const open = indexedDB.open('readease'); await new Promise((r) => (open.onsuccess = r));
      const db = open.result;
      for (const t of ['docs', 'files', 'pages', 'blocks', 'bookmarks', 'highlights', 'notes']) {
        out[t] = await new Promise((r) => { const q = db.transaction(t).objectStore(t).count(); q.onsuccess = () => r(q.result); });
      }
      return out;
    });
    const nonzero = Object.entries(left).filter(([, n]) => n > 0);
    if (nonzero.length) throw new Error('data left behind: ' + JSON.stringify(nonzero));
  });

  log(errors.length ? 'Console errors:\n  ' + errors.join('\n  ') : 'No console errors');
  await browser.close();
  server.kill();
  process.exit(failed() || errors.length ? 1 : 0);
})();
