/**
 * The two materials. Both are unlit shader materials: the cat is its own light.
 * - Body (opaque): dark glass core, world-space top light, Fresnel rim, a light inside the chest
 *   found from the view ray, ember tints, and the whole face painted in the head's bind space.
 * - Halo (additive, back faces): alpha falls to zero at each shell's own silhouette.
 * Nothing is computed in screen space and there are no textures.
 */
import { AdditiveBlending, BackSide, Color, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";

export const PALETTE = {
  core: "#0a2229",
  coreTop: "#17414c",
  rim: "#a9f2df",
  haloInner: "#52d6c2",
  haloOuter: "#3f7fe0",
  ember: "#d6fff0",
  heart: "#7fe9d0",
  earInner: "#3aa79a",
  eyeLo: "#fff4c8",
  eyeHi: "#ffd77a",
  eyeRing: "#e89a2e",
  pupil: "#06141a",
  nose: "#f2a6a0",
  light: "#6fd6f2",
  moodCurious: "#c9fff0",
  moodPlayful: "#d9f7a6",
  moodSleepy: "#8fa6ff",
  moodWary: "#bcd9ff",
} as const;

const SKIN_VERTEX = /* glsl */ `
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 worldPos = modelMatrix * vec4( transformed, 1.0 );
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
  gl_Position = projectionMatrix * viewMatrix * worldPos;
`;

const BODY_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aTint;
uniform vec3 uHeartBind;
uniform float uHeartBone;
varying vec3 vBind;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vTint;
varying vec3 vHeart;
void main() {
  vBind = position;
  vTint = aTint;
  ${SKIN_VERTEX}
  vec3 heart = uHeartBind;
  #ifdef USE_SKINNING
    heart = ( bindMatrixInverse * ( getBoneMatrix( uHeartBone ) * ( bindMatrix * vec4( uHeartBind, 1.0 ) ) ) ).xyz;
  #endif
  vHeart = ( modelMatrix * vec4( heart, 1.0 ) ).xyz;
}
`;

const BODY_FRAGMENT = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uCoreTop;
uniform vec3 uRim;
uniform float uRimPower;
uniform float uRimGain;
uniform vec3 uEmber;
uniform float uEmberGain;
uniform vec3 uHeartCol;
uniform float uHeartGain;
uniform float uHeartSize;
uniform vec3 uEarCol;
uniform float uGlow;
uniform vec3 uHeadC;
uniform vec3 uHeadR;
uniform vec3 uEyeDir;
uniform vec2 uEyeSize;
uniform float uEyeTilt;
uniform vec2 uGaze;
uniform vec4 uLids;
uniform vec2 uPupil;
uniform float uEyeGlow;
uniform vec3 uEyeLo;
uniform vec3 uEyeHi;
uniform vec3 uEyeRing;
uniform vec3 uPupilCol;
uniform vec3 uNoseCol;
uniform vec3 uNose;
varying vec3 vBind;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vTint;
varying vec3 vHeart;

void main() {
  vec3 N = normalize( vWorldNormal );
  vec3 V = normalize( cameraPosition - vWorldPos );
  float ndv = clamp( dot( N, V ), 0.0, 1.0 );
  float fres = pow( 1.0 - ndv, uRimPower );
  float sky = 0.5 + 0.5 * N.y;

  // Dark glass with a soft top light, then the rim.
  vec3 col = mix( uCore, uCoreTop, sky * sky );
  col += uRim * ( fres * uRimGain );

  // The light inside the chest: how close the view ray passes to it.
  vec3 toHeart = vHeart - vWorldPos;
  float along = dot( toHeart, -V );
  vec3 off = toHeart + V * along;
  float heart = exp( -dot( off, off ) / ( uHeartSize * uHeartSize ) ) * smoothstep( -0.3, 0.5, along ) * ( 0.3 + 0.7 * ndv );
  col += uHeartCol * ( heart * uHeartGain );

  // Ember on the tail tip and wisp tip, a little on the paws, tint inside the ears.
  col += uEmber * ( vTint.x * uEmberGain * ( 0.42 + 0.58 * fres ) );
  col += uRim * ( vTint.w * 0.07 );
  col += uEarCol * ( vTint.y * ( 0.35 + 0.65 * ndv ) );
  col *= uGlow;

  // Face, in the head's bind space.
  float faceMask = smoothstep( 0.5, 0.92, vTint.z );
  vec3 q = ( vBind - uHeadC ) / uHeadR;
  if ( faceMask > 0.0 && q.z > 0.0 ) {
    vec3 nrm = normalize( q );
    // nose
    vec2 nd = vec2( nrm.x / uNose.y, ( nrm.y - uNose.x ) / uNose.z );
    float nose = ( 1.0 - smoothstep( 0.75, 1.15, length( nd ) ) ) * faceMask;
    col = mix( col, uNoseCol * ( 0.55 * uGlow + 0.15 ), nose );

    float side = q.x >= 0.0 ? 1.0 : -1.0;
    vec3 n = vec3( abs( nrm.x ), nrm.y, nrm.z );
    vec3 tu = normalize( vec3( uEyeDir.z, 0.0, -uEyeDir.x ) );
    vec3 tv = cross( uEyeDir, tu );
    float eu = dot( n, tu );
    float ev = dot( n, tv );
    float front = smoothstep( 0.1, 0.35, dot( n, uEyeDir ) );
    float ct = cos( uEyeTilt );
    float st = sin( uEyeTilt );
    float up = ct * eu + st * ev;
    float vp = -st * eu + ct * ev;
    float a = uEyeSize.x;
    float b = uEyeSize.y;
    float E = length( vec2( up / a, vp / b ) );
    float dE = ( E - 1.0 ) * a;
    float inEye = 1.0 - smoothstep( -0.022, 0.022, dE );

    float lidU = uLids.x;
    float xn = up / a;
    float top = b * ( 1.0 - 1.3 * lidU ) + uLids.z * up - 0.22 * b * lidU * xn * xn;
    float bot = -b * ( 1.0 - 2.0 * uLids.y - 0.7 * lidU * lidU );
    float open = inEye * ( 1.0 - smoothstep( top - 0.022, top + 0.022, vp ) ) * smoothstep( bot - 0.022, bot + 0.022, vp );

    vec2 pc = vec2( uGaze.x * side * 0.4 * a, uGaze.y * 0.26 * b );
    float P = length( vec2( ( up - pc.x ) / uPupil.x, ( vp - pc.y ) / uPupil.y ) );
    float pupil = 1.0 - smoothstep( -0.02, 0.02, ( P - 1.0 ) * uPupil.x );

    vec2 cc = vec2( -0.3 * a * side + pc.x * 0.25, 0.4 * b + pc.y * 0.25 );
    float catchlight = 1.0 - smoothstep( 0.19 * a, 0.19 * a + 0.03, length( vec2( up - cc.x, vp - cc.y ) ) );

    float g = smoothstep( -b, b, vp );
    vec3 iris = mix( uEyeLo, uEyeHi, g );
    iris = mix( iris, uEyeRing, smoothstep( 0.6, 1.0, E ) * 0.8 );
    iris *= 1.0 - 0.4 * smoothstep( top - 0.55 * b, top, vp );
    vec3 eyeCol = mix( iris, uPupilCol, pupil );
    eyeCol = mix( eyeCol, vec3( 1.0 ), catchlight );
    eyeCol *= uEyeGlow;

    // closed-eye line
    float closed = smoothstep( 0.8, 0.98, lidU );
    float lineV = b * ( -0.3 + uLids.w * 0.26 * xn * xn );
    float line = ( 1.0 - smoothstep( 0.03, 0.055, abs( vp - lineV ) ) ) * ( 1.0 - smoothstep( 0.78, 1.0, abs( xn ) ) ) * closed;

    float gate = faceMask * front;
    // lid skin and liner: darker than the body
    float liner = ( 1.0 - smoothstep( 0.05, 0.085, dE ) ) * gate;
    col *= 1.0 - 0.62 * liner;
    // glow that spills from the eye onto the face
    float spill = exp( -max( dE - 0.05, 0.0 ) * 7.0 ) * smoothstep( 0.03, 0.1, dE ) * ( 1.0 - 0.85 * lidU );
    col += uEyeHi * ( spill * 0.16 * uEyeGlow * gate );
    col = mix( col, eyeCol, open * gate );
    col = mix( col, uEyeHi * ( 0.6 * uEyeGlow ), line * gate );
  }

  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const HALO_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec3 aHalo;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vHalo;
void main() {
  vHalo = aHalo;
  ${SKIN_VERTEX}
}
`;

const HALO_FRAGMENT = /* glsl */ `
uniform vec3 uInner;
uniform vec3 uOuter;
uniform vec3 uEmber;
uniform float uGain;
uniform float uPower;
uniform float uEmberGain;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vHalo;
void main() {
  vec3 N = normalize( vWorldNormal );
  vec3 V = normalize( cameraPosition - vWorldPos );
  float ndv = abs( dot( N, V ) );
  float ember = clamp( vHalo.y, 0.0, 1.0 );
  float alpha = pow( ndv, uPower ) * vHalo.x * uGain * ( 1.0 + ember * uEmberGain );
  vec3 col = mix( mix( uInner, uOuter, vHalo.z ), uEmber, ember * 0.6 );
  gl_FragColor = vec4( col, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface FaceLayout {
  headC: Vector3;
  headR: Vector3;
  eyeDir: Vector3;
  eyeSize: Vector2;
  eyeTilt: number;
  /** x: nose height (sphere units), y: half width, z: half height. */
  nose: Vector3;
  heartBind: Vector3;
  heartBone: number;
  heartSize: number;
}

export function makeBodyMaterial(face: FaceLayout): ShaderMaterial {
  const m = new ShaderMaterial({
    name: "ghost-cat-body",
    vertexShader: BODY_VERTEX,
    fragmentShader: BODY_FRAGMENT,
    uniforms: {
      uCore: { value: new Color(PALETTE.core) },
      uCoreTop: { value: new Color(PALETTE.coreTop) },
      uRim: { value: new Color(PALETTE.rim) },
      uRimPower: { value: 2.9 },
      uRimGain: { value: 0.95 },
      uEmber: { value: new Color(PALETTE.ember) },
      uEmberGain: { value: 0.55 },
      uHeartCol: { value: new Color(PALETTE.heart) },
      uHeartGain: { value: 0.3 },
      uHeartSize: { value: face.heartSize },
      uHeartBind: { value: face.heartBind.clone() },
      uHeartBone: { value: face.heartBone },
      uEarCol: { value: new Color(PALETTE.earInner) },
      uGlow: { value: 1 },
      uHeadC: { value: face.headC.clone() },
      uHeadR: { value: face.headR.clone() },
      uEyeDir: { value: face.eyeDir.clone() },
      uEyeSize: { value: face.eyeSize.clone() },
      uEyeTilt: { value: face.eyeTilt },
      uGaze: { value: new Vector2(0, 0) },
      uLids: { value: new Vector4(0.1, 0, 0, 1) },
      uPupil: { value: new Vector2(0.09, 0.3) },
      uEyeGlow: { value: 1 },
      uEyeLo: { value: new Color(PALETTE.eyeLo) },
      uEyeHi: { value: new Color(PALETTE.eyeHi) },
      uEyeRing: { value: new Color(PALETTE.eyeRing) },
      uPupilCol: { value: new Color(PALETTE.pupil) },
      uNoseCol: { value: new Color(PALETTE.nose) },
      uNose: { value: face.nose.clone() },
    },
  });
  return m;
}

export function makeHaloMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: "ghost-cat-halo",
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    uniforms: {
      uInner: { value: new Color(PALETTE.haloInner) },
      uOuter: { value: new Color(PALETTE.haloOuter) },
      uEmber: { value: new Color(PALETTE.ember) },
      uGain: { value: 0.34 },
      uPower: { value: 1.8 },
      uEmberGain: { value: 1.2 },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: BackSide,
  });
}
