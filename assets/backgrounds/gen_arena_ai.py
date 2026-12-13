# Πίστα AI-generated-Universe: «Νέο-Έντο» — synthwave ουρανός, ριγέ ήλιος, Φούτζι,
# νέον τόρι, παγόδες με φωτισμένα παράθυρα, φανάρια, πέταλα σακούρας και νέον πλέγμα δαπέδου.
import cairocffi as cairo, math, random
W, H = 1920, 1080
random.seed(7)
s = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); c = cairo.Context(s)
HZ = int(H * .62)  # ορίζοντας

def rgb(h, a=1): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) / 255 for i in (0, 2, 4)) + (a,)
def lin(x0, y0, x1, y1, stops):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    for o, col in stops: g.add_color_stop_rgba(o, *col)
    return g
def glow(path_fn, col, width, layers=6):
    for i in range(layers, 0, -1):
        c.save(); path_fn(); c.set_source_rgba(*col[:3], .07 * (layers - i + 1) / layers)
        c.set_line_width(width + i * 6); c.stroke(); c.restore()
    c.save(); path_fn(); c.set_source_rgba(*col[:3], 1); c.set_line_width(width); c.stroke(); c.restore()

# ουρανός
c.set_source(lin(0, 0, 0, HZ, [(0, rgb('#0b0624')), (.45, rgb('#2a0d4f')), (.78, rgb('#8a1f6e')), (1, rgb('#ff7a3d'))]))
c.rectangle(0, 0, W, HZ); c.fill()
# αστέρια
for _ in range(260):
    x, y = random.uniform(0, W), random.uniform(0, HZ * .6); r = random.choice([.6, .9, 1.3, 1.8])
    c.arc(x, y, r, 0, 2 * math.pi); c.set_source_rgba(1, 1, 1, random.uniform(.3, .9)); c.fill()
# ριγέ ήλιος
sx, sy, sr = W * .5, HZ - 40, 300
g = cairo.RadialGradient(sx, sy, sr * .9, sx, sy, sr * 1.9)
g.add_color_stop_rgba(0, *rgb('#ff4fa0', .45)); g.add_color_stop_rgba(1, *rgb('#ff4fa0', 0))
c.set_source(g); c.arc(sx, sy, sr * 1.9, 0, 2 * math.pi); c.fill()
c.save(); c.arc(sx, sy, sr, 0, 2 * math.pi); c.clip()
c.set_source(lin(0, sy - sr, 0, sy + sr * .3, [(0, rgb('#ffe066')), (.55, rgb('#ff8a3d')), (1, rgb('#ff2e88'))])); c.paint()
for i in range(9):  # κενά ριγών
    y = sy - sr * .62 + i * 30; c.rectangle(sx - sr, y, 2 * sr, 4 + i * 2.2); c.set_operator(cairo.OPERATOR_CLEAR); c.fill(); c.set_operator(cairo.OPERATOR_OVER)
c.restore()
# ξαναγεμίζουμε τα κενά με ουρανό (το CLEAR άφησε διαφάνεια)
bg = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); b = cairo.Context(bg)
b.set_source(lin(0, 0, 0, HZ, [(0, rgb('#0b0624')), (.45, rgb('#2a0d4f')), (.78, rgb('#8a1f6e')), (1, rgb('#ff7a3d'))])); b.paint()
b.set_source_surface(s); b.paint(); s, c = bg, b

# Φούτζι
def fuji():
    c.move_to(W * .08, HZ); c.line_to(W * .30, HZ - 330); c.curve_to(W * .33, HZ - 352, W * .37, HZ - 352, W * .40, HZ - 330); c.line_to(W * .62, HZ); c.close_path()
fuji(); c.set_source(lin(0, HZ - 350, 0, HZ, [(0, rgb('#3b1a6b')), (1, rgb('#14082e'))])); c.fill()
c.move_to(W * .30, HZ - 330); c.curve_to(W * .33, HZ - 352, W * .37, HZ - 352, W * .40, HZ - 330)
for k in range(8): c.line_to(W * .40 - k * W * (.10/7), HZ - 262 + (k % 2) * 28)
c.close_path(); c.set_source_rgba(*rgb('#e9e4ff', .92)); c.fill()
glow(fuji, rgb('#22e1ff'), 2, 4)

# πόλη/παγόδες (σιλουέτες με νέον παράθυρα)
def pagoda(x, base, w, floors):
    y = base
    for f in range(floors):
        fw = w * (1 - f * .13); fh = 46 - f * 3
        c.rectangle(x - fw * .32, y - fh, fw * .64, fh); c.set_source_rgba(*rgb('#0d0620')); c.fill()
        for k in range(3):
            c.rectangle(x - fw * .22 + k * fw * .17, y - fh * .7, fw * .09, fh * .4); c.set_source_rgba(*rgb('#ffcc55', .85)); c.fill()
        c.move_to(x - fw * .62, y - fh); c.curve_to(x - fw * .4, y - fh - 6, x - fw * .2, y - fh - 22, x, y - fh - 26)
        c.curve_to(x + fw * .2, y - fh - 22, x + fw * .4, y - fh - 6, x + fw * .62, y - fh); c.close_path(); c.set_source_rgba(*rgb('#120830')); c.fill()
        c.move_to(x - fw * .62, y - fh); c.line_to(x + fw * .62, y - fh); c.set_source_rgba(*rgb('#ff3fb4', .9)); c.set_line_width(2.5); c.stroke()
        y -= fh + 22
    c.move_to(x, y + 22); c.line_to(x, y - 40); c.set_source_rgba(*rgb('#120830')); c.set_line_width(5); c.stroke()
