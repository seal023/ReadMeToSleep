# -*- coding: utf-8 -*-
"""Build phone-landscape assets from the regenerated clay scenes (v3).

The regenerated images are 3:2, but a compact landscape phone shows only a
~2.49:1 band (the middle ~60% of the height). `cover` therefore clips anything
near the top or bottom of the frame. Instead of a runtime offset, the crop is
baked into each asset here:

  * the visible band is centred on the raccoon's measured bounding box;
  * the band is sized so the raccoon stays inside it with a little margin;
  * when the required band is wider than the source, the missing columns on the
    right are filled with the existing defocused-mirror fill (that area sits
    behind the card column on screen).

The 3:2 images used by iPad are written separately; this script only produces
the phone variants (`scene_*_phone.png`).
"""
import os
import numpy as np
from PIL import Image, ImageFilter

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(BASE, "..", ".."))
SCENES = os.path.join(ROOT, "assets", "scenes")
CLEAN = os.path.join(BASE, "new_scenes_clean")

VIEW_W, VIEW_H, BAR = 932, 430, 56
SCENE_H = VIEW_H - BAR
BAND_FACTOR = SCENE_H / VIEW_W          # ~0.4013

# top/bottom are the raccoon's vertical bounds in the ORIGINAL clean image.
# ratio = raccoon height as a share of the visible band (0.9 leaves ~5% margin
# above and below, which is enough to keep ears and feet clear).
SOURCES = {
    # x_shift moves the crop window right, so the subject sits further left.
    # ratio = share of the visible band occupied by the raccoon; 0.74 leaves
    # ~13% breathing room above and below instead of clipping ears/feet.
    "home":     dict(top=540,  bottom=1230, ratio=0.86, x_shift=400),
    "create":   dict(top=300,  bottom=1180, ratio=0.74),
    # library used to sit at 0.90, which made its raccoon bigger than every other
    # page and pushed the feet 12pt under the tab bar on a 874x402 phone.
    "library":  dict(top=200,  bottom=1100, ratio=0.80),
    # stories3.png has a tighter, higher subject: head ~17%, feet ~88%.
    "stories":  dict(top=210, bottom=1100, ratio=0.74, fill_x=1050, flat_fill=True),
    "record":   dict(top=290,  bottom=1000, ratio=0.74),
    "settings": dict(top=260,  bottom=960,  ratio=0.74),
}

MAX_W = 1600  # cap phone asset width to keep the app bundle small


def soften_edge(img, width=180, max_blur=30):
    """Gradually defocus the real right edge so the mirrored fill has no seam."""
    w, h = img.size
    width = min(width, w)
    levels = [0, max_blur * 0.4, max_blur * 0.75, max_blur]
    stack = [np.array(img.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
             for r in levels]
    x0 = w - width
    pos = np.linspace(0, len(levels) - 1, width)
    cols = np.array(img).astype(np.float32)
    for i in range(width):
        a = float(np.clip(pos[i], 0, len(levels) - 1))
        k = min(int(a), len(levels) - 2)
        f = a - k
        cols[:, x0 + i, :] = stack[k][:, x0 + i, :] * (1 - f) + stack[k + 1][:, x0 + i, :] * f
    return Image.fromarray(np.clip(cols, 0, 255).astype(np.uint8))


def pad_right(img, extra, source_x=None, flat=False, levels=(30, 44, 60, 78, 96)):
    """Extend the frame to the right with a heavily defocused clean strip.

    By default the right edge is mirrored. Scenes with a distinctive object at
    the edge (e.g. the beach umbrella) can pass source_x to sample an empty
    vertical strip instead. With flat=True, each row's median colour from that
    strip is repeated, which removes recognisable shapes entirely while keeping
    the sky/sea/sand bands aligned.
    """
    if extra <= 0:
        return img
    img = soften_edge(img)
    w, h = img.size
    if source_x is None:
        base = img.crop((max(0, w - extra), 0, w, h))
    else:
        strip_w = min(extra, max(1, w - source_x))
        if flat:
            strip = np.array(img.crop((source_x, 0, source_x + strip_w, h)))
            row_colour = np.median(strip, axis=1).astype(np.uint8)
            base = Image.fromarray(np.repeat(row_colour[:, None, :], strip_w, axis=1))
        else:
            base = img.crop((source_x, 0, source_x + strip_w, h))
    if base.width < extra:
        tiled = Image.new("RGB", (extra, h))
        x = 0
        while x < extra:
            tiled.paste(base, (x, 0))
            x += base.width
        base = tiled
    base = base.transpose(Image.FLIP_LEFT_RIGHT)
    stack = [np.array(base.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
             for r in levels]
    fill = np.zeros((h, extra, 3), np.float32)
    pos = np.linspace(0, len(stack) - 1, extra)
    for x in range(extra):
        i = min(int(pos[x]), len(stack) - 2)
        f = pos[x] - i
        fill[:, x, :] = stack[i][:, x, :] * (1 - f) + stack[i + 1][:, x, :] * f
    fill *= (1.0 - 0.05 * np.linspace(0, 1, extra) ** 2)[None, :, None]
    if flat:
        # Ease from the softened real edge into the uniform bands so the join
        # does not show up as a vertical colour step.
        edge = np.array(img)[:, w - 1, :].astype(np.float32)
        blend_w = min(extra, 420)
        if blend_w > 1:
            t = (np.linspace(0, 1, blend_w) ** 0.65)[None, :, None]
            fill[:, :blend_w, :] = edge[:, None, :] * (1 - t) + fill[:, :blend_w, :] * t
    fill += np.random.default_rng(5).normal(0, 1.0, (h, extra, 1))
    fill = Image.fromarray(np.clip(fill, 0, 255).astype(np.uint8))
    out = Image.new("RGB", (w + extra, h))
    out.paste(img, (0, 0))
    out.paste(fill, (w, 0))
    return out


def build(key):
    cfg = SOURCES[key]
    src = Image.open(os.path.join(CLEAN, key + ".png")).convert("RGB")
    sw, sh = src.size
    top, bottom = cfg["top"], cfg["bottom"]
    span = bottom - top

    band = span / cfg["ratio"]
    W = int(round(band / BAND_FACTOR))
    H = min(int(round(band * 1.32)), sh)
    crop_top = int(round((top + bottom) / 2 - H / 2))
    crop_top = max(0, min(crop_top, sh - H))

    sx = cfg.get("x_shift", 0)
    crop_w = min(W, sw - sx)
    tile = src.crop((sx, crop_top, sx + crop_w, crop_top + H))
    fill_x = cfg.get("fill_x")
    asset = pad_right(tile, W - crop_w,
                      source_x=(fill_x - sx) if fill_x is not None else None,
                      flat=bool(cfg.get("flat_fill")))

    if asset.width > MAX_W:
        nh = int(round(asset.height * MAX_W / asset.width))
        asset = asset.resize((MAX_W, nh), Image.Resampling.LANCZOS)

    out = os.path.join(SCENES, "scene_%s_phone.png" % key)
    asset.save(out, optimize=True)

    band_px = BAND_FACTOR * W
    band_top = (H - band_px) / 2
    head = (top - crop_top - band_top) / band_px
    foot = (band_top + band_px - (bottom - crop_top)) / band_px
    join = round(crop_w / W * 100) if W > crop_w else 100
    print("%-9s -> %dx%d  pad %4d (join @%d%%)  raccoon %.1f%% of band  head %.1f%% foot %.1f%%"
          % (key, W, H, W - crop_w, join, span / band_px * 100, head * 100, foot * 100))
    return out


if __name__ == "__main__":
    for k in SOURCES:
        build(k)
