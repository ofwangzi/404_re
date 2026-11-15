import * as THREE from "three";

// A landscape handheld console (screen + d-pad + face buttons) sized to the
// resident's two-hand grip. The screen is a tiny canvas "game" so it reads as a
// device rather than a blank slab.
function screenTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 80;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.fillStyle = "#0b1030";
  g.fillRect(0, 0, 128, 80);
  // starfield
  g.fillStyle = "#39406e";
  for (let i = 0; i < 26; i++)
    g.fillRect((i * 37) % 128, (i * 23) % 60, 2, 2);
  // ground
  g.fillStyle = "#2c8f5a";
  g.fillRect(0, 66, 128, 14);
  g.fillStyle = "#1d6b41";
  for (let x = 0; x < 128; x += 8) g.fillRect(x, 66, 4, 3);
  // pipes / blocks
  g.fillStyle = "#c8563c";
  g.fillRect(30, 50, 10, 16);
  g.fillRect(78, 42, 10, 24);
  // player
  g.fillStyle = "#ffd23e";
  g.fillRect(52, 56, 8, 10);
  g.fillStyle = "#20242e";
  g.fillRect(54, 58, 2, 2);
  // hud
  g.fillStyle = "#e8ecff";
  g.font = "8px monospace";
  g.fillText("SCORE 0404", 4, 10);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createHandheld() {
  const group = new THREE.Group();
  group.name = "zhang-handheld";
  const shell = new THREE.MeshStandardMaterial({
    color: "#3a3f4d",
    roughness: 0.55,
    metalness: 0.1,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: "#20242e",
    roughness: 0.5,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.03), shell);
  body.castShadow = true;
  group.add(body);
  // rounded grip ends
  for (const x of [-0.21, 0.21]) {
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12),
      shell,
    );
    grip.rotation.x = Math.PI / 2;
    grip.position.x = x;
    group.add(grip);
  }
  const tex = screenTexture();
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.085),
    new THREE.MeshStandardMaterial({
      map: tex,
      emissive: "#ffffff",
      emissiveMap: tex,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    }),
  );
  screen.position.set(0, 0.005, 0.016);
  group.add(screen);
  // d-pad (left)
  const dpadH = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.015, 0.008), dark);
  dpadH.position.set(-0.15, 0, 0.016);
  const dpadV = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.045, 0.008), dark);
  dpadV.position.set(-0.15, 0, 0.016);
  group.add(dpadH, dpadV);
  // face buttons (right)
  for (const [dx, dy, color] of [
    [0, 0.02, "#d84a4a"],
    [0.02, 0, "#e8b23e"],
    [0, -0.02, "#4a9ad8"],
    [-0.02, 0, "#5ad86a"],
  ]) {
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.008, 10),
      new THREE.MeshStandardMaterial({ color, roughness: 0.4 }),
    );
    b.rotation.x = Math.PI / 2;
    b.position.set(0.15 + dx, dy, 0.016);
    group.add(b);
  }
  group.visible = false;
  return group;
}

// Place the console between the two hands, screen tilted toward the head, only
// while a phone clip is playing. World-space grip keeps it seated in both palms
// across the seated and standing phone poses.
const _l = new THREE.Vector3(),
  _r = new THREE.Vector3(),
  _h = new THREE.Vector3(),
  _mid = new THREE.Vector3();
export function gripHandheld(prop, rig, active) {
  prop.visible = !!(active && rig?.leftHand && rig?.rightHand && rig?.head);
  if (!prop.visible) return;
  rig.leftHand.getWorldPosition(_l);
  rig.rightHand.getWorldPosition(_r);
  rig.head.getWorldPosition(_h);
  _mid.addVectors(_l, _r).multiplyScalar(0.5);
  _mid.lerp(_h, 0.12);
  prop.parent.updateWorldMatrix(true, false);
  prop.position.copy(prop.parent.worldToLocal(_mid.clone()));
  prop.lookAt(_h);
  // Keep the screen near-horizontal (facing up) so the overhead game camera and
  // his downward gaze both catch it; a steeper tilt turns it edge-on in play view.
  prop.rotateX(-0.35);
}