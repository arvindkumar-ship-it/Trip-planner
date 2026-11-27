"""Draws Raahgir's ornament set as original SVG files.

Every motif follows a Rajasthani craft: Sanganeri buti (block print), bel (vine
border of miniature paintings), hashiya (painted margin), gota-patti (gold
ribbon trim), leheriya and bandhani (tie-dye), Ajrakh (Barmer resist print),
mandana (lime-on-ochre floor art), jaali (stone lattice), blue pottery and a
Pichwai lotus pond. Colours are the mineral pigments of miniature painting.
"""
import math
import os
import random
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)

# Pigments
INK = '#2a1d15'        # lamp black
GERU = '#9b2f1f'       # hirmichi, red ochre
SINDOOR = '#c8432a'    # vermilion
MADDER = '#8e2a20'     # Ajrakh madder red
PEORI = '#d9a12b'      # Indian yellow
GOLD = '#c39436'       # shell gold
GOLD_LIGHT = '#e6c36f'
GOLD_DARK = '#86611d'
LAPIS = '#24407a'      # ultramarine
INDIGO = '#1c2650'     # Ajrakh indigo
MALACHITE = '#2e6a4f'
LEAF = '#4b7a43'
LEAF_LIGHT = '#7fa76a'
ROSE = '#c7566b'
LOTUS = '#e48aa0'
LOTUS_PALE = '#f8dde3'
TURQ = '#2a8a8a'
COBALT = '#1f3f8f'
WASLI = '#f6ecd6'
LIME = '#fbf3e2'       # lime white of mandana


def f(v):
    return f'{v:.2f}'.rstrip('0').rstrip('.')


def save(name, w, h, body, extra=''):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"{extra}>'
           f'{body}</svg>\n')
    with open(os.path.join(OUT, name), 'w') as fh:
        fh.write(svg)
    print(f'{name}: {len(svg)} bytes')


def petal_path(cx, cy, length, width, angle):
    """A pointed petal (vesica) from (cx, cy) outwards at `angle` degrees."""
    a = math.radians(angle)
    tip = (cx + length * math.cos(a), cy + length * math.sin(a))
    n = (-math.sin(a), math.cos(a))
    mid = (cx + 0.5 * length * math.cos(a), cy + 0.5 * length * math.sin(a))
    c1 = (mid[0] + n[0] * width, mid[1] + n[1] * width)
    c2 = (mid[0] - n[0] * width, mid[1] - n[1] * width)
    return (f'M{f(cx)} {f(cy)} Q{f(c1[0])} {f(c1[1])} {f(tip[0])} {f(tip[1])} '
            f'Q{f(c2[0])} {f(c2[1])} {f(cx)} {f(cy)}Z')


def round_petal(cx, cy, r, angle, size):
    """A rounded petal: a circle pushed out from the centre."""
    a = math.radians(angle)
    return f'<circle cx="{f(cx + r * math.cos(a))}" cy="{f(cy + r * math.sin(a))}" r="{f(size)}"/>'


def leaf(x, y, length, width, angle, fill, vein=None):
    p = petal_path(x, y, length, width, angle)
    out = f'<path d="{p}" fill="{fill}"/>'
    if vein:
        a = math.radians(angle)
        out += (f'<path d="M{f(x)} {f(y)} L{f(x + 0.8 * length * math.cos(a))} {f(y + 0.8 * length * math.sin(a))}" '
                f'stroke="{vein}" stroke-width="0.5" fill="none" stroke-linecap="round"/>')
    return out


def buti_flower(cx, cy, s=1.0, petals=5, colour=SINDOOR, centre=PEORI, outline=INK, offset=(0.7, 0.5)):
    """A Sanganeri flower: colour block printed slightly off the black outline block."""
    fill = ''.join(round_petal(cx + offset[0], cy + offset[1], 3.1 * s, i * 360 / petals - 90, 2.3 * s) for i in range(petals))
    line = ''.join(round_petal(cx, cy, 3.1 * s, i * 360 / petals - 90, 2.3 * s) for i in range(petals))
    return (f'<g fill="{colour}">{fill}</g>'
            f'<g fill="none" stroke="{outline}" stroke-width="{f(0.55 * s)}">{line}</g>'
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(1.5 * s)}" fill="{centre}" stroke="{outline}" stroke-width="{f(0.45 * s)}"/>')


