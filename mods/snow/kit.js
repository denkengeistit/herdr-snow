// Shared drawing kit for Herdr Snow: chrome colors, gradients, a status dot,
// program icons, popup menus, and the About window.

import { div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, run, openOverlay, closeOverlay, setShared, shared, notify, panes, spaces } from "herdr";
import * as mac from "./mac.js";

export const C = {
  text: "#1f1f24",
  dim: "#66666e",
  faint: "#8c8c94",
  line: "#b9bfc8",
  line2: "#d2d6dc",
  chrome1: "#fbfbfc",
  chrome2: "#e2e5ea",
  blue: "#3b7dd8",
  working: "#3cbd9b",
  blocked: "#e6b755",
  done: "#998ba1",
  idle: "#9aa0a8",
  white: "#ffffff",
};

export const UI = "Lucida Grande";
export const ASSETS = "mods/snow";

const RECT = () =>
  PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();

/** A layer filling its parent with a gradient. Place it first in a relative parent. */
export function gradient(from, to, angle = 180) {
  let layer;
  try {
    layer = window.paint_path(RECT(), Background.linear_gradient(angle, from, to));
  } catch {
    layer = div().size_full().bg(from);
  }
  return layer.absolute().top(0).left(0).size_full();
}

/** The root of a role: Lucida Grande, 12 px, ink. */
export function root(el, size = 12) {
  return el.font_family(UI).text_size(size).text_color(C.text);
}

/** A press of a control in a window_drag bar is the control's, not the bar's. */
export function own(el) {
  return el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());
}

export function statusColor(status) {
  return status === "working" ? C.working : status === "blocked" ? C.blocked : status === "done" ? C.done : C.idle;
}

export function statusText(a) {
  if (!a) return "";
  if (a.status === "blocked") return `needs you in ${a.tab_name}`;
  if (a.status === "working") return `working in ${a.tab_name}`;
  if (a.status === "done") return `finished ${a.tab_name}`;
  return "standing by";
}

export function dot(status, size = 7) {
  return div().size(size).rounded(size / 2).flex_none().bg(statusColor(status));
}

/** A program's mark: its tile, glyph or icon, in the app's program table. */
export function programIcon(program, size = 16) {
  const box = div()
    .size(size)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(Math.max(3, Math.round(size * 0.22)));
  if (!program?.icon) {
    return box.bg(program?.tile || "#d9dde3").text_size(Math.max(7, size - 7)).text_color(program?.color || "#5a5f66").child(">_");
  }
  const glyph = program.tint
    ? svg(program.icon).size(Math.round(size * 0.8)).text_color(program.color || "#3a3a40")
    : image(program.icon).size(Math.round(size * 0.8));
  return box.bg(program.tile || "#00000000").child(glyph);
}

/** A square chrome button with a tinted vector glyph. */
export function iconButton(id, path, size, title, onClick, o = {}) {
  let el = div()
    .id(id)
    .size(o.box ?? 32)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(o.radius ?? 7)
    .cursor_pointer()
    .when(Boolean(o.active), (e) => e.bg(o.activeBg ?? "#ffffffaa"))
    .hover((s) => s.bg(o.hoverBg ?? "#ffffff88"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      onClick();
      cx.notify();
    });
  if (title) el = el.tooltip(title);
  return el.child(svg(path).size(size).text_color(o.color ?? C.text));
}

/** A square chrome button with a full-color app icon. */
export function imageButton(id, path, size, title, onClick, o = {}) {
  let el = div()
    .id(id)
    .size(o.box ?? 32)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(o.radius ?? 7)
    .cursor_pointer()
    .when(Boolean(o.active), (e) => e.bg(o.activeBg ?? "#ffffffaa"))
    .hover((s) => s.bg(o.hoverBg ?? "#ffffff88"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      onClick();
      cx.notify();
    });
  if (title) el = el.tooltip(title);
  return el.child(image(path).size(size));
}

export function shortPath(path) {
  const h = home();
  let p = path || "";
  if (h && (p === h || p.startsWith(h + "/"))) p = "~" + p.slice(h.length);
  const parts = p.split("/").filter(Boolean);
  return parts.slice(-2).join("/") || "~";
}

/**
 * Minimize a tab to the dock. Settling switches to another open tab; when this
 * was the last visible app, the work area folds away over the wallpaper.
 */
export function minimizeTab(tab, space) {
  if (!tab || tab.settled) return;
  const open = (space?.tabs ?? []).filter((t) => t.id !== tab.id && !t.settled);
  run("tab.settle", { id: tab.id });
  if (!open.length) {
    setShared("snow.minimized", tab.id);
    run("layout.hide", { id: "work" });
  }
}

/** Bring the work area back after the last window was minimized. */
export function restoreWork() {
  if (!shared("snow.minimized")) return;
  run("layout.show", { id: "work" });
  setShared("snow.minimized", null);
}

/** A menu's size in px, from its items. Rows are 24; separators 9; 10 curtain. */
export function menuSize(items) {
  let rows = 0;
  let seps = 0;
  let chars = 0;
  let keys = 0;
  for (const it of items) {
    if (it.sep) {
      seps++;
      continue;
    }
    rows++;
    chars = Math.max(chars, String(it.label ?? "").length);
    keys = Math.max(keys, String(it.shortcut ?? "").length);
  }
  return { w: Math.max(200, Math.ceil(44 + chars * 7 + keys * 7)), h: rows * 24 + seps * 9 + 10 };
}

