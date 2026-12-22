// กติกาทั้งหมดเป็นฟังก์ชันล้วน ไม่แตะ DOM — ทดสอบด้วย node --test
import { ROLE } from './roles.js';

export const CAUSES = {
  werewolf: 'ถูกหมาป่ากิน', voted: 'ถูกโหวตออก', poisoned: 'ถูกแม่มดวางยาพิษ',
  hunter: 'ถูกนายพรานยิง', lover: 'ตายตามคู่รัก', ability: 'ตายจากความสามารถพิเศษ', other: 'อื่น ๆ',
};
export const PHASES = { night: 'กลางคืน', day: 'ประกาศตอนเช้า', discuss: 'อภิปราย', vote: 'โหวต', result: 'ประกาศผล' };
export const WINNERS = { village: 'ฝ่ายชาวบ้านชนะ', wolf: 'ฝ่ายหมาป่าชนะ', lovers: 'คู่รักชนะ', lonewolf: 'หมาป่าเดียวดายชนะ', cult: 'ลัทธิชนะ', tanner: 'ช่างฟอกหนังชนะ', draw: 'เสมอ' };

export const clone = (x) => JSON.parse(JSON.stringify(x));
export const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- ผู้เล่นและการแจกบท ---------- */
export const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('th');

export function addNames(players, text) {
  const seen = new Set(players.map((p) => normName(p.name)));
  const added = [], dup = [];
  for (const line of String(text).split(/\r?\n/)) {
    const name = line.trim().replace(/\s+/g, ' ');
    if (!name) continue;
    if (seen.has(normName(name))) { dup.push(name); continue; }
    seen.add(normName(name));
    added.push({ id: uid(), name, nick: '', avatar: (players.length + added.length) % 8 });
  }
  return { players: [...players, ...added], added: added.length, dup };
}

export function slotsFor(roleCounts) {
  const out = [];
  for (const id of Object.keys(ROLE)) {
    const n = roleCounts[id] || 0;
    for (let i = 1; i <= n; i++) out.push({ key: `${id}#${i}`, roleId: id, n: i, of: n });
  }
  return out;
}

export function setupProblems(game) {
  const out = [], slots = slotsFor(game.roleCounts), np = game.players.length;
  if (np < 3) out.push('ต้องมีผู้เล่นอย่างน้อย 3 คน');
  if (slots.length !== np) out.push(`การ์ดบทบาท ${slots.length} ใบ ไม่เท่ากับผู้เล่น ${np} คน`);
  const ids = new Set(game.players.map((p) => p.id));
  const used = slots.map((s) => game.assign[s.key]).filter((x) => ids.has(x));
  if (used.length !== slots.length) out.push(`ยังไม่ได้กำหนดผู้เล่นอีก ${slots.length - used.length} ใบ`);
  if (new Set(used).size !== used.length) out.push('มีผู้เล่นได้รับมากกว่าหนึ่งบทบาท');
  const wolves = slots.filter((s) => ROLE[s.roleId].wolf).length;
  if (!wolves) out.push('ต้องมีหมาป่าอย่างน้อย 1 ใบ');
  else if (wolves * 2 >= slots.length) out.push('หมาป่ามากเกินไป เกมจะจบทันที');
  return out;
}

/** เลือกให้ผู้เล่นในสล็อต: ถ้าคนนั้นมีบทอยู่แล้วจะสลับกัน */
export function assignSlot(assign, key, playerId) {
  const next = { ...assign };
  const prevKey = Object.keys(next).find((k) => next[k] === playerId);
  const prevPlayer = next[key];
  if (!playerId) { delete next[key]; return next; }
  if (prevKey && prevKey !== key) { if (prevPlayer) next[prevKey] = prevPlayer; else delete next[prevKey]; }
  next[key] = playerId;
  return next;
}

