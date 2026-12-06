#!/usr/bin/env python3
"""Regenerate the PWA icons for Seclusa Klondike.

    python3 scripts/make_icons.py

Needs Pillow. Drawn at 2048 and downscaled with LANCZOS so 192/512 stay crisp.
Pure monochrome: white background (#ffffff) and black icon (#000000).
"""

from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

SIZE = 2048
WHITE = (255, 255, 255, 255)
BLACK = (0, 0, 0, 255)


def cubic_bezier(p0, p1, p2, p3, steps=32):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = (mt**3) * p0[0] + 3 * (mt**2) * t * p1[0] + 3 * mt * (t**2) * p2[0] + (t**3) * p3[0]
        y = (mt**3) * p0[1] + 3 * (mt**2) * t * p1[1] + 3 * mt * (t**2) * p2[1] + (t**3) * p3[1]
        pts.append((x, y))
    return pts


def spade_poly(cx, cy, s):
    """Classic curved spade centred on (cx, cy), height ~s."""
    # Right half in normalized units (-0.5..0.5), then mirrored for exact symmetry.
    right = []
    right.extend(cubic_bezier((0.0, -0.50), (0.04, -0.29), (0.45, -0.17), (0.45, 0.05), 36))
    right.extend(cubic_bezier((0.45, 0.05), (0.45, 0.29), (0.18, 0.30), (0.06, 0.13), 28)[1:])
    right.extend(cubic_bezier((0.06, 0.13), (0.07, 0.31), (0.13, 0.43), (0.21, 0.49), 20)[1:])

    left = [(-x, y) for (x, y) in reversed(right)]
    pts = right + left[1:]
    return [(cx + x * s, cy + y * s) for (x, y) in pts]


def draw_rank_a(d, x, y, w, h, stroke, fill=BLACK):
    """Crisp geometric sans-serif 'A' drawn without system font dependencies."""
    half_top = stroke * 0.52
    cx = x + w / 2
    # Left leg (outer top-left -> outer bottom-left -> inner bottom-left -> inner apex)
    left_leg = [
        (cx - half_top, y),
        (x, y + h),
        (x + stroke * 1.05, y + h),
        (cx + half_top * 0.25, y + stroke * 0.9),
        (cx + half_top, y),
    ]
    right_leg = [
        (cx + half_top, y),
        (x + w, y + h),
        (x + w - stroke * 1.05, y + h),
        (cx - half_top * 0.25, y + stroke * 0.9),
        (cx - half_top, y),
    ]
    d.polygon(left_leg, fill=fill)
    d.polygon(right_leg, fill=fill)
    # Crossbar
    bar_y0 = y + h * 0.62
    bar_y1 = bar_y0 + stroke * 0.86
    d.rectangle([x + w * 0.20, bar_y0, x + w * 0.80, bar_y1], fill=fill)


def draw_card_back(d, box):
    """Solid black card back with clean white inner frame."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    radius = int(w * 0.10)
    border = max(8, int(w * 0.055))
    d.rounded_rectangle(box, radius=radius, fill=BLACK, outline=BLACK, width=border)
    inset = int(w * 0.13)
    d.rounded_rectangle(
        [x0 + inset, y0 + inset, x1 - inset, y1 - inset],
        radius=max(4, int(w * 0.045)),
        outline=WHITE,
        width=max(6, int(w * 0.032)),
    )


def draw_card_blank_face(d, box):
    """White card face with bold black outline (for back-right fanned card)."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    radius = int(w * 0.10)
    border = max(8, int(w * 0.055))
    d.rounded_rectangle(box, radius=radius, fill=WHITE, outline=BLACK, width=border)


def draw_ace_of_spades(d, box):
    """White card face with bold black outline, corner 'A', and centre spade."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0
    radius = int(w * 0.10)
    border = max(8, int(w * 0.055))
    d.rounded_rectangle(box, radius=radius, fill=WHITE, outline=BLACK, width=border)

    # Top-left 'A'
    ax = x0 + w * 0.12
    ay = y0 + w * 0.12
    aw = w * 0.22
    ah = w * 0.27
    draw_rank_a(d, ax, ay, aw, ah, stroke=max(6, w * 0.052), fill=BLACK)

    # Centre spade
    cx = (x0 + x1) / 2
    cy = (y0 + y1) / 2 + h * 0.04
    s = min(w, h) * 0.46
    d.polygon(spade_poly(cx, cy, s), fill=BLACK)


def paste_rotated(base, layer, angle, centre):
    rotated = layer.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    cx, cy = centre
    box = (int(round(cx - rotated.width / 2)), int(round(cy - rotated.height / 2)))
    base.paste(rotated, box, rotated)


def draw_mark(canvas_size, safe=0.0):
    """
    Three fanned monochrome cards on a transparent layer sized to canvas_size.
    safe: extra inset fraction (~0.09 for any, ~0.18 for maskable safe zone).
    """
    layer = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    usable = canvas_size * (1.0 - 2 * safe)
    card_w = int(usable * 0.50)
    card_h = int(card_w * 1.42)
    pad = max(8, int(card_w * 0.04))
    cx = canvas_size / 2
    cy = canvas_size / 2 + canvas_size * 0.01

    def card_layer(drawer):
        tile = Image.new("RGBA", (card_w + pad * 2, card_h + pad * 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(tile)
        drawer(d, [pad, pad, pad + card_w, pad + card_h])
        return tile

    back = card_layer(draw_card_back)
    right = card_layer(draw_card_blank_face)
    ace = card_layer(draw_ace_of_spades)

    # Slight white halo behind the front card so overlapping black edges stay sharp.
    halo = Image.new("RGBA", (card_w + pad * 2, card_h + pad * 2), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    gap = max(6, int(card_w * 0.032))
    hd.rounded_rectangle(
        [pad - gap, pad - gap, pad + card_w + gap, pad + card_h + gap],
        radius=int(card_w * 0.115),
        fill=WHITE,
    )

    paste_rotated(layer, back, -19, (cx - usable * 0.14, cy + usable * 0.02))
    paste_rotated(layer, right, 16, (cx + usable * 0.14, cy + usable * 0.03))
    paste_rotated(layer, halo, -2, (cx, cy - usable * 0.02))
    paste_rotated(layer, ace, -2, (cx, cy - usable * 0.02))

    # Centre the artwork cleanly inside canvas_size by its exact non-transparent bounds.
    bbox = layer.getbbox()
    if bbox is None:
        return layer
    cropped = layer.crop(bbox)
    centred = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    ox = (canvas_size - cropped.width) // 2
    oy = (canvas_size - cropped.height) // 2
    centred.paste(cropped, (ox, oy), cropped)
    return centred


def make_any(size):
    out = Image.new("RGBA", (SIZE, SIZE), WHITE)
    out.alpha_composite(draw_mark(SIZE, safe=0.07))
    return out.resize((size, size), Image.Resampling.LANCZOS)


def make_maskable(size):
    # Full-bleed white field; mark stays inside the central ~70% safe zone.
    out = Image.new("RGBA", (SIZE, SIZE), WHITE)
    out.alpha_composite(draw_mark(SIZE, safe=0.16))
    return out.resize((size, size), Image.Resampling.LANCZOS)


def main():
    for size in (192, 512):
        make_any(size).convert("RGB").save(ROOT / f"icon-{size}.png", optimize=True)
    make_maskable(512).convert("RGB").save(ROOT / "icon-maskable-512.png", optimize=True)
    for name in ("icon-192.png", "icon-512.png", "icon-maskable-512.png"):
        print(name)


if __name__ == "__main__":
    main()
