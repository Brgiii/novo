"""Per-video resource packs for the bucket format: the characters are held in first person.

They sit on top of the user's own "CirazokBlocks - Huss Huss 2" pack, which already holds
the buckets in both hands (Oreville Actions & Stuff, hands at +-6.5). That pack draws
  minecraft:axolotl_bucket -> geometry.cirazok.huss2_a + textures/cr7/huss2_a + animation.cirazok.huss2_a (Baby)
  minecraft:cod_bucket     -> geometry.cirazok.huss2_b + textures/cr7/huss2_b + animation.cirazok.huss2_b (Grandma)
so a pack that only redefines those three things swaps the characters and the dance, and
nothing of the Huss pack is copied.

Two looks per video:
  new  - the new Baby/Grandma models (with Christmas hats where the video wants them)
  old  - keeps the characters from the Huss pack, only the dance changes
Both hands are timed from the world clock, so Baby and Grandma always dance in sync,
whenever each bucket was put in the hand.
"""
import json
import os
import shutil
import uuid
import zipfile

import choreo
import models

NS = uuid.UUID("0f3d5a11-8c2e-4d7b-9a40-6c1e2b7f9d23")
VERSION = [1, 0, 0]

# the bucket slots of the Huss pack
SLOT = {"baby": "huss2_a", "grandma": "huss2_b"}
# character height in the hand, in pixels (the Huss characters are about 15 px)
HEIGHT = {"baby": 13.5, "grandma": 15.5}

VIDEOS = [
    # id, title, baby dance, grandma dance, bpm, hats
    ("1_huss2", "HUSS HUSS 2 (nova koreografija)", "huss2", "huss2", 120, False),
    ("2_jingle", "Jingle Bell Brazil", "jingle", "jingle", 128, True),
    ("3_trend_try", "Trend - try", "trend_try_baby", "trend_try", 120, True),
    ("4_gangnam", "Gangnam", "gangnam", "gangnam", 132, False),
    ("5_huss_fail", "Grandma tries HUSS HUSS", "huss2", "huss_fail", 120, False),
    ("6_trend_master", "Trend - mastered", "trend_master", "trend_master", 120, True),
    ("7_dropper", "Dropper - panika dok padaju", "panic", "panic", 120, False),
]

# the old Huss characters are the same height; make the Baby clearly smaller than Grandma
OLD_SHRINK = {"baby": 0.72, "grandma": 1.0}
NEW_BONES = {"root": "cz_root", "body": "cz_body", "head": "cz_head", "hat": "cz_hat",
             "rightArm": "cz_rightArm", "leftArm": "cz_leftArm", "rightLeg": "cz_rightLeg", "leftLeg": "cz_leftLeg"}
OLD_BONES = {"root": "vfxdyjy", "body": "cluywaa_body", "head": "cluywaa_head",
             "rightArm": "cluywaa_rightArm", "leftArm": "cluywaa_leftArm",
             "rightLeg": "cluywaa_rightLeg", "leftLeg": "cluywaa_leftLeg"}


def uid(name):
    return str(uuid.uuid5(NS, name))


def model_height(m):
    top = 0
    for b in m.bones:
        if b["name"] == "hat":
            continue
        for c in b["cubes"]:
            top = max(top, c["origin"][1] + c["size"][1])
    return top


def per_face_uv(u, v, w, h, d):
    """The box-uv layout written out per face, so the cube can be scaled freely."""
    return {
        "north": {"uv": [u + d, v + d], "uv_size": [w, h]},
        "east": {"uv": [u, v + d], "uv_size": [d, h]},
        "south": {"uv": [u + 2 * d + w, v + d], "uv_size": [w, h]},
        "west": {"uv": [u + d + w, v + d], "uv_size": [d, h]},
        "up": {"uv": [u + d + w, v + d], "uv_size": [-w, -d]},
        "down": {"uv": [u + d + 2 * w, v], "uv_size": [-w, d]},
    }


def held_geometry(key, hat):
    """The new character, scaled to bucket size, on the Huss pack's hand skeleton."""
    m = models.CHARACTERS[key]["build"]()
    s = HEIGHT[key] / model_height(m)

    def sc(v):
        return [round(x * s, 4) for x in v]

    bones = [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "bgzlujc", "parent": "root", "pivot": [0, 0, 0],
         "binding": "c.item_slot == 'torso' ? 'body' : q.item_slot_to_bone_name(c.item_slot)"},
        {"name": "vfxdyjy", "parent": "bgzlujc", "pivot": [0, 4.5, 0]},
    ]
    for b in m.bones:
        if b["name"] == "hat" and not hat:
            continue
        nb = {"name": NEW_BONES[b["name"]], "parent": NEW_BONES[b.get("parent", "")] if b.get("parent") else "vfxdyjy",
              "pivot": sc(b["pivot"])}
        if b.get("rotation"):
            nb["rotation"] = b["rotation"]
        cubes = []
        for c in b["cubes"]:
            w, h, d = (int(x) for x in c["size"])
            nc = {"origin": sc(c["origin"]), "size": sc(c["size"]), "uv": per_face_uv(c["uv"][0], c["uv"][1], w, h, d)}
            if c.get("inflate"):
                nc["inflate"] = round(c["inflate"] * s, 4)
            if c.get("rotation"):
                nc["rotation"] = c["rotation"]
                nc["pivot"] = sc(c["pivot"])
            cubes.append(nc)
        if cubes:
            nb["cubes"] = cubes
        bones.append(nb)
    # empty bones the Huss pack's other animations look for
    for name, parent in (("thug_glasses", NEW_BONES["head"]), ("cr7_ball", "vfxdyjy"), ("cr7_text", "bgzlujc"), ("hb_ball", "vfxdyjy")):
        bones.append({"name": name, "parent": parent, "pivot": [0, 0, 0]})
    geo = {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {"identifier": f"geometry.cirazok.{SLOT[key]}", "texture_width": models.TEX,
                            "texture_height": models.TEX, "visible_bounds_width": 5, "visible_bounds_height": 5,
                            "visible_bounds_offset": [0, 1, 0]},
            "bones": bones,
        }],
    }
    return geo, m.sheet.img, s


