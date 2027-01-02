// Checks every state of the screens in every theme, size and text size.
// Reference:  node checks/check.cjs
// Real app:   node checks/check.cjs --url http://localhost:5173/states.html   (the app must offer APP.states and APP.look, see START-HERE.md)
// One state:  node checks/check.cjs --only lesson.typing
const path = require("path"), fs = require("fs"), { execFileSync } = require("child_process");
const root = path.join(__dirname, ".."), arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; };
const nvm = path.join(process.env.HOME || "", ".nvm/versions/node");
const spots = [process.env.PLAYWRIGHT, "playwright", "@playwright/test", ...(fs.existsSync(nvm) ? fs.readdirSync(nvm).map((v) => path.join(nvm, v, "lib/node_modules/@playwright/cli/node_modules/playwright")) : [])];
let pw; for (const p of spots) { try { if (p) { pw = require(p); break; } } catch { /* next */ } }
if (!pw) throw new Error("Playwright not found. Set PLAYWRIGHT to its folder.");

const T = ["charcoal", "rosewood", "gold"], sizes = [];
for (const theme of T) for (const light of ["night", "day"]) sizes.push({ name: `${theme} ${light}`, w: 411, h: 915, o: { theme, light } });
for (const theme of T) sizes.push({ name: `${theme} 200% text`, w: 411, h: 915, o: { theme, text: 2 } }, { name: `${theme} keyboard`, w: 411, h: 915, o: { theme, kb: true }, kb: true }, { name: `${theme} keyboard, 200% text`, w: 411, h: 915, o: { theme, text: 2, kb: true }, kb: true }, { name: `${theme} 360 wide`, w: 360, h: 740, o: { theme } }, { name: `${theme} laptop`, w: 1440, h: 900, o: { theme } });
sizes.push({ name: "charcoal 320 wide", w: 320, h: 640, o: {} }, { name: "charcoal 768 wide", w: 768, h: 1024, o: {} }, { name: "charcoal laptop, 200% zoom", w: 720, h: 450, o: {} }, { name: "charcoal phone sideways", w: 915, h: 411, o: {} }, { name: "rosewood phone sideways", w: 915, h: 411, o: { theme: "rosewood" } });

