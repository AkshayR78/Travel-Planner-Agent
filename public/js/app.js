import { marked } from "/vendor/marked/marked.esm.js";
import { CATEGORIES, catById, legacyCategory, MODES, TUNE, GOALS, DEFAULT_TRIP } from "./catalog.js";
import { icon, esc, $, $$, debounce, uid, money, num, fmtDate, relTime, daysUntil, toast, api, splitReport } from "./ui.js";
import { createWallet } from "./wallet.js";
import { initPlaces } from "./places.js";

// ---------- Markdown (never pass raw HTML through; links open in a new tab) ----------
marked.use({
  gfm: true,
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      if (!/^https?:\/\//i.test(href || "")) return label;
      return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    },
  },
});

const renderMd = (md) => marked.parse(md).replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, "</table></div>");

// A 404 from our own API means an older copy of server.js is still running.
function serverHint(err, what) {
  if (String(err?.message).startsWith("404")) {
    return `${what} The server running is an older version. Stop it (Ctrl+C in its terminal) and run "npm start" again.`;
  }
  return `${what} Is the server running? Start it with "npm start".`;
}

// ---------- Store ----------
const store = {
  profile: { benefits: [], defaults: {}, lastTrip: null },
  trip: structuredClone(DEFAULT_TRIP),
  history: [],
  saveProfile: null,
  openDrawer,
};

const saveState = $("#saveState");
const pushProfile = debounce(async () => {
  try {
    await api.put("/api/profile", store.profile);
    saveState.innerHTML = `${icon("check", 14)} Saved`;
    saveState.className = "save-state ok";
  } catch (err) {
    saveState.innerHTML = `${icon("alert", 14)} Couldn't save`;
    saveState.className = "save-state bad";
    toast(serverHint(err, "Couldn't save to disk."), { kind: "bad", timeout: 9000 });
  }
}, 400);
store.saveProfile = () => {
  saveState.textContent = "Saving…";
  saveState.className = "save-state";
  renderWalletStrip();
  pushProfile();
};
const saveTrip = debounce(() => { store.profile.lastTrip = store.trip; pushProfile(); }, 700);

const wallet = createWallet(store);

// Airport / city suggestions on From, To and the car pick-up fields.
initPlaces(document, {
  // Stays- or cars-only searches name a city ("Tampa, FL, United States"), not an airport code.
  cityMode: (el) => el.id === "destination" && !on("flights"),
  origin: () => store.trip.origin || store.profile.defaults?.origin || "",
  homeCountry: () => store.profile.defaults?.homeCountry || "United States",
  recent: (el) => {
    const t = store.history.map((h) => h.trip || {});
    const list = el.id === "origin"
      ? [store.profile.defaults?.origin, ...t.map((x) => x.origin)]
      : [...t.map((x) => x.destination), ...t.map((x) => x.origin)];
    return [...new Set(list.filter((v) => v && v !== el.value))];
  },
  onPick: (el) => {
    el.closest(".field")?.classList.remove("invalid");
    if (el.id === "origin") $("#destination").focus();
    else if (el.id === "destination") { const d = $("#departDate"); d.focus(); try { d.showPicker(); } catch {} }
  },
});

// ---------- Drawers ----------
function openDrawer(id) {
  $$(".drawer").forEach((d) => { if (d.id !== id) d.classList.remove("open"); });
  const d = $(`#${id}`);
  d.hidden = false;
  $("#scrim").hidden = false;
  requestAnimationFrame(() => { d.classList.add("open"); $("#scrim").classList.add("on"); });
}
function closeDrawers() {
  $$(".drawer.open").forEach((d) => { d.classList.remove("open"); setTimeout(() => (d.hidden = true), 250); });
  $("#scrim").classList.remove("on");
  setTimeout(() => ($("#scrim").hidden = true), 250);
}
$("#scrim").addEventListener("click", closeDrawers);
$$("[data-close]").forEach((b) => b.addEventListener("click", closeDrawers));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeDrawers(); closePopover(); } });

$("#walletBtn").addEventListener("click", () => wallet.open());
$("#historyBtn").addEventListener("click", () => { renderHistoryDrawer(); openDrawer("historyDrawer"); });

// ---------- Search form ----------
const trip = () => store.trip;
const on = (m) => !!trip().modes[m];

function renderModes() {
  $("#modes").innerHTML = MODES.map((m) => `
    <button type="button" class="mode ${on(m.id) ? "on" : ""}" data-mode="${m.id}" aria-pressed="${on(m.id)}">
      ${icon(m.icon, 16)}<span>${m.label}</span>
    </button>`).join("");
}
$("#modes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (!b) return;
  const m = b.dataset.mode;
  const next = { ...trip().modes, [m]: !on(m) };
  if (!Object.values(next).some(Boolean)) { toast("Keep at least one selected."); return; }
  trip().modes = next;
  changed();
});

