# Spatial presence sensors for a Looking Glass Go "living frame" (as of 2026-11-26)

Scope note: these notes cover sensors that add information beyond the existing RGB camera (Aqara G100 RTSP), and how each one gets data into a three.js page or a small local server on an Apple Silicon Mac. The RGB vision pipeline itself (RTSP ingest, MediaPipe, VLMs) is covered by another researcher; it appears here only as a baseline and for fusion. Labels: "(official)" means taken from a manufacturer or official-docs page; "(review/forum)" means secondary; "(search snippet only)" means the page could not be opened and only the search-engine summary was seen.

## 1. Does the Aqara "Presence Sensor FP400" exist, and what does the current Aqara presence line look like?

### Takeaway
Yes, but its real name is the **Aqara Spatial Multi-Sensor FP400**: a mains-powered (USB-C) 60 GHz radar that tracks up to 10 people across a 120° field of view, with up to 8 zones, a 0.5 m positioning grid, posture and headcount. It was teased in the EU in May 2026, released worldwide on 16 September 2026, and costs $79.99 in the US. The rest of the current line is the **FP2** (Wi-Fi/HomeKit, 5 people, 30 zones, USB-C), the **FP300** (battery-powered, PIR plus 60 GHz radar, Matter over Thread or Zigbee, $49.99, November 2025) and the **FP1E** (Zigbee, reports a single distance). None of them gives third-party software live x/y coordinates.