# 1. Sanganeri buti: half-drop repeat of a small flowering sprig (page texture)
def sprig(x, y, flip=1):
    return (f'<path d="M{f(x)} {f(y + 9)} C{f(x - 1.5 * flip)} {f(y + 5)} {f(x + 1 * flip)} {f(y + 2)} {f(x)} {f(y)}" '
            f'stroke="{MALACHITE}" stroke-width="0.8" fill="none"/>'
            + leaf(x, y + 7, 6, 2.2, 180 + 25 * flip if flip > 0 else -25, LEAF)
            + leaf(x, y + 7.5, 6, 2.2, -25 if flip > 0 else 205, LEAF)
            + buti_flower(x, y - 1, 0.9))


buti = sprig(24, 22) + sprig(72, 70, -1)
# small dots ("bindi") of the gaps, as printed with a dot block
for (dx, dy) in [(72, 22), (24, 70), (0, 46), (48, 46), (96, 46), (48, 0), (48, 96)]:
    buti += f'<circle cx="{dx}" cy="{dy}" r="1.1" fill="{GERU}"/>'
save('buti.svg', 96, 96, f'<g opacity="0.2">{buti}</g>')


# 2. Bel: the flowering creeper of manuscript borders (section rule)
stem = 'M0 14 C20 2 40 2 60 14 S100 26 120 14'
bel = f'<path d="{stem}" stroke="{MALACHITE}" stroke-width="1.4" fill="none"/>'
# tendrils
bel += f'<path d="M14 8.5 c-3 -3 -8 -2 -7 2 c0.6 2 3 1.6 2.6 0" stroke="{MALACHITE}" stroke-width="0.8" fill="none"/>'
bel += f'<path d="M74 19.5 c3 3 8 2 7 -2 c-0.6 -2 -3 -1.6 -2.6 0" stroke="{MALACHITE}" stroke-width="0.8" fill="none"/>'
bel += leaf(22, 5.5, 8, 2.6, 200, LEAF, LEAF_LIGHT) + leaf(38, 5.5, 8, 2.6, -20, LEAF, LEAF_LIGHT)
bel += leaf(82, 22.5, 8, 2.6, 160, LEAF, LEAF_LIGHT) + leaf(98, 22.5, 8, 2.6, 20, LEAF, LEAF_LIGHT)
bel += buti_flower(30, 4.6, 0.95, petals=6, colour=SINDOOR, offset=(0, 0))
bel += buti_flower(90, 23.4, 0.95, petals=6, colour=LAPIS, centre=GOLD_LIGHT, offset=(0, 0))
# lotus buds at the crossings
for (x, y, ang) in [(60, 14, -60), (0, 14, 60), (120, 14, 60)]:
    bel += f'<path d="{petal_path(x, y, 7, 2.8, ang)}" fill="{LOTUS}" stroke="{ROSE}" stroke-width="0.5"/>'
for (x, y) in [(46, 11), (106, 17), (8, 18), (68, 10)]:
    bel += f'<circle cx="{x}" cy="{y}" r="0.9" fill="{GOLD}"/>'
save('bel.svg', 120, 28, bel)


# 3. Hashiya: painted margin band of miniatures, flowers on a red ground between gold rules
def rosette(cx, cy, r, petals, fill, stroke, centre, centre_r):
    p = ''.join(f'<path d="{petal_path(cx, cy, r, r * 0.42, i * 360 / petals)}"/>' for i in range(petals))
    return (f'<g fill="{fill}" stroke="{stroke}" stroke-width="0.6">{p}</g>'
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(centre_r)}" fill="{centre}" stroke="{stroke}" stroke-width="0.6"/>')


