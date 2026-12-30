# completa las manzanas sin casas donde la foto muestra construcciones, y une zonas verdes
import json,math,random,numpy as np
from PIL import Image
from shapely.geometry import Polygon,LineString,box,Point
from shapely.ops import unary_union,polygonize
from shapely.affinity import rotate
from shapely.strtree import STRtree
D=json.load(open('d.json'));rnd=random.Random(5);C=json.load(open('foto.json'));F=np.array(Image.open('foto.png')).astype('f')/255
def px(x,y):
    r,g,b=F[min(max(int((C[1]-y)/C[2]),0),F.shape[0]-1),min(max(int((x-C[0])/C[2]),0),F.shape[1]-1)];return g-(r+b)/2<.062 and r+g+b>.72
Z=box(-6800,-2600,1900,2300);partes=lambda g:[p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>25]
AN={'motorway':13,'trunk':13,'primary':12,'secondary':11,'tertiary':8.5,'minor':6.2,'service':4.5}
L=[(LineString(p),AN[k]) for p,k in D['via'] if k in AN and len(p)>1];L=[(l,w) for l,w in L if l.intersects(Z)]
U=unary_union([l for l,_ in L]+[Z.exterior]);V=unary_union([l.buffer(w/2+2.2,cap_style=2) for l,w in L])
S_=json.load(open('sitios.json'));PLAZA=box(309,560,370,626);ent=[];cancha=[];quita=[PLAZA]
for t,c in S_:
    p=Polygon(c).buffer(0)
    if p.geom_type!='Polygon':continue
    if t.get('building') and p.area>330:
        ent.append((p,t))
    if t.get('leisure') in('pitch','track','stadium'):cancha.append([[list(q) for q in p.exterior.coords],t.get('sport','').split(';')[0],t['leisure']]);quita.append(p) if t['leisure']!='stadium' else None
    if t.get('leisure') in('park','common') and p.area>300 and not t.get('building'):D['verde'].append([[list(q) for q in p.exterior.coords],'park'])
Q=unary_union([p for p,_ in ent]+quita).buffer(.5);antes=len(D['casa'])
D['casa']=[c for c in D['casa'] if len(c[0])>2 and not Q.contains(Polygon(c[0]).centroid)]
D['iglesia']=None
for p,t in ent:
    if t.get('building')=='church':D['iglesia']=[list(q) for q in p.exterior.coords];continue
    n=int(t.get('building:levels',0)) or (3 if p.area<900 else 2);D['casa'].append([[list(q) for q in p.simplify(.3).exterior.coords[:-1]],n*(4.2 if p.area>900 and 'building:levels' not in t else 3)+1,3,99])
D['cancha']=cancha;D['plaza']=[list(q) for q in PLAZA.exterior.coords];print('quitadas',antes-len(D['casa']),'emblemas',len(ent),'iglesia',D['iglesia'])
NO=unary_union(quita).buffer(3)
V2=unary_union([l.buffer(w/2+.2,cap_style=2) for l,w in L])
E_=[Polygon(c[0]) for c in D['casa'] if len(c[0])>2];E_=[e if e.is_valid else e.buffer(0) for e in E_];T=STRtree(E_)
ver=[];
for p,k in D['verde']+D['agua']:
    q=Polygon(p).buffer(0)
    if k not in('school','university','college','stadium'):ver.append(q)
VU=unary_union(ver)
def lotes(p):
    r=p.minimum_rotated_rectangle;c=list(r.exterior.coords);a=max(((math.dist(c[i],c[i+1]),math.degrees(math.atan2(c[i+1][1]-c[i][1],c[i+1][0]-c[i][0]))) for i in(0,1)))[1];o=p.centroid;q=rotate(p,-a,origin=o);x0,y0,x1,y1=q.bounds;f=max(1,round((y1-y0)/16));al=(y1-y0)/f;out=[]
    for i in range(f):
        x=x0
        while x<x1-3:
            w=rnd.uniform(6.5,13)
            if x1-x-w<5:w=x1-x
            for k in partes(q.intersection(box(x,y0+i*al,x+w,y0+(i+1)*al-(1.5 if rnd.random()<.4 else 0)))):out.append(rotate(k,a,origin=o))
            x+=w
    return out
