/**
 * The three materials (three draws):
 * - body: Lambert (so the stage lights give it form) with a small patch: per-vertex glow colour as
 *   emissive, a Fresnel rim, and alpha that is a little lower in the middle than at the rim;
 * - halo: additive back faces of an inflated shell, bright at the body's edge, fading to zero at
 *   its own edge (pow(|n·v|));
 * - face: unlit opaque vertex colours (eyes, pupils, catchlights, nose).
 * Every glow term is computed per surface point from normals and the view direction of the camera
 * drawing it; nothing reads the screen.
 */
import { AdditiveBlending, BackSide, Color, FrontSide, MeshBasicMaterial, MeshLambertMaterial, ShaderMaterial } from "three";
import { LOOK, PALETTE } from "./design";

export interface BodyUniforms {
  uGlowTint: { value: Color };
  uGlowLevel: { value: number };
  uRimColor: { value: Color };
  uRimLevel: { value: number };
  uRimPower: { value: number };
  uCoreAlpha: { value: number };
  uFade: { value: number };
}

export function makeBodyMaterial(): { material: MeshLambertMaterial; uniforms: BodyUniforms } {
  const uniforms: BodyUniforms = {
    uGlowTint: { value: new Color(1, 1, 1) },
    uGlowLevel: { value: LOOK.glowLevel },
    uRimColor: { value: new Color(PALETTE.rim) },
    uRimLevel: { value: LOOK.rimLevel },
    uRimPower: { value: LOOK.rimPower },
    uCoreAlpha: { value: LOOK.coreAlpha },
    uFade: { value: 1 },
  };
  const material = new MeshLambertMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    depthWrite: true,
    side: FrontSide,
  });
  material.name = "entry-a-body";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGhostGlow;")
      .replace("#include <color_vertex>", "#include <color_vertex>\n\tvGhostGlow = aGlow;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform vec3 uGlowTint;",
          "uniform float uGlowLevel;",
          "uniform vec3 uRimColor;",
          "uniform float uRimLevel;",
          "uniform float uRimPower;",
          "uniform float uCoreAlpha;",
          "uniform float uFade;",
          "varying vec3 vGhostGlow;",
        ].join("\n"),
      )
      .replace(
        "#include <emissivemap_fragment>",
        [
          "#include <emissivemap_fragment>",
          "\tfloat ghostNdv = clamp( abs( dot( normal, normalize( vViewPosition ) ) ), 0.0, 1.0 );",
          "\tfloat ghostRim = pow( 1.0 - ghostNdv, uRimPower );",
          "\ttotalEmissiveRadiance = vGhostGlow * uGlowTint * uGlowLevel + uRimColor * ( ghostRim * uRimLevel );",
          "\tdiffuseColor.a = uFade * mix( uCoreAlpha, 1.0, ghostRim );",
        ].join("\n"),
      );
  };
  return { material, uniforms };
}

export interface HaloUniforms {
  uColor: { value: Color };
  uStrength: { value: number };
  uPower: { value: number };
}

const HALO_VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vHaloNormal;
varying vec3 vHaloView;
void main() {
	#include <beginnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	vHaloNormal = transformedNormal;
	vHaloView = - mvPosition.xyz;
}
`;

const HALO_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform float uPower;
varying vec3 vHaloNormal;
varying vec3 vHaloView;
void main() {
	float ndv = abs( dot( normalize( vHaloNormal ), normalize( vHaloView ) ) );
	float a = pow( ndv, uPower ) * uStrength;
	gl_FragColor = vec4( uColor, a );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

export function makeHaloMaterial(): { material: ShaderMaterial; uniforms: HaloUniforms } {
  const uniforms: HaloUniforms = {
    uColor: { value: new Color(PALETTE.halo) },
    uStrength: { value: LOOK.haloStrength },
    uPower: { value: LOOK.haloPower },
  };
  const material = new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial["uniforms"],
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: BackSide,
  });
  material.name = "entry-a-halo";
  return { material, uniforms };
}

export function makeFaceMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: new Color(LOOK.eyeBright, LOOK.eyeBright, LOOK.eyeBright), vertexColors: true });
  material.name = "entry-a-face";
  return material;
}
