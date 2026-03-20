/* StayPet MVP (no framework): profiles, stay requests, trust vouches,
   in-app messages, and a simple schedule. Stores data in localStorage. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const STORAGE_KEY = "staypet:v1";

function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}

function parseCSV(str) {
  return String(str || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    // Basic shape check/fallback.
    return parsed && typeof parsed === "object" ? parsed : defaultState();
  } catch {
    return defaultState();
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function defaultState() {
  return {
    me: null, // profile
    profiles: [], // all profiles (demo)
    requests: [],
    vouches: [], // {from, for, reason, at}
    messages: [], // {from, to, body, at, requestId?}
    schedule: [], // {person, task, date, requestId?}
    applied: [], // {requestId, byName, at}
  };
}

function renderRequests(state) {
  const list = $("#requestsList");
  list.innerHTML = "";

  const me = state.me;
  const requests = [...state.requests].sort((a, b) => b.at - a.at);

  if (!requests.length) {
    list.innerHTML = `<div class="item"><em>No stay requests yet. Load demo data or post one.</em></div>`;
    return;
  }

  const displayed = me
    ? requests.filter((req) => {
        const sameNeighborhood =
          req.neighborhood?.trim().toLowerCase() === me.neighborhood?.trim().toLowerCase();
        const within =
          Number(req.maxDistanceMiles) <= Number(me.radiusMiles || 1);
        // Without GPS we approximate "hyper-local" using neighborhood + declared max distance.
        return sameNeighborhood || within;
      })
    : requests;

  const shownCount = displayed.length;

  for (const req of displayed) {
    const el = $("#requestTemplate").content.firstElementChild.cloneNode(true);
    const titleEl = el.querySelector(".title");
    const chipEl = el.querySelector(".chip");
    const metaEl = el.querySelector(".meta");
    const detailEl = el.querySelector(".detail");
    const trustEl = el.querySelector(".trust");
    const applyBtn = el.querySelector("button.apply");

    const offer = req.offer ? `Offer: ${req.offer}` : "Offer: (none)";
    const dates = `${req.startDate} -> ${req.endDate}`;

    titleEl.textContent = `${req.type} request`;
    chipEl.textContent = req.exchangeType;
    const locationHint = me
      ? req.neighborhood?.trim() === me.neighborhood?.trim()
        ? "Neighborhood match"
        : `Within your radius (${me.radiusMiles} mi)`
      : "";
    metaEl.textContent = `${req.neighborhood} • ${dates}${locationHint ? ` • ${locationHint}` : ""}`;
    detailEl.textContent = `${offer} • Notes: ${req.notes || "(none)"}`;

    const isAlreadyApplied =
      state.applied.find((a) => a.requestId === req.id && a.byName === (me?.name || "")) != null;

    const trustScore = trustNetworkScore(state, (me?.name || ""), req.ownerName);
    trustEl.textContent = trustScore ? `Trust score: ${trustScore}` : "Trust: none yet";

    applyBtn.disabled = !me || isAlreadyApplied;
    applyBtn.textContent = isAlreadyApplied ? "Applied" : "Apply to Help";

    applyBtn.onclick = () => {
      if (!state.me) {
        alert("Save your profile first.");
        return;
      }
      if (isAlreadyApplied) return;
      state.applied.push({ requestId: req.id, byName: state.me.name, at: Date.now() });
      saveState(state);
      renderRequests(state);
      renderMessages(state);
      renderSchedule(state);
      // Light UX: auto-add a schedule slot stub.
      if (!state.schedule.find((s) => s.requestId === req.id && s.person === state.me.name)) {
        state.schedule.push({
          person: state.me.name,
          task: `Help with: ${req.type}`,
          date: req.startDate,
          requestId: req.id,
        });
      }
      saveState(state);
      renderSchedule(state);
      alert("Application sent! You can message the homeowner next.");
    };

    list.appendChild(el);
  }

  if (me && shownCount === 0) {
    list.innerHTML = `<div class="item"><em>No requests found within your saved radius. Try expanding your profile radius or load demo data.</em></div>`;
  }
}

function vouchesFor(state, fromName, toName) {
  return state.vouches.filter((v) => v.from === fromName && v.for === toName);
}

function trustNetworkScore(state, requesterName, homeownerName) {
  if (!requesterName || !homeownerName || requesterName === homeownerName) return 0;
  const direct = vouchesFor(state, requesterName, homeownerName).length;
  if (direct > 0) return direct;
  // Simple 2-hop trust: A vouched for B, and B vouched for C (requester->homeowner).
  // requester=A, homeowner=C.
  let count = 0;
  const intermediates = new Set(
    state.vouches.filter((v) => v.from === requesterName).map((v) => v.for)
  );
  for (const mid of intermediates) {
    count += state.vouches.filter((v) => v.from === mid && v.for === homeownerName).length;
  }
  return count ? count : 0;
}

function renderTrust(state) {
  const list = $("#trustGraph");
  list.innerHTML = "";
  const v = [...state.vouches].sort((a, b) => b.at - a.at);
  if (!v.length) {
    list.innerHTML =
      `<div class="item"><em>No vouches yet. Add one below to start building your trust network.</em></div>`;
    return;
  }

  // Group by "for".
  const byFor = new Map();
  for (const item of v) {
    const key = item.for;
    if (!byFor.has(key)) byFor.set(key, []);
    byFor.get(key).push(item);
  }

  for (const [forName, items] of byFor.entries()) {
    const box = document.createElement("div");
    box.className = "item";
    box.innerHTML = `
      <div class="row between">
        <strong>${forName}</strong>
        <span class="chip">Vouched for</span>
      </div>
      <div style="color:var(--muted); margin-top:.4rem; font-size:.9rem">${items.length} vouch${
      items.length === 1 ? "" : "es"
    }</div>
    `;

    const details = document.createElement("div");
    details.style.marginTop = ".6rem";
    details.style.display = "grid";
    details.style.gap = ".35rem";

    for (const it of items) {
      const d = document.createElement("div");
      d.style.border = "1px solid var(--border)";
      d.style.borderRadius = "10px";
      d.style.padding = ".5rem .65rem";
      d.style.background = "#fff";
      d.innerHTML = `<div><strong>${it.from}</strong></div>
        <div style="color:var(--muted); font-size:.88rem; margin-top:.2rem">${
          it.reason ? `Reason: ${it.reason}` : "Reason: (none)"
        }</div>`;
      details.appendChild(d);
    }

    box.appendChild(details);
    list.appendChild(box);
  }
}

function renderMessages(state) {
  const list = $("#messagesList");
  list.innerHTML = "";
  const meName = state.me?.name;
  const messages = [...state.messages].sort((a, b) => b.at - a.at);

  const visible = meName
    ? messages.filter((m) => m.from === meName || m.to === meName)
    : [];

  if (!meName) {
    list.innerHTML = `<div class="item"><em>Save your profile to enable messaging.</em></div>`;
    return;
  }
  if (!visible.length) {
    list.innerHTML =
      `<div class="item"><em>No messages yet. Apply to a request and message the homeowner.</em></div>`;
    return;
  }

  for (const m of visible) {
    const box = document.createElement("div");
    box.className = "item";
    const who = m.from === meName ? `To: ${m.to}` : `From: ${m.from}`;
    box.innerHTML = `
      <div class="row between">
        <strong>${who}</strong>
        <span class="chip">Message</span>
      </div>
      <p class="meta" style="margin: .45rem 0; color: var(--muted);">${new Date(m.at).toLocaleString()}</p>
      <p class="detail" style="margin: 0;">${escapeHTML(m.body)}</p>
    `;
    list.appendChild(box);
  }
}

function escapeHTML(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderSchedule(state) {
  const list = $("#scheduleList");
  list.innerHTML = "";
  const meName = state.me?.name;
  const slots = [...state.schedule].sort((a, b) => (a.date > b.date ? 1 : -1));
  const visible = meName ? slots.filter((s) => s.person === meName) : [];

  if (!meName) {
    list.innerHTML = `<div class="item"><em>Save your profile to see your schedule.</em></div>`;
    return;
  }
  if (!visible.length) {
    list.innerHTML = `<div class="item"><em>No schedule entries yet. Apply to a request to generate a slot.</em></div>`;
    return;
  }

  for (const s of visible) {
    const box = document.createElement("div");
    box.className = "item";
    box.innerHTML = `
      <div class="row between">
        <strong>${s.task}</strong>
        <span class="chip">Scheduled</span>
      </div>
      <p class="meta" style="margin:.45rem 0; color: var(--muted)">${s.date}</p>
    `;
    list.appendChild(box);
  }
}

function seedDemoData(state) {
  const now = Date.now();
  state.profiles = state.profiles.length ? state.profiles : [
    {
      id: uid("p"),
      name: "Natalie",
      neighborhood: "Mission District",
      homeType: "Apartment",
      radiusMiles: 1,
      pets: ["cat", "hamster"],
      plants: ["succulents", "herbs"],
      at: now - 1000 * 60 * 60 * 24,
    },
    {
      id: uid("p"),
      name: "Sam",
      neighborhood: "Mission District",
      homeType: "House",
      radiusMiles: 1,
      pets: ["dog"],
      plants: ["tomatoes"],
      at: now - 1000 * 60 * 60 * 20,
    },
    {
      id: uid("p"),
      name: "Priya",
      neighborhood: "Bernal Heights",
      homeType: "Condo",
      radiusMiles: 1,
      pets: ["cat"],
      plants: ["orchids", "herbs"],
      at: now - 1000 * 60 * 60 * 10,
    },
  ];

  state.me =
    state.me ||
    {
      id: uid("me"),
      name: "Natalie",
      neighborhood: "Mission District",
      homeType: "Apartment",
      radiusMiles: 1,
      pets: ["cat", "hamster"],
      plants: ["succulents", "herbs"],
      at: now - 1000 * 60 * 60 * 3,
    };

  // Requests owned by other names.
  state.requests = [
    {
      id: uid("r"),
      ownerName: "Sam",
      neighborhood: "Mission District",
      type: "Pet Sitting",
      exchangeType: "Free",
      offer: "",
      startDate: addDaysISO(todayISO(), 7),
      endDate: addDaysISO(todayISO(), 10),
      notes: "My dog is friendly. Feeding: 7am + 7pm. Simple walks.",
      maxDistanceMiles: 1,
      at: now - 1000 * 60 * 60 * 2,
    },
    {
      id: uid("r"),
      ownerName: "Priya",
      neighborhood: "Bernal Heights",
      type: "Plant Care",
      exchangeType: "Barter",
      offer: "I'll water your plants if you feed my cat (small amount).",
      startDate: addDaysISO(todayISO(), 5),
      endDate: addDaysISO(todayISO(), 8),
      notes: "Orchids need misting. Herbs in bright window.",
      maxDistanceMiles: 1,
      at: now - 1000 * 60 * 60 * 1,
    },
  ];

  // Vouches to demonstrate trust network.
  state.vouches = [
    { id: uid("v"), from: "Natalie", for: "Sam", reason: "Watched my cat last year.", at: now - 1000 * 60 * 60 * 30 },
    { id: uid("v"), from: "Sam", for: "Priya", reason: "Shared community group attestations.", at: now - 1000 * 60 * 60 * 24 },
    { id: uid("v"), from: "Priya", for: "Natalie", reason: "Good communicator and punctual.", at: now - 1000 * 60 * 60 * 16 },
  ];

  state.messages = [
    {
      id: uid("m"),
      from: "Sam",
      to: "Natalie",
      body: "Hey! Are you free next week to help with my dog walks?",
      at: now - 1000 * 60 * 50,
    },
  ];

  state.schedule = [
    { id: uid("s"), person: "Natalie", task: "Help with: Pet Sitting", date: addDaysISO(todayISO(), 7), requestId: null },
  ];

  state.applied = [];
}

function addDaysISO(baseISO, days) {
  const [y, m, d] = baseISO.split("-").map((n) => Number(n));
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const pad = (n) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function wireEvents(state) {
  $("#seedDataBtn").onclick = () => {
    const next = loadState();
    seedDemoData(next);
    saveState(next);
    renderAll(next);
  };

  $("#profileForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const meName = $("#name").value.trim();
    const neighborhood = $("#neighborhood").value.trim();
    const homeType = $("#homeType").value;
    const radius = Number($("#radius").value) || 1;
    const pets = parseCSV($("#pets").value);
    const plants = parseCSV($("#plants").value);
    state.me = {
      id: state.me?.id || uid("me"),
      name: meName,
      neighborhood,
      homeType,
      radiusMiles: radius,
      pets,
      plants,
      at: Date.now(),
    };

    // Prefill common inputs from your saved profile.
    $("#vouchFrom").value = state.me.name;
    $("#msgFrom").value = state.me.name;
    $("#schPerson").value = state.me.name;

    saveState(state);
    renderAll(state);
    alert("Profile saved.");
  });

  $("#requestForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.me) {
      alert("Save your profile first.");
      return;
    }
    const startDate = $("#startDate").value;
    const endDate = $("#endDate").value;
    if (!startDate || !endDate) return;
    const req = {
      id: uid("r"),
      ownerName: state.me.name,
      neighborhood: state.me.neighborhood,
      type: $("#requestType").value,
      exchangeType: $("#exchangeType").value,
      offer: $("#offer").value.trim(),
      startDate,
      endDate,
      notes: $("#notes").value.trim(),
      maxDistanceMiles: Number($("#distance").value) || state.me.radiusMiles || 1,
      at: Date.now(),
    };
    state.requests.unshift(req);
    saveState(state);
    renderRequests(state);
    alert("Stay request published.");
    // Reset form lightly.
    $("#offer").value = "";
    $("#notes").value = "";
  });

  $("#vouchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const from = $("#vouchFrom").value.trim();
    const to = $("#vouchFor").value.trim();
    const reason = $("#vouchReason").value.trim();
    if (!from || !to) return;
    state.vouches.push({ id: uid("v"), from, for: to, reason, at: Date.now() });
    $("#vouchReason").value = "";
    saveState(state);
    renderTrust(state);
    renderRequests(state);
    alert("Vouch added to trust network.");
  });

  $("#messageForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.me) {
      alert("Save your profile first.");
      return;
    }
    const from = $("#msgFrom").value.trim() || state.me.name;
    const to = $("#msgTo").value.trim();
    const body = $("#msgBody").value.trim();
    if (!from || !to || !body) return;
    state.messages.push({ id: uid("m"), from, to, body, at: Date.now() });
    $("#msgBody").value = "";
    saveState(state);
    renderMessages(state);
    alert("Message sent (locally).");
  });

  $("#scheduleForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.me) {
      alert("Save your profile first.");
      return;
    }
    const person = $("#schPerson").value.trim() || state.me.name;
    const task = $("#schTask").value.trim();
    const date = $("#schDate").value;
    if (!person || !task || !date) return;
    state.schedule.push({ id: uid("s"), person, task, date, requestId: null });
    saveState(state);
    renderSchedule(state);
    $("#schTask").value = "";
  });
}

function renderAll(state) {
  // Set some defaults.
  if (!$("#startDate").value) $("#startDate").value = addDaysISO(todayISO(), 1);
  if (!$("#endDate").value) $("#endDate").value = addDaysISO(todayISO(), 3);

  // Prefill from your saved profile if present.
  if (state.me?.name) {
    if (!$("#vouchFrom").value) $("#vouchFrom").value = state.me.name;
    if (!$("#msgFrom").value) $("#msgFrom").value = state.me.name;
    if (!$("#schPerson").value) $("#schPerson").value = state.me.name;
  }

  renderRequests(state);
  renderTrust(state);
  renderMessages(state);
  renderSchedule(state);
}

function main() {
  const state = loadState();

  // Ensure date inputs have values.
  $("#startDate").value = $("#startDate").value || addDaysISO(todayISO(), 1);
  $("#endDate").value = $("#endDate").value || addDaysISO(todayISO(), 3);

  // If there is a saved profile, pre-fill messaging "from".
  if (state.me?.name) {
    $("#msgFrom").value = state.me.name;
    $("#schPerson").value = state.me.name;
  }

  wireEvents(state);
  renderAll(state);
}

main();

