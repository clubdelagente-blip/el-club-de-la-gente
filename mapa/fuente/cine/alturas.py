import requests,os,numpy as np,concurrent.futures as cf,rasterio
from rasterio.warp import transform_bounds,reproject,Resampling
from rasterio.transform import from_bounds
os.environ.update(CURL_CA_BUNDLE='/root/.ccr/ca-bundle.crt',GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='3')
r=requests.get('https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?maxResults=1000&prefix=v1/geotiffs/8e3f4_2023_06_30/&fields=items(name,size),nextPageToken').json()
N=[x['name'] for x in r['items'] if x['name'].endswith('.tif')];print(len(N),r.get('nextPageToken'))
bb=(-74.46,4.305,-74.30,4.46);W,H=4440,4286;T=from_bounds(*bb,W,H)
def uno(n):
    try:
        with rasterio.open('/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/'+n) as d:
            b=transform_bounds(d.crs,'EPSG:4326',*d.bounds)
            if b[0]>bb[2] or b[2]<bb[0] or b[1]>bb[3] or b[3]<bb[1]:return
            o=np.full((d.count,H,W),np.nan,'f4')
            for i in range(d.count):reproject(rasterio.band(d,i+1),o[i],dst_transform=T,dst_crs='EPSG:4326',resampling=Resampling.bilinear,dst_nodata=np.nan)
            return n,d.descriptions,d.res,d.crs.to_string(),o
    except Exception as e:return ('err',str(e)[:100])
with cf.ThreadPoolExecutor(24) as e:R=[x for x in e.map(uno,N) if x]
A=None
for x in R:
    if x[0]=='err':print(x);continue
    print(x[:4]);A=x[4] if A is None else np.where(np.isnan(A),x[4],A)
np.save('alturas.npy',A);print(A.shape,np.isnan(A).mean(),[np.nanpercentile(q,[50,90,99,100]) for q in A])