// Runs inside the page
function look({ kb, wide }) {
  const bad = [], add = (what, el, more = "") => bad.push(`${what}: ${el ? `<${el.tagName.toLowerCase()} ${String(el.className.baseVal ?? el.className).slice(0, 30)}> "${(el.textContent || el.placeholder || "").trim().slice(0, 40)}"` : ""} ${more}`.trim());
  const box = (el) => el.getBoundingClientRect(), vis = (el) => { const r = box(el); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && !el.closest(".unseen, [aria-hidden=true]"); };
  const over = document.querySelector("[role=dialog]"), scope = over || document.querySelector(".app"), all = [...scope.querySelectorAll("*")].filter(vis);
  const W = innerWidth, scrollsX = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) return true; return false; };
  if (document.documentElement.scrollWidth > W + 1) add("page is wider than the screen", null, `${document.documentElement.scrollWidth} > ${W}`);
  for (const el of all) { const r = box(el); if ((r.right > W + 1 || r.left < -1) && !scrollsX(el)) { add("sticks out", el, `${Math.round(r.left)}..${Math.round(r.right)}`); break; } }
  // targets
  const min = wide ? 32 : 48;
  for (const el of all.filter((e) => e.matches("button, a[href], label.pick, label.tile, .seg label, textarea, input:not([type=radio]):not([type=checkbox])") && !e.matches(".skip"))) {
    const r = box(el), h = el.matches("input, textarea") ? box(el.closest("label, .box") || el).height : r.height;
    if (h < min - 0.5 || (r.width < min - 0.5 && !el.matches("textarea, input"))) add("target too small", el, `${Math.round(r.width)}x${Math.round(h)}`);
    const name = (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.textContent || (el.closest("label") || {}).textContent || "").trim(); if (!name) add("no name", el);
  }
  // contrast of every text with what lies behind it
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const lum = (p) => p.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (el) => { for (let e = el; e; e = e.parentElement) { const p = rgb(getComputedStyle(e).backgroundColor); if (p[3] > 250) return p; } return rgb(getComputedStyle(document.body).backgroundColor); };
  const seen = new Set();
  for (const el of all) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()), ph = el.matches("textarea, input") && el.placeholder && !el.value; if (!own && !ph) continue;
    const st = getComputedStyle(el, ph ? "::placeholder" : null), col = el instanceof SVGElement ? st.fill : st.color, back = el instanceof SVGElement ? rgb(getComputedStyle(el.ownerSVGElement.querySelector("rect")).fill) : behind(el), key = col + back + st.fontSize; if (seen.has(key)) continue; seen.add(key);
    const [a, b] = [lum(rgb(col)), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05), big = parseFloat(st.fontSize) >= 24; if (r < (big ? 3 : 4.5)) add("contrast", el, r.toFixed(2));
    if (parseFloat(st.fontSize) < 12) add("text under 12", el, st.fontSize); if (st.textTransform === "uppercase") add("capitals", el);
  }
  // cut-off text
  for (const el of all) { const st = getComputedStyle(el); if (/hidden|clip/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 2 && !el.closest(".fold, .top .name") && !el.matches(".parts, .parts i, html, body")) add("cut off", el, `${el.scrollHeight} > ${el.clientHeight}`); }
  // nothing on top of anything else: what is left of each after scrolling and cutting
  const seenPart = (el) => { let { left, top, right, bottom } = box(el); for (let e = el.parentElement; e; e = e.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(e).overflowY)) { const r = box(e); left = Math.max(left, r.left); right = Math.min(right, r.right); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); } return { left, top, right, bottom }; };
  const solid = all.filter((e) => e.matches("button, textarea, input:not([type=radio]), h1, h2, h3, p, label.pick, label.tile, .seg label, .a, .value") && !e.matches(".skip")).map((e) => [e, seenPart(e)]).filter(([, r]) => r.right - r.left > 1 && r.bottom - r.top > 1);
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) { const [a, p] = solid[i], [b, q] = solid[j]; if (a.contains(b) || b.contains(a)) continue; const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (w > 2 && h > 2 && !(h < 15 && [a, b].filter((e) => e.matches(".act")).length === 1 && [a, b].some((e) => !e.matches("button, input, textarea")))) add("lies on top of", a, `and "${(b.textContent || b.placeholder || "").trim().slice(0, 30)}" by ${Math.round(w)}x${Math.round(h)}`); }
  // one main button, one h1
  const mains = all.filter((e) => e.matches("[data-ui=main]")); if (mains.length > 1) add("more than one main button", null, mains.map((e) => e.textContent).join(" | "));
  const h1 = document.querySelectorAll(".app h1").length; if (h1 !== 1 && !over) add("needs one h1", null, String(h1));
  // while typing: the question and the answer box stay in view
  const bottom = innerHeight - parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--keyboard") || 0);
  const ans = scope.querySelector("[data-ui=answer]"), q = scope.querySelector("[data-ui=ask]");
  if (kb && ans) { const r = box(ans); if (r.bottom > bottom + 1 || r.height < 36) add("answer box hidden", ans, `${Math.round(r.top)}..${Math.round(r.bottom)} of ${bottom}`); if (q && document.querySelector("[data-screen^=lesson]")) { const p = box(q.closest(".pinned") || q), lh = parseFloat(getComputedStyle(q).lineHeight); if (Math.min(p.bottom, r.top) - Math.max(p.top, 28) < Math.min(lh * 1.4, box(q).height - 4)) add("question hidden while typing", q, `${Math.round(p.top)}..${Math.round(p.bottom)}`); } }
  // words
  const text = scope.innerText; const m = text.match(/[·→•]|\p{Extended_Pictographic}|\b(oops|please|sorry|submit|click here|something went wrong|seamless|effortless|supercharge|unlock|elevate)\b|undefined|\[object|\{\w+\}/iu); if (m && !/[©®™]/.test(m[0]) && !/^•$/.test(m[0])) add("word or sign", null, m[0]);
  return bad;
}

