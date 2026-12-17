"""Builds the Cirazok Week addon: behavior pack + resource pack + .mcaddon.

    python3 tools/gen.py            -> build/ and dist/CirazokWeek.mcaddon
"""
import json
import os
import shutil
import sys
import uuid
import zipfile

sys.path.insert(0, os.path.dirname(__file__))
import choreo  # noqa: E402
import models  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")
DIST = os.path.join(ROOT, "dist")
BP = os.path.join(BUILD, "CirazokWeek_BP")
RP = os.path.join(BUILD, "CirazokWeek_RP")
VERSION = [1, 0, 0]
NS = uuid.UUID("6b1c9a4e-1f0e-4c38-9f61-2f3a7d0c5e11")
ENTITY_FORMAT = "1.26.10"


def uid(name):
    return str(uuid.uuid5(NS, name))


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(data)


def wjson(path, data, compact=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        if compact:
            json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
        else:
            json.dump(data, f, indent=2, ensure_ascii=False)


# ---- manifests ---------------------------------------------------------------------------------
def manifests():
    rp = {
        "format_version": 2,
        "header": {
            "name": "Cirazok Week RP",
            "description": "Baby, Grandma, Grandpa & Snowman dancers (CirazokBlocks)",
            "uuid": uid("rp-header"), "version": VERSION, "min_engine_version": [1, 21, 50],
        },
        "modules": [{"type": "resources", "uuid": uid("rp-module"), "version": VERSION}],
    }
    bp = {
        "format_version": 2,
        "header": {
            "name": "Cirazok Week BP",
            "description": "Dancers, stages, cameras and the dance tournament (/function cz/help)",
            "uuid": uid("bp-header"), "version": VERSION, "min_engine_version": [1, 21, 50],
        },
        "modules": [{"type": "data", "uuid": uid("bp-module"), "version": VERSION}],
        "dependencies": [{"uuid": uid("rp-header"), "version": VERSION}],
    }
    rp["dependencies"] = [{"uuid": uid("bp-header"), "version": VERSION}]
    wjson(os.path.join(RP, "manifest.json"), rp)
    wjson(os.path.join(BP, "manifest.json"), bp)


# ---- entities ---------------------------------------------------------------------------------
BPM_RANGE = range(60, 201)


def dancer_bp(key, info):
    w, h = info["box"]
    events = {f"cirazok:bpm_{b}": {"set_property": {"cirazok:bpm": b}} for b in BPM_RANGE}
    events["cirazok:hat_on"] = {"set_property": {"cirazok:hat": True}}
    events["cirazok:hat_off"] = {"set_property": {"cirazok:hat": False}}
    return {
        "format_version": ENTITY_FORMAT,
        "minecraft:entity": {
            "description": {
                "identifier": f"cirazok:{key}",
                "is_spawnable": True,
                "is_summonable": True,
                "properties": {
                    "cirazok:bpm": {"type": "int", "range": [60, 200], "default": 120, "client_sync": True},
                    "cirazok:hat": {"type": "bool", "default": False, "client_sync": True},
                },
            },
            "components": {
                "minecraft:type_family": {"family": ["cirazok_dancer", f"cirazok_{key}", "mob"]},
                "minecraft:collision_box": {"width": w, "height": h},
                "minecraft:health": {"value": 20, "max": 20},
                "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}},
                "minecraft:physics": {},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:knockback_resistance": {"value": 1},
                "minecraft:persistent": {},
                "minecraft:nameable": {},
                "minecraft:movement": {"value": 0},
                "minecraft:body_rotation_blocked": {},
                "minecraft:fire_immune": {},
                "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_water": True, "breathes_air": True},
            },
            "events": events,
        },
    }


def anchor_bp():
    return {
        "format_version": ENTITY_FORMAT,
        "minecraft:entity": {
            "description": {"identifier": "cirazok:anchor", "is_spawnable": False, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["cirazok_anchor", "inanimate"]},
                "minecraft:collision_box": {"width": 0.01, "height": 0.01},
                "minecraft:health": {"value": 1, "max": 1},
                "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}},
                "minecraft:physics": {"has_gravity": False, "has_collision": False},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:persistent": {},
                "minecraft:fire_immune": {},
                "minecraft:knockback_resistance": {"value": 1},
            },
        },
    }


