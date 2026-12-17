"""Dance choreography, written on a beat grid and baked into Bedrock animations.

Every dance is a function of the beat number b (float). One beat = 0.5 s in the file
(120 BPM); the entity's `cirazok:bpm` property speeds the animation up or down in game.

Bedrock rotation signs used here (degrees, added on top of the model's rest pose):
  arm   x < 0 raises it forward, z > 0 moves the RIGHT arm out (z < 0 the left arm out)
  leg   x < 0 lifts it forward
  body  x > 0 leans forward, z > 0 leans to the character's left, y twists
  head  x > 0 looks down, y turns
  root  position y in pixels (1/16 block), rotation y spins the whole character
"""
import math

BONES = ("root", "body", "head", "hat", "rightArm", "leftArm", "rightLeg", "leftLeg")
TAU = 2 * math.pi


# ---- pose ---------------------------------------------------------------------------------
class Pose:
    __slots__ = ("r", "p")

    def __init__(self):
        self.r = {}
        self.p = {}

    def rot(self, bone, x=0.0, y=0.0, z=0.0):
        a = self.r.setdefault(bone, [0.0, 0.0, 0.0])
        a[0] += x
        a[1] += y
        a[2] += z
        return self

    def pos(self, bone, x=0.0, y=0.0, z=0.0):
        a = self.p.setdefault(bone, [0.0, 0.0, 0.0])
        a[0] += x
        a[1] += y
        a[2] += z
        return self

    # limbs, in words: fwd = raise forward, out = away from the body, twist = roll
    def arm(self, side, fwd=0.0, out=0.0, twist=0.0):
        if side == "R":
            return self.rot("rightArm", -fwd, twist, out)
        return self.rot("leftArm", -fwd, -twist, -out)

    def arms(self, fwd=0.0, out=0.0, twist=0.0):
        return self.arm("R", fwd, out, twist).arm("L", fwd, out, twist)

    def leg(self, side, fwd=0.0, out=0.0):
        if side == "R":
            return self.rot("rightLeg", -fwd, 0, out)
        return self.rot("leftLeg", -fwd, 0, -out)

    def scaled(self, k):
        q = Pose()
        for b, v in self.r.items():
            q.r[b] = [k * c for c in v]
        for b, v in self.p.items():
            q.p[b] = [k * c for c in v]
        return q

    def add(self, other):
        for b, v in other.r.items():
            self.rot(b, *v)
        for b, v in other.p.items():
            self.pos(b, *v)
        return self


def mix(a, b, t):
    """Blend pose a -> b, t in [0, 1]."""
    return a.scaled(1 - t).add(b.scaled(t))


# ---- timing helpers -----------------------------------------------------------------------
def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def frac(b):
    return b - math.floor(b)


def dip(b, depth=1.0):
    """Knee bounce: lowest on every beat."""
    return -1.5 * depth * (0.5 + 0.5 * math.cos(TAU * b))


def hit(b, sharp=5.0):
    """1 right on the beat, quickly falling back."""
    return math.exp(-sharp * frac(b))


def hop(b, every=1.0, height=3.0, air=0.6):
    """Jump that takes off on the beat and lands `air` of a period later."""
    f = frac(b / every)
    if f > air:
        return 0.0
    x = f / air
    return height * 4 * x * (1 - x)


def swing(b, period=2.0, phase=0.0):
    """Smooth -1..1 swing."""
    return math.sin(TAU * (b / period + phase))


def hold(b, period=2.0, phase=0.0, sharp=10.0):
    """Like swing but snaps between -1 and 1 and holds (hits)."""
    return math.tanh(sharp * math.sin(TAU * (b / period + phase))) / math.tanh(sharp)


def step(b, period):
    return int(math.floor(b / period))


# ---- base grooves ---------------------------------------------------------------------------
def groove(P, b, depth=1.0, nod=4.0):
    P.pos("root", y=dip(b, depth))
    P.rot("body", x=2 * (0.5 + 0.5 * math.cos(TAU * b)))
    P.rot("head", x=nod * hit(b, 6))
    P.rot("hat", x=-6 * hit(b, 3), z=3 * swing(b, 2))


