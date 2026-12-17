// Type-ahead suggestions for airports and cities.
// Any <input data-places> gets a suggestion list. Data: /data/airports.json (OurAirports, public domain).
import { icon, esc } from "./ui.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const regionName = (() => {
  try { const d = new Intl.DisplayNames(["en"], { type: "region" }); return (c) => { try { return d.of(c); } catch { return c; } }; }
  catch { return (c) => c; }
})();
const STATE_COUNTRIES = new Set(["US", "CA", "AU"]); // show state/province after the city

let dataPromise = null;
let index = null; // { items: [...] }

function load() {
  if (!dataPromise) {
    dataPromise = fetch("/data/airports.json").then((r) => r.json()).then(buildIndex).catch(() => { dataPromise = null; return null; });
  }
  return dataPromise;
}

function buildIndex(data) {
  const byCode = new Map();
  const items = [];
  for (const [code, name, rawCity, cc, region, size, keywords] of data.airports) {
    const city = rawCity.replace(/\s*\(.*\)\s*/, "").split(" / ")[0].trim();
    const country = regionName(cc);
    const place = [city, STATE_COUNTRIES.has(cc) && /^[A-Z]{2,3}$/.test(region) ? region : null].filter(Boolean).join(", ");
    const it = {
      kind: "airport", code, name, city, cc, country, place, size,
      n: { code: code.toLowerCase(), city: norm(city), name: norm(name), kw: norm(keywords), country: norm(country) },
    };
    byCode.set(code, it);
    items.push(it);
  }
  // Multi-airport cities: the official metro codes plus any city with 2+ sizeable airports.
  const groups = new Map();
  for (const [code, city, cc, codes] of data.metros) {
    groups.set(`${norm(city)}|${cc}`, { code, city, cc, codes });
  }
  const cityCount = new Map();
  for (const it of items) {
    if (it.size < 2 || !it.city) continue;
    const k = `${it.n.city}|${it.cc}`;
    cityCount.set(k, [...(cityCount.get(k) || []), it.code]);
  }
  for (const [k, codes] of cityCount) {
    if (codes.length > 1 && !groups.has(k)) {
      const first = byCode.get(codes[0]);
      groups.set(k, { code: null, city: first.city, cc: first.cc, codes });
    }
  }
  for (const g of groups.values()) {
    const members = g.codes.map((c) => byCode.get(c)).filter(Boolean);
    if (members.length < 2) continue;
    const country = regionName(g.cc);
    items.push({
      kind: "city", code: g.code, city: g.city, cc: g.cc, country, codes: members.map((m) => m.code),
      place: g.city, size: 4,
      n: { code: (g.code || "").toLowerCase(), city: norm(g.city), name: "", kw: members.map((m) => m.n.city + " " + m.n.kw).join(" "), country: norm(country) },
    });
  }
  index = { items, byCode };
  return index;
}

const wordStart = (hay, q) => hay.startsWith(q) || hay.includes(" " + q) || hay.includes("-" + q) || hay.includes("(" + q);

function score(it, q, homeCc) {
  const n = it.n;
  let s = 0;
  if (q.length === 3 && n.code === q) s = 450;
  else if (q.length < 3 && n.code.startsWith(q)) s = 300;
  if (n.city === q) s = Math.max(s, 470);
  else if (n.city.startsWith(q + " ")) s = Math.max(s, 470); // "los" -> Los Angeles
  else if (n.city.startsWith(q)) s = Math.max(s, 440);
  else if (wordStart(n.city, q)) s = Math.max(s, 260);
  if (n.name.startsWith(q)) s = Math.max(s, 300);
  else if (wordStart(n.name, q)) s = Math.max(s, 220);
  if (wordStart(n.kw, q)) s = Math.max(s, 200);
  if (it.size >= 3 && n.country.startsWith(q) && q.length >= 3) s = Math.max(s, 120);
  if (!s && q.length >= 4 && (n.name.includes(q) || n.city.includes(q))) s = 60;
  if (!s) return 0;
  return s + it.size * 25 + (it.kind === "city" ? 40 : 0) + (homeCc && it.cc === homeCc ? 35 : 0);
}

