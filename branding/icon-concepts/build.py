# Generates the Royaa icon concepts (SVG files + preview.html). Run: python build.py
import os, html

HERE = os.path.dirname(os.path.abspath(__file__))
INK, CORAL, CORAL_D, PAPER, GREEN, LIME, LINE = "#172621", "#d45d41", "#b74830", "#f7f6f2", "#245b49", "#e3efb6", "#e5e7e1"


def star(cx, cy, r):
    return (f"M{cx} {cy-r} Q{cx} {cy} {cx+r} {cy} Q{cx} {cy} {cx} {cy+r} "
            f"Q{cx} {cy} {cx-r} {cy} Q{cx} {cy} {cx} {cy-r} Z")


def tile(fill, body, defs=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">'
            f'{defs}<rect width="512" height="512" rx="114" fill="{fill}"/>{body}</svg>')


ICONS = [
    ("horizon", "Horizon", "A sun rising over two reply lines. “Royaa” means vision: a new day for your inbox.",
     tile(INK, f'<path d="M136 300 A120 120 0 0 1 376 300 Z" fill="{LIME}"/>'
               f'<rect x="96" y="326" width="320" height="30" rx="15" fill="{CORAL}"/>'
               f'<rect x="156" y="382" width="200" height="30" rx="15" fill="{PAPER}" opacity=".45"/>')),
    ("bubble-ra", "Ra bubble", "The Arabic letter ر inside a chat bubble: Arabic identity plus customer conversation in one shape.",
     tile(CORAL, f'<circle cx="262" cy="236" r="150" fill="{PAPER}"/>'
                 f'<path d="M150 318 L118 412 L222 366 Z" fill="{PAPER}" stroke="{PAPER}" stroke-width="12" stroke-linejoin="round"/>'
                 f'<path d="M282 160 C302 236 292 290 204 322" stroke="{INK}" stroke-width="44" stroke-linecap="round"/>'
                 )),
    ("lens", "Insight lens", "A lens over a spark: the AI reads every message and finds the right answer.",
     tile(GREEN, f'<path d="M322 322 L398 398" stroke="{PAPER}" stroke-width="48" stroke-linecap="round"/>'
                 f'<circle cx="232" cy="232" r="122" stroke="{PAPER}" stroke-width="36"/>'
                 f'<path d="{star(232,232,58)}" fill="{LIME}"/>')),
    ("thread", "Thread", "A real conversation: the customer asks, Royaa answers, and the next reply is already on its way.",
     tile(INK, f'<rect x="92" y="122" width="232" height="86" rx="43" fill="{PAPER}"/>'
               f'<rect x="188" y="226" width="232" height="86" rx="43" fill="{CORAL}"/>'
               f'<rect x="92" y="330" width="164" height="86" rx="43" fill="{LIME}"/>'
               f'<circle cx="138" cy="373" r="13" fill="{INK}"/><circle cx="174" cy="373" r="13" fill="{INK}" opacity=".6"/>'
               f'<circle cx="210" cy="373" r="13" fill="{INK}" opacity=".3"/>')),
    ("send", "Instant send", "A paper plane with a spark trail: replies that leave in seconds.",
     tile(CORAL, f'<path d="M100 252 L410 112 L322 410 Z" fill="{PAPER}"/>'
                 f'<path d="M410 112 L322 410 L256 292 Z" fill="#e6dccd"/>'
                 f'<path d="M100 252 L410 112 L256 292 Z" fill="{PAPER}"/>'
                 f'<path d="{star(146,140,34)}" fill="{LIME}"/><path d="{star(118,360,18)}" fill="{LIME}" opacity=".8"/>')),
    ("ra-dot", "Ra and dot", "A bold ر with a coral dot, like a calligraphic nuqta. The most minimal, works as a wordmark too.",
     tile(LIME, f'<path d="M292 160 C322 266 304 350 168 392" stroke="{INK}" stroke-width="72" stroke-linecap="round"/>'
                f'<circle cx="390" cy="128" r="38" fill="{CORAL}"/>')),
    ("inbox-zero", "Inbox zero", "An inbox tray with a check: every message handled. Says “email support” at first glance.",
     tile(GREEN, f'<path d="M112 276 L162 150 H350 L400 276 V356 A36 36 0 0 1 364 392 H148 A36 36 0 0 1 112 356 Z" stroke="{PAPER}" stroke-width="30" stroke-linejoin="round"/>'
                 f'<path d="M112 276 H190 L214 318 H298 L322 276 H400" stroke="{PAPER}" stroke-width="30" stroke-linejoin="round"/>'
                 f'<path d="M206 210 L244 244 L310 180" stroke="{LIME}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>')),
    ("eclipse", "Eclipse Ra", "A paper ر crossing a coral sun. Premium and memorable, with real depth.",
     tile(INK, f'<circle cx="256" cy="256" r="152" fill="{CORAL}"/>'
               f'<path d="M286 140 C312 244 300 324 188 372" stroke="{PAPER}" stroke-width="50" stroke-linecap="round"/>'
               f'<path d="{star(372,132,28)}" fill="{LIME}"/>')),
    ("pulse", "Live pulse", "A voice waveform: an AI that's always listening and always on. A modern, tech feel.",
     tile(GREEN, "".join(
         f'<rect x="{x}" y="{256-h/2}" width="40" height="{h}" rx="20" fill="{c}"/>'
         for x, h, c in [(116, 112, PAPER), (184, 216, PAPER), (252 - 4, 300, LIME), (320, 196, PAPER), (388 - 4, 104, PAPER)]))),
    ("dialogue", "Dialogue", "Two circles, you and your customer, and where they meet, the AI spark. A balanced, abstract mark.",
     tile(PAPER, f'<circle cx="210" cy="256" r="120" fill="{CORAL}"/><circle cx="302" cy="256" r="120" fill="{GREEN}"/>'
                 f'<path d="M256 145.2 A120 120 0 0 1 256 366.8 A120 120 0 0 1 256 145.2 Z" fill="{INK}"/>'
                 f'<path d="{star(256,256,40)}" fill="{LIME}"/>')),
]

