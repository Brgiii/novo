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

R_IN = 11.5        # open radius of the tunnel
R_OUT = 12.6       # outer radius of the wall
TOP = 300          # start platform
SECTION = 38       # height of one level: falling this far onto a floor kills
LEVELS = 5
SPAWN = (0, TOP + 1, -15)
VERSION = [1, 0, 0]
NS = uuid.UUID("6f1c7d2e-3b4a-4c5d-9e8f-0a1b2c3d4e5f")


def uid(name):
    return str(uuid.uuid5(NS, name))


def c(color):
    return f"{color}_concrete"


# Each level: wall stripe colours, floor checker colours, ring round the hole, obstacle and its colour, hole centre.
# A player falling at full speed only drifts about 2 blocks sideways per level, so every hole sits
# close to the one above and each obstacle leaves that line open. Extra windows are decoys: they
# lead onto the checker floor.
LEVEL_SPECS = [
    dict(walls=("light_blue", "white"), floor=("yellow", "blue"), ring="orange", obstacle="bars_x", ob=c("red"), hole=(3, 3)),
    dict(walls=("magenta", "yellow"), floor=("lime", "purple"), ring="white", obstacle="windows", ob=c("orange"),
         windows=[(3, 2), (-6, 0), (0, -7), (-3, 6)], hole=(2, 1)),
    dict(walls=("orange", "cyan"), floor=("red", "white"), ring="black", obstacle="donut", ob=c("lime"), hole=(0, 0)),
    dict(walls=("purple", "lime"), floor=("pink", "black"), ring="yellow", obstacle="windows", ob=c("light_blue"),
         windows=[(0, -1), (6, 4), (-6, 4), (5, -6)], hole=(-1, -2)),
    dict(walls=("blue", "pink"), floor=None, ring=None, obstacle="bars_z", ob=c("white"), hole=(0, -1)),
]


def disc_cells(r):
    n = int(math.ceil(r))
    return [(x, z) for x in range(-n, n + 1) for z in range(-n, n + 1) if x * x + z * z <= r * r]


def ring_cells(r0, r1):
    n = int(math.ceil(r1))
    return [(x, z) for x in range(-n, n + 1) for z in range(-n, n + 1) if r0 * r0 < x * x + z * z <= r1 * r1]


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


def level_commands(i, spec):
    top = TOP - SECTION * i
    floor_y = top - SECTION
    mid = top - SECTION // 2
    cmds = [f"# level {i + 1}: y {top} .. {floor_y}"]
    # walls: 16 vertical stripes in two colours (looks like it spins when you turn while falling)
    for x, z in ring_cells(R_IN, R_OUT):
        sector = int((math.atan2(z, x) + math.pi) / (2 * math.pi) * 16) % 16
        cmds.append(f"fill {x} {floor_y} {z} {x} {top} {z} {c(spec['walls'][sector % 2])}")
    # obstacle in the middle of the level
    inside = disc_cells(R_IN)
    ob = spec["obstacle"]
    if ob == "bars_x":
        cells = [(x, z) for x, z in inside if z in (-7, -3, 1, 5)]
    elif ob == "bars_z":
        cells = [(x, z) for x, z in inside if x in (-6, -2, 2, 6)]
    elif ob == "windows":
        cells = [(x, z) for x, z in inside if all(math.hypot(x - wx, z - wz) > 2.3 for wx, wz in spec["windows"])]
    elif ob == "donut":
        cells = [(x, z) for x, z in inside if x * x + z * z > 5.5 * 5.5]
    cmds += fill_runs(cells, mid, spec["ob"])
    # invisible light so it is bright under every floor and obstacle
    for y in range(floor_y + 3, top, 6):
        for a in range(8):
            ang = a * math.pi / 4 + (y % 12) * 0.2
            cmds.append(f"setblock {round(9.5 * math.cos(ang))} {y} {round(9.5 * math.sin(ang))} light_block_15")
    hx, hz = spec["hole"]
    if spec["floor"]:
        # checker floor with a round hole and a coloured ring round it
        a, b = spec["floor"]
        for x, z in inside:
            d = math.hypot(x - hx, z - hz)
            if d <= 2.2:
                continue
            block = c(spec["ring"]) if d <= 3.4 else c(a if (x + z) % 2 == 0 else b)
            cmds.append(f"setblock {x} {floor_y} {z} {block}")
        cmds += [f"setblock {x} {floor_y} {z} air" for x, z in inside if math.hypot(x - hx, z - hz) <= 2.2]
    else:
        # last level: grass with a water pool to land in
        cmds += fill_runs(disc_cells(R_OUT), floor_y - 4, "stone")
        for y in range(floor_y - 3, floor_y):
            cmds += fill_runs(disc_cells(R_OUT), y, "dirt")
        cmds += fill_runs(inside, floor_y, "grass_block")
        for y in range(floor_y - 3, floor_y + 1):
            cmds += fill_runs([(x, z) for x, z in inside if math.hypot(x - hx, z - hz) <= 4.2], y, "water")
        for x, z in inside:
            if 6.5 < math.hypot(x, z) < 10 and (x * 7 + z * 13) % 9 == 0:
                cmds.append(f"setblock {x} {floor_y + 1} {z} {'poppy' if (x + z) % 2 else 'dandelion'}")
    return cmds


