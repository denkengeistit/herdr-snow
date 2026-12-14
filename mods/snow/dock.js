// The dock: a dark glass shelf floating over the wallpaper. Controls on the
// left, open apps and their agents (with status badges), minimized windows,
// then the rainbow Apple.

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, spaces, panes, run, shared } from "herdr";
import {
  ASSETS, C, gradient, iconButton, imageButton, dot, programIcon,
  openMenu, openAbout, openAssistant, openActivity, restoreWork, statusText,
} from "./kit.js";

function lead(tabId) {
  const mine = panes().filter((p) => p.tab === tabId);
  return mine.find((p) => p.focused) ?? mine.find((p) => p.program?.agent) ?? mine[0];
}

function divider() {
  return div().w(1).h(30).flex_none().bg("#ffffff33");
}

/** A tab's mark: the custom app's own icon for mod panes. */
function appMark(p, size = 22) {
  if (p?.mod === "file-explorer") return image(`${ASSETS}/img/app-finder.svg`).size(size);
  if (p?.mod === "file-editor") return image(`${ASSETS}/img/app-textedit.svg`).size(size);
  if (p?.mod === "agent-usage") return image(`${ASSETS}/img/app-activity.svg`).size(size);
  if (p?.mod === "snow") return svg(`${ASSETS}/img/sparkle.svg`).size(size).text_color("#3b7dd8");
  return programIcon(p?.program, size);
}

export default class Dock {
  init(_p, cx) {
    // A tab opened or woken outside the dock (key, menu, agent) brings the
    // folded work area back.
    cx.timer.every(500, (cx) => {
      if (!shared("snow.minimized")) return;
      const active = spaces().find((s) => s.active);
      if (!active?.tabs.some((t) => t.active && !t.settled)) return;
      restoreWork();
      cx.notify();
    });
  }

