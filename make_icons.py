from PIL import Image, ImageDraw
def poly(d, pts, c): d.polygon([(x*10.24, y*10.24) for x, y in pts], fill=c)
im = Image.new("RGB", (1024, 1024), "#0a1424"); d = ImageDraw.Draw(im)
poly(d, [(22,18),(38,34),(62,34),(78,18),(76,46),(82,58),(62,66),(50,84),(38,66),(18,58),(24,46)], "#d9a441")
for eye in ([(31,48),(43,53),(34,56)], [(69,48),(57,53),(66,56)]): poly(d, eye, "#0a1424")
poly(d, [(45,72),(55,72),(50,78)], "#0a1424")
for s in (180, 192, 512): im.resize((s, s), Image.LANCZOS).save(f"icons/icon-{s}.png")
