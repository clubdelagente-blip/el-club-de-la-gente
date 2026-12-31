"""Fusagasugá de cine. python escena.py <ancho> <muestras> <salida> [x0 x1 y0 y1 fracciones]"""
import bpy,json,math,sys,random,time,numpy as np
from PIL import Image
from scipy import ndimage as nd
T0=time.time();AN=int(sys.argv[1]);MU=int(sys.argv[2]);SAL=sys.argv[3];REC=[float(v) for v in sys.argv[4:8]]
P='/tmp/claude-0/s/982362538703/scratchpad/cine/insumos/mapa/';D=json.load(open('d3.json'));rnd=random.Random(7);rs=np.random.RandomState(7)
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;col=sc.collection
O=(-74.3650,4.3385);R=6378137;K=math.cos(math.radians(O[1]));mx=lambda lo:math.radians(lo)*R;my=lambda la:math.log(math.tan(math.pi/4+math.radians(la)/2))*R
ox,oy=mx(O[0]),my(O[1])
def mosaico(c,z,ext):
    t=2*math.pi*R/2**z;xs=range(int((mx(-74.55)+math.pi*R)/t),int((mx(-74.18)+math.pi*R)/t)+1);ys=range(int((math.pi*R-my(4.50))/t),int((math.pi*R-my(4.24))/t)+1)
    A=np.zeros((len(ys)*256,len(xs)*256,3),'uint8')
    for i,y in enumerate(ys):
        for j,x in enumerate(xs):
            try:A[i*256:i*256+256,j*256:j*256+256]=np.array(Image.open(f'{P}{c}/{z}/{x}/{y}.webp').convert('RGB'))
            except FileNotFoundError:pass
    return A,(-math.pi*R+xs[0]*t-ox)*K,(math.pi*R-ys[0]*t-oy)*K,t/256*K
dem,dx,dy,dr=mosaico('r',11,0)
assert dem.reshape(-1,3).any(1).mean()>.98,'falta relieve en '+P+'r'
H=nd.gaussian_filter(dem[...,0].astype('f')*256+dem[...,1]-32768,1.0)*1.15
fot,fx,fy,fr=mosaico('s',14,0)
def alt(x,y):return nd.map_coordinates(H,[(dy-np.asarray(y,'f'))/dr-.5,(np.asarray(x,'f')-dx)/dr-.5],order=1,mode='nearest')
json.dump([fx,fy,fr],open('foto.json','w'));F=fot.astype('f')/255;verde=nd.gaussian_filter(F[...,1]-(F[...,0]+F[...,2])/2,.8);lum=F.mean(2)
def muestra(A,x,y):return nd.map_coordinates(A,[(fy-np.asarray(y))/fr-.5,(np.asarray(x)-fx)/fr-.5],order=1,mode='nearest')
# ---------- materiales
def mat(n):
    m=bpy.data.materials.new(n);m.use_nodes=True;t=m.node_tree;return m,t,t.nodes['Principled BSDF']
def nodo(t,k,**e):
    n=t.nodes.new('ShaderNode'+k)
    for a,v in e.items():setattr(n,a,v)
    return n
def simple(n,c,r=.8,em=None):
    m,t,b=mat(n);b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=r
    if em:b.inputs['Emission Color'].default_value=(*em[0],1);b.inputs['Emission Strength'].default_value=em[1]
    return m
def math_(t,op,a,b=None):
    n=nodo(t,'Math',operation=op)
    for i,v in enumerate((a,b)):
        if v is None:continue
        if hasattr(v,'links'):t.links.new(v,n.inputs[i])
        else:n.inputs[i].default_value=v
    return n.outputs[0]
def mezcla(t,f,a,b,modo='MIX'):
    n=nodo(t,'MixRGB',blend_type=modo)
    for i,v in enumerate((f,a,b)):
        if hasattr(v,'links'):t.links.new(v,n.inputs[i])
        else:n.inputs[i].default_value=v if i==0 else (*v,1)
    return n.outputs[0]
def m_pared():
    m,t,b=mat('pared');L=t.links.new;c=nodo(t,'VertexColor',layer_name='c').outputs[0];u=nodo(t,'UVMap',uv_map='uv');s=nodo(t,'SeparateXYZ');L(u.outputs[0],s.inputs[0])
    U=math_(t,'DIVIDE',s.outputs[0],2.7);V=math_(t,'DIVIDE',s.outputs[1],2.9);fu=math_(t,'FRACT',U);fv=math_(t,'FRACT',V)
    en=lambda f,a,z:math_(t,'MULTIPLY',math_(t,'GREATER_THAN',f,a),math_(t,'LESS_THAN',f,z))
    w=math_(t,'MULTIPLY',en(fu,.26,.74),en(fv,.34,.80));marco=math_(t,'MULTIPLY',en(fu,.20,.80),en(fv,.29,.85))
    cel=nodo(t,'CombineXYZ');L(math_(t,'FLOOR',U),cel.inputs[0]);L(math_(t,'FLOOR',V),cel.inputs[1]);wn=nodo(t,'TexWhiteNoise');L(cel.outputs[0],wn.inputs[0])
    prende=math_(t,'MULTIPLY',w,math_(t,'GREATER_THAN',wn.outputs[0],.87))
    ns=nodo(t,'TexNoise');ns.inputs['Scale'].default_value=.25;suc=mezcla(t,.35,c,ns.outputs[0],'MULTIPLY')
    losa=math_(t,'LESS_THAN',fv,.05);q=mezcla(t,math_(t,'MULTIPLY',losa,.35),suc,(.25,.22,.19));q=mezcla(t,math_(t,'MULTIPLY',marco,.6),q,(.72,.68,.60));q=mezcla(t,w,q,(.03,.045,.06));L(q,b.inputs['Base Color'])
    L(math_(t,'SUBTRACT',.85,math_(t,'MULTIPLY',w,.72)),b.inputs['Roughness']);b.inputs['Emission Color'].default_value=(1,.60,.22,1);L(math_(t,'MULTIPLY',prende,2.2),b.inputs['Emission Strength']);return m
