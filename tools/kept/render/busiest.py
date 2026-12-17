import json, subprocess, sys
# busiest.py clip.mp4 window: the window of frames with the most bytes (packet sizes in decode order = display order without B-frames)
path, win = sys.argv[1], int(sys.argv[2])
out = subprocess.run(["/opt/homebrew/bin/ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=size,flags", "-of", "json", path], capture_output=True, check=True, text=True).stdout
pk = json.loads(out)["packets"]
sz = [int(p["size"]) for p in pk]
best = max(range(len(sz) - win + 1), key=lambda i: sum(sz[i:i + win]))
tot = sum(sz)
print(f"{path.split('/')[-1]}: {len(sz)} frames, {tot / 1e6:.1f} MB, mean {tot / len(sz) * 30 * 8 / 1e6:.1f} Mbit/s; busiest {win} frames start at clip frame {best}: {sum(sz[best:best + win]) / win * 30 * 8 / 1e6:.1f} Mbit/s")
