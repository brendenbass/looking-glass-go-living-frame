# Cheapest always-on home computer for the Looking Glass Go living frame and for keeping Claude available at home (as of 2026-11-26)

Scope and method. Research done 2026-11-26 (Thanksgiving; Black Friday is 2026-11-27). Sources: official Looking Glass (LG) docs (lfdocs MCP and web), the Bridge download page, the LG Help Center, Apple Store, refurbished, newsroom, specs and support pages, Anthropic's Claude Code docs (code.claude.com), Notebookcheck reviews, and retailer and deal coverage. Several retailer and tracker pages blocked automated fetching (Amazon 503, Swappa, Back Market, eBay, refurb.me and Notebookcheck comparison pages 403). Figures from those come from search-engine summaries and are marked "(search summary)". Estimates are marked **ESTIMATE**. Earlier notes in this folder are cited as local files where they hold the evidence (`browser_rendering_on_looking_glass_go.md`).

---

## 1. Hard requirements for driving the Go: Bridge OS and architecture support, official specs, how the Go connects and is powered, HDMI-only machines, headless use

### Takeaway
Bridge 2.6.3 officially runs on macOS 12+ (separate Apple Silicon and Intel builds), Windows 10+, and "select" Ubuntu releases, which LG never names. No ARM Linux build is offered. The Go needs one USB-C cable that carries DisplayPort Alt Mode video plus power from the computer. That makes a computer with a USB-C/Thunderbolt port that outputs DisplayPort the safe choice. HDMI-only machines need a third-party HDMI-to-USB-C cable, and its ability to power the Go is unresolved. LG says nothing about whether the Go can be the only display.