$("#tripType").addEventListener("click", (e) => {
  const b = e.target.closest("[data-v]");
  if (!b) return;
  trip().tripType = b.dataset.v;
  changed();
});

// Plain inputs in the main bar
for (const el of $$("#searchForm .fields [data-k]")) {
  el.addEventListener("input", () => {
    trip()[el.dataset.k] = el.value;
    el.closest(".field")?.classList.remove("invalid");
    if (el.dataset.k === "departDate") {
      $("#returnDate").min = el.value;
      if (trip().returnDate && trip().returnDate < el.value) { trip().returnDate = ""; $("#returnDate").value = ""; }
    }
    saveTrip();
  });
}
$("#swapBtn").addEventListener("click", () => {
  const t = trip();
  [t.origin, t.destination] = [t.destination, t.origin];
  $("#origin").value = t.origin;
  $("#destination").value = t.destination;
  $("#swapBtn").classList.toggle("spin");
  saveTrip();
});

// Labels and visibility adapt to what's being searched.
function syncForm() {
  const t = trip();
  const roundTrip = t.tripType === "Round trip";
  $$("#tripType [data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === t.tripType));
  $("#tripType").classList.toggle("hide", !on("flights"));
  $("#fOrigin").classList.toggle("hide", !on("flights"));
  $("#swapBtn").classList.toggle("hide", !on("flights"));
  $("#destLabel").textContent = on("flights") ? "To" : "Destination";

  const start = on("flights") ? "Depart" : on("hotels") ? "Check-in" : "Pick-up";
  let end = null;
  if (on("flights") && roundTrip) end = "Return";
  else if (on("hotels")) end = "Check-out";
  else if (on("car")) end = "Drop-off";
  $("#startLabel").textContent = start;
  $("#endLabel").textContent = end || "";
  $("#endWrap").classList.toggle("hide", !end);

  for (const el of $$("#searchForm .fields [data-k]")) if (el.value !== String(t[el.dataset.k] ?? "")) el.value = t[el.dataset.k] ?? "";
  const today = new Date().toISOString().slice(0, 10);
  $("#departDate").min = today;
  $("#returnDate").min = t.departDate || today;

  $("#travelersText").textContent = travelersSummary();
  renderModes();
  renderTune();
}

function changed() { syncForm(); saveTrip(); if (!$("#travelersPop").hidden) renderPopover(); }

// ---------- Travelers popover ----------
function travelersSummary() {
  const t = trip();
  const parts = [`${t.adults} adult${t.adults > 1 ? "s" : ""}`];
  if (t.children > 0) parts.push(`${t.children} child${t.children > 1 ? "ren" : ""}`);
  if (on("hotels")) parts.push(`${t.rooms} room${t.rooms > 1 ? "s" : ""}`);
  if (on("flights")) parts.push(t.cabin);
  return parts.join(" · ");
}
function stepper(k, label, sub, min, max) {
  const v = Number(trip()[k]);
  return `<div class="step-row"><div><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</div>
    <div class="stepper" data-k="${k}" data-min="${min}" data-max="${max}">
      <button type="button" data-d="-1" ${v <= min ? "disabled" : ""}>${icon("minus", 14)}</button><output>${v}</output>
      <button type="button" data-d="1" ${v >= max ? "disabled" : ""}>${icon("plus", 14)}</button></div></div>`;
}
function renderPopover() {
  const cabins = ["Economy", "Premium economy", "Business", "First"];
  $("#travelersPop").innerHTML = `
    ${stepper("adults", "Adults", "", 1, 9)}
    ${stepper("children", "Children", "Under 18", 0, 8)}
    ${on("hotels") ? stepper("rooms", "Rooms", "", 1, 5) : ""}
    ${on("flights") ? `<div class="pop-cabin"><b>Cabin</b><div class="seg">${cabins.map((c) =>
      `<button type="button" data-cabin="${c}" class="${trip().cabin === c ? "on" : ""}">${c.replace("Premium economy", "Premium")}</button>`).join("")}</div></div>` : ""}
    <button type="button" class="btn primary block" data-done>Done</button>`;
}
function closePopover() { $("#travelersPop").hidden = true; $("#travelersField").classList.remove("active"); }
$("#travelersBtn").addEventListener("click", () => {
  const pop = $("#travelersPop");
  if (!pop.hidden) return closePopover();
  renderPopover();
  pop.hidden = false;
  $("#travelersField").classList.add("active");
});
$("#travelersPop").addEventListener("click", (e) => {
  const step = e.target.closest(".stepper button");
  const cab = e.target.closest("[data-cabin]");
  if (step) {
    const s = step.closest(".stepper");
    const k = s.dataset.k;
    trip()[k] = Math.min(Number(s.dataset.max), Math.max(Number(s.dataset.min), Number(trip()[k]) + Number(step.dataset.d)));
    changed();
  } else if (cab) { trip().cabin = cab.dataset.cabin; changed(); }
  else if (e.target.closest("[data-done]")) closePopover();
});
document.addEventListener("click", (e) => {
  if (!$("#travelersPop").hidden && !e.target.closest("#travelersField")) closePopover();
});

// ---------- Fine-tune panel (rendered from the TUNE schema) ----------
$("#tuneToggle").addEventListener("click", () => {
  const t = $("#tune");
  t.hidden = !t.hidden;
  $("#tuneToggle").classList.toggle("open", !t.hidden);
});

function control(f) {
  const v = trip()[f.k];
  const head = `<span class="ctl-label">${esc(f.label)}</span>`;
  switch (f.type) {
    case "seg":
      return `<div class="ctl">${head}<div class="seg">${f.opts.map(([val, lab]) =>
        `<button type="button" data-set="${f.k}" data-v="${esc(val)}" class="${String(v) === val ? "on" : ""}">${esc(lab)}</button>`).join("")}</div></div>`;
    case "multi":
      return `<div class="ctl">${head}<div class="chips">${f.opts.map((o) =>
        `<button type="button" class="chip ${(v || []).includes(o) ? "on" : ""}" data-multi="${f.k}" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div></div>`;
    case "pick":
      return `<div class="ctl">${head}<div class="chips">${f.opts.map((o) =>
        `<button type="button" class="chip ${v === o ? "on" : ""}" data-set="${f.k}" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div></div>`;
    case "stepper":
      return `<div class="ctl">${head}<div class="stepper" data-k="${f.k}" data-min="${f.min}" data-max="${f.max}">
        <button type="button" data-d="-1">${icon("minus", 14)}</button><output>${esc(v)}</output><button type="button" data-d="1">${icon("plus", 14)}</button></div></div>`;
    case "switch":
      return `<label class="ctl switch-row"><span>${esc(f.label)}</span><span class="switch"><input type="checkbox" data-bool="${f.k}" ${v ? "checked" : ""}/><i></i></span></label>`;
    case "time":
      return `<label class="ctl ${f.half ? "half" : ""}">${head}<input type="time" class="inp" data-text="${f.k}" value="${esc(v)}" /></label>`;
    default:
      return `<label class="ctl">${head}<input class="inp" data-text="${f.k}" ${f.places ? 'data-places autocomplete="off" spellcheck="false"' : ""} value="${esc(v)}" placeholder="${esc(f.ph || "")}" /></label>`;
  }
}

function renderTune() {
  const groups = Object.entries(TUNE).filter(([m]) => on(m));
  $("#tune").innerHTML = `
    <div class="tune-grid" style="--cols:${Math.max(groups.length, 1)}">
      ${groups.map(([, g]) => `
        <section class="tune-group">
          <h4>${icon(g.icon, 16)} ${g.title}</h4>
          <div class="ctl-wrap">${g.fields.map(control).join("")}</div>
        </section>`).join("")}
      <section class="tune-group strategy">
        <h4>${icon("sparkles", 16)} Strategy</h4>
        <div class="goals">${GOALS.map((g) => `
          <button type="button" class="goal ${trip().goal === g.id ? "on" : ""}" data-set="goal" data-v="${g.id}">
            ${icon(g.icon, 18)}<b>${g.title}</b><small>${g.text}</small>
          </button>`).join("")}</div>
        <label class="ctl switch-row"><span>OK to transfer points between programs</span><span class="switch"><input type="checkbox" data-bool="transferOk" ${trip().transferOk ? "checked" : ""}/><i></i></span></label>
        <label class="ctl switch-row"><span>I'm a student (check student fares and rates)</span><span class="switch"><input type="checkbox" data-bool="student" ${trip().student ? "checked" : ""}/><i></i></span></label>
        <label class="ctl switch-row"><span>Use cashback portals (Rakuten etc.)</span><span class="switch"><input type="checkbox" data-bool="cashback" ${trip().cashback !== false ? "checked" : ""}/><i></i></span></label>
        <label class="ctl switch-row"><span>Prefer refundable / flexible bookings</span><span class="switch"><input type="checkbox" data-bool="refundable" ${trip().refundable ? "checked" : ""}/><i></i></span></label>
        <label class="ctl"><span class="ctl-label">Anything else?</span><input class="inp" data-text="notes" value="${esc(trip().notes)}" placeholder="e.g. must land before 6pm, budget cap $1,500" /></label>
      </section>
    </div>`;
}
$("#tune").addEventListener("click", (e) => {
  const set = e.target.closest("[data-set]");
  const multi = e.target.closest("[data-multi]");
  const step = e.target.closest(".stepper button");
  if (set) { trip()[set.dataset.set] = set.dataset.v; changed(); }
  else if (multi) {
    const k = multi.dataset.multi;
    const arr = new Set(trip()[k] || []);
    arr.has(multi.dataset.v) ? arr.delete(multi.dataset.v) : arr.add(multi.dataset.v);
    trip()[k] = [...arr];
    changed();
  } else if (step) {
    const s = step.closest(".stepper");
    const k = s.dataset.k;
    trip()[k] = Math.min(Number(s.dataset.max), Math.max(Number(s.dataset.min), Number(trip()[k]) + Number(step.dataset.d)));
    s.querySelector("output").textContent = trip()[k];
    saveTrip();
  }
});
$("#tune").addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.text) trip()[el.dataset.text] = el.value;
  else if (el.dataset.bool) trip()[el.dataset.bool] = el.checked;
  else return;
  saveTrip();
});

