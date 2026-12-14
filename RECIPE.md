# Snow

Herdr dressed as Mac OS X Snow Leopard: an Aqua menu bar over a space desktop,
spaces as disks on the wallpaper, a Finder-style window with real traffic
lights, a glass Dock whose icons are Herdr commands, and an **Ask Snow**
assistant that can run short Mac commands and ask a coding agent in the
background.

![Snow](preview.png)

Snow is macOS-first: it calls `osascript`, `open`, `screencapture`, `pmset` and
`networksetup`. `blueutil`, `khal` and `brew` are optional.

## What you see

Top to bottom, inside a frameless window (`titlebar: "none"`):

- **Menu bar** (26 px, `window_drag: true`, `#fbfbfc` → `#dfe3e8` at 180°,
  1 px `#9aa1ab` bottom line). Left: rainbow Apple, **Herdr**, **Space**,
  **Tab**, **Agent**, **Apps**, **View**, **Help** (Lucida Grande 12).
  Right: CPU and memory readings, battery when present, volume, Wi-Fi,
  Bluetooth, a bell with the blocked-agent count, a green working dot and the
  clock (`Mon 8:10 AM`). Each tray item opens a Snow panel; the clock opens
  Calendar. On platforms without system window buttons the bar draws
  `#ff5f57`, `#febc2e`, `#28c840` at its left.
- **Desktop**: `mods/snow/img/desktop.png`, fit `cover`, behind everything.
- **Space rail** (90 px, min 68, max 130): one 40×40 disk per space with a
  9.5 px white label under it; the active space gets a white 2 px rounded ring
  and a `#3b7dd8e6` label. A thread status dot sits at the disk's bottom-right.
  At the bottom, a rainbow Apple and **Macintosh HD** open About Herdr Snow.
  Right-clicking a space opens Open / New Tab Here / Rename / Close Space.
- **Finder title bar** (30 px): traffic lights (`#ff5f57` close tab,
  `#febc2e` settle/minimize, `#28c840` zoom pane), the space name centered
  over `Tab N`, then Command Palette and New Tab buttons. The bar drags the
  window; its controls stop the press.
- **Panes**: each tab pane has a 26 px header from the `snow` pane role —
  program/app mark, title, branch, status dot. Focused is `#f4f6f8`, the rest
  `#eceef1`. Panes are white, 5 px gap, 1 px `#a9b0ba`, focus line
  `#5b9bd5`, `lone: true`.
- **Search panel** (340 px, min 260, max 560, hidden at first) on the right:
  the bundled `project-search` mod with its own 42 px header and close button.
  A zero-size `search-keys` block holds the `show` ids the panel needs.
- **Dock** (74 px): a 56 px glass shelf, max 1100 px wide, centered 8 px above
  the bottom; gradient `#6a717c` → `#23262b`, 1 px `#ffffff45`, radius 14,
  shadow. Controls: New Space, New Tab, Command Palette, Settings, Ask Snow;
  then Finder, TextEdit and Activity Monitor; then every open app/tab and its
  agents, agents from other spaces, minimized (settled) tabs; then the rainbow
  Apple. Agent buttons are 50×46 with a status badge and dim when minimized.
- **Ask Snow** floats at the right edge, center, as layout block
  `assistant-float` (`mods/snow` role `assistant`, `float: true`), 392×540 by
  default and resizable; it can be dragged anywhere and remembers its spot.

Theme `snow`: white background, ink `#1d1d1f`, blue `#3b7dd8`, chrome
`#e8e9ec`, border `#b9bfc8`, muted `#66666e`, dim `#8c8c94`; ANSI colors are in
`themes/snow.json`. UI font Lucida Grande, terminal Menlo 12, terminal padding
`[7, 10]`, traffic lights at `[14, 7]`.

## How it behaves

- **Spaces:** click a disk to select that space; the work area comes back if it
  was folded away. Right-click for the space menu.
