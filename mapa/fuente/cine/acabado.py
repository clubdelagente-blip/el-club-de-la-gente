"""Acabado cinematográfico. python acabado.py <png 16 bits> <profundidad .npy> <salida>"""
import sys,numpy as np
from PIL import Image
from scipy import ndimage as nd
import cv2;Image.MAX_IMAGE_PIXELS=None
a=cv2.imread(sys.argv[1],-1)[...,2::-1].astype('f')/65535;z=np.load(sys.argv[2]).astype('f');h,w=z.shape;e=h/1000
Y,X=np.mgrid[0:h,0:w].astype('f');X/=h*1.5;Y/=h;XV=np.linspace(0,1,w,dtype='f')[None]
def bl(q,s):
    if s<3:return np.stack([nd.gaussian_filter(q[...,i],s) for i in range(3)],-1)
    k=max(1,int(s/2));g=q[:h//k*k,:w//k*k].reshape(h//k,k,w//k,k,3).mean((1,3));g=np.stack([nd.gaussian_filter(g[...,i],s/k) for i in range(3)],-1)
    return np.stack([np.asarray(Image.fromarray(g[...,i]).resize((w,h),Image.BICUBIC)) for i in range(3)],-1)
z=np.minimum(z,20000)
# desenfoque de lejos
f=np.clip((z-6300)/5200,0,1);b1=bl(a,1.3*e);b2=bl(a,3.2*e);t=f[...,None]*2;a=np.where(t<1,a*(1-t)+b1*t,b1*(2-t)+b2*(t-1));del b1,b2
# neblina dorada: más densa lejos y hacia el sol (izquierda)
n=1-np.exp(-np.clip(z-3600,0,None)/9500);sol=np.exp(-((X+.02)**2/.10+(Y-.13)**2/.07));col=np.array([.44,.42,.40],"f")*(1-sol[...,None])+np.array([1.0,.66,.32],"f")*sol[...,None];n=np.clip(n*(.62+.7*sol),0,.92)[...,None];a=a*(1-n)+col*n
# tono: sombras frías, luces cálidas, contraste
l=a.mean(-1,keepdims=True);a=l+(a-l)*1.12;a=np.clip(a,0,1);s=a*a*(3-2*a);a=a*.45+s*.55;l=a.mean(-1,keepdims=True)
a=a*(np.array([.90,.97,1.07],"f")*(1-l)+np.array([1.12,1.02,.86],"f")*l)
# resplandor
c=np.clip(a-.62,0,None);g=bl(c,2*e)*.7+bl(c,7*e)*.7+bl(c,26*e)*.6;a=1-(1-np.clip(a,0,1))*(1-np.clip(g*np.array([1.15,.85,.5],"f"),0,1))
a=a+np.array([.42,.22,.07],"f")*np.exp(-((X+.03)**2/.035+(Y-.16)**2/.045))[...,None]*(1-a)
# viñeta
r=((XV-.5)/.72)**2+((Y-.47)/.66)**2;a*=(1-.62*np.clip(r-.28,0,1))[...,None];a*=(1-.30*np.clip((Y-.80)/.2,0,1))[...,None]
Image.fromarray((np.clip(a,0,1)*255+np.random.rand(h,w,1).astype("f")*.9).clip(0,255).astype('uint8')).save(sys.argv[3],quality=93)
