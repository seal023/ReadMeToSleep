# -*- coding: utf-8 -*-
"""Build phone-landscape scene assets that need no runtime cropping.

Why: the shipped scenes are 3:2, but an iPhone 16 Pro landscape scene area is
about 2.49:1. `cover` therefore keeps only the middle ~60% of the image height,
which clips whatever sits high or low (raccoon ears / feet). Instead of moving a
single global offset around, the crop is baked into the asset per page:

  * the raccoon is placed at a fixed share of the height that will actually be
    visible (band = scene_h * asset_w / scene_w), so head and feet always clear;
  * the crop offset centres it inside that band;
  * when the asset has to be wider than the 1536px source, the extra width is
    filled with a smoothed gradient of the right edge, which sits under the card
    column and is invisible;
  * a page whose subject sits too low can first gain extra ground by mirroring
    the last rows.

Result: `resizeMode=cover` on the phone shows the whole raccoon with clear
ground below its feet on every page, with no per-page offsets in the app.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(BASE, "..", ".."))
SCENES = os.path.join(ROOT, "assets", "scenes")

# Viewport used for the maths: iPhone 16 Pro landscape 932x430, tab bar 56.
VIEW_W, VIEW_H, BAR = 932, 430, 56
SCENE_H = VIEW_H - BAR                  # 374
BAND_FACTOR = SCENE_H / VIEW_W          # band_px = BAND_FACTOR * asset_w

# page: dict(src, top, bottom, ratio, extra_bottom, max_bottom, x_shift, color)
#   top/bottom  : raccoon bounding rows in the source (measured on a 0-100% grid)
#   ratio       : desired raccoon height as a share of the visible band
#   extra_bottom: extra ground to add by mirroring the last rows
#   max_bottom  : never use rows below this (keeps the generator watermark out)
#   x_shift     : crop window offset to the right; the subject therefore sits
#                 further left on screen (the asset width is unchanged)
#   color       : saturation/punch boost applied to the raccoon only
SOURCES = {
    "home": dict(src="assets/scenes/scene_home_with_racco.png", top=317, bottom=655,
                 ratio=0.70, x_shift=128, color_box=(240, 310, 640, 665)),
    "create": dict(src="assets/scenes/scene_create_with_racco.png", top=287, bottom=840,
                   ratio=0.70),
    "library": dict(src="delivery/scene_concepts/regen13/Use_the_raccoon_in_image1_as_t_2026-11-28T06-35-50.png",
                    top=368, bottom=921, ratio=0.70),
    "stories": dict(src="delivery/scene_concepts/regen11/Keep_EXACTLY_the_same_SMALL_ra_2026-11-28T04-00-17.png",
                    top=450, bottom=859, ratio=0.70),
    "record": dict(src="delivery/scene_concepts/regen11/Keep_EXACTLY_the_same_SMALL_ra_2026-11-28T03-57-53.png",
                   top=614, bottom=982, ratio=0.70),
    "settings": dict(src="delivery/scene_concepts/regen16/Use_the_raccoon_in_image1_as_t_2026-11-28T06-57-46.png",
                     top=367, bottom=900, ratio=0.78, extra_bottom=200, max_bottom=950,
                     align="bottom",
                     ground_patch=(950, 900, 1250, 1000),
                     x_shift=180, color=0.55, color_box=(345, 330, 815, 905)),
}


def _grade(img, amount, punch=1.0, warm=1.0):
    h, s, v = img.convert("HSV").split()
    s = s.point(lambda p: min(255, int(p * (1.0 + amount))))
    v = v.point(lambda p: max(0, min(255, int(128 + (p - 128) * (1.0 + punch)))))
    out = Image.merge("HSV", (h, s, v)).convert("RGB")
    if warm != 1.0:
        r, g, b = out.split()
        r = r.point(lambda p: min(255, int(p * warm)))
        b = b.point(lambda p: int(p / warm))
        out = Image.merge("RGB", (r, g, b))
    return out


def vibrance(img, box, amount, feather=150):
    """Make the subject's colour richer without a visible patch.

    A hard-edged region grade left a rectangle in the sand, so the colour is
    pushed in two layers: a very gentle full-frame lift (invisible on its own)
    plus a stronger pass under a heavily feathered ellipse centred on the
    raccoon. The falloff is ~2x the ellipse radius, so the transition spreads
    over hundreds of pixels and reads as light falloff, not as an edit.
    """
    img = _grade(img, amount * 0.28, punch=0.012, warm=1.005)
    region = img.copy()
    graded = _grade(img, amount, punch=0.05, warm=1.03)
    mask = Image.new("L", img.size, 0)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    rx, ry = (box[2] - box[0]) / 2 * 1.15, (box[3] - box[1]) / 2 * 1.10
    ImageDraw.Draw(mask).ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(feather))
    return Image.composite(graded, region, mask)


def add_ground(img, extra, patch=None, fade=55):
    """Gain ground clearance below the subject.

    Mirroring the last rows also mirrored the raccoon, which put a ghost copy at
    the bottom of the frame, and stretching the last rows cut the plants off in
    a hard horizontal line. Instead a clean sand patch from the source is
    stretched to the missing height, feathered into the frame and darkened
    slightly so it reads as foreground shadow.
    """
    if extra <= 0 or patch is None:
        return img
    w, h = img.size
    sand = patch.resize((w, extra), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(1.0))
    # Match the first fill row to the last real row, then decay the correction
    # back to neutral. A single global gain still left a visible step in tone,
    # which read as a horizon line across the sand.
    top_real = np.array(img.crop((300, h - 1, min(w - 200, 1400), h))).astype(np.float32).mean((0, 1))
    top_fill = np.array(sand.crop((300, 0, min(w - 200, 1400), 1))).astype(np.float32).mean((0, 1))
    gain = np.clip(top_real / np.maximum(top_fill, 1.0), 0.8, 1.25)
    decay = 1.0 + (gain[None, None, :] - 1.0) * np.linspace(1.0, 0.0, extra)[:, None, None]
    arr = np.array(sand).astype(np.float32) * decay
    arr *= np.linspace(1.0, 0.95, extra)[:, None, None]      # slight foreground shade
    arr += np.random.default_rng(7).normal(0, 1.1, (extra, w, 1))
    sand = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

    out = Image.new("RGB", (w, h + extra))
    out.paste(img, (0, 0))
    out.paste(sand, (0, h))
    # crossfade the join: blend the fill's first rows with the real last rows
    # (paste-with-mask alone was blending against the canvas' black baseline,
    # which drew a dark band right under the seam)
    fade = min(fade, extra)
    top = np.array(out.crop((0, h - fade, w, h))).astype(np.float32)
    cur = np.array(out.crop((0, h, w, h + fade))).astype(np.float32)
    wt = np.linspace(0.0, 1.0, fade)[:, None, None]
    out.paste(Image.fromarray(np.clip(top * (1 - wt) + cur * wt, 0, 255).astype(np.uint8)), (0, h))
    return out


def soften_edge(img, width=210, max_blur=38):
    """Ramp a horizontal blur into the right edge of the real pixels.

    Whatever fill follows, the seam stays visible while the frame ends on a
    sharp, recognisable shape. Blurring the last `width` columns progressively
    makes the edge dissolve into fog first, so the fill only has to continue a
    texture, not a silhouette.
    """
    w, h = img.size
    width = min(width, w)
    levels = [0, max_blur * 0.35, max_blur * 0.7, max_blur]
    stack = [np.array(img.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) for r in levels]
    x0 = w - width
    pos = np.linspace(0, len(levels) - 1, width)
    cols = np.array(img).astype(np.float32)
    for i in range(width):
        a = np.clip(pos[i] - 0.0, 0, len(levels) - 1)
        k = min(int(a), len(levels) - 2)
        f = a - k
        cols[:, x0 + i, :] = stack[k][:, x0 + i, :] * (1 - f) + stack[k + 1][:, x0 + i, :] * f
    return Image.fromarray(np.clip(cols, 0, 255).astype(np.uint8))


def pad_right(img, extra, levels=(34, 50, 68, 86, 100)):
    """Extend the frame to the right with a mirrored, heavily defocused fill.

    Earlier attempts each left something visible: a per-row gradient read as a
    smear with a hard edge, a stretched slice ended the rock in a line, and a
    sharp mirror turned the rock into a symmetric "butterfly". Here the real edge
    is softened first (see `soften_edge`), then mirrored and blurred further, so
    the join continues a texture instead of duplicating a shape. The mirror only
    samples the last `extra` columns, which never contain the subject.
    """
    if extra <= 0:
        return img
    img = soften_edge(img)
    w, h = img.size
    base = img.crop((max(0, w - extra), 0, w, h))
    if base.width < extra:
        tiled = Image.new("RGB", (extra, h))
        x = 0
        while x < extra:
            tiled.paste(base, (x, 0))
            x += base.width
        base = tiled
    base = base.transpose(Image.FLIP_LEFT_RIGHT)
    stack = [np.array(base.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) for r in levels]

    fill = np.zeros((h, extra, 3), np.float32)
    pos = np.linspace(0, len(stack) - 1, extra)
    for x in range(extra):
        i = min(int(pos[x]), len(stack) - 2)
        f = pos[x] - i
        fill[:, x, :] = stack[i][:, x, :] * (1 - f) + stack[i + 1][:, x, :] * f

    shade = 1.0 - 0.05 * np.linspace(0, 1, extra) ** 2
    fill *= shade[None, :, None]
    fill += np.random.default_rng(5).normal(0, 1.0, (h, extra, 1))
    fill = Image.fromarray(np.clip(fill, 0, 255).astype(np.uint8))

    out = Image.new("RGB", (w + extra, h))
    out.paste(img, (0, 0))
    out.paste(fill, (w, 0))
    return out


def build(key):
    cfg = SOURCES[key]
    orig = Image.open(os.path.join(ROOT, cfg["src"])).convert("RGB")
    src = orig
    sw, sh = src.size
    ctop, cbot = cfg["top"], cfg["bottom"]

    patch = orig.crop(cfg["ground_patch"]) if cfg.get("ground_patch") else None
    max_bottom = cfg.get("max_bottom")
    if max_bottom:
        src = src.crop((0, 0, sw, max_bottom))
        sh = max_bottom
    src = add_ground(src, cfg.get("extra_bottom", 0), patch)
    sh = src.size[1]

    span = cbot - ctop
    band = span / cfg["ratio"]
    W = int(round(band / BAND_FACTOR))
    H = min(int(round(band * 1.35)), sh)
    if cfg.get("align") == "bottom" and max_bottom:
        # Pin the visible band's bottom edge to the last clean row so the extra
        # ground needed by the taller asset falls outside the visible band
        # (cover crops it away), instead of showing a synthetic sand seam.
        crop_top = int(round(max_bottom - (H + band) / 2))
    else:
        crop_top = int(round((ctop + cbot) / 2 - H / 2))
    crop_top = max(0, min(crop_top, sh - H))
    sx = cfg.get("x_shift", 0)
    crop_w = min(W, sw - sx)
    tile = src.crop((sx, crop_top, sx + crop_w, crop_top + H))

    if cfg.get("color") and cfg.get("color_box"):
        bx = [cfg["color_box"][0] - sx, cfg["color_box"][1] - crop_top,
              cfg["color_box"][2] - sx, cfg["color_box"][3] - crop_top]
        tile = vibrance(tile, bx, cfg["color"])

    asset = pad_right(tile, W - crop_w)

    out = os.path.join(SCENES, "scene_%s_phone.png" % key)
    asset.save(out)

    band_px = BAND_FACTOR * W
    band_top = (H - band_px) / 2
    head_m = (ctop - crop_top - band_top) / band_px
    foot_m = (band_top + band_px - (cbot - crop_top)) / band_px
    join = round(crop_w / W * 100) if W > crop_w else 100
    cx = cfg.get("color_box")
    cx_note = ""
    if cx:
        centre = ((cx[0] + cx[2]) / 2 - sx) / W * 100
        cx_note = " raccoon centre at %4.1f%% of screen width" % centre
    print(f"{key:9s} -> {W}x{H} shift {sx:4d} pad {W - crop_w:4d} (join at {join}% of width) | "
          f"raccoon {span / band_px * 100:5.1f}% of band | head {head_m * 100:4.1f}% "
          f"foot {foot_m * 100:4.1f}%{cx_note}")
    return out


if __name__ == "__main__":
    for k in SOURCES:
        build(k)
