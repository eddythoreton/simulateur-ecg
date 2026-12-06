"""Génère le schéma KiCad (.kicad_sch), la bibliothèque de symboles du projet et les tables de bibliothèques.
Usage : python gen_sch.py <dossier_projet> <dossier_symboles_kicad>
Les liaisons sont faites par étiquettes de net posées sur chaque broche (même nom = même liaison)."""
import os, sys, uuid, re

OUT, SYMDIR = os.path.abspath(sys.argv[1]), sys.argv[2]
NAME = 'simulateur-ecg'
U = lambda: str(uuid.uuid4())
ROOT = U()

# ---------- mini lecteur de S-expressions ----------
def parse(s):
    toks = re.findall(r'\(|\)|"(?:[^"\\]|\\.)*"|[^\s()]+', s)
    stack, cur = [], []
    for t in toks:
        if t == '(': stack.append(cur); cur = []
        elif t == ')': last = cur; cur = stack.pop(); cur.append(last)
        else: cur.append(t)
    return cur[0]
def dump(e):
    return '(' + ' '.join(dump(x) if isinstance(x, list) else x for x in e) + ')' if isinstance(e, list) else e
def q(s): return '"' + s.replace('\\', '\\\\').replace('"', '\\"') + '"'

def libsym(lib, name):
    tree = parse(open(os.path.join(SYMDIR, lib + '.kicad_sym'), encoding='utf-8').read())
    for e in tree:
        if isinstance(e, list) and e[0] == 'symbol' and e[1] == q(name):
            ext = [x for x in e if isinstance(x, list) and x[0] == 'extends']
            if ext: raise SystemExit(f'{lib}:{name} hérite d\'un autre symbole, non géré')
            e = [x for x in e]; e[1] = q(f'{lib}:{name}'); return e
    raise SystemExit(f'symbole introuvable {lib}:{name}')

def pins_of(sym):
    """[(numéro, x, y, angle)] en coordonnées symbole (y vers le haut)."""
    out = []
    def walk(e):
        for x in e:
            if isinstance(x, list):
                if x[0] == 'pin':
                    at = next(y for y in x if isinstance(y, list) and y[0] == 'at')
                    num = next(y for y in x if isinstance(y, list) and y[0] == 'number')[1].strip('"')
                    out.append((num, float(at[1]), float(at[2]), float(at[3]) if len(at) > 3 else 0.0))
                else: walk(x)
    walk(sym); return out

# ---------- symboles du projet ----------
J2 = ['3V3', 'EN', 'VP', 'VN', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'GND', 'IO13', 'SD2', 'SD3', 'CMD', '5V']
J3 = ['GND', 'IO23', 'IO22', 'TXD0', 'RXD0', 'IO21', 'GND', 'IO19', 'IO18', 'IO5', 'IO17', 'IO16', 'IO4', 'IO0', 'IO2', 'IO15', 'SD1', 'SD0', 'CLK']
HDR = ['3V3', 'GND', 'SDA', 'SCL', 'LDAC', 'VA', 'VB', 'VC', 'VD']
FONT = '(effects (font (size 1.27 1.27)))'
def custom_symbol(name, ref, left, right, w=12.7):
    n = max(len(left), len(right)); h = (n + 1) * 2.54
    top = h / 2
    body = [f'(symbol {q(name + "_0_1")} (rectangle (start {-w/2} {top}) (end {w/2} {-top}) (stroke (width 0.254) (type default)) (fill (type background))))']
    pins = []
    for i, (num, nm) in enumerate(left):
        y = top - 2.54 * (i + 1)
        pins.append(f'(pin passive line (at {-w/2 - 2.54} {y:.2f} 0) (length 2.54) (name {q(nm)} {FONT}) (number {q(str(num))} {FONT}))')
    for i, (num, nm) in enumerate(right):
        y = top - 2.54 * (i + 1)
        pins.append(f'(pin passive line (at {w/2 + 2.54} {y:.2f} 180) (length 2.54) (name {q(nm)} {FONT}) (number {q(str(num))} {FONT}))')
    return (f'(symbol {q(name)} (in_bom yes) (on_board yes)'
            f' (property "Reference" {q(ref)} (at 0 {top + 1.27} 0) {FONT})'
            f' (property "Value" {q(name)} (at 0 {-top - 1.27} 0) {FONT})'
            f' (property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))'
            f' (property "Datasheet" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))'
            f' {" ".join(body)} (symbol {q(name + "_1_1")} {" ".join(pins)}))')