  render(_cx) {
    const active = spaces().find((s) => s.active);
    const tabs = active?.tabs ?? [];
    const live = agents();
    const openTabs = tabs.filter((t) => !t.settled);
    const minimizedTabs = tabs.filter((t) => t.settled);
    const tab = tabs.find((t) => t.active);
    const tabPanes = tab ? panes().filter((p) => p.tab === tab.id) : [];
    const editorPane = tabPanes.find((p) => p.mod === "file-editor");
    const finderPane = tabPanes.find((p) => p.mod === "file-explorer");
    const besidePane = tabPanes.find((p) => p.focused && !p.mod) ?? tabPanes.find((p) => p.terminal) ?? tabPanes.find((p) => p.focused) ?? tabPanes[0];
    const openTextEdit = () => {
      if (editorPane) run("pane.focus", { pane: editorPane.pane });
      else if (besidePane && tab) run("pane.split", { pane: besidePane.pane, direction: "right", mod: "file-editor", props: { tab: tab.id } });
    };
    const openFinder = () => {
      if (finderPane) run("pane.close", { pane: finderPane.pane });
      else if (besidePane && tab) run("pane.split", { pane: besidePane.pane, direction: "right", mod: "file-explorer" });
    };
    const entries = (list, minimized) =>
      list.flatMap((t) => {
        const mine = live.filter((a) => a.tab === t.id);
        return mine.length ? mine.map((a) => this.agent(a, t, minimized)) : [this.tab(t, minimized)];
      });
    const activeTabIds = new Set(tabs.map((t) => t.id));
    const allTabs = spaces().flatMap((s) => s.tabs);
    const elsewhere = live
      .filter((a) => !activeTabIds.has(a.tab))
      .map((a) => {
        const t = allTabs.find((x) => x.id === a.tab) ?? { id: a.tab, settled: false };
        return this.agent(a, t, Boolean(t.settled));
      });
    return div()
      .size_full()
      .flex()
      .flex_col()
      .justify_end()
      .items_center()
      .pb(8)
      .child(
        h_flex()
          .h(56)
          .max_w(1100)
          .px(7)
          .gap(3)
          .items_center()
          .rounded(14)
          .relative()
          .overflow_hidden()
          .border(1)
          .border_color("#ffffff45")
          .shadow_2xl()
          .child(gradient("#6a717c", "#23262b", 180))
          .child(div().absolute().top(0).left(0).right(0).h(1).bg("#ffffff55"))
          .child(
            h_flex()
              .gap(1)
              .items_center()
              .child(iconButton("snow-new-space", `${ASSETS}/img/new-space.svg`, 22, "New Space", () => { restoreWork(); run("space.new"); }, { box: 30, color: "#eef1f6", hoverBg: "#ffffff20" }))
              .child(iconButton("snow-new-tab", `${ASSETS}/img/new-tab.svg`, 22, "New Tab", () => { restoreWork(); run("tab.new"); }, { box: 30, color: "#eef1f6", hoverBg: "#ffffff20" }))
              .child(divider())
              .child(iconButton("snow-palette", `${ASSETS}/img/palette.svg`, 21, "Command Palette", () => run("app.palette"), { box: 30, color: "#eef1f6", hoverBg: "#ffffff20" }))
              .child(iconButton("snow-settings", `${ASSETS}/img/gear.svg`, 21, "Settings", () => run("app.settings"), { box: 30, color: "#eef1f6", hoverBg: "#ffffff20" }))
              .child(iconButton("snow-ai", `${ASSETS}/img/sparkle.svg`, 20, "Ask Snow", () => openAssistant(), { box: 30, color: "#eef1f6", hoverBg: "#ffffff20" }))
              .child(divider())
              .child(imageButton("snow-app-finder", `${ASSETS}/img/app-finder.svg`, 24, "Finder", openFinder, { box: 32, hoverBg: "#ffffff20" }))
              .child(imageButton("snow-app-textedit", `${ASSETS}/img/app-textedit.svg`, 23, "TextEdit", openTextEdit, { box: 32, hoverBg: "#ffffff20" }))
              .child(imageButton("snow-app-activity", `${ASSETS}/img/app-activity.svg`, 24, "Activity Monitor", () => openActivity(), { box: 32, hoverBg: "#ffffff20" })),
          )
          .child(divider())
          .child(h_flex().gap(3).items_center().children(entries(openTabs, false)))
          .when(Boolean(elsewhere.length), (e) =>
            e
              .child(divider())
              .child(h_flex().gap(3).items_center().children(elsewhere)),
          )
          .when(Boolean(minimizedTabs.length), (e) =>
            e
              .child(divider())
              .child(h_flex().gap(3).items_center().children(entries(minimizedTabs, true))),
          )
          .child(divider())
          .child(
            div()
              .size(32)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .rounded(7)
              .cursor_pointer()
              .hover((s) => s.bg("#ffffff20"))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => {
                openAbout();
                cx.notify();
              })
              .tooltip("About Herdr Snow")
              .child(image(`${ASSETS}/img/apple-rainbow.svg`).w(18).h(21)),
          ),
      );
  }

  agent(a, t, minimized) {
    const name = a.program?.name ?? a.app ?? "agent";
    return h_flex()
      .id(`snow-dock-a-${a.address}`)
      .w(50)
      .h(46)
      .flex_none()
      .rounded(8)
      .cursor_pointer()
      .flex()
      .flex_col()
      .items_center()
      .justify_center()
      .gap(1)
      .px(2)
      .when(!minimized && a.focused, (e) => e.bg("#ffffff26").border(1).border_color("#ffffff55"))
      .when(!minimized && !a.focused, (e) => e.hover((s) => s.bg("#ffffff14")))
      .when(minimized, (e) => e.opacity(0.55))
      .when(!minimized && a.status === "done", (e) => e.opacity(0.7))
      .on_click((_e, cx) => {
        if (t.settled) run("tab.unsettle", { id: t.id });
        run("tab.select", { id: t.id });
        run("agent.focus", { terminal: a.address });
        restoreWork();
        cx.notify();
      })
      .on_mouse_down("right", (e, cx) => {
        cx.stop_propagation();
        this.menu(t, e);
        cx.notify();
      })
      .child(
        div()
          .relative()
          .flex_none()
          .child(programIcon(a.program, 22))
          .child(this.badge(a.status)),
      )
      .child(div().w_full().text_size(8.5).text_center().truncate().text_color(minimized ? "#b9bfca" : "#dfe4ec").child(name))
      .tooltip(`${name} — ${statusText(a)}${a.space_name ? ` · ${a.space_name}` : ""}${minimized ? " (minimized)" : ""}`);
  }

  tab(t, minimized) {
    const p = lead(t.id);
    const activeTab = Boolean(t.active) && !minimized;
    const name = /^\d+$/.test(t.name) ? (p?.program?.name ?? "Terminal") : t.name;
    let el = h_flex()
      .id(`snow-dock-${t.id}`)
      .w(50)
      .h(46)
      .flex_none()
      .rounded(8)
      .cursor_pointer()
      .flex()
      .flex_col()
      .items_center()
      .justify_center()
      .gap(1)
      .px(2)
      .when(activeTab, (e) => e.bg("#ffffff26").border(1).border_color("#ffffff55"))
      .when(!activeTab && !minimized, (e) => e.hover((s) => s.bg("#ffffff14")))
      .when(minimized, (e) => e.opacity(0.55))
      .on_click((_e, cx) => {
        if (t.settled) run("tab.unsettle", { id: t.id });
        run("tab.select", { id: t.id });
        restoreWork();
        cx.notify();
      })
      .on_mouse_down("right", (e, cx) => {
        cx.stop_propagation();
        this.menu(t, e);
        cx.notify();
      })
      .child(
        div()
          .relative()
          .flex_none()
          .child(appMark(p, 22))
          .child(this.badge(t.status)),
      )
      .child(div().w_full().text_size(9).text_center().truncate().text_color(activeTab ? "#ffffff" : "#b9bfca").child(name))
      .tooltip(`${t.index}. ${t.name}${minimized ? " (minimized)" : ""}`);
    return el;
  }

  badge(status) {
    if (!status) return div();
    let el = div()
      .absolute()
      .top(-2)
      .right(-3)
      .size(11)
      .rounded(6)
      .bg("#2d3036")
      .flex()
      .items_center()
      .justify_center();
    if (status === "blocked") {
      el = el
        .bg(C.blocked)
        .child(div().text_size(7).font_weight(700).text_color("#3a2a00").child("!"))
        .loop("opacity", { from: 0.55, to: 1, period: 900 });
    } else if (status === "working") {
      el = el.child(dot(status, 6)).loop("opacity", { from: 0.55, to: 1, period: 900 });
    } else {
      el = el.child(dot(status, 6));
    }
    return el;
  }

  menu(t, e) {
    openMenu(
      [
        { label: "Rename...", act: { run: ["tab.rename", { id: t.id }] } },
        { label: t.settled ? "Restore from Dock" : "Minimize to Dock", act: { run: [t.settled ? "tab.unsettle" : "tab.settle", { id: t.id }] } },
        { sep: true },
        { label: "Close Tab...", act: { run: ["tab.close", { id: t.id }] } },
      ],
      e.position,
    );
  }
}
