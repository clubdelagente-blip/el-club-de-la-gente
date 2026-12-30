"""Agrega a las teselas z14 casas, sombras y árboles. Se corre después de generar.py.
Las manzanas y las zonas verdes son las de OpenStreetMap; cómo se parten en
casas, su altura y sus colores son una aproximación (salvo si OSM trae la altura).
Uso: python casas.py"""
import glob, json, math, random, os
from PIL import Image
import mapbox_vector_tile as mvt
from shapely.geometry import shape, box, Polygon, Point
from shapely.affinity import rotate, translate
from shapely.ops import unary_union, polygonize
from shapely.strtree import STRtree
AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = 4096 / (40075016.7 / 2 ** 14 * math.cos(math.radians(4.34)))  # unidades de tesela por metro
SOL = math.radians(35); DX, DY = math.cos(SOL) * .75 * M, -math.sin(SOL) * .75 * M  # la sombra cae al nororiente
partes = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]
def lotes(p, rnd):
    r = p.minimum_rotated_rectangle; c = list(r.exterior.coords)
    l1, l2 = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    a = math.degrees(math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]) if l1 >= l2 else math.atan2(c[2][1] - c[1][1], c[2][0] - c[1][0]))
    o = p.centroid; q = rotate(p, -a, origin=o); x0, y0, x1, y1 = q.bounds
    filas = max(1, round((y1 - y0) / (17 * M))); alto = (y1 - y0) / filas; fuera = []
    for f in range(filas):
        x = x0
        while x < x1:
            w = rnd.uniform(6.5, 13) * M
            if x1 - x - w < 5 * M: w = x1 - x
            for k in partes(q.intersection(box(x, y0 + f * alto, x + w, y0 + (f + 1) * alto))):
                if k.area > 14 * M * M: fuera.append((rotate(k, a, origin=o), 0 < f < filas - 1))
            x += w
    return fuera