esp = custom_symbol('ESP32_DevKitC', 'U', [(i + 1, n) for i, n in enumerate(J2)], [(20 + i, n) for i, n in enumerate(J3)], 15.24)
mcp = custom_symbol('MCP4728_module', 'U', [(i + 1, n) for i, n in enumerate(HDR[:5])], [(6 + i, n) for i, n in enumerate(HDR[5:])], 10.16)
open(os.path.join(OUT, 'simulateur.kicad_sym'), 'w', encoding='utf-8').write(
    f'(kicad_symbol_lib (version 20231120) (generator "simulateur") {esp} {mcp})\n')
proj_syms = {s[1].strip('"'): s for s in parse(open(os.path.join(OUT, 'simulateur.kicad_sym'), encoding='utf-8').read())[3:]}

def projsym(name):
    s = [x for x in proj_syms[name]]; s[1] = q('simulateur:' + name); return s

LIB = {
    'R': libsym('Device', 'R'), 'C': libsym('Device', 'C'), 'CP': libsym('Device', 'C_Polarized'),
    'W': libsym('Connector', 'Conn_01x01_Pin'), 'H': libsym('Mechanical', 'MountingHole'),
    'ESP': projsym('ESP32_DevKitC'), 'MCP': projsym('MCP4728_module'),
}
FP = {
    'R': 'Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal', 'C': 'Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P2.50mm',
    'CP': 'Capacitor_THT:CP_Radial_D5.0mm_P2.00mm', 'W': 'Connector_Wire:SolderWire-0.5sqmm_1x01_D0.9mm_OD2.1mm',
    'H': 'MountingHole:MountingHole_3.2mm_M3', 'ESP': 'simulateur:ESP32_DevKitC_38_dual',
    'MCP': 'Connector_PinHeader_2.54mm:PinHeader_1x09_P2.54mm_Vertical',
}

items = []
def label(name, x, y, ang):
    just = {0: 'left', 180: 'right', 90: 'left', 270: 'right'}[ang]
    items.append(f'(global_label {q(name)} (shape passive) (at {x:.2f} {y:.2f} {ang}) (fields_autoplaced yes) (effects (font (size 1.27 1.27)) (justify {just})) (uuid {q(U())})'
                 f' (property "Intersheetrefs" "${{INTERSHEET_REFS}}" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide)))')
def nc(x, y): items.append(f'(no_connect (at {x:.2f} {y:.2f}) (uuid {q(U())}))')

def put(kind, ref, value, x, y, netmap, rot=0):
    """netmap : {numéro_broche: nom_de_net}  ; broches absentes = non connectées."""
    pins = pins_of(LIB[kind])
    items.append(
        f'(symbol (lib_id {LIB[kind][1]}) (at {x} {y} {rot}) (unit 1) (exclude_from_sim no) (in_bom {"no" if kind in ("W", "H") else "yes"}) (on_board yes) (dnp no) (uuid {q(U())})'
        f' (property "Reference" {q(ref)} (at {x} {y - 3.5} 0) {FONT})'
        f' (property "Value" {q(value)} (at {x} {y + 3.5} 0) {FONT})'
        f' (property "Footprint" {q(FP[kind])} (at {x} {y} 0) (effects (font (size 1.27 1.27)) hide))'
        f' (property "Datasheet" "" (at {x} {y} 0) (effects (font (size 1.27 1.27)) hide))'
        + ''.join(f' (pin {q(p[0])} (uuid {q(U())}))' for p in pins)
        + f' (instances (project {q(NAME)} (path {q("/" + ROOT)} (reference {q(ref)}) (unit 1)))))')
    import math
    for num, px, py, ang in pins:
        a = math.radians(rot)
        rx, ry = px * math.cos(a) - py * math.sin(a), px * math.sin(a) + py * math.cos(a)
        ax, ay = round(x + rx, 2), round(y - ry, 2)
        pa = (ang + rot) % 360
        lab_ang = {0: 180, 180: 0, 90: 270, 270: 90}[int(pa)]
        if num in netmap: label(netmap[num], ax, ay, lab_ang)
        else: nc(ax, ay)