// ---------- Wallet strip under the search bar ----------
function renderWalletStrip() {
  const all = store.profile.benefits;
  const active = all.filter((b) => b.enabled !== false);
  $("#walletCount").textContent = all.length;
  $("#walletCount").classList.toggle("zero", !all.length);
  const strip = $("#walletStrip");
  if (!all.length) {
    strip.innerHTML = `<button type="button" class="wallet-cta" data-wallet="add">${icon("wallet", 16)}
      <span><b>Add your miles, points and cards</b> to unlock award deals and perks</span>${icon("arrowRight", 16)}</button>`;
    return;
  }
  const shown = active.slice(0, 4);
  strip.innerHTML = `<span class="strip-label">${icon("wallet", 15)} Using</span>
    ${shown.map((b) => {
      const c = catById(b.catId);
      const d = daysUntil(b.expires);
      const warn = d !== null && d >= 0 && d <= 60;
      return `<button type="button" class="wchip ${warn ? "warn" : ""}" data-wallet="open" style="--c:${c.color}" title="${esc(b.program)}">
        <i></i><em class="nm">${esc(b.program)}</em>${b.balance ? `<span>${esc(b.balance)}</span>` : b.status ? `<span>${esc(b.status)}</span>` : ""}</button>`;
    }).join("")}
    ${active.length > shown.length ? `<button type="button" class="wchip more" data-wallet="open">+${active.length - shown.length} more</button>` : ""}
    ${!active.length ? `<span class="muted">All perks switched off</span>` : ""}
    <button type="button" class="link" data-wallet="open">Manage</button>`;
}
$("#walletStrip").addEventListener("click", (e) => {
  const b = e.target.closest("[data-wallet]");
  if (b) wallet.open(b.dataset.wallet === "add");
});

