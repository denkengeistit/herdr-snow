// macOS desk control for Herdr Snow: system readings, app/file launching, the
// Aqua-era switches (volume, Wi-Fi, Bluetooth, appearance), screenshots, and
// the small natural-language command parser the assistant and Spotlight share.
//
// Everything here is best-effort: a missing helper (blueutil, khal) or a denied
// Automation prompt becomes a short message, never a dead panel.

import { exec, home, appHome, notify, run, layout, setShared, shared } from "herdr";
import { platform } from "os";
import * as fs from "fs/promises";

export const IS_MAC = platform() === "darwin" || platform() === "macos";
export const IS_WIN = platform() === "win32";

const memo = new Map();
/** One promise per key for `ttl` ms; a failure is forgotten at once. */
export function cached(key, ttl, make) {
  const now = Date.now();
  const hit = memo.get(key);
  if (hit && now - hit.at < ttl) return hit.value;
  const value = Promise.resolve().then(make).catch((e) => {
    memo.delete(key);
    throw e;
  });
  memo.set(key, { at: now, value });
  return value;
}

const line = (s) => String(s ?? "").replace(/\r/g, "").trim();
const firstLine = (s) => line(s).split("\n")[0] ?? "";
const cleanError = (e) => String(e?.message ?? e ?? "Unknown error").replace(/\s+/g, " ").trim();

async function sh(script, opts = {}) {
  try {
    return await exec("sh", ["-c", script], { timeout: 15000, ...opts });
  } catch (e) {
    return { code: -1, stdout: "", stderr: cleanError(e) };
  }
}

export async function osa(script, timeout = 15000) {
  let r;
  try {
    r = await exec("osascript", ["-e", script], { timeout });
  } catch (e) {
    throw new Error(cleanError(e));
  }
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || "AppleScript did not answer");
  return line(r.stdout);
}

// ── readings ────────────────────────────────────────────────────────────────

async function batteryNow() {
  const r = await sh("pmset -g batt");
  if (r.code !== 0 || /no battery/i.test(r.stdout)) return null;
  const pct = /(\d+)%/.exec(r.stdout);
  if (!pct) return null;
  return {
    pct: Number(pct[1]),
    charging: /(charging|charged|AC Power)/i.test(r.stdout),
    state: /(charging|charged|discharging|finishing charge|AC attached)/i.exec(r.stdout)?.[1] ?? null,
  };
}

async function volumeNow() {
  const out = await osa("get volume settings").catch(() => "");
  const level = Number((/output volume:(\d+)/.exec(out) ?? [])[1] ?? 0);
  const muted = /output muted:true/.test(out);
  return { level, muted };
}

export async function wifiDevice() {
  return cached("snow.wifi.device", 10 * 60000, async () => {
    const r = await sh("networksetup -listallhardwareports");
    const m = /Hardware Port: (?:Wi-Fi|AirPort)[\s\S]*?Device: (\w+)/.exec(r.stdout);
    return m?.[1] ?? "en0";
  });
}

async function wifiNow() {
  const dev = await wifiDevice();
  const [power, net] = await Promise.all([
    sh(`networksetup -getairportpower ${dev}`),
    sh(`networksetup -getairportnetwork ${dev}`),
  ]);
  const on = /\bOn\b/.test(power.stdout);
  const ssid = (/Current Wi-Fi Network:\s*(.+)/.exec(net.stdout) ?? [])[1]?.trim() || null;
  return { device: dev, on, ssid };
}

async function bluetoothNow() {
  const r = await sh("blueutil -p");
  if (r.code !== 0) return { available: false, on: null };
  return { available: true, on: line(r.stdout) === "1" };
}

async function cpuNow() {
  const [ps, ncpu] = await Promise.all([sh("ps -A -o %cpu="), sh("sysctl -n hw.ncpu")]);
  let sum = 0;
  for (const row of ps.stdout.split("\n")) {
    const v = parseFloat(row.trim().replace(",", "."));
    if (Number.isFinite(v)) sum += v;
  }
  const cores = Math.max(1, Number(line(ncpu.stdout)) || 1);
  return Math.max(0, Math.min(100, Math.round(sum / cores)));
}

