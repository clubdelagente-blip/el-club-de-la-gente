"""Video de la portada: baja desde la ciudad completa hasta la plaza. python vuelo.py todo.jpg"""
import cv2,numpy as np,subprocess,sys
a=cv2.imread(sys.argv[1]);H,W=a.shape[:2];pi=[a]
while pi[-1].shape[1]>1400:pi.append(cv2.resize(pi[-1],None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA))
w,h,N=1120,700,230;import json;P=np.array(json.load(open('cam_oeste.json'))['P'])
v=P@np.array([355,560,0,1]);fin=((v[0]/v[3]+1)/2*W,(1-v[1]/v[3])/2*H);ini=(W*.64,H*.5);s0=max(w/W,h/H);s1=.92
p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r','25','-i','-','-filter_complex','[0]split[a][b];[b]trim=0:0.8,setpts=PTS-STARTPTS[c];[a]trim=0.8,setpts=PTS-STARTPTS[d];[d][c]xfade=transition=fade:duration=0.8:offset=7.6,format=yuv420p[v]','-map','[v]','-c:v','libx264','-crf','30','-preset','slow','-movflags','+faststart','-an',sys.argv[2]],stdin=subprocess.PIPE)
for i in range(N):
    t=min(1,i/(N-26));e=t*t*(3-2*t);s=s0*(s1/s0)**e;k=(s-s0)/(s1-s0)*s1/s;x=ini[0]+(fin[0]-ini[0])*k;y=ini[1]+(fin[1]-ini[1])*k
    x=min(max(x,w/2/s),W-w/2/s);y=min(max(y,h/2/s),H-h/2/s);n=0
    while n+1<len(pi) and s*2**(n+1)<=1:n+=1
    q=2**n;g=s*q;M=np.array([[g,0,w/2-x/q*g],[0,g,h/2-y/q*g]]);f=cv2.warpAffine(pi[n],M,(w,h),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE);p.stdin.write(f.tobytes())
    if i==95:cv2.imwrite(sys.argv[2][:-4]+'.webp',f,[cv2.IMWRITE_WEBP_QUALITY,76])
p.stdin.close();p.wait()
