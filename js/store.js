// บันทึกใน localStorage ของเบราว์เซอร์นี้เท่านั้น
const KEY = 'werewolf-gm:v1';
const blank = () => ({ games: [], current: null, roster: [], presets: [], settings: { theme: 'dark', disabled: [], firstNightKill: true } });
export let storageOk = true;

export function normalize(d) {
  const b = blank();
  const games = Array.isArray(d?.games) ? d.games.filter((g) => g && g.id && Array.isArray(g.players) && g.roleCounts) : [];
  return { ...b, ...d, games, roster: d?.roster || [], presets: d?.presets || [], settings: { ...b.settings, ...d?.settings } };
}
export function load() {
  try { const s = localStorage.getItem(KEY); return s ? normalize(JSON.parse(s)) : blank(); }
  catch { storageOk = false; return blank(); }
}
export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); storageOk = true; }
  catch { storageOk = false; }
}
/** รวมไฟล์สำรองเข้ากับข้อมูลเดิม: เกมที่ id ซ้ำใช้ฉบับที่ใหม่กว่า */
export function merge(data, incoming) {
  if (!incoming || !Array.isArray(incoming.games)) throw new Error('not a backup');
  const inc = normalize(incoming), byId = new Map(data.games.map((g) => [g.id, g]));
  let n = 0;
  for (const g of inc.games) if (!byId.has(g.id) || (byId.get(g.id).updatedAt || 0) < (g.updatedAt || 0)) { byId.set(g.id, g); n++; }
  const presets = new Map([...data.presets, ...inc.presets].map((p) => [p.name, p]));
  return { data: { ...data, games: [...byId.values()], presets: [...presets.values()] }, count: n };
}
/* ---------- ส่งต่อเกมไปอีกเครื่อง: ย่อเกมเป็นรหัสข้อความ ---------- */
const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// ไม่ส่งรูปถ่ายและประวัติ Undo เพื่อให้รหัสสั้นพอส่งทางแชต
const noPhoto = (players) => players.map(({ photo, ...p }) => p);

export async function packGame(game) {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...game, undo: [], redo: [], players: noPhoto(game.players) }));
  if (typeof CompressionStream !== 'function') return 'WWGM0.' + toB64(bytes);
  return 'WWGM1.' + toB64(await pipe(bytes, new CompressionStream('gzip')));
}
export async function unpackGame(code) {
  const m = /WWGM([01])\.([A-Za-z0-9+/=\s]+)/.exec(code || '');
  if (!m) throw new Error('not a game code');
  let bytes = Uint8Array.from(atob(m[2].replace(/\s/g, '')), (c) => c.charCodeAt(0));
  if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('gzip'));
  const g = JSON.parse(new TextDecoder().decode(bytes));
  const ok = typeof g?.id === 'string' && ['setup', 'playing', 'ended'].includes(g.status) && normalize({ games: [g] }).games.length === 1
    && Array.isArray(g.log) && (g.status === 'setup' || (Array.isArray(g.st?.order) && g.st.p));
  if (!ok) throw new Error('incomplete game');
  return { ...g, undo: [], redo: [], players: noPhoto(g.players) };
}
export { blank };
