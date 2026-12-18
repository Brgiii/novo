"""Cirazok NPC: placeable NPCs with player skins (64x64), poses and three sizes, for Bedrock.

    python3 tools/npc.py   -> dist/CirazokNPC.mcaddon + dist/NPC_KOMANDE.txt

Every NPC is one entity (cirazok:npc) whose skin, pose and size are set by commands.
Skins use the normal Minecraft skin layout, so any skin PNG can be put in a custom slot.
"""
import json
import os
import shutil
import sys
import uuid
import zipfile

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from models import CLEAR, face_rects, noise, rgb, shade  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build", "npc")
DIST = os.path.join(ROOT, "dist")
BP = os.path.join(BUILD, "CirazokNPC_BP")
RP = os.path.join(BUILD, "CirazokNPC_RP")
NS = uuid.UUID("3c9e0a77-5b1d-4f62-8e3a-91d4c2f0b6a5")
VERSION = [1, 0, 1]
ID = "cirazok:npc"


def uid(n):
    return str(uuid.uuid5(NS, n))


# ---- the skin layout (classic 64x64, 4 px arms) -------------------------------------------------
PARTS = {  # name: (u, v, w, h, d)
    "head": (0, 0, 8, 8, 8), "hat": (32, 0, 8, 8, 8),
    "body": (16, 16, 8, 12, 4), "jacket": (16, 32, 8, 12, 4),
    "rarm": (40, 16, 4, 12, 4), "rsleeve": (40, 32, 4, 12, 4),
    "larm": (32, 48, 4, 12, 4), "lsleeve": (48, 48, 4, 12, 4),
    "rleg": (0, 16, 4, 12, 4), "rpants": (0, 32, 4, 12, 4),
    "lleg": (16, 48, 4, 12, 4), "lpants": (0, 48, 4, 12, 4),
}


class Skin:
    def __init__(self):
        self.img = Image.new("RGBA", (64, 64), CLEAR)
        self.seed = 7

    def part(self, name, spec):
        """spec: colour, or dict face -> colour / f(i, j, w, h) (None = leave)."""
        u, v, w, h, d = PARTS[name]
        self.seed += 1
        for face, (x0, y0, fw, fh) in face_rects(u, v, w, h, d).items():
            f = spec.get(face, spec.get("*")) if isinstance(spec, dict) else spec
            if f is None:
                continue
            for j in range(fh):
                for i in range(fw):
                    c = f(i, j, fw, fh) if callable(f) else f
                    if c is None:
                        continue
                    if c[3] > 0:
                        c = shade(c, 0.95 + 0.08 * noise(x0 + i, y0 + j, self.seed))
                    self.img.putpixel((x0 + i, y0 + j), c)


def rows(top, top_rows, bottom):
    """Two-colour split along the height (e.g. shirt then hands)."""
    return lambda i, j, w, h: top if j < top_rows else bottom


def bottom(main, low, n):
    return lambda i, j, w, h: low if j >= h - n else main


def face(skin_c, pixels):
    """pixels: {(i, j): colour} on the 8x8 front of the head."""
    return lambda i, j, w, h: pixels.get((i, j), skin_c)


# ---- skins (all original designs) ------------------------------------------------------------
SKIN = rgb("#efc4a2")
SKIN2 = rgb("#e2a77f")
BLACK = rgb("#1e1b1b")
WHITE = rgb("#f6f6f6")


def arms(s, sleeve, hand, cuff=3, sleeve_rows=None):
    for p in ("rarm", "larm"):
        s.part(p, {"*": bottom(sleeve, hand, cuff), "down": hand, "up": sleeve})


def legs(s, pants, shoe, n=2):
    for p in ("rleg", "lleg"):
        s.part(p, {"*": bottom(pants, shoe, n), "down": shoe})


