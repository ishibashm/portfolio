#!/usr/bin/env python3
"""public/ogp.png（サイト共通の共有カード 1200x630）を C 案で作り直す。

ホーム・/houi・/guide・/blog 一覧など、頁ごとの opengraph-image が無い頁が
使う共通の画像。見た目は src/lib/og/card.tsx（next/og で描く頁ごとの画像）と
同じ C 案（紺の帯と明朝体）に揃える。

    python3 scripts/build_ogp.py

必要なもの: Pillow（libraqm 付き）, src/lib/og/ の同梱フォント。
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W, H = 1200, 630
OUT = ROOT / "public" / "ogp.png"

# 帯の左のカテゴリ。共通画像なので、サイト全体の主題を出す。
CATEGORY = "引越しの方位と家賃相場"
SITE = "Cloud Palette"
# SITE_TAGLINE「引越し先を方位と家賃相場で比較して決める」を 2 行に割る
TITLE = ["引越し先を方位と", "家賃相場で比較して決める"]
SUB = "九星気学の方位と家賃相場を、同じ基準で比べます。"

BG = "#faf7f5"
NAVY = "#1e3a6e"
CRIMSON = "#af3950"
SUB_COLOR = "#57534e"
PAD_X = 80

SERIF = ROOT / "src" / "lib" / "og" / "NotoSerifJP-Bold.subset.otf"
SANS = ROOT / "src" / "lib" / "og" / "NotoSansJP-Bold.ttf"


def draw_tracked(draw, xy, text, fnt, fill, tracking, anchor_right=None):
    widths = [draw.textlength(ch, font=fnt) for ch in text]
    total = sum(widths) + tracking * max(0, len(text) - 1)
    x, y = xy
    if anchor_right is not None:
        x = anchor_right - total
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=fnt, fill=fill, anchor="lm")
        x += w + tracking


def main():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # 上の紺の帯
    d.rectangle([0, 0, W, 103], fill=NAVY)
    draw_tracked(d, (PAD_X, 52), CATEGORY, ImageFont.truetype(str(SANS), 36), BG, 2)
    draw_tracked(d, (0, 52), SITE, ImageFont.truetype(str(SANS), 30), BG, 2, anchor_right=W - PAD_X)

    # 題・紅の線・補足を、帯と下の線の間で上下中央に置く
    title_font = ImageFont.truetype(str(SERIF), 72)
    line_h = 72 * 1.32
    block_h = line_h * len(TITLE) + 36 + 6 + 26 + 36 * 1.2
    top = 104 + ((H - 14 - 104) - block_h) / 2
    for i, line in enumerate(TITLE):
        draw_tracked(d, (PAD_X, top + line_h * i + line_h / 2), line, title_font, NAVY, 2)
    rule_y = top + line_h * len(TITLE) + 36
    d.rectangle([PAD_X, rule_y, PAD_X + 119, rule_y + 5], fill=CRIMSON)
    sub_font = ImageFont.truetype(str(SANS), 36)
    d.text((PAD_X, rule_y + 6 + 26 + 36 * 0.6), SUB, font=sub_font, fill=SUB_COLOR, anchor="lm")
    if PAD_X + d.textlength(SUB, font=sub_font) > W - PAD_X:
        raise SystemExit("補足が右の余白を越えます")

    # 下の紺の線
    d.rectangle([0, H - 14, W, H - 1], fill=NAVY)

    img = img.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    img.save(OUT, optimize=True)
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