async function memoryNow() {
  const [vm, totalR] = await Promise.all([sh("vm_stat"), sh("sysctl -n hw.memsize")]);
  const total = Number(line(totalR.stdout)) || 0;
  const page = Number((/page size of (\d+) bytes/.exec(vm.stdout) ?? [])[1] ?? 4096) || 4096;
  const pages = (name) => {
    const m = new RegExp(`${name}:\\s+(\\d+)`).exec(vm.stdout);
    return Number(m?.[1] ?? 0);
  };
  const used = (pages("Pages active") + pages("Pages wired down") + pages("Pages occupied by compressor")) * page;
  return { pct: total ? Math.max(0, Math.min(100, Math.round((used / total) * 100))) : 0, used, total };
}

/** Battery, volume, network, Bluetooth, CPU and memory in one cached reading. */
export async function systemInfo() {
  return cached("snow.system", 4000, async () => {
    const [battery, volume, wifi, bluetooth, cpu, memory] = await Promise.all([
      batteryNow(), volumeNow(), wifiNow(), bluetoothNow(), cpuNow(), memoryNow(),
    ]);
    return { at: Date.now(), battery, volume, wifi, bluetooth, cpu, memory, clock: new Date() };
  });
}

/** A month grid, Monday first: weeks of seven entries (null for blank cells). */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const start = (first.getDay() + 6) % 7; // Monday = 0
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < start; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Upcoming events from khal, when it is installed and configured. [] otherwise. */
export async function eventsNow() {
  return cached("snow.events", 60000, async () => {
    const r = await sh("khal list today 14d");
    if (r.code !== 0) return [];
    return r.stdout.split("\n").map(line).filter((s) => s && !/^[A-Z][a-z]+day,/.test(s)).slice(0, 8);
  }).catch(() => []);
}

// ── launching ───────────────────────────────────────────────────────────────

export async function openPath(path) {
  const r = await exec("open", [path], { timeout: 15000 }).catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || `Cannot open ${path}`);
}

export async function openApp(name) {
  const r = await exec("open", ["-a", name], { timeout: 15000 }).catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || `No application named ${name}`);
}

export async function openURL(url) {
  if (!/^https?:\/\//i.test(url)) throw new Error("Only http(s) addresses open here.");
  await openPath(url);
}

/** A tab running `command`, then an interactive login shell, like tuiui's Run. */
export function runShell(command) {
  const c = String(command ?? "").trim();
  if (!c) throw new Error("There is no command to run.");
  const name = c.length > 28 ? `${c.slice(0, 27)}…` : c;
  run("tab.new", { name, argv: ["zsh", "-lc", `${c}; exec zsh -l`] });
  return `Opened a shell with: ${c}`;
}

export async function screenshot(mode = "full") {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const path = `${home()}/Desktop/Snow Shot ${stamp}.png`;
  const args = ["-x"];
  if (mode === "selection") args.push("-i");
  else if (mode === "window") args.push("-i", "-w");
  args.push(path);
  const r = await exec("screencapture", args, { timeout: 120000 }).catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || "The screenshot was cancelled.");
  notify({ title: "Screenshot saved", body: path, level: "success", timeout: 4500 });
  return path;
}

// ── switches ────────────────────────────────────────────────────────────────