def sk_grandma():
    s = Skin()
    hair, card, card2, skirt = rgb("#d9d9d9"), rgb("#8e4fb3"), rgb("#6f3a8f"), rgb("#45455f")
    g, eye, lip, cheek = rgb("#3b3b44"), rgb("#2b1f1a"), rgb("#a8505a"), rgb("#f0a5a0")
    px = {(2, 2): hair, (5, 2): hair}
    for i, c in enumerate([None, g, eye, g, g, eye, g, None]):
        if c:
            px[(i, 3)] = c
    px.update({(1, 4): g, (6, 4): g, (1, 5): cheek, (6, 5): cheek, (3, 6): lip, (4, 6): lip})
    s.part("head", {"*": SKIN, "north": face(SKIN, px), "up": hair, "south": hair,
                    "east": lambda i, j, w, h: hair if i < 4 or j < 2 else None,
                    "west": lambda i, j, w, h: hair if i >= 4 or j < 2 else None})
    s.part("hat", {"*": CLEAR, "north": lambda i, j, w, h: hair if j == 0 else CLEAR,
                   "up": lambda i, j, w, h: hair if 2 <= i <= 5 and 2 <= j <= 5 else CLEAR})
    s.part("body", {"*": card, "north": lambda i, j, w, h: card2 if i in (3, 4) else (rgb("#f2e6b6") if i == 2 and j % 3 == 1 else card)})
    arms(s, card, SKIN)
    s.part("rleg", {"*": lambda i, j, w, h: skirt if j < 5 else (rgb("#3a2a22") if j >= 10 else rgb("#e9dccb"))})
    s.part("lleg", {"*": lambda i, j, w, h: skirt if j < 5 else (rgb("#3a2a22") if j >= 10 else rgb("#e9dccb"))})
    return s


def sk_baby():
    s = Skin()
    suit, suit2, hair = rgb("#6cb8f0"), rgb("#4f9ad6"), rgb("#e8c05a")
    px = {(2, 3): WHITE, (2, 4): BLACK, (5, 3): WHITE, (5, 4): BLACK, (1, 5): rgb("#f59a9a"), (6, 5): rgb("#f59a9a"),
          (3, 6): rgb("#ff8fb8"), (4, 6): rgb("#ff8fb8"), (3, 5): rgb("#ff8fb8"), (4, 5): rgb("#ffffff")}
    s.part("head", {"*": rgb("#f6cfb0"), "north": face(rgb("#f6cfb0"), px),
                    "up": lambda i, j, w, h: hair if (i, j) in ((3, 3), (4, 3), (4, 4)) else rgb("#f6cfb0")})
    s.part("body", {"*": suit, "north": lambda i, j, w, h: rgb("#ffd23f") if (i, j) in ((3, 3), (4, 3), (3, 4), (4, 4)) else (suit2 if j >= 10 else suit)})
    arms(s, suit, rgb("#f6cfb0"), 2)
    for p in ("rleg", "lleg"):
        s.part(p, {"*": lambda i, j, w, h: WHITE if j < 3 else (rgb("#f6cfb0") if j >= 10 else suit)})
    return s


def sk_grandpa():
    s = Skin()
    sw, sw2, cap, hair = rgb("#2f7a4f"), rgb("#24633f"), rgb("#7d6a55"), rgb("#cfcfcf")
    px = {(2, 3): BLACK, (5, 3): BLACK}
    for i in range(1, 7):
        px[(i, 5)] = rgb("#e6e6e6")
        if i not in (3, 4):
            px[(i, 2)] = hair
    px[(1, 6)] = px[(6, 6)] = rgb("#e6e6e6")
    s.part("head", {"*": SKIN2, "north": face(SKIN2, px), "south": hair,
                    "east": lambda i, j, w, h: hair if i < 3 and j > 1 else None,
                    "west": lambda i, j, w, h: hair if i >= 5 and j > 1 else None})
    s.part("hat", {"*": lambda i, j, w, h: cap if j < 2 else CLEAR, "up": cap, "down": CLEAR})
    knit = lambda i, j, w, h: sw2 if j % 4 == 0 else sw  # noqa: E731
    s.part("body", knit)
    arms(s, sw, SKIN2)
    legs(s, rgb("#6b5640"), rgb("#2d211b"))
    return s


