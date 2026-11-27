"""Dense all-over patterns for Raahgir's section grounds.

    ogee jaal ........ Mughal and Rajput textile lattice of onion-arch cells, a buta in each
    chintz ........... Sanganeri/Bagru meandering floral vine on a cream ground
    paisley .......... Kashmiri and Rajasthani keri (buta), dense and colourful
    damask ........... the same buta tonal on deep maroon, edged in gold
    blue tile ........ Jaipur blue-pottery tiles, cobalt and turquoise rosettes in diamonds
    kinari ........... a narrow saree-border strip for the top edge of cards

Every tile is seamless: anything crossing an edge is drawn again on the other side.
Usage: python3 patterns.py OUT_DIR
"""
import math
import os
import random
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)


def f(v):
    return f'{v:.2f}'.rstrip('0').rstrip('.')


def save(name, w, h, body, defs=''):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
           f'<defs><clipPath id="t"><rect width="{w}" height="{h}"/></clipPath>{defs}</defs>'
           f'<g clip-path="url(#t)">{body}</g></svg>\n')
    with open(os.path.join(OUT, name), 'w') as fh:
        fh.write(svg)
    print(f'{name}: {len(svg) // 1024} KB')


def wrap(w, h, body):
    """Repeat a drawing on all eight neighbours so it tiles without seams."""
    return ''.join(f'<g transform="translate({dx * w} {dy * h})">{body}</g>' for dx in (-1, 0, 1) for dy in (-1, 0, 1))


def petal(cx, cy, length, width, angle):
    a = math.radians(angle)
    tip = (cx + length * math.cos(a), cy + length * math.sin(a))
    n = (-math.sin(a), math.cos(a))
    mid = (cx + 0.5 * length * math.cos(a), cy + 0.5 * length * math.sin(a))
    return (f'M{f(cx)} {f(cy)} Q{f(mid[0] + n[0] * width)} {f(mid[1] + n[1] * width)} {f(tip[0])} {f(tip[1])} '
            f'Q{f(mid[0] - n[0] * width)} {f(mid[1] - n[1] * width)} {f(cx)} {f(cy)}Z')


def flower(cx, cy, r, petals, fill, stroke, centre, sw=0.6, rot=0):
    p = ''.join(f'<path d="{petal(cx, cy, r, r * 0.45, rot + i * 360 / petals)}"/>' for i in range(petals))
    return (f'<g fill="{fill}" stroke="{stroke}" stroke-width="{sw}">{p}</g>'
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r * 0.28)}" fill="{centre}" stroke="{stroke}" stroke-width="{sw}"/>')


def round_flower(cx, cy, r, petals, fill, stroke, centre, sw=0.6):
    """A rounded five or six petal flower, as cut on a printing block."""
    pr = r * 0.48
    p = ''.join(f'<circle cx="{f(cx + r * 0.55 * math.cos(math.radians(i * 360 / petals - 90)))}" '
                f'cy="{f(cy + r * 0.55 * math.sin(math.radians(i * 360 / petals - 90)))}" r="{f(pr)}"/>' for i in range(petals))
    return (f'<g fill="{fill}" stroke="{stroke}" stroke-width="{sw}">{p}</g>'
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r * 0.32)}" fill="{centre}" stroke="{stroke}" stroke-width="{sw}"/>')


# ------------------------------------------------------------------------------------------
# The buta (paisley). Drawn upright, about 40 units tall, centred on the origin.
BUTA = ('M0 20 C-15 20 -20 3 -11 -9 C-5 -17 7 -21 12 -15 C15 -11 12 -6 7.5 -8.5 '
        'C14 -1 15 20 0 20Z')


