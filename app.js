const STORAGE_KEY = "vidaos4_state_v1";
const ACTION_LOG_KEY = "vidaos4_actions_v1";

const tabs = [
  "Painel", "Protocolo Matinal", "Estudo", "Dieta", "Trabalho", "Treino", "Leitura/Bíblia", "Dormir", "Campanha", "Relatórios", "Configurações"
];

const scheduleOrder = [
  { tab: "Protocolo Matinal", start: "05:00", end: "07:00" },
  { tab: "Estudo", start: "07:00", end: "10:00" },
  { tab: "Dieta", start: "10:00", end: "11:00" },
  { tab: "Trabalho", start: "11:00", end: "18:00" },
  { tab: "Treino", start: "18:00", end: "19:30" },
  { tab: "Leitura/Bíblia", start: "19:30", end: "21:00" },
  { tab: "Dormir", start: "21:00", end: "23:59" }
];

const rankByLevel = (lvl) => lvl >= 25 ? "General" : lvl >= 15 ? "Comandante" : lvl >= 7 ? "Soldado" : "Recruta";
const xpForLevel = (lvl) => Math.floor(120 * Math.pow(lvl, 1.35));

const defaultState = {
  activeTab: "Painel",
  xp: 0,
  level: 1,
  integrity: 100,
  streak: 0,
  lastDisciplineDate: null,
  disciplinedDays: 0,
  failures: 0,
  strictMode: true,
  autoSchedule: true,
  modeName: "Soldado",
  crt: true,
  sounds: true,
  notifications: true,
  notificationStyle: "guerra",
  wakeTime: "05:00",
  sleepTime: "21:00",
  maxKcal: 2200,
  macroTarget: { p: 160, c: 220, g: 70 },
  protocol: {},
  study: { blocks: 0, active: null, todayDone: false },
  diet: { meals: {}, total: { kcal: 0, p: 0, c: 0, g: 0 } },
  trainingMode: "Casa",
  trainingLog: [],
  bible: { day: 1, readDays: {} },
  booksPages: 0,
  bossWeek: { key: "", streak: 0, clean: true },
  campaign: { weeklyGoal: { study: 10, treino: 3, disciplinados: 6 }, failed: false },
  antiProcrastinationHour: "12:00"
};

const mealTemplates = {
  cafe: [
    { name: "Ovos + Aveia", kcal: 520, p: 35, c: 48, g: 20 },
    { name: "Iogurte + Banana + Whey", kcal: 430, p: 32, c: 52, g: 8 },
    { name: "Tapioca + Frango", kcal: 510, p: 38, c: 50, g: 14 }
  ],
  almoco: [
    { name: "Arroz + Feijão + Frango", kcal: 720, p: 55, c: 80, g: 18 },
    { name: "Macarrão + Carne", kcal: 760, p: 48, c: 88, g: 20 },
    { name: "Batata + Peixe + Salada", kcal: 650, p: 50, c: 60, g: 18 }
  ],
  jantar: [
    { name: "Omelete + Salada", kcal: 450, p: 40, c: 20, g: 22 },
    { name: "Arroz + Atum", kcal: 560, p: 42, c: 62, g: 12 },
    { name: "Sopa Proteica", kcal: 420, p: 36, c: 30, g: 14 }
  ]
};

const exerciseTemplates = {
  Casa: {
    "Peito/Tríceps": ["Flexão", "Supino halter", "Mergulho banco"],
    "Costas/Bíceps": ["Barra fixa", "Remada halter", "Rosca unilateral"],
    "Pernas": ["Agachamento", "Avanço", "Stiff halter"]
  },
  Academia: {
    "Peito/Tríceps": ["Supino reto", "Crucifixo", "Tríceps corda"],
    "Costas/Bíceps": ["Puxada", "Remada baixa", "Rosca direta"],
    "Pernas": ["Agachamento livre", "Leg press", "Mesa flexora"]
  }
};

let state = loadState();