def sk_gangnam_boy():
    s = Skin()
    tux, tux2, hair, glass = rgb("#5aa7e0"), rgb("#3f86bf"), rgb("#1c1a1a"), rgb("#101010")
    px = {(i, 3): glass for i in range(1, 7)}
    px.update({(1, 4): glass, (2, 4): glass, (5, 4): glass, (6, 4): glass, (2, 6): rgb("#a0524f"), (3, 6): rgb("#a0524f"),
               (4, 6): rgb("#a0524f"), (5, 6): rgb("#a0524f"), (0, 0): hair, (1, 0): hair, (2, 0): hair, (3, 0): hair,
               (4, 0): hair, (5, 0): hair, (6, 0): hair, (7, 0): hair, (0, 1): hair, (7, 1): hair, (6, 1): hair})
    s.part("head", {"*": SKIN, "north": face(SKIN, px), "up": hair, "south": hair,
                    "east": lambda i, j, w, h: hair if j < 3 or i < 3 else None,
                    "west": lambda i, j, w, h: hair if j < 3 or i >= 5 else None})

    def jacket(i, j, w, h):
        if 3 <= i <= 4:
            if j == 1:
                return BLACK  # bow tie
            return WHITE if j < 9 else tux
        return tux2 if i in (2, 5) and j < 8 else tux
    s.part("body", {"*": tux, "north": jacket})
    arms(s, tux, SKIN, 2)
    s.part("rsleeve", {"*": lambda i, j, w, h: WHITE if j == 9 else CLEAR})
    s.part("lsleeve", {"*": lambda i, j, w, h: WHITE if j == 9 else CLEAR})
    legs(s, rgb("#2f5f9a"), BLACK)
    return s


def sk_gangnam_girl():
    s = Skin()
    dress, dress2, hair, lip = rgb("#ffd447"), rgb("#f0b92b"), rgb("#5a3622"), rgb("#d23c4f")
    px = {(2, 3): WHITE, (2, 4): BLACK, (5, 3): WHITE, (5, 4): BLACK, (3, 6): lip, (4, 6): lip, (1, 5): rgb("#f3a3a3"), (6, 5): rgb("#f3a3a3")}
    for i in range(8):
        px[(i, 0)] = hair
    px[(0, 1)] = px[(7, 1)] = px[(0, 2)] = px[(7, 2)] = px[(1, 1)] = hair
    s.part("head", {"*": SKIN, "north": face(SKIN, px), "up": hair, "south": hair,
                    "east": lambda i, j, w, h: hair if j < 6 or i < 2 else None,
                    "west": lambda i, j, w, h: hair if j < 6 or i >= 6 else None})
    s.part("hat", {"*": CLEAR, "south": lambda i, j, w, h: hair if j >= 2 else CLEAR,
                   "east": lambda i, j, w, h: hair if i < 3 and j >= 2 else CLEAR,
                   "west": lambda i, j, w, h: hair if i >= 5 and j >= 2 else CLEAR})
    s.part("body", {"*": dress, "north": lambda i, j, w, h: dress2 if j == 6 else dress})
    arms(s, SKIN, SKIN, 0)
    s.part("rsleeve", {"*": lambda i, j, w, h: dress if j < 3 else CLEAR, "down": CLEAR})
    s.part("lsleeve", {"*": lambda i, j, w, h: dress if j < 3 else CLEAR, "down": CLEAR})
    for p in ("rleg", "lleg"):
        s.part(p, {"*": lambda i, j, w, h: dress if j < 4 else (WHITE if j >= 10 else SKIN), "down": WHITE})
    return s


def sk_herobrine():
    s = Skin()
    hair, shirt, pants = rgb("#3b2617"), rgb("#2aa6a6"), rgb("#3a3fa8")
    skin = rgb("#c8957a")
    px = {(1, 3): WHITE, (2, 3): WHITE, (5, 3): WHITE, (6, 3): WHITE, (3, 5): rgb("#8a5a45"), (4, 5): rgb("#8a5a45"),
          (2, 6): rgb("#5b3626"), (3, 6): rgb("#5b3626"), (4, 6): rgb("#5b3626"), (5, 6): rgb("#5b3626")}
    for i in range(8):
        px[(i, 0)] = px[(i, 1)] = hair
    px[(0, 2)] = px[(7, 2)] = hair
    s.part("head", {"*": skin, "north": face(skin, px), "up": hair, "south": hair,
                    "east": lambda i, j, w, h: hair if j < 2 or i < 4 else None,
                    "west": lambda i, j, w, h: hair if j < 2 or i >= 4 else None})
    s.part("body", shirt)
    arms(s, shirt, skin, 8)
    legs(s, pants, rgb("#5a5a5a"), 2)
    return s


