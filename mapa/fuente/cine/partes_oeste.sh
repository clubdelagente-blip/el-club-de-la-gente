cd "$(dirname "$0")"; mkdir -p final
for f in 0 1 2; do for c in 0 1; do
[ -f final/o$f$c.png ] && continue
read a b d e <<<$(python3 -c "
c,f=$c,$f;m=.004;print(max(0,c/6-m),(c+1)/6+m,max(0,1-(f+1)/3-m),min(1,1-f/3+m))")
OESTE=1 v11/bin/python escena.py 8400 18 $PWD/final/o$f$c.png $a $b $d $e 2>&1 | grep -i "error\|listo"; echo $f$c $a $b $d $e; done; done
