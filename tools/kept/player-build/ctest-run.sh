#!/bin/sh
# Runs inside the build container: feeds sidecar variants to --prerender-item.
cd /t
try() {
  if [ "$1" = none ]; then rm -f a.mp4.json; else printf '%s' "$1" > a.mp4.json; fi
  /p/lkg-player --prerender-item /t/a.mp4.json --calibration /t/visual.json --cache-dir /t/cache >out.txt 2>err.txt
  echo "exit=$? sidecar=$1 | stderr: $(tr '\n' ' ' < err.txt | cut -c1-160)"
}
try none
try '{"finished": true, "repeat": 2}'
try '{"finished": true}'
try '{"finished": true, "repeat": 0}'
try '{"finished": true, "repeat": "3"}'
try '{"repeat": 2}'
try '{"finished": false, "repeat": 2}'
try '{"quilt_settings": {"finished": true}, "repeat": 2}'
rm -f a.mp4.json
echo "cache files: $(find /t/cache -type f | wc -l)"