function loadState() {
  try { return { ...defaultState, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; }
  catch { return structuredClone(defaultState); }
}
function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function logAction(type, detail) {
  const arr = JSON.parse(localStorage.getItem(ACTION_LOG_KEY) || "[]");
  arr.push({ ts: new Date().toISOString(), type, detail });
  localStorage.setItem(ACTION_LOG_KEY, JSON.stringify(arr));
}

function boot() {
  document.body.classList.toggle("crt", state.crt);
  renderTabs();
  updateHUD();
  autoScheduleAndRedirect();
  render();
  registerSW();
  scheduleAlerts();
}

document.getElementById("startBtn").onclick = () => {
  playTone("boot");
  document.getElementById("bootScreen").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  boot();
};

document.getElementById("ignoreSleepBtn").onclick = () => {
  penalize(12, 40, "Ignorou limite de sono");
  document.getElementById("alertScreen").classList.add("hidden");
};

function renderTabs() {
  const el = document.getElementById("tabs");
  el.innerHTML = tabs.map(t => `<button class="tab-btn ${state.activeTab === t ? "active" : ""}" data-tab="${t}">${t}</button>`).join("");
  el.querySelectorAll("button").forEach(btn => btn.onclick = () => {
    const target = btn.dataset.tab;
    if (state.strictMode && state.autoSchedule) {
      const forced = getCurrentTabBySchedule();
      if (forced !== target) {
        playTone("error");
        return;
      }
    }
    state.activeTab = target;
    saveState();
    renderTabs();
    render();
  });
}

function updateHUD() {
  document.getElementById("rankDisplay").textContent = `Rank: ${rankByLevel(state.level)}`;
  document.getElementById("levelDisplay").textContent = `Nível: ${state.level}`;
  document.getElementById("xpDisplay").textContent = `XP: ${state.xp}/${xpForLevel(state.level)}`;
  document.getElementById("integrityDisplay").textContent = `Integridade: ${state.integrity}%`;
  document.getElementById("streakDisplay").textContent = `Streak: ${state.streak}`;
  document.getElementById("statusLine").textContent = state.strictMode ? "MODO ESTRITO ATIVO" : "MODO AJUSTÁVEL (C)";
}

function gainXP(v, reason) {
  state.xp += v;
  while (state.xp >= xpForLevel(state.level)) {
    state.xp -= xpForLevel(state.level);
    state.level += 1;
    playTone("level");
  }
  logAction("xp_gain", `${reason} +${v}`);
  saveState(); updateHUD();
}
function penalize(integrityLoss, xpLoss, reason) {
  state.integrity = Math.max(0, state.integrity - integrityLoss);
  state.xp = Math.max(0, state.xp - xpLoss);
  state.failures += 1;
  if (state.integrity === 0) {
    state.level = Math.max(1, state.level - 1);
    state.integrity = 35;
  }
  playTone("error");
  logAction("penalty", `${reason} -int ${integrityLoss} -xp ${xpLoss}`);
  saveState(); updateHUD(); render();
}

function render() {
  checkWeeklyReset();
  checkAntiProcrastination();
  checkSleepViolation();
  const content = document.getElementById("content");
  const tab = state.activeTab;
  if (tab === "Painel") return renderDashboard(content);
  if (tab === "Protocolo Matinal") return renderProtocol(content);
  if (tab === "Estudo") return renderStudy(content);
  if (tab === "Dieta") return renderDiet(content);
  if (tab === "Trabalho") return renderWork(content);
  if (tab === "Treino") return renderTraining(content);
  if (tab === "Leitura/Bíblia") return renderReading(content);
  if (tab === "Dormir") return renderSleep(content);
  if (tab === "Campanha") return renderCampaign(content);
  if (tab === "Relatórios") return renderReports(content);
  if (tab === "Configurações") return renderSettings(content);
}

function renderDashboard(content) {
  const biblePct = ((Object.keys(state.bible.readDays || {}).length / 365) * 100).toFixed(1);
  content.innerHTML = `<div class="grid">
      <div class="card"><h3>MISSÃO DO DIA</h3><p>Aba obrigatória: ${getCurrentTabBySchedule()}</p></div>
      <div class="card"><h3>Integridade</h3><div class="progress"><div style="width:${state.integrity}%"></div></div></div>
      <div class="card"><h3>Bíblia anual</h3><div class="progress"><div style="width:${biblePct}%"></div></div><p>${biblePct}%</p></div>
      <div class="card"><h3>Boss semanal</h3><p>${state.bossWeek.streak}/7 dias limpo</p></div>
    </div>`;
}

function renderProtocol(content) {
  const tasks = ["Arrumar cama", "Skincare", "Água", "Alongamento", "Oração", "Planejamento"];
  const done = state.protocol[todayKey()] || {};
  content.innerHTML = `<div class="card"><h3>PROTOCOLO MATINAL FIXO</h3><div class="checklist">
    ${tasks.map(t => `<label><input type="checkbox" data-task="${t}" ${done[t] ? "checked" : ""}/> ${t}</label>`).join("")}
  </div><button class="btn primary" id="confirmProtocol">CONFIRMAR</button></div>`;
  content.querySelectorAll("input").forEach(i => i.onchange = () => {
    state.protocol[todayKey()] = state.protocol[todayKey()] || {};
    state.protocol[todayKey()][i.dataset.task] = i.checked;
    saveState();
  });
  document.getElementById("confirmProtocol").onclick = () => {
    const all = tasks.every(t => state.protocol[todayKey()]?.[t]);
    gainXP(all ? 80 : 35, "Protocolo matinal");
    if (all) state.streak += 1;
    state.disciplinedDays += all ? 1 : 0;
    saveState(); updateHUD(); render();
  };
}

function renderStudy(content) {
  const active = state.study.active;
  content.innerHTML = `<div class="card"><h3>MODO GUERRA</h3>
    <div class="grid"><button class="btn" data-min="25">25 min</button><button class="btn" data-min="50">50 min</button><button class="btn" data-min="90">90 min</button></div>
    <div class="timer" id="timerDisplay">${active ? formatSecs(active.remaining) : "00:00"}</div>
    <button class="btn danger" id="abortStudy">ABANDONAR</button>
    <p>Blocos hoje: ${state.study.blocks}</p></div>`;
  content.querySelectorAll("button[data-min]").forEach(b => b.onclick = () => startStudy(+b.dataset.min));
  document.getElementById("abortStudy").onclick = () => {
    if (state.study.active) {
      state.study.active = null;
      penalize(8, 30, "Abandono de bloco estudo");
    }
  };
  if (active) runStudyTicker();
}

let studyInterval = null;
function startStudy(min) {
  state.study.active = { endAt: Date.now() + min * 60000, remaining: min * 60 };
  saveState();
  runStudyTicker();
}
function runStudyTicker() {
  clearInterval(studyInterval);
  studyInterval = setInterval(() => {
    if (!state.study.active) return clearInterval(studyInterval);
    state.study.active.remaining = Math.max(0, Math.floor((state.study.active.endAt - Date.now()) / 1000));
    const disp = document.getElementById("timerDisplay");
    if (disp) disp.textContent = formatSecs(state.study.active.remaining);
    if (state.study.active.remaining <= 0) {
      clearInterval(studyInterval);
      state.study.active = null;
      state.study.blocks += 1;
      state.study.todayDone = true;
      gainXP(60, "Bloco estudo concluído");
      playTone("success");
      saveState(); render();
    }
  }, 250);
}

function renderDiet(content) {
  const meals = ["cafe", "almoco", "jantar"];
  const rows = meals.map(m => `<div class="card"><h3>${m.toUpperCase()}</h3>${mealTemplates[m].map((o, idx) =>
    `<button class="btn" data-m="${m}" data-i="${idx}">${o.name} (${o.kcal}kcal)</button>`).join("<br/>")}</div>`).join("");
  const t = state.diet.total;
  const pct = Math.min(100, (t.kcal / state.maxKcal) * 100);
  content.innerHTML = `<div class="grid">${rows}</div>
    <div class="card"><h3>BARRA DIÁRIA</h3>
    <p>Kcal ${t.kcal}/${state.maxKcal} | P ${t.p}/${state.macroTarget.p} | C ${t.c}/${state.macroTarget.c} | G ${t.g}/${state.macroTarget.g}</p>
    <div class="progress"><div style="width:${pct}%"></div></div>
    </div>`;
  content.querySelectorAll("button[data-m]").forEach(b => b.onclick = () => {
    const opt = mealTemplates[b.dataset.m][+b.dataset.i];
    state.diet.meals[b.dataset.m] = opt;
    recalcDietTotals();
    saveState(); render();
  });
}
function recalcDietTotals() {
  state.diet.total = { kcal: 0, p: 0, c: 0, g: 0 };
  Object.values(state.diet.meals).forEach(m => {
    state.diet.total.kcal += m.kcal; state.diet.total.p += m.p; state.diet.total.c += m.c; state.diet.total.g += m.g;
  });
  const d = state.diet.total;
  if (d.kcal > state.maxKcal + 150) penalize(6, 20, "Dieta fora por excesso");
  else if (Math.abs(d.kcal - state.maxKcal) <= 120) gainXP(40, "Dieta alinhada");
}

function renderWork(content) {
  content.innerHTML = `<div class="card"><h3>TRABALHO</h3><p>Janela operacional. Sem marcador de conforto.</p></div>`;
}

function renderTraining(content) {
  const groups = exerciseTemplates[state.trainingMode];
  content.innerHTML = `<div class="card"><h3>TREINO</h3>
    <label>Modo<select id="modeTrain"><option ${state.trainingMode === "Casa" ? "selected" : ""}>Casa</option><option ${state.trainingMode === "Academia" ? "selected" : ""}>Academia</option></select></label>
  </div>
  <div class="grid">${Object.entries(groups).map(([muscle, ex]) => `<div class="card"><h3>${muscle}</h3>${ex.map(e =>
    `<p>${e}<br/><button class="btn" data-ex="${e}" data-muscle="${muscle}">MARCAR SÉRIE</button></p>`).join("")}</div>`).join("")}</div>`;
  document.getElementById("modeTrain").onchange = e => { state.trainingMode = e.target.value; saveState(); render(); };
  content.querySelectorAll("button[data-ex]").forEach(b => b.onclick = () => {
    const prev = state.trainingLog.filter(l => l.exercise === b.dataset.ex).slice(-1)[0];
    const suggestion = prev ? (prev.reps >= 12 ? `+2.5% carga` : `+1 rep`) : "base";
    const row = { date: new Date().toISOString(), muscle: b.dataset.muscle, exercise: b.dataset.ex, sets: 1, reps: prev ? prev.reps + 1 : 10, load: prev ? +(prev.load * 1.025).toFixed(1) : 20, suggestion };
    state.trainingLog.push(row);
    gainXP(25, `Série ${row.exercise}`);
    logAction("training_set", row);
    saveState(); render();
  });
}

function chaptersForDay(day) {
  const total = 1189;
  const start = Math.floor((day - 1) * total / 365) + 1;
  const end = Math.floor(day * total / 365);
  return `${start}-${Math.max(start, end)}`;
}
function renderReading(content) {
  const day = dayOfYear();
  const done = !!state.bible.readDays[todayKey()];
  const pct = ((Object.keys(state.bible.readDays).length / 365) * 100).toFixed(1);
  content.innerHTML = `<div class="card"><h3>PLANO BÍBLIA ANUAL</h3>
    <p>Dia ${day}/365 | Capítulos: ${chaptersForDay(day)}</p>
    <button class="btn primary" id="markBible" ${done ? "disabled" : ""}>LIDO</button>
    <p>Progresso ${pct}%</p></div>
    <div class="card"><h3>LIVROS ADICIONAIS</h3>
      <p>Páginas acumuladas: ${state.booksPages}</p>
      <button class="btn" data-pages="5">+5</button>
      <button class="btn" data-pages="10">+10</button>
      <button class="btn" data-pages="20">+20</button>
    </div>`;
  document.getElementById("markBible").onclick = () => {
    state.bible.readDays[todayKey()] = true;
    gainXP(30, "Leitura bíblica");
    saveState(); render();
  };
  content.querySelectorAll("button[data-pages]").forEach(b => b.onclick = () => {
    state.booksPages += +b.dataset.pages;
    gainXP(8, "Leitura adicional");
    saveState(); render();
  });
}

function renderSleep(content) {
  content.innerHTML = `<div class="card"><h3>MODO DORMIR</h3><p>Horário alvo: ${state.sleepTime}</p>
  <button class="btn primary" id="sleepNow">CONFIRMAR RECOLHER</button></div>`;
  document.getElementById("sleepNow").onclick = () => {
    gainXP(20, "Dormiu no horário");
    state.lastDisciplineDate = todayKey();
    state.streak += 1;
    saveState(); updateHUD();
  };
}

function renderCampaign(content) {
  const c = state.campaign.weeklyGoal;
  const trainingThisWeek = getTrainingThisWeek().length;
  const ok = state.study.blocks >= c.study && trainingThisWeek >= c.treino && state.disciplinedDays >= c.disciplinados;
  if (!ok && endOfIsoWeekReached()) state.campaign.failed = true;
  document.getElementById("campaignLost").classList.toggle("hidden", !state.campaign.failed);
  content.innerHTML = `<div class="card"><h3>CAMPANHA SEMANAL</h3>
    <p>Estudo: ${state.study.blocks}/${c.study}</p>
    <p>Treinos: ${trainingThisWeek}/${c.treino}</p>
    <p>Dias disciplinados: ${state.disciplinedDays}/${c.disciplinados}</p></div>`;
}

function renderReports(content) {
  const actions = JSON.parse(localStorage.getItem(ACTION_LOG_KEY) || "[]");
  const weekActions = actions.filter(a => isCurrentWeek(new Date(a.ts)));
  const monthActions = actions.filter(a => isCurrentMonth(new Date(a.ts)));
  const report = {
    semana: summarize(weekActions),
    mes: summarize(monthActions),
    integridadeMedia: state.integrity,
    horarios: { acordar: state.wakeTime, dormir: state.sleepTime }
  };
  content.innerHTML = `<div class="card"><h3>RELATÓRIOS</h3>
    <button class="btn" id="exportJson">Exportar JSON</button>
    <button class="btn" id="exportTxt">Exportar TXT</button>
    <button class="btn" id="importJson">Importar JSON</button>
    <pre class="small">${JSON.stringify(report, null, 2)}</pre>
    <div class="log">${actions.slice(-20).map(a => `${a.ts} | ${a.type} | ${typeof a.detail === "string" ? a.detail : JSON.stringify(a.detail)}`).join("<br/>")}</div>
  </div>`;
  document.getElementById("exportJson").onclick = () => dl("relatorio_vidaos.json", JSON.stringify({ state, actions, report }, null, 2), "application/json");
  document.getElementById("exportTxt").onclick = () => {
    const txt = `RELATÓRIO MILITAR\nSEMANA:${JSON.stringify(report.semana)}\nMÊS:${JSON.stringify(report.mes)}\nINTEGRIDADE:${state.integrity}`;
    dl("relatorio_vidaos.txt", txt, "text/plain");
  };
  document.getElementById("importJson").onclick = () => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "application/json";
    inp.onchange = async () => {
      const file = inp.files[0];
      const data = JSON.parse(await file.text());
      if (data.state) { state = { ...defaultState, ...data.state }; saveState(); renderTabs(); updateHUD(); render(); }
    };
    inp.click();
  };
}

