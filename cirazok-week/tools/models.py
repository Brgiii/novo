"""Original blocky characters (Baby, Grandma, Grandpa, Snowman) as Bedrock geometry plus
a painted 128x128 box-UV texture. Every character has the same bone names, so every dance
animation works on all of them:

    root > body > head > hat, body > rightArm / leftArm, root > rightLeg / leftLeg

Bedrock file convention: the model faces -z (north), its right side is -x.
"""
from PIL import Image

TEX = 128

# ---- colours ---------------------------------------------------------------------------
def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)

CLEAR = (0, 0, 0, 0)


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c[:3]) + (c[3],)


# ---- texture packer + painter ----------------------------------------------------------
class Sheet:
    def __init__(self):
        self.img = Image.new("RGBA", (TEX, TEX), CLEAR)
        self.x = 0
        self.y = 0
        self.row = 0

    def alloc(self, w, h, d):
        W, H = 2 * (w + d), d + h
        if self.x + W > TEX:
            self.x = 0
            self.y += self.row
            self.row = 0
        if self.y + H > TEX:
            raise ValueError("texture full")
        u, v = self.x, self.y
        self.x += W
        self.row = max(self.row, H)
        return u, v

    def rect(self, x0, y0, w, h, col):
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                if 0 <= x < TEX and 0 <= y < TEX:
                    self.img.putpixel((x, y), col)


def face_rects(u, v, w, h, d):
    """Where each face of a box-uv cube sits in the texture (x, y, w, h)."""
    return {
        "east": (u, v + d, d, h),       # character's right side, back edge at i=0
        "north": (u + d, v + d, w, h),  # front
        "west": (u + d + w, v + d, d, h),  # character's left side, back edge at i=w-1
        "south": (u + 2 * d + w, v + d, w, h),  # back
        "up": (u + d, v, w, d),
        "down": (u + d + w, v, w, d),
    }


def noise(x, y, seed):
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 255) / 255.0


def paint_cube(sheet, u, v, w, h, d, spec, seed):
    """spec: colour, or dict face -> colour / callable(px, fw, fh) returning colour or None."""
    rects = face_rects(u, v, w, h, d)
    for face, (x0, y0, fw, fh) in rects.items():
        f = spec.get(face, spec.get("*")) if isinstance(spec, dict) else spec
        for j in range(fh):
            for i in range(fw):
                col = f(i, j, fw, fh) if callable(f) else f
                if col is None:
                    continue
                if col[3] > 0:
                    k = 0.94 + 0.1 * noise(x0 + i, y0 + j, seed)  # a little texture grain
                    col = shade(col, k)
                sheet.img.putpixel((x0 + i, y0 + j), col)


# ---- character definition helpers -----------------------------------------------------------
class Model:
    def __init__(self, name):
        self.name = name
        self.bones = []
        self.sheet = Sheet()
        self.seed = 1

    def bone(self, name, pivot, parent=None, rotation=None):
        b = {"name": name, "pivot": pivot, "cubes": []}
        if parent:
            b["parent"] = parent
        if rotation:
            b["rotation"] = rotation
        self.bones.append(b)
        return b

    def cube(self, bone, origin, size, paint, inflate=0, rotation=None, pivot=None):
        w, h, d = (int(s) for s in size)  # box uv uses the whole-pixel size
        u, v = self.sheet.alloc(w, h, d)
        self.seed += 1
        paint_cube(self.sheet, u, v, w, h, d, paint, self.seed)
        c = {"origin": origin, "size": size, "uv": [u, v]}
        if inflate:
            c["inflate"] = inflate
        if rotation:
            c["rotation"] = rotation
            c["pivot"] = pivot
        bone["cubes"].append(c)

    def geometry(self):
        return {
            "format_version": "1.12.0",
            "minecraft:geometry": [{
                "description": {
                    "identifier": f"geometry.cirazok.{self.name}",
                    "texture_width": TEX, "texture_height": TEX,
                    "visible_bounds_width": 3, "visible_bounds_height": 3.5,
                    "visible_bounds_offset": [0, 1.25, 0],
                },
                "bones": self.bones,
            }],
        }


