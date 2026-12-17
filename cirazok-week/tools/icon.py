"""Pack icon: the Baby and Grandma faces, cut from their own textures."""
import os
from PIL import Image, ImageDraw


def face(tex, u, v, w, h):
    return Image.open(tex).convert("RGBA").crop((u, v, u + w, v + h))


def make_icon(out, rp):
    import json
    img = Image.new("RGBA", (256, 256), (32, 24, 64, 255))
    d = ImageDraw.Draw(img)
    for i in range(16):
        d.rectangle([0, i * 16, 255, i * 16 + 15], fill=(40 + i * 4, 30 + i * 2, 90 + i * 5, 255))
    spots = {"grandma": (138, 70, 13), "baby": (14, 84, 11)}
    for key, (x, y, k) in spots.items():
        geo = json.load(open(os.path.join(rp, "models/entity/cirazok", f"{key}.geo.json")))
        bones = geo["minecraft:geometry"][0]["bones"]
        head = next(b for b in bones if b["name"] == "head")
        c = head["cubes"][0]
        w, h, dd = (int(s) for s in c["size"])
        u, v = c["uv"]
        f = face(os.path.join(rp, "textures/entity/cirazok", f"{key}.png"), u + dd, v + dd, w, h)
        f = f.resize((w * k, h * k), Image.NEAREST)
        img.alpha_composite(f, (x, y))
    d.rectangle([0, 214, 255, 255], fill=(215, 38, 46, 255))
    d.text((70, 222), "CIRAZOK WEEK", fill=(255, 255, 255, 255))
    img.convert("RGB").save(out)