def akimbo(P):
    P.arm("R", fwd=-10, out=38, twist=20).arm("L", fwd=-10, out=38, twist=20)


# ---- HUSS HUSS (new choreography) ------------------------------------------------------------
def huss_intro(b):
    P = Pose()
    groove(P, b, 0.8, 6)
    akimbo(P)
    P.rot("head", y=14 * hold(b, 2))
    P.rot("body", y=6 * hold(b, 2))
    return P


def huss_pump(b, mirror=False):
    """Punch down-forward with one arm per beat, chest pop, little step."""
    P = Pose()
    groove(P, b, 1.2, 5)
    side = ("R", "L")[(step(b, 1) + (1 if mirror else 0)) % 2]
    other = "L" if side == "R" else "R"
    k = hit(b, 4)
    sgn = 1 if side == "R" else -1
    P.arm(side, fwd=40 + 45 * k, out=30 + 70 * k, twist=-10)
    P.arm(other, fwd=-10, out=38, twist=20)
    P.rot("body", x=-6 * k, y=12 * sgn * k, z=-8 * sgn * k)
    P.rot("head", z=-8 * sgn * k)
    P.leg(side, out=14 * k)
    P.pos("root", x=-1.2 * sgn * k)
    return P


def huss_overhead(b):
    """Both arms up, pumping on every beat, head back."""
    P = Pose()
    groove(P, b, 1.6, 0)
    k = hit(b, 4)
    P.arms(fwd=15 + 10 * k, out=150 + 12 * swing(b, 2) + 10 * k)
    P.rot("head", x=-12 - 6 * k)
    P.rot("body", x=-4, z=5 * swing(b, 2))
    P.leg("R" if step(b, 2) % 2 else "L", out=6 * (0.5 - 0.5 * math.cos(TAU * b)))
    return P


def huss_side_swing(b):
    """Both arms swing across together, torso twists, side step."""
    P = Pose()
    groove(P, b, 1.0, 3)
    s = swing(b, 2)
    P.rot("body", y=20 * s, z=-4 * s)
    P.arm("R", fwd=45 + 15 * abs(s), out=-20 * s + 6, twist=-15 * s)
    P.arm("L", fwd=45 + 15 * abs(s), out=20 * s + 6, twist=15 * s)
    P.rot("head", y=-10 * s)
    P.pos("root", x=1.5 * s)
    P.leg("R", out=max(0, -s) * 10).leg("L", out=max(0, s) * 10)
    return P


def huss_jacks(b):
    """Jumping jacks on the off beats: hop, legs out, arms to a V."""
    P = Pose()
    up = hop(b, 2, 3.5, 0.55)
    phase = frac(b / 2)
    o = smooth(1 - abs(phase - 0.3) / 0.3) if phase < 0.6 else 0.0
    P.pos("root", y=up + dip(b, 0.6) * (1 - o))
    P.arms(fwd=10 + 10 * o, out=20 + 135 * o)
    P.leg("R", out=16 * o).leg("L", out=16 * o)
    P.rot("head", x=-10 * o + 4 * hit(b, 6))
    P.rot("hat", x=-18 * o)
    return P


def huss_point(b):
    """Point at the camera with one arm for two beats, shoulders shimmy."""
    P = Pose()
    groove(P, b, 0.9, 3)
    side = "R" if step(b, 2) % 2 == 0 else "L"
    other = "L" if side == "R" else "R"
    P.arm(side, fwd=35, out=118 + 12 * hit(b, 5))
    P.arm(other, fwd=-5, out=30, twist=20)
    P.rot("body", z=4 * math.sin(TAU * b * 2), y=10 if side == "R" else -10)
    P.rot("head", y=8 if side == "R" else -8, x=-6)
    return P


def huss_finale(b):
    P = Pose()
    if b < 2:
        t = smooth(b / 2)
        P.rot("root", y=360 * t)
        P.pos("root", y=hop(b, 2, 4, 0.9))
        P.arms(fwd=30, out=60 * math.sin(math.pi * t))
        P.leg("R", fwd=20 * math.sin(math.pi * t))
    else:
        k = smooth((b - 2) / 0.4)
        P.arms(fwd=10 * k, out=150 * k)
        P.leg("R", out=12 * k).leg("L", out=12 * k)
        P.rot("head", x=-12 * k)
        P.pos("root", y=-0.6 * k)
    return P


