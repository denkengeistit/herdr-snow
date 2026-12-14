# Snow

A Snow Leopard desktop for the [Herdr](https://herdr.dev) app: an Aqua menu bar, spaces as desktop icons, a Finder-style window with traffic lights, a glass Dock where every icon is a real Herdr command, and an **Ask Snow** assistant that understands short Mac commands.

![Snow](preview.png)

Snow is macOS-first. It uses `osascript`, `open`, `screencapture`, `pmset` and `networksetup`; `blueutil` and `khal` are optional helpers.

## Install

From the Herdr gallery: open **herdr.dev/layouts**, find **Snow**, and install it. The gallery copies the layout and its mods into `~/.config/herdr-app/`.

Or install by hand:

```sh
git clone https://github.com/denkengeistit/herdr-snow /tmp/herdr-snow
mkdir -p ~/.config/herdr-app/layouts ~/.config/herdr-app/themes ~/.config/herdr-app/mods
rsync -a /tmp/herdr-snow/layouts/ ~/.config/herdr-app/layouts/
rsync -a /tmp/herdr-snow/themes/ ~/.config/herdr-app/themes/
rsync -a /tmp/herdr-snow/mods/ ~/.config/herdr-app/mods/
```

Merge `mods/snow/keys.json` into `~/.config/herdr-app/keys.json`, then switch:

```sh
herdr-app do layout.switch --name snow
```

The bundled mods are the layout's dependencies: `snow`, `project-search`, `file-explorer`, `file-editor`, `git-panel`, `git-diff`, `agent-usage`, `spotlight`, `quick-actions`, `powertools-settings` and `editor-links`. `go-to-file` and `spotify-mini` are referenced by menus but are not bundled; those menu items do nothing without them.

## Keys

| Key | Action |
|---|---|
| `cmd-shift-a` | Ask Snow |
| `cmd-alt-space` | Launchpad |
| `ctrl-cmd-c` | Control Center |
| `ctrl-cmd-f` | Focus Mode |
| `cmd-shift-f` | Search in Project |
| `f4` / `shift-f4` | Next / previous search result |

The full expected set is in `mods/snow/keys.json`.

## What it needs

- macOS (tested on macOS 15).
- Herdr 0.1.19 or newer (tested on 0.1.21).
- A ~1352x848 window or larger; the rail is 90 px, the search panel 340 px, the Dock up to 1100 px.
- Optional: `blueutil` for Bluetooth control, `khal` for Calendar events, `brew` for the TUI Store.

Ask Snow uses a quiet-mode agent CLI when one is installed (`claude`, `codex`, `omp`, `gemini`, `aider`, `opencode`, `goose`, `crush`, `agy`, `antigravity`). Without one it still performs the built-in Mac commands.

The layout and mods are personal work; `mods/file-explorer` is derived from Herdr's `files` mod and `mods/file-explorer/icons` is Material Icon Theme. See `NOTICE` and the licenses inside those folders.