def face_painter(skin, draw):
    """Front of a head: draw(i, j, w, h) returns a colour or None for plain skin."""
    def f(i, j, w, h):
        c = draw(i, j, w, h)
        return c if c is not None else skin
    return f


def christmas_hat(m, head, top_y, half_w, half_d, tilt=-14):
    """Red hat with a white brim and pompom, drooping back. Bone 'hat' is hidden unless on."""
    red, white = rgb("#d7262e"), rgb("#f4f4f4")
    hat = m.bone("hat", [0, top_y, 0], parent="head", rotation=[tilt, 0, 6])
    bw, bd = 2 * half_w + 1, 2 * half_d + 1
    m.cube(hat, [-half_w - 0.5, top_y - 0.5, -half_d - 0.5], [bw, 2, bd], white)
    w1 = bw - 2
    m.cube(hat, [-w1 / 2, top_y + 1.5, -w1 / 2 + 0.5], [w1, 3, w1], red)
    w2 = max(3, w1 - 3)
    m.cube(hat, [-w2 / 2, top_y + 4.5, -w2 / 2 + 1.5], [w2, 3, w2], red)
    w3 = max(2, w2 - 3)
    m.cube(hat, [-w3 / 2, top_y + 7.5, -w3 / 2 + 3], [w3, 2, w3], red)
    m.cube(hat, [-1, top_y + 8.5, 1.5 + w3 / 2], [2, 2, 2], white)


# ---- the characters ------------------------------------------------------------------------
def grandma():
    m = Model("grandma")
    skin, hair, card, card2 = rgb("#efc4a2"), rgb("#dcdcdc"), rgb("#8e4fb3"), rgb("#7a3f9c")
    skirt, shoe, sock = rgb("#4a4a68"), rgb("#3a2a22"), rgb("#e9dccb")
    glass, eye, mouth, cheek = rgb("#3b3b44"), rgb("#2b1f1a"), rgb("#a8505a"), rgb("#f0a5a0")

    root = m.bone("root", [0, 0, 0])
    body = m.bone("body", [0, 11, 0], parent="root")
    head = m.bone("head", [0, 22, 0], parent="body")
    rarm = m.bone("rightArm", [-5.5, 21.5, 0], parent="body")
    larm = m.bone("leftArm", [5.5, 21.5, 0], parent="body")
    rleg = m.bone("rightLeg", [-2, 11, 0], parent="root")
    lleg = m.bone("leftLeg", [2, 11, 0], parent="root")

    def leg(i, j, w, h):
        return shoe if j >= h - 2 else sock
    for b, x in ((rleg, -4), (lleg, 0)):
        m.cube(b, [x, 0, -2], [4, 11, 4], {"*": leg, "up": sock, "down": shoe})

    def cardigan(i, j, w, h):
        if i in (3, 4) and j < h - 1:
            return card2  # the opening down the middle
        if i in (3, 4) and j % 3 == 1:
            return rgb("#f2e6b6")  # buttons
        return card
    m.cube(body, [-4, 11, -2], [8, 11, 4], {"*": card, "north": cardigan})
    m.cube(body, [-5, 6, -3], [10, 6, 6], skirt)

    def arm(i, j, w, h):
        return skin if j >= h - 3 else card
    for b, x in ((rarm, -7), (larm, 4)):
        m.cube(b, [x, 11.5, -1.5], [3, 10, 3], {"*": arm, "up": card, "down": skin})

    def face(i, j, w, h):
        # thin round glasses: frame, eye, frame - bridge - frame, eye, frame
        if j == 2 and i in (2, 5):
            return hair  # grey brows
        if j == 3:
            return {0: None, 1: glass, 2: eye, 3: glass, 4: glass, 5: eye, 6: glass, 7: None}[i]
        if j == 4 and i in (1, 3, 4, 6):
            return glass if i in (1, 6) else None
        if j == 5 and i in (1, 6):
            return cheek
        if j == 6 and i in (3, 4):
            return mouth
        return None
    m.cube(head, [-4, 22, -4], [8, 8, 8], {"*": skin, "north": face_painter(skin, face), "up": hair, "south": hair})

    def hair_front(i, j, w, h):
        return hair if j < 2 else CLEAR

    def hair_r(i, j, w, h):
        return hair if j < 4 or i < 3 else CLEAR

    def hair_l(i, j, w, h):
        return hair if j < 4 or i >= w - 3 else CLEAR
    m.cube(head, [-4, 24, -4], [8, 6, 8], {"*": hair, "north": hair_front, "east": hair_r, "west": hair_l, "down": CLEAR}, inflate=0.45)
    m.cube(head, [-2, 28, 2], [4, 3, 3], hair)  # bun
    christmas_hat(m, head, 30.5, 4, 4)
    return m


