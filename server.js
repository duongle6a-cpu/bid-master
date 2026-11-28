'use strict';
/* Bid Master – máy chủ không phụ thuộc thư viện ngoài (chỉ dùng module có sẵn của Node).
   Chạy: node server.js   |  Biến môi trường: PORT, ADMIN_PASSWORD, DATA_DIR */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public') : __dirname;
const FLAT = PUBLIC_DIR === __dirname; // chạy được cả khi các file giao diện nằm ngoài cùng repo
const FLAT_OK = new Set(['index.html', 'app.js', 'app.css', 'views.js', 'views2.js']);
const UP_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UP_DIR, { recursive: true });

const CATS = [['phone', 'Điện thoại'], ['laptop', 'Laptop & Tablet'], ['camera', 'Máy ảnh'], ['watch', 'Đồng hồ'], ['fashion', 'Thời trang'], ['game', 'Game & Console'], ['audio', 'Âm thanh'], ['home', 'Nội thất'], ['book', 'Sách'], ['sport', 'Xe & Thể thao'], ['music', 'Nhạc cụ'], ['collect', 'Sưu tầm'], ['other', 'Khác']];
const CONDS = [['new', 'Mới nguyên seal'], ['like', 'Như mới 95-99%'], ['good', 'Đã dùng, còn tốt'], ['fair', 'Đã dùng, có lỗi nhỏ'], ['parts', 'Hỏng / bán xác']];
const ICONS = ['phone', 'laptop', 'tablet', 'camera', 'watch', 'shoe', 'bag', 'gamepad', 'headphones', 'chair', 'book', 'bike', 'guitar', 'box'];

/* ---------- Lưu trữ (JSON, ghi nguyên tử) ---------- */
const DB_FILE = path.join(DATA_DIR, 'db.json');
let db;
function load() {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = null; }
  if (!db) db = { users: {}, sessions: {}, listings: {}, bids: [], threads: {}, groups: {}, orders: {}, notifs: [], watch: {}, seq: { lot: 1001 } };
}
let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db)); fs.renameSync(DB_FILE + '.tmp', DB_FILE); } catch (e) { console.error('save failed', e.message); }
  }, 250);
}
process.on('SIGTERM', () => { try { fs.writeFileSync(DB_FILE, JSON.stringify(db)); } catch {} process.exit(0); });

const now = () => Date.now();
const rid = () => crypto.randomBytes(6).toString('hex');
const int = (v) => Math.round(Number(v) || 0);
const fmt = (n) => new Intl.NumberFormat('vi-VN').format(n) + 'đ';
const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
function httpErr(code, msg) { const e = new Error(msg); e.code = code; return e; }

/* ---------- Người dùng ---------- */
function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 32).toString('hex'); }
function mkUser(username, name, pw, extra = {}) {
  const salt = crypto.randomBytes(8).toString('hex');
  const u = { id: rid(), username, name, salt, hash: hashPw(pw, salt), role: 'user', vipUntil: 0, banned: false, bio: '', hue: Math.floor(Math.random() * 360), createdAt: now(), ...extra };
  db.users[u.id] = u; return u;
}
const byUsername = (n) => Object.values(db.users).find((u) => u.username === n.toLowerCase());
const isVip = (u) => !!u && (u.role === 'admin' || u.vipUntil > now());
function ratingOf(uid) {
  let s = 0, n = 0;
  for (const o of Object.values(db.orders)) if (o.sellerId === uid && o.review) { s += o.review.rating; n++; }
  return { avg: n ? Math.round((s / n) * 10) / 10 : 0, n };
}
function pub(u) {
  if (!u) return { id: '', name: 'Tài khoản đã xoá', username: '', hue: 0 };
  const r = ratingOf(u.id);
  return { id: u.id, username: u.username, name: u.name, vip: isVip(u), role: u.role, demo: !!u.bot, hue: u.hue, rating: r.avg, ratingCount: r.n, joined: u.createdAt, bio: u.bio || '' };
}
function maskName(name) { const p = String(name).trim(); return p.length <= 2 ? p[0] + '***' : p[0] + '***' + p[p.length - 1]; }

