"""Génère la carte KiCad du simulateur ECG 12 dérivations (porte-modules, 2 couches, 100 x 100 mm).
À lancer avec le Python de KiCad :  "C:\\Program Files\\KiCad\\10.0\\bin\\python.exe" gen_pcb.py <dossier_projet>
"""
import os, sys
import pcbnew
from pcbnew import FromMM, VECTOR2I

OUT = os.path.abspath(sys.argv[1])
NAME = 'simulateur-ecg'
FPLIB = os.path.join(os.environ.get('KICAD10_FOOTPRINT_DIR') or r'C:\Program Files\KiCad\10.0\share\kicad\footprints')
OX, OY = 50.0, 50.0                      # origine de la carte dans la feuille
W, H = 100.0, 100.0

def P(x, y): return VECTOR2I(FromMM(OX + x), FromMM(OY + y))

board = pcbnew.BOARD()
ds = board.GetDesignSettings()
ds.SetCopperLayerCount(2)
ds.m_TrackMinWidth = FromMM(0.2)
ds.m_MinClearance = FromMM(0.2)

nets = {}
def net(name):
    if name not in nets:
        n = pcbnew.NETINFO_ITEM(board, name); board.Add(n); nets[name] = n
    return nets[name]

def place(lib, fpname, ref, value, x, y, rot=0.0):
    fp = pcbnew.FootprintLoad(os.path.join(FPLIB, lib + '.pretty'), fpname)
    if fp is None: raise SystemExit(f'empreinte introuvable : {lib}:{fpname}')
    fp.SetFPID(pcbnew.LIB_ID(lib, fpname)); fp.SetReference(ref); fp.SetValue(value)
    fp.SetPosition(P(x, y)); fp.SetOrientationDegrees(rot)
    board.Add(fp); return fp

def pad(fp, num):
    return [p for p in fp.Pads() if p.GetNumber() == str(num)]

def setnet(fp, num, name):
    for p in pad(fp, num): p.SetNet(net(name))

def at(fp, num):
    p = pad(fp, num)[0].GetPosition(); return (pcbnew.ToMM(p.x) - OX, pcbnew.ToMM(p.y) - OY)

def check(fp, num, x, y):
    ax, ay = at(fp, num)
    assert abs(ax - x) < 0.01 and abs(ay - y) < 0.01, f'{fp.GetReference()}.{num} en ({ax:.2f},{ay:.2f}) au lieu de ({x},{y})'

def track(pts, name, width=0.4, layer=pcbnew.F_Cu):
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        t = pcbnew.PCB_TRACK(board); t.SetStart(P(x1, y1)); t.SetEnd(P(x2, y2))
        t.SetWidth(FromMM(width)); t.SetLayer(layer); t.SetNet(net(name)); board.Add(t)

def text(s, x, y, size=1.2, layer=pcbnew.F_SilkS, bold=False, rot=0):
    t = pcbnew.PCB_TEXT(board); t.SetText(s); t.SetPosition(P(x, y)); t.SetLayer(layer)
    t.SetTextSize(VECTOR2I(FromMM(size), FromMM(size))); t.SetTextThickness(FromMM(size * (0.2 if bold else 0.15)))
    t.SetTextAngleDegrees(rot); board.Add(t)

def line(x1, y1, x2, y2, layer=pcbnew.F_SilkS, w=0.15):
    s = pcbnew.PCB_SHAPE(board); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetStart(P(x1, y1)); s.SetEnd(P(x2, y2))
    s.SetLayer(layer); s.SetWidth(FromMM(w)); board.Add(s)

def rect(x1, y1, x2, y2, layer=pcbnew.F_SilkS, w=0.15):
    line(x1, y1, x2, y1, layer, w); line(x2, y1, x2, y2, layer, w); line(x2, y2, x1, y2, layer, w); line(x1, y2, x1, y1, layer, w)

# ---------- contour ----------
rect(0, 0, W, H, pcbnew.Edge_Cuts, 0.1)

