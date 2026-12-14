// Snow Assistant: a chat app tab that understands short Mac commands
// ("open Safari", "volume 40", "screenshot", "wifi off", "run …") and, when an
// AI CLI is installed, asks it in the background. The agent's instruction pack
// lives in <appHome>/data/snow/assistant/AGENTS.md.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  agents, checking, exec, focused, knownAgents, notify,
  props, run, setShared, settings, shared, spaces, panes, appHome, window as appWindow,
} from "herdr";
import * as mac from "./mac.js";
import { C, UI, dot, statusText, programIcon, openPanel } from "./kit.js";

const STORE = "snow.assistant.history";
const HINT = "Try: open Safari · volume 40 · screenshot · lock · wifi off · run btop";
const QUICK = [
  ["Screenshot", () => mac.performIntent({ kind: "screenshot", mode: "full" })],
  ["Lock", () => mac.performIntent({ kind: "lock" })],
  ["Dark mode", () => mac.performIntent({ kind: "dark", value: true })],
  ["Empty Trash", () => mac.performIntent({ kind: "trash" })],
  ["Focus mode", () => mac.performIntent({ kind: "zen" })],
  ["Activity", () => openPanel("processes", null)],
];

const when = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const message = (e) => String(e?.message ?? e ?? "Unknown error");

export default class Assistant extends View {
  init(given, cx) {
    const p = (given && Object.keys(given).length ? given : props()) ?? {};
    this.initial = typeof p.prompt === "string" ? p.prompt : "";
    this.float = Boolean(p.float);
    this.geom = this.readGeom();
    this.resizing = null;
    this.wasOpen = false;
    this.messages = this.readStore();
    this.focusAt = shared("snow.assistant.focus");
    if (this.messages.length && !Array.isArray(shared(STORE))) this.saveStore();
    this.busy = false;
    this.scanning = false;
    this.failed = "";
    this.agentList = [];
    this.agentIndex = 0;
    this.agentError = "";
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Ask Snow, or type a Mac command…" });
    this.input.on("change", (_e, cx) => cx.notify());
    this.input.on("submit", (_e, cx) => this.send(cx));
    if (checking()) return;
    this.input.focus();
    cx.timer.after(500, () => this.input.focus());
    this.loadAgents(cx);
    this.watchRuns(cx);
    if (this.initial) {
      this.input.set_value(this.initial);
      cx.timer.after(700, (tick) => this.send(tick));
    }
  }

  focusInput(cx) {
    this.input.focus();
    // A menu or dialog closing hands the keyboard back after this render.
    cx.timer.after(90, () => this.input.focus());
  }

  /** The floating window's remembered size, clamped to something usable. */
  readGeom() {
    const g = shared("snow.assistant.geom");
    const w = Number(g?.w);
    const h = Number(g?.h);
    return {
      w: Number.isFinite(w) ? Math.min(900, Math.max(320, w)) : 392,
      h: Number.isFinite(h) ? Math.min(900, Math.max(360, h)) : 540,
    };
  }

  readStore() {
    const saved = shared(STORE);
    if (Array.isArray(saved)) return saved.slice(-40);
    try {
      const raw = JSON.parse(localStorage.getItem(STORE) ?? "[]");
      return Array.isArray(raw) ? raw.slice(-40) : [];
    } catch { return []; }
  }

  saveStore() {
    setShared(STORE, this.messages.slice(-40));
  }

  loadAgents(cx) {
    this.agentError = "";
    cx.spawn(async (cx) => {
      try {
        const all = await knownAgents();
        this.agentList = (all ?? []).filter((a) => a.installed);
        // Prefer an agent with a quiet mode for the inline chat; the rest can
        // still open in a tab.
        this.agentList.sort((a, b) => Number(Boolean(mac.headlessArgs(b, "x"))) - Number(Boolean(mac.headlessArgs(a, "x"))));
        if (!this.agentList.some((a) => mac.headlessArgs(a, "x"))) {
          // This Mac's OMP install is a fine quiet-mode agent even when the
          // program table does not list it as a launchable one.
          this.agentList.push({ name: "oh-my-pi", key: "omp", run: ["omp"], installed: true });
        }
        if (!this.agentList.length) this.agentList = [{ name: "oh-my-pi", key: "omp", run: ["omp"], installed: true }];
        if (this.agentIndex >= this.agentList.length) this.agentIndex = 0;
      } catch (e) {
        this.agentError = message(e);
        this.agentList = [{ name: "oh-my-pi", key: "omp", run: ["omp"], installed: true }];
      }
      cx.notify();
    });
  }

