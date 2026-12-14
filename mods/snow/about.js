// About Herdr Snow: the easter egg on the right of the dock.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, run } from "herdr";
import { C, ASSETS, gradient } from "./kit.js";

export default class About {
  render(cx) {
    const close = () => closeOverlay(props().overlay);
    return v_flex()
      .size_full()
      .relative()
      .rounded(10)
      .overflow_hidden()
      .border(1)
      .border_color("#8f969f")
      .shadow_lg()
      .child(gradient("#f9fafb", "#dfe3e8", 180))
      .child(
        v_flex()
          .size_full()
          .relative()
          .child(
            h_flex()
              .h(26)
              .flex_none()
              .px(10)
              .items_center()
              .gap(6)
              .border_b(1)
              .border_color("#b7bec7")
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(light("#ff5f57", close, cx))
                  .child(light("#febc2e", close, cx))
                  .child(light("#28c840", close, cx)),
              )
              .child(div().flex_1().text_size(11).font_weight(600).text_center().child("Herdr Snow"))
              .child(div().w(50)),
          )
          .child(
            v_flex()
              .flex_1()
              .items_center()
              .justify_center()
              .gap(6)
              .px(20)
              .child(image(`${ASSETS}/img/mac.svg`).w(104).h(92))
              .child(div().text_size(20).font_weight(600).child("Herdr Snow"))
              .child(div().text_size(10).text_color(C.dim).child("Version 1.0 - Snow Leopard edition"))
              .child(div().text_size(10).text_color(C.faint).child("AI agents, at home."))
              .child(
                h_flex()
                  .gap(8)
                  .mt(4)
                  .child(
                    button("More Info...", () => {
                      close();
                      run("app.help");
                    }, cx),
                  )
                  .child(button("Close", close, cx)),
              ),
          ),
      );
  }
}

function light(color, onClick, cx) {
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

function button(label, onClick, _cx) {
  return div()
    .h(22)
    .px(12)
    .flex()
    .items_center()
    .justify_center()
    .rounded(5)
    .bg("#ffffff")
    .border(1)
    .border_color("#9aa1ab")
    .shadow_xs()
    .text_size(11)
    .cursor_pointer()
    .hover((s) => s.bg("#f2f5f8"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      onClick();
      cx.notify();
    })
    .child(label);
}