# ---------- U1 : ESP32 DevKitC 38 broches (empreinte maison, double rangée basse) ----------
ESP_X1, ESP_YT, ESP_YB, ESP_YB2 = 53.72, 8.0, 33.4, 30.86
J2 = ['3V3', 'EN', 'VP', 'VN', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'GND', 'IO13', 'SD2', 'SD3', 'CMD', '5V']
J3 = ['GND', 'IO23', 'IO22', 'TXD0', 'RXD0', 'IO21', 'GND', 'IO19', 'IO18', 'IO5', 'IO17', 'IO16', 'IO4', 'IO0', 'IO2', 'IO15', 'SD1', 'SD0', 'CLK']
u1 = pcbnew.FOOTPRINT(board)
u1.SetFPID(pcbnew.LIB_ID('simulateur', 'ESP32_DevKitC_38_dual'))
u1.SetReference('U1'); u1.SetValue('ESP32 DevKitC 38 broches')
u1.SetAttributes(pcbnew.FP_THROUGH_HOLE)
board.Add(u1); u1.SetPosition(P(ESP_X1, ESP_YT))
def thpad(fp, num, x, y, square=False):
    p = pcbnew.PAD(fp); p.SetNumber(str(num)); p.SetAttribute(pcbnew.PAD_ATTRIB_PTH)
    p.SetShape(pcbnew.PAD_SHAPE_RECT if square else pcbnew.PAD_SHAPE_CIRCLE)
    p.SetSize(VECTOR2I(FromMM(1.7), FromMM(1.7))); p.SetDrillSize(VECTOR2I(FromMM(1.0), FromMM(1.0)))
    p.SetLayerSet(pcbnew.PAD.PTHMask()); p.SetPosition(P(x, y)); fp.Add(p); return p
for i in range(19):
    x = ESP_X1 - i * 2.54
    thpad(u1, i + 1, x, ESP_YT, square=(i == 0))
    thpad(u1, 20 + i, x, ESP_YB, square=(i == 0))
    thpad(u1, 20 + i, x, ESP_YB2, square=(i == 0))
for i, n in enumerate(J2):
    if n in ('3V3', 'GND'): setnet(u1, i + 1, '+3V3' if n == '3V3' else 'GND')
for i, n in enumerate(J3):
    m = {'GND': 'GND', 'IO18': 'SDA_A', 'IO19': 'SCL_A', 'IO21': 'SDA_B', 'IO22': 'SCL_B'}.get(n)
    if m: setnet(u1, 20 + i, m)
# repères sérigraphie ESP32
rect(4.0, 5.0, 57.5, 36.6)
text('U1  ESP32 DevKitC (USB à gauche)', 31, 20.5, 1.3, bold=True)
text('rangée 25,4 mm', 14, 35.5, 0.9); text('rangée 22,86 mm', 31, 28.5, 0.9)
text('<- USB', 7.5, 3.2, 1.0)
for i, n in enumerate(J2):
    if n in ('3V3', 'GND'): text(n, ESP_X1 - i * 2.54, 10.6, 0.8)

# ---------- U2 / U3 : connecteurs des modules MCP4728 (câblés) ----------
HDR = ['3V3', 'GND', 'SDA', 'SCL', 'LDAC', 'VA', 'VB', 'VC', 'VD']
def header(ref, x0, bus, outs):
    fp = place('Connector_PinHeader_2.54mm', 'PinHeader_1x09_P2.54mm_Vertical', ref, 'MCP4728 module', x0, 45.0, 90)
    for k in range(9): check(fp, k + 1, x0 + 2.54 * k, 45.0)
    names = ['+3V3', 'GND', 'SDA_' + bus, 'SCL_' + bus, 'GND'] + outs
    for k, n in enumerate(names): setnet(fp, k + 1, n)
    for k, lab in enumerate(HDR): text(lab, x0 + 2.54 * k, 49.0, 0.8, rot=90)
    text(f'{ref}  MCP4728 bus {bus}', x0 + 10.2, 39.2 if bus == 'A' else 38.0, 0.9, bold=True)
    return fp