def dancer_rp(key, info):
    base, overlay = info["egg"]
    return {
        "format_version": "1.10.0",
        "minecraft:client_entity": {
            "description": {
                "identifier": f"cirazok:{key}",
                "materials": {"default": "entity_alphatest"},
                "textures": {"default": f"textures/entity/cirazok/{key}"},
                "geometry": {"default": f"geometry.cirazok.{key}"},
                "animations": {"idle": "animation.cirazok.idle"},
                "scripts": {"animate": ["idle"]},
                "render_controllers": ["controller.render.cirazok.dancer"],
                "spawn_egg": {"base_color": base, "overlay_color": overlay},
            }
        },
    }


def anchor_rp():
    return {
        "format_version": "1.10.0",
        "minecraft:client_entity": {
            "description": {
                "identifier": "cirazok:anchor",
                "materials": {"default": "entity_alphatest"},
                "textures": {"default": "textures/entity/cirazok/baby"},
                "geometry": {"default": "geometry.cirazok.anchor"},
                "render_controllers": ["controller.render.cirazok.anchor"],
            }
        },
    }


def render_controllers():
    return {
        "format_version": "1.8.0",
        "render_controllers": {
            "controller.render.cirazok.dancer": {
                "geometry": "Geometry.default",
                "materials": [{"*": "Material.default"}],
                "textures": ["Texture.default"],
                "part_visibility": [{"*": True}, {"hat": "query.property('cirazok:hat')"}],
            },
            "controller.render.cirazok.anchor": {
                "geometry": "Geometry.default",
                "materials": [{"*": "Material.default"}],
                "textures": ["Texture.default"],
            },
        },
    }


# ---- functions -----------------------------------------------------------------------------------
FUNCS = {}


def fn(name, lines):
    FUNCS[name] = [l for l in lines if l is not None]


def rel(v):
    if abs(v) < 1e-9:
        return "~"
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return "~" + s


def P(x, y, z):
    return f"{rel(x)} {rel(y)} {rel(z)}"


class Builder:
    """Collects fill/setblock commands relative to the stage anchor."""

    def __init__(self):
        self.cmds = []

    def fill(self, x0, y0, z0, x1, y1, z1, block, mode=""):
        self.cmds.append(f"fill {P(x0, y0, z0)} {P(x1, y1, z1)} {block}{(' ' + mode) if mode else ''}")

    def set(self, x, y, z, block):
        self.cmds.append(f"setblock {P(x, y, z)} {block}")


LEAVES = 'spruce_leaves ["persistent_bit"=true]'
LOG_X = 'stripped_spruce_log ["pillar_axis"="x"]'
AT = "execute at @e[type=cirazok:anchor] run"
ALL = "@e[family=cirazok_dancer]"
BABY = "@e[type=cirazok:baby]"
GRANDMA = "@e[type=cirazok:grandma]"


def tree(B, cx, cz, base=1, layers=(2.3, 2.0, 1.6, 1.25, 0.9, 0.5)):
    B.fill(cx, 0, cz, cx, base, cz, "spruce_log")
    deco = ["red_wool", "gold_block", "ochre_froglight", "pearlescent_froglight", "verdant_froglight", "light_blue_wool"]
    n = 0
    for i, r in enumerate(layers):
        y = base + i
        R = int(r + 1)
        for dx in range(-R, R + 1):
            for dz in range(-R, R + 1):
                d2 = dx * dx + dz * dz
                if d2 > r * r:
                    continue
                edge = d2 > (r - 1) ** 2
                if edge and (dx * 3 + dz * 5 + y * 7) % 5 == 0:
                    B.set(cx + dx, y, cz + dz, deco[n % len(deco)])
                    n += 1
                else:
                    B.set(cx + dx, y, cz + dz, LEAVES)
    B.set(cx, base + len(layers), cz, "gold_block")
    B.set(cx, base + len(layers) + 1, cz, "light_block_15")


def presents(B, spots):
    cols = ["red_wool", "lime_wool", "light_blue_wool", "yellow_wool", "pink_wool", "white_wool"]
    for i, (x, z, h) in enumerate(spots):
        B.fill(x, 0, z, x, h - 1, z, cols[i % len(cols)])


def lights(B, spots):
    for x, y, z in spots:
        B.set(x, y, z, "light_block_15")


