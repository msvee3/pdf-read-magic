// Generates Android launcher/splash and iOS icon/splash PNGs from assets/*.svg (dev tool; uses Chromium).
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const res = path.join(root, 'android/app/src/main/res');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const png = async (svgFile, w, h, out, opts = {}) => {
    const svg = fs.readFileSync(path.join(root, svgFile), 'utf8');
    await p.setViewportSize({ width: w, height: h });
    const bg = opts.bg ?? 'transparent';
    const round = opts.round ? 'border-radius:50%;overflow:hidden;' : '';
    await p.setContent(`<body style="margin:0;background:transparent"><div style="width:${w}px;height:${h}px;background:${bg};${round}">${svg.replace('<svg ', `<svg width="${opts.fit ? w : w}" height="${h}" preserveAspectRatio="${opts.slice ? 'xMidYMid slice' : 'xMidYMid meet'}" `)}</div></body>`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot({ path: out, omitBackground: true });
  };
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, m] of Object.entries(dens)) {
    const dir = path.join(res, `mipmap-${d}`);
    await png('assets/icon-full.svg', 48 * m, 48 * m, path.join(dir, 'ic_launcher.png'));
    await png('assets/icon-full.svg', 48 * m, 48 * m, path.join(dir, 'ic_launcher_round.png'), { round: true });
    await png('assets/icon-foreground.svg', 108 * m, 108 * m, path.join(dir, 'ic_launcher_foreground.png'));
  }
  // android splash (portrait + landscape): solid brand colour with centred logo
  const sizes = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
  const splashSvg = 'assets/splash.svg';
  for (const [d, [w, h]] of Object.entries(sizes)) {
    await png(splashSvg, w, h, path.join(res, `drawable-port-${d}`, 'splash.png'), { slice: true, bg: '#4f46e5' });
    await png(splashSvg, h, w, path.join(res, `drawable-land-${d}`, 'splash.png'), { slice: true, bg: '#4f46e5' });
  }
  await png(splashSvg, 480, 800, path.join(res, 'drawable', 'splash.png'), { slice: true, bg: '#4f46e5' });
  // iOS
  const ios = path.join(root, 'ios/App/App/Assets.xcassets');
  await png('assets/icon-full.svg', 1024, 1024, path.join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'));
  for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    await png(splashSvg, 2732, 2732, path.join(ios, 'Splash.imageset', f), { bg: '#4f46e5' });
  }
  await b.close();
})();