def sk_santa():
    s = Skin()
    red, red2, fur, belt, gold = rgb("#d22b2b"), rgb("#ad1f1f"), WHITE, BLACK, rgb("#f2c230")
    px = {(2, 3): BLACK, (5, 3): BLACK, (3, 4): rgb("#e98a80"), (4, 4): rgb("#e98a80")}
    for i in range(8):
        for j in (5, 6, 7):
            if not (j == 5 and i in (3, 4)):
                px[(i, j)] = fur
    px[(3, 5)] = px[(4, 5)] = rgb("#c0504a")
    s.part("head", {"*": SKIN, "north": face(SKIN, px), "south": fur, "up": red,
                    "east": lambda i, j, w, h: fur if j >= 4 else None, "west": lambda i, j, w, h: fur if j >= 4 else None})
    s.part("hat", {"*": lambda i, j, w, h: fur if j == 2 else (red if j < 2 else CLEAR), "up": red, "down": CLEAR})

    def coat(i, j, w, h):
        if j in (7, 8):
            return gold if (j == 7 and i in (3, 4)) else belt
        return fur if i in (3, 4) and j < 7 else red
    s.part("body", {"*": lambda i, j, w, h: belt if j in (7, 8) else red, "north": coat})
    for p in ("rarm", "larm"):
        s.part(p, {"*": lambda i, j, w, h: fur if j == 9 else (BLACK if j >= 10 else red), "down": BLACK})
    legs(s, red2, BLACK, 3)
    return s


def sk_elf():
    s = Skin()
    green, green2, red = rgb("#2f9e4a"), rgb("#227a38"), rgb("#d22b2b")
    px = {(2, 3): BLACK, (5, 3): BLACK, (1, 4): rgb("#f3a3a3"), (6, 4): rgb("#f3a3a3"), (3, 6): rgb("#b0504a"), (4, 6): rgb("#b0504a")}
    s.part("head", {"*": SKIN, "north": face(SKIN, px), "up": green,
                    "east": lambda i, j, w, h: SKIN if j in (3, 4) and i in (6, 7) else None})
    s.part("hat", {"*": lambda i, j, w, h: red if j == 1 else (green if j < 1 else CLEAR), "up": green, "down": CLEAR})
    s.part("body", {"*": green, "north": lambda i, j, w, h: rgb("#f2c230") if j == 8 else (green2 if j > 8 else green)})
    arms(s, green, SKIN)
    for p in ("rleg", "lleg"):
        s.part(p, {"*": lambda i, j, w, h: BLACK if j >= 10 else (red if j % 2 else WHITE), "down": BLACK})
    return s


def sk_gingerbread():
    s = Skin()
    gb, icing = rgb("#b5713a"), WHITE
    px = {(2, 3): BLACK, (5, 3): BLACK, (1, 5): icing, (2, 6): icing, (3, 6): icing, (4, 6): icing, (5, 6): icing, (6, 5): icing}
    s.part("head", {"*": gb, "north": face(gb, px)})
    s.part("body", {"*": gb, "north": lambda i, j, w, h: (rgb("#d22b2b") if i in (3, 4) and j in (2, 5, 8) else gb)})
    for p in ("rarm", "larm"):
        s.part(p, {"*": lambda i, j, w, h: icing if j in (8, 9) else gb})
    for p in ("rleg", "lleg"):
        s.part(p, {"*": lambda i, j, w, h: icing if j in (8, 9) else gb})
    return s


def sk_snowman():
    s = Skin()
    snow, coal, carrot, scarf = rgb("#f5f8ff"), rgb("#26262b"), rgb("#f08a24"), rgb("#d22b2b")
    px = {(2, 2): coal, (5, 2): coal, (3, 4): carrot, (4, 4): carrot, (1, 6): coal, (3, 6): coal, (5, 6): coal}
    s.part("head", {"*": snow, "north": face(snow, px)})
    s.part("hat", {"*": lambda i, j, w, h: coal if j < 2 else CLEAR, "up": coal, "down": CLEAR})
    s.part("body", {"*": lambda i, j, w, h: scarf if j < 2 else snow, "north": lambda i, j, w, h: scarf if j < 2 else (coal if i in (3, 4) and j in (4, 7, 10) else snow)})
    arms(s, rgb("#6d4a2b"), rgb("#6d4a2b"), 0)
    legs(s, snow, snow, 0)
    return s


