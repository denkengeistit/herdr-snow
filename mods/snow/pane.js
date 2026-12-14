// A pane's slim title row: program mark, title, branch, status. Click
// focuses; double-click zooms; right-click is the pane menu.

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run } from "herdr";
import { C, ASSETS, dot, programIcon, openMenu, shortPath } from "./kit.js";

const MOD_NAMES = {
  "file-explorer": "Finder",
  "file-editor": "TextEdit",
  "git-panel": "Git",
  "git-diff": "Diff",
  "project-search": "Search",
  "snow": "Snow Assistant",
  "agent-usage": "Activity Monitor",
};

function title(p) {
  if (!p) return "Terminal";
  if (p.mod) return p.name || MOD_NAMES[p.mod] || p.title || p.mod;
  const base = p.program?.name ?? "Terminal";
  const named = (p.name || p.title || "").trim();
  if (named && named !== base) return `${base} - ${named}`;
  return `${base} - ${shortPath(p.cwd)}`;
}

function mark(p, size) {
  if (p?.mod === "file-explorer") return image(`${ASSETS}/img/app-finder.svg`).size(size);
  if (p?.mod === "file-editor") return image(`${ASSETS}/img/app-textedit.svg`).size(size);
  if (p?.mod === "agent-usage") return image(`${ASSETS}/img/app-activity.svg`).size(size);
  if (p?.mod === "snow") return svg(`${ASSETS}/img/sparkle.svg`).size(size).text_color("#3b7dd8");
  return programIcon(p?.program, size);
}

export default class Pane {
  render(_cx) {
    const id = props()?.pane;
    const p = panes().find((x) => x.pane === id);
    const active = Boolean(p?.focused);
    let el = h_flex()
      .size_full()
      .px(8)
      .gap(6)
      .items_center()
      .bg(active ? "#f4f6f8" : "#eceef1")
      .border_b(1)
      .border_color("#c4c9d1")
      .text_size(11)
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((e, cx) => {
        if (e.click_count === 2) run("pane.zoom", { pane: id });
        else run("pane.focus", { pane: id });
        cx.notify();
      })
      .on_mouse_down("right", (e, cx) => {
        cx.stop_propagation();
        openMenu(
          [
            { label: "Split Right", shortcut: "cmd-d", act: { run: ["pane.split", { direction: "right", pane: id }] } },
            { label: "Split Down", shortcut: "cmd-shift-d", act: { run: ["pane.split", { direction: "down", pane: id }] } },
            { sep: true },
            { label: p?.zoomed ? "Restore Pane" : "Zoom Pane", act: { run: ["pane.zoom", { pane: id }] } },
            { label: "Rename Pane...", act: { run: ["pane.rename", { pane: id }] } },
            { sep: true },
            { label: "Close Pane", act: { run: ["pane.close", { pane: id }] } },
          ],
          e.position,
        );
        cx.notify();
      })
      .child(mark(p, 14))
      .child(div().flex_1().min_w(0).truncate().text_color(active ? C.text : C.dim).child(title(p)));
    if (p?.branch) el = el.child(div().flex_none().max_w(150).truncate().text_size(9).text_color(C.faint).child(p.branch));
    return el.child(dot(p?.status, 7));
  }
}
