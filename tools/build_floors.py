#!/usr/bin/env python3
"""Generate every floor (pixel art PNG + Tiled-style JSON) and the furniture
atlas into public/floors/.

    python3 tools/build_floors.py          # needs Pillow

Each floor is 27 x 13 tiles of 16 px and follows the contract in src/config.js:
rows 4-10 are flat floor (row 4 = back wall with art), and the stairwell
(columns 11-13) is open top and bottom.

The floor PNG holds only what is flat: floor, wall art and rugs. Furniture is
3D: every sprite has a `profile` that says, from its bottom row upwards, which
rows are upright ("f" solid front, "c" cut-out such as legs, screens or
plants) and which lie flat ("t" top surfaces). The game folds the sprite
along those rows into a stepped shape (see src/game/world/buildProps.js).

Furniture is either cut from the original hand-made map (tools/source/home.png)
or drawn here in the same palette. To change a floor, edit its function at the
bottom and re-run.
"""
import json
import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
OUT = PUBLIC / "floors"

T = 16
W, H = 27, 13
TOP, BOTTOM = 4, 11  # flat rows (LEVEL in src/config.js)
STAIR = (11, 14)  # stairwell columns (STAIR in src/config.js)
HALL_L, HALL_R = STAIR[0] * T, STAIR[1] * T  # 176, 224

# Palette, sampled from the original art
OUTLINE = (58, 58, 80)
SHADE = (70, 70, 94)
STEEL = (86, 89, 114)
SLATE = (108, 110, 133)
MIST = (154, 167, 182)
PALE = (198, 189, 213)
LIGHT = (209, 203, 221)
WHITE = (235, 228, 242)
INK = (36, 38, 56)
NAVY = (30, 40, 72)
BLUE = (66, 128, 221)
SKY = (115, 184, 198)
TEAL = (80, 133, 180)
GREEN = (86, 141, 97)
LIME = (120, 200, 120)
AMBER = (232, 176, 72)
RED = (214, 84, 92)
PINK = (226, 120, 170)
TAN = (176, 146, 116)
TAN_D = (132, 106, 88)

SOURCE_DIR = ROOT / "tools" / "source"
SOURCE = Image.open(SOURCE_DIR / "home.png").convert("RGBA")
FLOOR_TILE = SOURCE.crop((12 * T, 7 * T, 13 * T, 8 * T))
WALL_TILE = Image.new("RGBA", (T, T))
for _x in (0, 8):  # a clean 8 px strip of wall, repeated
    WALL_TILE.paste(SOURCE.crop((88, 4 * T, 96, 5 * T)), (_x, 0))
RUG_COLORS = [(131, 148, 172), (124, 136, 165), (125, 137, 166), (131, 147, 171), (64, 63, 74)]


# ---------------------------------------------------------------- sprites

def cut(box, on_rug=False):
    """Cut a piece of furniture out of the original map, dropping its background."""
    x0, y0, x1, y1 = box
    sprite = SOURCE.crop(box)
    px = sprite.load()
    near = lambda a, b, tol: max(abs(i - j) for i, j in zip(a, b)) <= tol
    for y in range(y1 - y0):
        for x in range(x1 - x0):
            sy = y0 + y
            r, g, b = px[x, y][:3]
            if sy < (TOP + 1) * T:
                gone = near((r, g, b), WALL_TILE.getpixel(((x0 + x) % T, sy % T))[:3], 6)
            else:
                # floor planks are neutral greys; the furniture is drawn in cool, bluish tones
                gone = abs(r - g) <= 3 and b <= r + 1 and 70 <= r <= 135
            if on_rug and any(near((r, g, b), c, 3) for c in RUG_COLORS):
                gone = True
            if gone:
                px[x, y] = (0, 0, 0, 0)
    return sprite


def tint(sprite, mul):
    """Recolour a sprite by multiplying its channels (keeps the dark outline)."""
    out = sprite.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) != OUTLINE and r + g + b > 150:
                px[x, y] = (min(255, int(r * mul[0])), min(255, int(g * mul[1])), min(255, int(b * mul[2])), a)
    return out


class Canvas:
    """A tiny pixel-art helper: filled rectangles and single pixels."""

    def __init__(self, w, h):
        self.im = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    def rect(self, x, y, w, h, color):
        if w > 0 and h > 0:
            self.im.paste(color + (255,), (x, y, x + w, y + h))
        return self

    def box(self, x, y, w, h, fill, outline=OUTLINE):
        return self.rect(x, y, w, h, outline).rect(x + 1, y + 1, w - 2, h - 2, fill)

    def dot(self, x, y, color):
        return self.rect(x, y, 1, 1, color)


