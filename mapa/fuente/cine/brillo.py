"""Luz dorada sobre las avenidas. python brillo.py todo.jpg final.png"""
import sys,json,numpy as np,cv2
exec(open('vista.py').read().split('json.dump(dict(ancho')[0])
im=cv2.imread(sys.argv[1]);h,w=im.shape[:2];m=np.zeros((h,w),'u1')
def px(p):
    p=np.array(p,'f8');v=P@np.c_[p,alt(p[:,0],p[:,1])+.5,np.ones(len(p))].T;return np.c_[(v[0]/v[3]+1)/2*w,(1-v[1]/v[3])/2*h],v[3]
for p,n,c in D['nom']:
    g={'primary':10,'trunk':10,'secondary':8,'tertiary':4}.get(c)
    if not g:continue
    p=np.array(p,'f8');q=[p[0]]
    for a,b in zip(p,p[1:]):
        k=max(1,int(np.hypot(*(b-a))//25));q+=[a+(b-a)*i/k for i in range(1,k+1)]
    u,z=px(q)
    for a,b,z1,z2 in zip(u,u[1:],z,z[1:]):
        if min(z1,z2)>500 and max(abs(np.r_[a,b]))<3e4:cv2.line(m,tuple(np.int32(a)),tuple(np.int32(b)),int(g*25),max(1,round(g*7000/z1*.9)),cv2.LINE_AA)
m=m.astype('f')/255;gl=np.zeros((h,w),'f')
for s,k in((5,.42),(18,.42),(60,.45)):
    e=max(1,s//4);t=cv2.resize(m,(w//e,h//e),interpolation=cv2.INTER_AREA);gl+=k*cv2.resize(cv2.GaussianBlur(t,(0,0),s/e),(w,h),interpolation=cv2.INTER_LINEAR)
gl=np.clip(gl,0,.8);lum=im.mean(2).astype('f')/255
for i,c in enumerate((.20,.58,1.0)):
    a=im[...,i].astype('f')/255;im[...,i]=((1-(1-a)*(1-gl*c*(.35+.65*np.clip(lum*2.2,0,1))))*255).clip(0,255).astype('u1')
cv2.imwrite(sys.argv[2],im);cv2.imwrite('q0.jpg',cv2.resize(im,(1500,1000),interpolation=cv2.INTER_AREA));cv2.imwrite('q1.jpg',im[1900:2700,4900:6100])
