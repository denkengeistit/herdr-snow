// The menu bar: menus on the left, agents and the clock on the right. With a
// none titlebar macOS keeps its traffic lights here; elsewhere we draw them.

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, machines, spaces, panes, run, checking, nextCommand, shared, window as appWindow, setWindowTitle, setBadge } from "herdr";
import { C, ASSETS, gradient, openMenu, openAssistant, openPanel, dot, openAbout } from "./kit.js";
import * as mac from "./mac.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function stamp(d) {
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${DAYS[d.getDay()]} ${h}:${m} ${ap}`;
}

export default class Menubar {
  init(_p, cx) {
    this.now = new Date();
    this.sys = null;
    this.sync();
    const tick = (cx) => {
      this.now = new Date();
      this.sync();
      cx.notify();
    };
    cx.timer.after(30000 - (Date.now() % 30000) + 30, (cx) => {
      tick(cx);
      cx.timer.every(30000, tick);
    });
    if (checking()) return;
    this.loadSys(cx);
    cx.timer.every(5000, (cx) => this.loadSys(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "assistant") openAssistant();
        else if (c === "launchpad") openPanel("launchpad");
        else if (c === "store") openPanel("store");
        else if (c === "control") openPanel("system");
        else if (c === "processes") openPanel("processes");
        else if (c === "settings") openPanel("settings");
        else if (c === "run") openPanel("run");
        else if (c === "focus") mac.toggleZen(true);
        else if (c === "simple") mac.setZen(true, false);
        else if (c === "screenshot") mac.screenshot("full").catch(() => {});
        cx.notify();
      }
    });
  }

  loadSys(cx) {
    if (!appWindow() || appWindow()?.visible === false) return;
    cx.spawn(async (cx) => {
      try { this.sys = await mac.systemInfo(); } catch { /* a denied helper leaves the old reading */ }
      cx.notify();
    });
  }

  sync() {
    if (!appWindow()) return;
    const blocked = agents().filter((a) => a.status === "blocked").length;
    setBadge(blocked ? String(blocked) : null);
    setWindowTitle("Herdr - Snow");
  }

  render(cx) {
    const app = appWindow();
    const onMac = app?.platform === "macos";
    const padLeft = onMac ? 78 : 12;
    const all = agents();
    const blocked = all.filter((a) => a.status === "blocked").length;
    const working = all.filter((a) => a.status === "working").length;
    const active = spaces().find((s) => s.active);
    const tabs = active?.tabs ?? [];
    const current = tabs.find((t) => t.active);
    const tabPanes = current ? panes().filter((p) => p.tab === current.id) : [];
    const editorPane = tabPanes.find((p) => p.mod === "file-editor");
    const besidePane = tabPanes.find((p) => p.focused && !p.mod) ?? tabPanes.find((p) => p.terminal) ?? tabPanes.find((p) => p.focused) ?? tabPanes[0];
    const textEdit = editorPane
      ? { run: ["pane.focus", { pane: editorPane.pane }] }
      : besidePane && current
        ? { run: ["pane.split", { pane: besidePane.pane, direction: "right", mod: "file-editor", props: { tab: current.id } }] }
        : null;

    const isMac = app?.platform === "macos";
    const trayOn = shared("snow.tray.stats") !== false;
    const s = this.sys;

    const systems = app && !isMac && app.buttons
      ? [
          h_flex().gap(6).items_center().mr(6)
            .child(light("#ff5f57", () => run("window.close")))
            .child(light("#febc2e", () => run("window.minimize")))
            .child(light("#28c840", () => run("window.maximize"))),
        ]
      : [];

    const spaceItems = [
      { label: "New Space", act: { run: ["space.new"] } },
      { label: "New Tab", act: { run: ["tab.new"] } },
      { sep: true },
      ...spaces().map((s) => ({ label: s.name, checked: s.active, act: { run: ["space.select", { id: s.id }] } })),
      { sep: true },
      { label: "Rename Space...", act: { run: ["space.rename", active ? { id: active.id } : {}] } },
      ...machines().filter((m) => m.name && m.layout === "ready").map((m) => ({ label: `New Space on ${m.name}`, act: { run: ["space.new", { machine: m.name }] } })),
      { label: "Close Space...", act: { run: ["space.close", active ? { id: active.id } : {}] } },
      { sep: true },
      { label: "Previous Space", shortcut: "ctrl-shift-[", act: { run: ["space.prev"] } },
      { label: "Next Space", shortcut: "ctrl-shift-]", act: { run: ["space.next"] } },
    ];

    const tabItems = [
      { label: "New Tab", act: { run: ["tab.new"] } },
      { sep: true },
      ...tabs.map((t) => ({ label: `${t.index}. ${t.name}`, checked: t.active, act: { run: ["tab.select", { id: t.id }] } })),
      { sep: true },
      { label: "Rename Tab...", act: { run: ["tab.rename", current ? { id: current.id } : {}] } },
      { label: current?.settled ? "Unsettle Tab" : "Settle Tab", act: { run: [current?.settled ? "tab.unsettle" : "tab.settle", current ? { id: current.id } : {}] } },
      { label: "Close Tab...", act: { run: ["tab.close", current ? { id: current.id } : {}] } },
    ];

    const agentItems = all.length
      ? [
          ...all.map((a) => ({
            label: `${a.program?.name ?? a.app ?? "agent"} / ${a.tab_name}`,
            dot: a.status,
            act: { runs: [["tab.unsettle", { id: a.tab }], ["agent.focus", { terminal: a.address }]] },
          })),
          { sep: true },
          { label: "Next Agent", shortcut: "cmd-]", act: { run: ["agent.next"] } },
          { label: "Previous Agent", shortcut: "cmd-[", act: { run: ["agent.prev"] } },
          { sep: true },
          { label: "Command Palette", shortcut: "cmd-k", act: { run: ["app.palette"] } },
        ]
      : [
          { label: "No agents running", disabled: true },
          { sep: true },
          { label: "Command Palette", shortcut: "cmd-k", act: { run: ["app.palette"] } },
        ];

    const appleItems = [
      { label: "About This Mac", act: { about: true } },
      { label: "Snow Settings...", act: { panel: "settings" } },
      { label: "System Settings...", act: { run: ["app.settings"] } },
      { sep: true },
      { label: "Sleep", act: { do: "sleep" } },
      { label: "Lock Screen", act: { do: "lock" } },
      { sep: true },
      { label: "Restart Herdr", act: { run: ["app.restart"] } },
      { label: "Shut Down", shortcut: "cmd-q", act: { run: ["app.quit"] } },
    ];

    const snowItems = [
      { label: "Ask Snow...", shortcut: "cmd-shift-a", act: { assistant: true } },
      { label: "Launchpad", shortcut: "cmd-alt-space", act: { panel: "launchpad" } },
      { label: "Control Center", shortcut: "ctrl-cmd-c", act: { panel: "system" } },
      { label: "Run...", act: { panel: "run" } },
      { sep: true },
      { label: "Focus Mode", shortcut: "ctrl-cmd-f", act: { do: "zen" } },
      { label: "Simple View", act: { do: "zenSimple" } },
      { sep: true },
      { label: "About Herdr Snow", act: { about: true } },
      { label: "Snow Settings...", act: { panel: "settings" } },
      { label: "Feedback...", act: { run: ["app.feedback"] } },
      { label: "Check for Updates...", act: { run: ["app.check_updates"] } },
      { sep: true },
      { label: "Switch Layout", shortcut: "ctrl-shift-l", act: { run: ["layout.switch"] } },
      { sep: true },
      { label: "Hide Herdr", shortcut: "cmd-h", act: { run: ["app.hide"] } },
      { label: "Quit Herdr", shortcut: "cmd-q", act: { run: ["app.quit"] } },
    ];

    const finderPane = tabPanes.find((p) => p.mod === "file-explorer");
    const canTextEdit = Boolean(editorPane || (besidePane && current));
    const viewItems = [
      { label: "Focus Mode", shortcut: "ctrl-cmd-f", act: { do: "zen" } },
      { label: "Simple View", act: { do: "zenSimple" } },
      { sep: true },
      { label: "Toggle Sidebar", act: { run: ["layout.toggle", { id: "rail" }] } },
      { label: "Toggle Dock", act: { run: ["layout.toggle", { id: "dock" }] } },
      { label: "Toggle Finder", act: { do: "finder" } },
      { sep: true },
      { label: "Zoom In", shortcut: "cmd-+", act: { run: ["app.zoom_in"] } },
      { label: "Zoom Out", shortcut: "cmd--", act: { run: ["app.zoom_out"] } },
      { label: "Actual Size", act: { run: ["app.zoom_reset"] } },
      { sep: true },
      { label: "Next Layout", act: { run: ["layout.switch"] } },
    ];

    const appItems = [
      { label: "Ask Snow...", shortcut: "cmd-shift-a", act: { assistant: true } },
      { label: "Launchpad", shortcut: "cmd-alt-space", act: { panel: "launchpad" } },
      { label: "TUI Store", act: { panel: "store" } },
      { label: "Control Center", shortcut: "ctrl-cmd-c", act: { panel: "system" } },
      { label: "Run...", act: { panel: "run" } },
      { sep: true },
      { label: finderPane ? "Close Finder" : "Open Finder", act: { do: "finder" } },
      { label: "TextEdit", disabled: !canTextEdit, act: { do: "textedit" } },
      { sep: true },
      { label: "Search in Project", shortcut: "cmd-shift-f", act: { run: ["project-search.toggle"] } },
      { label: "Git", act: { do: "git" } },
      { label: "Spotlight Search", shortcut: "cmd-space", act: { run: ["mod.open", { name: "spotlight" }] } },
      { label: "Go to File...", shortcut: "cmd-o", act: { run: ["mod.open", { name: "go-to-file" }] } },
      { sep: true },
      { label: "Activity Monitor", act: { do: "activity" } },
      { label: "Quick Actions", shortcut: "alt-q", act: { run: ["mod.open", { name: "quick-actions" }] } },
      { label: "Spotify", act: { run: ["mod.open", { name: "spotify-mini" }] } },
      { sep: true },
      { label: "Power Tools Settings...", act: { run: ["mod.open", { name: "powertools-settings" }] } },
    ];
    const helpItems = [
      { label: "Ask Snow...", shortcut: "cmd-shift-a", act: { assistant: true } },
      { sep: true },
      { label: "Herdr Help", act: { run: ["app.help"] } },
      { label: "What's New", act: { run: ["app.whats_new"] } },
      { label: "Command Palette", shortcut: "cmd-k", act: { run: ["app.palette"] } },
      { sep: true },
      { label: "About This Mac", act: { about: true } },
    ];
    const item = (i, label, items) =>
      h_flex()
        .id(`snow-mb-${i}`)
        .h(20)
        .flex_none()
        .px(9)
        .items_center()
        .rounded(4)
        .gap(5)
        .text_size(12)
        .cursor_pointer()
        .hover((s) => s.bg("#00000014"))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          openMenu(items, { x: e.position.x, y: 26 });
          cx.notify();
        })
        .child(label);

    return div()
      .size_full()
      .relative()
      .border_b(1)
      .border_color("#9aa1ab")
      .child(gradient(C.chrome1, C.chrome2, 180))
      .child(
        h_flex()
          .size_full()
          .items_center()
          .pl(padLeft)
          .pr(10)
          .gap(1)
          .children(systems)
          .child(item(0, image(`${ASSETS}/img/apple-rainbow.svg`).w(13).h(15), appleItems))
          .child(item(1, "Herdr", snowItems))
          .child(item(2, "Space", spaceItems))
          .child(item(3, "Tab", tabItems))
          .child(item(4, "Agent", agentItems))
          .child(item(5, "Apps", appItems))
          .child(item(6, "View", viewItems))
          .child(item(7, "Help", helpItems))
          .child(div().flex_1())
          .child(aiButton())
          .when(trayOn && Boolean(s), (e) =>
            e.child(trayItem("snow-mb-cpu", `⊙ ${s.cpu}%`, "CPU load", "system"))
              .child(trayItem("snow-mb-mem", `▤ ${s.memory.pct}%`, "Memory used", "system"))
              .when(Boolean(s.battery), (el) => el.child(trayItem("snow-mb-batt", `${s.battery.charging ? "⚡" : "🔋"} ${s.battery.pct}%`, "Battery", "system"))),
          )
          .child(trayItem("snow-mb-vol", s?.volume?.muted ? "🔇" : `🔊 ${s?.volume?.level ?? "—"}`, "Volume", "system"))
          .child(trayItem("snow-mb-wifi", s?.wifi?.on ? `📶 ${s.wifi.ssid ?? "on"}` : "📶 off", "Wi-Fi", "wifi"))
          .when(Boolean(s?.bluetooth?.available), (el) => el.child(trayItem("snow-mb-bt", s.bluetooth.on ? "ᛒ on" : "ᛒ off", "Bluetooth", "bluetooth")))
          .when(blocked > 0, (el) => el.child(trayItem("snow-mb-bell", `🔔 ${blocked}`, "Agents that need you", "notifications")))
          .when(working > 0, (el) => el.child(
            h_flex().flex_none().gap(4).items_center().ml(4)
              .child(dot("working", 6))
              .child(div().text_size(9).text_color(C.dim).child(String(working))),
          ))
          .child(
            h_flex().id("snow-mb-clock").h(18).flex_none().px(6).gap(4).items_center().rounded(4).cursor_pointer()
              .hover((x) => x.bg("#00000014"))
              .on_click((e, cx) => { cx.stop_propagation(); openPanel("calendar", { x: e.position.x, y: 26 }); cx.notify(); })
              .tooltip("Calendar and events")
              .child(div().text_size(11).text_color(C.dim).child(stamp(this.now))),
          ),
      );
  }
}

function light(color, onClick) {
  return div()
    .size(11)
    .rounded(6)
    .bg(color)
    .cursor_pointer()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      onClick();
      cx.notify();
    });
}

function trayItem(id, label, title, panel) {
  return h_flex()
    .id(id)
    .h(18)
    .flex_none()
    .px(5)
    .gap(3)
    .items_center()
    .rounded(4)
    .text_size(10.5)
    .text_color(C.dim)
    .cursor_pointer()
    .hover((x) => x.bg("#00000014"))
    .tooltip(title)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => {
      cx.stop_propagation();
      openPanel(panel, { x: e.position.x, y: 26 });
      cx.notify();
    })
    .child(label);
}

function aiButton() {
  return h_flex()
    .id("snow-mb-ai")
    .h(19)
    .flex_none()
    .px(7)
    .gap(4)
    .items_center()
    .rounded(4)
    .cursor_pointer()
    .hover((x) => x.bg("#00000014"))
    .tooltip("Ask Snow (assistant)")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      openAssistant();
      cx.notify();
    })
    .child(svg(`${ASSETS}/img/sparkle.svg`).size(12).flex_none().text_color("#3b7dd8"))
    .child(div().text_size(9.5).font_weight(600).text_color("#2f6db5").child("Snow"));
}