HUSS2 = [(4, huss_intro), (8, huss_pump), (8, huss_overhead), (8, huss_side_swing),
         (8, huss_jacks), (8, lambda b: huss_pump(b, True).add(Pose().rot("head", y=12 * hold(b, 1)))),
         (8, huss_point), (4, huss_finale)]


# ---- Jingle Bell Brazil-style routine (original moves: crosses, chest taps, funk) ---------------
def jb_cross(b):
    """Arms cross over the chest on the odd beats, open wide on the even ones."""
    P = Pose()
    groove(P, b, 1.1, 4)
    o = 0.5 - 0.5 * math.cos(math.pi * b)  # 0 crossed on 0,2 .. 1 open on 1,3
    o = smooth(o * 1.4 - 0.2)
    P.arms(fwd=75 - 50 * o, out=-38 + 128 * o, twist=-20 + 20 * o)
    P.rot("body", x=4 * (1 - o))
    P.rot("head", x=-6 * o)
    return P


def jb_taps(b):
    """Right hand taps the chest, left, both, then a clap overhead."""
    P = Pose()
    groove(P, b, 1.0, 5)
    i = step(b, 1) % 4
    k = hit(b, 6)
    rest = dict(fwd=20, out=14)
    tap = dict(fwd=70 + 10 * k, out=-32, twist=-25)
    if i == 0:
        P.arm("R", **tap).arm("L", **rest)
    elif i == 1:
        P.arm("R", **rest).arm("L", **tap)
    elif i == 2:
        P.arm("R", **tap).arm("L", **tap)
    else:
        P.arms(fwd=8, out=168 + 6 * k)
        P.rot("head", x=-12)
    P.rot("body", x=-5 * k)
    return P


def jb_funk(b):
    """Brazil funk hip roll with the 'bells' shaking low."""
    P = Pose()
    P.pos("root", y=dip(b * 2, 0.6))
    P.rot("body", z=12 * swing(b, 1), x=4 * swing(b, 1, 0.25))
    w = 10 * math.sin(TAU * b * 4)
    P.arms(fwd=45, out=22, twist=w)
    P.rot("head", z=-8 * swing(b, 1), x=4 * hit(b, 6))
    P.rot("hat", z=10 * swing(b, 1, 0.2))
    P.leg("R", out=6 * max(0, swing(b, 1))).leg("L", out=6 * max(0, -swing(b, 1)))
    return P


def jb_steps(b):
    """Side steps with both 'bells' shaking up high."""
    P = Pose()
    groove(P, b, 0.9, 3)
    i = step(b, 1) % 4
    k = 0.5 - 0.5 * math.cos(TAU * b)
    if i == 0:
        P.leg("R", out=18 * (1 - k)).pos("root", x=-1.5 * (1 - k))
    elif i == 2:
        P.leg("L", out=18 * (1 - k)).pos("root", x=1.5 * (1 - k))
    w = 14 * math.sin(TAU * b * 4)
    P.arms(fwd=15, out=140, twist=w)
    P.rot("head", x=-8, y=10 * swing(b, 4))
    return P


def jb_lean(b):
    """Lean back and hit the shoulders on the beat."""
    P = Pose()
    groove(P, b, 0.7, 0)
    k = hit(b, 5)
    P.rot("body", x=-10 - 6 * k, z=6 * hold(b, 2))
    P.arm("R", fwd=30 + 25 * k, out=35, twist=-30)
    P.arm("L", fwd=30 + 25 * k, out=35, twist=-30)
    P.rot("head", x=-10, z=-6 * hold(b, 2))
    return P


def jb_disco(b):
    """Disco point: up-right for two beats, up-left for two."""
    P = Pose()
    groove(P, b, 1.0, 4)
    right = step(b, 2) % 2 == 0
    k = hit(b, 5)
    if right:
        P.arm("R", fwd=20, out=135 + 10 * k).arm("L", fwd=-5, out=25, twist=20)
        P.rot("body", z=-8, y=-8)
        P.rot("head", y=-15, x=-10)
    else:
        P.arm("L", fwd=20, out=135 + 10 * k).arm("R", fwd=-5, out=25, twist=20)
        P.rot("body", z=8, y=8)
        P.rot("head", y=15, x=-10)
    return P