def platform_commands():
    cmds = ["# start platform"]
    plat = [(x, z) for x, z in disc_cells(20) if x * x + z * z > R_IN * R_IN]
    cmds += fill_runs(plat, TOP, "white_concrete")
    cmds += fill_runs([(x, z) for x, z in ring_cells(19, 20.6)], TOP, "black_concrete")
    # low colourful rim round the hole, open towards the spawn so you can walk in
    cols = ["red", "orange", "yellow", "lime", "light_blue", "purple"]
    for x, z in ring_cells(R_IN, R_OUT):
        if z < -9 and abs(x) <= 2:
            continue
        sector = int((math.atan2(z, x) + math.pi) / (2 * math.pi) * 12) % 12
        cmds.append(f"setblock {x} {TOP + 1} {z} {c(cols[sector % 6])}")
    return cmds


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
        "tickingarea add circle 0 200 0 2 cz_dropper true",
    ]


def functions():
    F = {}
    steps = [platform_commands()] + [level_commands(i, s) for i, s in enumerate(LEVEL_SPECS)]
    for n, cmds in enumerate(steps, 1):
        F[f"dropper/_korak{n}"] = cmds
    nsteps = len(steps)
    # building runs one step per tick once a player is in the world
    F["dropper/_tick"] = [
        "execute if entity @p unless block 0 319 0 barrier run function dropper/_prvi_put",
        f"execute if entity @p if score #korak cz_drop matches 1..{nsteps} run function dropper/_gradi",
    ]
    F["dropper/_prvi_put"] = [
        "setblock 0 319 0 barrier",
        "scoreboard objectives add cz_drop dummy",
        "scoreboard players set #korak cz_drop 1",
    ] + setup_commands()
    F["dropper/_gradi"] = [f"execute if score #korak cz_drop matches {n} run function dropper/_korak{n}" for n in range(1, nsteps + 1)] + [
        "scoreboard players add #korak cz_drop 1",
        f"execute if score #korak cz_drop matches {nsteps + 1} run function dropper/start",
        f"execute if score #korak cz_drop matches {nsteps + 1} run say Dropper je spreman! Skoci u rupu.",
    ]
    sx, sy, sz = SPAWN
    F["dropper/izgradi"] = [
        "scoreboard objectives add cz_drop dummy",
        "scoreboard players set #korak cz_drop 1",
        "setblock 0 319 0 barrier",
    ] + setup_commands() + [f"teleport @s {sx} {sy} {sz} facing 0 {sy} 0", "say Gradim dropper..."]
    F["dropper/start"] = [f"teleport @a {sx} {sy} {sz} facing 0 {sy} 0", "effect @a instant_health 1 10 true"]
    F["dropper/pogled_dole"] = [f"teleport @s {sx} {sy} {sz} facing 0 {TOP - 60} 0"]
    F["dropper/spawn_ovdje"] = ["spawnpoint @s ~ ~ ~"]
    F["dropper/spawn_start"] = [f"spawnpoint @a {sx} {sy} {sz}"]
    for i in range(1, LEVELS + 1):
        F[f"dropper/nivo{i}"] = [f"teleport @s 0 {TOP - SECTION * (i - 1) - 1} 0 facing 0 0 0"]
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
            "header": {"name": "Cirazok Dropper", "description": "Sareni dropper u 5 nivoa. /function dropper/start",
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


NOTES = """CIRAZOK DROPPER - UPUTE
=======================
Mapa: sareni tunel u 5 nivoa. Svaki nivo ima pod sa jednom rupom - promasis rupu = umres.
U sredini svakog nivoa je prepreka (sipke, pola poda, cep u sredini, krst, sipke).
Na dnu je trava i bazen - pogodi vodu i presao si.

INSTALACIJA
  CirazokDropper.mcworld   -> dupli klik. Udji u svijet i SACEKAJ par sekundi:
                              mapa se sama izgradi i u chatu pise "Dropper je spreman!".
  CirazokDropper_BP.mcpack -> isti dropper za neki tvoj svijet (Cheats ON, dodaj behavior pack,
                              pa /function dropper/izgradi). Gradi se oko koordinata 0 0, visina 110-301.

KOMANDE
  /function dropper/start        -> vrati te na start (vrh), okrenut prema rupi
  /function dropper/pogled_dole  -> start, ali gledas dole u tunel (dobro za prvi kadar)
  /function dropper/nivo1 .. nivo5 -> teleport na pocetak tog nivoa (za vjezbu)
  /function dropper/izgradi      -> izgradi (ili popravi) dropper ponovo
  /function dropper/spawn_ovdje  -> poslije smrti se vracas tu gdje sada stojis
  /function dropper/spawn_start  -> poslije smrti se opet vracas na start

VEC UKLJUCENO
  - odmah se respawnas poslije smrti (nema "You died" ekrana) -> brzi pokusaji za Grandmu
  - keep inventory (bucketi ostaju u ruci), nema mobova, uvijek je podne, nema kise

SNIMANJE (Grandma vs Baby, 3:4 split screen)
  1. Global Resources: CZ7_dropper (ili CZ7_dropper_stari) iznad Huss 2 packa -> likovi panicno masu.
  2. Snimak A: Grandma u ruci, umiri na 1. nivou vise puta.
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