def sk_custom(n):
    """Placeholder: grey figure with the slot number. Replace the PNG with any skin."""
    s = Skin()
    g, g2 = rgb("#9a9a9a"), rgb("#7a7a7a")
    digits = {1: [(3, 1), (4, 1), (4, 2), (4, 3), (4, 4), (4, 5), (3, 6), (4, 6), (5, 6)],
              2: [(2, 1), (3, 1), (4, 1), (5, 2), (4, 3), (3, 4), (2, 5), (2, 6), (3, 6), (4, 6), (5, 6)],
              3: [(2, 1), (3, 1), (4, 1), (5, 2), (3, 3), (4, 3), (5, 4), (5, 5), (2, 6), (3, 6), (4, 6)],
              4: [(2, 1), (2, 2), (2, 3), (5, 1), (5, 2), (5, 3), (3, 4), (4, 4), (2, 4), (5, 4), (5, 5), (5, 6)]}[n]
    s.part("head", {"*": g, "north": face(g, {p: BLACK for p in digits})})
    s.part("body", g2)
    arms(s, g, g, 0)
    legs(s, g2, g2, 0)
    return s


class _FileSkin:
    def __init__(self, img): self.img = img


def sk_file(name):
    from PIL import Image
    return _FileSkin(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "skins", name)).convert("RGBA"))


SKINS = [  # (name in commands, display name, painter)
    ("grandma", "Grandma", sk_grandma), ("baby", "Baby", sk_baby), ("grandpa", "Grandpa", sk_grandpa),
    ("gangnam_boy", "Gangnam Boy", sk_gangnam_boy), ("gangnam_girl", "Gangnam Girl", sk_gangnam_girl),
    ("herobrine", "Herobrine", sk_herobrine), ("santa", "Santa", sk_santa), ("elf", "Elf", sk_elf),
    ("gingerbread", "Gingerbread", sk_gingerbread), ("snowman", "Snowman", sk_snowman),
    ("notch", "Notch", lambda: sk_file("notch.png")),
    ("custom1", "Custom 1", lambda: sk_custom(1)), ("custom2", "Custom 2", lambda: sk_custom(2)),
    ("custom3", "Custom 3", lambda: sk_custom(3)), ("custom4", "Custom 4", lambda: sk_custom(4)),
]
POSES = [("stoji", "stand"), ("sjedi", "sit"), ("pljesce", "clap"), ("sjedi_pljesce", "sit_clap")]
SIZES = [("mini", 0.5), ("normal", 1.0), ("veliki", 2.0)]


# ---- packs --------------------------------------------------------------------------------------------
def wj(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def wt(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def geometry():
    def cube(o, size, uv, inflate=0):
        c = {"origin": o, "size": size, "uv": uv}
        if inflate:
            c["inflate"] = inflate
        return c
    bones = [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "body", "parent": "root", "pivot": [0, 24, 0], "cubes": [
            cube([-4, 12, -2], [8, 12, 4], [16, 16]), cube([-4, 12, -2], [8, 12, 4], [16, 32], 0.25)]},
        {"name": "head", "parent": "body", "pivot": [0, 24, 0], "cubes": [
            cube([-4, 24, -4], [8, 8, 8], [0, 0]), cube([-4, 24, -4], [8, 8, 8], [32, 0], 0.5)]},
        {"name": "rightArm", "parent": "body", "pivot": [-5, 22, 0], "cubes": [
            cube([-8, 12, -2], [4, 12, 4], [40, 16]), cube([-8, 12, -2], [4, 12, 4], [40, 32], 0.25)]},
        {"name": "leftArm", "parent": "body", "pivot": [5, 22, 0], "cubes": [
            cube([4, 12, -2], [4, 12, 4], [32, 48]), cube([4, 12, -2], [4, 12, 4], [48, 48], 0.25)]},
        {"name": "rightLeg", "parent": "root", "pivot": [-1.9, 12, 0], "cubes": [
            cube([-3.9, 0, -2], [4, 12, 4], [0, 16]), cube([-3.9, 0, -2], [4, 12, 4], [0, 32], 0.25)]},
        {"name": "leftLeg", "parent": "root", "pivot": [1.9, 12, 0], "cubes": [
            cube([-0.1, 0, -2], [4, 12, 4], [16, 48]), cube([-0.1, 0, -2], [4, 12, 4], [0, 48], 0.25)]},
    ]
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": "geometry.cirazok.npc", "texture_width": 64, "texture_height": 64,
                        "visible_bounds_width": 2, "visible_bounds_height": 3, "visible_bounds_offset": [0, 1.5, 0]},
        "bones": bones}]}


