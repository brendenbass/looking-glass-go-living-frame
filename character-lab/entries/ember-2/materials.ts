/**
 * Ember's two materials. Both are unlit shader materials: the cat is its own light.
 *
 * Body (one draw, see-through): dark sea-glass with a world-space top light, a Fresnel rim, a light
 * inside the chest found from the view ray, ember tints, and the whole face painted in the head's
 * bind space. The glass is honestly translucent: the shelf shows through it. To stay clean from
 * every view it must show only its front-most surface, never its own far side or a leg through the
 * belly. So the geometry is in the index buffer twice: the first copy writes depth only (it outputs
 * premultiplied zero, which leaves the colour untouched), the second copy passes the depth test
 * exactly where it is the nearest surface and is blended once. Primitives of one draw are processed
 * in order, so the result is the same from every view and in every one of the display's views: no
 * sorting, no flicker.
 *
 * Halo (one draw, additive, back faces, no depth write): the glow shells, whose alpha falls to zero
 * at each shell's own silhouette, and the soft pools of light the cat sheds on the board (flat quads
 * placed on the floor under its parts, fading with their height above it). Pass C: the same draw
 * carries one more quad, the drifting mote of light (a soft sprite placed in the stage, facing the
 * viewer; see `idle.ts`). It has no size while there is no mote, and it is clipped at the walls like
 * the rest of the halo.
 *
 * Nothing is computed in screen space and there are no textures.
 *
 * Clipping at the side walls: both materials carry the two wall planes in `clippingPlanes` (world
 * space, kept up to date from `root.matrixWorld`), and the fragment shaders discard against exactly
 * those planes, passed in the `uWalls` uniform. Three's own clipping chunks are not used: for a
 * `ShaderMaterial` three writes its per-renderer clipping uniform into the material's own
 * `uniforms`, so a second renderer drawing the same cat (the bench's viewer does that to count
 * draw calls) leaves the first with the second's view-space planes, and the cat is cut in the
 * wrong place.
 */
import {
  AddEquation,
  AdditiveBlending,
  BackSide,
  Color,
  CustomBlending,
  FrontSide,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Plane,
} from "three";

