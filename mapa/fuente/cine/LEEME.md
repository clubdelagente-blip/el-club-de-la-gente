# La imagen 3D de Fusagasugá

Se hace una sola vez, por fuera de la página, con Blender (`pip install bpy==4.5.18`, Python 3.11)
y además numpy, scipy, pillow, shapely, opencv-python-headless y mapbox-vector-tile.
Los programas usan rutas de la máquina donde se hicieron: ajústalas antes de correrlos.

1. `../generar.py`, `../satelite.py` y `../casas.py`: calles, foto satelital y primeras casas.
   Las teselas con casas solo se usan aquí; a la página se suben sin ellas.
2. `datos.py`: pasa todo a metros. `sitios.json` trae los edificios y canchas con nombre (OpenStreetMap).
3. `relleno.py`: completa las manzanas donde la foto muestra construcciones.
4. El relieve (`mapa/r`) ya no está en la página: se saca del historial con
   `git archive 3f00277 mapa/r mapa/s`.
5. `partes.sh` y `partes_oeste.sh`: llaman a `escena.py` 18 veces (el centro y el occidente, con la misma cámara).
6. `unir.py`, `acabado.py`, `brillo.py`, `vista.py` y `vuelo.py`: une, da la luz, corta los cuadritos y hace el video.

Si cambia la cámara de `escena.py`, hay que volver a correr `vista.py`: de ahí sale dónde cae cada pin.
Las formas de calles, manzanas y edificios con nombre son reales; las casas, alturas, colores,
carros y la fachada de la iglesia son una aproximación.

`calles.py` saca de `d.json` las calles con nombre (`mapa/calles.json`) para el buscador de direcciones de Admin.