def animations():
    clap_r = ["-62", 0, "-22 + 14 * math.abs(math.sin(q.anim_time * 540))"]
    clap_l = ["-62", 0, "22 - 14 * math.abs(math.sin(q.anim_time * 540))"]
    breathe = "1.5 * math.sin(q.anim_time * 90)"
    return {"format_version": "1.8.0", "animations": {
        "animation.cirazok.npc.stand": {"loop": True, "bones": {
            "rightArm": {"rotation": [0, 0, breathe]}, "leftArm": {"rotation": [0, 0, f"-({breathe})"]}}},
        "animation.cirazok.npc.sit": {"loop": True, "bones": {
            "root": {"position": [0, -10, 0]},
            "rightLeg": {"rotation": [-88, 6, 0]}, "leftLeg": {"rotation": [-88, -6, 0]},
            "rightArm": {"rotation": [-36, 0, 4]}, "leftArm": {"rotation": [-36, 0, -4]}}},
        "animation.cirazok.npc.clap": {"loop": True, "bones": {
            "rightArm": {"rotation": clap_r}, "leftArm": {"rotation": clap_l},
            "body": {"rotation": ["1.5 * math.abs(math.sin(q.anim_time * 540))", 0, 0]},
            "head": {"rotation": ["-6", 0, "3 * math.sin(q.anim_time * 180)"]}}},
        "animation.cirazok.npc.sit_clap": {"loop": True, "bones": {
            "root": {"position": [0, -10, 0]},
            "rightLeg": {"rotation": [-88, 6, 0]}, "leftLeg": {"rotation": [-88, -6, 0]},
            "rightArm": {"rotation": clap_r}, "leftArm": {"rotation": clap_l},
            "head": {"rotation": ["-6", 0, "3 * math.sin(q.anim_time * 180)"]}}},
        "animation.cirazok.npc.look": {"loop": True, "bones": {
            "head": {"rotation": ["q.target_x_rotation", "q.target_y_rotation", 0]}}},
    }}


