'use strict';
/* Bid Master – đăng nhập/đăng ký, tin nhắn & deal giá, nhóm, đơn hàng, hồ sơ, quản trị, VIP */

/* ---------- VIP ---------- */
function openVip() {
  if (!requireLogin()) return;
  let plan = 'month';
  const opt = (id, name, price, note) => { const b = h('button', { type: 'button', class: 'card flat', style: { textAlign: 'left', cursor: 'pointer', borderColor: plan === id ? 'var(--accent)' : 'var(--line)', borderWidth: plan === id ? '2px' : '1px' }, onclick: () => { plan = id; draw(); } }, h('b', null, name), h('div', { class: 'price' }, price), h('div', { class: 'xs muted' }, note)); return b; };
  const plans = h('div', { class: 'two' }); const draw = () => plans.replaceChildren(opt('month', '30 ngày', '49.000đ', 'Gia hạn linh hoạt'), opt('year', '365 ngày', '399.000đ', 'Tiết kiệm 32%'));
  draw();
  const go = h('button', { class: 'btn accent', onclick: async () => { const r = await act(go, () => api('/api/vip', { method: 'POST', body: { plan } })); if (r) { S.me = r.user; renderNav(); m.close(); toast('Đã kích hoạt VIP. Các nhóm VIP đã mở khoá.', 'ok'); render(); } } }, icon('crown', 'sm'), 'Kích hoạt VIP (giả lập)');
  const m = modal({ title: 'Nâng cấp thành viên VIP', body: h('div', { class: 'col' }, h('ul', { style: { margin: 0, paddingLeft: '18px' } }, h('li', null, 'Vào các nhóm chat VIP: săn kèo hàng hiệu, đồ sưu tầm'), h('li', null, 'Huy hiệu VIP bên cạnh tên của bạn'), h('li', null, 'Nhận thông báo sớm các phiên đấu giá nổi bật')), plans, h('p', { class: 'hint' }, 'Môi trường demo: thanh toán chỉ mang tính giả lập, không trừ tiền thật.')), actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'Để sau'), go] });
}

/* ---------- Đăng nhập / đăng ký ---------- */
function authView(mode) {
  return async (app, m, q) => {
    if (S.me) { location.hash = '#/'; return; }
    const next = q.get('next') || '/'; const reg = mode === 'register';
    const err = h('div', { class: 'err', role: 'alert' });
    const user = h('input', { type: 'text', id: 'a-user', autocomplete: 'username', placeholder: 'ten_dang_nhap', autocapitalize: 'none', spellcheck: 'false' });
    const name = h('input', { type: 'text', id: 'a-name', autocomplete: 'name', placeholder: 'VD: Nguyễn Văn An' });
    const pw = h('input', { type: 'password', id: 'a-pw', autocomplete: reg ? 'new-password' : 'current-password', placeholder: reg ? 'Tối thiểu 6 ký tự' : 'Mật khẩu' });
    const btn = h('button', { class: 'btn primary lg', type: 'submit', id: 'a-submit' }, reg ? 'Tạo tài khoản' : 'Đăng nhập');
    const submit = async (u, p, n) => {
      err.textContent = '';
      try { btn.disabled = true; const r = await api(reg ? '/api/register' : '/api/login', { method: 'POST', body: { username: u, password: p, name: n } }); S.me = r.user; connectSSE(); toast(`Chào ${r.user.name}!`, 'ok'); location.hash = '#' + next; renderNav(); }
      catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
    };
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); submit(user.value.trim(), pw.value, name.value.trim()); } },
      h('h1', null, reg ? 'Tạo tài khoản' : 'Đăng nhập'), h('p', { class: 'muted' }, reg ? 'Chỉ mất 20 giây để bắt đầu mua, bán và đấu giá.' : 'Chào mừng trở lại sàn Bid Master.'),
      h('div', { class: 'field' }, h('label', { for: 'a-user' }, 'Tên đăng nhập'), user), reg ? h('div', { class: 'field' }, h('label', { for: 'a-name' }, 'Tên hiển thị'), name) : null,
      h('div', { class: 'field' }, h('label', { for: 'a-pw' }, 'Mật khẩu'), pw), err, btn,
      h('p', { class: 'small muted' }, reg ? 'Đã có tài khoản? ' : 'Chưa có tài khoản? ', h('a', { href: reg ? '#/login' + qs({ next }) : '#/register' + qs({ next }) }, reg ? 'Đăng nhập' : 'Đăng ký ngay')),
      !reg ? h('div', { class: 'demo col', style: { gap: '8px' } }, h('div', { class: 'small' }, h('b', null, 'Dùng thử nhanh'), ' (mật khẩu chung: demo1234)'), h('div', { class: 'row wrap' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => submit('nguoimua1', 'demo1234') }, 'Vào làm Người Mua 1'), h('button', { type: 'button', class: 'btn sm', onclick: () => submit('nguoiban1', 'demo1234') }, 'Vào làm Người Bán 1')), h('div', { class: 'hint' }, 'Mở hai trình duyệt khác nhau, mỗi bên một tài khoản để thử chat và deal giá thời gian thực.')) : null);
    app.append(h('div', { class: 'auth' }, h('div', { class: 'side' }, h('div', { class: 'g' }, icon('gavel')), h('div', { class: 'row' }, h('div', { class: 'logo-mark', style: { background: 'rgba(255,255,255,.14)' } }, icon('gavel')), h('b', { style: { fontSize: '1.2rem' } }, 'Bid Master')),
      h('div', null, h('h1', null, 'Đấu giá đồ cũ minh bạch, deal giá ngay trên sàn.'), h('ul', { style: { paddingLeft: '18px', marginTop: '16px', lineHeight: 1.6 } }, h('li', null, 'Mọi món đều khai báo lỗi và đính kèm minh chứng giá trị'), h('li', null, 'Đặt giá tối đa, hệ thống tự nâng giúp bạn'), h('li', null, 'Chat với người bán và soi lỗi để thương lượng'), h('li', null, 'Nhóm cộng đồng và nhóm VIP'))), h('div', { class: 'small', style: { opacity: .75 } }, 'Thanh toán giữ tiền đến khi bạn nhận hàng.')), form));
    setTimeout(() => user.focus(), 50);
  };
}
addRoute(/^\/login$/, authView('login')); addRoute(/^\/register$/, authView('register'));

