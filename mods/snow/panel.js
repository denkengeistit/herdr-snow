// The Snow control panels: calendar, system, Wi-Fi, Bluetooth, notifications,
// activity, Launchpad, Run… and Snow Settings. One mod role, the panel named
// in props().panel; the kit opens each as a framed Snow popup or window.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  agents, checking, closeOverlay, focused, knownAgents, layout, machines, notify, props,
  run, setShared, shared, spaces, panes, terminals, theme, window as appWindow,
} from "herdr";
import * as mac from "./mac.js";
import { C, UI, gradient, own, iconButton, dot, statusText, programIcon, openPanel, openAssistant } from "./kit.js";

const TITLES = {
  calendar: "Calendar",
  system: "Control Center",
  wifi: "Wi-Fi",
  bluetooth: "Bluetooth",
  notifications: "Notifications",
  processes: "Activity Monitor",
  launchpad: "Launchpad",
  settings: "Snow Settings",
  run: "Run…",
  store: "TUI Store",
};

const message = (e) => String(e?.message ?? e ?? "Unknown error");

export default class Panel extends View {
  init(given, cx) {
    const p = (given && Object.keys(given).length ? given : props()) ?? {};
    this.panel = p.panel ?? "system";
    this.overlay = p.overlay;
    this.handle = cx.focus_handle();
    this.offset = 0;
    this.sys = null;
    this.wifi = null;
    this.nets = [];
    this.bt = null;
    this.devs = [];
    this.procs = [];
    this.apps = [];
    this.tools = [];
    this.known = [];
    this.query = "";
    this.events = [];
    this.loading = true;
    this.busy = false;
    this.failed = "";
    this.input = this.panel === "launchpad" || this.panel === "run" || this.panel === "settings" || this.panel === "store"
      ? InputState.new({ placeholder: this.panel === "run" ? "Command to run in a new tab…" : this.panel === "store" ? "Search the TUI store…" : "Search apps, agents and tools…" })
      : null;
    if (this.input) {
      this.input.on("change", (_e, cx) => { this.query = this.input.value(); cx.notify(); });
      this.input.on("submit", (_e, cx) => {
        if (this.panel === "run") this.runCommand(cx);
        else if (this.panel === "launchpad") this.pickFirst(cx);
      });
    }
    if (checking()) return;
    if (this.input) { this.input.focus(); cx.timer.after(500, () => this.input.focus()); }
    this.load(cx);
    if (this.panel === "system") cx.timer.every(5000, (cx) => this.tick(cx));
    else if (this.panel === "wifi" || this.panel === "bluetooth") cx.timer.every(15000, (cx) => this.load(cx));
    else if (this.panel === "processes") cx.timer.every(4000, (cx) => this.load(cx));
  }

  close() {
    closeOverlay(this.overlay);
  }

  load(cx) {
    const panel = this.panel;
    cx.spawn(async (cx) => {
      try {
        if (panel === "system") { this.sys = await mac.systemInfo(); this.loading = false; }
        else if (panel === "wifi") {
          this.sys = await mac.systemInfo();
          this.wifi = this.sys.wifi;
          this.nets = await mac.wifiNetworks();
          this.loading = false;
        } else if (panel === "bluetooth") {
          this.sys = await mac.systemInfo();
          this.bt = this.sys.bluetooth;
          this.devs = await mac.btDevices();
          this.loading = false;
        } else if (panel === "processes") {
          this.procs = await mac.listProcesses();
          this.loading = false;
        } else if (panel === "launchpad") {
          const [apps, tools] = await Promise.all([
            mac.listApps().catch(() => []),
            mac.listTools().catch(() => []),
          ]);
          this.apps = apps;
          this.tools = tools;
          this.loading = false;
          cx.notify();
          try {
            const known = await knownAgents();
            this.known = (known ?? []).filter((a) => a.installed);
          } catch { /* an agent check can fail; apps still work */ }
        } else if (panel === "calendar") {
          this.events = await mac.eventsNow();
          this.loading = false;
        } else if (panel === "store") {
          this.tools = await mac.listTools();
          this.loading = false;
        }
      } catch (e) {
        this.failed = message(e);
        this.loading = false;
      }
      cx.notify();
    });
  }

  tick(cx) {
    if (appWindow()?.visible === false) return;
    this.load(cx);
  }