tot = [0, 0, 0]
for arch in sorted(glob.glob(f"{AQUI}/14/*/*.pbf")):
    rnd = random.Random(arch[-14:]); d = mvt.decode(open(arch, "rb").read(), default_options={"y_coord_down": True})
    d.pop("casa", None); d.pop("sombra", None); d.pop("arbol", None)
    casas, som = [], []
    # Los barrios sin casas en OSM: se llenan las manzanas donde la foto muestra construcciones.
    vias = [(shape(f["geometry"]), f["properties"].get("class")) for f in d.get("transportation", {}).get("features", [])]
    foto = Image.open(arch.replace("/14/", "/s/14/").replace(".pbf", ".webp")).convert("RGB")
    def construido(q):
        r, v, b = foto.getpixel((min(255, max(0, int(q.x / 16))), min(255, max(0, int(q.y / 16))))); return v - (r + b) / 2 < 9 and r + v + b > 255
    hay = [shape(f["geometry"]).buffer(0) for f in d.get("building", {}).get("features", [])]; ixh = STRtree(hay)
    ancho = unary_union([g.buffer((8.5 if k in ("trunk", "primary", "secondary", "tertiary", "motorway") else 5.2) * M) for g, k in vias if k not in ("path", "track")]) if vias else Polygon()
    nuevas = []
    for man in polygonize(unary_union([g for g, k in vias if k not in ("path",)] + [box(-1, -1, 4097, 4097).exterior])) if len(vias) > 15 else []:
        if not 500 < man.area / M / M < 26000: continue
        if sum(hay[i].intersection(man).area for i in ixh.query(man)) > man.area * .12: continue
        for p in partes(man.difference(ancho)):
            if p.area > 150 * M * M: nuevas += [(g, x) for g, x in lotes(p, rnd) if construido(g.centroid) and not len(ixh.query(g, predicate="intersects"))]
    for g, x in nuevas:
        if rnd.random() < .05: continue
        h = rnd.choices([1, 2, 3, 4], [45, 40, 13, 2] if x else [30, 47, 20, 3])[0] * 2.8 + rnd.uniform(.2, .9)
        casas.append({"geometry": g.simplify(.4 * M), "properties": {"h": round(h, 1), "t": rnd.choices([0, 1, 2, 3, 4], [27, 22, 24, 19, 8])[0], "m": rnd.randrange(7)}})
        som.append(unary_union([g, translate(g, DX * h, DY * h)]).convex_hull)
    for f in d.get("building", {}).get("features", []):
        h0 = f["properties"].get("render_height")
        for p in partes(shape(f["geometry"]).buffer(0)):
            uno = p.area < 420 * M * M or (h0 and h0 != 5)
            for g, dentro in ([(p, False)] if uno else lotes(p, rnd)):
                g = g.simplify(.35 * M)
                if g.geom_type != "Polygon" or g.is_empty: continue
                h = h0 if h0 and h0 != 5 else rnd.choices([1, 2, 3, 4, 5], [38, 40, 17, 4, 1] if dentro else [16, 41, 30, 10, 3])[0] * 2.9 + rnd.uniform(.2, 1)
                t = rnd.choices([0, 1, 2, 3, 4], [30, 20, 18, 24, 8])[0] if h < 13 else 3
                casas.append({"geometry": g, "properties": {"h": round(h, 1), "t": t, "m": rnd.randrange(7)}})
                som.append(unary_union([g, translate(g, DX * h, DY * h)]).convex_hull)
    calles = [shape(f["geometry"]).buffer(5 * M) for f in d.get("transportation", {}).get("features", [])]
    verdes = [(shape(f["geometry"]).buffer(0), 130 if f["properties"].get("class") == "wood" else 520) for f in d.get("landcover", {}).get("features", []) if f["properties"].get("class") in ("wood", "grass")]
    verdes += [(shape(f["geometry"]).buffer(0), 700) for n in ("landuse", "park") for f in d.get(n, {}).get("features", []) if n == "park" or f["properties"].get("class") in ("cemetery", "school", "university", "college", "residential")]
    arboles = []
    if len(casas) > 60:
        obst = [c["geometry"] for c in casas] + calles; ix = STRtree(obst); puestos = 0
        for g, cada in verdes:
            x0, y0, x1, y1 = g.bounds
            for _ in range(int((x1 - x0) * (y1 - y0) / (cada * M * M))):
                q = Point(rnd.uniform(x0, x1), rnd.uniform(y0, y1))
                if puestos >= 900 or not (0 < q.x < 4096 and 0 < q.y < 4096) or not g.contains(q): continue
                r = rnd.uniform(1.4, 3.3) * M
                if len(ix.query(q.buffer(r), predicate="intersects")): continue
                puestos += 1; h = round(r / M * 2 + rnd.uniform(1, 3), 1); k = rnd.randrange(4); gi = rnd.uniform(0, 1)
                poli = lambda R: Polygon([(q.x + R * math.cos(gi + i * math.pi / 3.5), q.y + R * math.sin(gi + i * math.pi / 3.5)) for i in range(7)])
                arboles += [{"geometry": poli(r), "properties": {"b": round(h * .2, 1), "h": round(h * .68, 1), "k": k}}, {"geometry": poli(r * .62), "properties": {"b": round(h * .68, 1), "h": h, "k": k}}]
                som.append(translate(poli(r), DX * h * .6, DY * h * .6))
    s = [{"geometry": p.simplify(.4 * M), "properties": {}} for p in partes(unary_union(som))] if som else []
    capas = [{"name": n, "features": [{"geometry": shape(f["geometry"]), "properties": f["properties"]} for f in c["features"]]} for n, c in d.items()]
    capas += [{"name": n, "features": l} for n, l in (("sombra", s), ("casa", casas), ("arbol", arboles)) if l]
    open(arch, "wb").write(mvt.encode(capas, default_options={"y_coord_down": True, "extents": 4096}))
    tot[0] += len(casas); tot[1] += len(arboles) // 2; tot[2] = max(tot[2], os.path.getsize(arch))
print("casas", tot[0], "árboles", tot[1], "tesela más pesada", tot[2] // 1024, "KB")
