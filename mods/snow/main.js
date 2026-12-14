// Herdr Snow: the whole Snow Leopard shell is this one mod, in roles.
//   menubar  the top bar: menus, status, clock
//   spaces   the left rail: spaces as desktop icons
//   dock     the bottom shelf: controls, apps and agents, About
//   pane     a pane's slim title row
//   menu     a popup menu
//   about    the About Herdr Snow window
//   assistant  the Snow AI chat/command window
//   panel      Calendar, Control Center, Wi-Fi, Bluetooth, Notifications,
//              Activity Monitor, Launchpad, TUI Store, Settings, Run…

import { View, div } from "gpui-kit";
import { props } from "herdr";
import Menubar from "./menubar.js";
import Spaces from "./spaces.js";
import Dock from "./dock.js";
import Pane from "./pane.js";
import Finder from "./finder.js";
import Menu from "./menu.js";
import About from "./about.js";
import Assistant from "./assistant.js";
import Panel from "./panel.js";

const ROLES = {
  menubar: Menubar, spaces: Spaces,
  dock: Dock, finder: Finder, pane: Pane, menu: Menu, about: About,
  assistant: Assistant, panel: Panel,
};

export default class Snow extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    const R = ROLES[pr.role];
    this.role = R ? new R() : null;
    this.role?.init?.(pr, cx);
  }

  render(cx) {
    if (!this.role) return div().child(`snow: no role "${props()?.role}"`);
    return this.role.render(cx);
  }
}
