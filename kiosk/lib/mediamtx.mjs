// The private MediaMTX relay's settings.
//
// The file holds no camera password: MediaMTX reads the camera address from the
// environment variable MTX_PATHS_CAMRAW_SOURCE (checked against MediaMTX 1.21.3: any
// setting can be overridden as MTX_<SECTION>_<NAME>_<KEY>). Every listener is bound to
// 127.0.0.1 on a non-default port, and everything the frame does not need is off.

import { DEFAULT_PORT, RELAY } from "./config.mjs";

const q = (s) => JSON.stringify(String(s)); // YAML accepts JSON strings

/**
 * fake: { user, pass } when the fake camera is used (MediaMTX then pulls from its own
 * "fake" path with these test credentials, exactly as it would pull from the G100).
 */
export function mediamtxYaml({ fake = null, webPort = DEFAULT_PORT } = {}) {
  const h = RELAY.host;
  const lines = [
    "# Written by the frame launcher (kiosk/lib/mediamtx.mjs) every time it starts. Do not edit.",
    "# Every listener is on 127.0.0.1 only. The camera address is not in this file: it comes",
    "# from the environment variable MTX_PATHS_CAMRAW_SOURCE.",
    "logLevel: info",
    "logDestinations: [stdout]",
    "logStructured: false",
    "readTimeout: 10s",
    "writeTimeout: 10s",
    "",
    "api: false",
    "metrics: false",
    "pprof: false",
    "playback: false",
    "rtmp: false",
    "hls: false",
    "srt: false",
    "moq: false",
    "",
    "rtsp: true",
    "rtspTransports: [tcp]",
    'rtspEncryption: "no"',
    `rtspAddress: ${h}:${RELAY.rtspPort}`,
    `rtspsAddress: ${h}:${RELAY.rtspPort + 1}`,
    `rtpAddress: ${h}:${RELAY.rtpPort}`,
    `rtcpAddress: ${h}:${RELAY.rtcpPort}`,
    `srtpAddress: ${h}:${RELAY.rtpPort + 4}`,
    `srtcpAddress: ${h}:${RELAY.rtpPort + 5}`,
    "",
    "webrtc: true",
    `webrtcAddress: ${h}:${RELAY.webrtcHttpPort}`,
    "webrtcEncryption: false",
    `webrtcAllowOrigins: [${q(`http://localhost:${webPort}`)}, ${q(`http://127.0.0.1:${webPort}`)}]`,
    `webrtcLocalUDPAddress: ${h}:${RELAY.webrtcUdpPort}`,
    'webrtcLocalTCPAddress: ""',
    "webrtcIPsFromInterfaces: false",
    `webrtcAdditionalHosts: [${q(h)}]`,
    "webrtcICEServers2: []",
    "",
    "authMethod: internal",
    "authInternalUsers:",
    "  - user: any",
    "    pass:",
    `    ips: [${q("127.0.0.1")}, ${q("::1")}]`,
    "    permissions:",
    "      - action: publish",
    `        path: ${RELAY.pagePath}`,
    ...(fake ? ["      - action: publish", `        path: ${RELAY.fakeSourcePath}`] : []),
    "      - action: read",
    `        path: ${RELAY.rawPath}`,
    "      - action: read",
    `        path: ${RELAY.pagePath}`,
    ...(fake
      ? [
          `  - user: ${q(fake.user)}`,
          `    pass: ${q(fake.pass)}`,
          `    ips: [${q("127.0.0.1")}, ${q("::1")}]`,
          "    permissions:",
          "      - action: read",
          `        path: ${RELAY.fakeSourcePath}`,
        ]
      : []),
    "",
    "pathDefaults:",
    "  record: false",
    "  overridePublisher: true",
    "",
    "paths:",
    `  ${RELAY.rawPath}:`,
    "    # Replaced by MTX_PATHS_CAMRAW_SOURCE (the camera). Pulled once, always on, over TCP.",
    "    source: publisher",
    "    sourceOnDemand: false",
    "    rtspTransport: tcp",
    `  ${RELAY.pagePath}:`,
    "    source: publisher",
    ...(fake ? [`  ${RELAY.fakeSourcePath}:`, "    source: publisher"] : []),
    "",
  ];
  return lines.join("\n");
}

/** Environment for the MediaMTX child: where to pull the camera from. */
export function mediamtxEnv(sourceUrl) {
  return { MTX_PATHS_CAMRAW_SOURCE: sourceUrl };
}

export function relayRtspUrl(pathName) {
  return `rtsp://${RELAY.host}:${RELAY.rtspPort}/${pathName}`;
}

export function relayWhepUrl(pathName) {
  return `http://${RELAY.host}:${RELAY.webrtcHttpPort}/${pathName}/whep`;
}