def buta(x, y, s, rot, body, rim, inner, accent, line, flip=False, dots=None):
    sx = -s if flip else s
    t = f'translate({f(x)} {f(y)}) rotate({rot}) scale({f(sx)} {f(s)})'
    g = f'<g transform="{t}">'
    g += f'<path d="{BUTA}" fill="{body}" stroke="{line}" stroke-width="1.4"/>'
    g += f'<path d="{BUTA}" fill="none" stroke="{rim}" stroke-width="0.9" transform="translate(-0.6 1.6) scale(0.86)"/>'
    for i in range(11):
        ang = math.radians(195 + i * 23)
        px, py = -1.2 + 12.5 * math.cos(ang), 4.5 + 12.5 * math.sin(ang)
        g += f'<path d="{petal(px, py, 4.2, 1.5, math.degrees(ang))}" fill="{accent}" stroke="{line}" stroke-width="0.35"/>'
    g += f'<path d="{BUTA}" fill="{inner}" stroke="{line}" stroke-width="0.9" transform="translate(-1 4) scale(0.58)"/>'
    g += f'<path d="{BUTA}" fill="none" stroke="{rim}" stroke-width="0.6" stroke-dasharray="1 1.2" transform="translate(-1.2 5.4) scale(0.46)"/>'
    # a flower inside the belly of the buta, leaves either side
    g += f'<path d="{petal(-4, 12, 9, 2.6, -150)}" fill="{rim}"/><path d="{petal(-1, 12, 9, 2.6, -30)}" fill="{rim}"/>'
    g += round_flower(-2.4, 6.5, 6.5, 5, accent, line, rim, 0.6)
    # the beaded outline every printer adds
    dc = dots or rim
    for i in range(14):
        tt = i / 13
        ang = math.radians(200 + tt * 230)
        g += f'<circle cx="{f(-1 + 17.5 * math.cos(ang))}" cy="{f(4 + 17.5 * math.sin(ang))}" r="0.95" fill="{dc}"/>'
    g += '</g>'
    return g


# ------------------------------------------------------------------------------------------
# 1. Ogee jaal: onion-arch lattice with a buta in every cell
def ogee(name, cells, band, line, motifs, W=46, P=124, scale=1.0, bg=None):
    A = W / 2
    TW, TH = 2 * W, 3 * P

    def curve(k, y):
        return k * W + A * math.sin(2 * math.pi * y / P + k * math.pi)

    body = ''
    if bg:
        body += f'<rect x="{-TW}" y="{-TH}" width="{3 * TW}" height="{3 * TH}" fill="{bg}"/>'
    # cells: between curve k and k+1, from one touch point to the next
    cell_draw = ''
    motif_draw = ''
    seeds = ''
    for k in range(-1, 3):
        # touch points where the two curves meet: sin(2πy/P + kπ) = 1
        phase = k * math.pi
        ys = sorted(((math.pi / 2 - phase) / (2 * math.pi) + n) * P for n in range(-5, 9))
        for i in range(len(ys) - 1):
            y0, y1 = ys[i], ys[i + 1]
            if y1 < -P or y0 > 4 * P:
                continue
            n = 48
            left = [(curve(k, y0 + (y1 - y0) * t / n), y0 + (y1 - y0) * t / n) for t in range(n + 1)]
            right = [(curve(k + 1, y1 - (y1 - y0) * t / n), y1 - (y1 - y0) * t / n) for t in range(n + 1)]
            ring = left + right
            cx = (k + 0.5) * W
            cy = (y0 + y1) / 2
            # neighbouring cells always differ: colour by the cell's diagonal
            col = k % 2
            row = round((y0 + y1) / 2 / P - 0.25 * col) % 3
            idx = (col + 2 * row) % len(cells)
            cell_draw += f'<polygon points="{' '.join(f'{f(x)},{f(y)}' for x, y in ring)}" fill="{cells[idx]}"/>'
            # an inner outline, a painter's second line inside the cell
            inner = ' '.join(f'{f(cx + (x - cx) * 0.8)},{f(cy + (y - cy) * 0.86)}' for x, y in ring)
            cell_draw += f'<polygon points="{inner}" fill="none" stroke="{band}" stroke-width="0.8" stroke-dasharray="2.4 1.6" opacity="0.85"/>'
            # seed dots, printed with a pin block
            for gx in range(-3, 4):
                for gy in range(-5, 6):
                    sx, sy = cx + gx * 9 + (4.5 if gy % 2 else 0), cy + gy * 9
                    seeds += f'<circle cx="{f(sx)}" cy="{f(sy)}" r="0.75" fill="{band}" opacity="0.35"/>'
            motif_draw += motifs[idx % len(motifs)](cx, cy, (col + row) % 2 == 0)
            # small flowers in the narrow tips above and below
            for ty in (y0 + 0.17 * (y1 - y0), y1 - 0.17 * (y1 - y0)):
                motif_draw += round_flower(cx, ty, 5.2, 5, band, line, cells[(idx + 1) % len(cells)], 0.5)
    lines = ''
    for k in range(-1, 4):
        pts = ' '.join(f'{f(curve(k, y))},{f(y)}' for y in [(-P) + j * 3 for j in range(int(5 * P / 3) + 2)])
        lines += f'<polyline points="{pts}" fill="none" stroke="{line}" stroke-width="7"/>'
        lines += f'<polyline points="{pts}" fill="none" stroke="{band}" stroke-width="4.4"/>'
        lines += f'<polyline points="{pts}" fill="none" stroke="{line}" stroke-width="0.9" stroke-dasharray="0.1 3.4" stroke-linecap="round"/>'
    # a small rosette where the arches meet
    knots = ''
    for k in range(-1, 3):
        phase = k * math.pi
        for n in range(-2, 6):
            y = ((math.pi / 2 - phase) / (2 * math.pi) + n) * P
            x = curve(k, y)
            knots += flower(x, y, 6.5, 8, band, line, cells[0], 0.6)
    save(name, TW, TH, cell_draw + seeds + motif_draw + lines + knots)


