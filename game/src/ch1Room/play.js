import * as THREE from "three";
import { buildWorld } from "./world.js";
import { createResidents } from "./actors.js";
import { createRoomUI } from "./ui.js";
import {
  previewState,
  completeStage,
  pendingReactions,
  OWNER,
} from "./state.js";
import { CONTROL, SPAWN, DOOR, NPCS, collide, anchorFor } from "./layout.js";
import { linesFor, endingLines } from "./dialogue.js";
import { PLAYER_SCALE } from "./design.js";

export function mountChapterRoom({
  scene,
  camera,
  params,
  heroGroup,
  initial,
  onSave,
  isPaused,
  sensitivity = () => 1,
}) {
  const preview = ["open", "tint", "stage", "niel"].some((k) => params.has(k));
  let state = previewState(initial, params),
    speed = 0,
    vy = 0,
    yaw = 0,
    drag = null,
    jumpStarted = false,
    activeNpc = null,
    selectedStage = null;
  const reactionKey = `ch1-preview-reactions:${["stage", "open", "tint"].map((k) => params.get(k) || "").join("|")}`;
  if (preview) {
    try {
      state.seen = [
        ...new Set([
          ...state.seen,
          ...JSON.parse(sessionStorage.getItem(reactionKey) || "[]"),
        ]),
      ];
    } catch {
      /* An invalid debug cache should not prevent play. */
    }
  }
  const keys = new Set(),
    world = buildWorld(scene, state),
    ui = createRoomUI(camera),
    cast = createResidents(world.group, state, world, params, ui.bubble);
  const position = heroGroup.position;
  const previousHeroScale = heroGroup.scale.clone();
  heroGroup.scale.multiplyScalar(PLAYER_SCALE);
  position.set(SPAWN.x, 0, SPAWN.z);
  heroGroup.rotation.y = Math.PI;
  const abort = new AbortController(),
    listen = (target, type, fn, opts = {}) =>
      target.addEventListener(type, fn, { ...opts, signal: abort.signal });
  const debugRanges = [];
  let hidden = false,
    debug = null;
  if (params.get("npcdebug") === "1") {
    debug = document.createElement("pre");
    debug.className = "ch1-debug";
    ui.root.append(debug);
    for (const p of cast.people)
      for (const [r, color] of [
        [p.radius, 0xffff00],
        [3.4, 0xff9999],
        [6, 0x99ffff],
      ]) {
        const points = Array.from(
          { length: 65 },
          (_, i) =>
            new THREE.Vector3(
              Math.cos((i / 64) * Math.PI * 2) * r,
              0.025,
              Math.sin((i / 64) * Math.PI * 2) * r,
            ),
        );
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(points),
          new THREE.LineBasicMaterial({ color }),
        );
        line.position.set(p.x, 0, p.z);
        debugRanges.push({ line, p, activity: r === p.radius });
        world.group.add(line);
      }
  }
  function persist() {
    if (!preview) onSave?.(state);
  }
  function queueReactions() {
    if (params.get("npcai") === "0") return;
    const events = pendingReactions(state);
    cast.enqueue(events);
    events.forEach((e) => state.seen.push(e.key));
    if (preview)
      sessionStorage.setItem(
        reactionKey,
        JSON.stringify(state.seen.filter((k) => k.startsWith("reaction:"))),
      );
    persist();
  }
  function mark(key) {
    if (key && !state.seen.includes(key)) {
      state.seen.push(key);
      persist();
    }
  }
  function close() {
    ui.close();
    cast.setTalking(null);
    activeNpc = null;
    keys.clear();
  }
  function dialogue(title, lines, done) {
    let index = 0;
    const next = () => {
      index++;
      if (index >= lines.length) done();
      else render();
    };
    const render = () =>
      ui.show(
        title,
        lines[index],
        [
          { label: index === lines.length - 1 ? "继续" : "下一句", run: next },
          { label: "跳过对话", run: done },
        ],
        done,
      );
    render();
  }
  function enterStage(stage) {
    selectedStage = stage;
    state.returnNpcId = OWNER[stage];
    persist();
    ui.transition();
    ui.show(
      stage,
      "关卡尚未实装。",
      [
        {
          label: "返回房间",
          run: () => {
            returnToNpc(OWNER[stage]);
            close();
          },
        },
      ],
      () => {
        returnToNpc(OWNER[stage]);
        close();
      },
    );
  }
  function options(id) {
    if (!state.npcOpen[id]) return close();
    if (id === "zhang") {
      const leave = () => {
        cast.shopClosed();
        close();
      };
      return ui.show(
        "老张的摊位",
        "商店与合成尚未实装。",
        [{ label: "返回", run: leave }],
        leave,
      );
    }
    const stages = state.unlockedStages.filter((s) => OWNER[s] === id);
    ui.show(
      NPCS.find((p) => p.id === id).name,
      "选择关卡。",
      [
        ...stages.map((s) => ({
          label: `${s}${state.clearedStages.includes(s) ? " · 再打一次" : ""}`,
          run: () => enterStage(s),
        })),
        { label: "取消", run: close },
      ],
      close,
    );
  }
  function interact(id) {
    if (ui.modal || isPaused() || hidden) return;
    keys.clear();
    ui.bubble.hide();
    if (id === "door")
      return ui.show(
        "灰门框",
        state.doorState === "ch2" ? "第二章未实装。" : "此处暂无内容。",
        [{ label: "返回", run: close }],
        close,
      );
    const p = cast.people.find((p) => p.id === id);
    if (!p) return;
    activeNpc = id;
    cast.setTalking(id);
    const entry = linesFor(id, state);
    dialogue(p.name, entry.lines, () => {
      mark(entry.key);
      options(id);
    });
  }
  function nearest() {
    let nearest = {
      id: "door",
      distance: Math.hypot(position.x - DOOR.x, position.z - DOOR.z),
    };
    for (const p of cast.people) {
      const distance = Math.hypot(
        position.x - p.group.position.x,
        position.z - p.group.position.z,
      );
      if (distance < nearest.distance) nearest = { id: p.id, distance };
    }
    return nearest.distance <= CONTROL.interact ? nearest : null;
  }
  function returnToNpc(id) {
    const p = cast.people.find((p) => p.id === id);
    if (!p) return;
    const a = anchorFor(id, state),
      dx = SPAWN.x - a.x,
      dz = SPAWN.z - a.z,
      d = Math.hypot(dx, dz);
    const point = collide(
      a.x + (dx / d) * 1.5,
      a.z + (dz / d) * 1.5,
      world.obstacles,
    );
    position.set(point.x, 0, point.z);
    vy = 0;
    heroGroup.rotation.y = Math.atan2(a.x - point.x, a.z - point.z);
    p.yaw = Math.atan2(
      point.x - p.group.position.x,
      point.z - p.group.position.z,
    );
  }
  function settle(stage, seconds) {
    const next = completeStage(state, stage, seconds);
    if (next === state) return false;
    state = next;
    world.apply(state);
    cast.apply(state);
    queueReactions();
    returnToNpc(OWNER[stage]);
    close();
    if (stage === "1-B" && !state.seen.includes("ending"))
      dialogue("第一章", endingLines(state), () => {
        mark("ending");
        close();
      });
    return true;
  }
  listen(window, "keydown", (e) => {
    if (isPaused() || hidden || ui.modal) return;
    if (
      [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Space",
        "KeyE",
      ].includes(e.code)
    )
      e.preventDefault();
    if (e.repeat && ["Space", "KeyE"].includes(e.code)) return;
    keys.add(e.code);
    if (e.code === "Space" && position.y <= 0.001) {
      vy = CONTROL.jump;
      jumpStarted = true;
      cast.jump();
    }
    if (e.code === "KeyE") {
      const near = nearest();
      if (near) interact(near.id);
    }
  });
  listen(window, "keyup", (e) => keys.delete(e.code));
  listen(window, "blur", () => {
    keys.clear();
    drag = null;
  });
  const canvas = document.getElementById("gl");
  listen(canvas, "pointerdown", (e) => {
    if (!isPaused() && !ui.modal && !hidden) drag = { x: e.clientX, yaw };
  });
  listen(window, "pointerup", () => (drag = null));
  listen(window, "pointermove", (e) => {
    if (drag && !isPaused() && !ui.modal)
      yaw = THREE.MathUtils.clamp(
        drag.yaw - (e.clientX - drag.x) * 0.004 * sensitivity(),
        -CONTROL.yaw,
        CONTROL.yaw,
      );
  });
  function tick(dt) {
    if (hidden) return;
    speed = 0;
    if (!ui.modal) {
      let x =
          Number(keys.has("KeyD") || keys.has("ArrowRight")) -
          Number(keys.has("KeyA") || keys.has("ArrowLeft")),
        z =
          Number(keys.has("KeyS") || keys.has("ArrowDown")) -
          Number(keys.has("KeyW") || keys.has("ArrowUp"));
      const len = Math.hypot(x, z);
      if (len) {
        x /= len;
        z /= len;
        const dx = x * Math.cos(yaw) + z * Math.sin(yaw),
          dz = z * Math.cos(yaw) - x * Math.sin(yaw);
        const blockers = [
          ...world.obstacles,
          ...cast.people.map((p) => ({
            x: p.group.position.x,
            z: p.group.position.z,
            w: 0.8,
            d: 0.8,
          })),
        ];
        const next = collide(
          position.x + dx * CONTROL.speed * dt,
          position.z + dz * CONTROL.speed * dt,
          blockers,
        );
        speed = Math.hypot(next.x - position.x, next.z - position.z) / dt;
        position.x = next.x;
        position.z = next.z;
        heroGroup.rotation.y = Math.atan2(dx, dz);
      }
    }
    if (position.y > 0 || vy > 0) {
      vy -= CONTROL.gravity * dt;
      position.y = Math.max(0, position.y + vy * dt);
      if (!position.y) vy = 0;
    }
    cast.tick(dt, position);
    for (const { line, p, activity } of debugRanges) {
      line.position.x = activity ? p.anchor.x : p.group.position.x;
      line.position.z = activity ? p.anchor.z : p.group.position.z;
    }
    if (!params.has("camfree")) {
      const overview = params.get("view") === "overview",
        dist = (overview ? 41.5 : 40) * Math.max(1, 1.15 / camera.aspect),
        pitch = overview ? 0.5 : 0.48,
        target = new THREE.Vector3(
          overview ? 0 : position.x * 0.14,
          1.05,
          overview ? -0.4 : position.z * 0.14 - 0.5,
        );
      camera.fov = 18;
      camera.updateProjectionMatrix();
      camera.position
        .copy(target)
        .add(
          new THREE.Vector3(
            Math.sin(yaw) * Math.cos(pitch),
            Math.sin(pitch),
            Math.cos(yaw) * Math.cos(pitch),
          ).multiplyScalar(dist),
        );
      camera.lookAt(target);
    }
    const near = nearest();
    ui.prompt(
      !ui.modal && near
        ? near.id === "door"
          ? state.doorState === "ch2"
            ? "[E] 下一章"
            : "[E] 此处暂无内容。"
          : `[E] ${NPCS.find((p) => p.id === near.id).name} · ${state.npcOpen[near.id] ? (near.id === "zhang" ? "商店" : "进入关卡") : "还没开"}`
        : null,
    );
    if (debug)
      debug.textContent = cast.people
        .map(
          (p) =>
            `${p.name}: ${p.mode} / ${p.act?.id || p.reaction?.type || "idle"} (${p.group.position.x.toFixed(1)},${p.group.position.z.toFixed(1)})`,
        )
        .join("\n");
  }
  if (state.returnNpcId) returnToNpc(state.returnNpcId);
  queueReactions();
  // Opening text appears once; debug review views remain unobstructed.
  if (!params.has("ch1room") && !state.seen.includes("arrival")) {
    ui.transition();
    dialogue("正在载入测试场景……", ["测试玩家已就位。"], () => {
      mark("arrival");
      close();
    });
  }
  const api = {
    tick,
    speed: () => speed,
    air: () => position.y > 0,
    consumeJump() {
      const j = jumpStarted;
      jumpStarted = false;
      return j;
    },
    get modal() {
      return ui.modal;
    },
    pause() {
      keys.clear();
      drag = null;
      ui.root.hidden = isPaused();
    },
    setVisible(v) {
      hidden = !v;
      ui.root.hidden = !v || isPaused();
    },
    dispose() {
      heroGroup.scale.copy(previousHeroScale);
      abort.abort();
      ui.dispose();
      cast.dispose();
      world.dispose();
    },
    ready: Promise.all([cast.ready, world.ready]),
    // Debug-only interface for acceptance and future 2D settlement integration.
    snapshot: () => ({
      state: structuredClone(state),
      appearance: world.appearance(),
      player: position.toArray(),
      bigOwner: cast.bigOwner,
      npcs: cast.people.map((p) => ({
        id: p.id,
        loaded: p.loaded,
        error: p.error,
        mode: p.mode,
        action: p.act?.id,
        reaction: p.reaction?.type || null,
        big: !!(p.act?.big || p.reaction),
        anchor: { ...p.anchor },
        position: p.group.position.toArray(),
        height: p.rig?.height || null,
        clip: p.rig?.clip || null,
        head:
          p.rig?.head?.getWorldPosition(new THREE.Vector3()).toArray() || null,
        clips: Object.keys(p.rig?.actions || {}),
        history: p.history.slice(),
      })),
    }),
    inspectHeadVisibility() {
      scene.updateMatrixWorld(true);
      const environment = world.group.getObjectByName("modeled-environment-v5");
      return cast.people.map((p) => {
        if (!p.rig?.head || !environment) return { id: p.id, visible: false };
        const head = p.rig.head.getWorldPosition(new THREE.Vector3()),
          direction = head.clone().sub(camera.position),
          distance = direction.length(),
          ray = new THREE.Raycaster(
            camera.position,
            direction.normalize(),
            0,
            distance - 0.05,
          ),
          hit = ray.intersectObject(environment, true)[0];
        return { id: p.id, visible: !hit, occluder: hit?.object.name || null };
      });
    },
    interact,
    settle,
    camera,
    handheldInfo() {
      const p = cast.people.find((q) => q.id === "zhang");
      if (!p?.rig) return null;
      const v = (o) =>
        o?.getWorldPosition(new THREE.Vector3()).toArray() || null;
      return {
        clip: p.rig.clip,
        visible: !!p.handheld?.visible,
        leftHand: v(p.rig.leftHand),
        rightHand: v(p.rig.rightHand),
        head: v(p.rig.head),
        prop: v(p.handheld),
      };
    },
    teleport(x, z) {
      const p = collide(x, z, world.obstacles);
      position.set(p.x, 0, p.z);
    },
  };
  if (params.get("ch1room") === "1") window.__ch1 = api;
  return api;
}
