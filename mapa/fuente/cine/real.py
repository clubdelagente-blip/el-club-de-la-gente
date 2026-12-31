"""Ciudad con datos reales -> cine/d3.json y arboles.npz
Siluetas: Overture (OSM, Microsoft, Google). Alturas y conteo: Google Open Buildings 2.5D (2023).
Árboles: Meta/WRI Canopy Height. Color de techo: Sentinel-2."""
import json,math,pickle,re,random,numpy as np
from shapely import wkb
from shapely.geometry import Polygon,Point,box
from shapely.ops import transform,unary_union
from shapely.affinity import rotate
from shapely.strtree import STRtree
from scipy import ndimage as nd
from PIL import Image,ImageDraw
Image.MAX_IMAGE_PIXELS=None
C='/tmp/claude-0/s/982362538703/scratchpad/cine/';rnd=random.Random(3);O=(-74.3650,4.3385);R=6378137;K=math.cos(math.radians(O[1]))
mx=lambda lo:math.radians(lo)*R;my=lambda la:math.log(math.tan(math.pi/4+math.radians(la)/2))*R;ox,oy=mx(O[0]),my(O[1]);loc=lambda lo,la:((mx(lo)-ox)*K,(my(la)-oy)*K)
def aloc(g):return transform(lambda xs,ys,z=None:tuple(zip(*[loc(a,b) for a,b in zip(xs,ys)])),g)
bb=(-74.46,4.305,-74.30,4.46);X0,Y0=loc(*bb[:2]);X1,Y1=loc(*bb[2:])
AL=np.load('alturas.npy');h_,w_=AL.shape[1:];CO=np.load('copa.npy');hc,wc=CO.shape
pm=(X1-X0)/w_*((Y1-Y0)/h_)
ia=lambda x,y:(((Y1-np.asarray(y))/(Y1-Y0)*h_).astype(int).clip(0,h_-1),((np.asarray(x)-X0)/(X1-X0)*w_).astype(int).clip(0,w_-1))
def puntos(g,paso):
    x0,y0,x1,y1=g.bounds;xs=np.arange(x0+paso/2,x1,paso);ys=np.arange(y0+paso/2,y1,paso)
    if len(xs)*len(ys)==0:c=g.centroid;return np.array([c.x]),np.array([c.y])
    XX,YY=np.meshgrid(xs,ys);XX,YY=XX.ravel(),YY.ravel()
    from shapely import contains_xy
    k=contains_xy(g,XX,YY)
    if not k.any():c=g.centroid;return np.array([c.x]),np.array([c.y])
    return XX[k],YY[k]
def medir(g):
    x,y=puntos(g,2.);i,j=ia(x,y);H=AL[1][i,j];return float(np.percentile(H,90)),float(AL[0][i,j].mean()*g.area/.25),float(AL[2][i,j].mean())
F=np.array(Image.open(C+'foto.png')).astype('f')/255;f0=json.load(open(C+'foto.json'))
def color(g):
    c=g.centroid;i=int((f0[1]-c.y)/f0[2]);j=int((c.x-f0[0])/f0[2])
    return F[min(max(i,0),F.shape[0]-1),min(max(j,0),F.shape[1]-1)]
B=pickle.load(open('edif.pkl','rb'));E={}
for f in('osm_todo.json','o_n1.json'):
    d=json.load(open(f))
    for e in(d if isinstance(d,list) else d['elements']):E[e['type'],e['id']]=e
nod={k[1]:loc(e['lon'],e['lat']) for k,e in E.items() if k[0]=='node'}
areas=[]
for (t,i),e in E.items():
    if t=='way' and e.get('tags') and len(e['nodes'])>3 and e['nodes'][0]==e['nodes'][-1] and all(n in nod for n in e['nodes']):
        p=Polygon([nod[n] for n in e['nodes']]).buffer(0)
        if p.geom_type=='Polygon' and p.area>4:areas.append((p,e['tags']))
ED=[(p,t) for p,t in areas if t.get('building')]
TE=STRtree([p for p,_ in ED])
def etiqueta(g):
    for i in TE.query(g):
        if ED[i][0].intersection(g).area>.6*g.area:return ED[i][1]
    return {}
L=pickle.load(open('lugares.pkl','rb'));lug=[]
for p in L:
    q=wkb.loads(p['geometry']);lug.append((Point(*loc(q.x,q.y)),(p['names'] or {}).get('primary') or '',p.get('basic_category'),p['confidence']))
D=json.load(open(C+'d.json'));casas=[];info=[];PLAZA=box(309,560,370,626);IG=None
for p,t in ED:
    if t.get('building')=='church' and 'Bel' in t.get('name','Bel') and p.distance(Point(415,616))<40:IG=p
