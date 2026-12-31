"""Calles con nombre, para que Admin entienda direcciones. Lee d.json, escribe mapa/calles.json"""
import json,math,sys
from shapely.geometry import LineString
O=(-74.3650,4.3385);R=6378137;K=math.cos(math.radians(O[1]));m0=math.log(math.tan(math.pi/4+math.radians(O[1])/2))*R
ll=lambda x,y:[round(O[0]+math.degrees(x/K/R),5),round(math.degrees(2*math.atan(math.exp((y/K+m0)/R))-math.pi/2),5)]
N={}
for p,n,c in json.load(open('d.json'))['nom']:
    if n and len(p)>1:N.setdefault(n.strip(),[]).append([v for q in LineString(p).simplify(1).coords for v in ll(*q)])
json.dump(N,open(sys.argv[1],'w'),ensure_ascii=False,separators=(',',':'));print(len(N))
