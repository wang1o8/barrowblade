import * as THREE from 'three';
import { attachCelOutline } from './outline';
import { createToonMaterial, makeFlatShaded } from './toonMaterial';

export interface ProceduralWeaponAsset {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds chunky, flat-shaded, cel-outlined procedural 3D weapon models.
 * Used identically in the player's hand and floating over Weapon Rack pedestals.
 */
export function buildProceduralWeaponMesh(
  weaponId: string,
  shadowTint: string
): ProceduralWeaponAsset {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const mat = (color: string, emissive?: string, emissiveIntensity = 0) => {
    const m = createToonMaterial({
      color,
      shadowTint,
      isActor: true,
      rimStrength: 0.35,
      emissive,
      emissiveIntensity,
    });
    disposables.push(m);
    return m;
  };

  if (weaponId === 'iron_sword') {
    const steel = mat('#CDD8E3');
    const guardMat = mat('#E0A43B');
    const gripMat = mat('#2F7CF6');

    const gripGeo = makeFlatShaded(new THREE.CylinderGeometry(0.055, 0.06, 0.28, 6));
    const pommelGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.085, 0));
    const guardGeo = makeFlatShaded(new THREE.BoxGeometry(0.42, 0.08, 0.12));
    const bladeGeo = makeFlatShaded(new THREE.BoxGeometry(0.16, 0.86, 0.06));
    const tipGeo = makeFlatShaded(new THREE.ConeGeometry(0.11, 0.24, 4));
    disposables.push(gripGeo, pommelGeo, guardGeo, bladeGeo, tipGeo);

    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.y = 0.05;
    attachCelOutline(grip, '#2F7CF6', 1.6);

    const pommel = new THREE.Mesh(pommelGeo, guardMat);
    pommel.position.y = -0.11;
    attachCelOutline(pommel, '#E0A43B', 1.5);

    const guard = new THREE.Mesh(guardGeo, guardMat);
    guard.position.y = 0.22;
    attachCelOutline(guard, '#E0A43B', 1.7);

    const blade = new THREE.Mesh(bladeGeo, steel);
    blade.position.y = 0.68;
    blade.castShadow = true;
    attachCelOutline(blade, '#CDD8E3', 1.8);

    const tip = new THREE.Mesh(tipGeo, steel);
    tip.position.y = 1.22;
    tip.rotation.y = Math.PI * 0.25;
    attachCelOutline(tip, '#CDD8E3', 1.8);

