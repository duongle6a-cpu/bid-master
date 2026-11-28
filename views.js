'use strict';
/* Bid Master – trang chi tiết món đồ (đặt giá / mua ngay / soi lỗi & ra giá) và form đăng bán */

function moneyInput(val, onchange, attrs = {}) {
  const inp = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', ...attrs });
  const f = (n) => (n ? new Intl.NumberFormat('vi-VN').format(n) : '');
  const get = () => parseInt(inp.value.replace(/\D/g, '') || '0', 10);
  inp.value = f(val);
  inp.addEventListener('input', () => { const n = get(); inp.value = f(n); onchange && onchange(n); });
  const wrap = h('div', { class: 'money' }, inp);
  wrap.get = get; wrap.set = (n) => { inp.value = f(n); onchange && onchange(n); }; wrap.input = inp;
  return wrap;
}
function resizeImage(file, max = 1100) {
  return new Promise((ok, bad) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.82)); };
    img.onerror = () => bad(new Error('Không đọc được ảnh này, hãy chọn file JPG hoặc PNG')); img.src = url;
  });
}
async function uploadImage(file) { const data = await resizeImage(file); return (await api('/api/upload', { method: 'POST', body: { data } })).id; }

async function startChat(listingId) {
  if (!requireLogin()) return;
  const r = await act(null, () => api('/api/threads', { method: 'POST', body: { listingId } })); if (r) location.hash = '#/chat/' + r.id;
}

/* Soi lỗi & ra giá: người mua chọn lỗi đã phát hiện, đề xuất giá, gửi cho người bán */
function openOffer(L, threadId) {
  if (!requireLogin()) return;
  const picked = new Set(); let price = Math.round(L.price * 0.9 / 10000) * 10000;
  const info = h('div', { class: 'small' });
  const inp = moneyInput(price, (n) => { price = n; upd(); }, { 'aria-label': 'Giá đề nghị' });
  const upd = () => { const pct = L.price ? Math.round((1 - price / L.price) * 100) : 0; info.replaceChildren(h('span', { class: 'muted' }, 'Giá niêm yết ' + money(L.price) + ' · '), h('b', { style: { color: pct > 0 ? 'var(--ok)' : 'var(--live)' } }, pct > 0 ? `giảm ${pct}%` : pct === 0 ? 'bằng giá niêm yết' : `cao hơn ${-pct}%`)); };
  const note = h('textarea', { placeholder: 'Ví dụ: Mình đã xem ảnh cận, pin 89% và viền trầy nên xin mức này, mình chuyển khoản ngay…', 'aria-label': 'Ghi chú cho người bán' });
  const extra = h('input', { type: 'text', placeholder: 'Lỗi khác bạn phát hiện qua ảnh/video (nếu có)', maxlength: '150', 'aria-label': 'Lỗi khác' });
  const defs = L.defects || [];
  const quick = h('div', { class: 'quick' }, [5, 10, 15, 20].map((p) => h('button', { type: 'button', class: 'btn sm', onclick: () => inp.set(Math.round(L.price * (1 - p / 100) / 10000) * 10000) }, '-' + p + '%')));
  const body = h('div', { class: 'col' },
    h('div', { class: 'small muted' }, 'Chọn những lỗi người bán đã khai mà bạn muốn dùng làm lý do hạ giá. Người bán sẽ thấy rõ lý do của bạn.'),
    defs.length ? h('div', { class: 'col', style: { gap: '6px' } }, defs.map((d) => { const cb = h('input', { type: 'checkbox', id: 'd' + defs.indexOf(d), onchange: () => { cb.checked ? picked.add(d) : picked.delete(d); } }); return h('label', { class: 'defect', for: cb.id, style: { cursor: 'pointer' } }, cb, h('span', null, d)); })) : h('div', { class: 'defect' }, icon('shield'), 'Người bán không khai báo lỗi nào. Bạn có thể nêu lỗi phát hiện thêm bên dưới.'),
    extra,
    h('div', { class: 'field' }, h('label', null, 'Giá bạn đề nghị'), inp, info, quick),
    h('div', { class: 'field' }, h('label', null, 'Lời nhắn'), note));
  upd();
  const send = h('button', { class: 'btn primary', onclick: async () => {
    if (price < 1000) return toast('Hãy nhập giá đề nghị', 'err');
    const defects = [...picked]; if (extra.value.trim()) defects.push(extra.value.trim());
    const r = await act(send, async () => { const tid = threadId || (await api('/api/threads', { method: 'POST', body: { listingId: L.id } })).id; await api(`/api/threads/${tid}/messages`, { method: 'POST', body: { offer: { price, defects, note: note.value } } }); return tid; });
    if (r) { m.close(); toast('Đã gửi đề nghị cho người bán', 'ok'); if (location.hash !== '#/chat/' + r) location.hash = '#/chat/' + r; }
  } }, icon('send', 'sm'), 'Gửi đề nghị');
  const m = modal({ title: 'Soi lỗi & ra giá', body, actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'Để sau'), send] });
}