/* ---------- SSE ---------- */
const clients = new Map();
function emit(type, data, users) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data || {})}\n\n`;
  const send = (set) => { for (const r of set || []) { try { r.write(msg); } catch {} } };
  if (users) for (const u of users) send(clients.get(u)); else for (const s of clients.values()) send(s);
}
const isOnline = (uid) => (clients.get(uid) || new Set()).size > 0;
function notify(uid, text, link) {
  if (!uid) return;
  db.notifs.push({ id: rid(), userId: uid, text, link: link || '', at: now(), read: false });
  if (db.notifs.length > 3000) db.notifs.splice(0, 500);
  save(); emit('notif', {}, [uid]);
}

/* ---------- Món đồ & đấu giá ---------- */
const stepFor = (p) => (p < 500000 ? 10000 : p < 2000000 ? 50000 : p < 10000000 ? 100000 : p < 50000000 ? 500000 : 1000000);
const minNext = (L) => (L.bidCount === 0 ? L.startPrice : L.currentBid + L.step);
const listingPrice = (L) => (L.mode === 'auction' ? (L.bidCount ? L.currentBid : L.startPrice) : L.price);

function summary(L, me) {
  const s = db.users[L.sellerId];
  return {
    id: L.id, lot: L.lot, title: L.title, category: L.category, condition: L.condition, mode: L.mode, status: L.status,
    price: listingPrice(L), bidCount: L.bidCount, endsAt: L.endsAt || 0, buyNow: L.buyNow || 0, acceptsOffers: L.mode === 'fixed' && !!L.acceptsOffers,
    image: L.images[0] || '', art: L.art, location: L.location, createdAt: L.createdAt, seller: pub(s),
    watchers: Object.values(db.watch).filter((a) => a.includes(L.id)).length,
    watching: !!(me && (db.watch[me.id] || []).includes(L.id)), defectCount: L.defects.length, finalPrice: L.finalPrice || 0,
  };
}
function detail(L, me) {
  const bids = db.bids.filter((b) => b.listingId === L.id).slice(-60).reverse().map((b) => ({
    id: b.id, amount: b.amount, at: b.at, auto: !!b.auto,
    name: me && (me.id === b.userId || me.role === 'admin') ? db.users[b.userId]?.name || '?' : maskName(db.users[b.userId]?.name || '?'),
    mine: !!(me && me.id === b.userId),
  }));
  const winner = L.winnerId ? pub(db.users[L.winnerId]) : null;
  return {
    ...summary(L, me), desc: L.desc, defects: L.defects, proofs: L.proofs, images: L.images, shipping: L.shipping, step: L.step, startPrice: L.startPrice,
    minNext: L.mode === 'auction' ? minNext(L) : 0, hasReserve: !!L.reserve, reserveMet: !L.reserve || L.currentBid >= L.reserve,
    bids, views: L.views, myMax: me ? L.maxes?.[me.id] || 0 : 0, leading: !!(me && L.topBidderId === me.id),
    winner: winner && me && (me.id === L.winnerId || me.id === L.sellerId || me.role === 'admin') ? winner : null, iWon: !!(me && L.winnerId === me.id),
    serverNow: now(),
  };
}

function createOrder(L, buyerId, price) {
  const o = { id: rid(), listingId: L.id, buyerId, sellerId: L.sellerId, price, status: 'awaiting_payment', createdAt: now(), history: [{ s: 'awaiting_payment', at: now() }], review: null };
  db.orders[o.id] = o; return o;
}
function markSold(L, buyerId, price, how) {
  L.status = 'sold'; L.winnerId = buyerId; L.finalPrice = price; L.closedAt = now();
  const o = createOrder(L, buyerId, price);
  notify(buyerId, `Chúc mừng! Bạn đã mua "${L.title}" với giá ${fmt(price)}. Hãy thanh toán để người bán gửi hàng.`, '#/orders');
  notify(L.sellerId, `"${L.title}" đã bán được ${fmt(price)} (${how}). Hãy chuẩn bị gửi hàng sau khi người mua thanh toán.`, '#/orders');
  for (const t of Object.values(db.threads)) {
    if (t.listingId === L.id) {
      t.messages.push({ id: rid(), type: 'system', from: '', text: t.buyerId === buyerId ? `Giao dịch đã chốt: ${fmt(price)}. Xem trong mục Đơn hàng.` : 'Món đồ đã được bán cho người khác.', at: now() });
      t.lastAt = now(); emit('thread', { id: t.id }, [t.buyerId, t.sellerId]);
    }
  }
  save(); emit('listing', { id: L.id }); return o;
}
function finalizeAuction(L) {
  if (L.status !== 'active') return;
  const reserveOk = !L.reserve || L.currentBid >= L.reserve;
  if (L.topBidderId && reserveOk) {
    markSold(L, L.topBidderId, L.currentBid, 'thắng đấu giá');
  } else {
    L.status = 'ended'; L.closedAt = now();
    notify(L.sellerId, L.topBidderId ? `Phiên "${L.title}" kết thúc nhưng chưa đạt giá sàn (${fmt(L.reserve)}).` : `Phiên "${L.title}" kết thúc mà không có lượt đặt giá.`, '#/item/' + L.id);
    if (L.topBidderId) notify(L.topBidderId, `Phiên "${L.title}" kết thúc nhưng chưa đạt giá sàn của người bán.`, '#/item/' + L.id);
    const s = db.users[L.sellerId];
    if (s && s.bot) { // tự đăng lại món của tài khoản demo để web luôn có phiên đang chạy
      L.status = 'active'; L.endsAt = now() + (6 + Math.floor(Math.random() * 40)) * 3600000; L.startedAt = now();
      L.bidCount = 0; L.currentBid = 0; L.topBidderId = ''; L.maxes = {}; db.bids = db.bids.filter((b) => b.listingId !== L.id);
    }
    save(); emit('listing', { id: L.id });
  }
}
setInterval(() => { for (const L of Object.values(db.listings)) if (L.status === 'active' && L.mode === 'auction' && L.endsAt <= now()) finalizeAuction(L); }, 1000);

function addBid(L, uid, amount, auto) {
  db.bids.push({ id: rid(), listingId: L.id, userId: uid, amount, at: now(), auto: !!auto });
  L.bidCount++;
}
function placeBid(L, user, amount, max) {
  if (L.mode !== 'auction' || L.status !== 'active' || L.endsAt <= now()) throw httpErr(400, 'Phiên đấu giá đã kết thúc');
  if (L.sellerId === user.id) throw httpErr(400, 'Bạn không thể đấu giá món đồ của chính mình');
  amount = int(amount); max = Math.max(amount, int(max));
  if (max > 1e11) throw httpErr(400, 'Giá quá lớn');
  L.maxes = L.maxes || {};
  if (L.topBidderId === user.id) {
    if (max <= (L.maxes[user.id] || 0)) throw httpErr(400, 'Giá tối đa mới phải cao hơn mức tối đa hiện tại của bạn (' + fmt(L.maxes[user.id] || 0) + ')');
    L.maxes[user.id] = max; save(); emit('listing', { id: L.id });
    return { status: 'leading', price: L.currentBid, raisedMax: true };
  }
  const need = minNext(L);
  if (amount < need) throw httpErr(400, 'Giá tối thiểu hiện tại là ' + fmt(need));
  const prevTop = L.topBidderId;
  L.maxes[user.id] = Math.max(L.maxes[user.id] || 0, max);
  addBid(L, user.id, amount, false);
  L.currentBid = amount; L.topBidderId = user.id;
  let rival = '', rMax = 0;
  for (const [uid, m] of Object.entries(L.maxes)) if (uid !== user.id && m > rMax) { rival = uid; rMax = m; }
  const myMax = L.maxes[user.id];
  if (rival && rMax >= amount) {
    if (rMax >= myMax) {
      const price = Math.min(rMax, myMax + L.step);
      L.currentBid = price; L.topBidderId = rival; addBid(L, rival, price, true);
    } else {
      const price = Math.min(myMax, rMax + L.step);
      if (price > amount) { L.currentBid = price; addBid(L, user.id, price, true); }
    }
  }
  if (L.endsAt - now() < 120000) { L.endsAt = now() + 120000; } // chống bắn tỉa phút chót
  if (prevTop && prevTop !== L.topBidderId) notify(prevTop, `Bạn đã bị vượt giá ở "${L.title}". Giá hiện tại ${fmt(L.currentBid)}.`, '#/item/' + L.id);
  if (L.topBidderId !== user.id) notify(user.id, `Giá tối đa của người khác đang cao hơn bạn ở "${L.title}" (hiện ${fmt(L.currentBid)}).`, '#/item/' + L.id);
  notify(L.sellerId, `Có lượt đặt giá mới ở "${L.title}": ${fmt(L.currentBid)}.`, '#/item/' + L.id);
  save(); emit('listing', { id: L.id });
  scheduleRivalBot(L, user);
  return { status: L.topBidderId === user.id ? 'leading' : 'outbid', price: L.currentBid };
}

/* ---------- Bot demo ---------- */
const BOT_BIDDERS = ['bot_bao', 'bot_ha', 'bot_huy'];
function scheduleRivalBot(L, human) {
  const seller = db.users[L.sellerId];
  if (!seller || !seller.bot || !L.botLimit || human.bot || Math.random() > 0.55) return;
  setTimeout(() => {
    try {
      if (L.status !== 'active' || L.endsAt <= now() || L.currentBid >= L.botLimit) return;
      const bot = byUsername(BOT_BIDDERS[Math.floor(Math.random() * 3)]);
      if (!bot || L.topBidderId === bot.id) return;
      const amt = Math.min(L.botLimit, minNext(L) + L.step * Math.floor(Math.random() * 3));
      if (amt >= minNext(L)) placeBid(L, bot, amt, amt);
    } catch {}
  }, 4000 + Math.random() * 8000);
}
function botText(txt) {
  const t = txt.toLowerCase();
  if (/(còn|con )/.test(t) && /(hàng|không|ko|k )/.test(t)) return 'Dạ còn bạn nhé! Bạn cần xem thêm ảnh hay video thực tế không ạ?';
  if (/(ship|giao|vận chuyển|gửi)/.test(t)) return 'Mình ship toàn quốc qua GHTK/Viettel Post, nhận hàng được kiểm tra trước khi thanh toán. Nội thành mình có thể hẹn gặp trực tiếp.';
  if (/(bảo hành|bh)/.test(t)) return 'Máy mình đã kiểm tra kỹ, bảo hành shop 7 ngày lỗi 1 đổi 1 bạn nhé.';
  if (/(giá|bớt|giảm|deal|rẻ)/.test(t)) return 'Giá này mình đã để sát rồi ạ. Bạn thấy lỗi nào cần trừ thì bấm "Soi lỗi & ra giá" gửi mức bạn muốn, mình xem xét ngay.';
  if (/(lỗi|trầy|xước|móp|pin)/.test(t)) return 'Các lỗi mình đã ghi đầy đủ ở mục "Tình trạng & lỗi", ảnh chụp cận có trong phần Minh chứng. Bạn cần mình chụp thêm góc nào cứ nói nhé.';
  if (/(chào|hello|hi\b|alo)/.test(t)) return 'Chào bạn! Mình sẵn sàng hỗ trợ, bạn cần hỏi gì về món đồ ạ?';
  return 'Cảm ơn bạn đã quan tâm! Bạn cần mình hỗ trợ thêm gì về món đồ này không ạ?';
}
function threadPost(t, from, m) {
  const msg = { id: rid(), from, at: now(), ...m };
  t.messages.push(msg); t.lastAt = now();
  if (t.messages.length > 400) t.messages.splice(0, 50);
  save(); emit('thread', { id: t.id }, [t.buyerId, t.sellerId]);
  return msg;
}
function botRespond(t, L, human, msg) {
  const seller = db.users[t.sellerId];
  if (!seller || !seller.bot || human.id === seller.id) return;
  setTimeout(() => {
    try {
      if (msg.type === 'offer') {
        if (L.status !== 'active' || msg.offer.status !== 'pending') return;
        const ratio = msg.offer.price / L.price;
        const need = 0.92 - Math.min(0.08, (msg.offer.defects || []).length * 0.02);
        if (ratio >= need) {
          msg.offer.status = 'accepted'; threadPost(t, seller.id, { type: 'text', text: 'Ok bạn, mình chốt giá này nhé!' });
          markSold(L, t.buyerId, msg.offer.price, 'chốt deal');
        } else if (ratio >= 0.7) {
          msg.offer.status = 'countered';
          const c = Math.round((L.price + msg.offer.price * 1.0) / 2 / 10000) * 10000;
          threadPost(t, seller.id, { type: 'offer', offer: { price: Math.max(c, msg.offer.price + 10000), defects: [], note: 'Mình xuống thêm một chút vì bạn đã chỉ ra lỗi, đây là giá cuối của mình.', status: 'pending' } });
        } else {
          msg.offer.status = 'declined'; threadPost(t, seller.id, { type: 'text', text: 'Mức này thấp hơn nhiều so với giá trị món đồ, mình xin phép không bán bạn nhé. Bạn thử đề xuất lại mức hợp lý hơn.' });
        }
        save(); emit('thread', { id: t.id }, [t.buyerId, t.sellerId]);
      } else if (msg.type === 'text') {
        threadPost(t, seller.id, { type: 'text', text: botText(msg.text) });
        notify(human.id, `${seller.name} đã trả lời về "${L.title}".`, '#/chat/' + t.id);
      }
    } catch (e) { console.error(e); }
  }, 1500 + Math.random() * 2000);
}

/* ---------- Nhóm ---------- */
const GROUP_REPLIES = {
  default: ['Chào mừng bạn vào nhóm nhé!', 'Hôm nay có phiên nào đáng chú ý không mọi người?', 'Mình vừa săn được món hời, lát chia sẻ.', 'Ai có kinh nghiệm soi lỗi pin điện thoại cũ chỉ mình với.'],
  vip: ['Phiên VIP tuần này có vài món hiếm, canh giờ kết thúc nha.', 'Nhớ đặt giá tối đa để hệ thống tự nâng giúp, khỏi canh sát giờ.', 'Hàng VIP bên mình có xác thực minh chứng kỹ lắm.'],
};
function groupPost(g, userId, text, system) {
  const m = { id: rid(), userId, text, at: now(), system: !!system };
  g.messages.push(m); if (g.messages.length > 500) g.messages.splice(0, 100);
  save(); emit('group', { id: g.id }); return m;
}
function canAccessGroup(g, u) { return !g.vipOnly || isVip(u); }

/* ---------- Dữ liệu mẫu ---------- */
function seed() {
  const admin = mkUser('admin', 'Chủ sàn Bid Master', ADMIN_PASSWORD, { role: 'admin', hue: 32 });
  const mk = (un, name, extra) => mkUser(un, name, 'demo1234', extra);
  const s1 = mk('minhanh_store', 'Minh Anh Store', { bot: true, bio: 'Chuyên đồ công nghệ cũ đã test kỹ, bảo hành shop 7 ngày.', hue: 210 });
  const s2 = mk('hung_camera', 'Hùng Camera', { bot: true, bio: 'Máy ảnh, ống kính, phụ kiện. Nhận ký gửi.', hue: 150 });
  const s3 = mk('lan_vintage', 'Lan Vintage', { bot: true, bio: 'Đồ sưu tầm, thời trang secondhand tuyển chọn.', hue: 330 });
  const s4 = mk('thanh_sneaker', 'Thành Sneaker', { bot: true, bio: 'Giày authentic, check legit trước khi giao.', hue: 20 });
  mk('bot_bao', 'Trần Quốc Bảo', { bot: true }); mk('bot_ha', 'Lê Thu Hà', { bot: true }); mk('bot_huy', 'Phạm Gia Huy', { bot: true });
  mk('nguoimua1', 'Người Mua 1', { hue: 260 }); mk('nguoiban1', 'Người Bán 1', { hue: 180 });
  const H = 3600000;
  const add = (s, o) => {
    const L = {
      id: rid(), lot: db.seq.lot++, sellerId: s.id, mode: 'fixed', status: 'active', images: [], proofs: [], defects: [], location: 'TP. Hồ Chí Minh', shipping: 'both',
      price: 0, startPrice: 0, currentBid: 0, bidCount: 0, topBidderId: '', maxes: {}, step: 0, buyNow: 0, reserve: 0, acceptsOffers: true, views: Math.floor(Math.random() * 300), createdAt: now() - Math.floor(Math.random() * 40) * H, ...o,
    };
    if (L.mode === 'auction') { L.step = L.step || stepFor(L.startPrice); L.endsAt = now() + o.hours * H; L.startedAt = now(); L.botLimit = o.botLimit || Math.round(L.startPrice * 1.4 / 10000) * 10000; delete L.hours; }
    db.listings[L.id] = L; return L;
  };
  add(s1, { title: 'iPhone 14 Pro 128GB Tím (like new)', category: 'phone', condition: 'like', mode: 'auction', startPrice: 8000000, buyNow: 14500000, reserve: 11000000, hours: 6, art: { icon: 'phone', hue: 270 }, location: 'Quận 3, TP.HCM',
    desc: 'Máy dùng 1 năm, luôn dán cường lực và ốp lưng. Face ID, camera, loa, sạc đều hoạt động tốt. Fullbox, cáp zin. Đã sạc 312 lần.', defects: ['Trầy xước nhẹ ở viền thép (chụp cận trong ảnh)', 'Pin còn 89%'],
    proofs: [{ label: 'Hóa đơn mua hàng', text: 'Mua tại FPT Shop 03/2023, 28.990.000đ, giữ nguyên hóa đơn điện tử.' }, { label: 'IMEI', text: 'IMEI check trên trang Apple: máy chính hãng VN/A, đã hết bảo hành.' }] });
  add(s1, { title: 'MacBook Air M1 8GB/256GB bạc', category: 'laptop', condition: 'good', mode: 'fixed', price: 12900000, art: { icon: 'laptop', hue: 215 }, acceptsOffers: true,
    desc: 'Máy chạy mượt, chưa từng sửa chữa, đã cài sạch macOS mới nhất. Kèm sạc zin 30W và túi chống sốc.', defects: ['Bản lề hơi lỏng khi mở góc rộng', 'Móp nhẹ ở góc dưới bên phải', 'Chu kỳ sạc 187 lần'],
    proofs: [{ label: 'Hóa đơn', text: 'Mua Apple Store Online 12/2021, có hóa đơn và số serial khớp.' }, { label: 'Kiểm tra phần cứng', text: 'Đã chạy Apple Diagnostics, kết quả không lỗi (có video).' }] });
  add(s2, { title: 'Fujifilm X-T30 + kit 18-55mm', category: 'camera', condition: 'good', mode: 'auction', startPrice: 9500000, hours: 26, art: { icon: 'camera', hue: 40 }, location: 'Quận Ba Đình, Hà Nội',
    desc: 'Máy chụp khoảng 9.000 shot, cảm biến sạch, màn hình không xước. Kèm 2 pin, sạc, dây đeo, thẻ nhớ 64GB.', defects: ['Có vết bụi nhỏ trong kính ngắm', 'Núm xoay ISO hơi chặt'],
    proofs: [{ label: 'Số shot', text: 'Shutter count 9.2k kiểm tra bằng phần mềm, có ảnh chụp màn hình.' }, { label: 'Nguồn gốc', text: 'Mua chính hãng Fujifilm VN 2022, còn phiếu bảo hành giấy.' }] });
  add(s2, { title: 'Casio G-Shock GA-2100 CasiOak đen', category: 'watch', condition: 'like', mode: 'fixed', price: 1850000, art: { icon: 'watch', hue: 190 }, acceptsOffers: true,
    desc: 'Đồng hồ chính hãng Casio, đeo vài lần. Kèm hộp, sách hướng dẫn.', defects: ['Có một vết xước mờ trên mặt kính'], proofs: [{ label: 'Tem bảo hành', text: 'Còn tem bảo hành Anh Khuê đến 2027.' }] });
  add(s4, { title: 'Nike Air Jordan 1 Low size 42 (đã check legit)', category: 'fashion', condition: 'good', mode: 'auction', startPrice: 1500000, hours: 3, art: { icon: 'shoe', hue: 5 }, location: 'Quận 1, TP.HCM',
    desc: 'Giày mang khoảng 10 lần, vệ sinh sạch, đế còn gai. Kèm hộp gốc.', defects: ['Nếp gấp nhẹ ở mũi giày', 'Đế hơi ngả vàng'], proofs: [{ label: 'Check legit', text: 'Đã check legit bởi 2 nhóm chuyên, mã SKU và tem trong lưỡi gà khớp.' }] });
  add(s3, { title: 'Túi Coach Tabby 26 da thật', category: 'fashion', condition: 'good', mode: 'fixed', price: 3200000, art: { icon: 'bag', hue: 25 }, acceptsOffers: true, location: 'Đà Nẵng',
    desc: 'Túi da thật, khoá vàng còn sáng, lót trong sạch. Đi kèm dustbag.', defects: ['Mòn nhẹ ở 4 góc túi', 'Quai có vết nhăn da'], proofs: [{ label: 'Mã sản phẩm', text: 'Ảnh mã serial bên trong túi, tra cứu khớp mẫu Tabby 26.' }] });
  add(s1, { title: 'PlayStation 5 Slim bản ổ đĩa + 2 tay cầm', category: 'game', condition: 'good', mode: 'fixed', price: 11500000, art: { icon: 'gamepad', hue: 235 }, acceptsOffers: true,
    desc: 'Máy dùng 8 tháng, kèm 2 tay cầm DualSense, 3 đĩa game, cáp HDMI. Chạy êm, không treo.', defects: ['Một tay cầm bị drift nhẹ ở cần analog trái'], proofs: [{ label: 'Hóa đơn', text: 'Mua tại Phong Vũ 02/2026, có phiếu bảo hành điện tử đến 02/2027.' }] });
  add(s2, { title: 'Sony WH-1000XM4 chống ồn', category: 'audio', condition: 'good', mode: 'auction', startPrice: 2200000, hours: 12, art: { icon: 'headphones', hue: 300 },
    desc: 'Tai nghe chống ồn chủ động, pin trâu, kết nối đa điểm. Kèm hộp, cáp sạc, cáp 3.5mm.', defects: ['Đệm tai hơi mòn bề mặt', 'Có tiếng lạch cạch nhỏ khi gập'], proofs: [{ label: 'Bảo hành', text: 'Còn bảo hành Sony 4 tháng, hóa đơn bán lẻ kèm theo.' }] });
  add(s3, { title: 'Ghế công thái học Herman Miller Aeron size B', category: 'home', condition: 'good', mode: 'auction', startPrice: 6000000, hours: 48, art: { icon: 'chair', hue: 160 }, location: 'Quận 7, TP.HCM',
    desc: 'Ghế thanh lý văn phòng, lưới còn căng, chỉnh được đầy đủ tay, lưng, độ nghiêng. Bảo trì piston mới.', defects: ['Tay ghế có vài vết trầy', 'Bánh xe đã thay mới, không phải zin'], proofs: [{ label: 'Nguồn gốc', text: 'Thanh lý từ văn phòng công ty, có biên bản thanh lý.' }] });
  add(s3, { title: 'Harry Potter trọn bộ 7 tập bìa cứng (NXB Trẻ)', category: 'book', condition: 'good', mode: 'fixed', price: 1700000, art: { icon: 'book', hue: 345 }, acceptsOffers: true,
    desc: 'Bộ bìa cứng đầy đủ 7 tập, giấy không ố, gáy sách tốt. Đã bọc nilon.', defects: ['Tập 3 có một trang bị gấp góc'], proofs: [{ label: 'Ảnh ISBN', text: 'Ảnh ISBN từng tập để đối chiếu bản in.' }] });
  add(s4, { title: 'Xe đạp fixed gear Giant (size M)', category: 'sport', condition: 'fair', mode: 'fixed', price: 4300000, art: { icon: 'bike', hue: 90 }, acceptsOffers: true, location: 'Cầu Giấy, Hà Nội',
    desc: 'Khung nhôm nhẹ, đã thay yên và tay lái mới. Phanh trước hoạt động tốt, chạy phố rất êm.', defects: ['Sơn khung trầy ở ống ngang', 'Lốp sau mòn ~60%'], proofs: [{ label: 'Nguồn gốc', text: 'Mua mới tại Giant Store 2023, còn hóa đơn.' }] });
  add(s1, { title: 'Guitar Yamaha F310 kèm bao + capo', category: 'music', condition: 'good', mode: 'auction', startPrice: 1100000, hours: 20, art: { icon: 'guitar', hue: 55 },
    desc: 'Đàn acoustic cho người mới tập, âm thanh ấm, cần thẳng, đã thay dây mới.', defects: ['Trầy nhỏ ở mặt lưng đàn'], proofs: [{ label: 'Kiểm tra cần đàn', text: 'Cần đàn thẳng, không cong vênh, có ảnh nhìn dọc cần.' }] });
  add(s1, { title: 'iPad Pro 11" M2 128GB + Apple Pencil 2', category: 'laptop', condition: 'like', mode: 'auction', startPrice: 13000000, hours: 9, art: { icon: 'tablet', hue: 250 }, location: 'Quận Hải Châu, Đà Nẵng',
    desc: 'Máy dùng nhẹ, luôn có ốp. Kèm Pencil 2, sạc, cáp. Đã reset sẵn sàng bàn giao.', defects: ['Pencil có một vết xước nhỏ ở thân'], proofs: [{ label: 'Hóa đơn', text: 'Mua tại CellphoneS 10/2023, kèm bảo hành điện tử.' }] });
  add(s3, { title: 'LEGO Star Wars Millennium Falcon 75257 (nguyên seal)', category: 'collect', condition: 'new', mode: 'auction', startPrice: 2800000, hours: 30, art: { icon: 'box', hue: 50 }, location: 'TP. Thủ Đức',
    desc: 'Bộ lắp ráp sưu tầm, hộp nguyên seal nhà máy, góc hộp đẹp. Kèm hóa đơn mua từ Lego Store.', defects: ['Hộp có một nếp móp nhỏ ở góc dưới'], proofs: [{ label: 'Hóa đơn', text: 'Hóa đơn mua Lego Certified Store 2024.' }] });

  const g = (name, desc, vipOnly, hue, msgs) => {
    const grp = { id: rid(), name, desc, vipOnly, hue, members: [], messages: [], createdBy: admin.id };
    db.groups[grp.id] = grp; msgs.forEach(([un, text], i) => grp.messages.push({ id: rid(), userId: byUsername(un).id, text, at: now() - (msgs.length - i) * 420000, system: false })); return grp;
  };
  g('Cộng đồng Bid Master', 'Nhóm chung cho mọi thành viên: hỏi đáp, báo kèo, chia sẻ kinh nghiệm săn đồ.', false, 32, [['minhanh_store', 'Chào cả nhà, tuần này shop có thêm vài món Apple đấu giá giá khởi điểm thấp nhé.'], ['bot_ha', 'Mình vừa thắng chiếc tai nghe hôm qua, giá hời thật.'], ['hung_camera', 'Nhớ xem mục Minh chứng trước khi đặt giá để tránh hàng không rõ nguồn gốc.']]);
  g('Công nghệ cũ & Deal hời', 'Trao đổi điện thoại, laptop, máy ảnh cũ: cách soi lỗi và mặc cả cho đúng.', false, 210, [['minhanh_store', 'Soi pin trước tiên, dưới 85% thì nên xin giảm giá.'], ['bot_bao', 'Mình hay chụp màn hình Settings > Battery để làm bằng chứng deal giá.']]);
  g('Săn hàng hiệu VIP', 'Nhóm riêng cho thành viên VIP: kèo hàng hiệu, đồng hồ, túi xách được kiểm định.', true, 330, [['lan_vintage', 'Chào các VIP, tối nay có một lô túi vintage được kiểm định.'], ['bot_huy', 'Mình đã canh sẵn phiên đồng hồ, ai quan tâm báo mình nhé.']]);
  g('Sưu tầm & Đồ hiếm VIP', 'Nhóm VIP dành cho dân sưu tầm: Lego, mô hình, sách quý, đồ vintage.', true, 50, [['lan_vintage', 'Bộ Millennium Falcon nguyên seal là món hiếm tháng này.'], ['bot_ha', 'Nhớ đặt giá tối đa để hệ thống tự nâng giúp nhé.']]);
  save();
}

/* ---------- HTTP ---------- */
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function getCookie(req, name) { const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '=')); return m ? decodeURIComponent(m.slice(name.length + 1)) : ''; }
function sessionUser(req) { const t = getCookie(req, 'sid'); const s = t && db.sessions[t]; if (!s) return null; const u = db.users[s.userId]; return u && !u.banned ? u : null; }
function send(res, code, obj, headers = {}) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(b); }
function readBody(req, limit = 8e6) {
  return new Promise((ok, bad) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { bad(httpErr(413, 'Dữ liệu gửi lên quá lớn')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!chunks.length) return ok({}); try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { bad(httpErr(400, 'Dữ liệu không hợp lệ')); } });
  });
}
const attempts = new Map();
function limited(ip, max = 25) { const t = now(); const a = (attempts.get(ip) || []).filter((x) => t - x < 60000); a.push(t); attempts.set(ip, a); return a.length > max; }
const need = (u) => { if (!u) throw httpErr(401, 'Vui lòng đăng nhập'); return u; };
const needAdmin = (u) => { if (!need(u) || u.role !== 'admin') throw httpErr(403, 'Chỉ chủ sàn mới dùng được chức năng này'); return u; };

route('GET', '/api/meta', (c) => ({ cats: CATS, conds: CONDS, icons: ICONS, now: now() }));

route('POST', '/api/register', async (c) => {
  if (limited(c.ip)) throw httpErr(429, 'Thử quá nhiều lần, vui lòng đợi một phút');
  const un = clip(c.body.username, 24).toLowerCase(), name = clip(c.body.name, 40), pw = String(c.body.password || '');
  if (!/^[a-z0-9_.]{3,24}$/.test(un)) throw httpErr(400, 'Tên đăng nhập 3-24 ký tự, chỉ gồm chữ thường không dấu, số, dấu _ hoặc .');
  if (name.length < 2) throw httpErr(400, 'Tên hiển thị tối thiểu 2 ký tự');
  if (pw.length < 6) throw httpErr(400, 'Mật khẩu tối thiểu 6 ký tự');
  if (byUsername(un)) throw httpErr(409, 'Tên đăng nhập đã có người dùng');
  const u = mkUser(un, name, pw); return startSession(c, u);
});
function startSession(c, u) {
  const tok = crypto.randomBytes(24).toString('hex'); db.sessions[tok] = { userId: u.id, at: now() }; save();
  const secure = c.req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  c.headers['Set-Cookie'] = `sid=${tok}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${secure}`;
  return { user: me(u) };
}
route('POST', '/api/login', async (c) => {
  if (limited(c.ip)) throw httpErr(429, 'Thử quá nhiều lần, vui lòng đợi một phút');
  const u = byUsername(clip(c.body.username, 24));
  if (!u || hashPw(String(c.body.password || ''), u.salt) !== u.hash) throw httpErr(401, 'Sai tên đăng nhập hoặc mật khẩu');
  if (u.banned) throw httpErr(403, 'Tài khoản đã bị khoá bởi chủ sàn');
  return startSession(c, u);
});
route('POST', '/api/logout', (c) => { const t = getCookie(c.req, 'sid'); delete db.sessions[t]; save(); c.headers['Set-Cookie'] = 'sid=; Path=/; Max-Age=0'; return { ok: true }; });

function counts(u) {
  const notifs = db.notifs.filter((n) => n.userId === u.id && !n.read).length;
  let msgs = 0;
  for (const t of Object.values(db.threads)) if (t.buyerId === u.id || t.sellerId === u.id) { const r = (t.readAt || {})[u.id] || 0; msgs += t.messages.filter((m) => m.at > r && m.from && m.from !== u.id).length; }
  return { notifs, msgs };
}
function me(u) { return { ...pub(u), vipUntil: u.vipUntil || 0, counts: counts(u), isAdmin: u.role === 'admin' }; }
route('GET', '/api/me', (c) => ({ user: c.user ? me(c.user) : null, now: now() }));
route('PATCH', '/api/me', (c) => {
  const u = need(c.user);
  if (c.body.name != null) { const n = clip(c.body.name, 40); if (n.length < 2) throw httpErr(400, 'Tên hiển thị tối thiểu 2 ký tự'); u.name = n; }
  if (c.body.bio != null) u.bio = clip(c.body.bio, 240);
  save(); return { user: me(u) };
});
route('POST', '/api/password', (c) => {
  const u = need(c.user);
  if (hashPw(String(c.body.old || ''), u.salt) !== u.hash) throw httpErr(400, 'Mật khẩu hiện tại không đúng');
  if (String(c.body.password || '').length < 6) throw httpErr(400, 'Mật khẩu mới tối thiểu 6 ký tự');
  u.salt = crypto.randomBytes(8).toString('hex'); u.hash = hashPw(c.body.password, u.salt); save(); return { ok: true };
});
route('POST', '/api/vip', (c) => {
  const u = need(c.user); const plan = c.body.plan === 'year' ? 365 : 30;
  u.vipUntil = Math.max(u.vipUntil || 0, now()) + plan * 86400000; save();
  notify(u.id, 'Bạn đã trở thành thành viên VIP. Các nhóm VIP đã mở khoá.', '#/groups'); return { user: me(u) };
});

route('GET', '/api/users/:id', (c) => {
  const u = db.users[c.params.id]; if (!u) throw httpErr(404, 'Không tìm thấy người dùng');
  const items = Object.values(db.listings).filter((L) => L.sellerId === u.id && L.status === 'active').map((L) => summary(L, c.user));
  const reviews = Object.values(db.orders).filter((o) => o.sellerId === u.id && o.review).sort((a, b) => b.review.at - a.review.at).slice(0, 20)
    .map((o) => ({ rating: o.review.rating, text: o.review.text, at: o.review.at, by: pub(db.users[o.buyerId]).name, item: db.listings[o.listingId]?.title || '' }));
  const sold = Object.values(db.orders).filter((o) => o.sellerId === u.id).length;
  return { user: pub(u), items, reviews, sold };
});

/* --- upload --- */
route('POST', '/api/upload', (c) => {
  need(c.user);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.data || ''));
  if (!m) throw httpErr(400, 'Chỉ nhận ảnh JPG, PNG hoặc WebP');
  const buf = Buffer.from(m[2], 'base64'); if (buf.length > 3e6) throw httpErr(413, 'Ảnh quá lớn (tối đa 3MB)');
  const id = rid() + rid(); const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  fs.writeFileSync(path.join(UP_DIR, id + '.' + ext), buf); return { id: id + '.' + ext };
});
const validImg = (id) => typeof id === 'string' && /^[a-f0-9]{24}\.(jpg|png|webp)$/.test(id) && fs.existsSync(path.join(UP_DIR, id));

/* --- listings --- */
route('GET', '/api/listings', (c) => {
  const q = c.query; let arr = Object.values(db.listings);
  const status = q.get('status') || 'active';
  if (status !== 'all') arr = arr.filter((L) => (status === 'active' ? L.status === 'active' : L.status === status));
  if (q.get('seller')) arr = arr.filter((L) => L.sellerId === q.get('seller'));
  if (q.get('cat')) arr = arr.filter((L) => L.category === q.get('cat'));
  if (q.get('mode')) arr = arr.filter((L) => L.mode === q.get('mode'));
  if (q.get('q')) { const k = q.get('q').toLowerCase(); arr = arr.filter((L) => (L.title + ' ' + L.desc + ' ' + L.lot).toLowerCase().includes(k)); }
  if (q.get('min')) arr = arr.filter((L) => listingPrice(L) >= int(q.get('min')));
  if (q.get('max')) arr = arr.filter((L) => listingPrice(L) <= int(q.get('max')));
  if (q.get('watch') && c.user) arr = arr.filter((L) => (db.watch[c.user.id] || []).includes(L.id));
  if (q.get('bidding') && c.user) arr = arr.filter((L) => db.bids.some((b) => b.listingId === L.id && b.userId === c.user.id));
  const sort = q.get('sort') || 'ending';
  const key = { ending: (a, b) => (a.mode === 'auction' ? a.endsAt : 9e15) - (b.mode === 'auction' ? b.endsAt : 9e15), newest: (a, b) => b.createdAt - a.createdAt, low: (a, b) => listingPrice(a) - listingPrice(b), high: (a, b) => listingPrice(b) - listingPrice(a), hot: (a, b) => b.bidCount - a.bidCount }[sort] || null;
  if (key) arr.sort(key);
  return { items: arr.slice(0, 200).map((L) => summary(L, c.user)), total: arr.length };
});
route('GET', '/api/listings/:id', (c) => {
  const L = db.listings[c.params.id]; if (!L) throw httpErr(404, 'Không tìm thấy món đồ');
  L.views++; save(); return { item: detail(L, c.user) };
});
function cleanListing(b, L) {
  const out = {};
  const title = clip(b.title, 120); if (title.length < 4) throw httpErr(400, 'Tiêu đề tối thiểu 4 ký tự');
  out.title = title;
  out.desc = clip(b.desc, 4000); if (out.desc.length < 10) throw httpErr(400, 'Mô tả tối thiểu 10 ký tự');
  out.defects = (Array.isArray(b.defects) ? b.defects : []).map((d) => clip(d, 200)).filter(Boolean).slice(0, 10);
  out.proofs = (Array.isArray(b.proofs) ? b.proofs : []).slice(0, 6).map((p) => ({ label: clip(p.label, 60), text: clip(p.text, 400), img: validImg(p.img) ? p.img : '' })).filter((p) => p.label || p.text || p.img);
  return out;
}
route('POST', '/api/listings', (c) => {
  const u = need(c.user); const b = c.body;
  const L = { id: rid(), lot: db.seq.lot++, sellerId: u.id, status: 'active', createdAt: now(), views: 0, bidCount: 0, currentBid: 0, topBidderId: '', maxes: {}, ...cleanListing(b) };
  if (!CATS.some((x) => x[0] === b.category)) throw httpErr(400, 'Hãy chọn danh mục');
  if (!CONDS.some((x) => x[0] === b.condition)) throw httpErr(400, 'Hãy chọn tình trạng');
  L.category = b.category; L.condition = b.condition;
  L.images = (Array.isArray(b.images) ? b.images : []).filter(validImg).slice(0, 8);
  L.art = { icon: ICONS.includes(b.icon) ? b.icon : 'box', hue: Math.floor(Math.random() * 360) };
  L.location = clip(b.location, 80) || 'Việt Nam';
  L.shipping = ['ship', 'meet', 'both'].includes(b.shipping) ? b.shipping : 'both';
  L.mode = b.mode === 'auction' ? 'auction' : 'fixed';
  if (L.mode === 'auction') {
    L.startPrice = int(b.startPrice); if (L.startPrice < 1000 || L.startPrice > 1e11) throw httpErr(400, 'Giá khởi điểm không hợp lệ (tối thiểu 1.000đ)');
    L.step = int(b.step) || stepFor(L.startPrice); if (L.step < 1000) throw httpErr(400, 'Bước giá tối thiểu 1.000đ');
    L.reserve = int(b.reserve); if (L.reserve && L.reserve < L.startPrice) throw httpErr(400, 'Giá sàn phải lớn hơn hoặc bằng giá khởi điểm');
    L.buyNow = int(b.buyNow); if (L.buyNow && L.buyNow <= L.startPrice) throw httpErr(400, 'Giá mua ngay phải lớn hơn giá khởi điểm');
    const mins = int(b.durationMin); if (![5, 60, 360, 1440, 4320, 10080].includes(mins)) throw httpErr(400, 'Thời gian đấu giá không hợp lệ');
    L.endsAt = now() + mins * 60000; L.startedAt = now(); L.acceptsOffers = false;
  } else {
    L.price = int(b.price); if (L.price < 1000 || L.price > 1e11) throw httpErr(400, 'Giá bán không hợp lệ (tối thiểu 1.000đ)');
    L.acceptsOffers = b.acceptsOffers !== false;
  }
  db.listings[L.id] = L; save(); emit('listing', { id: L.id });
  return { item: detail(L, u) };
});
route('PATCH', '/api/listings/:id', (c) => {
  const u = need(c.user); const L = db.listings[c.params.id]; if (!L) throw httpErr(404, 'Không tìm thấy món đồ');
  if (L.sellerId !== u.id && u.role !== 'admin') throw httpErr(403, 'Bạn không phải người bán món này');
  if (L.status !== 'active') throw httpErr(400, 'Món đồ đã đóng, không thể sửa');
  if (L.mode === 'auction' && L.bidCount > 0) throw httpErr(400, 'Phiên đã có người đặt giá, không thể sửa');
  Object.assign(L, cleanListing({ ...L, ...c.body }, L));
  if (L.mode === 'fixed') { if (c.body.price != null) { const p = int(c.body.price); if (p < 1000) throw httpErr(400, 'Giá bán không hợp lệ'); L.price = p; } if (c.body.acceptsOffers != null) L.acceptsOffers = !!c.body.acceptsOffers; }
  save(); emit('listing', { id: L.id }); return { item: detail(L, u) };
});
route('DELETE', '/api/listings/:id', (c) => {
  const u = need(c.user); const L = db.listings[c.params.id]; if (!L) throw httpErr(404, 'Không tìm thấy món đồ');
  if (L.sellerId !== u.id && u.role !== 'admin') throw httpErr(403, 'Bạn không phải người bán món này');
  if (L.status !== 'active') throw httpErr(400, 'Món đồ đã đóng');
  if (L.mode === 'auction' && L.bidCount > 0 && u.role !== 'admin') throw httpErr(400, 'Phiên đã có người đặt giá nên không thể huỷ');
  L.status = 'cancelled'; L.closedAt = now();
  if (L.topBidderId) notify(L.topBidderId, `Phiên "${L.title}" đã bị huỷ bởi ${u.role === 'admin' ? 'chủ sàn' : 'người bán'}.`, '#/item/' + L.id);
  save(); emit('listing', { id: L.id }); return { ok: true };
});
route('POST', '/api/listings/:id/bid', (c) => {
  const u = need(c.user); const L = db.listings[c.params.id]; if (!L) throw httpErr(404, 'Không tìm thấy món đồ');
  const r = placeBid(L, u, c.body.amount, c.body.max); return { ...r, item: detail(L, u) };
});
route('POST', '/api/listings/:id/buy', (c) => {
  const u = need(c.user); const L = db.listings[c.params.id]; if (!L) throw httpErr(404, 'Không tìm thấy món đồ');
  if (L.status !== 'active') throw httpErr(400, 'Món đồ không còn khả dụng');
  if (L.sellerId === u.id) throw httpErr(400, 'Bạn không thể mua món đồ của chính mình');
  let price;
  if (L.mode === 'fixed') price = L.price;
  else { if (!L.buyNow) throw httpErr(400, 'Phiên này không có giá mua ngay'); if (L.currentBid >= L.buyNow) throw httpErr(400, 'Giá hiện tại đã chạm giá mua ngay'); price = L.buyNow; }
  const prev = L.topBidderId; markSold(L, u.id, price, L.mode === 'fixed' ? 'mua ngay' : 'mua ngay trong phiên đấu giá');
  if (prev && prev !== u.id) notify(prev, `Phiên "${L.title}" đã kết thúc vì có người mua ngay.`, '#/item/' + L.id);
  return { item: detail(L, u) };
});
route('POST', '/api/listings/:id/watch', (c) => {
  const u = need(c.user); const a = (db.watch[u.id] = db.watch[u.id] || []); const i = a.indexOf(c.params.id);
  if (i >= 0) a.splice(i, 1); else a.push(c.params.id); save(); return { watching: i < 0 };
});

/* --- chat / deal giá --- */
function threadView(t, u) {
  const L = db.listings[t.listingId];
  return { id: t.id, listing: L ? { id: L.id, title: L.title, status: L.status, mode: L.mode, price: listingPrice(L), acceptsOffers: !!L.acceptsOffers, art: L.art, image: L.images[0] || '', defects: L.defects, finalPrice: L.finalPrice || 0, lot: L.lot } : null,
    buyer: pub(db.users[t.buyerId]), seller: pub(db.users[t.sellerId]), sellerOnline: isOnline(t.sellerId), buyerOnline: isOnline(t.buyerId) };
}
const threadFor = (u, id) => { const t = db.threads[id]; if (!t) throw httpErr(404, 'Không tìm thấy cuộc trò chuyện'); if (t.buyerId !== u.id && t.sellerId !== u.id && u.role !== 'admin') throw httpErr(403, 'Bạn không thuộc cuộc trò chuyện này'); return t; };
route('GET', '/api/threads', (c) => {
  const u = need(c.user);
  const list = Object.values(db.threads).filter((t) => t.buyerId === u.id || t.sellerId === u.id).sort((a, b) => b.lastAt - a.lastAt).map((t) => {
    const last = t.messages[t.messages.length - 1]; const r = (t.readAt || {})[u.id] || 0;
    const other = t.buyerId === u.id ? t.sellerId : t.buyerId;
    return { ...threadView(t, u), other: pub(db.users[other]), otherOnline: isOnline(other), lastAt: t.lastAt, unread: t.messages.filter((m) => m.at > r && m.from && m.from !== u.id).length,
      last: last ? (last.type === 'offer' ? `Đề nghị giá ${fmt(last.offer.price)}` : last.text.slice(0, 80)) : '' };
  });
  return { items: list };
});
route('POST', '/api/threads', (c) => {
  const u = need(c.user); const L = db.listings[c.body.listingId]; if (!L) throw httpErr(404, 'Không tìm thấy món đồ');
  if (L.sellerId === u.id) throw httpErr(400, 'Bạn là người bán món này');
  let t = Object.values(db.threads).find((x) => x.listingId === L.id && x.buyerId === u.id);
  if (!t) { t = { id: rid(), listingId: L.id, buyerId: u.id, sellerId: L.sellerId, messages: [], lastAt: now(), readAt: {} }; db.threads[t.id] = t; threadPost(t, '', { type: 'system', text: 'Cuộc trò chuyện về món đồ này đã bắt đầu. Hãy hỏi kỹ tình trạng và dùng nút "Soi lỗi & ra giá" khi muốn deal.' }); notify(L.sellerId, `${u.name} muốn trao đổi về "${L.title}".`, '#/chat/' + t.id); }
  return { id: t.id };
});
route('GET', '/api/threads/:id', (c) => {
  const u = need(c.user); const t = threadFor(u, c.params.id);
  if (t.buyerId === u.id || t.sellerId === u.id) { t.readAt = t.readAt || {}; t.readAt[u.id] = now(); save(); emit('notif', {}, [u.id]); }
  return { thread: threadView(t, u), messages: t.messages.slice(-200), me: u.id };
});
route('POST', '/api/threads/:id/messages', (c) => {
  const u = need(c.user); const t = threadFor(u, c.params.id);
  if (t.buyerId !== u.id && t.sellerId !== u.id) throw httpErr(403, 'Chỉ người trong cuộc mới nhắn được');
  const L = db.listings[t.listingId]; const other = t.buyerId === u.id ? t.sellerId : t.buyerId;
  let msg;
  if (c.body.offer) {
    if (!L || L.status !== 'active') throw httpErr(400, 'Món đồ không còn để deal');
    if (L.mode !== 'fixed' || !L.acceptsOffers) throw httpErr(400, 'Món đồ này không nhận ra giá (đấu giá hoặc người bán tắt deal)');
    const price = int(c.body.offer.price); if (price < 1000) throw httpErr(400, 'Giá đề nghị không hợp lệ');
    if (price > L.price * 3) throw httpErr(400, 'Giá đề nghị quá cao so với giá niêm yết');
    for (const m of t.messages) if (m.type === 'offer' && m.offer.status === 'pending') m.offer.status = 'withdrawn';
    const defects = (Array.isArray(c.body.offer.defects) ? c.body.offer.defects : []).map((d) => clip(d, 200)).filter(Boolean).slice(0, 10);
    msg = threadPost(t, u.id, { type: 'offer', offer: { price, defects, note: clip(c.body.offer.note, 400), status: 'pending' } });
    notify(other, `${u.name} đề nghị ${fmt(price)} cho "${L.title}".`, '#/chat/' + t.id);
  } else {
    const text = clip(c.body.text, 1500); if (!text) throw httpErr(400, 'Tin nhắn trống');
    msg = threadPost(t, u.id, { type: 'text', text });
    notify(other, `${u.name}: ${text.slice(0, 60)}`, '#/chat/' + t.id);
  }
  botRespond(t, L, u, msg); return { message: msg };
});
route('POST', '/api/threads/:id/offers/:mid', (c) => {
  const u = need(c.user); const t = threadFor(u, c.params.id);
  const m = t.messages.find((x) => x.id === c.params.mid && x.type === 'offer'); if (!m) throw httpErr(404, 'Không tìm thấy đề nghị');
  if (m.from === u.id) throw httpErr(400, 'Bạn không thể phản hồi đề nghị của chính mình');
  if (m.offer.status !== 'pending') throw httpErr(400, 'Đề nghị này đã được xử lý');
  const L = db.listings[t.listingId]; if (!L || L.status !== 'active') throw httpErr(400, 'Món đồ không còn khả dụng');
  const other = m.from;
  const act = c.body.action;
  if (act === 'accept') {
    m.offer.status = 'accepted';
    threadPost(t, u.id, { type: 'text', text: `Mình đồng ý mức ${fmt(m.offer.price)}.` });
    markSold(L, t.buyerId, m.offer.price, 'chốt deal');
  } else if (act === 'decline') {
    m.offer.status = 'declined'; threadPost(t, u.id, { type: 'text', text: 'Mình xin phép từ chối mức này.' }); notify(other, `Đề nghị ${fmt(m.offer.price)} cho "${L.title}" bị từ chối.`, '#/chat/' + t.id);
  } else if (act === 'counter') {
    const price = int(c.body.price); if (price < 1000) throw httpErr(400, 'Giá phản hồi không hợp lệ');
    m.offer.status = 'countered';
    threadPost(t, u.id, { type: 'offer', offer: { price, defects: [], note: clip(c.body.note, 400), status: 'pending' } });
    notify(other, `${u.name} phản hồi ${fmt(price)} cho "${L.title}".`, '#/chat/' + t.id);
    botRespondCounter(t, L, u, price);
  } else throw httpErr(400, 'Hành động không hợp lệ');
  save(); emit('thread', { id: t.id }, [t.buyerId, t.sellerId]); return { ok: true };
});
function botRespondCounter(t, L, human, price) { // bot mua phản hồi khi người bán thật trả giá
  const buyer = db.users[t.buyerId]; if (!buyer || !buyer.bot) return;
  setTimeout(() => { if (L.status !== 'active') return; const last = t.messages[t.messages.length - 1]; if (last.type === 'offer' && last.offer.status === 'pending') { last.offer.status = 'accepted'; threadPost(t, buyer.id, { type: 'text', text: 'Ok, mình đồng ý.' }); markSold(L, buyer.id, price, 'chốt deal'); } }, 2000);
}

/* --- thông báo --- */
route('GET', '/api/notifs', (c) => { const u = need(c.user); return { items: db.notifs.filter((n) => n.userId === u.id).slice(-60).reverse() }; });
route('POST', '/api/notifs/read', (c) => { const u = need(c.user); db.notifs.forEach((n) => { if (n.userId === u.id) n.read = true; }); save(); return { ok: true }; });

/* --- đơn hàng --- */
const NEXT = { awaiting_payment: { by: 'buyer', to: 'paid', label: 'Thanh toán' }, paid: { by: 'seller', to: 'shipped', label: 'Đã gửi hàng' }, shipped: { by: 'buyer', to: 'done', label: 'Đã nhận hàng' } };
function orderView(o, u) {
  const L = db.listings[o.listingId]; const n = NEXT[o.status];
  return { id: o.id, status: o.status, price: o.price, createdAt: o.createdAt, history: o.history, review: o.review, role: o.buyerId === u.id ? 'buyer' : 'seller',
    item: L ? { id: L.id, title: L.title, art: L.art, image: L.images[0] || '', lot: L.lot } : null, buyer: pub(db.users[o.buyerId]), seller: pub(db.users[o.sellerId]),
    canAdvance: !!(n && ((n.by === 'buyer' && o.buyerId === u.id) || (n.by === 'seller' && o.sellerId === u.id))), advanceLabel: n ? n.label : '', waitingFor: n && !((n.by === 'buyer' && o.buyerId === u.id) || (n.by === 'seller' && o.sellerId === u.id)) ? n.by : '' };
}
route('GET', '/api/orders', (c) => {
  const u = need(c.user); const all = Object.values(db.orders).sort((a, b) => b.createdAt - a.createdAt);
  return { buying: all.filter((o) => o.buyerId === u.id).map((o) => orderView(o, u)), selling: all.filter((o) => o.sellerId === u.id).map((o) => orderView(o, u)) };
});
route('POST', '/api/orders/:id/advance', (c) => {
  const u = need(c.user); const o = db.orders[c.params.id]; if (!o) throw httpErr(404, 'Không tìm thấy đơn hàng');
  const n = NEXT[o.status]; if (!n) throw httpErr(400, 'Đơn hàng đã hoàn tất');
  if ((n.by === 'buyer' && o.buyerId !== u.id) || (n.by === 'seller' && o.sellerId !== u.id)) throw httpErr(403, 'Chưa tới lượt bạn thao tác');
  o.status = n.to; o.history.push({ s: n.to, at: now() }); save();
  const L = db.listings[o.listingId]; const title = L ? L.title : 'đơn hàng';
  if (n.to === 'paid') notify(o.sellerId, `Người mua đã thanh toán "${title}". Hãy gửi hàng.`, '#/orders');
  if (n.to === 'shipped') notify(o.buyerId, `Người bán đã gửi "${title}".`, '#/orders');
  if (n.to === 'done') notify(o.sellerId, `Giao dịch "${title}" hoàn tất. Tiền sẽ được giải ngân.`, '#/orders');
  return { order: orderView(o, u) };
});
route('POST', '/api/orders/:id/review', (c) => {
  const u = need(c.user); const o = db.orders[c.params.id]; if (!o || o.buyerId !== u.id) throw httpErr(403, 'Chỉ người mua mới đánh giá được');
  if (o.status !== 'done') throw httpErr(400, 'Chỉ đánh giá sau khi nhận hàng'); if (o.review) throw httpErr(400, 'Bạn đã đánh giá rồi');
  const rating = int(c.body.rating); if (rating < 1 || rating > 5) throw httpErr(400, 'Chọn từ 1 đến 5 sao');
  o.review = { rating, text: clip(c.body.text, 400), at: now() }; save(); notify(o.sellerId, `Bạn nhận được đánh giá ${rating} sao.`, '#/u/' + o.sellerId); return { order: orderView(o, u) };
});

/* --- nhóm --- */
function groupView(g, u) {
  const mem = g.members.length + (g.id ? 0 : 0);
  return { id: g.id, name: g.name, desc: g.desc, vipOnly: g.vipOnly, hue: g.hue, members: mem, joined: g.members.includes(u.id) || u.role === 'admin', locked: !canAccessGroup(g, u), last: g.messages.length ? g.messages[g.messages.length - 1].text.slice(0, 70) : '', lastAt: g.messages.length ? g.messages[g.messages.length - 1].at : 0 };
}
route('GET', '/api/groups', (c) => { const u = need(c.user); return { items: Object.values(db.groups).map((g) => groupView(g, u)) }; });
route('GET', '/api/groups/:id', (c) => {
  const u = need(c.user); const g = db.groups[c.params.id]; if (!g) throw httpErr(404, 'Không tìm thấy nhóm');
  if (!canAccessGroup(g, u)) throw httpErr(403, 'Nhóm này dành cho thành viên VIP');
  if (!g.members.includes(u.id) && u.role !== 'admin') throw httpErr(403, 'Hãy tham gia nhóm để xem tin nhắn');
  const ids = new Set(g.messages.map((m) => m.userId)); g.members.forEach((i) => ids.add(i));
  const users = {}; for (const i of ids) { const x = db.users[i]; if (x) users[i] = { ...pub(x), online: isOnline(i) }; }
  return { group: groupView(g, u), messages: g.messages.slice(-150), users, members: g.members.slice(0, 100), me: u.id };
});
route('POST', '/api/groups/:id/join', (c) => {
  const u = need(c.user); const g = db.groups[c.params.id]; if (!g) throw httpErr(404, 'Không tìm thấy nhóm');
  if (!canAccessGroup(g, u)) throw httpErr(403, 'Nhóm này dành cho thành viên VIP');
  if (!g.members.includes(u.id)) { g.members.push(u.id); groupPost(g, u.id, `${u.name} đã tham gia nhóm`, true); }
  return { ok: true };
});
route('POST', '/api/groups/:id/leave', (c) => { const u = need(c.user); const g = db.groups[c.params.id]; if (!g) throw httpErr(404, 'Không tìm thấy nhóm'); g.members = g.members.filter((i) => i !== u.id); save(); emit('group', { id: g.id }); return { ok: true }; });
route('POST', '/api/groups/:id/messages', (c) => {
  const u = need(c.user); const g = db.groups[c.params.id]; if (!g) throw httpErr(404, 'Không tìm thấy nhóm');
  if (!canAccessGroup(g, u)) throw httpErr(403, 'Nhóm này dành cho thành viên VIP');
  if (!g.members.includes(u.id) && u.role !== 'admin') throw httpErr(403, 'Hãy tham gia nhóm trước khi nhắn');
  const text = clip(c.body.text, 1000); if (!text) throw httpErr(400, 'Tin nhắn trống');
  const m = groupPost(g, u.id, text, false);
  if (!u.bot && Math.random() < 0.6) setTimeout(() => { const pool = g.vipOnly ? GROUP_REPLIES.vip : GROUP_REPLIES.default; const bots = ['bot_bao', 'bot_ha', 'bot_huy', 'lan_vintage'].map(byUsername).filter(Boolean); groupPost(g, bots[Math.floor(Math.random() * bots.length)].id, pool[Math.floor(Math.random() * pool.length)], false); }, 2000 + Math.random() * 3000);
  return { message: m };
});

/* --- quản trị --- */
route('GET', '/api/admin/stats', (c) => {
  needAdmin(c.user); const L = Object.values(db.listings);
  return { users: Object.values(db.users).filter((u) => !u.bot).length, vips: Object.values(db.users).filter((u) => u.role !== 'admin' && u.vipUntil > now()).length,
    listings: L.length, active: L.filter((x) => x.status === 'active').length, auctions: L.filter((x) => x.mode === 'auction' && x.status === 'active').length, bids: db.bids.length,
    orders: Object.keys(db.orders).length, revenue: Object.values(db.orders).reduce((s, o) => s + o.price, 0), threads: Object.keys(db.threads).length, online: [...clients.keys()].filter((k) => k !== 'anon').length };
});
route('GET', '/api/admin/users', (c) => { needAdmin(c.user); return { items: Object.values(db.users).filter((u) => u.role !== 'admin').map((u) => ({ ...pub(u), banned: !!u.banned, vipUntil: u.vipUntil || 0, online: isOnline(u.id), bot: !!u.bot })) }; });
route('POST', '/api/admin/users/:id', (c) => {
  needAdmin(c.user); const u = db.users[c.params.id]; if (!u || u.role === 'admin') throw httpErr(404, 'Không tìm thấy người dùng');
  if (c.body.vip === true) u.vipUntil = now() + 365 * 86400000; if (c.body.vip === false) u.vipUntil = 0;
  if (c.body.banned != null) { u.banned = !!c.body.banned; if (u.banned) for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k]; }
  save(); return { ok: true };
});
route('POST', '/api/admin/groups', (c) => {
  needAdmin(c.user); const name = clip(c.body.name, 50); if (name.length < 3) throw httpErr(400, 'Tên nhóm tối thiểu 3 ký tự');
  const g = { id: rid(), name, desc: clip(c.body.desc, 200), vipOnly: !!c.body.vipOnly, hue: Math.floor(Math.random() * 360), members: [], messages: [], createdBy: c.user.id }; db.groups[g.id] = g; save(); return { id: g.id };
});
route('DELETE', '/api/admin/groups/:id', (c) => { needAdmin(c.user); delete db.groups[c.params.id]; save(); emit('group', {}); return { ok: true }; });
route('POST', '/api/admin/reset', (c) => { needAdmin(c.user); const keep = c.user; db = { users: {}, sessions: {}, listings: {}, bids: [], threads: {}, groups: {}, orders: {}, notifs: [], watch: {}, seq: { lot: 1001 } }; seed(); emit('listing', {}); return { ok: true, relogin: true }; });

route('GET', '/api/events', (c) => {
  c.res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  c.res.write('retry: 2000\n\n');
  const key = c.user ? c.user.id : 'anon'; if (!clients.has(key)) clients.set(key, new Set()); clients.get(key).add(c.res);
  const ka = setInterval(() => { try { c.res.write(': ping\n\n'); } catch {} }, 20000);
  c.req.on('close', () => { clearInterval(ka); const s = clients.get(key); if (s) { s.delete(c.res); if (!s.size) clients.delete(key); } emit('presence', {}); });
  emit('presence', {}); return null;
});

function serveStatic(req, res, pathname) {
  if (pathname.startsWith('/uploads/')) {
    const id = pathname.slice(9); if (!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(id)) { res.writeHead(404); return res.end(); }
    return fs.readFile(path.join(UP_DIR, id), (e, b) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME['.' + id.split('.')[1]] || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' }); res.end(b); });
  }
  let f = pathname === '/' ? '/index.html' : pathname;
  if (FLAT && !FLAT_OK.has(f.slice(1))) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang'); }
  const full = path.normalize(path.join(PUBLIC_DIR, f));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (e, b) => {
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(b);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const pathname = decodeURIComponent(url.pathname);
  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  try {
    const r = routes.find((x) => x.method === req.method && x.re.test(pathname));
    if (!r) throw httpErr(404, 'Không tìm thấy API');
    const params = r.re.exec(pathname).groups || {};
    const ctx = { req, res, ip, params, query: url.searchParams, user: sessionUser(req), headers: {}, body: {} };
    if (req.method !== 'GET' && req.method !== 'DELETE') ctx.body = await readBody(req, pathname === '/api/upload' ? 5e6 : 1e6);
    if (ctx.user) ctx.user.lastSeen = now();
    const out = await r.fn(ctx);
    if (out === null) return;
    send(res, 200, out, ctx.headers);
  } catch (e) {
    if (!e.code || typeof e.code !== 'number') { console.error(e); return send(res, 500, { error: 'Lỗi máy chủ, vui lòng thử lại' }); }
    send(res, e.code, { error: e.message });
  }
});

load();
if (!Object.keys(db.users).length) seed();
else { const a = byUsername('admin'); if (a) { a.salt = crypto.randomBytes(8).toString('hex'); a.hash = hashPw(ADMIN_PASSWORD, a.salt); } }
server.listen(PORT, () => console.log(`Bid Master chạy tại http://localhost:${PORT}  (admin / ${ADMIN_PASSWORD === 'admin123' ? 'admin123' : '***'})`));
