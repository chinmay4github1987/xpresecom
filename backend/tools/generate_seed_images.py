"""Draws product illustrations for the sample catalog (one image per colour) as transparent WebPs.

These stand in for photography on the seeded products, which no vendor owns. They are original
drawings, not photos of any brand's product. The transparent background lets one image serve the
product cards, the 3D store's mannequins and the camera try-on overlay. Run from the repo root:

    python backend/tools/generate_seed_images.py

Output: backend/apps/commerce-core/src/main/resources/seed/product-images/<productId>/NN.webp plus
manifest.txt, which migration V10 reads. Pass --out DIR and --only KIND:#hex,#hex to draw elsewhere.

Apparel is drawn with the shoulders at y=90 and x=146..254 of a 400x500 frame (18% and 27% of the image),
the anchor the camera try-on uses. Footwear is drawn as a side-view pair centred in the frame.
"""
import argparse
import math
import os
from PIL import Image, ImageDraw, ImageFilter

W, H = 400, 500          # design space
S = 4                    # supersampling for smooth edges
OUT_W, OUT_H = 800, 1000


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def shade(c, f):
    """f < 1 darkens towards black, f > 1 lightens towards white."""
    return mix(c, (0, 0, 0), 1 - f) if f < 1 else mix(c, (255, 255, 255), f - 1)


def sc(points):
    return [(x * S, y * S) for x, y in points]