export async function setVolume(level) {
  const v = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  await osa(`set volume output volume ${v}`);
  return `Volume ${v}`;
}
export async function mute(on) {
  await osa(`set volume output muted ${Boolean(on)}`);
  return on ? "Muted" : "Unmuted";
}
export async function setWifi(on) {
  const dev = await wifiDevice();
  const r = await exec("networksetup", ["-setairportpower", dev, on ? "on" : "off"], { timeout: 15000 })
    .catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Wi-Fi did not answer");
  return on ? "Wi-Fi on" : "Wi-Fi off";
}
export async function setBluetooth(on) {
  const r = await exec("blueutil", ["-p", on ? "1" : "0"], { timeout: 15000 })
    .catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error("Bluetooth needs blueutil (brew install blueutil).");
  return on ? "Bluetooth on" : "Bluetooth off";
}
export async function darkModeNow() {
  const out = await osa('tell application "System Events" to tell appearance preferences to get dark mode').catch(() => "false");
  return out === "true";
}
export async function setDarkMode(on) {
  await osa(`tell application "System Events" to tell appearance preferences to set dark mode to ${Boolean(on)}`);
  return on ? "Dark mode" : "Light mode";
}
export async function lockScreen() {
  try {
    await osa('tell application "System Events" to keystroke "q" using {control down, command down}');
    return "Screen locked";
  } catch {
    await openApp("ScreenSaverEngine");
    return "Screen saver started; lock it with your shortcut if needed.";
  }
}
export async function sleepMac() {
  await exec("pmset", ["sleepnow"], { timeout: 5000 }).catch(() => {});
  return "Going to sleep";
}
export async function emptyTrash() {
  await osa('tell application "Finder" to empty trash');
  return "Trash emptied";
}
export async function revealPath(path) {
  const r = await exec("open", ["-R", path], { timeout: 15000 }).catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || `Cannot reveal ${path}`);
}
export async function trashPath(path) {
  const safe = String(path).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  await osa(`tell application "Finder" to delete POSIX file "${safe}"`);
  return "Moved to the Trash";
}

// ── lists ───────────────────────────────────────────────────────────────────

export async function listApps() {
  return cached("snow.apps", 5 * 60000, async () => {
    const r = await sh('for d in /Applications /System/Applications "$HOME/Applications"; do [ -d "$d" ] && find "$d" -maxdepth 2 -name "*.app" -print 2>/dev/null; done');
    const seen = new Set();
    const out = [];
    for (const raw of r.stdout.split("\n")) {
      const path = raw.trim();
      if (!path.endsWith(".app") || seen.has(path)) continue;
      const name = path.split("/").pop().replace(/\.app$/i, "");
      if (name.startsWith(".")) continue;
      seen.add(path);
      out.push({ name, path, kind: "app" });
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  });
}

const TOOLS = ["btop", "htop", "lazygit", "yazi", "nvim", "vim", "tmux", "gh", "rg", "fd", "fzf", "jq", "dust", "duf", "procs", "k9s", "glow", "bat", "eza", "zoxide", "starship", "fastfetch", "neofetch", "cmatrix", "tig", "delta", "lazydocker", "macmon"];
export async function listTools() {
  return cached("snow.tools", 60000, async () => {
    const found = [];
    await Promise.all(TOOLS.map(async (tool) => {
      try {
        const r = await exec("which", [tool], { timeout: 4000 });
        if (r.code === 0 && line(r.stdout)) found.push(tool);
      } catch { /* not installed */ }
    }));
    return TOOLS.filter((t) => found.includes(t));
  });
}

export async function listProcesses() {
  return cached("snow.ps", 2500, async () => {
    const r = await sh("ps -A -o pid=,pcpu=,pmem=,comm= -r");
    return r.stdout.split("\n").map((row) => {
      const m = /^\s*(\d+)\s+([\d.]+)\s+([\d.]+)\s+(.+)$/.exec(row);
      if (!m) return null;
      return { pid: Number(m[1]), cpu: Number(m[2]), mem: Number(m[3]), name: m[4].split("/").pop() };
    }).filter(Boolean).slice(0, 40);
  });
}

export async function wifiNetworks() {
  const dev = await wifiDevice();
  return cached("snow.wifi.nets", 15000, async () => {
    const r = await sh(`networksetup -listpreferredwirelessnetworks ${dev}`);
    return r.stdout.split("\n").slice(1).map((s) => s.trim()).filter(Boolean);
  });
}

export async function connectWifi(ssid) {
  const dev = await wifiDevice();
  const r = await exec("networksetup", ["-setairportnetwork", dev, ssid], { timeout: 20000 })
    .catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || `Cannot join ${ssid}`);
  return `Joined ${ssid}`;
}