def jb_intro(b):
    P = Pose()
    groove(P, b, 0.6, 5)
    P.arms(fwd=12, out=12 + 6 * swing(b, 2))
    P.rot("head", z=8 * swing(b, 2))
    return P


def jb_end(b):
    P = Pose()
    k = smooth(b / 0.5)
    P.arm("R", fwd=15 * k, out=150 * k).arm("L", fwd=70 * k, out=-30 * k, twist=-25 * k)
    P.rot("head", z=10 * k, x=-8 * k)
    P.rot("body", z=-5 * k)
    P.pos("root", y=hop(b, 4, 2.5, 0.25))
    return P


JINGLE_ROUTINE = [(4, jb_cross), (4, jb_taps), (4, jb_funk), (4, jb_steps), (4, jb_lean), (4, jb_disco)]
JINGLE = [(4, jb_intro)] + JINGLE_ROUTINE + JINGLE_ROUTINE + [(4, jb_end)]


# ---- Gangnam ------------------------------------------------------------------------------
def gallop(P, b):
    """The horse step: skip on every half beat, changing leg every two beats."""
    side = "R" if step(b, 2) % 2 == 0 else "L"
    P.rot("root", z=(5 if side == "R" else -5) * (0.5 + 0.5 * math.cos(TAU * b)))
    P.pos("root", x=(-1 if side == "R" else 1) * 0.8)
    other = "L" if side == "R" else "R"
    lift = max(0.0, math.sin(TAU * b))
    P.leg(side, fwd=32 * lift)
    P.leg(other, fwd=-6 * lift)
    P.pos("root", y=hop(b, 0.5, 1.4, 0.45) - 0.6)


def reins(P, b, sharp=1.0):
    k = hit(b * 2, 6) * sharp
    P.arm("R", fwd=58 + 8 * k, out=-24, twist=-20)
    P.arm("L", fwd=58 + 8 * k, out=-18, twist=-20)


def gn_ride(b):
    P = Pose()
    gallop(P, b)
    reins(P, b)
    P.rot("body", x=6, y=6 * swing(b, 4))
    P.rot("head", x=3 * hit(b * 2, 6), y=-6 * swing(b, 4))
    P.rot("hat", x=-8 * hit(b * 2, 4))
    return P


def gn_lasso(b):
    P = Pose()
    gallop(P, b)
    a = TAU * b
    P.arm("R", fwd=18 * math.cos(a), out=160 + 12 * math.sin(a), twist=40 * math.sin(a))
    P.arm("L", fwd=60 + 6 * hit(b * 2, 6), out=-20, twist=-20)
    P.rot("body", x=3, z=-4)
    P.rot("head", x=-6, z=4 * math.sin(a))
    return P


def gn_shuffle(b):
    P = Pose()
    s = swing(b, 2)
    P.pos("root", x=3 * s, y=dip(b * 2, 0.5))
    P.rot("body", z=-6 * s)
    reins(P, b, 0.6)
    P.leg("R", out=max(0, -s) * 14).leg("L", out=max(0, s) * 14)
    P.rot("head", y=-12 * s)
    return P


def gn_hey(b):
    """Lean back, both arms pumping up one after the other."""
    P = Pose()
    groove(P, b, 1.2, 0)
    i = step(b, 0.5) % 2
    P.arm("R", fwd=15, out=160 if i == 0 else 122)
    P.arm("L", fwd=15, out=122 if i == 0 else 160)
    P.rot("body", x=-12, y=8 * swing(b, 2))
    P.rot("head", x=-14)
    return P


def gn_intro(b):
    P = Pose()
    groove(P, b, 0.7, 6)
    reins(P, b, 0.0)
    P.rot("head", y=20 * hold(b, 4))
    return P


def gn_end(b):
    P = Pose()
    k = smooth(b / 0.5)
    P.arm("R", fwd=100 * k, out=-5 * k)
    P.arm("L", fwd=-5 * k, out=35 * k, twist=20 * k)
    P.rot("body", y=-10 * k, x=-6 * k)
    P.rot("head", x=-10 * k)
    P.pos("root", y=hop(b, 4, 2.5, 0.25))
    return P