def buta_motif(body, rim, inner, accent, line, size=1.0):
    def draw(cx, cy, flip):
        return buta(cx + (3 if flip else -3), cy + 3, 1.7 * size, 0, body, rim, inner, accent, line, flip)
    return draw


def spray_motif(petals, leaf, stem, line, centre, size=1.0):
    """A flowering plant (gul-buta): three flowers on a stem with leaves, as in Mughal jaals."""
    def draw(cx, cy, flip):
        s = size
        g = f'<path d="M{f(cx)} {f(cy + 26 * s)} C{f(cx - 3 * s)} {f(cy + 10 * s)} {f(cx + 3 * s)} {f(cy)} {f(cx)} {f(cy - 10 * s)}" stroke="{stem}" stroke-width="1.6" fill="none"/>'
        for (dx, dy, ang) in [(-1, 14, 200), (1, 14, -20), (-1, 4, 215), (1, 4, -35)]:
            g += f'<path d="{petal(cx + dx * s, cy + dy * s, 12 * s, 3.6 * s, ang)}" fill="{leaf}" stroke="{line}" stroke-width="0.6"/>'
        g += flower(cx, cy - 14 * s, 8.5 * s, 8, petals, line, centre, 0.6)
        g += round_flower(cx - 10 * s, cy - 2 * s, 6 * s, 5, centre, line, petals, 0.5)
        g += round_flower(cx + 10 * s, cy - 2 * s, 6 * s, 5, centre, line, petals, 0.5)
        return g
    return draw


# Royal: brick red, olive and sage cells with cream bands, as on old Mughal chintz
INK = '#2a1d15'
ogee('jaal-royal.svg',
     cells=['#8e2c1d', '#4a4a24', '#5f8577'],
     band='#efdcb0', line=INK,
     motifs=[buta_motif('#d6a63e', '#f3e3bd', '#2f5f57', '#b8341f', INK),
             buta_motif('#b8341f', '#f3e3bd', '#d6a63e', '#2f5f57', INK),
             spray_motif('#e9b44c', '#9db37a', '#efdcb0', INK, '#b8341f', 1.35)])

# Bottle green and gold: tonal, quiet enough to sit behind cream cards
ogee('jaal-green.svg',
     cells=['#1f3b2c', '#244530', '#1a3426'],
     band='#b98f3e', line='#132419',
     motifs=[spray_motif('#c9a14e', '#3f6a4c', '#a58340', '#132419', '#e3c47a', 1.35),
             buta_motif('#2c5039', '#c9a14e', '#1f3b2c', '#c9a14e', '#132419', 0.95)])


