#!/usr/bin/env python3
"""
每日挑战 v2 版式预览（离线近似渲染，用于在没有真机时检查切图比例与排版）。
几何常量与 src/gameobjects/ui/QuestPanel.ts / kit/StandardPanelShell.ts 保持一致。
用法: /usr/bin/python3 scripts/preview_quest_v2.py out.jpg
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI = os.path.join(REPO, "minigame/subpkg_panels/images/ui")
MAIN_UI = os.path.join(REPO, "minigame/images/ui")
FONT = os.path.join(REPO, "platform/taptap/fonts/HuahuaUI.ttf")

W, H = 750, 1624
SAFE_TOP = 88


def load(name, folder=UI):
    p = os.path.join(folder, name + ".png")
    return Image.open(p).convert("RGBA") if os.path.exists(p) else None


def font(sz):
    return ImageFont.truetype(FONT, sz)


def hslice(im, w, h, lcap, rcap):
    s = h / im.height
    l = round(im.height * lcap)
    r = round(im.height * rcap)
    lw, rw = round(l * s), round(r * s)
    out = Image.new("RGBA", (w, h))
    out.alpha_composite(im.crop((0, 0, l, im.height)).resize((lw, h)), (0, 0))
    mid = im.crop((l, 0, im.width - r, im.height)).resize((max(1, w - lw - rw + 2), h))
    out.alpha_composite(mid, (lw - 1, 0))
    out.alpha_composite(im.crop((im.width - r, 0, im.width, im.height)).resize((rw, h)), (w - rw, 0))
    return out


def vshell(im, w, h):
    s = w / 520
    top_h, bot_h = round(140 * s), round(103 * s)
    out = Image.new("RGBA", (w, h))
    out.alpha_composite(im.crop((0, 0, 520, 140)).resize((w, top_h)), (0, 0))
    out.alpha_composite(im.crop((0, 140, 520, 600)).resize((w, h - top_h - bot_h + 2)), (0, top_h - 1))
    out.alpha_composite(im.crop((0, 600, 520, 703)).resize((w, bot_h)), (0, h - bot_h))
    return out


def icon(name, side, folder=UI):
    im = load(name, folder)
    if im is None:
        return None
    k = side / max(im.size)
    return im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))))


def paste_center(dst, im, cx, cy, alpha=1.0):
    if im is None:
        return
    if alpha < 1:
        a = im.split()[3].point(lambda v: int(v * alpha))
        im = im.copy()
        im.putalpha(a)
    dst.alpha_composite(im, (round(cx - im.width / 2), round(cy - im.height / 2)))


def text(d, xy, s, sz, fill, anchor="la", stroke=0, stroke_fill=None):
    d.text(xy, s, font=font(sz), fill=fill, anchor=anchor, stroke_width=stroke, stroke_fill=stroke_fill)


def bar(dst, x, y, w, h, p, fill, label=None):
    track = load("quest_v2_progress_track")
    dst.alpha_composite(hslice(track, w, h, 0.5, 0.5), (x, y))
    d = ImageDraw.Draw(dst)
    inset = max(2, round(h * 0.16))
    ih = h - inset * 2
    if p > 0:
        fw = max(ih, (w - inset * 2) * p)
        d.rounded_rectangle((x + inset, y + inset, x + inset + fw, y + inset + ih), radius=ih / 2, fill=fill)
    if label:
        text(d, (x + w / 2, y + h / 2), label, max(13, round(h * 0.66)), "white", "mm", 2, (93, 64, 55))


def main(out):
    bg = Image.new("RGBA", (W, H), (60, 52, 58, 255))
    panel_w = 700
    s = panel_w / 520
    content_left = round(34 * s) + 10
    cw = panel_w - content_left * 2
    content_top = round(112 * s) + 10
    bottom_pad = round(48 * s) + 12
    max_panel_h = min(1200, H - SAFE_TOP - 36)
    content_h = max(560, max_panel_h - (content_top + bottom_pad))
    panel_h = content_top + content_h + bottom_pad
    px = (W - panel_w) // 2
    py = round(H / 2 + SAFE_TOP * 0.25 - panel_h / 2)
    bg.alpha_composite(vshell(load("settings_panel_shell_nb2"), panel_w, panel_h), (px, py))
    d = ImageDraw.Draw(bg)
    text(d, (W / 2, py + 52 * s), "每日挑战", 34, (74, 55, 40), "mm", 3, (255, 252, 245))
    ox, oy = px + content_left, py + content_top

    # header
    HEADER_H = 140
    bg.alpha_composite(hslice(load("quest_v2_header_card"), cw, HEADER_H, 0.45, 0.45), (ox, oy))
    text(d, (ox + 30, oy + 20), "今日完成 6/8", 26, (74, 55, 40))
    bar(bg, ox + 30, oy + 62, round(cw * 0.56), 24, 0.75, (127, 211, 168), "75%")
    paste_center(bg, icon("daily_challenge_countdown_stopwatch_nb2", 28), ox + 30 + 14, oy + 102)
    text(d, (ox + 30 + 34, oy + 102), "07:38:10 后刷新", 18, (138, 111, 92), "lm")
    paste_center(bg, icon("quest_v2_gift_closed", 108), ox + cw - 92, oy + HEADER_H / 2)
    paste_center(bg, icon("icon_energy", 34, MAIN_UI), ox + cw - 92 + 34, oy + HEADER_H / 2 + 36)

    # list
    y = oy + HEADER_H + 14
    weekly_top = oy + content_h - 76 - 156
    card_h = 100
    rows = [
        ("quest_v2_icon_merge", "合成 100 次", 1.0, "100/100", "ready"),
        ("quest_v2_icon_flower_coin", "收集 1500 花愿", 0.6, "900/1500", "prog"),
        ("quest_v2_icon_order", "完成 8 个订单", 0.4, "3/8", "prog"),
        ("icon_gem", "消耗 5 钻石", 0.2, "1/5", "prog"),
        ("quest_v2_icon_merge", "合成 50 次", 1.0, "50/50", "done"),
        ("quest_v2_icon_order", "完成 15 个订单", 0.1, "2/15", "prog"),
    ]
    list_layer = Image.new("RGBA", (W, H))
    ld = ImageDraw.Draw(list_layer)
    for ic, title, p, lab, st in rows:
        card = hslice(load("quest_v2_task_card_ready" if st == "ready" else "quest_v2_task_card"), cw, card_h, 1.15, 0.45)
        layer = Image.new("RGBA", (cw, card_h))
        layer.alpha_composite(card, (0, 0))
        cd = ImageDraw.Draw(layer)
        folder = MAIN_UI if ic == "icon_gem" else UI
        paste_center(layer, icon(ic, card_h * 0.5, folder), round(card_h * 0.46), round(card_h * 0.47))
        tx = round(card_h * 1.16)
        text(cd, (tx, round(card_h * 0.16)), title, 22, (74, 55, 40))
        bw = max(120, cw - tx - 128 - 12)
        bar(layer, tx, round(card_h * 0.58), bw, 22, p, (127, 211, 168), lab)
        rcx = cw - 64 - 8
        if st != "done":
            tag = "+15积分"
            tw = cd.textlength(tag, font=font(14)) + 18
            cd.rounded_rectangle((cw - 14 - tw, 4, cw - 14, 26), radius=11, fill=(255, 233, 194), outline=(245, 194, 122))
            text(cd, (cw - 14 - tw + 9, 6), tag, 14, (178, 106, 0))
        if st == "ready":
            btn = load("deco_card_btn_3")
            bh = 48
            b = btn.resize((max(104, round(btn.width / btn.height * bh)), bh))
            paste_center(layer, b, rcx, card_h / 2 + 6)
            text(cd, (rcx, card_h / 2 + 5), "领取", 21, "white", "mm", 2, (51, 51, 51))
        elif st == "done":
            paste_center(layer, icon("quest_v2_claimed_stamp", 64), rcx, card_h / 2)
        else:
            cd.rounded_rectangle((rcx - 32, card_h / 2 + 6 - 32, rcx + 32, card_h / 2 + 6 + 32), radius=14, fill=(255, 244, 226), outline=(232, 211, 180), width=2)
            paste_center(layer, icon("icon_energy", 46, MAIN_UI), rcx, card_h / 2 + 6)
        if st == "done":
            layer.putalpha(layer.split()[3].point(lambda v: int(v * 0.62)))
        list_layer.alpha_composite(layer, (ox, y))
        y += card_h + 12
    clip = Image.new("L", (W, H), 0)
    ImageDraw.Draw(clip).rectangle((ox - 8, oy + HEADER_H + 14, ox + cw + 8, weekly_top - 14 + 6), fill=255)
    bg.paste(list_layer, (0, 0), Image.composite(list_layer.split()[3], Image.new("L", (W, H), 0), clip))

    # weekly
    bg.alpha_composite(hslice(load("quest_v2_weekly_card"), cw, 156, 0.45, 0.45), (ox, weekly_top))
    d = ImageDraw.Draw(bg)
    text(d, (ox + 28, weekly_top + 16), "本周积分 75/600", 21, (74, 55, 40))
    text(d, (ox + cw - 28, weekly_top + 20), "2天7小时后重置", 17, (138, 111, 92), "ra")
    tx, tw, ty = ox + 34, cw - 56 - 34, weekly_top + 76
    bar(bg, tx, ty - 12, tw, 24, 75 / 600, (255, 201, 74))
    d = ImageDraw.Draw(bg)
    for thr in (120, 240, 400, 600):
        cx = min(tx + tw * thr / 600, tx + tw - 6)
        d.rounded_rectangle((cx - 28, ty - 28, cx + 28, ty + 28), radius=14, fill=(255, 251, 243), outline=(217, 203, 232), width=3)
        text(d, (cx, ty + 34), str(thr), 17, (74, 55, 40), "mt")

    btn = load("game_club_btn_amber_nb2")
    bh = 64
    b = btn.resize((max(260, round(btn.width / btn.height * bh)), bh))
    paste_center(bg, b, W / 2, oy + content_h - 76 / 2 + 4)
    text(d, (W / 2, oy + content_h - 76 / 2 + 2), "一键领取", 26, "white", "mm", 4, (138, 75, 0))

    bg.convert("RGB").save(out, quality=88)
    print("preview ->", out, "panel_h", panel_h, "content_h", content_h, "list_h", weekly_top - 14 - (oy + HEADER_H + 14))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/quest_v2_preview.jpg")