// ---------- Validation & payload ----------
function validate() {
  const t = trip();
  const errs = [];
  const bad = (sel, msg) => { errs.push(msg); const f = $(sel).closest(".field"); f.classList.remove("invalid"); void f.offsetWidth; f.classList.add("invalid"); };
  if (on("flights") && !t.origin.trim()) bad("#origin", "Where are you flying from?");
  if (!t.destination.trim()) bad("#destination", "Where are you going?");
  if (!t.departDate) bad("#departDate", `Pick a ${$("#startLabel").textContent.toLowerCase()} date.`);
  if (!$("#endWrap").classList.contains("hide") && !t.returnDate) bad("#returnDate", `Pick a ${$("#endLabel").textContent.toLowerCase()} date.`);
  if (errs.length) toast(errs[0], { kind: "bad" });
  return !errs.length;
}

function buildPayload() {
  const t = trip();
  const d = store.profile.defaults || {};
  const goal = GOALS.find((g) => g.id === t.goal) || GOALS[0];
  return {
    trip: {
      ...t,
      include: { flights: on("flights"), hotels: on("hotels"), car: on("car") },
      tripType: on("flights") ? t.tripType : "Round trip",
      returnDate: $("#endWrap").classList.contains("hide") ? "" : t.returnDate,
      hotelMustHaves: (t.hotelMustHaves || []).join(", "),
      checkIn: t.departDate, checkOut: t.returnDate,
      carPickupDate: t.departDate, carDropoffDate: t.returnDate,
      currency: (d.currency || "USD").toUpperCase(),
      homeCountry: d.homeCountry || "United States",
    },
    benefits: store.profile.benefits.filter((b) => b.enabled !== false),
    preferences: { goal: goal.prompt, transferOk: t.transferOk, refundable: t.refundable, cashback: t.cashback !== false, student: !!t.student, notes: t.notes },
  };
}