def comercio(t,a):
    s=' '.join(str(t.get(k,'')) for k in('shop','building','amenity','name'))
    return a>450 and bool(re.search(r'mall|supermarket|department|commercial|retail|marketplace|Centro Comercial|Éxito|Ara|Olímpica',s))
def lotes(g,n):
    r=g.minimum_rotated_rectangle;c=list(r.exterior.coords);l1,l2=math.dist(c[0],c[1]),math.dist(c[1],c[2]);i=0 if l1>=l2 else 1;a=math.degrees(math.atan2(c[i+1][1]-c[i][1],c[i+1][0]-c[i][0]));o=g.centroid;q=rotate(g,-a,origin=o);x0,y0,x1,y1=q.bounds;f=max(1,round((y1-y0)/19));al=(y1-y0)/f;w=min(max((x1-x0)*f/max(n,1),5.5),18);out=[]
    for j in range(f):
        k=max(1,round((x1-x0)/w));xs=[x0+(x1-x0)*(m+(rnd.uniform(-.18,.18) if 0<m<k else 0))/k for m in range(k+1)]
        for m in range(k):
            z=q.intersection(box(xs[m],y0+j*al,xs[m+1],y0+(j+1)*al))
            for u in getattr(z,'geoms',[z]):
                if u.geom_type=='Polygon' and u.area>16:out.append(rotate(u,a,origin=o))
    return out
nsp=0;SUELO=[]
for b in B:
    g=aloc(wkb.loads(b['geometry']));osm=b['sources'][0]['dataset']=='OpenStreetMap'
    for p in getattr(g,'geoms',[g]):
        if p.geom_type!='Polygon' or p.area<14:continue
        p=Polygon(p.exterior).buffer(0)
        if p.geom_type!='Polygon':continue
        if IG is not None and p.intersection(IG).area>.4*p.area or p.intersection(PLAZA).area>.4*p.area:continue
        t=etiqueta(p) if osm else {}
        if osm and p.area>3500:print('grande',round(p.area),{k:v for k,v in t.items() if k in('name','building','shop','amenity','leisure')},[round(v,2) for v in medir(p)])
        if osm and p.area>9000 and not t.get('shop') and medir(p)[2]<.75:
            D['verde'].append([[list(q) for q in p.exterior.coords],'park']);SUELO.append(p);info.append((t.get('name'),p.centroid.x,p.centroid.y,0,p.area,t));continue
        a=p.area;h,n,pr=medir(p);nom=t.get('name') or (b['names'] or {}).get('primary')
        if not osm and pr<.12 and a<60:continue
        parte=not osm and a>190 and n/1.6>1.6
        G=lotes(p,round(n/1.6)) if parte else [p];nsp+=parte
        for q in G:
            q=q.simplify(.35)
            if q.geom_type!='Polygon' or len(q.exterior.coords)<4:continue
            hh=medir(q)[0] if parte else h;hh=min(max(hh*.95,2.9),48,3+1.05*math.sqrt(q.area) if not osm else 48);r,v,az=color(q);rojo=r-(v+az)/2;br=(r+v+az)/3;u=rnd.random()
            if parte or q.area<260:t_=1 if rojo+(u-.5)*.09>.088 else (2 if br+(rnd.random()-.5)*.12>.45 else 3)
            else:t_=2 if br>.4 or hh<8 else 3
            m=98 if comercio(t,a) else 99 if nom or (osm and a>450) else 0
            if m:t_=3 if m==98 or hh>9 else t_
            casas.append([[list(map(float,k)) for k in q.exterior.coords[:-1]],round(hh,2),t_,m])
        if nom:info.append((nom,p.centroid.x,p.centroid.y,h,a,t))
PG=[Polygon(c[0]).buffer(0) for c in casas];TT=STRtree(PG);fuera=set()
for i in sorted(range(len(casas)),key=lambda i:(casas[i][3]==0,-PG[i].area)):
    if i in fuera:continue
    for j in TT.query(PG[i]):
        j=int(j)
        if j!=i and j not in fuera and (PG[j].area,-j)<=(PG[i].area,-i) and PG[i].intersection(PG[j]).area>.55*PG[j].area:fuera.add(j)
print('repetidas',len(fuera));casas=[c for i,c in enumerate(casas) if i not in fuera]
print('casas',len(casas),'bloques divididos',nsp,'alturas',np.percentile([c[1] for c in casas],[10,50,90,99]))
# iglesias: parroquias con edificio propio
TC=STRtree([Polygon(c[0]) for c in casas]);TOR=[]
for q,n,c,k in lug:
    if re.search('parroquia|catedral|capilla',n,re.I) and k>.7 and q.distance(Point(415,616))>120:
        i=int(TC.nearest(q));P=Polygon(casas[i][0])
        c_=[int(j) for j in TC.query(q.buffer(45)) if 220<Polygon(casas[j][0]).area<2500]
        if c_:i=max(c_,key=lambda j:casas[j][1]*3-Polygon(casas[j][0]).distance(q));casas[i][3]=97;casas[i][2]=1;TOR.append((n,i))
