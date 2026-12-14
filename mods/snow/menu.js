// A Snow popup menu. Items are data (labels, shortcuts, a status dot, an
// action); the kit opens it and `perform` runs it.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay } from "herdr";
import { C, perform, dot } from "./kit.js";

export default class Menu {
  render(cx) {
    const items = props()?.items ?? [];
    return v_flex()
      .size_full()
      .p(5)
      .rounded(8)
      .bg("#f8f8f9f5")
      .border(1)
      .border_color("#9aa1ab")
      .shadow_lg()
      .text_size(12)
      .text_color(C.text)
      .children(
        items.map((it, i) => {
          if (it.sep) return v_flex().h(9).flex_none().justify_center().child(div().h(1).w_full().bg(C.line2));
          const enabled = !it.disabled;
          let row = h_flex()
            .id(`snow-mi-${i}`)
            .h(24)
            .flex_none()
            .px(8)
            .gap(7)
            .items_center()
            .rounded(4)
            .when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(C.blue).text_color("#ffffff")))
            .when(!enabled, (e) => e.text_color(C.faint))
            .on_click((_e, cx) => {
              if (!enabled) return;
              perform(it.act);
              closeOverlay(props().overlay);
              cx.notify();
            })
            .child(
              div()
                .w(12)
                .flex_none()
                .flex()
                .items_center()
                .when(Boolean(it.dot), (e) => e.child(dot(it.dot, 7)))
                .when(!it.dot, (e) => e.child(div().text_size(10).child(it.checked ? "✓" : ""))),
            )
            .child(div().flex_1().min_w(0).truncate().child(it.label ?? ""));
          if (it.shortcut) row = row.child(div().text_size(10).opacity(0.65).child(it.shortcut));
          return row;
        }),
      );
  }
}
