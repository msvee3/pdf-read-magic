"""Generates every app icon and splash screen from assets/icon-source.png (Pillow only).

    python scripts/make-icons.py      (or: npm run icons)

The source is a glossy rounded-square icon on a transparent canvas. From it we derive:
  * "rounded"    - the icon as drawn, transparent outside the rounded square (PWA "any", favicon, in-app logo)
  * "full-bleed" - an opaque square cropped inside the glossy rim (iOS, apple-touch, store icon)
  * "padded"     - the full-bleed art shrunk into a smooth matching background, so platform masks
                   (Android adaptive icons, PWA maskable) never clip the book or speaker
"""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
P = lambda *a: os.path.join(ROOT, *a)

src = Image.open(P('assets', 'icon-source.png')).convert('RGBA')
# Bounds of the opaque rounded square inside the source canvas.
sq = src.getchannel('A').point(lambda v: 255 if v > 200 else 0).getbbox()
cx, cy = (sq[0] + sq[2]) / 2, (sq[1] + sq[3]) / 2
side = min(sq[2] - sq[0], sq[3] - sq[1])

# --- rounded: the icon as drawn, with a hair of its outer glow ---
h = side / 2 + 6
rounded = src.crop((round(cx - h), round(cy - h), round(cx + h), round(cy + h)))


def color_field(img, n):
    """Smooth n x n colour field averaged over opaque pixels only (premultiplied box filter)."""
    small = img.convert('RGBa').resize((n, n), Image.BOX).convert('RGBA')
    small.putalpha(255)
    return small


# --- full-bleed: crop inside the glossy rim; fill the rounded corners with the surrounding blue ---
INSET = 30
h = side / 2 - INSET
inner = src.crop((round(cx - h), round(cy - h), round(cx + h), round(cy + h)))
inner.putalpha(inner.getchannel('A').point(lambda v: 255 if v > 230 else v))
# Only the blue backdrop (red channel near 0): the pages, lines and bookmark would wash the colour out.
backdrop = inner.copy()
backdrop.putalpha(Image.eval(inner.getchannel('R'), lambda r: 255 if r < 24 else 0))
full = color_field(backdrop, 8).resize(inner.size, Image.BICUBIC).filter(ImageFilter.GaussianBlur(inner.width / 40))
full.alpha_composite(inner)
full = full.convert('RGB')

# Background used behind the shrunken art: a soft version of the art's own gradient.
bg_field = color_field(backdrop, 4)


def fit(img, size):
    return img.resize((size, size), Image.LANCZOS)


def padded(size, scale):
    """Full-bleed art at `scale` of the canvas, feathered into a matching smooth background."""
    canvas = bg_field.resize((size, size), Image.BICUBIC).filter(ImageFilter.GaussianBlur(size / 10)).convert('RGBA')
    s = round(size * scale)
    art = fit(full, s).convert('RGBA')
    f = max(2, round(s * 0.07))
    mask = Image.new('L', (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle((f, f, s - f, s - f), radius=s * 0.18, fill=255)
    art.putalpha(mask.filter(ImageFilter.GaussianBlur(f * 0.6)))
    off = (size - s) // 2
    canvas.alpha_composite(art, (off, off))
    return canvas


def circle(img):
    m = Image.new('L', (img.width * 4, img.height * 4), 0)
    ImageDraw.Draw(m).ellipse((0, 0, m.width - 1, m.height - 1), fill=255)
    out = img.convert('RGBA')
    out.putalpha(m.resize(img.size, Image.LANCZOS))
    return out


def save(img, *parts):
    path = P(*parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    print('  ', os.path.relpath(path, ROOT).replace(os.sep, '/'), f'{img.width}x{img.height}')


# Sampled from the artwork: used for splash backgrounds and the Android adaptive background colour.
DEEP = bg_field.resize((1, 1), Image.BOX).getpixel((0, 0))[:3]
DARK = tuple(round(c * 0.45) for c in DEEP)
print('sampled brand blue #%02x%02x%02x' % DEEP)


def splash(w, h):
    """Vertical deep-blue gradient with the rounded icon centred."""
    g = Image.new('RGB', (1, 256))
    for y in range(256):
        t = y / 255
        g.putpixel((0, y), tuple(round(DEEP[i] * (1 - t) + DARK[i] * t) for i in range(3)))
    img = g.resize((w, h), Image.BICUBIC).convert('RGBA')
    s = round(min(w, h) * 0.34)
    img.alpha_composite(fit(rounded, s), ((w - s) // 2, (h - s) // 2))
    return img.convert('RGB')


# ---------------- web / PWA ----------------
save(fit(rounded, 64), 'public', 'favicon.png')
save(fit(rounded, 192), 'public', 'icon-192.png')
save(fit(rounded, 512), 'public', 'icon-512.png')
save(fit(full, 180), 'public', 'apple-touch-icon.png')
save(padded(512, 0.82), 'public', 'icon-maskable-512.png')
save(fit(full, 1024), 'assets', 'icon-1024.png')

# ---------------- Android ----------------
res = ('android', 'app', 'src', 'main', 'res')
for d, m in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    s48, s108 = round(48 * m), round(108 * m)
    save(fit(rounded, s48), *res, f'mipmap-{d}', 'ic_launcher.png')
    save(circle(padded(s48 * 4, 0.80)).resize((s48, s48), Image.LANCZOS), *res, f'mipmap-{d}', 'ic_launcher_round.png')
    # adaptive foreground (opaque): launchers show the centre 72dp of 108dp through their own mask
    save(padded(s108, 0.64).convert('RGB'), *res, f'mipmap-{d}', 'ic_launcher_foreground.png')
for d, (w, h) in {'mdpi': (320, 480), 'hdpi': (480, 800), 'xhdpi': (720, 1280), 'xxhdpi': (960, 1600), 'xxxhdpi': (1280, 1920)}.items():
    save(splash(w, h), *res, f'drawable-port-{d}', 'splash.png')
    save(splash(h, w), *res, f'drawable-land-{d}', 'splash.png')
save(splash(480, 800), *res, 'drawable', 'splash.png')
with open(P(*res, 'values', 'ic_launcher_background.xml'), 'w', newline='\n') as fh:
    fh.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
             '    <color name="ic_launcher_background">#%02X%02X%02X</color>\n</resources>\n' % DEEP)

# ---------------- iOS ----------------
ios = ('ios', 'App', 'App', 'Assets.xcassets')
save(fit(full, 1024), *ios, 'AppIcon.appiconset', 'AppIcon-512@2x.png')  # must be opaque
for f in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
    save(splash(2732, 2732), *ios, 'Splash.imageset', f)