def build():
    shutil.rmtree(BUILD, ignore_errors=True)
    rp_m = {"format_version": 2, "header": {"name": "Cirazok NPC RP", "description": "NPC skinovi i poze",
                                            "uuid": uid("rp"), "version": VERSION, "min_engine_version": [1, 21, 0]},
            "modules": [{"type": "resources", "uuid": uid("rp-m"), "version": VERSION}],
            "dependencies": [{"uuid": uid("bp"), "version": VERSION}]}
    bp_m = {"format_version": 2, "header": {"name": "Cirazok NPC BP", "description": "Komande: vidi NPC_KOMANDE.txt",
                                            "uuid": uid("bp"), "version": VERSION, "min_engine_version": [1, 21, 0]},
            "modules": [{"type": "data", "uuid": uid("bp-m"), "version": VERSION}],
            "dependencies": [{"uuid": uid("rp"), "version": VERSION}]}
    wj(os.path.join(RP, "manifest.json"), rp_m)
    wj(os.path.join(BP, "manifest.json"), bp_m)

    # skins
    tex = {}
    for i, (key, _, painter) in enumerate(SKINS):
        p = os.path.join(RP, "textures/entity/cirazok_npc", f"{key}.png")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        painter().img.save(p)
        tex[f"s{i}"] = f"textures/entity/cirazok_npc/{key}"

    wj(os.path.join(RP, "models/entity/cirazok_npc.geo.json"), geometry())
    wj(os.path.join(RP, "animations/cirazok_npc.animation.json"), animations())
    wj(os.path.join(RP, "render_controllers/cirazok_npc.render_controllers.json"), {
        "format_version": "1.8.0", "render_controllers": {"controller.render.cirazok.npc": {
            "arrays": {"textures": {"Array.skins": [f"Texture.s{i}" for i in range(len(SKINS))]}},
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
            "textures": ["Array.skins[q.property('cirazok:skin')]"]}}})
    wj(os.path.join(RP, "entity/cirazok_npc.entity.json"), {
        "format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": ID, "materials": {"default": "entity_alphatest"}, "textures": tex,
            "geometry": {"default": "geometry.cirazok.npc"},
            "animations": {p: f"animation.cirazok.npc.{p}" for _, p in POSES} | {"look": "animation.cirazok.npc.look"},
            "scripts": {"animate": [{p: f"q.property('cirazok:pose') == {i}"} for i, (_, p) in enumerate(POSES)] + ["look"]},
            "render_controllers": ["controller.render.cirazok.npc"],
            "spawn_egg": {"base_color": "#8e4fb3", "overlay_color": "#efc4a2"}}}})
    lang = ["pack.name=Cirazok NPC", f"entity.{ID}.name=NPC", f"item.spawn_egg.entity.{ID}.name=Spawn NPC"]
    wt(os.path.join(RP, "texts/en_US.lang"), "\n".join(lang) + "\n")
    wj(os.path.join(RP, "texts/languages.json"), ["en_US"])

    # entity
    events = {f"cirazok:skin_{k}": {"set_property": {"cirazok:skin": i}} for i, (k, _, _) in enumerate(SKINS)}
    events.update({f"cirazok:pose_{p}": {"set_property": {"cirazok:pose": i}} for i, (_, p) in enumerate(POSES)})
    groups = {}
    for name, sc in SIZES:
        groups[f"cirazok:size_{name}"] = {"minecraft:scale": {"value": sc}}
    for name, _ in SIZES:
        others = [f"cirazok:size_{n}" for n, _ in SIZES if n != name]
        events[f"cirazok:size_{name}"] = {"add": {"component_groups": [f"cirazok:size_{name}"]},
                                          "remove": {"component_groups": others}}
    wj(os.path.join(BP, "entities/cirazok_npc.json"), {
        "format_version": "1.21.0", "minecraft:entity": {
            "description": {"identifier": ID, "is_spawnable": True, "is_summonable": True, "properties": {
                "cirazok:skin": {"type": "int", "range": [0, len(SKINS) - 1], "default": 0, "client_sync": True},
                "cirazok:pose": {"type": "int", "range": [0, len(POSES) - 1], "default": 0, "client_sync": True}}},
            "component_groups": groups,
            "components": {
                "minecraft:type_family": {"family": ["cirazok_npc", "npc_dummy"]},
                "minecraft:collision_box": {"width": 0.6, "height": 1.8},
                "minecraft:health": {"value": 20, "max": 20},
                "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}},
                "minecraft:physics": {},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:knockback_resistance": {"value": 1},
                "minecraft:persistent": {},
                "minecraft:movement": {"value": 0},
                "minecraft:fire_immune": {},
                "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_water": True, "breathes_air": True},
            },
            "events": events}})

    # commands: always work on the NPC nearest to you
    F = {}
    near = f"@e[type={ID},c=1]"
    for i, (k, disp, _) in enumerate(SKINS):
        F[f"npc/{k}"] = [f"execute at @s rotated ~ 0 run summon {ID} ^ ^ ^2 facing @s cirazok:skin_{k}"]
        F[f"npc/skin/{k}"] = [f"event entity {near} cirazok:skin_{k}"]
    F["npc/gangnam"] = F["npc/gangnam_boy"]  # short names people type
    F["npc/test"] = ["say Cirazok NPC pack radi!"]
    for bos, p in POSES:
        F[f"npc/{bos}"] = [f"event entity {near} cirazok:pose_{p}"]
        F[f"npc/svi/{bos}"] = [f"event entity @e[type={ID}] cirazok:pose_{p}"]
    for name, _ in SIZES:
        F[f"npc/{name}"] = [f"event entity {near} cirazok:size_{name}"]
    F["npc/gleda"] = [f"tag {near} add cz_gleda"]
    F["npc/ne_gleda"] = [f"tag {near} remove cz_gleda"]
    F["npc/svi/gledaju"] = [f"tag @e[type={ID}] add cz_gleda"]
    F["npc/svi/ne_gledaju"] = [f"tag @e[type={ID}] remove cz_gleda"]
    F["npc/okreni"] = [f"execute as {near} at @s run teleport @s ~ ~ ~ facing @p"]
    F["npc/obrisi"] = [f"kill {near}"]
    F["npc/svi/obrisi"] = [f"kill @e[type={ID}]"]
    F["npc/_tick"] = [f"execute as @e[type={ID},tag=cz_gleda] at @s run teleport @s ~ ~ ~ facing @p"]
    for name, lines in F.items():
        lines = [l for l in lines if "cz_npc_tmp" not in l]
        wt(os.path.join(BP, "functions", name + ".mcfunction"), "\n".join(lines) + "\n")
    wj(os.path.join(BP, "functions/tick.json"), {"values": ["npc/_tick"]})

    from icon import make_icon  # reuse the week's icon look
    week_rp = os.path.join(ROOT, "build", "CirazokWeek_RP")
    if os.path.exists(week_rp):
        make_icon(os.path.join(RP, "pack_icon.png"), week_rp)
        shutil.copy(os.path.join(RP, "pack_icon.png"), os.path.join(BP, "pack_icon.png"))

    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, "CirazokNPC.mcaddon")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for top in (BP, RP):
            for dp, _, files in os.walk(top):
                for f in sorted(files):
                    p = os.path.join(dp, f)
                    z.write(p, os.path.relpath(p, BUILD))
    write_notes()
    print(f"built {out}, {len(F)} functions, {len(SKINS)} skins")


