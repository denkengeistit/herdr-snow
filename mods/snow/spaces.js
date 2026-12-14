// The desktop icons: every space, then Macintosh HD. Labels are white on the
// wallpaper; the shown space's label is the selected blue.

import { div, image } from "gpui-kit";
import { v_flex } from "gpui-base";
import { spaces, run } from "herdr";
import { ASSETS, dot, openMenu, openAbout, restoreWork } from "./kit.js";

export default class Spaces {
  render(_cx) {
    const all = spaces();
    return v_flex()
      .size_full()
      .pt(10)
      .pb(6)
      .overflow_hidden()
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .overflow_y_scroll()
          .px(5)
          .gap(7)
          .children([...all.map((s) => this.space(s)), this.mac()]),
      );
  }

  space(s) {
    const sub =
      s.machine && s.machine !== s.name
        ? `${s.name} on ${s.machine}`
        : s.branch
          ? `${s.name} - ${s.branch}`
          : s.name;
    return v_flex()
      .id(`snow-space-${s.id}`)
      .w_full()
      .flex_none()
      .items_center()
      .gap(2)
      .cursor_pointer()
      .on_click((_e, cx) => {
        restoreWork();
        run("space.select", { id: s.id });
        cx.notify();
      })
      .on_mouse_down("right", (e, cx) => {
        cx.stop_propagation();
        openMenu(
          [
            { label: "Open", act: { run: ["space.select", { id: s.id }] } },
            { label: "New Tab Here", act: { run: ["tab.new", { space: s.id }] } },
            { sep: true },
            { label: "Rename...", act: { run: ["space.rename", { id: s.id }] } },
            { label: "Close Space...", act: { run: ["space.close", { id: s.id }] } },
          ],
          e.position,
        );
        cx.notify();
      })
      .child(
        div()
          .relative()
          .flex_none()
          .child(image(`${ASSETS}/img/space.svg`).w(40).h(40))
          .when(s.active, (e) =>
            e.child(div().absolute().top(-3).left(-3).size(46).rounded(10).border(2).border_color("#ffffffbb")),
          )
          .when(Boolean(s.status), (e) =>
            e.child(
              div()
                .absolute()
                .bottom(-1)
                .right(-1)
                .size(12)
                .rounded(6)
                .bg("#ffffff")
                .flex()
                .items_center()
                .justify_center()
                .child(dot(s.status, 7)),
            ),
          ),
      )
      .child(this.label(s.name, s.active))
      .tooltip(sub);
  }

  label(text, active) {
    const shade = (dx, dy) =>
      div()
        .absolute()
        .top(dy)
        .left(dx)
        .w_full()
        .px(3)
        .py(2)
        .text_size(9.5)
        .text_center()
        .truncate()
        .text_color("#000000b0")
        .child(text);
    return div()
      .relative()
      .w_full()
      .when(!active, (e) =>
        e
          .child(shade(-1, 0))
          .child(shade(1, 0))
          .child(shade(0, -1))
          .child(shade(0, 1))
          .child(shade(1, 1)),
      )
      .child(
        div()
          .w_full()
          .px(3)
          .py(2)
          .rounded(4)
          .text_size(9.5)
          .text_center()
          .truncate()
          .when(active, (e) => e.bg("#3b7dd8e6").text_color("#ffffff"))
          .when(!active, (e) => e.text_color("#ffffff"))
          .child(text),
      );
  }

  mac() {
    return v_flex()
      .w_full()
      .flex_none()
      .items_center()
      .gap(2)
      .cursor_pointer()
      .on_click((_e, cx) => {
        openAbout();
        cx.notify();
      })
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(image(`${ASSETS}/img/apple-rainbow.svg`).w(32).h(37))
      .child(this.label("Macintosh HD", false))
      .tooltip("About Herdr Snow");
  }
}
