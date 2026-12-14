// Spotlight: Snow Leopard's search and command bar, as a Herdr mod.
//
// Opens over the desktop (mod.open:spotlight; cmd-space in keys.json). One
// field, flat scored results with a kind label, an answer row for math:
//
//   commands      every app command (commands()), run with no args
//   spaces/tabs   spaces(), opened with space.select / tab.select
//   agents        agents(), focused with agent.focus
//   files         rg --files in the focused pane's folder, opened in the editor
//   apps          the dock apps (Finder, TextEdit, panels), like the dock does
//   TuiUI apps    live apps of the TuiUI daemon, launched as new tabs
//   Herdr TUI     the nested herdr TUI's live terminals, focused
//
// Up/Down move, Enter runs, Esc closes. The field binds up/down itself
// (fieldkeys, the go-to-file pattern), Enter is its own submit, so the keys
// arrive as commands or as the submit event, never twice.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  spaces, panes, agents, commands, focused, theme, props, setShared,
  closeOverlay, run, nextCommand, checking, hc, exec, home, notify, openOverlay,
} from "herdr";
import * as spot from "./spot.js";
import { bind as fieldKeysBind, watch as fieldKeysWatch } from "./fieldkeys.js";

const ROW = 30, TALL = 9;
const REFOCUS = 600; // the field may not be drawn yet when the popup opens

// The kind of a result: right-hand label + icon.
const KIND = {
  calc:     { label: "Kalkulator",  glyph: "circle-check",  color: "#3b8a68" },
  cmd:      { label: "Komenda",     glyph: "chevron-right", color: "#3b7dd8" },
  space:    { label: "Space",       glyph: "layers",        color: "#7a5ea8" },
  tab:      { label: "Tab",         glyph: "square",        color: "#3b8a68" },
  agent:    { label: "Agent",       glyph: "monitor",       color: "#b0682a" },
  file:     { label: "Plik",        glyph: "file-text",     color: "#4a6d9c" },
  app:      { label: "Aplikacja",   glyph: "folder",        color: "#8a8f98" },
  tuiui:    { label: "TuiUI App",   glyph: "terminal",      color: "#3cbd9b" },
  herdrui:  { label: "Herdr TUI",   glyph: "terminal",      color: "#5a72b8" },
  mac:      { label: "Mac",         glyph: "settings",      color: "#8a6a2a" },
  appx:     { label: "Application", glyph: "folder",        color: "#7a8fc9" },
  web:      { label: "Web",         glyph: "search",        color: "#3b8a68" },
  shell:    { label: "Shell",       glyph: "terminal",      color: "#8a4a4a" },
  ai:       { label: "Snow AI",     glyph: "circle-check",  color: "#7a5ea8" },
};

