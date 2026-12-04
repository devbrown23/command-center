// Crew tab: Devin's bots, run from the fromstart2keys site (/api/crew/<bot>).
//   Robin  chat assistant that knows the CRM and calendar (snapshot sent with each question)
//   Jinbe  morning brief (emailed daily by the site; run it here any time)
//   Sanji  speed-to-lead drafts, Brook Instagram reply drafts, Shanks' weekly Market Pulse: all land in Drafts
//   Nami   the website chat (lives on fromstart2keys.com, shown as "FS2K Assistant")
// Nothing is sent to a client on its own: Text and Email open your phone's apps with the draft filled in,
// and Instagram drafts only go out when you tap Send.
// Loaded before app.js. Uses state, save, render, esc, uid, todayStr, addDays, fubSettings, currentTab at runtime.

const CREW = [
  { id: "robin", name: "Robin", role: "Your assistant", about: "Ask who to call, get follow-ups written, plan your day." },
  { id: "jinbe", name: "Jinbe", role: "Morning brief", about: "Steers your day: top 3, calls, calendar, score. Emailed 7:30am." },
  { id: "sanji", name: "Sanji", role: "Speed-to-lead", about: "Every website lead gets a first text + email drafted in seconds." },
  { id: "nami", name: "Nami", role: "Website chat", about: "Guides buyers on fromstart2keys.com and sends leads to your CRM." },
  { id: "brook", name: "Brook", role: "Instagram DMs", about: "Drafts replies to DEAL comments and DMs. Sends only when you tap Send." },
  { id: "shanks", name: "Shanks 👑", role: "Emperor · Market Pulse", about: "Weekly market carousel from verified rates and listing data." },
];

let crewDrafts = null;   // loaded from the site, not saved locally (contact details stay off device backups)
let crewBrief = null;
let crewBusy = "";
let crewChat = [];       // Robin conversation, this session only
let crewShowDone = false;

function crewUrl(bot) {
  const { url } = fubSettings();
  return url ? url.replace(/\/api\/[^/]*$/, `/api/crew/${bot}`) : "";
}

