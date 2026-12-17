{
trap '' HUP PIPE
L=/home/lkg/data/go-frame-home/helper.log
echo "log lines: $(wc -l < "$L"); warnings/errors: $(grep -c ' warn \| error ' "$L")"
# Anything shaped like a setup code (123-45-678, or 8 digits in a row): only counted, never shown.
echo "code-shaped strings in the log: $(grep -cE '(^|[^0-9])[0-9]{3}-[0-9]{2}-[0-9]{3}([^0-9]|$)|(^|[^0-9])[0-9]{8}([^0-9]|$)' "$L")"
grep -E 'advertised|warn|error|paired' "$L" | cut -c1-200 | tail -n 5
echo "pairing folder exists: $([ -d /home/lkg/data/go-frame-home/pairing ] && echo yes || echo no)"
}
