"""Foto satelital y relieve del mapa. Uso: python satelite.py <carpeta con escenas .npy> <borde del casco .json> <alrededores.npy>
Foto: Copernicus Sentinel-2 (escenas 18NWK sin nubes, proyectadas a EPSG:3857 en
-74.66,4.12,-74.16,4.53 a 9.55 m por punto). Relieve: AWS Terrain Tiles (SRTM).
Requiere: numpy, scipy, pillow."""
import glob, io, json, math, os, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
O, S, E, N = -74.66, 4.12, -74.16, 4.53
R = 6378137 * math.pi
mx = lambda lo: lo * R / 180
my = lambda la: math.log(math.tan((90 + la) * math.pi / 360)) * 6378137
esc = [np.load(f) for f in sorted(glob.glob(sys.argv[1] + "/S2*.npy"))]
base = next(i for i, f in enumerate(sorted(glob.glob(sys.argv[1] + "/S2*.npy"))) if "20240123" in f)
lum = np.stack([e.astype("float32").mean(0) for e in esc])
lum[lum == 0] = 999
orden = np.argsort(lum, 0)[1]  # el segundo más oscuro casi nunca es nube
limpio = np.stack([np.take_along_axis(np.stack([e[b] for e in esc]), orden[None], 0)[0] for b in range(3)]).astype("float32")
del lum
b = esc[base].astype("float32"); dif = nd.gaussian_filter(b.mean(0) - limpio.mean(0), 3)
nube = nd.binary_dilation((dif > 45) & (b.min(0) > 95), iterations=3); nube = nd.binary_opening(nube, iterations=4)
nube = nd.gaussian_filter(nd.binary_dilation(nube, iterations=28).astype("float32"), 9)
vacio = nd.binary_dilation(b.sum(0) == 0, iterations=3)
nube[vacio] = 1
im = b * (1 - nube) + limpio * nube
def color(im):
    im = np.clip(im / 255, 0, 1) ** .72 * 1.12; g = im.mean(0, keepdims=True); im = g + (im - g) * 1.18; im[0] *= 1.02; im[2] *= .97
    return (np.clip(im, 0, 1) * 255).astype("uint8").transpose(1, 2, 0)
