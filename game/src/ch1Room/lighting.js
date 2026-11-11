import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";

export function createPracticalLighting(parent, definitions) {
  RectAreaLightUniformsLib.init();
  const group = new THREE.Group();
  group.name = "chapter-practical-lights";
  parent.add(group);
  const lights = definitions.map((def) => {
    let light;
    if (def.type === "area") {
      light = new THREE.RectAreaLight(def.color, def.intensity, def.width, def.height);
      light.position.fromArray(def.position);
      light.lookAt(new THREE.Vector3(...def.target));
    } else if (def.type === "spot") {
      light = new THREE.SpotLight(def.color, def.intensity, def.distance, def.angle, def.penumbra, 2);
      light.position.fromArray(def.position);
      light.target.position.fromArray(def.target);
      group.add(light.target);
      // One small local shadow map keeps light inside the desk's shaded head.
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.camera.near = 0.05;
      light.shadow.camera.far = def.distance;
      light.shadow.bias = -0.0002;
      light.shadow.normalBias = 0.015;
    } else {
      light = new THREE.PointLight(def.color, def.intensity, def.distance, 2);
      light.position.fromArray(def.position);
    }
    light.name = def.id;
    group.add(light);
    return light;
  });
  return {
    snapshot: () => lights.map((light, i) => ({
      id: light.name, type: light.type, kelvin: definitions[i].kelvin,
      intensity: light.intensity, position: light.position.toArray(),
    })),
    dispose() {
      lights.forEach((light) => light.dispose());
      group.removeFromParent();
    },
  };
}
