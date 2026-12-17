import { describe, expect, it } from "vitest";
import {
  DEFAULT_NETWORK_CAMERA_URL,
  DEVICE_CAMERA_FOV_DEG,
  NETWORK_CAMERA_FOV_DEG,
  URL_PARAMS,
  applyUrlOverrides,
  defaultConfig,
  isWhepUrl,
} from "../src/config";
import { cameraFovDeg } from "../src/viewer/senses";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

describe("address options: camera and microphone sources", () => {
  it("defaults: this Mac for both, not started, the relay's endpoint, 70 and 120 degrees", () => {
    const { cfg, warnings } = parse("");
    expect(warnings).toEqual([]);
    expect(cfg.kiosk).toBe(false);
    expect(cfg.camera.source).toBe("device");
    expect(cfg.microphone.source).toBe("device");
    expect(cfg.camera.autoStart).toBe(false);
    expect(cfg.microphone.autoStart).toBe(false);
    expect(cfg.camera.networkUrl).toBe(DEFAULT_NETWORK_CAMERA_URL);
    expect(cfg.camera.networkUrl).toBe("/camera/whep");
    expect(cfg.camera.fovDeg).toBe(DEVICE_CAMERA_FOV_DEG);
    expect(cfg.camera.networkFovDeg).toBe(NETWORK_CAMERA_FOV_DEG);
    expect(cameraFovDeg(cfg.camera)).toBe(70);
  });

  it("cameraSource, micSource and cameraUrl", () => {
    const { cfg, warnings } = parse("?cameraSource=network&micSource=network&cameraUrl=http://127.0.0.1:28889/test/whep&camera=1&mic=1");
    expect(warnings).toEqual([]);
    expect(cfg.camera.source).toBe("network");
    expect(cfg.microphone.source).toBe("network");
    expect(cfg.camera.networkUrl).toBe("http://127.0.0.1:28889/test/whep");
    expect(cfg.camera.autoStart).toBe(true);
    expect(cfg.microphone.autoStart).toBe(true);
    expect(cameraFovDeg(cfg.camera)).toBe(120);
  });

  it("applies the built-in policy to both device inputs without changing their enable switches", () => {
    const { cfg, warnings } = parse("?kiosk=1&builtIn=1&cameraSource=device&micSource=device&mic=0");
    expect(warnings).toEqual([]);
    expect(cfg.camera).toMatchObject({ source: "device", builtIn: true, autoStart: true });
    expect(cfg.microphone).toMatchObject({ source: "device", builtIn: true, autoStart: false });
    expect(parse("?builtIn=0").cfg.camera.builtIn).toBe(false);
    expect(parse("?builtIn=yes").warnings).toEqual(["ignored builtIn=yes (use 0 or 1)"]);
  });

  it("refuses bad values with a warning and keeps the defaults", () => {
    const { cfg, warnings } = parse("?cameraSource=usb&micSource=&cameraUrl=javascript:alert(1)");
    expect(cfg.camera.source).toBe("device");
    expect(cfg.microphone.source).toBe("device");
    expect(cfg.camera.networkUrl).toBe("/camera/whep");
    expect(warnings).toHaveLength(3);
    expect(isWhepUrl("/camera/whep")).toBe(true);
    expect(isWhepUrl("https://relay.local:8889/cam/whep")).toBe(true);
    expect(isWhepUrl("//evil.example/whep")).toBe(false);
    expect(isWhepUrl("camera/whep")).toBe(false);
  });

  it("camFov is the field of view of the camera chosen in the address, in any order", () => {
    expect(parse("?camFov=78").cfg.camera.fovDeg).toBe(78);
    expect(parse("?camFov=78").cfg.camera.networkFovDeg).toBe(120);
    const net = parse("?camFov=110&cameraSource=network").cfg.camera;
    expect(net.networkFovDeg).toBe(110);
    expect(net.fovDeg).toBe(70);
    expect(cameraFovDeg(net)).toBe(110);
    expect(parse("?kiosk=1&camFov=118").cfg.camera.networkFovDeg).toBe(118);
    expect(parse("?camFov=500").cfg.camera.fovDeg).toBe(160);
    expect(parse("?camFov=wide").warnings).toEqual(["ignored camFov=wide (not a number)"]);
  });

  it("lists the new options for the panel's help", () => {
    for (const p of ["kiosk=0|1", "cameraSource=device|network", "micSource=device|network", "cameraUrl=<WHEP endpoint>", "camFov=<number>"]) expect(URL_PARAMS).toContain(p);
  });
});

