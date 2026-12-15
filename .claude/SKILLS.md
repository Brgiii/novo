# Instalirani skillovi

Skillovi su u `.claude/skills/`, agenti u `.claude/agents/`. Claude Code ih učitava u svakoj sesiji otvorenoj u ovom repozitoriju.

| Izvor | Commit | Skillovi |
|---|---|---|
| [jakeschincariol/youtube-agent-skill](https://github.com/jakeschincariol/youtube-agent-skill) | `a2feb21` | yt-audit, yt-chapters, yt-comment, yt-edit, yt-package, yt-plan, yt-retention, yt-script, yt-seo, yt-shorts, yt-viral |
| [agricidaniel/claude-youtube](https://github.com/agricidaniel/claude-youtube) | `6b4b9d9` | youtube (`/youtube audit`, `/youtube script`, ...) |
| [fahniazz/claude-shorts-skills](https://github.com/fahniazz/claude-shorts-skills) | `e744eb1` | captions, cartoon-3d-short, minecraft-shorts, minecraft-story (+ 8 agenata u `.claude/agents/`) |
| [artemnovitckii/claude-animation-skills](https://github.com/artemnovitckii/claude-animation-skills) | `e225238` | anthropic, breakdown, dan-koe, graph, kurzgesagt, low-poly, map-route, minecraft, minimalistic-graphics, ps2, roblox, sims, stick-figure, vox, zach-3d-films, zach-d-films (+ `.claude/kit/`) |

Sve je pod MIT licencom (kopije u `.claude/licenses/`).

## Izmjene u odnosu na originale

- `minecraft-story`, `minecraft-shorts`, `cartoon-3d-short`: putanje `~/.claude/skills/...` zamijenjene s `.claude/skills/...` (relativno na root projekta), a `gold_check.py` se poziva s `--skills-dir .claude/skills`.
- Animacijski `kit` je u `.claude/kit/`, gdje ga skillovi traže (`<skill>/../../kit`).

## Jednokratno postavljanje (za renderiranje)

- Animacije: `bash .claude/kit/setup.sh` (npm paketi, Chromium, GSAP, HyperFrames). `--voice` dodaje besplatni glas Kokoro (~1 GB).
- YouTube podaci (`youtube`): `YOUTUBE_API_KEY` ili `~/.claude/youtube-credentials.json`.
- Glasovni profil (`yt-*`): po želji `~/.claude/youtube/voice.md` (predložak u originalnom repou, `templates/voice.md`).
- Shorts: Node 20+, Remotion s `@remotion/three`, Python 3, ffmpeg. `ELEVENLABS_API_KEY` je opcionalan.