function renderSettings(content) {
  content.innerHTML = `<div class="card"><h3>CONFIGURAÇÕES</h3>
    <label>Modo<select id="modeSel"><option value="Soldado" ${state.strictMode ? "selected" : ""}>Estrito</option><option value="Ajustavel" ${!state.strictMode ? "selected" : ""}>Ajustável (C)</option></select></label>
    <label>Auto horário<input id="autoSchedule" type="checkbox" ${state.autoSchedule ? "checked" : ""}/></label>
    <label>Notificações<input id="notif" type="checkbox" ${state.notifications ? "checked" : ""}/></label>
    <label>Estilo Notificação<select id="notifStyle"><option ${state.notificationStyle === "suave" ? "selected" : ""}>suave</option><option ${state.notificationStyle === "guerra" ? "selected" : ""}>guerra</option></select></label>
    <label>Sons<input id="sounds" type="checkbox" ${state.sounds ? "checked" : ""}/></label>
    <label>Efeito CRT<input id="crt" type="checkbox" ${state.crt ? "checked" : ""}/></label>
    <label>Acordar<input id="wake" value="${state.wakeTime}"/></label>
    <label>Dormir<input id="sleep" value="${state.sleepTime}"/></label>
    <label>Meta kcal<input id="kcal" type="number" value="${state.maxKcal}"/></label>
    <label>Meta proteína<input id="mp" type="number" value="${state.macroTarget.p}"/></label>
    <label>Meta carbo<input id="mc" type="number" value="${state.macroTarget.c}"/></label>
    <label>Meta gordura<input id="mg" type="number" value="${state.macroTarget.g}"/></label>
    <button class="btn primary" id="saveSettings">SALVAR</button>
  </div>`;
  document.getElementById("saveSettings").onclick = () => {
    state.strictMode = document.getElementById("modeSel").value === "Soldado";
    state.autoSchedule = document.getElementById("autoSchedule").checked;
    state.notifications = document.getElementById("notif").checked;
    state.notificationStyle = document.getElementById("notifStyle").value;
    state.sounds = document.getElementById("sounds").checked;
    state.crt = document.getElementById("crt").checked;
    state.wakeTime = document.getElementById("wake").value;
    state.sleepTime = document.getElementById("sleep").value;
    state.maxKcal = +document.getElementById("kcal").value;
    state.macroTarget = { p: +document.getElementById("mp").value, c: +document.getElementById("mc").value, g: +document.getElementById("mg").value };
    document.body.classList.toggle("crt", state.crt);
    saveState(); updateHUD(); renderTabs(); render();
  };
}