// Mac actions that need no AI: Spotlight is the command bar from the Snow
// assistant, with the same grammar for `>` (shell) and `?` (web).
function macActions() {
  const shot = async (mode = "full") => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const path = `${home()}/Desktop/Snow Shot ${stamp}.png`;
    const args = mode === "selection" ? ["-x", "-i", path] : mode === "window" ? ["-x", "-i", "-w", path] : ["-x", path];
    const r = await exec("screencapture", args, { timeout: 120000 });
    if (r.code !== 0) throw new Error(r.stderr.trim() || "Screenshot cancelled");
    notify({ title: "Screenshot saved", body: path, level: "success", timeout: 4000 });
  };
  const osa = (script) => exec("osascript", ["-e", script], { timeout: 15000 }).then((r) => {
    if (r.code !== 0) throw new Error(r.stderr.trim() || "AppleScript did not answer");
  });
  return [
    { name: "Ask Snow…", keywords: "ai assistant chat ask", act: () => { openOverlay({ mod: "snow", kind: "window", frame: "none", key: "snow-assistant", width: 560, height: 680, props: { role: "assistant", prompt: "" } }); } },
    { name: "Launchpad", keywords: "apps applications launch", act: () => openOverlay({ mod: "snow", kind: "window", frame: "none", key: "snow-launchpad", width: 788, height: 548, props: { role: "panel", panel: "launchpad" } }) },
    { name: "Control Center", keywords: "system wifi bluetooth volume lock screenshot", act: () => openOverlay({ mod: "snow", kind: "popup", frame: "none", width: 326, height: 414, props: { role: "panel", panel: "system" } }) },
    { name: "TUI Store", keywords: "install brew apps terminal tools", act: () => openOverlay({ mod: "snow", kind: "window", frame: "none", key: "snow-store", width: 620, height: 560, props: { role: "panel", panel: "store" } }) },
    { name: "Calendar", keywords: "date events month", act: () => openOverlay({ mod: "snow", kind: "popup", frame: "none", width: 264, height: 318, props: { role: "panel", panel: "calendar" } }) },
    { name: "Activity Monitor", keywords: "processes cpu force quit", act: () => openOverlay({ mod: "snow", kind: "window", frame: "none", key: "snow-processes", width: 492, height: 492, props: { role: "panel", panel: "processes" } }) },
    { name: "Screenshot", keywords: "capture screen grab", act: () => shot("full") },
    { name: "Screenshot Selection", keywords: "capture area region", act: () => shot("selection") },
    { name: "Focus Mode", keywords: "zen distraction free hide chrome", act: () => { run("layout.toggle", { id: "rail" }); run("layout.toggle", { id: "dock" }); } },
    { name: "Lock Screen", keywords: "security away", act: () => osa('tell application "System Events" to keystroke "q" using {control down, command down}') },
    { name: "Sleep", keywords: "suspend", act: () => exec("pmset", ["sleepnow"]) },
    { name: "Empty Trash", keywords: "delete bin", act: () => osa('tell application "Finder" to empty trash') },
    { name: "Dark Mode", keywords: "appearance night", act: () => osa('tell application "System Events" to tell appearance preferences to set dark mode to not dark mode') },
    { name: "Wi-Fi On", keywords: "network airport", act: () => exec("networksetup", ["-setairportpower", "en0", "on"]) },
    { name: "Wi-Fi Off", keywords: "network airport", act: () => exec("networksetup", ["-setairportpower", "en0", "off"]) },
    { name: "Bluetooth On", keywords: "devices", act: () => exec("blueutil", ["-p", "1"]) },
    { name: "Bluetooth Off", keywords: "devices", act: () => exec("blueutil", ["-p", "0"]) },
    { name: "Run…", keywords: "shell command terminal", act: () => openOverlay({ mod: "snow", kind: "popup", frame: "none", width: 452, height: 158, props: { role: "panel", panel: "run" } }) },
  ];
}

function glyphOf(name, color, size = 13) {
  return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none().text_color(color);
}

// The dock's apps, resolved the dock's way (dock.js): toggle or split beside
// the focused pane. Built fresh on every open so panes/tabs are current.
function dockApps() {
  const active = spaces().find((s) => s.active);
  const tab = active?.tabs?.find((t) => t.active);
  const here = tab ? panes().filter((p) => p.tab === tab.id) : [];
  const editorPane = here.find((p) => p.mod === "file-editor");
  const explorerPane = here.find((p) => p.mod === "file-explorer");
  const besidePane = here.find((p) => p.focused && !p.mod) ?? here.find((p) => p.terminal) ?? here.find((p) => p.focused) ?? here[0];
  return [
    { name: "Finder", keywords: "files explorer pliki", rank: 40, act: () => {
        if (explorerPane) return ["pane.focus", { pane: explorerPane.pane }];
        if (besidePane && tab) return ["pane.split", { pane: besidePane.pane, direction: "right", mod: "file-explorer" }];
        return null;
      } },
    { name: "TextEdit", keywords: "editor text notatnik", rank: 40, act: () => {
        if (editorPane) return ["pane.focus", { pane: editorPane.pane }];
        if (besidePane && tab) return ["pane.split", { pane: besidePane.pane, direction: "right", mod: "file-editor", props: { tab: tab.id } }];
        return null;
      } },
    { name: "Activity Monitor", keywords: "agents usage procesy", act: () => ["mod.open", { name: "agent-usage" }] },
    { name: "Quick Actions", keywords: "scripts macros skrypty", act: () => ["mod.open", { name: "quick-actions" }] },
    { name: "Project Search", keywords: "grep szukaj w projekcie", act: () => ["project-search.toggle"] },
    { name: "Settings", keywords: "preferences ustawienia", act: () => ["app.settings"] },
  ];
}