/* ---------- Tin nhắn & deal giá ---------- */
function offerCard(msg, ctx) {
  const o = msg.offer, mine = msg.from === ctx.me; const L = ctx.thread.listing; const pct = L && L.price ? Math.round((1 - o.price / L.price) * 100) : 0;
  const stat = { pending: ['Đang chờ', 'accent'], accepted: ['Đã chấp nhận', 'ok'], declined: ['Bị từ chối', 'live'], countered: ['Đã trả giá lại', ''], withdrawn: ['Đã thay bằng đề nghị mới', ''] }[o.status] || ['', ''];
  const acts = [];
  if (o.status === 'pending' && !mine && L && L.status === 'active') {
    acts.push(h('button', { class: 'btn primary sm', onclick: async (e) => { if (!(await confirmBox(`Chấp nhận mức ${money(o.price)}? Giao dịch sẽ được chốt ngay.`, 'Chấp nhận'))) return; await act(e.currentTarget, () => api(`/api/threads/${ctx.thread.id}/offers/${msg.id}`, { method: 'POST', body: { action: 'accept' } }), 'Đã chốt giao dịch'); ctx.reload(); } }, icon('check', 'sm'), 'Chấp nhận'),
      h('button', { class: 'btn sm', onclick: () => counterModal(msg, ctx) }, 'Trả giá'), h('button', { class: 'btn sm danger', onclick: async (e) => { await act(e.currentTarget, () => api(`/api/threads/${ctx.thread.id}/offers/${msg.id}`, { method: 'POST', body: { action: 'decline' } })); ctx.reload(); } }, 'Từ chối'));
  }
  return h('div', { class: 'offer' + (mine ? ' me' : ''), 'data-mid': msg.id },
    h('div', { class: 'oh' }, h('b', null, mine ? 'Bạn đề nghị giá' : 'Đề nghị giá'), h('span', { class: 'pill ' + stat[1] }, stat[0])),
    h('div', { class: 'ob' }, h('div', { class: 'op' }, money(o.price)), L ? h('div', { class: 'small muted' }, `Niêm yết ${money(L.price)} · ` + (pct > 0 ? `giảm ${pct}%` : pct === 0 ? 'bằng giá niêm yết' : `cao hơn ${-pct}%`)) : null,
      o.defects && o.defects.length ? h('div', { class: 'col', style: { gap: '4px' } }, h('div', { class: 'xs lbl' }, 'Lý do (lỗi đã soi)'), o.defects.map((d) => h('div', { class: 'defect', style: { padding: '6px 10px' } }, icon('warn', 'sm'), h('span', { class: 'small' }, d)))) : null,
      o.note ? h('div', { class: 'small', style: { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' } }, o.note) : null, acts.length ? h('div', { class: 'row wrap' }, acts) : null, h('div', { class: 'xs muted' }, clock(msg.at))));
}
function counterModal(msg, ctx) {
  const L = ctx.thread.listing; const inp = moneyInput(Math.round((msg.offer.price + L.price) / 2 / 10000) * 10000, null, { 'aria-label': 'Giá trả lại' }); const note = h('textarea', { placeholder: 'Lời nhắn (không bắt buộc)', 'aria-label': 'Lời nhắn' });
  const ok = h('button', { class: 'btn primary', onclick: async () => { if (inp.get() < 1000) return toast('Nhập giá hợp lệ', 'err'); const r = await act(ok, () => api(`/api/threads/${ctx.thread.id}/offers/${msg.id}`, { method: 'POST', body: { action: 'counter', price: inp.get(), note: note.value } })); if (r) { m.close(); toast('Đã gửi giá mới', 'ok'); ctx.reload(); } } }, 'Gửi giá mới');
  const m = modal({ title: 'Trả giá lại', body: h('div', { class: 'col' }, h('div', { class: 'small muted' }, `Đề nghị hiện tại ${money(msg.offer.price)}, giá niêm yết ${money(L.price)}`), h('div', { class: 'field' }, h('label', null, 'Giá của bạn'), inp), note), actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'Huỷ'), ok] });
}

async function chatsView(app, activeId, alive) {
  if (!requireLogin()) return;
  const lay = h('div', { class: 'chatlayout' + (activeId ? ' in-conv' : '') }), list = h('div', { class: 'tlist' }), conv = h('div', { class: 'conv' });
  lay.append(list, conv); app.append(h('h1', { style: { marginBottom: '14px' } }, 'Tin nhắn & deal giá'), lay);
  async function loadList() {
    const { items } = await api('/api/threads'); if (!alive()) return;
    list.replaceChildren(...(items.length ? items.map((t) => h('a', { class: 'trow' + (t.id === activeId ? ' on' : ''), href: '#/chat/' + t.id }, avatar(t.other, '', t.otherOnline), h('div', { class: 'grow' }, h('div', { class: 'ttl' }, t.other.name), h('div', { class: 'xs muted', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, t.listing ? t.listing.title : 'Món đã xoá'), h('div', { class: 'snip' }, t.last)), h('div', { class: 'col', style: { alignItems: 'flex-end', gap: '4px' } }, h('span', { class: 'xs muted' }, ago(t.lastAt)), t.unread ? h('span', { class: 'unread' }, t.unread) : null)))
      : [emptyState('chat', 'Chưa có cuộc trò chuyện', 'Mở một món đồ và bấm "Nhắn người bán" để bắt đầu.', h('a', { class: 'btn primary', href: '#/' }, 'Xem sàn'))]));
  }
  let state = { msgs: [], thread: null }; let first = true;
  const msgsEl = h('div', { class: 'msgs', 'aria-live': 'polite' });
  async function loadConv() {
    const d = await api('/api/threads/' + activeId); if (!alive()) return;
    const nearBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 120; state = { msgs: d.messages, thread: d.thread, me: d.me };
    const ctx = { me: d.me, thread: d.thread, reload: () => { loadConv(); } };
    const isBuyer = d.me === d.thread.buyer.id; const L = d.thread.listing;
    if (first) {
      const other = isBuyer ? d.thread.seller : d.thread.buyer; const online = isBuyer ? d.thread.sellerOnline : d.thread.buyerOnline;
      const ta = h('textarea', { id: 'msg-in', rows: '1', placeholder: 'Nhập tin nhắn… (Enter để gửi)', 'aria-label': 'Tin nhắn' });
      const send = async () => { const text = ta.value.trim(); if (!text) return; ta.value = ''; ta.style.height = '42px'; const r = await act(sb, () => api(`/api/threads/${activeId}/messages`, { method: 'POST', body: { text } })); if (!r) ta.value = text; else loadConv(); };
      const sb = h('button', { class: 'btn primary icon-btn', 'aria-label': 'Gửi', id: 'msg-send', onclick: send }, icon('send'));
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
      ta.addEventListener('input', () => { ta.style.height = '42px'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
      const qrs = isBuyer ? ['Món này còn không ạ?', 'Có ship không bạn?', 'Cho mình xem thêm ảnh lỗi nhé', 'Bạn bớt giúp mình chút được không?'] : ['Còn hàng bạn nhé', 'Mình gửi thêm ảnh thực tế nhé', 'Bạn muốn xem lỗi chỗ nào?'];
      conv.replaceChildren(
        h('div', { class: 'conv-h' }, h('a', { class: 'btn ghost icon-btn back', href: '#/chats', 'aria-label': 'Quay lại' }, icon('back')), avatar(other, '', online), h('div', { class: 'grow', style: { minWidth: 0 } }, h('b', { style: { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, other.name), h('div', { class: 'xs muted' }, online ? 'Online' : 'Offline')),
          L ? h('a', { class: 'row lm', href: '#/item/' + L.id, style: { color: 'inherit', maxWidth: '45%' } }, artEl(L, ''), h('div', { style: { minWidth: 0 } }, h('div', { class: 'small', style: { fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, L.title), h('div', { class: 'xs muted' }, L.status === 'sold' ? 'Đã bán ' + money(L.finalPrice) : L.status !== 'active' ? 'Đã đóng' : money(L.price)))) : null),
        msgsEl, h('div', { class: 'qr', id: 'qr' }, qrs.map((t) => h('button', { class: 'chip', style: { height: '30px', fontSize: '.82rem' }, onclick: () => { ta.value = t; ta.focus(); } }, t)), isBuyer && L && L.mode === 'fixed' && L.acceptsOffers && L.status === 'active' ? h('button', { class: 'btn primary sm', id: 'offer-btn', onclick: () => openOffer(d.thread.listing && { id: L.id, title: L.title, price: L.price, defects: L.defects }, activeId) }, icon('tag', 'sm'), 'Soi lỗi & ra giá') : null),
        h('div', { class: 'composer' }, ta, sb));
      first = false;
    }
    msgsEl.replaceChildren(...d.messages.map((m) => m.type === 'system' ? h('div', { class: 'sys' }, m.text) : m.type === 'offer' ? offerCard(m, ctx) : h('div', { class: 'msg ' + (m.from === d.me ? 'me' : 'them') }, m.text, h('span', { class: 't' }, clock(m.at)))));
    if (nearBottom || msgsEl.dataset.init !== '1') { msgsEl.scrollTop = msgsEl.scrollHeight; msgsEl.dataset.init = '1'; }
    loadList();
  }
  if (activeId) { try { await loadConv(); } catch (e) { conv.replaceChildren(emptyState('warn', 'Không mở được cuộc trò chuyện', e.message, h('a', { class: 'btn', href: '#/chats' }, 'Quay lại'))); } }
  else conv.replaceChildren(emptyState('chat', 'Chọn một cuộc trò chuyện', 'Tin nhắn và đề nghị giá sẽ hiện ở đây theo thời gian thực.'));
  await loadList();
  S.on.thread = (d) => { loadList().catch(() => {}); if (activeId && d.id === activeId) loadConv().catch(() => {}); };
}
addRoute(/^\/chats$/, (app, m, q, alive) => chatsView(app, null, alive)); addRoute(/^\/chat\/([a-f0-9]+)$/, (app, m, q, alive) => chatsView(app, m[1], alive));

/* ---------- Nhóm ---------- */
addRoute(/^\/groups$/, async (app, m, q, alive) => {
  if (!requireLogin()) return;
  const wrap = h('div', { class: 'ggrid' });
  app.append(h('div', { class: 'hero' }, h('div', null, h('h1', null, 'Nhóm cộng đồng'), h('p', { class: 'muted' }, 'Chat với người mua, người bán khác. Nhóm VIP dành cho thành viên VIP.'))), S.me.isAdmin ? h('div', { class: 'state info', style: { marginBottom: '14px' } }, icon('shield', 'sm'), 'Bạn là chủ sàn: vào được mọi nhóm, kể cả nhóm VIP, không cần đăng ký VIP.') : null, wrap);
  async function load() {
    const { items } = await api('/api/groups'); if (!alive()) return;
    wrap.replaceChildren(...items.map((g) => h('div', { class: 'card gcard' }, h('div', { class: 'gh' }, h('div', { class: 'gicon', style: { '--h': g.hue } }, g.name.charAt(0)), h('div', { class: 'grow' }, h('h3', null, g.name), h('div', { class: 'row xs muted', style: { gap: '6px' } }, g.vipOnly ? h('span', { class: 'pill accent' }, icon('crown', 'sm'), 'VIP') : h('span', { class: 'pill' }, 'Công khai'), h('span', null, g.members + ' thành viên')))),
      h('p', { class: 'small muted' }, g.desc), g.last ? h('div', { class: 'xs muted', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, 'Mới nhất: ' + g.last) : null,
      g.locked ? h('button', { class: 'btn accent', onclick: openVip }, icon('lock', 'sm'), 'Nâng cấp VIP để vào') : g.joined ? h('a', { class: 'btn primary', href: '#/group/' + g.id }, icon('chat', 'sm'), 'Mở nhóm') : h('button', { class: 'btn primary', onclick: async (e) => { const r = await act(e.currentTarget, () => api(`/api/groups/${g.id}/join`, { method: 'POST' })); if (r) location.hash = '#/group/' + g.id; } }, 'Tham gia nhóm'))));
  }
  await load(); S.on.group = debounce(() => load().catch(() => {}), 800);
});
addRoute(/^\/group\/([a-f0-9]+)$/, async (app, m, q, alive) => {
  if (!requireLogin()) return; const id = m[1];
  const lay = h('div', { class: 'glayout' }), main = h('div', { class: 'conv' }), side = h('div', { class: 'members' }); lay.append(main, side); app.append(lay);
  let first = true; const msgsEl = h('div', { class: 'msgs', 'aria-live': 'polite' });
  async function load() {
    let d;
    try { d = await api('/api/groups/' + id); } catch (e) {
      if (!alive()) return; const vip = /VIP/.test(e.message);
      main.replaceChildren(h('div', { class: 'lockov' }, icon(vip ? 'lock' : 'group'), h('h2', null, vip ? 'Nhóm dành cho thành viên VIP' : 'Bạn chưa tham gia nhóm này'), h('p', { class: 'muted' }, e.message),
        vip ? h('button', { class: 'btn accent', onclick: openVip }, icon('crown', 'sm'), 'Nâng cấp VIP') : h('button', { class: 'btn primary', onclick: async () => { const r = await act(null, () => api(`/api/groups/${id}/join`, { method: 'POST' })); if (r) { first = true; load(); } } }, 'Tham gia nhóm'), h('a', { class: 'btn ghost', href: '#/groups' }, 'Quay lại danh sách'))); side.replaceChildren(); return;
    }
    if (!alive()) return; const g = d.group; document.title = g.name + ' – Bid Master';
    const near = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 120;
    if (first) {
      const ta = h('textarea', { id: 'gmsg-in', rows: '1', placeholder: 'Nhắn vào nhóm… (Enter để gửi)', 'aria-label': 'Tin nhắn nhóm' });
      const send = async () => { const text = ta.value.trim(); if (!text) return; ta.value = ''; ta.style.height = '42px'; const r = await act(sb, () => api(`/api/groups/${id}/messages`, { method: 'POST', body: { text } })); if (!r) ta.value = text; else load(); };
      const sb = h('button', { class: 'btn primary icon-btn', 'aria-label': 'Gửi', id: 'gmsg-send', onclick: send }, icon('send'));
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
      ta.addEventListener('input', () => { ta.style.height = '42px'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
      main.replaceChildren(h('div', { class: 'conv-h' }, h('a', { class: 'btn ghost icon-btn', href: '#/groups', 'aria-label': 'Quay lại' }, icon('back')), h('div', { class: 'gicon', style: { '--h': g.hue } }, g.name.charAt(0)), h('div', { class: 'grow' }, h('b', null, g.name), h('div', { class: 'xs muted' }, g.vipOnly ? 'Nhóm VIP' : 'Nhóm công khai')),
        S.me.role !== 'admin' ? h('button', { class: 'btn sm', onclick: async () => { if (!(await confirmBox('Rời khỏi nhóm này?', 'Rời nhóm'))) return; await act(null, () => api(`/api/groups/${id}/leave`, { method: 'POST' })); location.hash = '#/groups'; } }, 'Rời nhóm') : null), msgsEl, h('div', { class: 'composer' }, ta, sb)); first = false;
    }
    msgsEl.replaceChildren(...d.messages.map((x) => { const u = d.users[x.userId] || { name: '?', hue: 0 }; if (x.system) return h('div', { class: 'sys' }, x.text); const me = x.userId === d.me;
      return h('div', { class: 'gmsg' + (me ? ' me' : '') }, me ? null : avatar(u, 'sm', u.online), h('div', { class: 'b' }, me ? null : h('span', { class: 'n' }, u.name, u.vip ? ' ★' : ''), x.text, h('span', { class: 'xs', style: { display: 'block', opacity: .6 } }, clock(x.at)))); }));
    if (near || msgsEl.dataset.init !== '1') { msgsEl.scrollTop = msgsEl.scrollHeight; msgsEl.dataset.init = '1'; }
    const online = Object.values(d.users).filter((u) => u.online).length;
    side.replaceChildren(h('div', { class: 'row sp' }, h('b', null, 'Thành viên'), h('span', { class: 'pill ok' }, online + ' online')), h('p', { class: 'xs muted' }, g.desc), ...Object.values(d.users).sort((a, b) => (b.online - a.online)).map((u) => h('a', { class: 'row', href: '#/u/' + u.id, style: { color: 'inherit' } }, avatar(u, 'sm', u.online), h('span', { class: 'small grow', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, u.name), u.vip ? h('span', { class: 'vip' }, icon('crown', 'sm')) : null)));
  }
  await load(); S.on.group = (d) => { if (!d.id || d.id === id) load().catch(() => {}); }; S.on.presence = debounce(() => load().catch(() => {}), 1500);
});

/* ---------- Đơn hàng ---------- */
const OSTEPS = [['awaiting_payment', 'Chờ thanh toán'], ['paid', 'Đã thanh toán'], ['shipped', 'Đã gửi hàng'], ['done', 'Hoàn tất']];
addRoute(/^\/orders$/, async (app, m, q, alive) => {
  if (!requireLogin()) return; let tab = q.get('tab') || 'buying'; let data;
  const body = h('div', { class: 'col' });
  const tabs = h('div', { class: 'tabsbar', style: { marginBottom: '14px' } });
  async function load() { data = await api('/api/orders'); if (alive()) draw(); }
  function draw() {
    tabs.replaceChildren(...[['buying', 'Đơn mua', data.buying.length], ['selling', 'Đơn bán', data.selling.length]].map(([k, l, n]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } }, `${l} (${n})`)));
    const list = data[tab];
    body.replaceChildren(...(list.length ? list.map(orderCard) : [emptyState('orders', tab === 'buying' ? 'Bạn chưa mua món nào' : 'Bạn chưa bán món nào', 'Khi thắng đấu giá, mua ngay hoặc chốt deal, đơn hàng sẽ xuất hiện ở đây.', h('a', { class: 'btn primary', href: tab === 'buying' ? '#/' : '#/sell' }, tab === 'buying' ? 'Xem sàn' : 'Đăng bán món đồ'))]));
  }
  function orderCard(o) {
    const idx = OSTEPS.findIndex((s) => s[0] === o.status); const other = o.role === 'buyer' ? o.seller : o.buyer;
    const act1 = o.canAdvance ? h('button', { class: 'btn ' + (o.status === 'awaiting_payment' ? 'accent' : 'primary'), onclick: () => (o.status === 'awaiting_payment' ? payModal(o) : advance(o)) }, o.status === 'awaiting_payment' ? 'Thanh toán ' + money(o.price) : o.advanceLabel) : (o.waitingFor ? h('span', { class: 'small muted' }, o.waitingFor === 'buyer' ? 'Đang chờ người mua thao tác' : 'Đang chờ người bán thao tác') : null);
    let review = null;
    if (o.status === 'done' && o.role === 'buyer') review = o.review ? h('div', { class: 'small' }, h('span', { class: 'stars' }, ...Array.from({ length: 5 }, (_, i) => icon('star', 'sm' + (i < o.review.rating ? ' fill' : '')))), ' ', o.review.text) : reviewForm(o);
    else if (o.status === 'done' && o.review) review = h('div', { class: 'small' }, 'Đánh giá của người mua: ', h('span', { class: 'stars' }, ...Array.from({ length: 5 }, (_, i) => icon('star', 'sm' + (i < o.review.rating ? ' fill' : '')))), ' ', o.review.text);
    return h('div', { class: 'card ord' }, o.item ? h('a', { href: '#/item/' + o.item.id }, artEl(o.item)) : h('div'), h('div', { class: 'col', style: { gap: '6px', minWidth: 0 } },
      h('div', { class: 'row sp wrap' }, h('div', null, o.item ? h('a', { href: '#/item/' + o.item.id, style: { fontWeight: 700 } }, o.item.title) : h('b', null, 'Món đã xoá'), h('div', { class: 'xs muted' }, `Lot ${o.item ? o.item.lot : ''} · ${o.role === 'buyer' ? 'Người bán' : 'Người mua'}: ${other.name} · ${dateTime(o.createdAt)}`)), h('div', { class: 'price' }, money(o.price))),
      h('div', { class: 'steps-bar' }, OSTEPS.map(([k, l], i) => h('div', { class: 'stp' + (i <= idx ? ' on' : '') }, h('i'), l))), h('div', { class: 'row wrap' }, act1, h('button', { class: 'btn sm', onclick: () => { api('/api/threads', { method: 'POST', body: { listingId: o.item.id } }).then((r) => { location.hash = '#/chat/' + r.id; }).catch((e) => toast(e.message, 'err')); }, disabled: o.role === 'seller' }, icon('chat', 'sm'), 'Nhắn người bán')), review));
  }
  async function advance(o) { const r = await act(null, () => api(`/api/orders/${o.id}/advance`, { method: 'POST' }), 'Đã cập nhật đơn hàng'); if (r) load(); }
  function payModal(o) {
    let method = 'qr'; const opts = h('div', { class: 'col', style: { gap: '8px' } });
    const draw = () => opts.replaceChildren(...[['qr', 'Chuyển khoản QR'], ['card', 'Thẻ ATM / Visa'], ['wallet', 'Ví điện tử']].map(([k, l]) => h('label', { class: 'defect', style: { cursor: 'pointer', outline: method === k ? '2px solid var(--accent)' : 'none' } }, h('input', { type: 'radio', name: 'pm', checked: method === k, onchange: () => { method = k; draw(); } }), l)));
    draw(); const ok = h('button', { class: 'btn accent', onclick: async () => { const r = await act(ok, () => api(`/api/orders/${o.id}/advance`, { method: 'POST' })); if (r) { mm.close(); toast('Thanh toán thành công. Tiền được giữ đến khi bạn nhận hàng.', 'ok'); load(); } } }, 'Xác nhận thanh toán');
    const mm = modal({ title: 'Thanh toán đơn hàng', body: h('div', { class: 'col' }, h('div', { class: 'row sp' }, h('span', { class: 'muted' }, 'Số tiền'), h('b', { class: 'price' }, money(o.price))), opts, h('p', { class: 'hint' }, 'Môi trường demo: không trừ tiền thật. Tiền được giữ an toàn và chỉ giải ngân cho người bán khi bạn xác nhận đã nhận hàng.')), actions: [h('button', { class: 'btn', onclick: () => mm.close() }, 'Để sau'), ok] });
  }
  function reviewForm(o) {
    let rating = 5; const text = h('input', { type: 'text', placeholder: 'Nhận xét về người bán (không bắt buộc)', maxlength: '300', 'aria-label': 'Nhận xét' }); const st = h('span', { class: 'stars' });
    const draw = () => st.replaceChildren(...Array.from({ length: 5 }, (_, i) => h('button', { type: 'button', 'aria-label': `${i + 1} sao`, class: i < rating ? 'on' : '', onclick: () => { rating = i + 1; draw(); } }, icon('star'))));
    draw(); const go = h('button', { class: 'btn sm primary', onclick: async () => { const r = await act(go, () => api(`/api/orders/${o.id}/review`, { method: 'POST', body: { rating, text: text.value } }), 'Cảm ơn bạn đã đánh giá'); if (r) load(); } }, 'Gửi đánh giá');
    return h('div', { class: 'col', style: { gap: '8px', borderTop: '1px solid var(--line)', paddingTop: '10px' } }, h('div', { class: 'lbl' }, 'Đánh giá người bán'), st, text, go);
  }
  app.append(h('h1', { style: { marginBottom: '14px' } }, 'Đơn hàng'), tabs, body); await load();
});

/* ---------- Hồ sơ ---------- */
function profileHead(u, mine, extra) {
  return h('div', { class: 'card row wrap', style: { gap: '16px' } }, avatar(u, 'lg'), h('div', { class: 'grow' }, h('div', { class: 'row wrap', style: { gap: '8px' } }, h('h1', null, u.name), u.vip ? h('span', { class: 'pill accent' }, icon('crown', 'sm'), u.role === 'admin' ? 'Chủ sàn' : 'VIP') : null, u.demo ? h('span', { class: 'pill' }, 'Tài khoản demo') : null),
    h('div', { class: 'small muted' }, '@' + u.username + ' · Tham gia ' + new Date(u.joined).toLocaleDateString('vi-VN')), h('div', { style: { margin: '6px 0' } }, stars(u.rating, u.ratingCount)), u.bio ? h('p', { class: 'small' }, u.bio) : null), extra);
}
addRoute(/^\/me$/, async (app, m, q, alive) => {
  if (!requireLogin()) return; const u = S.me; let tab = q.get('tab') || 'selling'; const body = h('div'); const tabs = h('div', { class: 'tabsbar', style: { margin: '16px 0' } });
  const T = [['selling', 'Đang bán / đã đăng'], ['bids', 'Đang đấu giá'], ['watch', 'Yêu thích'], ['account', 'Tài khoản']];
  async function draw() {
    tabs.replaceChildren(...T.map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; history.replaceState(null, '', '#/me?tab=' + k); draw(); } }, l)));
    if (tab === 'account') { accountTab(); return; }
    body.replaceChildren(h('div', { class: 'grid' }, Array.from({ length: 4 }, () => h('div', { class: 'skel' }))));
    const d = await api('/api/listings' + (tab === 'selling' ? qs({ seller: u.id, status: 'all', sort: 'newest' }) : tab === 'bids' ? qs({ bidding: 1, status: 'all', sort: 'newest' }) : qs({ watch: 1, status: 'all' }))); if (!alive() || tab === 'account') return;
    body.replaceChildren(d.items.length ? h('div', { class: 'grid' }, d.items.map(lotCard)) : emptyState(tab === 'selling' ? 'tag' : tab === 'bids' ? 'gavel' : 'heart', tab === 'selling' ? 'Bạn chưa đăng món nào' : tab === 'bids' ? 'Bạn chưa đặt giá món nào' : 'Chưa có món yêu thích', tab === 'selling' ? 'Đăng món đầu tiên để bắt đầu bán.' : 'Khám phá sàn để tìm món bạn thích.', h('a', { class: 'btn accent', href: tab === 'selling' ? '#/sell' : '#/' }, tab === 'selling' ? 'Đăng bán' : 'Xem sàn')));
  }
  function accountTab() {
    const name = h('input', { type: 'text', id: 'p-name', value: u.name, maxlength: '40' }), bio = h('textarea', { id: 'p-bio', maxlength: '240', rows: '3' }); bio.value = u.bio || '';
    const sv = h('button', { class: 'btn primary', onclick: async () => { const r = await act(sv, () => api('/api/me', { method: 'PATCH', body: { name: name.value, bio: bio.value } }), 'Đã lưu hồ sơ'); if (r) { S.me = r.user; renderNav(); render(); } } }, 'Lưu hồ sơ');
    const op = h('input', { type: 'password', id: 'p-old', autocomplete: 'current-password' }), np = h('input', { type: 'password', id: 'p-new', autocomplete: 'new-password' });
    const cp = h('button', { class: 'btn', onclick: async () => { const r = await act(cp, () => api('/api/password', { method: 'POST', body: { old: op.value, password: np.value } }), 'Đã đổi mật khẩu'); if (r) { op.value = ''; np.value = ''; } } }, 'Đổi mật khẩu');
    body.replaceChildren(h('div', { class: 'two' }, h('div', { class: 'card col' }, h('h2', null, 'Hồ sơ'), h('div', { class: 'field' }, h('label', { for: 'p-name' }, 'Tên hiển thị'), name), h('div', { class: 'field' }, h('label', { for: 'p-bio' }, 'Giới thiệu'), bio), sv),
      h('div', { class: 'col' }, h('div', { class: 'card col' }, h('h2', null, 'Đổi mật khẩu'), h('div', { class: 'field' }, h('label', { for: 'p-old' }, 'Mật khẩu hiện tại'), op), h('div', { class: 'field' }, h('label', { for: 'p-new' }, 'Mật khẩu mới'), np), cp),
        h('div', { class: 'card col' }, h('h2', null, 'Thành viên VIP'), u.vip ? h('p', null, u.isAdmin ? 'Chủ sàn luôn có quyền VIP.' : 'VIP còn hiệu lực đến ' + new Date(u.vipUntil).toLocaleDateString('vi-VN') + '.') : h('p', { class: 'muted' }, 'Mở khoá các nhóm chat VIP và huy hiệu VIP.'), !u.vip ? h('button', { class: 'btn accent', onclick: openVip }, icon('crown', 'sm'), 'Nâng cấp VIP') : null))));
  }
  app.append(profileHead(u, true, h('a', { class: 'btn accent', href: '#/sell' }, icon('plus', 'sm'), 'Đăng bán')), tabs, body); await draw();
  S.on.listing = debounce(() => { if (alive() && tab !== 'account') draw(); }, 800);
});
addRoute(/^\/u\/([a-f0-9]+)$/, async (app, m) => {
  const d = await api('/api/users/' + m[1]); document.title = d.user.name + ' – Bid Master';
  app.append(profileHead(d.user, false, h('div', { class: 'col', style: { alignItems: 'flex-end' } }, h('span', { class: 'pill ok' }, d.sold + ' giao dịch'))),
    h('div', { class: 'section' }, h('h2', null, 'Đang bán (' + d.items.length + ')'), d.items.length ? h('div', { class: 'grid' }, d.items.map(lotCard)) : h('p', { class: 'muted' }, 'Hiện chưa có món nào đang bán.')),
    h('div', { class: 'section' }, h('h2', null, 'Đánh giá (' + d.reviews.length + ')'), d.reviews.length ? d.reviews.map((r) => h('div', { class: 'card flat' }, h('div', { class: 'row sp' }, h('b', null, r.by), h('span', { class: 'stars' }, ...Array.from({ length: 5 }, (_, i) => icon('star', 'sm' + (i < r.rating ? ' fill' : ''))))), r.text ? h('p', { class: 'small' }, r.text) : null, h('div', { class: 'xs muted' }, r.item + ' · ' + ago(r.at)))) : h('p', { class: 'muted' }, 'Chưa có đánh giá nào.')));
});

/* ---------- Quản trị ---------- */
addRoute(/^\/admin$/, async (app, m, q, alive) => {
  if (!requireLogin()) return; if (!S.me.isAdmin) { app.append(emptyState('lock', 'Chỉ dành cho chủ sàn', 'Tài khoản của bạn không có quyền quản trị.', h('a', { class: 'btn primary', href: '#/' }, 'Về trang chủ'))); return; }
  const stats = h('div', { class: 'stats' }), users = h('div', { class: 'scroll-x' }), groups = h('div', { class: 'col' });
  async function load() {
    const [s, u, g] = await Promise.all([api('/api/admin/stats'), api('/api/admin/users'), api('/api/groups')]); if (!alive()) return;
    stats.replaceChildren(...[['Người dùng thật', s.users], ['Đang online', s.online], ['Thành viên VIP', s.vips], ['Món đang bán', s.active], ['Phiên đấu giá', s.auctions], ['Lượt đặt giá', s.bids], ['Cuộc trò chuyện', s.threads], ['Đơn hàng', s.orders], ['Tổng giá trị GD', money(s.revenue)]].map(([l, v]) => h('div', { class: 'stat' }, h('b', { class: 'num' }, v), h('span', { class: 'small muted' }, l))));
    users.replaceChildren(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Người dùng', 'Loại', 'VIP', 'Trạng thái', ''].map((x) => h('th', null, x)))), h('tbody', null, u.items.map((x) => h('tr', null, h('td', null, h('div', { class: 'row' }, avatar(x, 'sm', x.online), h('div', null, h('b', null, x.name), h('div', { class: 'xs muted' }, '@' + x.username)))), h('td', null, x.bot ? 'Demo (bot)' : 'Thật'), h('td', null, x.vip ? 'VIP' : '–'), h('td', null, x.banned ? h('span', { class: 'pill live' }, 'Đã khoá') : x.online ? h('span', { class: 'pill ok' }, 'Online') : h('span', { class: 'pill' }, 'Offline')),
      h('td', null, h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: async () => { await act(null, () => api('/api/admin/users/' + x.id, { method: 'POST', body: { vip: !x.vip } }), x.vip ? 'Đã gỡ VIP' : 'Đã cấp VIP'); load(); } }, x.vip ? 'Gỡ VIP' : 'Cấp VIP'), h('button', { class: 'btn sm ' + (x.banned ? '' : 'danger'), onclick: async () => { await act(null, () => api('/api/admin/users/' + x.id, { method: 'POST', body: { banned: !x.banned } }), x.banned ? 'Đã mở khoá' : 'Đã khoá tài khoản'); load(); } }, x.banned ? 'Mở khoá' : 'Khoá'))))))));
    groups.replaceChildren(...g.items.map((x) => h('div', { class: 'row sp card flat', style: { padding: '10px 14px' } }, h('div', null, h('b', null, x.name), x.vipOnly ? h('span', { class: 'pill accent', style: { marginLeft: '8px' } }, 'VIP') : null, h('div', { class: 'xs muted' }, x.members + ' thành viên')), h('div', { class: 'row' }, h('a', { class: 'btn sm', href: '#/group/' + x.id }, 'Mở'), h('button', { class: 'btn sm danger', onclick: async () => { if (!(await confirmBox(`Xoá nhóm "${x.name}"?`, 'Xoá nhóm', true))) return; await act(null, () => api('/api/admin/groups/' + x.id, { method: 'DELETE' }), 'Đã xoá nhóm'); load(); } }, 'Xoá')))));
  }
  const gname = h('input', { type: 'text', id: 'g-name', placeholder: 'Tên nhóm mới', maxlength: '50' }), gdesc = h('input', { type: 'text', id: 'g-desc', placeholder: 'Mô tả ngắn', maxlength: '200' }), gvip = h('input', { type: 'checkbox', id: 'g-vip' });
  const mk = h('button', { class: 'btn primary', onclick: async () => { const r = await act(mk, () => api('/api/admin/groups', { method: 'POST', body: { name: gname.value, desc: gdesc.value, vipOnly: gvip.checked } }), 'Đã tạo nhóm'); if (r) { gname.value = ''; gdesc.value = ''; gvip.checked = false; load(); } } }, 'Tạo nhóm');
  const rs = h('button', { class: 'btn danger', onclick: async () => { if (!(await confirmBox('Xoá toàn bộ dữ liệu và nạp lại dữ liệu mẫu? Mọi tài khoản, món đồ, tin nhắn sẽ mất. Bạn sẽ phải đăng nhập lại.', 'Đặt lại dữ liệu', true))) return; const r = await act(rs, () => api('/api/admin/reset', { method: 'POST' })); if (r) { S.me = null; connectSSE(); renderNav(); location.hash = '#/login'; toast('Đã đặt lại dữ liệu mẫu. Hãy đăng nhập lại.', 'ok'); } } }, icon('trash', 'sm'), 'Đặt lại dữ liệu demo');
  app.append(h('div', { class: 'hero' }, h('div', null, h('h1', null, 'Quản trị sàn'), h('p', { class: 'muted' }, 'Toàn quyền: quản lý người dùng, VIP, nhóm chat. Bạn vào được mọi nhóm mà không cần VIP.'))), stats,
    h('div', { class: 'section' }, h('h2', null, 'Người dùng'), h('div', { class: 'card flat' }, users)),
    h('div', { class: 'section' }, h('h2', null, 'Nhóm chat'), groups, h('div', { class: 'card flat col' }, h('h3', null, 'Tạo nhóm mới'), h('div', { class: 'two' }, gname, gdesc), h('label', { class: 'row', for: 'g-vip' }, gvip, 'Chỉ dành cho VIP'), mk)),
    h('div', { class: 'section' }, h('h2', null, 'Dữ liệu demo'), h('div', { class: 'row' }, rs)));
  await load(); S.on.presence = debounce(() => load().catch(() => {}), 2000);
});
