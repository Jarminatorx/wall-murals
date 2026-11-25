"""
The glass lab's window (0.19.0, the user's test): assets/test/glass-lab.webp, 384 x 256.

A leaded window of the pixel model: black lead lines at pure white alpha (solid, alpha 1), and multicoloured panes,
each at its own light-grey alpha (0.55 to 0.85: glass, not a hole). One pane in the middle row is a clear hole
(alpha 0) and one a white pane, so the lab shows all three: solid, glass, hole.
The light through it (on the floor) shows the pattern in the panes' colours; the eye shadow blocks at the lead and
dims through each pane by its alpha. Seeded: the same image every run. Run: python3 tools/make-glass-lab.py
"""
import os
import numpy as np
from PIL import Image

W, H = 384, 256
COLS, ROWS = 6, 4
LEAD_W = 3.0   # half the lead's width (px)
out = os.path.join(os.path.dirname(__file__), "..", "assets", "test", "glass-lab.webp")

COLOURS = [(214, 40, 48), (40, 96, 220), (240, 196, 40), (36, 168, 80), (150, 60, 200), (240, 120, 40),
           (40, 176, 184), (230, 90, 150)]
ALPHAS = [0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85]
HOLE, WHITE = (2, 1), (3, 2)   # (column, row): a clear hole, a white pane

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32) + 0.5
cw, ch = W / COLS, H / ROWS
ci = np.minimum(COLS - 1, (xx // cw).astype(np.int32))
cj = np.minimum(ROWS - 1, (yy // ch).astype(np.int32))
# Distance to the nearest lead line (the cell's edge and the window's outline), and a diagonal through every other pane.
edge = np.minimum.reduce([xx - ci * cw, (ci + 1) * cw - xx, yy - cj * ch, (cj + 1) * ch - yy])
u, v = (xx - ci * cw) / cw, (yy - cj * ch) / ch
diag = np.abs(u - v) * min(cw, ch) / np.sqrt(2)
edge = np.where((ci + cj) % 2 == 0, np.minimum(edge, diag), edge)

rgb = np.zeros((H, W, 3), np.float32)
alpha = np.zeros((H, W), np.float32)
k = 0
for j in range(ROWS):
    for i in range(COLS):
        m = (ci == i) & (cj == j)
        if (i, j) == HOLE: c, a = (255, 255, 255), 0.0
        elif (i, j) == WHITE: c, a = (255, 255, 255), 0.6
        else: c, a = COLOURS[k % len(COLOURS)], ALPHAS[(k * 3) % len(ALPHAS)]
        k += 1
        rgb[m] = c
        alpha[m] = a

lead = np.clip(LEAD_W + 0.5 - edge, 0, 1)
rgb = rgb * (1 - lead[..., None])          # black lead
alpha = alpha * (1 - lead) + lead          # solid lead

img = Image.fromarray(np.dstack([rgb, alpha * 255]).round().astype(np.uint8), "RGBA")
img.save(out, "WEBP", lossless=True)
print(out, img.size)