  act(fn, cx) {
    this.busy = true;
    this.failed = "";
    cx.notify();
    cx.spawn(async (cx) => {
      try { await fn(); }
      catch (e) { this.failed = message(e); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  runCommand(cx) {
    const text = this.input.value().trim();
    if (!text) return;
    try {
      mac.runShell(text);
      this.close();
    } catch (e) {
      this.failed = message(e);
      cx.notify();
    }
  }

  pickFirst(cx) {
    const rows = this.rows();
    if (rows.length) rows[0].open();
    cx.notify();
  }

  rows() {
    const q = this.query.trim().toLowerCase();
    const hit = (s) => !q || String(s).toLowerCase().includes(q);
    const out = [];
    out.push({ kind: "snow", name: "Ask Snow…", sub: "Assistant and Mac control", open: () => openAssistant() });
    for (const a of agents()) {
      const name = a.program?.name ?? a.app ?? "agent";
      if (hit(name)) out.push({ kind: "live", name, sub: `${a.status ?? "idle"} in ${a.tab_name}`, program: a.program, open: () => run("agent.focus", { terminal: a.address }) });
    }
    for (const a of this.known) if (hit(a.name)) out.push({ kind: "agent", name: a.name, sub: "AI agent", program: a, open: () => run("tab.new", { name: a.name, argv: a.run }) });
    for (const m of machines()) {
      if (!m.name || m.layout !== "ready") continue;
      const name = `New Space on ${m.name}`;
      if (hit(name)) out.push({ kind: "machine", name, sub: "Remote machine", open: () => run("space.new", { machine: m.name }) });
    }
    for (const a of this.apps) if (hit(a.name)) out.push({ kind: "app", name: a.name, sub: a.path.includes("/System/") ? "System" : "Application", path: a.path, open: () => mac.openPath(a.path) });
    for (const t of this.tools) if (hit(t)) out.push({ kind: "tool", name: t, sub: "Terminal app", tool: t, open: () => run("tab.new", { name: t, argv: [t] }) });
    return out;
  }

  header(cx) {
    return h_flex()
      .h(25)
      .flex_none()
      .relative()
      .items_center()
      .gap(6)
      .px(8)
      .border_b(1)
      .border_color("#8f969f")
      .child(gradient("#fbfbfc", "#dce0e6", 180))
      .child(light("#ff5f57", () => this.close(), "Close"))
      .child(light("#febc2e", () => {}, ""))
      .child(light("#28c840", () => {}, ""))
      .child(div().flex_1().min_w(0).text_size(11).font_weight(600).text_center().truncate().child(TITLES[this.panel] ?? "Snow"))
      .child(div().w(11).flex_none());
  }

  body() {
    if (this.panel === "calendar") return this.calendar();
    if (this.panel === "system") return this.system();
    if (this.panel === "wifi") return this.wifiPanel();
    if (this.panel === "bluetooth") return this.btPanel();
    if (this.panel === "notifications") return this.notifications();
    if (this.panel === "processes") return this.processes();
    if (this.panel === "launchpad") return this.launchpad();
    if (this.panel === "store") return this.storePanel();
    if (this.panel === "run") return this.runPanel();
    return this.settings();
  }

  calendar() {
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth() + this.offset, 1);
    const weeks = mac.monthGrid(base.getFullYear(), base.getMonth());
    const today = now.getDate();
    const current = this.offset === 0;
    const dayCell = (d, i) => {
      if (!d) return div().w(24).h(20).flex_none();
      const isToday = current && d === today;
      return div()
        .id(`snow-cal-${i}`)
        .w(24).h(20).flex_none().flex().items_center().justify_center().rounded(4)
        .text_size(10.5)
        .when(isToday, (e) => e.bg("#3b7dd8").text_color("#ffffff"))
        .when(!isToday, (e) => e.text_color(C.text))
        .child(String(d));
    };
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(6)
      .child(
        h_flex().gap(4).items_center()
          .child(smallButton("snow-cal-prev", "◂", () => { this.offset--; }, 0))
          .child(div().flex_1().text_center().text_size(11.5).font_weight(600).child(`${mac.MONTHS[base.getMonth()]} ${base.getFullYear()}`))
          .child(smallButton("snow-cal-next", "▸", () => { this.offset++; }, 0)),
      )
      .child(h_flex().gap(0).children(["M", "T", "W", "T", "F", "S", "S"].map((d) => div().w(24).text_center().text_size(9).text_color(C.dim).child(d))))
      .children(weeks.map((w, wi) => h_flex().gap(0).children(w.map((d, di) => dayCell(d, wi * 7 + di)))))
      .when(this.events.length > 0, (el) =>
        el.child(v_flex().gap(2).pt(4).children(this.events.map((ev, i) => div().text_size(9.5).text_color(C.dim).truncate().child(ev)))),
      )
      .child(div().flex_1())
      .child(h_flex().items_center().child(div().text_size(9).text_color(C.faint).child(now.toLocaleDateString(undefined, { weekday: "long" }))));
  }

  system() {
    const s = this.sys;
    const row = (label, value) => h_flex().h(20).items_center().gap(6)
      .child(div().w(88).flex_none().text_size(10).text_color(C.dim).child(label))
      .child(div().flex_1().text_size(10.5).text_color(C.text).child(value));
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(3)
      .child(row("CPU", s ? `${s.cpu}%` : this.loading ? "Reading…" : "—"))
      .child(row("Memory", s ? `${s.memory.pct}%` : this.loading ? "Reading…" : "—"))
      .child(row("Battery", s ? (s.battery ? `${s.battery.pct}%${s.battery.charging ? " ⚡" : ""}` : "AC power") : this.loading ? "Reading…" : "—"))
      .child(row("Volume", s ? `${s.volume.level}%${s.volume.muted ? " (muted)" : ""}` : this.loading ? "Reading…" : "—"))
      .child(row("Wi-Fi", s?.wifi?.on ? (s.wifi.ssid ?? "on") : s ? "off" : this.loading ? "Reading…" : "—"))
      .child(row("Bluetooth", s?.bluetooth?.available ? (s.bluetooth.on ? "on" : "off") : "install blueutil"))
      .child(div().h(1).bg(C.line2).my(4))
      .child(h_flex().flex_wrap().gap(4).children([
        smallButton("snow-ctl-shot", "Screenshot", (cx) => this.act(() => mac.screenshot("full"), cx), 0),
        smallButton("snow-ctl-lock", "Lock", (cx) => this.act(() => mac.lockScreen(), cx), 0),
        smallButton("snow-ctl-sleep", "Sleep", (cx) => this.act(() => mac.sleepMac(), cx), 0),
        smallButton("snow-ctl-dark", "Dark/Light", (cx) => this.act(async () => mac.setDarkMode(!(await mac.darkModeNow())), cx), 0),
        smallButton("snow-ctl-trash", "Empty Trash", (cx) => this.act(() => mac.emptyTrash(), cx), 0),
        smallButton("snow-ctl-focus", "Focus Mode", (cx) => this.act(() => mac.toggleZen(true), cx), 0),
        smallButton("snow-ctl-processes", "Activity", () => { openPanel("processes"); this.close(); }, 0),
      ]))
      .when(Boolean(this.failed), (el) => el.child(div().text_size(9.5).text_color("#b33").child(this.failed)));
  }

  wifiPanel() {
    const w = this.wifi;
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(4)
      .child(h_flex().gap(6).items_center()
        .child(dot(w?.on ? "working" : "idle", 7))
        .child(div().flex_1().text_size(11).child(w?.on ? (w.ssid ?? "Wi-Fi on") : "Wi-Fi off"))
        .child(smallButton("snow-wifi-toggle", w?.on ? "Turn Off" : "Turn On", (cx) => this.act(async () => {
          await mac.setWifi(!w?.on);
          this.wifi = null;
          this.load(cx);
        }, cx), 0)))
      .child(div().pt(3).text_size(9).font_weight(700).text_color(C.dim).child("KNOWN NETWORKS"))
      .child(v_flex().id("snow-wifi-list").flex_1().min_h(0).overflow_y_scrollbar().gap(1).children(
        this.nets.length ? this.nets.map((n, i) => h_flex()
          .id(`snow-wifi-${i}`)
          .h(22).px(4).gap(5).items_center().rounded(4).cursor_pointer()
          .hover((s) => s.bg("#e9edf3"))
          .on_click((_e, cx) => this.act(async () => { await mac.connectWifi(n); this.load(cx); }, cx))
          .child(svg("mods/workspace-chrome/server.svg").size(11).flex_none().text_color(C.dim))
          .child(div().flex_1().truncate().text_size(10.5).child(n))) : div().p(6).text_size(10).text_color(C.faint).child("No preferred networks.")
      ))
      .when(Boolean(this.failed), (el) => el.child(div().text_size(9.5).text_color("#b33").child(this.failed)));
  }

  btPanel() {
    const b = this.bt;
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(4)
      .child(h_flex().gap(6).items_center()
        .child(dot(b?.on ? "working" : "idle", 7))
        .child(div().flex_1().text_size(11).child(b?.available ? (b.on ? "Bluetooth on" : "Bluetooth off") : "blueutil is not installed"))
        .when(Boolean(b?.available), (el) => el.child(smallButton("snow-bt-toggle", b?.on ? "Turn Off" : "Turn On", (cx) => this.act(async () => {
          await mac.setBluetooth(!b?.on);
          this.load(cx);
        }, cx), 0))))
      .child(div().pt(3).text_size(9).font_weight(700).text_color(C.dim).child("PAIRED DEVICES"))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().gap(1).children(
        this.devs.length ? this.devs.map((d, i) => h_flex()
          .id(`snow-bt-${i}`)
          .h(22).px(4).gap(5).items_center().rounded(4).cursor_pointer().hover((s) => s.bg("#e9edf3"))
          .on_click((_e, cx) => this.act(async () => { await mac.setBtDevice(d.addr, !d.connected); this.load(cx); }, cx))
          .child(dot(d.connected ? "working" : "idle", 6))
          .child(div().flex_1().truncate().text_size(10.5).child(d.name))
          .child(div().text_size(8.5).text_color(C.faint).child(d.connected ? "on" : "off"))) : div().p(6).text_size(10).text_color(C.faint).child(b?.available ? "No paired devices." : "brew install blueutil"))
      )
      .when(Boolean(this.failed), (el) => el.child(div().text_size(9.5).text_color("#b33").child(this.failed)));
  }

  notifications() {
    const all = agents().filter((a) => a.status === "blocked" || a.status === "done");
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(4)
      .child(div().text_size(9).font_weight(700).text_color(C.dim).child(all.length ? "NEEDS YOU" : "NOTHING WAITING"))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().gap(2).children(
        all.length ? all.map((a) => h_flex()
          .id(`snow-notif-${a.address}`)
          .h(30).px(5).gap(6).items_center().rounded(4).cursor_pointer()
          .when(a.status === "blocked", (e) => e.bg("#fff3cf"))
          .hover((s) => s.bg("#e9edf3"))
          .on_click((_e, cx) => { run("agent.focus", { terminal: a.address }); this.close(); cx.notify(); })
          .child(dot(a.status, 7))
          .child(programIcon(a.program, 15))
          .child(v_flex().flex_1().min_w(0)
            .child(div().text_size(10.5).truncate().child(a.program?.name ?? a.app ?? "agent"))
            .child(div().text_size(9).text_color(C.faint).truncate().child(statusText(a)))))
          : div().p(6).text_size(10).text_color(C.faint).child("No blocked or finished agents.")
      ));
  }

  processes() {
    const live = terminals().filter((t) => t.state === "live").slice(0, 8);
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(5)
      .child(div().text_size(9).font_weight(700).text_color(C.dim).child("HERDR TERMINALS"))
      .child(v_flex().gap(1).children(live.length ? live.map((t) => h_flex()
        .id(`snow-proc-t-${t.address}`)
        .h(23).px(4).gap(5).items_center().rounded(4).hover((s) => s.bg("#e9edf3"))
        .child(svg("mods/workspace-chrome/terminal.svg").size(11).flex_none().text_color(C.dim))
        .child(div().flex_1().truncate().text_size(10).child(t.title || t.argv?.join(" ") || t.address))
        .child(smallButton(`snow-proc-kill-${t.address}`, "Kill", () => run("terminal.kill", { terminal: t.address }), 0))) : div().p(5).text_size(10).text_color(C.faint).child("No live terminals.")))
      .child(div().pt(4).text_size(9).font_weight(700).text_color(C.dim).child("TOP PROCESSES"))
      .child(v_flex().id("snow-proc-list").flex_1().min_h(0).overflow_y_scrollbar().children(
        this.procs.slice(0, 25).map((p, i) => h_flex()
          .id(`snow-proc-${i}`)
          .h(20).px(3).gap(4).items_center()
          .child(div().w(34).flex_none().text_size(9).text_color(C.faint).child(`${Math.round(p.cpu)}%`))
          .child(div().w(44).flex_none().text_size(9).text_color(C.faint).child(`${Math.round(p.mem)}%`))
          .child(div().flex_1().truncate().text_size(10).child(p.name))
          .child(div().w(44).flex_none().text_size(8.5).text_color(C.faint).child(String(p.pid)))),
      ))
      .when(Boolean(this.failed), (el) => el.child(div().text_size(9.5).text_color("#b33").child(this.failed)));
  }

  launchpad() {
    const rows = this.rows();
    const section = (label, list) => list.length
      ? v_flex().gap(1)
          .child(div().pt(3).text_size(9).font_weight(700).text_color(C.dim).child(label))
          .children(list.map((r, i) => h_flex()
            .id(`snow-lp-${label}-${i}`)
            .h(30).px(5).gap(7).items_center().rounded(5).cursor_pointer().hover((s) => s.bg("#e9edf3"))
            .on_click((_e, cx) => {
              try {
                const ret = r.open();
                if (ret && typeof ret.catch === "function") ret.catch((e) => { this.failed = message(e); cx.notify(); });
              } catch (e) { this.failed = message(e); }
              cx.notify();
            })
            .child(r.kind === "snow" ? svg("mods/snow/img/sparkle.svg").size(17).flex_none().text_color("#3b7dd8") : r.kind === "agent" || r.kind === "live" ? programIcon(r.program, 18) : svg(r.kind === "app" ? "mods/workspace-chrome/folder.svg" : r.kind === "machine" ? "mods/workspace-chrome/server.svg" : "mods/workspace-chrome/terminal.svg").size(15).flex_none().text_color(r.kind === "app" ? "#7a8fc9" : r.kind === "machine" ? "#8b7cf6" : "#3cbd9b"))
            .child(v_flex().flex_1().min_w(0)
              .child(div().text_size(11).truncate().child(r.name))
              .child(div().text_size(8.5).text_color(C.faint).truncate().child(r.sub)))))
      : null;
    const snowRows = rows.filter((r) => r.kind === "snow");
    const liveRows = rows.filter((r) => r.kind === "live");
    const agentsRows = rows.filter((r) => r.kind === "agent");
    const machineRows = rows.filter((r) => r.kind === "machine");
    const appRows = rows.filter((r) => r.kind === "app");
    const toolRows = rows.filter((r) => r.kind === "tool");
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(10)
      .gap(5)
      .child(h_flex().h(32).flex_none().px(8).gap(6).items_center().rounded(7).bg("#ffffff").border(1).border_color("#b9bfc8")
        .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color("#66666e"))
        .child(Input.new(this.input).flex_1().h_full().text_size(12).text_color("#1f1f24")))
      .child(v_flex().id("snow-lp-list").flex_1().min_h(0).overflow_y_scrollbar().gap(2).children([
        section("SNOW", snowRows),
        section("RUNNING AGENTS", liveRows),
        section("AI AGENTS", agentsRows),
        section("MACHINES", machineRows),
        section("APPLICATIONS", appRows),
        section("TERMINAL APPS", toolRows),
        !rows.length ? div().p(8).text_size(10).text_color(C.faint).child(this.loading ? "Loading applications…" : "Nothing matches.") : null,
      ].filter(Boolean)))
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(9).text_color(C.faint).truncate().child(`${this.apps.length} apps · ${this.tools.length} tools · ${this.known.length} agents`))
        .child(smallButton("snow-lp-store", "Store…", () => { openPanel("store"); this.close(); }, 0))
        .child(smallButton("snow-lp-run", "Run…", () => { openPanel("run"); this.close(); }, 0)));
  }

  storePanel() {
    const q = this.query.trim().toLowerCase();
    const have = new Set(this.tools);
    const rows = mac.STORE.filter((r) => !q || `${r.name} ${r.what} ${r.keywords}`.toLowerCase().includes(q));
    const installed = rows.filter((r) => have.has(r.cmd));
    const fresh = rows.filter((r) => !have.has(r.cmd));
    const row = (r, isThere) => h_flex()
      .id(`snow-store-${r.formula}`)
      .h(38).px(6).gap(8).items_center().rounded(5)
      .hover((s) => s.bg("#e9edf3"))
      .child(svg("mods/workspace-chrome/terminal.svg").size(16).flex_none().text_color(isThere ? "#3cbd9b" : "#7b8796"))
      .child(v_flex().flex_1().min_w(0).gap(0)
        .child(div().text_size(11).truncate().child(r.name))
        .child(div().text_size(9).text_color(C.faint).truncate().child(r.what)))
      .child(isThere
        ? smallButton(`snow-store-open-${r.formula}`, "Open", () => run("tab.new", { name: r.cmd, argv: [r.cmd] }), 0)
        : smallButton(`snow-store-install-${r.formula}`, "Install", (cx) => this.act(async () => {
            await mac.installTool(r.formula);
            this.tools = await mac.listTools();
          }, cx), 1));
    const section = (label, list) => list.length
      ? v_flex().gap(1).child(div().pt(3).text_size(9).font_weight(700).text_color(C.dim).child(label)).children(list.map((r) => row(r, label === "INSTALLED")))
      : null;
    return v_flex()
      .flex_1().min_h(0).p(10).gap(5)
      .child(h_flex().h(32).flex_none().px(8).gap(6).items_center().rounded(7).bg("#ffffff").border(1).border_color("#b9bfc8")
        .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color("#66666e"))
        .child(Input.new(this.input).flex_1().h_full().text_size(12).text_color("#1f1f24")))
      .child(v_flex().id("snow-store-list").flex_1().min_h(0).overflow_y_scrollbar().gap(2).children([
        section("INSTALLED", installed),
        section("AVAILABLE WITH HOMEBREW", fresh),
        !rows.length ? div().p(8).text_size(10).text_color(C.faint).child(this.loading ? "Loading…" : "Nothing matches.") : null,
      ].filter(Boolean)))
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(9).text_color(C.faint).truncate().child(`${have.size} terminal tools installed · brew install on click`))
        .when(Boolean(this.failed), (el) => el.child(div().text_size(9).text_color("#b33").truncate().child(this.failed))));
  }

  runPanel() {
    return v_flex()
      .flex_1()
      .p(12)
      .gap(8)
      .child(div().text_size(10.5).text_color(C.dim).child("The command runs in a new tab, followed by your login shell."))
      .child(h_flex().h(34).flex_none().px(8).gap(6).items_center().rounded(7).bg("#ffffff").border(1).border_color("#b9bfc8")
        .child(svg("mods/workspace-chrome/terminal.svg").size(14).flex_none().text_color("#66666e"))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color("#1f1f24")))
      .child(h_flex().justify_end().gap(6)
        .child(smallButton("snow-run-cancel", "Cancel", () => this.close(), 0))
        .child(smallButton("snow-run-go", "Run", (cx) => this.runCommand(cx), 1)))
      .when(Boolean(this.failed), (el) => el.child(div().text_size(9.5).text_color("#b33").child(this.failed)));
  }

  settings() {
    const tray = shared("snow.tray.stats") !== false;
    const zen = Boolean(shared("snow.zen"));
    const row = (label, control) => h_flex().h(28).items_center().gap(6)
      .child(div().flex_1().text_size(10.5).child(label)).child(control);
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(12)
      .gap(4)
      .child(row("Tray CPU, memory and battery", smallButton("snow-set-tray", tray ? "On" : "Off", () => { setShared("snow.tray.stats", !tray); }, tray ? 1 : 0)))
      .child(row("Focus mode", smallButton("snow-set-zen", zen ? "On" : "Off", () => { mac.setZen(!zen, true); }, zen ? 1 : 0)))
      .child(div().h(1).bg(C.line2).my(4))
      .child(div().text_size(9).font_weight(700).text_color(C.dim).child("APPEARANCE"))
      .child(h_flex().gap(4).flex_wrap().children([
        smallButton("snow-set-paper", "Aqua", () => run("app.theme", { name: "paper" }), 0),
        smallButton("snow-set-graphite", "Graphite", () => run("app.theme", { name: "graphite" }), 0),
        smallButton("snow-set-settings", "Herdr Settings…", () => run("app.settings"), 0),
      ]))
      .child(div().flex_1())
      .child(div().text_size(9).text_color(C.faint).child("Snow mods live in ~/.config/herdr-app/mods/snow. The assistant briefing is in data/snow/assistant/AGENTS.md."))
      .when(Boolean(this.failed), (el) => el.child(div().text_size(9.5).text_color("#b33").child(this.failed)));
  }

  render(cx) {
    return v_flex()
      .id("snow-panel")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { this.close(); cx.stop_propagation(); }
      })
      .size_full()
      .overflow_hidden()
      .rounded(10)
      .border(1)
      .border_color("#7d828a")
      .shadow_lg()
      .bg("#f7f8fa")
      .font_family(UI)
      .text_size(12)
      .text_color(C.text)
      .child(this.header(cx))
      .child(this.body());
  }
}

function light(color, onClick, title) {
  return div()
    .size(11)
    .rounded(6)
    .bg(color)
    .cursor_pointer()
    .when(Boolean(title), (e) => e.tooltip(title))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { onClick(); cx.notify(); });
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
    .on_click((_e, cx) => { onClick(cx); cx.notify(); })
    .child(text);
}
