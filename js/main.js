// ตัวควบคุม: เก็บ state, รับการกด, บันทึกอัตโนมัติ, วาดหน้าจอ
import { html } from './html.js';
import { ROLES, ROLE } from './roles.js';
import * as E from './engine.js';
import * as S from './store.js';
import * as V from './screens.js';

const NAV = [['home', 'หน้าหลัก'], ['new', 'สร้างเกมใหม่'], ['continue', 'ดำเนินเกมต่อ'], ['library', 'คลังบทบาท'], ['history', 'ประวัติการแข่งขัน'], ['options', 'ตั้งค่า'], ['guide', 'คู่มือการใช้งาน']];
const app = document.getElementById('app');
let data = S.load();
const hot = window.claude?.hot?.data || {};
const ui = { route: 'home', drafts: hot.drafts || {}, modal: null, view: 'card', q: '', team: '', menu: false, later: false, hideWin: false, dawnSeen: '', lock: false, historyId: null, game: null, flipped: new Set() };
window.claude?.hot?.snapshot(() => ({ drafts: ui.drafts }));

// ช่องดาวน์โหลดของ claude.ai (ถ้าเปิดนอก claude.ai จะใช้ลิงก์ดาวน์โหลดปกติ)
let downloads = null;
window.claude?.use?.('downloads').then((d) => { downloads = d; }).catch(() => {});

const current = () => data.games.find((g) => g.id === data.current) || null;
const persist = () => S.save(data);

function setGame(g) {
  const i = data.games.findIndex((x) => x.id === g.id);
  if (i < 0) data.games.push(g); else data.games[i] = g;
  data.current = g.id;
  persist();
}
/** แก้ไขที่ไม่เข้า Undo (ตัวเลือกระหว่างทาง, ตั้งค่าเกม) */
function patch(fn) {
  const g = E.clone(current());
  fn(g);
  g.updatedAt = Date.now();
  setGame(g);
}
/** เหตุการณ์จริงของเกม: เข้า Undo และบันทึก log */
function commit(label, fn) {
  setGame(E.act(current(), label, fn));
  ui.later = false;
  ui.hideWin = false;
}

function render() {
  const active = document.activeElement, focusId = active?.id, sel = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const keep = app.dataset.modal === ui.modal?.key && ui.modal ? [...app.querySelectorAll('.modal input:not([type=file]), .modal select, .modal textarea')].map((e) => [e.id, e.value]) : [];
  const rosterTop = app.querySelector('.roster')?.scrollTop || 0;
  document.documentElement.dataset.mode = data.settings.theme;
  ui.game = current();
  if (ui.route === 'player') {
    app.innerHTML = String(V.playerScreen(ui.game));
  } else {
    const screen = { home: V.home, new: V.setup, continue: V.continueList, library: V.library, history: V.history, options: V.settings, guide: V.guide, game: V.game }[ui.route] || V.home;
    app.innerHTML = String(html`<header class="top">
        <button type="button" class="brand" data-act="nav" data-arg="home"><span>Werewolf</span> GM</button>
        <button type="button" class="btn small menubtn" data-act="menu" aria-expanded="${ui.menu}">☰ เมนู</button>
        <nav class="${ui.menu ? 'open' : ''}">${NAV.map(([k, l]) => html`<button type="button" class="navlink ${ui.route === k ? 'on' : ''}" data-act="nav" data-arg="${k}">${l}</button>`)}</nav>
      </header>
      ${S.storageOk ? '' : html`<p class="banner alert">เบราว์เซอร์นี้บันทึกข้อมูลไม่ได้ (โหมดส่วนตัวหรือพื้นที่เต็ม) ปิดหน้าแล้วเกมจะหาย</p>`}
      <main>${screen(data, ui)}</main>${V.modal(data, ui)}`);
  }
  for (const [id, v] of keep) { const e = document.getElementById(id); if (e) e.value = v; }
  app.dataset.modal = ui.modal?.key || '';
  const rosterNow = app.querySelector('.roster');
  if (rosterNow) rosterNow.scrollTop = rosterTop;
  if (focusId) {
    const e = document.getElementById(focusId);
    if (e) { e.focus({ preventScroll: true }); if (sel && sel[0] != null) try { e.setSelectionRange(...sel); } catch { /* บางชนิดช่องไม่รองรับ */ } }
  }
}