(async () => {
  const b = await pw.chromium.launch({ channel: process.env.CHANNEL || "chrome" }), url = arg("url") || `file://${root}/ui/index.html`, only = arg("only"), found = new Map(); let n = 0, count = 0;
  const seen = new Set(), work = [...sizes]; const run = async () => {
    for (let z = work.shift(); z; z = work.shift()) {
      const p = await b.newPage({ viewport: { width: z.w, height: z.h } }); p.on("pageerror", (e) => note(z, "", `script error: ${e}`)); p.on("console", (m) => m.type() === "error" && note(z, "", `console: ${m.text()}`));
      await p.goto(url); await p.evaluate(() => document.fonts.ready); await p.addStyleTag ? 0 : 0;
      const ids = (await p.evaluate(() => [...APP.states.keys()])).filter((i) => !only || i.startsWith(only)); count = ids.length;
      for (const id of ids) { await p.evaluate(([i, o]) => { APP.look(i, o); for (const a of document.getAnimations()) a.finish(); }, [id, z.o]); for (const x of await p.evaluate(look, { kb: z.kb, wide: z.w >= 900 })) note(z, id, x); n++; }
      if (!only && !arg("url")) for (const k of await p.evaluate(() => [...UI.seen])) seen.add(k);
      await p.close();
    } };
  const note = (z, id, what) => { const k = `${id}  ${what.replace(/\d+(\.\d+)?/g, "#")}`; if (!found.has(k)) found.set(k, { id, what, where: [] }); found.get(k).where.push(z.name); };
  await Promise.all(Array.from({ length: 6 }, run));
  // a change of the theme moves nothing on the page where it is changed
  const still = async ([w, text]) => {
    const p = await b.newPage({ viewport: { width: w, height: 915 } }); await p.goto(url); let first = null;
    for (const light of ["night", "day"]) for (const theme of T) {
      await p.evaluate(([i, o]) => APP.look(i, o), ["settings.look", { theme, light, text }]); await p.evaluate(() => document.fonts.ready);
      const now = await p.evaluate(() => Object.fromEntries([[".tile", "left top width height"], [".mini", "left top width height"], [".mini > span", "left top width height"], [".section", "height"], [".section h2", "top height"], [".seg label", "top height"], [".group", "top"]].flatMap(([q, sides]) => [...document.querySelectorAll(q)].flatMap((el, i) => sides.split(" ").map((side) => [`${q} ${i + 1} ${side}`, el.getBoundingClientRect()[side]])))));
      first ??= now; n++;
      for (const [what, v] of Object.entries(now)) if (Math.abs(v - first[what]) > 0.6) note({ name: `${theme} ${light}, ${w} wide, ${text * 100}% text` }, "settings.look", `moves with the theme: ${what}, ${Math.round(v - first[what])}`);
      if (text === 1 && new Set([1, 2, 3].map((i) => Math.round(now[`.tile ${i} top`]))).size !== 1) note({ name: `${theme} ${light}, ${w} wide` }, "settings.look", "the themes don't stand in one row");
    }
    await p.close();
  };
  if (!only || "settings.look".startsWith(only)) await Promise.all([[381, 1], [381, 1.3], [381, 2], [360, 1], [1440, 1]].map(still));
  // on Now, question and box stand in the same place whether others are left or not, and a tap on the box moves neither, unless the keyboard would cover the box: then both by no more than that
  const firm = async ([w, h, text]) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); await p.goto(url);
    for (const theme of T) { let first = null;
      for (const id of ["now.open", "now.noothers", "now.tapped"]) {
        await p.evaluate(([i, o]) => APP.look(i, o), [id, { theme, text }]); await p.evaluate(() => document.fonts.ready);
        const now = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const block = document.querySelector(".scroll > .block"), next = block?.nextElementSibling; return { ask: r("[data-ui=ask]").top, box: r(".scroll .box").top, over: r(".scroll .box").bottom - r(".scroll").bottom, gap: next ? next.getBoundingClientRect().top - block.getBoundingClientRect().bottom : 999 }; });
        first ??= now; n++; const where = { name: `${theme}, ${w}x${h}, ${text * 100}% text` };
        const must = id === "now.tapped" && Math.abs(now.over) < 1 && Math.abs(now.ask - first.ask - now.box + first.box) < 1;
        for (const what of ["ask", "box"]) if (!must && Math.abs(now[what] - first[what]) > 0.6) note(where, id, `${what} stands elsewhere than in now.open, by ${Math.round(now[what] - first[what])}`);
        if (now.gap > 2) note(where, id, `what follows the box is pushed down by ${Math.round(now.gap)}`);
      }
    }
    await p.close();
  };
  if (!only || "now.".startsWith(only.slice(0, 4))) await Promise.all([[381, 849, 1], [411, 915, 1], [411, 915, 1.3], [381, 849, 2]].map(firm));
  await b.close();
  // the files themselves
  const file = (p) => fs.readFileSync(path.join(root, p), "utf8"), fixed = [];
  if (!arg("url")) {
    for (const f of ["ui/app.css", "ui/js/parts.js", "ui/js/app.js", "ui/js/states-learn.js", "ui/js/states-rest.js"]) { const s = file(f).replace(/\/\*[^]*?\*\//g, ""); for (const m of s.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?=[;,)"' ])|innerHTML|outerHTML|insertAdjacentHTML|font-family/gi)) fixed.push(`${f}: ${m[0]}`); }
    const walk = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${p}${k}`] : walk(v, `${p}${k}.`)));
    const free = only ? [] : walk(JSON.parse(file("copy/strings.json"))).filter((k) => !/^(error|android)\./.test(k) && !seen.has(k)); if (free.length) fixed.push(`texts no state shows: ${free.join(", ")}`);
    try { execFileSync("node", [path.join(__dirname, "build.mjs"), "--check"]); } catch { fixed.push("generated files are out of date: node checks/build.mjs"); }
  }
  if (!arg("url")) {
    const m = JSON.parse(file("icon/mark.json")), b2 = await pw.chromium.launch({ channel: process.env.CHANNEL || "chrome" }), p = await b2.newPage();
    const far = await p.evaluate((m) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "path"); e.setAttribute("d", m.path); const n = e.getTotalLength(); let r = 0; for (let i = 0; i <= 400; i++) { const q = e.getPointAtLength((n * i) / 400); r = Math.max(r, Math.hypot(q.x - m.middle[0], q.y - m.middle[1])); } return r; }, m); await b2.close();
    const off = m.middle[1] - 54; if (far * m.launcherScale + off > 33) fixed.push(`the mark leaves the middle circle of 66: ${(far * m.launcherScale + off).toFixed(1)} > 33`); if (far * m.openingScale > 96) fixed.push(`the mark leaves the opening screen's circle: ${(far * m.openingScale).toFixed(1)} > 96`);
  }
  for (const f of found.values()) console.log(`${f.id || "page"}  ${f.what}\n    ${f.where.length > 4 ? `${f.where.slice(0, 4).join("; ")} and ${f.where.length - 4} more` : f.where.join("; ")}`);
  for (const f of fixed) console.log(f);
  console.log(`${count} states, ${sizes.length} looks, ${n} screens checked. ${found.size + fixed.length ? `${found.size + fixed.length} kinds of problems` : "No problems found"}`); process.exitCode = found.size + fixed.length ? 1 : 0;
})();