### Cited Findings
**Bridge platforms and versions**
- The Bridge download page shows "Version 2.6.3", says "Requires MacOS 12+ or Windows 10+", and offers separate "Apple Mac Download" (Apple Silicon) and "Intel Mac Download" builds plus one Linux script, `LookingGlassBridge-2.6.3-Ubuntu.sh`. The page states no Ubuntu versions, no Linux CPU architecture and no CPU/GPU/RAM requirements. Release notes: "Performance improvements - API is ~4x faster"; "Device query latency spike removed". Download requires login. — [LG: Looking Glass Bridge download](https://lookingglassfactory.com/software/looking-glass-bridge)
- LG docs: "Looking Glass Bridge is available for Windows, MacOS (M1/Intel) and Linux-based systems." On Linux, "only select distributions of Ubuntu have direct support for Looking Glass Bridge and other Looking Glass software". The Linux install is `chmod +x lookingglassbridge.sh; ./lookingglassbridge.sh`. — [LG docs: Looking Glass Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge)
- "Looking Glass Bridge does not work with Safari, please use a different web browser." — [LG docs: Looking Glass Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge)
- Earlier research in this project checked the ELF header of Bridge's bundled Linux library (`bin/ubuntu/libnng.so.1`, e_machine 62 = x86-64) on 2026-11-26 and found no arm64 Bridge binaries. — local file `browser_rendering_on_looking_glass_go.md` (section 5), citing [Bridge-Python-SDK](https://github.com/Looking-Glass/Bridge-Python-SDK)
- LG's other apps are moving to Apple-Silicon-only. Studio 1.7.0 needs macOS 15 ("For Intel Mac Support or MacOS 13 and 14 Please use version 1.6.0"). Model Viewer supports "MacOS (Apple Silicon only)". Studio 2.0 Alpha ships "Windows x64 and macOS Apple silicon only. Intel Mac and native Windows ARM builds are not currently available." — [LG docs: Studio](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio); [LG docs: Model Viewer](https://lfdocs.lookingglassfactory.com/software/looking-glass-model-viewer); [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)

**Official computer and GPU specs**
- LG Help Center, Go entry: "Intel i7 (or better), M4 iPad Pro, or iPhone 15/16 Pro", "Nvidia RTX 2060 or better", "16 GB RAM and 256 GB storage". The article does not mention integrated graphics, Macs (for the Go) or Linux. — [LG Help: What computer specs are required](https://looking-glass.helpscoutdocs.com/article/305-what-computer-do-i-need-to-use-a-looking-glass)
- Studio 2.0 Alpha (LG's own WebGL2 hologram renderer) recommends macOS 15+ with "Apple M1 or newer" and 16 GB, or Windows with "NVIDIA GeForce RTX 2060-class performance or better". It also says: "Computers with 8 GB of memory or recent Intel or AMD integrated graphics may work for lighter tasks, but … live hologram playback may be less smooth." Hologram rendering "requires WebGL 2 support". — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)
- Model Viewer recommends "Windows computers with a 3070 or better GPU and MacOS computers with a M2 Pro chip or better". Studio (1.x): "Computers that only have integrated graphics will provide a lower quality experience." — [LG docs: Model Viewer](https://lfdocs.lookingglassfactory.com/software/looking-glass-model-viewer); [LG docs: Studio](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio)

**Connection and power**
- "With the exception of Looking Glass Go, which uses a single USB-C cable to deliver both power and video signal, Looking Glass displays have two types of cables…" — [LG docs: Looking Glass Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge)
- Go setup: "Your computer must support USB-C DisplayPort Alt Mode. If it does not, use a compatible HDMI-to-USB-C adapter." The Go must be in Desktop Mode (status LED blue). — [LG docs: Get Started with Looking Glass Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)
- "USB-A to USB-C cables will not work with the Looking Glass Go." LED key: solid blue = Desktop Mode, breathing blue = Desktop standby; blinking yellow = "Insufficient power to switch to Standalone Mode from Desktop Mode"; blinking red = "Insufficient power for Standalone Mode". Windows users should look for the Thunderbolt or DP logo on USB-C ports; Mac users should look for "Native DisplayPort output over USB-C" in the specs. — [LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)
- The Go ships with a power adapter and a 1.5 m (59") USB-C cable (search summary of LG Help "What's in the box"). — [LG Help Center: Go category](https://looking-glass.helpscoutdocs.com/category/215-looking-glass-go)
- No official wattage for the Go was found. The only number is the optional battery: 12.95 Wh, running Standalone Mode "for up to two hours". — [LG docs: Go Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- macOS: the Go must be set to 1440 × 2560 portrait as an "Extended Display". There is a documented fix for a Mac that stops detecting the Go: delete `com.apple.windowserver.displays*.plist`. — [LG docs: Display Settings on macOS](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge/display-settings-on-macos); [LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)
- Linux: 100% scaling, correct resolution and orientation, "Extended Mode. On Ubuntu, this is worded as 'Join Displays'." — [LG docs: Display Settings on Linux](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge/display-settings-on-linux)

**HDMI-only computers**
- LG "no longer sell[s] our own adapter cable" and recommends a WJESOG HDMI-to-USB-C cable on Amazon (ASIN B0CJC913G4). It "enables Desktop Mode if your computer does not natively support it". — [LG docs: Go Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- Retail listings for WJESOG-type HDMI-to-USB-C cables say the cable is one-way (HDMI source to USB-C display), up to 4K60. They say the USB-A lead powers the cable and "can not power monitors", although listings disagree with each other (search summary of Newegg/desertcart listings). The Amazon page returned HTTP 503, so the price and the power and data role of its USB-A lead were not verified. — [Newegg HDMI-to-USB-C cable listing](https://www.newegg.com/p/3C6-00U7-00HW5)

**Headless use (Go as the only display)**
- No LG document found says whether the Go may be the only display, or whether Bridge or Chrome fullscreen need a separate primary monitor. LG's Unity notes say only that on Windows the taskbar on the LG display offsets the scene ("recommended that you hide your taskbar on the Looking Glass"). They also say changing OS display arrangement after casting "can cause issues". — [LG docs: Unity Additional Support](https://lfdocs.lookingglassfactory.com/software/index/additional-support)

### Inferences
- Both of the project's earlier conclusions hold against official sources. (1) The Go takes power and video over one USB-C DP Alt Mode cable (stated verbatim by LG). (2) No ARM Linux Bridge exists: the download page offers only Apple Silicon, Intel Mac, Windows and one Ubuntu script, and the bundled Linux libraries are x86-64. LG never says "x86-64 only", but it offers nothing else, so a Raspberry Pi or other ARM Linux board is out.
- "Select Ubuntu" is unspecified. Ubuntu 24.04 LTS on x86-64 is the most likely to work, but this is unverified. Check LG Discord or support before choosing Linux.
- Safest port: a USB-C port that outputs DisplayPort and supplies at least ~7.5–15 W (**ESTIMATE**: the Go's Desktop Mode draw is undocumented; ≤ ~6.5 W average is inferred from the battery figures). Mac mini rear Thunderbolt ports, USB4 ports, and "full-function" USB-C ports on mini PCs that state DP output qualify. Front USB-C ports on the Mac mini are USB 3 only (see Section 3) and should not be used for the Go.
- The HDMI adapter route is a real risk for an always-on install. The adapter's USB-A lead may not supply enough power. It is also unclear how Bridge reads the Go's calibration over that path. Treat HDMI-only machines as "must test", or avoid them.
- Headless: on macOS, Windows and Ubuntu the Go alone should become the primary (and only) desktop. The login screen, menu bar or taskbar would then sit on the Go. Auto-login plus a fullscreen/kiosk Chrome window covers that. A ~$10 HDMI dummy plug (price **ESTIMATE**) gives remote-desktop sessions a normal landscape desktop to work in. It also mimics the laptop-plus-Go setup the project was built on, which is the configuration LG documents ("Extended Display"). Buy one as cheap insurance and test both ways.

### Gaps
- Which Ubuntu versions Bridge 2.6.3 supports, and whether its Linux build is x86-64 only by design (not stated by LG).
- The Go's power draw in Desktop Mode, and the minimum USB-C power it needs. No official number.
- Whether the WJESOG cable powers the Go, and whether Bridge detects the Go over that path. No LG or retailer statement could be verified (Amazon blocked).
- No official statement on running the Go as the sole display.

---

## 2. Is the GPU fast enough for 48–66 views into a 4092² quilt plus interlacing, with MediaPipe also running?

### Takeaway
No public measurements exist of a Looking Glass display driven by Intel N100/N150, Iris Xe, Radeon 680M/780M, or Apple M1/M2/M4 running a WebGL quilt renderer. All of the following is estimated from benchmarks. Apple M-series and Radeon 780M-class iGPUs are in the same performance band (780M ≈ M1 in 3DMark Wild Life Extreme). Both should handle two sub-30k-triangle toon characters at 48 views and 30 fps. The N150's GPU is roughly 3× slower than Iris Xe in Time Spy and runs on single-channel memory, so it is a gamble at 66 views and 4092².

### Cited Findings
- Workload facts: LG's Go defaults are a 4092 × 4092 quilt with 11 × 6 = 66 views; 48 views (8 × 6) is a reasonable performance setting, and LG notes "diminishing returns above 45 views". Expected draw calls are about 10–30 per view (480–2,000 per frame). — local file `browser_rendering_on_looking_glass_go.md` §4, citing [LG docs: Quilts](https://lfdocs.lookingglassfactory.com/keyconcepts/quilts) and [LG docs: Light Fields](https://lfdocs.lookingglassfactory.com/keyconcepts/capturing-a-lightfield)
- LG performance guidance: "Keep frame rates above 30fps"; a high-end gaming PC tops out around "200k to 300k polys" (Unity, 45 views). — [LG docs: Performance](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/performance)
- LG accepts iPhone 15/16 Pro and M4 iPad Pro as Go hosts, which are phone- or tablet-class GPUs. — [LG Help: computer specs](https://looking-glass.helpscoutdocs.com/article/305-what-computer-do-i-need-to-use-a-looking-glass)
- Notebookcheck 3DMark **Time Spy Graphics** (2560 × 1440), integrated GPUs in mini PCs:
  - BMAX B4 Turbo (N150, UHD 24 EU): 401 (Fire Strike Graphics 1,367)
  - Beelink EQ14 (N150): 321 (Fire Strike 1,154)
  - Newsmay (N100): 304
  - Acemagic S1 (N97): 473
  - Asus NUC 14 Essential (N355, UHD 32 EU): 625
  - HP Elite Mini 800 G9 (UHD 770): 737
  - BMAX B7 Power (Iris Xe 96 EU): 986
  - MSI Cubi NUC 1M (Iris Xe 96 EU): 1,428

  The B4 Turbo uses "16 GB DDR4-2666, single-channel". — [Notebookcheck: BMAX B4 Turbo review](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)
- 3DMark **Wild Life Extreme**, a cross-platform test that runs on macOS and Windows: Radeon 780M 5,305 vs Apple M1 8-core GPU 4,966 (test variant not stated) (search summary). — [NanoReview: 780M vs M1 GPU](https://nanoreview.net/en/gpu-compare/radeon-780m-vs-apple-m1-gpu-8-core)
- Chuwi AuBox (Ryzen 7 8745HS / 780M) ships with "16 GB … 1 of 2 installed". Notebookcheck says a second module is recommended for iGPU performance. — [Notebookcheck: Chuwi AuBox review](https://www.notebookcheck.net/Best-Mini-PC-under-450-Dollars-Chuwi-AuBox-with-AMD-Ryzen-7-8745HS-review.1068991.0.html)
- MediaPipe on the web: `@mediapipe/tasks-vision`, VIDEO running mode with `requestAnimationFrame`. The official pose page publishes no latency table. — [Google: Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker). BlazeFace short-range takes 2.94 ms CPU / 7.41 ms GPU on a Pixel 6. The project plan runs Pose Landmarker Lite every 2nd–3rd frame (~10–15 Hz). — local file `camera_perception_and_reaction_pipeline.md` §3, citing [MediaPipe face detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)
- No published fps for WebXR on the Go on Apple Silicon, and no community reports of Looking Glass on Intel or AMD integrated graphics. Searches of LG docs, Reddit and the web found nothing. — local file `browser_rendering_on_looking_glass_go.md` §1; this session's searches

### Inferences
- **Per-second load at 30 fps (ESTIMATE).**
  - Fill: 16.7 MP quilt → ~0.5 Gpixel/s written, plus the interlace pass, which reads ~3.7 MP × 3–9 quilt fetches.
  - Geometry: ~60k tris × 66 views ≈ 4 M tris per frame, ~120 M/s (double that with inverted-hull outlines). Three.js re-skins in the vertex shader for every view.
  - Draw calls: 480–2,000 per frame through Chrome/ANGLE.
  - None of this is heavy for an M1/780M-class GPU. On the N150 the likely limits are draw-call overhead on four E-cores, and memory bandwidth: single-channel DDR4-2666 is ~21 GB/s theoretical, and quilt color + depth writes plus interlace reads come to ~6–9 GB/s at 30 fps before MediaPipe and the compositor.
- **Tiers (ESTIMATE):**
  - Apple M1 and newer, or Radeon 780M/680M: likely ≥30 fps at 48 views. M4/M6 should match the owner's M5 MacBook closely.
  - Iris Xe 96 EU (11th–13th-gen Core i5/i7 mini PCs): plausible at 48 views; must test.
  - N100/N150/N97 UHD (24 EU) and older UHD 630: possible only with fewer views or a smaller quilt (e.g., 48 views at ~3000–3400 px), low pixel ratio and shared materials. Do not assume 66 views at 4092².
- MediaPipe Pose Lite at 10–15 Hz shares the GPU with the renderer. It is small on M-series and 780M, but on an N150 it could cost the frame budget the renderer needs (**ESTIMATE**).
- First test the frame on the M5 MacBook (Chrome DevTools Performance panel, or `EXT_disjoint_timer_query_webgl2` GPU timer). Comparing headroom there with the benchmark ratios above gives a better estimate than any spec sheet.

### Gaps
- No direct fps evidence for any integrated GPU, Apple chip included, running a Go quilt renderer in Chrome.
- No cited Time Spy figure for the 780M/680M or a cross-platform figure for the N150 was retrieved (Notebookcheck comparison pages returned 403), so the N150-vs-780M ratio here is not from one benchmark.
- MediaPipe Pose latency on desktop iGPUs: not published.

---

## 3. Candidates and current US prices (dated), with video-capable USB-C, RAM and storage, and Windows licence

### Takeaway
2026 prices are unusually high: the Mac mini now starts at $899, and the median N150 box is $349, because memory and SSD costs rose. The cheapest new Apple option today is the M6 Mac mini at $779 on Amazon (Black Friday). Apple's own refurbished M4 Mac mini is $679. A used M1 Mac mini is about $490–$500. Radeon 780M mini PCs with 16 GB are about $490–$540 with Windows included. N150 boxes are about $280–$350, but many lack a video-capable USB-C port.

### Cited Findings
**Current Mac mini (new)**
- Apple announced the M6 and M5 Pro Mac mini on 2026-08-25 (arrivals from 2026-09-22). Prices: M6 "$899, or $799 for education"; M5 Pro "$1,699, or $1,599 for education". M6 ports: "Three Thunderbolt 4 ports on the back", two front USB-C (USB 3), HDMI, 2.5 GbE, Wi-Fi 7. The M5 Pro model is called "quiet, efficient, and ideal as an always-on desktop". — [Apple Newsroom, Aug 2026](https://www.apple.com/newsroom/2026/08/apple-unveils-a-more-powerful-mac-mini-featuring-the-all-new-m6-and-m5-pro/)
- The base M6 has 16 GB unified memory and a 256 GB SSD at $899 (search summary of launch coverage). — [Thurrott](https://www.thurrott.com/apple/340688/apple-announces-new-mac-mini-with-m6-and-m5-pro-chips-starting-at-899)
- The Mac mini launched at $599 (M4) in Oct 2024. Apple raised the entry price to $799 in May 2025 by dropping the 256 GB configuration (search summary). — [Techlicious](https://www.techlicious.com/blog/apple-mac-mini-starts-at-899-up-from-599-two-years-ago/)
- Apple Store configurations now listed: M6 12-core CPU and GPU with 16/256, 16/512, 24/512 or 32 GB/1 TB; M5 Pro with 24/512 or 64 GB/1 TB. Prices did not render in the fetch. — [Apple Store: Buy Mac mini](https://www.apple.com/shop/buy-mac/mac-mini)
- Specs: the rear Thunderbolt 4 ports support DisplayPort. The front USB-C ports are listed only as "USB 3 (up to 10Gb/s)". "Supports up to three external displays using Thunderbolt and HDMI ports". "5 dBA at idle". Operating temperature 10–35 °C. Size 12.7 × 12.7 × 5.0 cm. — [Apple: Mac mini tech specs](https://www.apple.com/mac-mini/specs/)
- **Black Friday deals, "PRICES CHECKED NOVEMBER 26, 2026" (Amazon US):**
  - M6 16/256: $779 (MSRP $899, −$120)
  - M6 16/512: $949
  - M6 24/512: $1,199 (low $1,149)
  - M5 Pro 24/512: $1,549

  Apple is giving "a $100 U.S. … gift card with a Mac mini purchase from November 27 to 30". — [Macworld: Mac Black Friday deals (updated 2026-11-26)](https://www.macworld.com/article/1373543/best-macbook-mac-black-friday-week-deals-2026.html)
- B&H, Nov 26 only: Mac mini M4 Pro 48/512 at $1,849 (search snippet). — [MacPrices.net, 2026-11-26](https://www.macprices.net/2026/11/26/bh-drops-mac-mini-m4-pro-48gb-512gb-to-1849-for-black-friday-350-off/)

**Apple Certified Refurbished (seen 2026-11-26)**
- M4 10-core CPU/GPU at $679.00 (was $799.00), $849.00 (was $999.00) and $1,019.00 (was $1,199.00); M4 Pro at $2,549. The page did not show RAM or SSD per listing. — [Apple Refurbished Mac mini](https://www.apple.com/shop/refurbished/mac/mac-mini)

**Earlier M4 deal prices (for context)**
- $479 on Amazon (16/256), article updated 2025-11-24. — [TechRadar](https://www.techradar.com/pro/early-black-friday-deal-alert-the-apple-mac-mini-m4-is-now-only-usd499-save-17-percent-on-this-desktop-powerhouse)
- $499 on Amazon in Jan 2026 (search summary). — [MacRumors, 2026-01-17](https://www.macrumors.com/2026/01/17/apples-m4-mac-mini-hits-499/)
- No November 2026 clearance price for a new M4 was found.

**Used M1/M2 Mac mini**
- MacPro-LA (Los Angeles used retailer), checked 2026-11-11: M1 8 GB/512 GB at $499 with a 1-year warranty (search summary). — [MacPro-LA](https://macpro-la.com/fr/pages/used-mac-mini-m1-price)
- A price tracker, dated 2026-10-07, reports Back Market M1 8/256 at $488 and eBay Refurbished M2 at $559, with another M2 8/512 "Fair" at $519 (search summary; fetch blocked). — [refurb.me: Mac mini prices](https://www.refurb.me/blog/mac-mini)
- Swappa, eBay and Back Market blocked fetching. No live listing prices were verified.

**New Intel N150 mini PCs**
- Amazon US, 2026-11-01, in-stock new listings. N150 with 16 GB and 500–512 GB: low $280.79, median $349, high $549.99 (15 listings); N150 barebone $235. Ryzen 7 8845HS 16 GB/1 TB: $549.99–$699.99. — [ComputingForGeeks mini PC price tracker (updated 2026-11-06)](https://computingforgeeks.com/mini-pc-prices/)
- Beelink Mini S13 (N150, 12 GB LPDDR5, 512 GB SATA): $329 on Amazon. — [PCWorld, 2026-11-23](https://www.pcworld.com/article/2971789/black-friday-mini-pc-deals-what-to-expect.html)
- Video-capable USB-C varies by model:
  - Beelink EQ14 (N150): its USB-C port "supports neither DisplayPort nor Power Delivery"; monitors use two HDMI ports (search summary). — [Notebookcheck EQ14 review](https://www.notebookcheck.net/Beelink-EQ14-mini-PC-review-Ready-to-go-HTPC-for-under-200.939127.0.html); [GSMArena EQ14 review](https://www.gsmarena.com/beelink_eq14_minipc_with_intel_n150_review-news-65629.php)
  - BMAX B4 Turbo (N150, 16 GB DDR4 single-channel, 512 GB, Windows 11 Home): front "USB-C w/ Power Delivery + DisplayPort". Price "$150 to $200" at review time (early 2025). — [Notebookcheck: BMAX B4 Turbo](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)

**New AMD Ryzen mini PCs with Radeon iGPUs (PCWorld, 2026-11-23)**
- Getorli (Ryzen 7 8745HS / 780M, 16 GB DDR5, 500 GB): $510 with Amazon coupon.
- Reatan A8 (8745HS, 16 GB, 1 TB): $542.
- Kamrui H1 (Ryzen 5 7640HS / 760M, 16 GB, 512 GB): $489.
- Bosgame E5 (Ryzen 3 5300U, 8 GB DDR4, 256 GB): $190.
- Source for all four: [PCWorld, 2026-11-23](https://www.pcworld.com/article/2971789/black-friday-mini-pc-deals-what-to-expect.html)
- The 8745HS is "a China-only chip that never had an official launch" (search summary). — [Notebookcheck: Ryzen 7 8745HS](https://www.notebookcheck.net/AMD-Ryzen-7-8745HS-Processor-Benchmarks-and-Specs.1007248.0.html)
- Chuwi AuBox (8745HS): "1 USB4 40 Gbps", "3 DisplayPort", 1 HDMI, Windows 11 Pro, "388 euros / 440 dollars". It drives four displays. — [Notebookcheck: Chuwi AuBox](https://www.notebookcheck.net/Best-Mini-PC-under-450-Dollars-Chuwi-AuBox-with-AMD-Ryzen-7-8745HS-review.1068991.0.html)
- No dated November 2026 US price was found for Radeon 680M boxes (Ryzen 7 6800H/7735HS). Older deals were $477–$586 (search summary of 2023–2025 Notebookcheck deal posts). — [Notebookcheck: GMKtec K1 6800H deal](https://www.notebookcheck.net/GMKtec-Nucbox-K1-mini-PC-with-AMD-Ryzen-7-6800H-32-GB-DDR5-4800-RAM-and-1-TB-SSD-drops-to-US-476-99.727308.0.html)

**Used business "tiny" PCs**
- Lenovo ThinkCentre M920q (i5-8500T, 8 GB, 256 GB NVMe): $243.99–$297.99 at PCLiquidations; ~$259–$263 TekRefurbs on Newegg; an M720q i5-8500T at $340.99 on Newegg (first listed 2026-01-22). These are dated loosely; no eBay prices were retrieved (search summary). — [Newegg M720q](https://www.newegg.com/lenovo-thinkcentre-m720q-business-desktops-workstations/p/1VK-0003-1N9P5); [PCLiquidations](https://www.pcliquidations.com/refurbished-desktop-computers?start=3000)

### Inferences
- **Total cost including cables** (prices before sales tax):
  - **Mac mini M6, Amazon:** $779. The Go's included 1.5 m USB-C cable plugs into a rear Thunderbolt 4 port.
  - **Apple refurbished M4:** $679. Its "was $799" price matches the post-May-2025 base M4, so it is probably 16 GB/512 GB (**inference; confirm on the listing**).
  - **Used M1:** ~$490–$500 (8 GB). The M1 Mac mini's two Thunderbolt/USB 4 ports output DisplayPort per Apple's M1 Mac mini specs (not re-fetched this session).
  - **Radeon 780M box:** ~$490–$545, Windows licence included. Confirm the listing says USB4 or USB-C with DisplayPort before buying.
  - **N150 box with DP-capable USB-C:** ~$280–$350. Most models instead require the HDMI adapter (WJESOG cable, price not verified) and carry the power uncertainty from Section 1.
  - **Used ThinkCentre/OptiPlex:** ~$250–$340 refurbished. UHD 630, no DP Alt Mode USB-C, so the adapter route applies; not worth it.
- Mini PCs from Amazon brands nearly always ship with Windows 11 Home or Pro preinstalled (both reviews above confirm a licence). Business refurbs usually include a Windows licence; check the listing.
- 8 GB RAM is enough for this software stack (Claude Code needs 4 GB+; see Section 5). 16 GB leaves room for Chrome WebGL, MediaPipe, the Claude desktop app and Bridge, so prefer 16 GB on used Macs.

### Gaps
- Live eBay, Swappa and Back Market prices for M1/M2/M4 Mac minis (blocked). Used M4 16/256 prices, which may undercut Apple's refurbished price, are unknown.
- Exact RAM/SSD of the $679 Apple refurbished M4 (not rendered).
- Current Black Friday prices for specific N150 boxes that have USB-C DP output, and for 680M boxes.
- Whether education pricing stacks with Apple's $100 gift card (not verified).

---

## 4. Running it unattended: auto-login, launching Chrome fullscreen on the Go at boot, restart after power cuts, sleep, updates, power draw, electricity cost, noise, reliability

### Takeaway
A 2024-or-later Mac mini is the easiest unattended box. macOS 26.5+ adds "Start up when power is connected: Always", which also restarts it after a power failure. It idles at 4 W at the wall and 5 dBA. Auto-login works only with FileVault off. Windows and Ubuntu mini PCs get the same results through BIOS AC-recovery settings, the Sysinternals Autologon tool or GDM auto-login, and kiosk Chrome. Expect 15–40 W under the frame's continuous render, roughly $20–$60 a year.

### Cited Findings
**Power draw at the wall (Apple)**
| Mac mini | Idle | Max |
|---|---|---|
| M6 (2026), 16 GB/256 GB | 4 W | 70 W |
| M4 (2024), 16 GB/256 GB | 4 W | 65 W |
| M2 (2023) | 7 W | 50 W (CPU max) |
| M1 (2020) | 6.8 W | 39 W (CPU max) |
| 2018 Intel i7 | 19.9 W | 122 W |

— [Apple: Mac mini power consumption and thermal output](https://support.apple.com/en-us/103253)

**Power draw and noise (Notebookcheck, N150 mini PCs)**
- BMAX B4 Turbo: idle 6.3 / 7.4 / 16.2 W (min / avg / max); load 22 W avg, 29.8 W max.
- Beelink EQ14: idle 8.9 W avg; load 21.2 W avg.
- BMAX noise: idle 23.8 dB(A), load ~40–40.8 dB(A); "fan is always active". EQ14 load 24 dB(A).
- Source: [Notebookcheck: BMAX B4 Turbo](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)

**Mac mini noise**
- 5 dBA at idle. — [Apple: Mac mini specs](https://www.apple.com/mac-mini/specs/)

**Restart after a power cut (macOS)**
- Requires macOS 26.5 or later on a Mac mini introduced in 2024 or later. Setting: System Settings → Energy → "Start up when power is connected" → Always. "It will also automatically turn on when power is restored after a power failure." — [Apple Support 125517](https://support.apple.com/en-us/125517)
- Older Macs and macOS versions use an Energy Saver checkbox, "Start up automatically after a power failure". Community reports say it only fires after an unclean power loss, not after a deliberate shutdown (search summary of Apple Community threads). — [Apple Community thread](https://discussions.apple.com/thread/255886644)

**Auto-login (macOS)**
- Apple: if FileVault is on, automatic login is disabled (search summary). — [Apple Support 102316: log in automatically](https://support.apple.com/102316)
- Community reports describe FileVault and auto-login blocking each other after a Tahoe upgrade (user posts, not Apple). — [Apple Community](https://discussions-cn-prz.apple.com/thread/256199171)

**Auto-login (Windows)**
- Sysinternals Autologon configures Windows' built-in autologon. The password is "encrypted in the Registry … as an LSA secret", but "a user with administrative rights can easily retrieve and decrypt it". Holding Shift skips one autologon. — [Microsoft Learn: Autologon](https://learn.microsoft.com/en-us/sysinternals/downloads/autologon)

**Claude Code updates**
- Native installs "automatically update in the background". `autoUpdatesChannel: "stable"` takes a ~1-week-old build. `DISABLE_AUTOUPDATER` stops auto-updates. — [Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)

### Inferences
- **Mac unattended recipe** (standard macOS mechanisms; not re-verified line by line this session):
  - FileVault off, auto-login on.
  - Energy: prevent automatic sleep, display never sleeps (or `sudo pmset -a sleep 0 displaysleep 0 disksleep 0`); "Start up when power is connected: Always".
  - Bridge as a Login Item.
  - A LaunchAgent that starts the local server and go2rtc, then Chrome with `--kiosk` (or `--start-fullscreen`), a `--user-data-dir` profile, and `--window-position` set to the Go's origin. Bridge's REST API reports the Go's window coordinates (see `browser_rendering_on_looking_glass_go.md` §3).
  - Turn off automatic installation of macOS updates (keep security responses on) so a major upgrade cannot reboot the box into a setup screen.
- **Windows recipe:**
  - BIOS "Restore on AC Power Loss = Power On" (the name varies by vendor; check it exists on the chosen model).
  - Autologon; power plan set to never sleep.
  - Bridge in Startup.
  - A Task Scheduler job at logon that launches Chrome `--kiosk --window-position=…` onto the Go.
  - Windows Update active hours and deferral to limit surprise reboots.

  Windows Update reboots are the main reliability risk; Windows 11 Pro gives more update control than Home (not verified this session).
- **Ubuntu recipe:** same BIOS setting, GDM automatic login, a systemd user service for Bridge, Chrome and Node, `unattended-upgrades` for security only. "Select Ubuntu" support is the risk (Section 1).
- **Electricity (ESTIMATE).** At an assumed US residential rate of ~$0.17/kWh (not verified this session), 1 W running all year ≈ 8.76 kWh ≈ $1.50. The frame renders continuously, so the box never really idles:
  - Mac mini M4/M6: ~10–25 W → ~$15–$37/yr
  - N150 box: ~15–22 W (Notebookcheck load average) → ~$22–$33/yr
  - Ryzen 780M box: ~25–45 W → ~$37–$67/yr (no measured figure for this workload)
  - Add the Go's own draw (≤ ~6.5 W, ≈ $10/yr).
  - Capping render fps or dropping to a lower rate when nobody is present cuts this.
- **Reliability.** Apple Silicon Mac minis and fanless or quiet mini PCs are routinely run 24/7. The bigger risks are software:
  - OS updates and reboots
  - Bridge losing the Go after a display re-enumeration (the documented macOS plist fix)
  - Chrome crashes. A watchdog that reloads the page or relaunches Chrome is worth having on any platform.

### Gaps
- No measured wall power for any candidate while running this specific WebGL quilt workload.
- Whether "Start up automatically after a power failure" still exists for M1/M2 Mac minis on macOS 26: the Apple page covers only 2024+ models.
- The US electricity rate used is an assumption, not a fetched figure.

---

## 5. Claude at home: requirements, desktop app platforms, reaching a home session remotely, cloud-session limits, and extra hardware needs

### Takeaway
Claude Code runs on macOS 13+, Windows 10 1809+, and Ubuntu 20.04+/Debian 10+/Alpine 3.19+, x64 or ARM64, with 4 GB+ RAM. The desktop app exists for macOS, Windows and Linux (beta: Ubuntu 22.04+/Debian 12+). Remote Control lets a phone or browser drive a Claude Code session that runs on the home machine. That machine must stay on with the `claude` process running. Cloud sessions run on Anthropic infrastructure and cannot see the home network, the Go or the camera. Keeping Claude available adds no hardware beyond what the frame needs.

### Cited Findings
**System requirements and install**
- Requirements: macOS 13.0+; Windows 10 1809+ or Windows Server 2019+; Ubuntu 20.04+; Debian 10+; Alpine Linux 3.19+. "4 GB+ RAM, x64 or ARM64 processor". "internet connection required". Shell: Bash, Zsh, PowerShell or CMD. — [Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)
- The native installer is recommended (`curl -fsSL https://claude.ai/install.sh | bash`; on Windows, `irm https://claude.ai/install.ps1 | iex`). The npm package needs Node.js 22+, but "the installed `claude` binary does not itself invoke Node". Sandboxing is not supported on native Windows (WSL 2 supports it). — [Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)
- Accounts: "Claude Code requires a Pro, Max, Ultra, Team, Enterprise, or Console account." — [Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)

**Desktop app**
- Downloads exist for macOS, Windows and Linux. — [Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)
- Linux: "Linux support for the Claude desktop app is in beta". It needs "Ubuntu 22.04 or later, or Debian 12 or later" on "x86_64 or arm64". Not yet on Linux: "Computer Use", "Dictation". — [Claude Desktop on Linux (beta)](https://code.claude.com/docs/en/desktop-linux)

**Remote Control**
- Remote Control "connects claude.ai/code or the Claude app for iOS and Android to a Claude Code session running on your machine … your code execution and filesystem access stay on your machine". Local MCP servers, tools and project config stay available. — [Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)
- "your computer has to stay on and the `claude` process has to keep running." Remote Control is available on Pro, Max, Ultra, Team and Enterprise; "API keys are not supported". — [Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)
- Ways to start it:
  - Server mode: `claude remote-control`. It waits for connections, `--capacity` defaults to 32 sessions, and `--spawn same-dir|worktree` controls where sessions run. `--chrome` lets sessions "use Chrome on your machine while you work from another device".
  - Interactive: `claude --remote-control` / `--rc`.
  - In a session: `/remote-control` (CLI, Desktop app, VS Code).
  - Auto-connect: "Enable Remote Control for all sessions" in `/config`; in Desktop, "Connect new sessions to Remote Control". — [Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)
- Limitations:
  - If the local process stops, the session goes offline.
  - Over SSH, "start it inside `tmux` or `screen`".
  - In server mode, during an extended network outage "Claude Code gives up after roughly 10 minutes and the `claude remote-control` process exits". Sessions can be brought back with `claude remote-control --continue` for "about four hours".
  - If the laptop sleeps or the network drops, Claude Code "reconnects automatically when your machine comes back online", except in the listed cases. — [Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)

**Other ways to work away from the terminal**
- Dispatch ("isn't available to new users"), Channels (Telegram/Discord events into a local CLI session), self-hosted environments (Team/Enterprise), and scheduled tasks (CLI, Desktop or cloud "routines"). — [Claude Code: Remote Control (comparison table)](https://code.claude.com/docs/en/remote-control)

**Cloud sessions**
- A cloud session "executes on cloud infrastructure, Anthropic-managed by default". Use it "when you want to start a task without any local setup, work on a repo you don't have cloned, or run multiple tasks in parallel". — [Claude Code: Remote Control vs cloud sessions](https://code.claude.com/docs/en/remote-control)

### Inferences
- A cloud session can edit the project repo (if it is on GitHub, or uploaded) and run tests. It cannot see the Go, Bridge, go2rtc, the RTSP camera, or the Chrome tab on the home machine, because it runs on Anthropic's network and not the home LAN. Use Remote Control (or SSH plus `claude`) on the frame machine for anything touching hardware.
- Resource needs for Claude are tiny compared with the frame (4 GB minimum). There is no extra hardware requirement, but prefer 16 GB so Claude, Chrome, MediaPipe and Bridge don't contend.
- Make the Remote Control server self-healing, because server mode exits after ~10 minutes offline. Use a launchd KeepAlive job (macOS), a systemd `Restart=always` unit (Linux), or a Task Scheduler restart (Windows) running `claude remote-control --continue` or plain `claude remote-control` in the project folder.
- Platform effects on Claude:
  - macOS: everything works (Desktop app, Remote Control, Chrome integration, Computer Use).
  - Windows: everything works; sandboxing needs WSL 2.
  - Ubuntu: the Desktop app is beta and has no Computer Use.

  Claude's ability to look at the frame through Chrome or the screen therefore works best on macOS or Windows.

### Gaps
- Whether a Remote Control server can be started headless at boot without an interactive one-time confirmation. The docs mention a one-time "Enable Remote Control? (y/n)" and a workspace-trust prompt that exits when stdin is not a terminal. Accept both once interactively before automating.

---

## 6. Remote maintenance while away (brief)

### Takeaway
On a Mac, use built-in Screen Sharing and Remote Login (SSH) over Tailscale. That plus Claude Remote Control covers nearly everything. On Windows, use Chrome Remote Desktop or RDP (Pro) plus OpenSSH. On Ubuntu, SSH is easy, but Chrome Remote Desktop does not attach to an existing Wayland session.

### Cited Findings
- Remote Control is the Claude path from a phone or browser (Section 5). The docs recommend `tmux`/`screen` when running `claude` over SSH. — [Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)
- Chrome Remote Desktop on Linux: a Google CRD engineer described ongoing work to add Wayland session support, with GNOME as the first target. No evidence was found that attaching to an existing Wayland session has shipped. Unofficial patches exist only for X11 (search summary). — [GNOME Discourse: Chrome Remote Desktop support for GNOME/Wayland](https://discourse.gnome.org/t/chrome-remote-desktop-support-for-gnome-wayland/8751); [AUR: chrome-remote-desktop existing-session patch](https://aur.archlinux.org/packages/chrome-remote-desktop-existing-session)

### Inferences
- **macOS:** turn on Screen Sharing and Remote Login, and install Tailscale for access from anywhere without port forwarding. Screen Sharing on a Mac whose only display is the 1440 × 2560 portrait Go shows that portrait desktop. An HDMI dummy plug gives a normal landscape desktop for maintenance.
- **Windows:** Chrome Remote Desktop works on Home and Pro. Hosting RDP requires Pro (general Windows knowledge, not verified this session). OpenSSH Server is an optional feature.
- **Ubuntu:** SSH plus Tailscale is straightforward. For graphical access, run an X11 session (GNOME on Xorg) so remote-desktop tools can attach, or use GNOME's built-in Remote Desktop (RDP). Not tested this session.

### Gaps
- Tailscale, Screen Sharing and RDP details were not fetched this session. These are standard, widely documented features, but none is cited here.

---

## 7. What to avoid, and why

### Takeaway
Avoid anything Bridge can't run on: Raspberry Pi and other ARM Linux boards, Chromebooks, Android TV boxes, Windows-on-ARM (unconfirmed). Avoid machines that can't drive the Go over USB-C or have very weak GPUs: compute sticks, Atom/Celeron boxes, used business tiny PCs that need the adapter. Avoid very old Intel Macs: Bridge needs macOS 12+, Intel Macs are being dropped from macOS, and LG's own apps are going Apple-Silicon-only.

### Cited Findings
- Bridge builds exist only for Apple Silicon macOS, Intel macOS, Windows 10+ and one Ubuntu script. — [LG Bridge download](https://lookingglassfactory.com/software/looking-glass-bridge); [LG docs: Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge)
- The bundled Linux libraries are x86-64, and no arm64 Bridge binaries were found. — local file `browser_rendering_on_looking_glass_go.md` §5
- Native Windows ARM builds of LG Studio 2 are "not currently available". — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)
- Chromebook and container Linux: Anthropic notes kernel virtualization features are commonly missing "on ChromeOS and in container-based Linux environments". That concerns Cowork, but it shows the limits of ChromeOS's Linux container. — [Claude Desktop on Linux](https://code.claude.com/docs/en/desktop-linux)
- "USB-A to USB-C cables will not work with the Looking Glass Go." The Go needs USB-C DP Alt Mode or the HDMI adapter. — [LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)
- Intel Macs: 2018 Mac mini idle 19.9 W vs 4 W for M4/M6. — [Apple: power consumption](https://support.apple.com/en-us/103253)
- macOS 27 requires Apple Silicon. The four Intel Macs that macOS 26 still supported (16" MacBook Pro 2019, 13" MacBook Pro 2020 four-port, iMac 2020, Mac Pro 2019) are dropped (search summary). — [9to5Mac, 2026-05-18](https://9to5mac.com/2026/05/18/macos-27-will-drop-support-for-these-four-mac-models/); [AppleInsider, 2026-06-08 (headline: "macOS 27 compatibility list focuses entirely on Apple silicon")](https://appleinsider.com/articles/26/06/08/macos-27-compatibility-list-focuses-entirely-on-apple-silicon)
- LG Studio 1.7.0 dropped Intel Macs; Model Viewer is Apple Silicon only. — [LG docs: Studio](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio); [LG docs: Model Viewer](https://lfdocs.lookingglassfactory.com/software/looking-glass-model-viewer)
- N-series iGPUs score 304–473 in Time Spy Graphics, a fraction of Iris Xe (986–1,428). — [Notebookcheck: BMAX B4 Turbo](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)

### Inferences
- **Raspberry Pi 5 and other ARM SBCs:** no Bridge, no USB-C DP Alt Mode, and a weak GPU for 48+ views. Out.
- **Chromebooks:** Bridge has no ChromeOS build, and the Linux container cannot reliably reach USB and display hardware. Out.
- **Android TV boxes and sticks:** no Bridge, no desktop Chrome with WebXR/Bridge. Out.
- **Compute sticks:** Atom or old Celeron, HDMI only, thermal throttling. Out.
- **Older Intel Macs (2018 Mac mini and similar):**
  - Bridge's Intel build still runs on macOS 12+.
  - The 2018 Mac mini tops out at macOS 15 (inferred from Tahoe's four-Intel-model list).
  - UHD 630 graphics, 20 W idle, and LG is dropping Intel Macs from its apps.
  - Not worth buying, even cheaply.
- **Used business tiny PCs (8th–10th gen):** UHD 630 graphics, no DP Alt Mode USB-C, so the uncertain adapter route. Only Iris Xe (11th gen+) or Ryzen 680M/780M business minis are worth considering, and those usually cost about the same as a new 780M box.
- **Windows on ARM (Snapdragon):** no Bridge ARM build is documented. Avoid unless LG confirms.

### Gaps
- Whether Bridge's Windows x64 build runs under emulation on Windows on ARM: not tested or documented.
- Apple's official macOS 27 compatibility page was not fetched. M1 support in macOS 27 is implied by coverage ("focuses entirely on Apple silicon") but not confirmed from Apple.

---

## 8. Recommendation with total costs, plus the first-hour checklist

### Takeaway
- **Cheapest that will (near-)certainly work:** Apple Certified Refurbished M4 Mac mini, $679 (Apple, 2026-11-26), with no adapters. A new M6 Mac mini at $779 (Amazon Black Friday, 2026-11-26) is the new-in-box equivalent.
- **Cheapest that will probably work:** a used M1 Mac mini, about $490–$500 (8 GB; prefer 16 GB). A Radeon 780M Windows mini PC at about $510 is the non-Apple equivalent.
- **Cheapest that might work:** an Intel N150 mini PC with a USB-C port that outputs DisplayPort, ~$280–$350. Its GPU is the gamble.
- **Best value:** the $679 refurbished M4 (probably 16 GB/512 GB; confirm the configuration). If it is out of stock or 8 GB, buy the M6 at $779.

### Cited Findings
- Refurbished M4 at $679 (was $799); M6 16/256 at $779 on Amazon (MSRP $899, "PRICES CHECKED NOVEMBER 26, 2026"); Apple $100 gift card with a Mac mini purchase Nov 27–30. — [Apple Refurbished](https://www.apple.com/shop/refurbished/mac/mac-mini); [Macworld](https://www.macworld.com/article/1373543/best-macbook-mac-black-friday-week-deals-2026.html)
- M6 education price $799; M6 has rear Thunderbolt 4 with DisplayPort; idle 4 W and 5 dBA. — [Apple Newsroom](https://www.apple.com/newsroom/2026/08/apple-unveils-a-more-powerful-mac-mini-featuring-the-all-new-m6-and-m5-pro/); [Apple specs](https://www.apple.com/mac-mini/specs/); [Apple power](https://support.apple.com/en-us/103253)
- Restart after power loss for 2024+ Mac minis on macOS 26.5+. — [Apple Support 125517](https://support.apple.com/en-us/125517)
- Used M1 8/512 at $499 (2026-11-11); Back Market M1 8/256 at $488 (2026-10-07) (search summaries). — [MacPro-LA](https://macpro-la.com/fr/pages/used-mac-mini-m1-price); [refurb.me](https://www.refurb.me/blog/mac-mini)
- Ryzen 7 8745HS / 780M, 16 GB/500 GB at $510; N150 16 GB median $349 (low $280.79). — [PCWorld 2026-11-23](https://www.pcworld.com/article/2971789/black-friday-mini-pc-deals-what-to-expect.html); [ComputingForGeeks 2026-11-06](https://computingforgeeks.com/mini-pc-prices/)
- 780M ≈ M1 in Wild Life Extreme (5,305 vs 4,966) (search summary). — [NanoReview](https://nanoreview.net/en/gpu-compare/radeon-780m-vs-apple-m1-gpu-8-core)

### Inferences
**Ranking and totals** (pre-tax; "+ dummy" is an optional ~$10 HDMI dummy plug, **ESTIMATE**)

| Tier | Machine | Machine price (date, source) | Extras | Total |
|---|---|---|---|---|
| Certain (cheapest) | Apple Certified Refurbished M4 Mac mini (likely 16/512; 1-yr Apple warranty is standard for Apple refurbs, not re-verified) | $679 (2026-11-26, Apple) | none; Go's own USB-C cable into a rear Thunderbolt port | **$679** (+ dummy ≈ $689) |
| Certain (new) | Mac mini M6 16/256 | $779 (2026-11-26, Amazon via Macworld) | none | **$779** (+ dummy ≈ $789) |
| Probably | Used Mac mini M1, 8 GB (16 GB preferred) | ~$488–$499 (Oct–Nov 2026, Back Market/MacPro-LA, search summaries) | none | **≈ $490–$500** |
| Probably (Windows) | Ryzen 7 8745HS/780M mini PC, 16 GB/500 GB, Windows 11 included | $510 (2026-11-23, Amazon coupon via PCWorld) | none if it has USB4/DP-capable USB-C; else WJESOG adapter (price unverified) | **≈ $510** |
| Might | Intel N150 mini PC with USB-C DP (e.g., BMAX B4 Turbo class), 16 GB, Windows included | median $349, low $281 (2026-11-01, Amazon via ComputingForGeeks) | adapter only if no DP-capable USB-C | **≈ $280–$350** |

**Why the M4 or M6 Mac mini is "certain"**
- It is the same platform, browser and Bridge build as the M5 MacBook that already runs the project, plugged in with the same cable.
- Bridge officially supports Apple Silicon macOS 12+.
- An M4 or M6 GPU sits close to the M5 for this light scene.
- 2024+ models get the new power-restore setting.
- 4 W idle, near-silent.
- The M6 gets the longest macOS support. The M4 refurb saves $100 and probably has double the storage.

**What must be tested on the "probably" and "might" machines**
- **Used M1:**
  - 30 fps at 48 and at 66 views with both characters animating and MediaPipe Pose running.
  - That macOS 26 offers "Start up automatically after a power failure" on that model.
  - That 8 GB doesn't swap with Chrome, the Claude Desktop app and Bridge all open.
- **780M Windows box:**
  - The Go lights up in Desktop Mode (blue LED) on the box's USB4/USB-C port.
  - Bridge 2.6.3 on Windows detects it.
  - 30 fps holds.
  - Autologon, BIOS AC-recovery and Windows Update behave across a week of reboots.
- **N150 box:**
  - Everything above.
  - Whether 48 views at a reduced quilt (e.g., ~3000–3400 px) holds 30 fps.
  - That MediaPipe doesn't push frame time over 33 ms.
  - Buy only with a free-return window.

**Not recommended:** used 8th-gen ThinkCentre/OptiPlex/EliteDesk (UHD 630, needs the adapter), Raspberry Pi, Chromebooks, TV boxes, compute sticks, Intel Macs.

**Black Friday timing:** the Amazon M6 price ($779) beats Apple's $899 even with Apple's $100 gift card. Education pricing at Apple ($799) plus the gift card could be effectively $699 if they stack (unverified). If the $679 refurbished unit is 16 GB, it remains the cheapest certain option.

**First-hour checklist on the chosen machine**
1. **Connection.** Plug the Go's included USB-C cable into a DP-capable port (rear Thunderbolt on a Mac mini). Power it on, double-tap to Desktop Mode if needed, and confirm a solid blue LED. Confirm the OS shows a 1440 × 2560 portrait display at 100% scaling or "More Space" (macOS), extended rather than mirrored.
2. **Bridge.** Install Bridge 2.6.3 for the right platform (Apple Mac / Intel Mac / Windows / Ubuntu). Open it and confirm the Go appears in its menu. Run LG's web test (the codesandbox test on the Bridge docs page) in Chrome, not Safari, and confirm a 3D logo hologram.
3. **Headless.** Unplug any other monitor, reboot, and repeat step 2 with the Go as the only display. If Bridge or Chrome misbehave, add an HDMI dummy plug and retest.
4. **Performance.** Open the frame page with a visible fps/GPU-time overlay (`EXT_disjoint_timer_query_webgl2` or DevTools Performance):
   - 48 views (8 × 6), both characters animating, MediaPipe Pose Lite at 10–15 Hz, go2rtc stream live. Pass = steady ≥30 fps for 10 minutes, no thermal throttling (frame time doesn't creep up).
   - Repeat at 66 views / 4092².
5. **Kiosk and auto-start.** Set auto-login (FileVault off on Mac) and an auto-start job: Bridge, then the Node server and go2rtc, then Chrome `--kiosk` positioned on the Go. Reboot twice and confirm the hologram returns with no clicks.
6. **Power cut.** Turn on "Start up when power is connected: Always" (2024+ Mac mini, macOS 26.5+), the older "Start up automatically after a power failure" checkbox, or BIOS "Restore on AC power loss = On". Pull the plug for 30+ seconds, restore it, and confirm the frame comes back unattended.
7. **Claude.** Install Claude Code (native installer) and sign in. Start `claude remote-control` in the project folder, accepting the one-time prompts interactively. Connect from a phone via claude.ai/code or the Claude app. Make the server a launchd/systemd/Task Scheduler job that restarts on exit.
8. **Remote access.** Install Tailscale, enable SSH (and Screen Sharing on a Mac), and check both from a phone on cellular data.

### Gaps
- None of the tiers has been measured on this exact workload. "Certain" means certain to be compatible, very likely to hit 30 fps. The fps claim rests on the M5 MacBook already running the scene and on M4/M6 being the same GPU family.
- Live used-market prices (eBay, Swappa) could put a used M4 16/256 below $679. Not verified because those sites blocked fetching.
