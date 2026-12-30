import glob,json,math,sys,numpy as np,mapbox_vector_tile as mvt
from shapely.geometry import shape
from shapely.affinity import affine_transform
O=(-74.3650,4.3385);R=6378137;K=math.cos(math.radians(O[1]))
mx=lambda lo:math.radians(lo)*R;my=lambda la:math.log(math.tan(math.pi/4+math.radians(la)/2))*R
ox,oy=mx(O[0]),my(O[1]);W=2*math.pi*R/2**14
D={k:[] for k in('casa','via','nom','agua','rio','verde','poi','lugar')}
for f in glob.glob('/tmp/claude-0/s/982362538703/scratchpad/cine/14_con_casas/*/*.pbf'):
    x,y=int(f.split('/')[-2]),int(f.split('/')[-1][:-4]);s=W/4096*K
    A=[s,0,0,-s,(-math.pi*R+x*W-ox)*K,(math.pi*R-y*W-oy)*K]
    d=mvt.decode(open(f,'rb').read(),default_options={'y_coord_down':True})
    def g(n):
        for q in d.get(n,{}).get('features',[]):
            a=shape(q['geometry']);c=a.centroid if a.geom_type!='LineString' else a.interpolate(.5,True)
            if n in('casa','poi','place') and not(0<=c.x<4096 and 0<=c.y<4096):continue
            b=affine_transform(a,A)
            for p in getattr(b,'geoms',[b]):yield p,q['properties']
    r=lambda c:[[round(u,2),round(v,2)] for u,v in c]
    for p,q in g('casa'):D['casa'].append([r(p.exterior.coords)[:-1],q['h'],q['t'],q['m']])
    for p,q in g('transportation'):
        if p.geom_type=='LineString':D['via'].append([r(p.coords),q.get('class')])
    for p,q in g('transportation_name'):
        if p.geom_type=='LineString':D['nom'].append([r(p.coords),q.get('name'),q.get('class')])
    for n,k in(('water','agua'),('landcover','verde'),('park','verde'),('landuse','verde')):
        for p,q in g(n):
            if p.geom_type=='Polygon' and (n!='landuse' or q.get('class') in('cemetery','school','university','college','stadium','pitch')):D[k].append([r(p.exterior.coords),q.get('class')])
    for p,q in g('waterway'):
        if p.geom_type=='LineString':D['rio'].append([r(p.coords),q.get('class')])
    for n,k in(('poi','poi'),('place','lugar')):
        for p,q in g(n):
            if p.geom_type=='Point' and q.get('name'):D[k].append([round(p.x),round(p.y),q['name'],q.get('class')])
json.dump(D,open('d.json','w'));print({k:len(v) for k,v in D.items()});print(D['poi']);h=np.array([[np.mean([p[0] for p in c[0]]),np.mean([p[1] for p in c[0]])] for c in D['casa']]);print(np.percentile(h,[1,10,50,90,99],axis=0))
