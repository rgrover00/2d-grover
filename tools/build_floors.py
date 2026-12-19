#!/usr/bin/env python3
"""Generate the extra floors (pixel art PNG + Tiled-style JSON) in public/floors/.

    python3 tools/build_floors.py          # needs Pillow

Each floor is 27 x 13 tiles of 16 px and follows the contract in src/config.js:
rows 4-10 are flat floor (row 4 = back wall with art), and the stairwell
(columns 11-13) is open top and bottom. Furniture is either cut from the
original public/map.png or drawn here in the same palette.

To change a floor, edit its entry in FLOORS at the bottom and re-run.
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

SOURCE = Image.open(PUBLIC / "map.png").convert("RGBA")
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
    """Operations desk with three screens."""
    c = table(w, 20)
    for i in range(3):
        x = 3 + i * ((w - 6) // 3)
        c.box(x, 1, 11, 8, NAVY)
        c.rect(x + 2, 3, 5, 1, SKY).rect(x + 2, 5, 7, 1, BLUE).rect(x + 4, 9, 3, 1, OUTLINE)
    c.rect(4, 11, w - 8, 1, SLATE)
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


SOFA = cut((96, 96, 128, 120), on_rug=True)
SPRITES = {
    # cut from the original map: (image, collider as fractions of the sprite: x0, y0, x1, y1)
    "fridge": cut((66, 66, 84, 90)),
    "chair": cut((147, 78, 160, 102)),
    "pc": cut((160, 70, 176, 112)),
    "sofa": SOFA,
    "sofa_teal": tint(SOFA, (0.75, 1.25, 1.35)),
    "sofa_rose": tint(SOFA, (1.5, 0.85, 1.0)),
    "tv": cut((96, 139, 140, 160)),
    "suitcase": cut((160, 137, 176, 160)),
    "desk": cut((224, 70, 266, 105)),
    "shelf": cut((272, 64, 303, 96)),
    "bigtable": cut((258, 120, 306, 162)),
    "plant": cut((225, 148, 238, 176)),
    # drawn here
    "rack0": rack(1), "rack1": rack(2), "rack2": rack(3), "rack3": rack(4), "rack4": rack(5), "rack5": rack(6),
    "dash_graphs": dashboard(30, "graphs"),
    "dash_map": dashboard(30, "map"),
    "whiteboard": whiteboard(30),
    "cert_blue": frame(BLUE), "cert_red": frame(RED), "cert_green": frame(GREEN),
    "cert_amber": frame(AMBER), "cert_teal": frame(TEAL), "cert_pink": frame(PINK),
    "poster_a": poster((RED, AMBER, BLUE)),
    "poster_b": poster((TEAL, SKY, LIME)),
    "poster_c": poster((PINK, AMBER, TEAL)),
    "router": router_table(),
    "console": console(44),
    "stack0": stack(11), "stack1": stack(12), "stack2": stack(13), "stack3": stack(14),
    "reading_desk": reading_desk(),
    "globe": globe(),
    "workbench": workbench(48),
    "toolboard": toolboard(30),
    "crate": crate(14), "crate_wide": crate(18),
    "printer": printer3d(),
    "arcade_a": arcade(BLUE, AMBER),
    "arcade_b": arcade(PINK, SKY),
    "mailbox": mailbox(),
    "lectern": lectern(),
    "coffee": coffee_table(),
}

# Sprites that hang on the back wall (no floor footprint).
WALL_ITEMS = {"dash_graphs", "dash_map", "whiteboard", "toolboard"} | {
    k for k in SPRITES if k.startswith(("cert_", "poster_"))
}
# Floor-standing sprites: which part of the image you bump into (the base).
FOOTPRINT_FROM = {"default": 0.45, "plant": 0.6, "pc": 0.55, "chair": 0.5, "mailbox": 0.75, "lectern": 0.7,
                  "globe": 0.7, "bigtable": 0.1, "coffee": 0.15, "console": 0.3, "workbench": 0.3,
                  "reading_desk": 0.3, "router": 0.3, "tv": 0.3, "sofa": 0.25, "sofa_teal": 0.25, "sofa_rose": 0.25}


# ------------------------------------------------------------------ floors

class Floor:
    def __init__(self, slug, name):
        self.slug, self.name = slug, name
        self.im = Image.new("RGBA", (W * T, H * T), (0, 0, 0, 0))
        self.boxes = []  # (name, x, y, w, h) in px
        self.cells = set()
        self.room(STAIR[0], 0, STAIR[1], H, wall=False)

    def room(self, c0, r0, c1, r1, wall=True):
        """Floor tiles for columns c0..c1-1, rows r0..r1-1; the top row is the back wall."""
        for r in range(r0, r1):
            for c in range(c0, c1):
                tile = WALL_TILE if wall and r == TOP and r0 == TOP else FLOOR_TILE
                self.im.paste(tile, (c * T, r * T))
                self.cells.add((c, r))
        return self

    def doors(self, left=None, right=None, half_walls=()):
        """Thin walls along both sides of the stairwell, with door gaps (rows, inclusive-exclusive)."""
        for x, door in ((HALL_L, left), (HALL_R - 4, right)):
            spans = [(0, H * T)] if door is None else [(0, door[0] * T), (door[1] * T, H * T)]
            for y0, y1 in spans:
                self.boxes.append(("", x, y0, 4, y1 - y0))
        for x, y, w, h in half_walls:  # extra partitions inside rooms, px
            self.boxes.append(("", x, y, w, h))
        return self

    def rug(self, x, y, w, h, color):
        self.im.alpha_composite(rug(w, h, color), (x, y))
        return self

    def put(self, sprite, x, y, name="", solid=True):
        """Place a sprite with its top-left at (x, y) px. `name` makes it interactive."""
        im = SPRITES[sprite]
        self.im.alpha_composite(im, (x, y))
        if sprite in WALL_ITEMS:
            if name:  # reach just in front of the wall so you can walk up to it
                self.boxes.append((name, x, y, im.width, (TOP + 1) * T + 3 - y))
            return self
        if solid or name:
            top = y + round(im.height * FOOTPRINT_FROM.get(sprite, FOOTPRINT_FROM["default"]))
            top = max(top, (TOP + 1) * T) if y < (TOP + 1) * T else top
            self.boxes.append((name, x + 1, top, im.width - 2, y + im.height - top))
        return self

    def save(self):
        OUT.mkdir(exist_ok=True)
        self.im.save(OUT / f"{self.slug}.png", optimize=True)
        objects = [
            {"id": i + 1, "name": n, "type": "", "rotation": 0, "visible": True, "x": x, "y": y, "width": w, "height": h}
            for i, (n, x, y, w, h) in enumerate(self.boxes)
        ]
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
        }
        (OUT / f"{self.slug}.json").write_text(json.dumps(data, indent=1) + "\n")
        print(f"{self.slug}: {len(objects)} boundaries, {sum(1 for b in self.boxes if b[0])} interactive")


def network_lab():
    f = Floor("network-lab", "Network Lab")
    # Left: server room, the full depth of the floor. Right: operations room.
    f.room(2, 4, 11, 11).room(14, 4, 24, 10)
    f.doors(left=(6, 8), right=(6, 8))
    f.rug(40, 136, 96, 24, (96, 108, 140))
    for i in range(4):  # back row of racks against the wall
        f.put(f"rack{i}", 36 + i * 18, 70, name="server-rack" if i == 1 else "")
    f.put("dash_graphs", 116, 66, name="monitoring")
    for i in range(3):  # a second aisle of racks
        f.put(f"rack{i + 3}", 36 + i * 18, 108)
    f.put("router", 140, 142, name="router")
    f.put("plant", 160, 84)
    # operations room
    f.put("dash_map", 232, 66, name="world-map")
    f.put("whiteboard", 270, 66, name="whiteboard")
    f.put("cert_teal", 310, 67)
    f.put("poster_b", 346, 66)
    f.rug(244, 104, 100, 44, (88, 120, 136))
    f.put("console", 250, 108, name="noc-desk")
    f.put("chair", 266, 122, solid=False)
    f.put("fridge", 364, 68, name="snack-fridge")
    f.put("plant", 228, 132)
    f.put("suitcase", 364, 136, name="go-bag")
    return f


def library():
    f = Floor("library", "Library")
    # Left: a narrow certificate gallery. Right: wide reading room.
    f.room(5, 4, 11, 11).room(14, 4, 25, 10)
    f.doors(left=(8, 10), right=(6, 8))
    for i, color in enumerate(["blue", "red", "green", "amber", "teal", "pink"]):
        f.put(f"cert_{color}", 83 + i * 15, 67 + (i % 2) * 2, name="cert-wall" if i == 2 else "")
    f.rug(92, 96, 72, 52, (140, 116, 132))
    f.put("lectern", 120, 108, name="cert-book")
    f.put("plant", 82, 82)
    f.put("plant", 161, 146)
    f.put("globe", 84, 150, name="globe")
    # reading room: bookcases along the wall and two free-standing rows
    f.put("shelf", 228, 64, name="books-network")
    f.put("shelf", 262, 64)
    f.put("poster_a", 300, 66)
    f.put("shelf", 320, 64, name="books-code")
    f.put("shelf", 354, 64)
    f.put("stack0", 300, 104, name="books-fun")
    f.put("stack1", 328, 104)
    f.put("stack2", 356, 104)
    f.rug(230, 110, 60, 44, (104, 124, 150))
    f.put("reading_desk", 244, 118, name="reading-desk")
    f.put("chair", 252, 132, solid=False)
    f.put("plant", 384, 140)
    return f


def workshop():
    f = Floor("workshop", "Workshop")
    # Left: long workshop. Right: project studio with a storage annex (L-shape).
    f.room(1, 4, 11, 9).room(14, 4, 20, 11).room(20, 7, 24, 11, wall=False)
    f.doors(left=(6, 8), right=(7, 9))
    f.put("toolboard", 24, 66, name="toolboard")
    f.put("poster_c", 62, 66)
    f.put("whiteboard", 84, 66, name="idea-board")
    f.put("cert_amber", 124, 67)
    f.put("workbench", 22, 84, name="workbench")
    f.put("printer", 78, 82, name="printer")
    f.put("crate", 152, 84)
    f.rug(60, 112, 84, 26, (150, 130, 104))
    f.put("crate_wide", 20, 122, name="parts-bin")
    f.put("crate", 40, 126)
    f.put("plant", 160, 114)
    # studio
    f.put("desk", 228, 70, name="this-game")
    f.put("poster_a", 274, 66)
    f.put("shelf", 288, 64, name="project-shelf")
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
    f.put("fridge", 100, 66, name="snacks")
    f.put("poster_b", 124, 66)
    f.put("cert_pink", 144, 67)
    f.rug(104, 104, 60, 40, (128, 112, 150))
    f.put("coffee", 118, 112, name="coffee")
    f.put("plant", 98, 132)
    f.put("plant", 161, 84)
    # lounge
    f.put("poster_c", 232, 66)
    f.put("dash_graphs", 256, 66, name="movie-night")
    f.put("cert_blue", 296, 67)
    f.put("shelf", 320, 64, name="game-shelf")
    f.put("poster_a", 362, 66)
    f.rug(238, 100, 100, 56, (110, 132, 164))
    f.put("sofa_teal", 240, 96, name="lounge-sofa")
    f.put("sofa_rose", 290, 96)
    f.put("coffee", 266, 128)
    f.put("tv", 256, 152, solid=True)
    f.put("mailbox", 354, 110, name="contact")
    f.put("lectern", 384, 112, name="guestbook")
    f.put("arcade_b", 394, 70, name="high-score")
    f.put("plant", 228, 150)
    f.put("plant", 400, 150)
    return f


FLOORS = [network_lab, library, workshop, lounge]

if __name__ == "__main__":
    for build in FLOORS:
        build().save()
