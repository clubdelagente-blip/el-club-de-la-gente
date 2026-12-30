cd /tmp/claude-0/s/982362538703/scratchpad/cine; mkdir -p final
for f in 0 1 2; do for c in 0 1 2 3; do
[ -f final/t$f$c.png ] && continue
read a b d e <<<$(python3 -c "
c,f=$c,$f;m=.004;print(max(0,c/4-m),min(1,(c+1)/4+m),max(0,1-(f+1)/3-m),min(1,1-f/3+m))")
v11/bin/python escena.py 8400 18 $PWD/final/t$f$c.png $a $b $d $e 2>&1 | grep -i "error\|listo"; echo $f$c $a $b $d $e; done; done
