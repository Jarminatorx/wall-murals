#!/usr/bin/env python3
"""Draws assets/checks/*.webp, the pictures of the guided test (test/scenes/murals-check-macro.js). Needs Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "assets" / "checks"
S = 4  # drawn this much larger, then shrunk, for smooth edges
INK = (0, 0, 0, 255)


def picture(name, w, h, draw):
    im = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    draw(ImageDraw.Draw(im), lambda *v: [n * S for n in v])
    im.resize((w, h), Image.LANCZOS).save(OUT / f"{name}.webp", lossless=True)


def arrow(d, at):
    d.rectangle(at(30, 100, 220, 156), fill=INK)
    d.polygon(at(210, 40, 354, 128, 210, 216), fill=INK)


def tree(d, at):
    d.polygon(at(82, 256, 89, 130, 103, 130, 110, 256), fill=INK)
    d.line(at(96, 160, 52, 112), fill=INK, width=9 * S)
    d.line(at(96, 152, 142, 104), fill=INK, width=9 * S)
    for x, y, r in ((96, 48, 44), (54, 74, 42), (138, 74, 42), (36, 104, 32), (156, 104, 32), (96, 100, 36)):
        d.ellipse(at(x - r, y - r, x + r, y + r), fill=INK)


def gate(d, at):
    # Solid out to the picture's sides: a clear margin there lets a line of light by that looks like a gap beside the door.
    for x in range(6, 257, 40):
        d.rectangle(at(x - 6, 0, x + (10 if x > 240 else 6), 256), fill=INK)
    for y in (24, 200, 250):
        d.rectangle(at(0, y - 6, 256, y + 6), fill=INK)


def strips(d, at):
    for i, alpha in enumerate((0, 0.12, 0.25, 0.6, 1)):
        d.rectangle(at(i * 64, 0, i * 64 + 64, 160), fill=(128, 128, 128, round(alpha * 255)))


OUT.mkdir(parents=True, exist_ok=True)
picture("arrow", 384, 256, arrow)
picture("tree", 192, 256, tree)
picture("gate", 256, 256, gate)
picture("strips", 320, 160, strips)
picture("half", 128, 128, lambda d, at: d.rectangle(at(0, 0, 63.99, 128), fill=INK))
picture("glass", 32, 32, lambda d, at: d.rectangle(at(0, 0, 32, 32), fill=(128, 128, 128, 128)))