### Cited Findings
**FP400: name, dates, price**
- The product exists under the name "Spatial Multi-Sensor FP400", with official Aqara store pages in the US and EU. The US page returned HTTP 429 and could not be read directly, so the spec details below come from secondary pages that quote Aqara's spec table — [Aqara US store](https://us.aqara.com/products/spatial-multi-sensor-fp400); [Aqara EU store](https://eu.aqara.com/en-eu/products/spatial-multi-sensor-fp400)
- Aqara teased the FP400 in the EU store in early May 2026 — [HomeKitNews, 2026-05-02](https://homekitnews.com/2026/05/02/aqara-teases-fp400-mmwave-presence-sensor-w-matter-support/)
- Worldwide availability was announced on 16 September 2026. The price on Aqara's US store as of November 2026 is $79.99 — [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor); [MatterDevices.io, 2026-09-16](https://matterdevices.io/news/aqaras-fp400-presence-sensor-brings-multi-person-tracking-over-matter/)
- UK price: £79.99 at launch, with an Amazon UK listing at £66.99 — [Mighty Gadget review, Sept 2026](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/)

**FP400: sensing and specs**
- Radar and coverage: 60 GHz mmWave radar with a 4T4R MIMO antenna array. Aqara claims more than five times the point-cloud density of its previous sensor. It has a 120° field of view, tracks up to 10 people, supports up to 8 zones on a grid of 0.5 m sections, and detects sitting, standing and lying down. It reports a headcount and has an ambient light sensor — [MatterDevices.io](https://matterdevices.io/news/aqaras-fp400-presence-sensor-brings-multi-person-tracking-over-matter/)
- Coverage depends on mounting: up to 10 m deep by 8 m wide on a side mount, 7 × 7 m in a corner, and a recommended 3–4 m height for ceiling mounting. It has three sensitivity levels and an adjustable absence-confirmation time. Aqara claims it can tell people apart from pets and robot vacuums — [HomeGearLab (quoting Aqara spec table)](https://homegearlab.org/devices/aqara-fp400-presence-sensor)
- Power and build: USB-C 5 V 1 A with no battery option and no power adapter in the box. Size 64 × 64 × 29.5 mm, rated IPX5, operating range −10 to 50 °C and 0–95 % RH non-condensing. Mounts on a wall, ceiling, corner or lighting track — [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor); [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/); [MatterDevices.io](https://matterdevices.io/news/aqaras-fp400-presence-sensor-brings-multi-person-tracking-over-matter/)
- Mighty Gadget's description of the Aqara app: a live map on a 0.5 × 0.5 m grid showing the sensor's position, with areas outside the field of view greyed out and the calibrated room boundary overlaid. Aqara warns that headcount can be off by one to three people when several are in the room. At launch, headcount and AI person detection were "Lab" features, off by default. The FP400 drops the FP2's fall detection and sleep monitoring — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/)
- Protocols: Zigbee and Matter over Thread, with Matter over Thread as the Aqara Home default. Aqara's own spec table lists connectivity as "zigbee, wifi", which contradicts the body text. Matter certification and local control were listed as "Not published" — [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)
- Hubs: zones, the positioning map and headcount need Aqara Home v6.4.1 or later, hub firmware v4.5.70 or later, and a supported hub. Supported: Hub M3, M100, M200; Doorbell Camera Hub G410; Camera Hub G5 Pro and G350; Thermostat Hub W200; Panel Hub S1 Plus. Not supported: Hub M2, M1S, M1S Gen 2, E1, and Camera Hub G3, G2H, G2H Pro — [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)
- Reviewer verdicts (search snippets only; the pages were not opened): The Ambient calls it accurate but says the cost and the need for constant power limit its appeal. Geeky Gadgets stresses constant USB-C power and careful placement within the 120° angle — [The Ambient review](https://www.the-ambient.com/reviews/aqara-spatial-multi-sensor-fp400-review/); [Geeky Gadgets review](https://www.geeky-gadgets.com/aqara-fp400-presence-sensor-review/)

**The owner's existing Aqara camera is not a hub**
- The Aqara Camera G100 is a 2304 × 1296 camera with a 140° diagonal view, H.264 and 5 V 1 A power. Its IP65 rating comes from a review rather than the official page, and it is not on the FP400 supported-hub list. Aqara's Matter-bridge camera is the separate Camera Hub G350 (4K plus 2.5K telephoto, Zigbee hub, Thread Border Router and Matter controller, about $140) — [Aqara Camera G100 specs](https://www.aqara.com/us/product/camera-g100/); [MacRumors on G100/G410](https://www.macrumors.com/2025/07/10/aqara-debuts-g410-doorbell-g100-camera-h2-dimmer); [MacRumors on G350](https://www.macrumors.com/2026/03/17/aqara-matter-g350-indoor-camera/)

**FP2 (2023, still sold)**
- Tracks up to 5 people and up to 30 zones. Connects over 2.4 GHz Wi-Fi (802.11 b/g/n) and Bluetooth 4.2, with no Aqara hub needed. Works with Apple Home, Alexa and Google Home. USB-C wired, rated IPX5 — [Aqara FP2 spec page](https://www.aqara.cn/us/product/presence-sensor-fp2/specs/); [nextpit review](https://www.nextpit.com/reviews/aqara-presence-sensor-fp2-review)
- Prices: £69.99 on Amazon UK (October 2026 review) and CA$109.99 at Staples Canada. No current official US price was found — [nextpit](https://www.nextpit.com/reviews/aqara-presence-sensor-fp2-review); [Staples.ca](https://www.staples.ca/products/3074047-en-aqara-fp2-presence-sensor-white)
- The FP2 has fall detection and sleep monitoring; Mighty Gadget notes the FP400 lacks both. Sleep vitals (heart rate, breathing rate, sleep stage) exist in Aqara's cloud — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/); [SleepRadar thread](https://community.home-assistant.io/t/sleepradar-aqara-fp2-sleep-vitals-heart-rate-breathing-rate-sleep-stage-as-home-assistant-mqtt-sensors/1016036)

**FP300 (November 2025)**
- Battery-powered and combines PIR with 60 GHz mmWave radar. Also reports light, temperature and humidity. Supports Matter over Thread (works with Apple Home without an Aqara hub) or Zigbee (needs an Aqara hub). Aqara claims about 2 years of battery life on Thread and 3 years on Zigbee. Launch price $49.99 / £49.99 / €49.99 — [MacRumors, 2025-11-12](https://www.macrumors.com/2025/11/12/aqara-fp-300-presence-sensor/); [9to5Mac](https://9to5mac.com/2025/12/26/aqara-fp300/); [Notebookcheck](https://www.notebookcheck.net/Aqara-launches-new-multifunctional-presence-sensor-with-Matter.1161236.0.html)

**FP1E**
- In Zigbee2MQTT the FP1E exposes a read-only `target_distance` value in metres, alongside presence. It does not report position or angle — [Zigbee2MQTT FP1E](https://www.zigbee2mqtt.io/devices/FP1E.html)

### Inferences
- The voice-transcribed "FP400" is almost certainly the Spatial Multi-Sensor FP400. It is the only Aqara product with that number and the newest presence sensor.
- For this project the FP400's headline features (10 people, map, posture) mostly stay inside the Aqara app (see section 2). Without a supported hub, which the owner does not have (the G100 is a camera, a HomePod mini is only a Thread border router), it shows up as one occupancy sensor plus a lux sensor.
- The FP400 is IPX5 and rated down to −10 °C, but nothing found says Aqara supports it outdoors. A covered porch is at best a "try it" placement.

### Gaps
- I could not read the official Aqara FP400 page directly (HTTP 429). Specs are from secondary pages that quote it, and the "zigbee, wifi" contradiction in Aqara's spec table is unresolved.
- No vertical field of view or official maximum radial range was found for the FP400 or FP2.
- I did not find an official FP1E spec page in this session (radar band, range, price).
- I found no Aqara presence sensor newer than the FP400 as of 2026-11-26.

## 2. What actually reaches third-party software from Aqara sensors, and what is the simplest path to a program on a Mac?

### Takeaway
Through Apple Home, Matter or Home Assistant, Aqara presence sensors expose only **booleans: whole-area occupancy, per-zone occupancy and lux**. FP300 and FP1E also expose a distance value, but only via Zigbee2MQTT. **No official local route gives x/y coordinates or headcount.** The only route to richer data is Aqara's private, undocumented cloud API, which can break at any time. From a Mac without Home Assistant, the cleanest path is to add the Matter-capable sensors (FP300, FP400) as a second Matter admin to a small Node program using matter.js. Pushing Home-app automations to a local webhook is the fallback and is flaky.

### Cited Findings
**FP400 through Matter, Apple Home and Home Assistant**
- Added directly over Thread to a Matter controller (for example Apple Home with a HomePod mini as border router), the FP400 appears as one whole-area presence sensor plus one illuminance sensor, with no zones — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/); [MatterDevices.io](https://matterdevices.io/news/aqaras-fp400-presence-sensor-brings-multi-person-tracking-over-matter/); [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)
- Sources disagree on the Thread case. Mighty Gadget says that if zones are first set up in the Aqara app, the Thread device exposes whole-area presence, up to 8 zone sensors and light. Aqara's spec text, as quoted by HomeGearLab, says zones require a supported Aqara hub — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/) vs [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)
- Through Zigbee and an Aqara hub's Matter bridge, Home Assistant shows whole-area occupancy, per-zone occupancy and illuminance. Headcount, direction and AI detection are not exposed over Matter. Zones arrive with generic names — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/); [Homey community thread](https://community.homey.app/t/aqara-fp400/159762)
- An Aqara forum user with a Hub M3 reports that zones reach Home Assistant but person count does not. Suggested workarounds are Aqara-app automations keyed on 0, 1 or 2+ people that toggle a device exposed over Matter, or a third-party tool called "Signal Sync" (not verified) — [Aqara forum](https://forum.aqara.com/t/fp400-person-count-not-available-in-home-assistant-via-aqara-hub-m3/336594)

**FP2 through HomeKit**
- The FP2 is HomeKit over Wi-Fi, not native Matter. Through Home Assistant's HomeKit Device (HomeKit Controller) integration it exposes presence, per-zone occupancy and illuminance. Updates are normally pushed over IP, with polling as a fallback. Zone configuration stays in the Aqara app — [privatehomelab, 2026-04-29](https://privatehomelab.com/aqara-fp2-home-assistant-local/)
- Because the FP2 is not Matter-certified, it must be removed from Apple Home before Home Assistant can pair it as a HomeKit accessory. One forum user calls FP2 Matter multi-admin a hope, not a shipped feature — [HA forum](https://community.home-assistant.io/t/aqara-fp2-issues-and-new-version-of-aqara-home/703978)
- Alternatively the FP2 can be bridged to Matter through an Aqara Hub M3. A Homey user reports bridged FP2 presence stopping updates after 1–2 minutes from firmware 13.4.1 — [HA forum, "Aqara joins Works with HA"](https://community.home-assistant.io/t/aqara-joins-works-with-home-assistant/766931?page=2); [Homey forum](https://community.homey.app/t/fp2-via-aqara-matter-bridge-stops-updating-presence-after-1-2-min-since-firmware-13-4-1/159262)
- A Home Assistant forum poster states Aqara offers no API for the FP2 (search snippet only) — [HA forum thread](https://community.home-assistant.io/t/integrating-aqara-fp2-presence-sensor-directly-into-home-assistant/660018)

**FP300 and FP1E**
- In Zigbee mode (switched in the Aqara app before pairing), Zigbee2MQTT lists `target_distance` and a `track_target_distance` action for the FP300 (model PS-S04D). Users report the distance does not update in real time: it must be re-triggered, or it sticks at 0.50 m — [Zigbee2MQTT PS-S04D](https://www.zigbee2mqtt.io/devices/PS-S04D.html); [HA forum FP300 thread](https://community.home-assistant.io/t/aqara-fp300-presence-sensor/894596?page=3)
- The FP1E exposes `target_distance` in metres through Zigbee2MQTT — [Zigbee2MQTT FP1E](https://www.zigbee2mqtt.io/devices/FP1E.html)

**Cloud and reverse-engineered routes**
- SleepRadar (July 2026) polls the same private cloud API the Aqara Home app uses to publish FP2 sleep vitals as MQTT sensors. The author warns the API is undocumented and "Aqara can change or block anytime". Related projects are AqaraPOST and ha-aqara-devices (a HACS integration over a RocketMQ bridge). None was documented as exposing coordinates or counts — [SleepRadar thread](https://community.home-assistant.io/t/sleepradar-aqara-fp2-sleep-vitals-heart-rate-breathing-rate-sleep-stage-as-home-assistant-mqtt-sensors/1016036)

**Paths onto a Mac**
- Matter multi-admin lets one device join several fabrics, each administered by a different controller. The current admin reopens the commissioning window so another ecosystem can add the device — [Espressif: Matter multi-admin](https://developer.espressif.com/blog/matter-multi-admin-identifiers-and-fabrics/)
- matter.js (Node) has a shell that can commission several nodes into its own fabric and `subscribe` to all events and attributes of a node. A Node-RED wrapper built on it supports commissioning alongside Apple Home or Google Home, plus attribute subscriptions. It needs persistent storage for fabric keys — [matter.js nodejs-shell README](https://raw.githubusercontent.com/matter-js/matter.js/HEAD/packages/nodejs-shell/README.md); [node-red-contrib-matter](https://flows.nodered.org/node/@minguyen68/node-red-contrib-matter)
- Home-app automations can be converted to shortcuts that call "Get Contents of URL" (for example a POST to a Mac webhook). Many users report this works when tested on the iPhone but fails when the home hub runs it: DNS errors (use an IP, not a hostname) and breakage after iOS updates — [Apple Developer Forums 665899](https://developer.apple.com/forums/thread/665899); [Apple Developer Forums 651963](https://developer.apple.com/forums/thread/651963); [HA forum: HomePod sensors via webhook](https://community.home-assistant.io/t/how-to-integrate-homepod-mini-sensors-into-home-assistant-when-direct-integration-isnt-possible/665074)
- Running Home Assistant on the Mac: the official macOS page covers VirtualBox and says experienced users may try UTM on Macs where VirtualBox is not supported. Community guides use the HAOS AArch64 image in UTM or VMware Fusion. A 2025 report shows a Supervisor image-pull 404 failure in a VM — [HA macOS install](https://www.home-assistant.io/installation/macos/); [HA forum UTM guide](https://community.home-assistant.io/t/guide-home-assistant-on-apple-silicon-mac-using-ha-os-aarch64-image/444785); [HA forum failure report](https://community.home-assistant.io/t/installation-of-ha-on-macos-as-vm-fails/923292)

### Inferences
- **What third parties get, by sensor:**
  - FP400: one area occupancy, up to 8 zone occupancies only with a supported hub (or possibly with app-defined zones over Thread; sources conflict), and lux. No count, no coordinates, no posture.
  - FP2: area and zone occupancy plus lux via HomeKit. Only one HomeKit controller at a time.
  - FP300: occupancy, lux, temperature and humidity over Matter; a slow distance value only in Zigbee mode via Zigbee2MQTT (which needs a Zigbee dongle and HA or a standalone Zigbee2MQTT).
  - FP1E: occupancy plus a single distance via Zigbee2MQTT.
- **Simplest Aqara-to-Mac path without HA:** keep the sensor in Apple Home, enable pairing mode on it, and commission it into a matter.js script on the Mac. The script subscribes to the OccupancySensing (and illuminance) attributes and re-broadcasts them over a local WebSocket or SSE to the three.js page. This should work because the HomePod mini is a Thread border router and the Mac talks to Thread devices over IPv6 on the LAN. I have not tested it, and Apple-border-router interoperability with third-party controllers is a known pain point.
- Zone occupancy can approximate position if zones are drawn as vertical strips. For example, 3–5 vertical strips across the display's view cone give a coarse left/centre/right that could steer gaze. Only the FP400 or FP2 with zones can do this, and only with an Aqara hub for the FP400.
- Latency: no measured figures were found. Occupancy events over HomeKit or Matter are push-based, but absence confirmation timers (configurable on the FP400) delay "left" events by design.

### Gaps
- No measured end-to-end latency for FP2, FP300 or FP400 occupancy changes in HomeKit, Matter or HA.
- I did not confirm Aqara's official developer cloud API (developer.aqara.com) resource list for FP2/FP400 position or headcount. Treat any cloud route as unverified and rate-limited.
- I did not find a first-hand report of matter.js on macOS commissioning an Aqara Thread sensor shared from Apple Home.

## 3. Which inexpensive mmWave radars give real coordinates, and how can a Mac read them?

### Takeaway
The **Hi-Link LD2450** (24 GHz) is the workhorse. It reports x/y in mm, speed, angle and distance for up to 3 targets at about 10 Hz, over ±60° azimuth and about 6 m. It is the radar inside the Everything Presence Lite and Pro, Apollo MTR-1, Sensy-One S1 Pro and Screek 2A, which cost about $30–40 as ready-made ESPHome devices, while the bare module costs about $6–10. The **LD2410** gives distance only. The **LD2461** reportedly tracks 5 targets with x/y (not verified on Hi-Link's site). Seeed's 60 GHz kits give breathing/heart rate or falls rather than positions. On a Mac, the simplest reads are the ESPHome web server's **server-sent events stream at `/events`** (Wi-Fi devices; no HA needed) or **Web Serial in Chrome** (bare module plus a USB-UART adapter). ESPHome throttles x/y to **1 Hz by default**, so lower the throttle for smooth gaze tracking.

### Cited Findings
**HLK-LD2450 radar**
- Hi-Link's manual gives azimuth ±60°, pitch ±35°, longest detection range 6 m and module size 15 × 44 mm. Some resellers claim 8 m, which Hi-Link's manual does not support — [Hi-Link LD2450 manual (manuals.plus)](https://manuals.plus/hi-link/hlk-ld2450-motion-target-detection-and-tracking-module-manual); [JMT reseller manual](https://manuals.plus/asin/B0CGNMCTRC.pdf)
- Resellers claim angle accuracy of 2–20°, distance accuracy of 0.15 m, a range of 0.75–6 m and a report rate of about 10 Hz (every 100 ms). These are not confirmed in Hi-Link's own text — [ShillehTek manual](https://shillehtek.com/blogs/shillehtek-product-manuals/hlk-ld2450-24ghz-mmwave-radar-human-body-tracking-sensor-module-manual)
- **ESPHome `ld2450` component, data per target (up to 3):**
  - Sensors `x`, `y` (mm), `speed` (mm/s), `angle` (°), `distance` (mm) and `resolution`, plus text sensors `direction` (Approaching / Moving away / Stationary) and `xy`.
  - Counts: `target_count`, `still_target_count`, `moving_target_count`.
  - 3 hardware zones, plus polygon zones (3–23 points) evaluated on-device at 10 Hz.
  - Coordinate limits: x −4860 to 4860 mm, y 0 to 7560 mm.
  - — [ESPHome LD2450](https://esphome.io/components/sensor/ld2450/)
- **ESPHome `ld2450` timing and wiring:**
  - The radar sends frames about 10 times per second, but per-target sensors default to `throttle_with_priority: 1000ms`, so x and y are throttled to 1 Hz by default.
  - x and y are separate entities that can come from different frames unless you use the `xy` text sensor.
  - UART default is 256000 baud. Radar firmware 2.14.25112412 resets the radar to 9600 baud.
  - The module is "primarily intended for use indoors".
  - — [ESPHome LD2450](https://esphome.io/components/sensor/ld2450/)
- A 2026 community project works on "coherent, timestamped frames for trajectory tracking" from the LD2450 in ESPHome (thread title and snippet only) — [HA forum](https://community.home-assistant.io/t/esphome-ld2450-coherent-timestamped-frames-for-trajectory-tracking/1021939)
- The bare LD2450 module costs about $6–10 street (search snippet from a comparison page) — [Apollo comparisons wiki](https://wiki.apolloautomation.com/products/general/comparisons)

**Other Hi-Link modules**
- **LD2410:** reports `moving_distance` and `still_distance` in cm, plus move and still energy per gate (g0–g8, 0.75 m per gate). No angle or x/y — [ESPHome LD2410](https://esphome.io/components/sensor/ld2410/); [HA forum LD2410 tips](https://community.home-assistant.io/t/ld2410-esphome-tips/477058)
- **LD2461:** a third-party page says it tracks up to 5 moving or stationary targets with x/y over UART at 256000 baud. A retailer lists range ≤ 6 m and 5 V supply. Hi-Link's own "HLK-LD2461 2T4R … specification V1.1" (November 2024) exists but was not read — [espboards.dev LD2461](https://www.espboards.dev/sensors/ld2461/); [ElectroPeak](https://electropeak.com/hi-link-ld2461-human-presence-radar-sensor-motion-module); [Hi-Link Drive listing](https://drive.google.com/drive/folders/14_KgZpL4Th2LTRuq_W0X_ePjHu_Z6lcS)
- **LD2460:** a sibling 2T4R multi-target trajectory module with side-mounted and top-mounted coordinate systems and an angle range of ±60° — [HLK-LD2460 manual V1.1](https://revspace.nl/images/9/9d/HLK-LD2460_2T4R_Multi_Target_Trajectory_Tracking_Module_Manual_V1.1.pdf)

**Seeed 60 GHz kits**
- The MR60BHA2 (breathing and heartbeat) and MR60FDA2 (fall detection) kits are each a 60 GHz radar on a XIAO ESP32C6. Each costs $24.90, detects presence out to 6 m and ships with ESPHome firmware. The radar firmware itself is locked and can only be updated over USB with Seeed's tool — [Hackster](https://www.hackster.io/news/seeed-adds-home-assistant-ready-breathing-fall-detection-sensors-to-its-mmwave-range-c97eeb97b8d9); [Seeed wiki MR60FDA2](https://wiki.seeedstudio.com/getting_started_with_mr60fda2_mmwave_kit/)
- ESPHome support: MR60BHA2 exposes presence, breath rate, heart rate, distance and target count. MR60FDA2 exposes presence and falling, with install-height and sensitivity settings and UART at 115200 baud — [ESPHome MR60BHA2](https://esphome.io/components/seeed_mr60bha2.html); [ESPHome MR60FDA2](https://esphome.io/components/seeed_mr60fda2/)

**Ready-made LD2450 devices**
- **Everything Presence Lite:** HLK-LD2450 (24 GHz, 1T2R, 5–6 m, 3 targets with x/y, speed and angle) on an ESP32-WROOM-32E with Wi-Fi, ESPHome Bluetooth proxy and a BH1750 lux sensor. USB-C, 66 × 50 × 50 mm. $39 preorder at Seeed, shipping from May 2025 — [CNX Software, 2025-05-08](https://www.cnx-software.com/2025/05/08/everything-presence-lite-esp32-based-mmwave-presence-sensor-tracks-up-to-three-targets-simultaneously/)
- **Everything Presence Pro:**
  - Radars: LD2450 for tracking (6 m, 3 targets) plus a DFRobot SEN0609 for static presence up to 25 m — [ESPHome devices: EP Pro](https://devices.esphome.io/devices/everything-presence-pro/)
  - Power: 802.3af PoE with Ethernet, or USB-C on Wi-Fi. No PoE injector or switch in the box — [EP Pro docs](https://docs.everythingsmart.io/s/products/doc/everything-presence-pro-nh3fIXmow9); [Home Assistant blog, 2026-10-27](https://www.home-assistant.io/blog/2026/10/27/everything-smart-home-joins-works-with-home-assistant/)
  - Price and firmware: £67, on back order. Firmware v1.2.1 — [Everything Smart shop](https://shop.everythingsmart.io/products/everything-presence-pro); [EP Pro releases](https://github.com/EverythingSmartHome/everything-presence-pro/releases)
  - A third-party "EPP Grid" HA integration maps LD2450 coordinates onto a perspective-corrected room grid — [EPP Grid docs](https://clintongormley.github.io/everything-presence-pro-grid/user-guide/introduction/)
- **Apollo MTR-1:** LD2450 plus LTR-390UV light/UV, DPS310 temperature/pressure, optional SCD-40 CO2 and an RGB LED. $39.99 at Apollo (£37.90 ex-VAT at The Pi Hut, €47.99 at Domadoo) — [Apollo store](https://apolloautomation.com/6ofyiv); [ESPHome devices: MTR-1](https://devices.esphome.io/devices/apollo-automation-mtr-1/); [The Pi Hut](https://thepihut.com/products/mtr-1-multi-target-radar-multisensor-for-home-assistant)
- **Apollo R PRO-1:** a PoE variant with LD2450 and an optional LD2412 (listing title only) — [Apollo R PRO-1](https://apolloautomation.com/60XAFs)
- **Sensy-One:** the S1 Pro uses the LD2450 (3 targets) and adds air-quality sensing. The E1 Pro is a PoE model whose radar was not confirmed — [ESPHome devices: Sensy-One S1 Pro](https://devices.esphome.io/devices/sensy-one-s1-pro/); [ESPHome devices: Sensy-One E1 Pro](https://devices.esphome.io/devices/sensy-one-e1-pro/)
- **Screek Human Sensor 2A:** LD2450 on an ESP32-C3, about $29.99 on Screek's eBay store. It runs custom Screek firmware whose source is not public, though stock ESPHome `ld2450` can drive the same hardware — [Screek eBay store](https://www.ebay.com/str/screekworkshop); [HA forum](https://community.home-assistant.io/t/esphome-ld2450-coherent-timestamped-frames-for-trajectory-tracking/1021939)

**Ways to read the data on a Mac**
- **ESPHome web server SSE:** streams server-sent events at `/events` with event types `ping`, `state` and `log`. State payloads are JSON with mandatory `id` and `state` fields, the same JSON as the REST GET calls. Ping is sent on connect, with the full config, and every 10 s. Any standard EventSource client works — [ESPHome Web Server API](https://esphome.io/web-api); [esphome-webserver repo](https://github.com/esphome/esphome-webserver)
- **ESPHome native API from Node:**
  - `esphome-client`: zero dependencies, Node 20+, supports encryption and entity discovery — [esphome-client README](https://cdn.jsdelivr.net/npm/esphome-client@1.3.1/README.md)
  - `@webarray/esphome-native-api`: TypeScript, Node 18+, encryption and auto-reconnect — [@webarray/esphome-native-api](https://app.unpkg.com/@webarray/esphome-native-api@1.0.4/files/README.md)
  - `@2colors/esphome-native-api`: a rewrite of the original esphome-native-api library — [@2colors/esphome-native-api](https://www.npmjs.com/package/%402colors%2Fesphome-native-api)
- **Web Serial API (Chrome 89+):** `navigator.serial.requestPort()` must be called from a user gesture and can filter by USB vendor and product ID. `port.open({ baudRate })` sets the rate in bits per second, which must match real UART hardware. Data arrives through Streams-API `readable`/`writable` — [Chrome Developers: Web Serial](https://developer.chrome.com/docs/capabilities/serial)

### Inferences
- For "where is the viewer, left/right and how far", one LD2450 already gives what the characters need: per-person angle and distance at up to 10 Hz, 3 people, ±60°. That covers the Looking Glass Go's ~58° view cone with margin.
- Recommended data path with no HA and no extra server: an ESPHome LD2450 device (EP Lite, MTR-1, Sensy-One, or a DIY ESP32 + LD2450) with `web_server:` enabled. The three.js page opens `new EventSource('http://<device>/events')` and filters for target x/y/angle ids. If the browser blocks cross-origin SSE, a 20-line Node relay (EventSource or native-API client → local WebSocket) fixes it. Set the x/y/xy throttle to about 100–200 ms in YAML.
- Lowest-cost route: a bare LD2450 (about $6–10) plus a USB-UART adapter plugged into the Mac, read with Web Serial at 256000 baud. This means parsing Hi-Link's binary frames in JS, and the Chrome permission prompt needs a click once per session (or a remembered port).
- The MR60BHA2/FDA2 add vitals or falls, not position. They are irrelevant for gaze aiming but could feed "calm, breathing" idle behaviour indoors.
- 24 GHz versus 60 GHz: the LD2450's 24 GHz wavelength is longer. For a through-window or outdoor role, see section 9.

### Gaps
- No independent, measured LD2450 x/y accuracy (for example cm error at 2 m) was found; the 0.15 m and 2–20° figures are reseller claims.
- Whether ESPHome's web server sends permissive CORS headers for `/events` was not verified.
- I did not read the official LD2461 datasheet, and did not verify any 2025–2026 Hi-Link module newer than the LD2461.
- No current US price was found for the Everything Presence Pro or Sensy-One devices.

## 4. Are depth cameras, iPhone LiDAR or Leap Motion worth it here?

### Takeaway
A **Luxonis OAK-D** (on-device person detection with XYZ in metres; DepthAI v3 supports macOS) is the only depth camera that fits a small Mac project well. Its price has jumped, though: the OAK-D Lite went from $169 to $269 in July 2026 and the OAK-D Pro is about $399–429. **RealSense** (spun out of Intel in July 2025) and **Orbbec** (SDK v2 lists Apple Silicon for some models) are viable but heavier. An **iPhone/iPad Pro LiDAR** via Record3D is a cheap way to experiment if a Pro device is spare. The **Leap Motion Controller 2** works on Apple Silicon and Looking Glass has history with it, but Ultraleap was sold for parts in 2025 and stock is scarce, so it is a supply risk. For this project none of these is worth it before a radar.

### Cited Findings
**Luxonis OAK-D**
- Luxonis fuses on-device neural detections with the stereo depth map to output XYZ coordinates of detected objects ("Spatial AI") — [Luxonis Spatial AI docs](https://docs.luxonis.com/software/perception/spatial-ai)
- DepthAI v3 supports OAK and OAK4 cameras and has an official "Linux / macOS" install path. No explicit Apple Silicon confirmation for OAK-D on v3 was found. A Roboflow doc reports about 15 ms per inference (about 66 FPS) with an M1 MacBook Air host — [DepthAI v3 docs](https://docs.luxonis.com/software-v3/depthai/); [Roboflow Luxonis OAK](https://docs.roboflow.com/deploy/sdks/luxonis-oak)
- Price: the OAK-D Lite rose from $169 to $269 effective 9 July 2026. The OAK-D Pro is listed at $429 on the product page, while the pricing-change table shows $399 and $349 with unclear headers — [Luxonis pricing change](https://shop.luxonis.com/pages/pricing-change-oak-lite-oak-1); [Luxonis OAK-D Pro](https://shop.luxonis.com/products/oak-d-pro)

**RealSense and Orbbec**
- RealSense, Inc. completed its spin-out from Intel on 11 July 2025, raising $50 M from Intel Capital and MediaTek. Staff said it would be "business as usual" for the SDK, but no roadmap commitment was found — [Intel Capital](https://www.intelcapital.com/realsense-completes-spin-out-from-intel-raises-50-million-to-accelerate-ai-powered-vision-for-robotics-and-biometrics/); [TechCrunch](https://techcrunch.com/2025/07/11/realsense-spins-out-of-intel-to-scale-its-stereoscopic-imaging-technology); [RealSense support community](https://support.realsenseai.com/hc/en-us/community/posts/39737455977875/comments/39739467974291)
- Orbbec SDK v2 / pyorbbecsdk lists macOS 13.2+ on Apple Silicon. Gemini 2/2L/2XL, Astra 2, Femto Mega and Gemini 330 series are listed for macOS. Femto Bolt is marked as not supported on macOS — [pyorbbecsdk supported platforms](https://orbbec.github.io/pyorbbecsdk/source/1_overview/Support_platform.html); [OrbbecSDK_v2 releases](https://github.com/orbbec/OrbbecSDK_v2/releases)

**iPhone or iPad LiDAR**
- The Record3D app plus the `record3d` Python library streams RGBD from iPhone/iPad TrueDepth or LiDAR over USB. It needs iTunes on macOS (or libusbmuxd on Linux) and iPhone 12 Pro or later or iPad Pro 2020 or later. Wi-Fi streaming is a paid add-on using WebRTC, LAN-only and lossy, and is not covered by the Python library — [record3d GitHub](https://www.github.com/marek-simonik/record3d); [PyPI record3d](https://pypi.org/project/record3d/); [App Store](https://apps.apple.com/us/app/id1477716895)

**Ultraleap Leap Motion Controller 2**
- Requires macOS 11+, Apple Silicon and USB 2.0/3.0. The latest Mac tracking release found is Hyperion v6.0.0 (April 2024). Ultraleap's tracking service runs the camera and sends hand data to applications — [Ultraleap LMC2 downloads](https://www.ultraleap.com/downloads/leap-motion-controller-2); [LMC2 datasheet](https://www.ultraleap.com/datasheets/leap-motion-controller-2-datasheet_issue13.pdf); [Hyperion overview](https://docs.ultraleap.com/hand-tracking/Hyperion/index.html)
- Launched in May 2023 at $139. Ultraleap's product page now lists it "from $219" (search summary). Several retailers show it sold out or out of stock with no restock date — [PR Newswire launch](https://prnewswire.com/news-releases/ultraleap-launches-second-generation-of-iconic-hand-tracking-camera--leap-motion-controller-2-301838782.html); [Ultraleap product page](https://www.ultraleap.com/product/leap-2/); [The Pi Hut](https://thepihut.com/products/leap-motion-controller-2); [Core Electronics](https://core-electronics.com.au/leap-motion-controller-2-the-leap2.html)
- In March 2025 Ultraleap was reportedly "sold for parts": the hand-tracking business went to ROLI, IP to SIM IP, and more than half of staff were laid off. A Business Cloud item names administrators appointed to Ultraleap Ltd on "19th October 2026"; this date is unverified and possibly a typo — [Sifted](https://sifted.eu/articles/tencent-ultraleap-sold-for-parts-news); [Business Cloud](https://businesscloud.co.uk/?p=271077)
- Looking Glass documentation still lists a Leap Motion package integration for Unity and warns its quickstart may be out of date. Legacy Looking Glass displays shipped with Leap Motion and the V5 (Gemini) SDK — [Looking Glass: Package Integrations](https://lfdocs.lookingglassfactory.com/software/index/package-integrations); [Looking Glass: Ultraleap on Looking Glass](https://lfdocs.lookingglassfactory.com/software/index/leap)

### Inferences
- A depth camera adds metric distance per person and robustness in clutter, but needs a separate USB device, a Python host process and a relay to the browser. For gaze aiming at 0.5–4 m, an LD2450 plus the existing RGB camera gets most of the value at a tenth of the cost.
- The OAK-D's real advantage would be per-person XYZ fused with RGB in one device, which simplifies matching "radar target" to "camera face". Its weakness is a field of view and placement tied to one spot, much like the G100.
- Leap Motion only makes sense for an intentional "reach toward the frame" interaction within about 10–60 cm. Given the company situation and stock, treat it as optional and use MediaPipe Hands on a close camera as the low-risk substitute.
- iPhone LiDAR via Record3D is a zero-hardware-cost experiment if a Pro iPhone or iPad is spare, but USB tethering and an app in the foreground make it impractical as a permanent sensor.

### Gaps
- librealsense's current macOS / Apple Silicon support status in 2026 was not confirmed.
- How a web page reads Leap data with current (Gemini/Hyperion) software was not verified. Older LeapJS WebSocket support may no longer ship, and a community WebSocket bridge would be needed.
- No measured OAK-D person-XYZ accuracy at living-room distances was gathered.

## 5. How good are camera-only spatial estimates as a baseline?

### Takeaway
From the existing RGB camera, **horizontal angle** to a face is easy and accurate given the camera's field of view. **Metric distance** from iris size is about 4–10 % relative error in Google's phone tests, and worse on an uncalibrated wide-angle camera. Browser monocular depth (Depth Anything V2 Small via transformers.js/WebGPU) gives relative, not metric, depth. That is enough to aim the characters' gaze, because the Looking Glass Go's view cone is about 58° and gaze only needs a few degrees of precision. It fails in the dark, with backs turned, or when the camera is off, which is where radar adds value.

### Cited Findings
- MediaPipe Iris estimates metric subject distance from iris size and focal length with relative error below 10 %: a mean of 4.3 % (SD 2.4 %) against iPhone 11 depth ground truth across more than 200 participants, with no depth sensor — [Google Research: MediaPipe Iris](https://research.google/blog/mediapipe-iris-real-time-iris-tracking-depth-estimation/)
- WebEyeTrack (2025) uses a constant iris diameter to estimate metric face width and starts from an assumed 60 cm depth for browser eye tracking — [WebEyeTrack arXiv 2508.19544](https://arxiv.org/pdf/2508.19544)
- Depth Anything V2 Small (24.8 M parameters, Apache-2.0) runs in the browser via Transformers.js. A Hugging Face Space demonstrates real-time webcam depth on WebGPU, an ONNX build is published, and frame rate depends on GPU and resolution — [HF Space: WebGPU real-time depth](https://huggingface.co/spaces/Xenova/webgpu-realtime-depth-estimation); [onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small); [Depth-Anything-V2 GitHub](https://github.com/DepthAnything/Depth-Anything-V2)
- The G100 has a 140° diagonal field of view at 2304 × 1296 — [Aqara Camera G100 specs](https://www.aqara.com/us/product/camera-g100/)

### Inferences
- **Horizontal angle:** θ ≈ atan((x_face − cx) / f_px). With f_px derived from the camera's horizontal field of view and corrected for fisheye distortion, error should be a degree or two near the centre. That is good enough to aim the characters' eyes and heads within the display's ~58° cone, provided the camera sits right next to the display so camera angle ≈ display angle.
- **Distance:** iris size works at up to about 1.5–2 m, where enough iris pixels exist. With a 140° lens the iris is tiny at room distance, so use face width or shoulder width from pose landmarks as a coarse proxy (±20–30 % is plausible but unmeasured). Proximity zones (far / approaching / close / very close) are achievable from camera alone.
- Depth Anything gives relative depth. It is useful for occlusion ordering and "who is closer", but needs a known reference to become metric, and is unnecessary if radar is present.
- Fusion: the radar supplies metric distance and angle in all lighting. The camera supplies face direction (looking at the frame or not), gesture and identity cues. Matching is done by angle: the radar target angle ≈ the face's horizontal angle.

### Gaps
- No independent webcam (non-phone) benchmark of iris-based distance error was found.
- No measured browser frame rates for Depth Anything V2 Small on Apple Silicon Chrome were found.

## 6. How can a program know which household member is present without face recognition?

### Takeaway
Bluetooth room presence works with phones and watches. **Bermuda** (HA integration, needs ESPHome BLE proxies and IRK setup for Apple devices) and **ESPresense** (ESP32 nodes publishing to MQTT; no HA strictly required) both give room-level "Alice's iPhone is in the living room" with lag. Neither gives position. **Apple Home** "People Arrive/Leave" triggers say who arrived home, not where in the room, and getting them to a Mac means the flaky webhook route. **UWB** with iPhones needs a custom iOS app and Qorvo dev kit, which is too much effort here. A practical identity signal is "radar sees a person" combined with "phone X's BLE is strongest at the frame's proxy".

### Cited Findings
- **Bermuda (HA integration):**
  - Creates device_tracker and Area (room) entities plus distance for BLE devices, using ESPHome Bluetooth proxies assigned to HA areas. It is installed via HACS — [Bermuda GitHub](https://github.com/agittins/bermuda)
  - iPhone, iPad and Apple Watch need the core Private BLE Device integration and the device's IRK because Apple rotates MAC addresses — [Bermuda wiki](https://github.com/agittins/bermuda/wiki)
  - True trilateration is a stated future goal, not a current feature — [Bermuda GitHub](https://github.com/agittins/bermuda)
  - Users report lag and "sticky" wrong-room readings — [HA forum Bermuda thread](https://community.home-assistant.io/t/bermuda-bluetooth-ble-room-presence-and-tracking-custom-integration/625780)
- **ESPresense:**
  - ESP32 nodes (boards cost about $3) publish over MQTT for HA's `mqtt_room`. They fingerprint MAC-randomising Apple devices — [ESPresense](https://espresense.com/); [HA mqtt_room](https://www.home-assistant.io/integrations/mqtt_room/)
  - User reports are mixed: some track iPhone and Watch, others struggle with more than one device or find it "not as responsive" — [HA forum ESPresense + Apple Watch](https://community.home-assistant.io/t/cant-get-espresence-working-esp32-w-applewatch/760336)
- An ESPHome-based Apple Watch detector publishes RSSI over MQTT and the HA native API — [ESPHome Apple Watch detection](https://www.Github.com/dalehumby/ESPHome-Apple-Watch-detection)
- The Everything Presence Lite doubles as an ESPHome Bluetooth proxy — [CNX Software](https://www.cnx-software.com/2025/05/08/everything-presence-lite-esp32-based-mmwave-presence-sensor-tracks-up-to-three-targets-simultaneously/)
- **Apple Home:**
  - Supports People Arrive / People Leave automations. These need Location Services and Share My Location on the primary iPhone, and automations cannot use a Mac's location — [Apple: scenes and automations](https://support.apple.com/en-in/HT208940)
  - Triggers include "The First Person Arrives" and "Anyone Arrives". Automations using a non-home location cannot be converted to a shortcut — [Apple Shortcuts guide](https://support.apple.com/en-us/guide/shortcuts/apdb450f6291/ios)
- **UWB:**
  - Qorvo UWB parts are interoperable with Apple's U1 chip via Nearby Interaction — [Qorvo](https://www.qorvo.com/about/news-events/news-releases/2021/qorvo-solutions-interoperable-with-apple-u1-chip-for-new-ultra-wideband-enabled-experiences)
  - Getting distance needs an iOS app and an accessory such as the DWM3001CDK. Direction support varies by iPhone model, and newer models need an AR session. ESP32 libraries are thin — [Qorvo forum](https://forum.qorvo.com/t/inquiry-regarding-dwm3001cdk-connectivity-with-iphone/25874); [Apple Developer Forums](https://developer.apple.com/forums/thread/765185)

### Inferences
- **Easiest no-HA identity:** run ESPresense on one ESP32 placed at the frame, or use the Everything Presence Lite as the BLE listener via ESPHome. Subscribe to its MQTT topics from the Mac, using Mosquitto with a WebSocket listener so the page can subscribe directly. Thresholding RSSI ("phone within ~2 m of the frame") is more reliable than room assignment.
- Apple Home arrival events suit "Welcome home, X" moments at the front-door placement. Pushing them to the Mac relies on the hub-run "Get Contents of URL" shortcut (see section 2), so treat them as best-effort.
- Visitors carry no known BLE identity, so in the window placement identity reduces to "household member vs. stranger". That is a useful binary for character behaviour.

### Gaps
- I found no source on reading Apple's own per-person home presence directly from a Mac program. The HomeKit framework route on macOS was not researched.
- No measured accuracy for ESPresense or Bermuda at "within 1–2 m of an object" granularity.

## 7. Which other cheap ambient signals add "awareness", and how easy are they to read locally?

### Takeaway
The cheapest high-value addition is **in-browser sound-event classification**: MediaPipe Audio Classifier with YAMNet (AudioSet classes) runs on the Mac's mic in the same page, with no hardware and no server. It covers doorbell, knock, dog, laughter and clapping. Lux, temperature and humidity come free with many sensors (FP300, FP400 lux, MTR-1, EP Lite) over ESPHome or Matter. Door contact sensors are cheap Matter/HomeKit devices but reach a Mac by the same paths as occupancy (section 2).

### Cited Findings
- **MediaPipe Audio Classifier for web:** ships in the `@mediapipe/tasks-audio` npm package and uses the YAMNet model trained on AudioSet (input 1 × 15600 samples). It has an audio-stream mode for live microphone PCM via Web Audio. Each classification blocks the main thread, so run it in a worker — [MediaPipe Audio Classifier web guide](https://ai.google.dev/edge/mediapipe/solutions/audio/audio_classifier/web_js)
- **Ambient sensors bundled with presence devices:**
  - FP300: light, temperature and humidity — [MacRumors FP300](https://www.macrumors.com/2025/11/12/aqara-fp-300-presence-sensor/)
  - FP400: lux, exposed over Matter — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/)
  - Apollo MTR-1: light/UV, pressure/temperature, optional CO2 — [ESPHome devices: MTR-1](https://devices.esphome.io/devices/apollo-automation-mtr-1/)
  - EP Lite: BH1750 lux — [CNX Software](https://www.cnx-software.com/2025/05/08/everything-presence-lite-esp32-based-mmwave-presence-sensor-tracks-up-to-three-targets-simultaneously/)
- Aqara's Doorbell Camera Hub G410 is also on the FP400 supported-hub list — [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)

### Inferences
- **Sound:** "knock / doorbell / dog / laughter / clap / speech" class scores at about 1 Hz are enough to drive "the characters turn toward the door" or "they laugh along". This is free, runs locally, and needs no Aqara or HA plumbing. Microphone permission in Chrome is a one-time grant per origin, so serving from localhost keeps it simple.
- **Lux:** lets the scene dim at night and lets the system know when the RGB camera is unreliable, so it can switch to radar-only mode.
- **Door contact or vibration sensors:** if already in Apple Home, they reach the page by the same matter.js or webhook routes. If on ESPHome or Zigbee2MQTT, by SSE or MQTT. Not worth buying solely for this project unless the front-door placement is chosen.

### Gaps
- I did not research specific Aqara door/vibration sensor models or their Matter exposure in this session.
- I found no measured YAMNet accuracy for doorbell or knock classes in home conditions.

## 8. What does spatial data actually buy on a light-field display, and what is the minimum data for each behaviour?

### Takeaway
Most behaviours need only **per-person horizontal angle, coarse distance and a count**, which an LD2450 provides at up to 10 Hz without a camera. Zones (sofa vs. walkway) are a few rectangles or polygons in the same radar coordinates. Identity and "is looking at me" still need the camera. A radar-only mode gives a privacy-preserving, works-in-the-dark baseline.

### Cited Findings
- The LD2450 provides per-target angle, distance, x/y, speed and approach/away direction. It also gives counts and on-device polygon zones at 10 Hz — [ESPHome LD2450](https://esphome.io/components/sensor/ld2450/)
- The FP400 offers posture (sitting, standing, lying) and headcount, but only inside the Aqara app — [MatterDevices.io](https://matterdevices.io/news/aqaras-fp400-presence-sensor-brings-multi-person-tracking-over-matter/); [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/)
- The FP2/FP400 expose per-zone occupancy booleans to Apple Home, HA and Matter — [privatehomelab](https://privatehomelab.com/aqara-fp2-home-assistant-local/); [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/)

### Inferences
Minimum data per behaviour:
- **Aim eyes and head at a viewer:**
  - Data needed: horizontal angle per person at 5–10 Hz, smoothed. Vertical angle is optional (a camera face y can supply eye height).
  - Accuracy needed: within about 3–5° is indistinguishable inside a 58° cone.
  - Sources: radar angle or camera face x.
- **Approach / lean in / retreat / hide:**
  - Data needed: distance per person with 0.25–0.5 m resolution plus approach/away direction.
  - Sources: radar `distance` and `direction`, or camera face size, coarse.
- **Count people / pick whom to address:**
  - Data needed: a target count (LD2450 up to 3; FP400 up to 10 but app-only) plus a selection rule (nearest, newest, most centred).
- **Zone behaviour** (sofa vs. walking past vs. at the frame):
  - Data needed: per-person x/y against 2–4 polygons, plus speed so a stationary person on the sofa reads differently from a passer-by.
  - Sources: radar polygons, or FP2/FP400 zone booleans if Aqara hardware is used.
- **Dark / camera-off / privacy mode:**
  - Data needed: radar only (angle, distance, count, speed) — no images, no identity.
  - Sources: an LD2450 or Aqara occupancy alone.
- **Who:** BLE phone proximity (section 6) or camera, not radar.
- **Attention ("is this person looking at the frame?"):** camera only (face orientation); radar cannot provide it.

Light-field specifics:
- Because each viewer sees a different view, gaze can in principle be rendered correctly per viewer angle. With multiple viewers, the radar angle list tells you which angular slices of the ~58° cone are occupied.
- People outside the cone cannot see the 3D effect properly. The characters could "beckon" someone detected at, say, 45° off-axis to step into the sweet spot. This needs the radar's ±60° coverage, which is wider than the display cone.

### Gaps
- No published work found on per-viewer gaze rendering for Looking Glass Go specifically. This is design inference.

## 9. Will mmWave radar sense a visitor through window glass, and how bad are outdoor false triggers?

### Takeaway
Plain glass passes mmWave with loss and some spurious near-field reflections. **Low-E (metal-oxide coated) glass is likely to block or heavily attenuate 24–60 GHz**. I found no measured 60 GHz loss figures for residential low-E double glazing, so this must be tested with the actual window. Outdoors, wind-blown plants, rain (worse at 24 GHz) and passing cars cause false targets. Range and zone masking plus Doppler and speed filtering mitigate them. The LD2450 is described as indoor-oriented, and no weather-rated LD2450 product was found. In the window placement, the outward-facing RGB camera (G100 is IP65) may be the more reliable approach detector, with radar reserved for the indoor side.

### Cited Findings
**Through glass**
- A TI forum user testing an IWR1443 behind about 10 mm of glass reports the radar "can see" targets much worse and sees fake objects up to 10 cm away. A TI engineer states there is no test data quantifying loss through glass — [TI E2E thread](https://e2e.ti.com/support/sensor/mmwave_sensors/f/1023/t/718356); [TI E2E: RF loss through car glass](https://e2e.ti.com/support/sensors-group/sensors/f/sensors-forum/657551/awr1642-rf-loss-through-glass-car-windows)
- A non-authoritative blog claims low-E coatings cause near-total reflection at 77–81 GHz (over 40 dB) and 15–25 dB for clear glass. It gives no measurements, so treat as unverified — [ADAS RF through glass blog](https://james-finn-7664.squarespace.com/automobile-guidance-system-radio-frequencies-adas)

**Outdoors**
- ESPHome describes the LD2450 as "primarily intended for use indoors" — [ESPHome LD2450](https://esphome.io/components/sensor/ld2450/)
- **Plants and wind:** a DFRobot forum user reports a 24 GHz SEN0395 triggering on grass and branches moving in wind outdoors with no person present — [DFRobot forum](https://dfrobot.com/forum/topic/335517)
- **Rain:** Rutronik tested 24 GHz and 60 GHz radars under a canopy in rain. 24 GHz was more sensitive to rain, which shows up as intense noise, and both still detected a walking person — [Rutronik: Radar vs. Rain](https://www.rutronik.com/article/radar-vs-rain-testing-24ghz-and-60ghz-sensors-for-reliable-outdoor-presence-detection)
- **Mitigation:** TI recommends range filtering and Doppler-signature classification to reject trees, bushes, fans and small animals. It also notes that performance can degrade outdoors at high temperatures — [TI SWRA818](https://ti.com/lit/SWRA818)
- **Sensitivity trade-off:** higher sensitivity increases false positives from reflections off unintended surfaces — [Inovelli help article](https://help.inovelli.com/en/articles/13147206-inovelli-mmwave-presence-sensing-dimmer-understanding-the-tradeoff-between-mmwave-sensitivity-and-reflection)
- **Weather ratings:** the FP400 is IPX5 and rated −10 to 50 °C, but is not marketed for outdoor use in any source found — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/)

### Inferences
- **Window placement recipe:**
  1. Before buying anything for this role, test an LD2450 dev device taped behind the actual window, looking at a person walking up at 1–5 m, in both directions.
  2. If the glass is low-E (often visible as a faint tint, or confirmed with a lighter-flame reflection test), expect failure. Use the outward-facing camera for approach, or mount a radar outside under cover in an enclosure (24 GHz and 60 GHz pass thin plastic, but not metal or metallised paint).
  3. Use LD2450 polygon zones to exclude the street, plants and the near-glass band of about 0–30 cm where reflections create ghosts. Require a minimum speed or persistence before a "visitor" event.
- Cars: a moving car at 6+ m is beyond LD2450 range (6 m) but could appear as a fast target. A speed cap (for example ignore targets above about 2 m/s) and a y-range limit should reject most cars.

### Gaps
- No measured 24 GHz or 60 GHz attenuation for residential low-E double glazing was found. This is the biggest unknown for the window placement.
- No IP-rated, ESPHome-ready LD2450 product for outdoor use was identified.

## 10. Recommendation: ranked add-ons, minimum setup, step-up option, and how each plugs into a browser page

### Takeaway
1. **LD2450-based ESPHome sensor** (Everything Presence Lite $39 / Apollo MTR-1 $39.99 / Screek 2A about $30, or a bare LD2450 at about $6–10 plus ESP32 or USB-UART), read via ESPHome SSE or Web Serial. Best value: real per-person angle and distance in the dark, no Aqara hub, no HA.
2. **In-browser sound classification** (free, MediaPipe YAMNet).
3. **BLE phone proximity for "who"** (ESPresense on a $3–10 ESP32 via MQTT, or Bermuda if HA is adopted).
4. **Aqara FP400** ($79.99) only if Apple Home automations matter too. For this project it yields only occupancy and lux (plus zones only with a $40+ supported Aqara hub) and no coordinates or count, so it ranks below a $40 LD2450 for "spatial presence".
5. **OAK-D Lite** ($269) as the step-up for fused metric XYZ plus person detection.
6. **Skip** Leap Motion (supply and company risk), RealSense/Orbbec (overkill) and UWB (custom iOS app needed).

### Cited Findings
- LD2450 device prices: EP Lite $39 — [CNX Software](https://www.cnx-software.com/2025/05/08/everything-presence-lite-esp32-based-mmwave-presence-sensor-tracks-up-to-three-targets-simultaneously/); Apollo MTR-1 $39.99 — [Apollo](https://apolloautomation.com/6ofyiv); Screek 2A $29.99 — [Screek eBay](https://www.ebay.com/str/screekworkshop); bare LD2450 about $6–10 (search snippet) — [Apollo comparisons](https://wiki.apolloautomation.com/products/general/comparisons)
- LD2450 data and timing in ESPHome (3 targets, x/y/angle/distance/speed, about 10 Hz frames, 1 Hz default throttle) — [ESPHome LD2450](https://esphome.io/components/sensor/ld2450/)
- Ways into the page:
  - ESPHome SSE `/events` — [ESPHome Web Server API](https://esphome.io/web-api)
  - ESPHome native API from Node — [esphome-client](https://cdn.jsdelivr.net/npm/esphome-client@1.3.1/README.md)
  - Web Serial — [Chrome Developers](https://developer.chrome.com/docs/capabilities/serial)
  - matter.js subscribe — [matter.js shell](https://raw.githubusercontent.com/matter-js/matter.js/HEAD/packages/nodejs-shell/README.md)
- FP400's limited third-party exposure and hub list — [Mighty Gadget](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/); [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)
- OAK-D Lite $269 from July 2026 — [Luxonis pricing change](https://shop.luxonis.com/pages/pricing-change-oak-lite-oak-1)
- MediaPipe web audio classifier — [MediaPipe guide](https://ai.google.dev/edge/mediapipe/solutions/audio/audio_classifier/web_js)
- ESPresense over MQTT — [ESPresense](https://espresense.com/)
- Ultraleap's 2025 sale and stock-outs — [Sifted](https://sifted.eu/articles/tencent-ultraleap-sold-for-parts-news); [The Pi Hut](https://thepihut.com/products/leap-motion-controller-2)

### Inferences
**Minimum useful setup (about $40, no HA, no Aqara hub)**
- One Everything Presence Lite or Apollo MTR-1, mounted just below or above the display and aligned with it. Flash or keep ESPHome with `web_server:` enabled and the x/y/xy/angle/distance throttles reduced to 100–200 ms.
- The three.js page, served from localhost on the Mac, subscribes with `EventSource('http://<sensor-ip>/events')`. If CORS blocks it, run a tiny Node relay that consumes the SSE (or uses `esphome-client`) and serves a `ws://localhost` WebSocket.
- Character logic:
  - nearest target's angle → head and eye yaw
  - distance → approach, lean or hide states
  - target_count → address one person or the group
  - polygon zones → sofa vs. passing by
  - speed → walking past vs. stopping
- Fuse with the camera pipeline by angle-matching radar targets to MediaPipe faces. The camera adds attention and gestures; the radar keeps the system working in the dark or in privacy mode.
- Add the MediaPipe audio classifier in a worker in the same page.

**Cheapest DIY alternative (about $15)**
- Bare LD2450 plus a CP2102/CH340-style USB-UART adapter into the Mac. Read it with Web Serial at 256000 baud and parse frames in JS. No Wi-Fi device, but it needs a click to grant the port and a cable run to the Mac.

**Step-up options**
- **(a) Better radar:** Everything Presence Pro (£67, PoE, adds 25 m static presence) or an LD2461 (5 targets), same software path.
- **(b) Depth and vision:** OAK-D Lite ($269) for on-device person detection with metric XYZ. Needs a Python DepthAI host process relaying JSON over WebSocket, so it is more complexity for modest gain over radar plus RGB.
- **(c) If adopting Home Assistant anyway (VM on the Mac via UTM or VMware Fusion):**
  - Use the HA WebSocket API as a single bus for everything: Aqara occupancy via Matter/HomeKit, ESPHome radar via the native API, Bermuda BLE identity, and door contacts.
  - The page subscribes to `state_changed` events.
  - Then FP400/FP2 zone booleans and Apple-ecosystem devices join cheaply, but HA adds latency and setup burden versus direct SSE.

**Where Aqara fits**
- If the owner wants the FP400 for whole-home automations, it is a fine Apple Home sensor. For the frame it contributes occupancy (someone is in the room, wake the scene) and lux via matter.js or HA, not gaze-quality position.
- If buying Aqara purely for the frame, a $40 LD2450 device is strictly more useful.
- A supported Aqara hub (M100/M3/G350/G410 etc.) is required to get FP400 zones; the G100 camera does not count.

**Window placement**
- Do the glass test first (section 9). If the window is low-E, put any radar on the inside facing the room and rely on the outward camera for visitors.

### Gaps
- No hands-on latency measurement of ESPHome SSE → browser was found. It is expected to be sub-200 ms on a LAN but is unverified.
- Mosquitto MQTT-over-WebSocket and the HA WebSocket API were not re-verified in this session. They are well-established, but no source was fetched here.
