import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

export async function loadPresetHero(path, height) {
  const gltf = await loader.loadAsync(import.meta.env.BASE_URL + path);
  const root = new THREE.Group();
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model, true);
  const center = box.getCenter(new THREE.Vector3());
  const scale = height / (box.max.y - box.min.y);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('无效的角色尺寸');

  // Put the soles at the gameplay origin and preserve the original material.
  root.scale.setScalar(scale);
  const offset = new THREE.Group();
  offset.position.set(-center.x, -box.min.y, -center.z);
  root.add(offset);
  offset.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    if (clip.name === 'jump') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    actions[clip.name] = action;
  }
  const meshes = [];
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.frustumCulled = !mesh.isSkinnedMesh;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.part = mesh.material;
    mesh.userData.stage = 2;
    mesh.userData.vis0 = mesh.visible;
    meshes.push(mesh);
  });
  function dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    const textures = new Set();
    const geometries = new Set();
    const materials = new Set();
    for (const mesh of meshes) {
      geometries.add(mesh.geometry);
      for (const material of [].concat(mesh.userData.part)) {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
      if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
    }
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => {
      texture.dispose();
      texture.source.data?.close?.();
    });
  }
  return { root, mixer, actions, cur: null, scale, meshes, dispose };
}