h = f'<rect width="64" height="32" fill="{GERU}"/>'
h += f'<rect y="0" width="64" height="3" fill="{GOLD}"/><rect y="3" width="64" height="0.8" fill="{INK}"/>'
h += f'<rect y="29" width="64" height="3" fill="{GOLD}"/><rect y="28.2" width="64" height="0.8" fill="{INK}"/>'
h += (f'<path d="M0 16 C8 7 16 7 16 16 S24 25 32 16 S40 7 48 16 S56 25 64 16" stroke="{GOLD_LIGHT}" '
      f'stroke-width="1" fill="none"/>')
h += leaf(8, 11, 6, 2, -150, LEAF_LIGHT) + leaf(24, 21, 6, 2, 30, LEAF_LIGHT)
h += leaf(40, 11, 6, 2, -150, LEAF_LIGHT) + leaf(56, 21, 6, 2, 30, LEAF_LIGHT)
h += rosette(16, 16, 7, 8, LOTUS_PALE, ROSE, PEORI, 2)
h += rosette(48, 16, 6, 6, '#8fb0e0', LAPIS, GOLD_LIGHT, 1.8)
for x in (0, 32, 64):
    h += f'<circle cx="{x}" cy="16" r="1.6" fill="{GOLD_LIGHT}"/>'
save('hashiya.svg', 64, 32, h)


# 4. Gota-patti: gold ribbon with hanging leaves, the edging of a Rajasthani odhni
g = ('<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
     f'<stop offset="0" stop-color="{GOLD_LIGHT}"/><stop offset="1" stop-color="{GOLD}"/></linearGradient></defs>')
g += f'<rect width="20" height="3" fill="url(#g)"/><rect y="3" width="20" height="0.6" fill="{GOLD_DARK}"/>'
g += f'<path d="{petal_path(10, 3.4, 9, 3.2, 90)}" fill="url(#g)" stroke="{GOLD_DARK}" stroke-width="0.5"/>'
g += f'<path d="M10 4.5 L10 10.5" stroke="{GOLD_DARK}" stroke-width="0.4"/>'
g += f'<circle cx="0" cy="5.4" r="1.3" fill="url(#g)" stroke="{GOLD_DARK}" stroke-width="0.4"/>'
g += f'<circle cx="20" cy="5.4" r="1.3" fill="url(#g)" stroke="{GOLD_DARK}" stroke-width="0.4"/>'
g += ''.join(f'<rect x="{x}" y="1" width="1.2" height="0.6" fill="{GOLD_DARK}" opacity="0.6"/>' for x in (2, 7, 12, 17))
save('gota.svg', 20, 14, g)


# 5. Leheriya: dyed waves on the diagonal, soft-edged like tie-dye
N = 72
colours = ['#c7366f', PEORI, '#2f7d5b', PEORI, SINDOOR, '#f3d36b']
stripes = ''
k = len(colours)
for i in range(-k, 2 * k):
    c = i * N / k
    pts = []
    x = -N
    while x <= 2 * N:
        y = c - x + 2.4 * math.sin(2 * math.pi * x * 3 / N)
        pts.append(f'{f(x)},{f(y)}')
        x += 2
    stripes += (f'<polyline points="{" ".join(pts)}" fill="none" stroke="{colours[i % len(colours)]}" '
                f'stroke-width="{f(N / k * 0.5)}"/>')
lh = (f'<defs><filter id="d" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="0.8"/></filter>'
      f'<clipPath id="c"><rect width="{N}" height="{N}"/></clipPath></defs>'
      f'<rect width="{N}" height="{N}" fill="#e7b24a"/><g clip-path="url(#c)"><g filter="url(#d)">{stripes}</g></g>')
save('leheriya.svg', N, N, lh)


# 6. Bandhani: chaubundi (four-dot) clusters of tied dots on a dyed ground (transparent here)
def tied_dot(x, y, colour=LIME):
    return (f'<circle cx="{f(x)}" cy="{f(y)}" r="1.55" fill="{colour}"/>'
            f'<circle cx="{f(x)}" cy="{f(y)}" r="0.5" fill="{MADDER}" opacity="0.8"/>')