const openModal = (m) => { ui.modal = { key: E.uid(), ...m }; };
const ask = (title, body, yes, onYes) => openModal({ type: 'confirm', title, body, yes, onYes });
const info = (title, body) => openModal({ type: 'info', title, body });

function go(route) {
  ui.route = route; ui.menu = false; ui.modal = null; ui.q = ''; ui.team = ''; ui.flipped.clear();
  if (location.hash !== '#' + route) location.hash = route;
  window.scrollTo(0, 0);
}
function onHash() {
  const route = location.hash.slice(1) || 'home';
  if (ui.lock && route !== 'player') { location.hash = 'player'; return; }
  if (route !== ui.route) { ui.route = route; ui.menu = false; ui.modal = null; window.scrollTo(0, 0); }
  render();
}

/* ---------- เกม ---------- */
function freshGame(players = [], extra = {}) {
  const now = Date.now();
  return { id: E.uid(), name: 'เกม ' + V.fmtDate(now), createdAt: now, updatedAt: now, status: 'setup', step: 'players',
    players, roleCounts: {}, assign: {}, undo: [], redo: [], log: [], st: null, ...extra };
}
function newGame(players) {
  const draft = !players && data.games.find((g) => g.status === 'setup' && !g.players.length);
  setGame(draft || freshGame(players));
  go('new');
}
function suggest(n) {
  const on = (id) => !data.settings.disabled.includes(id);
  const counts = { werewolf: n <= 8 ? 1 : n <= 11 ? 2 : n <= 15 ? 3 : Math.floor(n / 4.5) };
  let left = n - counts.werewolf;
  for (const [id, min] of [['seer', 3], ['bodyguard', 7], ['witch', 9], ['hunter', 10]]) if (n >= min && left > 0 && on(id)) { counts[id] = 1; left--; }
  if (left > 0) counts.villager = left;
  return counts;
}
function start(g) {
  const now = Date.now();
  const st = E.startState({ ...g, rules: { firstNightKill: data.settings.firstNightKill } });
  const log = [{ t: now, round: 1, phase: 'night', secret: false, text: `เริ่มเกม ${V.fmtDate(now)} · ผู้เล่น ${g.players.length} คน` },
    ...st.order.map((id) => ({ t: now, round: 1, phase: 'night', secret: true, text: `กำหนดบทบาท: ${st.names[id]} → ${ROLE[st.p[id].roleId].th}` }))];
  data.roster = E.clone(g.players);
  setGame({ ...g, status: 'playing', st, log, undo: [], redo: [], startedAt: now, endedAt: null, result: null, updatedAt: now, timer: { duration: 180000, left: 180000, endsAt: null } });
  ui.later = false; ui.hideWin = false;
  go('game');
}

/* ---------- ส่งออก / นำเข้า ---------- */
async function saveFile(filename, text) {
  if (!window.claude) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return;
  }
  if (downloads) {
    try { await downloads.save({ filename, data: text }); return; }
    catch (e) { if (e?.code === 'declined') return; }
  }
  openModal({ type: 'copy', filename, text });
  render();
}
const csvCell = (v) => { const s = String(v); return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
function exportCsv(g) {
  const rows = [['เวลา', 'รอบ', 'ช่วง', 'เหตุการณ์'], ...g.log.map((l) => [new Date(l.t).toISOString(), l.round, E.PHASES[l.phase], l.text])];
  saveFile(`werewolf-${g.id}.csv`, '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'));
}
function importJson(text) {
  try {
    const r = S.merge(data, JSON.parse(text));
    data = r.data; persist();
    ui.drafts.importText = '';
    info('นำเข้าแล้ว', `เพิ่มหรืออัปเดต ${r.count} เกม`);
  } catch { info('นำเข้าไม่สำเร็จ', 'ข้อความนี้ไม่ใช่ไฟล์สำรองของแอปนี้ ใช้ไฟล์ .json ที่ได้จากปุ่ม Export'); }
  render();
}
function shrinkPhoto(file, done) {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const c = document.createElement('canvas'), side = Math.min(img.width, img.height);
    c.width = c.height = 96;
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 96, 96);
    URL.revokeObjectURL(url);
    done(c.toDataURL('image/jpeg', 0.8));
  };
  img.onerror = () => { URL.revokeObjectURL(url); done(null); };
  img.src = url;
}