export async function btDevices() {
  return cached("snow.bt", 15000, async () => {
    const r = await sh("blueutil --paired --format json");
    if (r.code === 0) {
      try {
        const j = JSON.parse(r.stdout);
        const list = Array.isArray(j) ? j : (j.devices ?? []);
        return list.map((d) => ({ addr: d.address ?? d.addr ?? "", name: d.name ?? d.address ?? "device", connected: Boolean(d.connected) }));
      } catch { /* older blueutil */ }
    }
    const t = await sh("blueutil --paired");
    if (t.code !== 0) return [];
    return t.stdout.split("\n").map(line).filter(Boolean).map((row) => {
      const m = /^([0-9a-f-]{17})[, ]+(.*)$/i.exec(row);
      return m ? { addr: m[1], name: m[2].replace(/,\s*(true|false)$/i, ""), connected: /,\s*true$/i.test(row) } : null;
    }).filter(Boolean);
  }).catch(() => []);
}

export async function setBtDevice(addr, connect) {
  const r = await exec("blueutil", [connect ? "--connect" : "--disconnect", addr], { timeout: 20000 })
    .catch((e) => ({ code: -1, stderr: cleanError(e) }));
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || "Bluetooth did not answer");
  return connect ? "Connected" : "Disconnected";
}

/** Desktop files, folders first. */
export async function listDesktop(dir = `${home()}/Desktop`) {
  const names = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  return names
    .filter((d) => !d.name.startsWith("."))
    .map((d) => ({ name: d.name, path: `${dir}/${d.name}`, dir: d.isDirectory() }))
    .sort((a, b) => (Number(b.dir) - Number(a.dir)) || a.name.localeCompare(b.name))
    .slice(0, 60);
}


/** A small TUIUI-style store: terminal apps a person can install with Homebrew. */
export const STORE = [
  { name: "btop", cmd: "btop", formula: "btop", what: "Resource monitor", keywords: "cpu memory monitor" },
  { name: "htop", cmd: "htop", formula: "htop", what: "Process viewer", keywords: "cpu memory processes" },
  { name: "lazygit", cmd: "lazygit", formula: "lazygit", what: "Git TUI", keywords: "git commit branch" },
  { name: "yazi", cmd: "yazi", formula: "yazi", what: "File manager", keywords: "files browse" },
  { name: "neovim", cmd: "nvim", formula: "neovim", what: "Editor", keywords: "vim editor code" },
  { name: "tmux", cmd: "tmux", formula: "tmux", what: "Terminal multiplexer", keywords: "session panes" },
  { name: "gh", cmd: "gh", formula: "gh", what: "GitHub CLI", keywords: "github pr issue" },
  { name: "ripgrep", cmd: "rg", formula: "ripgrep", what: "Fast search", keywords: "grep search" },
  { name: "fd", cmd: "fd", formula: "fd", what: "Find files", keywords: "find files" },
  { name: "fzf", cmd: "fzf", formula: "fzf", what: "Fuzzy finder", keywords: "filter pick" },
  { name: "jq", cmd: "jq", formula: "jq", what: "JSON processor", keywords: "json query" },
  { name: "dust", cmd: "dust", formula: "dust", what: "Disk usage", keywords: "disk size" },
  { name: "duf", cmd: "duf", formula: "duf", what: "Disk free", keywords: "disk space" },
  { name: "procs", cmd: "procs", formula: "procs", what: "Process viewer", keywords: "process ps" },
  { name: "k9s", cmd: "k9s", formula: "k9s", what: "Kubernetes TUI", keywords: "k8s cluster" },
  { name: "glow", cmd: "glow", formula: "glow", what: "Markdown reader", keywords: "markdown read" },
  { name: "bat", cmd: "bat", formula: "bat", what: "Cat with wings", keywords: "cat syntax" },
  { name: "eza", cmd: "eza", formula: "eza", what: "Modern ls", keywords: "ls files colors" },
  { name: "zoxide", cmd: "zoxide", formula: "zoxide", what: "Smarter cd", keywords: "cd jump" },
  { name: "starship", cmd: "starship", formula: "starship", what: "Prompt", keywords: "shell prompt" },
  { name: "fastfetch", cmd: "fastfetch", formula: "fastfetch", what: "System fetch", keywords: "neofetch info" },
  { name: "cmatrix", cmd: "cmatrix", formula: "cmatrix", what: "Rain", keywords: "matrix fun" },
  { name: "tig", cmd: "tig", formula: "tig", what: "Git browser", keywords: "git log" },
  { name: "delta", cmd: "delta", formula: "git-delta", what: "Git diff pager", keywords: "diff git" },
  { name: "lazydocker", cmd: "lazydocker", formula: "lazydocker", what: "Docker TUI", keywords: "docker containers" },
  { name: "macmon", cmd: "macmon", formula: "macmon", what: "Apple silicon monitor", keywords: "cpu gpu temperature" },
];