export function search(q, { cityMode = false, limit = 8, homeCc = "" } = {}) {
  if (!index) return [];
  const nq = norm(q);
  if (!nq) return [];
  const scored = [];
  for (const it of index.items) {
    const s = score(it, nq, homeCc);
    if (s) scored.push([s, it]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const out = [];
  const seenCity = new Set();
  for (const [, it] of scored) {
    if (cityMode) {
      const k = `${it.n.city}|${it.cc}`;
      if (seenCity.has(k)) continue;
      seenCity.add(k);
    }
    out.push(it);
    if (out.length >= limit) break;
  }
  return out;
}

// The text that goes into the field (and to the agent).
export function labelFor(it, cityMode) {
  if (it.kind === "recent") return it.value;
  const where = [it.place || it.city, it.country].filter(Boolean).join(", ");
  if (cityMode) return where;
  if (it.kind === "city") return `${it.city} (${it.code || it.codes.join("/")}, all airports)`;
  return `${it.city || it.name} (${it.code})`;
}

function highlight(text, q) {
  const t = String(text || "");
  const nq = norm(q);
  if (!nq) return esc(t);
  const i = norm(t).indexOf(nq);
  if (i < 0) return esc(t);
  return `${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + nq.length))}</mark>${esc(t.slice(i + nq.length))}`;
}

/**
 * Wire up every input[data-places] inside root (now and later, via event delegation).
 * opts.cityMode(input) -> boolean: label picks as "City, Country" (stays/cars) instead of "City (CODE)".
 * opts.recent(input) -> string[]: shown when the field is focused and empty.
 * opts.onPick(input, label): called after a pick.
 */
export function initPlaces(root, opts = {}) {
  const box = document.createElement("div");
  box.className = "places";
  box.setAttribute("role", "listbox");
  box.hidden = true;
  let input = null;
  let results = [];
  let active = 0;

  const cityMode = () => !!(input && opts.cityMode?.(input));

  // Nudge results toward the user's own country: from the airport code in "From", else their home country.
  function homeCountry() {
    if (!index) return "";
    const code = (opts.origin?.() || "").match(/\(([A-Z]{3})\b/)?.[1];
    if (code && index.byCode.get(code)) return index.byCode.get(code).cc;
    const name = norm(opts.homeCountry?.() || "");
    const hit = name && index.items.find((it) => it.n.country === name);
    return hit ? hit.cc : "";
  }

  function anchor(el) { return el.closest(".field, .ctl, .fld") || el.parentElement; }

  function open() {
    const a = anchor(input);
    if (box.parentElement !== a) a.appendChild(box);
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  function close() {
    box.hidden = true;
    input?.setAttribute("aria-expanded", "false");
  }

  async function update() {
    if (!input) return;
    const q = input.value;
    if (!q.trim()) {
      const rec = (opts.recent?.(input) || []).filter(Boolean).slice(0, 5);
      results = rec.map((v) => ({ kind: "recent", value: v }));
      if (!results.length) return close();
      return render(true);
    }
    if (!index) {
      box.innerHTML = `<div class="places-msg">Loading airports…</div>`;
      open();
      await load();
      if (!input || input.value !== q) return;
    }
    results = search(q, { cityMode: cityMode(), homeCc: homeCountry() });
    render(false);
  }

  function render(isRecent) {
    const q = input.value;
    const cm = cityMode();
    active = Math.min(active, Math.max(results.length - 1, 0));
    if (!results.length) {
      box.innerHTML = `<div class="places-msg">No match. You can still type any place, and the agent will work it out.</div>`;
      return open();
    }
    box.innerHTML = (isRecent ? `<div class="places-head">Recent</div>` : "") + results.map((it, i) => {
      let ic, main, sub, badge;
      if (it.kind === "recent") { ic = "clock"; main = esc(it.value); sub = ""; badge = ""; }
      else if (it.kind === "city") {
        ic = "pin";
        main = `${highlight(it.city, q)}<span class="pl-country">, ${esc(it.country)}</span>`;
        sub = cm ? "City" : `All airports · ${it.codes.join(", ")}`;
        badge = it.code || "";
      } else {
        ic = cm ? "pin" : "plane";
        main = `${highlight(it.place || it.city || it.name, q)}<span class="pl-country">, ${esc(it.country)}</span>`;
        sub = highlight(it.name, q);
        badge = cm ? "" : it.code;
      }
      return `<div class="pl-item ${i === active ? "on" : ""} ${it.kind === "airport" && !cm ? "indent" : ""}" role="option" id="pl-${i}" data-i="${i}" aria-selected="${i === active}">
        <span class="pl-ic">${icon(ic, 16)}</span>
        <span class="pl-text"><span class="pl-main">${main}</span>${sub ? `<span class="pl-sub">${sub}</span>` : ""}</span>
        ${badge ? `<span class="pl-code">${highlight(badge, q)}</span>` : ""}
      </div>`;
    }).join("");
    input.setAttribute("aria-activedescendant", `pl-${active}`);
    open();
  }

  function pick(i) {
    const it = results[i];
    if (!it || !input) return;
    const label = labelFor(it, cityMode());
    input.value = label;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    close();
    opts.onPick?.(input, label, it);
  }

  root.addEventListener("focusin", (e) => {
    const el = e.target.closest?.("input[data-places]");
    if (!el) return;
    input = el;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    active = 0;
    load();
    if (input.value.trim()) input.select(); // filled: typing replaces it; suggestions appear as you type
    else update();
  });
  root.addEventListener("input", (e) => {
    if (e.target !== input || !e.isTrusted) return;
    active = 0;
    update();
  });
  root.addEventListener("keydown", (e) => {
    if (e.target !== input || box.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % Math.max(results.length, 1); render(!input.value.trim()); scrollActive(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + results.length) % Math.max(results.length, 1); render(!input.value.trim()); scrollActive(); }
    else if (e.key === "Enter") { if (results.length) { e.preventDefault(); pick(active); } }
    else if (e.key === "Escape") { e.stopPropagation(); close(); }
    else if (e.key === "Tab") close();
  });
  root.addEventListener("focusout", (e) => {
    if (e.target === input) setTimeout(() => { if (document.activeElement !== input) close(); }, 120);
  });
  box.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the input
  box.addEventListener("click", (e) => {
    const row = e.target.closest("[data-i]");
    if (row) pick(Number(row.dataset.i));
  });
  box.addEventListener("mousemove", (e) => {
    const row = e.target.closest("[data-i]");
    if (row && Number(row.dataset.i) !== active) {
      box.querySelector(".pl-item.on")?.classList.remove("on");
      row.classList.add("on");
      active = Number(row.dataset.i);
    }
  });
  function scrollActive() { box.querySelector(".pl-item.on")?.scrollIntoView({ block: "nearest" }); }
}
