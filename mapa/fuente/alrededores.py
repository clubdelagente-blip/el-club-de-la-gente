"""Descarga la foto de los alrededores (poca resolución) para satelite.py.
Uso: python alrededores.py <salida .npy>. Requiere rasterio."""
import sys, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from scipy import ndimage as nd
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.warp import transform_bounds
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="30")
B = transform_bounds("EPSG:4326", "EPSG:3857", -75.05, 3.70, -73.75, 4.95); W = 1900; H = round(W * (B[3] - B[1]) / (B[2] - B[0]))
def una(q):
    f, c, d, s = q
    try:
        with rasterio.open(f"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/18/N/{c}/{d[:4]}/{int(d[4:6])}/{s}_18N{c}_{d}_0_L2A/TCI.tif", overview_level=2) as r, \
             WarpedVRT(r, crs="EPSG:3857", transform=from_bounds(*B, W, H), width=W, height=H, resampling=Resampling.average, nodata=0) as v: return q, v.read()
    except Exception as e: print(q, str(e)[:120]); return q, np.zeros((3, H, W), "uint8")
L = [(i, c, d, s) for i, (d, s) in enumerate((("20240123", "S2B"), ("20260810", "S2B"), ("20250122", "S2C"))) for c in ("WK", "WL", "XK", "XL", "VK", "VL")]
with ThreadPoolExecutor(9) as ex: R = dict(ex.map(una, L))
# Se arma desde el centro: cada foto se iguala en color con lo ya puesto y se funde en el borde.
def tapa(o, q, hueco):
    q = q.astype("float32"); hay = q.sum(0) > 0; c = hay & (o.sum(0) > 0) & (q.max(0) < 170) & (o.max(0) < 170)
    if c.sum() > 2000:
        for b in range(3):
            g = np.clip(o[b][c].std() / max(q[b][c].std(), 1), .7, 1.4); q[b] = np.where(hay, np.clip((q[b] - q[b][c].mean()) * g + o[b][c].mean(), 1, 255), 0)
    p = np.where(hay, hueco, 0); return o * (1 - p) + q * p
dia = lambda i, c: R[next(q for q in L if q[0] == i and q[1] == c)]
o = dia(0, "WK").astype("float32")
for i in (0, 1, 2):
    for c in ("WL", "XK", "XL", "VK", "VL"):
        borde = nd.distance_transform_edt(o.sum(0) > 0); o = tapa(o, dia(i, c), np.clip(1 - borde / 40, 0, 1))
for i in (1, 2):  # nubes
    for c in ("WK", "WL", "XK", "XL", "VK", "VL"):
        q = dia(i, c).astype("float32"); n = nd.binary_dilation(o.min(0) > 165, iterations=4) & (q.min(0) < 140) & (q.sum(0) > 0)
        o = tapa(o, q, nd.gaussian_filter(nd.binary_dilation(n, iterations=3).astype("float32"), 2))
o = np.clip(o, 0, 255).astype("uint8")
np.save(sys.argv[1], o); print(o.shape, "vacío", round((o.sum(0) == 0).mean(), 3))