export async function installTool(formula) {
  const r = await exec("brew", ["install", formula], { timeout: 600000 }).catch((e) => {
    throw new Error(cleanError(e));
  });
  if (r.code !== 0) throw new Error(firstLine(r.stderr) || `brew could not install ${formula}`);
  memo.delete("snow.tools");
  return `Installed ${formula}`;
}

// ── Herdr window switches ───────────────────────────────────────────────────

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

/** Hide the rail, dock and Finder title row, or bring them back. */
export function setZen(on, zoom = false) {
  const tree = layout();
  const node = (id) => findNode(tree, id);
  const rail = node("rail"), dock = node("dock"), finder = node("finder");
  const wantHidden = Boolean(on);
  if (Boolean(rail?.hidden) !== wantHidden) run("layout.toggle", { id: "rail" });
  if (Boolean(dock?.hidden) !== wantHidden) run("layout.toggle", { id: "dock" });
  if (finder && Boolean(finder.hidden) !== wantHidden) run("layout.toggle", { id: "finder" });
  if (zoom) {
    const zoomed = Boolean(shared("snow.zen.zoomed"));
    if (wantHidden && !zoomed) { run("pane.zoom"); setShared("snow.zen.zoomed", true); }
    else if (!wantHidden && zoomed) { run("pane.zoom"); setShared("snow.zen.zoomed", false); }
  }
  setShared("snow.zen", wantHidden);
  return wantHidden ? (zoom ? "Focus mode" : "Simple view") : "Chrome back";
}

export function toggleZen(zoom = false) {
  const tree = layout();
  const on = !(findNode(tree, "rail")?.hidden && findNode(tree, "dock")?.hidden);
  return setZen(!on, zoom);
}

// ── agent helpers ───────────────────────────────────────────────────────────

const HEADLESS = {
  claude: (p) => ["-p", p],
  codex: (p) => ["exec", p],
  opencode: (p) => ["run", p],
  gemini: (p) => ["-p", p],
  aider: (p) => ["--message", p, "--yes"],
  goose: (p) => ["run", "-t", p],
  crush: (p) => ["run", "-p", p],
  agy: (p) => ["-i", p],
  antigravity: (p) => ["-i", p],
  omp: (p) => ["--allow-home", "-p", p],
  "oh-my-pi": (p) => ["--allow-home", "-p", p],
};

export function headlessArgs(agent, prompt) {
  const name = String(agent?.key ?? agent?.name ?? "").toLowerCase();
  for (const key of Object.keys(HEADLESS)) {
    if (name === key || name.includes(key)) return HEADLESS[key](prompt);
  }
  return null;
}

export function assistantDir() {
  return `${appHome()}/data/snow/assistant`;
}

const BRIEFING = `# Snow, the assistant inside Herdr

You are Snow, the desktop assistant in a Snow Leopard-inspired Herdr shell.
You run on the user's Mac. Help with code, files, apps, and the rest of the
machine. Keep answers short and concrete.

## Herdr commands you can suggest

- \`herdr-app do space.new --folder .\`, \`tab.new\`, \`pane.split:right\`
- \`herdr-app do layout.switch --name snow\`, \`layout.toggle --id rail\`
- \`hc ls --json\`, \`hc read t3 --lines 50\`, \`hc run -- <cmd>\`
- \`osascript\`, \`open\`, \`screencapture\`, \`pmset\`, \`networksetup\`

## Rules

- Never quit or restart Herdr unless the user explicitly asks.
- Confirm destructive actions (delete, overwrite, force-push) before running them.
- Do not put secrets or API keys in this folder or in logs.
- If you need to see the desktop, read \`herdr-app ls\` and \`herdr-app status\`.
`;