for x in range(0, W, 46):  # χαμηλά κτίρια
    h = random.randint(40, 150)
    if W * .4 < x < W * .6: h = random.randint(20, 60)
    c.rectangle(x, HZ - h, 44, h); c.set_source_rgba(*rgb('#100728')); c.fill()
    for yy in range(HZ - h + 10, HZ - 8, 16):
        for xx in (x + 8, x + 22, x + 34):
            if random.random() < .35:
                c.rectangle(xx, yy, 5, 7); c.set_source_rgba(*rgb(random.choice(['#22e1ff', '#ff3fb4', '#ffcc55']), .9)); c.fill()
pagoda(W * .80, HZ, 230, 5); pagoda(W * .93, HZ, 150, 3); pagoda(W * .66, HZ, 120, 3)

# νέον πινακίδες με kanji
def sign(x, y, txt, col, size):
    c.select_font_face('Noto Serif CJK JP', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD); c.set_font_size(size)
    for i in range(7, 0, -1):
        c.move_to(x, y); c.text_path(txt); c.set_source_rgba(*col[:3], .06); c.set_line_width(i * 5); c.stroke()
    c.move_to(x, y); c.text_path(txt); c.set_source_rgba(*col[:3], 1); c.fill()
    c.move_to(x, y); c.text_path(txt); c.set_source_rgba(1, 1, 1, .55); c.set_line_width(1.2); c.stroke()
sign(W * .06, HZ - 190, '天', rgb('#22e1ff'), 120)
sign(W * .83, 210, '龍', rgb('#ff3fb4'), 110)

# νέον τόρι πάνω στον ορίζοντα
def torii():
    tx, tw, top = W * .5, 380, HZ - 250
    c.move_to(tx - tw * .62, top); c.curve_to(tx - tw * .2, top + 14, tx + tw * .2, top + 14, tx + tw * .62, top)
    c.move_to(tx - tw * .48, top + 52); c.line_to(tx + tw * .48, top + 52)
    c.move_to(tx - tw * .33, top + 8); c.line_to(tx - tw * .36, HZ)
    c.move_to(tx + tw * .33, top + 8); c.line_to(tx + tw * .36, HZ)
    c.move_to(tx, top + 12); c.line_to(tx, top + 52)
glow(torii, rgb('#ff2e4d'), 7, 7)

# δάπεδο: νέον πλέγμα σε προοπτική
c.set_source(lin(0, HZ, 0, H, [(0, rgb('#1a0636')), (1, rgb('#05010f'))])); c.rectangle(0, HZ, W, H - HZ); c.fill()
vx = W / 2
for i in range(-30, 31):
    def ln(i=i): c.move_to(vx + i * 8, HZ); c.line_to(vx + i * 150, H)
    c.save(); ln(); c.set_source_rgba(*rgb('#ff3fb4', .55)); c.set_line_width(1.6); c.stroke(); c.restore()
for k in range(1, 16):
    t = (k / 15) ** 2.1; y = HZ + t * (H - HZ)
    c.move_to(0, y); c.line_to(W, y); c.set_source_rgba(*rgb('#22e1ff', .25 + .5 * t)); c.set_line_width(1 + 2 * t); c.stroke()
c.set_source(lin(0, HZ, 0, HZ + 60, [(0, rgb('#ff7a3d', .55)), (1, rgb('#ff7a3d', 0))])); c.rectangle(0, HZ, W, 60); c.fill()

# αιωρούμενα φανάρια
for _ in range(16):
    x, y, r = random.uniform(40, W - 40), random.uniform(80, HZ - 120), random.uniform(10, 22)
    g = cairo.RadialGradient(x, y, 0, x, y, r * 4); g.add_color_stop_rgba(0, *rgb('#ffb347', .55)); g.add_color_stop_rgba(1, *rgb('#ffb347', 0))
    c.set_source(g); c.arc(x, y, r * 4, 0, 2 * math.pi); c.fill()
    c.save(); c.translate(x, y); c.scale(1, 1.3); c.arc(0, 0, r, 0, 2 * math.pi); c.restore()
    c.set_source_rgba(*rgb('#ff8c2a')); c.fill()
    c.rectangle(x - r * .5, y - r * 1.35, r, 3); c.rectangle(x - r * .5, y + r * 1.25, r, 3); c.set_source_rgba(*rgb('#3a1205')); c.fill()

# πέταλα σακούρας
for _ in range(90):
    x, y, r, a = random.uniform(0, W), random.uniform(0, H), random.uniform(4, 10), random.uniform(0, math.pi)
    c.save(); c.translate(x, y); c.rotate(a); c.scale(1, .55); c.arc(0, 0, r, 0, 2 * math.pi); c.restore()
    c.set_source_rgba(*rgb(random.choice(['#ffb7d5', '#ff8fc0', '#ffd6e7']), random.uniform(.5, .9))); c.fill()

s.write_to_png('arena-ai.png')