def rack(seed=0):
    """Server rack: top face, dark front with drive bays and status LEDs."""
    rnd = random.Random(seed)
    c = Canvas(16, 30)
    c.box(0, 0, 16, 29, INK)
    c.rect(1, 1, 14, 4, SLATE).rect(1, 5, 14, 1, OUTLINE)
    for i in range(5):
        y = 7 + i * 4
        c.rect(2, y, 12, 3, SHADE).rect(2, y + 2, 12, 1, STEEL)
        c.dot(3, y + 1, rnd.choice([LIME, LIME, AMBER]))
        c.dot(5, y + 1, rnd.choice([LIME, BLUE, BLUE]))
        for x in range(8, 13, 2):
            c.dot(x, y + 1, MIST)
    c.rect(1, 27, 14, 1, STEEL)
    c.rect(1, 29, 3, 1, OUTLINE).rect(12, 29, 3, 1, OUTLINE)
    return c.im


def dashboard(w=30, kind="graphs"):
    """Wall screen: network graphs, or a world map with links."""
    c = Canvas(w, 13)
    c.box(0, 0, w, 12, NAVY)
    c.rect(w // 2 - 3, 12, 6, 1, OUTLINE)
    if kind == "graphs":
        for i, (x, hgt, col) in enumerate([(3, 4, BLUE), (5, 6, BLUE), (7, 3, SKY), (9, 7, BLUE), (11, 5, LIME)]):
            c.rect(x, 10 - hgt, 1, hgt, col)
        ys = [6, 5, 6, 4, 3, 4, 2, 3, 5, 4, 3, 2, 4]
        for i, y in enumerate(ys):
            if 14 + i < w - 2:
                c.dot(14 + i, y + 1, AMBER)
        c.rect(14, 9, w - 17, 1, STEEL)
    else:
        for x, y, ww in [(3, 3, 5), (4, 5, 3), (10, 2, 7), (11, 4, 8), (13, 6, 4), (21, 3, 5), (22, 6, 3)]:
            if x + ww < w - 1:
                c.rect(x, y, ww, 2, TEAL)
        for x, y in [(5, 4), (13, 4), (17, 6), (23, 4)]:
            if x < w - 2:
                c.dot(x, y, AMBER)
        c.rect(6, 9, w - 12, 1, LIME)
    return c.im


def whiteboard(w=30):
    c = Canvas(w, 13)
    c.box(0, 0, w, 11, WHITE)
    c.rect(1, 11, w - 2, 1, STEEL).rect(4, 12, 3, 1, RED).rect(9, 12, 3, 1, BLUE)
    c.box(3, 2, 6, 4, WHITE, BLUE).box(13, 2, 6, 4, WHITE, RED).box(w - 9, 5, 6, 4, WHITE, GREEN)
    c.rect(9, 4, 4, 1, INK).rect(19, 4, 2, 1, INK).rect(20, 4, 1, 3, INK).rect(20, 7, w - 29 if w > 29 else 1, 1, INK)
    c.rect(3, 8, 8, 1, SLATE).rect(13, 8, 5, 1, SLATE)
    return c.im


def frame(accent=BLUE, w=14):
    """Framed certificate."""
    c = Canvas(w, 10)
    c.box(0, 0, w, 10, WHITE, INK)
    c.rect(2, 2, w - 4, 1, accent).rect(2, 4, w - 6, 1, SLATE).rect(2, 6, w - 8, 1, SLATE)
    c.rect(w - 4, 5, 2, 3, accent)
    return c.im


def poster(colors=(RED, AMBER, BLUE), w=14):
    c = Canvas(w, 12)
    c.box(0, 0, w, 12, NAVY)
    c.rect(2, 2, w - 4, 3, colors[0]).rect(2, 5, w - 4, 2, colors[1]).rect(2, 7, w - 4, 3, colors[2])
    return c.im


def table(w, h, top=LIGHT, edge=PALE):
    """Table seen from above-front: top surface, front edge, two legs."""
    c = Canvas(w, h)
    c.box(0, 0, w, h - 3, top)
    c.rect(1, h - 6, w - 2, 2, edge)
    c.box(1, h - 4, 3, 4, SHADE).box(w - 4, h - 4, 3, 4, SHADE)
    return c


def router_table():
    c = table(20, 18)
    c.box(4, 4, 12, 5, INK)
    for x in (5, 9, 14):
        c.rect(x, 0, 1, 5, OUTLINE)
    c.dot(6, 6, LIME).dot(8, 6, LIME).dot(10, 6, BLUE).dot(13, 6, AMBER)
    return c.im


def console(w=44):
    """Operations desk with three screens standing at the back."""
    c = Canvas(w, 26)
    c.box(0, 9, w, 14, LIGHT)
    c.rect(1, 20, w - 2, 2, PALE)
    c.box(1, 22, 3, 4, SHADE).box(w - 4, 22, 3, 4, SHADE)
    for i in range(3):
        x = 3 + i * ((w - 6) // 3)
        c.box(x, 0, 11, 8, NAVY)
        c.rect(x + 2, 2, 5, 1, SKY).rect(x + 2, 4, 7, 1, BLUE).rect(x + 4, 8, 3, 1, OUTLINE)
    c.rect(4, 13, 10, 3, SLATE).rect(18, 13, 10, 3, SLATE).rect(32, 13, 8, 3, SLATE)  # keyboards
    return c.im


def stack(seed=0, w=24):
    """Free-standing bookcase with three shelves of books."""
    rnd = random.Random(seed)
    spines = [RED, BLUE, TEAL, GREEN, AMBER, PALE, STEEL, PINK, SKY]
    c = Canvas(w, 28)
    c.box(0, 0, w, 27, WHITE)
    c.rect(1, 1, w - 2, 3, PALE).rect(1, 4, w - 2, 1, OUTLINE)
    for row in range(3):
        y = 5 + row * 7
        c.rect(1, y, w - 2, 6, SHADE)
        x = 2
        while x < w - 3:
            bw = rnd.choice([1, 2, 2])
            bh = rnd.choice([4, 5, 5])
            c.rect(x, y + 6 - bh, bw, bh, rnd.choice(spines))
            x += bw + rnd.choice([0, 0, 1])
        c.rect(1, y + 6, w - 2, 1, OUTLINE)
    c.rect(1, 27, 3, 1, OUTLINE).rect(w - 4, 27, 3, 1, OUTLINE)
    return c.im


def reading_desk():
    c = table(30, 18)
    c.box(4, 2, 10, 7, WHITE).rect(9, 3, 1, 5, SLATE)  # open book
    c.rect(5, 4, 3, 1, SLATE).rect(5, 6, 3, 1, SLATE).rect(10, 4, 3, 1, SLATE).rect(10, 6, 3, 1, SLATE)
    c.box(21, 1, 6, 4, AMBER).rect(23, 5, 2, 4, OUTLINE).rect(21, 9, 6, 1, OUTLINE)  # lamp
    return c.im


def globe():
    c = Canvas(14, 20)
    c.box(2, 0, 10, 10, BLUE)
    for xy in [(2, 0), (11, 0), (2, 9), (11, 9)]:
        c.im.putpixel(xy, (0, 0, 0, 0))
    c.rect(4, 2, 3, 2, GREEN).rect(5, 4, 2, 2, GREEN).rect(8, 5, 2, 3, GREEN).dot(8, 2, GREEN)
    c.rect(6, 10, 2, 5, OUTLINE).box(3, 15, 8, 4, PALE)
    return c.im


def workbench(w=48):
    c = table(w, 22, TAN, TAN_D)
    c.box(3, 3, 9, 6, RED).rect(5, 2, 5, 1, OUTLINE)  # toolbox
    c.rect(15, 5, 8, 2, STEEL).rect(22, 4, 3, 4, SLATE)  # wrench
    c.box(28, 2, 8, 8, NAVY).dot(30, 4, LIME).dot(32, 4, LIME).dot(30, 6, AMBER).dot(33, 6, BLUE)  # board
    c.rect(39, 4, 2, 6, AMBER).rect(42, 3, 2, 7, BLUE)
    return c.im


def toolboard(w=30):
    c = Canvas(w, 13)
    c.box(0, 0, w, 13, MIST)
    for x in range(3, w - 2, 4):
        for y in (2, 10):
            c.dot(x, y, SLATE)
    c.rect(3, 4, 1, 6, INK).rect(2, 4, 3, 2, INK)  # hammer
    c.rect(8, 3, 1, 7, RED).rect(8, 3, 1, 2, INK)  # screwdriver
    c.rect(12, 4, 6, 1, INK).rect(12, 4, 1, 5, INK).rect(17, 4, 1, 3, INK)  # saw frame
    c.rect(21, 3, 2, 7, STEEL).rect(20, 3, 4, 2, STEEL)  # wrench
    if w > 28:
        c.rect(26, 4, 1, 6, AMBER)
    return c.im


def crate(w=14):
    c = Canvas(w, 14)
    c.box(0, 0, w, 14, TAN)
    c.rect(1, 1, w - 2, 3, (200, 170, 136)).rect(1, 4, w - 2, 1, OUTLINE)
    c.rect(1, 8, w - 2, 1, TAN_D).rect(w // 2, 5, 1, 8, TAN_D)
    return c.im


def printer3d():
    c = Canvas(18, 22)
    c.box(0, 0, 18, 21, (0, 0, 0))
    c.im.paste((0, 0, 0, 0), (2, 2, 16, 15))
    c.rect(1, 1, 16, 2, SLATE).rect(1, 3, 2, 12, SLATE).rect(15, 3, 2, 12, SLATE)
    c.rect(2, 3, 14, 1, OUTLINE)
    c.rect(7, 4, 4, 3, STEEL).dot(8, 7, AMBER).dot(9, 7, AMBER)  # print head
    c.rect(6, 10, 6, 5, AMBER).rect(7, 9, 4, 1, AMBER)  # the print
    c.box(0, 15, 18, 6, SHADE).dot(3, 18, LIME).rect(11, 17, 4, 2, NAVY)
    c.rect(1, 21, 3, 1, OUTLINE).rect(14, 21, 3, 1, OUTLINE)
    px = c.im.load()
    for y in range(22):
        for x in range(18):
            if px[x, y] == (0, 0, 0, 255):
                px[x, y] = OUTLINE + (255,)
    return c.im


def arcade(screen=BLUE, marquee=AMBER):
    c = Canvas(16, 30)
    c.box(0, 0, 16, 29, INK)
    c.rect(1, 1, 14, 3, SLATE).rect(1, 4, 14, 1, OUTLINE)
    c.rect(2, 6, 12, 3, marquee).rect(4, 7, 8, 1, WHITE)
    c.box(2, 10, 12, 9, NAVY).rect(4, 12, 3, 3, screen).rect(9, 14, 3, 3, LIME).dot(8, 12, AMBER)
    c.rect(1, 20, 14, 3, STEEL).dot(4, 21, RED).dot(9, 21, AMBER).dot(11, 21, LIME).rect(3, 19, 1, 2, WHITE)
    c.rect(2, 24, 12, 4, SHADE)
    c.rect(1, 29, 3, 1, OUTLINE).rect(12, 29, 3, 1, OUTLINE)
    return c.im


def mailbox():
    c = Canvas(16, 24)
    c.box(1, 0, 14, 11, TEAL)
    c.rect(2, 1, 12, 2, SKY)
    c.box(4, 4, 8, 5, WHITE).dot(5, 5, SLATE).dot(10, 5, SLATE).dot(6, 6, SLATE).dot(9, 6, SLATE).rect(7, 7, 2, 1, SLATE)
    c.rect(15, 2, 1, 5, RED).rect(14, 2, 2, 2, RED)
    c.rect(7, 11, 2, 9, OUTLINE).box(4, 20, 8, 4, SHADE)
    return c.im


def lectern():
    """Guest book on a stand."""
    c = Canvas(16, 22)
    c.box(0, 0, 16, 9, WHITE).rect(8, 1, 1, 7, SLATE)
    for y in (2, 4, 6):
        c.rect(2, y, 4, 1, SLATE).rect(10, y, 4, 1, SLATE)
    c.box(2, 9, 12, 3, TAN)
    c.rect(7, 12, 2, 6, OUTLINE).box(3, 18, 10, 4, TAN_D)
    return c.im


def coffee_table():
    c = table(28, 16, TAN, TAN_D)
    c.box(4, 2, 5, 5, WHITE).rect(5, 3, 3, 3, TAN_D)  # mug
    c.box(14, 3, 9, 5, RED).rect(15, 4, 7, 1, WHITE)  # book
    return c.im


def rug(w, h, color, inner=None):
    inner = inner or tuple(min(255, int(v * 1.08)) for v in color)
    c = Canvas(w, h)
    c.box(0, 0, w, h, color, (64, 63, 74))
    c.rect(1, 1, w - 2, 2, (64, 63, 74)).rect(1, h - 3, w - 2, 2, (64, 63, 74))
    c.rect(1, 1, 2, h - 2, (64, 63, 74)).rect(w - 3, 1, 2, h - 2, (64, 63, 74))
    c.rect(7, 7, w - 14, h - 14, inner)
    return c.im



# ---------------------------------------------------------------- catalogue

def stand(im):
    """A sprite that simply stands upright as a cut-out (plants, chairs, posts)."""
    return [["c", im.height]]


def desk_profile(im, upright=0):
    """Legs, front edge, table top, and optionally things standing at the back."""
    profile = [["c", 3], ["f", 3], ["t", im.height - 6 - upright]]
    return profile + ([["c", upright]] if upright else [])


def cabinet(im, top):
    """A solid front with a thin top face (racks, fridges, bookcases, crates)."""
    return [["f", im.height - top], ["t", top]]


SOFA = cut((96, 96, 128, 120), on_rug=True)
SOFA_PROFILE = [["f", 4], ["t", 8], ["f", 9], ["t", 3]]  # seat front, seat, backrest, back top
HOME_BOXES = {  # where each piece sits in the original map
    "fridge": (66, 66, 84, 90), "chair": (147, 78, 160, 102), "pc": (160, 70, 176, 112),
    "tv": (96, 139, 140, 160), "suitcase": (160, 137, 176, 160), "desk": (224, 70, 266, 105),
    "shelf": (272, 64, 303, 96), "bigtable": (258, 120, 306, 162), "plant": (225, 148, 238, 176),
    "plant2": (323, 148, 336, 176),
}
CUT = {k: cut(v) for k, v in HOME_BOXES.items()}

def desk_parts():
    """Split the original desk into a clean table and the things standing on it.

    In the flat art the monitors, PC tower and photo overlap the table top, so
    folding the whole sprite would lay them flat. Each becomes its own upright
    cut-out instead; the keyboard and mouse stay painted on the top.
    """
    x0, y0 = HOME_BOXES["desk"][:2]
    art = SOURCE.crop((x0, y0, x0 + 42, y0 + 34))  # rows 0-33; row 34 is floor
    top = [art.getpixel((15, y)) for y in range(34)]  # a column of bare table top

    def is_top(x, y):  # bare table surface (or wall above it), not an object
        r, g, b = art.getpixel((x, y))[:3]
        if y < 10:
            return max(abs(r - 139), abs(g - 141), abs(b - 151)) <= 6  # wall
        return max(abs(a - c) for a, c in zip((r, g, b), top[y][:3])) <= 10

    def lift(xa, ya, xb, yb):
        part = art.crop((xa, ya, xb, yb))
        for y in range(ya, yb):
            for x in range(xa, xb):
                if is_top(x, y):
                    part.putpixel((x - xa, y - ya), (0, 0, 0, 0))
        return part

    # the table: back edge, a clean top with keyboard and mouse, front edge, legs
    table = Image.new("RGBA", (42, 23), (0, 0, 0, 0))
    table.paste(OUTLINE + (255,), (0, 0, 42, 1))
    for y in range(12, 27):
        table.paste(OUTLINE + (255,), (0, y - 11, 42, y - 10))
        table.paste(top[y], (1, y - 11, 41, y - 10))
    table.paste(art.crop((16, 21, 32, 25)), (16, 10))  # keyboard and mouse
    table.paste(art.crop((28, 20, 32, 21)), (28, 9))
    table.paste(art.crop((0, 27, 42, 34)), (0, 16))  # front edge and legs
    for y in range(19, 23):  # between the legs is open
        for x in range(42):
            r, g, b, _ = table.getpixel((x, y))
            if abs(r - g) <= 3 and b <= r + 1 and 70 <= r <= 135:
                table.putpixel((x, y), (0, 0, 0, 0))

    monitors = lift(0, 2, 32, 17)
    monitors.paste((0, 0, 0, 0), (0, 13, 16, 15))  # the tower's top is not part of the left stand
    return {
        "desk": (table, [["c", 4], ["f", 3], ["t", 16]]),
        "desk_monitors": (monitors, [["c", 15]]),
        "desk_tower": (lift(4, 15, 15, 25), [["c", 10]]),
        "desk_photo": (lift(32, 10, 41, 25), [["c", 15]]),
    }


# name -> (image, profile). Profiles are read from the bottom row of the image upwards.
SPRITES = {
    "fridge": (CUT["fridge"], cabinet(CUT["fridge"], 3)),
    "chair": (CUT["chair"], stand(CUT["chair"])),
    "pc": (CUT["pc"], stand(CUT["pc"])),
    "sofa": (SOFA, SOFA_PROFILE),
    "sofa_teal": (tint(SOFA, (0.75, 1.25, 1.35)), SOFA_PROFILE),
    "sofa_rose": (tint(SOFA, (1.5, 0.85, 1.0)), SOFA_PROFILE),
    "tv": (CUT["tv"], [["c", 4], ["t", 8], ["c", 9]]),  # legs, glass top, screen
    "suitcase": (CUT["suitcase"], stand(CUT["suitcase"])),
    **desk_parts(),
    "shelf": (CUT["shelf"], cabinet(CUT["shelf"], 4)),
    "bigtable": (CUT["bigtable"], [["c", 4], ["f", 3], ["t", 35]]),
    "plant": (CUT["plant"], stand(CUT["plant"])),
    "plant2": (CUT["plant2"], stand(CUT["plant2"])),
}


def add(name, im, profile):
    assert sum(n for _, n in profile) == im.height, name
    SPRITES[name] = (im, profile)


for _i in range(6):
    add(f"rack{_i}", rack(_i + 1), [["f", 24], ["t", 6]])
for _i in range(4):
    add(f"stack{_i}", stack(_i + 11), [["f", 23], ["t", 5]])
add("router", router_table(), desk_profile(router_table()))
add("console", console(44), [["c", 4], ["f", 2], ["t", 11], ["c", 9]])
add("reading_desk", reading_desk(), desk_profile(reading_desk()))
add("workbench", workbench(48), desk_profile(workbench(48)))
add("coffee", coffee_table(), desk_profile(coffee_table()))
add("crate", crate(14), [["f", 9], ["t", 5]])
add("crate_wide", crate(18), [["f", 9], ["t", 5]])
add("arcade_a", arcade(BLUE, AMBER), [["f", 25], ["t", 5]])
add("arcade_b", arcade(PINK, SKY), [["f", 25], ["t", 5]])
for _name, _im in [("globe", globe()), ("printer", printer3d()), ("mailbox", mailbox()), ("lectern", lectern())]:
    add(_name, _im, stand(_im))

# Flat art that hangs on the back wall (painted into the floor PNG's wall row).
WALL_ART = {
    "dash_graphs": dashboard(30, "graphs"), "dash_map": dashboard(30, "map"),
    "whiteboard": whiteboard(30), "toolboard": toolboard(30),
    "cert_blue": frame(BLUE), "cert_red": frame(RED), "cert_green": frame(GREEN),
    "cert_amber": frame(AMBER), "cert_teal": frame(TEAL), "cert_pink": frame(PINK),
    "poster_a": poster((RED, AMBER, BLUE)), "poster_b": poster((TEAL, SKY, LIME)),
    "poster_c": poster((PINK, AMBER, TEAL)),
}

WALL_FRONT = (TOP + 1) * T  # y of the back wall's front face, px
MIN_FOOT = 5  # px: how deep a cut-out's base is for collisions


def depth_of(profile):
    return sum(n for kind, n in profile if kind == "t")


def rise_of(profile):
    return sum(n for kind, n in profile if kind != "t")


def write_atlas():
    """Pack every furniture sprite into one texture, with a side-colour swatch each."""
    pad, row_h = 4, max(im.height for im, _ in SPRITES.values()) + 4
    x = y = pad
    width = 512
    entries, placed = {}, []
    for name, (im, profile) in SPRITES.items():
        if x + im.width + 4 + pad * 2 > width:
            x, y = pad, y + row_h + pad
        px = im.load()
        colors = [px[i, j][:3] for j in range(im.height) for i in range(im.width)
                  if px[i, j][3] and px[i, j][:3] != OUTLINE]
        common = max(set(colors), key=colors.count) if colors else SHADE
        side = tuple(int(v * 0.8) for v in common)
        placed.append((im, x, y, side))
        entries[name] = {"x": x, "y": y, "w": im.width, "h": im.height, "profile": profile,
                         "side": [x + im.width + pad + 2, y + 2]}
        x += im.width + pad + 4 + pad
    atlas = Image.new("RGBA", (width, y + row_h + pad), (0, 0, 0, 0))
    for im, sx, sy, side in placed:
        atlas.paste(im, (sx, sy))
        atlas.paste(side + (255,), (sx + im.width + pad, sy, sx + im.width + pad + 4, sy + 4))
    atlas.save(OUT / "props.png", optimize=True)
    data = {"image": "props.png", "width": atlas.width, "height": atlas.height, "sprites": entries}
    (OUT / "props.json").write_text(json.dumps(data, indent=1) + "\n")
    print(f"props: {len(entries)} sprites, {atlas.width}x{atlas.height}")


# ------------------------------------------------------------------ floors

class Floor:
    def __init__(self, slug, name, base=None):
        self.slug, self.name = slug, name
        self.im = base.copy() if base else Image.new("RGBA", (W * T, H * T), (0, 0, 0, 0))
        self.boxes = []  # (name, x, y, w, h, lift) in px; lift = how tall the thing is
        self.props = []
        if not base:
            self.room(STAIR[0], 0, STAIR[1], H, wall=False)

    def room(self, c0, r0, c1, r1, wall=True):
        """Floor tiles for columns c0..c1-1, rows r0..r1-1; the top row is the back wall."""
        for r in range(r0, r1):
            for c in range(c0, c1):
                tile = WALL_TILE if wall and r == TOP and r0 == TOP else FLOOR_TILE
                self.im.paste(tile, (c * T, r * T))
        return self

    def doors(self, left=None, right=None):
        """Thin walls along both sides of the stairwell, with door gaps (rows, inclusive-exclusive)."""
        for x, door in ((HALL_L, left), (HALL_R - 4, right)):
            spans = [(0, H * T)] if door is None else [(0, door[0] * T), (door[1] * T, H * T)]
            for y0, y1 in spans:
                self.boxes.append(("", x, y0, 4, y1 - y0, 0))
        return self

    def rug(self, x, y, w, h, color):
        self.im.alpha_composite(rug(w, h, color), (x, y))
        return self

    def hang(self, art, x, y, name=""):
        """Paint flat art on the back wall. `name` makes it interactive."""
        im = WALL_ART[art]
        self.im.alpha_composite(im, (x, y))
        if name:  # reach just in front of the wall so you can walk up to it
            self.boxes.append((name, x, y, im.width, WALL_FRONT + 3 - y, 0))
        return self

    def put(self, sprite, x, y=None, name="", solid=True, on=0):
        """Stand a piece of furniture with its sprite's top-left at (x, y) px.

        Leave y out to push it back against the wall. `name` makes it
        interactive; a list of names splits it left to right. `on` raises it
        by that many px, to stand it on top of a table.
        """
        im, profile = SPRITES[sprite]
        foot = max(depth_of(profile), MIN_FOOT)
        front = WALL_FRONT + foot if y is None else y + im.height
        prop = {"sprite": sprite, "x": x, "front": front}
        if on:
            prop["raise"] = on
        self.props.append(prop)
        if solid or name:
            names = name if isinstance(name, list) else [name]
            part = (im.width - 2) / len(names)
            for i, n in enumerate(names):
                self.boxes.append((n, round(x + 1 + i * part), front - foot, round(part), foot, rise_of(profile)))
        return self

    def desk(self, x, name=""):
        """The computer desk against the wall, with monitors, PC and photo standing on it."""
        top = rise_of(SPRITES["desk"][1])  # height of the table top, px
        count = len(self.boxes)
        self.put("desk", x, name=name)
        tallest = top + SPRITES["desk_monitors"][0].height  # markers float above the monitors
        self.boxes[count:] = [box[:5] + (tallest,) for box in self.boxes[count:]]
        for sprite, dx, back in (("desk_monitors", 0, 5), ("desk_tower", 4, 11), ("desk_photo", 32, 11)):
            y = WALL_FRONT + back - SPRITES[sprite][0].height
            self.put(sprite, x + dx, y, solid=False, on=top)
        return self

    def save(self):
        self.im.save(OUT / f"{self.slug}.png", optimize=True)
        objects = []
        for i, (n, x, y, w, h, lift) in enumerate(self.boxes):
            obj = {"id": i + 1, "name": n, "type": "", "rotation": 0, "visible": True,
                   "x": x, "y": y, "width": w, "height": h}
            if lift:
                obj["lift"] = lift
            objects.append(obj)
        spawn = {"id": len(objects) + 1, "name": "player", "type": "", "rotation": 0, "visible": True,
                 "x": 192, "y": 128, "width": 0, "height": 0}
        data = {
            "type": "map", "orientation": "orthogonal", "renderorder": "right-down",
            "width": W, "height": H, "tilewidth": T, "tileheight": T, "infinite": False,
            "layers": [
                {"id": 1, "name": "art", "type": "imagelayer", "image": f"{self.slug}.png",
                 "opacity": 1, "visible": True, "x": 0, "y": 0},
                {"id": 2, "name": "boundaries", "type": "objectgroup", "objects": objects,
                 "opacity": 1, "visible": True, "x": 0, "y": 0},
                {"id": 3, "name": "spawnpoints", "type": "objectgroup", "objects": [spawn],
                 "opacity": 1, "visible": True, "x": 0, "y": 0},
            ],
            "props": self.props,
        }
        (OUT / f"{self.slug}.json").write_text(json.dumps(data, indent=1) + "\n")
        print(f"{self.slug}: {len(self.props)} props, {sum(1 for b in self.boxes if b[0])} interactive")


def home():
    """The original hand-made floor, with its furniture lifted out into 3D."""
    base = SOURCE.copy()
    for key, (x0, y0, x1, y1) in {**HOME_BOXES, "sofa": (96, 96, 128, 120)}.items():
        mask = (SOFA if key == "sofa" else CUT[key]).getchannel("A")
        clean = Image.new("RGBA", (x1 - x0, y1 - y0))
        for y in range(y0, y1):
            for x in range(x0, x1):
                tile = WALL_TILE if y < WALL_FRONT else FLOOR_TILE
                clean.putpixel((x - x0, y - y0), tile.getpixel((x % T, y % T)))
        base.paste(clean, (x0, y0), mask)
    f = Floor("home", "Home", base)
    f.rug(88, 102, 63, 38, (131, 148, 172))
    # keep the hand-drawn walls and the two triggers that are not furniture
    source = json.loads((SOURCE_DIR / "home.json").read_text())
    for layer in source["layers"]:
        if layer["name"] != "boundaries":
            continue
        for o in layer["objects"]:
            if o["width"] and o["height"] and o["name"] in ("", "exit", "cs-degree"):
                f.boxes.append((o["name"], o["x"], o["y"], o["width"], o["height"], 0))
    f.put("fridge", 66)
    f.put("chair", 147, 78, solid=False)
    f.put("pc", 160, 70, name="pc")
    f.put("sofa", 96, 96, name="sofa-table")
    f.put("tv", 96, 139, name="tv")
    f.put("suitcase", 160, 137)
    f.desk(224, name=["resume", "projects"])
    f.put("shelf", 272, name="library")
    f.put("bigtable", 258, 120, name="bed")
    f.put("plant", 225, 148)
    f.put("plant2", 323, 148)
    return f


def network_lab():
    f = Floor("network-lab", "Network Lab")
    # Left: server room, the full depth of the floor. Right: operations room.
    f.room(2, 4, 11, 11).room(14, 4, 24, 10)
    f.doors(left=(6, 8), right=(6, 8))
    f.rug(40, 144, 96, 24, (96, 108, 140))
    for i in range(4):  # back row of racks against the wall
        f.put(f"rack{i}", 36 + i * 18, name="server-rack" if i == 1 else "")
    f.hang("dash_graphs", 116, 66, name="monitoring")
    for i in range(3):  # a second aisle of racks
        f.put(f"rack{i + 3}", 36 + i * 18, 106)
    f.put("router", 142, 142, name="router")
    f.put("plant", 160)
    # operations room
    f.hang("dash_map", 232, 66, name="world-map")
    f.hang("whiteboard", 270, 66, name="whiteboard")
    f.hang("cert_teal", 310, 67)
    f.hang("poster_b", 340, 66)
    f.rug(244, 104, 100, 46, (88, 120, 136))
    f.put("console", 250, 106, name="noc-desk")
    f.put("chair", 266, 122, solid=False)
    f.put("fridge", 362, name="snack-fridge")
    f.put("plant", 228, 130)
    f.put("suitcase", 364, 134, name="go-bag")
    return f


def library():
    f = Floor("library", "Library")
    # Left: a narrow certificate gallery. Right: wide reading room.
    f.room(5, 4, 11, 11).room(14, 4, 25, 10)
    f.doors(left=(8, 10), right=(6, 8))
    for i, color in enumerate(["blue", "red", "green", "amber", "teal", "pink"]):
        f.hang(f"cert_{color}", 83 + i * 15, 67 + (i % 2) * 2, name="cert-wall" if i == 2 else "")
    f.rug(92, 96, 72, 52, (140, 116, 132))
    f.put("lectern", 120, 108, name="cert-book")
    f.put("plant", 82)
    f.put("plant", 161, 146)
    f.put("globe", 84, 150, name="globe")
    # reading room: bookcases along the wall and a free-standing row
    f.put("shelf", 228, name="books-network")
    f.put("shelf", 262)
    f.hang("poster_a", 300, 66)
    f.put("shelf", 320, name="books-code")
    f.put("shelf", 354)
    f.put("stack0", 300, 104, name="books-fun")
    f.put("stack1", 328, 104)
    f.put("stack2", 356, 104)
    f.rug(230, 110, 60, 44, (104, 124, 150))
    f.put("reading_desk", 244, 116, name="reading-desk")
    f.put("chair", 252, 128, solid=False)
    f.put("plant", 384, 130)
    return f


def workshop():
    f = Floor("workshop", "Workshop")
    # Left: long workshop. Right: project studio with a storage annex (L-shape).
    f.room(1, 4, 11, 9).room(14, 4, 20, 11).room(20, 7, 24, 11, wall=False)
    f.doors(left=(6, 8), right=(7, 9))
    f.hang("toolboard", 24, 66, name="toolboard")
    f.hang("whiteboard", 62, 66, name="idea-board")
    f.hang("poster_c", 106, 66)
    f.hang("cert_amber", 128, 67)
    f.put("workbench", 100, name="workbench")
    f.put("printer", 154, name="printer")
    f.rug(60, 112, 84, 26, (150, 130, 104))
    f.put("crate_wide", 20, 122, name="parts-bin")
    f.put("crate", 40, 126)
    f.put("plant", 160, 114)
    # studio
    f.desk(228, name="this-game")
    f.hang("poster_a", 274, 66)
    f.put("shelf", 288, name="project-shelf")
    f.rug(240, 118, 72, 40, (96, 132, 124))
    f.put("bigtable", 246, 114, name="blueprints")
    f.put("arcade_a", 326, 114, name="arcade")
    f.put("arcade_b", 346, 114)
    f.put("crate", 366, 150)
    f.put("plant", 302, 148)
    return f


def lounge():
    f = Floor("lounge", "Lounge")
    # Left: small snack nook. Right: the big lounge where visitors say hello.
    f.room(6, 4, 11, 10).room(14, 4, 26, 11)
    f.doors(left=(7, 9), right=(7, 9))
    f.put("fridge", 100, name="snacks")
    f.hang("poster_b", 124, 66)
    f.hang("cert_pink", 144, 67)
    f.rug(104, 104, 60, 40, (128, 112, 150))
    f.put("coffee", 118, 112, name="coffee")
    f.put("plant", 98, 130)
    f.put("plant", 161)
    # lounge
    f.hang("poster_c", 232, 66)
    f.hang("dash_graphs", 256, 66, name="movie-night")
    f.hang("cert_blue", 296, 67)
    f.put("shelf", 320, name="game-shelf")
    f.hang("poster_a", 362, 66)
    f.put("arcade_b", 394, name="high-score")
    f.rug(238, 100, 100, 56, (110, 132, 164))
    f.put("sofa_teal", 240, 96, name="lounge-sofa")
    f.put("sofa_rose", 290, 96)
    f.put("coffee", 266, 128)
    f.put("tv", 256, 152)
    f.put("mailbox", 354, 110, name="contact")
    f.put("lectern", 384, 112, name="guestbook")
    f.put("plant", 228, 146)
    f.put("plant", 400, 146)
    return f


FLOORS = [home, network_lab, library, workshop, lounge]

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    write_atlas()
    for build in FLOORS:
        build().save()
