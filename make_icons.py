"""Generate J.A.R.V.I.S. orange hologram sphere artwork.
sphere.png has no text (HTML overlays J.A.R.V.I.S.); icons bake the wordmark in."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import math, random

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def sphere(size, with_text):
    random.seed(42)
    s = size * 2
    img = Image.new("RGB", (s, s), (5, 2, 0))
    cx = cy = s / 2
    R = s * 0.40
    # ambient glow
    glow = Image.new("RGB", (s, s), (5, 2, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([cx - R * 1.25, cy - R * 1.25, cx + R * 1.25, cy + R * 1.25], fill=(120, 45, 0))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(s * 0.06)), 0.9)
    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    tilt = math.radians(18)
    def proj(x, y, z):
        # rotate around X then Z for a tilted hologram look
        y1 = y * math.cos(tilt) - z * math.sin(tilt)
        z1 = y * math.sin(tilt) + z * math.cos(tilt)
        a = math.radians(-12)
        x2 = x * math.cos(a) - y1 * math.sin(a)
        y2 = x * math.sin(a) + y1 * math.cos(a)
        return cx + x2 * R, cy + y2 * R, z1
    def col(z, base=255):
        t = (z + 1) / 2
        return (255, int(90 + 130 * t), int(10 + 60 * t), int(60 + 195 * t))
    # latitude + longitude wireframe
    for lat in range(-75, 76, 15):
        pts = []
        for lon in range(0, 361, 4):
            la, lo = math.radians(lat), math.radians(lon)
            pts.append(proj(math.cos(la) * math.sin(lo), math.sin(la), math.cos(la) * math.cos(lo)))
        for p, q in zip(pts, pts[1:]):
            d.line([p[0], p[1], q[0], q[1]], fill=col((p[2] + q[2]) / 2), width=max(1, int(s * 0.0022)))
    for lon in range(0, 360, 15):
        pts = []
        for lat in range(-90, 91, 4):
            la, lo = math.radians(lat), math.radians(lon)
            pts.append(proj(math.cos(la) * math.sin(lo), math.sin(la), math.cos(la) * math.cos(lo)))
        for p, q in zip(pts, pts[1:]):
            d.line([p[0], p[1], q[0], q[1]], fill=col((p[2] + q[2]) / 2), width=max(1, int(s * 0.0022)))
    # particle sparks on/around the sphere
    for _ in range(2600):
        u, v = random.random() * 2 - 1, random.random() * 2 * math.pi
        rr = math.sqrt(1 - u * u) * random.uniform(0.55, 1.08)
        x, y, z = proj(rr * math.cos(v), u * random.uniform(0.55, 1.0), rr * math.sin(v) * 0.4)
        t = random.random()
        c = (255, int(120 + 120 * t), int(20 + 90 * t), int(90 + 165 * t))
        rad = random.uniform(0.8, 2.6) * s / 1024
        d.ellipse([x - rad, y - rad, x + rad, y + rad], fill=c)
    # tilted orbit rings
    for scale, ang, alpha in [(1.12, -18, 200), (1.2, 24, 120), (0.98, 55, 90)]:
        ring = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ring)
        rr = R * scale
        rd.ellipse([cx - rr, cy - rr * 0.32, cx + rr, cy + rr * 0.32],
                   outline=(255, 150, 30, alpha), width=max(1, int(s * 0.003)))
        layer.alpha_composite(ring.rotate(ang, resample=Image.BICUBIC, center=(cx, cy)))
    # bright core: small hot center, glow handled by blur below
    for frac, c in [(0.055, (255, 160, 30, 200)), (0.030, (255, 230, 170, 255))]:
        r = s * frac
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=c)
    img = Image.alpha_composite(img.convert("RGBA"), layer.filter(ImageFilter.GaussianBlur(s * 0.0012))).convert("RGB")
    if with_text:
        text = "J.A.R.V.I.S."
        font = ImageFont.truetype(FONT, int(s * 0.062))
        d = ImageDraw.Draw(img)
        d.text((cx, cy + s * 0.30), text, font=font, fill=(255, 244, 224), anchor="mm",
               stroke_width=max(1, int(s * 0.004)), stroke_fill=(60, 20, 0))
    return img.resize((size, size), Image.LANCZOS)

sphere(1024, False).save("sphere.png")
for size in (180, 192, 512):
    sphere(size, True).save(f"icon-{size}.png")
print("sphere + icons written")