def m_techo(n,per,fuerza,rug):
    m,t,b=mat(n);L=t.links.new;c=nodo(t,'VertexColor',layer_name='c').outputs[0];u=nodo(t,'UVMap',uv_map='uv')
    ns=nodo(t,'TexNoise');ns.inputs['Scale'].default_value=.6;ns.inputs['Detail'].default_value=6;n2=nodo(t,'TexNoise');n2.inputs['Scale'].default_value=3
    q=mezcla(t,.65,c,ns.outputs[0],'OVERLAY');q=mezcla(t,.3,q,n2.outputs[1],'OVERLAY')
    if per:
        w=nodo(t,'TexWave');L(u.outputs[0],w.inputs[0]);w.inputs['Scale'].default_value=per;q=mezcla(t,fuerza,q,w.outputs[0],'MULTIPLY');bp=nodo(t,'Bump');bp.inputs['Strength'].default_value=.6;bp.inputs['Distance'].default_value=.15;L(w.outputs[1],bp.inputs['Height']);L(bp.outputs[0],b.inputs['Normal'])
    L(q,b.inputs['Base Color']);b.inputs['Roughness'].default_value=rug;return m
def m_ruido(n,a,z,esc,rug=.95):
    m,t,b=mat(n);ns=nodo(t,'TexNoise');ns.inputs['Scale'].default_value=esc;ns.inputs['Detail'].default_value=8;g=nodo(t,'TexCoord');t.links.new(g.outputs['Object'],ns.inputs[0]);r=nodo(t,'ValToRGB');r.color_ramp.elements[0].position=.35;r.color_ramp.elements[1].position=.65;r.color_ramp.elements[0].color=(*a,1);r.color_ramp.elements[1].color=(*z,1);t.links.new(ns.outputs[0],r.inputs[0]);t.links.new(r.outputs[0],b.inputs['Base Color']);b.inputs['Roughness'].default_value=rug;return m
class Malla:
    def __init__(s):s.v=[];s.f=[];s.u=[];s.c=[];s.m=[]
    def cara(s,p,uv,c,m=0):
        i=len(s.v);s.v+=p;s.f.append((i,len(p)));s.u+=uv;s.c+=[c]*len(p);s.m.append(m)
    def crea(s,n,mats):
        me=bpy.data.meshes.new(n);v=np.array(s.v,'f');me.vertices.add(len(v));me.vertices.foreach_set('co',v.ravel());me.loops.add(len(v));me.loops.foreach_set('vertex_index',np.arange(len(v)));f=np.array(s.f);me.polygons.add(len(f));me.polygons.foreach_set('loop_start',f[:,0]);me.polygons.foreach_set('loop_total',f[:,1]);me.polygons.foreach_set('material_index',np.array(s.m))
        me.uv_layers.new(name='uv').data.foreach_set('uv',np.array(s.u,'f').ravel());a=me.color_attributes.new('c','FLOAT_COLOR','CORNER');c=np.ones((len(v),4),'f');c[:,:3]=np.array(s.c,'f');a.data.foreach_set('color',c.ravel())
        for x in mats:me.materials.append(x)
        me.update(calc_edges=True);me.validate();o=bpy.data.objects.new(n,me);col.objects.link(o);return o
lin=lambda h:tuple(((int(h[i:i+2],16)/255)**2.2) for i in(1,3,5))
PAR=[lin(c) for c in('#EFE6D6','#E3D3BC','#F4F1EA','#D9B99A','#C9CDC6','#E8C9A8','#A9644B','#E9D27E','#BFD0C4','#DB9C77','#8E5A44')]
TEJ=[lin(c) for c in('#A5583A','#8C4630','#B56B48','#7A4130','#9A5A42')];ZIN=[lin(c) for c in('#8E9698','#A9ADA8','#7C8A92','#8F7A66')];PLA=[lin(c) for c in('#A8A193','#8F897E','#BDB5A6','#78736B')]
VIS=lambda x,y:-7500<x<5500 and -3300<y<6500
# ---------- casas
import mathutils
def comercio(q,top,h,c,d,n,u0,u1,v0,v1):
    # local grande: vitrina y aviso encendidos en la fachada, claraboyas y equipos de aire en la cubierta
    from shapely.geometry import Polygon,box as bx,Point;pg=Polygon(q).buffer(-2.5);k=len(q);hv=min(4.2,h*.6)
    for j in range(k):
        A,B=q[j],q[(j+1)%k];l=np.hypot(*(B-A))
        if l<7:continue
        e=(B-A)/l;o=np.array([e[1],-e[0]])*.12;P=lambda s,z:(*(A+e*s+o),z);ng=max(1,int(l/6))
        for g in range(ng):
            s0=l*g/ng+.5;s1=l*(g+1)/ng-.5;M.cara([P(s0,top-h+.5),P(s1,top-h+.5),P(s1,top-h+hv),P(s0,top-h+hv)],[(0,0)]*4,(1,.7,.35),4 if rnd.random()<.55 else 5)
        M.cara([P(.3,top-.2),P(l-.3,top-.2),P(l-.3,top+.6),P(.3,top+.6)],[(0,-9)]*4,lin('#A9512F'),0)
    if pg.is_empty:return
    L_=u1-u0;A_=v1-v0;C=lambda u,v:d*u+n*v
    def caja_(u,v,a,b,h_,cc,m):
        B=[C(u-a,v-b),C(u+a,v-b),C(u+a,v+b),C(u-a,v+b)]
        if not all(pg.contains(Point(*z)) for z in B):return
        for j in range(4):M.cara([(*B[j],top),(*B[(j+1)%4],top),(*B[(j+1)%4],top+h_),(*B[j],top+h_)],[(0,-9)]*4,lin('#CFCBC2'),0)
        M.cara([(*z,top+h_) for z in B],[(0,0)]*4,cc,m)
    for u in np.arange(u0+7,u1-5,9.):
        for v in ((v0+v1)/2,) if A_<34 else (v0+A_*.3,v0+A_*.7):caja_(u,v,1.6,min(5,A_*.14),.9,(.3,.4,.5),5)
        if rnd.random()<.6:caja_(u+4.4,v0+A_*rnd.uniform(.15,.85),1.3,1.0,1.5,ZIN[1],3)