b = ''
for (cx, cy) in [(7, 7), (21, 21)]:
    for (dx, dy) in [(3, 0), (-3, 0), (0, 3), (0, -3)]:
        b += tied_dot(cx + dx, cy + dy)
for (cx, cy) in [(21, 7), (7, 21)]:
    b += tied_dot(cx, cy, '#f2c94c')
save('bandhani.svg', 28, 28, b)


# 7. Ajrakh: indigo and madder resist print with the central star (Barmer and Kutch)
A = 56
aj = f'<rect width="{A}" height="{A}" fill="{INDIGO}"/>'


def star(cx, cy, r, fill, stroke, sw):
    sq = lambda rot: ' '.join(
        f'{f(cx + r * math.cos(math.radians(rot + 45 + 90 * i)))},{f(cy + r * math.sin(math.radians(rot + 45 + 90 * i)))}'
        for i in range(4))
    return (f'<polygon points="{sq(0)}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
            f'<polygon points="{sq(45)}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')


for (cx, cy) in [(28, 28)]:
    aj += star(cx, cy, 14, MADDER, LIME, 1.1)
    aj += star(cx, cy, 8.5, INDIGO, LIME, 0.8)
    aj += f'<circle cx="{cx}" cy="{cy}" r="3" fill="{MADDER}" stroke="{LIME}" stroke-width="0.8"/>'
    aj += f'<circle cx="{cx}" cy="{cy}" r="0.9" fill="{LIME}"/>'
for (cx, cy) in [(0, 0), (A, 0), (0, A), (A, A)]:
    for i in range(8):
        a = math.radians(i * 45)
        aj += f'<circle cx="{f(cx + 6 * math.cos(a))}" cy="{f(cy + 6 * math.sin(a))}" r="1.1" fill="{LIME}"/>'
    aj += f'<circle cx="{cx}" cy="{cy}" r="2.2" fill="{MADDER}" stroke="{LIME}" stroke-width="0.7"/>'
for (cx, cy) in [(28, 0), (0, 28), (A, 28), (28, A)]:
    aj += (f'<polygon points="{cx},{cy - 4} {cx + 4},{cy} {cx},{cy + 4} {cx - 4},{cy}" fill="none" stroke="{LIME}" '
           f'stroke-width="0.7"/><circle cx="{cx}" cy="{cy}" r="0.8" fill="{LIME}"/>')
# the fine dotted network between motifs
for t in range(1, 6):
    for (x0, y0, x1, y1) in [(6, 6, 18, 18), (50, 6, 38, 18), (6, 50, 18, 38), (50, 50, 38, 38)]:
        x = x0 + (x1 - x0) * t / 6
        y = y0 + (y1 - y0) * t / 6
        aj += f'<circle cx="{f(x)}" cy="{f(y)}" r="0.45" fill="{LIME}" opacity="0.8"/>'
save('ajrakh.svg', A, A, aj)