def baby():
    m = Model("baby")
    skin, onesie, onesie2 = rgb("#f6cfb0"), rgb("#6cb8f0"), rgb("#4f9ad6")
    hair, eye, pac, pac2 = rgb("#e8c05a"), rgb("#2b1f1a"), rgb("#ff8fb8"), rgb("#ffffff")
    cheek, diaper = rgb("#f59a9a"), rgb("#ffffff")

    root = m.bone("root", [0, 0, 0])
    body = m.bone("body", [0, 5, 0], parent="root")
    head = m.bone("head", [0, 12, 0], parent="body")
    rarm = m.bone("rightArm", [-4.5, 11, 0], parent="body")
    larm = m.bone("leftArm", [4.5, 11, 0], parent="body")
    rleg = m.bone("rightLeg", [-1.5, 5, 0], parent="root")
    lleg = m.bone("leftLeg", [1.5, 5, 0], parent="root")

    def leg(i, j, w, h):
        return skin if j >= h - 1 else onesie
    for b, x in ((rleg, -3), (lleg, 0)):
        m.cube(b, [x, 0, -1.5], [3, 5, 3], {"*": leg, "down": skin})

    def suit(i, j, w, h):
        if j == h - 1:
            return onesie2
        if 2 <= i <= 4 and 2 <= j <= 4:
            return rgb("#ffd23f") if (i + j) % 2 == 0 else onesie  # a little star on the chest
        return onesie
    m.cube(body, [-3.5, 5, -2], [7, 7, 4], {"*": onesie, "north": suit})

    def arm(i, j, w, h):
        return skin if j >= h - 2 else onesie
    for b, x in ((rarm, -5.5), (larm, 3.5)):
        m.cube(b, [x, 4.5, -1], [2, 7, 2], {"*": arm, "down": skin})

    def face(i, j, w, h):
        # big round eyes with a shine, rosy cheeks
        if j in (3, 4) and i in (2, 3, 6, 7):
            if j == 3 and i in (2, 6):
                return rgb("#ffffff")
            return eye
        if j == 6 and i in (1, 8):
            return cheek
        if j == 7 and i in (4, 5):
            return rgb("#c46a6a")
        return None
    m.cube(head, [-5, 12, -4.5], [10, 10, 9], {"*": skin, "north": face_painter(skin, face)})
    m.cube(head, [-1, 22, -1], [2, 2, 2], hair)  # one curl on top
    m.cube(head, [-1.5, 14.5, -5.5], [3, 2, 1], {"*": pac, "north": lambda i, j, w, h: pac2 if (i == 1 and j == 0) else pac})
    christmas_hat(m, head, 22, 5, 4.5)
    return m


