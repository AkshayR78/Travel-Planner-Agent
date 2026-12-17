// "My Wallet" drawer: add, edit, toggle and remove benefits. Changes are saved by the store.
import { CATEGORIES, catById } from "./catalog.js";
import { icon, esc, $, uid, daysUntil, toast } from "./ui.js";

export function createWallet(store) {
  const body = $("#walletBody");
  const title = $("#walletTitle");
  let view = "list"; // list | category | program | form
  let draft = null;

  function benefits() { return store.profile.benefits; }

  function render() {
    if (view === "list") renderList();
    else if (view === "category") renderCategory();
    else if (view === "program") renderProgram();
    else renderForm();
  }

  // ---------- List ----------
  function renderList() {
    title.innerHTML = `${icon("wallet", 20)} My Wallet`;
    const list = benefits();
    const defaults = store.profile.defaults || {};
    const order = (b) => CATEGORIES.findIndex((c) => c.id === b.catId);
    const sorted = [...list].sort((a, b) => order(a) - order(b));
    const active = list.filter((b) => b.enabled !== false).length;

    body.innerHTML = `
      <p class="drawer-lead">Your perks are saved on this computer and applied to every search. Switch one off to leave it out.</p>
      <button type="button" class="add-benefit" data-act="add">${icon("plus", 18)} Add a program, card or perk</button>
      ${list.length ? "" : `
        <div class="wallet-empty">
          <div class="wallet-empty-icons">${["plane", "coins", "bed", "car", "card"].map((i) => `<span>${icon(i, 18)}</span>`).join("")}</div>
          <p>Add your frequent flyer programs, points, hotel status and cards. The agent uses them to find award deals, free bags, rental insurance and member rates.</p>
        </div>`}
      ${list.length ? `
        <section class="wgroup">
          <h4>${icon("wallet", 15)} Your perks <span>${active} of ${list.length} on</span></h4>
          <div class="wcards">${sorted.map((b) => cardHtml(b, catById(b.catId))).join("")}</div>
        </section>` : ""}
      <section class="wgroup defaults">
        <h4>${icon("home", 15)} Home defaults</h4>
        <div class="defaults-grid">
          <label class="fld"><span>Home airport</span><input data-def="origin" value="${esc(defaults.origin || "")}" placeholder="e.g. LAX" /></label>
          <label class="fld"><span>Currency</span><input data-def="currency" value="${esc(defaults.currency || "USD")}" maxlength="3" /></label>
          <label class="fld wide"><span>Country you book from</span><input data-def="homeCountry" value="${esc(defaults.homeCountry || "United States")}" /></label>
        </div>
      </section>`;
  }

  function cardHtml(b, c) {
    const days = daysUntil(b.expires);
    const exp = days === null ? "" : days < 0
      ? `<span class="wexp bad">${icon("alert", 12)} Expired</span>`
      : days <= 60 ? `<span class="wexp warn">${icon("clock", 12)} Expires in ${days} d</span>`
      : `<span class="wexp">${icon("calendar", 12)} ${esc(b.expires)}</span>`;
    return `
      <article class="wcard ${b.enabled === false ? "off" : ""}" style="--c:${c.color}" data-id="${b.id}">
        <div class="wcard-top">
          <span class="wcat">${icon(c.icon, 26)}${esc(c.label)}</span>
          <label class="switch sm" title="Use in searches"><input type="checkbox" data-act="toggle" ${b.enabled === false ? "" : "checked"} /><i></i></label>
        </div>
        <div class="wcard-name">${esc(b.program)}</div>
        <div class="wcard-meta">
          ${b.status ? `<span class="pill">${esc(b.status)}</span>` : ""}
          ${b.balance ? `<span class="bal">${esc(b.balance)}</span>` : ""}
        </div>
        ${b.notes ? `<div class="wcard-notes">${esc(b.notes)}</div>` : ""}
        <div class="wcard-foot">${exp}
          <span class="wcard-actions">
            <button type="button" class="icon-btn" data-act="edit" title="Edit">${icon("edit", 15)}</button>
            <button type="button" class="icon-btn" data-act="delete" title="Remove">${icon("trash", 15)}</button>
          </span>
        </div>
      </article>`;
  }

  // ---------- Step 1: category ----------
  function renderCategory() {
    title.innerHTML = backBtn("list") + "What are you adding?";
    body.innerHTML = `<div class="cat-grid">${CATEGORIES.map((c) => `
      <button type="button" class="cat-tile" style="--c:${c.color}" data-cat="${c.id}">
        <span class="cat-ic">${icon(c.icon, 20)}</span>
        <b>${esc(c.label)}</b><small>${esc(c.hint)}</small>
      </button>`).join("")}</div>`;
  }

  // ---------- Step 2: program ----------
  function renderProgram() {
    const c = catById(draft.catId);
    title.innerHTML = backBtn("category") + esc(c.label);
    const owned = new Set(benefits().map((b) => b.program));
    body.innerHTML = `
      <label class="search-input">${icon("search", 16)}<input id="progSearch" placeholder="Search or type a name" autocomplete="off" /></label>
      <div class="prog-list" id="progList"></div>`;
    const input = $("#progSearch");
    const listEl = $("#progList");
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const matches = c.programs.filter((p) => p.toLowerCase().includes(q));
      listEl.innerHTML = matches.map((p) => `
        <button type="button" class="prog" data-prog="${esc(p)}" style="--c:${c.color}">
          <span class="prog-ic">${icon(c.icon, 15)}</span>${esc(p)}${owned.has(p) ? `<em>in wallet</em>` : ""}
        </button>`).join("")
        + (q && !matches.some((p) => p.toLowerCase() === q)
          ? `<button type="button" class="prog custom" data-prog="${esc(input.value.trim())}">${icon("plus", 15)} Add “${esc(input.value.trim())}”</button>` : "");
    };
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); const first = listEl.querySelector(".prog"); if (first) first.click(); }
    });
    draw();
    setTimeout(() => input.focus(), 50);
  }

  // ---------- Step 3: details ----------
  function renderForm() {
    const c = catById(draft.catId);
    const editing = benefits().some((b) => b.id === draft.id);
    title.innerHTML = backBtn(editing ? "list" : "program") + (editing ? "Edit" : "Details");
    body.innerHTML = `
      <div class="form-hero" style="--c:${c.color}">
        <span class="cat-ic">${icon(c.icon, 20)}</span>
        <div><small>${esc(c.label)}</small><input class="form-name" data-f="program" value="${esc(draft.program)}" /></div>
      </div>
      ${c.statuses.length ? `
        <div class="fld"><span>Status or tier</span>
          <div class="chips">${c.statuses.map((s) => `<button type="button" class="chip ${draft.status === s ? "on" : ""}" data-status="${esc(s)}">${esc(s)}</button>`).join("")}</div>
          <input data-f="status" value="${esc(draft.status || "")}" placeholder="Or type your exact tier" />
        </div>` : ""}
      ${c.balanceLabel ? `<label class="fld"><span>${esc(c.balanceLabel)}</span><input data-f="balance" value="${esc(draft.balance || "")}" placeholder="${esc(c.balancePh)}" /></label>` : ""}
      <label class="fld"><span>Expires <em>(optional)</em></span><input type="date" data-f="expires" value="${esc(draft.expires || "")}" /></label>
      <label class="fld"><span>Notes <em>(optional)</em></span><textarea data-f="notes" rows="3" placeholder="${c.id === "card" ? "e.g. primary rental-car insurance, $300 travel credit left" : c.id === "membership" ? "e.g. corporate code ABC123" : "Anything the agent should know"}">${esc(draft.notes || "")}</textarea></label>
      <div class="drawer-actions">
        <button type="button" class="btn ghost" data-act="cancel">Cancel</button>
        <button type="button" class="btn primary" data-act="save">${icon("check", 16)} ${editing ? "Save changes" : "Add to wallet"}</button>
      </div>`;
  }

  const backBtn = (to) => `<button type="button" class="icon-btn back" data-back="${to}" title="Back">${icon("arrowLeft", 18)}</button>`;

  function readDraft() {
    for (const el of body.querySelectorAll("[data-f]")) draft[el.dataset.f] = el.value.trim();
  }

  // ---------- Events ----------
  body.addEventListener("click", (e) => {
    const t = e.target.closest("button, input[type=checkbox]");
    if (!t) return;
    const card = t.closest(".wcard");
    const act = t.dataset.act;

    if (act === "add") { draft = { id: uid(), enabled: true }; go("category"); }
    else if (t.dataset.cat) { draft.catId = t.dataset.cat; go("program"); }
    else if (t.dataset.prog !== undefined) { draft.program = t.dataset.prog; go("form"); }
    else if (t.dataset.status) {
      readDraft();
      draft.status = draft.status === t.dataset.status ? "" : t.dataset.status;
      renderForm();
    } else if (act === "cancel") go("list");
    else if (act === "save") {
      readDraft();
      if (!draft.program) { toast("Give it a name first."); return; }
      const c = catById(draft.catId);
      const item = { ...draft, category: c.label };
      const list = benefits();
      const i = list.findIndex((b) => b.id === item.id);
      if (i >= 0) list[i] = item; else list.push(item);
      store.saveProfile();
      toast(i >= 0 ? "Saved" : `${item.program} added to your wallet`, { kind: "ok" });
      go("list");
    } else if (act === "edit" && card) {
      draft = { ...benefits().find((b) => b.id === card.dataset.id) };
      go("form");
    } else if (act === "delete" && card) {
      const list = benefits();
      const i = list.findIndex((b) => b.id === card.dataset.id);
      const [removed] = list.splice(i, 1);
      store.saveProfile();
      render();
      toast(`Removed ${removed.program}`, {
        action: "Undo", timeout: 6000,
        onAction: () => { list.splice(i, 0, removed); store.saveProfile(); render(); },
      });
    } else if (act === "toggle" && card) {
      const b = benefits().find((x) => x.id === card.dataset.id);
      b.enabled = t.checked;
      card.classList.toggle("off", !t.checked);
      store.saveProfile();
    }
  });
  $("#walletDrawer").addEventListener("click", (e) => {
    const back = e.target.closest("[data-back]");
    if (back) { readDraftSafe(); go(back.dataset.back); }
  });
  body.addEventListener("input", (e) => {
    const k = e.target.dataset.def;
    if (!k) return;
    store.profile.defaults = { ...store.profile.defaults, [k]: e.target.value.trim() };
    store.saveProfile();
  });

  function readDraftSafe() { if (view === "form") readDraft(); }
  function go(v) { view = v; render(); body.scrollTop = 0; }

  return {
    open(startAdd = false) {
      if (startAdd) { draft = { id: uid(), enabled: true }; view = "category"; } else view = "list";
      render();
      store.openDrawer("walletDrawer");
    },
    refresh() { if (view === "list") render(); },
  };
}