describe("address options: camera model rates and where they run", () => {
  it("defaults: nothing set, so the perception library's own rates and delegate apply", () => {
    const { cfg } = parse("?kiosk=1");
    expect(cfg.camera.poseHz).toBeUndefined();
    expect(cfg.camera.gestureHz).toBeUndefined();
    expect(cfg.camera.faceHz).toBeUndefined();
    expect(cfg.camera.senseDelegate).toBeUndefined();
  });

  it("gestureHz and faceHz: 0 switches the model off, otherwise 1 to 30 (clamped like poseHz)", () => {
    const a = parse("?gestureHz=3&faceHz=0&poseHz=6");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.camera.gestureHz).toBe(3);
    expect(a.cfg.camera.faceHz).toBe(0);
    expect(a.cfg.camera.poseHz).toBe(6);
    const b = parse("?gestureHz=0&faceHz=2.5").cfg.camera;
    expect(b.gestureHz).toBe(0);
    expect(b.faceHz).toBe(2.5);
    expect(parse("?gestureHz=100").cfg.camera.gestureHz).toBe(30);
    expect(parse("?faceHz=0.2").cfg.camera.faceHz).toBe(1);
    expect(parse("?faceHz=-4").cfg.camera.faceHz).toBe(1);
    expect(parse("?poseHz=0").cfg.camera.poseHz).toBe(1); // pose cannot be switched off (nobody could be seen)
  });

  it("bad rates are ignored with a warning, the way other numbers are", () => {
    const { cfg, warnings } = parse("?gestureHz=fast&faceHz=");
    expect(cfg.camera.gestureHz).toBeUndefined();
    // An empty value would read as 0 (off), so it is refused rather than switching the model off.
    expect(cfg.camera.faceHz).toBeUndefined();
    expect(warnings).toEqual(["ignored gestureHz=fast (not a number)", "ignored faceHz= (no value; use 0 to switch the model off)"]);
  });

  it("senseDelegate: gpu or cpu (any case); anything else is ignored with a warning", () => {
    expect(parse("?senseDelegate=cpu").cfg.camera.senseDelegate).toBe("cpu");
    expect(parse("?senseDelegate=GPU").cfg.camera.senseDelegate).toBe("gpu");
    const { cfg, warnings } = parse("?senseDelegate=npu");
    expect(cfg.camera.senseDelegate).toBeUndefined();
    expect(warnings).toEqual(["ignored senseDelegate=npu (use gpu or cpu)"]);
  });

  it("all of them apply in kiosk mode, in any order (what the launcher's page settings add)", () => {
    const { cfg, warnings } = parse("?kiosk=1&poseHz=6&gestureHz=0&faceHz=3&senseDelegate=cpu");
    expect(warnings).toEqual([]);
    expect(cfg.kiosk).toBe(true);
    expect([cfg.camera.poseHz, cfg.camera.gestureHz, cfg.camera.faceHz, cfg.camera.senseDelegate]).toEqual([6, 0, 3, "cpu"]);
  });

  it("are listed for the panel's help", () => {
    for (const p of ["poseHz=<number>", "gestureHz=<number>", "faceHz=<number>", "senseDelegate=gpu|cpu"]) expect(URL_PARAMS).toContain(p);
  });
});