n=0;caras=list(polygonize(U))
for m in caras:
    if m.area<150 or m.area>400000:continue
    libre=m.difference(V)
    if libre.area<m.area*.45:libre=m.difference(V2)
    for p in partes(libre):
        if p.area<55:continue
        for g in lotes(p):
            c=g.centroid
            if g.area>420 or not px(c.x,c.y) or len(T.query(g,predicate='intersects')) or VU.contains(c) or NO.contains(c):continue
            if m.area>60000 and rnd.random()<.25:continue
            g=g.simplify(.3);h=rnd.choices([1,2,3,4,5],[36,42,16,4,2])[0]*2.9+rnd.uniform(.2,.9)
            D['casa'].append([[list(map(float,q)) for q in g.exterior.coords[:-1]],h,rnd.choices([0,1,2,3,4],[30,20,20,22,8])[0],0]);n+=1
# calles sin salida: casas a lado y lado
n0=n;Gd={}
def choca(g):
    x0,y0,x1,y1=g.bounds;ks=[(i,j) for i in range(int(x0//30),int(x1//30)+1) for j in range(int(y0//30),int(y1//30)+1)]
    if any(h.intersects(g) for k in ks for h in Gd.get(k,())):return True
    for k in ks:Gd.setdefault(k,[]).append(g)
    return False
for c in D['casa']:
    if len(c[0])>2:choca(Polygon(c[0]).buffer(-.2))
ZV=STRtree([l.buffer(w/2+1) for l,w in L]);vb=[l.buffer(w/2+.8,cap_style=2) for l,w in L]
for l,w in L:
    if w>7:continue
    for la in(-1,1):
        s_=2
        while s_<l.length-3:
            fr=rnd.uniform(6.5,11);a=l.interpolate(s_);b=l.interpolate(min(s_+fr,l.length));s_+=fr;d=math.hypot(b.x-a.x,b.y-a.y)
            if d<5:continue
            ux,uy=(b.x-a.x)/d,(b.y-a.y)/d;nx,ny=-uy*la,ux*la;o=w/2+1.9;fo=rnd.uniform(11,15);P_=lambda t,h:(a.x+ux*t+nx*h,a.y+uy*t+ny*h);g=Polygon([P_(0,o),P_(d-.1,o),P_(d-.1,o+fo),P_(0,o+fo)]);c=g.centroid
            if not px(c.x,c.y) or VU.contains(c) or NO.contains(c) or any(vb[i].intersects(g) for i in ZV.query(g)) or choca(g.buffer(-.2)):continue
            g=Polygon(g.exterior.coords[::1 if g.exterior.is_ccw else -1]);D['casa'].append([[list(map(float,q)) for q in g.exterior.coords[:-1]],rnd.choices([1,2,3],[42,46,12])[0]*2.9+rnd.uniform(.2,.9),rnd.choices([0,1,2,3,4],[34,26,16,18,6])[0],0]);n+=1
print('calles sin salida',n-n0)
print('manzanas',len(caras),'casas nuevas',n)
for k in('verde','agua'):
    s=unary_union([Polygon(p).buffer(.05) for p,_ in D[k]]);D[k]=[[[list(a) for a in q.exterior.coords],''] for q in partes(s.simplify(.5))]
json.dump(D,open('d2.json','w'))
import sys
if len(sys.argv)>1:
    q=Point(-1264,-1441).buffer(150);k=[m for m in caras if m.intersects(q)];print(len(k),[round(m.area) for m in k][:20]);m=[m for m in k][0]
    for m in k[:8]:
        l=m.difference(V);ps=partes(l);print(round(m.area),[round(p.area) for p in ps][:4],[ (px(g.centroid.x,g.centroid.y),len(T.query(g,predicate='intersects')),VU.contains(g.centroid),NO.contains(g.centroid)) for p in ps[:2] for g in lotes(p)][:6])
    s=json.load(open('sitios.json'));print([t.get('name') or t for t,c in s if Polygon(c).buffer(0).contains(Point(-1264,-1441)) or Polygon(c).buffer(0).intersects(q)][:20])
