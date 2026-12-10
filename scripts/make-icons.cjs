// Renders PNG icons from the SVG sources using the pre-installed Chromium (dev tool only).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const render = async (svgPath, size, out, pad = 0) => {
    const svg = fs.readFileSync(path.join(root, svgPath), 'utf8');
    await p.setViewportSize({ width: size, height: size });
    const inner = size - pad * 2;
    await p.setContent(`<body style="margin:0;background:${pad ? '#4f46e5' : 'transparent'}"><div style="padding:${pad}px;width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body>`);
    await p.screenshot({ path: path.join(root, out), omitBackground: !pad });
  };
  await render('public/icon.svg', 192, 'public/icon-192.png');
  await render('public/icon.svg', 512, 'public/icon-512.png');
  await render('public/icon.svg', 180, 'public/apple-touch-icon.png');
  await render('assets/icon-full.svg', 512, 'public/icon-maskable-512.png', 56);
  await render('assets/icon-full.svg', 1024, 'assets/icon-1024.png');
  await b.close();
})();