# 8. Mandana: the chowk drawn in lime on ochre floors and walls
def mandana(colour, name, opacity=1.0):
    S = 240
    c = S / 2
    m = f'<g fill="none" stroke="{colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="{opacity}">'
    m += f'<rect x="8" y="8" width="{S - 16}" height="{S - 16}"/><rect x="16" y="16" width="{S - 32}" height="{S - 32}"/>'
    # kangura (merlons) of triangles inside the double square
    tri = ''
    for i in range(14):
        x0 = 16 + i * (S - 32) / 14
        x1 = x0 + (S - 32) / 14
        tri += f'M{f(x0)} 16 L{f((x0 + x1) / 2)} 26 L{f(x1)} 16 '
        tri += f'M{f(x0)} {S - 16} L{f((x0 + x1) / 2)} {S - 26} L{f(x1)} {S - 16} '
        tri += f'M16 {f(x0)} L26 {f((x0 + x1) / 2)} L16 {f(x1)} '
        tri += f'M{S - 16} {f(x0)} L{S - 26} {f((x0 + x1) / 2)} L{S - 16} {f(x1)} '
    m += f'<path d="{tri}"/>'
    m += f'<circle cx="{c}" cy="{c}" r="86"/><circle cx="{c}" cy="{c}" r="80" stroke-dasharray="0.1 7"/>'
    # sixteen lotus petals
    for i in range(16):
        m += f'<path d="{petal_path(c, c, 78, 13, i * 22.5)}" />'
    m += f'<circle cx="{c}" cy="{c}" r="44"/>'
    sq = lambda r, rot: ' '.join(f'{f(c + r * math.cos(math.radians(rot + 45 + 90 * i)))},{f(c + r * math.sin(math.radians(rot + 45 + 90 * i)))}' for i in range(4))
    m += f'<polygon points="{sq(42, 0)}"/><polygon points="{sq(42, 45)}"/>'
    m += f'<circle cx="{c}" cy="{c}" r="16"/><circle cx="{c}" cy="{c}" r="6"/>'
    m += '</g>'
    # dots: the finger-tip dots that finish every mandana
    dots = ''
    for i in range(16):
        a = math.radians(i * 22.5 + 11.25)
        dots += f'<circle cx="{f(c + 66 * math.cos(a))}" cy="{f(c + 66 * math.sin(a))}" r="2.6"/>'
    for i in range(8):
        a = math.radians(i * 45 + 22.5)
        dots += f'<circle cx="{f(c + 30 * math.cos(a))}" cy="{f(c + 30 * math.sin(a))}" r="2.2"/>'
    for (x, y) in [(36, 36), (S - 36, 36), (36, S - 36), (S - 36, S - 36)]:
        for i in range(6):
            a = math.radians(i * 60)
            dots += f'<circle cx="{f(x + 6 * math.cos(a))}" cy="{f(y + 6 * math.sin(a))}" r="2.4"/>'
        dots += f'<circle cx="{x}" cy="{y}" r="2.4"/>'
    save(name, S, S, m + f'<g fill="{colour}" opacity="{opacity}">{dots}</g>')


mandana(LIME, 'mandana-lime.svg')
mandana(GERU, 'mandana-geru.svg', 0.85)


# 9. Jaali: star-and-cross stone lattice (panel texture)
J = 48


def star_outline(cx, cy, r):
    pts = []
    for i in range(16):
        rr = r if i % 2 == 0 else r * 0.62
        a = math.radians(i * 22.5)
        pts.append(f'{f(cx + rr * math.cos(a))},{f(cy + rr * math.sin(a))}')
    return f'<polygon points="{" ".join(pts)}"/>'


ja = f'<g fill="none" stroke="#9c7a4c" stroke-width="0.8" opacity="0.35">'
for (cx, cy) in [(24, 24), (0, 0), (48, 0), (0, 48), (48, 48)]:
    ja += star_outline(cx, cy, 15)
ja += '<path d="M24 9 L24 0 M24 39 L24 48 M9 24 L0 24 M39 24 L48 24"/>'
ja += '</g>'
save('jaali.svg', J, J, ja)


# 10. Konia: corner pieces of a painted frame, one per corner
def konia(rot, name):
    k = (f'<g transform="rotate({rot} 24 24)">'
         f'<path d="M3 46 L3 3 L46 3" fill="none" stroke="{GOLD}" stroke-width="1.6"/>'
         f'<path d="M7 46 L7 7 L46 7" fill="none" stroke="{GERU}" stroke-width="0.8"/>'
         + leaf(14, 14, 15, 4, 0, LEAF, LEAF_LIGHT) + leaf(14, 14, 15, 4, 90, LEAF, LEAF_LIGHT)
         + leaf(14, 14, 10, 3, 45, MALACHITE)
         + rosette(14, 14, 8, 8, LOTUS_PALE, ROSE, PEORI, 2.6)
         + f'<circle cx="31" cy="11" r="1.4" fill="{GOLD}"/><circle cx="11" cy="31" r="1.4" fill="{GOLD}"/>'
         + f'<circle cx="38" cy="11" r="1" fill="{SINDOOR}"/><circle cx="11" cy="38" r="1" fill="{SINDOOR}"/>'
         '</g>')
    save(name, 48, 48, k)


