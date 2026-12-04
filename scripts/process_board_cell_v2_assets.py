#!/usr/bin/env python3
"""
棋盘格 v2 切图入库（牛皮纸锁定格 / 礼物钥匙格 / 粉薰衣草半露丝带）：
  白底洪水去背 → 裁透明边 → 补成正方形（少量留白）→ 256×256 → 调色板量化压缩

用法（仓库根）:
  /usr/bin/python3 scripts/process_board_cell_v2_assets.py \
      cell_locked=/path/a.jpg cell_key=/path/b.jpg cell_peek=/path/c.jpg

覆盖写入 minigame/images/ui/<name>.png；旧图先备份到 ../game_assets/huahua/assets/raw/board_cell_v1/。
原始生图归档到 ../game_assets/huahua/assets/raw/board_cell_v2/。
"""
from __future__ import annotations

import os
import shutil
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "minigame/images/ui")
RAW_V1 = os.path.join(REPO, "../game_assets/huahua/assets/raw/board_cell_v1")
RAW_V2 = os.path.join(REPO, "../game_assets/huahua/assets/raw/board_cell_v2")

sys.path.insert(0, os.path.join(REPO, "scripts"))
from process_quest_v2_assets import process_white_flood  # noqa: E402
from process_dressup_panel_shell_nb2 import crop_alpha_bbox  # noqa: E402

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

SIZE = 256
# 保留原画布构图（不裁边、不居中），如半露丝带须位于格子下部
NO_CROP = {"cell_peek"}
# 非正方形素材：name -> 目标宽度（保持原比例，不补方）
WIDE_SPECS: dict[str, int] = {
    "order_panel": 524,
}
# name -> (边缘留白比例, 整体 alpha 系数)
SPECS: dict[str, tuple[float, float]] = {
    "cell_locked": (0.015, 1.0),
    "cell_key": (0.015, 1.0),
    "cell_peek": (0.0, 1.0),
}


def to_square(img: Image.Image, margin: float) -> Image.Image:
    w, h = img.size
    side = int(round(max(w, h) * (1 + margin * 2)))
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - w) // 2, (side - h) // 2), img)
    return canvas.resize((SIZE, SIZE), Image.LANCZOS)


def main(argv: list[str]) -> int:
    pairs = [a.split("=", 1) for a in argv if "=" in a]
    if not pairs:
        print(__doc__)
        return 1
    os.makedirs(RAW_V1, exist_ok=True)
    os.makedirs(RAW_V2, exist_ok=True)
    for name, src in pairs:
        if name not in SPECS and name not in WIDE_SPECS:
            print(f"未知素材: {name}")
            return 1
        margin, alpha_k = SPECS.get(name, (0.0, 1.0))
        dst = os.path.join(OUT_DIR, f"{name}.png")
        bak = os.path.join(RAW_V1, f"{name}.png")
        if os.path.exists(dst) and not os.path.exists(bak):
            shutil.copy2(dst, bak)
        shutil.copy2(src, os.path.join(RAW_V2, f"{name}_v2_raw{os.path.splitext(src)[1]}"))

        img = process_white_flood(src)
        if name not in NO_CROP:
            img = crop_alpha_bbox(img, padding=0)
        if name in NO_CROP:
            img = img.resize((SIZE, SIZE), Image.LANCZOS)
        elif name in WIDE_SPECS:
            tw = WIDE_SPECS[name]
            img = img.resize((tw, round(img.height * tw / img.width)), Image.LANCZOS)
        else:
            img = to_square(img, margin)
        if alpha_k < 1:
            arr = np.array(img)
            arr[..., 3] = (arr[..., 3].astype(np.float32) * alpha_k).astype(np.uint8)
            img = Image.fromarray(arr, "RGBA")
        q = img.quantize(colors=256, method=Image.FASTOCTREE)
        q.save(dst, optimize=True)
        print(f"{name}: {dst} {os.path.getsize(dst)} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
