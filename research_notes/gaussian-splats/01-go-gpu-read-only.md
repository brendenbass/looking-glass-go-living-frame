# The Go's graphics chip, read over ssh (read-only)

Read by the researcher (Opus 5.5) on 03 Dec 2026, 14:49 EST, with the show playing. Commands: `uname`, `/proc/meminfo`, `/sys/class/drm`, `/sys/class/devfreq`, `/proc/device-tree`, `dpkg-query`. Nothing started, nothing changed. No GL program was run (no eglinfo; none is installed anyway).

**Measured (read on the Go):**
- Kernel 6.18.63-current-sunxi64; Armbian-unofficial 26.11.0-trunk (Debian 13 trixie). Device-tree model "Looking Glass Nano". 4 CPU cores.
- Memory 2,027,144 kB; video memory (CMA) 262,144 kB, of which 14 MB free while the show plays.
- GPU node `/soc/gpu@1800000`, compatible `allwinner,sun50i-h616-mali`, `arm,mali-bifrost`; kernel driver `panfrost`; render node `/dev/dri/renderD128` present.
- Mesa 25.0.7 (Debian 13 package `25.0.7-2+deb13u1`): `panfrost_dri.so`, `libGLESv2.so.2`. No Vulkan driver package installed (`mesa-vulkan-drivers` absent).
- **No GPU frequency control is exposed:** no devfreq node, no OPP table in the device tree, no `assigned-clock-rates`. The GPU runs at whatever rate the boot leaves; the rate is not readable without root (`/sys/kernel/debug/clk`). So the clock is unknown.
- No eglinfo, es2_info, glmark2 or vulkaninfo on the Go.

**From the project (read in the repo):** our player draws with EGL + GLES2 (`go-player/HANDOFF.md` L33, "mode 4 shader" in `renderer.c`). Its drawing already costs frames beyond decoding (LESSONS: clips that decode at 37.5 play at about 29).

**Read in a source (added later the same day):** Mesa's Panfrost page (docs.mesa3d.org/drivers/panfrost.html, read 3 Dec 2026) lists G31 (Bifrost v7) with OpenGL ES 3.1, OpenGL 3.1, Vulkan 1.3, OpenCL 3.0; the ES 3.1 conformance footnote is for the G52. The page describes current Mesa; the Go has 25.0.7 and no Vulkan driver installed. GLES 3.0+ is enough for an instanced splat renderer, so the API is not the obstacle; speed is.

**Measured, 3 Dec ~14:59 EST:** a shallow search of the Go's system disk (`find / -xdev -maxdepth 6`, at lowest priority) found no stock splat demos ("Sashimi", "Hotpot", "Mona", "splat"). They may sit on another partition; not searched further.
