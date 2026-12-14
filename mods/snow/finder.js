// The Finder window's title bar: traffic lights that close, settle and zoom
// the shown tab, the tab's name over its space, and two toolbar buttons.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, panes, run } from "herdr";
import { C, ASSETS, gradient, iconButton, minimizeTab, restoreWork } from "./kit.js";

export default class Finder {
  render(_cx) {
    const active = spaces().find((s) => s.active);
    const tab = active?.tabs.find((t) => t.active);
    const pane = panes().find((p) => p.tab === tab?.id && p.focused) ?? panes().find((p) => p.tab === tab?.id);
    const shut = () => {};
    const close = tab ? () => run("tab.close", { id: tab.id }) : shut;
    const minimize = tab
      ? () => {
          if (tab.settled) {
            restoreWork();
            run("tab.unsettle", { id: tab.id });
          } else minimizeTab(tab, active);
        }
      : shut;
    const zoom = pane ? () => run("pane.zoom", { pane: pane.pane }) : shut;

    return h_flex()
      .size_full()
      .relative()
      .items_center()
      .gap(8)
      .px(10)
      .rounded_t(8)
      .overflow_hidden()
      .border_l(1)
      .border_r(1)
      .border_t(1)
      .border_b(1)
      .border_color("#8f969f")
      .child(gradient("#fbfbfc", "#dfe3e8", 180))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(light("#ff5f57", close, "Close tab"))
          .child(light("#febc2e", minimize, "Minimize to Dock"))
          .child(light("#28c840", zoom, "Zoom pane")),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .items_center()
          .gap(0)
          .child(div().text_size(12).font_weight(600).truncate().child(active?.name ?? tab?.name ?? "Terminal"))
          .child(div().text_size(9).text_color(C.faint).truncate().child(tab?.name ? `Tab ${tab.name}` : "Herdr Snow")),
      )
      .child(
        h_flex()
          .gap(1)
          .items_center()
          .child(iconButton("snow-finder-palette", `${ASSETS}/img/palette.svg`, 15, "Command Palette", () => run("app.palette"), { box: 24, radius: 5, color: C.text, hoverBg: "#00000012" }))
          .child(iconButton("snow-finder-tab", `${ASSETS}/img/new-tab.svg`, 15, "New Tab", () => run("tab.new"), { box: 24, radius: 5, color: C.text, hoverBg: "#00000012" })),
      );
  }
}

function light(color, onClick, title) {
  return div()
    .size(11)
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