# ------------------------------------------------------------------------------------------
# 2. Chintz: a meandering flowering vine on cream (page ground)
def chintz(name, size=200, opacity=0.6, seed=11):
    """Dense wandering vines: each a chain of curves that turns at random, flowering at every turn."""
    random.seed(seed)
    S = size
    stem, leaves = '#7b7233', ['#6f8a46', '#3f6e5a', '#8b9a52']
    flowers = [('#b5382a', '#e9b44c'), ('#2f5d8a', '#f1e2b8'), ('#c9962e', '#b5382a'), ('#a33a58', '#f1e2b8'), ('#b5382a', '#f1e2b8')]
    g = ''
    for v in range(9):
        x, y = random.uniform(0, S), random.uniform(0, S)
        heading = random.uniform(0, 360)
        d = f'M{f(x)} {f(y)}'
        for step in range(5):
            heading += random.uniform(-70, 70)
            length = random.uniform(22, 32)
            nx, ny = x + length * math.cos(math.radians(heading)), y + length * math.sin(math.radians(heading))
            bend = random.choice([-1, 1]) * random.uniform(6, 12)
            mx = (x + nx) / 2 - bend * math.sin(math.radians(heading))
            my = (y + ny) / 2 + bend * math.cos(math.radians(heading))
            d += f' Q{f(mx)} {f(my)} {f(nx)} {f(ny)}'
            # two leaves at the bend
            g += f'<path d="{petal(mx, my, random.uniform(8, 11), 3.2, heading + 120)}" fill="{random.choice(leaves)}"/>'
            g += f'<path d="{petal(mx, my, random.uniform(8, 11), 3.2, heading - 60)}" fill="{random.choice(leaves)}"/>'
            x, y = nx, ny
            col, cen = random.choice(flowers)
            r = random.uniform(5, 8)
            if step == 4 or random.random() < 0.55:
                if random.random() < 0.55:
                    g += round_flower(x, y, r, random.choice([5, 6]), col, '#4a3222', cen, 0.45)
                else:
                    g += flower(x, y, r + 1, 8, col, '#4a3222', cen, 0.4, random.uniform(0, 40))
            else:
                g += f'<path d="{petal(x, y, 6.5, 2.4, heading)}" fill="{col}" stroke="#4a3222" stroke-width="0.4"/>'
        g = f'<path d="{d}" fill="none" stroke="{stem}" stroke-width="1.2"/>' + g
    for _ in range(40):
        g += f'<circle cx="{f(random.uniform(0, S))}" cy="{f(random.uniform(0, S))}" r="1" fill="{random.choice(["#b5382a", "#2f5d8a", "#c9962e"])}"/>'
    save(name, S, S, f'<g opacity="{opacity}">{wrap(S, S, g)}</g>')


chintz('chintz.svg')


# ------------------------------------------------------------------------------------------
# 3. Paisley all-over, half-drop repeat, gaps filled with flowers and dots
def paisley(name, bg, palette, line, rim, dots, size=120, tonal=False):
    S = size
    g = f'<rect x="{-S}" y="{-S}" width="{3 * S}" height="{3 * S}" fill="{bg}"/>'
    m = ''
    # scrolling vines behind the butas
    vine = rim if not tonal else line
    for (x0, y0) in [(0, 0), (S / 2, S / 2)]:
        m += (f'<path d="M{f(x0 - 10)} {f(y0 + 60)} C{f(x0 + 20)} {f(y0 + 40)} {f(x0 + 30)} {f(y0 + 80)} {f(x0 + 60)} {f(y0 + 60)}" '
              f'fill="none" stroke="{vine}" stroke-width="1" opacity="0.7"/>')
    placements = [(30, 32, -30, False), (90, 92, 150, True), (90, 30, 30, True), (30, 92, 210, False)]
    for i, (x, y, rot, flip) in enumerate(placements):
        body, inner, accent = palette[i % len(palette)]
        m += buta(x, y, 1.55, rot, body, rim, inner, accent, line, flip, dots)
    for (x, y, c) in [(60, 61, 0), (0, 61, 1), (60, 1, 1), (0, 1, 0)]:
        body, inner, accent = palette[c]
        m += flower(x, y, 11, 8, accent, line, rim, 0.6, 22.5)
        m += flower(x, y, 6, 8, body, line, rim, 0.5)
    for (x, y, c) in [(60, 22, 2), (60, 100, 0), (0, 22, 1), (0, 100, 2), (30, 61, 1), (90, 61, 2)]:
        body, inner, accent = palette[c % len(palette)]
        m += round_flower(x, y, 6, 5, accent, line, rim, 0.5)
    random.seed(4)
    for _ in range(36):
        x, y = random.uniform(0, S), random.uniform(0, S)
        m += f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(random.uniform(0.8, 1.4))}" fill="{dots}" opacity="{0.55 if tonal else 0.9}"/>'
    save(name, S, S, g + wrap(S, S, m))


