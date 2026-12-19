"""Builds dist/Cirazok_Sah_BP.mcpack: /function sah -> 32x32 honey/slime checkerboard
centred under the player (one layer, the block under the feet)."""
import json, uuid, zipfile, pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent / "dist" / "Cirazok_Sah_BP.mcpack"

def cmds(a, b, size=32, y="~-1", o=-16):
    c = lambda dx, dz: f"~{o+dx} {y} ~{o+dz}"
    L = [f"setblock {c(0,0)} {a}", f"setblock {c(1,0)} {b}",
         f"setblock {c(0,1)} {b}", f"setblock {c(1,1)} {a}"]
    w = h = 2
    while w < size or h < size:
        if w <= h:
            L.append(f"clone {c(0,0)} {c(w-1,h-1)} {c(w,0)}"); w *= 2
        else:
            L.append(f"clone {c(0,0)} {c(w-1,h-1)} {c(0,h)}"); h *= 2
    return L

FUNCS = {
    "sah": ["tellraw @s {\"rawtext\":[{\"text\":\"§eSah honey/slime 32x32 ispod tebe...\"}]}"]
           + cmds("honey_block", "slime") + ["tellraw @s {\"rawtext\":[{\"text\":\"§aGotovo!\"}]}"],
    "sah_mali": cmds("honey_block", "slime", 16, o=-8),
    "sah_ispod": cmds("honey_block", "slime", y="~-2"),
}

def main():
    OUT.parent.mkdir(exist_ok=True)
    man = {"format_version": 2,
           "header": {"name": "Cirazok Sah (honey+slime)", "description": "/function sah",
                      "uuid": "6f1c9a52-3b1e-4d7a-9c2e-5a8b7d4e1f01", "version": [1, 0, 0],
                      "min_engine_version": [1, 21, 0]},
           "modules": [{"type": "data", "uuid": "6f1c9a52-3b1e-4d7a-9c2e-5a8b7d4e1f02",
                        "version": [1, 0, 0]}]}
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(man, indent=2))
        for n, L in FUNCS.items():
            z.writestr(f"functions/{n}.mcfunction", "\n".join(L) + "\n")
    print(OUT)
    for l in FUNCS["sah"]: print(l)

if __name__ == "__main__":
    main()