cas=[c for c in D['casa'] if VIS(*c[0][0])];M=Malla();tanques=[];cen=[]
for p,h,t,mm in cas:
    q=np.array(p);
    if ((q-np.roll(q,-1,0))[:,0]*0).size<3:continue
    a=sum(q[i-1][0]*q[i][1]-q[i][0]*q[i-1][1] for i in range(len(q)))/2
    if a<0:q=q[::-1];a=-a
    c=q.mean(0);cen.append(c);z0=float(alt([c[0]],[c[1]])[0]);h=max(2.8,h);cp=PAR[rnd.randrange(len(PAR))] if mm not in(97,98,99) else PAR[(0,2,2,1,4)[rnd.randrange(5)]];k=rnd.uniform(.8,1.1);cp=tuple(v*k for v in cp);des=rnd.randrange(400)*2.7
    e=np.roll(q,-1,0)-q;le=np.hypot(*e.T);i=int(le.argmax());d=e[i]/le[i];n=np.array([-d[1],d[0]]);uu=q@d;vv=q@n;u0,u1,v0,v1=uu.min(),uu.max(),vv.min(),vv.max();caja=(u1-u0)*(v1-v0)
    gable=(t in(0,1) and a>caja*.80 and v1-v0<22 and h<13) or(mm==97 and a>caja*.7)
    top=z0+h;per=0
    for j in range(len(q)):
        A,B=q[j],q[(j+1)%len(q)];l=le[j]
        if l<.05:continue
        M.cara([(*A,z0-3),(*B,z0-3),(*B,top),(*A,top)],[(per+des,-3),(per+l+des,-3),(per+l+des,h),(per+des,h)] if mm!=98 else [(0,-9)]*4,cp,0);per+=l
    if gable:
        if u1-u0<v1-v0:d,n=n,-d;uu=q@d;vv=q@n;u0,u1,v0,v1=uu.min(),uu.max(),vv.min(),vv.max()
        al=.35;u0-=al;u1+=al;v0-=al;v1+=al;vm=(v0+v1)/2;hr=(v1-v0)/2*.42;P3=lambda u,v,z:(*(d*u+n*v),z);ct=TEJ[rnd.randrange(5)];k=rnd.uniform(.75,1.15);ct=tuple(v*k for v in ct);s=(v1-v0)/2*1.08
        M.cara([P3(u0,v0,top-.1),P3(u1,v0,top-.1),P3(u1,vm,top+hr),P3(u0,vm,top+hr)],[(u0,0),(u1,0),(u1,s),(u0,s)],ct,1);M.cara([P3(u1,v1,top-.1),P3(u0,v1,top-.1),P3(u0,vm,top+hr),P3(u1,vm,top+hr)],[(u1,0),(u0,0),(u0,s),(u1,s)],ct,1)
        M.cara([P3(u0+al,v1-al,top-.1),P3(u0+al,v0+al,top-.1),P3(u0+al,vm,top+hr)],[(0,-9)]*3,cp,0);M.cara([P3(u1-al,v0+al,top-.1),P3(u1-al,v1-al,top-.1),P3(u1-al,vm,top+hr)],[(0,-9)]*3,cp,0)
    else:
        zin=mm!=98 and(t in(2,4) or(t<2 and rnd.random()<.6));ct=(ZIN if zin else PLA);ct=ct[rnd.randrange(4)] if mm!=98 else lin('#D9D5CB')
        if t<2 and zin:ct=TEJ[rnd.randrange(5)]
        inc=.10 if zin else 0;pv=(vv-v0)*inc;M.cara([(*q[j],top+.05+pv[j]) for j in range(len(q))],[(uu[j],vv[j]) for j in range(len(q))],ct,2 if zin else 3)
        for j in range(len(q)):
            A,B=q[j],q[(j+1)%len(q)];pj=pv[(j+1)%len(q)];b=.05 if zin else .9
            M.cara([(*A,top-.1),(*B,top-.1),(*B,top+b+pj),(*A,top+b+pv[j])],[(0,-9)]*4,cp,0)
            if not zin:
                m_=c-(A+B)/2;m_=m_/max(np.hypot(*m_),.1)*.2;M.cara([(*(B+m_),top),(*(A+m_),top),(*(A+m_),top+.9),(*(B+m_),top+.9)],[(0,-9)]*4,cp,0);M.cara([(*A,top+.9),(*B,top+.9),(*(B+m_),top+.9),(*(A+m_),top+.9)],[(0,-9)]*4,cp,0)
        if mm==98:comercio(q,top,h,c,d,n,u0,u1,v0,v1)
        if not zin and mm!=98 and rnd.random()<.75:tanques.append((c[0]+rnd.uniform(-2,2),c[1]+rnd.uniform(-2,2),top))
        if not zin and mm!=98 and rnd.random()<.45 and a>60:
            w=1.7;x,y=c+d*rnd.uniform(-2,2);B=[(x-w,y-w),(x+w,y-w),(x+w,y+w),(x-w,y+w)]
            for j in range(4):M.cara([(*B[j],top),(*B[(j+1)%4],top),(*B[(j+1)%4],top+2.5),(*B[j],top+2.5)],[(0,-9)]*4,cp,0)
            M.cara([(*b,top+2.5) for b in B],[(0,0)]*4,ZIN[1],3)
    if mm==97:   # parroquia: torre con cubierta en punta al frente
        w=2.3;q0=np.array([(u0+w+.6)*d+((v0+v1)/2+(v1-v0)*.28)*n]);x,y=q0[0];B=[np.array([x,y])+d*i*w+n*j*w for i,j in((-1,-1),(1,-1),(1,1),(-1,1))];zt=top+7.5
        for j in range(4):
            A,Bb=B[j],B[(j+1)%4];M.cara([(*A,z0-3),(*Bb,z0-3),(*Bb,zt),(*A,zt)],[(0,-9)]*4,PAR[2],0);M.cara([(*A,zt),(*Bb,zt),(x,y,zt+5)],[(0,0),(3,0),(1.5,3)],TEJ[0],1)
            e_=(Bb-A)/(2*w);o_=np.array([e_[1],-e_[0]])*.06;m1=A+e_*w*.7+o_;m2=A+e_*w*1.3+o_;M.cara([(*m1,zt-3.4),(*m2,zt-3.4),(*m2,zt-1),(*m1,zt-1)],[(0,0)]*4,(1,.6,.25),4)