GANGNAM = [(4, gn_intro), (8, gn_ride), (8, gn_lasso), (8, gn_shuffle), (8, gn_ride),
           (8, gn_hey), (8, gn_lasso), (4, gn_end)]


# ---- the trend dance (my own routine, used for "try" and "mastered") ------------------------------
def tr_intro(b):
    P = Pose()
    groove(P, b, 0.6, 3)
    P.arms(fwd=35, out=-28, twist=-15)
    P.rot("head", z=10 * swing(b, 2))
    P.rot("body", z=-4 * swing(b, 2))
    return P


def tr_pick(b, fast=1.0):
    """'Cherry pick': reach up diagonally, pull down to the chest, other side."""
    P = Pose()
    bb = b * fast
    groove(P, bb, 0.9, 4)
    side = "R" if step(bb, 1) % 2 == 0 else "L"
    other = "L" if side == "R" else "R"
    f = frac(bb)
    reach = smooth(f / 0.35) * (1 - smooth((f - 0.55) / 0.45))
    P.arm(side, fwd=70 - 45 * reach, out=-20 + 150 * reach, twist=-15)
    P.arm(other, fwd=60, out=-30, twist=-20)
    P.rot("body", z=(-8 if side == "R" else 8) * reach, x=-3 * reach)
    P.rot("head", x=-12 * reach, y=(-10 if side == "R" else 10) * reach)
    return P


def tr_wave(b):
    """Arm wave travelling right arm -> body -> left arm, then back."""
    P = Pose()
    groove(P, b, 0.7, 0)
    ph = TAU * b / 4
    r = math.sin(ph)
    l = math.sin(ph - 1.2)
    P.arm("R", fwd=8, out=70 + 22 * r, twist=25 * math.sin(2 * ph))
    P.arm("L", fwd=8, out=70 - 22 * l, twist=25 * math.sin(2 * ph - 1.2))
    P.rot("body", z=-7 * math.sin(ph - 0.6), x=3 * math.sin(2 * ph))
    P.rot("head", z=-9 * math.sin(ph - 0.9))
    return P


def tr_heart(b):
    """Heart hands above the head on 1-2, point at the camera on 3-4."""
    P = Pose()
    groove(P, b, 1.0, 4)
    i = step(b, 2) % 2
    k = smooth(frac(b / 2) / 0.25)
    if i == 0:
        P.arms(fwd=12 * k + 40 * (1 - k), out=168 * k - 10 * (1 - k), twist=-30 * k)
        P.rot("head", x=-8 * k, z=8 * swing(b, 1))
    else:
        k2 = hit(b, 5)
        P.arms(fwd=55, out=70 + 12 * k2)
        P.rot("body", x=-5)
        P.rot("head", x=-8, z=6 * swing(b, 1))
    return P


def tr_clap_turn(b):
    """Turn a little left/right every two beats and clap on every beat."""
    P = Pose()
    groove(P, b, 1.0, 4)
    k = hit(b, 7)
    P.arms(fwd=75, out=-14 * k + 6 * (1 - k), twist=-20)
    P.rot("root", y=28 * hold(b, 4, 0.125, 4))
    P.rot("head", y=-10 * hold(b, 4, 0.125, 4))
    P.leg("R" if step(b, 2) % 2 else "L", fwd=12 * hit(b, 3))
    return P


def tr_flair(b):
    """Jump spin on 1-2, then rolling arms."""
    P = Pose()
    if b < 2:
        t = smooth(b / 2)
        P.rot("root", y=-360 * t)
        P.pos("root", y=hop(b, 2, 5, 0.85))
        P.arms(fwd=20 + 30 * math.sin(math.pi * t), out=40 * math.sin(math.pi * t))
        P.leg("L", fwd=25 * math.sin(math.pi * t))
        P.rot("head", x=-8 * math.sin(math.pi * t))
        return P
    groove(P, b, 1.0, 3)
    a = TAU * b
    P.arm("R", fwd=65 + 20 * math.sin(a), out=-15, twist=-20 + 10 * math.cos(a))
    P.arm("L", fwd=65 + 20 * math.sin(a + math.pi), out=-15, twist=-20 + 10 * math.cos(a + math.pi))
    P.rot("body", y=10 * swing(b, 2), x=3)
    P.rot("head", y=-8 * swing(b, 2))
    return P


