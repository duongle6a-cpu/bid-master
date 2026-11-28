'use strict';
/* Bid Master – lõi giao diện: tiện ích, icon, định tuyến, SSE, thanh điều hướng, trang chủ sàn */
const S = { me: null, meta: { cats: [], conds: [] }, offset: 0, on: {}, cleanup: null, sse: null };

/* ---------- Tiện ích DOM ---------- */
for (const m of ['append', 'prepend', 'replaceChildren']) { const o = Element.prototype[m]; Element.prototype[m] = function (...a) { return o.apply(this, a.filter((x) => x != null && x !== false)); }; }
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') { if (typeof v === 'string') el.setAttribute('style', v); else for (const [a, b] of Object.entries(v)) { if (a.startsWith('--')) el.style.setProperty(a, b); else el.style[a] = b; } }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  group: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2.5.6 4 2.3 4 5"/>',
  orders: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>', check: '<path d="M5 12l5 5L20 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', gavel: '<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7l-7 7 3 3 7-7"/><path d="M3 21h10"/>',
  send: '<path d="M4 12l16-8-6 17-3-7z"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>', back: '<path d="M15 5l-7 7 7 7"/>', warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>', tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.2"/>', share: '<path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5"/>', logout: '<path d="M9 4H4v16h5M16 8l4 4-4 4M20 12H9"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', truck: '<path d="M2 6h12v10H2zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>', pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', laptop: '<rect x="4" y="5" width="16" height="11" rx="1"/><path d="M2 19h20"/>', tablet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M11.5 18h1"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/>', watch: '<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l1-4h4l1 4M9 18l1 4h4l1-4M12 10v3l2 1"/>',
  shoe: '<path d="M3 18h18v-2c0-2-1-3-3-3.5L13 11l-2 1.5L8 9c-2 .5-3 1-5 5z"/><path d="M8 9l1.5 2M11 12l1.5 2"/>', bag: '<path d="M5 8h14l1 13H4z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.2 2L14 14h-4l-1.8 2A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4z"/><path d="M8 10.5v3M6.5 12h3M15.5 11.5h.01M17.5 13h.01"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>', chair: '<path d="M7 3h10v9H7zM5 12h14v3H5zM12 15v5M8 21h8"/>',
  book: '<path d="M4 5a1 1 0 0 1 1-1h6a3 3 0 0 1 1 .2V20a3 3 0 0 0-1-.2H5a1 1 0 0 1-1-1zM20 5a1 1 0 0 0-1-1h-6a3 3 0 0 0-1 .2V20a3 3 0 0 1 1-.2h6a1 1 0 0 0 1-1z"/>',
  bike: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8L8 5H6M12 16l3-8"/>', guitar: '<circle cx="9.5" cy="14.5" r="4.5"/><circle cx="9.5" cy="14.5" r="1"/><path d="M12.5 11.5L19 5M17 3l4 4"/>',
  box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
};
function icon(name, cls = '') { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic ' + cls); s.setAttribute('aria-hidden', 'true'); s.innerHTML = IC[name] || ''; return s; }

/* ---------- Định dạng ---------- */
const money = (n) => new Intl.NumberFormat('vi-VN').format(Math.round(n || 0)) + 'đ';
const nowMs = () => Date.now() + S.offset;
function ago(t) { const s = Math.max(0, (nowMs() - t) / 1000); if (s < 60) return 'vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút trước'; if (s < 86400) return Math.floor(s / 3600) + ' giờ trước'; if (s < 2592000) return Math.floor(s / 86400) + ' ngày trước'; return new Date(t).toLocaleDateString('vi-VN'); }
const clock = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const dateTime = (t) => new Date(t).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function fmtCd(ms) {
  if (ms <= 0) return 'Đã kết thúc';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60, p = (x) => String(x).padStart(2, '0');
  if (d > 0) return `${d} ngày ${hh}g`; if (hh > 0) return `${hh}g ${p(mm)}p ${p(ss)}s`; return `${p(mm)}:${p(ss)}`;
}
function cdEl(end, cls = 'cd') { const e = h('span', { class: cls, 'data-end': end }); tickOne(e); return e; }
function tickOne(e) { const ms = +e.dataset.end - nowMs(); e.textContent = fmtCd(ms); e.classList.toggle('urgent', ms > 0 && ms < 600000); if (ms <= 0 && !e.dataset.done) { e.dataset.done = 1; if (S.on.ended) setTimeout(() => S.on.ended(), 1200); } }
setInterval(() => $$('[data-end]').forEach(tickOne), 1000);
const catName = (id) => (S.meta.cats.find((c) => c[0] === id) || [0, 'Khác'])[1];
const condName = (id) => (S.meta.conds.find((c) => c[0] === id) || [0, ''])[1];

/* ---------- Mạng ---------- */
async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opts.body !== undefined) { o.body = JSON.stringify(opts.body); o.headers['Content-Type'] = 'application/json'; }
  let r; try { r = await fetch(path, o); } catch { throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.'); }
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(d.error || 'Có lỗi xảy ra'); e.status = r.status; throw e; }
  return d;
}
function toast(msg, kind = '') { const t = h('div', { class: 'toast ' + kind }, msg); $('#toasts').append(t); setTimeout(() => t.remove(), kind === 'err' ? 5000 : 3200); }
async function act(btn, fn, okMsg) { // chạy hành động có khoá nút + báo lỗi
  if (btn) btn.disabled = true;
  try { const r = await fn(); if (okMsg) toast(okMsg, 'ok'); return r; } catch (e) { toast(e.message, 'err'); if (e.status === 401) { S.me = null; renderNav(); } return null; } finally { if (btn) btn.disabled = false; }
}