/** Opens a Snow popup menu (the menu role) at window px `at`, or at the pointer. */
export function openMenu(items, at) {
  const { w, h } = menuSize(items);
  const spec = { mod: "snow", kind: "popup", frame: "none", width: w, height: h, props: { role: "menu", items } };
  if (at) spec.at = { x: Math.max(2, at.x - 8), y: Math.max(2, at.y) };
  return openOverlay(spec);
}

/** Runs what a menu item says. Menu props cross an overlay boundary, so
 * actions must be data: run commands, shared writes, panels, or a named do. */
const DO = {
  sleep: () => mac.sleepMac(),
  lock: () => mac.lockScreen(),
  zen: () => mac.toggleZen(true),
  zenSimple: () => mac.setZen(true, false),
  finder: () => toggleModPane("file-explorer"),
  textedit: () => toggleModPane("file-editor", true),
  git: () => toggleModPane("git-panel"),
  activity: () => openActivity(),
};

function toggleModPane(mod, withTab = false) {
  const active = spaces().find((s) => s.active);
  const tab = active?.tabs.find((t) => t.active);
  if (!tab) return;
  const mine = panes().filter((p) => p.tab === tab.id);
  const existing = mine.find((p) => p.mod === mod);
  if (existing) { run("pane.close", { pane: existing.pane }); return; }
  const beside = mine.find((p) => p.focused && !p.mod) ?? mine.find((p) => p.terminal) ?? mine.find((p) => p.focused) ?? mine[0];
  if (!beside) return;
  run("pane.split", {
    pane: beside.pane,
    direction: "right",
    mod,
    props: withTab ? { tab: tab.id } : undefined,
  });
}

function guard(fn) {
  try {
    const r = fn();
    if (r && typeof r.catch === "function") r.catch((e) => notify({ title: "Snow", body: String(e?.message ?? e), level: "error", timeout: 6000 }));
  } catch (e) {
    notify({ title: "Snow", body: String(e?.message ?? e), level: "error", timeout: 6000 });
  }
}

export function perform(act) {
  if (!act) return;
  restoreWork();
  if (act.run) run(act.run[0], act.run[1] ?? {});
  if (act.runs) for (const r of act.runs) run(r[0], r[1] ?? {});
  if (act.shared) setShared(act.shared[0], act.shared[1]);
  if (act.do && DO[act.do]) guard(DO[act.do]);
  if (act.about) openAbout();
  if (act.assistant) openAssistant(act.assistant === true ? "" : act.assistant);
  if (act.panel) openPanel(act.panel, act.at ?? null);
}

/** A workspace app is a real Herdr tab: it gets the Dock, settling and zoom for free. */
export function openApp(mod, name) {
  restoreWork();
  const pane = panes().find((p) => p.mod === mod);
  if (pane) {
    run("tab.select", { id: pane.tab });
    run("pane.focus", { pane: pane.pane });
    return;
  }
  run("tab.new", { name, mod });
}

/** The Snow Assistant: a floating, resizable window over every space. */
export function openAssistant(prompt = "") {
  restoreWork();
  if (prompt) setShared("snow.assistant.prompt", { text: prompt, at: Date.now() });
  setShared("snow.assistant.open", true);
  setShared("snow.assistant.focus", Date.now());
  // Older Snow opened the assistant as a tab. Close that copy so only the
  // floating window remains.
  if (!shared("snow.assistant.migrated")) {
    setShared("snow.assistant.migrated", true);
    const stale = new Set(panes().filter((p) => p.mod === "snow").map((p) => p.tab));
    for (const s of spaces()) {
      for (const t of s.tabs) if (stale.has(t.id)) run("tab.close", { id: t.id, confirmed: true });
    }
  }
}

/** Activity Monitor as a tab rather than a dialog. */
export function openActivity() {
  openApp("agent-usage", "Activity Monitor");
}

const PANEL_SIZE = {
  calendar: [264, 318],
  system: [326, 414],
  wifi: [332, 372],
  bluetooth: [332, 372],
  notifications: [336, 390],
  processes: [492, 492],
  launchpad: [788, 548],
  settings: [486, 448],
  run: [452, 158],
  store: [620, 560],
};

/** A Snow control panel: popup at the pointer, or a kept window for the big ones. */
export function openPanel(panel, at = null) {
  const [width, height] = PANEL_SIZE[panel] ?? [326, 380];
  const spec = {
    mod: "snow",
    kind: panel === "launchpad" || panel === "processes" || panel === "settings" || panel === "store" ? "window" : "popup",
    frame: "none",
    width,
    height,
    props: { role: "panel", panel },
  };
  if (panel === "launchpad") spec.key = "snow-launchpad";
  else if (panel === "processes") spec.key = "snow-processes";
  else if (panel === "settings") spec.key = "snow-settings";
  else if (panel === "store") spec.key = "snow-store";
  else if (at) {
    const { x, y } = at;
    spec.at = { x: Math.max(2, x - width + 24), y: Math.max(2, y) };
  }
  return openOverlay(spec);
}

/** The About window, as a floating mod window. */
export function openAbout() {
  return openOverlay({
    mod: "snow",
    kind: "window",
    frame: "none",
    key: "snow-about",
    width: 400,
    height: 250,
    props: { role: "about" },
  });
}

export { closeOverlay };