def tr_end(b):
    P = Pose()
    k = smooth(b / 0.4)
    P.arms(fwd=15 * k, out=145 * k)
    P.leg("L", out=10 * k).leg("R", fwd=14 * k)
    P.rot("head", x=-14 * k, z=8 * k)
    P.pos("root", y=hop(b, 4, 3, 0.3))
    return P


TREND = [(4, tr_intro), (8, tr_pick), (8, tr_wave), (8, tr_heart), (8, tr_clap_turn),
         (8, lambda b: tr_pick(b, 2.0)), (8, tr_flair), (4, tr_end)]


# ---- small extras --------------------------------------------------------------------------
def still(b):
    return Pose()


def idle(b):
    P = Pose()
    P.pos("root", y=-0.3 * (0.5 + 0.5 * math.cos(TAU * b / 4)))
    P.rot("body", x=1.5 * math.sin(TAU * b / 4))
    P.rot("head", y=10 * hold(b, 16, 0.1, 3), x=-2)
    P.arms(fwd=2 * math.sin(TAU * b / 4), out=4)
    return P


def cheer(b):
    P = Pose()
    up = hop(b, 1, 4, 0.6)
    P.pos("root", y=up)
    P.arms(fwd=20, out=150 + 15 * math.sin(TAU * b * 2))
    P.rot("head", x=-15)
    P.leg("R", out=8 * up / 4).leg("L", out=8 * up / 4)
    P.rot("hat", x=-15 * up / 4)
    return P


def panic(b):
    """Falling: arms and legs flailing."""
    P = Pose()
    a = TAU * b * 3
    P.arm("R", fwd=25 * math.sin(a), out=145 + 25 * math.cos(a))
    P.arm("L", fwd=25 * math.sin(a + 2), out=145 + 25 * math.cos(a + 2))
    P.leg("R", fwd=30 * math.sin(a)).leg("L", fwd=-30 * math.sin(a))
    P.rot("head", x=-25)
    P.rot("hat", x=-30)
    return P


def sad(b):
    """Lost: slumped, head down, small shake."""
    P = Pose()
    P.rot("head", x=25, y=10 * math.sin(TAU * b))
    P.rot("body", x=12)
    P.arms(fwd=8, out=-6)
    P.pos("root", y=-0.5)
    return P


# ---- sequencing ----------------------------------------------------------------------------
class Seq:
    """A list of (beats, move) with smooth half-beat crossfades between moves."""

    def __init__(self, parts, blend=0.5):
        self.parts = parts
        self.blend = blend
        self.length = sum(n for n, _ in parts)

    def __call__(self, b):
        b = max(0.0, min(b, self.length - 1e-6))
        t0 = 0
        prev = None
        for n, f in self.parts:
            if b < t0 + n:
                local = b - t0
                P = f(local)
                if prev is not None and local < self.blend:
                    pf, pn = prev
                    P = mix(pf(pn + local), P, smooth(local / self.blend))
                return P
            prev = (f, n)
            t0 += n
        return self.parts[-1][1](self.parts[-1][0])


def warp(seq, lag, mess=None):
    """A late, messy version of `seq`: lag(b) in beats, mess(b, P) edits the pose."""
    def f(b):
        P = seq(max(0.0, b - lag(b)))
        if mess:
            P = mess(b, P)
        return P
    f.length = seq.length
    return f


# ---- the fails ------------------------------------------------------------------------------
huss2 = Seq(HUSS2)
jingle = Seq(JINGLE)
gangnam = Seq(GANGNAM)
trend_master = Seq(TREND)