/* ---------- Modal ---------- */
function modal({ title, body, actions = [], cls = '', onClose }) {
  const root = $('#modal-root');
  const close = () => { ov.remove(); document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  const ov = h('div', { class: 'ov', onmousedown: (e) => { if (e.target === ov) close(); } },
    h('div', { class: 'modal ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Hộp thoại' },
      title ? h('div', { class: 'mh' }, h('h3', null, title), h('button', { class: 'btn ghost icon-btn sm', 'aria-label': 'Đóng', onclick: close }, icon('x'))) : null,
      h('div', { class: 'mb' }, body), actions.length ? h('div', { class: 'mf' }, actions) : null));
  root.append(ov); document.addEventListener('keydown', key);
  const f = $('input,textarea,select', ov); if (f && !title?.includes('Xác nhận')) setTimeout(() => f.focus(), 30);
  return { close, el: ov };
}
function confirmBox(message, okLabel = 'Xác nhận', danger = false) {
  return new Promise((res) => {
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
    const m = modal({ title: 'Xác nhận', body: h('p', null, message), onClose: () => fin(false),
      actions: [h('button', { class: 'btn', onclick: () => { m.close(); } }, 'Huỷ'), h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { fin(true); m.close(); } }, okLabel)] });
  });
}
function lightbox(src) { const m = modal({ body: h('div', { class: 'lightbox' }, h('img', { src, alt: 'Ảnh phóng to' })), cls: '' }); $('.modal', m.el).style.width = 'auto'; $('.modal', m.el).style.background = 'transparent'; $('.modal', m.el).style.border = '0'; }

