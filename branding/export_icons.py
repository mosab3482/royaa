# Exports the Royaa app icon ("Instant send") to every favicon / app-icon file the site uses.
# Needs PyMuPDF (fitz) and Pillow.  Run from anywhere:  python branding/export_icons.py
import io, os
import fitz
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "frontend-react", "public")
BRAND = os.path.join(ROOT, "branding")

CORAL, PAPER, FOLD, LIME = "#d45d41", "#f7f6f2", "#e6dccd", "#e3efb6"
PLANE = (f'<path d="M100 252 L410 112 L322 410 Z" fill="{PAPER}"/>'
         f'<path d="M410 112 L322 410 L256 292 Z" fill="{FOLD}"/>'
         f'<path d="M100 252 L410 112 L256 292 Z" fill="{PAPER}"/>')


def star(cx, cy, r):
    return f"M{cx} {cy-r} Q{cx} {cy} {cx+r} {cy} Q{cx} {cy} {cx} {cy+r} Q{cx} {cy} {cx-r} {cy} Q{cx} {cy} {cx} {cy-r} Z"


def svg(rx=114, small=False):
    sparks = (f'<path d="{star(140,140,46)}" fill="{LIME}"/>' if small else
              f'<path d="{star(146,140,34)}" fill="{LIME}"/><path d="{star(118,360,18)}" fill="{LIME}" opacity=".8"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">'
            f'{tile_shape(rx)}{PLANE}{sparks}</svg>')


def tile_shape(r):
    # Explicit arcs instead of <rect rx>: MuPDF draws rx-only rects with distorted corners.
    if not r:
        return f'<rect width="512" height="512" fill="{CORAL}"/>'
    e = 512 - r
    return (f'<path d="M{r} 0 H{e} A{r} {r} 0 0 1 512 {r} V{e} A{r} {r} 0 0 1 {e} 512 H{r} '
            f'A{r} {r} 0 0 1 0 {e} V{r} A{r} {r} 0 0 1 {r} 0 Z" fill="{CORAL}"/>')


def render(svg_text, size):
    doc = fitz.open(stream=svg_text.encode(), filetype="svg")
    pix = doc[0].get_pixmap(matrix=fitz.Matrix(2048 / 512, 2048 / 512), alpha=True)
    img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGBA")
    return img.resize((size, size), Image.LANCZOS)


def save(img, *paths):
    for p in paths:
        img.save(p)
        print("wrote", os.path.relpath(p, ROOT), img.size)


full, small, square = svg(), svg(small=True), svg(rx=0)

# Vector sources
for name, text in [("royaa-icon.svg", full), ("royaa-icon-small.svg", small)]:
    with open(os.path.join(BRAND, name), "w", encoding="utf-8") as f:
        f.write(text)
with open(os.path.join(PUBLIC, "favicon.svg"), "w", encoding="utf-8") as f:
    f.write(small)

# Favicons (simplified mark reads better at tiny sizes)
save(render(small, 16), os.path.join(PUBLIC, "favicon-16.png"))
save(render(small, 32), os.path.join(PUBLIC, "favicon-32.png"))
ico = render(small, 256)
ico.save(os.path.join(PUBLIC, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
print("wrote frontend-react/public/favicon.ico")

# Apple touch icon: full-bleed square, iOS rounds the corners itself
save(render(square, 180).convert("RGB"), os.path.join(PUBLIC, "apple-touch-icon.png"))

# OAuth consent logo: square 120
save(render(square, 120).convert("RGB"),
     os.path.join(PUBLIC, "oauth-consent-logo-120.png"), os.path.join(BRAND, "oauth-consent-logo-120.png"))

# Share image / large logo: rounded icon centred on the paper background
canvas = Image.new("RGB", (1024, 1024), PAPER)
icon = render(full, 640)
canvas.paste(icon, (192, 192), icon)
save(canvas, os.path.join(PUBLIC, "logo.png"), os.path.join(PUBLIC, "royaa_logo.png"))
