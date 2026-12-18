"""Cirazok Dropper: a colourful 5-level dropper tunnel, built by a behavior pack.

Outputs (in dist/):
  CirazokDropper.mcworld  - flat world that builds the dropper by itself the first time you join
  CirazokDropper_BP.mcpack - the same builder for any other world (/function dropper/izgradi)
  DROPPER_UPUTE.txt       - what each command does (Bosnian)

The tunnel stands at x=0 z=0 from y=300 (start platform) down to y=110 (landing pool).
"""
import io
import json
import math
import os
import struct
import sys
import time
import uuid
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DIST = os.path.join(ROOT, "dist")
BUILD = os.path.join(ROOT, "build", "dropper")

R_IN = 12.5        # open radius of the tunnel
R_OUT = 13.6       # outer radius of the wall
TOP = 300          # start arena floor
ARENA = 24         # radius of the start arena
SPAWN = (0, TOP + 1, -20)
VERSION = [2, 0, 0]
NS = uuid.UUID("6f1c7d2e-3b4a-4c5d-9e8f-0a1b2c3d4e5f")


def uid(name):
    return str(uuid.uuid5(NS, name))


def c(color):
    return f"{color}_concrete"


# One continuous fall, top to bottom (y):
#   300       start arena, hole in the middle
#   300..262  part 1: two layers of bars (iron bars, then red glass panes across them)
#   262..238  part 2: big checker disc off to one side, go round it through the gap
#   238..215  part 3: floor with a small hole in the middle (white rim)
#   215..185  part 4: floor with a big jagged hole
#   185..165  part 5: glass floor, land on the slime/honey pad, walk to the small hole beside it
#   165..120  part 6: grass at the bottom, land in the water
# Wall colours per part (two-colour stripes). These are the ones to change for a new look.
WALLS = [
    (300, 262, ("blue", "light_blue")),
    (262, 238, ("cyan", "white")),
    (238, 215, ("lime", "green")),
    (215, 200, ("magenta", "pink")),
    (200, 185, ("yellow", "orange")),
    (185, 165, ("red", "white")),
    (165, 120, ("black", "gray")),
]
# Falling fast you only drift 1-2 blocks sideways per part, so the way down lines up:
# the gap beside the checker disc is on the -x side, and every hole below sits under it.
HOLE3 = (-9, 0)       # small hole in part 3
HOLE4 = (-7, 0)       # big jagged hole in part 4
PAD = (-6, 0)         # slime/honey pad on the glass floor
EXIT = (1, 0)         # small hole next to the pad
POOL = EXIT           # water at the bottom, straight under the exit


def disc_cells(r, cx=0, cz=0):
    n = int(math.ceil(r)) + 1
    return [(x, z) for x in range(cx - n, cx + n + 1) for z in range(cz - n, cz + n + 1)
            if (x - cx) ** 2 + (z - cz) ** 2 <= r * r]


def ring_cells(r0, r1, cx=0, cz=0):
    return [(x, z) for x, z in disc_cells(r1, cx, cz) if (x - cx) ** 2 + (z - cz) ** 2 > r0 * r0]


def row_runs(cells):
    """Merge cells into runs along x for each z: [(x0, x1, z)]."""
    rows = {}
    for x, z in cells:
        rows.setdefault(z, []).append(x)
    runs = []
    for z, xs in sorted(rows.items()):
        xs.sort()
        start = prev = xs[0]
        for x in xs[1:]:
            if x != prev + 1:
                runs.append((start, prev, z))
                start = x
            prev = x
        runs.append((start, prev, z))
    return runs


def fill_runs(cells, y, block):
    return [f"fill {x0} {y} {z} {x1} {y} {z} {block}" for x0, x1, z in row_runs(cells)]


def inside(r=R_IN):
    return disc_cells(r)


def walls_commands():
    cmds = ["# tunnel walls: vertical stripes (look like they spin when you turn while falling)"]
    for top, bottom, (a, b) in WALLS:
        for x, z in ring_cells(R_IN, R_OUT):
            sector = int((math.atan2(z, x) + math.pi) / (2 * math.pi) * 24) % 24
            cmds.append(f"fill {x} {bottom} {z} {x} {top} {z} {c(a if sector % 2 else b)}")
        for y in range(bottom + 3, top, 6):  # invisible light, it is dark under the floors
            for k in range(8):
                ang = k * math.pi / 4 + (y % 12) * 0.2
                cmds.append(f"setblock {round(10.5 * math.cos(ang))} {y} {round(10.5 * math.sin(ang))} light_block_15")
    return cmds