/** Stamp AGENTS.md where the agent CLI starts, so it reads the Snow briefing. */
export async function ensureBriefing() {
  const dir = assistantDir();
  await fs.mkdir(dir, { recursive: true }).catch(() => {});
  const path = `${dir}/AGENTS.md`;
  try {
    const old = await fs.readFile(path, "utf8");
    if (old === BRIEFING) return dir;
    await fs.writeFile(path, BRIEFING, "utf8");
  } catch {
    await fs.writeFile(path, BRIEFING, "utf8").catch(() => {});
  }
  return dir;
}

const shellQuote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/**
 * Asks a quiet-mode agent in the background and waits for it however long it
 * takes. The run is detached into files (a headless answer can easily outlast
 * one exec timeout), then watched in 180-second slices: a slice ending means
 * only "still working", never an answer.
 */
export async function askAI(agent, prompt, opts = {}) {
  if (!agent?.run?.length) throw new Error("No agent is selected.");
  const full = `${prompt}`;
  const args = headlessArgs(agent, full);
  if (!args) throw new Error(`${agent.name} has no quiet mode here; open it in a tab instead.`);
  const dir = await ensureBriefing();
  const runDir = `${assistantDir()}/runs/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const outPath = `${runDir}/stdout`;
  const errPath = `${runDir}/stderr`;
  const codePath = `${runDir}/code`;
  const scriptPath = `${runDir}/run.sh`;
  const cmd = [agent.run[0], ...agent.run.slice(1), ...args].map(shellQuote).join(" ");
  await fs.mkdir(runDir, { recursive: true }).catch(() => {});
  await fs.writeFile(scriptPath, [
    "#!/bin/sh",
    `cd ${shellQuote(dir)} || exit 90`,
    `${cmd} < /dev/null > ${shellQuote(outPath)} 2> ${shellQuote(errPath)}`,
    `printf '%s' "$?" > ${shellQuote(codePath)}`,
    "",
  ].join("\n"), "utf8");

  const read = async (path) => {
    try { return await fs.readFile(path, "utf8"); } catch { return null; }
  };
  const drop = () => dropRun(runDir);
  let pid = 0;
  try {
    // nohup + redirects let the script outlive this exec call entirely.
    const started = await exec("sh", ["-c", `nohup sh ${shellQuote(scriptPath)} >/dev/null 2>&1 & echo $!`], { cwd: dir, timeout: 15000 });
    pid = Number.parseInt(String(started.stdout ?? "").trim(), 10);
  } catch (e) {
    await drop();
    throw new Error(cleanError(e));
  }
  if (!Number.isFinite(pid) || pid <= 0) {
    await drop();
    throw new Error(`Could not start ${agent.name}.`);
  }

  const alive = async () => {
    try {
      const r = await exec("sh", ["-c", `kill -0 ${pid} 2>/dev/null`], { timeout: 5000 });
      return r.code === 0;
    } catch { return false; }
  };

  let codeText = null;
  for (;;) {
    codeText = await read(codePath);
    if (codeText !== null) break;
    if (!(await alive())) {
      // The script writes its exit code on the way out; give that last write
      // a moment before calling the run lost.
      await exec("sleep", ["0.2"], { timeout: 5000 }).catch(() => {});
      codeText = await read(codePath);
      if (codeText === null) {
        await drop();
        throw new Error(`${agent.name} stopped before answering.`);
      }
      break;
    }
    // One 180-second slice. A timeout here means the agent is still working,
    // so the next loop checks the files and waits again.
    await exec("sh", ["-c", `while kill -0 ${pid} 2>/dev/null; do sleep 2; done`], { timeout: 180000 }).catch(() => {});
  }

  const [stdout, stderr] = await Promise.all([read(outPath), read(errPath)]);
  const code = Number.parseInt(String(codeText).trim(), 10);
  const out = line(stdout) || line(stderr);
  // Claim the run before returning it. If a reloaded copy of the assistant (or
  // this one) already claimed it, its answer is already in the transcript.
  const mine = await claimRun(runDir);
  await dropRun(runDir);
  if (!mine) return null;
  if (code !== 0 && !out) throw new Error(`${agent.name} exited ${Number.isFinite(code) ? code : "without a status"}`);
  return cleanAnswer(out || "(No answer.)");
}

const cleanAnswer = (s) => String(s ?? "").replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");

/**
 * A finished run is claimed by writing a marker inside its folder. The first
 * copy to claim it shows the answer; every other copy skips it. This keeps the
 * answer alive across a mod reload, which kills the task that started the run.
 */
export async function claimRun(dir) {
  try {
    const r = await exec("mkdir", [`${dir}/shown`], { timeout: 5000 });
    return r.code === 0;
  } catch { return false; }
}

export async function dropRun(dir) {
  await exec("rm", ["-rf", dir], { timeout: 5000 }).catch(() => {});
}

const runsRoot = () => `${assistantDir()}/runs`;

async function runNames() {
  try { return await fs.readdir(runsRoot()); } catch { /* older fs shim */ }
  try {
    const r = await exec("ls", ["-1", runsRoot()], { timeout: 5000 });
    return String(r.stdout ?? "").split("\n").filter(Boolean);
  } catch { return []; }
}

async function exists(path) {
  try {
    const r = await exec("test", ["-e", path], { timeout: 5000 });
    return r.code === 0;
  } catch { return false; }
}

/** The answer a run has written, or null while it is still working. */
export async function readRun(dir) {
  try {
    const code = Number.parseInt(String(await fs.readFile(`${dir}/code`, "utf8")).trim(), 10);
    const [stdout, stderr] = await Promise.all([
      fs.readFile(`${dir}/stdout`, "utf8").catch(() => ""),
      fs.readFile(`${dir}/stderr`, "utf8").catch(() => ""),
    ]);
    const out = line(stdout) || line(stderr);
    const text = out || (code !== 0 ? `Exited ${Number.isFinite(code) ? code : "without a status"}` : "(No answer.)");
    return { dir, text: cleanAnswer(text), code: Number.isFinite(code) ? code : -1 };
  } catch { return null; }
}

/**
 * Runs started at or after `since` that no copy has shown yet. `done` holds
 * finished answers; `working` says at least one is still writing its output.
 */
export async function scanRuns(since = 0) {
  const names = (await runNames())
    .map((name) => ({ name, at: Number.parseInt(name.split("-")[0], 10) }))
    .filter((r) => Number.isFinite(r.at) && r.at >= since - 2000)
    .sort((a, b) => a.at - b.at);
  const done = [];
  let working = false;
  for (const { name } of names) {
    const dir = `${runsRoot()}/${name}`;
    if (await exists(`${dir}/shown`)) continue;
    const run = await readRun(dir);
    if (run) done.push(run);
    else working = true;
  }
  return { working, done };
}

// ── the command grammar ─────────────────────────────────────────────────────

/** Understands the short commands people type into the Snow assistant/Spotlight. */
export function parseIntent(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return null;
  const t = raw.replace(/\s+/g, " ");
  const low = t.toLowerCase();

  let m = /^(?:open|launch|start)\s+(.+)$/i.exec(t);
  if (m) {
    const what = m[1].trim();
    if (/^(https?:\/\/|www\.)/i.test(what)) return { kind: "url", text: what };
    if (what.startsWith("/") || what.startsWith("~")) return { kind: "path", text: what };
    return { kind: "app", text: what };
  }
  m = /^(?:volume|vol)\s+(\d{1,3})$/i.exec(t);
  if (m) return { kind: "volume", value: Number(m[1]) };
  if (/^(mute|silence)$/i.test(low)) return { kind: "mute", value: true };
  if (/^unmute$/i.test(low)) return { kind: "mute", value: false };
  m = /^(?:wifi|wi-fi)\s+(on|off)$/i.exec(low);
  if (m) return { kind: "wifi", value: m[1] === "on" };
  m = /^bluetooth\s+(on|off)$/i.exec(low);
  if (m) return { kind: "bluetooth", value: m[1] === "on" };
  if (/^(dark|night)\s*(mode)?$/i.test(low)) return { kind: "dark", value: true };
  if (/^(light|day)\s*(mode)?$/i.test(low)) return { kind: "dark", value: false };
  m = /^(screenshot|screen shot|grab screen)(?:\s+(selection|window|full))?$/i.exec(low);
  if (m) return { kind: "screenshot", mode: m[2] ?? "full" };
  if (/^(lock|lock screen)$/i.test(low)) return { kind: "lock" };
  if (/^(sleep|sleep mac)$/i.test(low)) return { kind: "sleep" };
  if (/^(empty trash|empty the trash|trash)$/i.test(low)) return { kind: "trash" };
  m = /^(?:search|google|web)\s+(.+)$/i.exec(t);
  if (m) return { kind: "web", text: m[1] };
  m = /^(?:run|shell|exec)\s+(.+)$/i.exec(t);
  if (m) return { kind: "shell", text: m[1] };
  if (/^(new tab|tab new)$/i.test(low)) return { kind: "herdr", run: ["tab.new"] };
  if (/^(new space|space new)$/i.test(low)) return { kind: "herdr", run: ["space.new"] };
  m = /^split(?:\s+(right|down|below))?$/i.exec(low);
  if (m) return { kind: "herdr", run: ["pane.split", { direction: m[1] === "down" || m[1] === "below" ? "down" : "right" }] };
  if (/^(zoom|zoom pane|maximize pane)$/i.test(low)) return { kind: "herdr", run: ["pane.zoom"] };
  if (/^(focus mode|zen|distraction free)$/i.test(low)) return { kind: "zen" };
  if (/^(simple view|simple)$/i.test(low)) return { kind: "simple" };
  if (/^(assistant|ask snow|ai)$/i.test(low)) return { kind: "panel", panel: "assistant" };
  if (/^(launchpad|apps|applications)$/i.test(low)) return { kind: "panel", panel: "launchpad" };
  if (/^(control center|controls)$/i.test(low)) return { kind: "panel", panel: "system" };
  if (/^(calendar|date|events)$/i.test(low)) return { kind: "panel", panel: "calendar" };
  if (/^(activity monitor|processes|force quit)$/i.test(low)) return { kind: "panel", panel: "processes" };
  if (/^(finder|files)$/i.test(low)) return { kind: "panel", panel: "files" };
  if (/^(store|tui store|app store)$/i.test(low)) return { kind: "panel", panel: "store" };
  if (/^(status|battery|cpu|memory|system|stats)$/i.test(low)) return { kind: "status", text: low };
  if (/^(time|clock)$/i.test(low)) return { kind: "clock" };
  return null;
}

/** Runs a parsed intent; returns a short sentence for the transcript. */
export async function performIntent(it) {
  switch (it.kind) {
    case "app": await openApp(it.text); return `Opened ${it.text}`;
    case "path": await openPath(it.text); return `Opened ${it.text}`;
    case "url": await openURL(it.text); return `Opened ${it.text}`;
    case "volume": return setVolume(it.value);
    case "mute": return mute(it.value);
    case "wifi": return setWifi(it.value);
    case "bluetooth": return setBluetooth(it.value);
    case "dark": return setDarkMode(it.value);
    case "screenshot": return `Saved ${await screenshot(it.mode)}`;
    case "lock": return lockScreen();
    case "sleep": return sleepMac();
    case "trash": return emptyTrash();
    case "web": await openURL(`https://www.google.com/search?q=${encodeURIComponent(it.text)}`); return `Searching for ${it.text}`;
    case "shell": return runShell(it.text);
    case "herdr": run(it.run[0], it.run[1] ?? {}); return `Done: ${it.run[0]}`;
    case "zen": return toggleZen(true);
    case "simple": return setZen(true, false);
    default: return "Done";
  }
}