// ---------- Results ----------
const results = $("#results");
let controller = null;

function tripTitle(t) {
  const flights = t.include ? t.include.flights : t.modes?.flights;
  return flights && t.origin ? `${esc(t.origin)} ${icon("arrowRight", 22, "route-arrow")} ${esc(t.destination)}` : esc(t.destination);
}
function tripMeta(t) {
  const inc = t.include || t.modes || {};
  const dates = [fmtDate(t.departDate), t.returnDate ? fmtDate(t.returnDate) : ""].filter(Boolean).join(" – ");
  const people = Number(t.adults) + Number(t.children || 0);
  return [
    dates && `<span>${icon("calendar", 14)} ${dates}</span>`,
    `<span>${icon("users", 14)} ${people} traveler${people > 1 ? "s" : ""}</span>`,
    ...MODES.filter((m) => inc[m.id]).map((m) => `<span>${icon(m.icon, 14)} ${m.label}</span>`),
  ].filter(Boolean).join("");
}

const STAGE_RX = {
  flights: /flight|fare|airline|airport|award|miles|nonstop|seat|aeroplan|mileage|skyscanner|kayak\.com\/flights|google\.com\/travel\/flights|alliance|economy|business class/i,
  hotels: /hotel|resort|stay|night|booking\.com|expedia|airbnb|vrbo|marriott|hilton|hyatt|ihg|accor|inn\b|suites|room/i,
  car: /car rental|rent a car|rental car|hertz|avis|enterprise|national|sixt|budget|alamo|autoslash|thrifty|dollar|cdw|car hire/i,
};

function startResultsView(payload) {
  const t = payload.trip;
  const stages = MODES.filter((m) => t.include[m.id]);
  results.hidden = false;
  $("#recent").hidden = true;
  results.innerHTML = `
    <div class="res-head">
      <div><h2>${tripTitle(t)}</h2><div class="res-meta">${tripMeta(t)}</div></div>
      <div class="res-actions">
        <button type="button" class="btn ghost" id="stopBtn">${icon("stop", 15)} Stop</button>
      </div>
    </div>
    <div class="agent running" id="agent">
      <div class="agent-row">
        <div class="orb"><span>${icon("sparkles", 22)}</span></div>
        <div class="agent-main">
          <div class="agent-status" id="agentStatus">Planning the search strategy</div>
          <div class="stages">${stages.map((m) => `<span class="stage" data-stage="${m.id}">${icon(m.icon, 14)} ${m.label}<b>0</b></span>`).join("")}</div>
        </div>
        <div class="stats">
          <div><b id="stSearch">0</b><small>searches</small></div>
          <div><b id="stPages">0</b><small>pages read</small></div>
          <div><b id="stTime">0:00</b><small>elapsed</small></div>
        </div>
      </div>
      <ul class="feed" id="feed"></ul>
    </div>
    <div id="summary"></div>
    <article class="report" id="report">
      <div class="skeleton"><i style="width:40%"></i><i></i><i></i><i style="width:85%"></i><i style="width:60%"></i><div class="sk-table"></div><i></i><i style="width:70%"></i></div>
    </article>`;
  $("#stopBtn").addEventListener("click", () => controller?.abort());
  results.scrollIntoView({ behavior: "smooth", block: "start" });
}

function addFeed(kind, text) {
  const feed = $("#feed");
  if (!feed) return;
  let label = text;
  if (kind === "fetch") {
    try { const u = new URL(text); label = `${u.hostname.replace(/^www\./, "")}${u.pathname.length > 1 ? u.pathname.slice(0, 48) : ""}`; } catch {}
  }
  const li = document.createElement("li");
  li.innerHTML = `${icon(kind === "search" ? "search" : "globe", 14)}<span>${esc(label)}</span>`;
  feed.prepend(li);
  while (feed.children.length > 40) feed.lastChild.remove();

  for (const [stage, rx] of Object.entries(STAGE_RX)) {
    if (rx.test(text)) {
      const el = $(`[data-stage="${stage}"]`);
      if (!el) continue;
      $$(".stage.active").forEach((s) => s.classList.remove("active"));
      el.classList.add("seen", "active");
      const b = el.querySelector("b");
      b.textContent = Number(b.textContent) + 1;
      break;
    }
  }
}