async function crewFetch(bot, { method = "GET", body, query = "" } = {}) {
  const { passcode } = fubSettings();
  if (!crewUrl(bot) || !passcode) throw new Error("Add the site link and passcode in Daily 20 CRM → CRM settings first.");
  const res = await fetch(crewUrl(bot) + query, {
    method, cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CRM-Passcode": passcode },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) throw new Error(j.error || `Error ${res.status}`);
  return j;
}

// What Robin sees: open contacts, follow-ups, touches and the next week of calendar. Kept small.
function crewSnapshot() {
  const today = todayStr();
  const crm = state.crm || {};
  const name = (c) => [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || c.phone || "Unnamed";
  const open = (crm.contacts || []).filter((c) => !/closed|lost|dead|archiv/i.test(c.stage || ""));
  const rank = (c) => (c.nextFollowUp && c.nextFollowUp <= today ? 0 : 1);
  const contacts = open.slice().sort((a, b) => rank(a) - rank(b) || String(a.lastContact || "").localeCompare(String(b.lastContact || "")))
    .slice(0, 120).map((c) => ({
      name: name(c), stage: c.stage || "", source: c.source || "", nextFollowUp: c.nextFollowUp || "", lastContact: c.lastContact || "",
      nextStep: c.nextStep || "", notes: String(c.notes || "").slice(0, 160), hasPhone: !!c.phone, hasEmail: !!c.email,
    }));
  const week = [];
  const events = (state.stash && state.stash.events) || [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    for (const ev of events) if (typeof stashOccurs === "function" ? stashOccurs(ev, d) : ev.date === d) week.push({ date: d, time: ev.time || "", title: ev.title, type: ev.type || "" });
  }
  const touches = (crm.touches || []);
  return {
    dailyTarget: crm.dailyTarget || 20,
    conversationsToday: touches.filter((t) => t.date === today).length,
    conversationsLast7: touches.filter((t) => t.date >= addDays(today, -6)).length,
    openContacts: open.length, contacts, calendarNext7Days: week.slice(0, 40),
    realEstatePipeline: ((state.realestate && state.realestate.pipeline) || []).map((p) => ({ title: p.title, stage: p.stage, amount: p.amount })).slice(0, 40),
  };
}

function crewDigits(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  return d.length === 10 ? "+1" + d : d ? "+" + d : "";
}

function renderDraft(d) {
  const who = { sanji: "Sanji · new lead", brook: "Brook · Instagram", shanks: "Shanks · Market Pulse" }[d.bot] || d.bot;
  const heat = d.heat ? `<span class="tag" style="color:${d.heat === "hot" ? "var(--bad)" : d.heat === "warm" ? "var(--gold)" : "var(--muted)"}">${esc(d.heat)}</span>` : "";
  const smsBody = encodeURIComponent(d.text || "");
  const btns = [];
  if (d.bot === "sanji") {
    if (d.phone) btns.push(`<a class="ghost" href="sms:${esc(crewDigits(d.phone))}&body=${smsBody}">💬 Text</a>`, `<a class="ghost" href="tel:${esc(crewDigits(d.phone))}">📞 Call</a>`);
    if (d.email) btns.push(`<a class="ghost" href="mailto:${esc(d.email)}?subject=${encodeURIComponent(d.subject || "")}&body=${encodeURIComponent(d.emailBody || "")}">✉️ Email</a>`);
    btns.push(`<button data-crew="crm" data-id="${d.id}">➕ Daily 20</button>`);
  }
  if (d.bot === "brook") btns.push(`<button class="primary" data-crew="send" data-id="${d.id}">Send on Instagram</button>`);
  if (d.bot === "shanks" && d.link) btns.push(`<a class="ghost" href="${esc(d.link)}" target="_blank" rel="noreferrer">👑 Open slides</a>`);
  btns.push(`<button data-crew="copy" data-id="${d.id}">Copy</button>`);
  if (d.status === "new") btns.push(`<button data-crew="done" data-id="${d.id}">✓ Done</button>`, `<button data-crew="skip" data-id="${d.id}">Skip</button>`);
  return `<li class="crew-draft ${d.status !== "new" ? "crew-done" : ""}">
    <div><strong>${esc(d.name || "")}</strong> ${heat} <span class="muted">${esc(who)} · ${esc(new Date(d.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}${d.status !== "new" ? ` · ${esc(d.status)}` : ""}</span></div>
    ${d.why ? `<div class="muted">${esc(d.why)}</div>` : ""}
    ${d.about ? `<div class="muted">“${esc(String(d.about).slice(0, 200))}”</div>` : ""}
    <textarea data-crew-text="${d.id}" rows="${d.bot === "shanks" ? 6 : 3}">${esc(d.text || "")}</textarea>
    <div class="btn-row">${btns.join("")}</div>
  </li>`;
}

function renderCrew() {
  const drafts = crewDrafts || [];
  const waiting = drafts.filter((d) => d.status === "new");
  const shown = crewShowDone ? drafts : waiting;
  return `
  <div class="card" style="margin-bottom:16px">
    <h2>☠ The Crew</h2>
    <div class="crew-roster">${CREW.map((b) => `<div class="crew-mate"><strong>${esc(b.name)}</strong> <span class="muted">${esc(b.role)}</span><div class="muted">${esc(b.about)}</div></div>`).join("")}</div>
    ${crewBusy ? `<p class="muted">${esc(crewBusy)}</p>` : ""}
  </div>
  <div class="grid">
    <div class="card">
      <h2>Robin · ask anything</h2>
      <div class="crew-chat">${crewChat.length ? crewChat.map((m) => `<div class="crew-msg ${m.role === "user" ? "me" : ""}">${esc(m.text)}</div>`).join("") : `<p class="muted">She sees your contacts, follow-ups, Daily 20 and the next 7 days of your calendar.</p>`}</div>
      <div class="btn-row">${["Who do I call today?", "Write follow-ups for everyone overdue", "Plan my day around the Daily 20", "Which leads are going cold?"].map((q) => `<button data-crew="ask" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
      <form class="row" data-crew-form="robin"><input name="q" placeholder="Ask Robin…" style="flex:1" autocomplete="off"><button class="primary">Ask</button></form>
      ${crewChat.length ? `<button class="ghost" data-crew="clearchat" style="margin-top:8px">New chat</button>` : ""}
    </div>
    <div class="card">
      <h2>Jinbe · morning brief</h2>
      ${crewBrief ? `<pre class="crew-brief">${esc(crewBrief.text)}</pre><p class="muted">${esc(new Date(crewBrief.at).toLocaleString())}</p>` : `<p class="muted">Emailed every morning at 7:30. Needs cloud sync on, so Jinbe can read your CRM.</p>`}
      <div class="btn-row"><button data-crew="brief">⚓ Brief me now</button><button data-crew="brieflatest">Load today's</button></div>
    </div>
  </div>
  <div class="card" style="margin-top:16px">
    <h2>Drafts waiting (${waiting.length})</h2>
    <div class="btn-row"><button data-crew="refresh">↻ Refresh</button><button data-crew="toggledone">${crewShowDone ? "Hide done" : "Show done"}</button>
      <a class="ghost" href="https://www.fromstart2keys.com/pulse" target="_blank" rel="noreferrer">👑 Shanks: Market Pulse</a>
      <a class="ghost" href="https://www.fromstart2keys.com/" target="_blank" rel="noreferrer">Nami on the website</a></div>
    ${crewDrafts === null ? `<p class="muted">Tap Refresh to load drafts from Sanji, Brook and Shanks.</p>` : shown.length ? `<ul class="list">${shown.map(renderDraft).join("")}</ul>` : `<p class="muted">All clear. New leads and Instagram replies show up here.</p>`}
  </div>`;
}

async function crewRun(label, fn) {
  crewBusy = label;
  if (currentTab === "crew") render();
  try { await fn(); crewBusy = ""; }
  catch (e) { crewBusy = "⚠ " + e.message; }
  if (currentTab === "crew") render();
}

const crewLoadDrafts = () => crewRun("Loading drafts…", async () => { crewDrafts = (await crewFetch("drafts")).drafts || []; });

async function crewAsk(q) {
  q = String(q || "").trim();
  if (!q) return;
  crewChat.push({ role: "user", text: q });
  await crewRun("Robin is thinking…", async () => {
    try {
      const j = await crewFetch("robin", { method: "POST", body: { messages: crewChat, snapshot: crewSnapshot(), today: todayStr() } });
      crewChat.push({ role: "assistant", text: j.reply });
    } catch (e) { crewChat.pop(); throw e; }
  });
}

async function crewDraftAction(id, action) {
  const d = (crewDrafts || []).find((x) => x.id === id);
  if (!d) return;
  const box = document.querySelector(`[data-crew-text="${id}"]`);
  const text = box ? box.value : d.text;
  if (action === "copy") {
    try { await navigator.clipboard.writeText(text); crewBusy = "Copied."; } catch (e) { box && box.select(); }
    return render();
  }
  if (action === "crm") {
    const contacts = state.crm.contacts;
    const digits = (p) => String(p || "").replace(/\D/g, "").slice(-10);
    const found = contacts.find((c) => (d.email && (c.email || "").toLowerCase() === d.email.toLowerCase()) || (d.phone && digits(c.phone) === digits(d.phone)));
    if (found) { crewBusy = `${d.name} is already in your CRM.`; return render(); }
    const [firstName, ...rest] = String(d.name || "").split(" ");
    contacts.push({ id: uid(), firstName, lastName: rest.join(" "), phone: d.phone || "", email: d.email || "", source: "Website", stage: "Lead",
      nextFollowUp: todayStr(), nextStep: "Send Sanji's first text", notes: d.about ? `Asked: ${String(d.about).slice(0, 300)}` : "",
      createdAt: new Date().toISOString(), lastContact: "", fub: "synced", fubError: "", review: "", reviewAsked: "" });
    save();
    crewBusy = `${d.name} added to the Daily 20, follow up today.`;
    return render();
  }
  if (action === "send" && !confirm(`Send this on Instagram to ${d.name}?\n\n${text}`)) return;
  await crewRun(action === "send" ? "Sending…" : "Saving…", async () => {
    const j = await crewFetch("drafts", { method: "POST", body: { id, action, text } });
    Object.assign(d, j.draft || {});
  });
}

const crewView = document.getElementById("view");
crewView.addEventListener("click", (e) => {
  if (currentTab !== "crew") return;
  const el = e.target.closest("[data-crew]");
  if (!el) return;
  const act = el.dataset.crew;
  if (act === "ask") crewAsk(el.dataset.q);
  else if (act === "clearchat") { crewChat = []; render(); }
  else if (act === "refresh") crewLoadDrafts();
  else if (act === "toggledone") { crewShowDone = !crewShowDone; render(); }
  else if (act === "brief") crewRun("Jinbe is plotting your course…", async () => { const j = await crewFetch("jinbe"); crewBrief = j.brief; });
  else if (act === "brieflatest") crewRun("Loading…", async () => { const j = await crewFetch("jinbe", { query: "?latest=1" }); crewBrief = j.brief; if (!crewBrief) crewBusy = "No brief yet today. Tap Brief me now."; });
  else crewDraftAction(el.dataset.id, act);
});
crewView.addEventListener("submit", (e) => {
  if (currentTab !== "crew" || e.target.dataset.crewForm !== "robin") return;
  e.preventDefault();
  const q = e.target.q.value;
  e.target.q.value = "";
  crewAsk(q);
});
