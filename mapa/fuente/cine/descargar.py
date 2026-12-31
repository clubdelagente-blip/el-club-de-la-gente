import sys,requests,io,re,json,concurrent.futures as cf,pyarrow.parquet as pq,pyarrow as pa,time
B='https://overturemaps-us-west-2.s3.amazonaws.com/';rel,tema,tipo,sal=sys.argv[1:5];bb=(-74.46,4.305,-74.30,4.46)
S=requests.Session();S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=40,max_retries=3))
ks=[];tk=''
while 1:
    t=S.get(B,params={'list-type':2,'prefix':f'release/{rel}/theme={tema}/type={tipo}/',**({'continuation-token':tk} if tk else {})}).text
    ks+=re.findall(r'<Key>([^<]+parquet)</Key>.*?<Size>(\d+)</Size>',t);m=re.search(r'<NextContinuationToken>([^<]+)',t)
    if not m:break
    tk=m[1]
class F(io.RawIOBase):
    def __init__(s,k,n):s.k,s.n,s.p=k,int(n),0
    def readable(s):return True
    def seekable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        if n==0:return b''
        r=S.get(B+s.k,headers={'Range':f'bytes={s.p}-{s.p+n-1}'}).content;s.p+=len(r);return r
    def readinto(s,b):r=s.read(len(b));b[:len(r)]=r;return len(r)
def uno(a):
    k,n=a;f=pq.ParquetFile(io.BufferedReader(F(k,n),1<<16) if 0 else F(k,n));md=f.metadata;gs=[]
    ix={md.schema.column(i).path:i for i in range(len(md.schema))}
    for g in range(md.num_row_groups):
        r=md.row_group(g);q=lambda c:r.column(ix['bbox.'+c]).statistics
        if q('xmin').min<bb[2] and q('xmax').max>bb[0] and q('ymin').min<bb[3] and q('ymax').max>bb[1]:gs.append(g)
    if not gs:return []
    out=[]
    for g in gs:
        t=f.read_row_group(g);x=t.column('bbox').combine_chunks();import numpy as np
        a=[x.field(c).to_numpy(zero_copy_only=False) for c in('xmin','xmax','ymin','ymax')]
        m=(a[0]<bb[2])&(a[1]>bb[0])&(a[2]<bb[3])&(a[3]>bb[1]);out+=t.filter(pa.array(m)).to_pylist()
    return out
t0=time.time();print(len(ks),'archivos')
with cf.ThreadPoolExecutor(24) as e:L=[x for r in e.map(uno,ks) for x in r]
import pickle;pickle.dump(L,open(sal,'wb'));print(tipo,len(L),round(time.time()-t0),'s')
