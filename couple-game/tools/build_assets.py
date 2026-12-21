"""Bakes the MakeHuman source data into the small binaries the game loads.

  pip download anny==0.6.2 --no-deps      (unzip it: CC0 MPFB2 body, targets, Mixamo rig)
  npm pack makehuman-data@0.0.2           (untar it: skins, hair, clothes)
  python3 tools/build_assets.py <anny dir> <makehuman-data dir> assets

You only need this to change the assets; the output is committed.
Body triangles that every outfit covers are dropped, and the torso part of the
skin textures is blurred flat, so there is no nude model in the output.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ANNY, MHD, OUT = Path(sys.argv[1]), Path(sys.argv[2]) / 'public/data', Path(sys.argv[3])
MP = ANNY / 'anny/data/mpfb2'
FU = ANNY / 'anny/data/faceunits01/targets/faceunits'
OUT.mkdir(parents=True, exist_ok=True)
NV = 19158
S = 0.1  # decimetres -> metres


class Pack:
    """Several typed arrays in one gzip file, described by a JSON header."""
    def __init__(self): self.parts, self.head, self.n = [], {}, 0

    def add(self, name, arr, **meta):
        b = arr.tobytes()
        self.head[name] = dict(o=self.n, n=int(arr.size), t=arr.dtype.name, **meta)
        b += b'\0' * (-len(b) % 4)
        self.parts.append(b); self.n += len(b)

    def save(self, path, **extra):
        h = json.dumps(dict(arrays=self.head, **extra), separators=(',', ':')).encode()
        h += b' ' * (-len(h) % 4)
        raw = np.uint32(len(h)).tobytes() + h + b''.join(self.parts)
        Path(path).write_bytes(gzip.compress(raw, 9, mtime=0))
        print(f'{Path(path).name:28} {Path(path).stat().st_size/1024:8.0f} KB')


# ------------------------------------------------------------------ base mesh
V, VT, F, grp, group_verts = [], [], [], '', {}
for line in open(MP / '3dobjs/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt': VT.append([float(x) for x in p[1:3]])
    elif p[0] == 'g': grp = p[1]
    elif p[0] == 'f':
        c = [[int(x) - 1 for x in q.split('/')[:2]] for q in p[1:]]
        group_verts.setdefault(grp, set()).update(a for a, _ in c)
        if grp == 'body': F.append(c)
V, VT = np.array(V), np.array(VT)
assert len(V) == NV


def target(path):
    d = np.zeros((NV, 3))
    op = gzip.open if str(path).endswith('.gz') else open
    with op(path, 'rt') as f:
        for line in f:
            p = line.split()
            if len(p) == 4 and p[0] != '#': d[int(p[0])] += [float(x) for x in p[1:]]
    return d


def T(rel): return target(MP / 'targets' / (rel + '.target.gz'))


body = Pack()


def add_target(name, d, dense=False):
    d = d * S
    if dense: idx = None
    else:
        idx = np.where(np.abs(d).max(1) > 2e-5)[0]; d = d[idx]
    scale = max(np.abs(d).max(), 1e-6) / 32767
    body.add('t:' + name, np.round(d / scale).astype('<i2'), s=float(scale))
    if idx is not None: body.add('i:' + name, idx.astype('<u2'))


for g in ('female', 'male'):
    U = lambda age, m, w: T(f'macrodetails/universal-{g}-{age}-{m}muscle-{w}weight')
    u0, uo = U('young', 'average', 'average'), U('old', 'average', 'average')
    races = ('caucasian', 'african', 'asian')
    young = [T(f'macrodetails/{r}-{g}-young') for r in races]
    old = [T(f'macrodetails/{r}-{g}-old') for r in races]
    ideal = T(f'macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions') * .6
    for r, y in zip(races, young): add_target(f'{g}.{r}', V + y + u0 + ideal, True)
    add_target(f'{g}.old', np.mean(old, 0) - np.mean(young, 0) + uo - u0, True)
    for k, m, w in (('weight+', 'average', 'max'), ('weight-', 'average', 'min'),
                    ('muscle+', 'max', 'average'), ('muscle-', 'min', 'average')):
        add_target(f'{g}.{k}', U('young', m, w) - u0, True)
    for k, h in (('height+', 'max'), ('height-', 'min')):
        add_target(f'{g}.{k}', T(f'macrodetails/height/{g}-young-averagemuscle-averageweight-{h}height'), True)


def both(n): return T(n.replace('*', 'l')) + T(n.replace('*', 'r'))


for s in ('oval', 'round', 'square', 'rectangular', 'triangular', 'invertedtriangular', 'diamond'):
    add_target('head.' + s, T('head/head-' + s))
for name, inc, dec in [
    ('shoulders', 'torso/measure-shoulder-dist-incr', 'torso/measure-shoulder-dist-decr'),
    ('waist', 'torso/measure-waist-circ-incr', 'torso/measure-waist-circ-decr'),
    ('jaw', 'chin/chin-width-incr', 'chin/chin-width-decr'),
    ('chin', 'chin/chin-height-incr', 'chin/chin-height-decr'),
    ('cheekbones', 'cheek/*-cheek-bones-incr', 'cheek/*-cheek-bones-decr'),
    ('cheeks', 'cheek/*-cheek-volume-incr', 'cheek/*-cheek-volume-decr'),
    ('noseWidth', 'nose/nose-scale-horiz-incr', 'nose/nose-scale-horiz-decr'),
    ('noseLength', 'nose/nose-scale-vert-incr', 'nose/nose-scale-vert-decr'),
    ('noseBridge', 'nose/nose-hump-incr', 'nose/nose-hump-decr'),
    ('noseTip', 'nose/nose-point-up', 'nose/nose-point-down'),
    ('eyeSize', 'eyes/*-eye-scale-incr', 'eyes/*-eye-scale-decr'),
    ('eyeTilt', 'eyes/*-eye-corner2-up', 'eyes/*-eye-corner2-down'),
    ('eyeSpacing', 'eyes/*-eye-trans-out', 'eyes/*-eye-trans-in'),
    ('browAngle', 'eyebrows/eyebrows-angle-up', 'eyebrows/eyebrows-angle-down'),
    ('mouthWidth', 'mouth/mouth-scale-horiz-incr', 'mouth/mouth-scale-horiz-decr'),
    ('upperLip', 'mouth/mouth-upperlip-volume-incr', 'mouth/mouth-upperlip-volume-decr'),
    ('lowerLip', 'mouth/mouth-lowerlip-volume-incr', 'mouth/mouth-lowerlip-volume-decr'),
    ('ears', 'ears/*-ear-scale-incr', 'ears/*-ear-scale-decr'),
]:
    f = (lambda n: both(n) if '*' in n else T(n))
    add_target(name + '+', f(inc)); add_target(name + '-', f(dec))

fu = lambda *ns: sum(target(FU / (n + '.target')) for n in ns)
EXPR = dict(
    blinkL=fu('eyeBlinkLeft'), blinkR=fu('eyeBlinkRight'),
    smile=fu('mouthSmileLeft', 'mouthSmileRight') + .6 * fu('cheekSquintLeft', 'cheekSquintRight'),
    jaw=fu('jawOpen'), pucker=fu('mouthPucker'),
    browUp=fu('browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'),
    browDown=fu('browDownLeft', 'browDownRight'), frown=fu('mouthFrownLeft', 'mouthFrownRight'))
for k, d in EXPR.items(): add_target('x.' + k, d)

# ------------------------------------------------------------------ skeleton
rig = json.load(open(MP / 'rigs/standard/rig.mixamo.json'))['bones']
short = lambda n: n.replace('mixamorig:', '')
order = []


def visit(n):
    order.append(n)
    for c, b in rig.items():
        if b.get('parent') == n: visit(c)


for n, b in rig.items():
    if not b.get('parent'): visit(n)


def ref(e):
    if e['strategy'] == 'CUBE': return sorted(group_verts.get(e['cube_name']) or CUBES[e['cube_name']])
    return e['vertex_indices']


CUBES = {}
g_ = ''
for line in open(MP / '3dobjs/base.obj'):
    if line.startswith('g '): g_ = line.split()[1]
    elif line.startswith('f ') and g_.startswith('joint'):
        CUBES.setdefault(g_, set()).update(int(q.split('/')[0]) - 1 for q in line.split()[1:])
bones = [dict(name=short(n), parent=order.index(rig[n]['parent']) if rig[n].get('parent') else -1,
              head=ref(rig[n]['head']), tail=ref(rig[n]['tail'])) for n in order]
head = next(i for i, b in enumerate(bones) if b['name'] == 'Head')
for side, g in (('Left', 'helper-l-eye'), ('Right', 'helper-r-eye')):
    r = sorted(map(int, group_verts.get(g, []) or []))
    vg = json.load(open(MP / 'mesh_metadata/basemesh_vertex_groups.json'))[g]
    r = [i for a, b in vg for i in range(a, b + 1)]
    bones.append(dict(name=side + 'Eye', parent=head, head=r, tail=r))

W = np.zeros((NV, len(bones)), 'f4')
for n, l in json.load(open(MP / 'rigs/standard/weights.mixamo.json'))['weights'].items():
    bi = order.index(n)
    for i, w in l: W[i, bi] = w
for k in (-2, -1):
    W[bones[k]['head']] = 0; W[bones[k]['head'], k] = 1


def top4(w):
    ix = np.argsort(-w, 1)[:, :4]
    ww = np.take_along_axis(w, ix, 1); s = ww.sum(1, keepdims=True); s[s == 0] = 1
    return ix.astype('u1'), np.round(ww / s * 255).astype('u1')


# ------------------------------------------------------------------ proxies
def load(kind, name):
    f = next(iter(sorted((MHD / 'proxies' / kind / name).glob('*.json'))))
    d = json.load(open(f)); m = d['metadata']
    uv = np.array(d['uvs'][0], 'f4').reshape(-1, 2)
    tris, i, fs = [], 0, d['faces']
    while i < len(fs):
        t = fs[i]; assert t in (10, 11), t
        n = 4 if t & 1 else 3
        v, u = fs[i + 1:i + 1 + n], fs[i + 2 + n:i + 2 + 2 * n]
        c = list(zip(v, u))
        if len({*v}) >= 3:
            tris.append(c[:3])
            if n == 4: tris.append([c[0], c[2], c[3]])
        i += 2 + 2 * n
    return dict(dir=f.parent, meta=m, uv=uv, tris=tris, refs=np.array(d['ref_vIdxs']),
                w=np.array(d['weights'], 'f4'), off=np.array(d['offsets'], 'f4') * S,
                dele=np.array(m['deleteVerts'][:NV], bool), mat=(d['materials'] or [{}])[0])


def split(tris, uv):
    """(vertex, uv) corners -> unique render vertices."""
    seen, idx = {}, []
    for t in tris:
        for c in t: idx.append(seen.setdefault(tuple(c), len(seen)))
    keys = np.array(list(seen))
    return keys[:, 0].astype('<u2'), uv[keys[:, 1]].astype('<f4'), np.array(idx, '<u2')


credits = []


def save_proxy(id, p, kind):
    pk = Pack(); src, uv, idx = split(p['tris'], p['uv'])
    pk.add('refs', p['refs'].astype('<u2')); pk.add('w', p['w'].astype('<f4')); pk.add('off', p['off'].astype('<f4'))
    pk.add('src', src); pk.add('uv', uv); pk.add('index', idx)
    pk.add('del', np.where(p['dele'][:13380])[0].astype('<u2'))
    pk.save(OUT / f'{id}.bin')
    l = p['meta'].get('license', {})
    credits.append(dict(id=id, kind=kind, source=p['meta'].get('name'), author=l.get('author', ''), license=l.get('license', '')))


def tex(src, out, size=512, q=88, gain=1):
    im = Image.open(src); im = im.convert('RGBA' if 'A' in im.getbands() or im.mode == 'P' else 'RGB')
    if im.mode == 'RGBA' and im.getextrema()[3][0] > 250: im = im.convert('RGB')
    if max(im.size) != size: im = im.resize((size, size), Image.LANCZOS)
    if gain != 1:
        a = np.array(im).astype('f4'); a[..., :3] = np.clip(a[..., :3] * gain + 6, 0, 255); im = Image.fromarray(a.astype('u1'), im.mode)
    im.save(OUT / out, quality=q, method=4)


def gray_tex(src, out, level=150, contrast=34):
    """Neutral-colour strands, so the game can tint them any colour."""
    a = np.array(Image.open(src).convert('RGBA')).astype('f4')
    l = a[..., :3] @ [.3, .59, .11]; m = a[..., 3] > 60
    mu, sd = l[m].mean(), max(l[m].std(), 4)
    l = np.clip(level + (l - mu) / sd * contrast, 20, 255)
    im = np.dstack([l, l, l, a[..., 3]]).astype('u1')
    Image.fromarray(im, 'RGBA').save(OUT / out, quality=86, method=4)


OUTFITS = {
    'female': [('burgundy', 'F_Dress_01', 'Burgundy dress'), ('summer', 'F_Dress_02', 'Summer dress'),
               ('party', 'F_Dress_03', 'Party dress'), ('elegant_f', 'female_elegantsuit01', 'Blouse & skirt'),
               ('teejeans_f', 'female_casualsuit01', 'Tee & jeans'), ('teeshorts', 'female_casualsuit02', 'Tee & shorts')],
    'male': [('suit', 'male_elegantsuit01', 'Suit & tie'), ('shirt', 'male_casualsuit01', 'Shirt & jeans'),
             ('striped', 'male_casualsuit03', 'Striped shirt'), ('jacket', 'male_casualsuit05', 'Jacket'),
             ('tee', 'male_casualsuit04', 'Tee & jeans'), ('whitetee', 'male_casualsuit06', 'White tee')]}
SHOES = [('sneakers', 'shoes05', 'White sneakers'), ('trainers', 'shoes06', 'Blue trainers'),
         ('leather', 'shoes01', 'Brown leather'), ('dress_shoes', 'shoes03', 'Black dress shoes')]
HAIR = [('long', 'long01', 'Long'), ('ponytail', 'ponytail01', 'Ponytail'), ('bob', 'bob01', 'Bob'),
        ('straightbob', 'bob02', 'Straight bob'), ('braid', 'Braid01', 'Side braid'), ('afro', 'afro01', 'Afro'),
        ('short1', 'short01', 'Textured crop'), ('short2', 'short02', 'Classic short'),
        ('short3', 'short03', 'Side part'), ('short4', 'short04', 'Buzz')]
man = dict(outfits={}, shoes=[], hair=[], eyes=[])
hidden = None
for g, l in OUTFITS.items():
    man['outfits'][g] = []
    for id, src, label in l:
        p = load('clothes', src); save_proxy(id, p, 'outfit')
        hidden = p['dele'] if hidden is None else hidden & p['dele']
        t = p['dir'] / p['mat']['mapDiffuse']; tex(t, id + '.webp', gain=4 if id == 'burgundy' else 1)
        n = p['mat'].get('mapNormal')
        if n: tex(p['dir'] / n, id + '_n.webp')
        man['outfits'][g].append(dict(id=id, label=label, normal=bool(n), whole=src.startswith('F_Dress')))
for id, src, label in SHOES:
    p = load('clothes', src); save_proxy(id, p, 'shoes'); tex(p['dir'] / p['mat']['mapDiffuse'], id + '.webp', 256)
    man['shoes'].append(dict(id=id, label=label))
for id, src, label in HAIR:
    p = load('hair', src); save_proxy('hair_' + id, p, 'hair'); gray_tex(p['dir'] / p['mat']['mapDiffuse'], f'hair_{id}.webp', *((120, 12) if id == 'afro' else ()))
    man['hair'].append(dict(id=id, label=label))
p = load('clothes', 'glasses'); save_proxy('glasses', p, 'glasses'); tex(p['dir'] / p['mat']['mapDiffuse'], 'glasses.webp', 256)
p = load('eyes', 'Low-Poly'); save_proxy('eyes', p, 'eyes')
for f in sorted((p['dir'] / 'textures').glob('*_eye.png')):
    id = f.name[:-8]; tex(f, f'eye_{id}.webp', 256); man['eyes'].append(id)
p = load('eyebrows', 'eyebrow005'); save_proxy('brows_a', p, 'brows'); gray_tex(p['dir'] / 'textures/eyebrow005.png', 'brows_a.webp', 90)
p = load('eyebrows', 'eyebrow012'); save_proxy('brows_b', p, 'brows'); gray_tex(p['dir'] / 'textures/eyebrow012.png', 'brows_b.webp', 90)
p = load('eyelashes', 'eyelashes02'); save_proxy('lashes', p, 'lashes'); tex(p['dir'] / 'textures/eyelashes02.png', 'lashes.webp', 256)
p = load('teeth', 'Teeth_Base'); save_proxy('teeth', p, 'teeth'); tex(p['dir'] / 'textures/teeth.png', 'teeth.webp', 256)

# ------------------------------------------------------------------ body mesh, minus what clothes always cover
print('always covered verts:', hidden.sum())


def uv_mask(*names, grow=9):
    m = np.zeros((512, 512), 'u1')
    for n in names:
        m |= np.array(Image.open(MP / f'textures/mpfb_{n}.jpg').convert('L').resize((512, 512), Image.LANCZOS))
    return np.array(Image.fromarray((m > 40).astype('u1') * 255).filter(ImageFilter.MaxFilter(grow)))


private = uv_mask('genitals', 'crotch', 'aureolae')


def is_private(c):
    x, y = np.mean([VT[t] for _, t in c], 0)
    return private[min(511, int((1 - y) * 512)), min(511, int(x * 512))] > 0


tris = []
for c in F:
    if all(hidden[a] for a, _ in c) or is_private(c): continue
    tris.append(c[:3])
    if len(c) == 4: tris.append([c[0], c[2], c[3]])
src, uv, idx = split(tris, VT)
body.add('src', src); body.add('uv', uv); body.add('index', idx)
si, sw = top4(W); body.add('skinIndex', si); body.add('skinWeight', sw)
body.save(OUT / 'body.bin', bones=bones)

# ------------------------------------------------------------------ skins
bn = [b['name'] for b in bones]
torso = W[:, [bn.index(b) for b in ('Hips', 'Spine', 'Spine1', 'Spine2')]].sum(1) + .5 * W[:, [bn.index(b) for b in ('LeftUpLeg', 'RightUpLeg')]].sum(1)
hipsY = V[bones[0]['head']].mean(0)[1]; chestY = V[bones[bn.index('Spine2')]['head']].mean(0)[1]
legs = W[:, [bn.index(b) for b in ('LeftUpLeg', 'RightUpLeg')]].sum(1)
cover = ((torso > .5) & (V[:, 1] < chestY + .55)) | ((legs > .3) & (V[:, 1] > hipsY - 2.2))
N = 512
mask = Image.new('L', (N, N)); dr = ImageDraw.Draw(mask)
for c in F:
    if all(cover[a] for a, _ in c): dr.polygon([(VT[t][0] * N, (1 - VT[t][1]) * N) for _, t in c], fill=255)
# anything no body face uses (leftover atlas patches) goes flat too
used = Image.new('L', (N, N)); du = ImageDraw.Draw(used)
for c in F:
    if not is_private(c): du.polygon([(VT[t][0] * N, (1 - VT[t][1]) * N) for _, t in c], fill=255)
unused = 255 - np.array(used.filter(ImageFilter.MaxFilter(5)))
mask = Image.fromarray(np.maximum(np.maximum(np.array(mask), private), unused))
mask = np.array(mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(3))).astype('f4')[..., None] / 255
SK = dict(female_light='young_caucasian_female/textures/young_lightskinned_female_diffuse2.png',
          female_dark='young_african_female/textures/young_darkskinned_female_diffuse.png',
          male_light='young_caucasian_male/textures/young_lightskinned_male_diffuse2.png',
          male_dark='young_african_male/textures/young_darkskinned_male_diffuse.png')
man['skins'] = {}
for id, f in SK.items():
    im = np.array(Image.open(MHD / 'skins' / f).convert('RGB').resize((N, N))).astype('f4')
    avg = (im * mask).sum((0, 1)) / mask.sum()
    im = im * (1 - mask) + avg * mask
    Image.fromarray(im.astype('u1')).resize((1024, 1024), Image.LANCZOS).save(OUT / f'skin_{id}.webp', quality=90, method=4)
    man['skins'][id] = [round(float(x)) for x in avg]
lips = Image.open(MP / 'textures/mpfb_lips.jpg').convert('L').resize((512, 512), Image.LANCZOS)
print('lips mask range', lips.getextrema())
lips.save(OUT / 'lips.webp', quality=80)
man['credits'] = credits
(OUT / 'manifest.json').write_text(json.dumps(man, indent=1))
print('total MB', sum(f.stat().st_size for f in OUT.iterdir()) / 1e6)
