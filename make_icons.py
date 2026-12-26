"""Generate J.A.R.V.I.S. HUD ring artwork: blue segmented ring, tick marks,
gold accent arc, dark center. ring.png has no text (HTML overlays it);
icons bake in the J.A.R.V.I.S. wordmark."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import math

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def ring(size, with_text):
    s = size * 4
    img = Image.new("RGB", (s, s), (2, 8, 16))
    cx = cy = s / 2
    # ambient glow
    glow = Image.new("RGB", (s, s), (2, 8, 16))
    gd = ImageDraw.Draw(glow)
    r = s * 0.46
    gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(0, 70, 110))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(s * 0.05)), 0.9)
    d = ImageDraw.Draw(img, "RGBA")
    cyan = (90, 210, 250, 255)
    # tick ring
    for i in range(120):
        a = math.radians(i * 3)
        long = i % 10 == 0
        r1, r2 = s * 0.405, s * (0.445 if long else 0.428)
        d.line([cx + r1 * math.cos(a), cy + r1 * math.sin(a),
                cx + r2 * math.cos(a), cy + r2 * math.sin(a)],
               fill=(140, 225, 255, 200), width=max(2, int(s * (0.006 if long else 0.003))))
    # outer thin rings
    for frac, w in [(0.94, 0.010), (0.815, 0.008)]:
        r = s * frac / 2
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=cyan, width=max(2, int(s * w)))
    # thick segmented blue band (gradient by segment)
    r = s * 0.345
    for i in range(72):
        a0 = i * 5
        t = (math.sin(math.radians(a0 - 90)) + 1) / 2  # brighter at top
        col = (int(30 + 90 * t), int(140 + 90 * t), 255, 255)
        d.arc([cx - r, cy - r, cx + r, cy + r], a0, a0 + 4.2, fill=col, width=int(s * 0.085))
    # gold accent arc, left side like the reference
    r = s * 0.295
    d.arc([cx - r, cy - r, cx + r, cy + r], 128, 205, fill=(255, 190, 40, 255), width=max(2, int(s * 0.010)))
    # small gold dots near top of band
    for a_deg in (-108, -96, -84, -72):
        a = math.radians(a_deg)
        rr = s * 0.345
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a)
        dr = s * 0.008
        d.ellipse([x - dr, y - dr, x + dr, y + dr], fill=(255, 220, 90, 255))
    # inner ring + dark center
    r = s * 0.275
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(3, 14, 26, 255), outline=(170, 235, 255, 255), width=max(2, int(s * 0.006)))
    if with_text:
        text = "J.A.R.V.I.S."
        font = ImageFont.truetype(FONT, int(s * 0.058))
        # letter-spaced, stretched horizontally like the movie logo
        layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        spacing = int(s * 0.006)
        widths = [ld.textlength(ch, font=font) for ch in text]
        total = sum(widths) + spacing * (len(text) - 1)
        x = cx - total / 2
        for ch, w in zip(text, widths):
            ld.text((x, cy), ch, font=font, fill=(240, 252, 255, 255), anchor="lm")
            x += w + spacing
        layer = layer.resize((int(s * 1.18), s), Image.LANCZOS).crop((int(s * 0.09), 0, int(s * 1.09), s))
        img.paste(Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB"), (0, 0))
    return img.resize((size, size), Image.LANCZOS)

ring(1024, False).save("ring.png")
for size in (180, 192, 512):
    ring(size, True).save(f"icon-{size}.png")
print("ring + icons written")