export function randomAssign(game, rand = Math.random) {
  const ids = game.players.map((p) => p.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const assign = {};
  slotsFor(game.roleCounts).forEach((s, i) => { if (ids[i]) assign[s.key] = ids[i]; });
  return assign;
}

/* ---------- เริ่มเกม ---------- */
const emptyActions = () => ({ wolfTargets: [], guard: {}, bless: {}, heal: [], poison: {}, seer: {}, cult: {}, lovers: [], dopp: {} });
export const newNight = () => ({ i: 0, done: {}, skipped: {}, a: emptyActions() });

export function startState(game) {
  if (setupProblems(game).length) throw new Error('setup incomplete');
  const p = {};
  for (const s of slotsFor(game.roleCounts)) {
    const role = ROLE[s.roleId];
    p[game.assign[s.key]] = {
      roleId: role.id, startRole: role.id, team: role.team, wolf: role.wolf, alive: true, death: null,
      cult: false, blessed: false, wounded: false, princeUsed: false, used: {}, lastGuard: null, dopp: null,
    };
  }
  return {
    round: 1, phase: 'night', order: game.players.map((x) => x.id),
    names: Object.fromEntries(game.players.map((x) => [x.id, x.name])), p,
    night: newNight(), lovers: null, cubBonus: false, skipKill: false, pending: [], notices: [],
    seerLog: [], protectLog: [], morning: [], vote: newVote(), lastVote: null,
    tanners: [], winner: null, winIgnored: null, rules: { firstNightKill: true, ...game.rules },
  };
}
export const newVote = () => ({ mode: 'tally', tally: {}, ballots: {}, only: null });

/* ---------- บันทึก ---------- */
const nm = (st, id) => st.names[id] || '?';
const note = (ctx, text, secret = true) => ctx.log.push({ round: ctx.st.round, phase: ctx.st.phase, text, secret });
const notice = (st, title, body) => st.notices.push({ id: uid(), title, body });
export const alive = (st) => st.order.filter((id) => st.p[id].alive);
export const living = (st, test) => alive(st).filter((id) => test(st.p[id], id));
export const roleOf = (st, id) => ROLE[st.p[id].roleId];

/* ---------- การตายและเหตุการณ์ต่อเนื่อง ---------- */
export function kill(ctx, id, cause, detail = '') {
  const { st } = ctx, pl = st.p[id];
  if (!pl || !pl.alive) return false;
  const role = ROLE[pl.roleId];
  pl.alive = false;
  pl.wounded = false;
  pl.death = { cause, round: st.round, phase: st.phase, detail };
  note(ctx, `${nm(st, id)} (${role.th}) เสียชีวิต: ${CAUSES[cause]}${detail ? ' – ' + detail : ''}`);

  if (role.onDeath === 'cub' && !pl.cubGranted) {
    pl.cubGranted = true;
    st.cubBonus = true;
    notice(st, 'ลูกหมาป่าเสียชีวิต!', 'ฝ่ายหมาป่าได้รับสิทธิ์เลือกเหยื่อได้ 2 คนในคืนถัดไป');
    note(ctx, 'ฝ่ายหมาป่าได้สิทธิ์เลือกเหยื่อ 2 คนในคืนถัดไป');
  }
  if (role.onDeath === 'diseased' && cause === 'werewolf') {
    st.skipKill = true;
    notice(st, 'หมาป่าติดโรค', 'คืนถัดไปหมาป่าจะกินใครไม่ได้');
  }
  if (role.onDeath === 'hunter') st.pending.push({ type: 'hunter', id });
  if (role.onDeath === 'tanner') {
    st.tanners.push(id);
    notice(st, 'ช่างฟอกหนังบรรลุเป้าหมาย', `${nm(st, id)} ชนะส่วนตัว เกมของฝ่ายอื่นดำเนินต่อ`);
  }

  // Doppelganger รับบทของเป้าหมาย
  for (const d of living(st, (x) => x.roleId === 'doppelganger' && x.dopp === id)) {
    const x = st.p[d];
    Object.assign(x, { roleId: pl.roleId, wolf: pl.wolf, team: pl.team, used: {}, lastGuard: null });
    notice(st, 'ผู้เลียนแบบเปลี่ยนบทบาท', `${nm(st, d)} กลายเป็น${ROLE[pl.roleId].th} แจ้งเจ้าตัวอย่างลับ ๆ`);
    note(ctx, `${nm(st, d)} (ผู้เลียนแบบ) กลายเป็น${ROLE[pl.roleId].th}`);
  }
  // ผู้หยั่งรู้ฝึกหัดรับช่วง
  if (role.night === 'seer' && !living(st, (x) => ROLE[x.roleId].night === 'seer').length) {
    for (const a of living(st, (x) => x.roleId === 'apprentice')) {
      st.p[a].roleId = 'seer';
      notice(st, 'ผู้หยั่งรู้ฝึกหัดรับช่วง', `${nm(st, a)} เป็นผู้หยั่งรู้ตั้งแต่ตอนนี้`);
      note(ctx, `${nm(st, a)} รับช่วงเป็นผู้หยั่งรู้`);
    }
  }
  if (st.lovers && st.lovers.includes(id)) {
    const other = st.lovers.find((x) => x !== id);
    if (st.p[other].alive) {
      notice(st, 'หัวใจสลาย', `${nm(st, other)} เสียชีวิตตามคู่รัก ${nm(st, id)}`);
      kill(ctx, other, 'lover');
    }
  }
  return true;
}

export function revive(ctx, id) {
  const pl = ctx.st.p[id];
  if (!pl || pl.alive) return;
  pl.alive = true;
  pl.death = null;
  if (pl.cubGranted) { pl.cubGranted = false; ctx.st.cubBonus = false; }
  ctx.st.pending = ctx.st.pending.filter((e) => e.id !== id);
  ctx.st.tanners = ctx.st.tanners.filter((x) => x !== id);
  ctx.st.winner = null;
  note(ctx, `คืนชีพ ${nm(ctx.st, id)}`);
}

export function hunterShot(ctx, hunterId, targetId) {
  const { st } = ctx;
  st.pending = st.pending.filter((e) => !(e.type === 'hunter' && e.id === hunterId));
  if (!targetId) return note(ctx, `${nm(st, hunterId)} (นายพราน) ไม่ยิงใคร`);
  const t = st.p[targetId];
  if (!t.alive) return;
  note(ctx, `${nm(st, hunterId)} (นายพราน) ยิง ${nm(st, targetId)}`);
  if (t.blessed) { t.blessed = false; return note(ctx, `${nm(st, targetId)} รอดเพราะพรของนักบวช`); }
  kill(ctx, targetId, 'hunter');
}

/** ผู้เสียชีวิตของคืนล่าสุด (ใช้ช่วงเช้า) รวมคนที่นายพรานยิงและคนที่ GM บันทึกเอง */
export const nightDeaths = (st) => st.order.filter((id) => !st.p[id].alive && st.p[id].death?.round === st.round);

/* ---------- กลางคืน ---------- */
export function wolfQuota(st) {
  if (st.skipKill) return 0;
  if (st.round === 1 && !st.rules.firstNightKill) return 0;
  return st.cubBonus ? 2 : 1;
}

export function nightSteps(st) {
  const who = (night) => living(st, (x) => ROLE[x.roleId].night === night);
  const first = st.round === 1, steps = [];
  const add = (key, title, actors, say, hint = '') => { if (actors.length) steps.push({ key, title, actors, say, hint }); };
  if (first) {
    add('cupid', 'กามเทพ (Cupid)', who('cupid'), 'กามเทพ ลืมตา เลือกคนสองคนให้เป็นคู่รักกัน', 'เลือกแล้วแตะไหล่คู่รักให้ลืมตามองกัน');
    add('dopp', 'ผู้เลียนแบบ (Doppelganger)', who('dopp'), 'ผู้เลียนแบบ ลืมตา เลือกคนที่คุณจะเลียนแบบ');
    add('mason', 'ภราดร (Mason)', who('mason'), 'ภราดร ลืมตา มองหาพวกของคุณ');
    add('minion', 'สมุนหมาป่า (Minion)', who('minion'), 'สมุนหมาป่า ลืมตา หมาป่าชูมือขึ้น', 'หมาป่ายังหลับตาอยู่ แค่ชูมือ');
  }
  add('bless', 'นักบวช (Priest)', living(st, (x) => ROLE[x.roleId].night === 'bless' && !x.used.bless), 'นักบวช ลืมตา คุณต้องการให้พรใครหรือไม่');
  add('guard', 'ผู้คุ้มกัน (Bodyguard)', who('guard'), 'ผู้คุ้มกัน ลืมตา คืนนี้จะคุ้มกันใคร');
  add('wolves', 'ฝูงหมาป่า (Werewolves)', living(st, (x) => x.wolf), 'หมาป่า ลืมตา เลือกเหยื่อของคืนนี้');
  add('witch', 'แม่มด (Witch)', living(st, (x) => ROLE[x.roleId].night === 'witch' && !(x.used.heal && x.used.poison)), 'แม่มด ลืมตา จะใช้ยารักษาหรือยาพิษหรือไม่');
  add('seer', 'ผู้หยั่งรู้ (Seer)', who('seer'), 'ผู้หยั่งรู้ ลืมตา ชี้คนที่ต้องการตรวจสอบ');
  add('cult', 'ผู้นำลัทธิ (Cult Leader)', who('cult'), 'ผู้นำลัทธิ ลืมตา เลือกสาวกคนใหม่');
  return steps;
}

export const looksWolf = (st, id) => st.p[id].wolf || !!roleOf(st, id).looksWolf;

/** ตัวเลือกเป้าหมายที่ถูกกติกาของแต่ละขั้น */
export function legalTargets(st, step, actor) {
  if (step === 'wolves') return living(st, (x) => !x.wolf);
  if (step === 'guard') return living(st, (x, id) => id !== actor && st.p[actor].lastGuard !== id);
  if (step === 'bless' || step === 'dopp') return living(st, (x, id) => id !== actor);
  if (step === 'seer') return living(st, (x, id) => id !== actor);
  if (step === 'cult') return living(st, (x, id) => id !== actor && !x.cult);
  return alive(st);
}

export function resolveNight(ctx) {
  const { st } = ctx, a = st.night.a, steps = nightSteps(st);
  const on = (k) => steps.some((s) => s.key === k) && !st.night.skipped[k];
  const quota = wolfQuota(st);
  const carried = living(st, (x) => x.wounded);
  const hadBonus = st.cubBonus, hadSkip = st.skipKill;
  st.cubBonus = false;
  st.skipKill = false;
  const before = new Set(alive(st));
  const need = (actor, id, step) => id && st.p[actor]?.alive && legalTargets(st, step, actor).includes(id);

  if (on('cupid') && a.lovers.length === 2 && a.lovers[0] !== a.lovers[1]) {
    st.lovers = [...a.lovers];
    const c = steps.find((s) => s.key === 'cupid').actors[0];
    st.p[c].used.cupid = 1;
    note(ctx, `กามเทพจับคู่ ${nm(st, a.lovers[0])} กับ ${nm(st, a.lovers[1])}`);
  }
  if (on('dopp')) for (const [actor, t] of Object.entries(a.dopp)) if (need(actor, t, 'dopp')) {
    st.p[actor].dopp = t; note(ctx, `${nm(st, actor)} (ผู้เลียนแบบ) เลือก ${nm(st, t)}`);
  }
  if (on('bless')) for (const [actor, t] of Object.entries(a.bless)) if (need(actor, t, 'bless') && !st.p[actor].used.bless) {
    st.p[actor].used.bless = 1; st.p[t].blessed = true;
    st.protectLog.push({ round: st.round, by: actor, target: t, kind: 'bless' });
    note(ctx, `นักบวชให้พร ${nm(st, t)}`);
  }
  const guarded = new Set();
  for (const g of living(st, (x) => ROLE[x.roleId].night === 'guard')) {
    const t = on('guard') && need(g, a.guard[g], 'guard') ? a.guard[g] : null;
    st.p[g].lastGuard = t;
    if (t) { guarded.add(t); st.protectLog.push({ round: st.round, by: g, target: t, kind: 'guard' }); note(ctx, `ผู้คุ้มกันปกป้อง ${nm(st, t)}`); }
  }
  const targets = on('wolves') ? [...new Set(a.wolfTargets)].filter((t) => st.p[t]?.alive && !st.p[t].wolf).slice(0, quota) : [];
  for (const t of targets) note(ctx, `หมาป่าเลือกเหยื่อ: ${nm(st, t)}`);
  if (hadBonus && quota === 2) note(ctx, `ใช้สิทธิ์เหยื่อ 2 คน (เลือก ${targets.length} คน)`);
  else if (hadBonus) note(ctx, 'สิทธิ์เหยื่อ 2 คนหมดอายุ (คืนนี้หมาป่ากินไม่ได้)');
  if (hadSkip) note(ctx, 'หมาป่าอดอาหารหนึ่งคืน (โรคระบาด)');

  const healed = new Set(), poisons = [];
  if (on('witch')) for (const w of steps.find((s) => s.key === 'witch').actors) {
    for (const h of a.heal) if (targets.includes(h) && !st.p[w].used.heal) { st.p[w].used.heal = 1; healed.add(h); note(ctx, `แม่มดใช้ยารักษา ${nm(st, h)}`); }
    const t = a.poison[w];
    if (need(w, t, 'poison') && !st.p[w].used.poison) { st.p[w].used.poison = 1; poisons.push(t); note(ctx, `แม่มดวางยาพิษ ${nm(st, t)}`); }
  }
  if (on('seer')) for (const [actor, t] of Object.entries(a.seer)) if (need(actor, t, 'seer')) {
    const wolf = looksWolf(st, t);
    st.seerLog.push({ round: st.round, by: actor, target: t, wolf });
    note(ctx, `ผู้หยั่งรู้ตรวจ ${nm(st, t)}: ${wolf ? 'เป็นหมาป่า' : 'ไม่ใช่หมาป่า'}`);
  }
  if (on('cult')) for (const [actor, t] of Object.entries(a.cult)) if (need(actor, t, 'cult')) {
    st.p[t].cult = true; note(ctx, `ผู้นำลัทธิชวน ${nm(st, t)}`);
  }

  // ประมวลผลการโจมตีตามลำดับ: ผู้คุ้มกัน → พร → ยารักษา → คุณสมบัติของเหยื่อ
  const protectedFrom = (t) => {
    if (guarded.has(t)) { note(ctx, `${nm(st, t)} รอดเพราะผู้คุ้มกัน`); return true; }
    if (st.p[t].blessed) { st.p[t].blessed = false; note(ctx, `${nm(st, t)} รอดเพราะพรของนักบวช`); return true; }
    return false;
  };
  const deaths = [];
  for (const t of targets) {
    if (protectedFrom(t) || healed.has(t)) continue;
    const x = st.p[t], role = ROLE[x.roleId];
    if (role.cursed && !x.wolf) {
      x.wolf = true; x.team = 'wolf';
      notice(st, 'คำสาปทำงาน', `${nm(st, t)} กลายเป็นหมาป่า ปลุกมาร่วมฝูงในคืนถัดไป`);
      note(ctx, `${nm(st, t)} (ผู้ต้องสาป) กลายเป็นหมาป่า`);
    } else if (role.tough && !x.wounded) {
      x.wounded = true; note(ctx, `${nm(st, t)} (คนอึด) บาดเจ็บ จะตายคืนถัดไป`);
    } else deaths.push([t, 'werewolf']);
  }
  for (const t of poisons) if (!protectedFrom(t)) deaths.push([t, 'poisoned']);
  for (const t of carried) deaths.push([t, 'werewolf']);
  for (const [t, cause] of deaths) kill(ctx, t, cause);

  st.morning = [...before].filter((id) => !st.p[id].alive);
  st.night = newNight();
  st.phase = 'day';
  st.lastVote = null;
  note(ctx, st.morning.length ? `เช้านี้มีผู้เสียชีวิต: ${st.morning.map((i) => nm(st, i)).join(', ')}` : 'เช้านี้ไม่มีผู้เสียชีวิต', false);
}

/* ---------- โหวต ---------- */
export const voteWeight = (st, id) => roleOf(st, id).voteWeight || 1;

export function voteTotals(st) {
  const v = st.vote, out = {};
  if (v.mode === 'ballot') {
    for (const [voter, t] of Object.entries(v.ballots)) if (t && st.p[voter]?.alive && st.p[t]?.alive) out[t] = (out[t] || 0) + voteWeight(st, voter);
  } else for (const [t, n] of Object.entries(v.tally)) if (n > 0 && st.p[t]?.alive) out[t] = n;
  return out;
}

export function voteLeaders(st) {
  const rows = Object.entries(voteTotals(st)).sort((a, b) => b[1] - a[1]);
  return { rows, top: rows.length ? rows.filter((x) => x[1] === rows[0][1]).map((x) => x[0]) : [] };
}

/** ids = ผู้ถูกโหวตออก ([] = ไม่มีใครออก) */
export function lynch(ctx, ids) {
  const { st } = ctx, { rows } = voteLeaders(st);
  if (rows.length) note(ctx, `ผลโหวต: ${rows.map(([i, n]) => `${nm(st, i)} ${n}`).join(' · ')}`, false);
  const out = [], spared = [];
  const before = new Set(alive(st));
  for (const id of ids) {
    const x = st.p[id];
    if (!x.alive) continue;
    if (ROLE[x.roleId].surviveLynch && !x.princeUsed) {
      x.princeUsed = true; spared.push(id);
      notice(st, 'เจ้าชายเปิดเผยตัว', `${nm(st, id)} รอดจากการโหวต หมู่บ้านเข้านอนทันที`);
      note(ctx, `${nm(st, id)} เป็นเจ้าชาย จึงรอดจากการโหวต`, false);
    } else { out.push(id); kill(ctx, id, 'voted'); }
  }
  st.lastVote = { rows, out, spared, also: [...before].filter((i) => !st.p[i].alive && !out.includes(i)) };
  if (!ids.length) note(ctx, 'ไม่มีใครถูกโหวตออก', false);
  st.vote = newVote();
  st.phase = 'result';
}

export function toNight(ctx) {
  const { st } = ctx;
  st.round += 1; st.phase = 'night'; st.night = newNight(); st.morning = []; st.vote = newVote();
  note(ctx, `เข้าสู่คืนที่ ${st.round}`, false);
}

/* ---------- เงื่อนไขชนะ ---------- */
export function checkWin(st) {
  if (st.pending.length) return null;
  const a = alive(st);
  const res = (team, ids) => ({ team, ids: [...new Set([...ids, ...st.tanners])] });
  if (!a.length) return res(st.tanners.length ? 'tanner' : 'draw', []);
  const all = st.order, wolves = a.filter((i) => st.p[i].wolf);
  const mixed = st.lovers && (st.p[st.lovers[0]].wolf !== st.p[st.lovers[1]].wolf
    || st.lovers.some((i) => st.p[i].team === 'neutral'));
  if (mixed && a.length === 2 && st.lovers.every((i) => st.p[i].alive)) return res('lovers', st.lovers);
  const lone = a.find((i) => roleOf(st, i).lone);
  if (lone && (a.length === 1 || (a.length === 2 && wolves.length === 1))) return res('lonewolf', [lone]);
  const loyal = (i, team) => st.p[i].team === team && !(mixed && st.lovers.includes(i));
  if (!wolves.length) {
    const leader = a.find((i) => roleOf(st, i).night === 'cult');
    if (leader && a.every((i) => i === leader || st.p[i].cult)) return res('cult', [leader]);
    return res('village', all.filter((i) => loyal(i, 'village')));
  }
  const others = a.filter((i) => !st.p[i].wolf && st.p[i].roleId !== 'minion');
  if (wolves.length >= others.length) return res('wolf', all.filter((i) => loyal(i, 'wolf')));
  const leader = a.find((i) => roleOf(st, i).night === 'cult');
  if (leader && a.every((i) => i === leader || st.p[i].cult)) return res('cult', [leader]);
  return null;
}
export const winKey = (w) => w && `${w.team}:${w.ids.join(',')}`;

/* ---------- ทำรายการ + Undo / Redo ---------- */
const stamp = (entries, now) => entries.map((e) => ({ ...e, t: now }));
export const UNDO_LIMIT = 60;

export function act(game, label, fn, now = Date.now()) {
  const g = clone(game);
  const ctx = { st: g.st, log: [] };
  fn(ctx);
  const w = checkWin(g.st);
  g.st.winner = w && winKey(w) !== g.st.winIgnored ? w : null;
  g.undo = [...g.undo, { label, st: game.st }].slice(-UNDO_LIMIT);
  g.redo = [];
  g.log = [...g.log, ...stamp(ctx.log, now)];
  g.updatedAt = now;
  return g;
}

function shift(game, from, to, verb, now) {
  if (!game[from].length) return game;
  const g = clone(game);
  const item = g[from].pop();
  g[to].push({ label: item.label, st: g.st });
  g.st = item.st;
  if (g.status === 'ended') { g.status = 'playing'; g.endedAt = null; g.result = null; }
  g.log.push({ round: g.st.round, phase: g.st.phase, text: `${verb}: ${item.label}`, secret: true, t: now });
  g.updatedAt = now;
  return g;
}
export const undo = (g, now = Date.now()) => shift(g, 'undo', 'redo', 'ย้อนกลับ (Undo)', now);
export const redo = (g, now = Date.now()) => shift(g, 'redo', 'undo', 'ทำซ้ำ (Redo)', now);

export function finish(game, team, ids, now = Date.now()) {
  const g = clone(game);
  g.status = 'ended'; g.endedAt = now; g.result = { team, ids }; g.st.winner = null;
  g.log.push({ round: g.st.round, phase: g.st.phase, text: `จบเกม: ${WINNERS[team]}`, secret: false, t: now });
  g.updatedAt = now;
  return g;
}

/* ---------- Player View: ส่งออกเฉพาะข้อมูลที่เปิดเผยได้ ---------- */
export function publicView(game) {
  if (!game?.st) return null;
  const st = game.st, names = (ids) => ids.map((i) => st.names[i]);
  const over = game.status === 'ended';
  const lv = st.lastVote && (st.phase === 'result' || st.phase === 'night') ? st.lastVote : null;
  return {
    round: st.round,
    phase: st.phase === 'night' ? 'night' : st.phase,
    timer: game.timer || null,
    alive: names(alive(st)),
    dead: names(st.order.filter((i) => !st.p[i].alive)),
    morning: st.phase === 'day' ? names(nightDeaths(st)) : null,
    vote: lv ? { rows: lv.rows.map(([i, n]) => [st.names[i], n]), out: names(lv.out), spared: names(lv.spared) } : null,
    result: over && game.result ? { title: WINNERS[game.result.team], names: names(game.result.ids) } : null,
  };
}