def held_animation(dance, bpm, bone_map, pos_scale, mouth=False, shrink=1.0):
    """shrink < 1 makes the whole character smaller (scaled on the vfxdyjy bone, feet kept down)."""
    fn, beats, _, _ = choreo.DANCES[dance]
    a = choreo.bake(dance, fn, beats, True)
    bones = {}
    for name, chans in a["bones"].items():
        if name not in bone_map:
            continue
        out = {}
        for ch, keys in chans.items():
            if ch == "position" and isinstance(keys, dict):
                keys = {t: {**k, "post": [round(x * pos_scale, 3) for x in k["post"]]} for t, k in keys.items()}
            out[ch] = keys
        bones[bone_map[name]] = out
    if shrink != 1.0:
        top = bone_map["root"]
        drop = -4.5 * (1 - shrink)  # vfxdyjy turns around y = 4.5 px: keep the feet on the bucket
        ch = bones.setdefault(top, {})
        pos = ch.get("position")
        if isinstance(pos, dict):
            ch["position"] = {t: {**k, "post": [k["post"][0], round(k["post"][1] + drop, 3), k["post"][2]]} for t, k in pos.items()}
        else:
            ch["position"] = [0, drop, 0]
        ch["scale"] = shrink
    if mouth:  # the Huss characters sing along
        bones["huss_mouth"] = {"scale": [1, "0.3+1.9*math.abs(math.sin(q.anim_time*450))", 1]}
        bones["hb_ball"] = {"scale": 0}  # the basketball from HUSS 2 is not part of these dances
    length = beats * 0.5
    return {
        "loop": True,
        "animation_length": length,
        # world clock: both hands always on the same beat
        "anim_time_update": f"math.mod((q.time_stamp + q.frame_alpha) / 20 * {bpm / 120:.4f}, {length})",
        "bones": bones,
    }


def zipdir(src, out):
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for dp, _, files in os.walk(src):
            for f in sorted(files):
                p = os.path.join(dp, f)
                z.write(p, os.path.relpath(p, src))


def build(build_dir, dist_dir, icon):
    out_dir = os.path.join(dist_dir, "bucket_packs")
    shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(os.path.join(out_dir, "stari_likovi"), exist_ok=True)
    made = []
    for vid, title, baby_dance, grandma_dance, bpm, hats in VIDEOS:
        for look in ("new", "old"):
            name = f"CZ{vid}" + ("" if look == "new" else "_stari")
            root = os.path.join(build_dir, "bucket", name)
            shutil.rmtree(root, ignore_errors=True)
            os.makedirs(root)
            label = f"CZ {vid.split('_')[0]} - {title}" + ("" if look == "new" else " (stari likovi)")
            manifest = {
                "format_version": 2,
                "header": {"name": label, "description": "Stavi IZNAD 'CirazokBlocks - Huss Huss 2'. Beba = Bucket of Axolotl, Baka = Bucket of Cod.",
                           "uuid": uid(name + "-h"), "version": VERSION, "min_engine_version": [1, 21, 0]},
                "modules": [{"type": "resources", "uuid": uid(name + "-m"), "version": VERSION}],
            }
            with open(os.path.join(root, "manifest.json"), "w") as f:
                json.dump(manifest, f, indent=2, ensure_ascii=False)
            shutil.copy(icon, os.path.join(root, "pack_icon.png"))
            anims = {}
            geos = []
            for key, dance in (("baby", baby_dance), ("grandma", grandma_dance)):
                slot = SLOT[key]
                if look == "new":
                    geo, img, s = held_geometry(key, hats)
                    geos.append(geo["minecraft:geometry"][0])
                    os.makedirs(os.path.join(root, "textures/cr7"), exist_ok=True)
                    img.save(os.path.join(root, f"textures/cr7/{slot}.png"))
                    anims[f"animation.cirazok.{slot}"] = held_animation(dance, bpm, NEW_BONES, s)
                else:
                    anims[f"animation.cirazok.{slot}"] = held_animation(dance, bpm, OLD_BONES, 0.5, mouth=True,
                                                                        shrink=OLD_SHRINK[key])
            if geos:
                os.makedirs(os.path.join(root, "models/entity"), exist_ok=True)
                with open(os.path.join(root, "models/entity/cirazok_held.geo.json"), "w") as f:
                    json.dump({"format_version": "1.12.0", "minecraft:geometry": geos}, f, separators=(",", ":"))
            os.makedirs(os.path.join(root, "animations"))
            with open(os.path.join(root, "animations/cirazok_held.animation.json"), "w") as f:
                json.dump({"format_version": "1.8.0", "animations": anims}, f, separators=(",", ":"))
            dest = os.path.join(out_dir, "" if look == "new" else "stari_likovi", name + ".mcpack")
            zipdir(root, dest)
            made.append(dest)
    old = os.path.join(out_dir, "stari_likovi")
    with zipfile.ZipFile(os.path.join(dist_dir, "CZ_stari_likovi.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(os.listdir(old)):
            z.write(os.path.join(old, f), f)
    return made