os.makedirs(os.path.join(HERE, "svg"), exist_ok=True)
for i, (slug, _, _, svg) in enumerate(ICONS, 1):
    with open(os.path.join(HERE, "svg", f"{i:02d}-{slug}.svg"), "w", encoding="utf-8") as f:
        f.write(svg)

cards = []
for i, (slug, name, desc, svg) in enumerate(ICONS, 1):
    src = f"svg/{i:02d}-{slug}.svg"
    cards.append(f"""<article>
  <img class="hero" src="{src}" alt="{html.escape(name)} icon">
  <div class="sizes"><img src="{src}" width="64" alt=""><img src="{src}" width="40" alt=""><img src="{src}" width="24" alt=""><img src="{src}" width="16" alt=""></div>
  <div class="ctx"><span class="tab"><img src="{src}" width="14" alt="">Royaa</span><span class="brand"><img src="{src}" width="28" alt="">Royaa</span></div>
  <h2><span>{i}</span>{html.escape(name)}</h2>
  <p>{html.escape(desc)}</p>
</article>""")

page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Royaa icon concepts</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@700;800&family=DM+Sans:wght@400;500&display=swap" rel="stylesheet">
<style>
*{{box-sizing:border-box;margin:0;min-width:0}}
body{{background:{PAPER};color:{INK};font:16px/1.55 "DM Sans",system-ui,sans-serif}}
header{{background:{INK};color:{PAPER};padding:56px max(5vw,16px) 48px}}
header h1{{font:800 clamp(32px,5vw,52px)/1.05 Manrope,sans-serif;letter-spacing:-1.5px}}
header p{{margin-top:12px;max-width:62ch;color:#c9d1cc}}
main{{padding:40px max(5vw,16px) 64px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:20px;max-width:1400px;margin:auto}}
article{{background:#fff;border:1px solid {LINE};border-radius:22px;padding:22px;display:flex;flex-direction:column;gap:16px}}
.hero{{width:100%;max-width:220px;aspect-ratio:1;align-self:center;filter:drop-shadow(0 14px 24px rgba(23,38,33,.16))}}
.sizes{{display:flex;align-items:end;gap:14px;padding:12px;border-radius:14px;background:{PAPER}}}
.ctx{{display:flex;gap:10px;flex-wrap:wrap;align-items:center}}
.tab{{display:inline-flex;align-items:center;gap:6px;font-size:13px;background:#eef0ec;border-radius:8px 8px 0 0;padding:6px 12px}}
.brand{{display:inline-flex;align-items:center;gap:8px;font:800 18px Manrope,sans-serif;letter-spacing:-.5px;background:{INK};color:{PAPER};border-radius:12px;padding:6px 12px 6px 6px}}
h2{{font:800 20px/1.2 Manrope,sans-serif;display:flex;gap:10px;align-items:center}}
h2 span{{display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:{CORAL};color:#fff;font-size:14px}}
p{{color:#5b6863;font-size:15px}}
</style></head><body>
<header><h1>Ten new icons for Royaa</h1><p>Built on the new site's palette (ink, coral, lime and green) and its rounded, warm geometry. Each card shows the icon large, at 64/40/24/16 px, in a browser tab and next to the wordmark.</p></header>
<main>
{chr(10).join(cards)}
</main></body></html>"""
with open(os.path.join(HERE, "preview.html"), "w", encoding="utf-8") as f:
    f.write(page)
print("ok", len(ICONS))
