#!/usr/bin/env python3
"""
首次合成「新解锁」弹窗 v2 切图入库：
  - 白底素材（card / title_banner / pedestal / petal）：四边洪水去白 → 裁透明边 → 限宽 → 调色板量化
  - 黑底光效（rays / glow / sparkle）：亮度 → alpha，RGB 统一暖白金色，再乘径向衰减避免旋转露方边

用法（仓库根）:
  /usr/bin/python3 scripts/process_unlock_v2_assets.py card=/a.jpg rays=/b.jpg ...

输出 minigame/subpkg_panels/images/ui/unlock_v2_<name>.png；原图归档 ../game_assets/huahua/assets/raw/unlock_v2/。
"""
from __future__ import annotations

import os
import shutil
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "minigame/subpkg_panels/images/ui")
RAW_DIR = os.path.join(REPO, "../game_assets/huahua/assets/raw/unlock_v2")

sys.path.insert(0, os.path.join(REPO, "scripts"))
from process_quest_v2_assets import process_white_flood  # noqa: E402
from process_dressup_panel_shell_nb2 import crop_alpha_bbox  # noqa: E402

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

# name -> (mode, max_width, light_rgb)
SPECS: dict[str, tuple[str, int, tuple[int, int, int] | None]] = {
    "flower_pink": ("white", 96, None),
    "flower_white": ("white", 96, None),
    "flower_lavender": ("white", 96, None),
    "title_banner": ("white", 640, None),
    "pedestal": ("white", 360, None),
    "petal": ("white", 64, None),
    "rays": ("light", 384, (255, 234, 184)),
    "glow": ("light", 160, (255, 242, 210)),
    "sparkle": ("light", 128, (255, 249, 228)),
}


def process_light(src: str, size: int, rgb: tuple[int, int, int]) -> Image.Image:
    im = Image.open(src).convert("RGB")
    side = min(im.size)
    left = (im.width - side) // 2
    top = (im.height - side) // 2
    im = im.crop((left, top, left + side, top + side)).resize((size, size), Image.LANCZOS)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    lum = arr.max(axis=2)
    # 压掉黑底噪点
    lum = np.clip((lum - 0.06) / 0.94, 0, 1)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    c = (size - 1) / 2
    r = np.sqrt((xx - c) ** 2 + (yy - c) ** 2) / (size / 2)
    # r<0.78 不衰减，0.78~1.0 平滑降到 0
    t = np.clip((r - 0.78) / 0.22, 0, 1)
    fall = 1 - t * t * (3 - 2 * t)
    alpha = (lum * fall * 255).astype(np.uint8)
    out = np.zeros((size, size, 4), dtype=np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = rgb
    out[..., 3] = alpha
    return Image.fromarray(out, "RGBA")


def main(argv: list[str]) -> int:
    pairs = [a.split("=", 1) for a in argv if "=" in a]
    if not pairs:
        print(__doc__)
        return 1
    os.makedirs(RAW_DIR, exist_ok=True)
    for name, src in pairs:
        if name not in SPECS:
            print(f"未知素材: {name}")
            return 1
        mode, max_w, rgb = SPECS[name]
        shutil.copy2(src, os.path.join(RAW_DIR, f"unlock_v2_{name}_raw{os.path.splitext(src)[1]}"))
        dst = os.path.join(OUT_DIR, f"unlock_v2_{name}.png")
        if mode == "light":
            img = process_light(src, max_w, rgb)
            # 存纯白 RGBA（RGB 恒定几乎不占体积），暖金色由代码 Sprite.tint 给出；保留完整 256 级 alpha
            a = np.asarray(img)[..., 3]
            w = np.full_like(a, 255)
            img = Image.fromarray(np.dstack([w, w, w, a]), "RGBA")
            img.save(dst, optimize=True)
        else:
            img = crop_alpha_bbox(process_white_flood(src), padding=0)
            if img.width > max_w:
                img = img.resize((max_w, round(img.height * max_w / img.width)), Image.LANCZOS)
            img.quantize(colors=256, method=Image.FASTOCTREE).save(dst, optimize=True)
        print(f"{name}: {dst} {img.size} {os.path.getsize(dst)} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