describe("address options: kiosk mode", () => {
  it("kiosk=1: no panel, lenticular, both sensors on from the network camera", () => {
    const { cfg, warnings } = parse("?kiosk=1");
    expect(warnings).toEqual([]);
    expect(cfg.kiosk).toBe(true);
    expect(cfg.debug.overlay).toBe(false);
    expect(cfg.lookingGlass.inline).toBe("lenticular");
    expect(cfg.lookingGlass.showLibraryPanel).toBe(false);
    expect(cfg.camera.autoStart).toBe(true);
    expect(cfg.camera.source).toBe("network");
    expect(cfg.microphone.autoStart).toBe(true);
    expect(cfg.microphone.source).toBe("network");
  });

  it("camera=0 and mic=0 switch either off, whatever their place in the address", () => {
    const a = parse("?camera=0&kiosk=1").cfg;
    expect(a.camera.autoStart).toBe(false);
    expect(a.microphone.autoStart).toBe(true);
    const b = parse("?kiosk=1&mic=0").cfg;
    expect(b.microphone.autoStart).toBe(false);
    expect(b.camera.autoStart).toBe(true);
  });

  it("sources and the endpoint can still be chosen", () => {
    const { cfg } = parse("?kiosk=1&cameraSource=device&cameraUrl=/other/whep");
    expect(cfg.camera.source).toBe("device");
    expect(cfg.microphone.source).toBe("network");
    expect(cfg.camera.networkUrl).toBe("/other/whep");
  });

  it("inline, debug, lgpanel and simulate are ignored (with a warning); other options still apply", () => {
    const { cfg, warnings } = parse("?inline=quilt&kiosk=1&debug=1&lgpanel=1&simulate=1&views=48&cat=entry-b");
    expect(cfg.lookingGlass.inline).toBe("lenticular");
    expect(cfg.debug.overlay).toBe(false);
    expect(cfg.lookingGlass.showLibraryPanel).toBe(false);
    expect(cfg.simulate).toBe(false);
    expect(cfg.lookingGlass.views).toBe("48");
    expect(cfg.cat.entry).toBe("entry-b");
    expect(warnings).toEqual(["ignored inline=quilt (kiosk mode)", "ignored debug=1 (kiosk mode)", "ignored lgpanel=1 (kiosk mode)", "ignored simulate=1 (kiosk mode)"]);
  });

  it("kiosk=0 is plain mode", () => {
    const { cfg } = parse("?kiosk=0&inline=quilt");
    expect(cfg.kiosk).toBe(false);
    expect(cfg.lookingGlass.inline).toBe("quilt");
    expect(cfg.camera.source).toBe("device");
  });

  it("outside kiosk mode the old options behave as before", () => {
    const { cfg, warnings } = parse("?camera=1&mic=1&camFov=78&camPitch=-5&inline=quilt&debug=0");
    expect(warnings).toEqual([]);
    expect(cfg.camera.autoStart).toBe(true);
    expect(cfg.microphone.autoStart).toBe(true);
    expect(cfg.camera.fovDeg).toBe(78);
    expect(cfg.camera.pitchDeg).toBe(-5);
    expect(cfg.lookingGlass.inline).toBe("quilt");
    expect(cfg.debug.overlay).toBe(false);
  });
});

describe("address options: the wave's swing floor (waveMinPx)", () => {
  it("absent: unset, so the perception library's own floor (16 px) applies", () => {
    expect(parse("").cfg.camera.waveMinPx).toBeUndefined();
    expect(parse("?kiosk=1").cfg.camera.waveMinPx).toBeUndefined();
  });

  it("a whole number from 4 to 80 is taken as it is, also in kiosk mode", () => {
    for (const v of [4, 16, 24, 80]) {
      const { cfg, warnings } = parse(`?kiosk=1&waveMinPx=${v}`);
      expect(warnings).toEqual([]);
      expect(cfg.camera.waveMinPx).toBe(v);
    }
  });

  it("out of range, not a number, not whole or empty: ignored with a warning (never clamped)", () => {
    for (const raw of ["3", "81", "0", "-16", "wide", "16.5", "1e1", ""]) {
      const { cfg, warnings } = parse(`?waveMinPx=${raw}`);
      expect(cfg.camera.waveMinPx, raw).toBeUndefined();
      expect(warnings, raw).toEqual([`ignored waveMinPx=${raw} (use a whole number of pixels from 4 to 80)`]);
    }
  });

  it("is listed for the panel's help", () => {
    expect(URL_PARAMS).toContain("waveMinPx=<whole number 4..80>");
  });
});

describe("address options: the wave's swing threshold in shoulder widths (waveMinSW)", () => {
  it("absent: unset, so the perception library's own threshold (0.28) applies", () => {
    expect(parse("").cfg.camera.waveMinSW).toBeUndefined();
    expect(parse("?kiosk=1").cfg.camera.waveMinSW).toBeUndefined();
  });

  it("a number from 0.08 to 0.60 is taken as it is, also in kiosk mode and beside waveMinPx", () => {
    for (const raw of ["0.08", "0.15", ".2", "0.6"]) {
      const { cfg, warnings } = parse(`?kiosk=1&waveMinSW=${raw}`);
      expect(warnings, raw).toEqual([]);
      expect(cfg.camera.waveMinSW, raw).toBe(Number(raw));
    }
    const both = parse("?kiosk=1&waveMinSW=0.15&waveMinPx=10");
    expect(both.warnings).toEqual([]);
    expect([both.cfg.camera.waveMinSW, both.cfg.camera.waveMinPx]).toEqual([0.15, 10]);
  });

  it("out of range, not a number or empty: ignored with a warning (never clamped)", () => {
    for (const raw of ["0.07", "0.61", "0", "-0.2", "1", "wide", "0.2sw", ""]) {
      const { cfg, warnings } = parse(`?waveMinSW=${raw}`);
      expect(cfg.camera.waveMinSW, raw).toBeUndefined();
      expect(warnings, raw).toEqual([`ignored waveMinSW=${raw} (use a number of shoulder widths from 0.08 to 0.60)`]);
    }
  });

  it("is listed for the panel's help", () => {
    expect(URL_PARAMS).toContain("waveMinSW=<0.08..0.60>");
  });
});