def write_notes():
    L = []
    L.append("CIRAZOK NPC - KOMANDE")
    L.append("=====================")
    L.append("Svijet: Cheats ON, dodaj behavior pack 'Cirazok NPC BP' (resource pack dode sam).")
    L.append("Komande pises u chat. Sve komande osim stvaranja rade na NPC-u koji ti je NAJBLIZI.")
    L.append("PROVJERA da li je pack upaljen:  /function npc/test   (u chatu pise 'Cirazok NPC pack radi!')")
    L.append("Pazi: ime mora biti tacno kao u listi ispod (npr. gangnam_boy). /function npc/gangnam = Gangnam Boy.")
    L.append("")
    L.append("STVORI NPC-a (pojavi se 2 bloka ispred tebe, okrenut prema tebi)")
    for k, disp, _ in SKINS:
        L.append(f"  /function npc/{k:<14} -> {disp}")
    L.append("")
    L.append("PROMIJENI SKIN najblizem NPC-u:  /function npc/skin/<ime>   (npr. /function npc/skin/santa)")
    L.append("")
    L.append("POZE (najblizi NPC)                  SVI NPC-ovi odjednom")
    L.append("  /function npc/stoji                  /function npc/svi/stoji")
    L.append("  /function npc/sjedi                  /function npc/svi/sjedi")
    L.append("  /function npc/pljesce                /function npc/svi/pljesce")
    L.append("  /function npc/sjedi_pljesce          /function npc/svi/sjedi_pljesce")
    L.append("  Sjedenje: NPC sjedne na blok na kojem stoji (pod, slab, stepenica).")
    L.append("")
    L.append("OKRETANJE PREMA TEBI")
    L.append("  /function npc/gleda          -> najblizi se stalno okrece prema tebi")
    L.append("  /function npc/ne_gleda       -> prestane")
    L.append("  /function npc/svi/gledaju    /function npc/svi/ne_gledaju")
    L.append("  /function npc/okreni         -> okrene se prema tebi samo jednom")
    L.append("")
    L.append("VELICINA (najblizi NPC)")
    L.append("  /function npc/mini      (pola)")
    L.append("  /function npc/normal")
    L.append("  /function npc/veliki    (duplo)")
    L.append("")
    L.append("BRISANJE")
    L.append("  /function npc/obrisi         -> najblizi")
    L.append("  /function npc/svi/obrisi     -> svi NPC-ovi")
    L.append("")
    L.append("PRIMJER - publika koja sjedi i plješće i gleda u tebe:")
    L.append("  stani gdje hoces NPC-a -> /function npc/gangnam_boy -> /function npc/sjedi_pljesce -> /function npc/gleda")
    L.append("  ponovi za svakog. Na kraju: /function npc/svi/gledaju")
    L.append("")
    L.append("SVOJ SKIN (npr. skin skinut s NameMC):")
    L.append("  1. Skin mora biti PNG 64x64 (klasicni, ne 'slim').")
    L.append("  2. Posalji ga Claudeu, ili sam: preimenuj CirazokNPC.mcaddon u .zip, otvori")
    L.append("     CirazokNPC_RP/textures/entity/cirazok_npc/ i zamijeni custom1.png (ili custom2-4) svojim skinom")
    L.append("     (isto ime fajla!). Zatim zip preimenuj nazad u .mcaddon i uvezi ponovo.")
    L.append("  3. U igri: /function npc/custom1")
    L.append("")
    L.append("IMENA SKINOVA: " + ", ".join(k for k, _, _ in SKINS))
    wt(os.path.join(DIST, "NPC_KOMANDE.txt"), "\r\n".join(L) + "\r\n")


if __name__ == "__main__":
    build()