M.crea('casas',[m_pared(),m_techo('teja',1.25,.55,.85),m_techo('zinc',2.2,.35,.42),m_techo('placa',0,0,.9),simple('luz',(1,.7,.35),.5,((1,.60,.22),3.2)),simple('claraboya',(.25,.35,.42),.12,((1,.75,.42),.5))]);cen=np.array(cen);print('casas',len(cen),'caras',len(M.f),round(time.time()-T0))
# ---------- terreno
gx=np.arange(-14000,14001,40.);gy=np.arange(-6000,17001,40.);X,Y=np.meshgrid(gx,gy);Z=alt(X.ravel(),Y.ravel())-.25;me=bpy.data.meshes.new('t');nx,ny=len(gx),len(gy);me.vertices.add(nx*ny);me.vertices.foreach_set('co',np.stack([X.ravel(),Y.ravel(),Z],1).astype('f').ravel());i=(np.arange(ny-1)[:,None]*nx+np.arange(nx-1)).ravel();L4=np.stack([i,i+1,i+nx+1,i+nx],1).ravel();me.loops.add(len(L4));me.loops.foreach_set('vertex_index',L4);me.polygons.add(len(i));me.polygons.foreach_set('loop_start',np.arange(len(i))*4);me.polygons.foreach_set('loop_total',np.full(len(i),4));me.polygons.foreach_set('use_smooth',np.ones(len(i),bool));me.update(calc_edges=True)
g_=np.clip(F,0,1);l_=g_.mean(2,keepdims=True);v_=np.clip(verde[...,None]*9,0,1);ur=np.array([.46,.42,.36])*(.55+.5*l_);ve=np.array([.36,.44,.20])*(.5+1.1*l_);g_=(g_*.35+.65*(ur*(1-v_)+ve*v_))*(.95-.25*np.clip(l_-.45,0,1));Image.fromarray((np.clip(g_,0,1)*255).astype('uint8')).save('suelo.png');uv=me.uv_layers.new(name='uv');vx=X.ravel()[L4];vy=Y.ravel()[L4];W_,H_=fot.shape[1]*fr,fot.shape[0]*fr;uv.data.foreach_set('uv',np.stack([(vx-fx)/W_,1-(fy-vy)/H_],1).astype('f').ravel())
m,t,b=mat('suelo');im=nodo(t,'TexImage');im.image=bpy.data.images.load(__import__('os').path.abspath('suelo.png'));im.interpolation='Cubic';ns=nodo(t,'TexNoise');ns.inputs['Scale'].default_value=.12;ns.inputs['Detail'].default_value=10;gg=nodo(t,'TexCoord');t.links.new(gg.outputs['Object'],ns.inputs[0]);q=mezcla(t,.7,im.outputs[0],ns.outputs[0],'OVERLAY');q=mezcla(t,.55,q,(.40,.42,.26),'MULTIPLY');t.links.new(q,b.inputs['Base Color']);b.inputs['Roughness'].default_value=1;me.materials.append(m);col.objects.link(bpy.data.objects.new('terreno',me))
# ---------- vías
AN_V={'motorway':13,'trunk':13,'primary':12,'secondary':11,'tertiary':8.5,'minor':6.2,'service':4.5,'track':3,'path':2.2};GR=('motorway','trunk','primary','secondary','tertiary')
def cinta(M,p,w,z,c=(0,0,0),m=0,extra=0):
    p=np.array(p,'f');k=np.r_[True,np.hypot(*np.diff(p,axis=0).T)>.4];p=p[k]
    if len(p)<2:return
    # más puntos para seguir el relieve
    o=[p[0]]
    for a,b_ in zip(p,p[1:]):
        n=max(1,int(np.hypot(*(b_-a))/25));o+=[a+(b_-a)*j/n for j in range(1,n+1)]
    p=np.array(o);d=np.gradient(p,axis=0);d/=np.maximum(np.hypot(*d.T),1e-6)[:,None];p[0]-=d[0]*extra;p[-1]+=d[-1]*extra;n=np.stack([-d[:,1],d[:,0]],1)*w/2;zz=alt(p[:,0],p[:,1])+z;s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
    for j in range(len(p)-1):M.cara([(*(p[j]-n[j]),zz[j]),(*(p[j+1]-n[j+1]),zz[j+1]),(*(p[j+1]+n[j+1]),zz[j+1]),(*(p[j]+n[j]),zz[j])],[(s[j],0),(s[j+1],0),(s[j+1],w),(s[j],w)],c,m)
V=Malla();puntos=[]
for p,k in D['via']:
    if k not in AN_V or not VIS(*p[0]):continue
    w=AN_V[k];g=k in GR;f=.02*GR[::-1].index(k) if g else 0
    if k in('path','track'):cinta(V,p,w,.12,m=3);continue
    cinta(V,p,w+3.6,.10+f,m=0,extra=1.5);cinta(V,p,w,.22+f,m=1,extra=w/2.2)
    if g:
        cinta(V,p,.35,.36+f,m=2)
        for s in(-1,1):
            q=np.array(p,'f');d=np.gradient(q,axis=0);d/=np.maximum(np.hypot(*d.T),1e-6)[:,None];cinta(V,q+np.stack([-d[:,1],d[:,0]],1)*s*(w/2+.2),.55,.42+f,m=2)
        q=np.array(p);
        for a,b_ in zip(q,q[1:]):
            l=np.hypot(*(b_-a));
            for _ in range(int(l/17+rnd.random())):
                s=rnd.random();d=(b_-a)/max(l,.1);lado=rnd.choice((-1,1));puntos.append((*(a+(b_-a)*s+np.array([d[1],-d[0]])*lado*w*.24),math.atan2(d[1],d[0])+(math.pi if lado<0 else 0)))
    elif k=='minor':
        cinta(V,p,.28,.30,m=4)
        q=np.array(p)
        for a,b_ in zip(q,q[1:]):
            l=np.hypot(*(b_-a))
            for _ in range(int(l/42+rnd.random())):
                s=rnd.random();d=(b_-a)/max(l,.1);lado=rnd.choice((-1,1));puntos.append((*(a+(b_-a)*s+np.array([d[1],-d[0]])*lado*w*.33),math.atan2(d[1],d[0])))
V.crea('vias',[m_ruido('anden',(.30,.28,.25),(.42,.39,.35),.4),m_ruido('asfalto',(.035,.036,.04),(.07,.07,.072),.3,.65),simple('oro',(1,.6,.15),.5,((1,.42,.06),2.6)),m_ruido('trocha',(.35,.25,.15),(.5,.38,.24),.3),simple('oro2',(1,.6,.2),.5,((1,.45,.10),.5))])
G=Malla()
def poli(p,z,m):
    q=np.array(p[:-1] if p[0]==p[-1] else p);zz=alt(q[:,0],q[:,1])
    G.cara([(*a,float(b_)+z) for a,b_ in zip(q,zz)],[(0,0)]*len(q),(0,0,0),m)