konia(0, 'konia-tl.svg')
konia(90, 'konia-tr.svg')
konia(270, 'konia-bl.svg')
konia(180, 'konia-br.svg')


# 11. Blue pottery rosette (step numbers)
R = 64
bp = f'<circle cx="32" cy="32" r="31" fill="#fbf7ee" stroke="{COBALT}" stroke-width="1.6"/>'
bp += ''.join(f'<path d="{petal_path(32, 32, 29, 7.5, i * 45 + 22.5)}" fill="{COBALT}"/>' for i in range(8))
bp += ''.join(f'<path d="{petal_path(32, 32, 24, 6, i * 45)}" fill="{TURQ}" stroke="#fbf7ee" stroke-width="0.8"/>' for i in range(8))
bp += f'<circle cx="32" cy="32" r="15" fill="#fbf7ee" stroke="{COBALT}" stroke-width="1.4"/>'
bp += ''.join(f'<circle cx="{f(32 + 27.5 * math.cos(math.radians(i * 45)))}" cy="{f(32 + 27.5 * math.sin(math.radians(i * 45)))}" r="1.3" fill="{COBALT}"/>' for i in range(8))
save('rosette.svg', R, R, bp)


# 12. Phool: a small lotus fleuron for eyebrows and list marks
ph = (f'<path d="{petal_path(10, 15, 12, 3.4, -90)}" fill="{SINDOOR}" stroke="{GERU}" stroke-width="0.5"/>'
      f'<path d="{petal_path(10, 15, 10, 3, -135)}" fill="{LOTUS}" stroke="{ROSE}" stroke-width="0.5"/>'
      f'<path d="{petal_path(10, 15, 10, 3, -45)}" fill="{LOTUS}" stroke="{ROSE}" stroke-width="0.5"/>'
      f'<path d="M3 16 Q10 19 17 16" stroke="{MALACHITE}" stroke-width="1.4" fill="none" stroke-linecap="round"/>')
save('phool.svg', 20, 20, ph)


# 13. Jharokha crown: the cusped arch that sits on top of a framed panel
def jharokha(w=240, hgt=64):
    cx = w / 2

    def arch_point(t, inset):
        """Point on a pointed (Rajput) arch: t=0 left foot, t=1 right foot."""
        left = t <= 0.5
        u = t * 2 if left else (1 - t) * 2           # 0 at the foot, 1 at the apex
        x0, y0 = 8 + inset, hgt
        x1, y1 = cx, 14 + inset * 0.9
        # cubic from the foot to the apex: rises steeply, then leans in to a point
        c1 = (x0, hgt * 0.42 + inset * 0.2)
        c2 = (cx - 46 + inset * 0.5, 20 + inset)
        x = (1 - u) ** 3 * x0 + 3 * (1 - u) ** 2 * u * c1[0] + 3 * (1 - u) * u ** 2 * c2[0] + u ** 3 * x1
        y = (1 - u) ** 3 * y0 + 3 * (1 - u) ** 2 * u * c1[1] + 3 * (1 - u) * u ** 2 * c2[1] + u ** 3 * y1
        return (x if left else w - x, y)

    outer = 'M0 %s ' % hgt + ' '.join('L%s %s' % tuple(f(v) for v in arch_point(i / 60, 0)) for i in range(61)) + ' L%s %s Z' % (w, hgt)
    rim = 'M%s %s ' % tuple(f(v) for v in arch_point(0, 0)) + ' '.join('L%s %s' % tuple(f(v) for v in arch_point(i / 60, 0)) for i in range(1, 61))
    lobes = 11
    pts = [arch_point(i / lobes, 9) for i in range(lobes + 1)]
    inner = 'M%s %s' % (f(pts[0][0]), f(pts[0][1]))
    for i in range(lobes):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        # push each lobe outwards, away from the arch centre, so the cusps point in
        dx, dy = mx - cx, my - hgt
        n = math.hypot(dx, dy) or 1
        inner += ' Q%s %s %s %s' % (f(mx + dx / n * 6), f(my + dy / n * 6), f(x1), f(y1))
    finial = (f'<path d="M{f(cx)} 1 C{f(cx + 3)} 5 {f(cx + 3)} 7 {f(cx)} 9 C{f(cx - 3)} 7 {f(cx - 3)} 5 {f(cx)} 1Z" fill="{GOLD}" stroke="{GOLD_DARK}" stroke-width="0.5"/>'
              f'<ellipse cx="{f(cx)}" cy="11.5" rx="4" ry="2.6" fill="{GOLD}" stroke="{GOLD_DARK}" stroke-width="0.5"/>')
    body = (f'<path d="{outer}" fill="#fbf4e4"/>'
            f'<path d="{rim}" fill="none" stroke="{GOLD}" stroke-width="2.2"/>'
            f'<path d="{inner}" fill="none" stroke="{GERU}" stroke-width="1.1" stroke-linejoin="miter"/>'
            + rosette(cx, 34, 6.5, 8, LOTUS_PALE, ROSE, PEORI, 2)
            + leaf(cx - 4, 36, 12, 3, 160, LEAF, LEAF_LIGHT) + leaf(cx + 4, 36, 12, 3, 20, LEAF, LEAF_LIGHT)
            + finial)
    save('jharokha.svg', w, hgt, body)


