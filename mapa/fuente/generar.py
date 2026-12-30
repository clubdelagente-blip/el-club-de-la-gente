"""Prepara los datos del mapa (Mapa.html). Solo hace falta para actualizarlos.
Uso: python generar.py <veredas.geojson> <carpeta de teselas z/x/y.pbf>
Requiere: shapely, mapbox-vector-tile.
Veredas: DANE / Esri Colombia (VEREDAS_2016, municipio 25290).
Calles y edificios: OpenStreetMap, teselas de OpenFreeMap (esquema OpenMapTiles).
Recorta todo al borde del municipio y deja solo lo que el mapa usa."""
import json, math, os, shutil, sys
import mapbox_vector_tile as mvt
from shapely.geometry import shape, mapping, Polygon, MultiPolygon, box
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree

AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BIEN = {"SANTA LUCIA": "Santa Lucía", "EL JORDAN": "El Jordán", "SANTA MARIA": "Santa María", "PEKIN": "Pekín",
        "BATAN": "El Batán", "AGUADITA": "La Aguadita", "TIERRANEGRA": "Tierra Negra", "BOSACHOQUE": "Bosachoque"}
def nombre(n):
    t = BIEN.get(n) or n.title()
    return t

ver = json.load(open(sys.argv[1]))["features"]
grupos = {}
for f in ver:
    grupos.setdefault(f["properties"]["NOMBRE_VER"], []).append(shape(f["geometry"]).buffer(0))
nom = list(grupos); geo = [unary_union(grupos[n]) for n in nom]
borde = unary_union([g.buffer(0.00025) for g in geo]).buffer(-0.00025)
if isinstance(borde, MultiPolygon): partes = [Polygon(p.exterior) for p in borde.geoms if p.area > 1e-6]
else: partes = [Polygon(borde.exterior)]
isla = unary_union(partes)

# Un color distinto para cada vecina
vec = {i: [j for j in range(len(geo)) if j != i and geo[i].buffer(0.0003).intersects(geo[j])] for i in range(len(geo))}
col = {}
for i in sorted(vec, key=lambda i: -len(vec[i])):
    usados = [col.get(j) for j in vec[i]]
    cuenta = {c: list(col.values()).count(c) for c in range(6)}
    col[i] = min((c for c in range(6) if c not in usados), key=lambda c: cuenta[c])
def red(g):
    m = mapping(g.simplify(0.00006))
    r = lambda c: [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], float) else [r(k) for k in c]
    return {"type": m["type"], "coordinates": r(m["coordinates"])}
def feat(g, **p): return {"type": "Feature", "properties": p, "geometry": red(g)}
F = [feat(geo[i], t="vereda", c=col[i]) for i in range(len(geo))]
F += [feat(isla, t="isla")]
F.append({"type": "Feature", "properties": {"t": "fuera"}, "geometry": {"type": "Polygon", "coordinates": [[[-76, 3], [-73, 3], [-73, 6], [-76, 6], [-76, 3]], F[-1]["geometry"]["coordinates"][0][::-1]]}})  # oscurece los vecinos
for i, g in enumerate(geo):
    g = max(g.geoms, key=lambda p: p.area) if isinstance(g, MultiPolygon) else g
    F.append({"type": "Feature", "properties": {"t": "nombre", "n": nombre(nom[i]), "a": round(g.area * 1e6)}, "geometry": red(g.representative_point() if not g.contains(g.centroid) else g.centroid)})
json.dump({"type": "FeatureCollection", "features": F}, open(f"{AQUI}/fusagasuga.json", "w"), ensure_ascii=False, separators=(",", ":"))

DEJA = {"transportation": ["class", "brunnel"], "transportation_name": ["name", "class"], "building": ["render_height"], "water": ["class"],
        "waterway": ["class", "name"], "landcover": ["class"], "landuse": ["class"], "park": [], "place": ["name", "class"], "poi": ["name", "class"]}
POI = {"hospital", "town_hall", "college", "stadium"}
R = 4096
def a_tesela(z, x, y):
    n = 2 ** z
    def t(lo, la, *_):
        return ((lo + 180) / 360 * n - x) * R, ((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n - y) * R
    return lambda xs, ys, zs=None: tuple(zip(*[t(a, b) for a, b in zip(xs, ys)])) if hasattr(xs, "__len__") else t(xs, ys)

total = 0
for z in range(10, 15):
    shutil.rmtree(f"{AQUI}/{z}", ignore_errors=True)
    for x in os.listdir(f"{sys.argv[2]}/{z}"):
        for a in os.listdir(f"{sys.argv[2]}/{z}/{x}"):
            y = int(a[:-4]); corte = transform(a_tesela(z, int(x), y), isla).intersection(box(-80, -80, R + 80, R + 80))
            if corte.is_empty: continue
            capas = []
            for n, c in mvt.decode(open(f"{sys.argv[2]}/{z}/{x}/{a}", "rb").read(), default_options={"y_coord_down": True}).items():
                if n not in DEJA: continue
                fs = []
                for f in c["features"]:
                    p = f["properties"]
                    if n == "poi" and p.get("class") not in POI: continue
                    if n == "transportation" and p.get("class") in ("ferry", "aerialway"): continue
                    g = shape(f["geometry"])
                    if not g.is_valid: g = g.buffer(0)
                    if not corte.contains(g): g = g.intersection(corte)
                    if g.is_empty: continue
                    q = {k: p[k] for k in DEJA[n] if p.get(k) not in (None, "")}
                    for h in getattr(g, "geoms", [g]):
                        if h.geom_type.replace("Multi", "") == f["geometry"]["type"].replace("Multi", ""): fs.append({"geometry": h, "properties": q})
                if fs: capas.append({"name": n, "features": fs})
            if not capas: continue
            os.makedirs(f"{AQUI}/{z}/{x}", exist_ok=True)
            d = mvt.encode(capas, default_options={"y_coord_down": True, "extents": R})
            open(f"{AQUI}/{z}/{x}/{y}.pbf", "wb").write(d); total += len(d)
print("isla", isla.geom_type, isla.bounds, "| colores", len(set(col.values())), "| bytes", total)
