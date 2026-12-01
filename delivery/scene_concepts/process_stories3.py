# -*- coding: utf-8 -*-
"""Rebuild the seaside stories scene from the user-supplied stories3.png.

The new render matches the mascot's rounded paw design (no pink toe pads).
This script removes the baked-in watermark, writes the 3:2 iPad asset, and
rebuilds the pre-cropped phone-landscape asset via build_phone_v3.
"""
import os
import sys
import numpy as np
from PIL import Image

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(BASE, "..", ".."))
SOURCE = r"D:\work\AI\Read Me To Sleep图\stories3.png"
CLEAN = os.path.join(BASE, "new_scenes_clean", "stories.png")
SCENES = os.path.join(ROOT, "assets", "scenes")

# The watermark occupies a fixed relative box in the bottom-right corner.
WM = dict(x0=0.910, x1=0.998, y0=0.905, y1=0.990)
FEATHER = 14
SOURCE_GAP = 6


def strip_watermark(img):
    """Replace the watermark with a feathered clean patch from its left."""
    w, h = img.size
    x0, y0 = int(w * WM["x0"]), int(h * WM["y0"])
    x1, y1 = int(w * WM["x1"]), int(h * WM["y1"])
    bw, bh = x1 - x0, y1 - y0
    sx0 = max(0, x0 - bw - SOURCE_GAP)
    patch = np.array(img.crop((sx0, y0, sx0 + bw, y1))).astype(np.float32)
    arr = np.array(img).astype(np.float32)

    fy = min(FEATHER, bh // 2)
    fx = min(FEATHER, bw // 2)
    my = np.ones(bh, np.float32)
    mx = np.ones(bw, np.float32)
    ry = np.linspace(0, 1, fy)
    rx = np.linspace(0, 1, fx)
    my[:fy] = ry
    my[-fy:] = ry[::-1]
    mx[:fx] = rx
    mx[-fx:] = rx[::-1]
    mask = (my[:, None] * mx[None, :])[:, :, None]

    arr[y0:y1, x0:x1] = arr[y0:y1, x0:x1] * (1 - mask) + patch * mask
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def write_ipad_asset(clean):
    """Crop the 3:2 render to exactly 3:2 and write the 1536x1024 asset."""
    w, h = clean.size
    target_w = int(round(h * 1.5))
    left = max(0, (w - target_w) // 2)
    tile = clean.crop((left, 0, left + target_w, h))
    asset = tile.resize((1536, 1024), Image.Resampling.LANCZOS)
    out = os.path.join(SCENES, "scene_stories_with_racco.png")
    asset.save(out, optimize=True)
    print("ipad asset ->", out, asset.size, "source crop left", left)


def main():
    raw = Image.open(SOURCE).convert("RGB")
    print("source", raw.size)
    clean = strip_watermark(raw)
    clean.save(CLEAN, optimize=True)
    print("clean source ->", CLEAN)
    write_ipad_asset(clean)

    sys.path.insert(0, BASE)
    import build_phone_v3
    build_phone_v3.build("stories")


if __name__ == "__main__":
    main()