/* ---------- Chi tiết món đồ ---------- */
addRoute(/^\/item\/([a-f0-9]+)$/, async (app, m, q, alive) => {
  const id = m[1]; let it = (await api('/api/listings/' + id)).item;
  document.title = it.title + ' – Bid Master';
  let img = 0, bidAmt = 0, maxAmt = 0, useMax = false;
  const gal = h('div', { class: 'gallery' }), side = h('div', { class: 'panel' }), info = h('div'), hist = h('div');
  const isSeller = () => !!(S.me && S.me.id === it.seller.id);

  function drawGallery() {
    const media = it.images.length ? h('div', { class: 'main', style: { cursor: 'zoom-in' }, onclick: () => lightbox('/uploads/' + it.images[img]) }, h('img', { src: '/uploads/' + it.images[img], alt: it.title, style: { width: '100%', height: '100%', objectFit: 'cover' } })) : artEl(it, 'main');
    gal.replaceChildren(...[media, it.images.length > 1 ? h('div', { class: 'thumbs' }, it.images.map((x, i) => h('button', { class: 'thumb' + (i === img ? ' on' : ''), 'aria-label': 'Ảnh ' + (i + 1), onclick: () => { img = i; drawGallery(); } }, h('img', { src: '/uploads/' + x, alt: '' })))) : null].filter(Boolean));
  }
  function drawInfo() {
    const shipTxt = { ship: 'Gửi hàng toàn quốc', meet: 'Hẹn gặp trực tiếp', both: 'Gửi hàng hoặc hẹn gặp' }[it.shipping];
    info.replaceChildren(
      h('div', { class: 'section' }, h('h2', null, 'Mô tả'), h('p', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, it.desc)),
      h('div', { class: 'section' }, h('div', { class: 'row sp wrap' }, h('h2', null, 'Tình trạng & lỗi'), h('span', { class: 'pill brand' }, condName(it.condition))),
        it.defects.length ? it.defects.map((d) => h('div', { class: 'defect' }, icon('warn', 'sm'), h('span', null, d))) : h('div', { class: 'proof' }, icon('shield'), 'Người bán không khai báo lỗi nào. Bạn vẫn nên hỏi thêm ảnh thực tế trước khi mua.'),
        it.mode === 'fixed' && it.acceptsOffers && it.status === 'active' ? h('p', { class: 'hint' }, 'Thấy lỗi nào đáng kể? Dùng nút "Soi lỗi & ra giá" để hạ giá dựa trên chính các lỗi này.') : null),
      h('div', { class: 'section' }, h('h2', null, 'Minh chứng giá trị'),
        it.proofs.length ? it.proofs.map((p) => h('div', { class: 'proof' }, icon('shield'), h('div', { class: 'grow' }, h('b', null, p.label || 'Minh chứng'), p.text ? h('div', { class: 'small', style: { overflowWrap: 'anywhere' } }, p.text) : null), p.img ? h('img', { src: '/uploads/' + p.img, alt: p.label || 'Minh chứng', onclick: () => lightbox('/uploads/' + p.img) }) : null)) : h('div', { class: 'muted' }, 'Người bán chưa đính kèm minh chứng. Hãy yêu cầu hoá đơn, số serial hoặc ảnh thực tế qua tin nhắn.')),
      h('div', { class: 'section' }, h('h2', null, 'Giao nhận'), h('dl', { class: 'kv' }, h('dt', null, 'Khu vực'), h('dd', null, it.location), h('dt', null, 'Hình thức'), h('dd', null, shipTxt), h('dt', null, 'Thanh toán'), h('dd', null, 'Qua Bid Master, tiền chỉ giải ngân khi bạn xác nhận đã nhận hàng.'), h('dt', null, 'Lượt xem'), h('dd', null, it.views))));
  }
  function drawHist() {
    if (it.mode !== 'auction') { hist.replaceChildren(); return; }
    hist.replaceChildren(h('div', { class: 'card flat' }, h('h3', null, 'Lịch sử đặt giá'), it.bids.length ? h('div', null, it.bids.slice(0, 12).map((b) => h('div', { class: 'bidrow' }, h('span', null, b.name + (b.mine ? ' (bạn)' : ''), b.auto ? h('span', { class: 'pill', style: { marginLeft: '6px' } }, 'tự động') : null), h('span', { class: 'num' }, money(b.amount) + ' · ' + clock(b.at))))) : h('p', { class: 'muted small', style: { marginTop: '8px' } }, 'Chưa có lượt đặt giá. Hãy là người đầu tiên.')));
  }
  function drawPanel() {
    const active = it.status === 'active'; const seller = isSeller(); const parts = [];
    parts.push(h('div', { class: 'row wrap' }, h('span', { class: 'lotno' }, 'Lot ' + it.lot), h('span', { class: 'pill' }, catName(it.category)), h('span', { class: 'pill ' + (it.mode === 'auction' ? 'accent' : 'brand') }, it.mode === 'auction' ? 'Đấu giá' : 'Mua ngay'), !active ? h('span', { class: 'pill live' }, it.status === 'sold' ? 'Đã bán' : it.status === 'cancelled' ? 'Đã huỷ' : 'Đã kết thúc') : null));
    parts.push(h('div', { class: 'row', style: { alignItems: 'flex-start' } }, h('h1', { class: 'grow' }, it.title),
      S.me ? h('button', { class: 'heart' + (it.watching ? ' on' : ''), style: { border: '1px solid var(--line)' }, 'aria-label': 'Theo dõi', onclick: async (e) => { const b = e.currentTarget; const r = await act(null, () => api(`/api/listings/${id}/watch`, { method: 'POST' })); if (r) { it.watching = r.watching; b.classList.toggle('on', r.watching); toast(r.watching ? 'Đã thêm vào yêu thích' : 'Đã bỏ theo dõi', 'ok'); } } }, icon('heart', 'sm')) : null,
      h('button', { class: 'heart', style: { border: '1px solid var(--line)' }, 'aria-label': 'Sao chép liên kết', onclick: async () => { try { await navigator.clipboard.writeText(location.href); toast('Đã sao chép liên kết', 'ok'); } catch { toast('Hãy sao chép liên kết từ thanh địa chỉ'); } } }, icon('share', 'sm'))));
    const box = h('div', { class: 'bidbox' });
    if (it.mode === 'auction') {
      box.append(h('div', null, h('div', { class: 'small muted' }, it.bidCount ? 'Giá hiện tại' : 'Giá khởi điểm'), h('div', { class: 'bigprice', id: 'cur' }, money(it.price)),
        h('div', { class: 'row wrap small muted', style: { marginTop: '6px' } }, h('span', null, it.bidCount + ' lượt đặt giá'), h('span', null, '·'), it.hasReserve ? h('span', { class: it.reserveMet ? 'pill ok' : 'pill' }, it.reserveMet ? 'Đã đạt giá sàn' : 'Chưa đạt giá sàn') : h('span', null, 'Không có giá sàn'), it.buyNow && active ? h('span', { class: 'pill brand' }, 'Mua ngay ' + money(it.buyNow)) : null)));
      if (active) box.append(h('div', { class: 'timer' }, icon('clock'), h('div', { class: 'grow' }, h('div', { class: 'xs muted' }, 'Kết thúc sau'), cdEl(it.endsAt)), h('div', { class: 'xs muted', style: { textAlign: 'right' } }, dateTime(it.endsAt), h('br'), 'Đặt giá phút chót sẽ gia hạn 2 phút')));
    } else {
      box.append(h('div', null, h('div', { class: 'small muted' }, 'Giá bán'), h('div', { class: 'bigprice' }, money(it.price)), it.acceptsOffers && active ? h('div', { class: 'small', style: { marginTop: '6px' } }, h('span', { class: 'pill ok' }, 'Nhận ra giá, có thể deal')) : null));
    }
    if (!active) {
      if (it.status === 'sold') box.append(h('div', { class: 'state ' + (it.iWon ? 'lead' : 'info') }, icon('check', 'sm'), it.iWon ? 'Bạn đã mua món này với giá ' + money(it.finalPrice) : (it.winner ? 'Đã bán cho ' + it.winner.name + ' với giá ' : 'Đã bán với giá ') + (it.iWon ? '' : money(it.finalPrice))), it.iWon || isSeller() ? h('a', { class: 'btn primary block', href: '#/orders' }, icon('orders', 'sm'), 'Xem đơn hàng') : null);
      else box.append(h('div', { class: 'state info' }, icon('clock', 'sm'), it.status === 'cancelled' ? 'Người bán đã huỷ đăng món này' : 'Phiên đã kết thúc, không có người mua'));
    } else if (seller) {
      box.append(h('div', { class: 'state info' }, icon('user', 'sm'), 'Đây là món do bạn đăng bán'),
        h('a', { class: 'btn block', href: '#/chats' }, icon('chat', 'sm'), 'Xem tin nhắn của người mua'),
        (it.mode === 'fixed' || it.bidCount === 0) ? h('button', { class: 'btn danger block', onclick: async (e) => { if (!(await confirmBox('Huỷ đăng bán món này?', 'Huỷ đăng bán', true))) return; const r = await act(e.currentTarget, () => api('/api/listings/' + id, { method: 'DELETE' }), 'Đã huỷ đăng bán'); if (r) location.hash = '#/me'; } }, icon('trash', 'sm'), 'Huỷ đăng bán') : h('p', { class: 'hint' }, 'Phiên đã có người đặt giá nên không thể huỷ.'));
    } else {
      if (it.mode === 'auction') {
        if (it.leading) box.append(h('div', { class: 'state lead' }, icon('check', 'sm'), 'Bạn đang dẫn đầu' + (it.myMax > it.price ? ` · giá tối đa của bạn ${money(it.myMax)}` : '')));
        else if (it.bids.some((b) => b.mine)) box.append(h('div', { class: 'state lose' }, icon('warn', 'sm'), 'Bạn đã bị vượt giá. Đặt giá cao hơn để quay lại dẫn đầu.'));
        if (!bidAmt || bidAmt < it.minNext) bidAmt = it.minNext;
        const amtIn = moneyInput(bidAmt, (n) => { bidAmt = n; }, { id: 'bid-amt', 'aria-label': 'Giá bạn đặt' });
        const maxIn = moneyInput(maxAmt || it.minNext * 1.2 - (it.minNext * 1.2) % it.step, (n) => { maxAmt = n; }, { id: 'bid-max', 'aria-label': 'Giá tối đa' }); if (!maxAmt) maxAmt = maxIn.get();
        const maxBlock = h('div', { class: 'field' + (useMax || it.leading ? '' : ' hide') }, h('label', { for: 'bid-max' }, it.leading ? 'Nâng giá tối đa' : 'Giá tối đa của bạn'), maxIn, h('div', { class: 'hint' }, 'Hệ thống tự nâng giá thay bạn từng bước, không vượt mức này. Người khác không thấy con số này.'));
        const chk = h('input', { type: 'checkbox', id: 'usemax', checked: useMax, onchange: () => { useMax = chk.checked; maxBlock.classList.toggle('hide', !useMax); } });
        const go = h('button', { class: 'btn accent lg block', id: 'bid-btn', onclick: async () => {
          if (!requireLogin()) return;
          const body = it.leading ? { amount: it.price, max: maxIn.get() } : { amount: amtIn.get(), max: useMax ? maxIn.get() : amtIn.get() };
          const r = await act(go, () => api(`/api/listings/${id}/bid`, { method: 'POST', body }));
          if (r) { it = r.item; if (r.raisedMax) toast('Đã nâng giá tối đa', 'ok'); else if (r.status === 'leading') toast('Đặt giá thành công, bạn đang dẫn đầu', 'ok'); else toast('Giá tối đa của người khác đang cao hơn. Hãy đặt giá cao hơn.', 'err'); bidAmt = 0; drawPanel(); drawHist(); }
        } }, icon('gavel', 'sm'), it.leading ? 'Cập nhật giá tối đa' : 'Đặt giá');
        if (!it.leading) box.append(h('div', { class: 'field' }, h('label', { for: 'bid-amt' }, `Giá bạn đặt (tối thiểu ${money(it.minNext)})`), amtIn, h('div', { class: 'quick' }, [['Tối thiểu', 0], ['+1 bước', 1], ['+3 bước', 3], ['+10 bước', 10]].map(([l, k]) => h('button', { type: 'button', class: 'btn sm', onclick: () => amtIn.set(it.minNext + it.step * k) }, l)))), h('label', { class: 'row small', for: 'usemax', style: { cursor: 'pointer' } }, chk, 'Đặt giá tối đa (tự động nâng giá giúp tôi)'));
        box.append(maxBlock, S.me ? go : h('a', { class: 'btn accent lg block', href: '#/login?next=' + encodeURIComponent('/item/' + id) }, 'Đăng nhập để đặt giá'));
        if (it.buyNow && it.price < it.buyNow) box.append(h('button', { class: 'btn primary block', onclick: async (e) => { if (!requireLogin()) return; if (!(await confirmBox(`Mua ngay "${it.title}" với giá ${money(it.buyNow)}? Phiên đấu giá sẽ kết thúc ngay.`, 'Mua ngay'))) return; const r = await act(e.currentTarget, () => api(`/api/listings/${id}/buy`, { method: 'POST' })); if (r) { toast('Mua thành công! Hãy thanh toán để người bán gửi hàng.', 'ok'); location.hash = '#/orders'; } } }, icon('zap', 'sm'), 'Mua ngay ' + money(it.buyNow)));
      } else {
        box.append(h('button', { class: 'btn accent lg block', onclick: async (e) => { if (!requireLogin()) return; if (!(await confirmBox(`Mua "${it.title}" với giá ${money(it.price)}?`, 'Mua ngay'))) return; const r = await act(e.currentTarget, () => api(`/api/listings/${id}/buy`, { method: 'POST' })); if (r) { toast('Mua thành công! Hãy thanh toán để người bán gửi hàng.', 'ok'); location.hash = '#/orders'; } } }, icon('zap', 'sm'), 'Mua ngay'));
        if (it.acceptsOffers) box.append(h('button', { class: 'btn primary lg block', onclick: () => openOffer({ id, title: it.title, price: it.price, defects: it.defects }) }, icon('tag', 'sm'), 'Soi lỗi & ra giá'));
      }
      box.append(h('button', { class: 'btn block', onclick: () => startChat(id) }, icon('chat', 'sm'), 'Nhắn người bán'));
    }
    parts.push(box);
    parts.push(h('a', { class: 'card flat row', href: '#/u/' + it.seller.id, style: { color: 'inherit' } }, avatar(it.seller, '', false), h('div', { class: 'grow' }, h('div', { class: 'row', style: { gap: '6px' } }, h('b', null, it.seller.name), it.seller.vip ? h('span', { class: 'vip' }, icon('crown', 'sm')) : null, it.seller.demo ? h('span', { class: 'pill' }, 'Tài khoản demo') : null), stars(it.seller.rating, it.seller.ratingCount)), h('span', { class: 'muted' }, icon('back', 'sm'))));
    side.replaceChildren(...parts);
  }
  drawGallery(); drawInfo(); drawPanel(); drawHist();
  app.append(h('div', { class: 'crumbs' }, h('a', { href: '#/' }, 'Sàn'), '/', h('a', { href: '#/?cat=' + it.category }, catName(it.category)), '/', h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, 'Lot ' + it.lot)),
    h('div', { class: 'item' }, h('div', null, gal, info), h('div', null, side, h('div', { style: { marginTop: '14px' } }, hist))));
  const reload = async () => { try { const n = (await api('/api/listings/' + id)).item; if (!alive()) return; const was = it.status; it = n; drawPanel(); drawHist(); if (was !== n.status) drawInfo(); } catch {} };
  S.on.listing = (d) => { if (d.id === id) { reload(); } }; S.on.ended = () => reload();
});