paisley('paisley.svg', bg='#16405a',
        palette=[('#c8432a', '#e9b44c', '#2a8a8a'), ('#e9b44c', '#2a8a8a', '#c8432a'), ('#2a8a8a', '#c8432a', '#e9b44c')],
        line='#0d2333', rim='#f3e3bd', dots='#e9b44c')

paisley('damask.svg', bg='#6e1d14',
        palette=[('#7f251a', '#6a1a12', '#8f3022'), ('#86281c', '#6e1d14', '#9a3626')],
        line='#c39436', rim='#a8452f', dots='#c39436', tonal=True)


# ------------------------------------------------------------------------------------------
# 4. Jaipur blue-pottery tiles: diamonds of cobalt and turquoise rosettes on white
def blue_tiles(name, S=96):
    cobalt, turq, white, brown = '#1f3f8f', '#2a9a9a', '#f7f3ea', '#5a3a1e'
    g = f'<rect x="{-S}" y="{-S}" width="{3 * S}" height="{3 * S}" fill="{white}"/>'
    m = ''
    for (cx, cy) in [(S / 2, S / 2), (0, 0)]:
        r = S / 2
        m += (f'<polygon points="{f(cx)},{f(cy - r)} {f(cx + r)},{f(cy)} {f(cx)},{f(cy + r)} {f(cx - r)},{f(cy)}" '
              f'fill="{white}" stroke="{cobalt}" stroke-width="3"/>')
        m += (f'<polygon points="{f(cx)},{f(cy - r + 6)} {f(cx + r - 6)},{f(cy)} {f(cx)},{f(cy + r - 6)} {f(cx - r + 6)},{f(cy)}" '
              f'fill="none" stroke="{turq}" stroke-width="1.2"/>')
        # rosette: cobalt petals, turquoise inner ring, white eye
        m += ''.join(f'<path d="{petal(cx, cy, 22, 6.5, i * 45 + 22.5)}" fill="{cobalt}" stroke="{brown}" stroke-width="0.4"/>' for i in range(8))
        m += ''.join(f'<path d="{petal(cx, cy, 17, 5, i * 45)}" fill="{turq}" stroke="{white}" stroke-width="0.7"/>' for i in range(8))
        m += f'<circle cx="{f(cx)}" cy="{f(cy)}" r="6" fill="{white}" stroke="{cobalt}" stroke-width="1.6"/><circle cx="{f(cx)}" cy="{f(cy)}" r="2.2" fill="#c8432a"/>'
        # leaves in the corners of the diamond
        for a in (0, 90, 180, 270):
            ra = math.radians(a)
            lx, ly = cx + 32 * math.cos(ra), cy + 32 * math.sin(ra)
            m += f'<path d="{petal(lx, ly, 9, 3, a + 180)}" fill="{turq}"/>'
            m += f'<circle cx="{f(lx)}" cy="{f(ly)}" r="1.8" fill="{cobalt}"/>'
    save(name, S, S, g + wrap(S, S, m))


blue_tiles('bluetile.svg')


# ------------------------------------------------------------------------------------------
# 5. Kinari: a narrow saree border for the top edge of cards
def kinari(name):
    W, H = 28, 10
    g = f'<rect width="{W}" height="{H}" fill="#8e2a20"/>'
    g += f'<rect width="{W}" height="1.4" fill="#c39436"/><rect y="{H - 1.4}" width="{W}" height="1.4" fill="#c39436"/>'
    g += f'<path d="M0 5 L7 2.4 L14 5 L21 2.4 L28 5 M0 5 L7 7.6 L14 5 L21 7.6 L28 5" stroke="#e6c36f" stroke-width="0.6" fill="none"/>'
    g += round_flower(7, 5, 3.4, 5, '#f3e3bd', '#5e1a0f', '#d9a12b', 0.3)
    g += f'<circle cx="21" cy="5" r="1.3" fill="#2a8a8a" stroke="#f3e3bd" stroke-width="0.4"/>'
    g += f'<circle cx="0" cy="5" r="0.8" fill="#f3e3bd"/><circle cx="14" cy="5" r="0.8" fill="#f3e3bd"/><circle cx="28" cy="5" r="0.8" fill="#f3e3bd"/>'
    save(name, W, H, g)


kinari('kinari.svg')