def arena_commands():
    cmds = ["# start arena"]
    floor = [(x, z) for x, z in disc_cells(ARENA) if x * x + z * z > R_IN * R_IN]
    for x0, x1, z in row_runs(floor):
        for x in range(x0, x1 + 1):
            h = (x * 31 + z * 17) % 7
            block = "orange_concrete" if h < 4 else ("white_terracotta" if h < 6 else "light_blue_terracotta")
            cmds.append(f"setblock {x} {TOP} {z} {block}")
    # gold marks where to jump in: the way down is on the -x side (right of the start)
    cmds.append(f"fill -16 {TOP} -1 -13 {TOP} 1 gold_block")
    for x, z in ring_cells(ARENA, ARENA + 1.2):
        block = "cyan_terracotta" if (x + z) % 3 else "blue_terracotta"
        cmds.append(f"fill {x} {TOP} {z} {x} {TOP + 7} {z} {block}")
    return cmds


def part1_commands():
    cmds = ["# part 1: bars"]
    cmds += [f"fill {x0} 290 {z} {x1} 290 {z} iron_bars" for x0, x1, z in row_runs(inside()) if z % 2 == 0]
    cols = {}
    for x, z in inside():
        if x % 2 == 0:
            cols.setdefault(x, []).append(z)
    cmds += [f"fill {x} 277 {min(zs)} {x} 277 {max(zs)} red_stained_glass_pane" for x, zs in sorted(cols.items())]
    return cmds


def part2_commands():
    cmds = ["# part 2: checker disc off to one side - go round it"]
    for x, z in disc_cells(10.5, 4, 0):
        if x * x + z * z <= R_IN * R_IN:
            cmds.append(f"setblock {x} 246 {z} {'lime_concrete' if (x + z) % 2 else 'red_concrete'}")
    return cmds


def part3_commands():
    cmds = ["# part 3: floor with a small hole in the middle"]
    cmds += fill_runs(ring_cells(8.5, R_IN), 215, "red_concrete")
    cmds += fill_runs(disc_cells(8.5), 215, "orange_concrete")
    hx, hz = HOLE3
    cmds += [f"setblock {x} 215 {z} quartz_block" for x, z in ring_cells(1.6, 2.6, hx, hz)]
    cmds += fill_runs(disc_cells(1.6, hx, hz), 215, "air")
    return cmds


def part4_commands():
    cmds = ["# part 4: floor with a big jagged hole"]
    hx, hz = HOLE4
    cmds += fill_runs(inside(), 185, "pink_terracotta")
    for x, z in ring_cells(4.6, 6.2, hx, hz):
        if x * x + z * z > R_IN * R_IN:
            continue
        if (x + z) % 2 == 0:
            cmds.append(f"setblock {x} 185 {z} quartz_block")
            cmds.append(f"setblock {x} 186 {z} quartz_block")
        else:
            cmds.append(f"setblock {x} 185 {z} pink_terracotta")
    cmds += fill_runs([(x, z) for x, z in disc_cells(4.6, hx, hz) if x * x + z * z <= R_IN * R_IN], 185, "air")
    return cmds


def part5_commands():
    cmds = ["# part 5: glass floor with a slime/honey pad and a small exit hole"]
    px, pz = PAD
    ex, ez = EXIT
    cmds += fill_runs(inside(), 165, "purple_stained_glass")
    cmds += [f"setblock {x} 165 {z} white_concrete" for x, z in ring_cells(3.6, 4.4, px, pz)]
    cmds += [f"setblock {x} 165 {z} slime" for x, z in ring_cells(2.6, 3.6, px, pz)]
    cmds += [f"setblock {x} 165 {z} {'slime' if (x + z) % 2 else 'honey_block'}" for x, z in disc_cells(2.6, px, pz)]
    cmds += [f"setblock {x} 165 {z} quartz_block" for x, z in ring_cells(1.1, 2.2, ex, ez)]
    cmds += [f"setblock {x} 165 {z} air" for x, z in disc_cells(1.1, ex, ez)]
    return cmds