def bez(p0, c, p1, n=12):
    """Quadratic Bezier from p0 to p1 through control c, as points (p0 excluded)."""
    out = []
    for i in range(1, n + 1):
        t = i / n
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t ** 2 * p1[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t ** 2 * p1[1]
        out.append((x, y))
    return out


def path(start, *segments):
    """segments: ("L", point) or ("Q", control, point)."""
    pts = [start]
    for seg in segments:
        if seg[0] == "L":
            pts.append(seg[1])
        else:
            pts.extend(bez(pts[-1], seg[1], seg[2]))
    return pts


class Canvas:
    def __init__(self):
        self.size = (W * S, H * S)
        self.img = Image.new("RGBA", self.size, (0, 0, 0, 0))

    def mask(self, *polys):
        m = Image.new("L", self.size, 0)
        d = ImageDraw.Draw(m)
        for p in polys:
            d.polygon(sc(p), fill=255)
        return m

    def drop_shadow(self, mask, dx=4, dy=8, blur=10, alpha=0.2):
        sh = Image.new("L", self.size, 0)
        sh.paste(mask, (dx * S, dy * S))
        sh = sh.filter(ImageFilter.GaussianBlur(blur * S))
        sh = sh.point(lambda v: int(v * alpha))
        layer = Image.new("RGBA", self.size, (60, 45, 35, 0))
        layer.putalpha(sh)
        self.img = Image.alpha_composite(self.img, layer)

    def fill(self, mask, colour):
        layer = Image.new("RGBA", self.size, colour + (255,))
        layer.putalpha(mask)
        self.img = Image.alpha_composite(self.img, layer)

    def overlay(self, mask, draw_fn, blur=0):
        """Draws with draw_fn(ImageDraw) on a transparent layer, clipped to mask."""
        layer = Image.new("RGBA", self.size, (0, 0, 0, 0))
        draw_fn(ImageDraw.Draw(layer))
        if blur:
            layer = layer.filter(ImageFilter.GaussianBlur(blur * S))
        a = layer.getchannel("A")
        clipped = Image.composite(a, Image.new("L", self.size, 0), mask)
        layer.putalpha(clipped)
        self.img = Image.alpha_composite(self.img, layer)

    def save(self, path_):
        out = self.img.resize((OUT_W, OUT_H), Image.LANCZOS)
        out.save(path_, "WEBP", quality=86, method=6)


def folds(d, colour, lines, alpha=60, width=10):
    """Soft fold lines; each line is a list of design-space points."""
    for pts in lines:
        d.line(sc(pts), fill=colour + (alpha,), width=width * S, joint="curve")


# ---------------------------------------------------------------------------------- garments


def wrap_midi(c, colour):
    base = rgb(colour)
    bodice = path((178, 84), ("L", (200, 162)), ("L", (222, 84)), ("Q", (238, 86), (250, 92)),
                  ("Q", (247, 120), (246, 136)), ("Q", (238, 170), (236, 204)), ("L", (164, 204)),
                  ("Q", (162, 170), (154, 136)), ("Q", (153, 120), (150, 92)), ("Q", (162, 86), (178, 84)))
    sleeve_l = path((150, 92), ("Q", (124, 104), (112, 132)), ("Q", (130, 146), (156, 134)), ("L", (150, 92)))
    sleeve_r = [(400 - x, y) for x, y in sleeve_l]
    skirt = path((164, 202), ("L", (236, 202)), ("Q", (262, 320), (286, 430)),
                 ("Q", (200, 446), (114, 430)), ("Q", (138, 320), (164, 202)))
    m = c.mask(bodice, sleeve_l, sleeve_r, skirt)
    c.drop_shadow(m)
    c.fill(m, base)
    dark, light = shade(base, 0.72), shade(base, 1.18)

    def shading(d):
        d.polygon(sc(sleeve_l), fill=dark + (40,))
        d.polygon(sc(sleeve_r), fill=dark + (55,))
        # wrap overlap: the front panel's edge casts a shadow on the panel beneath
        d.polygon(sc([(228, 204), (238, 204), (176, 440), (160, 438)]), fill=dark + (120,))
        d.polygon(sc([(114, 430), (150, 260), (164, 202), (174, 204), (150, 440)]), fill=dark + (55,))
        d.polygon(sc([(240, 230), (286, 430), (262, 436)]), fill=dark + (40,))
        d.polygon(sc([(196, 230), (214, 230), (232, 438), (206, 440)]), fill=light + (60,))
        d.polygon(sc([(200, 162), (178, 84), (186, 86), (204, 150)]), fill=dark + (70,))
    c.overlay(m, shading, blur=5)
    c.overlay(m, lambda d: folds(d, dark, [[(186, 250), (176, 340), (168, 430)], [(252, 280), (262, 360), (270, 432)]], 50, 6), blur=4)
    band = c.mask([(164, 197), (236, 197), (236, 212), (164, 212)])
    c.fill(band, shade(base, 0.86))
    # tie: a knot and two tails at the left waist
    tie = c.mask(path((166, 200), ("Q", (150, 196), (146, 208)), ("Q", (156, 214), (168, 212))),
                 [(160, 210), (166, 212), (156, 292), (148, 290)], [(166, 210), (172, 212), (172, 298), (164, 298)])
    c.fill(tie, shade(base, 0.9))
    c.overlay(tie, lambda d: d.line(sc([(160, 212), (152, 290)]), fill=dark + (90,), width=2 * S), blur=1)


def pleated_midi(c, colour):
    base = rgb(colour)
    bodice = path((182, 80), ("Q", (200, 100), (218, 80)), ("L", (244, 88)), ("Q", (258, 100), (262, 118)),
                  ("L", (244, 126)), ("Q", (238, 170), (234, 204)), ("L", (166, 204)), ("Q", (162, 170), (156, 126)),
                  ("L", (138, 118)), ("Q", (142, 100), (156, 88)), ("L", (182, 80)))
    skirt_pts = [(166, 202), (234, 202), (292, 440), (108, 440)]
    m = c.mask(bodice, skirt_pts)
    c.drop_shadow(m)
    c.fill(m, base)
    dark, light = shade(base, 0.6), shade(base, 1.35)

    def pleats(d):
        n = 14
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            top0, top1 = 166 + 68 * t0, 166 + 68 * t1
            bot0, bot1 = 108 + 184 * t0, 108 + 184 * t1
            colour_ = dark + (90,) if i % 2 else light + (45,)
            d.polygon(sc([(top0, 204), (top1, 204), (bot1, 440), (bot0, 440)]), fill=colour_)
        d.polygon(sc([(108, 440), (166, 204), (180, 204), (140, 440)]), fill=dark + (60,))
        d.polygon(sc([(244, 126), (262, 118), (258, 100), (244, 88)]), fill=dark + (50,))
        d.polygon(sc([(156, 126), (138, 118), (142, 100), (156, 88)]), fill=dark + (35,))
        d.line(sc(path((182, 80), ("Q", (200, 100), (218, 80)))), fill=dark + (120,), width=3 * S)
    c.overlay(m, pleats, blur=2)
    c.fill(c.mask([(166, 198), (234, 198), (234, 210), (166, 210)]), shade(base, 0.8))


def rosette(d, x, y, r, colour):
    for a in range(0, 360, 60):
        px, py = x + r * math.cos(math.radians(a)), y + r * math.sin(math.radians(a))
        d.ellipse(sc([(px - r * 0.55, py - r * 0.55), (px + r * 0.55, py + r * 0.55)]), fill=colour)
    d.ellipse(sc([(x - r * 0.4, y - r * 0.4), (x + r * 0.4, y + r * 0.4)]), fill=colour)


def kurta(c, colour, *, sleeve_len, motif, trouser, neck="mandarin", buttis=False, plain=False):
    base = rgb(colour)
    trousers = [(160, 372), (240, 372), (244, 472), (206, 472), (200, 400), (194, 472), (156, 472)]
    tm = c.mask(trousers)
    c.drop_shadow(tm)
    c.fill(tm, rgb(trouser))
    c.overlay(tm, lambda d: d.polygon(sc([(194, 400), (206, 400), (200, 472)]), fill=shade(rgb(trouser), 0.7) + (120,)), blur=2)

    sx, sy = 104 if sleeve_len == "full" else 112, 270 if sleeve_len == "full" else 222
    body = path((176, 82), ("Q", (200, 96), (224, 82)), ("L", (254, 94)), ("L", (400 - sx, sy)), ("L", (400 - sx - 26, sy + 6)),
                ("L", (250, 150)), ("L", (262, 400)), ("L", (138, 400)), ("L", (150, 150)), ("L", (sx + 26, sy + 6)),
                ("L", (sx, sy)), ("L", (146, 94)), ("L", (176, 82)))
    m = c.mask(body)
    c.drop_shadow(m)
    c.fill(m, base)
    dark = shade(base, 0.7)
    accent = rgb(motif)

    def pattern(d):
        if plain:
            for x in range(132, 270, 7):  # self-weave texture
                d.line(sc([(x, 100), (x - 2, 398)]), fill=shade(base, 0.9) + (40,), width=1 * S)
        elif buttis:
            for row, y in enumerate(range(118, 392, 22)):
                for x in range(130 + (row % 2) * 11, 272, 22):
                    d.ellipse(sc([(x - 2.4, y - 2.4), (x + 2.4, y + 2.4)]), fill=accent + (235,))
                    d.ellipse(sc([(x - 0.9, y - 1.6), (x + 0.3, y - 0.4)]), fill=(255, 245, 205, 220))
        else:
            for row, y in enumerate(range(122, 372, 30)):
                for x in range(126 + (row % 2) * 15, 276, 30):
                    rosette(d, x, y, 5.5, accent + (215,))
        # hem and cuff borders
        d.polygon(sc([(137, 380), (263, 380), (262, 400), (138, 400)]), fill=accent + (235,))
        cuff = [(sx, sy), (sx + 26, sy + 6), (sx + 28, sy - 6), (sx + 3, sy - 12)]
        d.polygon(sc(cuff), fill=accent + (235,))
        d.polygon(sc([(400 - x, y) for x, y in cuff]), fill=accent + (235,))
    c.overlay(m, pattern)

    def shading(d):
        d.polygon(sc([(146, 94), (sx, sy), (sx + 26, sy + 6), (150, 150)]), fill=dark + (60,))
        d.polygon(sc([(254, 94), (400 - sx, sy), (400 - sx - 26, sy + 6), (250, 150)]), fill=dark + (80,))
        d.polygon(sc([(138, 400), (150, 150), (162, 150), (156, 400)]), fill=dark + (55,))
        d.polygon(sc([(262, 400), (250, 150), (240, 150), (246, 400)]), fill=dark + (70,))
        d.polygon(sc([(196, 120), (208, 120), (212, 396), (196, 396)]), fill=(255, 255, 255, 28))
    c.overlay(m, shading, blur=5)
    # side slits show the trousers beneath
    for x0 in (138, 262):
        sign = 1 if x0 == 138 else -1
        c.fill(c.mask([(x0, 400), (x0 + sign * 3, 346), (x0 + sign * 6, 400)]), rgb(trouser))
    if neck == "mandarin":
        c.fill(c.mask([(184, 78), (216, 78), (218, 92), (182, 92)]), shade(base, 0.85))
        c.overlay(m, lambda d: d.line(sc([(200, 92), (200, 172)]), fill=dark + (150,), width=2 * S))
        for y in (108, 128, 148, 166):
            c.fill(c.mask([(197, y - 3), (203, y - 3), (203, y + 3), (197, y + 3)]), accent)
    else:
        c.fill(c.mask(path((182, 84), ("Q", (200, 104), (218, 84)), ("L", (214, 82)), ("Q", (200, 98), (186, 82)))), shade(base, 0.8))
        c.overlay(m, lambda d: d.polygon(sc([(198, 100), (202, 100), (201, 132), (199, 132)]), fill=dark + (170,)))


def slip_dress(c, colour):
    base = rgb(colour)
    straps = [[(176, 60), (179, 60), (172, 126), (168, 126)], [(221, 60), (224, 60), (232, 126), (228, 126)]]
    body = path((166, 126), ("Q", (200, 150), (234, 126)), ("Q", (238, 170), (230, 214)), ("Q", (256, 330), (280, 446)),
                ("Q", (196, 434), (120, 452)), ("Q", (146, 330), (170, 214)), ("Q", (162, 170), (166, 126)))
    m = c.mask(body, *straps)
    c.drop_shadow(m)
    c.fill(m, base)
    dark, light = shade(base, 0.62), shade(base, 1.45)

    def sheen(d):
        d.polygon(sc([(180, 150), (196, 150), (176, 446), (150, 448)]), fill=light + (110,))
        d.polygon(sc([(214, 220), (224, 220), (236, 440), (222, 440)]), fill=light + (80,))
        d.polygon(sc([(120, 452), (170, 214), (176, 214), (138, 450)]), fill=dark + (90,))
        d.polygon(sc([(230, 214), (280, 446), (258, 444), (226, 240)]), fill=dark + (110,))
        d.polygon(sc([(200, 230), (208, 230), (206, 440), (194, 440)]), fill=dark + (55,))
        d.line(sc(path((168, 128), ("Q", (200, 152), (232, 128)))), fill=dark + (120,), width=3 * S)
        d.line(sc(path((176, 136), ("Q", (200, 170), (224, 136)))), fill=dark + (70,), width=3 * S)
    c.overlay(m, sheen, blur=6)


def trousers(c, colour, top=236, hem=470, wide=False):
    base = rgb(colour)
    flare = 10 if wide else 0
    legs = [(156, top), (244, top), (250 + flare, hem), (204, hem), (200, top + 70), (196, hem), (150 - flare, hem)]
    m = c.mask(legs)
    c.drop_shadow(m)
    c.fill(m, base)
    dark = shade(base, 0.72)
    c.overlay(m, lambda d: (d.polygon(sc([(196, top + 70), (204, top + 70), (202, hem), (198, hem)]), fill=dark + (150,)),
                            d.line(sc([(176, top + 20), (174, hem)]), fill=dark + (60,), width=3 * S),
                            d.line(sc([(224, top + 20), (226, hem)]), fill=dark + (60,), width=3 * S)), blur=2)
    return m


def shirt_chinos(c, colour, chinos="#B9A27A"):
    trousers(c, chinos)
    base = rgb(colour)
    body = path((180, 84), ("L", (220, 84)), ("L", (254, 94)), ("Q", (272, 110), (282, 170)), ("L", (292, 248)), ("L", (268, 254)),
                ("L", (250, 150)), ("L", (244, 240)), ("L", (156, 240)), ("L", (150, 150)), ("L", (132, 254)), ("L", (108, 248)),
                ("L", (118, 170)), ("Q", (128, 110), (146, 94)), ("L", (180, 84)))
    m = c.mask(body)
    c.drop_shadow(m)
    c.fill(m, base)
    dark = shade(base, 0.74)

    def detail(d):
        d.polygon(sc([(146, 94), (118, 170), (108, 248), (132, 254), (150, 150)]), fill=dark + (55,))
        d.polygon(sc([(254, 94), (282, 170), (292, 248), (268, 254), (250, 150)]), fill=dark + (75,))
        d.line(sc([(200, 98), (200, 240)]), fill=dark + (140,), width=2 * S)
        for y in range(112, 236, 22):
            d.ellipse(sc([(197, y - 2.5), (203, y + 2.5)]), fill=shade(base, 1.25) + (255,))
        d.polygon(sc([(110, 236), (134, 242), (132, 254), (108, 248)]), fill=dark + (90,))  # rolled cuffs
        d.polygon(sc([(290, 236), (266, 242), (268, 254), (292, 248)]), fill=dark + (110,))
        d.polygon(sc([(212, 128), (236, 128), (236, 150), (212, 150)]), outline=dark + (120,), width=2 * S)  # pocket
        d.line(sc([(156, 232), (244, 232)]), fill=dark + (90,), width=4 * S)  # tuck
    c.overlay(m, detail, blur=1)
    collar = c.mask([(180, 82), (200, 104), (186, 110), (170, 92)], [(220, 82), (200, 104), (214, 110), (230, 92)])
    c.fill(collar, shade(base, 1.08))
    c.overlay(collar, lambda d: d.line(sc([(200, 104), (186, 110)]), fill=dark + (150,), width=2 * S))
    c.fill(c.mask([(156, 238), (244, 238), (244, 248), (156, 248)]), rgb("#3A2A20"))  # belt
    c.fill(c.mask([(194, 237), (206, 237), (206, 249), (194, 249)]), rgb("#C9A548"))


def blazer(c, colour, trouser):
    trousers(c, trouser, top=250)
    base = rgb(colour)
    tee = c.mask([(180, 86), (220, 86), (224, 250), (176, 250)])
    c.fill(tee, rgb("#F4F2EC"))
    body = path((182, 84), ("L", (140, 96)), ("Q", (126, 140), (120, 200)), ("L", (112, 300)), ("L", (136, 304)), ("L", (148, 180)),
                ("L", (152, 300)), ("Q", (176, 312), (198, 300)), ("L", (190, 214)), ("L", (182, 84)))
    right = [(400 - x, y) for x, y in body]
    m = c.mask(body, right)
    c.drop_shadow(m)
    c.fill(m, base)
    dark = shade(base, 0.7)

    def detail(d):
        d.polygon(sc([(182, 84), (190, 214), (174, 150), (168, 112), (176, 104)]), fill=shade(base, 1.12) + (200,))  # lapel
        d.polygon(sc([(218, 84), (210, 214), (226, 150), (232, 112), (224, 104)]), fill=shade(base, 0.92) + (220,))
        d.polygon(sc([(140, 96), (120, 200), (112, 300), (136, 304), (148, 180)]), fill=dark + (70,))
        d.polygon(sc([(260, 96), (280, 200), (288, 300), (264, 304), (252, 180)]), fill=dark + (90,))
        d.rectangle(sc([(160, 248), (184, 254)]), fill=dark + (140,))
        d.rectangle(sc([(216, 248), (240, 254)]), fill=dark + (140,))
        d.ellipse(sc([(193, 228), (199, 234)]), fill=(40, 30, 25, 230))
        d.ellipse(sc([(193, 256), (199, 262)]), fill=(40, 30, 25, 230))
    c.overlay(m, detail, blur=1)


def sweater(c, colour, trouser="#3B4A66"):
    trousers(c, trouser, top=262)
    base = rgb(colour)
    body = path((176, 84), ("Q", (200, 98), (224, 84)), ("L", (256, 96)), ("Q", (276, 140), (284, 200)), ("L", (292, 290)), ("L", (266, 294)),
                ("L", (252, 160)), ("L", (250, 272)), ("L", (150, 272)), ("L", (148, 160)), ("L", (134, 294)), ("L", (108, 290)),
                ("L", (116, 200)), ("Q", (124, 140), (144, 96)), ("L", (176, 84)))
    m = c.mask(body)
    c.drop_shadow(m)
    c.fill(m, base)
    dark = shade(base, 0.72)

    def knit(d):
        for x in range(150, 252, 6):
            d.line(sc([(x, 100), (x, 270)]), fill=dark + (35,), width=2 * S)
        d.rectangle(sc([(150, 256), (250, 272)]), fill=dark + (90,))
        for x in range(150, 252, 4):
            d.line(sc([(x, 256), (x, 272)]), fill=dark + (80,), width=1 * S)
        d.polygon(sc([(108, 276), (134, 280), (134, 294), (108, 290)]), fill=dark + (110,))
        d.polygon(sc([(292, 276), (266, 280), (266, 294), (292, 290)]), fill=dark + (120,))
        d.polygon(sc([(144, 96), (116, 200), (108, 290), (134, 294), (148, 160)]), fill=dark + (55,))
        d.polygon(sc([(256, 96), (284, 200), (292, 290), (266, 294), (252, 160)]), fill=dark + (75,))
        d.line(sc(path((176, 86), ("Q", (200, 102), (224, 86)))), fill=dark + (170,), width=6 * S)
    c.overlay(m, knit, blur=1)


def frock(c, colour):
    base = rgb(colour)
    bodice = path((180, 86), ("Q", (200, 98), (220, 86)), ("L", (240, 94)), ("L", (238, 190)), ("L", (162, 190)), ("L", (160, 94)), ("L", (180, 86)))
    puff_l = path((160, 94), ("Q", (128, 96), (130, 134)), ("Q", (148, 140), (162, 128)), ("L", (160, 94)))
    puff_r = [(400 - x, y) for x, y in puff_l]
    skirt = path((162, 188), ("L", (238, 188)), ("Q", (290, 280), (302, 372)), ("Q", (200, 392), (98, 372)), ("Q", (110, 280), (162, 188)))
    m = c.mask(bodice, puff_l, puff_r, skirt)
    c.drop_shadow(m)
    c.fill(m, base)
    dark = shade(base, 0.78)

    def flowers(d):
        for row, y in enumerate(range(210, 372, 26)):
            for x in range(104 + (row % 2) * 13, 300, 26):
                rosette(d, x, y, 3.6, (255, 255, 255, 200))
                d.ellipse(sc([(x - 1.4, y - 1.4), (x + 1.4, y + 1.4)]), fill=(232, 190, 70, 255))
        for x in range(170, 236, 12):  # gathers
            d.line(sc([(x, 192), (x + (x - 200) * 1.6, 370)]), fill=dark + (70,), width=3 * S)
        d.polygon(sc(puff_l), fill=dark + (40,))
        d.polygon(sc(puff_r), fill=dark + (60,))
    c.overlay(m, flowers, blur=1)
    c.fill(c.mask([(162, 184), (238, 184), (238, 196), (162, 196)]), shade(base, 0.82))
    c.fill(c.mask(path((176, 86), ("Q", (190, 112), (200, 98)), ("Q", (210, 112), (224, 86)), ("Q", (200, 94), (176, 86)))), rgb("#FBF8F2"))
    c.fill(c.mask(path((200, 186), ("Q", (182, 172), (184, 196)), ("L", (200, 192))), path((200, 186), ("Q", (218, 172), (216, 196)), ("L", (200, 192)))), shade(base, 0.7))


def dungarees(c, colour):
    tee = c.mask(path((176, 86), ("Q", (200, 98), (224, 86)), ("L", (258, 100)), ("L", (272, 150)), ("L", (248, 158)), ("L", (244, 200)),
                      ("L", (156, 200)), ("L", (152, 158)), ("L", (128, 150)), ("L", (142, 100)), ("L", (176, 86))))
    c.drop_shadow(tee)
    c.fill(tee, rgb("#F6F2EA"))
    c.overlay(tee, lambda d: [d.line(sc([(120, y), (280, y)]), fill=(214, 92, 74, 200), width=4 * S) for y in range(104, 200, 14)])
    base = rgb(colour)
    dark = shade(base, 0.7)
    body = [(162, 150), (238, 150), (240, 228), (256, 430), (206, 430), (200, 300), (194, 430), (144, 430), (160, 228)]
    m = c.mask(body, [(162, 90), (172, 90), (176, 152), (164, 152)], [(228, 90), (238, 90), (236, 152), (224, 152)])
    c.drop_shadow(m)
    c.fill(m, base)

    def detail(d):
        d.rectangle(sc([(180, 168), (220, 196)]), outline=shade(base, 1.3) + (200,), width=2 * S)
        for x in (168, 232):
            d.ellipse(sc([(x - 5, 148), (x + 5, 158)]), fill=(214, 180, 90, 255))
        d.polygon(sc([(196, 300), (204, 300), (202, 430), (198, 430)]), fill=dark + (160,))
        d.rectangle(sc([(144, 410), (198, 430)]), fill=shade(base, 1.2) + (200,))
        d.rectangle(sc([(202, 410), (256, 430)]), fill=shade(base, 1.2) + (200,))
        for y in range(160, 420, 8):
            d.line(sc([(150, y), (250, y + 3)]), fill=dark + (25,), width=1 * S)
    c.overlay(m, detail, blur=1)


def pair(c, draw_one):
    """Two shoes, side view: the back one smaller and darker."""
    back = Canvas()
    draw_one(back, 1.0)
    back_img = back.img.resize((int(back.size[0] * 0.92), int(back.size[1] * 0.92)), Image.LANCZOS)
    back_img = Image.alpha_composite(back_img, Image.new("RGBA", back_img.size, (0, 0, 0, 0)))
    dim = Image.new("RGBA", back_img.size, (20, 15, 10, 70))
    dim.putalpha(Image.composite(Image.new("L", back_img.size, 70), Image.new("L", back_img.size, 0), back_img.getchannel("A")))
    back_img = Image.alpha_composite(back_img, dim)
    c.img.alpha_composite(back_img, (int(58 * S), int(-30 * S)))
    front = Canvas()
    draw_one(front, 1.0)
    c.img.alpha_composite(front.img, (int(-10 * S), int(20 * S)))


def sneaker(colour, accent="#D85C4A"):
    def one(c, _):
        base = rgb(colour)
        upper = path((90, 300), ("Q", (96, 262), (150, 252)), ("L", (214, 228)), ("Q", (242, 212), (262, 226)), ("L", (274, 238)),
                     ("Q", (286, 266), (282, 300)), ("L", (90, 300)))
        sole = path((80, 300), ("L", (292, 300)), ("Q", (300, 322), (280, 330)), ("L", (96, 330)), ("Q", (74, 324), (80, 300)))
        m = c.mask(upper)
        sm = c.mask(sole)
        c.drop_shadow(c.mask(upper, sole), dy=6, blur=8, alpha=0.28)
        c.fill(m, base)
        c.fill(sm, rgb("#F7F5F0") if colour != "#F2F2EE" else rgb("#E3E0DA"))
        dark = shade(base, 0.72)

        def detail(d):
            for i in range(5):
                x = 176 + i * 14
                d.line(sc([(x, 252 - i * 4), (x + 10, 262 - i * 4)]), fill=shade(base, 1.3 if colour != "#F2F2EE" else 0.6) + (230,), width=3 * S)
            d.polygon(sc([(150, 276), (236, 254), (246, 270), (160, 292)]), fill=rgb(accent) + (220,))
            d.polygon(sc([(90, 300), (96, 270), (120, 262), (112, 300)]), fill=dark + (60,))
            d.polygon(sc([(262, 226), (274, 238), (282, 300), (268, 300)]), fill=dark + (90,))
        c.overlay(m, detail, blur=1)
        c.overlay(sm, lambda d: d.line(sc([(84, 314), (290, 314)]), fill=(150, 140, 130, 120), width=2 * S))
    return one


def jutti(colour, thread="#C9A548"):
    def one(c, _):
        base = rgb(colour)
        upper = path((70, 296), ("Q", (60, 270), (78, 266)), ("Q", (120, 268), (170, 262)), ("Q", (220, 246), (262, 258)),
                     ("Q", (278, 276), (276, 298)), ("L", (70, 296)))
        sole = [(66, 296), (282, 296), (282, 306), (70, 306)]
        m = c.mask(upper)
        c.drop_shadow(c.mask(upper, sole), dy=5, blur=7, alpha=0.26)
        c.fill(m, base)
        c.fill(c.mask(sole), rgb("#5A3A24"))
        acc = rgb(thread)

        def emb(d):
            for row, y in enumerate(range(270, 296, 7)):
                for x in range(90 + (row % 2) * 6, 260, 12):
                    d.ellipse(sc([(x - 2.2, y - 2.2), (x + 2.2, y + 2.2)]), fill=acc + (240,))
            d.line(sc(path((78, 268), ("Q", (150, 262), (240, 250)))), fill=acc + (255,), width=3 * S)
            d.polygon(sc([(250, 252), (262, 258), (276, 298), (262, 298)]), fill=shade(base, 0.7) + (120,))
        c.overlay(m, emb, blur=0)
    return one


def loafer(colour):
    def one(c, _):
        base = rgb(colour)
        upper = path((76, 300), ("Q", (70, 270), (104, 262)), ("Q", (150, 254), (190, 248)), ("Q", (236, 236), (268, 246)),
                     ("Q", (282, 268), (280, 300)), ("L", (76, 300)))
        sole = [(70, 300), (286, 300), (286, 310), (74, 312)]
        heel = [(236, 310), (284, 310), (284, 324), (238, 324)]
        m = c.mask(upper)
        c.drop_shadow(c.mask(upper, sole, heel), dy=5, blur=7, alpha=0.28)
        c.fill(m, base)
        c.fill(c.mask(sole), shade(base, 0.5))
        c.fill(c.mask(heel), shade(base, 0.45))
        dark, light = shade(base, 0.65), shade(base, 1.35)

        def detail(d):
            d.line(sc(path((92, 276), ("Q", (130, 252), (184, 252)))), fill=dark + (200,), width=2 * S)  # moc toe
            d.polygon(sc([(176, 256), (228, 244), (232, 260), (180, 272)]), fill=dark + (170,))  # penny strap
            d.polygon(sc([(196, 256), (212, 252), (214, 260), (198, 264)]), fill=(25, 15, 10, 200))
            d.polygon(sc([(100, 266), (150, 258), (150, 266), (100, 274)]), fill=light + (90,))
            d.polygon(sc([(262, 246), (270, 250), (280, 300), (266, 300)]), fill=dark + (110,))
        c.overlay(m, detail, blur=1)
    return one


def block_heel(colour):
    def one(c, _):
        base = rgb(colour)
        bed = [(80, 298), (250, 258), (256, 268), (86, 308)]
        heel = [(222, 268), (252, 262), (250, 330), (226, 330)]
        straps = [path((84, 296), ("Q", (96, 270), (128, 280)), ("L", (132, 290)), ("Q", (104, 282), (96, 302))),
                  path((134, 286), ("Q", (150, 262), (178, 270)), ("L", (178, 280)), ("Q", (152, 274), (146, 290))),
                  path((214, 262), ("Q", (232, 226), (256, 238)), ("L", (254, 248)), ("Q", (234, 238), (222, 266)))]
        c.drop_shadow(c.mask(bed, heel, *straps), dy=6, blur=8, alpha=0.26)
        c.fill(c.mask(bed), shade(base, 0.8))
        c.fill(c.mask(heel), shade(base, 0.86))
        c.overlay(c.mask(heel), lambda d: d.polygon(sc([(240, 264), (252, 262), (250, 330), (240, 330)]), fill=shade(base, 0.6) + (120,)), blur=1)
        sm = c.mask(*straps)
        c.fill(sm, base)
        c.fill(c.mask([(248, 240), (256, 238), (258, 246), (250, 248)]), rgb("#C9A548"))
    return one


def kids_sneaker(colour):
    inner = sneaker(colour, accent="#FFD54A")

    def one(c, x):
        inner(c, x)
        # light-up sole dots
        for i, col in enumerate(["#FF5C72", "#FFD54A", "#5BD18B", "#4AA3FF", "#B57BFF"]):
            m = c.mask([(110 + i * 34, 316), (122 + i * 34, 316), (122 + i * 34, 322), (110 + i * 34, 322)])
            c.fill(m, rgb(col))
    return one


GARMENTS = {
    "wrap": wrap_midi,
    "pleated": pleated_midi,
    "kurta-set": lambda c, col: kurta(c, col, sleeve_len="three-quarter", trouser="#EFE7D6" if col != "#EFE7D6" else "#C65A3A",
                                      motif="#EFE7D6" if col != "#EFE7D6" else "#33457A"),
    "slip": slip_dress,
    "chanderi": lambda c, col: kurta(c, col, sleeve_len="full", trouser="#F4EFE6", motif="#C9A548", neck="round", buttis=True),
    "shirt": lambda c, col: shirt_chinos(c, col, chinos="#D8CDB8" if col == "#6B7348" else "#B9A27A"),
    "mens-kurta": lambda c, col: kurta(c, col, sleeve_len="full", trouser="#F4EFE6" if col != "#EFE7D6" else "#E5DCCB",
                                       motif=shade(rgb(col), 0.82) and "#C9A548", plain=True),
    "blazer": lambda c, col: blazer(c, col, trouser="#EDE8DF" if col == "#293359" else "#293359"),
    "sweater": lambda c, col: sweater(c, col),
    "frock": frock,
    "dungarees": dungarees,
    "kids-kurta": lambda c, col: kurta(c, col, sleeve_len="full", trouser="#F7F3EA", motif="#C9A548", buttis=True),
    "sneakers": lambda c, col: pair(c, sneaker(col)),
    "juttis": lambda c, col: pair(c, jutti(col, thread="#C9A548" if col != "#C9A548" else "#A8323E")),
    "loafers": lambda c, col: pair(c, loafer(col)),
    "heels": lambda c, col: pair(c, block_heel(col)),
    "kids-sneakers": lambda c, col: pair(c, kids_sneaker(col)),
}

# Seeded products (V4) and the test vendor listing, with their colours in display order.
PRODUCTS = [
    ("01940000-0000-7000-8000-000000000001", "wrap", [("Sage", "#A8B89E"), ("Navy", "#293359"), ("Wine", "#8C3345"), ("Sand", "#DBCDB3")]),
    ("01940000-0000-7000-8000-000000000002", "pleated", [("Navy", "#293359"), ("Black", "#141414")]),
    ("01940000-0000-7000-8000-000000000003", "kurta-set", [("Indigo", "#33457A"), ("Rust", "#B2552F"), ("Ivory", "#EFE7D6")]),
    ("01940000-0000-7000-8000-000000000004", "slip", [("Champagne", "#D9C3A0"), ("Emerald", "#1F5C46")]),
    # V9: men, kids and footwear
    ("01940000-0000-7000-8000-000000000005", "shirt", [("Sky", "#8FB3D9"), ("White", "#F2F2EE"), ("Olive", "#6B7348")]),
    ("01940000-0000-7000-8000-000000000006", "mens-kurta", [("Ivory", "#EFE7D6"), ("Maroon", "#7A2433"), ("Teal", "#2F6F73")]),
    ("01940000-0000-7000-8000-000000000007", "blazer", [("Navy", "#293359"), ("Beige", "#CBB797")]),
    ("01940000-0000-7000-8000-000000000008", "sweater", [("Charcoal", "#3B3D42"), ("Camel", "#B98B5E"), ("Forest", "#2E4A3A")]),
    ("01940000-0000-7000-8000-000000000009", "frock", [("Blush", "#F2B8C6"), ("Lilac", "#C3B1E1")]),
    ("01940000-0000-7000-8000-000000000010", "dungarees", [("Denim", "#4A6FA5"), ("Olive", "#6B7348")]),
    ("01940000-0000-7000-8000-000000000011", "kids-kurta", [("Saffron", "#E39B2D"), ("Mint", "#A8D5BA")]),
    ("01940000-0000-7000-8000-000000000012", "sneakers", [("White", "#F2F2EE"), ("Black", "#1E1E22")]),
    ("01940000-0000-7000-8000-000000000013", "juttis", [("Gold", "#C9A548"), ("Red", "#A8323E")]),
    ("01940000-0000-7000-8000-000000000014", "loafers", [("Tan", "#9A5B34"), ("Black", "#1E1E22")]),
    ("01940000-0000-7000-8000-000000000015", "heels", [("Nude", "#D8B79E"), ("Black", "#1E1E22")]),
    ("01940000-0000-7000-8000-000000000016", "kids-sneakers", [("Blue", "#4A78C2"), ("Pink", "#E58FB0")]),
]


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    default_out = os.path.join(here, "..", "apps", "commerce-core", "src", "main", "resources", "seed", "product-images")
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=default_out)
    ap.add_argument("--only", help="draw one garment kind with the given hex colours, e.g. chanderi:#A8D5BA,#F4B9A0")
    args = ap.parse_args()

    if args.only:
        kind, colours = args.only.split(":")
        os.makedirs(args.out, exist_ok=True)
        for i, hexc in enumerate(colours.split(","), 1):
            c = Canvas()
            GARMENTS[kind](c, hexc)
            c.save(os.path.join(args.out, f"{kind}-{i:02d}.webp"))
        return

    manifest = []
    for pid, kind, colours in PRODUCTS:
        folder = os.path.join(args.out, pid)
        os.makedirs(folder, exist_ok=True)
        for i, (_, hexc) in enumerate(colours, 1):
            c = Canvas()
            GARMENTS[kind](c, hexc)
            name = f"{i:02d}.webp"
            c.save(os.path.join(folder, name))
            manifest.append(f"{pid} {name}")
    with open(os.path.join(args.out, "manifest.txt"), "w", newline="\n") as f:
        f.write("# productId file (in display order). Generated by backend/tools/generate_seed_images.py\n")
        f.write("\n".join(manifest) + "\n")


if __name__ == "__main__":
    main()
