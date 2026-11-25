"""
The default mural image (0.13.3): assets/stained-glass.webp, 512 x 512, put in the Image slot when a wall's Mural
box is first ticked with no image.

A simple leaded window: a border of small squares, a field of irregular "cathedral" panes, and a round medallion
of eight petals in the middle. Jewel colours bright enough to light a room, grey-black lead between.
0.19.0 (the pixel model): the lead is solid (alpha 1); each pane is glass, at its own alpha between PANE_ALPHA's
ends (how dense the glass is): light through it takes its colour, and sight through it is dimmed by its alpha.
Seeded: the same image every run. Run: python3 tools/make-stained-glass.py
"""
import math, random, os
import numpy as np
from PIL import Image, ImageFilter

S = 512
rnd = random.Random(1213)
out = os.path.join(os.path.dirname(__file__), "..", "assets", "stained-glass.webp")

PALETTE = [  # ruby, sapphire, emerald, amber, amethyst, rose, teal, pale gold, cool clear
    (196, 40, 52), (44, 86, 196), (36, 150, 84), (232, 162, 40), (128, 64, 170),
    (220, 96, 130), (40, 160, 168), (240, 214, 120), (200, 222, 236),
]
LEAD = np.array([30, 30, 34], np.float32)
PANE_ALPHA = (0.35, 0.65)   # 0.19.0: each pane's density (a seeded pick per pane)
LEAD_W = 3.2          # half the lead's width (px)
BORDER = S / 12       # the border band's width (px): twelve squares a side
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) + 0.5
cx = cy = S / 2

# Cells: an id per pixel, and the distance to the nearest lead line (the cell's edge).
cell = np.zeros((S, S), np.int32)
edge = np.full((S, S), 1e9, np.float32)

# 1. The field: a jittered grid's Voronoi cells (distance to the edge: half the gap between the two nearest seeds).
seeds = []
n = 6
for j in range(n):
    for i in range(n):
        seeds.append(((i + 0.5 + rnd.uniform(-0.32, 0.32)) * S / n, (j + 0.5 + rnd.uniform(-0.32, 0.32)) * S / n))
seeds = np.array(seeds, np.float32)
d = np.sqrt((xx[..., None] - seeds[:, 0]) ** 2 + (yy[..., None] - seeds[:, 1]) ** 2)
order = np.argsort(d, axis=-1)
d1 = np.take_along_axis(d, order[..., :1], -1)[..., 0]
d2 = np.take_along_axis(d, order[..., 1:2], -1)[..., 0]
p1 = seeds[order[..., 0]]
p2 = seeds[order[..., 1]]
gap = np.sqrt(((p2 - p1) ** 2).sum(-1))
cell[:] = order[..., 0]
edge[:] = (d2 ** 2 - d1 ** 2) / (2 * np.maximum(gap, 1e-3))   # exact distance to the bisector

# 2. The border: a band of small squares round the edge.
inner = np.minimum.reduce([xx, yy, S - xx, S - yy])
in_border = inner < BORDER
sq = BORDER
bi = np.floor(xx / sq).astype(np.int32); bj = np.floor(yy / sq).astype(np.int32)
bedge = np.minimum.reduce([xx - bi * sq, (bi + 1) * sq - xx, yy - bj * sq, (bj + 1) * sq - yy])
cell = np.where(in_border, 1000 + bi * 64 + bj, cell)
edge = np.where(in_border, bedge, edge)
edge = np.minimum(edge, np.abs(inner - BORDER))     # the lead between border and field
edge = np.minimum(edge, inner)                      # and round the outside

# 3. The medallion: a ring, eight petals inside it, a small round boss in the middle.
r = np.hypot(xx - cx, yy - cy)
ang = np.arctan2(yy - cy, xx - cx)
R, Rb = 132, 30
in_med = r < R
sector = np.floor((ang + math.pi) / (2 * math.pi) * 8).astype(np.int32) % 8
# Petal lines: rays every 45 degrees between the boss and the ring.
ray = np.abs(((ang + math.pi) / (2 * math.pi) * 8) % 1 - 0.5)       # 0.5 on a ray, 0 between
ray_d = (0.5 - ray) * (2 * math.pi / 8) * r                          # px to the nearest ray
med_cell = np.where(r < Rb, 2000, 2001 + sector)
med_edge = np.minimum.reduce([np.abs(r - R), np.abs(r - Rb), np.where(r > Rb, ray_d, 1e9)])
cell = np.where(in_med, med_cell, cell)
edge = np.where(in_med, med_edge, np.minimum(edge, np.abs(r - R)))

# Colours: each cell its own jewel; the medallion's petals alternate ruby and amber, the boss blue, the border alternates.
ids = np.unique(cell)
colour_of = {}
for k in ids:
    k = int(k)
    if k == 2000: c = (44, 86, 196)
    elif k > 2000: c = (196, 40, 52) if (k - 2001) % 2 == 0 else (232, 162, 40)
    elif k >= 1000: c = (36, 150, 84) if ((k - 1000) // 64 + (k - 1000) % 64) % 2 == 0 else (240, 214, 120)
    else: c = PALETTE[rnd.randrange(len(PALETTE))]
    colour_of[k] = c
lut_keys = np.array(sorted(colour_of), np.int32)
lut = np.array([colour_of[int(k)] for k in lut_keys], np.float32)
alpha_rnd = random.Random(77)
alut = np.array([alpha_rnd.uniform(*PANE_ALPHA) for _ in lut_keys], np.float32)
rgb = lut[np.searchsorted(lut_keys, cell)]
pane_a = alut[np.searchsorted(lut_keys, cell)]

# Glass texture: a gentle light-to-dark sweep in each pane and fine streaks (hand-made glass isn't even).
noise = np.array(Image.effect_noise((S, S), 40).filter(ImageFilter.GaussianBlur(2.2)), np.float32) / 255 - 0.5
streak = np.sin(xx * 0.09 + yy * 0.035 + noise * 6) * 0.5
shade = 1.0 + 0.10 * noise + 0.05 * streak - 0.10 * np.clip(1 - edge / 18, 0, 1)
rgb = np.clip(rgb * shade[..., None], 0, 255)

# The lead: antialiased by its distance.
lead = np.clip(LEAD_W + 0.5 - edge, 0, 1)[..., None]
rgb = rgb * (1 - lead) + LEAD * lead
alpha = pane_a * (1 - lead[..., 0]) + lead[..., 0]

img = Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), "RGBA")
img.save(out, "WEBP", quality=92, method=6)
print(out, img.size)