def part6_commands():
    cmds = ["# part 6: grass, trees and a water pool at the bottom"]
    bottom = 120
    cmds += fill_runs(disc_cells(R_OUT), bottom - 3, "stone")
    for y in (bottom - 2, bottom - 1):
        cmds += fill_runs(disc_cells(R_OUT), y, "dirt")
    cmds += fill_runs(inside(), bottom, "grass_block")
    px, pz = POOL
    for y in (bottom - 1, bottom):
        cmds += [f"fill {px - 1} {y} {pz - 1} {px + 1} {y} {pz + 1} water"]
    for k in range(7):  # small trees round the edge
        ang = k * 2 * math.pi / 7 + 0.3
        tx, tz = round(9 * math.cos(ang)), round(9 * math.sin(ang))
        cmds.append(f"fill {tx - 1} {bottom + 3} {tz - 1} {tx + 1} {bottom + 4} {tz + 1} oak_leaves")
        cmds.append(f"setblock {tx} {bottom + 5} {tz} oak_leaves")
        cmds.append(f"fill {tx} {bottom + 1} {tz} {tx} {bottom + 3} {tz} oak_log")
    for x, z in inside():
        d = math.hypot(x - px, z - pz)
        if 3 < d < 7 and (x * 7 + z * 13) % 11 == 0:
            cmds.append(f"setblock {x} {bottom + 1} {z} {'poppy' if (x + z) % 2 else 'dandelion'}")
    return cmds


def platform_commands():
    return arena_commands()


def build_steps():
    return [arena_commands(), walls_commands(), part1_commands() + part2_commands(),
            part3_commands() + part4_commands(), part5_commands(), part6_commands()]


PRACTICE = [("nivo1", 0, TOP + 1), ("nivo2", -9, 260), ("nivo3", HOLE3[0], 236), ("nivo4", HOLE4[0], 212),
            ("nivo5", PAD[0], 182), ("nivo6", EXIT[0], 162)]


def setup_commands():
    sx, sy, sz = SPAWN
    return [
        "gamerule doimmediaterespawn true",
        "gamerule keepinventory true",
        "gamerule domobspawning false",
        "gamerule dodaylightcycle false",
        "gamerule doweathercycle false",
        "gamerule falldamage true",
        "gamerule spawnradius 0",
        "gamerule showcoordinates false",
        "time set noon",
        "weather clear",
        f"setworldspawn {sx} {sy} {sz}",
        f"spawnpoint @a {sx} {sy} {sz}",
    ]


def functions():
    F = {}
    steps = build_steps()
    for n, cmds in enumerate(steps, 1):
        F[f"dropper/_korak{n}"] = cmds
    nsteps = len(steps)
    sx, sy, sz = SPAWN
    # the whole build runs once the chunks round the tunnel are loaded (fills fail in unloaded chunks)
    F["dropper/_sve"] = [f"function dropper/_korak{n}" for n in range(1, nsteps + 1)] + [
        "function dropper/start", "say Dropper je spreman! Skoci u rupu."]
    load = "schedule on_area_loaded add circle 0 200 0 2 dropper/_sve"
    F["dropper/_tick"] = ["execute if entity @p unless block 0 319 0 barrier run function dropper/_prvi_put"]
    F["dropper/_prvi_put"] = ["setblock 0 319 0 barrier"] + setup_commands() + [load]
    F["dropper/izgradi"] = setup_commands() + [f"teleport @s {sx} {sy} {sz} facing 0 {sy} 0",
                                               "say Gradim dropper, sacekaj par sekundi...", load]
    F["dropper/start"] = [f"teleport @a {sx} {sy} {sz} facing 0 {sy} 0", "effect @a instant_health 1 10 true"]
    F["dropper/pogled_dole"] = [f"teleport @s {sx} {sy} {sz} facing 0 {TOP - 40} 0"]
    F["dropper/spawn_ovdje"] = ["spawnpoint @s ~ ~ ~"]
    F["dropper/spawn_start"] = [f"spawnpoint @a {sx} {sy} {sz}"]
    for name, x, y in PRACTICE:
        F[f"dropper/{name}"] = [f"teleport @s {x} {y} 0 facing {x} 0 0"]
    return F