  /**
   * A run started by askAI keeps writing into its own folder even when this
   * copy is reloaded and its task is cancelled. Pick finished runs up from
   * those files so the answer always reaches the transcript.
   */
  watchRuns(cx) {
    cx.timer.every(2000, (ecx) => this.scanRuns(ecx));
    this.scanRuns(cx);
  }

  scanRuns(cx) {
    if (this.scanning) return;
    // Key off the newest question, not the newest message: an earlier run's
    // answer can land while a later question's run is still working.
    const lastYou = [...this.messages].reverse().find((m) => m.role === "you");
    if (!lastYou) return;
    this.scanning = true;
    cx.spawn(async (cx) => {
      try {
        const { working, done } = await mac.scanRuns(Number(lastYou.at) || 0);
        let added = false;
        for (const r of done) {
          if (await mac.claimRun(r.dir)) {
            this.add("snow", r.text, { run: r.dir });
            added = true;
          }
          await mac.dropRun(r.dir);
        }
        if (added || working) {
          this.busy = working;
          cx.notify();
        }
      } catch {
        // A transient read of a half-written run is picked up next tick.
      } finally {
        this.scanning = false;
      }
    });
  }

  close() {
    if (this.float) {
      setShared("snow.assistant.open", false);
      return;
    }
    const focusedPane = focused()?.pane;
    const me = panes().find((p) => p.pane === focusedPane && p.mod === "snow")
      ?? panes().find((p) => p.mod === "snow");
    if (!me) return;
    if (panes().filter((p) => p.tab === me.tab).length > 1) run("pane.close", { pane: me.pane });
    else run("tab.close", { id: me.tab, confirmed: true });
  }

  add(role, text, extra = {}) {
    this.messages.push({ role, text: String(text ?? ""), at: Date.now(), ...extra });
    this.messages = this.messages.slice(-40);
    this.saveStore();
    this.scroll.scroll_to_item(this.messages.length - 1);
  }

  send(cx) {
    if (this.busy) return;
    const text = this.input.value().trim();
    if (!text) return;
    this.input.set_value("");
    this.failed = "";
    this.add("you", text);
    const intent = mac.parseIntent(text);
    if (intent) return this.doIntent(intent, text, cx);
    return this.ask(text, cx);
  }