foto = Image.fromarray(color(im)).filter(ImageFilter.UnsharpMask(1.6, 90, 2))
borde = np.pad(im.max(0) > 4, 1); borde = nd.distance_transform_edt(nd.binary_erosion(borde, iterations=3)[::4, ::4])
borde = Image.fromarray((np.clip(borde / 45, 0, 1) * 255).astype("uint8")).resize(foto.size, Image.BILINEAR); foto.putalpha(borde)  # se funde con los alrededores
foto.resize((foto.width // 4, foto.height // 4)).save("/tmp/foto.png")
x0, y1 = mx(O), my(N); res = (mx(E) - mx(O)) / foto.width
LEJOS = (-75.05, 3.70, -73.75, 4.95)
def rango(z, caja=(O, S, E, N)):
    n = 2 ** z; t = 2 * R / n; O, S, E, N = caja
    return range(int((mx(O) + R) / t), int((mx(E) + R) / t) + 1), range(int((R - my(N)) / t), int((R - my(S)) / t) + 1), t
total = 0; SOLO = len(sys.argv) > 4  # cuarto dato: rehacer solo el relieve
if not SOLO: shutil.rmtree(AQUI + "/s", ignore_errors=True)
shutil.rmtree(AQUI + "/r", ignore_errors=True)
for z in () if SOLO else range(11, 15):
    xs, ys, t = rango(z)
    for x in xs:
        for y in ys:
            c = [(-R + x * t - x0) / res, (y1 - (R - y * t)) / res]; k = t / res
            if z == 14 and (c[0] < -k * .5 or c[1] < -k * .5): pass
            q = foto.transform((256, 256), Image.AFFINE, (k / 256, 0, c[0], 0, k / 256, c[1]), Image.BICUBIC) if z > 12 else foto.crop([round(v) for v in (c[0], c[1], c[0] + k, c[1] + k)]).resize((256, 256), Image.LANCZOS)
            a = np.array(q); 
            if a[..., 3].max() < 3: continue
            if a[..., 3].min() > 252: a = a[..., :3]
            os.makedirs(f"{AQUI}/s/{z}/{x}", exist_ok=True); f = f"{AQUI}/s/{z}/{x}/{y}.webp"
            Image.fromarray(a).save(f, quality=74, method=5); total += os.path.getsize(f)
print("foto", total // 1024, "KB")
# Alrededores (carpeta l), para pantallas altas y el horizonte.
if not SOLO:
    a = Image.fromarray(color(np.load(sys.argv[3]).astype("float32"))); lx, ly = mx(LEJOS[0]), my(LEJOS[3]); lr = (mx(LEJOS[2]) - lx) / a.width; peso = 0
    shutil.rmtree(AQUI + "/l", ignore_errors=True)
    for z in (8, 9, 10):
        vx, vy, t = rango(z, LEJOS); k = t / lr
        for x in vx:
            for y in vy:
                c = [(-R + x * t - lx) / lr, (ly - (R - y * t)) / lr]; q = np.array(a.crop([round(v) for v in (c[0], c[1], c[0] + k, c[1] + k)]).resize((256, 256), Image.BICUBIC))
                q[q.sum(2) < 9] = (46, 58, 38); os.makedirs(f"{AQUI}/l/{z}/{x}", exist_ok=True); f = f"{AQUI}/l/{z}/{x}/{y}.webp"
                Image.fromarray(q).save(f, quality=72, method=5); peso += os.path.getsize(f)
    print("alrededores", peso // 1024, "KB")
# Relieve: se mide desde la altura del casco urbano, que queda plano para que
# casas, calles y logos no se descuadren. Alrededor sube y baja como es.
def baja(p):
    d = subprocess.run(["curl", "-s", "--fail", "-m", "25", f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/{p[0]}/{p[1]}.png"], capture_output=True).stdout
    a = np.array(Image.open(io.BytesIO(d)).convert("RGB")).astype("float32"); return p, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
xs, ys, t = rango(12, LEJOS); xs = range(xs[0] // 8 * 8, xs[-1] // 8 * 8 + 8); ys = range(ys[0] // 8 * 8, ys[-1] // 8 * 8 + 8)
G = np.zeros((len(ys) * 256, len(xs) * 256), "float32")
with ThreadPoolExecutor(10) as ex:
    for (x, y), a in ex.map(baja, [(x, y) for x in xs for y in ys]): G[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = a
from PIL import ImageDraw
casco = json.load(open(sys.argv[2])); m = Image.new("L", G.shape[::-1])
ImageDraw.Draw(m).polygon([((mx(lo) + R) / t * 256 - xs[0] * 256, (R - my(la)) / t * 256 - ys[0] * 256) for lo, la in casco], fill=1)
dentro = nd.binary_dilation(np.array(m) > 0, iterations=8); base = float(np.median(G[dentro]))
lejos = np.clip(nd.distance_transform_edt(~dentro) * t / 256 / 2600, 0, 1); lejos = lejos * lejos * (3 - 2 * lejos)
G = np.round((nd.gaussian_filter(G, .8) - base) * lejos).astype("int32") + 32768
print("altura del casco", round(base), "m"); peso = 0
for z in range(11, 8, -1):
    k = 2 ** (12 - z); vx, vy, _ = rango(z, LEJOS)
    for y in range(ys[0] // k, ys[-1] // k + 1):
        for x in range(xs[0] // k, xs[-1] // k + 1):
            if x not in vx or y not in vy: continue
            q = G[(y * k - ys[0]) * 256:((y + 1) * k - ys[0]) * 256:1, (x * k - xs[0]) * 256:((x + 1) * k - xs[0]) * 256].reshape(256, k, 256, k).mean((1, 3)).round().astype("int32")
            a = np.stack([q >> 8, q & 255, q * 0], -1).astype("uint8")
            os.makedirs(f"{AQUI}/r/{z}/{x}", exist_ok=True); f = f"{AQUI}/r/{z}/{x}/{y}.webp"
            Image.fromarray(a).save(f, lossless=True, method=6, exact=True); peso += os.path.getsize(f)
print("relieve", peso // 1024, "KB")