def check(F):
    """Block names against the game's list, command names against the command list."""
    meta = os.environ.get("MC_META", "/tmp/claude-0/s/514175728637/scratchpad/ms/bs/metadata")
    try:
        blocks = {b["name"].split(":")[-1] for b in json.load(open(os.path.join(meta, "vanilladata_modules/mojang-blocks.json")))["data_items"]}
        cmds = {c["name"] for c in json.load(open(os.path.join(meta, "command_modules/mojang-commands.json")))["commands"]}
    except (OSError, KeyError) as e:
        print("skip check:", e)
        return
    bad = set()
    for lines in F.values():
        for line in lines:
            if line.startswith("#"):
                continue
            words = line.split()
            if words[0] not in cmds:
                bad.add("cmd " + words[0])
            if words[0] in ("fill", "setblock") and words[-1] not in blocks:
                bad.add("block " + words[-1])
            assert "  " not in line and " run run " not in line, line
    print("check:", sorted(bad) or "ok")
    assert not bad


# ---- files ---------------------------------------------------------------------------------
def bp_files(F):
    files = {
        "manifest.json": json.dumps({
            "format_version": 2,
            "header": {"name": "Cirazok Dropper", "description": "Sareni dropper. /function dropper/izgradi",
                       "uuid": uid("bp"), "version": VERSION, "min_engine_version": [1, 21, 0]},
            "modules": [{"type": "data", "uuid": uid("bp-m"), "version": VERSION}],
        }, indent=2),
        "functions/tick.json": json.dumps({"values": ["dropper/_tick"]}, indent=2),
    }
    for name, lines in F.items():
        files[f"functions/{name}.mcfunction"] = "\n".join(lines) + "\n"
    icon = os.path.join(ROOT, "build", "npc", "CirazokNPC_BP", "pack_icon.png")
    if os.path.exists(icon):
        files["pack_icon.png"] = open(icon, "rb").read()
    return files


# little-endian NBT, just enough for level.dat
def nbt_payload(tag, v):
    if tag == 1: return struct.pack("<b", v)
    if tag == 3: return struct.pack("<i", v)
    if tag == 4: return struct.pack("<q", v)
    if tag == 8:
        b = v.encode()
        return struct.pack("<H", len(b)) + b
    if tag == 9:
        et, items = v
        return struct.pack("<bi", et, len(items)) + b"".join(nbt_payload(et, x) for x in items)
    if tag == 10:
        return b"".join(nbt_named(t, k, x) for k, (t, x) in v.items()) + b"\x00"
    raise ValueError(tag)


def nbt_named(tag, name, v):
    n = name.encode()
    return struct.pack("<bH", tag, len(n)) + n + nbt_payload(tag, v)


def level_dat():
    B, I, L, S, LIST, COMP = 1, 3, 4, 8, 9, 10
    ver = [1, 21, 0, 0, 0]
    layers = {"biome_id": 1, "block_layers": [
        {"block_name": "minecraft:bedrock", "count": 1},
        {"block_name": "minecraft:dirt", "count": 2},
        {"block_name": "minecraft:grass_block", "count": 1}],
        "encoding_version": 6, "structure_options": None, "world_version": "version.post_1_18"}
    sx, sy, sz = SPAWN
    root = {
        "StorageVersion": (I, 10),
        "NetworkVersion": (I, 686),
        "LevelName": (S, "Cirazok Dropper"),
        "Generator": (I, 2),
        "FlatWorldLayers": (S, json.dumps(layers, separators=(",", ":"))),
        "GameType": (I, 0),
        "Difficulty": (I, 0),
        "SpawnX": (I, sx), "SpawnY": (I, sy), "SpawnZ": (I, sz),
        "RandomSeed": (L, 20261218),
        "Time": (L, 6000),
        "LastPlayed": (L, int(time.time())),
        "commandsEnabled": (B, 1),
        "hasBeenLoadedInCreative": (B, 1),
        "texturePacksRequired": (B, 0),
        "lastOpenedWithVersion": (LIST, (I, ver)),
        "MinimumCompatibleClientVersion": (LIST, (I, ver)),
        "doimmediaterespawn": (B, 1),
        "keepinventory": (B, 1),
        "domobspawning": (B, 0),
        "dodaylightcycle": (B, 0),
        "doweathercycle": (B, 0),
        "spawnradius": (I, 0),
        "showcoordinates": (B, 0),
        "experiments": (COMP, {"experiments_ever_used": (B, 0), "saved_with_toggled_experiments": (B, 0)}),
    }
    body = nbt_named(COMP, "", root)
    return struct.pack("<ii", 10, len(body)) + body


