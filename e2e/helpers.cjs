const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const root = path.resolve(__dirname, '..');
const fx = (n) => path.join(__dirname, 'fixtures', n);
const PORT = 4173;
const URL = `http://localhost:${PORT}/`;

async function startServer() {
  const p = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'pipe' });
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('preview did not start')), 20000);
    p.stdout.on('data', (d) => { if (String(d).includes('localhost')) { clearTimeout(t); res(); } });
    p.on('exit', (c) => rej(new Error('preview exited ' + c)));
  });
  return p;
}

let failures = 0;
const log = (...a) => console.log(...a);
async function step(name, fn) {
  const t = Date.now();
  try { await fn(); log(`  ✓ ${name} (${Date.now() - t}ms)`); }
  catch (e) { failures++; log(`  ✗ ${name}\n      ${String(e.message).split('\n').slice(0, 4).join('\n      ')}`); }
}
const failed = () => failures;

async function importFile(page, file) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('[data-testid=upload], [data-testid=upload-empty]').first().click(),
  ]);
  await chooser.setFiles(Array.isArray(file) ? file.map(fx) : fx(file));
}

module.exports = { chromium, startServer, URL, fx, step, log, failed, importFile, root };