def stage_christmas():
    B = Builder()
    B.fill(-10, 0, -9, 10, 12, 7, "air")
    B.fill(-10, -1, -9, 10, -1, 7, "spruce_planks")
    # rug with lamps under it
    for x in (-3, 0, 3):
        for z in (-2, 1):
            B.set(x, -1, z, "sea_lantern")
    B.fill(-4, 0, -3, 4, 0, 2, "white_carpet")
    B.fill(-3, 0, -2, 3, 0, 1, "red_carpet")
    # back wall: candy-cane wallpaper over dark wood
    B.fill(-10, 0, 5, 10, 11, 6, "dark_oak_planks")
    for x in range(-10, 11):
        B.fill(x, 2, 4, x, 8, 4, "red_wool" if x % 2 == 0 else "white_wool")
    B.fill(-10, 0, 4, 10, 1, 4, "dark_oak_planks")
    B.fill(-10, 9, 4, 10, 9, 4, LOG_X)
    B.fill(-10, 10, 4, 10, 11, 4, "dark_oak_planks")
    # garland with coloured bulbs
    bulbs = ["ochre_froglight", "verdant_froglight", "pearlescent_froglight"]
    for x in range(-10, 11):
        B.set(x, 8, 3, bulbs[(x // 2) % 3] if x % 2 == 0 else LEAVES)
    # fireplace in the middle, behind the dancers
    B.fill(-3, 0, 2, 3, 4, 3, "brick_block")
    B.fill(-2, 0, 2, 2, 2, 3, "air")
    B.fill(-2, 0, 3, 2, 0, 3, "polished_blackstone")
    for x in (-1, 0, 1):
        B.set(x, 0, 3, "campfire")
    B.fill(-4, 5, 1, 4, 5, 3, "dark_oak_planks")  # mantel
    B.fill(-2, 6, 3, 2, 8, 3, "brick_block")  # chimney
    B.set(-3, 6, 2, 'candle ["lit"=true,"candles"=2]')
    B.set(3, 6, 2, 'candle ["lit"=true,"candles"=2]')
    # wreath on the chimney
    B.fill(-1, 6, 2, 1, 8, 2, LEAVES)
    B.set(0, 7, 2, "red_wool")
    B.set(0, 6, 1, 'lantern ["hanging"=false]')
    # tree behind Baby (screen left = +x), presents
    tree(B, 4, 2)
    presents(B, [(2, 1, 1), (3, 0, 1), (5, 0, 2), (6, 1, 1), (2, 2, 1)])
    # right side: lamp post and present pile
    B.fill(-4, 0, 2, -4, 2, 2, "spruce_fence")
    B.set(-4, 3, 2, "lantern")
    presents(B, [(-3, 1, 1), (-5, 1, 2), (-6, 2, 1)])
    # snow corners
    B.fill(-10, 0, -9, -7, 0, 3, 'snow_layer ["height"=1]')
    B.fill(7, 0, -9, 10, 0, 3, 'snow_layer ["height"=1]')
    lights(B, [(-2, 3, -2), (2, 3, -2), (0, 4, 0), (-5, 3, 0), (5, 3, 0), (0, 3, -5)])
    return B.cmds + ["time set 14500"]


def stage_disco():
    B = Builder()
    B.fill(-10, 0, -9, 10, 12, 7, "air")
    B.fill(-10, -2, -9, 10, -2, 7, "glowstone")
    cols = ["magenta_stained_glass", "light_blue_stained_glass", "yellow_stained_glass", "lime_stained_glass"]
    for x in range(-10, 10, 2):
        for z in range(-9, 7, 2):
            c = cols[((x // 2) + (z // 2)) % 4]
            B.fill(x, -1, z, x + 1, -1, z + 1, c)
    B.fill(-10, 0, 4, 10, 11, 6, "black_concrete")
    bars = ["pearlescent_froglight", "ochre_froglight", "verdant_froglight", "pearlescent_froglight"]
    for i, x in enumerate((-6, -3, 3, 6)):
        B.fill(x, 1, 3, x, 9, 3, bars[i])
    # speakers
    for x in (-2, 2):
        B.fill(x - 1 if x < 0 else x, 0, 3, x if x < 0 else x + 1, 3, 3, "black_wool")
        B.set(x, 1, 2, "gray_concrete")
        B.set(x, 3, 2, "gray_concrete")
    # light beams from the floor and a disco ball
    for x in range(-8, 9, 2):
        B.set(x, 0, 3, "end_rod")
    B.fill(0, 8, 2, 0, 11, 2, "iron_chain")
    B.set(0, 7, 2, "sea_lantern")
    B.fill(-10, 10, 3, 10, 10, 3, "magenta_concrete")
    lights(B, [(-2, 3, -2), (2, 3, -2), (0, 4, 0), (0, 3, -5)])
    return B.cmds + ["time set 18000"]


PODIUMS = [  # (x offset, character, podium block, banner block)
    (3, "baby", "light_blue_concrete", "light_blue_concrete"),
    (1, "grandma", "purple_concrete", "purple_concrete"),
    (-1, "grandpa", "green_concrete", "green_concrete"),
    (-3, "snowman", "white_concrete", "white_concrete"),
]


def stage_arena():
    B = Builder()
    B.fill(-11, 0, -16, 11, 14, 8, "air")
    B.fill(-11, -1, -16, 11, -1, 8, "polished_blackstone")
    # the pit with water at the bottom
    B.fill(-5, -12, -2, 5, -2, 2, "black_concrete")
    B.fill(-4, -11, -1, 4, -1, 1, "air")
    B.fill(-4, -11, -1, 4, -10, 1, "water")
    B.fill(-5, -1, -2, 5, -1, -2, "yellow_concrete")
    B.fill(-5, -1, 2, 5, -1, 2, "yellow_concrete")
    B.fill(-5, -1, -2, -5, -1, 2, "yellow_concrete")
    B.fill(5, -1, -2, 5, -1, 2, "yellow_concrete")
    for x, _, block, _ in PODIUMS:
        B.set(x, -1, 0, block)
    for y in (-3, -6, -9):
        B.fill(-4, y, 2, 4, y, 2, "sea_lantern")
    # back wall with a colour banner behind every fighter
    B.fill(-11, 0, 6, 11, 13, 7, "black_concrete")
    for x, _, _, banner in PODIUMS:
        B.fill(x, 1, 5, x, 10, 5, banner)
        B.set(x, 11, 5, "glowstone")
    B.fill(-11, 12, 5, 11, 12, 5, "red_concrete")
    for x in (-8, -6, 6, 8):
        B.fill(x, 0, 5, x, 9, 5, "gray_concrete")
        B.set(x, 10, 5, "sea_lantern")
    lights(B, [(x, 3, -2) for x, *_ in PODIUMS] + [(0, 5, -6), (0, 4, -12), (-7, 3, 0), (7, 3, 0)])
    return B.cmds + ["time set 18000"]


def stage_clear():
    return ["fill ~-11 ~-12 ~-16 ~11 ~14 ~8 air", "fill ~-11 ~-1 ~-16 ~11 ~-1 ~8 grass_block"]


# camera positions relative to the anchor (dancers stand at x = +-0.75, z = 0, facing the camera)
CAMS = {
    "wide": ((0, 1.05, -3.9), (0, 0.95, 0)),
    "close": ((0, 1.1, -2.7), (0, 1.05, 0)),
    "baby": ((0.75, 0.75, -1.7), (0.75, 0.75, 0)),
    "grandma": ((-0.75, 1.25, -1.9), (-0.75, 1.15, 0)),
    "low": ((0, 0.25, -2.6), (0, 1.25, 0)),
    "top": ((0, 4.5, -3.2), (0, 0.4, 0)),
}


def cam_set(pos, look, ease=None):
    e = f" ease {ease[0]} {ease[1]}" if ease else ""
    return f"{AT} camera @a set minecraft:free{e} pos {P(*pos)} facing {P(*look)}"


def functions():
    fn("cz/help", [
        'tellraw @s {"rawtext":[{"text":"§e§lCirazok Week§r\\n§b1)§r /function cz/setup\\n§b2)§r stage: cz/stage/christmas | disco | arena | here\\n§b3)§r video: cz/v/1_huss .. cz/v/8_dropper\\n§b4)§r cam: cz/cam/wide | close | push | sweep | low | clear\\n§b5)§r tempo: cz/bpm/up, cz/bpm/down or /event entity @e[family=cirazok_dancer] cirazok:bpm_132\\n§7Turnir: cz/stage/arena, cz/tour/spawn, cz/tour/win_baby (grandma, grandpa, snowman)"}]}',
    ])
    fn("cz/setup", [
        "gamerule commandblockoutput false",
        "gamerule sendcommandfeedback false",
        "gamerule dodaylightcycle false",
        "gamerule doweathercycle false",
        "gamerule domobspawning false",
        "gamerule showcoordinates false",
        "gamerule mobgriefing false",
        "scoreboard objectives add cz dummy",
        "scoreboard players set bpm cz 120",
        "weather clear",
        "time set 14500",
        'tellraw @s {"rawtext":[{"text":"§aCirazok Week spreman! §rSad: §e/function cz/stage/christmas§r (stani na ravno, ispred tebe treba 20x20 mjesta)"}]}',
    ])
    # placing the anchor: 6.5 blocks in front of the player, who is turned to face south
    fn("cz/here", [
        "kill @e[type=cirazok:anchor]",
        "teleport @s ~ ~ ~ 0 5",
        "execute at @s align xyz positioned ~0.5 ~ ~6.5 run summon cirazok:anchor ~ ~ ~",
        'tellraw @s {"rawtext":[{"text":"§aSidro postavljeno 6 blokova ispred tebe. §7Sad cz/v/... ili cz/spawn/duo"}]}',
    ])
    for name, builder in (("christmas", stage_christmas), ("disco", stage_disco), ("arena", stage_arena)):
        fn(f"cz/stage/_{name}", builder())
        fn(f"cz/stage/{name}", [
            "function cz/here",
            f"{AT} function cz/stage/_{name}",
            None if name != "arena" else "function cz/tour/spawn",
            "function cz/pov" if name != "arena" else None,
            f'tellraw @s {{"rawtext":[{{"text":"§aBina {name} je gotova."}}]}}',
        ])
    fn("cz/stage/here", ["function cz/here", "function cz/spawn/duo"])
    # first-person bucket videos: stand in the middle of the stage, looking at the back wall
    fn("cz/pov", ["execute at @e[type=cirazok:anchor] run teleport @s ~ ~ ~-1.2 0 8", "hud @s hide all"])
    fn("cz/pov_off", ["hud @s reset all"])
    fn("cz/stage/_clear", stage_clear())
    fn("cz/stage/clear", [f"{AT} function cz/stage/_clear", f"kill {ALL}", "kill @e[type=cirazok:anchor]", "function cz/cam/clear"])

    # spawning
    fn("cz/spawn/duo", [
        f"kill {ALL}",
        f"{AT} summon cirazok:baby ~0.75 ~ ~ 180 0",
        f"{AT} summon cirazok:grandma ~-0.75 ~ ~ 180 0",
        "function cz/dance/idle",
    ])
    fn("cz/spawn/grandpa", [f"{AT} summon cirazok:grandpa ~ ~ ~1.2 180 0", "function cz/dance/idle"])
    fn("cz/spawn/snowman", [f"{AT} summon cirazok:snowman ~2.2 ~ ~0.8 180 0", "function cz/dance/idle"])

    # hats and tempo
    fn("cz/hat/on", [f"event entity {ALL} cirazok:hat_on"])
    fn("cz/hat/off", [f"event entity {ALL} cirazok:hat_off"])
    for b in BPM_RANGE:
        fn(f"cz/bpm/{b}", ["scoreboard objectives add cz dummy", f"event entity {ALL} cirazok:bpm_{b}", f"scoreboard players set bpm cz {b}"])
    fn("cz/bpm/up", ["scoreboard objectives add cz dummy", "scoreboard players add bpm cz 2", "function cz/bpm/_apply"])
    fn("cz/bpm/down", ["scoreboard objectives add cz dummy", "scoreboard players remove bpm cz 2", "function cz/bpm/_apply"])
    fn("cz/bpm/_apply", [f"execute if score bpm cz matches {b} run event entity {ALL} cirazok:bpm_{b}" for b in BPM_RANGE] +
       ['tellraw @a {"rawtext":[{"text":"BPM: "},{"score":{"name":"bpm","objective":"cz"}}]}'])

    # dances: still first so the next one always restarts from the first beat
    for name in choreo.DANCES:
        fn(f"cz/dance/_{name}", [f'playanimation {ALL} animation.cirazok.{name} default 0 "0" cirazok.dance'])
        fn(f"cz/dance/{name}", [
            f'playanimation {ALL} animation.cirazok.still default 0 "0" cirazok.dance',
            f"schedule delay add cz/dance/_{name} 2t replace",
        ])
    fn("cz/dance/_huss_fail2", [
        f'playanimation {BABY} animation.cirazok.huss2 default 0 "0" cirazok.dance',
        f'playanimation {GRANDMA} animation.cirazok.huss_fail default 0 "0" cirazok.dance',
    ])
    fn("cz/dance/_trend_try2", [
        f'playanimation {BABY} animation.cirazok.trend_try_baby default 0 "0" cirazok.dance',
        f'playanimation {GRANDMA} animation.cirazok.trend_try default 0 "0" cirazok.dance',
    ])
    fn("cz/dance/stop", [f'playanimation {ALL} animation.cirazok.still default 0 "0" cirazok.dance'])

    # cameras
    for name, (pos, look) in CAMS.items():
        fn(f"cz/cam/{name}", ["function cz/cam/_rec", cam_set(pos, look)])
    fn("cz/cam/_rec", ["hud @a hide all", "effect @a invisibility 99999 0 true"])
    fn("cz/cam/push", ["function cz/cam/_rec", cam_set((0, 1.15, -5.2), (0, 1.0, 0)), "schedule delay add cz/cam/_push2 2t replace"])
    fn("cz/cam/_push2", [cam_set((0, 1.1, -2.9), (0, 1.0, 0), (20, "linear"))])
    fn("cz/cam/sweep", ["function cz/cam/_rec", cam_set((2.6, 1.2, -3.0), (0, 1.0, 0)), "schedule delay add cz/cam/_sweep2 2t replace"])
    fn("cz/cam/_sweep2", [cam_set((-2.6, 1.2, -3.0), (0, 1.0, 0), (12, "in_out_sine"))])
    fn("cz/cam/clear", ["camera @a clear", "hud @a reset all", "effect @a clear", "schedule delay clear cz/cam/_push2"])

    # one function per video
    videos = {
        "1_huss": dict(hat=False, bpm=120, dance="huss2", cam="push"),
        "2_jingle": dict(hat=True, bpm=128, dance="jingle", cam="wide"),
        "3_trend_try": dict(hat=True, bpm=120, dance="_trend_try2", cam="wide"),
        "4_gangnam": dict(hat=False, bpm=132, dance="gangnam", cam="push"),
        "5_huss_fail": dict(hat=False, bpm=120, dance="_huss_fail2", cam="wide"),
        "6_trend_master": dict(hat=True, bpm=120, dance="trend_master", cam="push"),
    }
    for v, o in videos.items():
        dance = o["dance"]
        start = (f"schedule delay add cz/dance/{dance} 40t replace" if dance.startswith("_")
                 else f"schedule delay add cz/dance/_{dance} 40t replace")
        fn(f"cz/v/{v}", [
            "function cz/spawn/duo",
            f"function cz/hat/{'on' if o['hat'] else 'off'}",
            f"function cz/bpm/{o['bpm']}",
            f"function cz/cam/{o['cam']}",
            f'playanimation {ALL} animation.cirazok.still default 0 "0" cirazok.dance',
            start,
        ])
    fn("cz/v/7_tournament", ["function cz/tour/spawn", "function cz/hat/on", "function cz/tour/win_baby"])

    tournament()


def tournament():
    fn("cz/tour/spawn", [
        f"kill {ALL}",
        "tag @e remove cz_f",
    ] + [f"{AT} summon cirazok:{who} ~{x} ~ ~ 180 0" for x, who, _, _ in PODIUMS] + [
        f"{AT} setblock ~{x} ~-1 ~ {block}" for x, _, block, _ in PODIUMS
    ] + [
        f"tag {ALL} add cz_f",
        "function cz/hat/on",
        "function cz/dance/idle",
        "function cz/tour/cam_wide",
    ])
    fn("cz/tour/cam_wide", ["function cz/cam/_rec", cam_set((0, 3.2, -10.5), (0, 0.6, 0))])
    fn("cz/tour/reset", [
        "schedule delay clear cz/tour/_t1", "schedule delay clear cz/tour/_t2", "schedule delay clear cz/tour/_t3",
        "schedule delay clear cz/tour/_t4", "schedule delay clear cz/tour/_t5", "schedule delay clear cz/tour/_t6",
        "schedule delay clear cz/tour/_t7", "schedule delay clear cz/tour/_t8", "schedule delay clear cz/tour/_t9",
        "schedule delay clear cz/tour/_t10", "schedule delay clear cz/tour/_t10b", "schedule delay clear cz/tour/_t11",
        "tag @e remove cz_out1", "tag @e remove cz_out2", "tag @e remove cz_out3", "tag @e remove cz_win",
    ])
    order_for = {  # winner -> who falls 1st, 2nd, 3rd (the final is always against the other star)
        "baby": ["snowman", "grandpa", "grandma"],
        "grandma": ["snowman", "grandpa", "baby"],
        "grandpa": ["snowman", "baby", "grandma"],
        "snowman": ["grandpa", "baby", "grandma"],
    }
    for win, outs in order_for.items():
        fn(f"cz/tour/win_{win}", ["function cz/tour/reset"] + [
            f"tag @e[type=cirazok:{o},tag=cz_f] add cz_out{i + 1}" for i, o in enumerate(outs)
        ] + [f"tag @e[type=cirazok:{win},tag=cz_f] add cz_win", "function cz/tour/run"])
    # timeline in ticks (20 = 1 s); round dances are 120 BPM: round 1 huss2, 2 gangnam, 3 jingle
    fn("cz/tour/run", [
        "function cz/tour/cam_wide",
        "function cz/bpm/120",
        'playanimation @e[tag=cz_f] animation.cirazok.still default 0 "0" cirazok.dance',
        "schedule delay add cz/tour/_t1 2t replace",
        "schedule delay add cz/tour/_t2 120t replace",
        "schedule delay add cz/tour/_t3 140t replace",
        "schedule delay add cz/tour/_t4 175t replace",
        "schedule delay add cz/tour/_t5 280t replace",
        "schedule delay add cz/tour/_t6 300t replace",
        "schedule delay add cz/tour/_t7 335t replace",
        "schedule delay add cz/tour/_t8 440t replace",
        "schedule delay add cz/tour/_t9 460t replace",
        "schedule delay add cz/tour/_t10 500t replace",
        "schedule delay add cz/tour/_t11 620t replace",
    ])

    def close_on(tag):
        return f"execute at @e[tag={tag}] run camera @a set minecraft:free pos ~ ~1.3 ~-2.6 facing ~ ~1 ~"

    def drop(tag):
        return [
            f"execute at @e[tag={tag}] run setblock ~ ~-1 ~ air",
            f"execute at @e[tag={tag}] run particle minecraft:huge_explosion_emitter ~ ~0.5 ~",
            f"execute at @e[tag={tag}] run playsound random.explode @a ~ ~ ~ 1 1",
            f'playanimation @e[tag={tag}] animation.cirazok.panic default 0 "0" cirazok.dance',
            f"execute at @e[tag={tag}] run camera @a set minecraft:free ease 1.2 out_quad pos ~ ~-6 ~-3.2 facing ~ ~-9 ~",
        ]

    def splash(tag, nxt, alive):
        return [
            f'playanimation @e[tag={tag}] animation.cirazok.sad default 0 "0" cirazok.dance',
            f"execute at @e[tag={tag}] run playsound random.splash @a ~ ~ ~ 1 1",
            "function cz/tour/cam_wide",
            f'playanimation {alive} animation.cirazok.{nxt} default 0 "0" cirazok.dance',
        ]

    alive1 = "@e[tag=cz_f,tag=!cz_out1]"
    alive2 = "@e[tag=cz_f,tag=!cz_out1,tag=!cz_out2]"
    fn("cz/tour/_t1", ['playanimation @e[tag=cz_f] animation.cirazok.huss2 default 0 "0" cirazok.dance'])
    fn("cz/tour/_t2", [close_on("cz_out1"), 'playanimation @e[tag=cz_out1] animation.cirazok.trend_try default 0 "0" cirazok.dance'])
    fn("cz/tour/_t3", drop("cz_out1"))
    fn("cz/tour/_t4", splash("cz_out1", "gangnam", alive1) + ["function cz/bpm/132"])
    fn("cz/tour/_t5", [close_on("cz_out2"), 'playanimation @e[tag=cz_out2] animation.cirazok.trend_try_baby default 0 "0" cirazok.dance'])
    fn("cz/tour/_t6", drop("cz_out2"))
    fn("cz/tour/_t7", splash("cz_out2", "jingle", alive2) + ["function cz/bpm/128"])
    fn("cz/tour/_t8", [
        "execute at @e[type=cirazok:anchor] run camera @a set minecraft:free ease 1 in_out_sine pos ~1 ~1.4 ~-4.2 facing ~1 ~1 ~",
        'playanimation @e[tag=cz_out3] animation.cirazok.huss_fail default 0 "0" cirazok.dance',
    ])
    fn("cz/tour/_t9", drop("cz_out3"))
    fn("cz/tour/_t10", [
        "function cz/bpm/120",
        'playanimation @e[tag=cz_out3] animation.cirazok.sad default 0 "0" cirazok.dance',
        'playanimation @e[tag=cz_win] animation.cirazok.trend_master default 0 "0" cirazok.dance',
        "execute at @e[tag=cz_win] run camera @a set minecraft:free pos ~ ~1.3 ~-3.6 facing ~ ~1 ~",
        "schedule delay add cz/tour/_t10b 2t replace",
        "execute at @e[tag=cz_win] run particle minecraft:totem_particle ~ ~1 ~",
        "execute at @e[tag=cz_win] run playsound random.totem @a ~ ~ ~ 1 1",
        "execute at @e[tag=cz_win] run playsound random.levelup @a ~ ~ ~ 1 1",
    ])
    fn("cz/tour/_t10b", ["execute at @e[tag=cz_win] run camera @a set minecraft:free ease 5 in_out_sine pos ~ ~1.1 ~-2.3 facing ~ ~1 ~"])
    fn("cz/tour/_t11", [
        'playanimation @e[tag=cz_win] animation.cirazok.cheer default 0 "0" cirazok.dance',
        "execute at @e[tag=cz_win] run particle minecraft:totem_particle ~ ~1.5 ~",
        "execute at @e[tag=cz_win] run playsound firework.blast @a ~ ~ ~ 1 1",
    ])


# ---- build ---------------------------------------------------------------------------------------
def build():
    shutil.rmtree(BUILD, ignore_errors=True)
    os.makedirs(DIST, exist_ok=True)
    manifests()

    # models + textures
    for key, info in models.CHARACTERS.items():
        m = info["build"]()
        wjson(os.path.join(RP, "models/entity/cirazok", f"{key}.geo.json"), m.geometry())
        os.makedirs(os.path.join(RP, "textures/entity/cirazok"), exist_ok=True)
        m.sheet.img.save(os.path.join(RP, "textures/entity/cirazok", f"{key}.png"))
        wjson(os.path.join(RP, "entity", f"{key}.entity.json"), dancer_rp(key, info))
        wjson(os.path.join(BP, "entities", f"{key}.json"), dancer_bp(key, info))
    wjson(os.path.join(RP, "models/entity/cirazok/anchor.geo.json"), {
        "format_version": "1.12.0",
        "minecraft:geometry": [{"description": {"identifier": "geometry.cirazok.anchor", "texture_width": 16, "texture_height": 16},
                                "bones": [{"name": "root", "pivot": [0, 0, 0]}]}],
    })
    wjson(os.path.join(RP, "entity/anchor.entity.json"), anchor_rp())
    wjson(os.path.join(BP, "entities/anchor.json"), anchor_bp())
    wjson(os.path.join(RP, "render_controllers/cirazok.render_controllers.json"), render_controllers())

    # animations
    anims = {}
    for name, (f, beats, bpm, loop) in choreo.DANCES.items():
        anims[f"animation.cirazok.{name}"] = choreo.bake(name, f, beats, loop)
    wjson(os.path.join(RP, "animations/cirazok.animation.json"), {"format_version": "1.8.0", "animations": anims}, compact=True)

    # texts
    lang = ["pack.name=Cirazok Week RP", "pack.description=CirazokBlocks dancers"]
    for key, info in models.CHARACTERS.items():
        lang.append(f"entity.cirazok:{key}.name={info['name']}")
        lang.append(f"item.spawn_egg.entity.cirazok:{key}.name=Spawn {info['name']}")
    lang.append("entity.cirazok:anchor.name=Stage Anchor")
    write(os.path.join(RP, "texts/en_US.lang"), "\n".join(lang) + "\n")
    wjson(os.path.join(RP, "texts/languages.json"), ["en_US"])

    # functions
    functions()
    for name, lines in FUNCS.items():
        for l in lines:
            assert " run run " not in l and "  " not in l, (name, l)
        write(os.path.join(BP, "functions", name + ".mcfunction"), "\n".join(lines) + "\n")

    # icons
    from icon import make_icon
    make_icon(os.path.join(RP, "pack_icon.png"), RP)
    shutil.copy(os.path.join(RP, "pack_icon.png"), os.path.join(BP, "pack_icon.png"))

    # package
    out = os.path.join(DIST, "CirazokWeek.mcaddon")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for top in (BP, RP):
            for dp, _, files in os.walk(top):
                for f in sorted(files):
                    p = os.path.join(dp, f)
                    z.write(p, os.path.relpath(p, BUILD))
    import hands
    packs = hands.build(BUILD, DIST, os.path.join(RP, "pack_icon.png"))
    print(f"bucket packs: {len(packs)}")
    n_cmd = sum(len(v) for v in FUNCS.values())
    print(f"built {out} ({os.path.getsize(out) // 1024} KiB), {len(FUNCS)} functions, {n_cmd} commands, {len(anims)} animations")


if __name__ == "__main__":
    build()