function renderSummary(s) {
  if (!s || !Array.isArray(s.picks)) return "";
  const cur = s.currency || "USD";
  const catIcon = { flight: "plane", hotel: "bed", car: "car" };
  const catLabel = { flight: "Flight", hotel: "Stay", car: "Car" };
  return `
    <div class="total-card">
      <div class="total-main">
        <small>Cheapest overall plan</small>
        <div class="total-figure">${money(s.totalCash, cur)}${s.totalPoints ? `<span class="plus">+</span><span class="pts">${num(s.totalPoints)} pts</span>` : ""}</div>
        ${s.totalCashback ? `<div class="cb-total">${icon("percent", 14)} ${money(s.totalCashback, cur)} back through cashback portals</div>` : ""}
        ${s.headline ? `<p>${esc(s.headline)}</p>` : ""}
      </div>
      ${s.estimatedSavings ? `<div class="savings">${icon("down", 18)}<div><b>${money(s.estimatedSavings, cur)}</b><small>estimated savings</small></div></div>` : ""}
    </div>
    <div class="picks">
      ${s.picks.map((p) => `
        <article class="pick pick-${esc(p.category)}">
          <header><span class="pick-ic">${icon(catIcon[p.category] || "sparkles", 18)}</span><small>${catLabel[p.category] || esc(p.category)}</small></header>
          <h3>${esc(p.title)}</h3>
          ${p.subtitle ? `<p class="pick-sub">${esc(p.subtitle)}</p>` : ""}
          <div class="pick-price">
            <b>${p.cash === null || p.cash === undefined ? "—" : money(p.cash, cur)}</b>
            ${p.points ? `<span>+ ${num(p.points)} ${esc(p.pointsProgram || "pts")}</span>` : ""}
          </div>
          ${p.cashback ? `<div class="pick-cb">${icon("percent", 13)} ${money(p.cashback, cur)} back${p.cashbackVia ? ` · ${esc(p.cashbackVia)}` : ""}</div>` : ""}
          ${p.effectiveCost && (p.points || p.cashback) ? `<div class="pick-eff">≈ ${money(p.effectiveCost, cur)} effective</div>` : ""}
          ${Array.isArray(p.benefitsUsed) && p.benefitsUsed.length ? `<ul class="perks">${p.benefitsUsed.map((b) => `<li>${icon("check", 13)} ${esc(b)}</li>`).join("")}</ul>` : ""}
          ${p.url && /^https?:\/\//.test(p.url)
            ? `<a class="btn book" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Book on ${esc(p.bookVia || new URL(p.url).hostname)} ${icon("external", 14)}</a>`
            : p.bookVia ? `<span class="btn book disabled">Book via ${esc(p.bookVia)}</span>` : ""}
        </article>`).join("")}
    </div>`;
}