/* ---------- Thành phần dùng chung ---------- */
function avatar(u, cls = '', online) { const a = h('div', { class: 'av ' + cls, style: { '--h': u.hue || 0 }, 'aria-hidden': 'true' }, (u.name || '?').trim().charAt(0).toUpperCase()); if (online) a.append(h('i', { class: 'dot' })); return a; }
function artEl(it, cls = '') {
  if (it.image) return h('div', { class: 'thumb ' + cls }, h('img', { src: '/uploads/' + it.image, alt: '', loading: 'lazy' }));
  return h('div', { class: 'art ' + cls, style: { '--h': it.art?.hue || 200 } }, icon(it.art?.icon || 'box'));
}
function stars(avg, n) { return h('span', { class: 'row small', style: { gap: '4px' } }, h('span', { class: 'stars' }, icon('star', 'sm fill')), n ? `${avg.toFixed(1)} (${n})` : 'Chưa có đánh giá'); }
function sellerLine(u) { return h('a', { class: 'row small muted', href: '#/u/' + u.id, onclick: (e) => e.stopPropagation(), style: { gap: '7px', color: 'inherit' } }, avatar(u, 'sm'), h('span', { class: 'grow', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, u.name), u.vip ? h('span', { class: 'vip', title: 'VIP' }, icon('crown', 'sm')) : null); }
function emptyState(ic, title, sub, action) { return h('div', { class: 'empty' }, icon(ic), h('h3', null, title), sub ? h('p', null, sub) : null, action); }
function requireLogin() { if (S.me) return true; location.hash = '#/login?next=' + encodeURIComponent(location.hash.slice(1) || '/'); toast('Hãy đăng nhập để tiếp tục'); return false; }
function qs(obj) { const p = new URLSearchParams(); for (const [k, v] of Object.entries(obj)) if (v !== '' && v != null) p.set(k, v); const s = p.toString(); return s ? '?' + s : ''; }

function lotCard(it) {
  const closed = it.status !== 'active';
  const heart = S.me ? h('button', { class: 'heart' + (it.watching ? ' on' : ''), 'aria-label': 'Theo dõi', onclick: async (e) => {
    e.preventDefault(); e.stopPropagation(); const b = e.currentTarget; const r = await act(null, () => api(`/api/listings/${it.id}/watch`, { method: 'POST' })); if (r) { it.watching = r.watching; b.classList.toggle('on', r.watching); toast(r.watching ? 'Đã thêm vào yêu thích' : 'Đã bỏ theo dõi', 'ok'); } } }, icon('heart', 'sm')) : null;
  const media = artEl(it); media.style.position = 'relative';
  media.append(h('div', { class: 'tl' }, h('span', { class: 'pill ' + (it.mode === 'auction' ? 'accent' : 'brand') }, it.mode === 'auction' ? 'Đấu giá' : (it.acceptsOffers ? 'Mua ngay · Deal' : 'Mua ngay')),
    closed ? h('span', { class: 'pill' }, it.status === 'sold' ? 'Đã bán' : it.status === 'cancelled' ? 'Đã huỷ' : 'Đã kết thúc') : null), heart ? h('div', { class: 'tr' }, heart) : null);
  if (!closed && it.mode === 'auction') media.append(h('div', { class: 'tb' }, h('span', { class: 'cd-pill' }, icon('clock', 'sm'), cdEl(it.endsAt))));
  return h('a', { class: 'lot', href: '#/item/' + it.id },
    media,
    h('div', { class: 'bd' },
      h('div', { class: 'lotno' }, 'Lot ' + it.lot + ' · ' + catName(it.category)),
      h('div', { class: 'ttl' }, it.title),
      h('div', null, h('div', { class: 'xs muted' }, closed && it.finalPrice ? 'Giá chốt' : it.mode === 'auction' ? (it.bidCount ? 'Giá hiện tại' : 'Giá khởi điểm') : 'Giá bán'), h('div', { class: 'price' }, money(closed && it.finalPrice ? it.finalPrice : it.price))),
      h('div', { class: 'row xs muted sp' }, h('span', null, it.mode === 'auction' ? `${it.bidCount} lượt đặt giá` : (it.defectCount ? `${it.defectCount} lỗi đã khai` : 'Không lỗi khai báo')), h('span', { class: 'row', style: { gap: '4px' } }, icon('pin', 'sm'), it.location.split(',').pop().trim())),
      sellerLine(it.seller)));
}

/* ---------- Thanh điều hướng ---------- */
function themeNow() { const t = document.documentElement.getAttribute('data-theme'); return t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
function toggleTheme() { const n = themeNow() === 'dark' ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', n); try { localStorage.setItem('bm-theme', n); } catch {} renderNav(); }
function curPath() { return (location.hash.slice(1) || '/').split('?')[0]; }
function buildHeader() {
  const hdr = $('#hdr');
  const input = h('input', { type: 'search', id: 'q', placeholder: 'Tìm iPhone, máy ảnh, giày…', 'aria-label': 'Tìm kiếm', autocomplete: 'off' });
  const form = h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); location.hash = '#/' + qs({ q: input.value.trim() }); } }, icon('search'), input);
  hdr.append(h('div', { class: 'hdr-in' }, h('a', { class: 'logo', href: '#/', 'aria-label': 'Bid Master – trang chủ' }, h('div', { class: 'logo-mark' }, icon('gavel')), h('span', { class: 'nm' }, 'Bid Master')), form, h('nav', { class: 'nav', id: 'navbox' })));
}
let notifOpen = false;
function renderNav() {
  const nb = $('#navbox'); if (!nb) return; nb.replaceChildren();
  const p = curPath(); const m = S.me;
  const link = (href, ic, label, badge, on) => h('a', { href, class: (on ? 'on ' : '') + 'dk' }, icon(ic), h('span', null, label), badge ? h('i', { class: 'badge' }, badge) : null);
  const themeBtn = h('button', { class: 'nb', 'aria-label': 'Đổi giao diện sáng tối', title: 'Sáng / tối', onclick: toggleTheme }, icon(themeNow() === 'dark' ? 'sun' : 'moon'));
  if (!m) { nb.append(themeBtn, h('a', { href: '#/login', class: 'on-lg' }, 'Đăng nhập'), h('a', { href: '#/register', class: 'btn primary sm', style: { color: 'var(--brand-ink)' } }, 'Đăng ký')); }
  else {
    const bell = h('div', { class: 'pop' }); const bb = h('button', { class: 'nb', 'aria-label': 'Thông báo', onclick: (e) => { e.stopPropagation(); toggleNotifs(bell); } }, icon('bell'), m.counts.notifs ? h('i', { class: 'badge' }, m.counts.notifs > 9 ? '9+' : m.counts.notifs) : null); bell.append(bb);
    const um = h('div', { class: 'pop' }); const ub = h('button', { class: 'nb', 'aria-label': 'Tài khoản', onclick: (e) => { e.stopPropagation(); const ex = $('.menu', um); closeMenus(); if (!ex) um.append(userMenu()); } }, avatar(m, 'sm'));
    um.append(ub);
    nb.append(link('#/', 'tag', 'Sàn', 0, p === '/' || p.startsWith('/item')), link('#/groups', 'group', 'Nhóm', 0, p.startsWith('/group')), link('#/chats', 'chat', 'Tin nhắn', m.counts.msgs, p.startsWith('/chat')), link('#/orders', 'orders', 'Đơn hàng', 0, p === '/orders'),
      h('a', { href: '#/sell', class: 'btn accent sm dk', style: { marginLeft: '6px' } }, icon('plus', 'sm'), 'Đăng bán'), bell, themeBtn, um);
  }
  renderTabs();
}
function userMenu() {
  const m = S.me; const close = closeMenus;
  return h('div', { class: 'menu', onclick: (e) => e.stopPropagation() },
    h('div', { class: 'row', style: { padding: '8px 10px' } }, avatar(m), h('div', { class: 'grow' }, h('b', null, m.name), h('div', { class: 'xs muted' }, '@' + m.username + (m.isAdmin ? ' · Chủ sàn' : m.vip ? ' · VIP' : '')))), h('hr'),
    h('a', { href: '#/me', onclick: close }, icon('user'), 'Hồ sơ của tôi'), h('a', { href: '#/me?tab=watch', onclick: close }, icon('heart'), 'Yêu thích'), h('a', { href: '#/me?tab=bids', onclick: close }, icon('gavel'), 'Đang đấu giá'),
    h('a', { href: '#/orders', onclick: close }, icon('orders'), 'Đơn hàng'),
    !m.vip ? h('button', { onclick: () => { close(); openVip(); } }, icon('crown'), 'Nâng cấp VIP') : null,
    m.isAdmin ? h('a', { href: '#/admin', onclick: close }, icon('settings'), 'Quản trị sàn') : null, h('hr'),
    h('button', { onclick: async () => { close(); await api('/api/logout', { method: 'POST' }); S.me = null; connectSSE(); renderNav(); location.hash = '#/'; toast('Đã đăng xuất'); } }, icon('logout'), 'Đăng xuất'));
}
function closeMenus() { $$('.menu').forEach((m) => m.remove()); notifOpen = false; }
document.addEventListener('click', closeMenus);
async function toggleNotifs(host) {
  const ex = $('.menu', host); closeMenus(); if (ex) return;
  const box = h('div', { class: 'menu notif-pop', onclick: (e) => e.stopPropagation() }, h('div', { class: 'empty', style: { padding: '24px' } }, 'Đang tải…')); host.append(box);
  try {
    const { items } = await api('/api/notifs');
    box.replaceChildren(h('div', { class: 'row sp', style: { padding: '12px 14px', borderBottom: '1px solid var(--line)' } }, h('b', null, 'Thông báo'), h('span', { class: 'xs muted' }, items.filter((n) => !n.read).length ? 'Mới' : 'Đã xem hết')),
      items.length ? items.map((n) => h('a', { class: 'notif-item' + (n.read ? '' : ' unread'), href: n.link || '#/', onclick: closeMenus }, h('div', null, n.text), h('div', { class: 'xs muted' }, ago(n.at)))) : h('div', { class: 'empty', style: { padding: '28px' } }, 'Chưa có thông báo nào'));
    if (items.some((n) => !n.read)) { await api('/api/notifs/read', { method: 'POST' }); refreshMe(); }
  } catch (e) { box.textContent = e.message; }
}
function renderTabs() {
  const t = $('#tabs'); t.replaceChildren(); const p = curPath(); const m = S.me;
  const tab = (href, ic, label, on, badge) => h('a', { href, class: on ? 'on' : '' }, icon(ic), label, badge ? h('i', { class: 'badge', style: { right: '22%', top: '0' } }, badge) : null);
  t.append(tab('#/', 'tag', 'Sàn', p === '/' || p.startsWith('/item')), tab('#/groups', 'group', 'Nhóm', p.startsWith('/group')),
    h('a', { href: '#/sell', 'aria-label': 'Đăng bán' }, h('div', { class: 'plus' }, icon('plus'))), tab('#/chats', 'chat', 'Tin nhắn', p.startsWith('/chat'), m?.counts.msgs),
    tab(m ? '#/me' : '#/login', 'user', m ? 'Tôi' : 'Đăng nhập', p === '/me' || p === '/login' || p === '/orders'));
}
async function refreshMe() { try { const d = await api('/api/me'); S.me = d.user; S.offset = d.now - Date.now(); renderNav(); } catch {} }