def write_zip(path, files):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)


NOTES = """CIRAZOK DROPPER v2 - UPUTE
==========================
Jedan dugi pad kroz sareni tunel:
  1. sipke (iron bars, pa crvene staklene sipke preko njih) - provuci se izmedju
  2. veliki sahovski disk - obidji ga kroz procjep na DESNOJ strani (gledano sa starta)
     TRIK: uskoci u tunel kod zlatnih blokova na podu (desno od starta), jer kad padas
     brzo jedva se pomjeras u stranu
  3. pod sa malom rupom u sredini (bijeli rub)
  4. pod sa velikom rupom
  5. ljubicasti stakleni pod: SLETI NA SLIME/HONEY PODLOGU u sredini (sve ostalo = smrt),
     pa sidji u malu rupu pored nje
  6. trava i drvece na dnu - pogodi vodu

INSTALACIJA (CirazokDropper_BP.mcpack)
  1. Settings -> Storage: obrisi stari Cirazok Dropper (ako ga imas).
  2. Dupli klik na CirazokDropper_BP.mcpack.
  3. Novi Flat svijet, Cheats ON, Behavior Packs -> Cirazok Dropper -> Activate.
  4. U svijetu: /function dropper/izgradi  -> za par sekundi pise "Dropper je spreman!"
     Gradi se oko koordinata 0 0, visina 117-308. Start je na 0 301 -20.

KOMANDE
  /function dropper/start        -> vrati te na start, okrenut prema rupi
  /function dropper/pogled_dole  -> start, ali gledas dole u tunel (prvi kadar)
  /function dropper/nivo1 .. nivo6 -> teleport iznad tog dijela (za vjezbu)
  /function dropper/izgradi      -> izgradi (ili popravi) dropper ponovo
  /function dropper/spawn_ovdje  -> poslije smrti se vracas tu gdje sada stojis
  /function dropper/spawn_start  -> poslije smrti se opet vracas na start

VEC UKLJUCENO
  - odmah se respawnas poslije smrti (nema "You died" ekrana) -> brzi pokusaji za Grandmu
  - keep inventory (bucketi ostaju u ruci), nema mobova, uvijek je podne, nema kise

SNIMANJE (Grandma vs Baby, 3:4 split screen)
  1. Global Resources: CZ7_dropper (ili CZ7_dropper_stari) iznad Huss 2 packa -> likovi panicno masu.
  2. Snimak A: Grandma u ruci, umire na sipkama na pocetku, vise puta.
  3. Snimak B: Baby u ruci, prodji sve do vode.
  4. CapCut: A gore, B dole, preko stavi VS_linija_3x4.png.
"""


def build():
    F = functions()
    check(F)
    os.makedirs(DIST, exist_ok=True)
    bp = bp_files(F)
    write_zip(os.path.join(DIST, "CirazokDropper_BP.mcpack"), bp)
    world = {"level.dat": level_dat(), "levelname.txt": "Cirazok Dropper",
             "world_behavior_packs.json": json.dumps([{"pack_id": uid("bp"), "version": VERSION}], indent=2)}
    for name, data in bp.items():
        world[f"behavior_packs/cirazok_dropper/{name}"] = data
    write_zip(os.path.join(DIST, "CirazokDropper.mcworld"), world)
    with open(os.path.join(DIST, "DROPPER_UPUTE.txt"), "w", newline="\r\n") as f:
        f.write(NOTES)
    # unpacked copy for previews
    for name, data in bp.items():
        p = os.path.join(BUILD, "bp", name)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data if isinstance(data, bytes) else data.encode())
    n = sum(len(v) for v in F.values())
    print(f"built CirazokDropper.mcworld + BP: {len(F)} functions, {n} commands, biggest step "
          f"{max(len(v) for k, v in F.items() if '_korak' in k)}")


if __name__ == "__main__":
    build()
