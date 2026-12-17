"""python3 preview/sheets.py <outdir> dance[:grandma_dance] ...  -> contact sheet per dance (one frame per beat)."""
import json, os, shutil, subprocess, sys
from PIL import Image, ImageDraw

out = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
for arg in sys.argv[2:]:
    a, _, b = arg.partition(":")
    b = b or a
    anims = json.load(open(os.path.join(here, "../build/CirazokWeek_RP/animations/cirazok.animation.json")))["animations"]
    secs = anims[f"animation.cirazok.{a}"]["animation_length"]
    spec = {"width": 270, "height": 480, "fps": float(os.environ.get("FPS", 2)), "seconds": float(os.environ.get("SECS", secs)), "start": float(os.environ.get("START", 0)),
            "cam": {"pos": [0, 1.05, -3.9], "look": [0, 0.95, 0], "fov": 70},
            "chars": [{"key": "baby", "anim": a, "at": [0.75, 0, 0], "hat": True},
                      {"key": "grandma", "anim": b, "at": [-0.75, 0, 0], "hat": True}]}
    d = os.path.join(out, arg.replace(":", "_"))
    shutil.rmtree(d, ignore_errors=True)
    json.dump(spec, open(d + ".json", "w"))
    subprocess.run(["node", os.path.join(here, "render.cjs"), d, d + ".json"], check=True, capture_output=True)
    frames = sorted(f for f in os.listdir(d) if f.endswith(".jpg"))
    cols, tw, th = int(os.environ.get("COLS", 14)), int(os.environ.get("TW", 135)), int(os.environ.get("TW", 135)) * 16 // 9
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw, rows * th), "black")
    dr = ImageDraw.Draw(sheet)
    for i, f in enumerate(frames):
        im = Image.open(os.path.join(d, f)).resize((tw, th))
        x, y = (i % cols) * tw, (i // cols) * th
        sheet.paste(im, (x, y))
        dr.text((x + 3, y + 3), f"{i}", fill="yellow")
    sheet.save(os.path.join(out, f"sheet_{arg.replace(':', '_')}.jpg"), quality=85)
    print(arg, len(frames))
