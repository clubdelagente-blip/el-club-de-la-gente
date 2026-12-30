"""Une las 12 partes del centro (t) y las 6 del occidente (o) (con un borde de más, que se funde) y su profundidad. Deja todo.png (16 bits) y todo_z.npy"""
import cv2,numpy as np,glob,os,subprocess,sys
A,L=12600,5600;W0=4200;o=np.zeros((L,A,3),'f4');w=np.zeros((L,A,1),'f4');z=np.zeros((L,A),'f4');m=.004
for f in range(3):
    for c in range(6):
        n=f'final/o{f}{c}' if c<2 else f'final/t{f}{c-2}';a=cv2.imread(n+'.png',-1)[...,:3].astype('f4');subprocess.run([sys.executable,'leez.py',n+'_z','tz.npy'],check=True,stdout=subprocess.DEVNULL);d=np.load('tz.npy');h,k=a.shape[:2]
        x=round(max(0,c/6-m)*A) if c<2 else W0+round(max(0,(c-2)/4-m)*8400);y=L-round(min(1,1-f/3+m)*L);y=max(0,min(y,L-h));x=min(x,A-k)
        r=30;gx=np.minimum(np.arange(k)+1,np.arange(k)[::-1]+1).clip(0,r)/r;gy=np.minimum(np.arange(h)+1,np.arange(h)[::-1]+1).clip(0,r)/r
        if c==0:gx[:k//2]=1
        if c==5:gx[k//2:]=1
        if f==0:gy[:h//2]=1
        if f==2:gy[h//2:]=1
        g=(gy[:,None]*gx)[...,None].astype('f4');o[y:y+h,x:x+k]+=a*g;w[y:y+h,x:x+k]+=g;z[y:y+h,x:x+k]=d[:h,:k];print(n,a.shape,x,y)
o/=np.maximum(w,1e-6);cv2.imwrite('todo.png',o.clip(0,65535).astype('u2'));np.save('todo_z.npy',z);print('vacío',(w==0).sum())
