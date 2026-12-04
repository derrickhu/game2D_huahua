#!/usr/bin/env python3
"""
每日挑战 v2 切图入库：
  - 绿幕素材（卡片 / 轨道）：四边洪水去绿 + 去绿边 → 裁透明边 → 限宽
  - 白底素材（图标 / 礼盒 / 印章）：rembg -m birefnet-general → 裁透明边 → 限宽

用法（仓库根）:
  /usr/bin/python3 scripts/process_quest_v2_assets.py task_card=/path/a.jpg header_card=/path/b.jpg ...
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "minigame/subpkg_panels/images/ui")

sys.path.insert(0, os.path.join(REPO, "scripts"))
from process_dressup_panel_shell_nb2 import (  # noqa: E402
    crop_alpha_bbox,
    defringe_green_edge,
    despill_green_fringe,
    matte_green_screen,
)

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

REMBG = os.path.expanduser("~/Library/Python/3.9/bin/rembg")

# name -> (mode, max_width)
SPECS: dict[str, tuple[str, int]] = {
    "task_card": ("green", 680),
    "task_card_ready": ("green", 680),
    "header_card": ("green", 680),
    "weekly_card": ("green", 680),
    "progress_track": ("green", 640),
    "icon_merge": ("white", 160),
    "icon_order": ("white", 160),
    "icon_flower_coin": ("white", 160),
    "gift_closed": ("white", 220),
    "gift_open": ("white", 220),
    "claimed_stamp": ("white", 128),
}


def process_green(src: str) -> Image.Image:
    im = matte_green_screen(Image.open(src))
    arr = np.array(im, dtype=np.uint8)
    despill_green_fringe(arr)
    defringe_green_edge(arr)
    return Image.fromarray(arr, "RGBA")


def process_white(src: str) -> Image.Image:
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "cut.png")
        subprocess.run([REMBG, "i", "-m", "birefnet-general", src, out], check=True)
        return Image.open(out).convert("RGBA")


def process_white_flood(src: str) -> Image.Image:
    """快速白底去背（有描边的小图标适用）：从四边洪水找出与外部连通的近白像素，边缘按白度做软 alpha。"""
    rgb = np.array(Image.open(src).convert("RGB"), dtype=np.int16)
    h, w, _ = rgb.shape
    whiteness = rgb.min(axis=2)
    near_white = whiteness >= 232
    region = np.zeros((h, w), dtype=bool)
    region[0, :] = near_white[0, :]
    region[-1, :] = near_white[-1, :]
    region[:, 0] |= near_white[:, 0]
    region[:, -1] |= near_white[:, -1]
    while True:
        grown = region.copy()
        grown[1:, :] |= region[:-1, :]
        grown[:-1, :] |= region[1:, :]
        grown[:, 1:] |= region[:, :-1]
        grown[:, :-1] |= region[:, 1:]
        grown &= near_white
        if np.array_equal(grown, region):
            break
        region = grown
    alpha = np.full((h, w), 255, dtype=np.int16)
    alpha[region] = 0
    # 外部区域外扩 2px 的过渡带：越白越透明
    band = region.copy()
    for _ in range(2):
        b = band.copy()
        b[1:, :] |= band[:-1, :]
        b[:-1, :] |= band[1:, :]
        b[:, 1:] |= band[:, :-1]
        b[:, :-1] |= band[:, 1:]
        band = b
    edge = band & ~region
    soft = np.clip((255 - whiteness) * 255 // 60, 0, 255)
    alpha[edge] = np.minimum(alpha[edge], soft[edge])
    out = np.dstack([rgb.astype(np.uint8), alpha.astype(np.uint8)])
    return Image.fromarray(out, "RGBA")


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 1
    fast_white = "--fast-white" in argv
    argv = [a for a in argv if a != "--fast-white"]
    for pair in argv:
        name, _, src = pair.partition("=")
        if name not in SPECS or not os.path.isfile(src):
            print(f"跳过：{pair}", file=sys.stderr)
            continue
        mode, max_w = SPECS[name]
        if mode == "green":
            im = process_green(src)
        elif fast_white:
            im = process_white_flood(src)
        else:
            im = process_white(src)
        im = crop_alpha_bbox(im, padding=4)
        if im.width > max_w:
            ratio = max_w / im.width
            im = im.resize((max_w, max(1, round(im.height * ratio))), Image.Resampling.LANCZOS)
        out = os.path.join(OUT_DIR, f"quest_v2_{name}.png")
        im.save(out, "PNG", optimize=True)
        print(f"OK {name} -> {out} {im.size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