CH = ['LA', 'LL', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6']
u2 = header('U2', 3.0, 'A', ['OUT_' + c for c in CH[:4]])
u3 = header('U3', 30.0, 'B', ['OUT_' + c for c in CH[4:]])

# ---------- découplage ----------
c1 = place('Capacitor_THT', 'C_Disc_D5.0mm_W2.5mm_P2.50mm', 'C1', '100nF', 3.0, 41.5); check(c1, 2, 5.5, 41.5)
c2 = place('Capacitor_THT', 'C_Disc_D5.0mm_W2.5mm_P2.50mm', 'C2', '100nF', 30.0, 41.5, 180); check(c2, 2, 27.5, 41.5)
c3 = place('Capacitor_THT', 'CP_Radial_D5.0mm_P2.00mm', 'C3', '10uF', 60.0, 16.0); check(c3, 2, 62.0, 16.0)
for c in (c1, c2, c3): setnet(c, 1, '+3V3'); setnet(c, 2, 'GND')

# ---------- 8 voies : 22 kΩ, 100 Ω, plot électrode ----------
COLS = [7.0 + 10.16 * i for i in range(8)]
for i, (x, ch) in enumerate(zip(COLS, CH)):
    r = place('Resistor_THT', 'R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal', f'R{i+1}', '22k 1%', x, 58.0, -90)
    check(r, 2, x, 68.16)
    setnet(r, 1, 'OUT_' + ch); setnet(r, 2, 'ELEC_' + ch)
    rs = place('Resistor_THT', 'R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal', f'R{i+9}', '100 1%', x + 5.08, 68.16, -90)
    check(rs, 2, x + 5.08, 78.32)
    setnet(rs, 1, 'ELEC_' + ch); setnet(rs, 2, 'GND')
    j = place('Connector_Wire', 'SolderWire-0.5sqmm_1x01_D0.9mm_OD2.1mm', f'J{i+1}', 'Électrode ' + ch, x, 88.0)
    setnet(j, 1, 'ELEC_' + ch)
    track([(x, 68.16), (x + 5.08, 68.16)], 'ELEC_' + ch)
    track([(x, 68.16), (x, 88.0)], 'ELEC_' + ch)
    text(ch, x, 92.3, 1.4, bold=True)
for k, (x, lab) in enumerate([(88.3, 'RA'), (94.0, 'RL')]):
    j = place('Connector_Wire', 'SolderWire-0.5sqmm_1x01_D0.9mm_OD2.1mm', f'J{9+k}', 'Électrode ' + lab, x, 88.0)
    setnet(j, 1, 'GND'); text(lab, x, 92.3, 1.4, bold=True)
text('vers bornes électrodes (fil 0,5 mm²)', 50, 96.3, 1.0)

# ---------- pistes ----------
# double rangée ESP32 : relier chaque plot 22,86 utilisé à son plot 25,4
for i, n in enumerate(J3):
    if n in ('IO18', 'IO19', 'IO21', 'IO22'):
        x = ESP_X1 - i * 2.54
        track([(x, ESP_YB2), (x, ESP_YB)], {'IO18': 'SDA_A', 'IO19': 'SCL_A', 'IO21': 'SDA_B', 'IO22': 'SCL_B'}[n])
xs = lambda name: ESP_X1 - J3.index(name) * 2.54
track([(xs('IO18'), ESP_YB), (xs('IO18'), 38.0), (5.54 + 2.54, 38.0), (8.08, 45.0)], 'SDA_A')
track([(xs('IO19'), ESP_YB), (xs('IO19'), 40.0), (10.62, 40.0), (10.62, 45.0)], 'SCL_A')
track([(xs('IO21'), ESP_YB), (xs('IO21'), 41.0), (35.08, 41.0), (35.08, 45.0)], 'SDA_B')
track([(xs('IO22'), ESP_YB), (xs('IO22'), 42.5), (37.62, 42.5), (37.62, 45.0)], 'SCL_B')
# 3V3 : face arrière
B = pcbnew.B_Cu
track([(ESP_X1, ESP_YT), (56.0, ESP_YT), (56.0, 47.0), (3.0, 47.0), (3.0, 45.0)], '+3V3', 0.6, B)
track([(30.0, 47.0), (30.0, 45.0)], '+3V3', 0.6, B)
track([(56.0, 16.0), (60.0, 16.0)], '+3V3', 0.6, B)
track([(3.0, 41.5), (3.0, 45.0)], '+3V3', 0.5)
track([(30.0, 41.5), (30.0, 45.0)], '+3V3', 0.5)
# sorties U2 -> voies 1..4
u2x = [3.0 + 2.54 * k for k in range(5, 9)]
for (sx, cx, yy, ch) in zip(u2x, COLS[:4], [50.0, 52.0, 52.0, 50.0], CH[:4]):
    track([(sx, 45.0), (sx, yy), (cx, yy), (cx, 58.0)], 'OUT_' + ch)
# sorties U3 -> voies 5..8
u3x = [30.0 + 2.54 * k for k in range(5, 9)]
for (sx, cx, yy, ch) in zip(u3x, COLS[4:], [54.0, 52.0, 50.0, 48.0], CH[4:]):
    track([(sx, 45.0), (sx, yy), (cx, yy), (cx, 58.0)], 'OUT_' + ch)

# ---------- zone des modules, trous de fixation, titre ----------
rect(65.5, 7.0, 97.0, 40.0)
text('Zone de fixation des 2 modules MCP4728', 81, 10.0, 0.9)
text('(adhésif double face, câbler vers U2 / U3)', 81, 12.0, 0.8)
text('Simulateur ECG 12D', 81, 25.0, 2.0, bold=True)
text('carte v1  -  ESP32 + 2 x MCP4728', 81, 28.5, 1.0)
for i, (x, y) in enumerate([(3.5, 96.5), (96.5, 96.5), (96.5, 3.5), (60.5, 3.5)]):
    place('MountingHole', 'MountingHole_3.2mm_M3', f'H{i+1}', 'M3', x, y)

# ---------- broches libres de l'ESP32 (nommées comme dans le schéma) ----------
for p in u1.Pads():
    if p.GetNetCode() == 0:
        n = int(p.GetNumber()); nm = J2[n - 1] if n <= 19 else J3[n - 20]
        p.SetNet(net(f'unconnected-(U1-{nm}-Pad{n})'))
for i, nm in enumerate(J3):   # relier les deux rangées basses pour toutes les broches libres
    if nm not in ('GND', 'IO18', 'IO19', 'IO21', 'IO22'):
        x = ESP_X1 - i * 2.54
        track([(x, ESP_YB2), (x, ESP_YB)], f'unconnected-(U1-{nm}-Pad{20 + i})', 0.3)
c2.Reference().SetPosition(P(28.75, 38.9))
# ---------- repères masqués (textes de sérigraphie dédiés) ----------
for fp in board.GetFootprints():
    if fp.GetReference() in ('U1', 'U2', 'U3') or fp.GetReference().startswith('J') or fp.GetReference().startswith('H'):
        fp.Reference().SetVisible(False)
    fp.Value().SetVisible(False)

# ---------- plans de masse ----------
for layer in (pcbnew.F_Cu, pcbnew.B_Cu):
    z = pcbnew.ZONE(board); z.SetLayer(layer); z.SetNet(net('GND'))
    z.SetLocalClearance(FromMM(0.3)); z.SetMinThickness(FromMM(0.25))
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
    z.SetThermalReliefGap(FromMM(0.4)); z.SetThermalReliefSpokeWidth(FromMM(0.5))
    o = z.Outline(); o.NewOutline()
    for (x, y) in [(0.5, 0.5), (W - 0.5, 0.5), (W - 0.5, H - 0.5), (0.5, H - 0.5)]: o.Append(FromMM(OX + x), FromMM(OY + y))
    board.Add(z)
pcbnew.ZONE_FILLER(board).Fill(board.Zones())

os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, NAME + '.kicad_pcb')
board.Save(path)
# empreinte maison dans la bibliothèque du projet
lib = os.path.join(OUT, 'simulateur.pretty'); os.makedirs(lib, exist_ok=True)
fp = pcbnew.FOOTPRINT(u1); fp.SetPosition(VECTOR2I(0, 0)); fp.SetOrientationDegrees(0)
io = pcbnew.PCB_IO_MGR.FindPlugin(pcbnew.PCB_IO_MGR.KICAD_SEXP)
io.FootprintSave(lib, fp)
print('OK', path, 'nets', len(nets))