  doIntent(intent, text, cx) {
    if (intent.kind === "panel") {
      if (intent.panel === "assistant") return this.ask(text, cx);
      if (intent.panel === "files") {
        run("tab.new", { mod: "file-explorer", name: "Finder" });
        this.add("snow", "Opened Finder.");
      } else {
        openPanel(intent.panel, null);
        this.add("snow", `Opened ${intent.panel}.`);
      }
      cx.notify();
      return;
    }
    if (intent.kind === "status") return this.status(cx);
    if (intent.kind === "clock") {
      this.add("snow", new Date().toLocaleString());
      cx.notify();
      return;
    }
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const answer = await mac.performIntent(intent);
        this.add("snow", answer);
      } catch (e) {
        this.add("snow", `That did not work: ${message(e)}`);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  status(cx) {
    cx.spawn(async (cx) => {
      try {
        const s = await mac.systemInfo();
        const bits = [
          `CPU ${s.cpu}%`,
          `Memory ${s.memory.pct}%`,
          s.battery ? `Battery ${s.battery.pct}%${s.battery.charging ? " (charging)" : ""}` : "AC power",
          `Volume ${s.volume.level}%${s.volume.muted ? " muted" : ""}`,
          s.wifi?.on ? `Wi-Fi ${s.wifi.ssid ?? "on"}` : "Wi-Fi off",
        ];
        this.add("snow", bits.join(" · "));
      } catch (e) {
        this.add("snow", `No reading: ${message(e)}`);
      }
      cx.notify();
    });
  }

  ask(text, cx) {
    const agent = this.agentList[this.agentIndex];
    if (!agent) {
      this.add("snow", "No AI CLI found. Install Claude Code, Codex, opencode or Hermes, then press Check again. Meanwhile I can open apps, set the volume, take screenshots, lock the screen, and run shells.");
      cx.notify();
      return;
    }
    const quiet = mac.headlessArgs(agent, "x");
    if (!quiet) {
      this.add("snow", `${agent.name} has no quiet mode here. Press “Open agent session” and it will start in a tab.`);
      cx.notify();
      return;
    }
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const answer = await mac.askAI(agent, text);
        // null means another copy already claimed and showed this answer.
        if (answer) this.add("snow", answer);
      } catch (e) {
        this.add("snow", `I could not ask ${agent.name}: ${message(e)}`);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  startSession(xcx) {
    const agent = this.agentList[this.agentIndex];
    if (!agent) return notify({ title: "Snow Assistant", body: "Install an AI CLI first, then press Check again.", level: "warning" });
    const last = [...this.messages].reverse().find((m) => m.role === "you")?.text ?? "";
    const f = focused();
    const where = f?.cwd || spaces().find((s) => s.active)?.folder || undefined;
    run("tab.new", { name: "Snow AI", argv: agent.run, task: last, folder: where });
    notify({ title: "Snow Assistant", body: `${agent.name} is starting in a tab.`, level: "info", timeout: 3500 });
  }

  quick(fn, cx) {
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try { this.add("snow", await fn()); }
      catch (e) { this.add("snow", `That did not work: ${message(e)}`); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  row(m, i) {
    const user = m.role === "you";
    return v_flex()
      .id(`snow-ai-${i}`)
      .w_full()
      .gap(2)
      .child(
        h_flex().gap(5).items_center()
          .child(div().text_size(9).font_weight(700).text_color(user ? "#2f6db5" : "#7a5ea8").child(user ? "YOU" : "SNOW"))
          .child(div().text_size(8.5).text_color(C.faint).child(when(new Date(m.at ?? Date.now())))),
      )
      .child(
        v_flex()
          .w_full()
          .p(7)
          .gap(1)
          .rounded(6)
          .bg(user ? "#e8f0fb" : "#ffffff")
          .border(1)
          .border_color(user ? "#c5d7ee" : "#d6dae0")
          .children(String(m.text ?? "").split("\n").map((line) => div().w_full().text_size(11.5).text_color(user ? "#1f3350" : C.text).child(line || " "))),
      );
  }

  transcript() {
    const t = C;
    return v_flex()
      .id("snow-ai-transcript")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll)
      .px(10)
      .py(8)
      .gap(8)
      .when(this.messages.length === 0, (el) =>
        el.child(
          v_flex().p(10).gap(4).rounded(6).bg("#eef3fb").border(1).border_color("#c5d7ee")
            .child(div().text_size(12).font_weight(600).child("Snow is awake."))
            .child(div().text_size(10.5).text_color(C.dim).child(HINT)),
        ),
      )
      .children(this.messages.map((m, i) => this.row(m, i)))
      .when(this.busy, (el) =>
        el.child(
          h_flex().id("snow-ai-thinking").gap(6).items_center().px(4)
            .child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().spin(900).text_color("#3b7dd8"))
            .child(div().text_size(10.5).text_color(C.dim).child("Thinking…")),
        ),
      )
      .when(Boolean(this.failed), (el) => el.child(div().text_size(10.5).text_color("#b33").child(this.failed)));
  }

  setupBox(cx) {
    if (this.agentList.length) return null;
    return v_flex()
      .flex_none()
      .mx(10)
      .mb(6)
      .p(8)
      .gap(4)
      .rounded(6)
      .bg("#fff8e5")
      .border(1)
      .border_color("#e6c36b")
      .child(div().text_size(11).font_weight(600).child("No AI CLI found"))
      .child(div().text_size(10).text_color("#7a641f").child("Install Claude Code, Codex, opencode or Hermes, then press Check again. Mac commands work without one."))
      .child(
        h_flex().gap(6).items_center()
          .child(smallButton("snow-ai-check", "Check again", (ecx) => { this.loadAgents(ecx); }))
          .child(smallButton("snow-ai-install", "Install guide", () => { mac.openURL("https://opencode.ai/docs/").catch(() => {}); }, 0))
          .when(Boolean(this.agentError), (el) => el.child(div().text_size(9).text_color("#b33").child(this.agentError))),
      );
  }

  agentsBox(cx) {
    const live = agents();
    if (!this.agentList.length && !live.length) return null;
    return v_flex()
      .flex_none()
      .px(10)
      .pb(5)
      .gap(3)
      .child(
        h_flex().gap(6).items_center()
          .child(div().text_size(9).font_weight(700).text_color(C.dim).child("AGENTS"))
          .child(div().flex_1())
          .when(this.agentList.length > 1, (el) =>
            el.child(smallButton("snow-ai-cycle", `${this.agentList[this.agentIndex]?.name ?? "AI"} ▸`, (ecx) => {
              this.agentIndex = (this.agentIndex + 1) % this.agentList.length;
              ecx.notify();
            }, 0)),
          )
          .when(this.agentList.length > 0, (el) =>
            el.child(smallButton("snow-ai-session", "Open agent session", (ecx) => this.startSession(ecx), 0)),
          ),
      )
      .child(
        h_flex().flex_wrap().gap(4).children(
          live.slice(0, 6).map((a) =>
            h_flex()
              .id(`snow-ai-live-${a.address}`)
              .gap(4)
              .items_center()
              .px(5)
              .py(2)
              .rounded(4)
              .bg(a.status === "blocked" ? "#fff3cf" : "#eef1f5")
              .cursor_pointer()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => { run("agent.focus", { terminal: a.address }); cx.notify(); })
              .tooltip(statusText(a))
              .child(dot(a.status, 6))
              .child(programIcon(a.program, 12))
              .child(div().text_size(9.5).truncate().child(a.program?.name ?? a.app ?? "agent")),
          ),
        ),
      );
  }

  composer(cx) {
    return v_flex()
      .flex_none()
      .px(10)
      .pb(9)
      .gap(6)
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(8)
          .gap(6)
          .items_center()
          .rounded(8)
          .bg("#ffffff")
          .border(1)
          .border_color("#b9bfc8")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color("#66666e"))
          .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color("#1f1f24"))
          .child(smallButton("snow-ai-send", "Send", (ecx) => this.send(ecx), 1)),
      )
      .child(
        h_flex().flex_wrap().gap(4).items_center().children(
          QUICK.map(([label, fn], i) =>
            smallButton(`snow-ai-quick-${i}`, label, (ecx) => this.quick(fn, ecx), 0),
          ),
        ),
      )
      .child(
        h_flex().gap(6).items_center().pr(14)
          .child(div().flex_1().text_size(9).text_color(C.faint).truncate().child(HINT))
          .child(div().text_size(9).text_color(C.faint).child("Esc closes")),
      );
  }

  render(cx) {
    if (this.float && !this.resizing) this.geom = this.readGeom();
    const open = !this.float || shared("snow.assistant.open") === true;
    if (this.float && !open) {
      this.wasOpen = false;
      return this.launcher();
    }
    const focusAt = shared("snow.assistant.focus");
    if (focusAt && focusAt !== this.focusAt) {
      this.focusAt = focusAt;
      this.focusInput(cx);
    }
    if (this.float && !this.wasOpen) {
      this.wasOpen = true;
      this.focusInput(cx);
    }
    const t = C;
    const setup = this.setupBox(cx);
    const crew = this.agentsBox(cx);
    const body = v_flex()
      .id("snow-assistant")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { this.close(); cx.stop_propagation(); }
      })
      .size_full()
      .overflow_hidden()
      .bg("#f7f8fa")
      .font_family(UI)
      .text_size(12)
      .text_color(t.text)
      .child(this.transcript())
      .when(Boolean(setup), (el) => el.child(setup))
      .when(Boolean(crew), (el) => el.child(crew))
      .child(this.composer(cx));
    return this.float ? this.floatWindow(body, cx) : body;
  }

  /** The bar on every space when the assistant is put away. */
  launcher() {
    return h_flex()
      .id("snow-ai-launcher")
      .h(24)
      .px(10)
      .gap(6)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.opacity(0.82))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        setShared("snow.assistant.open", true);
        this.input.focus();
        cx.timer.after(90, () => this.input.focus());
        cx.notify();
      })
      .tooltip("Snow Assistant (Cmd+Shift+A)")
      .child(svg("mods/snow/img/sparkle.svg").size(14).flex_none().text_color("#3b7dd8"))
      .child(div().text_size(10.5).font_weight(600).text_color(C.text).child("Ask Snow"));
  }

  /** A resizable window floating above every space. */
  floatWindow(body, cx) {
    return v_flex()
      .id("snow-assistant-float")
      .relative()
      .w(this.geom.w)
      .h(this.geom.h)
      .overflow_hidden()
      .bg("#f7f8fa")
      .on_window_mouse_move((e, ecx) => this.onResizeMove(e, ecx))
      .on_window_mouse_up("left", (e, ecx) => this.onResizeEnd(e, ecx))
      .child(this.floatTitlebar())
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .w_full()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(body),
      )
      .child(this.resizeGrip());
  }

  floatTitlebar() {
    return h_flex()
      .id("snow-assistant-titlebar")
      .h(28)
      .w_full()
      .flex_none()
      .items_center()
      .gap(6)
      .px(9)
      .bg("#eef1f5")
      .border_b(1)
      .border_color("#c4c9d1")
      .child(trafficLight("#ff5f57", () => this.close(), "Close assistant"))
      .child(trafficLight("#febc2e", () => this.close(), "Put away"))
      .child(trafficLight("#28c840", () => this.zoomSize(), "Larger / original size"))
      .child(
        v_flex().flex_1().min_w(0).items_center().justify_center()
          .child(div().text_size(11.5).font_weight(600).text_color(C.text).child("Snow Assistant"))
          .child(div().text_size(8.5).text_color(C.faint).truncate().child("floats above every space · Esc puts it away")),
      )
      .child(div().w(45).flex_none());
  }

  resizeGrip() {
    return div()
      .id("snow-ai-resize")
      .absolute()
      .bottom(0)
      .right(0)
      .size(18)
      .flex()
      .items_center()
      .justify_center()
      .cursor_nwse_resize()
      .tooltip("Drag to resize")
      .on_mouse_down("left", (e, cx) => {
        this.resizing = { x: e.position.x, y: e.position.y, w: this.geom.w, h: this.geom.h };
        cx.stop_propagation();
      })
      .child(
        v_flex().gap(2).items_end()
          .child(div().w(9).h(1).bg("#8c8c94"))
          .child(div().w(6).h(1).bg("#8c8c94"))
          .child(div().w(3).h(1).bg("#8c8c94")),
      );
  }

  zoomSize() {
    this.geom = this.geom.w >= 560 ? { w: 392, h: 540 } : { w: 620, h: 700 };
    setShared("snow.assistant.geom", this.geom);
  }

  onResizeMove(e, cx) {
    if (!this.resizing) return;
    // A release outside the window arrives as a move with no left button.
    if (e.pressed_button !== "left") {
      this.onResizeEnd(e, cx);
      return;
    }
    const z = settings().zoom || 1;
    const w = Math.round(this.resizing.w + (e.position.x - this.resizing.x) / z);
    const h = Math.round(this.resizing.h + (e.position.y - this.resizing.y) / z);
    const nextW = Math.max(320, Math.min(900, w));
    const nextH = Math.max(300, Math.min(900, h));
    if (nextW === this.geom.w && nextH === this.geom.h) return;
    this.geom = { w: nextW, h: nextH };
    cx.notify();
  }

  onResizeEnd(_e, cx) {
    if (!this.resizing) return;
    this.resizing = null;
    setShared("snow.assistant.geom", this.geom);
    cx.notify();
  }
}

function trafficLight(color, onClick, title) {
  return div()
    .size(11)
    .flex_none()
    .rounded(6)
    .bg(color)
    .cursor_pointer()
    .tooltip(title)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      onClick();
      cx.notify();
    });
}

function smallButton(id, text, onClick, primary = 0) {
  return h_flex()
    .id(id)
    .h(22)
    .flex_none()
    .px(8)
    .items_center()
    .justify_center()
    .rounded(5)
    .border(1)
    .border_color(primary ? "#2f6db5" : "#b9bfc8")
    .bg(primary ? "#3b7dd8" : "#f4f6f8")
    .text_color(primary ? "#ffffff" : "#1f1f24")
    .text_size(10)
    .cursor_pointer()
    .hover((s) => s.opacity(0.86))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { onClick(); cx.notify(); })
    .child(text);
}