print('parroquias',[(n,round(casas[i][1],1)) for n,i in TOR])
D['casa']=casas;D['iglesia']=[list(k) for k in IG.exterior.coords];D['plaza']=[list(k) for k in PLAZA.exterior.coords];D['cancha']=[];D['parqueo']=[];D['gasolina']=[]
for p,t in areas:
    if t.get('leisure') in('pitch','track','stadium'):D['cancha'].append([[list(q) for q in p.exterior.coords],t.get('sport','').split(';')[0],t['leisure']])
    if t.get('leisure') in('park','common','garden') and p.area>300 and not t.get('building'):D['verde'].append([[list(q) for q in p.exterior.coords],'park'])
    if t.get('amenity')=='parking' and not t.get('building') and p.area>120:D['parqueo'].append([list(q) for q in p.exterior.coords])
TP=STRtree([Polygon(c[0]) for c in casas]);n0=len(D['parqueo']);D['parqueo']=[p for p in D['parqueo'] if sum(Polygon(casas[i][0]).buffer(0).intersection(Polygon(p).buffer(0)).area for i in TP.query(Polygon(p)))<.08*Polygon(p).area];print('parqueos',n0,len(D['parqueo']))
for (k,i),e in E.items():
    t=e.get('tags',{})
    if t.get('amenity')=='fuel':
        q=nod[i] if k=='node' else (np.mean([nod[n] for n in e['nodes'] if n in nod],0) if k=='way' else None)
        if q is not None:D['gasolina'].append([float(q[0]),float(q[1]),t.get('brand') or t.get('name') or ''])
for k in('verde','agua'):
    s=unary_union([Polygon(p).buffer(.05) for p,_ in D[k]]);D[k]=[[[list(a) for a in q.exterior.coords],''] for q in getattr(s.simplify(.5),'geoms',[s]) if q.geom_type=='Polygon']
# árboles: puntos más altos de la copa, fuera de casas, vías y canchas
oc=Image.new('L',(wc,hc));dr=ImageDraw.Draw(oc);T=lambda p:[((x-X0)/(X1-X0)*wc,(Y1-y)/(Y1-Y0)*hc) for x,y in p]
for c in casas:dr.polygon(T(c[0]),fill=1)
AN={'motorway':13,'trunk':13,'primary':12,'secondary':11,'tertiary':8.5,'minor':6.2,'service':4.5}
for p,k in D['via']:dr.line(T(p),fill=1,width=max(1,round((AN.get(k,2)+1)/2)))
for p,_ in D['agua']:dr.polygon(T(p),fill=1)
for p,s,k in D['cancha']:
    if k!='stadium':dr.polygon(T(p),fill=1)
for p in D['parqueo']+[D['plaza'],D['iglesia']]:dr.polygon(T(p),fill=1)
# la copa viene como mancha continua: se siembra según su área, con árboles de ese alto
S=CO.astype('f');S[np.array(oc)>0]=0;Rn=np.random.RandomState(1);i,j=np.nonzero(S>2.4);hh=S[i,j];x=X0+(j+Rn.rand(len(j)))/wc*(X1-X0);y=Y1-(i+Rn.rand(len(i)))/hc*(Y1-Y0)
Pc=np.array(json.load(open(C+'cam_oeste.json'))['P']);v=Pc@np.c_[x,y,np.zeros(len(x)),np.ones(len(x))].T;ve=(v[3]>0)&(np.abs(v[0]/v[3])<1.08)&(v[1]/v[3]>-1.25)&(v[1]/v[3]<1.45)
lej=np.hypot(x+420,y+3900,);ap=np.clip((lej-5000)/6000,0,1);cp_=((X1-X0)/wc)*((Y1-Y0)/hc);ok=ve&(Rn.rand(len(x))<cp_/(math.pi*(1.0+.23*hh)**2)*(1.0-.55*ap));x,y,hh,ap=[q[ok] for q in(x,y,hh,ap)];hh*=(1+.35*ap)*Rn.uniform(.7,1.08,len(x));ok=np.ones(len(x),bool)
np.savez(C+'arboles.npz',x=x,y=y,h=hh);print('árboles',len(x),ok.sum(),'gasolineras',len(D['gasolina']),'parqueos',len(D['parqueo']),'canchas',len(D['cancha']))
json.dump(D,open(C+'d3.json','w'));json.dump(info,open('info.json','w'),ensure_ascii=False)