def huss_fail_fn():
    """Grandma tries the HUSS HUSS dance: a beat late, wrong arm, can't jump, falls over,
    gets back up and finishes the spin dizzy."""
    def lag(b):
        if b < 4:
            return 0.0
        if b < 20:
            return 1.0  # one beat late
        if b < 28:
            return 1.0 + 0.6 * smooth((b - 20) / 2)  # loses it during the side swing
        return 1.0

    def mess(b, P):
        Q = P
        # 4..12: mirror the arms (wrong arm every time)
        if 4 <= b < 12:
            Q = Pose()
            for bone, v in P.r.items():
                tgt = {"rightArm": "leftArm", "leftArm": "rightArm"}.get(bone, bone)
                Q.r[tgt] = list(v)
            Q.p = {k: list(v) for k, v in P.p.items()}
            Q.rot("head", y=18 * smooth((b - 8) / 1.0) * (1 - smooth((b - 11) / 1)))  # looks at the partner
        # 12..20: arms only get halfway up, back pain lean
        if 12 <= b < 20:
            Q = P.scaled(0.6)
            k = smooth((b - 12) / 1) * (1 - smooth((b - 19.4) / 0.6))
            Q.add(Pose().rot("body", x=10 * k).arm("L", fwd=-30 * k, out=10 * k, twist=60 * k))
        # 28..36 jumping jacks: no jump, she just flaps
        if 28 <= b < 36:
            Q = Pose()
            groove(Q, b, 0.6, 3)
            o = 0.5 + 0.5 * math.sin(TAU * b)
            Q.arms(fwd=10, out=20 + 50 * o)
            Q.rot("head", x=6)
            k = smooth((b - 34) / 2)
            # stumbles backwards
            Q.rot("body", x=-14 * k).arms(fwd=60 * k, out=40 * k)
            Q.pos("root", z=3 * k)
        # 36..44: falls on her back, legs kicking, then gets up
        if 36 <= b < 44:
            fall = smooth((b - 36) / 0.8)
            up = smooth((b - 41.5) / 2.0)
            lie = fall * (1 - up)
            Q = Pose()
            Q.rot("root", x=-84 * lie)
            Q.pos("root", z=3 + 4 * lie, y=-1.0 * lie)
            kick = math.sin(TAU * b * 2) * lie
            Q.leg("R", fwd=35 * lie + 20 * kick).leg("L", fwd=35 * lie - 20 * kick)
            Q.arms(fwd=110 * lie, out=50 * lie + 15 * kick)
            Q.rot("head", x=-30 * lie * (1 - smooth((b - 39) / 1)) + 25 * smooth((b - 39) / 1) * lie)
            if b >= 41.5:
                # back on her feet, hand on the back, shakes her head
                k = up
                Q.add(Pose().rot("body", x=12 * k).arm("L", fwd=-30 * k, out=10 * k, twist=60 * k)
                      .rot("head", y=20 * math.sin(TAU * b * 2) * k))
        if 44 <= b < 52:
            Q = P.scaled(0.75)
            Q.pos("root", z=3 * (1 - smooth((b - 44) / 4)))
        # finale: spins too far and wobbles dizzy, ends with the wrong arm up
        if b >= 52:
            Q = Pose()
            t = smooth((b - 52) / 2.5)
            Q.rot("root", y=430 * t - 70 * smooth((b - 54.5) / 1.0))
            w = smooth((b - 53.5) / 0.5)
            Q.rot("root", z=6 * math.sin(TAU * b * 1.5) * w)
            Q.rot("head", z=14 * math.sin(TAU * b * 1.5 + 1) * w, x=8 * w)
            Q.arm("R", fwd=15 * w, out=150 * w).arm("L", fwd=10 * w, out=-10 * w)
        return Q

    return warp(huss2, lag, mess)