    group.add(grip, pommel, guard, blade, tip);
  } else if (weaponId === 'oak_spear') {
    const wood = mat('#8C5E3C');
    const brass = mat('#E0A43B');
    const tipSteel = mat('#C4D3E3');

    const shaftGeo = makeFlatShaded(new THREE.CylinderGeometry(0.045, 0.05, 1.55, 6));
    const collarGeo = makeFlatShaded(new THREE.CylinderGeometry(0.08, 0.075, 0.14, 6));
    const headGeo = makeFlatShaded(new THREE.ConeGeometry(0.14, 0.48, 4));
    disposables.push(shaftGeo, collarGeo, headGeo);

    const shaft = new THREE.Mesh(shaftGeo, wood);
    shaft.position.y = 0.45;
    shaft.castShadow = true;
    attachCelOutline(shaft, '#8C5E3C', 1.7);

    const collar = new THREE.Mesh(collarGeo, brass);
    collar.position.y = 1.22;
    attachCelOutline(collar, '#E0A43B', 1.6);

    const head = new THREE.Mesh(headGeo, tipSteel);
    head.position.y = 1.52;
    head.scale.set(1.0, 1.0, 0.55);
    head.castShadow = true;
    attachCelOutline(head, '#C4D3E3', 1.9);

    group.add(shaft, collar, head);
  } else if (weaponId === 'crag_hammer') {
    const haftMat = mat('#6E4A32');
    const stoneMat = mat('#7C8690');
    const runeMat = mat('#FF8A3D', '#FF7B4A', 0.45);

    const haftGeo = makeFlatShaded(new THREE.CylinderGeometry(0.06, 0.075, 1.15, 6));
    const headGeo = makeFlatShaded(new THREE.BoxGeometry(0.68, 0.42, 0.44));
    const bandGeo = makeFlatShaded(new THREE.BoxGeometry(0.24, 0.46, 0.48));
    disposables.push(haftGeo, headGeo, bandGeo);

    const haft = new THREE.Mesh(haftGeo, haftMat);
    haft.position.y = 0.35;
    haft.castShadow = true;
    attachCelOutline(haft, '#6E4A32', 1.8);

    const head = new THREE.Mesh(headGeo, stoneMat);
    head.position.y = 0.96;
    head.castShadow = true;
    attachCelOutline(head, '#7C8690', 2.1);

    const band = new THREE.Mesh(bandGeo, runeMat);
    band.position.y = 0.96;
    attachCelOutline(band, '#FF8A3D', 1.8);

    group.add(haft, head, band);
  } else if (weaponId === 'amber_pistol') {
    const stockMat = mat('#7A4F33');
    const brassMat = mat('#E5A93B');
    const barrelMat = mat('#545C66');

    const gripGeo = makeFlatShaded(new THREE.BoxGeometry(0.11, 0.3, 0.14));
    const bodyGeo = makeFlatShaded(new THREE.BoxGeometry(0.13, 0.14, 0.42));
    const barrelGeo = makeFlatShaded(new THREE.CylinderGeometry(0.065, 0.08, 0.46, 6));
    const muzzleGeo = makeFlatShaded(new THREE.CylinderGeometry(0.105, 0.075, 0.1, 6));
    disposables.push(gripGeo, bodyGeo, barrelGeo, muzzleGeo);

    const grip = new THREE.Mesh(gripGeo, stockMat);
    grip.position.set(0, 0.02, -0.06);
    grip.rotation.x = -0.35;
    attachCelOutline(grip, '#7A4F33', 1.7);

    const body = new THREE.Mesh(bodyGeo, stockMat);
    body.position.set(0, 0.16, 0.12);
    attachCelOutline(body, '#7A4F33', 1.7);

    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.21, 0.34);
    barrel.castShadow = true;
    attachCelOutline(barrel, '#545C66', 1.8);

    const muzzle = new THREE.Mesh(muzzleGeo, brassMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0.21, 0.56);
    attachCelOutline(muzzle, '#E5A93B', 1.7);

    group.add(grip, body, barrel, muzzle);
  } else if (weaponId === 'thorn_staff') {
    const wood = mat('#5A7346');
    const prong = mat('#445C36');
    const orbMat = mat('#4CE8FF', '#4CE8FF', 0.65);

    const shaftGeo = makeFlatShaded(new THREE.CylinderGeometry(0.045, 0.06, 1.38, 6));
    const prongGeo = makeFlatShaded(new THREE.ConeGeometry(0.075, 0.32, 5));
    const orbGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.18, 0));
    disposables.push(shaftGeo, prongGeo, orbGeo);

    const shaft = new THREE.Mesh(shaftGeo, wood);
    shaft.position.y = 0.45;
    shaft.castShadow = true;
    attachCelOutline(shaft, '#5A7346', 1.8);

    const pLeft = new THREE.Mesh(prongGeo, prong);
    pLeft.position.set(-0.14, 1.18, 0);
    pLeft.rotation.z = 0.38;
    attachCelOutline(pLeft, '#445C36', 1.5);

    const pRight = new THREE.Mesh(prongGeo, prong);
    pRight.position.set(0.14, 1.18, 0);
    pRight.rotation.z = -0.38;
    attachCelOutline(pRight, '#445C36', 1.5);

    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.set(0, 1.32, 0);
    orb.name = 'staffOrb';
    attachCelOutline(orb, '#4CE8FF', 1.8);

    group.add(shaft, pLeft, pRight, orb);
  }

  return {
    group,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
