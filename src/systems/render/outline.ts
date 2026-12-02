import * as THREE from 'three';

const _baseCol = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };

/**
 * ART BIBLE: base color darkened 55% and slightly hue-shifted (never pure black #000000).
 */
export function computeOutlineColor(baseColor: string | number): THREE.Color {
  _baseCol.set(baseColor);
  _baseCol.getHSL(_hsl);
  // Shift hue slightly toward cool violet/teal (-0.04) and darken luminance by 55%
  const shiftedH = (_hsl.h + 0.96) % 1.0;
  const darkenedL = Math.max(0.06, _hsl.l * 0.45);
  const sat = Math.min(0.65, _hsl.s * 0.85 + 0.08);
  return new THREE.Color().setHSL(shiftedH, sat, darkenedL);
}

/**
 * Welds vertex normals by spatial position so flat-shaded low-poly meshes get
 * watertight inverted-hull outlines without corner seams splitting open.
 */
export function buildWatertightOutlineGeometry(
  sourceGeo: THREE.BufferGeometry
): THREE.BufferGeometry {
  const geo = sourceGeo.clone();
  const pos = geo.attributes.position;
  if (!pos) return geo;

  // Ensure vertex normals exist
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  const norm = geo.attributes.normal;

  const accum = new Map<string, [number, number, number]>();
  const count = pos.count;

  for (let i = 0; i < count; i++) {
    const x = Math.round(pos.getX(i) * 1000);
    const y = Math.round(pos.getY(i) * 1000);
    const z = Math.round(pos.getZ(i) * 1000);
    const key = `${x},${y},${z}`;
    const entry = accum.get(key);
    if (entry) {
      entry[0] += norm.getX(i);
      entry[1] += norm.getY(i);
      entry[2] += norm.getZ(i);
    } else {
      accum.set(key, [norm.getX(i), norm.getY(i), norm.getZ(i)]);
    }
  }

  const smoothNormals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = Math.round(pos.getX(i) * 1000);
    const y = Math.round(pos.getY(i) * 1000);
    const z = Math.round(pos.getZ(i) * 1000);
    const key = `${x},${y},${z}`;
    const entry = accum.get(key)!;
    const len = Math.hypot(entry[0], entry[1], entry[2]) || 1;
    smoothNormals[i * 3] = entry[0] / len;
    smoothNormals[i * 3 + 1] = entry[1] / len;
    smoothNormals[i * 3 + 2] = entry[2] / len;
  }

  geo.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothNormals, 3));
  return geo;
}

export function createOutlineMaterial(
  baseColor: string | number,
  thicknessPx = 2.0
): THREE.ShaderMaterial {
  const outlineCol = computeOutlineColor(baseColor);
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: outlineCol },
        // Convert pixel-equivalent weight to clip-space extrusion scaled by distance
        uThickness: { value: thicknessPx * 0.0022 },
      },
    ]),
    vertexShader: `
      attribute vec3 aSmoothNormal;
      uniform float uThickness;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec3 viewNormal = normalize(normalMatrix * aSmoothNormal);
        // Scale extrusion with distance from camera (clamped so outlines stay crisp)
        float distScale = clamp(-mvPosition.z * 0.058, 0.55, 2.4);
        mvPosition.xyz += viewNormal * (uThickness * distScale * 18.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <fog_fragment>
      }
    `,
    side: THREE.BackSide,
    fog: true,
    depthWrite: true,
  });
}

export function attachCelOutline(
  mesh: THREE.Mesh,
  baseColor: string | number,
  thicknessPx = 2.0
): THREE.Mesh {
  const outlineGeo = buildWatertightOutlineGeometry(mesh.geometry);
  const outlineMat = createOutlineMaterial(baseColor, thicknessPx);
  const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.raycast = () => {};
  mesh.add(outlineMesh);
  return outlineMesh;
}