- **Dock:** New Space / New Tab / Command Palette / Settings / Ask Snow run the
  app commands. Finder toggles a `file-explorer` split; TextEdit opens or
  focuses `file-editor`; Activity Monitor opens `agent-usage` as a tab.
  Clicking an agent selects its tab and focuses the agent; clicking a settled
  tab unsettles it first. Right-click an app/agent for its menu. The Apple
  opens About.
- **Finder title bar:** red closes the shown tab, yellow settles it (when it is
  the last open tab the whole `work` column hides until something is opened),
  green zooms the focused pane.
- **Pane header:** click focuses, double-click zooms, right-click gives Split
  Right / Split Down / Zoom / Rename / Close.
- **Menus:** Apple (About, Snow Settings, System Settings, Sleep, Lock,
  Restart, Shut Down), Herdr (Ask Snow, Launchpad, Control Center, Run, Focus
  Mode, Simple View, About, Settings, Feedback, Updates, Switch Layout, Hide,
  Quit), Space, Tab, Agent, Apps, View (Focus/Simple, toggle rail/dock/Finder,
  zoom, next layout), Help.
- **Focus Mode** (`ctrl-cmd-f`) hides rail, Finder bar and Dock and zooms the
  pane; running it again restores them. **Simple View** hides the rail and Dock
  and Finder without zooming.
- **Ask Snow** understands `open Safari`, `open https://…`, `volume 40`,
  `mute`, `wifi off`, `bluetooth on`, `dark mode`, `screenshot [selection|window|full]`,
  `lock`, `sleep`, `empty trash`, `search <text>`, `run <shell>`, `new tab`,
  `new space`, `split [right|down]`, `zoom`, `focus mode`, `launchpad`,
  `control center`, `calendar`, `activity monitor`, `finder`, `store`,
  `status`, `time`. Anything else goes to a quiet-mode agent CLI when one is
  installed. It writes its briefing to `data/snow/assistant/AGENTS.md`, runs the
  CLI detached into `data/snow/assistant/runs/<time>/`, and scans those files
  so an answer survives a mod reload.
- **Panels:** Calendar, Control Center, Wi-Fi, Bluetooth, Notifications,
  Activity Monitor, Launchpad, TUI Store, Run… and Snow Settings open as
  framed Snow windows/popups with sizes from 264×318 to 788×548. Launchpad and
  the others keep their spot with overlay keys `snow-launchpad`,
  `snow-processes`, `snow-settings`, `snow-store`; About is `snow-about`
  (400×250).
- **Search:** `cmd-shift-f` toggles the right panel. The panel's header has
  refresh, collapse, clear and **Close search** (a panel glyph). Close selects
  the Files child when the stack has one, else hides `search-panel`, then
  returns focus to the pane.
- **Keys:** table in the README; `mods/snow/keys.json` has the full set Snow
  expects, including `mod:project-search` and its Input section.

## Built from

Layout tree (`layouts/snow.json`):

```text
row (root, titlebar none, traffic_lights [14,7], theme snow)
  column root
    block menubar   26 px  mod snow {role:"menubar"} window_drag
    row body
      column rail   90 px (min 68, max 130)  block spaces {role:"spaces"}
      column work   padding [12,12]
        block finder 30 px  mod snow {role:"finder"} window_drag
        row desk
          block panes  content tab "active", pane style {gap:5, radius:0,
                       background:#fff, border:#a9b0ba, focus:#5b9bd5,
                       lone:true, header snow pane 26 px top always}
          column search-panel 340 px (min 260, max 560) hidden
            stack search-body -> block search-app  mod project-search
        block search-keys 0 px  mod project-search
              props {keys:true, show:{stack:"search-body", child:"search-app",
                     panel:"search-panel"}}
    block dock 74 px  mod snow {role:"dock"}
  floating assistant-float  mod snow {role:"assistant", float:true}, edge right
```

- `mods/snow` is one mod in roles (`main.js`): `menubar`, `spaces`, `dock`,
  `finder`, `pane`, `menu`, `about`, `assistant`, `panel`. Its own helpers are
  `kit.js` (drawing, menus, overlays, minimize/restore), `mac.js` (macOS
  readings, app/file launching, switches, screenshots, command parser, AI
  runs), and `menu.js` (popup menu).
