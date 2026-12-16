# App icons for Horizon & Shelter: a shelter dome at dusk, its door lit, the sun going down on the horizon behind it.
# Writes the SVG sources and renders the PNGs the web app manifest and the home screens need, with headless Chrome.
#
#   python3 -I art/make_icons.py
#
# Output (public/icons/): favicon.svg, icon-192.png, icon-512.png (rounded, for browsers and desktops),
# maskable-512.png (full bleed, art inside the centre 80% so any mask shape keeps it), apple-touch-icon.png (180).
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# The scene, drawn in a 512 box. `k` scales it around the centre (maskable icons keep their art in the middle 80%).
SCENE = """
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0b1624"/>
    <stop offset="0.45" stop-color="#1d3346"/>
    <stop offset="0.72" stop-color="#b8643a"/>
    <stop offset="0.80" stop-color="#ffb35c"/>
  </linearGradient>
  <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#fff2c4"/>
    <stop offset="0.55" stop-color="#ffc15e"/>
    <stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2a2622"/>
    <stop offset="1" stop-color="#121417"/>
  </linearGradient>
  <linearGradient id="dome" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#2f3a44"/>
    <stop offset="0.55" stop-color="#53636f"/>
    <stop offset="1" stop-color="#7d8c96"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#4ee1c1" stop-opacity="0.9"/>
    <stop offset="1" stop-color="#4ee1c1" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect x="-200" y="-200" width="912" height="912" fill="url(#sky)"/>
<g transform="translate(256 256) scale(K) translate(-256 -256)">
  <!-- stars -->
  <g fill="#e6eef7">
    <circle cx="96" cy="92" r="3"/><circle cx="168" cy="58" r="2"/><circle cx="402" cy="84" r="3"/>
    <circle cx="350" cy="140" r="2"/><circle cx="62" cy="176" r="2"/><circle cx="446" cy="190" r="2"/>
  </g>
  <!-- the sun on the horizon -->
  <circle cx="352" cy="330" r="120" fill="url(#sun)"/>
  <circle cx="352" cy="330" r="52" fill="#ffe3a1"/>
  <!-- far mesas -->
  <path d="M-200 336 L40 336 L70 300 L150 300 L176 336 L260 336 L286 316 L330 316 L350 336 L712 336 L712 712 L-200 712 Z" fill="#4a3b36"/>
  <!-- ground -->
  <path d="M-200 352 Q256 330 712 352 L712 712 L-200 712 Z" fill="url(#ground)"/>
  <!-- the dome: shelter with a ring of panels, a mast, a lit door -->
  <path d="M120 372 A136 124 0 0 1 392 372 Z" fill="url(#dome)"/>
  <path d="M152 372 A104 92 0 0 1 360 372" fill="none" stroke="#1d252c" stroke-width="5" opacity="0.7"/>
  <path d="M188 372 A68 58 0 0 1 324 372" fill="none" stroke="#1d252c" stroke-width="4" opacity="0.5"/>
  <path d="M256 248 L256 372 M190 266 L216 372 M322 266 L296 372" stroke="#1d252c" stroke-width="4" opacity="0.55"/>
  <rect x="251" y="196" width="10" height="56" rx="3" fill="#7d8c96"/>
  <circle cx="256" cy="192" r="9" fill="#ff6b4a"/>
  <circle cx="256" cy="192" r="22" fill="#ff6b4a" opacity="0.25"/>
  <ellipse cx="256" cy="350" rx="90" ry="50" fill="url(#glow)"/>
  <path d="M230 372 L230 336 A26 26 0 0 1 282 336 L282 372 Z" fill="#4ee1c1"/>
  <path d="M238 372 L238 338 A18 18 0 0 1 274 338 L274 372 Z" fill="#c9fff1"/>
  <!-- light spilling on the ground -->
  <path d="M226 374 L286 374 L330 420 L182 420 Z" fill="#4ee1c1" opacity="0.18"/>
  <rect x="104" y="370" width="304" height="6" rx="3" fill="#0d1014"/>
</g>
"""


def svg(size: int, k: float, radius: int) -> str:
    clip = f'<clipPath id="r"><rect width="512" height="512" rx="{radius}"/></clipPath>' if radius else ""
    body = SCENE.replace("K)", f"{k})")
    group = f'<g clip-path="url(#r)">{body}</g>' if radius else body
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}">{clip}{group}</svg>'


def render(svg_text: str, size: int, out: Path):
    with tempfile.TemporaryDirectory() as d:
        src = Path(d) / "icon.html"
        src.write_text(f'<html><body style="margin:0;background:transparent">{svg_text}</body></html>')
        subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
                        f"--window-size={size},{size}", f"--screenshot={out}", src.as_uri()],
                       check=True, capture_output=True)


OUT.mkdir(parents=True, exist_ok=True)
(OUT / "favicon.svg").write_text(svg(512, 1.0, 96))
render(svg(192, 1.0, 36), 192, OUT / "icon-192.png")
render(svg(512, 1.0, 96), 512, OUT / "icon-512.png")
render(svg(512, 0.8, 0), 512, OUT / "maskable-512.png")
render(svg(180, 0.92, 0), 180, OUT / "apple-touch-icon.png")
print("icons ->", OUT)