export const PALETTE = {
  core: "#0b262e",
  coreTop: "#1a4954",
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
  pool: "#4fcfe6",
  light: "#8fe6e4",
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
`;

const PROJECT_VERTEX = /* glsl */ `
  vec4 worldPos = modelMatrix * vec4( transformed, 1.0 );
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
  gl_Position = projectionMatrix * viewMatrix * worldPos;
`;

/** Discards what is beyond a side wall (the planes are the material's `clippingPlanes`, in world space). */
const WALLS_PARS = /* glsl */ `
uniform vec4 uWalls[ 2 ];
`;
const WALLS_FRAGMENT = /* glsl */ `
  if ( dot( vWorldPos, uWalls[ 0 ].xyz ) + uWalls[ 0 ].w < 0.0 || dot( vWorldPos, uWalls[ 1 ].xyz ) + uWalls[ 1 ].w < 0.0 ) discard;
`;

const BODY_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aTint;
attribute float aPass;
uniform vec3 uHeartBind;
uniform float uHeartBone;
varying vec3 vBind;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vTint;
varying vec3 vHeart;
varying float vPass;
void main() {
  vBind = position;
  vTint = aTint;
  vPass = aPass;
  ${SKIN_VERTEX}
  ${PROJECT_VERTEX}
  vec3 heart = uHeartBind;
  #ifdef USE_SKINNING
    heart = ( bindMatrixInverse * ( getBoneMatrix( uHeartBone ) * ( bindMatrix * vec4( uHeartBind, 1.0 ) ) ) ).xyz;
  #endif
  vHeart = ( modelMatrix * vec4( heart, 1.0 ) ).xyz;
}
`;

const BODY_FRAGMENT = /* glsl */ `
${WALLS_PARS}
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
uniform float uOpacity;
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
varying float vPass;

void main() {
  ${WALLS_FRAGMENT}
  // first copy of the geometry: depth only (premultiplied zero leaves the colour as it is)
  if ( vPass < 0.5 ) {
    gl_FragColor = vec4( 0.0 );
    return;
  }
  vec3 N = normalize( vWorldNormal );
  vec3 V = normalize( cameraPosition - vWorldPos );
  float ndv = clamp( dot( N, V ), 0.0, 1.0 );
  float fres = pow( 1.0 - ndv, uRimPower );
  float sky = 0.5 + 0.5 * N.y;

  // Dark glass with a soft top light, then the rim.
  vec3 col = mix( uCore, uCoreTop, sky * sky );
  col += uRim * ( fres * uRimGain );

  // How much of what is behind the glass is covered: thin where it faces you, solid at the edges.
  float cover = mix( uOpacity, 1.0, clamp( pow( 1.0 - ndv, 1.6 ) * 1.5, 0.0, 1.0 ) );

  // The light inside the chest: how close the view ray passes to it.
  vec3 toHeart = vHeart - vWorldPos;
  float along = dot( toHeart, -V );
  vec3 off = toHeart + V * along;
  float heart = exp( -dot( off, off ) / ( uHeartSize * uHeartSize ) ) * smoothstep( -0.3, 0.5, along ) * ( 0.3 + 0.7 * ndv );
  col += uHeartCol * ( heart * uHeartGain );
  cover = max( cover, clamp( heart * uHeartGain * 1.2, 0.0, 1.0 ) * 0.35 + cover * 0.65 );

  // Ember on the tail's hooked end, pale socks on the paws, tint inside the ears.
  col += uEmber * ( vTint.x * uEmberGain * ( 0.26 + 0.74 * fres ) );
  col += uRim * ( vTint.w * ( 0.05 + 0.1 * sky ) );
  col += uEarCol * ( vTint.y * ( 0.35 + 0.65 * ndv ) );
  cover = mix( cover, 1.0, clamp( vTint.x * 0.3 + vTint.y * 0.8, 0.0, 1.0 ) * 0.6 );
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
    cover = mix( cover, 1.0, nose );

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
    col *= 1.0 - ( 0.62 - 0.34 * closed * inEye ) * liner;
    // glow that spills from the eye onto the face
    float spill = exp( -max( dE - 0.05, 0.0 ) * 7.0 ) * smoothstep( 0.03, 0.1, dE ) * ( 1.0 - 0.85 * lidU );
    col += uEyeHi * ( spill * 0.16 * uEyeGlow * gate );
    col = mix( col, eyeCol, open * gate );
    col = mix( col, uEyeHi * ( 0.6 * uEyeGlow ), line * gate );
    // eyes, lids and liner are solid
    cover = mix( cover, 1.0, liner );
  }

  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * cover, cover );
}
`;

const HALO_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aHalo;
attribute vec2 aCorner;
uniform float uFloorY;
uniform float uPoolFall;
uniform vec4 uMote;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vHalo;
varying vec3 vPool;
varying float vStageZ;
void main() {
  vHalo = aHalo;
  vPool = vec3( 0.0 );
  ${SKIN_VERTEX}
  if ( aHalo.w > 0.5 && aHalo.w < 1.5 ) {
    // a pool of light on the board: the quad lies flat on the floor under its anchor (the mesh
    // sits in the stage's frame, so "transformed" is in stage coordinates) and fades with the
    // anchor's height
    float h = max( transformed.y, 0.0 );
    vPool = vec3( aCorner / aHalo.z, exp( -h / uPoolFall ) );
    transformed = vec3( transformed.x + aCorner.x, uFloorY, transformed.z + aCorner.y );
    objectNormal = vec3( 0.0, 1.0, 0.0 );
  }
  vStageZ = transformed.z;
  ${PROJECT_VERTEX}
  if ( aHalo.w > 1.5 ) {
    // the drifting mote: one soft sprite at a point of the stage (uMote.xyz, stage coordinates),
    // turned to face the viewer; no size at all while there is no mote (uMote.w = 0)
    vPool = vec3( aCorner / aHalo.z, uMote.w );
    vec3 centre = ( modelMatrix * vec4( uMote.xyz, 1.0 ) ).xyz;
    vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
    vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
    vec3 world = centre + ( right * aCorner.x + up * aCorner.y ) * step( 0.0005, uMote.w );
    vWorldPos = world;
    vStageZ = uMote.z;
    gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
  }
}
`;

const HALO_FRAGMENT = /* glsl */ `
${WALLS_PARS}
uniform vec3 uInner;
uniform vec3 uOuter;
uniform vec3 uEmber;
uniform vec3 uPoolCol;
uniform float uGain;
uniform float uPower;
uniform float uEmberGain;
uniform float uPoolGain;
uniform vec4 uFloorZ;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vHalo;
varying vec3 vPool;
varying float vStageZ;
void main() {
  ${WALLS_FRAGMENT}
  float ember = clamp( vHalo.y, 0.0, 1.0 );
  vec3 col;
  float alpha;
  if ( vHalo.w > 1.5 ) {
    // the mote: a small bright core in a soft glow, behind the glass and in front of the back panel
    float r2 = dot( vPool.xy, vPool.xy );
    if ( r2 >= 1.0 ) discard;
    float core = exp( -r2 * 30.0 );
    float soft = exp( -r2 * 5.5 ) * ( 1.0 - r2 );
    float inRoom = smoothstep( uFloorZ.x, uFloorZ.y, vStageZ ) * ( 1.0 - smoothstep( uFloorZ.z, uFloorZ.w, vStageZ ) );
    alpha = ( core + 0.3 * soft ) * vPool.z * inRoom;
    col = mix( uInner, uEmber, clamp( core * 1.4, 0.0, 1.0 ) );
  } else if ( vHalo.w > 0.5 ) {
    float r2 = dot( vPool.xy, vPool.xy );
    if ( r2 >= 1.0 ) discard;
    float fall = ( 1.0 - r2 );
    // the board ends at the back panel, and nothing low shows in front of the glass
    float onBoard = smoothstep( uFloorZ.x, uFloorZ.y, vStageZ ) * ( 1.0 - smoothstep( uFloorZ.z, uFloorZ.w, vStageZ ) );
    alpha = fall * fall * ( 0.35 + 0.65 * fall ) * vHalo.x * vPool.z * uPoolGain * onBoard;
    col = mix( uPoolCol, uEmber, ember * 0.5 );
  } else {
    vec3 N = normalize( vWorldNormal );
    vec3 V = normalize( cameraPosition - vWorldPos );
    float ndv = abs( dot( N, V ) );
    alpha = pow( ndv, uPower ) * vHalo.x * uGain * ( 1.0 + ember * uEmberGain );
    // the glow cools from mint to blue as it leaves the body (toward the shell's own edge)
    vec3 cool = mix( uOuter, uInner, smoothstep( 0.18, 0.72, ndv ) );
    col = mix( mix( uInner, cool, vHalo.z ), uEmber, ember * 0.6 );
  }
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

export function makeBodyMaterial(face: FaceLayout, planes: Plane[], walls: Vector4[]): ShaderMaterial {
  return new ShaderMaterial({
    name: "ember-body",
    vertexShader: BODY_VERTEX,
    fragmentShader: BODY_FRAGMENT,
    uniforms: {
      uWalls: { value: walls },
      uCore: { value: new Color(PALETTE.core) },
      uCoreTop: { value: new Color(PALETTE.coreTop) },
      uRim: { value: new Color(PALETTE.rim) },
      uRimPower: { value: 2.9 },
      uRimGain: { value: 0.95 },
      uEmber: { value: new Color(PALETTE.ember) },
      uEmberGain: { value: 0.5 },
      uHeartCol: { value: new Color(PALETTE.heart) },
      uHeartGain: { value: 0.3 },
      uHeartSize: { value: face.heartSize },
      uHeartBind: { value: face.heartBind.clone() },
      uHeartBone: { value: face.heartBone },
      uEarCol: { value: new Color(PALETTE.earInner) },
      uGlow: { value: 1 },
      uOpacity: { value: 0.66 },
      uHeadC: { value: face.headC.clone() },
      uHeadR: { value: face.headR.clone() },
      uEyeDir: { value: face.eyeDir.clone() },
      uEyeSize: { value: face.eyeSize.clone() },
      uEyeTilt: { value: face.eyeTilt },
      uGaze: { value: new Vector2(0, 0) },
      uLids: { value: new Vector4(0.1, 0, 0, 1) },
      uPupil: { value: new Vector2(0.11, 0.3) },
      uEyeGlow: { value: 1 },
      uEyeLo: { value: new Color(PALETTE.eyeLo) },
      uEyeHi: { value: new Color(PALETTE.eyeHi) },
      uEyeRing: { value: new Color(PALETTE.eyeRing) },
      uPupilCol: { value: new Color(PALETTE.pupil) },
      uNoseCol: { value: new Color(PALETTE.nose) },
      uNose: { value: face.nose.clone() },
    },
    // premultiplied "over": each fragment says how much of the background it covers
    transparent: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
    depthWrite: true,
    depthTest: true,
    side: FrontSide,
    clippingPlanes: planes,
  });
}

export function makeHaloMaterial(planes: Plane[], walls: Vector4[], floorY: number, poolFall: number, floorZ: Vector4): ShaderMaterial {
  return new ShaderMaterial({
    name: "ember-halo",
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    uniforms: {
      uWalls: { value: walls },
      uInner: { value: new Color(PALETTE.haloInner) },
      uOuter: { value: new Color(PALETTE.haloOuter) },
      uEmber: { value: new Color(PALETTE.ember) },
      uPoolCol: { value: new Color(PALETTE.pool) },
      uGain: { value: 0.34 },
      uPower: { value: 1.8 },
      uEmberGain: { value: 1.2 },
      uPoolGain: { value: 0.5 },
      uFloorY: { value: floorY },
      uPoolFall: { value: poolFall },
      uMote: { value: new Vector4(0, 0, 0, 0) },
      uFloorZ: { value: floorZ.clone() },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: BackSide,
    clippingPlanes: planes,
  });
}
