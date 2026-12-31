"""Nombres del mapa, con su punto real. Sale nombres_reales.json: [nombre, x, y, alto, nivel, orden]
nivel 0: se ve de lejos · 1: al acercarse · 2: de cerca · 3: conjuntos y barrios pequeños.
No entran restaurantes ni tiendas sueltas: ese espacio es de los aliados."""
import json,math,re
from shapely.geometry import Polygon,Point
C='/tmp/claude-0/s/982362538703/scratchpad/cine/';R=6378137;O=(-74.3650,4.3385);K=math.cos(math.radians(O[1]))
mx=lambda lo:math.radians(lo)*R;my=lambda la:math.log(math.tan(math.pi/4+math.radians(la)/2))*R;loc=lambda lo,la:((mx(lo)-mx(O[0]))*K,(my(la)-my(O[1]))*K)
E={}
for f in('osm_todo.json','o_n1.json'):
    d=json.load(open(f))
    for e in(d if isinstance(d,list) else d['elements']):E[e['type'],e['id']]=e
nod={k[1]:loc(e['lon'],e['lat']) for k,e in E.items() if k[0]=='node'}
def punto(e):
    if e['type']=='node':return nod[e['id']]+(0,)
    if e['type']=='way':
        p=[nod[n] for n in e['nodes'] if n in nod]
        if len(p)>3 and e['nodes'][0]==e['nodes'][-1]:q=Polygon(p).buffer(0);c=q.representative_point() if not q.contains(q.centroid) else q.centroid;return c.x,c.y,q.area
        if p:return(*p[len(p)//2],0)
    w=[punto(E['way',m['ref']]) for m in e.get('members',[]) if m['type']=='way' and ('way',m['ref']) in E];w=[p for p in w if p]
    return max(w,key=lambda p:p[2]) if w else None
T=[]
def nombre(n):
    n=re.sub(r'\s+',' ',n).strip();n=re.sub('^Centro [Cc]omercial','C.C.',n);n=n.replace('C.C. San Andrecito','C.C. San Andresito')
    return {'E.S.E Hospital San Rafael de Fusagasugá':'Hospital San Rafael','Terminal de Transporte de Fusagasugá':'Terminal de Transporte','Casa de la Cultura de Fusagasugá':'Casa de la Cultura','Clínica Belén de Fusagasugá':'Clínica Belén','Estadio Municipal Fernando Mazuera':'Estadio Fernando Mazuera','Cementerio Nuestra Señora de Belén':'Cementerio','Estación de Policía de Fusagasugá':'Estación de Policía','Alcaldía Municipal de Fusagasugá':'Alcaldía Municipal','Universidad Nacional Abierta y a Distancia':'UNAD','Pueblito Fusagasugeño':'Pueblito Fusagasugueño','Institución Educativa Municipal Integral del Sumapaz':'IEM Integral del Sumapaz','Concha Acustica':'Concha Acústica','Coliseo santa Anita':'Coliseo Santa Anita','Barbaos Inmobiliaria':'','Bomberos':'Bomberos','SENA Fusagasugá':'SENA','Mercado Colsubsidio':'Supermercado Colsubsidio','CAR - Dirección Regional Sumapaz':'CAR Sumapaz','Emserfusa E.S.P.':'Emserfusa','Patinodromo':'Patinódromo','Parque Zabal':'Hotel Parque Zabal','Cámara de Comercio de Bogotá':'Cámara de Comercio','Registraduría Nacional del Estado Civil':'Registraduría','Maximercado (Plaza de Mercado)':'','Alcanos de Colombia Fusagasugá':'','Batallón':'Batallón Sumapaz'}.get(n,n)
C0='Hospital San Rafael|Terminal de Transporte|Universidad de Cundinamarca|Plaza de Mercado|^Éxito$|Iglesia Nuestra Señora de Belén|Rotonda del Indio|Estadio Fernando|C.C. (La Querencia|Manila|Avenida|Jardín)'
C1='^C.C.|Olímpica|^Ara$|^D1$|Maximercado|Supermercado Colsubsidio|Coliseo|Clínica Belén|Casa de la Cultura|Alcaldía Mun|Centro Administrativo Mun|Estación de Policía|^UNAD|^SENA|Bomberos|Cementerio|^Parque |Pueblito|Parroquia|Quinta de Coburgo|Concha A|Patinódromo|Sede Social Las Palmas|IEM |IED |Colegio|Liceo|Cárdenas$|Celestino|Femenino|Manuel Aya|Batallón|CAR Sum|Hacienda Coloma|Rotonda|Monumento al Indio|Medsalud|Nueva EPS|Fontanar Blue|Multifamiliar'
C2='^Hotel|^Biomax|^Primax|^Petrobras|^Terpel|^Petromil|^Octano|Banco|^BBVA|Davivienda|Bancolombia|Fiscalía|Juzgados|Notaría|Registraduría|Cámara de Comercio|Emserfusa|Polideportivo|Dismafusa|Postobon|Vivero|Auditorio Emilio|Biblioteca|Oxxo|Dollarcity|Mercado Organico|Cai de|ICBF|Cinema|Supermercado|^Quebrada|^Río'
NO=re.compile(r'Corresponsal|Cajero|Efecty|^Parque$|Parque de Juegos|Colegio infantil|Parqueadero|^Hotel Sabaneta|Antiguo|Torre de|Restaurante ICBF',re.I);vis=set()
info={i[0]:i for i in json.load(open('info.json')) if i[0]}
for e in E.values():
    t=e.get('tags') or {};n0=t.get('name')
    if not n0 or 'highway' in t or t.get('boundary') or t.get('type') in('route','boundary'):continue
    n=nombre(n0)
    n=n.replace('Jose ','José ').replace('Instituto Colombiano de Bienestar Familiar','ICBF').replace('Cai de Policia la macarena','CAI La Macarena').replace('MIrador','Mirador').replace('Mediterraneo','Mediterráneo').replace('Mercado Organico','Mercado Orgánico').replace('Biblioteca Pública Quinta de Coburgo','Quinta de Coburgo').replace('Nueva EPS - IPS Bienestar','Nueva EPS')
    if not n or NO.search(n0):continue
    k=t.get('place') in('neighbourhood','quarter','suburb')
    if t.get('landuse')=='residential' or k:nv=3
    else:nv=0 if re.search(C0,n) else 1 if re.search(C1,n) else 2 if re.search(C2,n) else None
    if nv is None:continue
    if nv<3 and t.get('shop') in('car_repair','motorcycle','car_parts'):continue
    p=punto(e)
    if not p or any(m==n and math.dist(q[:2],p[:2])<250 for m,q in vis):continue
    if k:continue   # los barrios ya salen aparte
    vis.add((n,p));h=info.get(n0,[0,0,0,3])[3];T.append([n,round(p[0],1),round(p[1],1),round(h+1 if nv<3 else 0,1),nv,p[2]])
# de los ríos y quebradas, un solo nombre
import collections
G=collections.defaultdict(list)
for t in T:
    if re.match('Río|Quebrada',t[0]):G[t[0]].append(t)
for n,l in G.items():
    l.sort(key=lambda t:math.hypot(t[1]+400,t[2]))
    for t in l[1:]:T.remove(t)
# parroquias que solo trae Overture
import pickle
from shapely import wkb
for p in pickle.load(open('lugares.pkl','rb')):
    n=(p['names'] or {}).get('primary') or '';q=wkb.loads(p['geometry'])
    if p['confidence']>.82 and re.match('Parroquia|Capilla',n):
        n=n.replace(' - Fusagasugá','').replace('Nuestra Senora','Nuestra Señora').replace('Sagrada familia','Sagrada Familia').replace('Concepcion','Concepción').replace('San Jose','San José');x,y=loc(q.x,q.y)
        if any(m.replace('é','e')==n.replace('é','e') for m,_ in vis):continue
        vis.add((n,(x,y)));T.append([n,round(x,1),round(y,1),8,1,300])
T.append(['Plaza Mayor',338,585,6,0,1e5])
fijo=['Plaza Mayor','Iglesia Nuestra Señora de Belén','C.C. Manila','C.C. La Querencia','C.C. Avenida','Universidad de Cundinamarca','Hospital San Rafael','Terminal de Transporte','Estadio Fernando Mazuera','Plaza de Mercado','C.C. Jardín','Rotonda del Indio','Éxito']
T=[t for t in T if not(t[0].startswith('Parroquia San Jose') )]+[[ 'Parroquia San José Obrero',*t[1:]] for t in T if t[0].startswith('Parroquia San Jose')]
T.sort(key=lambda t:(t[4],fijo.index(t[0]) if t[0] in fijo else 99,-t[5]));json.dump([t[:5]+[i] for i,t in enumerate(T)],open(C+'nombres_reales.json','w'),ensure_ascii=False)
for nv in range(4):q=[t[0] for t in T if t[4]==nv];print(nv,len(q),q)
# para buscar por nombre en Admin: coordenadas reales (sin las cadenas que se repiten)
import collections
D=json.load(open(C+'d.json'));inv=lambda x,y:(round(O[0]+x/(math.radians(1)*R*K),6),round(math.degrees(2*math.atan(math.exp((y/K+my(O[1]))/R))-math.pi/2),6))
cu=collections.Counter(t[0] for t in T);S=[[t[0],*inv(t[1],t[2])] for t in T if cu[t[0]]==1 and not re.match('Río|Quebrada',t[0])];ya={s[0] for s in S}
S+=[['Barrio '+n,*inv(x,y)] for x,y,n,c in D['lugar'] if c in('neighbourhood','quarter','suburb') and n not in ya and math.hypot(x,y)<9000]
json.dump(S,open('/home/user/el-club-de-la-gente/mapa/sitios.json','w'),ensure_ascii=False,separators=(',',':'));print('sitios',len(S))
