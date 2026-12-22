// หน้าจอทั้งหมด: รับ (data, ui) คืน html — ไม่เปลี่ยน state
import { html, raw } from './html.js';
import { ROLES, ROLE, TEAMS, RULESET } from './roles.js';
import * as E from './engine.js';
import { roleArt, avatar, AVATAR_COUNT } from './art.js';

export const fmtDate = (t) => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtDur = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600);
  return `${h ? h + ':' : ''}${String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};
export const timerLeft = (t) => (!t ? 0 : t.endsAt ? Math.max(0, t.endsAt - Date.now()) : t.left);

const btn = (act, label, cls = '', arg = '', disabled = false) =>
  html`<button type="button" class="btn ${cls}" data-act="${act}" data-arg="${arg}" ${disabled ? raw('disabled') : ''}>${label}</button>`;
const chip = (text, cls = '') => html`<span class="chip ${cls}">${text}</span>`;
const teamChip = (team) => chip(TEAMS[team], 't-' + team);
const page = (title, body, actions = '') => html`<header class="pagehead"><h1>${title}</h1><div class="row">${actions}</div></header>${body}`;
const empty = (text, action = '') => html`<div class="empty"><p>${text}</p>${action}</div>`;

/** การ์ดพลิกได้: หน้าเป็นภาพตัวละคร หลังเป็นคำอธิบายสำหรับ GM */
function flipCard(ui, key, r, team, front, extra = '', after = '') {
  const on = ui.flipped.has(key);
  return html`<div class="flip t-${team} ${on ? 'on' : ''}"><div class="flip-inner">
    <button type="button" class="face front" data-act="flip" data-arg="${key}" aria-label="พลิกการ์ด ${r.th} ดูคำอธิบาย" ${on ? raw('inert') : ''}>
      ${roleArt(r.id, team)}${front}<span class="turn" aria-hidden="true">⟲</span></button>
    <div class="face back" ${on ? '' : raw('inert')}>
      <h4>${r.th}<small>${r.en} · ${TEAMS[team]}</small></h4>
      <h5>คนคุมเกมต้องทำ</h5><p class="gm">${r.gm}</p>
      <h5>ความสามารถ</h5><p>${r.desc}</p>
      ${extra}
      <h5>ชนะเมื่อ</h5><p>${r.win}</p>
      ${after}
      <button type="button" class="btn small" data-act="flip" data-arg="${key}">พลิกกลับ</button>
    </div></div></div>`;
}

/* ---------- หน้าหลัก ---------- */
export function home(data) {
  const live = data.games.filter((g) => g.status === 'playing');
  return html`<section class="hero">
    <div class="moon" aria-hidden="true"></div>
    <p class="latin">Werewolf</p>
    <h1>ผู้ช่วยผู้ดำเนินเกม</h1>
    <p>ลงชื่อผู้เล่น แจกบทบาท คุมคืนและวัน แล้วปล่อยให้ระบบจำว่าใครตาย ใครรอด และใครชนะ</p>
    <div class="row">${btn('newGame', 'สร้างเกมใหม่', 'primary big')}
      ${live.length ? btn('nav', 'ดำเนินเกมต่อ', 'big', 'continue') : ''}
      ${btn('demo', 'ลองด้วยเกมตัวอย่าง', 'ghost')}${btn('receive', 'รับเกมต่อจากเครื่องอื่น', 'ghost')}</div>
  </section>
  <div class="artstrip" aria-hidden="true">${['seer', 'witch', 'werewolf', 'hunter', 'cupid'].map((id) => roleArt(id, ROLE[id].team))}</div>
  <p class="muted center">กติกา: ${RULESET.name} · ${ROLES.length} บทบาท · ข้อมูลเกมบันทึกในเบราว์เซอร์นี้เท่านั้น</p>`;
}

/* ---------- เตรียมเกม ---------- */
const steps = (g) => html`<ol class="steps">${[['players', '1 ผู้เล่น'], ['roles', '2 บทบาท'], ['assign', '3 แจกบท']]
  .map(([k, l]) => html`<li class="${g.step === k ? 'on' : ''}">${l}</li>`)}</ol>`;

export function setup(data, ui) {
  const g = ui.game;
  if (!g || g.status !== 'setup') return page('สร้างเกมใหม่', empty('ยังไม่มีเกมที่กำลังเตรียม', btn('newGame', 'เริ่มเตรียมเกม', 'primary')));
  const body = g.step === 'roles' ? rolesStep(data, ui, g) : g.step === 'assign' ? assignStep(g) : playersStep(data, ui, g);
  return page('สร้างเกมใหม่', html`${steps(g)}${body}`);
}

function playersStep(data, ui, g) {
  return html`<div class="panel">
    <label for="gameName">ชื่อเกม</label>
    <input id="gameName" data-input="gameName" value="${g.name}" maxlength="60">
    <label for="bulk">เพิ่มผู้เล่น (พิมพ์หนึ่งชื่อ หรือวางหลายชื่อ บรรทัดละคน)</label>
    <textarea id="bulk" data-draft="bulk" rows="3" placeholder="สมชาย&#10;มะลิ&#10;ต้น">${ui.drafts.bulk || ''}</textarea>
    <div class="row">${btn('addPlayers', 'เพิ่มรายชื่อ', 'primary')}
      ${data.roster.length ? btn('useRoster', `ใช้รายชื่อเกมก่อน (${data.roster.length} คน)`) : ''}
      <strong class="count">ผู้เล่น ${g.players.length} คน</strong></div>
  </div>
  <div class="grid players">${g.players.map((p) => html`<article class="card pcard">
      <div class="who">${avatar(p)}<div><b>${p.name}</b>${p.nick ? html`<small>“${p.nick}”</small>` : ''}</div></div>
      <div class="row">${btn('editPlayer', 'แก้ไข', 'small', p.id)}${btn('delPlayer', 'ลบ', 'small danger', p.id)}</div>
    </article>`)}</div>
  <div class="actionbar">${btn('step', 'ถัดไป: เลือกบทบาท', 'primary big', 'roles', g.players.length < 3)}
    ${g.players.length < 3 ? html`<span class="muted">ต้องมีอย่างน้อย 3 คน</span>` : ''}</div>`;
}

const filterRoles = (data, ui, hideOff) => {
  const q = (ui.q || '').trim().toLowerCase();
  return ROLES.filter((r) => (!ui.team || r.team === ui.team) && (!hideOff || !data.settings.disabled.includes(r.id))
    && (!q || (r.th + ' ' + r.en + ' ' + r.desc).toLowerCase().includes(q)));
};
const filters = (ui) => html`<div class="row filters">
  <input id="q" type="search" data-input="q" value="${ui.q || ''}" placeholder="ค้นหาบทบาท ไทยหรืออังกฤษ" aria-label="ค้นหาบทบาท">
  ${[['', 'ทั้งหมด'], ...Object.entries(TEAMS)].map(([k, l]) => btn('team', l, 'small ' + ((ui.team || '') === k ? 'on' : ''), k))}</div>`;

function rolesStep(data, ui, g) {
  const total = E.slotsFor(g.roleCounts).length, need = g.players.length;
  return html`<div class="panel tally ${total === need ? 'ok' : 'bad'}">
      <strong>การ์ด ${total} / ผู้เล่น ${need}</strong>
      <span>${total === need ? 'จำนวนพอดี' : total < need ? `ขาดอีก ${need - total} ใบ` : `เกิน ${total - need} ใบ`}</span>
      <div class="row">${btn('suggest', 'จัดชุดพื้นฐานให้', 'small')}${btn('clearRoles', 'ล้าง', 'small')}${btn('savePreset', 'บันทึกเป็น Preset', 'small', '', !total)}</div>
      ${data.presets.length ? html`<div class="row presets">${data.presets.map((p, i) => html`<span class="preset">${btn('loadPreset', p.name, 'small', i)}${btn('delPreset', '✕', 'small ghost', i)}</span>`)}</div>` : ''}
    </div>
    ${filters(ui)}
    <div class="grid roles">${filterRoles(data, ui, true).map((r) => {
      const n = g.roleCounts[r.id] || 0;
      return html`<article class="card rcard t-${r.team} ${n ? 'picked' : ''}">
        <button type="button" class="artbtn" data-act="roleInfo" data-arg="${r.id}" aria-label="รายละเอียด ${r.th}">${roleArt(r.id, r.team)}</button>
        <b>${r.th}</b><small>${r.en}</small>
        <div class="stepper">${btn('count', '−', '', r.id + ':-1', !n)}<output>${n}</output>${btn('count', '+', '', r.id + ':1', n >= r.max)}</div>
      </article>`;
    })}</div>
    <div class="actionbar">${btn('step', 'ย้อนกลับ', '', 'players')}${btn('step', 'ถัดไป: แจกบท', 'primary big', 'assign', total !== need)}</div>`;
}

function assignStep(g) {
  const slots = E.slotsFor(g.roleCounts);
  const taken = new Set(slots.map((s) => g.assign[s.key]).filter(Boolean));
  const left = g.players.filter((p) => !taken.has(p.id));
  const probs = E.setupProblems(g);
  return html`<div class="panel">
      <strong>กำหนดแล้ว ${taken.size} / ${g.players.length} คน</strong>
      <p class="muted">${left.length ? 'ยังไม่ได้บท: ' + left.map((p) => p.name).join(', ') : 'ทุกคนได้บทแล้ว'}</p>
      <div class="row">${btn('random', 'สุ่มบทบาท', 'primary')}${btn('unassign', 'ล้างการเลือก')}</div>
      <p class="muted">เลือกเองตามการ์ดจริง หรือสุ่มแล้วแก้ก็ได้ สลับบท: เลือกชื่อในรายการ “สลับกับ” ของการ์ด</p>
    </div>
    <div class="grid assign">${slots.map((s) => {
      const r = ROLE[s.roleId], cur = g.assign[s.key] || '';
      return html`<article class="card acard t-${r.team}">
        ${roleArt(r.id, r.team, 'mini')}
        <div><label for="s-${s.key}"><b>${r.th}${s.of > 1 ? ' ใบที่ ' + s.n : ''}</b><small>${r.en}</small></label>
        <select id="s-${s.key}" data-change="assign" data-arg="${s.key}">
          <option value="">— เลือกผู้เล่น —</option>
          ${g.players.filter((p) => p.id === cur || !taken.has(p.id)).map((p) => html`<option value="${p.id}" ${p.id === cur ? raw('selected') : ''}>${p.name}</option>`)}
          ${cur && taken.size > 1 ? html`<optgroup label="สลับกับ">${g.players.filter((p) => p.id !== cur && taken.has(p.id)).map((p) => html`<option value="${p.id}">${p.name}</option>`)}</optgroup>` : ''}
        </select></div></article>`;
    })}</div>
    ${probs.length ? html`<ul class="warn">${probs.map((p) => html`<li>${p}</li>`)}</ul>` : ''}
    <div class="actionbar">${btn('step', 'ย้อนกลับ', '', 'roles')}${btn('start', 'เริ่มเกม (Start Game)', 'primary big', '', probs.length > 0)}</div>`;
}

/* ---------- แดชบอร์ด ---------- */
export function game(data, ui) {
  const g = ui.game;
  if (!g || !g.st) return page('ดำเนินเกม', empty('ยังไม่ได้เลือกเกม', btn('nav', 'ดูรายการเกม', 'primary', 'continue')));
  const st = g.st, a = E.alive(st), over = g.status === 'ended';
  const stat = (l, v, cls = '') => html`<li class="${cls}"><span>${l}</span><b>${v}</b></li>`;
  const wolves = a.filter((i) => st.p[i].wolf).length;
  const villagers = a.filter((i) => !st.p[i].wolf && st.p[i].team === 'village').length;
  const others = a.length - wolves - villagers;
  const pending = st.pending.length + (st.cubBonus ? 1 : 0);
  const share = (team, n) => (n ? html`<i class="t-${team}" style="flex:${n}"></i>` : '');
  return html`<header class="gamehead ${st.phase === 'night' ? 'is-night' : 'is-day'}">
      <div class="gametitle"><span class="phaseicon" aria-hidden="true">${st.phase === 'night' ? '☾' : '☀'}</span>
        <div><h1>${st.phase === 'night' ? 'คืนที่' : 'วันที่'} ${st.round}</h1><p>${g.name}</p></div></div>
      <div class="row">${btn('undo', '↶ Undo', 'small', '', !g.undo.length)}${btn('redo', '↷ Redo', 'small', '', !g.redo.length)}${btn('playerView', 'จอผู้เล่น', 'small')}${btn('handoff', 'ส่งต่อเกม', 'small')}</div>
      ${over ? '' : html`<ol class="flow" aria-label="ลำดับของรอบ">${Object.entries(E.PHASES).map(([k, l]) => html`<li class="${k === st.phase ? 'on' : ''}" ${k === st.phase ? raw('aria-current="step"') : ''}>${l}</li>`)}</ol>`}
    </header>
    <div class="summary">
      <ul class="statbar" aria-label="สรุปเกม">
        ${stat('ผู้เล่น', st.order.length)}${stat('รอด', a.length)}${stat('ตาย', st.order.length - a.length)}
        ${stat('หมาป่า', wolves, 't-wolf')}${stat('ชาวบ้าน', villagers, 't-village')}${stat('อื่น ๆ', others, 't-neutral')}
        ${stat('รอดำเนินการ', pending, pending ? 'alert' : '')}
        <li><span>เวลา</span><b data-elapsed>${fmtDur((g.endedAt || Date.now()) - g.startedAt)}</b></li>
      </ul>
      <div class="balance" role="img" aria-label="ผู้รอดชีวิต: ชาวบ้าน ${villagers} หมาป่า ${wolves} อื่น ๆ ${others}">${share('village', villagers)}${share('neutral', others)}${share('wolf', wolves)}</div>
    </div>
    <div class="board">
      <div class="board-main">
        ${st.cubBonus ? html`<p class="banner t-wolf">ลูกหมาป่าตายแล้ว: คืนถัดไปที่หมาป่าล่า เลือกเหยื่อได้ 2 คน</p>` : ''}
        ${st.skipKill ? html`<p class="banner">หมาป่าติดโรค: คืนถัดไปไม่มีการกินเหยื่อ</p>` : ''}
        ${st.pending.map((e) => html`<p class="banner alert">รอนายพราน ${st.names[e.id]} เลือกยิง ${btn('openHunter', 'เลือกตอนนี้', 'small')}</p>`)}
        ${st.winner && !over ? html`<p class="banner alert">เข้าเงื่อนไข: ${E.WINNERS[st.winner.team]} ${btn('openWin', 'ดูผล', 'small')}</p>` : ''}
        ${over ? resultBlock(g) : phasePanel(g, ui)}
      </div>
      ${roster(g, ui)}
    </div>`;
}

function resultBlock(g) {
  const st = g.st, list = (ids) => (ids.length ? ids.map((i) => st.names[i]).join(', ') : '—');
  const key = g.log.filter((l) => /เสียชีวิต:|กลายเป็น|จับคู่|รับช่วง|โหวต/.test(l.text)).slice(-12);
  return html`<section class="panel result">
    <h2>${E.WINNERS[g.result.team]}</h2>
    <dl>
      <dt>ผู้ชนะ</dt><dd>${list(g.result.ids)}</dd>
      <dt>ผู้รอดชีวิต</dt><dd>${list(E.alive(st))}</dd>
      <dt>ผู้เสียชีวิต</dt><dd>${list(st.order.filter((i) => !st.p[i].alive))}</dd>
      <dt>จำนวนรอบ</dt><dd>${st.round}</dd>
      <dt>ระยะเวลา</dt><dd>${fmtDur(g.endedAt - g.startedAt)}</dd>
    </dl>
    <h3>บทบาทของผู้เล่นทั้งหมด</h3>
    <ul class="cols">${st.order.map((i) => html`<li>${st.names[i]}: ${E.roleOf(st, i).th}${st.p[i].startRole !== st.p[i].roleId ? ` (เดิม ${ROLE[st.p[i].startRole].th})` : ''}</li>`)}</ul>
    <h3>เหตุการณ์สำคัญ</h3>
    <ol>${key.map((l) => html`<li>รอบ ${l.round}: ${l.text}</li>`)}</ol>
    <div class="row">${btn('newSame', 'เกมใหม่ ผู้เล่นเดิม', 'primary')}${btn('nav', 'ดูประวัติทั้งหมด', '', 'history')}</div>
  </section>`;
}

const target = (st, id, on, act, arg) => html`<button type="button" class="target t-${st.p[id].team} ${on ? 'on' : ''}" aria-pressed="${on}" data-act="${act}" data-arg="${arg}">
  <span>${st.names[id]}</span><small>${E.roleOf(st, id).th}</small></button>`;

function nightPanel(g) {
  const st = g.st, steps = E.nightSteps(st), n = st.night, a = n.a;
  const i = Math.min(n.i, Math.max(0, steps.length - 1)), s = steps[i];
  const open = steps.filter((x) => !n.done[x.key] && !n.skipped[x.key]);
  let body = '';
  if (s) {
    const actor = s.actors[0];
    const pick = (selected, kind, ids = E.legalTargets(st, s.key, actor)) =>
      html`<div class="targets">${ids.map((id) => target(st, id, selected.includes(id), 'pick', `${kind}:${id}:${actor}`))}</div>`;
    const who = html`<p class="actors">${s.actors.map((id) => chip(`${st.names[id]} · ${E.roleOf(st, id).th}`, 't-' + st.p[id].team))}</p>`;
    let inner;
    if (s.key === 'wolves') {
      const q = E.wolfQuota(st);
      inner = q ? html`<p>เลือกเหยื่อ <b>${a.wolfTargets.length}/${q}</b> คน</p>${pick(a.wolfTargets, 'wolf')}`
        : html`<p class="banner">${st.skipKill ? 'คืนนี้หมาป่าอดอาหาร (ติดโรค)' : 'คืนแรกหมาป่าไม่กินเหยื่อ (ตั้งค่า)'}</p>`;
    } else if (s.key === 'witch') {
      const x = st.p[actor];
      inner = html`<p>ยารักษาเหลือ <b>${x.used.heal ? 0 : 1}</b> · ยาพิษเหลือ <b>${x.used.poison ? 0 : 1}</b></p>
        <h4>ยารักษา</h4>${x.used.heal ? html`<p class="muted">ใช้ไปแล้ว</p>` : a.wolfTargets.length
          ? html`<p class="muted">เหยื่อของหมาป่าคืนนี้ แตะเพื่อรักษา (แตะซ้ำเพื่อยกเลิก)</p>${pick(a.heal, 'heal', a.wolfTargets)}` : html`<p class="muted">ยังไม่มีเหยื่อให้รักษา</p>`}
        <h4>ยาพิษ</h4>${x.used.poison ? html`<p class="muted">ใช้ไปแล้ว</p>` : pick([a.poison[actor]], 'poison', E.alive(st))}`;
    } else if (s.key === 'seer') {
      inner = s.actors.map((seer) => {
        const t = a.seer[seer];
        return html`<div class="targets">${E.legalTargets(st, 'seer', seer).map((id) => target(st, id, t === id, 'pick', `seer:${id}:${seer}`))}</div>
          ${t ? html`<p class="verdict ${E.looksWolf(st, t) ? 't-wolf' : 't-village'}">${st.names[t]}: ${E.looksWolf(st, t) ? '👍 เป็นหมาป่า' : '👎 ไม่ใช่หมาป่า'}</p>` : ''}`;
      });
    } else if (s.key === 'cupid') inner = html`<p>เลือกคู่รัก <b>${a.lovers.length}/2</b></p>${pick(a.lovers, 'lovers')}`;
    else if (s.key === 'mason') inner = html`<p class="muted">ไม่ต้องเลือกใคร ให้ Mason ทุกคนมองกันแล้วกด “เสร็จแล้ว”</p>`;
    else if (s.key === 'minion') inner = html`<p>หมาป่าที่ยังมีชีวิต: <b>${E.living(st, (x) => x.wolf).map((id) => st.names[id]).join(', ')}</b></p>`;
    else inner = s.actors.map((who2) => {
      const sel = a[s.key][who2];
      return html`<div class="targets">${E.legalTargets(st, s.key, who2).map((id) => target(st, id, sel === id, 'pick', `${s.key}:${id}:${who2}`))}</div>`;
    });
    const info = s.key === 'mason' || s.key === 'minion';
    body = html`<div class="call t-${st.p[actor].team}">
      <div class="callhead">${roleArt(st.p[actor].roleId, st.p[actor].team, 'thumb')}<div><h3>${s.title}</h3>${who}
        <blockquote>“${s.say}”</blockquote>${s.hint ? html`<p class="muted">${s.hint}</p>` : ''}</div></div>
      <div class="zone"><h4>${info ? 'สิ่งที่ต้องทำ' : 'เลือกผู้เล่น'}</h4>${inner}</div>
      <p class="muted">จบแล้วประกาศ: “หลับตาได้”</p>
      <div class="callbtns">${btn('navNight', '‹ ก่อนหน้า', '', String(i - 1), i === 0)}${btn('skip', 'ข้าม (Skip)', '', s.key)}
        ${btn('done', 'เสร็จแล้ว (Complete)', 'primary', s.key)}${btn('navNight', 'ถัดไป ›', '', String(i + 1), i >= steps.length - 1)}</div>
    </div>`;
  }
  return html`<section class="panel phase night">
    <header class="pagehead"><h2>ลำดับเรียกกลางคืน</h2>${chip(`เสร็จ ${steps.length - open.length}/${steps.length}`)}</header>
    <p class="muted">ประกาศ: “กลางคืนแล้ว ทุกคนหลับตา”</p>
    <ol class="checklist">${steps.map((x, k) => html`<li>${btn('navNight', html`<span>${n.done[x.key] ? '✓' : n.skipped[x.key] ? '⤼' : k + 1}</span> ${x.title}`,
      'check ' + (k === i ? 'on ' : '') + (n.done[x.key] ? 'done' : n.skipped[x.key] ? 'skipped' : ''), String(k))}</li>`)}</ol>
    ${body}
    <div class="actionbar">${open.length ? html`<span class="warn">ยังไม่ครบ ${open.length} ขั้น: ${open.map((x) => x.title).join(', ')}</span>` : ''}
      ${btn('endNight', 'จบคืน เข้าสู่เช้า', 'primary big')}</div>
  </section>`;
}

export function timerBox(g) {
  const t = g.timer, left = timerLeft(t);
  return html`<div class="timer ${t && left === 0 ? 'out' : ''}"><output data-timer>${fmtDur(left)}</output>
    <div class="row">${t?.endsAt ? btn('timerPause', 'หยุดชั่วคราว', 'primary') : btn('timerStart', 'เริ่ม', 'primary')}
    ${btn('timerAdd', '+1 นาที')}${btn('timerReset', 'รีเซ็ต')}</div></div>`;
}

function votePanel(g, ui) {
  const st = g.st, v = st.vote, totals = E.voteTotals(st), { top } = E.voteLeaders(st);
  const live = E.alive(st), cands = v.only ? v.only.filter((i) => st.p[i].alive) : live;
  const opt = (id, cur) => html`<option value="${id}" ${id === cur ? raw('selected') : ''}>${st.names[id]}</option>`;
  const rows = v.mode === 'ballot'
    ? html`<div class="ballots">${live.map((voter) => html`<label class="ballot"><span>${st.names[voter]}${E.voteWeight(st, voter) > 1 ? ' (นับ 2)' : ''}${st.p[voter].roleId === 'idiot' ? ' (ต้องโหวต)' : ''}</span>
        <select id="b-${voter}" data-change="ballot" data-arg="${voter}"><option value="">งดออกเสียง</option>${cands.map((c) => opt(c, v.ballots[voter]))}</select></label>`)}</div>` : '';
  return html`<section class="panel phase">
    <h2>โหวต${v.only ? ' (รอบใหม่ เฉพาะผู้ที่คะแนนเท่ากัน)' : ''}</h2>
    <p class="muted">ตามกติกา ผู้ถูกเสนอชื่อจะออกเมื่อเกินครึ่งของผู้รอดชีวิต (${Math.floor(live.length / 2) + 1} เสียง) GM เป็นผู้ยืนยันผล</p>
    <div class="row">${btn('voteMode', 'นับคะแนนรวม', 'small ' + (v.mode === 'tally' ? 'on' : ''), 'tally')}${btn('voteMode', 'บันทึกรายคน', 'small ' + (v.mode === 'ballot' ? 'on' : ''), 'ballot')}</div>
    ${rows}
    <div class="votes">${cands.map((id) => html`<div class="vote ${top.includes(id) ? 'top' : ''}"><span>${st.names[id]}</span>
      ${v.mode === 'tally' ? html`<span class="stepper">${btn('tally', '−', '', id + ':-1', !totals[id])}<output>${totals[id] || 0}</output>${btn('tally', '+', '', id + ':1')}</span>` : html`<output>${totals[id] || 0}</output>`}</div>`)}</div>
    ${top.length === 1 ? html`<div class="row">${btn('lynch', `โหวต ${st.names[top[0]]} ออก`, 'primary big', top[0])}</div>`
      : top.length > 1 ? html`<p class="banner alert">คะแนนเท่ากัน: ${top.map((i) => st.names[i]).join(', ')}</p><div class="row">${btn('revote', 'โหวตใหม่เฉพาะคู่ที่เสมอ', 'primary', top.join(','))}${btn('lynchAsk', 'ออกทั้งหมดที่เสมอ', 'danger', top.join(','))}</div>` : ''}
    <div class="row">${btn('lynch', 'ไม่มีใครถูกโหวตออก', '', '')}${btn('revote', 'ล้างคะแนน โหวตใหม่', '', '')}
      <label class="inline">กำหนดเอง <select id="manual" data-change="manualLynch"><option value="">— เลือกผู้ถูกโหวตออก —</option>${live.map((i) => opt(i, ''))}</select></label></div>
  </section>`;
}

function phasePanel(g, ui) {
  const st = g.st, list = (ids) => ids.map((i) => st.names[i]).join(', ');
  if (st.phase === 'night') return nightPanel(g);
  if (st.phase === 'day') return html`<section class="panel phase">
    <h2>เช้าแล้ว ประกาศให้ผู้เล่นฟัง</h2>
    <blockquote>“${E.nightDeaths(st).length ? `เมื่อคืนมีผู้เสียชีวิต: ${list(E.nightDeaths(st))}` : 'เมื่อคืนไม่มีใครเสียชีวิต'}”</blockquote>
    <p class="muted">ประกาศเฉพาะชื่อ สาเหตุการตายอยู่ในการ์ดด้านล่างสำหรับ GM เท่านั้น</p>
    ${btn('phase', 'เริ่มอภิปราย', 'primary big', 'discuss')}</section>`;
  if (st.phase === 'discuss') return html`<section class="panel phase"><h2>อภิปราย</h2>${timerBox(g)}${btn('phase', 'เข้าสู่การโหวต', 'primary big', 'vote')}</section>`;
  if (st.phase === 'vote') return votePanel(g, ui);
  const lv = st.lastVote;
  return html`<section class="panel phase"><h2>ประกาศผล</h2>
    <blockquote>“${lv?.out.length ? `${list(lv.out)} ถูกโหวตออกจากหมู่บ้าน` : lv?.spared.length ? `${list(lv.spared)} คือเจ้าชาย จึงรอดชีวิต` : 'วันนี้ไม่มีใครถูกโหวตออก'}”</blockquote>
    ${lv?.out.map((i) => html`<p>บทบาทของ ${st.names[i]}: <b>${E.roleOf(st, i).th}</b> (กติกามาตรฐานเปิดบทเมื่อถูกโหวตออก)</p>`)}
    ${lv?.also.length ? html`<p>เสียชีวิตตามกัน: ${list(lv.also)}</p>` : ''}
    ${btn('toNight', 'เข้าสู่กลางคืน', 'primary big')}</section>`;
}

function badges(st, id) {
  const x = st.p[id];
  return html`${st.lovers?.includes(id) ? chip('♥ คู่รัก', 'love') : ''}${x.blessed ? chip('ได้รับพร') : ''}${x.wounded ? chip('บาดเจ็บ', 't-wolf') : ''}
    ${x.cult ? chip('ลัทธิ', 't-neutral') : ''}${x.roleId !== x.startRole ? chip('เดิม: ' + ROLE[x.startRole].th) : ''}${x.wolf && !ROLE[x.roleId].wolf ? chip('กลายเป็นหมาป่า', 't-wolf') : ''}
    ${x.princeUsed ? chip('เปิดเผยเป็นเจ้าชาย') : ''}
    ${st.night.a.guard && Object.values(st.night.a.guard).includes(id) ? chip('ถูกปกป้องคืนนี้', 't-village') : ''}`;
}
function usesLeft(st, id) {
  const x = st.p[id], r = ROLE[x.roleId];
  if (r.night === 'witch') return `ยารักษา ${x.used.heal ? 0 : 1} · ยาพิษ ${x.used.poison ? 0 : 1}`;
  if (r.night === 'bless') return `เหลือ ${x.used.bless ? 0 : 1} ครั้ง`;
  if (r.surviveLynch) return `เหลือ ${x.princeUsed ? 0 : 1} ครั้ง`;
  return r.uses;
}

function roster(g, ui) {
  const st = g.st, list = ui.view === 'list';
  return html`<section class="roster">
    <header class="pagehead"><h2>ผู้เล่น</h2><div class="row">${btn('view', 'การ์ด', 'small ' + (!list ? 'on' : ''), 'card')}${btn('view', 'รายการ', 'small ' + (list ? 'on' : ''), 'list')}</div></header>
    ${Object.keys(TEAMS).map((team) => {
      const ids = st.order.filter((i) => st.p[i].team === team);
      if (!ids.length) return '';
      return html`<div class="team t-${team}"><h3 class="teamhead t-${team}">${TEAMS[team]} <small>รอด ${ids.filter((i) => st.p[i].alive).length}/${ids.length}</small></h3>
      <div class="${list ? 'plist' : 'grid cards'}">${ids.map((id) => {
        const x = st.p[id], r = ROLE[x.roleId], p = g.players.find((q) => q.id === id);
        const death = x.death ? html`<p class="death">☠ ${E.CAUSES[x.death.cause]}${x.death.detail ? ': ' + x.death.detail : ''}<small>รอบ ${x.death.round} · ${x.death.phase === 'night' ? 'กลางคืน' : 'กลางวัน'}</small></p>` : '';
        const status = x.alive ? chip('ยังมีชีวิต', 'ok') : chip('เสียชีวิต');
        if (list) return html`<div class="lrow t-${team} ${x.alive ? '' : 'dead'}">${avatar(p)}
          <div><b class="name">${st.names[id]}</b><small>${r.th} · ${r.en}</small><div>${badges(st, id)}</div>${death}</div>
          ${status}${btn('manage', 'จัดการ', 'small', id)}</div>`;
        const key = `p:${id}`;
        const front = html`${x.alive ? '' : html`<span class="skull" role="img" aria-label="เสียชีวิต">☠</span>`}
          <span class="corner">${avatar(p)}</span>
          <span class="banner-name"><b class="name">${st.names[id]}</b><small>${r.th}<span class="en"> · ${r.en}</span></small></span>`;
        return html`<article class="cardwrap gcard t-${x.team} ${x.alive ? '' : 'dead'} ${ui.flipped.has(key) ? 'open' : ''}">
          ${flipCard(ui, key, r, x.team, front, html`<h5>สิทธิ์ที่เหลือ</h5><p>${usesLeft(st, id)}</p><h5>เมื่อเสียชีวิต</h5><p>${r.deathNote}</p>`)}
          <div class="tags">${p?.nick ? chip('“' + p.nick + '”') : ''}${badges(st, id)}</div>${death}
          ${btn('manage', 'จัดการ', 'small', id)}
        </article>`;
      })}</div></div>`;
    })}
  </section>`;
}

/* ---------- รายการเกม / ประวัติ ---------- */
export function continueList(data) {
  const games = data.games.filter((g) => g.status !== 'ended').sort((a, b) => b.updatedAt - a.updatedAt);
  return page('ดำเนินเกมต่อ', games.length ? html`<div class="stack">${games.map((g) => html`<article class="panel gamerow">
    <div><b>${g.name}</b><small>${g.status === 'setup' ? 'กำลังเตรียม' : `รอบ ${g.st.round} · ${E.PHASES[g.st.phase]}`} · ${g.players.length} คน · แก้ล่าสุด ${fmtDate(g.updatedAt)}</small></div>
    <div class="row">${btn('open', 'เปิด', 'primary', g.id)}${g.status === 'playing' ? btn('resetGame', 'เริ่มใหม่ (Reset)', '', g.id) : ''}${btn('delGame', 'ลบ', 'danger', g.id)}</div></article>`)}</div>`
    : empty('ไม่มีเกมค้างอยู่', btn('newGame', 'สร้างเกมใหม่', 'primary')), btn('receive', 'รับเกมต่อจากเครื่องอื่น'));
}

export function history(data, ui) {
  const games = data.games.filter((g) => g.st).sort((a, b) => b.startedAt - a.startedAt);
  const sel = games.find((g) => g.id === ui.historyId) || games[0];
  if (!sel) return page('ประวัติการแข่งขัน', empty('ยังไม่มีเกมที่เล่น', btn('newGame', 'สร้างเกมใหม่', 'primary')));
  return page('ประวัติการแข่งขัน', html`
    <label for="hsel">เลือกเกม</label>
    <select id="hsel" data-change="history">${games.map((g) => html`<option value="${g.id}" ${g.id === sel.id ? raw('selected') : ''}>${g.name} — ${fmtDate(g.startedAt)}</option>`)}</select>
    <p><b>${sel.status === 'ended' ? E.WINNERS[sel.result.team] : 'ยังเล่นไม่จบ'}</b> · เริ่ม ${fmtDate(sel.startedAt)} · ${sel.players.length} ผู้เล่น</p>
    <div class="row">${btn('exportCsv', 'Export CSV', '', sel.id)}${btn('exportGame', 'Export JSON', '', sel.id)}${btn('open', 'เปิดเกมนี้', '', sel.id)}${btn('delGame', 'ลบ', 'danger', sel.id)}</div>
    <ol class="timeline">${sel.log.map((l) => html`<li><time>${new Date(l.t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</time>
      <span class="muted">รอบ ${l.round} · ${E.PHASES[l.phase]}</span><p>${l.text}</p></li>`)}</ol>`);
}

/* ---------- คลังบทบาท / ตั้งค่า / คู่มือ ---------- */
export function library(data, ui) {
  return page('คลังบทบาท', html`<p class="muted">ชุดกติกา: ${RULESET.name} · แตะการ์ดเพื่อพลิกอ่านคำอธิบาย</p>${filters(ui)}
    <div class="grid cards">${filterRoles(data, ui, false).map((r) => {
      const off = data.settings.disabled.includes(r.id), key = 'lib:' + r.id;
      return html`<article class="cardwrap ${off ? 'off' : ''} ${ui.flipped.has(key) ? 'open' : ''}">
        ${flipCard(ui, key, r, r.team, html`<span class="banner-name"><b>${r.th}</b><small>${r.en}</small></span>`, '',
          html`<button type="button" class="btn small ghost" data-act="roleInfo" data-arg="${r.id}">รายละเอียดทั้งหมด</button>`)}
        ${btn('toggleRole', off ? 'ปิดอยู่ · แตะเพื่อเปิด' : 'เปิดใช้งาน', 'small ' + (off ? '' : 'on'), r.id)}</article>`;
    })}</div>`);
}

export function settings(data) {
  const s = data.settings;
  return page('ตั้งค่า', html`<div class="panel">
      <h2>การแสดงผล</h2><div class="row">${btn('theme', 'Dark Mode', s.theme === 'dark' ? 'on' : '', 'dark')}${btn('theme', 'Light Mode', s.theme === 'light' ? 'on' : '', 'light')}</div>
      <h2>กติกา</h2><label class="inline"><input type="checkbox" id="fnk" data-change="firstKill" ${s.firstNightKill ? raw('checked') : ''}> หมาป่ากินเหยื่อตั้งแต่คืนแรก (มีผลกับเกมที่เริ่มใหม่)</label>
    </div>
    <div class="panel"><h2>สำรองและกู้คืน</h2>
      <p class="muted">ข้อมูลอยู่ในเบราว์เซอร์นี้เครื่องนี้เท่านั้น ยังไม่มี Cloud Sync (ย้ายเกมไปอีกเครื่องได้ด้วยปุ่ม “ส่งต่อเกม” ในหน้าคุมเกม) ถ้าล้างข้อมูลเบราว์เซอร์ เกมจะหาย ควรสำรองเป็นระยะ</p>
      <div class="row">${btn('exportAll', 'Export ข้อมูลทั้งหมด (JSON)', 'primary')}</div>
      <label for="importFile">นำเข้าจากไฟล์</label><input type="file" id="importFile" accept=".json,application/json" data-change="importFile">
      <label for="importText">หรือวางข้อความ JSON</label><textarea id="importText" data-draft="importText" rows="3"></textarea>
      <div class="row">${btn('importText', 'นำเข้าข้อความ')}${btn('wipe', 'ลบข้อมูลทั้งหมด', 'danger')}</div>
    </div>`);
}

export function guide() {
  const sec = (h, items) => html`<div class="panel"><h2>${h}</h2><ol>${items.map((t) => html`<li>${t}</li>`)}</ol></div>`;
  return page('คู่มือการใช้งาน', html`
    ${sec('เตรียมเกม', ['กด “สร้างเกมใหม่” แล้ววางรายชื่อ บรรทัดละคน', 'เลือกจำนวนการ์ดแต่ละบทให้เท่าจำนวนผู้เล่น หรือกด “จัดชุดพื้นฐานให้”', 'แจกการ์ดจริงแล้วเลือกชื่อให้ตรง หรือกดสุ่ม แล้วกด Start Game'])}
    ${sec('กลางคืน', ['อ่านข้อความในกรอบให้ผู้เล่นฟังตามลำดับ', 'แตะชื่อเป้าหมาย แล้วกด “เสร็จแล้ว” หรือ “ข้าม”', 'กด “จบคืน” ระบบจะคิดผลการป้องกัน ยา และการตายต่อเนื่องให้'])}
    ${sec('กลางวัน', ['ประกาศชื่อผู้ตาย จับเวลาอภิปราย แล้วเข้าโหวต', 'นับคะแนนรวมหรือบันทึกรายคน ถ้าเสมอเลือกโหวตใหม่หรือให้ออกทั้งหมด', 'ถ้าบันทึกผิด กด Undo ได้ รวมเหตุการณ์ที่เกิดต่อเนื่อง'])}
    ${sec('จอผู้เล่น', ['กด “จอผู้เล่น” ก่อนหันหน้าจอหรือต่อโปรเจกเตอร์ หน้าจอจะไม่มีบทบาทหรือสาเหตุการตาย', 'กลับมาหน้า GM โดยกดปุ่มด้านล่างค้างไว้ 1 วินาที'])}
    ${sec('เล่นต่อบนอีกเครื่อง', ['ในหน้าคุมเกม กด “ส่งต่อเกม” แล้วคัดลอกรหัสส่งให้คนคุมเกมอีกเครื่อง', 'เครื่องรับเปิดเว็บเดียวกัน กด “รับเกมต่อจากเครื่องอื่น” ในหน้าหลัก แล้ววางรหัส', 'สองเครื่องไม่ซิงก์กัน หลังส่งต่อแล้วให้คุมต่อเครื่องเดียว'])}`);
}

/* ---------- จอผู้เล่น ---------- */
export function playerScreen(g) {
  const v = E.publicView(g);
  const names = (list, cls = '') => html`<ul class="pubnames ${cls}">${list.map((n) => html`<li>${n}</li>`)}</ul>`;
  return html`<main class="public">
    ${!v ? html`<h1>รอเริ่มเกม</h1>` : html`
      <h1>${v.result ? v.result.title : `${v.phase === 'night' ? 'คืนที่' : 'วันที่'} ${v.round}`}</h1>
      ${v.result ? html`<p>ผู้ชนะ</p>${names(v.result.names)}` : html`<p class="phasename">${E.PHASES[v.phase]}</p>
        ${v.phase === 'night' ? html`<p class="big">ทุกคนหลับตา</p>` : ''}
        ${v.phase === 'discuss' && v.timer ? html`<output class="pubtimer" data-timer>${fmtDur(timerLeft(v.timer))}</output>` : ''}
        ${v.morning ? html`<p class="big">${v.morning.length ? 'ผู้เสียชีวิตเมื่อคืน: ' + v.morning.join(', ') : 'เมื่อคืนไม่มีใครเสียชีวิต'}</p>` : ''}
        ${v.vote && v.phase === 'result' ? html`<h2>ผลโหวต</h2><ul class="pubnames">${v.vote.rows.map(([n, c]) => html`<li>${n} · ${c}</li>`)}</ul><p class="big">${v.vote.out.length ? v.vote.out.join(', ') + ' ถูกโหวตออก' : 'ไม่มีใครถูกโหวตออก'}</p>` : ''}`}
      <h2>ยังมีชีวิต ${v.alive.length}</h2>${names(v.alive)}
      ${v.dead.length ? html`<h2>เสียชีวิต ${v.dead.length}</h2>${names(v.dead, 'gone')}` : ''}`}
    <button type="button" class="btn ghost hold" data-hold="exitPublic">กดค้างเพื่อกลับหน้า GM</button>
  </main>`;
}

/* ---------- Popup ---------- */
/** ใช้จำว่า popup เช้านี้ถูกปิดแล้ว ถ้ารายชื่อคนตายเปลี่ยนจะแจ้งใหม่ */
export const dawnKey = (g) => `${g.id}:${g.st.round}:${E.nightDeaths(g.st).join()}`;

function dawnPopup(g, box) {
  const st = g.st, dead = E.nightDeaths(st);
  const more = st.notices.length || st.pending.length || st.winner;
  const person = (id) => g.players.find((p) => p.id === id);
  return box(`☀ เช้าแล้ว · ผลของคืนที่ ${st.round}`, html`
    ${dead.length ? html`<p class="bigtext">เมื่อคืนมีผู้เสียชีวิต <b>${dead.length}</b> คน</p>
      <ul class="fallen">${dead.map((id) => html`<li>${avatar(person(id))}<b>${st.names[id]}</b><span aria-hidden="true">☠</span></li>`)}</ul>
      <details class="gmonly"><summary>ดูบทบาทและสาเหตุ (เฉพาะคนคุมเกม)</summary>
        <ul>${dead.map((id) => html`<li><b>${st.names[id]}</b>: ${E.roleOf(st, id).th} · ${E.CAUSES[st.p[id].death.cause]}</li>`)}</ul></details>`
      : html`<p class="bigtext">🌿 เมื่อคืนไม่มีใครเสียชีวิต</p>`}
    <div class="row end">${more ? btn('dawnOk', 'รับทราบ', 'primary big') : html`${btn('dawnOk', 'ปิด')}${btn('dawnDiscuss', 'เริ่มอภิปราย', 'primary big')}`}</div>`, 'event dawn');
}

export function modal(data, ui) {
  const g = ui.game, st = g?.st, m = ui.modal;
  const box = (title, body, cls = '') => html`<div class="scrim"><div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2>${body}</div></div>`;
  if (m?.type === 'confirm') return box(m.title, html`<p>${m.body}</p><div class="row end">${btn('closeModal', 'ยกเลิก')}${btn('confirmYes', m.yes || 'ยืนยัน', 'danger')}</div>`);
  if (m?.type === 'info') return box(m.title, html`<p>${m.body}</p><div class="row end">${btn('closeModal', 'ปิด', 'primary')}</div>`);
  if (m?.type === 'copy') return box('คัดลอกข้อมูลไปเก็บ', html`<p>หน้านี้ดาวน์โหลดไฟล์ให้ไม่ได้ คัดลอกข้อความแล้ววางเก็บเป็นไฟล์ ${m.filename}</p><textarea id="copyText" rows="8" readonly>${m.text}</textarea><div class="row end">${btn('closeModal', 'ปิด')}${btn('copy', 'คัดลอก', 'primary')}</div>`);
  if (m?.type === 'handoff') return box('ส่งต่อเกมไปเครื่องอื่น', html`
    <ol><li>กด “คัดลอกรหัส” แล้วส่งให้เครื่องรับทาง LINE หรือแชตส่วนตัว</li><li>เครื่องรับเปิดเว็บเดียวกัน กด “รับเกมต่อจากเครื่องอื่น” แล้ววางรหัส</li></ol>
    <p class="warn">รหัสนี้มีบทบาทลับของทุกคน ส่งให้คนคุมเกมคนต่อไปเท่านั้น</p>
    <textarea id="copyText" rows="4" readonly aria-label="รหัสเกม">${m.code}</textarea>
    <p class="muted">รูปถ่ายผู้เล่นและประวัติ Undo ไม่ถูกส่งไป เกมในเครื่องนี้ยังอยู่ แต่สองเครื่องไม่ซิงก์กัน ให้คุมต่อเครื่องเดียว</p>
    ${m.status ? html`<p class="banner" role="status">${m.status}</p>` : ''}
    <div class="row end">${btn('closeModal', 'ปิด')}${btn('copyCode', 'คัดลอกรหัส', 'primary')}</div>`);
  if (m?.type === 'receive') return box('รับเกมต่อจากเครื่องอื่น', html`
    <label for="receiveText">วางรหัสเกมที่ได้รับ (ขึ้นต้นด้วย WWGM)</label><textarea id="receiveText" rows="5"></textarea>
    ${m.error ? html`<p class="warn" role="alert">${m.error}</p>` : ''}
    <div class="row end">${btn('closeModal', 'ยกเลิก')}${btn('receiveOk', 'เปิดเกมนี้', 'primary')}</div>`);
  if (m?.type === 'role') {
    const r = ROLE[m.id];
    const rows = [['Role ID', r.id], ['ฝ่าย', TEAMS[r.team]], ['ความสามารถ', r.ability], ['ช่วงเวลา', r.timing], ['จำนวนครั้ง', r.uses],
      ['ลำดับกลางคืน', r.order ?? '—'], ['เมื่อเสียชีวิต', r.deathNote], ['เงื่อนไขชนะ', r.win], ['เลือกได้สูงสุด', r.max >= 99 ? 'ไม่จำกัด' : r.max + ' ใบ'], ['ชุดกติกา', RULESET.name]];
    return box(`${r.th} · ${r.en}`, html`<div class="rolehead">${roleArt(r.id, r.team)}<div><p>${r.desc}</p><h3>คนคุมเกมต้องทำ</h3><p>${r.gm}</p></div></div>
      <dl>${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>${r.note ? html`<p class="muted">${r.note}</p>` : ''}<div class="row end">${btn('closeModal', 'ปิด', 'primary')}</div>`);
  }
  if (m?.type === 'editPlayer') {
    const p = g.players.find((x) => x.id === m.id);
    return box('แก้ไขผู้เล่น', html`<label for="pname">ชื่อ</label><input id="pname" value="${p.name}" maxlength="40">
      <label for="pnick">ชื่อเล่น</label><input id="pnick" value="${p.nick}" maxlength="30">
      <p>อวาตาร์</p><div class="row">${Array.from({ length: AVATAR_COUNT }, (_, i) => html`<button type="button" class="avpick ${!p.photo && p.avatar === i ? 'on' : ''}" data-act="pickAvatar" data-arg="${i}" aria-label="อวาตาร์ ${i + 1}">${avatar({ avatar: i })}</button>`)}${p.photo ? avatar(p) : ''}</div>
      <label for="photo">หรือใช้รูปภาพ</label><input type="file" id="photo" accept="image/*" data-change="photo">
      ${m.error ? html`<p class="warn">${m.error}</p>` : ''}
      <div class="row end">${btn('closeModal', 'ปิด')}${btn('savePlayer', 'บันทึก', 'primary', p.id)}</div>`);
  }
  if (m?.type === 'preset') return box('บันทึกชุดบทบาท', html`<label for="presetName">ชื่อ Preset</label><input id="presetName" maxlength="40" value="ชุด ${g.players.length} คน">
    <div class="row end">${btn('closeModal', 'ยกเลิก')}${btn('presetOk', 'บันทึก', 'primary')}</div>`);
  if (!st || ui.route !== 'game') return '';
  if (m?.type === 'manage') {
    const x = st.p[m.id];
    return box(`${st.names[m.id]} · ${E.roleOf(st, m.id).th}`, x.alive
      ? html`<label for="cause">สาเหตุการเสียชีวิต</label><select id="cause">${Object.entries(E.CAUSES).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
        <label for="detail">รายละเอียดเพิ่มเติม</label><input id="detail" maxlength="100">
        <div class="row end">${btn('closeModal', 'ปิด')}${btn('markDead', 'บันทึกการเสียชีวิต', 'danger', m.id)}</div>
        <h3>สถานะพิเศษ</h3><div class="row">${btn('flag', x.blessed ? 'ถอนพร' : 'ให้พร', 'small', 'blessed:' + m.id)}${btn('flag', x.cult ? 'ออกจากลัทธิ' : 'เข้าลัทธิ', 'small', 'cult:' + m.id)}${btn('flag', x.wolf ? 'ไม่เป็นหมาป่า' : 'เปลี่ยนเป็นหมาป่า', 'small', 'wolf:' + m.id)}</div>`
      : html`<p>☠ ${E.CAUSES[x.death.cause]} (รอบ ${x.death.round})</p><p class="muted">การคืนชีพจะไม่คืนคนที่ตายตาม ถ้าต้องการย้อนทั้งเหตุการณ์ให้ใช้ Undo</p>
        <div class="row end">${btn('closeModal', 'ปิด')}${btn('revive', 'คืนชีพ', 'primary', m.id)}</div>`);
  }
  if (g.status === 'ended') return '';
  if (st.phase === 'day' && ui.dawnSeen !== dawnKey(g)) return dawnPopup(g, box);
  if (st.notices.length) {
    const n = st.notices[0];
    return box(n.title, html`<p class="bigtext">${n.body}</p><div class="row end">${btn('ack', 'รับทราบ', 'primary', n.id)}</div>`, 'event');
  }
  if (st.pending.length && !ui.later) {
    const h = st.pending[0];
    return box(`นายพราน ${st.names[h.id]} เสียชีวิต`, html`<p>เลือกผู้เล่นที่จะยิง หรือไม่ยิง</p>
      <div class="targets">${E.alive(st).map((id) => target(st, id, false, 'shoot', h.id + ':' + id))}</div>
      <div class="row end">${btn('later', 'ไว้ทีหลัง')}${btn('shoot', 'ไม่ยิงใคร', '', h.id + ':')}</div>`, 'event');
  }
  if (st.winner && !ui.hideWin) return box(E.WINNERS[st.winner.team], html`
    <p><b>ผู้ชนะ:</b> ${st.winner.ids.map((i) => st.names[i]).join(', ') || '—'}</p>
    <label for="winTeam">ปรับผล (กรณีกติกาพิเศษ)</label><select id="winTeam">${Object.entries(E.WINNERS).map(([k, v]) => html`<option value="${k}" ${k === st.winner.team ? raw('selected') : ''}>${v}</option>`)}</select>
    <div class="row end">${btn('closeWin', 'ปิดไว้ก่อน')}${btn('ignoreWin', 'เล่นต่อ')}${btn('endGame', 'ยืนยันจบเกม', 'primary')}</div>`, 'event win');
  return '';
}
