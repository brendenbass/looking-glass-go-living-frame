{
trap '' HUP PIPE
# Read-only: frames drawn a second (panfrost-job interrupts / 2) over 30 s, processor busy %, memory.
irq() { awk '/panfrost-job/ { s = 0; for (i = 2; i <= NF; i++) if ($i ~ /^[0-9]+$/) s += $i; print s }' /proc/interrupts; }
cpu() { awk '/^cpu / { print $2+$3+$4+$5+$6+$7+$8, $5+$6 }' /proc/stat; }
a=$(irq); set -- $(cpu); t0=$1; i0=$2; s0=$(date +%s.%N)
sleep 30
b=$(irq); set -- $(cpu); t1=$1; i1=$2; s1=$(date +%s.%N)
awk -v a="$a" -v b="$b" -v s0="$s0" -v s1="$s1" -v t0="$t0" -v t1="$t1" -v i0="$i0" -v i1="$i1" 'BEGIN { printf "drawn %.2f/s over %.1f s; processor busy %.1f %%\n", (b - a) / 2 / (s1 - s0), s1 - s0, 100 * (1 - (i1 - i0) / (t1 - t0)) }'
echo "player $(pgrep -x lkg-player >/dev/null && echo running || echo stopped); $(grep -E 'MemAvailable|CmaFree' /proc/meminfo | tr -s ' ' | tr '\n' ' ')"
}
