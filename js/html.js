// template ที่ escape ค่าทุกค่าโดยอัตโนมัติ (ชื่อผู้เล่นเป็นข้อมูลจากผู้ใช้)
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(String(s));
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const val = (v) => (Array.isArray(v) ? v.map(val).join('') : v instanceof Safe ? v.s : v === false || v == null ? '' : esc(v));
export const html = (strings, ...values) => new Safe(strings.reduce((out, s, i) => out + s + (i < values.length ? val(values[i]) : ''), ''));