/* ---------- Đăng bán ---------- */
const CAT_ICON = { phone: 'phone', laptop: 'laptop', camera: 'camera', watch: 'watch', fashion: 'bag', game: 'gamepad', audio: 'headphones', home: 'chair', book: 'book', sport: 'bike', music: 'guitar', collect: 'box', other: 'box' };
const DEFECT_IDEAS = ['Trầy xước nhẹ', 'Pin đã chai', 'Móp góc', 'Có điểm chết màn hình', 'Thiếu hộp/phụ kiện', 'Đã qua sửa chữa', 'Phai màu, ố vàng'];
const PROOF_IDEAS = ['Hoá đơn mua hàng', 'Phiếu bảo hành', 'Số serial / IMEI', 'Ảnh chụp thực tế', 'Tem chống giả', 'Kết quả kiểm tra phần cứng'];
const DUR = [[5, '5 phút (để thử nhanh)'], [60, '1 giờ'], [360, '6 giờ'], [1440, '1 ngày'], [4320, '3 ngày'], [10080, '7 ngày']];

addRoute(/^\/sell$/, async (app) => {
  if (!requireLogin()) return;
  const D = { title: '', category: '', condition: '', location: '', shipping: 'both', desc: '', defects: [], proofs: [], images: [], icon: '', mode: 'auction', startPrice: 0, step: 0, reserve: 0, buyNow: 0, durationMin: 1440, price: 0, acceptsOffers: true };
  const prev = h('div'), root = h('div', { class: 'form' }), steps = h('div', { class: 'steps' });
  let busy = 0;
  const refreshPrev = () => {
    const it = { id: 'x', lot: 'Mới', title: D.title || 'Tiêu đề món đồ', category: D.category || 'other', mode: D.mode, status: 'active', price: D.mode === 'auction' ? D.startPrice : D.price, bidCount: 0, endsAt: Date.now() + D.durationMin * 60000, acceptsOffers: D.acceptsOffers, image: D.images[0] || '', art: { icon: D.icon || CAT_ICON[D.category] || 'box', hue: 215 }, location: D.location || 'Việt Nam', seller: { id: S.me.id, name: S.me.name, hue: S.me.hue, vip: S.me.vip, rating: 0, ratingCount: 0 }, defectCount: D.defects.filter(Boolean).length, finalPrice: 0 };
    const c = lotCard(it); c.removeAttribute('href'); c.style.pointerEvents = 'none'; prev.replaceChildren(h('div', { class: 'lbl', style: { marginBottom: '8px' } }, 'Xem trước thẻ trên sàn'), c);
  };
  const fld = (label, el, hint, id) => h('div', { class: 'field' }, h('label', { for: id }, label), el, hint ? h('div', { class: 'hint' }, hint) : null);
  const txt = (key, attrs = {}) => h('input', { type: 'text', id: 'f-' + key, value: D[key], oninput: (e) => { D[key] = e.target.value; refreshPrev(); }, ...attrs });

  /* ảnh */
  const imgBox = h('div', { class: 'imgs' });
  const drawImgs = () => {
    const file = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hide', id: 'f-img', onchange: async (e) => {
      const files = [...e.target.files].slice(0, 8 - D.images.length); e.target.value = '';
      for (const f of files) { busy++; try { D.images.push(await uploadImage(f)); drawImgs(); refreshPrev(); } catch (er) { toast(er.message, 'err'); } busy--; }
    } });
    imgBox.replaceChildren(...D.images.map((x, i) => h('div', { class: 'it' }, h('img', { src: '/uploads/' + x, alt: 'Ảnh ' + (i + 1) }), h('button', { type: 'button', 'aria-label': 'Xoá ảnh', onclick: () => { D.images.splice(i, 1); drawImgs(); refreshPrev(); } }, icon('x', 'sm')), i === 0 ? h('span', { class: 'pill brand cover' }, 'Ảnh bìa') : null)),
      D.images.length < 8 ? h('label', { class: 'drop', for: 'f-img' }, h('div', null, icon('image'), h('div', null, 'Thêm ảnh'))) : null, file);
  };
  const iconRow = h('div', { class: 'tagrow' });
  const drawIcons = () => iconRow.replaceChildren(...['phone', 'laptop', 'camera', 'watch', 'shoe', 'bag', 'gamepad', 'headphones', 'chair', 'book', 'bike', 'guitar', 'box'].map((n) => h('button', { type: 'button', class: 'btn sm icon-btn' + ((D.icon || CAT_ICON[D.category] || 'box') === n ? ' primary' : ''), 'aria-label': n, style: { width: '36px' }, onclick: () => { D.icon = n; drawIcons(); refreshPrev(); } }, icon(n, 'sm'))));

  /* lỗi */
  const defBox = h('div', { class: 'col', style: { gap: '8px' } });
  const drawDefs = () => defBox.replaceChildren(...D.defects.map((d, i) => h('div', { class: 'listline' }, h('input', { type: 'text', value: d, maxlength: '200', 'aria-label': 'Lỗi ' + (i + 1), placeholder: 'Mô tả lỗi cụ thể', oninput: (e) => { D.defects[i] = e.target.value; refreshPrev(); } }), h('button', { type: 'button', class: 'btn sm icon-btn', 'aria-label': 'Xoá lỗi', onclick: () => { D.defects.splice(i, 1); drawDefs(); refreshPrev(); } }, icon('x', 'sm')))),
    h('div', { class: 'tagrow' }, DEFECT_IDEAS.map((s) => h('button', { type: 'button', class: 'chip', style: { height: '30px', fontSize: '.82rem' }, onclick: () => { if (D.defects.length < 10) { D.defects.push(s); drawDefs(); refreshPrev(); } } }, '+ ' + s)), h('button', { type: 'button', class: 'chip', style: { height: '30px', fontSize: '.82rem' }, onclick: () => { D.defects.push(''); drawDefs(); setTimeout(() => $$('input', defBox).slice(-1)[0]?.focus(), 20); } }, '+ Lỗi khác')));

  /* minh chứng */
  const prBox = h('div', { class: 'col' });
  const drawProofs = () => prBox.replaceChildren(...D.proofs.map((p, i) => {
    const file = h('input', { type: 'file', accept: 'image/*', class: 'hide', id: 'pf' + i, onchange: async (e) => { const f = e.target.files[0]; if (!f) return; busy++; try { p.img = await uploadImage(f); drawProofs(); } catch (er) { toast(er.message, 'err'); } busy--; } });
    return h('div', { class: 'card flat col', style: { padding: '12px', gap: '8px' } },
      h('div', { class: 'listline' }, h('input', { type: 'text', list: 'proof-ideas', value: p.label, maxlength: '60', placeholder: 'Loại minh chứng (VD: Hoá đơn mua hàng)', 'aria-label': 'Loại minh chứng', oninput: (e) => { p.label = e.target.value; } }), h('button', { type: 'button', class: 'btn sm icon-btn', 'aria-label': 'Xoá minh chứng', onclick: () => { D.proofs.splice(i, 1); drawProofs(); } }, icon('x', 'sm'))),
      h('input', { type: 'text', value: p.text, maxlength: '400', placeholder: 'Chi tiết: ngày mua, nơi mua, số tiền, số serial…', 'aria-label': 'Chi tiết minh chứng', oninput: (e) => { p.text = e.target.value; } }),
      h('div', { class: 'listline' }, file, h('label', { class: 'btn sm', for: 'pf' + i }, icon('image', 'sm'), p.img ? 'Đổi ảnh' : 'Đính kèm ảnh'), p.img ? h('img', { src: '/uploads/' + p.img, alt: '', style: { height: '36px', borderRadius: '6px' } }) : null));
  }), h('button', { type: 'button', class: 'btn sm', style: { alignSelf: 'flex-start' }, onclick: () => { if (D.proofs.length < 6) { D.proofs.push({ label: PROOF_IDEAS[D.proofs.length % PROOF_IDEAS.length], text: '', img: '' }); drawProofs(); } } }, icon('plus', 'sm'), 'Thêm minh chứng'));

  /* hình thức bán */
  const modeBox = h('div', { class: 'col' });
  const drawMode = () => {
    const seg = h('div', { class: 'seg', style: { alignSelf: 'flex-start' } }, [['auction', 'Đấu giá'], ['fixed', 'Bán giá cố định']].map(([v, l]) => h('button', { type: 'button', class: D.mode === v ? 'on' : '', onclick: () => { D.mode = v; drawMode(); refreshPrev(); } }, l)));
    if (D.mode === 'auction') {
      const st = moneyInput(D.startPrice, (n) => { D.startPrice = n; if (!stepTouched) { D.step = 0; stepIn.input.placeholder = 'Tự động: ' + new Intl.NumberFormat('vi-VN').format(autoStep(n)); } refreshPrev(); }, { id: 'f-start', placeholder: 'VD: 5.000.000' });
      let stepTouched = !!D.step; const stepIn = moneyInput(D.step, (n) => { D.step = n; stepTouched = !!n; }, { id: 'f-step', placeholder: 'Tự động: ' + new Intl.NumberFormat('vi-VN').format(autoStep(D.startPrice)) });
      modeBox.replaceChildren(seg, h('div', { class: 'two' }, fld('Giá khởi điểm', st, '', 'f-start'), fld('Bước giá', stepIn, 'Mỗi lượt đặt phải cao hơn giá hiện tại ít nhất bằng bước này.', 'f-step')),
        h('div', { class: 'two' }, fld('Giá sàn (không bắt buộc)', moneyInput(D.reserve, (n) => { D.reserve = n; }, { id: 'f-reserve' }), 'Nếu kết thúc thấp hơn giá sàn, bạn không phải bán.', 'f-reserve'), fld('Giá mua ngay (không bắt buộc)', moneyInput(D.buyNow, (n) => { D.buyNow = n; }, { id: 'f-buynow' }), 'Người mua trả mức này để chốt luôn.', 'f-buynow')),
        fld('Thời gian đấu giá', h('select', { id: 'f-dur', onchange: (e) => { D.durationMin = +e.target.value; refreshPrev(); } }, DUR.map(([v, l]) => h('option', { value: v, selected: D.durationMin === v }, l))), '', 'f-dur'));
    } else {
      modeBox.replaceChildren(seg, fld('Giá bán', moneyInput(D.price, (n) => { D.price = n; refreshPrev(); }, { id: 'f-price', placeholder: 'VD: 12.900.000' }), '', 'f-price'),
        h('label', { class: 'row', for: 'f-offers', style: { cursor: 'pointer' } }, h('input', { type: 'checkbox', id: 'f-offers', checked: D.acceptsOffers, onchange: (e) => { D.acceptsOffers = e.target.checked; refreshPrev(); } }), h('span', null, 'Cho phép người mua soi lỗi và ra giá (deal)')));
    }
  };
  const autoStep = (p) => (p < 500000 ? 10000 : p < 2000000 ? 50000 : p < 10000000 ? 100000 : p < 50000000 ? 500000 : 1000000);

  const catSel = h('select', { id: 'f-cat', onchange: (e) => { D.category = e.target.value; drawIcons(); refreshPrev(); } }, h('option', { value: '' }, 'Chọn danh mục'), S.meta.cats.map(([v, l]) => h('option', { value: v }, l)));
  const condSel = h('select', { id: 'f-cond', onchange: (e) => { D.condition = e.target.value; } }, h('option', { value: '' }, 'Chọn tình trạng'), S.meta.conds.map(([v, l]) => h('option', { value: v }, l)));
  const shipSel = h('select', { id: 'f-ship', onchange: (e) => { D.shipping = e.target.value; } }, [['both', 'Gửi hàng hoặc hẹn gặp'], ['ship', 'Chỉ gửi hàng'], ['meet', 'Chỉ hẹn gặp trực tiếp']].map(([v, l]) => h('option', { value: v }, l)));
  const descIn = h('textarea', { id: 'f-desc', rows: '5', placeholder: 'Mô tả chi tiết: thời gian sử dụng, phụ kiện đi kèm, lý do bán…', oninput: (e) => { D.desc = e.target.value; } });
  const dl = h('datalist', { id: 'proof-ideas' }, PROOF_IDEAS.map((p) => h('option', { value: p })));

  const submit = h('button', { class: 'btn accent lg block', type: 'button', id: 'publish' }, icon('check', 'sm'), 'Đăng bán');
  submit.onclick = async () => {
    const fail = (msg, id) => { toast(msg, 'err'); const el = $('#' + id); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus(); } };
    if (busy) return toast('Ảnh đang được tải lên, đợi một chút nhé');
    if (D.title.trim().length < 4) return fail('Tiêu đề cần tối thiểu 4 ký tự', 'f-title');
    if (!D.category) return fail('Hãy chọn danh mục', 'f-cat'); if (!D.condition) return fail('Hãy chọn tình trạng', 'f-cond');
    if (D.desc.trim().length < 10) return fail('Mô tả cần tối thiểu 10 ký tự', 'f-desc');
    if (D.mode === 'auction') { if (D.startPrice < 1000) return fail('Nhập giá khởi điểm (tối thiểu 1.000đ)', 'f-start'); if (D.reserve && D.reserve < D.startPrice) return fail('Giá sàn phải lớn hơn hoặc bằng giá khởi điểm', 'f-reserve'); if (D.buyNow && D.buyNow <= D.startPrice) return fail('Giá mua ngay phải lớn hơn giá khởi điểm', 'f-buynow'); }
    else if (D.price < 1000) return fail('Nhập giá bán (tối thiểu 1.000đ)', 'f-price');
    const body = { ...D, defects: D.defects.filter((x) => x.trim()), proofs: D.proofs.filter((p) => p.label.trim() || p.text.trim() || p.img), icon: D.icon || CAT_ICON[D.category] };
    const r = await act(submit, () => api('/api/listings', { method: 'POST', body }));
    if (r) { toast('Đã đăng bán thành công', 'ok'); location.hash = '#/item/' + r.item.id; }
  };
  const sample = () => {
    Object.assign(D, { title: 'Tai nghe Bose QuietComfort 45 chống ồn', category: 'audio', condition: 'good', location: 'Quận 1, TP.HCM', shipping: 'both', desc: 'Tai nghe dùng 6 tháng, pin trâu khoảng 20 tiếng, chống ồn tốt. Kèm hộp, cáp sạc USB-C, cáp 3.5mm và túi đựng.', defects: ['Đệm tai có vết mòn nhẹ', 'Một vết xước nhỏ ở vòng đỡ bên phải'], proofs: [{ label: 'Hoá đơn mua hàng', text: 'Mua tại Phong Vũ 05/2026, 6.490.000đ', img: '' }, { label: 'Phiếu bảo hành', text: 'Còn bảo hành 18 tháng theo hoá đơn', img: '' }], mode: 'auction', startPrice: 2500000, step: 0, reserve: 3200000, buyNow: 4500000, durationMin: 5, price: 4200000 });
    catSel.value = D.category; condSel.value = D.condition; $('#f-title').value = D.title; $('#f-loc').value = D.location; descIn.value = D.desc; drawDefs(); drawProofs(); drawMode(); drawIcons(); refreshPrev(); toast('Đã điền mẫu (phiên đấu giá 5 phút). Bạn có thể sửa trước khi đăng.', 'ok');
  };
  steps.append(
    h('div', { class: 'row sp wrap' }, h('div', null, h('h1', null, 'Đăng bán món đồ'), h('p', { class: 'muted' }, 'Khai báo lỗi và minh chứng rõ ràng để người mua tin tưởng và trả giá tốt hơn.')), h('button', { type: 'button', class: 'btn', onclick: sample }, icon('zap', 'sm'), 'Điền mẫu nhanh')),
    h('div', { class: 'card col' }, h('h2', null, '1. Hình ảnh'), imgBox, h('div', { class: 'hint' }, 'Tối đa 8 ảnh, ảnh đầu tiên là ảnh bìa. Nếu chưa có ảnh, chọn một biểu tượng thay thế:'), iconRow),
    h('div', { class: 'card col' }, h('h2', null, '2. Thông tin'), fld('Tiêu đề', txt('title', { maxlength: '120', placeholder: 'VD: iPhone 14 Pro 128GB Tím (like new)' }), '', 'f-title'), h('div', { class: 'two' }, fld('Danh mục', catSel, '', 'f-cat'), fld('Tình trạng', condSel, '', 'f-cond')), h('div', { class: 'two' }, fld('Khu vực', txt('location', { id: 'f-loc', maxlength: '80', placeholder: 'VD: Quận 3, TP.HCM' }), '', 'f-loc'), fld('Giao nhận', shipSel, '', 'f-ship')), fld('Mô tả', descIn, '', 'f-desc')),
    h('div', { class: 'card col' }, h('h2', null, '3. Lỗi đã khai báo'), h('div', { class: 'hint' }, 'Khai báo trung thực giúp tránh tranh chấp. Người mua sẽ dùng chính các lỗi này khi deal giá.'), defBox),
    h('div', { class: 'card col' }, h('h2', null, '4. Minh chứng giá trị'), h('div', { class: 'hint' }, 'Hoá đơn, phiếu bảo hành, số serial, ảnh thực tế… càng rõ ràng càng dễ bán.'), prBox, dl),
    h('div', { class: 'card col' }, h('h2', null, '5. Hình thức bán'), modeBox));
  const sideCol = h('div', { class: 'sticky col' }, prev, submit, h('p', { class: 'hint' }, 'Bạn có thể huỷ đăng bán bất kỳ lúc nào nếu chưa có người đặt giá.'));
  root.append(steps, sideCol); app.append(root);
  drawImgs(); drawIcons(); drawDefs(); drawProofs(); drawMode(); refreshPrev();
});