/* ---------- SSE ---------- */
function connectSSE() {
  if (S.sse) S.sse.close();
  const es = new EventSource('/api/events'); S.sse = es;
  const r = debounce(refreshMe, 400);
  es.addEventListener('notif', r);
  es.addEventListener('thread', (e) => { r(); S.on.thread && S.on.thread(JSON.parse(e.data)); });
  es.addEventListener('listing', (e) => { S.on.listing && S.on.listing(JSON.parse(e.data)); });
  es.addEventListener('group', (e) => { S.on.group && S.on.group(JSON.parse(e.data)); });
  es.addEventListener('presence', () => { S.on.presence && S.on.presence(); });
}

/* ---------- Định tuyến ---------- */
const ROUTES = [];
const addRoute = (re, fn) => ROUTES.push([re, fn]);
function parseHash() { const raw = location.hash.slice(1) || '/'; const [path, q = ''] = raw.split('?'); return { path, query: new URLSearchParams(q) }; }
let renderSeq = 0;
async function render() {
  closeMenus();
  if (S.cleanup) { try { S.cleanup(); } catch {} S.cleanup = null; } S.on = {};
  const { path, query } = parseHash(); const seq = ++renderSeq; const app = $('#app');
  for (const [re, fn] of ROUTES) {
    const m = re.exec(path); if (!m) continue;
    app.replaceChildren(); window.scrollTo(0, 0); document.title = 'Bid Master – Sàn đấu giá đồ cũ';
    try { const c = await fn(app, m, query, () => seq === renderSeq); if (seq === renderSeq && typeof c === 'function') S.cleanup = c; else if (typeof c === 'function') c(); }
    catch (e) { if (seq === renderSeq) { app.replaceChildren(emptyState('warn', 'Không tải được trang', e.message, h('button', { class: 'btn primary', onclick: render }, 'Thử lại'))); } }
    renderNav(); return;
  }
  app.replaceChildren(emptyState('warn', 'Không tìm thấy trang', 'Đường dẫn này không tồn tại.', h('a', { class: 'btn primary', href: '#/' }, 'Về trang chủ')));
}
window.addEventListener('hashchange', render);