jharokha()


# 14. Pichwai lotus pond (hero base), a seamless 600-wide band
random.seed(7)
PW, PH = 600, 200
water_top = 70
p = ''
p += (f'<defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b5a7c"/>'
      f'<stop offset="1" stop-color="{INDIGO}"/></linearGradient></defs>')
# bank line and water
wave = f'M0 {water_top}'
for x in range(0, PW + 1, 20):
    wave += f' Q{x + 10} {water_top - 4} {x + 20} {water_top}'
p += f'<path d="{wave} L{PW} {PH} L0 {PH}Z" fill="url(#w)"/>'
p += f'<path d="{wave}" fill="none" stroke="{LIME}" stroke-width="1.2" opacity="0.8"/>'
# miniature-painting water: rows of small overlapping arcs
waves = ''
row = 0
for y in range(water_top + 12, PH, 11):
    off = 9 if row % 2 else 0
    for x in range(-18 + off, PW + 18, 18):
        waves += f'M{x} {y} q4.5 -5 9 0 q4.5 5 9 0 '
    row += 1
p += f'<path d="{waves}" fill="none" stroke="#cfe0ea" stroke-width="0.9" opacity="0.45"/>'


def lily_pad(x, y, r, tilt=0.45):
    ry = r * tilt
    notch = f'M{f(x)} {f(y)} L{f(x + r * 0.95)} {f(y - ry * 0.25)} L{f(x + r * 0.95)} {f(y + ry * 0.25)} Z'
    veins = ''.join(f'M{f(x)} {f(y)} L{f(x + 0.9 * r * math.cos(math.radians(a)))} {f(y + 0.9 * ry * math.sin(math.radians(a)))} '
                    for a in range(30, 360, 30))
    return (f'<g><ellipse cx="{f(x)}" cy="{f(y)}" rx="{f(r)}" ry="{f(ry)}" fill="#2f6b45" stroke="#1d4a2f" stroke-width="1"/>'
            f'<ellipse cx="{f(x)}" cy="{f(y - ry * 0.15)}" rx="{f(r * 0.85)}" ry="{f(ry * 0.7)}" fill="#3f8256"/>'
            f'<path d="{veins}" stroke="#8fbf7a" stroke-width="0.7" fill="none" opacity="0.8"/>'
            f'<path d="{notch}" fill="url(#w)"/></g>')


