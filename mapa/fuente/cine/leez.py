import bpy,sys,numpy as np,glob
f=sorted(glob.glob(sys.argv[1]+'/z*.exr'))[-1];i=bpy.data.images.load(f);w,h=i.size;a=np.empty(w*h*i.channels,'f');i.pixels.foreach_get(a);np.save(sys.argv[2],a.reshape(h,w,-1)[::-1,:,0])
