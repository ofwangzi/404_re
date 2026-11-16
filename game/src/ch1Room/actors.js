import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { NPCS, anchorFor, collide, DOOR } from "./layout.js";
import { chooseBehavior, desiredState, CHAT } from "./behaviors.js";
import { RESIDENT_HEIGHT, BASKET, modelPoint } from "./design.js";
import { createHandheld, gripHandheld } from "./handheld.js";
const loader = new GLTFLoader();
const lerpAngle = (a, b, k) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
export function createResidents(parent, initial, world, params, bubble) {
  let state = initial,
    time = 0,
    bigOwner = null,
    talking = null,
    followJumpAt = Infinity,
    lastFollow = -10;
  const enabled = params.get("npcai") !== "0";
  const people = NPCS.map((def, i) => {
    const anchor = anchorFor(def.id, state),
      group = new THREE.Group();
    group.position.set(anchor.x, 0, anchor.z);
    parent.add(group);
    const placeholder = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: "#bdbac0" });
    for (const [w, h, d, y] of [
      [0.45, 0.7, 0.3, 0.95],
      [0.34, 0.34, 0.34, 1.5],
      [0.35, 0.6, 0.28, 0.3],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.y = y;
      placeholder.add(m);
    }
    const labelCanvas = document.createElement("canvas");
    labelCanvas.width = 256;
    labelCanvas.height = 64;
    const labelContext = labelCanvas.getContext("2d");
    labelContext.fillStyle = "#3a3350";
    labelContext.fillRect(0, 0, 256, 64);
    labelContext.fillStyle = "#f8f3e6";
    labelContext.font = "28px sans-serif";
    labelContext.textAlign = "center";
    labelContext.fillText(def.name, 128, 42);
    const labelMap = new THREE.CanvasTexture(labelCanvas);
    labelMap.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelMap }));
    label.position.y = 2;
    label.scale.set(1.5, 0.375, 1);
    placeholder.add(label);
    group.add(placeholder);
    return {
      ...def,
      group,
      placeholder,
      anchor,
      yaw: anchor.yaw,
      mode: "ambient",
      act: null,
      history: [],
      next: 4 + i * 1.3,
      watchUntil: 0,
      lastChat: -20 + i * 2,
      greetAt: -20,
      near: false,
      rig: null,
      loaded: false,
      error: null,
      reactions: [],
      reaction: null,
      recordSpeed: 1,
    };
  });
  let disposed = false;
  const ready = Promise.all(
    people.map(async (p) => {
      try {
        const gltf = await loader.loadAsync(
          `${import.meta.env.BASE_URL}ch1/npc/${encodeURIComponent(p.file)}.glb`,
        );
        if (disposed) return;
        const model = gltf.scene,
          box = new THREE.Box3().setFromObject(model, true);
        let scale = RESIDENT_HEIGHT / (box.max.y - box.min.y);
        const pivot = new THREE.Group();
        pivot.rotation.y = 0;
        model.scale.setScalar(scale);
        pivot.add(model);
        p.group.add(pivot);
        p.placeholder.visible = false;
        const mixer = new THREE.AnimationMixer(model),
          actions = {};
        for (const clip of gltf.animations)
          actions[clip.name] = mixer.clipAction(clip);
        if (p.id === "zhang") {
          // Keep the phone's upper-body motion after opening, with standing legs.
          // The source phone clip is seated and otherwise hides him behind the counter.
          const phone = gltf.animations.find(
              (c) => c.name === "play_mobile_game",
            ),
            idle = gltf.animations.find((c) => c.name === "idle"),
            lower = (track) => /(hips|upleg|leg|foot|toe)/i.test(track.name);
          if (phone && idle) {
            const clip = new THREE.AnimationClip(
              "phone_standing",
              phone.duration,
              [
                ...phone.tracks.filter((t) => !lower(t)).map((t) => t.clone()),
                ...idle.tracks.filter(lower).map((t) => t.clone()),
              ],
            );
            actions.phone_standing = mixer.clipAction(clip);
          }
        }
        let hips, head, spine, rightArm, leftArm, leftHand, rightHand;
        model.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = o.receiveShadow = true;
            o.frustumCulled = false;
          }
          if (o.isBone) {
            if (/hips$/i.test(o.name)) hips = o;
            if (/head$/i.test(o.name)) head = o;
            if (/spine2$/i.test(o.name)) spine = o;
            if (/rightarm$/i.test(o.name)) rightArm = o;
            if (/leftarm$/i.test(o.name)) leftArm = o;
            if (/lefthand$/i.test(o.name)) leftHand = o;
            if (/righthand$/i.test(o.name)) rightHand = o;
          }
        });
        actions.idle?.play();
        mixer.update(0);
        model.updateMatrixWorld(true);
        const standing = new THREE.Box3().setFromObject(model, true);
        scale *= RESIDENT_HEIGHT / (standing.max.y - standing.min.y);
        model.scale.setScalar(scale);
        const baseHips = hips?.position.clone();
        if (hips) {
          model.position.x = -hips.position.x * scale;
          model.position.z = -hips.position.z * scale;
        }
        model.updateMatrixWorld(true);
        const grounded = new THREE.Box3().setFromObject(model, true);
        model.position.y -= grounded.min.y;
        p.rig = {
          model,
          pivot,
          mixer,
          actions,
          hips,
          baseHips,
          head,
          spine,
          rightArm,
          leftArm,
          leftHand,
          rightHand,
          restLeftArm: leftArm?.quaternion.clone(),
          restRightArm: rightArm?.quaternion.clone(),
          scale,
          height: grounded.max.y - grounded.min.y,
          clip: "idle",
          y: model.position.y,
        };
        if (p.id === "zhang") {
          p.handheld = createHandheld();
          p.group.add(p.handheld);
        }
        p.loaded = true;
        p.next = time + 1.5 + Math.random() * 2;
        if (p.id === "zhang" && !state.npcOpen.zhang)
          play(p, "play_mobile_game");
      } catch (e) {
        p.error = String(e);
        console.warn(`NPC ${p.name} 加载失败，保留占位`, e);
      }
    }),
  );
  function play(p, clip) {
    const r = p.rig;
    if (!r || r.clip === clip) return;
    const next = r.actions[clip] || r.actions.idle;
    if (!next) return;
    const old = r.actions[r.clip];
    next.reset().setEffectiveTimeScale(p.recordSpeed).fadeIn(0.3).play();
    old?.fadeOut(0.3);
    r.clip = next.getClip().name;
  }
  function cancel(p) {
    if (bigOwner === p.id) bigOwner = null;
    p.act = null;
    p.next = time + 2 + Math.random() * 2;
  }
  function start(p, act) {
    p.act = { ...act, start: time, origin: p.group.position.clone() };
    p.history.push(act.id);
    if (act.big) bigOwner = p.id;
    play(
      p,
      p.id === "zhang" && state.npcOpen.zhang && act.id === "phone"
        ? "phone_standing"
        : act.clip,
    );
    if (p.id === "zhang" && act.id === "phone" && !state.npcOpen.zhang)
      say(p, "🎮", true);
    if (p.id === "niel" && act.id === "door") say(p, "…", true);
    if (p.id === "zwhy" && act.id === "jump") say(p, "！", true);
  }
  function say(p, text, icon = false) {
    if (
      talking ||
      Math.hypot(
        p.group.position.x - lastPlayer.x,
        p.group.position.z - lastPlayer.z,
      ) > 6
    )
      return;
    if (!icon && time - p.lastChat < 20) return;
    if (bubble.show(p.id, text, icon, time)) {
      if (!icon) p.lastChat = time;
    }
  }
  let lastPlayer = { x: 0, z: 0 };
  function move(p, x, z, dt, speed = 1.2) {
    const dx = x - p.group.position.x,
      dz = z - p.group.position.z,
      d = Math.hypot(dx, dz);
    if (d < 0.02) return true;
    const step = Math.min(d, speed * dt),
      next = collide(
        p.group.position.x + (dx / d) * step,
        p.group.position.z + (dz / d) * step,
        world.obstacles.filter((b) => !(p.id === "zhang" && b.id === "bench")),
        0.32,
      );
    p.group.position.x = next.x;
    p.group.position.z = next.z;
    p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), dt * 8);
    return d <= step + 0.02;
  }
  function tick(dt, player) {
    time += dt;
    lastPlayer = player;
    if (time >= followJumpAt && !talking) {
      const p = people[2];
      if (
        Math.hypot(
          player.x - p.group.position.x,
          player.z - p.group.position.z,
        ) <= 6
      ) {
        if (bigOwner) {
          const owner = people.find((n) => n.id === bigOwner);
          if (owner.reaction) {
            owner.reactions.unshift(owner.reaction.type);
            owner.reaction = null;
            owner.group.rotation.z = 0;
          }
          cancel(owner);
        }
        cancel(p);
        start(p, { id: "follow", clip: "jump", duration: 1.2, big: true });
        lastFollow = time;
        say(p, "跳得挺高嘛。");
      }
      followJumpAt = Infinity;
    }
    for (const p of people) {
      if (!p.loaded && !p.error) continue;
      const pos = p.group.position,
        d = Math.hypot(player.x - pos.x, player.z - pos.z),
        open = state.npcOpen[p.id];
      if (p.shopClosed && d > 3.4) {
        p.shopClosed = false;
        p.reactions.push("shake");
      }
      if (d <= 6) p.watchUntil = time + 2;
      const mode = desiredState({
        talk: talking === p.id,
        distance: d,
        acting: !!p.act,
        watchUntil: p.watchUntil,
        time,
      });
      const sleepy = p.id === "zhang" && !open;
      if (!enabled) {
        p.mode = "ambient";
        play(p, "idle");
        p.rig?.mixer.update(dt);
        if (p.handheld) p.handheld.visible = false;
        continue;
      }
      const waiting =
        mode === "talk" ||
        ((mode === "engage" ||
          (p.id === "niel" && state.clearedStages.includes("1-3") && d <= 6)) &&
          !sleepy &&
          p.act?.id !== "follow" &&
          !p.reaction &&
          !p.reactions.length);
      if (waiting) cancel(p);
      if (waiting) {
        play(p, "idle");
        p.yaw = lerpAngle(
          p.yaw,
          Math.atan2(player.x - pos.x, player.z - pos.z),
          dt * (mode === "talk" ? 30 : 10),
        );
        if (p.id === "zwhy" && !open && mode !== "talk" && p.mode !== "engage")
          p.turnAwayUntil = time + 1;
        if (p.turnAwayUntil > time && mode !== "talk")
          p.yaw = lerpAngle(
            p.yaw,
            Math.atan2(player.x - pos.x, player.z - pos.z) + Math.PI,
            dt * 12,
          );
      } else if (p.reaction && !talking) {
        const r = p.reaction,
          elapsed = time - r.start;
        if (r.type === "open" && p.id === "zhang") {
          // Slide off the seat still seated, then round the bench end: standing
          // up in place or walking straight would pass through seat/backrest.
          const legs = [
            modelPoint("Bench", 0, 0, 0.55),
            modelPoint("Bench", 1.45, 0, 0.6),
            modelPoint("Stall", 2.2, 0, 0.9),
            modelPoint("Stall", 2.2, 0, -1.0),
            [p.anchor.x, 0, p.anchor.z],
          ];
          r.leg ??= 0;
          const done = r.leg >= legs.length,
            [lx, , lz] = legs[Math.min(r.leg, legs.length - 1)];
          play(p, done ? "idle" : r.leg === 0 ? "play_mobile_game" : "walk");
          if (!done && move(p, lx, lz, dt)) r.leg++;
          // End the relocation once he reaches the post, not on a fixed clock.
          if (done) r.duration = Math.min(r.duration, elapsed + 0.05);
          world.cloth.visible = elapsed < 0.7;
        } else if (r.type === "open" && p.id === "niel") {
          play(p, "walk");
          move(p, p.anchor.x, p.anchor.z, dt);
        } else if (r.type === "ending") {
          play(p, "idle");
          p.yaw = lerpAngle(
            p.yaw,
            Math.atan2(DOOR.x - pos.x, DOOR.z - pos.z),
            dt * 8,
          );
        } else if (r.type === "open" && p.id === "zwhy") play(p, "jump");
        else {
          play(p, "idle");
          p.group.rotation.z = Math.sin(elapsed * 7) * 0.04;
        }
        if (elapsed > r.duration) {
          p.group.rotation.z = 0;
          p.reaction = null;
          if (bigOwner === p.id) bigOwner = null;
          p.next = time + 2;
        }
      } else if (!p.act && p.reactions.length && !bigOwner && !talking) {
        const type = p.reactions.shift();
        p.reaction = {
          type,
          start: time,
          duration: type === "open" ? (p.id === "zhang" ? 12 : 3) : 1.3,
        };
        bigOwner = p.id;
        say(p, type === "ending" ? "！" : p.id === "zhang" ? "$" : "！", true);
      } else if (!p.act && time >= p.next && !talking) {
        const act = chooseBehavior(
          p.id,
          open,
          p.history,
          Math.random,
          state.clearedStages.includes("1-3"),
        );
        if (
          (!act.big || !bigOwner) &&
          !people.some((other) => other !== p && other.act?.clip === act.clip)
        )
          start(p, act);
      }
      if (p.act && mode !== "talk") {
        const a = p.act,
          t = time - a.start,
          u = Math.min(1, t / a.duration);
        if (a.move && t < a.duration) {
          if (a.id === "lap") {
            const angle = u * Math.PI * 2;
            move(
              p,
              p.anchor.x + Math.cos(angle) * 1.0,
              p.anchor.z + Math.sin(angle) * 1.0,
              dt,
              1.2,
            );
          }
          if (a.id === "sprint")
            move(
              p,
              p.anchor.x,
              p.anchor.z + (u < 0.5 ? -0.9 : 0),
              dt,
              u < 0.5 ? 2.5 : 1.2,
            );
          if (a.id === "pace" || a.id === "stock")
            move(
              p,
              p.anchor.x +
                Math.sin(u * Math.PI * 2) * (a.id === "pace" ? 0.9 : 0.5),
              p.anchor.z,
              dt,
            );
        }
        if (a.id === "door")
          p.yaw = lerpAngle(
            p.yaw,
            Math.atan2(DOOR.x - pos.x, DOOR.z - pos.z),
            dt * 5,
          );
        if (a.id === "shot")
          p.yaw = lerpAngle(
            p.yaw,
            Math.atan2(BASKET[0] - pos.x, BASKET[2] - pos.z),
            dt * 6,
          );
        if (a.id === "files")
          p.yaw = lerpAngle(
            p.yaw,
            Math.atan2(
              world.workstation.x - pos.x,
              world.workstation.z - pos.z,
            ),
            dt * 5,
          );
        if (a.id === "turn")
          p.yaw = lerpAngle(
            p.yaw,
            p.anchor.yaw + 0.4 * Math.sin(t * 2),
            dt * 6,
          );
        if (t >= a.duration) {
          if (a.id === "shot") say(p, "又没进。");
          if (a.id === "lap" && open) say(p, "巡查完毕，一切正常。");
          if (
            a.move &&
            Math.hypot(pos.x - p.anchor.x, pos.z - p.anchor.z) > 0.08
          ) {
            play(p, "walk");
            move(p, p.anchor.x, p.anchor.z, dt);
          } else cancel(p);
        }
      }
      if (!p.act && !p.reaction && mode !== "talk" && mode !== "engage") {
        // Plain idle between activities: the at-ease / look-around clips read as
        // random spinning poses when played ambient on every resident.
        play(p, sleepy ? "play_mobile_game" : "idle");
        p.yaw = lerpAngle(p.yaw, p.anchor.yaw, dt * 3);
      }
      if (d <= 6 && !p.near && time - p.greetAt >= 15) {
        p.greetAt = time;
        if (open && ["zhang", "kezi"].includes(p.id))
          say(p, p.id === "zhang" ? "$" : "！", true);
        if (!open && p.id === "kezi") say(p, "…", true);
      }
      if (p.id === "zhang" && open && d <= 6 && p.act?.id === "phone") {
        cancel(p);
        play(p, "idle");
      }
      p.near = d <= 6;
      p.mode = mode;
      p.group.rotation.y = p.yaw;
      const r = p.rig;
      if (r) {
        r.mixer.update(dt * p.recordSpeed);
        if (r.hips) {
          r.hips.position.x = r.baseHips.x;
          r.hips.position.z = r.baseHips.z;
        }
        // The source dribble clip flares the arms out to a T-pose on guard
        // frames; pull them back toward the idle rest orientation so it reads
        // as dribbling, not flailing.
        if (p.id === "niel" && r.clip === "crossover_dribble") {
          if (r.leftArm && r.restLeftArm)
            r.leftArm.quaternion.slerp(r.restLeftArm, 0.7);
          if (r.rightArm && r.restRightArm)
            r.rightArm.quaternion.slerp(r.restRightArm, 0.7);
        }
        if (r.spine)
          r.spine.scale.y =
            1 + Math.sin(time * 1.8 + people.indexOf(p)) * 0.008;
        if (r.head && mode === "watch" && !sleepy) {
          const delta = Math.atan2(
            Math.sin(Math.atan2(player.x - pos.x, player.z - pos.z) - p.yaw),
            Math.cos(Math.atan2(player.x - pos.x, player.z - pos.z) - p.yaw),
          );
          r.head.rotation.y +=
            THREE.MathUtils.clamp(delta, -Math.PI / 3, Math.PI / 3) * 0.5;
          if (r.spine)
            r.spine.rotation.y +=
              THREE.MathUtils.clamp(delta, -Math.PI / 4, Math.PI / 4) * 0.5;
        }
        if (p.reaction?.type === "tint") {
          const wave = Math.sin((time - p.reaction.start) * Math.PI * 2);
          if (p.id === "niel" && r.head) r.head.rotation.z += wave * 0.12;
          if (p.id === "zhang" && r.rightArm)
            r.rightArm.rotation.z += wave * 0.25;
          if (p.id === "zwhy" && r.rightArm)
            r.rightArm.rotation.y += 0.5 + wave * 0.15;
          if (p.id === "kezi") {
            if (r.rightArm) r.rightArm.rotation.x += wave * 0.3;
            if (r.leftArm) r.leftArm.rotation.x -= wave * 0.3;
          }
        }
        if (p.reaction?.type === "shake" && r.head)
          r.head.rotation.y +=
            Math.sin((time - p.reaction.start) * Math.PI * 4) * 0.22;
        if (p.handheld)
          gripHandheld(
            p.handheld,
            r,
            r.clip === "play_mobile_game" || r.clip === "phone_standing",
          );
        // Mobile-game clip has a seated lower-body pose in this asset.
      }
      if (d <= 6 && !talking && time - p.lastChat >= 20) {
        let text =
          CHAT[p.id][open ? "open" : "closed"][
            Math.floor(
              Math.random() * CHAT[p.id][open ? "open" : "closed"].length,
            )
          ];
        if (p.id === "niel" && state.clearedStages.includes("1-3"))
          text = "尽头那东西还在等。";
        if (
          p.id === "niel" &&
          state.clearedStages.includes("1-1") &&
          text === "门不会自己回来的。"
        )
          text = "……";
        if (p.id === "kezi" && text.includes("八千步") && p.act?.id !== "lap")
          text = "还没到办理时间。";
        if (p.id === "kezi" && text.includes("巡查完毕") && p.act?.id !== "lap")
          text = "材料带齐了吗？";
        say(p, text);
      }
    }
    const n = people[0],
      a = n.act,
      t = a ? time - a.start : 0;
    world.ball.position.set(
      n.group.position.x - 0.55,
      0.31,
      n.group.position.z + 0.4,
    );
    if (a?.id === "dribble")
      world.ball.position.y = 0.31 + Math.abs(Math.sin(t * 6)) * 1.25;
    if (a?.id === "shot") {
      if (t < 1.4) {
        const u = t / 1.4;
        world.ball.position.set(
          THREE.MathUtils.lerp(n.group.position.x, BASKET[0], u),
          THREE.MathUtils.lerp(2.1, BASKET[1], u) + Math.sin(u * Math.PI) * 1.3,
          THREE.MathUtils.lerp(n.group.position.z, BASKET[2], u),
        );
      } else if (t < 2.2) {
        const u = (t - 1.4) / 0.8;
        world.ball.position.set(
          BASKET[0],
          THREE.MathUtils.lerp(BASKET[1], 0.31, u * u),
          BASKET[2],
        );
      } else {
        const u = Math.min(1, (t - 2.2) / 1.8);
        world.ball.position.set(
          THREE.MathUtils.lerp(BASKET[0], n.group.position.x - 0.55, u),
          0.31,
          THREE.MathUtils.lerp(BASKET[2], n.group.position.z + 0.4, u),
        );
      }
    }
    bubble.tick(time, people, player, !!talking);
  }
  function apply(next) {
    const old = state;
    state = next;
    for (const p of people) {
      p.anchor = anchorFor(p.id, next);
      cancel(p);
      if (p.id === "zwhy") p.recordSpeed = next.record < 90 ? 1.3 : 1;
    }
  }
  return {
    people,
    ready,
    tick,
    apply,
    shopClosed() {
      people[1].shopClosed = true;
    },
    enqueue(events) {
      if (!enabled) return;
      for (const e of events) {
        const p = people.find((p) => p.id === e.id);
        p.reactions.push(e.type);
        if (e.type === "open" && e.id === "zhang") {
          const a = NPCS[1];
          p.group.position.set(a.x, 0, a.z);
          world.cloth.visible = true;
        }
      }
    },
    setTalking(id) {
      talking = id;
      bubble.hide();
      if (id) {
        const p = people.find((p) => p.id === id);
        cancel(p);
        if (p.reaction) {
          p.reactions.unshift(p.reaction.type);
          p.reaction = null;
        }
        play(p, "idle");
      }
    },
    jump() {
      if (
        enabled &&
        state.npcOpen.zwhy &&
        time - lastFollow >= 3 &&
        followJumpAt === Infinity
      )
        followJumpAt = time + 0.3;
    },
    get bigOwner() {
      return bigOwner;
    },
    dispose() {
      disposed = true;
      people.forEach((p) => {
        p.rig?.mixer.stopAllAction();
        p.group.removeFromParent();
        p.group.traverse((o) => {
          o.geometry?.dispose();
          if (o.material)
            for (const m of [].concat(o.material)) {
              Object.values(m).forEach((v) => v?.isTexture && v.dispose());
              m.dispose();
            }
          if (o.isSkinnedMesh) o.skeleton.dispose();
        });
      });
    },
  };
}
