"""Original 32x32 sprites for The Tenth Orbit, drawn in code. CC0.

They stand in where Dungeon Crawl Stone Soup has nothing that fits: guns,
gadgets, suits, station crew and machinery. build_tenth_orbit_tiles.py packs
them beside the DCSS tiles under the name own/<function name>.
"""
from PIL import Image, ImageColor, ImageDraw

INK = (18, 14, 26, 255)
STEEL = ['#e4ebf2', '#aab6c4', '#76828f', '#474f5c']
DARK = ['#8a93a3', '#5b6473', '#3b4250', '#262b36']
WARM = ['#ffd9a0', '#e79a4c', '#b0642a', '#6d3a1a']
RED = ['#ff9a86', '#e2483c', '#a92a2a', '#661a22']
BLUE = ['#d2f4ff', '#6cc8f4', '#2f86c8', '#1d4c80']
GREEN = ['#dcffd0', '#7fe07a', '#3aa552', '#1f6238']
VIOLET = ['#f2dcff', '#c08cff', '#8450cc', '#4a2b80']
WHITE = ['#ffffff', '#e2e6ee', '#b2b9c8', '#7c8396']
SKIN = ['#f6cfa8', '#d99f72', '#a56a48', '#6d4230']
GOLD = ['#fff2b0', '#ffd34a', '#cf942a', '#80561a']