for p,k in D['agua']:
    if VIS(*p[0]):poli(p,.25,1)
for p,k in D['verde']:
    if VIS(*p[0]) and -2600<p[0][0]<1800 and -2000<p[0][1]<1900:poli(p,.02,0)
for p,k in D['rio']:
    if VIS(*p[0]):cinta(G,p,9 if k=='river' else 4.5,.05,m=1)
agua=simple('agua',(.02,.07,.10),.08);G.crea('verdes',[m_ruido('pasto',(.045,.085,.02),(.10,.15,.035),.15),agua])
# ---------- lugares emblemáticos
B_=Malla();BL=lin('#F1ECE0');RO=lin('#A9512F')
def bloque(p,z0,z1,c,m=0,tapa=1):
    p=[tuple(q) for q in p];
    if sum(p[i-1][0]*p[i][1]-p[i][0]*p[i-1][1] for i in range(len(p)))<0:p=p[::-1]
    for i in range(len(p)):A,Bb=p[i],p[(i+1)%len(p)];B_.cara([(*A,z0),(*Bb,z0),(*Bb,z1),(*A,z1)],[(0,-9)]*4,c,m)
    if tapa:B_.cara([(*q,z1) for q in p],[(0,0)]*len(p),c,m)
    return p
def marco(q):
    q=np.array(q);import cv2;(cx,cy),(a,b_),an=cv2.minAreaRect(q.astype('f'));d=np.array([math.cos(math.radians(an)),math.sin(math.radians(an))])
    if a<b_:a,b_=b_,a;d=np.array([-d[1],d[0]])
    if d[0]>0:d=-d   # el frente mira a la plaza (occidente)
    return np.array([cx,cy]),d,np.array([-d[1],d[0]]),a,b_
c,d,n,a,b_=marco(D['iglesia']);z=float(alt([c[0]],[c[1]])[0]);R4=lambda u0,u1,v0,v1:[c+d*u0+n*v0,c+d*u1+n*v0,c+d*u1+n*v1,c+d*u0+n*v1]
bloque(R4(-a/2,a/2,-b_*.42,b_*.42),z-1,z+8,BL);bloque(R4(-a/2,a/2-1,-b_*.24,b_*.24),z+7,z+14,BL,tapa=0)
def dosaguas(u0,u1,v,zb,h):
    q=lambda u,w,zz:(*(c+d*u+n*w),zz)
    for s_ in(-1,1):B_.cara([q(u0,s_*v,zb),q(u1,s_*v,zb),q(u1,0,zb+h),q(u0,0,zb+h)],[(u0,0),(u1,0),(u1,v),(u0,v)],RO,1)
    for u in(u0,u1):B_.cara([q(u,-v,zb),q(u,v,zb),q(u,0,zb+h)],[(0,-9)]*3,BL,0)
dosaguas(-a/2,a/2-1,b_*.26,z+13.8,4.6)
for s_ in(-1,1):
    w=b_*.10;v=s_*b_*.30;bloque(R4(a/2-w*2,a/2,v-w,v+w),z-1,z+22,BL);bloque(R4(a/2-w*2-.4,a/2+.4,v-w-.4,v+w+.4),z+15,z+15.7,PLA[2]);bloque(R4(a/2-w*2-.5,a/2+.5,v-w-.5,v+w+.5),z+22,z+22.8,PLA[2]);bloque(R4(a/2-w*1.7,a/2-w*.3,v-w*.7,v+w*.7),z+22.8,z+27,BL)
    t0=c+d*(a/2-w)+n*v;Q=R4(a/2-w*2,a/2,v-w,v+w)
    for i in range(4):B_.cara([(*Q[i],z+27),(*Q[(i+1)%4],z+27),(*t0,z+35)],[(0,0),(4,0),(2,4)],RO,1)
    for u in(a/2+.06,):
        for zz in(z+9,z+17.5):q=lambda vv,h:(*(c+d*u+n*vv),h);B_.cara([q(v-1.1,zz),q(v+1.1,zz),q(v+1.1,zz+3.6),q(v-1.1,zz+3.6)],[(0,0)]*4,(1,.6,.25),2)
q=lambda vv,h:(*(c+d*(a/2+.06)+n*vv),h);B_.cara([q(-2,z),q(2,z),q(2,z+5.5),q(-2,z+5.5)],[(0,0)]*4,(1,.6,.25),2)
p=np.array(D['plaza'][:-1]);zp=float(alt([p[:,0].mean()],[p[:,1].mean()])[0]);bloque(p,zp-1,zp+.45,lin('#CDBFA8'),3);pc=p.mean(0)
for rr,h,m in((7,1.0,3),(6,1.05,4),(2,2.6,3),(1.2,4.2,3)):bloque([pc+np.array([math.cos(t_),math.sin(t_)])*rr for t_ in np.arange(16)*math.pi/8],zp+.4,zp+h,lin('#D9CDB8'),m)
PLA_ARB=[]
for i in range(-1,2):
    for lx,ly in((-24,i*18),(24,i*18),(i*14,-26),(i*14,26)):PLA_ARB.append((pc[0]+lx,pc[1]+ly,zp+.4))
