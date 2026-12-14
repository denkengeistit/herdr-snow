// Spotlight's sources and scoring. Nothing here touches the app, so it runs
// under `node` for tests: rank() over a list, calc() for the answer row, and
// listFiles() is the only networked bit (it takes `exec` as an argument).

// A safe arithmetic evaluator for the answer row: numbers, + - * / % ^,
// parentheses, unary minus. Returns the value, or null when `text` is not one.
export function calc(text) {
  // Comma kept: in PL locale it is the decimal separator ("5*3,5" = 17.5).
  // Only spaces and underscores are stripped.
  const s = String(text ?? "").replace(/[\s_]/g, "").replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
  if (!s || !/^[-+*/%^().\d]+$/.test(s)) return null;
  // It must hold an operator (and not be one bare number) to be worth answering.
  if (!/[+\-*/%^]/.test(s.replace(/^[-(+]+/, "").replace(/[-+)]+$/, ""))) return null;
  let i = 0;
  const peek = () => s[i];
  function num() {
    let neg = false;
    while (peek() === "-" || peek() === "+") { if (peek() === "-") neg = !neg; i++; }
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") throw 0;
      i++;
      return neg ? -v : v;
    }
    const at = i;
    while (i < s.length && (s[i] >= "0" && s[i] <= "9" || s[i] === ".")) i++;
    if (i === at) throw 0;
    const v = Number(s.slice(at, i));
    if (!Number.isFinite(v)) throw 0;
    return neg ? -v : v;
  }
  function pow() {
    let v = num();
    while (peek() === "^") { i++; v = Math.pow(v, num()); }
    return v;
  }
  function term() {
    let v = pow();
    for (;;) {
      const c = peek();
      if (c === "*" || c === "/" || c === "%") { i++; const r = pow(); v = c === "*" ? v * r : c === "/" ? v / r : v % r; }
      else return v;
    }
  }
  function expr() {
    let v = term();
    for (;;) {
      const c = peek();
      if (c === "+" || c === "-") { i++; const r = term(); v = c === "+" ? v + r : v - r; }
      else return v;
    }
  }
  try {
    const v = expr();
    if (i !== s.length || typeof v !== "number" || !Number.isFinite(v)) return null;
    return v;
  } catch {
    return null;
  }
}

// `1234.5` for people: at most 10 significant digits, no exponent below 1e15.
export function fmt(v) {
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
  return String(Number(v.toPrecision(10)));
}

const BREAK = "/-_. :/\\";
const starts = (s, i) => i === 0 || BREAK.includes(s[i - 1]);

// How well `term` names `text`: 1000s for a piece at a word start (whole name
// best), 100s for pieces anywhere, then letters in order. -1: it doesn't.
function score(text, term) {
  const t = text.toLowerCase();
  const whole = (from) => {
    for (let k = t.indexOf(term, from); k >= 0; k = t.indexOf(term, k + 1)) if (starts(t, k)) return k;
    return t.indexOf(term, from);
  };
  let k = whole(0);
  if (k >= 0) return 1000 + (k === 0 ? 400 : starts(t, k) ? 300 : 100) - Math.min(t.length, 99);
  k = t.indexOf(term);
  if (k >= 0) return 600 + (starts(t, k) ? 100 : 0);
  let at = -1;
  for (let c = 0; c < term.length; c++) {
    at = t.indexOf(term[c], at + 1);
    if (at < 0) return -1;
  }
  return 100;
}

// The items for `text`, best first, at most `most`. An item is
// { name, keywords, rank?, ... }; `rank` breaks ties (higher first).
export function rank(items, text, most = 9) {
  const terms = String(text ?? "").toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return items.slice(0, most);
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const hay = `${it.name} ${it.keywords ?? ""}`.toLowerCase();
    let v = 0;
    for (const term of terms) {
      const s = Math.max(score(it.name, term), score(hay, term) > 0 ? score(hay, term) / 2 : -1);
      if (s < 0) { v = -1; break; }
      v += s;
    }
    if (v > 0) out.push({ it, v: v + (it.rank ?? 0) + 0 });
  }
  out.sort((a, b) => b.v - a.v);
  return out.slice(0, most).map((r) => r.it);
}

// A folder's files, for the file results: rg's list, capped. Throws on failure.
export async function listFiles(exec, cwd, on, cap = 8000) {
  const r = await exec("rg", ["--files", "--hidden", "--glob", "!.git/", "--no-messages"], { cwd, on, timeout: 6000 });
  return r.stdout.split("\n").filter(Boolean).slice(0, cap);
}

// The live TuiUI apps, from its daemon; [] when it cannot answer. The `ps`
// listing's shape is the daemon's: take the first word of every line that
// looks like a name.
export async function tuiuiApps(exec) {
  let out;
  try {
    out = (await exec("tuiui", ["ps"], { timeout: 2500 })).stdout;
  } catch {
    return [];
  }
  const names = new Set();
  for (const line of out.split("\n")) {
    const w = line.trim().split(/\s+/)[0];
    if (w && /^[a-zA-Z][\w+.-]*$/.test(w) && !/^(name|app|pid|state|-)$/i.test(w)) names.add(w);
  }
  return [...names];
}

// The live Herdr TUI terminals (the nested client), from this machine's core.
export async function herdrTui(hc) {
  let data;
  try {
    data = JSON.parse((await hc(["ls", "--json"])).stdout);
  } catch {
    return [];
  }
  return (data?.terminals ?? [])
    .filter((t) => t.state === "live" && (t.agent === "herdr" || (t.argv ?? []).includes("herdr")))
    .map((t) => ({ address: t.address, where: t.where ?? "" }));
}

// Installed macOS application bundles, for the "apps" results. One shell pass;
// the same list every open.
export async function listApps(exec, cap = 400) {
  const script = 'for d in /Applications /System/Applications "$HOME/Applications"; do [ -d "$d" ] && find "$d" -maxdepth 2 -name "*.app" -print 2>/dev/null; done';
  const r = await exec("sh", ["-c", script], { timeout: 8000 });
  const seen = new Set();
  const out = [];
  for (const raw of r.stdout.split("\n")) {
    const path = raw.trim();
    if (!path.endsWith(".app") || seen.has(path)) continue;
    const name = path.split("/").pop().replace(/\.app$/i, "");
    if (name.startsWith(".")) continue;
    seen.add(path);
    out.push({ name, path });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out.slice(0, cap);
}