/* ---------- Trang chủ: sàn ---------- */
addRoute(/^\/$/, async (app, m, q, alive) => {
  const f = { cat: q.get('cat') || '', mode: q.get('mode') || '', sort: q.get('sort') || 'ending', q: q.get('q') || '', min: q.get('min') || '', max: q.get('max') || '' };
  const sv = $('#q'); if (sv) sv.value = f.q;
  const go = (patch) => { location.hash = '#/' + qs({ ...f, ...patch }); };
  const grid = h('div', { class: 'grid' }, Array.from({ length: 8 }, () => h('div', { class: 'skel' })));
  const stats = h('div', { class: 'stats-row row wrap' });
  const catChips = h('div', { class: 'chips', role: 'tablist' }, h('button', { class: 'chip' + (f.cat ? '' : ' on'), onclick: () => go({ cat: '' }) }, 'Tất cả'), S.meta.cats.map(([id, name]) => h('button', { class: 'chip' + (f.cat === id ? ' on' : ''), onclick: () => go({ cat: id }) }, name)));
  const modeSeg = h('div', { class: 'seg' }, [['', 'Tất cả'], ['auction', 'Đấu giá'], ['fixed', 'Mua ngay & Deal']].map(([v, l]) => h('button', { class: f.mode === v ? 'on' : '', onclick: () => go({ mode: v }) }, l)));
  const sortSel = h('select', { 'aria-label': 'Sắp xếp', onchange: (e) => go({ sort: e.target.value }) }, [['ending', 'Sắp kết thúc'], ['newest', 'Mới đăng'], ['low', 'Giá thấp đến cao'], ['high', 'Giá cao đến thấp'], ['hot', 'Nhiều lượt đặt giá']].map(([v, l]) => h('option', { value: v, selected: f.sort === v }, l)));
  const pr = (id, ph, val) => h('input', { type: 'number', id, min: '0', placeholder: ph, value: val, 'aria-label': ph, onchange: () => go({ min: $('#pmin').value, max: $('#pmax').value }) });
  app.append(h('div', { class: 'hero' }, h('div', null, h('h1', null, f.q ? `Kết quả cho "${f.q}"` : 'Sàn đấu giá đồ cũ'), h('p', { class: 'muted' }, 'Mọi món đều có lỗi khai báo và minh chứng giá trị. Đặt giá, nhắn người bán và deal ngay trên sàn.')), stats),
    catChips, h('div', { class: 'filters' }, modeSeg, sortSel, pr('pmin', 'Giá từ', f.min), h('span', { class: 'muted' }, '–'), pr('pmax', 'Giá đến', f.max), (f.q || f.cat || f.mode || f.min || f.max) ? h('button', { class: 'btn sm ghost', onclick: () => { location.hash = '#/'; } }, icon('x', 'sm'), 'Xoá bộ lọc') : null), grid);
  async function load(silent) {
    try {
      const d = await api('/api/listings' + qs({ cat: f.cat, mode: f.mode, sort: f.sort, q: f.q, min: f.min, max: f.max }));
      if (!alive()) return;
      stats.replaceChildren(h('span', { class: 'pill ok' }, h('i', { style: { width: '7px', height: '7px', borderRadius: '50%', background: 'currentColor' } }), d.items.filter((i) => i.mode === 'auction').length + ' phiên đang chạy'), h('span', { class: 'pill brand' }, d.total + ' món'));
      grid.replaceChildren(...(d.items.length ? d.items.map(lotCard) : [h('div', { style: { gridColumn: '1 / -1' } }, emptyState('search', 'Chưa có món nào phù hợp', 'Thử đổi bộ lọc hoặc từ khoá khác. Bạn cũng có thể là người đăng bán đầu tiên.', h('a', { class: 'btn accent', href: '#/sell' }, icon('plus', 'sm'), 'Đăng bán món đồ')))]));
    } catch (e) { if (!silent) grid.replaceChildren(h('div', { style: { gridColumn: '1 / -1' } }, emptyState('warn', 'Không tải được danh sách', e.message, h('button', { class: 'btn primary', onclick: () => load() }, 'Thử lại')))); }
  }
  await load();
  S.on.listing = debounce(() => load(true), 700); S.on.ended = () => load(true);
});

/* ---------- Khởi động ---------- */
(async function boot() {
  buildHeader();
  try { S.meta = await api('/api/meta'); } catch {}
  await refreshMe(); connectSSE(); render();
})();