def lotus(x, y, s):
    out = f'<path d="M{f(x)} {f(y + 4 * s)} Q{f(x - 3 * s)} {f(y + 30 * s)} {f(x + 2 * s)} {f(y + 60 * s)}" stroke="#2e6a3f" stroke-width="{f(2.2 * s)}" fill="none"/>'
    layers = [(-150, 30), (-30, 30), (-120, 34), (-60, 34), (-105, 38), (-75, 38), (-90, 40)]
    for ang, length in layers:
        tip = LOTUS if ang in (-90, -105, -75) else '#f0b3c0'
        out += (f'<path d="{petal_path(x, y + 6 * s, length * s, 9 * s, ang)}" fill="{tip}" stroke="#b44a63" stroke-width="{f(0.8 * s)}"/>')
        a = math.radians(ang)
        out += (f'<path d="M{f(x)} {f(y + 6 * s)} L{f(x + 0.7 * length * s * math.cos(a))} {f(y + 6 * s + 0.7 * length * s * math.sin(a))}" '
                f'stroke="#fff3f5" stroke-width="{f(0.6 * s)}" opacity="0.7"/>')
    out += f'<ellipse cx="{f(x)}" cy="{f(y + 5 * s)}" rx="{f(6 * s)}" ry="{f(3 * s)}" fill="{PEORI}" stroke="#a5731a" stroke-width="{f(0.6 * s)}"/>'
    return out


def bud(x, y, s, lean):
    return (f'<path d="M{f(x)} {f(y)} Q{f(x + lean * 6)} {f(y + 30 * s)} {f(x + lean * 3)} {f(y + 60 * s)}" stroke="#2e6a3f" stroke-width="{f(1.8 * s)}" fill="none"/>'
            f'<path d="{petal_path(x, y + 2, 22 * s, 7 * s, -90 + lean * 12)}" fill="{LOTUS}" stroke="#b44a63" stroke-width="0.8"/>'
            f'<path d="{petal_path(x, y + 2, 16 * s, 5 * s, -90 + lean * 12 - 20)}" fill="#f0b3c0" stroke="#b44a63" stroke-width="0.6"/>')


def fish(x, y, s, d):
    body = (f'<path d="M{f(x)} {f(y)} q{f(d * 10 * s)} {f(-6 * s)} {f(d * 20 * s)} 0 q{f(-d * 10 * s)} {f(6 * s)} {f(-d * 20 * s)} 0 Z" fill="{SINDOOR}" stroke="#7a2416" stroke-width="0.6"/>'
            f'<path d="M{f(x)} {f(y)} l{f(-d * 6 * s)} {f(-4 * s)} l0 {f(8 * s)} Z" fill="{SINDOOR}" stroke="#7a2416" stroke-width="0.6"/>'
            f'<circle cx="{f(x + d * 15 * s)}" cy="{f(y - 1 * s)}" r="{f(0.9 * s)}" fill="{LIME}"/>')
    return body


items = []
for (x, y, r) in [(40, 150, 34), (150, 118, 26), (250, 170, 38), (360, 128, 30), (470, 160, 34), (560, 112, 24)]:
    items.append((y, lily_pad(x, y, r)))
pads = ''.join(s for _, s in sorted(items))
fishes = fish(95, 182, 1, 1) + fish(330, 190, 0.9, -1) + fish(520, 186, 0.8, 1)
flowers = lotus(110, 50, 1.0) + lotus(300, 62, 0.85) + lotus(430, 46, 1.05) + lotus(590, 70, 0.8) + lotus(-10, 70, 0.8)
buds = bud(200, 66, 0.9, 1) + bud(520, 62, 1, -1) + bud(30, 78, 0.8, -1)
# clip to the tile so wrapped pieces meet across the seam
p += f'<clipPath id="t"><rect width="{PW}" height="{PH}"/></clipPath><g clip-path="url(#t)">'
for dx in (-PW, 0, PW):
    p += f'<g transform="translate({dx} 0)">{fishes}{pads}{buds}{flowers}</g>'
p += '</g>'
save('pichwai.svg', PW, PH, p)