function autoScheduleAndRedirect() {
  if (!state.autoSchedule) return;
  const target = getCurrentTabBySchedule();
  state.activeTab = target;
  saveState(); renderTabs();
}
function getCurrentTabBySchedule() {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const item = scheduleOrder.find(s => mins >= toMins(s.start) && mins <= toMins(s.end));
  return item ? item.tab : "Dormir";
}
function checkSleepViolation() {
  const now = new Date();
  if (toMins(`${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`) > toMins(state.sleepTime) + 45) {
    document.getElementById("alertScreen").classList.remove("hidden");
    if (state.notificationStyle === "guerra") playTone("error");
  }
}
function checkAntiProcrastination() {
  const now = new Date();
  const noMissionDone = !state.study.todayDone && !state.protocol[todayKey()];
  if (toMins(nowTime()) > toMins(state.antiProcrastinationHour) && noMissionDone) {
    alert("ALERTA: ZERO MISSÕES CONCLUÍDAS. REAJA AGORA.");
    penalize(4, 10, "Anti-procrastinação");
  }
}
function scheduleAlerts() {
  if (!state.notifications || !("Notification" in window)) return;
  Notification.requestPermission();
  [state.wakeTime, "12:00", "18:00", state.sleepTime].forEach(t => maybeNotify(t));
}
function maybeNotify(target) {
  const diff = toMins(target) - toMins(nowTime());
  if (diff > 0 && diff < 2) {
    navigator.vibrate?.(state.notificationStyle === "guerra" ? [300, 120, 300] : [100]);
    new Notification("VIDA OS 4.0", { body: `ALERTA TÁTICO: ${target}` });
    playTone(state.notificationStyle === "guerra" ? "error" : "success");
  }
}