function finishResultsView({ md, meta, error, stopped }) {
  const agent = $("#agent");
  if (agent) {
    agent.classList.remove("running");
    agent.classList.add("done");
    const secs = meta?.durationMs ? Math.round(meta.durationMs / 1000) : null;
    if (secs !== null && $("#stTime")) $("#stTime").textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
    if (meta && $("#stSearch")) { $("#stSearch").textContent = meta.searches ?? 0; $("#stPages").textContent = meta.fetches ?? 0; }
    $("#agentStatus").textContent = error ? "Search stopped by an error" : stopped ? "Stopped" :
      `Checked ${meta?.searches ?? 0} searches and ${meta?.fetches ?? 0} pages${secs ? ` in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : ""}`;
  }
  const { body, summary } = splitReport(md || "");
  $("#summary").innerHTML = renderSummary(summary);
  const report = $("#report");
  if (body.trim()) report.innerHTML = `<div class="report-head"><h3>${icon("sparkles", 16)} Full analysis</h3></div><div class="md">${renderMd(body)}</div>`;
  else if (!error) report.innerHTML = `<p class="muted">No report was produced.</p>`;
  if (error) {
    const div = document.createElement("div");
    div.className = "error-box";
    div.innerHTML = `${icon("alert", 18)}<div><b>Something went wrong</b><p>${esc(error)}</p></div>`;
    if (!body.trim()) report.innerHTML = "";
    report.prepend(div);
  }
  $(".res-actions").innerHTML = `
    ${body.trim() ? `<button type="button" class="btn ghost" id="copyBtn">${icon("copy", 15)} Copy</button>
    <button type="button" class="btn ghost" id="printBtn">${icon("printer", 15)} Print / PDF</button>` : ""}
    <button type="button" class="btn primary" id="newBtn">${icon("search", 15)} New search</button>`;
  $("#copyBtn")?.addEventListener("click", async () => { await navigator.clipboard.writeText(body); toast("Report copied", { kind: "ok" }); });
  $("#printBtn")?.addEventListener("click", () => window.print());
  $("#newBtn").addEventListener("click", goHome);
}

function goHome() {
  results.hidden = true;
  results.innerHTML = "";
  $("#recent").hidden = false;
  renderRecent();
  window.scrollTo({ top: 0, behavior: "smooth" });
  setTimeout(() => $("#destination").focus(), 300);
}
$("#brandLink").addEventListener("click", (e) => { e.preventDefault(); if (!controller) goHome(); });

$("#searchForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (controller) return;
  closePopover();
  if (!validate()) return;
  $("#tune").hidden = true;
  $("#tuneToggle").classList.remove("open");

  const payload = buildPayload();
  startResultsView(payload);
  const go = $("#goBtn");
  go.disabled = true;
  go.classList.add("busy");

  const t0 = Date.now();
  const timer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    const el = $("#stTime");
    if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }, 1000);

  let md = "";
  let meta = null;
  let error = null;
  let stopped = false;
  let queued = false;
  controller = new AbortController();

  let finished = false;
  const render = () => {
    queued = false;
    if (finished) return;
    const { body } = splitReport(md);
    $("#report").innerHTML = `<div class="report-head"><h3>${icon("sparkles", 16)} Writing your report…</h3></div><div class="md">${renderMd(body)}</div>`;
  };

  try {
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    await readSSE(res.body, (type, data) => {
      if (type === "status") $("#agentStatus").textContent = data.text;
      else if (type === "tool") {
        $(data.kind === "search" ? "#stSearch" : "#stPages").textContent = data.count;
        $("#agentStatus").textContent = data.kind === "search" ? "Searching the web" : "Reading pages";
        addFeed(data.kind, data.text);
      } else if (type === "text") {
        if (!md) { $("#agentStatus").textContent = "Writing your report"; $$(".stage").forEach((s) => s.classList.remove("active")); }
        md += data.text;
        if (!queued) { queued = true; requestAnimationFrame(render); }
      } else if (type === "done") meta = { ...data, durationMs: Date.now() - t0 };
      else if (type === "saved") loadHistory();
      else if (type === "error") error = data.message;
    });
  } catch (err) {
    if (err.name === "AbortError") stopped = true;
    else error = err.message;
  } finally {
    clearInterval(timer);
    finished = true;
    controller = null;
    go.disabled = false;
    go.classList.remove("busy");
    meta ||= { searches: Number($("#stSearch")?.textContent) || 0, fetches: Number($("#stPages")?.textContent) || 0, durationMs: Date.now() - t0 };
    finishResultsView({ md, meta, error, stopped });
  }
});

async function readSSE(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      let event = "message", data = "";
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (data) onEvent(event, JSON.parse(data));
    }
  }
}

// ---------- History ----------
async function loadHistory() {
  try { store.history = await api.get("/api/history"); } catch { store.history = []; }
  if (!$("#recent").hidden) renderRecent();
}

function historyCard(h, compact = false) {
  const t = h.trip || {};
  const s = h.summary;
  return `
    <article class="hcard ${compact ? "compact" : ""}" data-hid="${h.id}" tabindex="0">
      <div class="hcard-modes">${MODES.filter((m) => t.include?.[m.id]).map((m) => icon(m.icon, 14)).join("")}</div>
      <h4>${t.include?.flights && t.origin ? `${esc(t.origin)} → ${esc(t.destination)}` : esc(t.destination)}</h4>
      <p>${[fmtDate(t.departDate), t.returnDate && fmtDate(t.returnDate)].filter(Boolean).join(" – ")}</p>
      <div class="hcard-foot">
        ${s && s.totalCash != null ? `<b>${money(s.totalCash, s.currency)}${s.totalPoints ? ` <small>+ ${num(s.totalPoints)} pts</small>` : ""}</b>` : `<span></span>`}
        <small>${relTime(h.createdAt)}</small>
      </div>
      ${compact ? `<button type="button" class="icon-btn hdel" data-hdel="${h.id}" title="Delete">${icon("trash", 14)}</button>` : ""}
    </article>`;
}

function renderRecent() {
  const items = store.history.slice(0, 4);
  const noWallet = !store.profile.benefits.length;
  $("#recent").innerHTML = `
    ${noWallet ? `
      <div class="promo">
        <div class="promo-ic">${icon("wallet", 26)}</div>
        <div><h3>Set up your wallet once</h3><p>Add your frequent flyer programs, points, hotel status and credit cards. They're saved on this computer and applied to every search automatically.</p></div>
        <button type="button" class="btn primary" data-wallet="add">${icon("plus", 16)} Add perks</button>
      </div>` : ""}
    ${items.length ? `
      <div class="section-head"><h3>Recent searches</h3>${store.history.length > 4 ? `<button type="button" class="link" id="allHistory">See all</button>` : ""}</div>
      <div class="hgrid">${items.map((h) => historyCard(h)).join("")}</div>` : `
      <div class="how">
        ${[["sliders", "Tell it your trip", "Where, when and who's going. Fine-tune stops, hotel area or car type if you like."],
           ["wallet", "It knows your perks", "Miles, points, status and card benefits from your wallet are factored in."],
           ["sparkles", "It searches everywhere", "Airlines, travel sites, award charts and rental sites, compared with the math shown."]]
          .map(([i, h, p], n) => `<div class="how-step"><span class="how-n">${n + 1}</span>${icon(i, 22)}<h4>${h}</h4><p>${p}</p></div>`).join("")}
      </div>`}`;
}
$("#recent").addEventListener("click", (e) => {
  if (e.target.closest("[data-wallet]")) return wallet.open(true);
  if (e.target.closest("#allHistory")) { renderHistoryDrawer(); return openDrawer("historyDrawer"); }
  const card = e.target.closest("[data-hid]");
  if (card) openHistory(card.dataset.hid);
});

function renderHistoryDrawer() {
  $("#historyBody").innerHTML = store.history.length
    ? `<div class="hlist">${store.history.map((h) => historyCard(h, true)).join("")}</div>`
    : `<div class="wallet-empty"><p>No searches yet. Your finished searches will show up here.</p></div>`;
}
$("#historyBody").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-hdel]");
  if (del) {
    e.stopPropagation();
    await api.del(`/api/history/${del.dataset.hdel}`);
    await loadHistory();
    renderHistoryDrawer();
    return;
  }
  const card = e.target.closest("[data-hid]");
  if (card) { closeDrawers(); openHistory(card.dataset.hid); }
});

async function openHistory(id) {
  if (controller) { toast("Wait for the current search to finish."); return; }
  try {
    const h = await api.get(`/api/history/${id}`);
    startResultsView({ trip: h.trip });
    finishResultsView({ md: h.report, meta: h });
    $(".stages")?.remove();
    $("#agentStatus").textContent += ` · ${relTime(h.createdAt)}`;
    $(".res-actions").insertAdjacentHTML("afterbegin", `<button type="button" class="btn ghost" id="rerunBtn">${icon("history", 15)} Run again</button>`);
    $("#rerunBtn").addEventListener("click", () => {
      const t = h.trip;
      Object.assign(store.trip, {
        ...t,
        modes: { ...t.include },
        hotelMustHaves: t.hotelMustHaves ? String(t.hotelMustHaves).split(/,\s*/).filter(Boolean) : [],
      });
      syncForm();
      saveTrip();
      $("#searchForm").requestSubmit();
    });
  } catch {
    toast("Couldn't open that search.", { kind: "bad" });
  }
}

// ---------- Boot ----------
async function boot() {
  $$("[data-icon]").forEach((el) => { el.outerHTML = icon(el.dataset.icon, 18, el.className); });

  try {
    store.profile = await api.get("/api/profile");
  } catch (err) {
    toast(serverHint(err, "Couldn't load your saved profile."), { kind: "bad", timeout: 12000 });
  }
  store.profile.benefits ||= [];
  store.profile.defaults ||= {};

  // One-time import of benefits saved by the first version of the app (browser storage).
  try {
    const legacy = JSON.parse(localStorage.getItem("tda.benefits.v1") || "[]").filter((b) => b.program);
    if (legacy.length && !store.profile.benefits.length) {
      store.profile.benefits = legacy.map((b) => {
        const catId = legacyCategory(b.category);
        return { id: uid(), catId, category: catById(catId).label, program: b.program, status: b.status || "", balance: b.balance || "", notes: b.notes || "", enabled: true };
      });
      store.saveProfile();
      toast(`Imported ${legacy.length} saved perk${legacy.length > 1 ? "s" : ""} into your wallet`, { kind: "ok" });
    }
    if (legacy.length) localStorage.removeItem("tda.benefits.v1");
  } catch {}

  const d = store.profile.defaults;
  store.trip = { ...structuredClone(DEFAULT_TRIP), ...(store.profile.lastTrip || {}) };
  if (!store.trip.origin && d.origin) store.trip.origin = d.origin;
  const today = new Date().toISOString().slice(0, 10);
  if (store.trip.departDate && store.trip.departDate < today) { store.trip.departDate = ""; store.trip.returnDate = ""; }

  syncForm();
  renderWalletStrip();
  saveState.innerHTML = `${icon("check", 14)} Saved on this computer`;
  saveState.className = "save-state ok";
  await loadHistory();
  renderRecent();
}
boot();