export default class Spotlight extends View {
  init(_p, cx) {
    const p = props() ?? {};
    this.overlay = p.overlay;
    this.at = 0;
    this.rows = [];
    this.files = null; this.fileErr = null; this.loadingFiles = false;
    this.apps = dockApps();
    this.tuiui = null;  // live TuiUI app names (async)
    this.hdrTui = null; // nested Herdr TUI terminals (async)
    this.appsMac = null; // installed macOS application bundles (async)
    this.actions = macActions();
    this.input = InputState.new({ placeholder: "Spotlight Search" });
    this.input.on("change", (_e, cx) => { this.search(); cx.notify(); });
    this.input.on("submit", () => this.pick(this.rows[this.at]));
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    fieldKeysBind("spotlight", cx);
    this.input.focus();
    if (checking()) return;
    // The field may not be drawn yet when the popup opens: refocus once drawn.
    cx.timer.after(REFOCUS, () => this.input.focus());
    // Up/Down from the field come as commands (shipped `mod:spotlight > Input` section).
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "up" || c === "down") { this.move(c === "up" ? -1 : 1); cx.notify(); }
      }
    });
    this.search();
    this.loadSide(cx);
  }

  close() {
    closeOverlay(this.overlay);
  }

  move(d) {
    if (!this.rows.length) return;
    this.at = (this.at + d + this.rows.length) % this.rows.length;
    this.scroll.scroll_to_item(this.at);
  }

  // The folder to list files in: the focused pane's, else the shown space's.
  where() {
    const f = focused(), space = spaces().find((s) => s.active);
    const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
    return {
      cwd: pane?.cwd || f?.cwd || space?.folder || null,
      on: space?.machine ?? null,
      tab: f?.tab ?? tab0(space),
    };
  }

  // Slow side lists, gathered once per open: TuiUI apps + nested Herdr TUI
  // terminals, and the rg file list for the focused folder.
  loadSide(cx) {
    const { cwd, on } = this.where();
    cx.spawn(async (cx) => {
      const [tuiui, hdr, apps] = await Promise.all([
        spot.tuiuiApps(exec).catch(() => []),
        spot.herdrTui(hc).catch(() => []),
        spot.listApps(exec).catch(() => []),
      ]);
      this.tuiui = tuiui;
      this.hdrTui = hdr;
      this.appsMac = apps;
      this.search();
      cx.notify();
    });
    if (cwd) {
      this.loadingFiles = true;
      cx.spawn(async (cx) => {
        try {
          this.files = await spot.listFiles(exec, cwd, on);
        } catch (e) {
          this.fileErr = String(e?.message ?? e);
        }
        this.loadingFiles = false;
        this.search();
        cx.notify();
      });
    }
  }

  // Rebuilds this.rows from the field's text. All sources are local here:
  // commands(), spaces(), agents() are live data; files/apps/tuiui/hdrTui came
  // from loadSide(). Sorting is stable, so within a kind the relevance order
  // from spot.rank survives; only the calc row jumps to the top via rank.
  search() {
    const text = this.input.value();
    const rows = [];
    const add = (kind, name, sub, act, rank) => rows.push({ kind, name, sub, act, rank: rank ?? 0 });

    // Answer row: arithmetic.
    const value = spot.calc(text);
    if (value !== null) add("calc", `= ${spot.fmt(value)}`, "Kalkulator", null, 10000);

    // Commands: app commands only (commands() doesn't list mod commands).
    // Skip commands with required args — they would error without a target.
    const cmds = commands().filter((c) => !c.args.some((a) => a.required));
    for (const it of spot.rank(cmds.map((c) => ({ name: c.name, keywords: c.about })), text, 6)) {
      add("cmd", it.name, it.keywords, () => [it.name, {}]);
    }

    // Spaces and their tabs.
    for (const s of spaces()) {
      for (const it of spot.rank([{ name: s.name, keywords: `${s.folder ?? ""} ${s.machine ?? ""}`, s }], text, 1)) {
        add("space", it.s.name, it.s.folder || (it.s.machine ? `on ${it.s.machine}` : "this computer"),
          () => ["space.select", { id: it.s.id }]);
      }
      for (const it of spot.rank(s.tabs.map((t2) => ({ name: t2.name, keywords: s.name, t: t2 })), text, 2)) {
        add("tab", it.t.name, `in ${s.name}`, () => ["tab.select", { id: it.t.id }]);
      }
    }

    // Agents.
    for (const it of spot.rank(agents().map((a) => ({ name: `${a.program?.name ?? a.app ?? "agent"} ${a.tab_name}`, keywords: a.status ?? "", a })), text, 4)) {
      add("agent", it.a.program?.name ?? it.a.app ?? "agent", `${it.a.status ?? "idle"} in ${it.a.tab_name}`,
        () => ["agent.focus", { terminal: it.a.address }]);
    }

    // Dock apps.
    if (this.apps) {
      for (const it of spot.rank(this.apps, text, 3)) add("app", it.name, "Aplikacja", it.act, it.rank);
    }

    // Files: the preloaded rg list of the focused folder.
    if (this.files && text.trim()) {
      for (const it of spot.rank(this.files.map((f) => ({ name: f })), text, 5)) {
        add("file", it.name, "otwórz w edytorze", null);
      }
    }

    // Live TuiUI apps.
    if (this.tuiui) {
      for (const it of spot.rank(this.tuiui.map((n) => ({ name: n })), text, 3)) {
        add("tuiui", it.name, "TuiUI launch", () => ["tab.new", { name: it.name, argv: [it.name] }]);
      }
    }

    // Nested Herdr TUI terminals.
    if (this.hdrTui) {
      for (const it of spot.rank(this.hdrTui.map((x) => ({ name: x.where || x.address, x })), text, 3)) {
        add("herdrui", it.name, "Herdr TUI", () => ["pane.focus", { terminal: it.x.address }]);
      }
    }

    // Mac actions (Spotlight as the Snow command bar).
    for (const it of spot.rank(this.actions, text, 6)) add("mac", it.name, "Mac", () => null, 20);

    // Installed applications.
    if (this.appsMac) {
      for (const it of spot.rank(this.appsMac, text, 5)) add("appx", it.name, it.path, () => null, 10);
    }

    // `>` runs a shell command; `?` searches the web; plain text can ask Snow.
    if (text.startsWith(">") || text.startsWith("!")) {
      const cmd = text.slice(1).trim();
      if (cmd) add("shell", cmd, "Run in a new tab", () => ["tab.new", { name: cmd.slice(0, 28), argv: ["zsh", "-lc", `${cmd}; exec zsh -l`] }], 9000);
    } else if (text.startsWith("?")) {
      const q = text.slice(1).trim();
      if (q) add("web", q, "Search the web", () => ["__web", q], 9000);
    } else if (text.trim()) {
      add("ai", `Ask Snow: ${text.trim()}`, "Assistant", () => ["__ai", text.trim()], 500);
      add("web", `Search the web for ${text.trim()}`, "Google", () => ["__web", text.trim()], 1);
    }

    // Stable sort: calc (rank 10000) first, everything else keeps relevance order.
    rows.sort((a, b) => b.rank - a.rank);
    this.rows = rows.slice(0, TALL);
    this.at = Math.max(0, Math.min(this.at, this.rows.length - 1));
  }

  pick(row) {
    if (!row) return;
    if (row.kind === "calc") return; // the answer is on screen; nothing to run
    if (row.kind === "file") { this.openFile(row); return; }
    const name = row.name;
    const act = row.act && row.act();
    this.close();
    if (row.kind === "mac") {
      const a = this.actions.find((x) => x.name === name);
      if (a) Promise.resolve(a.act()).catch((e) => notify({ title: "Spotlight", body: String(e?.message ?? e), level: "error", timeout: 6000 }));
      return;
    }
    if (row.kind === "appx") {
      const a = this.appsMac?.find((x) => x.name === name);
      if (a) exec("open", [a.path]).catch((e) => notify({ title: "Spotlight", body: String(e?.message ?? e), level: "error", timeout: 6000 }));
      return;
    }
    if (act && act[0] === "__ai") {
      openOverlay({ mod: "snow", kind: "window", frame: "none", key: "snow-assistant", width: 560, height: 680, props: { role: "assistant", prompt: act[1] } });
      return;
    }
    if (act && act[0] === "__web") {
      exec("open", [`https://www.google.com/search?q=${encodeURIComponent(act[1])}`]).catch(() => {});
      return;
    }
    if (act) run(act[0], act[1] ?? {});
  }

  // A file result: set the editor's shared open-slot, then focus/split the editor
  // in the current tab (the go-to-file pattern).
  openFile(row) {
    const { tab, on } = this.where();
    if (!tab) { this.close(); return; }
    this.close();
    setShared("file-editor.open", { tab, path: row.name, on: on ?? null, at: Date.now(), select: null });
    const here = panes().filter((p) => p.tab === tab);
    const editor = here.find((p) => p.mod === "file-editor");
    const beside = here.find((p) => p.focused) ?? here.find((p) => !p.mod) ?? here[0];
    if (editor) run("pane.focus", { pane: editor.pane });
    else if (beside) run("pane.split", { pane: beside.pane, direction: "right", mod: "file-editor", props: { tab } });
  }

  row(t, r, i) {
    const k = KIND[r.kind] ?? KIND.cmd;
    return h_flex()
      .id(`spot-${i}`)
      .flex_none()
      .h(ROW)
      .mx(6)
      .px(8)
      .gap(9)
      .items_center()
      .rounded(6)
      .cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.pick(r))
      .child(glyphOf(k.glyph, k.color))
      .child(h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(div().truncate().text_color(t.foreground).child(r.name))
        .when(Boolean(r.sub), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(String(r.sub)))))
      .child(div().flex_none().text_size(10).text_color(t.dim).child(k.label));
  }

  render(cx) {
    fieldKeysWatch("spotlight", cx);
    const t = theme();
    return v_flex()
      .id("spotlight")
      .track_focus(this.handle)
      .size_full()
      .p(10)
      .gap(6)
      .bg("#f6f6f7f2")
      .rounded(12)
      .border(1)
      .border_color("#9aa1ab")
      .shadow_lg()
      .font_family("Lucida Grande")
      .on_key_down((e, cx) => {
        if (e.key === "escape") return this.close();
        if (!this.handle.is_focused()) return;
        if (e.key === "down") this.move(1);
        else if (e.key === "up") this.move(-1);
        else if (e.key === "enter") this.pick(this.rows[this.at]);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        h_flex().h(34).flex_none().px(8).gap(8).items_center()
          .rounded(8)
          .bg("#ffffff")
          .border(1)
          .border_color("#b9bfc8")
          .child(svg("mods/workspace-chrome/search.svg").size(15).flex_none().text_color("#66666e"))
          .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color("#1f1f24"))
          .when(this.loadingFiles, (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(13).flex_none().spin(900).text_color("#8c8c94"))),
      )
      .when(this.rows.length > 0, (el) =>
        el.child(v_flex().id("spot-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
          .children(this.rows.map((r, i) => this.row(t, r, i)))))
      .when(this.rows.length === 0, (el) =>
        el.child(div().flex_1().flex().items_center().justify_center().text_size(12).text_color("#8c8c94")
          .child(this.fileErr ? `Pliki: ${this.fileErr}` : (this.loadingFiles ? "Szukam…" : "Brak wyników"))));
  }
}

function tab0(space) {
  return space?.tabs?.find((t) => t.active)?.id ?? null;
}