- Bundled dependencies: `project-search` (the search panel and its close),
  `file-explorer` (Finder), `file-editor` (TextEdit), `git-panel`,
  `git-diff`, `agent-usage` (Activity Monitor), `spotlight`, `quick-actions`,
  `powertools-settings`, and `editor-links` (the layout's `link_handlers`).
- Icons/art: `mods/snow/img/*` (desktop, disks, app marks, rainbow Apple,
  sparkle), `mods/workspace-chrome/*.svg` for search controls.
- Programs: `osascript`, `open`, `screencapture`, `pmset`, `networksetup`,
  `ps`, `vm_stat`, `sysctl`, `df`, `git`, `rg`; optional `blueutil`, `khal`,
  `brew`. The assistant CLI uses `knownAgents()` and headless args for
  `claude`, `codex`, `omp`/`oh-my-pi`, `opencode`, `gemini`, `aider`, `goose`,
  `crush`, `agy`, `antigravity`.

## Watch out

- **macOS only.** Panels, the assistant and the Dock's Mac switches call Apple
  tools directly; on Linux/Windows they degrade to messages. The menu bar draws
  its own window buttons when the system has none.
- **Herdr 0.1.19+** (tested on 0.1.21). `project-search` installs its own
  `mod:<name> > Input` keys because sections stopped binding directly in
  0.1.17.
- Keep the zero-size `search-keys` block and its `show` ids. `project-search`
  finds its panel through them for `cmd-shift-f` and for the header's close
  button. Renaming `search-panel` or `search-body` means updating `show`.
- Do not replace `mods/file-explorer` with the shipped `files` mod: it is a
  clone with the Snow app icon, Finder menus and its own editor hooks. Its
  `icons/` is Material Icon Theme (MIT) and keeps its own LICENSE.
- The Dock reads `programIcon()` from Herdr's program table. A missing program
  entry still draws a tile; no local `programs.json` is needed.
- Fonts: `Menlo` and `Lucida Grande` are macOS fonts; elsewhere they fall back
  to the app's defaults. Keep the names for the Snow look.
- The layout assumes a window about 1352×848. Below roughly 1000×700 the rail
  (68 px minimum), search panel (260 px minimum) and Dock (1100 px maximum)
  crowd the pane area.
- `go-to-file` and `spotify-mini` are referenced by menus but are not part of
  this package; those two menu items do nothing until those mods are installed.
- Ask Snow falls back to `omp` when no quiet-mode agent is found, so a Mac
  without any CLI agent can still use the deterministic commands but not the
  AI answers. The `data/snow/assistant` folder is created at run time; it is
  not shipped.
- `preview.png` is a rendering of `layouts/snow.svg` (the layout's own Settings
  preview), not a live screenshot.

## Done when

- `herdr-app check` passes for every folder in `mods/`.
- `jq . layouts/snow.json` and `jq . themes/snow.json` are valid.
- `herdr-app do layout.switch --name snow` shows the menu bar, space rail,
  Finder bar and Dock; the work column is visible.
- Clicking a space disk selects that space; the red/yellow/green lights close,
  settle and zoom.
- `cmd-shift-f` opens the search panel; its **Close search** button hides it;
  `cmd-shift-f` opens it again.
- `cmd-shift-a` opens Ask Snow; `screenshot` saves a file; `open Finder`
  launches Finder; `volume 40` changes the Mac's volume.
- `cmd-alt-space` opens Launchpad; `ctrl-cmd-c` opens Control Center;
  `ctrl-cmd-f` hides the rail, Finder bar and Dock and zooms the pane, and
  running it again restores them.
- With the last tab settled (yellow), the work area folds to the wallpaper;
  opening a space/tab or clicking its Dock icon brings it back.
- Resizing the window keeps the Dock centered, respects rail 68–130, and keeps
  the search panel 260–560.