function checkWeeklyReset() {
  const wk = isoWeekKey();
  if (state.bossWeek.key !== wk) {
    state.bossWeek = { key: wk, streak: 0, clean: true };
    state.study.blocks = 0;
    state.disciplinedDays = 0;
    state.campaign.failed = false;
    saveState();
  }
}

function summarize(actions) {
  const byType = Object.fromEntries(["penalty", "training_set", "xp_gain"].map(t => [t, actions.filter(a => a.type === t).length]));
  return {
    dias_disciplinados: state.disciplinedDays,
    falhas: byType.penalty,
    treinos: byType.training_set,
    blocos_estudo: state.study.blocks,
    paginas_lidas: state.booksPages,
    biblia_progresso: Object.keys(state.bible.readDays).length,
    macros_medios: state.diet.total
  };
}

function playTone(kind = "success") {
  if (!state.sounds) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain); gain.connect(ctx.destination);
  const map = { success: 780, error: 180, level: 1020, boot: 420 };
  osc.frequency.value = map[kind] || 440;
  osc.type = "square";
  gain.gain.value = 0.07;
  osc.start();
  osc.stop(ctx.currentTime + 0.12);
}

function registerSW() { if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js"); }
function dl(name, data, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name; a.click();
}
function nowTime() { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }
function toMins(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }
function todayKey() { return new Date().toISOString().slice(0, 10); }
function dayOfYear() { const d = new Date(); return Math.ceil((d - new Date(d.getFullYear(), 0, 0)) / 86400000); }
function formatSecs(s) { const mm = String(Math.floor(s / 60)).padStart(2, "0"); const ss = String(s % 60).padStart(2, "0"); return `${mm}:${ss}`; }
function getTrainingThisWeek() { return state.trainingLog.filter(t => isCurrentWeek(new Date(t.date))); }
function isCurrentWeek(d) { return isoWeekKey(d) === isoWeekKey(); }
function isCurrentMonth(d) { const n = new Date(); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); }
function endOfIsoWeekReached() { return new Date().getDay() === 0; }
function isoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo}`;
}
