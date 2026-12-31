"""Une las partes, da el acabado, corta los cuadritos y escribe vista.json y nombres.json.
python vista.py <imagen final .png o 'partes'> """
import sys,json,math,os,shutil,glob,numpy as np
from PIL import Image
from shapely.geometry import LineString
from shapely.ops import linemerge,unary_union
Image.MAX_IMAGE_PIXELS=None
A,L=12600,5600;M='/home/user/el-club-de-la-gente/mapa/';W=16384;OX,OY=1800,5400;O=(-74.3650,4.3385);R=6378137
P=np.array(json.load(open('cam_oeste.json'))['P']);D=json.load(open('d.json'))
from PIL import Image as I
# relieve (misma cuenta que escena.py)
from scipy import ndimage as nd
K=math.cos(math.radians(O[1]));mx=lambda lo:math.radians(lo)*R;my=lambda la:math.log(math.tan(math.pi/4+math.radians(la)/2))*R;ox,oy=mx(O[0]),my(O[1])
t=2*math.pi*R/2**11;xs=range(int((mx(-74.55)+math.pi*R)/t),int((mx(-74.18)+math.pi*R)/t)+1);ys=range(int((math.pi*R-my(4.50))/t),int((math.pi*R-my(4.24))/t)+1);RE=np.load('relieve.npy');H=nd.gaussian_filter(RE,1.0)*1.15;dx,dy,dr=(-math.pi*R+xs[0]*t-ox)*K,(math.pi*R-ys[0]*t-oy)*K,t/256*K
alt=lambda x,y:nd.map_coordinates(H,[(dy-np.atleast_1d(y))/dr-.5,(np.atleast_1d(x)-dx)/dr-.5],order=1,mode='nearest')
G=dict(x0=-12000,y0=-2600,paso=250,nx=81,ny=67);gx=G['x0']+np.arange(G['nx'])*250;gy=G['y0']+np.arange(G['ny'])*250;X,Y=np.meshgrid(gx,gy);G['z']=[int(v) for v in np.round(alt(X.ravel(),Y.ravel()))]
json.dump(dict(ancho=A,alto=L,mundo=W,ox=OX,oy=OY,lng0=O[0],lat0=O[1],P=[[float(f'{v:.8g}') for v in r] for r in P],relieve=G),open(M+'vista.json','w'),separators=(',',':'))
def px(x,y,z=0):
    v=P@np.array([x,y,float(alt(x,y)[0])+z,1]);return (v[0]/v[3]+1)/2*A,(1-v[1]/v[3])/2*L,v[3]
ll=lambda a,b:[round((OX+a)/W*360-180,6),round(math.degrees(math.atan(math.sinh(math.pi*(1-2*(OY+b)/W)))),6)]
F=[];ok=lambda a,b:0<a<A and L*.1<b<L
def f(t,n,g,**k):F.append(dict(type='Feature',properties=dict(t=t,n=n,**k),geometry=g))
N={}
for p,n,c in D['nom']:N.setdefault(n,[]).append((LineString(p),c))
for n,l in N.items():
    av=any(c in('primary','secondary','trunk','tertiary') for _,c in l);u=unary_union([x for x,_ in l]);m=linemerge(u) if u.geom_type!='LineString' else u
    for q in getattr(m,'geoms',[m]):
        if q.geom_type!='LineString' or q.length<45:continue
        c=[px(*v) for v in q.simplify(1).coords];c=[ll(a,b) for a,b,w in c if w>0 and ok(a,b)]
        if len(c)>1:f('avenida' if av else 'calle',n,dict(type='LineString',coordinates=c))
for x,y,n,c in D['lugar']:
    a,b,w=px(x,y)
    if c in('neighbourhood','quarter','suburb') and w>0 and ok(a,b):f('barrio',n,dict(type='Point',coordinates=ll(a,b)))
LU=[('Iglesia Nuestra Señora de Belén',386,616,36),('Plaza Mayor',338,585,6),('Estadio Fernando Mazuera',268,-462,14),('Universidad de Cundinamarca',-600,-375,12),('Hospital San Rafael',-722,-537,22),('Terminal de Transporte',-1465,723,6),('Parque Coburgo',511,42,10),('Plaza de Mercado',-19,404,10),('Casa de la Cultura',153,-143,8),('Coliseo Carlos Lleras',320,12,9),('Pueblito Fusagasugueño',-1320,814,6),('Cementerio',-85,1222,5),('Rotonda del Indio',-1390,-755,5)]
for i,(n,x,y,z) in enumerate(LU):
    a,b,w=px(x,y,z);f('lugar',n,dict(type='Point',coordinates=ll(a,b)),o=i)
json.dump(dict(type='FeatureCollection',features=F),open(M+'nombres.json','w'),ensure_ascii=False,separators=(',',':'));print('nombres',len(F),os.path.getsize(M+'nombres.json')//1024,'KB vista',os.path.getsize(M+'vista.json')//1024)
if len(sys.argv)>1:
    im=Image.open(sys.argv[1]).convert('RGB').resize((A,L),Image.LANCZOS);shutil.rmtree(M+'cine',ignore_errors=True);tot=0;n=0
    for z in range(6,1,-1):
        e=2**(6-z);q=im.resize((A//e,L//e),Image.LANCZOS) if e>1 else im;ax,ay=OX/e,OY/e
        for tx in range(int(ax//256),int((ax+A/e-1)//256)+1):
            for ty in range(int(ay//256),int((ay+L/e-1)//256)+1):
                c=Image.new('RGB',(256,256),(11,20,16));c.paste(q,(round(ax-tx*256),round(ay-ty*256)));os.makedirs(f'{M}cine/{z}/{tx}',exist_ok=True);g=f'{M}cine/{z}/{tx}/{ty}.webp';c.save(g,quality=80,method=5);tot+=os.path.getsize(g);n+=1
    print('cuadritos',n,tot//1024,'KB')