def trend_try_fn(seed):
    """A clumsy first attempt at the trend dance. seed 0 = Grandma, 1 = Baby."""
    rnd = [((i * 7919 + seed * 104729) % 1000) / 1000 for i in range(64)]

    def lag(b):
        base = 0.35 + 0.35 * math.sin(b * 0.37 + seed * 2)
        # freezes: she stops, the routine keeps going without her
        for s0, s1 in ((12, 14), (28, 31)) if seed == 0 else ((10, 12), (36, 38.5)):
            if s0 <= b < s1:
                return base + (b - s0)
            if b >= s1:
                base += (s1 - s0) * (1 - smooth((b - s1) / 2))
        return base

    def mess(b, P):
        Q = P.scaled(0.7)
        i = int(b) % 64
        # jitter on the arms
        Q.arm("R", fwd=10 * math.sin(b * 3.1 + rnd[i] * 6), out=6 * math.sin(b * 2.3))
        Q.arm("L", fwd=10 * math.sin(b * 2.7 + rnd[i] * 6), out=6 * math.sin(b * 1.9))
        freezes = ((12, 14), (28, 31)) if seed == 0 else ((10, 12), (36, 38.5))
        for s0, s1 in freezes:
            if s0 <= b < s1 + 0.5:
                k = smooth((b - s0) / 0.4) * (1 - smooth((b - s1) / 0.5))
                look = Pose().rot("head", y=(35 if seed == 0 else -35) * k, x=6 * k)
                look.arms(fwd=-10 * k, out=-8 * k)
                look.rot("body", y=(10 if seed == 0 else -10) * k)
                Q = mix(Q, Q.scaled(0.2), k).add(look)
        # the spin (48..50 in the routine): only gets halfway and almost falls
        if 47 <= b < 53:
            k = smooth((b - 47.5) / 1.5) * (1 - smooth((b - 51.5) / 1.5))
            Q.r["root"] = [0.0, 0.0, 0.0]
            Q.rot("root", y=(-160 if seed == 0 else 160) * smooth((b - 47.5) / 1.5) * (1 - smooth((b - 50) / 2)))
            Q.rot("root", z=(18 if seed == 0 else -22) * k * (0.6 + 0.4 * math.sin(TAU * b * 2)))
            Q.arms(fwd=40 * k, out=70 * k)
        if seed == 1 and 50 <= b < 53:
            # Baby plops down on the bum and gets up
            k = smooth((b - 50) / 0.4) * (1 - smooth((b - 52) / 0.8))
            Q.pos("root", y=-3.5 * k)
            Q.leg("R", fwd=80 * k).leg("L", fwd=80 * k)
        return Q

    return warp(trend_master, lag, mess)


DANCES = {
    # name: (pose function, beats, default bpm, loop)
    "huss2": (huss2, huss2.length, 120, True),
    "huss_fail": (huss_fail_fn(), huss2.length, 120, False),
    "jingle": (jingle, jingle.length, 128, True),
    "gangnam": (gangnam, gangnam.length, 132, True),
    "trend_master": (trend_master, trend_master.length, 120, True),
    "trend_try": (trend_try_fn(0), trend_master.length, 120, False),
    "trend_try_baby": (trend_try_fn(1), trend_master.length, 120, False),
    "idle": (idle, 16, 120, True),
    "still": (still, 1, 120, False),
    "cheer": (cheer, 8, 120, True),
    "panic": (panic, 4, 120, True),
    "sad": (sad, 4, 120, True),
}


# ---- baking ---------------------------------------------------------------------------------
def r1(x):
    v = round(x, 2)
    return 0.0 if v == 0 else v


def bake(name, fn, beats, loop, per_beat=4):
    """Sample the dance every 1/per_beat beat into Bedrock keyframes (catmull-rom)."""
    n = int(round(beats * per_beat))
    frames = [fn(i / per_beat) for i in range(n + 1)]
    bones = {}
    for bone in BONES:
        out = {}
        for ch, attr in (("rotation", "r"), ("position", "p")):
            vals = [getattr(F, attr).get(bone, [0.0, 0.0, 0.0]) for F in frames]
            if all(abs(c) < 0.01 for v in vals for c in v):
                continue
            keys = {}
            for i, v in enumerate(vals):
                t = round(i / per_beat * 0.5, 4)
                keys[f"{t}"] = {"post": [r1(c) for c in v], "lerp_mode": "catmullrom"}
            out[ch] = keys
        if out:
            bones[bone] = out
    anim = {
        "loop": True if loop else "hold_on_last_frame",
        "animation_length": beats * 0.5,
        "anim_time_update": "query.anim_time + query.delta_time * query.property('cirazok:bpm') / 120",
        "bones": bones,
    }
    if not bones:
        anim["bones"] = {"root": {"rotation": [0, 0, 0]}}
    return anim