# ESP32
esp_nets = {'1': '+3V3', '14': 'GND', '20': 'GND', '26': 'GND', '28': 'SDA_A', '27': 'SCL_A', '25': 'SDA_B', '22': 'SCL_B'}
put('ESP', 'U1', 'ESP32 DevKitC 38 broches', 60.96, 88.9, esp_nets)
CH = ['LA', 'LL', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6']
for ref, bus, outs, y in (('U2', 'A', CH[:4], 66.04), ('U3', 'B', CH[4:], 111.76)):
    m = {'1': '+3V3', '2': 'GND', '3': 'SDA_' + bus, '4': 'SCL_' + bus, '5': 'GND'}
    for k, c in enumerate(outs): m[str(6 + k)] = 'OUT_' + c
    put('MCP', ref, 'MCP4728 module', 132.08, y, m)
for i, c in enumerate(CH):
    y = 50.8 + 15.24 * i
    put('R', f'R{i+1}', '22k 1%', 190.5, y, {'1': 'OUT_' + c, '2': 'ELEC_' + c}, 90)
    put('R', f'R{i+9}', '100 1%', 215.9, y + 5.08, {'1': 'ELEC_' + c, '2': 'GND'})
    put('W', f'J{i+1}', 'Électrode ' + c, 241.3, y, {'1': 'ELEC_' + c}, 180)
put('W', 'J9', 'Électrode RA', 241.3, 50.8 + 15.24 * 8, {'1': 'GND'}, 180)
put('W', 'J10', 'Électrode RL', 241.3, 50.8 + 15.24 * 9, {'1': 'GND'}, 180)
put('C', 'C1', '100nF', 50.8, 154.94, {'1': '+3V3', '2': 'GND'})
put('C', 'C2', '100nF', 63.5, 154.94, {'1': '+3V3', '2': 'GND'})
put('CP', 'C3', '10uF', 76.2, 154.94, {'1': '+3V3', '2': 'GND'})
for i in range(4): put('H', f'H{i+1}', 'M3', 50.8 + 12.7 * i, 180.34, {})

items.append(f'(text "Simulateur ECG 12 dérivations — carte v1. Les liaisons sont faites par étiquettes : même nom = même liaison. U2/U3 = connecteurs des modules MCP4728 câblés." (exclude_from_sim no) (at 30.48 25.4 0) (effects (font (size 2 2)) (justify left bottom)) (uuid {q(U())}))')

libs = ' '.join(dump(LIB[k]) for k in LIB)
sch = (f'(kicad_sch (version 20231120) (generator "eeschema") (generator_version "8.0") (uuid {q(ROOT)}) (paper "A3")'
       f' (title_block (title "Simulateur ECG 12 dérivations") (rev "1") (comment 1 "ESP32 + 2 x MCP4728, diviseurs 22k/100"))'
       f' (lib_symbols {libs}) ' + ' '.join(items) +
       f' (sheet_instances (path "/" (page "1"))))\n')
open(os.path.join(OUT, NAME + '.kicad_sch'), 'w', encoding='utf-8').write(sch)
open(os.path.join(OUT, 'sym-lib-table'), 'w').write('(sym_lib_table (version 7) (lib (name "simulateur")(type "KiCad")(uri "${KIPRJMOD}/simulateur.kicad_sym")(options "")(descr "Simulateur ECG")))\n')
open(os.path.join(OUT, 'fp-lib-table'), 'w').write('(fp_lib_table (version 7) (lib (name "simulateur")(type "KiCad")(uri "${KIPRJMOD}/simulateur.pretty")(options "")(descr "Simulateur ECG")))\n')
print('OK schéma', len(items), 'éléments')
