/**
 * The wall effect: what the wall does when a ghost cat hops through it. One additive mesh, one
 * draw, placed on the wall plane at the crossing point:
 *
 * - on the wall itself, a soft bloom, a liquid rim where the body meets the plane, and three ripples
 *   that run outward and fade;
 * - a soft glow that wells out of the wall and a handful of motes that drift out of it into the
 *   stage (camera-facing quads placed in world space), fading as they go. The side walls run back
 *   from the glass, so a viewer in front sees a wall almost edge-on and anything flat on it as a
 *   sliver: the rings read as nested slivers, and the glow and the motes, which face the viewer,
 *   carry the rest.
 *
 * Everything is a function of a few uniforms (strength, age, time since the body reached the
 * plane, progress), so it costs nothing while it is hidden and never allocates. The local +x axis
 * points from the wall into the stage; the right wall mirrors it.
 */
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Uint16BufferAttribute, Vector3 } from "three";
import { PALETTE } from "./materials";

const VERTEX = /* glsl */ `
attribute vec4 aData;
uniform float uH;
uniform float uSide;
uniform float uAge;
uniform float uBurst;
uniform float uProgress;
uniform vec3 uCentre;
uniform vec3 uRoom;
varying vec2 vUv;
varying float vKind;
varying float vLife;
varying float vInside;
varying float vRoom;

void main() {
  float kind = aData.x;
  vKind = kind;
  vLife = 1.0;
  vec3 world;
  if ( kind < 0.5 ) {
    // the disc on the wall
    vUv = aData.yz;
    world = ( modelMatrix * vec4( position * uH, 1.0 ) ).xyz;
  } else {
    // camera-facing quads placed in world space: the soft glow (1) and the motes (2)
    vec3 c = position;
    float size = 0.5;
    if ( kind > 1.5 ) {
      float s = aData.w;
      float s2 = fract( s * 7.31 + 0.17 );
      float s3 = fract( s * 13.7 + 0.61 );
      float s4 = fract( s * 3.37 + 0.29 );
      float t = ( uBurst - 0.32 * s2 ) / ( 0.8 + 0.5 * s3 );
      float alive = ( t > 0.0 && t < 1.0 ) ? 1.0 : 0.0;
      t = clamp( t, 0.0, 1.0 );
      float ang = s * 6.2832;
      vec3 start = vec3( 0.02, 0.22 * sin( ang * 3.0 + 1.0 ) * s3, 0.22 * cos( ang * 3.0 + 1.0 ) * s4 );
      vec3 dir = normalize( vec3( 0.8 + 0.6 * s2, 0.6 * sin( ang ) + 0.3, 0.6 * cos( ang ) ) );
      c = start + dir * ( ( 1.0 - ( 1.0 - t ) * ( 1.0 - t ) ) * ( 0.2 + 0.34 * s4 ) ) + vec3( 0.0, 0.07 * t * t, 0.0 );
      size = ( 0.026 + 0.05 * s3 * s3 ) * ( 1.0 - 0.45 * t ) * alive;
      vLife = smoothstep( 0.0, 0.12, t ) * ( 1.0 - smoothstep( 0.5, 1.0, t ) ) * alive;
    }
    vUv = aData.yz;
    vec3 centre = ( modelMatrix * vec4( c * uH, 1.0 ) ).xyz;
    vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
    vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
    world = centre + ( right * aData.y + up * aData.z ) * ( size * uH );
  }
  // how far inside the stage this point is (the wall plane is the mesh's own x = 0)
  vInside = ( world.x - modelMatrix[ 3 ][ 0 ] ) * uSide / uH;
  // the effect lives on the wall of the recess: above the board, behind the glass, in front of the back panel
  vec3 stage = world - ( modelMatrix[ 3 ].xyz - uCentre );
  vRoom = smoothstep( 0.0, 0.05 * uH, stage.y ) * ( 1.0 - smoothstep( uRoom.y - 0.1 * uH, uRoom.y, stage.z ) ) * smoothstep( uRoom.x, uRoom.x + 0.1 * uH, stage.z );
  gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform float uGlow;
uniform float uCross;
uniform float uAge;
uniform float uBurst;
uniform float uProgress;
varying vec2 vUv;
varying float vKind;
varying float vLife;
varying float vInside;
varying float vRoom;

void main() {
  vec3 col;
  float alpha;
  if ( vKind < 0.5 ) {
    float r = length( vUv );
    float th = atan( vUv.y, vUv.x );
    float rr = r * ( 1.0 + 0.045 * sin( th * 3.0 + uAge * 5.0 ) + 0.03 * sin( th * 5.0 - uAge * 3.2 ) );
    float edge = 1.0 - smoothstep( 0.82, 1.0, r );
    float bloom = ( 0.6 * exp( -rr * rr * 16.0 ) + 0.34 * exp( -rr * rr * 3.6 ) ) * uGlow;
    float ringR = 0.27 + 0.13 * sin( 3.1416 * clamp( uProgress, 0.0, 1.0 ) );
    float ring = exp( -pow( ( rr - ringR ) / 0.05, 2.0 ) ) * uCross;
    float rip = 0.0;
    for ( int j = 0; j < 3; j ++ ) {
      float a = ( uBurst - 0.17 * float( j ) ) / 1.0;
      if ( a > 0.0 && a < 1.0 ) {
        float pr = 0.26 + 0.7 * ( 1.0 - ( 1.0 - a ) * ( 1.0 - a ) );
        rip += exp( -pow( ( rr - pr ) / 0.036, 2.0 ) ) * ( 1.0 - a ) * ( 1.0 - a );
      }
    }
    // before the cat bursts out of the wall: rings draw inward
    float lead = 0.0;
    if ( uBurst <= 0.0 ) {
      float a = fract( uAge * 2.2 );
      lead = exp( -pow( ( rr - ( 0.7 - 0.5 * a ) ) / 0.04, 2.0 ) ) * a * ( 1.0 - a ) * 3.0 * uGlow;
    }
    alpha = ( bloom + 0.9 * ring + 0.85 * rip + 0.6 * lead ) * edge;
    col = mix( uMid, uCore, clamp( bloom * 0.9 + ring * 0.7 + rip * 0.3, 0.0, 1.0 ) );
    col = mix( col, uOuter, smoothstep( 0.35, 1.0, r ) * 0.6 );
  } else if ( vKind > 1.5 ) {
    float d = length( vUv );
    alpha = exp( -d * d * 4.0 ) * ( 1.0 - smoothstep( 0.8, 1.0, d ) ) * vLife * 1.25 * smoothstep( 0.0, 0.3, uGlow );
    col = mix( uMid, uCore, exp( -d * d * 9.0 ) );
  } else {
    float d = length( vUv );
    alpha = ( 0.5 * exp( -d * d * 5.5 ) + 0.16 * exp( -d * d * 1.8 ) ) * ( 1.0 - smoothstep( 0.75, 1.0, d ) ) * uGlow;
    // it wells out of the wall: nothing of it shows behind the plane
    alpha *= smoothstep( -0.01, 0.1, vInside );
    col = mix( uOuter, uMid, exp( -d * d * 3.0 ) );
  }
  gl_FragColor = vec4( col, clamp( alpha, 0.0, 1.0 ) * vRoom );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const DISC_SECTORS = 36;
const DISC_RINGS = 6;
const DISC_RADIUS = 0.6;
const MOTES = 16;

export class WallEffect {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  readonly geometry: BufferGeometry;

  constructor(private readonly H: number, depth: number, random: () => number) {
    const position: number[] = [];
    const data: number[] = [];
    const index: number[] = [];
    // disc on the wall (local x a hair inside the plane), in units of the height
    position.push(0.012, 0, 0);
    data.push(0, 0, 0, 0);
    for (let r = 1; r <= DISC_RINGS; r++) {
      for (let s = 0; s < DISC_SECTORS; s++) {
        const a = (s / DISC_SECTORS) * Math.PI * 2;
        const u = (r / DISC_RINGS) * Math.cos(a);
        const v = (r / DISC_RINGS) * Math.sin(a);
        position.push(0.012, v * DISC_RADIUS, u * DISC_RADIUS);
        data.push(0, u, v, 0);
      }
    }
    const ring = (r: number, s: number) => 1 + (r - 1) * DISC_SECTORS + (s % DISC_SECTORS);
    for (let s = 0; s < DISC_SECTORS; s++) index.push(0, ring(1, s), ring(1, s + 1));
    for (let r = 1; r < DISC_RINGS; r++) {
      for (let s = 0; s < DISC_SECTORS; s++) index.push(ring(r, s), ring(r + 1, s), ring(r + 1, s + 1), ring(r, s), ring(r + 1, s + 1), ring(r, s + 1));
    }
    // camera-facing quads: one soft glow, then the motes
    const quad = (kind: number, cx: number, seed: number) => {
      const base = position.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        position.push(cx, 0, 0);
        data.push(kind, x, y, seed);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    quad(1, 0.1, 0);
    for (let i = 0; i < MOTES; i++) quad(2, 0, (i + 0.15 + 0.7 * random()) / MOTES);

    this.geometry = new BufferGeometry();
    this.geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
    this.geometry.setAttribute("aData", new Float32BufferAttribute(data, 4));
    this.geometry.setIndex(new Uint16BufferAttribute(index, 1));
    this.material = new ShaderMaterial({
      name: "ember-wall-effect",
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uH: { value: H },
        uSide: { value: 1 },
        uAge: { value: 0 },
        uBurst: { value: -1 },
        uProgress: { value: 0 },
        uGlow: { value: 0 },
        uCross: { value: 0 },
        uCentre: { value: new Vector3() },
        uRoom: { value: new Vector3(-depth, 0.02 * H, 0) },
        uCore: { value: new Color(PALETTE.ember) },
        uMid: { value: new Color(PALETTE.haloInner) },
        uOuter: { value: new Color(PALETTE.haloOuter) },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: DoubleSide,
      forceSinglePass: true,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = "wall-effect";
    this.mesh.userData.shell = true;
    this.mesh.userData.wallEffect = true;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  /**
   * `glow` 0..1 is the effect's strength; `age` the seconds since it started; `burst` the seconds
   * since the body reached the wall plane (negative before); `cross` 0..1 while the body is in the
   * plane; x, y, z the crossing point in root (stage) coordinates.
   */
  update(glow: number, age: number, burst: number, cross: number, progress: number, x: number, y: number, z: number): void {
    const on = glow > 0.004;
    this.mesh.visible = on;
    if (!on) return;
    const u = this.material.uniforms;
    this.mesh.position.set(x, y, z);
    (u.uCentre!.value as Vector3).set(x, y, z);
    u.uSide!.value = x < 0 ? 1 : -1;
    this.mesh.scale.set(x < 0 ? 1 : -1, 1, 1);
    u.uGlow!.value = glow;
    u.uAge!.value = age;
    u.uBurst!.value = burst;
    u.uCross!.value = cross;
    u.uProgress!.value = progress;
    void this.H;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
