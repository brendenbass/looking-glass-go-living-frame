# Getting clips onto the Go: why copying is slow, and what makes it faster

Area D of `PLAN-speed-review.md`. Builder: Opus 5.5, 3 Dec 2026, 14:57 to 15:41 EST. Every test ran while the show played, 50 to 67 MB each, outside 04:45 to 05:30. **M** = measured here; **I** = inferred.

## The limit, in one sentence

**Too much data in flight, not the radio, the cipher, the processor or the SD card:** with macOS's self-sizing send buffer about 2 seconds of data queues on the way to the Go (ping 1.7 to 2.3 s during a copy), and every TCP method runs at 1.6 to 2.6 MB/s. With the data in flight capped at 256 KB, the same link carries 5.5 to 6.3 MB/s and ping stays near 20 to 26 ms (**M**).

What rules out the other suspects (**M**):

| Part | Result |
|---|---|
| Wi-Fi link, Go side (nl80211) | 2.4 GHz channel 6 (2437 MHz), 20 MHz wide, MCS 7: receive 65 Mbit/s, send 72.2 Mbit/s, signal -37 dBm (excellent), power save off. Chip: Realtek RTL8723DS on SDIO (`rtw88_8723ds`), 2.4 GHz only, one stream. |
| Wi-Fi link, Mac side | 802.11ax, 5 GHz channel 48, 160 MHz, -26 dBm, 2161 Mbit/s. Not the limit. |
| What the air carries Mac to Go (UDP, 5 s each) | 40 Mbit/s offered: 40.0 received, no loss. 60 offered: 49.4 received (6.2 MB/s). |
| Plain TCP Mac to Go, no encryption, into /dev/null | 2.38, 2.13, 2.55 MB/s. Into a file on the SD with md5 on the fly: 2.07. |
| Plain TCP Go to Mac | 5.19 MB/s. |
| Two TCP streams at once | 1.79 MB/s together. No gain: the queue is shared. |
| Go processor during ssh | No core full: 20 to 31 % per core on average, busiest single core-second 41 to 88 %. The CPUs (Cortex-A53) have AES instructions. |
| Go storage (SD card, exFAT) | Write 18.5 and 19.0 MB/s including fsync; read 23.8 and 23.8 MB/s uncached, beside the playing show. |

**Where the time goes in today's method (M):** the job opens one ssh connection per file (12 for the clips and sidecars), each costing about 0.45 s to set up (5.4 to 5.6 s for 12 small files), then streams with `cat > .part` at the link's TCP speed. It then re-reads every file for md5: 5 s when the files were still cached (3 Dec 08:16), 18 s when they were read back from the SD at about 23 MB/s (3 Dec 14:22).

**Why it collapses (I):** the queue builds after the Mac's 5 GHz hop, most likely in the router's queue for the Go's 2.4 GHz link. With up to 256 KB in flight the link stays full and the queue stays short; above about 300 KB the queue runs away and throughput falls (384 KB: 3.31 MB/s with ping 185 ms; 512 KB: 2.51 MB/s with ping 268 ms). The router itself cannot be inspected from here. The Go-side cap (receive buffer 128 KB) and the Mac-side cap (send buffer 256 KB) give the same result, which points at the amount in flight, not at either end.

## Fixes, measured with the same 67 MB file

Saved seconds are against the 14:03 run: 411 MB copied in 190 s, then 18 s of md5 check.

