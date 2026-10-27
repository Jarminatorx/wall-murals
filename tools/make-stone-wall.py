"""
A long broken stone wall for testing murals: assets/broken-stone-wall.webp (2048 x 256, 8:1, alpha).

Meant for a solo wall about 64 ft long with a Wall Height top of 8 ft (and a Thickness of 1.5-2 ft):
- courses of stones of mixed sizes with mortar between (all opaque: light only passes where stone is gone);
- a crumbling top: whole stones gone above a ragged line, so the edge steps stone by stone;
- two breaches (one down to knee height, one to waist height) and a slumped stretch;
- a few single stones missing lower down: small windows of light in the shadow.
Seeded: the same image every run. Run: python3 tools/make-stone-wall.py
"""
import math, random, os
from PIL import Image, ImageDraw, ImageFilter

W, H = 2048, 256
rnd = random.Random(1907)
out = os.path.join(os.path.dirname(__file__), "..", "assets", "broken-stone-wall.webp")

def profile(x):
    """The ragged top: px from the image's top below which stone survives."""
    y = 8 + 10 * (0.5 + 0.5 * math.sin(x / 61.0)) + 8 * (0.5 + 0.5 * math.sin(x / 23.0 + 1.3))
    for cx, half, depth in [(760, 110, 190), (1540, 80, 120), (1180, 230, 46)]:   # two breaches, a slump
        d = abs(x - cx) / half
        if d < 1: y = max(y, depth * (1 - d * d) ** 0.6)
    return y

img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
mortar = (78, 70, 60, 255)
holes = {(rnd.randrange(3, 7), rnd.randrange(40, W - 40)) for _ in range(6)}

y, row = H, 0
below = None   # the course below: the spans (x0, x1) of stones still there (None: the ground)

def held(x0, x1):
    """How much of a stone's width rests on stones below."""
    if below is None: return 1.0
    return sum(max(0, min(x1, b1) - max(x0, b0)) for b0, b1 in below) / max(1, x1 - x0)

while y > 0:
    here = []
    h = rnd.randint(22, 36)
    top = max(0, y - h)
    x = -rnd.randint(0, 40)
    while x < W:
        w = rnd.randint(int(h * 1.2), int(h * 3.2))
        x0, x1 = x, min(W, x + w)
        cx = (x0 + x1) / 2
        gone = top + 4 < profile(cx) or any(r == row and abs(cx - hx) < w / 2 for r, hx in holes)
        # The top course or two: stones knocked off here and there (a ragged line, stone by stone).
        gone = gone or (top < profile(cx) + 40 and rnd.random() < 0.38)
        # A stone with less than half of it resting on the course below falls too.
        gone = gone or held(x0, x1) < 0.5
        if not gone and x1 - x0 > 14:
            here.append((x0, x1))
            # Mortar behind the stone (the joints), then the stone a little inset, shaded.
            d.rectangle([x0, top, x1, y], fill=mortar)
            g = rnd.randint(-18, 18)
            base = (128 + g + rnd.randint(-6, 6), 118 + g, 102 + g - rnd.randint(0, 10))
            inset = 3
            d.rounded_rectangle([x0 + inset, top + inset, x1 - inset, y - inset], radius=6, fill=base + (255,))
            d.line([x0 + inset + 3, top + inset + 1, x1 - inset - 3, top + inset + 1], fill=tuple(min(255, c + 22) for c in base) + (255,), width=2)
            d.line([x0 + inset + 3, y - inset - 1, x1 - inset - 3, y - inset - 1], fill=tuple(max(0, c - 28) for c in base) + (255,), width=2)
            for _ in range(int(w * h / 90)):   # grain
                px, py = rnd.randint(x0 + inset, max(x0 + inset, x1 - inset - 1)), rnd.randint(top + inset, max(top + inset, y - inset - 1))
                k = rnd.randint(-22, 14)
                d.point((px, py), fill=tuple(max(0, min(255, c + k)) for c in base) + (255,))
        x += w
    below = here
    y, row = top, row + 1

# Soften the cut edges a touch (alpha only), so the silhouette isn't aliased.
a = img.getchannel("A").filter(ImageFilter.GaussianBlur(0.7))
img.putalpha(a)
os.makedirs(os.path.dirname(out), exist_ok=True)
img.save(out, "WEBP", quality=90, method=6)
print(f"wrote {os.path.normpath(out)} ({W}x{H})")
