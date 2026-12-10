"""Generates the PDF fixtures used by the e2e tests (reportlab + Pillow)."""
import os, sys, textwrap
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'fixtures')
os.makedirs(out, exist_ok=True)
W, H = A4

LOREM = ("Reading should feel effortless. ReadEase reorganises dense documents into clean paragraphs "
         "so that your eyes can relax and your attention can stay on the ideas. Every sentence here "
         "is plain selectable text that was generated for testing purposes only.")

def text_pdf(path, pages=6, password=None):
    c = canvas.Canvas(path, pagesize=A4, encrypt=password) if password else canvas.Canvas(path, pagesize=A4)
    c.setTitle('The Quiet Library')
    for p in range(1, pages + 1):
        # running header / footer
        c.setFont('Helvetica', 9); c.drawString(72, H - 40, 'The Quiet Library - Sample Book')
        c.drawString(W / 2 - 10, 30, f'Page {p}')
        y = H - 110
        if p == 1:
            c.setFont('Helvetica-Bold', 28); c.drawString(72, y, 'The Quiet Library'); y -= 50
        c.setFont('Helvetica-Bold', 18); c.drawString(72, y, f'Chapter {p}: Beginnings of part {p}'); y -= 34
        c.setFont('Times-Roman', 12)
        for para in range(3):
            lines = textwrap.wrap(f'{LOREM} Paragraph {para + 1} of page {p} mentions the keyword zebra{p}.', 85)
            for ln in lines:
                c.drawString(72, y, ln); y -= 16
            y -= 12
        if p == 2:
            for item in ['First bullet point', 'Second bullet point', 'Third bullet point']:
                c.drawString(90, y, '• ' + item); y -= 16
        c.showPage()
    c.save()

def scanned_pdf(path, pages=2):
    c = canvas.Canvas(path, pagesize=A4)
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 34)
    except Exception:
        font = ImageFont.load_default()
    for p in range(pages):
        img = Image.new('RGB', (1240, 1754), 'white')
        d = ImageDraw.Draw(img)
        y = 160
        for line in ['SCANNED DOCUMENT', '', f'This page {p + 1} was scanned as an image.', 'The quick brown fox jumps over the lazy dog.', 'Optical recognition should read this text.']:
            d.text((120, y), line, fill='black', font=font); y += 70
        tmp = os.path.join(out, f'_scan{p}.png'); img.save(tmp)
        c.drawImage(ImageReader(tmp), 0, 0, W, H); c.showPage()
        os.remove(tmp)
    c.save()

text_pdf(os.path.join(out, 'sample.pdf'))
text_pdf(os.path.join(out, 'protected.pdf'), pages=2, password='secret')
scanned_pdf(os.path.join(out, 'scanned.pdf'))
with open(os.path.join(out, 'corrupt.pdf'), 'wb') as f:
    f.write(b'%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nthis is not a real pdf\n')
with open(os.path.join(out, 'notapdf.pdf'), 'wb') as f:
    f.write(b'Hello, I am a text file pretending to be a PDF.')
# a larger document for performance testing
text_pdf(os.path.join(out, 'large.pdf'), pages=150)
print('fixtures written to', out)
