import * as THREE from "three";
import "./room.css";
import { RESIDENT_HEIGHT } from "./design.js";
export function createRoomUI(camera) {
  const root = document.createElement("div");
  root.className = "ch1-ui";
  document.body.append(root);
  const prompt = document.createElement("div");
  prompt.className = "ch1-prompt";
  root.append(prompt);
  const bubbleEl = document.createElement("div");
  bubbleEl.className = "ch1-bubble";
  bubbleEl.hidden = true;
  root.append(bubbleEl);
  let current = null,
    panel = null,
    onSkip = null,
    previousFocus = null;
  const base = `${import.meta.env.BASE_URL}ch1/tex/ui_bubble/`;
  bubbleEl.style.borderImageSource = `url("${base}bubble_frame_256x128.png")`;
  const tail = document.createElement("img");
  tail.className = "ch1-tail";
  tail.src = base + "bubble_tail_48x32.png";
  bubbleEl.append(tail);
  const content = document.createElement("span");
  bubbleEl.append(content);
  const projected = new THREE.Vector3();
  const bubble = {
    show(id, text, icon, time) {
      if (current && (!icon || current.icon)) return false;
      current = { id, text, icon, until: time + 2 };
      content.replaceChildren();
      if (icon) {
        const im = document.createElement("img");
        im.className = "ch1-icon";
        im.src =
          base +
          `icon_${text === "$" ? "dollar" : text === "！" ? "exclam" : text === "🎮" ? "gamepad" : "ellipsis"}_128.png`;
        im.alt = text;
        content.append(im);
      } else content.textContent = text;
      bubbleEl.hidden = false;
      return true;
    },
    hide() {
      current = null;
      bubbleEl.hidden = true;
    },
    tick(time, people, player, talking) {
      if (!current) return;
      const p = people.find((p) => p.id === current.id);
      if (
        time > current.until ||
        talking ||
        Math.hypot(
          p.group.position.x - player.x,
          p.group.position.z - player.z,
        ) > 6
      ) {
        this.hide();
        return;
      }
      projected.copy(p.group.position);
      projected.y = RESIDENT_HEIGHT + 0.4;
      projected.project(camera);
      bubbleEl.style.left = `${((projected.x + 1) * innerWidth) / 2}px`;
      bubbleEl.style.top = `${((1 - projected.y) * innerHeight) / 2}px`;
      bubbleEl.hidden = Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1;
    },
  };
  function close() {
    panel?.remove();
    panel = null;
    onSkip = null;
    previousFocus?.focus?.();
  }
  function show(title, text, buttons = [], skip) {
    if (!panel) previousFocus = document.activeElement;
    panel?.remove();
    bubble.hide();
    panel = document.createElement("section");
    panel.className = "ch1-dialog";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", title);
    const h = document.createElement("h2");
    h.textContent = title;
    const p = document.createElement("p");
    p.textContent = text;
    panel.append(h, p);
    const row = document.createElement("div");
    row.className = "ch1-actions";
    buttons.forEach(({ label, run, disabled }) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.disabled = !!disabled;
      b.onclick = run;
      row.append(b);
    });
    panel.append(row);
    root.append(panel);
    onSkip = skip;
    panel.querySelector("button:not(:disabled)")?.focus();
  }
  function key(e) {
    if (!panel) return;
    if (e.code === "Tab") {
      const buttons = [...panel.querySelectorAll("button:not(:disabled)")];
      if (buttons.length) {
        e.preventDefault();
        const i = buttons.indexOf(document.activeElement);
        buttons[
          (i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length
        ].focus();
      }
    }
    if (["Escape", "Space"].includes(e.code) && onSkip) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) onSkip();
    }
  }
  addEventListener("keydown", key, true);
  function transition() {
    const el = document.createElement("div");
    el.className = "ch1-transition";
    for (let i = 0; i < 96; i++) {
      const tile = document.createElement("i");
      tile.style.animationDelay = `${((i * 37) % 17) * 20}ms`;
      el.append(tile);
    }
    root.append(el);
    setTimeout(() => el.remove(), 1000);
  }
  return {
    root,
    bubble,
    show,
    close,
    transition,
    get modal() {
      return !!panel;
    },
    prompt(text) {
      prompt.textContent = text || "";
      prompt.hidden = !text;
    },
    dispose() {
      removeEventListener("keydown", key, true);
      root.remove();
    },
  };
}