class Pad:
    def __init__(self):
        self.im = Image.new('RGBA', (32, 32))
        self.d = ImageDraw.Draw(self.im)

    def box(self, x, y, w, h, c):
        self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=c)

    def bar(self, x, y, w, h, r):
        """A lit bar: light on top, dark below."""
        for i in range(h):
            k = 0 if i == 0 and h > 2 else 3 if i == h - 1 and h > 3 else 1 if i < h * .55 else 2
            self.box(x, y + i, w, 1, r[k])

    def post(self, x, y, w, h, r):
        """The same, lit from the left."""
        for i in range(w):
            k = 0 if i == 0 and w > 2 else 3 if i == w - 1 and w > 3 else 1 if i < w * .55 else 2
            self.box(x + i, y, 1, h, r[k])

    def poly(self, pts, c):
        self.d.polygon(pts, fill=c)

    def dots(self, c, *pts):
        for p in pts:
            self.im.putpixel(p, ImageColor.getcolor(c, 'RGBA'))

    def done(self, shadow=True, glow=None):
        """Outline the shape, and drop the soft shadow DCSS items have."""
        src, out = self.im, Image.new('RGBA', (32, 32))
        px, o = src.load(), out.load()
        solid = lambda x, y: 0 <= x < 32 and 0 <= y < 32 and px[x, y][3] > 0
        for y in range(32):
            for x in range(32):
                if solid(x, y):
                    continue
                if any(solid(x + a, y + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    o[x, y] = INK
                elif glow and any(solid(x + a, y + b) for a in (-2, -1, 0, 1, 2) for b in (-2, -1, 0, 1, 2)):
                    o[x, y] = ImageColor.getcolor(glow, 'RGB') + (90,)
                elif shadow and any(solid(x - a, y - b) for a, b in ((2, 1), (3, 2), (2, 2))):
                    o[x, y] = (0, 0, 0, 110)
        out.alpha_composite(src)
        return out


# -- guns, all seen from the side with the muzzle to the right
def pistol():
    p = Pad()
    p.poly([(8, 16), (14, 16), (12, 25), (7, 25)], DARK[2]); p.box(8, 17, 2, 7, DARK[1])
    p.bar(6, 10, 18, 6, STEEL); p.box(24, 11, 3, 3, DARK[1]); p.box(7, 9, 3, 1, STEEL[2])
    p.box(14, 12, 6, 2, WARM[1]); p.box(14, 16, 4, 1, DARK[1]); p.box(18, 16, 1, 3, DARK[1]); p.box(14, 19, 5, 1, DARK[1])
    return p.done()


def carbine():
    p = Pad()
    p.poly([(1, 13), (8, 12), (8, 18), (3, 20), (1, 20)], DARK[2]); p.box(2, 14, 5, 2, DARK[1])
    p.bar(8, 11, 14, 7, STEEL); p.bar(22, 12, 8, 3, DARK); p.box(29, 11, 2, 5, DARK[1])
    p.box(10, 8, 8, 2, DARK[1]); p.box(17, 8, 1, 2, BLUE[1]); p.box(11, 10, 1, 1, DARK[2]); p.box(16, 10, 1, 1, DARK[2])
    p.box(11, 13, 9, 2, BLUE[1]); p.box(11, 13, 4, 1, BLUE[0])
    p.poly([(9, 18), (13, 18), (11, 25), (7, 25)], DARK[2]); p.poly([(16, 18), (20, 18), (21, 24), (17, 24)], BLUE[3]); p.box(17, 19, 2, 4, BLUE[2])
    return p.done()


def arc():
    p = Pad()
    p.poly([(7, 18), (12, 18), (10, 26), (5, 26)], DARK[2]); p.box(7, 19, 2, 6, DARK[1])
    p.bar(3, 10, 15, 8, DARK); p.box(6, 12, 8, 4, VIOLET[3]); p.box(7, 13, 6, 2, VIOLET[1]); p.box(7, 13, 3, 1, VIOLET[0])
    for x in (18, 21, 24):
        p.post(x, 9, 2, 10, WARM)
    p.box(20, 13, 6, 2, STEEL[2]); p.box(26, 8, 2, 3, STEEL[1]); p.box(26, 17, 2, 3, STEEL[1])
    p.dots(VIOLET[0], (28, 11), (29, 12), (28, 13), (29, 14), (28, 15), (29, 16)); p.dots(VIOLET[1], (30, 12), (27, 13), (30, 15))
    return p.done()


def coil():
    p = Pad()
    p.poly([(1, 12), (7, 12), (7, 19), (1, 21)], DARK[3]); p.box(2, 13, 4, 2, DARK[1])
    p.poly([(9, 19), (13, 19), (11, 26), (7, 26)], DARK[2])
    p.bar(6, 9, 10, 10, STEEL); p.bar(16, 9, 15, 3, STEEL); p.bar(16, 16, 15, 3, STEEL); p.box(16, 12, 15, 4, GREEN[3])
    p.box(16, 13, 14, 2, GREEN[1]); p.box(16, 13, 9, 1, GREEN[0])
    for x in (18, 22, 26):
        p.box(x, 8, 2, 12, WARM[2]); p.box(x, 8, 1, 12, WARM[1])
    p.box(8, 12, 5, 4, DARK[3]); p.box(9, 13, 3, 2, GREEN[1])
    return p.done()


# -- hand weapons
def wrench():
    p = Pad()
    p.poly([(6, 24), (18, 12), (21, 15), (9, 27)], STEEL[2]); p.d.line([(7, 24), (18, 13)], fill=STEEL[0]); p.d.line([(8, 25), (19, 14)], fill=STEEL[1])
    p.poly([(16, 9), (19, 5), (22, 5), (20, 9), (23, 12), (27, 10), (27, 13), (23, 17), (18, 16)], STEEL[1]); p.poly([(17, 9), (19, 6), (20, 6), (19, 10), (22, 13)], STEEL[0])
    p.box(8, 21, 3, 3, WARM[1]); p.dots(BLUE[0], (24, 8), (25, 6), (23, 9), (26, 7)); p.dots(BLUE[1], (24, 6), (25, 8))
    return p.done()


def baton():
    p = Pad()
    p.poly([(5, 25), (12, 18), (15, 21), (8, 28)], DARK[2]); p.d.line([(6, 25), (12, 19)], fill=DARK[0])
    p.poly([(12, 18), (24, 6), (27, 9), (15, 21)], STEEL[2]); p.d.line([(13, 18), (24, 7)], fill=STEEL[0])
    p.d.line([(18, 14), (20, 16)], fill=BLUE[1]); p.d.line([(21, 11), (23, 13)], fill=BLUE[1]); p.poly([(24, 6), (26, 4), (29, 7), (27, 9)], BLUE[1]); p.dots(BLUE[0], (26, 5), (27, 6), (28, 3), (30, 5), (24, 3))
    return p.done()


def plasma():
    p = Pad()
    p.poly([(4, 25), (9, 20), (12, 23), (7, 28)], DARK[2]); p.d.line([(5, 25), (9, 21)], fill=DARK[0]); p.box(9, 20, 3, 3, GOLD[1])
    p.poly([(11, 18), (25, 4), (28, 3), (28, 6), (14, 21)], RED[1]); p.d.line([(12, 19), (27, 4)], fill='#ffffff'); p.d.line([(13, 19), (27, 5)], fill=RED[0])
    return p.done(shadow=False, glow=RED[1])


# -- suits on the floor
def _suit(r, trim, collar, heavy=0):
    p = Pad()
    p.poly([(10, 6), (21, 6), (27, 10), (28, 19), (24, 20), (22, 14), (22, 28), (17, 28), (16, 22), (15, 22), (14, 28), (9, 28), (9, 14), (7, 20), (3, 19), (4, 10)], r[1])
    p.poly([(16, 7), (21, 6), (27, 10), (28, 19), (24, 20), (22, 14), (22, 28), (19, 28), (18, 16)], r[2])
    p.d.line([(10, 7), (5, 11), (4, 18)], fill=r[0]); p.d.line([(10, 14), (10, 27)], fill=r[0])
    p.box(12, 5, 8, 3, collar); p.box(9, 19, 14, 2, trim); p.box(15, 8, 2, 11, trim if not heavy else r[3])
    if heavy:
        p.bar(4, 9, 6, 4, r); p.bar(22, 9, 6, 4, r); p.bar(10, 9, 5, 7, r); p.bar(17, 9, 5, 7, r); p.bar(9, 23, 5, 3, r); p.bar(18, 23, 5, 3, r)
    return p


def jumpsuit():
    p = _suit(['#f0a860', '#d9772e', '#a9551f', '#6d3414'], '#3b4250', '#474f5c'); p.box(18, 10, 3, 2, WHITE[1])
    return p.done()


def pressure():
    p = _suit(WHITE, BLUE[2], STEEL[2]); p.box(11, 11, 4, 4, DARK[2]); p.dots(GREEN[1], (12, 12)); p.dots(RED[1], (13, 13)); p.box(4, 17, 4, 2, BLUE[2]); p.box(24, 17, 4, 2, BLUE[2])
    return p.done()


def ceramic():
    return _suit(['#f4ead0', '#d5c39a', '#a08c66', '#5f5140'], '#474f5c', DARK[2], 1).done()


def worn_jumpsuit():
    p = Pad(); p.box(13, 12, 7, 9, '#d9772e'); p.box(13, 12, 1, 9, '#f0a860'); p.box(18, 12, 2, 9, '#a9551f'); p.box(11, 12, 2, 6, '#d9772e'); p.box(20, 12, 2, 6, '#a9551f'); p.box(13, 19, 7, 1, '#3b4250')
    return p.done(shadow=False)


def worn_pressure():
    p = Pad(); p.box(12, 11, 9, 10, WHITE[1]); p.box(12, 11, 1, 10, WHITE[0]); p.box(18, 11, 3, 10, WHITE[2]); p.box(10, 12, 2, 6, WHITE[1]); p.box(21, 12, 2, 6, WHITE[2]); p.box(12, 19, 9, 1, BLUE[2]); p.box(14, 13, 4, 3, DARK[2]); p.dots(GREEN[1], (15, 14)); p.dots(RED[1], (16, 14))
    return p.done(shadow=False)


def _held(r, long, lit):
    p = Pad(); p.box(20, 16, 4 + long, 2, r[1]); p.box(20, 16, 4 + long, 1, r[0]); p.box(20, 18, 2, 3, DARK[2]); p.box(22, 17, 2, 1, lit)
    return p.done(shadow=False)


def held_pistol(): return _held(STEEL, 1, WARM[1])
def held_carbine(): return _held(STEEL, 5, BLUE[1])
def held_arc(): return _held(WARM, 4, VIOLET[1])
def held_coil(): return _held(STEEL, 6, GREEN[1])


# -- gadgets
def stim():
    p = Pad()
    p.poly([(7, 22), (18, 11), (23, 16), (12, 27)], WHITE[2]); p.poly([(8, 22), (18, 12), (20, 14), (10, 24)], RED[1]); p.d.line([(9, 21), (18, 12)], fill=RED[0])
    p.poly([(5, 25), (8, 22), (12, 26), (9, 29)], STEEL[2]); p.poly([(19, 10), (21, 8), (26, 13), (24, 15)], STEEL[1]); p.d.line([(24, 10), (29, 5)], fill=STEEL[0]); p.box(3, 27, 4, 3, STEEL[1])
    return p.done()


def translocator():
    p = Pad(); p.bar(8, 20, 16, 6, DARK); p.box(12, 22, 8, 1, BLUE[1])
    p.d.ellipse([7, 4, 24, 21], outline=STEEL[1], width=3); p.d.arc([7, 4, 24, 21], 180, 300, fill=STEEL[0], width=2)
    p.d.ellipse([11, 8, 20, 17], fill=BLUE[2]); p.d.ellipse([12, 9, 18, 15], fill=BLUE[1]); p.d.ellipse([13, 10, 15, 12], fill='#ffffff')
    return p.done()


def stasis():
    p = Pad(); p.post(11, 8, 10, 17, BLUE); p.bar(9, 5, 14, 4, STEEL); p.bar(9, 24, 14, 4, STEEL)
    p.d.line([(16, 11), (16, 21)], fill='#ffffff'); p.d.line([(13, 13), (19, 19)], fill=BLUE[0]); p.d.line([(19, 13), (13, 19)], fill=BLUE[0])
    return p.done()


def frag():
    p = Pad(); p.d.ellipse([7, 10, 24, 28], fill=GREEN[3]); p.d.ellipse([8, 11, 21, 25], fill='#4f7a44'); p.d.ellipse([10, 13, 15, 18], fill='#86ad6c')
    for y in (16, 21):
        p.d.line([(8, y), (23, y)], fill='#274a2c')
    for x in (12, 19):
        p.d.line([(x, 11), (x, 27)], fill='#274a2c')
    p.bar(12, 6, 8, 5, STEEL); p.poly([(19, 6), (25, 9), (26, 16), (24, 16), (22, 10), (19, 9)], STEEL[1]); p.d.ellipse([5, 4, 11, 10], outline=GOLD[1], width=1); p.box(14, 17, 4, 3, RED[1])
    return p.done()


def cloak():
    p = Pad(); p.bar(6, 9, 20, 16, DARK); p.box(9, 12, 14, 9, VIOLET[3]); p.d.ellipse([10, 12, 21, 20], fill=VIOLET[2]); p.d.ellipse([13, 13, 18, 19], fill=INK); p.dots(VIOLET[0], (14, 14), (15, 14))
    p.d.line([(9, 21), (22, 12)], fill=RED[1], width=1); p.box(9, 6, 3, 3, STEEL[1]); p.box(20, 6, 3, 3, STEEL[1]); p.box(9, 23, 3, 1, GREEN[1])
    return p.done()


def scanner():
    p = Pad(); p.bar(6, 6, 20, 17, DARK); p.box(8, 8, 16, 12, '#0c2a1c'); p.poly([(12, 23), (20, 23), (19, 29), (13, 29)], DARK[2])
    p.d.ellipse([9, 9, 21, 20], outline=GREEN[2]); p.d.ellipse([13, 12, 18, 17], outline=GREEN[2]); p.d.line([(15, 14), (21, 9)], fill=GREEN[0]); p.dots(GREEN[1], (12, 12), (18, 17), (11, 17)); p.dots(RED[1], (19, 11), (20, 11)); p.box(22, 3, 2, 3, STEEL[1])
    return p.done()


def ration():
    p = Pad(); p.poly([(6, 8), (26, 8), (27, 26), (5, 26)], STEEL[1]); p.poly([(18, 8), (26, 8), (27, 26), (20, 26)], STEEL[2]); p.box(6, 7, 20, 2, STEEL[0]); p.box(5, 25, 22, 2, STEEL[3])
    p.box(8, 12, 16, 10, WARM[2]); p.box(8, 12, 16, 1, WARM[1]); p.d.ellipse([11, 14, 18, 20], fill=RED[1]); p.d.ellipse([12, 14, 15, 17], fill=RED[0]); p.box(18, 16, 4, 2, WHITE[0]); p.box(21, 15, 1, 4, WHITE[0])
    return p.done()


def chrono():
    p = Pad(); p.d.ellipse([5, 5, 26, 26], fill=GOLD[2]); p.d.ellipse([5, 5, 24, 24], fill=GOLD[1]); p.d.ellipse([8, 8, 23, 23], fill='#0f2b30'); p.d.arc([10, 10, 21, 21], 120, 400, fill='#9fe3d0', width=2)
    p.poly([(9, 13), (14, 13), (11, 17)], '#9fe3d0'); p.d.line([(16, 11), (16, 16), (19, 18)], fill='#ffffff'); p.bar(13, 2, 6, 3, GOLD)
    return p.done()


def cells():
    p = Pad()
    for x, y in ((5, 9), (13, 6), (21, 9)):
        p.post(x, y, 7, 17, DARK); p.box(x + 1, y + 4, 5, 8, BLUE[2]); p.box(x + 1, y + 4, 2, 8, BLUE[0]); p.box(x + 2, y - 2, 3, 2, GOLD[1]); p.box(x, y + 14, 7, 1, GOLD[1])
    return p.done()


# -- crew and machines
def _person(coat, legs, hat):
    p = Pad()
    p.post(12, 22, 4, 7, legs); p.post(17, 22, 4, 7, legs); p.box(11, 28, 5, 2, DARK[3]); p.box(17, 28, 5, 2, DARK[3])
    p.box(11, 12, 11, 11, coat[1]); p.box(11, 12, 2, 11, coat[0]); p.box(18, 12, 4, 11, coat[2])
    p.box(8, 13, 3, 8, coat[1]); p.box(22, 13, 3, 8, coat[2]); p.box(8, 21, 3, 2, SKIN[1]); p.box(22, 21, 3, 2, SKIN[2])
    p.box(13, 4, 7, 8, SKIN[1]); p.box(13, 4, 2, 7, SKIN[0]); p.box(18, 5, 2, 7, SKIN[2]); p.dots(INK_HEX, (15, 8), (18, 8)); p.box(12, 2, 9, 3, hat)
    return p


INK_HEX = '#120e1a'


def guard():
    p = _person(['#5f7698', '#40557a', '#2a3a58', '#1a2438'], DARK, '#2a3a58')
    p.box(12, 2, 9, 6, '#40557a'); p.box(12, 2, 3, 5, '#7e96ba'); p.box(13, 7, 8, 3, GOLD[1]); p.box(13, 7, 3, 1, '#ffffff')
    p.bar(10, 12, 13, 6, ['#8fa6c8', '#5f7698', '#40557a', '#2a3a58']); p.box(18, 14, 3, 2, GOLD[1]); p.box(11, 21, 11, 2, DARK[3])
    p.box(20, 18, 8, 3, STEEL[2]); p.box(20, 18, 8, 1, STEEL[0]); p.box(28, 19, 2, 1, BLUE[1])
    return p.done()


def medic():
    p = _person(WHITE, ['#8fd0c0', '#5aa898', '#3b7c70', '#265048'], '#6d4230')
    p.box(15, 15, 5, 5, WHITE[0]); p.box(17, 15, 1, 5, GREEN[2]); p.box(15, 17, 5, 1, GREEN[2]); p.bar(23, 21, 7, 6, WHITE); p.box(26, 22, 1, 4, GREEN[2]); p.box(24, 24, 5, 1, GREEN[2]); p.box(25, 20, 3, 1, DARK[1])
    return p.done()


def turret():
    p = Pad(); p.d.line([(15, 20), (7, 29)], fill=DARK[1], width=2); p.d.line([(16, 20), (25, 29)], fill=DARK[1], width=2); p.d.line([(16, 20), (16, 30)], fill=DARK[2], width=2)
    p.bar(7, 9, 15, 11, STEEL); p.bar(22, 10, 8, 3, DARK); p.bar(22, 15, 8, 3, DARK); p.box(10, 12, 6, 5, DARK[3]); p.box(11, 13, 4, 3, BLUE[1]); p.dots('#ffffff', (12, 13)); p.box(9, 6, 5, 3, DARK[1]); p.box(17, 11, 3, 1, GOLD[1])
    return p.done()


def drone():
    p = Pad(); p.bar(3, 7, 9, 2, STEEL); p.bar(20, 7, 9, 2, STEEL); p.box(7, 9, 2, 4, DARK[1]); p.box(23, 9, 2, 4, DARK[1])
    p.bar(8, 12, 16, 8, GOLD); p.box(12, 14, 8, 4, DARK[3]); p.box(14, 15, 4, 2, BLUE[1]); p.dots('#ffffff', (14, 15))
    p.d.line([(11, 20), (8, 25), (10, 27)], fill=DARK[0]); p.d.line([(20, 20), (23, 25), (21, 27)], fill=DARK[0]); p.dots(WARM[0], (15, 22), (16, 24)); p.box(15, 20, 2, 3, DARK[1])
    return p.done()


# -- fittings
def _terminal(lit):
    p = Pad(); p.bar(5, 24, 22, 6, DARK); p.post(12, 19, 8, 6, STEEL); p.bar(3, 3, 26, 17, STEEL); p.box(5, 5, 22, 12, '#0b2430' if lit else '#1d1a26')
    if lit:
        for i, w in enumerate((13, 8, 16, 5)):
            p.box(7, 6 + i * 3 - (i > 2), w, 1, '#9fe3d0' if i % 2 == 0 else BLUE[1])
        p.box(22, 14, 3, 2, GOLD[1])
    else:
        p.d.line([(9, 14), (14, 8)], fill='#3d3650'); p.box(23, 14, 2, 2, RED[1])
    p.box(7, 25, 18, 2, DARK[3])
    for x in range(8, 25, 3):
        p.box(x, 25, 2, 1, '#9fe3d0' if lit else DARK[0])
    return p.done()


def terminal(): return _terminal(1)
def terminal_off(): return _terminal(0)


def vault():
    p = Pad(); p.box(0, 0, 32, 32, DARK[2]); p.bar(1, 1, 30, 30, DARK); p.box(3, 3, 26, 26, STEEL[2]); p.box(3, 3, 26, 1, STEEL[0]); p.box(3, 28, 26, 1, STEEL[3])
    for x, y in ((5, 5), (25, 5), (5, 25), (25, 25)):
        p.box(x, y, 2, 2, STEEL[0])
    p.d.ellipse([6, 6, 25, 25], fill=STEEL[3]); p.d.ellipse([7, 7, 24, 24], fill=STEEL[1]); p.d.ellipse([10, 10, 21, 21], fill=DARK[2])
    for a, b in (((15, 4), (16, 27)), ((4, 15), (27, 16))):
        p.d.rectangle([a, b], fill=GOLD[1])
    p.d.ellipse([12, 12, 19, 19], fill=GOLD[2]); p.d.ellipse([13, 13, 18, 18], fill=RED[1]); p.dots(RED[0], (14, 14), (15, 14))
    return p.im


def _tank(r, mark, opened=0):
    p = Pad(); p.d.ellipse([7, 24, 24, 30], fill=r[3]); p.post(7, 9, 18, 18, r); p.d.ellipse([7, 5, 24, 13], fill=r[1]); p.d.ellipse([9, 6, 18, 10], fill=r[0])
    p.box(7, 13, 18, 1, r[3]); p.box(7, 25, 18, 1, r[3]); p.box(14, 3, 4, 4, STEEL[2]); p.box(11, 2, 10, 2, RED[1] if not opened else STEEL[1])
    if mark == 'flame':
        p.poly([(16, 14), (20, 19), (19, 23), (13, 23), (12, 19)], '#ffffff'); p.poly([(16, 18), (18, 21), (16, 23), (14, 21)], r[2])
    if mark == 'cross':
        p.d.line([(12, 16), (19, 23)], fill='#ffffff', width=2); p.d.line([(19, 16), (12, 23)], fill='#ffffff', width=2)
    if mark == 'ring':
        p.d.ellipse([11, 15, 20, 24], outline='#ffffff', width=2)
    return p.done()


def tank_fuel(): return _tank(GOLD, 'flame')
def tank_co2(): return _tank(DARK, 'cross')
def tank_o2(): return _tank(BLUE, 'ring')
def tank_open(): return _tank(STEEL, '', 1)


def leak():
    p = Pad(); p.poly([(3, 20), (9, 12), (15, 15), (21, 9), (29, 16), (26, 24), (17, 27), (8, 26)], DARK[3]); p.poly([(7, 20), (11, 15), (16, 18), (21, 13), (25, 17), (23, 22), (15, 24), (10, 23)], '#2c5a1c')
    p.poly([(10, 20), (12, 17), (16, 20), (21, 16), (22, 19), (16, 22)], '#9dff5a'); p.d.line([(12, 19), (16, 21), (20, 18)], fill='#eeffd8')
    p.box(4, 22, 5, 2, STEEL[2]); p.box(23, 22, 6, 2, STEEL[2])
    p.d.ellipse([11, 1, 20, 10], fill=GOLD[1]); p.d.pieslice([12, 2, 19, 9], 240, 300, fill=INK); p.d.pieslice([12, 2, 19, 9], 0, 60, fill=INK); p.d.pieslice([12, 2, 19, 9], 120, 180, fill=INK); p.dots('#120e1a', (15, 5), (16, 5), (15, 6), (16, 6))
    return p.done(shadow=False, glow='#9dff5a')


def seep():
    p = Pad(); p.d.line([(4, 22), (10, 19), (14, 23), (20, 18), (28, 21)], fill='#120e1a', width=3); p.d.line([(14, 23), (17, 28)], fill='#120e1a', width=2); p.d.line([(10, 19), (8, 14)], fill='#120e1a', width=2)
    for x, y in ((9, 13), (16, 14), (22, 11)):
        p.d.arc([x - 2, y - 6, x + 2, y], 90, 270, fill=WHITE[1]); p.d.arc([x - 2, y - 1, x + 2, y + 5], 270, 90, fill=WHITE[2])
    return p.im


def purge():
    p = Pad(); p.post(9, 9, 14, 19, GOLD); p.bar(11, 4, 10, 5, WHITE); p.box(9, 14, 14, 9, WHITE[0]); p.box(9, 14, 14, 1, WHITE[2])
    p.d.ellipse([12, 14, 19, 22], fill=GOLD[1]); p.d.pieslice([12, 14, 19, 22], 240, 300, fill=INK); p.d.pieslice([12, 14, 19, 22], 0, 60, fill=INK); p.d.pieslice([12, 14, 19, 22], 120, 180, fill=INK)
    return p.done()


def serum():
    p = Pad(); p.poly([(13, 9), (18, 9), (18, 14), (25, 25), (22, 28), (9, 28), (6, 25), (13, 14)], WHITE[2]); p.poly([(11, 19), (20, 19), (24, 25), (22, 27), (9, 27), (7, 25)], VIOLET[1]); p.poly([(11, 20), (15, 20), (12, 26), (9, 26)], VIOLET[0])
    p.box(12, 5, 8, 4, WARM[2]); p.box(12, 5, 8, 1, WARM[1]); p.dots('#ffffff', (17, 22), (19, 25), (15, 24)); p.d.line([(13, 10), (13, 14)], fill='#ffffff')
    return p.done(glow=VIOLET[1])


def lure():
    p = Pad(); p.d.ellipse([7, 9, 24, 26], fill=DARK[3]); p.d.ellipse([8, 10, 23, 25], fill=GOLD[1]); p.d.ellipse([8, 10, 18, 20], fill=GOLD[0]); p.d.ellipse([11, 13, 20, 22], fill=DARK[2])
    for y in (15, 17, 19):
        p.box(13, y, 6, 1, STEEL[1])
    p.box(14, 5, 4, 5, STEEL[1]); p.box(13, 4, 6, 2, RED[1])
    p.d.arc([1, 11, 9, 23], 110, 250, fill=GOLD[0]); p.d.arc([22, 11, 30, 23], 290, 70, fill=GOLD[0])
    return p.done()


# -- money, the unit that takes it, and the rounds it sells
def coins():
    p = Pad()
    for x, y in ((6, 19), (15, 21), (10, 13), (19, 14)):
        p.d.ellipse([x, y + 2, x + 9, y + 7], fill=GOLD[3]); p.d.ellipse([x, y, x + 9, y + 5], fill=GOLD[1]); p.d.ellipse([x + 2, y + 1, x + 7, y + 4], fill=GOLD[2]); p.box(x + 2, y + 1, 3, 1, GOLD[0])
    return p.done()


def kiosk():
    p = Pad(); p.post(5, 2, 22, 28, STEEL); p.bar(5, 2, 22, 3, GOLD); p.box(7, 6, 13, 15, '#0b2430')
    for i, c in enumerate((BLUE[1], GOLD[1], RED[1], GREEN[1])):
        p.box(8, 7 + i * 4 - (i > 2), 11, 1, STEEL[3]); p.box(9 + (i * 3) % 7, 8 + i * 3, 3, 2, c)
    p.box(22, 7, 3, 5, '#0b2430'); p.box(22, 8, 3, 1, GOLD[1]); p.box(22, 14, 3, 2, GREEN[1]); p.box(22, 18, 3, 2, RED[1])
    p.bar(8, 23, 16, 5, DARK); p.box(10, 25, 12, 1, INK)
    return p.done(glow=GOLD[1])


def _rounds(r, tip):
    p = Pad()
    for x, y in ((5, 9), (13, 6), (21, 9)):
        p.post(x, y, 7, 17, DARK); p.box(x + 1, y + 4, 5, 8, r[2]); p.box(x + 1, y + 4, 2, 8, r[0]); p.box(x + 2, y - 2, 3, 2, tip); p.box(x, y + 14, 7, 1, tip)
    return p


def hot():
    p = _rounds(WARM, RED[1])
    for x in (8, 16, 24):
        p.poly([(x - 2, 6), (x, 1), (x + 2, 6)], WARM[0])
    return p.done(glow=WARM[1])


def pierce():
    p = _rounds(WHITE, STEEL[0])
    for x, y in ((8, 7), (16, 4), (24, 7)):
        p.poly([(x - 2, y), (x, y - 6), (x + 2, y)], STEEL[1])
    return p.done()


def shock():
    p = _rounds(VIOLET, VIOLET[0])
    for x, y in ((6, 14), (14, 11), (22, 14)):
        p.d.line([(x + 4, y), (x + 1, y + 4), (x + 4, y + 4), (x + 1, y + 8)], fill='#ffffff')
    return p.done(glow=VIOLET[1])


def sprites():
    skip = {'sprites'}
    return {'own/' + n: f() for n, f in globals().items() if callable(f) and not n.startswith('_') and n not in skip and getattr(f, '__module__', '') == __name__ and not isinstance(f, type)}


if __name__ == '__main__':
    import sys
    all_ = sprites()
    sheet = Image.new('RGBA', (10 * 100, -(-len(all_) // 10) * 112), (40, 34, 56, 255))
    for i, (n, im) in enumerate(all_.items()):
        big = im.resize((96, 96), 0)
        sheet.alpha_composite(big, (i % 10 * 100, i // 10 * 112))
        ImageDraw.Draw(sheet).text((i % 10 * 100 + 2, i // 10 * 112 + 98), n[4:], fill='white')
    sheet.save(sys.argv[1])