CC={'soccer':5,'tennis':6,'running':7,'basketball':8,'volleyball':8,'multi':8,'roller_skating':8,'':5};NIV={'running':.10}
for p,sp,k in D['cancha']:
    if k=='stadium':continue
    q=np.array(p[:-1]);zz=float(alt(q[:,0],q[:,1]).max());sp='running' if k=='track' and sp=='running' else sp;m=CC.get(sp,8);B_.cara([(*v,zz+(.14 if m!=7 else .06)) for v in q],[(0,0)]*len(q),(0,0,0),m)
    if m in(5,6,8) and k=='pitch':
        cc,dd,nn,aa,bb=marco(q);aa-=2;bb-=2
        L_=[[(-1,-1),(1,-1)],[(1,-1),(1,1)],[(1,1),(-1,1)],[(-1,1),(-1,-1)],[(0,-1),(0,1)]]
        for (u0,v0),(u1,v1) in L_:
            A=cc+dd*u0*aa/2+nn*v0*bb/2;E_=cc+dd*u1*aa/2+nn*v1*bb/2;t_=(E_-A)/max(np.hypot(*(E_-A)),.1);nm_=np.array([-t_[1],t_[0]])*.12;B_.cara([(*(A-nm_),zz+.2),(*(E_-nm_),zz+.2),(*(E_+nm_),zz+.2),(*(A+nm_),zz+.2)],[(0,0)]*4,(0,0,0),9)
        if aa*bb>5000:
            cr=[cc+(dd*math.cos(t_)+nn*math.sin(t_))*9.15 for t_ in np.arange(25)*math.pi/12]
            for A,E_ in zip(cr,cr[1:]):t_=(E_-A)/np.hypot(*(E_-A));nm_=np.array([-t_[1],t_[0]])*.12;B_.cara([(*(A-nm_),zz+.2),(*(E_-nm_),zz+.2),(*(E_+nm_),zz+.2),(*(A+nm_),zz+.2)],[(0,0)]*4,(0,0,0),9)
            for s_ in(-1,1):   # gradería y torres de luz
                v0=bb/2+9
                for g in range(7):bloque([cc+dd*u+nn*s_*v for u,v in((-aa*.36,v0+g*1.1),(aa*.36,v0+g*1.1),(aa*.36,v0+g*1.1+1.1),(-aa*.36,v0+g*1.1+1.1))],zz,zz+.8+g*.55,lin('#C9C2B4'),3)
                if s_>0:bloque([cc+dd*u+nn*s_*v for u,v in((-aa*.30,v0+2),(aa*.30,v0+2),(aa*.30,v0+10),(-aa*.30,v0+10))],zz+9,zz+9.4,lin('#D8D8D2'),3)
                for e_ in(-1,1):t0=cc+dd*e_*aa*.42+nn*s_*(v0+3);bloque([t0+np.array(o_) for o_ in((-.4,-.4),(.4,-.4),(.4,.4),(-.4,.4))],zz,zz+24,PLA[1],3);bloque([t0+np.array(o_) for o_ in((-2,-.5),(2,-.5),(2,.5),(-2,.5))],zz+23,zz+25,PLA[1],2)
for p in D['parqueo']:
    q=np.array(p[:-1]);zz=float(alt(q[:,0],q[:,1]).max());B_.cara([(*v,zz+.1) for v in q],[(0,0)]*len(q),(0,0,0),10)
    from shapely.geometry import Polygon as Pg_;g_=Pg_(p).buffer(-1.5);cc,dd,nn,aa,bb=marco(q);an_=math.atan2(nn[1],nn[0])
    for v in np.arange(-bb/2+3.5,bb/2-2,8.):
        for u in np.arange(-aa/2+2,aa/2-1,2.7):
            z=cc+dd*u+nn*v
            if rnd.random()<.55 and g_.contains(Pg_([z+nn*2+dd,z+nn*2-dd,z-nn*2-dd,z-nn*2+dd])):puntos.append((*z,an_))
for x,y,m_ in D['gasolina']:
    a_=[np.array([q[0],q[1]]) for q in D['via'] and [min((tuple(w_) for v_,k_ in D['via'] if k_ in GR for w_ in v_),key=lambda w_:math.dist(w_,(x,y)))]][0]-np.array([x,y]);e=a_/max(np.hypot(*a_),.1);f=np.array([-e[1],e[0]]);o_=np.array([x,y]);z=float(alt([x],[y])[0]);Q=lambda u,v,a,b:[o_+e*(u-a)+f*(v-b),o_+e*(u+a)+f*(v-b),o_+e*(u+a)+f*(v+b),o_+e*(u-a)+f*(v+b)]
    cm=lin({'P':'#1F6B3A','T':'#C8342B','B':'#2E7D4F'}.get(m_[:1],'#C9A13B'));bloque(Q(0,0,5.5,9),z+5,z+6,cm,3);bloque(Q(0,0,5.2,8.7),z+6,z+6.1,lin('#E9E6DE'),3)
    for v in(-6,6):
        for u in(-3,3):bloque(Q(u,v,.25,.25),z-1,z+5,BL,3)
    B_.cara([(*w_,z+4.95) for w_ in Q(0,0,4.6,8)],[(0,0)]*4,(1,.6,.25),2)
