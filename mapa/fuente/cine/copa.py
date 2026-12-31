import os,numpy as np,rasterio,sys
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_bounds
os.environ.update(CURL_CA_BUNDLE='/root/.ccr/ca-bundle.crt',GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR')
bb=(-74.46,4.305,-74.30,4.46);W,H=8880,8572
with rasterio.open('/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/'+sys.argv[1]) as d:
    print(d.shape,d.crs,d.res,d.dtypes);o=np.zeros((H,W),'f4');reproject(rasterio.band(d,1),o,dst_transform=from_bounds(*bb,W,H),dst_crs='EPSG:4326',resampling=Resampling.max)
np.save('copa.npy',o.astype('u1'));print(np.percentile(o,[25,50,75,95,99.9]),(o>3).mean())
