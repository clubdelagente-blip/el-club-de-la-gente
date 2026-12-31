# La imagen 3D de Fusagasugá

Se hace una sola vez, por fuera de la página, con Blender (`pip install bpy==4.5.18`, Python 3.11)
y además numpy, scipy, pillow, shapely, opencv-python-headless y mapbox-vector-tile.
Los programas usan rutas de la máquina donde se hicieron: ajústalas antes de correrlos.

1. `../generar.py`, `../satelite.py` y `../casas.py`: calles, foto satelital y primeras casas.
   Las teselas con casas solo se usan aquí; a la página se suben sin ellas.
2. `datos.py`: pasa las calles a metros.
3. Datos reales: `descargar.py` (siluetas y lugares de Overture Maps: OpenStreetMap, Microsoft y Google),
   `alturas.py` (altura medida por satélite, Google Open Buildings 2.5D, 2023) y `copa.py` (árboles, Meta/WRI).
   `real.py` los junta en `d3.json` y `arboles.npz`; `lugares.py` hace los nombres y `mapa/sitios.json`.
4. El relieve (`mapa/r`) ya no está en la página: se saca del historial con
   `git archive 3f00277 mapa/r mapa/s`.
5. `partes.sh` y `partes_oeste.sh`: llaman a `escena.py` 18 veces (el centro y el occidente, con la misma cámara).
6. `unir.py`, `acabado.py`, `brillo.py`, `vista.py` y `vuelo.py`: une, da la luz, corta los cuadritos y hace el video.

Si cambia la cámara de `escena.py`, hay que volver a correr `vista.py`: de ahí sale dónde cae cada pin.
Es real: la silueta y la altura de cada edificio (la altura, medida por satélite, con un margen de un par de
metros), dónde hay árboles, las calles, canchas, parqueaderos y el lugar de cada nombre.
Es aproximado: fachadas, ventanas, colores, carros, cómo se dividen en casas las manzanas que el satélite ve
como un solo bloque, y el frente de las iglesias.

Los nombres son puntos de referencia. Restaurantes y tiendas sueltas no se ponen: ese espacio es de los aliados.

Licencias: OpenStreetMap y Microsoft (ODbL), Google Open Buildings y Meta/WRI (CC BY 4.0), Overture Maps.
El crédito sale en el mapa (`mapa-cine.js`) y en el Inicio: no quitarlo.

`calles.py` saca de `d.json` las calles con nombre (`mapa/calles.json`) para el buscador de direcciones de Admin.