/* ---------- การกด ---------- */
const acts = {
  nav: (a) => (a === 'new' && current()?.status !== 'setup' ? newGame() : go(a)),
  menu: () => { ui.menu = !ui.menu; },
  newGame: () => newGame(),
  newSame: () => newGame(E.clone(current().players)),
  demo: () => {
    const players = E.addNames([], Array.from({ length: 8 }, (_, i) => `ผู้เล่นทดลอง ${i + 1}`).join('\n')).players;
    const g = freshGame(players, { name: '[ตัวอย่าง] เกมทดลอง', step: 'assign', roleCounts: suggest(8) });
    g.assign = E.randomAssign(g);
    setGame(g); go('new');
  },
  step: (a) => patch((g) => { g.step = a; window.scrollTo(0, 0); }),
  addPlayers: () => {
    const r = E.addNames(current().players, ui.drafts.bulk || '');
    patch((g) => { g.players = r.players; });
    if (!r.added && !r.dup.length) info('ยังไม่มีชื่อ', 'พิมพ์ชื่อผู้เล่นก่อน ระบบไม่บันทึกชื่อว่าง');
    else if (r.dup.length) info('พบชื่อซ้ำ', `ไม่ได้เพิ่ม: ${r.dup.join(', ')}`);
    ui.drafts.bulk = r.dup.join('\n');
  },
  useRoster: () => patch((g) => {
    const have = new Set(g.players.map((p) => E.normName(p.name)));
    g.players.push(...E.clone(data.roster).filter((p) => !have.has(E.normName(p.name))));
  }),
  editPlayer: (id) => openModal({ type: 'editPlayer', id }),
  pickAvatar: (i) => patch((g) => { const p = g.players.find((x) => x.id === ui.modal.id); p.avatar = +i; delete p.photo; }),
  savePlayer: (id) => {
    const name = document.getElementById('pname').value.trim(), nick = document.getElementById('pnick').value.trim();
    if (!name) { ui.modal.error = 'ชื่อต้องไม่ว่าง'; return; }
    if (current().players.some((p) => p.id !== id && E.normName(p.name) === E.normName(name))) { ui.modal.error = `มีผู้เล่นชื่อ “${name}” แล้ว`; return; }
    patch((g) => Object.assign(g.players.find((p) => p.id === id), { name, nick }));
    ui.modal = null;
  },
  delPlayer: (id) => ask('ลบผู้เล่น', `ลบ ${current().players.find((p) => p.id === id).name} ออกจากเกมนี้`, 'ลบ', () => patch((g) => {
    g.players = g.players.filter((p) => p.id !== id);
    for (const [k, v] of Object.entries(g.assign)) if (v === id) delete g.assign[k];
  })),
  team: (a) => { ui.team = a; },
  roleInfo: (id) => openModal({ type: 'role', id }),
  count: (a) => { const [id, d] = a.split(':'); patch((g) => {
    const n = Math.max(0, Math.min(ROLE[id].max, (g.roleCounts[id] || 0) + +d));
    if (n) g.roleCounts[id] = n; else delete g.roleCounts[id];
    const keys = new Set(E.slotsFor(g.roleCounts).map((s) => s.key));
    for (const k of Object.keys(g.assign)) if (!keys.has(k)) delete g.assign[k];
  }); },
  suggest: () => patch((g) => { g.roleCounts = suggest(g.players.length); g.assign = {}; }),
  clearRoles: () => patch((g) => { g.roleCounts = {}; g.assign = {}; }),
  handoff: async () => {
    const code = await S.packGame(current());
    openModal({ type: 'handoff', code });
    render();
  },
  copyCode: () => {
    const area = document.getElementById('copyText'), m = ui.modal;
    area.select();
    const done = (ok) => { m.status = ok ? 'คัดลอกแล้ว นำไปวางในแชตได้เลย' : 'คัดลอกอัตโนมัติไม่ได้ ให้กดค้างที่รหัส เลือกทั้งหมด แล้วคัดลอกเอง'; render(); if (!ok) document.getElementById('copyText')?.select(); };
    const old = () => { try { return document.execCommand('copy'); } catch { return false; } };
    if (navigator.clipboard) navigator.clipboard.writeText(area.value).then(() => done(true), () => done(old()));
    else done(old());
  },
  receive: () => openModal({ type: 'receive' }),
  receiveOk: async () => {
    const m = ui.modal;
    let game;
    try { game = await S.unpackGame(document.getElementById('receiveText').value); }
    catch { m.error = 'อ่านรหัสไม่ได้ ตรวจว่าคัดลอกมาครบตั้งแต่ WWGM จนถึงตัวสุดท้าย'; return render(); }
    const take = () => {
      game.log.push({ t: Date.now(), round: game.st?.round || 1, phase: game.st?.phase || 'night', secret: false, text: 'รับเกมต่อจากอีกเครื่อง' });
      setGame(game);
      data.current = game.id; persist();
      ui.later = false; ui.hideWin = false; ui.dawnSeen = '';
      go(game.status === 'setup' ? 'new' : game.status === 'ended' ? 'history' : 'game');
    };
    const mine = data.games.find((g) => g.id === game.id);
    if (mine && (mine.updatedAt || 0) > (game.updatedAt || 0)) ask('เครื่องนี้มีฉบับใหม่กว่า', 'รหัสที่วางเป็นสถานะเก่ากว่าเกมที่อยู่ในเครื่องนี้ จะเขียนทับหรือไม่', 'เขียนทับ', take);
    else take();
    render();
  },
  savePreset: () => openModal({ type: 'preset' }),
  presetOk: () => {
    const name = document.getElementById('presetName').value.trim();
    if (!name) return;
    data.presets = [...data.presets.filter((p) => p.name !== name), { name, roleCounts: E.clone(current().roleCounts) }];
    persist(); ui.modal = null;
  },
  loadPreset: (i) => patch((g) => { g.roleCounts = E.clone(data.presets[+i].roleCounts); g.assign = {}; }),
  delPreset: (i) => ask('ลบ Preset', `ลบ “${data.presets[+i].name}”`, 'ลบ', () => { data.presets.splice(+i, 1); persist(); }),
  random: () => patch((g) => { g.assign = E.randomAssign(g); }),
  unassign: () => patch((g) => { g.assign = {}; }),
  start: () => { const g = current(); if (!E.setupProblems(g).length) start(g); },

  // หลังย้อนหรือทำซ้ำ ไม่ให้ popup เด้งบังปุ่ม Undo/Redo (ยังเปิดได้จากแถบแจ้งเตือน)
  undo: () => { setGame(E.undo(current())); ui.later = true; ui.hideWin = true; ui.dawnSeen = V.dawnKey(current()); },
  redo: () => { setGame(E.redo(current())); ui.later = true; ui.hideWin = true; ui.dawnSeen = V.dawnKey(current()); },
  dawnOk: () => { ui.dawnSeen = V.dawnKey(current()); },
  dawnDiscuss: () => { ui.dawnSeen = V.dawnKey(current()); acts.phase('discuss'); },
  playerView: () => { ui.lock = true; go('player'); },
  navNight: (i) => patch((g) => { g.st.night.i = +i; }),
  pick: (a) => { const [kind, id, actor] = a.split(':'); patch((g) => {
    const x = g.st.night.a, toggle = (arr, max) => (arr.includes(id) ? arr.filter((v) => v !== id) : [...arr, id].slice(-max));
    if (kind === 'wolf') x.wolfTargets = toggle(x.wolfTargets, E.wolfQuota(g.st));
    else if (kind === 'lovers') x.lovers = toggle(x.lovers, 2);
    else if (kind === 'heal') x.heal = toggle(x.heal, 1);
    else if (x[kind][actor] === id) delete x[kind][actor];
    else x[kind][actor] = id;
    if (kind === 'wolf') x.heal = x.heal.filter((v) => x.wolfTargets.includes(v));
  }); },
  skip: (k) => patch((g) => markStep(g, k, 'skipped')),
  done: (k) => patch((g) => markStep(g, k, 'done')),
  endNight: () => {
    ui.dawnSeen = '';
    const g = current(), n = g.st.night;
    const open = E.nightSteps(g.st).filter((s) => !n.done[s.key] && !n.skipped[s.key]);
    const run = () => commit(`จบคืนที่ ${g.st.round}`, E.resolveNight);
    if (open.length) ask('ยังดำเนินการไม่ครบ', `เหลือ: ${open.map((s) => s.title).join(', ')} ตัวเลือกที่แตะไว้จะมีผล ส่วนที่ไม่ได้เลือกจะถือว่าไม่ใช้`, 'จบคืนเลย', run);
    else run();
  },
  phase: (p) => {
    commit(`ไปช่วง${E.PHASES[p]}`, (c) => { c.st.phase = p; c.log.push({ round: c.st.round, phase: p, text: `เข้าสู่ช่วง${E.PHASES[p]}`, secret: false }); });
    if (p === 'discuss') patch((g) => { g.timer.left = g.timer.duration; g.timer.endsAt = null; });
  },
  timerStart: () => patch((g) => { const t = g.timer; t.endsAt = Date.now() + (V.timerLeft(t) || t.duration); }),
  timerPause: () => patch((g) => { const t = g.timer; t.left = V.timerLeft(t); t.endsAt = null; }),
  timerAdd: () => patch((g) => { const t = g.timer; if (t.endsAt) t.endsAt = Math.max(Date.now(), t.endsAt) + 60000; else t.left += 60000; }),
  timerReset: () => patch((g) => { g.timer.left = g.timer.duration; g.timer.endsAt = null; }),
  voteMode: (m) => patch((g) => { g.st.vote.mode = m; }),
  tally: (a) => { const [id, d] = a.split(':'); patch((g) => { g.st.vote.tally[id] = Math.max(0, (g.st.vote.tally[id] || 0) + +d); }); },
  revote: (a) => patch((g) => {
    g.log.push({ t: Date.now(), round: g.st.round, phase: 'vote', secret: false, text: a ? 'คะแนนเท่ากัน โหวตใหม่' : 'ล้างคะแนนโหวต' });
    g.st.vote = { ...E.newVote(), mode: g.st.vote.mode, only: a ? a.split(',') : null };
  }),
  lynch: (a) => lynch(a ? [a] : []),
  lynchAsk: (a) => lynch(a.split(',')),
  toNight: () => commit('เข้าสู่กลางคืน', E.toNight),
  view: (v) => { ui.view = v; },
  manage: (id) => openModal({ type: 'manage', id }),
  markDead: (id) => {
    const cause = document.getElementById('cause').value, detail = document.getElementById('detail').value.trim();
    ui.modal = null;
    commit(`${current().st.names[id]} เสียชีวิต`, (c) => E.kill(c, id, cause, detail));
  },
  revive: (id) => { ui.modal = null; commit(`คืนชีพ ${current().st.names[id]}`, (c) => E.revive(c, id)); },
  flag: (a) => { const [f, id] = a.split(':'); ui.modal = null; commit(`แก้สถานะ ${current().st.names[id]}`, (c) => {
    const x = c.st.p[id];
    x[f] = !x[f];
    if (f === 'wolf') x.team = x.wolf ? 'wolf' : ROLE[x.roleId].team;
    c.log.push({ round: c.st.round, phase: c.st.phase, secret: true, text: `GM เปลี่ยนสถานะ ${c.st.names[id]}: ${({ blessed: 'พร', cult: 'ลัทธิ', wolf: 'หมาป่า' })[f]} = ${x[f] ? 'ใช่' : 'ไม่'}` });
  }); },
  ack: (id) => patch((g) => { g.st.notices = g.st.notices.filter((n) => n.id !== id); }),
  openHunter: () => { ui.later = false; },
  later: () => { ui.later = true; },
  shoot: (a) => { const [h, t] = a.split(':'); commit(t ? `นายพรานยิง ${current().st.names[t]}` : 'นายพรานไม่ยิง', (c) => E.hunterShot(c, h, t || null)); },
  openWin: () => { ui.hideWin = false; },
  closeWin: () => { ui.hideWin = true; },
  ignoreWin: () => patch((g) => {
    g.st.winIgnored = E.winKey(g.st.winner); g.st.winner = null;
    g.log.push({ t: Date.now(), round: g.st.round, phase: g.st.phase, secret: true, text: 'GM เลือกเล่นต่อแม้เข้าเงื่อนไขชนะ' });
  }),
  endGame: () => {
    const g = current(), team = document.getElementById('winTeam').value, w = g.st.winner;
    const ids = team === w.team ? w.ids : team === 'village' || team === 'wolf' ? g.st.order.filter((i) => g.st.p[i].team === team) : [];
    setGame(E.finish(g, team, ids));
    window.scrollTo(0, 0);
  },
  open: (id) => { data.current = id; persist(); const g = current(); ui.later = false; ui.hideWin = false; go(g.status === 'setup' ? 'new' : 'game'); },
  resetGame: (id) => ask('เริ่มเกมใหม่ (Reset)', 'ความคืบหน้าและประวัติของเกมนี้จะหายทั้งหมด บทบาทที่แจกไว้ยังอยู่', 'Reset', () => { data.current = id; start(current()); }),
  delGame: (id) => ask('ลบเกม', `ลบ “${data.games.find((g) => g.id === id).name}” ถาวร กู้คืนไม่ได้`, 'ลบ', () => {
    data.games = data.games.filter((g) => g.id !== id);
    if (data.current === id) data.current = null;
    persist();
  }),
  exportGame: (id) => saveFile(`werewolf-${id}.json`, JSON.stringify({ games: [data.games.find((g) => g.id === id)], presets: [] })),
  exportCsv: (id) => exportCsv(data.games.find((g) => g.id === id)),
  exportAll: () => saveFile(`werewolf-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data)),
  importText: () => importJson(ui.drafts.importText || ''),
  wipe: () => ask('ลบข้อมูลทั้งหมด', 'เกม Preset และการตั้งค่าทั้งหมดในเบราว์เซอร์นี้จะหายถาวร', 'ลบทั้งหมด', () => { data = S.blank(); persist(); }),
  toggleRole: (id) => { const d = new Set(data.settings.disabled); if (d.has(id)) d.delete(id); else d.add(id); data.settings.disabled = [...d]; persist(); },
  theme: (t) => { data.settings.theme = t; persist(); },
  copy: () => {
    const area = document.getElementById('copyText');
    area.select();
    navigator.clipboard?.writeText(area.value).then(() => { info('คัดลอกแล้ว', 'วางเก็บในไฟล์หรือโน้ตได้เลย'); render(); }).catch(() => {});
  },
  closeModal: () => { ui.modal = null; },
  confirmYes: () => { const f = ui.modal.onYes; ui.modal = null; f(); },
};

function markStep(g, key, kind) {
  const n = g.st.night, steps = E.nightSteps(g.st);
  delete n.done[key]; delete n.skipped[key];
  n[kind][key] = true;
  const i = steps.findIndex((s) => s.key === key);
  n.i = Math.min(i + 1, steps.length - 1);
}
function lynch(ids) {
  const st = current().st;
  const run = () => commit(ids.length ? `โหวต ${ids.map((i) => st.names[i]).join(', ')} ออก` : 'ไม่มีใครถูกโหวตออก', (c) => E.lynch(c, ids));
  const blessed = ids.filter((i) => st.p[i].blessed);
  if (blessed.length) ask('ผู้ถูกโหวตได้รับพร', `${blessed.map((i) => st.names[i]).join(', ')} ได้รับพรของนักบวช ถ้ากลุ่มของคุณถือว่าพรกันการโหวตได้ ให้กดยกเลิกแล้วเลือก “ไม่มีใครถูกโหวตออก”`, 'โหวตออกตามปกติ', run);
  else run();
}

// พลิกการ์ดโดยไม่วาดหน้าใหม่ เพื่อให้เห็นอนิเมชัน
function flip(el) {
  const key = el.dataset.arg, card = el.closest('.flip'), on = !ui.flipped.has(key);
  if (on) ui.flipped.add(key); else ui.flipped.delete(key);
  card.classList.toggle('on', on);
  card.closest('.cardwrap').classList.toggle('open', on);
  card.querySelector('.front').inert = on;
  card.querySelector('.back').inert = !on;
  card.querySelector(on ? '.back .btn:last-child' : '.front').focus({ preventScroll: true });
  if (on) card.closest('.cardwrap').scrollIntoView({ block: 'nearest' });
}

/* ---------- เหตุการณ์จากผู้ใช้ ---------- */
app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.dataset.act === 'flip') return flip(el);
  acts[el.dataset.act]?.(el.dataset.arg);
  render();
});
app.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.draft) ui.drafts[el.dataset.draft] = el.value;
  else if (el.dataset.input === 'q') { ui.q = el.value; render(); }
  else if (el.dataset.input === 'gameName') patch((g) => { g.name = el.value.trim() || g.name; });
});
app.addEventListener('change', (ev) => {
  const el = ev.target, kind = el.dataset.change, v = el.value;
  if (!kind) return;
  if (kind === 'assign') patch((g) => { g.assign = E.assignSlot(g.assign, el.dataset.arg, v); });
  if (kind === 'ballot') patch((g) => { g.st.vote.ballots[el.dataset.arg] = v; });
  if (kind === 'manualLynch' && v) ask('กำหนดผู้ถูกโหวตออกเอง', `โหวต ${current().st.names[v]} ออก`, 'ยืนยัน', () => lynch([v]));
  if (kind === 'history') ui.historyId = v;
  if (kind === 'firstKill') { data.settings.firstNightKill = el.checked; persist(); }
  if (kind === 'importFile' && el.files[0]) { el.files[0].text().then(importJson); return; }
  if (kind === 'photo' && el.files[0]) {
    const id = ui.modal.id;
    shrinkPhoto(el.files[0], (url) => {
      if (url) patch((g) => { g.players.find((p) => p.id === id).photo = url; });
      else if (ui.modal) ui.modal.error = 'เปิดรูปนี้ไม่ได้ ลองไฟล์ JPG หรือ PNG';
      render();
    });
    return;
  }
  render();
});
app.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.id === 'pname') { acts.savePlayer(ui.modal.id); render(); }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.modal) { ui.modal = null; render(); }
});

// กดค้างเพื่อออกจากจอผู้เล่น
let holdTimer = null;
const endHold = () => { clearTimeout(holdTimer); holdTimer = null; app.querySelector('.hold')?.classList.remove('holding'); };
const beginHold = (ev) => {
  const el = ev.target.closest('[data-hold]');
  if (!el || holdTimer) return;
  el.classList.add('holding');
  holdTimer = setTimeout(() => { endHold(); ui.lock = false; go(current()?.st ? 'game' : 'home'); render(); }, 1000);
};
app.addEventListener('pointerdown', beginHold);
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, endHold);
app.addEventListener('pointerout', (ev) => { if (ev.target.closest('[data-hold]')) endHold(); });
app.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) beginHold(ev); });
app.addEventListener('keyup', endHold);

setInterval(() => {
  const g = current();
  if (!g) return;
  const t = app.querySelector('[data-timer]'), e = app.querySelector('[data-elapsed]');
  if (t && g.timer) { const left = V.timerLeft(g.timer); t.textContent = V.fmtDur(left); t.parentElement.classList.toggle('out', left === 0); }
  if (e && g.startedAt) e.textContent = V.fmtDur((g.endedAt || Date.now()) - g.startedAt);
}, 500);

// อีกแท็บบันทึก (เช่น จอผู้เล่น) ให้โหลดใหม่
window.addEventListener('storage', () => { data = S.load(); render(); });
window.addEventListener('hashchange', onHash);
onHash();