| Fix | Measured speed (each run) | 411 MB takes | Saved | Effort | Risk |
|---|---|---|---|---|---|
| Today: ssh `cat > .part`, aes128-gcm, one connection per file | 1.85, 1.92 MB/s (2.16 in the 14:03 run) | 190 s | (baseline) | | |
| Another cipher, into /dev/null | chacha20-poly1305 1.82, 2.00; aes256-gcm 2.04, 2.27; aes128-ctr 1.87, 1.86; default aes128-gcm 1.60, 2.46 | about 190 s | 0 (noise) | trivial | none |
| No encryption (plain TCP) | 2.38, 2.13, 2.55 to /dev/null; 2.07 to the SD | about 190 s | 0 | (none) | (none) |
| scp (sftp protocol) | 1.76, 1.96 | about 190 s | 0 | trivial | low |
| rsync -W over ssh (Mac's openrsync) | 2.35, 1.99 | about 190 s | 0 | small | low |
| The Go fetches over HTTP (curl from a Python server on the Mac) | 2.21, 2.49 | about 175 s | 0 to 15 (noise) | moderate: a listener on the Mac | moderate |
| Two streams at once | 1.79 together | about 230 s | worse | (none) | (none) |
| One kept-open connection (ControlMaster) | Speed unchanged; 12 files' setup 0.65 to 0.71 s instead of 5.4 to 5.6 s | about 185 s | about 5, plus about 1.5 on the four script calls | small | low: the socket path must be under 104 bytes; the master must be stopped |
| All files in one tar stream | Speed unchanged; 0.54 to 0.55 s for 12 files | about 185 s | about 5 | moderate: per-file logging and the .part names change | moderate: macOS tar adds xattr headers (use `COPYFILE_DISABLE=1`) |
| **Cap in flight at 256 KB, ssh unchanged (the patch)** | **5.89, 5.67, and 5.87 through the patched transport**: ssh into a file on the SD, md5 matched. Plain TCP with the same cap: 5.95, 6.29, 5.97, 6.22, 5.76 | **about 76 s** | **about 114** | small: a 25-line helper, a few lines in `go.mjs` | low: falls back to plain ssh if the helper cannot connect |
| Cap at 128 KB | 5.36, 5.22 (plain TCP 5.95, 5.47, 6.01) | about 83 s | about 107 | (same) | (same) |
| md5 while copying instead of re-reading | md5sum on the Go: 102 MB/s cached, 25 MB/s from the SD (sha1, sha256, b2, cksum: 23 MB/s from the SD) | check about 0.5 s | 4 to 17 | moderate | low: the same bytes are hashed as they are written; keep the size check |
| Copy only the clips that change (needs area A) | 03, 04 and 05 are 117 MB of 411 | about 54 s today, about 20 s capped | about 136; about 56 more with the cap | depends on A | (A's) |
| Copy each clip while the next one encodes (**I**, not measured) | (none) | hidden behind the 750 s encode, except the last clip (111 MB) | up to about 136 today, about 57 with the cap | larger: render and job must agree on "clip finished" | moderate |

**How much the numbers vary (M):** uncapped TCP and ssh ranged from 1.60 to 2.55 MB/s across 15 runs (plus or minus about 20 %). Capped at 256 KB: 5.67 to 6.29 (plus or minus about 5 %). A faster cipher, another tool, or the Go fetching all land inside the uncapped spread.

**A faster check is not needed:** when the files are cached, every hash tool is quick (md5 102 MB/s, sha1 184, sha256 179, cksum 319). When they are not, every tool waits on the SD (23 to 25 MB/s). Hashing the bytes as they arrive (`tee .part | md5sum`) removes the re-read altogether. That is as safe as today's check: today's re-read also verifies the cached copy, not the card. Not patched; it is a second, smaller change.

**Does the faster copy disturb the show? (M, one sample):** during a 12 s capped copy the decoder ran at 30 frames a second with two one-second dips to 26. Over 40 s with no copy it dipped to 27 to 29 at clip changes. The player's processor use was 17 to 25 % during copies against 9 to 21 % without. I see no sign of starving, but one sample is not proof: the owner should watch the first real fast copy.

## The swap: how long the show stops (M, two restarts from the Go's side)

Sampled every 20 ms: decoder interrupts, GPU jobs, the player's pid, HDMI state.

| | Restart 1 (15:21) | Restart 2 (15:22) |
|---|---|---|
| `systemctl restart` returns after | 1.82 s | 1.74 s |
| Old player gone | +0.55 s | +0.50 s |
| New player started | +3.56 s | +3.29 s |
| **No decoded video** | **3.92 s** (+0.21 to +4.13) | **3.57 s** (+0.16 to +3.73) |
| No GPU drawing at all | 1.32 s (+1.60 to +2.92) | 1.08 s (+1.49 to +2.58) |
| HDMI / dpms | enabled, On throughout | enabled, On throughout |

- **The show stops for about 3.6 to 3.9 s** at each swap. The renames before the restart take well under a second: the whole swap step was 4 s in the 14:03 log.
- **The screen during the gap is not known.** Something else draws for about a second in the middle, probably the menu. Only the owner's eye or a camera can say what shows.
- **Making it shorter means not restarting the menu:** a player that reloads `media/` itself. That is a player change (`LESSONS.md`: nothing outside the menu can send the player commands).

## What only the owner can change

- **The band is not a lever:** the Go's Wi-Fi chip (RTL8723DS) has no 5 GHz at all. Its signal is already -37 dBm at the top rate (MCS 7), so moving the router or the Go closer should gain nothing (**I**).
- **2.4 GHz channel width (I):** the router runs 20 MHz on 2.4 GHz. At 40 MHz the chip's top rate would double (150 Mbit/s). Many routers do not offer that on 2.4 GHz, and it crowds neighbours. Expected gain: unknown, possibly up to about 1.5x on top of the cap. Not needed for the cap fix.
- **A crowded channel (I):** channel 6 may be shared with neighbours. I did no scan; a scan needs root on the Go, and the Mac's list would show network names. A router setting, if anything.
- **Where the Mac sits (I):** today the Mac is on 5 GHz at 160 MHz. If at 05:00 it sits where it falls back to 2.4 GHz, both hops share the same air and the copy halves. Logging both links at each run would show it.
- **Nothing on the router is needed for the main gain:** the cap is set on the Mac.

## Time of day: what the logs suggest (I)

- **Evenings are slowest:**
  - 1 Dec, 21:59 to 22:11: 0.57 to 0.71 MB/s, even across all six files.
  - About 23:12 (weather-show HANDOFF): 0.8 to 1.0 MB/s.
  - 1 Dec evening: 0.6 MB/s, "partly beside other copies" (go-player HANDOFF).
- **Daytime is faster:**
  - 3 Dec 08:13: 1.84 average.
  - 3 Dec 12:41: about 1.3.
  - 3 Dec 14:18: 2.16 average.
  - This session, 15:00 to 15:35: 1.6 to 2.6 uncapped.
- **Why, likely:** more 2.4 GHz traffic in the evening from neighbours and the household, plus concurrent copies at least once. Both make the deep queue worse.
- **Small files beat big ones within a run:** at 14:18, 10.5 MB went at 3.1 MB/s and 173 MB at 2.06. Each new connection starts with an empty queue and slows once the queue fills. That is the collapse measured above, seen in the logs.
- **The cap should make the copy depend only on the air's real capacity.** That was about 5 to 6 MB/s at 15:30. At 05:00 the air is probably quieter, but not measured.
- **Worth logging per run:** the Go's rate and signal (`go-transfer-tools/nl80211.py`, read-only) and the Mac's band.

## The ready-to-use change (not applied)

`reports/speed-review/go-transfer-capped-socket.patch`. It passes `git apply --check`, and all 47 of the job's tests pass with it (in a scratch copy).

- **New file `weather-show/daily/lib/capped-socket.py`:** an ssh `ProxyCommand` helper for `ProxyUseFdpass`. It opens the TCP connection with `SO_SNDBUF` = 256 KB and hands the socket to ssh, so encryption, key login, host key check and the scripts are unchanged. It runs on macOS's `/usr/bin/python3` (3.9.6; `socket.send_fds` needs 3.9).
- **`lib/go.mjs`:**
  - `sshTransport.copy` uses the helper (`COPY_SEND_BUFFER = 262_144`; `go.copySendBuffer: 0` turns it off).
  - If the capped attempt fails within 20 s, which means it could not connect, the same file is copied again with plain ssh. `cat >` restarts the `.part`, and the md5 check still follows.
  - `goOps.copy` returns `{ via, note }`.
  - Script calls (`run`) are unchanged.
- **`lib/job.mjs`, one line:** the "copied …" log line gains the note when the fallback was used.
- **Tried against the Go,** into `held/speedtest/` only:
  - The patched transport copied 67 MB in 11.4 s (5.87 MB/s), md5 matched.
  - A deliberately broken helper fell back to plain ssh in 0.55 s.
- **Before adopting:**
  - Apply, run `node --test weather-show/daily/test/*.test.mjs`, then one kickstart of the LaunchAgent while the owner is at the Mac.
  - **(I) The launchd question:** under launchd the helper is a child of the same job as `/usr/bin/ssh`, which already reaches the Go. So I expect no new Local Network question. If one appears or the helper is blocked, the fallback keeps the old behaviour.
  - The first fast run's log should show about 5 to 6 MB/s per file.

## New lessons for `LESSONS.md` (for the orchestrator to add)

1. **The Go's Wi-Fi is a Realtek RTL8723DS on SDIO: 2.4 GHz only, one stream.** On 3 Dec it was on channel 6, 20 MHz, MCS 7 (65 Mbit/s receive), at -37 dBm. It cannot use 5 GHz, and moving it closer will not help. The Go has no `iw`: read the link with `reports/speed-review/go-transfer-tools/nl80211.py` (`ssh … 'python3 -' < nl80211.py`, read-only).
2. **Copies to the Go are slow because too much is in flight, not because of ssh, the cipher, the processor or the SD card.**
   - **Uncapped:** with macOS's self-sizing buffer about 2 s of data queues (ping 1.7 to 2.3 s during a copy). Every TCP method gives 1.6 to 2.6 MB/s: ssh with any cipher, scp, rsync, plain TCP, HTTP, two streams.
   - **Capped:** at 256 KB in flight, 5.5 to 6.3 MB/s, with ping about 20 to 26 ms.
   - **The cliff:** 384 KB gives 3.3 MB/s, 512 KB gives 2.5. UDP carries 40 Mbit/s with no loss.
   - Evidence: `reports/speed-review/go-transfer.md`.
3. **The Go's SD card (exFAT):** about 19 MB/s write with fsync and 24 MB/s read beside the show. The md5 check after copying runs at SD speed when the files are no longer cached (18 s for 411 MB at 14:22 on 3 Dec), and in 5 s when they are.
4. **A menu restart stops the show's video for 3.6 to 3.9 s.** The decoder is silent from about +0.2 s to +3.7 or +4.1 s. The restart command returns at 1.8 s, and the new player starts at +3.3 to +3.6 s.
5. **Each new ssh connection to the Go costs about 0.45 s;** over a kept-open connection a command costs about 0.05 s.
6. **An ssh `ControlPath` must be under 104 bytes:** the session scratchpad path is too long. Use a short or relative path.
7. **macOS `tar` adds `LIBARCHIVE.xattr.com.apple.provenance` headers** that the Go's GNU tar warns about. Set `COPYFILE_DISABLE=1` and use `--no-xattrs` if tar is ever used for the Go.
8. **Mistake caught before it ran:** a trial script called `goOps.copy`, which writes into the job's real `held/show-next/`. The command was refused before anything was written. Try transports directly, with an explicit `held/speedtest/` path.

## What I could not measure

- What the screen shows during the 3.6 to 3.9 s restart gap.
- Copy speed at 05:00 (off-limits window).
- The router: model, settings, which node the Go joins, how crowded the channel is.
- Whether the 2 s queue during today's copies slows other 2.4 GHz devices in the house, such as the camera or Home accessories.
- A full 411 MB capped copy. Five capped 67 MB copies were measured, and the whole copy is extrapolated from them.
- The patched copy under launchd.
- Whether a fast copy deepens the show's frame dips. One 12 s sample shows nothing clear.
- The "copy while encoding" idea. It is an estimate from the logged encode time.

## The Go as left

- **`held/speedtest/` removed.** Nothing else was written on the Go. `media/` and `held/show-next/` were not touched; `show-next/` is empty, and `media/` holds the same 12 show files.
- **The show is playing:** player pid 93056 (from my second restart), decoder at 30 frames a second, screen `on`, dpms On, at 15:39.
- **No test processes left** on the Go or the Mac. The Mac's test HTTP server was stopped by its pid, and no listener remains.
- **Restarts:** two, at 15:21 and 15:22 EST.
- **Tools used:** `/usr/bin/ssh`, `scp`, `rsync`, `curl`, `python3`, `md5sum` and others already on both machines. No sudo except the two restarts, nothing installed, no setting changed.

Measurement scripts: `reports/speed-review/go-transfer-tools/` (`gox.py` receiver, CPU, disk and hash tests; `bench.py`; `tx.py`; `swapmon.py`; `overhead.py`; `nl80211.py`).
