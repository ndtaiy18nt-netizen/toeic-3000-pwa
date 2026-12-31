from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)

NAVY = (15, 76, 129, 255)      # #0F4C81
NAVY_MID = (29, 100, 163, 255) # #1D64A3
WHITE = (255, 255, 255, 255)
AMBER = (217, 119, 6, 255)     # #D97706
SLATE = (203, 213, 225, 255)   # #CBD5E1


def load_font(size: int):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def render_icon(size: int, maskable: bool = False, rounded: bool = True) -> Image.Image:
    # Supersample 2x for crisp anti-aliased edges
    ss = size * 2
    img = Image.new("RGBA", (ss, ss), NAVY if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if not maskable:
        radius = int(ss * 0.22) if rounded else 0
        draw.rounded_rectangle([0, 0, ss - 1, ss - 1], radius=radius, fill=NAVY)

    # Inner card dimensions (maskable keeps extra safe zone ~20%)
    scale = 0.56 if maskable else 0.64
    card_w = int(ss * scale)
    card_h = int(ss * scale)
    cx, cy = ss // 2, ss // 2

    # Back tilted card layer
    layer = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    bx0 = cx - int(card_w * 0.49)
    by0 = cy - int(card_h * 0.52)
    bx1 = cx + int(card_w * 0.49)
    by1 = cy + int(card_h * 0.48)
    ld.rounded_rectangle([bx0, by0, bx1, by1], radius=int(card_w * 0.16), fill=NAVY_MID)
    layer = layer.rotate(7, resample=Image.BICUBIC, center=(cx, cy))
    img = Image.alpha_composite(img, layer)
    draw = ImageDraw.Draw(img)

    # Front white flashcard
    x0 = cx - card_w // 2
    y0 = cy - card_h // 2
    x1 = cx + card_w // 2
    y1 = cy + card_h // 2
    draw.rounded_rectangle([x0, y0, x1, y1], radius=int(card_w * 0.17), fill=WHITE)

    # Amber accent bar at top left of card
    pad_x = int(card_w * 0.14)
    bar_h = max(4, int(card_h * 0.085))
    draw.rounded_rectangle(
        [x0 + pad_x, y0 + int(card_h * 0.14), x0 + pad_x + int(card_w * 0.34), y0 + int(card_h * 0.14) + bar_h],
        radius=bar_h // 2,
        fill=AMBER,
    )

    # Center "T3" mark
    font = load_font(int(card_h * 0.46))
    text = "T3"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = cx - tw // 2 - bbox[0]
    ty = cy - th // 2 - bbox[1] + int(card_h * 0.03)
    draw.text((tx, ty), text, fill=NAVY, font=font)

    # Bottom decorative progress line
    line_h = max(3, int(card_h * 0.055))
    ly = y1 - int(card_h * 0.18)
    draw.rounded_rectangle([x0 + pad_x, ly, x1 - pad_x, ly + line_h], radius=line_h // 2, fill=SLATE)
    draw.rounded_rectangle(
        [x0 + pad_x, ly, x0 + pad_x + int((card_w - 2 * pad_x) * 0.62), ly + line_h],
        radius=line_h // 2,
        fill=NAVY_MID,
    )

    return img.resize((size, size), Image.LANCZOS)


render_icon(192, maskable=False, rounded=True).save(OUT_DIR / "icon-192.png", "PNG")
render_icon(512, maskable=False, rounded=True).save(OUT_DIR / "icon-512.png", "PNG")
render_icon(512, maskable=True, rounded=False).save(OUT_DIR / "icon-maskable-512.png", "PNG")
render_icon(180, maskable=False, rounded=False).save(OUT_DIR / "apple-touch-icon.png", "PNG")
print("Generated PWA icons in", OUT_DIR)
