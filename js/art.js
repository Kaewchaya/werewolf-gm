// การ์ดตัวละคร (ไฟล์ใน art/ สร้างด้วย tools/gen-art.mjs) และอวาตาร์ผู้เล่น
import { raw } from './html.js';
import { ROLE } from './roles.js';

export function roleArt(roleId, team, cls = '') {
  const id = ROLE[roleId] ? roleId : 'villager';
  return raw(`<img class="art t-${team} ${cls}" src="art/${id}.svg" alt="" width="240" height="340" draggable="false">`);
}

const AV = [
  '<path d="M20 68l6-44 14 12h20l14-12 6 44-30 18z"/>', '<circle cx="50" cy="40" r="20"/><path d="M18 88c4-26 60-26 64 0z"/>',
  '<path d="M50 14c24 6 30 34 22 74H28C20 48 26 20 50 14z"/>', '<path d="M62 14a38 38 0 1022 60 32 32 0 01-22-60z"/>',
  '<path d="M50 12l10 28 30 2-24 18 8 30-24-18-24 18 8-30-24-18 30-2z"/>', '<path d="M50 14c18 26 30 36 22 56s-36 20-44 0 4-30 22-56z"/>',
  '<path d="M12 40c20-4 28 8 38 8s18-12 38-8c-4 26-22 20-28 36l-10 10-10-10c-6-16-24-10-28-36z"/>', '<path d="M20 86V46l10-8V18h10v12h20V18h10v20l10 8v40H58V66H42v20z"/>',
];
export const AVATAR_COUNT = AV.length;
export function avatar(p, cls = '') {
  if (p?.photo?.startsWith('data:image/')) return raw(`<img class="av ${cls}" alt="" src="${p.photo.replace(/["<>&]/g, '')}">`);
  const i = (p?.avatar ?? 0) % AV.length;
  return raw(`<svg class="av av${i} ${cls}" viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">${AV[i]}</svg>`);
}