def grandpa():
    m = Model("grandpa")
    skin, sweater, sweater2 = rgb("#e7b48f"), rgb("#2f7a4f"), rgb("#24633f")
    pants, shoe, cap, cap2 = rgb("#6b5640"), rgb("#2d211b"), rgb("#7d6a55"), rgb("#6a5946")
    hair, eye, stache = rgb("#cfcfcf"), rgb("#2b1f1a"), rgb("#e6e6e6")

    root = m.bone("root", [0, 0, 0])
    body = m.bone("body", [0, 12, 0], parent="root")
    head = m.bone("head", [0, 24, 0], parent="body")
    rarm = m.bone("rightArm", [-5.5, 23, 0], parent="body")
    larm = m.bone("leftArm", [5.5, 23, 0], parent="body")
    rleg = m.bone("rightLeg", [-2, 12, 0], parent="root")
    lleg = m.bone("leftLeg", [2, 12, 0], parent="root")

    def leg(i, j, w, h):
        return shoe if j >= h - 2 else pants
    for b, x in ((rleg, -4), (lleg, 0)):
        m.cube(b, [x, 0, -2], [4, 12, 4], {"*": leg, "down": shoe})

    def knit(i, j, w, h):
        return sweater2 if j % 4 == 0 else sweater
    m.cube(body, [-4, 12, -2], [8, 12, 4], knit)

    def arm(i, j, w, h):
        return skin if j >= h - 3 else knit(i, j, w, h)
    for b, x in ((rarm, -7), (larm, 4)):
        m.cube(b, [x, 13, -1.5], [3, 10, 3], {"*": arm, "down": skin})

    def face(i, j, w, h):
        if j == 3 and i in (2, 5):
            return eye
        if j == 2 and 1 <= i <= 6 and i not in (3, 4):
            return hair  # bushy brows
        if j == 5 and 1 <= i <= 6:
            return stache
        if j == 6 and i in (1, 6):
            return stache
        return None
    m.cube(head, [-4, 24, -4], [8, 8, 8], {"*": skin, "north": face_painter(skin, face), "south": hair,
                                           "east": lambda i, j, w, h: hair if i < 3 else None,
                                           "west": lambda i, j, w, h: hair if i >= w - 3 else None})
    m.cube(head, [-4.5, 31, -4.5], [9, 2, 9], {"*": cap, "up": cap2})
    m.cube(head, [-4, 31, -6.5], [8, 1, 2], cap2)
    christmas_hat(m, head, 33, 4, 4)
    return m


def snowman():
    m = Model("snowman")
    snow, coal, carrot, stick, scarf = rgb("#f5f8ff"), rgb("#26262b"), rgb("#f08a24"), rgb("#6d4a2b"), rgb("#d7262e")

    root = m.bone("root", [0, 0, 0])
    m.cube(root, [-5, 0, -5], [10, 8, 10], snow)
    body = m.bone("body", [0, 8, 0], parent="root")

    def middle(i, j, w, h):
        return coal if i in (3, 4) and j in (2, 5) else snow
    m.cube(body, [-4, 8, -4], [8, 7, 8], {"*": snow, "north": middle})
    m.cube(body, [-4.5, 14.5, -4.5], [9, 2, 9], scarf)
    head = m.bone("head", [0, 15, 0], parent="body")

    def face(i, j, w, h):
        if j == 2 and i in (1, 5):
            return coal
        if j == 5 and 1 <= i <= 5 and i % 2 == 1:
            return coal
        return None
    m.cube(head, [-3.5, 15, -3.5], [7, 7, 7], {"*": snow, "north": face_painter(snow, face)})
    m.cube(head, [-0.5, 18, -6.5], [1, 1, 3], carrot)
    rarm = m.bone("rightArm", [-4, 13, 0], parent="body", rotation=[0, 0, 55])
    larm = m.bone("leftArm", [4, 13, 0], parent="body", rotation=[0, 0, -55])
    m.cube(rarm, [-4.5, 4, -0.5], [1, 9, 1], stick)
    m.cube(larm, [3.5, 4, -0.5], [1, 9, 1], stick)
    # no legs, but the bones exist so every dance can play on the snowman
    m.bone("rightLeg", [-2, 8, 0], parent="root")
    m.bone("leftLeg", [2, 8, 0], parent="root")
    christmas_hat(m, head, 22, 3.5, 3.5)
    return m


CHARACTERS = {
    "baby": {"build": baby, "name": "Baby", "egg": ("#6cb8f0", "#f6cfb0"), "box": (0.5, 1.4)},
    "grandma": {"build": grandma, "name": "Grandma", "egg": ("#8e4fb3", "#dcdcdc"), "box": (0.6, 1.9)},
    "grandpa": {"build": grandpa, "name": "Grandpa", "egg": ("#2f7a4f", "#7d6a55"), "box": (0.6, 2.0)},
    "snowman": {"build": snowman, "name": "Snowman", "egg": ("#f5f8ff", "#d7262e"), "box": (0.7, 1.4)},
}