B_.crea('emblemas',[m_techo('muro',0,0,.8),bpy.data.materials['teja'],simple('vitral',(1,.6,.2),.4,((1,.55,.18),3)),m_techo('piedra',0,0,.85),agua,m_ruido('cancha',(.05,.13,.025),(.075,.18,.035),.2),simple('polvo',(.42,.14,.06)),simple('pista',(.35,.08,.045)),simple('placa2',(.13,.34,.42)),simple('raya',(.8,.8,.75)),m_ruido('parqueo',(.05,.05,.054),(.09,.09,.092),.3,.7)])
print('vías',round(time.time()-T0))
# ---------- árboles
def arbol(n,sem,r,h,palma=False):
    rr=np.random.RandomState(sem);M=Malla();cv=(.09,.06,.035)
    for j in range(5):
        a,b_=j*2*math.pi/5,(j+1)*2*math.pi/5;w=.05*h if not palma else .018*h;ht=h*.5 if not palma else h*.93;M.cara([(w*math.cos(a),w*math.sin(a),-1),(w*math.cos(b_),w*math.sin(b_),-1),(w*.6*math.cos(b_),w*.6*math.sin(b_),ht),(w*.6*math.cos(a),w*.6*math.sin(a),ht)],[(0,0)]*4,cv,0)
    if palma:
        for j in range(13):
            a=j*2.4;l=r*rr.uniform(.8,1.1);d=np.array([math.cos(a),math.sin(a)]);nn=np.array([-d[1],d[0]])*.35;e=rr.uniform(.0,.5);Q=[(0,h*.92),(l*.45,h*.92+l*(.32*e+.1)),(l,h*.92-l*(.5-.5*e))]
            for (r0,z0),(r1,z1) in zip(Q,Q[1:]):M.cara([(*(d*r0-nn),z0),(*(d*r1-nn*.6),z1),(*(d*r1+nn*.6),z1),(*(d*r0+nn),z0)],[(0,0)]*4,(.07,.13,.03),0)
        return M.crea(n,[hoja])
    N=520
    # copa: racimos de hojas orientadas al azar sobre varias bolas
    bol=[(rr.normal(0,.42*r,2),h*rr.uniform(.5,.85),r*rr.uniform(.42,.7)) for _ in range(9)]
    for (bx,by),bz,br in bol:
        for _ in range(N//9):
            d=rr.normal(size=3);d/=np.linalg.norm(d);d[2]=abs(d[2])*1.0 if rr.rand()<.7 else d[2];c=np.array([bx,by,bz])+d*br*rr.uniform(.8,1.05);u=np.cross(d,rr.normal(size=3));u/=np.linalg.norm(u);v=np.cross(d,u);s=r*rr.uniform(.13,.24);k=(.55+.6*(c[2]-h*.4)/(h*.6))*rr.uniform(.7,1.25);cc=(.075*k,.125*k,.025*k)
            M.cara([tuple(c+u*s),tuple(c+v*s*.8+d*s*.25),tuple(c-u*s),tuple(c-v*s*.8+d*s*.1)],[(0,0)]*4,cc,0)
    return M.crea(n,[hoja])
hoja,t,b=mat('hoja');vc=nodo(t,'VertexColor',layer_name='c');oi=nodo(t,'ObjectInfo');hs=nodo(t,'HueSaturation');t.links.new(vc.outputs[0],hs.inputs['Color']);t.links.new(math_(t,'ADD',.455,math_(t,'MULTIPLY',oi.outputs['Random'],.07)),hs.inputs['Hue']);t.links.new(math_(t,'ADD',.75,math_(t,'MULTIPLY',oi.outputs['Random'],.8)),hs.inputs['Value']);t.links.new(hs.outputs[0],b.inputs['Base Color']);b.inputs['Roughness'].default_value=.7;b.inputs['Transmission Weight'].default_value=0
def coleccion(n,obs):
    c=bpy.data.collections.new(n)
    for o in obs:col.objects.unlink(o);c.objects.link(o)
    return c
def siembra(n,c,pts,esc,rot):
    me=bpy.data.meshes.new(n);me.vertices.add(len(pts));me.vertices.foreach_set('co',np.array(pts,'f').ravel());a=me.attributes.new('esc','FLOAT','POINT');a.data.foreach_set('value',np.array(esc,'f'));a=me.attributes.new('rot','FLOAT','POINT');a.data.foreach_set('value',np.array(rot,'f'));o=bpy.data.objects.new(n,me);col.objects.link(o)
    g=bpy.data.node_groups.new(n,'GeometryNodeTree');g.interface.new_socket('Geometry',in_out='INPUT',socket_type='NodeSocketGeometry');g.interface.new_socket('Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry');N=g.nodes.new;L=g.links.new;I=N('NodeGroupInput');Ou=N('NodeGroupOutput');ip=N('GeometryNodeInstanceOnPoints');ci=N('GeometryNodeCollectionInfo');ci.inputs[0].default_value=c;ci.inputs[1].default_value=True;ci.inputs[2].default_value=True
    mp=N('GeometryNodeMeshToPoints');L(I.outputs[0],mp.inputs[0]);L(mp.outputs[0],ip.inputs['Points']);L(ci.outputs[0],ip.inputs['Instance']);ip.inputs['Pick Instance'].default_value=True
    e=N('GeometryNodeInputNamedAttribute');e.data_type='FLOAT';e.inputs[0].default_value='esc';L(e.outputs[0],ip.inputs['Scale']);r=N('GeometryNodeInputNamedAttribute');r.data_type='FLOAT';r.inputs[0].default_value='rot';x=N('ShaderNodeCombineXYZ');L(r.outputs[0],x.inputs[2]);L(x.outputs[0],ip.inputs['Rotation']);L(ip.outputs[0],Ou.inputs[0]);o.modifiers.new('g','NODES').node_group=g
A=coleccion('arb',[arbol(f'a{i}',i,3.2+.35*i,6.5+.8*i) for i in range(6)])
# lo ocupado por casas y vías, a 2 m por punto
from PIL import ImageDraw
bx0,by1,re=-7600,6600,2.;oc=Image.new('L',(int(13200/re),int(10000/re)));dr_=ImageDraw.Draw(oc);TP=lambda p:[((x-bx0)/re,(by1-y)/re) for x,y in p]
for c in cas:dr_.polygon(TP(c[0]),fill=1)
for p,k in D['via']:dr_.line(TP(p),fill=1,width=int((AN_V.get(k,3)+4)/re))
for p,k in D['agua']:dr_.polygon(TP(p),fill=1)
for p,sp,k in D['cancha']:
    if k!='stadium':dr_.polygon(TP(p),fill=1)
dr_.polygon(TP(D['plaza']),fill=1);dr_.polygon(TP(D['iglesia']),fill=1)
for p,k in D['rio']:dr_.line(TP(p),fill=1,width=4)
oc=nd.binary_dilation(np.array(oc)>0);n=2000000;x=np.r_[rs.uniform(-7500,5500,n),rs.uniform(-13000,13000,n)];y=np.r_[rs.uniform(-3200,6500,n),rs.uniform(-4000,14000,n)];gv=muestra(verde,x,y);lu=muestra(lum,x,y)
i_=((by1-y)/re).astype(int);j_=((x-bx0)/re).astype(int);d_=(i_>=0)&(i_<oc.shape[0])&(j_>=0)&(j_<oc.shape[1]);lib=np.ones(len(x),bool);lib[d_]=~oc[i_[d_],j_[d_]]
mac=nd.gaussian_filter(rs.rand(400,400),2.2);mac=(mac-mac.mean())/mac.std();gr=mac[((y+5000)/55).astype(int)%400,((x+15000)/55).astype(int)%400]
pr=np.clip((gv-.035)*7,0,1)*np.clip((.56-lu)*4.5,0,1)*np.clip(.55+.5*gr,.05,1)+.045*((x>-2600)&(x<1500)&(y>-2000)&(y<1700))+.01;fz=lambda lo,la:((mx(lo)-ox)*K,(my(la)-oy)*K)
(zx0,zy0),(zx1,zy1)=fz(-74.46,4.305),fz(-74.30,4.46);ok=lib&(rs.rand(len(x))<pr*np.where(np.arange(len(x))<n,.95,.6))&~((x>zx0)&(x<zx1)&(y>zy0)&(y<zy1));x,y=x[ok],y[ok];AR=np.load('arboles.npz')
es=np.r_[rs.uniform(.75,1.6,len(x)),np.clip(AR['h']/9.2*rs.uniform(.85,1.1,len(AR['h'])),.42,2.6)];x,y=np.r_[x,AR['x']],np.r_[y,AR['y']];z=alt(x,y)
siembra('arboles',A,np.stack([x,y,z],1),es,rs.uniform(0,6.28,len(x)));print('árboles',len(x),round(time.time()-T0))
# palmas en la Avenida Las Palmas
pal=[]
for p,nm,k in D['nom']:
    if nm and 'Palmas' in nm:
        q=np.array(p)
        for a,b_ in zip(q,q[1:]):
            l=np.hypot(*(b_-a));d=(b_-a)/max(l,.1)
            for s in np.arange(6,l,14):
                for la in(-1,1):pal.append((*(a+d*s+np.array([-d[1],d[0]])*la*7.6),0))
if pal:siembra('palmas',coleccion('pal',[arbol('p0',1,3.4,11,True),arbol('p1',2,3.1,9.5,True)]),pal,rs.uniform(.85,1.15,len(pal)),rs.uniform(0,6,len(pal)))
# tanques y carros
def caja(M,x0,x1,y0,y1,z0,z1,c,m=0):
    p=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    for j in range(4):M.cara([(*p[j],z0),(*p[(j+1)%4],z0),(*p[(j+1)%4],z1),(*p[j],z1)],[(0,0)]*4,c,m)
    M.cara([(*a,z1) for a in p],[(0,0)]*4,c,m)
def cil(n,c):
    M=Malla();p=[(.6*math.cos(a),.6*math.sin(a)) for a in np.arange(10)*.628]
    for j in range(10):M.cara([(*p[j],0),(*p[(j+1)%10],0),(*p[(j+1)%10],1.3),(*p[j],1.3)],[(0,0)]*4,c)
    M.cara([(*a,1.3) for a in p],[(0,0)]*10,c);return M.crea(n,[laca])
laca,t,b=mat('laca');vc=nodo(t,'VertexColor',layer_name='c');t.links.new(vc.outputs[0],b.inputs['Base Color']);b.inputs['Roughness'].default_value=.3
siembra('tanques',coleccion('tan',[cil('t0',(.015,.015,.018)),cil('t1',(.02,.07,.2)),cil('t2',(.02,.02,.02))]),tanques,rs.uniform(.9,1.2,len(tanques)),np.zeros(len(tanques)))
faro=simple('faro',(1,1,1),.4,((1,.85,.6),14));stop=simple('stop',(1,0,0),.4,((1,.05,.02),6));CA=[]
for i,c in enumerate([(.7,.7,.7),(.02,.02,.025),(.35,.36,.38),(.4,.02,.02),(.03,.08,.25),(.75,.5,.03),(.85,.85,.82)]):
    M=Malla();caja(M,-2.1,2.1,-.88,.88,.35,.95,c);caja(M,-1.3,1.0,-.76,.76,.95,1.5,(.02,.025,.03));caja(M,2.08,2.16,-.8,.8,.55,.8,c,1);caja(M,-2.16,-2.08,-.8,.8,.6,.8,c,2);CA.append(M.crea(f'c{i}',[laca,faro,stop]))
siembra('plaza',coleccion('pla',[arbol('q0',21,3.4,8)]),PLA_ARB,np.ones(len(PLA_ARB)),rs.uniform(0,6,len(PLA_ARB)));puntos=np.array(puntos);siembra('carros',coleccion('car',CA),np.c_[puntos[:,:2],alt(puntos[:,0],puntos[:,1])+.25],np.ones(len(puntos)),puntos[:,2]);print('carros',len(puntos))
# ---------- luz y cámara
s=bpy.data.lights.new('sol','SUN');s.energy=6.5;s.angle=.012;s.color=(1,.66,.36);o=bpy.data.objects.new('sol',s);el,az=math.radians(23),math.radians(258);v=mathutils.Vector((math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el)));o.rotation_euler=v.to_track_quat('Z','Y').to_euler();col.objects.link(o)
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;bg=w.node_tree.nodes['Background'];bg.inputs[0].default_value=(.30,.42,.62,1);bg.inputs[1].default_value=.55
CAM=dict(pos=(-420,-3900,2250),mira=(-420,-330,0),hfov=54,asp=1.5)
c=bpy.data.cameras.new('c');c.angle=math.radians(CAM['hfov']);c.clip_end=60000;c.clip_start=10;o=bpy.data.objects.new('c',c);o.location=CAM['pos'];o.rotation_euler=(mathutils.Vector(CAM['mira'])-o.location).to_track_quat('-Z','Y').to_euler();col.objects.link(o);sc.camera=o
sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.samples=MU;cy.use_adaptive_sampling=True;cy.adaptive_threshold=.05;cy.max_bounces=3;cy.diffuse_bounces=2;cy.glossy_bounces=1;cy.transmission_bounces=0;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.caustics_reflective=False;cy.sample_clamp_indirect=4
# OESTE=1: misma cámara con medio ancho más hacia el occidente; AN sigue siendo el ancho de la imagen original
OE=bool(__import__('os').environ.get('OESTE'));AL=round(AN/CAM['asp'])
if OE:c.angle=2*math.atan(1.5*math.tan(math.radians(CAM['hfov'])/2));AN=round(AN*1.5);c.shift_x=-1/6
sc.render.resolution_x=AN;sc.render.resolution_y=AL;sc.render.use_persistent_data=False;sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=.35
if REC:sc.render.use_border=True;sc.render.use_crop_to_border=True;sc.render.border_min_x,sc.render.border_max_x,sc.render.border_min_y,sc.render.border_max_y=REC
bpy.context.view_layer.update();Pm=o.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(),x=AN,y=AL)@o.matrix_world.inverted();json.dump({'P':[list(r) for r in Pm],'asp':CAM['asp'],'pos':CAM['pos']},open('cam_oeste.json' if OE else 'cam.json','w'))
sc.view_layers[0].use_pass_z=True;sc.use_nodes=True;tt=sc.node_tree;rl=tt.nodes.new('CompositorNodeRLayers');fo=tt.nodes.new('CompositorNodeOutputFile');fo.base_path=SAL[:-4]+'_z';fo.format.file_format='OPEN_EXR';fo.format.color_depth='32';fo.file_slots[0].path='z';tt.links.new(rl.outputs['Depth'],fo.inputs[0]);cp_=tt.nodes.new('CompositorNodeComposite');tt.links.new(rl.outputs['Image'],cp_.inputs[0])
sc.render.image_settings.color_depth='16';sc.render.image_settings.file_format='PNG';sc.render.filepath=SAL;bpy.ops.render.render(write_still=True);print('listo',round(time.time()-T0))
