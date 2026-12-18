"""Cirazok 1 Srce: behavior pack that sets the player's max health to 1 heart (2 HP).

Takes the vanilla player.json from Mojang's bedrock-samples (path in BEDROCK_SAMPLES) and adds
minecraft:health. Output: dist/Cirazok_1_Srce_BP.mcpack
"""
import json
import os
import sys
import uuid
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLES = os.environ.get("BEDROCK_SAMPLES", "/tmp/claude-0/s/514175728637/scratchpad/ms/bs")
NS = uuid.UUID("0b7a6d1e-5c4f-4e3a-9b2c-1d0e9f8a7b6c")
VERSION = [1, 0, 0]


def build():
    player = json.load(open(os.path.join(SAMPLES, "behavior_pack/entities/player.json")))
    player["minecraft:entity"]["components"]["minecraft:health"] = {"value": 2, "max": 2}
    manifest = {
        "format_version": 2,
        "header": {"name": "Cirazok 1 Srce", "description": "Igrac ima samo 1 srce (max).",
                   "uuid": str(uuid.uuid5(NS, "bp")), "version": VERSION, "min_engine_version": [1, 21, 0]},
        "modules": [{"type": "data", "uuid": str(uuid.uuid5(NS, "bp-m")), "version": VERSION}],
    }
    out = os.path.join(ROOT, "dist", "Cirazok_1_Srce_BP.mcpack")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(manifest, indent=2))
        z.writestr("entities/player.json", json.dumps(player, indent=2))
        icon = os.path.join(ROOT, "build", "npc", "CirazokNPC_BP", "pack_icon.png")
        if os.path.exists(icon):
            z.write(icon, "pack_icon.png")
    print("built", out, "player format", player["format_version"])


if __name__ == "__main__":
    build()
