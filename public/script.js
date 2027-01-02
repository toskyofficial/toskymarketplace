const WA = '6283819768092';
const $ = id => document.getElementById(id);
const h = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.flat().filter(Boolean));
  return e;
};
const rp = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let data = { products: [], store: { links: [], faq: [], notices: {} } };
let cart = load('cart'), wish = load('wish'), recent = load('recent');
let pollTimer = null, ordering = false, popupShown = false;

function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
function toast(m) {
  ($('dlg').open ? $('dlg') : document.body).append($('toast'));
  $('toast').textContent = m;
  setTimeout(() => ($('toast').textContent = ''), 3000);
}
async function api(a, body = {}) {
  const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, a }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
const run = fn => async () => { try { await fn(); } catch (e) { toast(e.message); } };
const btn = (t, fn, cls = '') => h('button', { type: 'button', textContent: t, className: cls, onclick: run(fn) });
function modal(title, ...nodes) {
  stopPoll();
  $('box').replaceChildren(h('h2', { textContent: title }), ...nodes.flat().filter(Boolean));
  if (!$('dlg').open) $('dlg').showModal();
}
function form(fields, label, fn) {
  const el = {};
  const rows = fields.map(([n, l, v = '', t]) => {
    el[n] = Array.isArray(t)
      ? h('select', {}, t.map(o => h('option', { textContent: o })))
      : t === 'area' ? h('textarea') : h('input', { type: t || 'text' });
    if (v !== '') el[n].value = v;
    return h('label', {}, l, el[n]);
  });
  return h('div', {}, rows, h('p', {}, btn(label, () => fn(Object.fromEntries(Object.entries(el).map(([k, e]) => [k, e.value]))), 'main')));
}
const copy = async t => { await navigator.clipboard.writeText(t); toast('Disalin'); };
const output = t => modal('Hasil', h('pre', { textContent: t }), h('div', { className: 'row' }, btn('Salin', () => copy(t), 'main'), btn('Kirim WA', () => open('https://wa.me/?text=' + encodeURIComponent(t)))));

function applyNotices(n = {}) {
  const m = n.marquee || {};
  const mw = $('marqueeWrap'), mt = $('marqueeText');
  if (m.on && m.text) {
    mw.className = 'marquee-wrap ' + (['promo', 'penting'].includes(m.tone) ? m.tone : '');
    mt.textContent = m.text;
  } else mw.className = 'marquee-wrap hidden';

  const bn = n.banner || {};
  const bEl = $('banner'), bTxt = $('bannerText');
  if (bn.on && bn.text) {
    bEl.className = 'banner ' + (['promo', 'penting'].includes(bn.tone) ? bn.tone : '');
    bTxt.textContent = bn.text;
  } else bEl.className = 'banner hidden';

  const p = n.popup || {};
  if (!popupShown && p.on && (p.title || p.text)) {
    const today = new Date().toISOString().slice(0, 10);
    const seenKey = 'popup_seen_' + today;
    if (!p.once || localStorage.getItem(seenKey) !== '1') {
      popupShown = true;
      if (p.once) localStorage.setItem(seenKey, '1');
      modal(p.title || 'Pengumuman',
        h('pre', { textContent: p.text || '' }),
        h('div', { className: 'row' },
          p.btn_label && p.btn_url ? h('a', { href: p.btn_url, target: '_blank', rel: 'noopener', textContent: p.btn_label }) : null,
          btn('Mengerti', () => $('dlg').close(), 'main')
        )
      );
    }
  }
}

function toggleWish(id) {
  wish = wish.includes(id) ? wish.filter(x => x !== id) : [...wish, id];
  save('wish', wish);
  toast(wish.includes(id) ? 'Ditambah ke wishlist' : 'Dihapus dari wishlist');
  render();
}
function pushRecent(id) {
  recent = [id, ...recent.filter(x => x !== id)].slice(0, 6);
  save('recent', recent);
  renderRecent();
}
function renderRecent() {
  const items = recent.map(id => data.products.find(p => p.id === id)).filter(Boolean);
  if (!items.length) return $('recentBox').replaceChildren();
  $('recentBox').replaceChildren(
    h('h3', { textContent: 'Terakhir dilihat' }),
    h('div', { className: 'row' }, items.map(p => btn(p.name, () => openDetail(p), 'sm')))
  );
}
function openDetail(p) {
  pushRecent(p.id);
  const shareText = `${p.name} — ${rp(p.price)} di TOSKY MARKET\n${location.origin}`;
  modal(p.name,
    p.badge ? h('span', { className: 'badge', textContent: p.badge }) : null,
    h('pre', { textContent: p.description || '-' }),
    h('p', {}, p.price_original > p.price ? h('span', { className: 'strike', textContent: rp(p.price_original) }) : null, h('span', { className: 'price', textContent: rp(p.price) })),
    h('small', { textContent: p.stock ? `Stok tersedia: ${p.stock}` : 'Stok habis' }),
    h('p', { className: 'row' },
      p.stock ? btn('Tambah ke keranjang', () => add(p), 'main') : null,
      btn(wish.includes(p.id) ? 'Hapus Wishlist' : 'Wishlist', () => toggleWish(p.id)),
      btn('Share', () => copy(shareText))
    )
  );
}
function render() {
  const q = $('q').value.toLowerCase(), c = $('cat').value, st = $('stk').value, s = $('sort').value;
  let list = data.products.filter(p =>
    (!c || p.category === c) &&
    (st === 'all' || (st === 'ready' ? p.stock > 0 : p.stock <= 0)) &&
    (p.name + p.description).toLowerCase().includes(q)
  );
  if (s !== 'new') list.sort((a, b) => (s === 'low' ? a.price - b.price : b.price - a.price));
  $('list').replaceChildren(
    ...list.map(p =>
      h('div', { className: 'card' },
        h('div', { className: 'card-head' },
          h('small', { textContent: p.category }),
          p.badge ? h('span', { className: 'badge', textContent: p.badge }) : null
        ),
        h('b', { textContent: p.name }),
        h('small', { textContent: p.stock ? `Stok ${p.stock}` : 'Habis' }),
        h('div', {}, p.price_original > p.price ? h('span', { className: 'strike', textContent: rp(p.price_original) }) : null, h('span', { className: 'price', textContent: rp(p.price) })),
        h('div', { className: 'row' },
          btn('Detail', () => openDetail(p), 'sm'),
          btn(wish.includes(p.id) ? '★' : '☆', () => toggleWish(p.id), 'sm')
        )
      )
    )
  );
  if (!list.length) $('list').textContent = 'Belum ada produk sesuai filter.';
  renderRecent();
}
function add(p) {
  const i = cart.find(x => x.id === p.id);
  if ((i?.qty || 0) >= p.stock) return toast('Stok tidak cukup');
  i ? i.qty++ : cart.push({ id: p.id, qty: 1 });
  save('cart', cart);
  toast('Masuk keranjang');
}
function showWish() {
  const items = wish.map(id => data.products.find(p => p.id === id)).filter(Boolean);
  modal('Wishlist', items.length ? items.map(p => h('p', { className: 'row' }, `${p.name} (${rp(p.price)})`, btn('Buka', () => openDetail(p), 'sm'), btn('Hapus', () => { toggleWish(p.id); showWish(); }, 'sm'))) : h('p', { textContent: 'Wishlist masih kosong.' }));
}
function showFaq() {
  const faqs = data.store?.faq || [];
  modal('FAQ & Garansi', faqs.length ? faqs.map(f => h('div', { className: 'card' }, h('b', { textContent: f.q }), h('small', { textContent: f.a }))) : h('p', { textContent: 'Belum ada FAQ.' }));
}
function showPayment(o) {
  const msg = `Halo admin, konfirmasi order ${o.code}\nTotal: ${rp(o.amount_to_pay || o.total)}`;
  modal('Pembayaran QRIS', [
    h('p', {}, h('b', { textContent: `Order: ${o.code}` })),
    h('p', { textContent: `Status: ${o.status || 'PENDING'}` }),
    h('p', { className: 'price', textContent: `Bayar persis: ${rp(o.amount_to_pay || o.total)}` }),
    (o.fee || o.unique_code) ? h('small', { textContent: `Termasuk kode unik ${rp(o.unique_code || 0)} & fee ${rp(o.fee || 0)}` }) : null,
    o.expires_at ? h('small', { textContent: `Batas bayar: ${new Date(o.expires_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB` }) : null,
    o.qris_url ? h('img', { src: o.qris_url, alt: 'QRIS Pembayaran', style: 'max-width:260px;width:100%;border-radius:12px;margin:8px auto;display:block;background:#fff;padding:6px' }) : null,
    o.error ? h('p', { textContent: `QRIS gagal dibuat: ${o.error}. Silakan bayar/konfirmasi lewat WhatsApp.` }) : null,
    h('div', { className: 'row' },
      btn('Cek status', async () => {
        const s = await api('status', { code: o.code, token: o.token });
        if (s.status === 'PAID' || s.status === 'DONE') { stopPoll(); output([o.code, s.status, rp(s.total), ...s.delivery].join('\n')); }
        else toast(`Status: ${s.status}`);
      }, 'main'),
      btn('Batalkan order', async () => {
        const s = await api('cancel', { code: o.code, token: o.token });
        stopPoll();
        if (s.status === 'PAID' || s.status === 'DONE') output([o.code, s.status, ...s.delivery].join('\n'));
        else modal('Dibatalkan', h('p', { textContent: `Order ${o.code} berstatus ${s.status}.` }));
      }),
      h('a', { href: `https://wa.me/${WA}?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener', textContent: 'Konfirmasi WA' })
    ),
  ]);

  if (o.qris_url && (o.status === 'PENDING' || !o.status)) {
    let ticks = 0;
    pollTimer = setInterval(async () => {
      if (++ticks > 120 || !$('dlg').open) return stopPoll();
      try {
        const s = await api('status', { code: o.code, token: o.token });
        if (s.status === 'PAID' || s.status === 'DONE') { stopPoll(); output([o.code, s.status, rp(s.total), ...s.delivery].join('\n')); }
        else if (['EXPIRED', 'BATAL', 'PERLU_ADMIN'].includes(s.status)) { stopPoll(); toast(`Status berubah: ${s.status}`); }
      } catch {}
    }, 5000);
  }
}
function showCart() {
  cart = cart.filter(i => data.products.some(p => p.id === i.id));
  save('cart', cart);
  let total = 0;
  const rows = cart.map(i => {
    const p = data.products.find(p => p.id === i.id);
    total += p.price * i.qty;
    return h('p', { className: 'row' }, `${p.name} × ${i.qty} = ${rp(p.price * i.qty)}`,
      btn('-', () => { if (!--i.qty) cart = cart.filter(x => x !== i); save('cart', cart); showCart(); }, 'sm'),
      btn('+', () => { add(p); showCart(); }, 'sm')
    );
  });
  if (!rows.length) return modal('Keranjang', h('p', { textContent: 'Keranjang masih kosong.' }));
  modal('Keranjang', rows, h('b', { textContent: 'Subtotal ' + rp(total) }),
    form([['name', 'Nama'], ['note', 'Catatan'], ['voucher', 'Kode voucher']], 'Buat order', async f => {
      if (ordering) return;
      ordering = true;
      try {
        const o = await api('order', { ...f, items: cart });
        save('orders', [{ code: o.code, token: o.token }, ...load('orders')]);
        cart = []; save('cart', cart);
        showPayment({ ...o, status: 'PENDING' });
      } finally { ordering = false; }
    })
  );
}
function history() {
  const list = load('orders');
  modal('Riwayat order', list.length
    ? list.map(o => h('p', { className: 'row' }, o.code,
        btn('Buka / Cek', async () => {
          const s = await api('status', o);
          if (s.status === 'PAID' || s.status === 'DONE') output([o.code, s.status, rp(s.total), ...s.delivery].join('\n'));
          else showPayment({ ...o, ...s });
        }, 'sm')))
    : h('p', { textContent: 'Belum ada riwayat order.' })
  );
}
function tier() {
  modal('Mode harga',
    form([['pin', 'PIN tier', '', 'password']], 'Masuk', async f => { await api('tier', f); $('dlg').close(); await refresh(); }),
    btn('Kembali ke Publik', async () => { await api('logout'); $('dlg').close(); await refresh(); })
  );
}
const num = v => Number(v) || 0;
function tools() {
  const t = (name, fields, calc) => btn(name, () => modal(name, form(fields, 'Hitung / Buat', f => output(calc(f)))));
  modal('Tools JB & Kasir',
    h('div', { className: 'row' },
      t('Kembalian', [['total', 'Total belanja', '', 'number'], ['bayar', 'Uang diterima', '', 'number']], f => { const d = num(f.bayar) - num(f.total); return (d < 0 ? 'Kurang ' : 'Kembali ') + rp(Math.abs(d)); }),
      t('Diskon', [['h', 'Harga awal', '', 'number'], ['p', 'Diskon %', 10, 'number']], f => { const pot = num(f.h) * num(f.p) / 100; return `Potongan ${rp(pot)}\nHarga akhir ${rp(num(f.h) - pot)}`; }),
      t('Profit', [['m', 'Modal', '', 'number'], ['j', 'Harga jual', '', 'number'], ['fee', 'Fee', 0, 'number']], f => { const u = num(f.j) - num(f.m) - num(f.fee); return `Untung ${rp(u)}\nMargin ${num(f.j) ? ((u / num(f.j)) * 100).toFixed(1) : 0}%`; }),
      t('Fee rekber', [['n', 'Nominal', '', 'number'], ['p', 'Fee %', 2, 'number'], ['s', 'Ditanggung', '', ['Pembeli', 'Penjual', 'Split']]], f => { const fee = (num(f.n) * num(f.p)) / 100, b = f.s === 'Pembeli' ? fee : f.s === 'Split' ? fee / 2 : 0; return `Fee ${rp(fee)}\nPembeli bayar ${rp(num(f.n) + b)}\nPenjual terima ${rp(num(f.n) - fee + b)}`; }),
      t('Posting JB', [['a', 'Nama barang/akun'], ['s', 'Spek', '', 'area'], ['m', 'Minus'], ['h', 'Harga', '', 'number'], ['st', 'Status', '', ['NEGO', 'NETT']]], f => `JUAL ${f.a}\nSpek: ${f.s}\nMinus: ${f.m}\nHarga: ${rp(num(f.h))} (${f.st})\nMinat: wa.me/${WA}`),
      t('Struk', [['i', 'Daftar barang', '', 'area'], ['n', 'Total', '', 'number'], ['s', 'Status', '', ['LUNAS', 'DP', 'PENDING']]], f => `TOSKY MARKET\n${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB\n${f.i}\nTotal: ${rp(num(f.n))}\nStatus: ${f.s}`),
      btn('Salin price list', () => copy(data.products.filter(p => p.stock).map(p => `${p.name}: ${rp(p.price)}`).join('\n')))
    )
  );
}
async function admin() {
  let d;
  try { d = await api('data'); }
  catch { return modal('Admin', form([['password', 'Password', '', 'password']], 'Masuk', async f => { await api('login', f); await admin(); })); }
  const send = a => async f => { await api(a, f); await refresh(); await admin(); toast('Tersimpan'); };
  const edit = (p = {}) => modal('Produk',
    form([
      ['name', 'Nama', p.name], ['category', 'Kategori', p.category], ['badge', 'Badge (Promo/Baru)', p.badge],
      ['description', 'Deskripsi', p.description, 'area'], ['stock', 'Stok', p.stock, 'number'],
      ['price_original', 'Harga coret (0 = nonaktif)', p.price_original || 0, 'number'],
      ['price', 'Harga publik', p.price, 'number'], ['price_reseller', 'Harga reseller', p.price_reseller, 'number'],
      ['price_partner', 'Harga partner', p.price_partner, 'number'], ['price_ceo', 'Harga CEO', p.price_ceo, 'number'],
      ['delivery', 'Data kirim otomatis', p.delivery, 'area'], ['active', 'Tampilkan', p.active === false ? 'tidak' : 'ya', ['ya', 'tidak']],
    ], 'Simpan', f => send('product')({ ...f, id: p.id })),
    p.id ? btn('Hapus produk', () => send('delproduct')({ id: p.id })) : null
  );

  modal('Admin',
    h('div', { className: 'row' },
      btn('Tambah produk', () => edit(), 'main'),
      btn('Mutasi HeroPay', async () => { const m = await api('mutasi'); output(JSON.stringify(m.mutasi, null, 2)); }),
      btn('Voucher', () => modal('Voucher', d.vouchers.map(v => h('p', { className: 'row' }, `${v.code}: ${v.value} ${v.kind}${v.active ? '' : ' (off)'}`, btn('Hapus', () => send('delvoucher')({ code: v.code }), 'sm'))), form([['code', 'Kode'], ['kind', 'Jenis', '', ['persen', 'nominal']], ['value', 'Nilai', '', 'number'], ['min_total', 'Min belanja', 0, 'number'], ['active', 'Aktif', '', ['ya', 'tidak']]], 'Simpan', send('voucher')))),
      btn('Toko & Pengumuman', () => modal('Pengaturan Toko & Pengumuman', form([
        ['status', 'Status', d.store.status, ['BUKA', 'SIBUK', 'TUTUP']],
        ['announcement', 'Pengumuman singkat (bawah banner)', d.store.announcement],
        ['notices_json', 'JSON Full Pengumuman (marquee, popup, banner)', JSON.stringify(d.store.notices || {}, null, 2), 'area'],
        ['links_json', 'JSON Link Komunitas', JSON.stringify(d.store.links || [], null, 2), 'area'],
        ['faq_json', 'JSON FAQ', JSON.stringify(d.store.faq || [], null, 2), 'area'],
      ], 'Simpan', send('store')))),
      btn('Backup JSON', async () => { const r = await api('backup'); output(JSON.stringify(r.backup, null, 2)); }),
      btn('Restore JSON', () => modal('Restore (tanpa rahasia)', form([['raw', 'Tempel JSON backup', '', 'area']], 'Restore', async f => { await api('restore', { data: JSON.parse(f.raw) }); await refresh(); await admin(); toast('Dipulihkan'); })))
    ),
    h('h3', { textContent: 'Produk' }),
    h('div', { className: 'row' }, d.products.map(p => btn(`${p.name} (${p.stock})`, () => edit(p), 'sm'))),
    h('h3', { textContent: 'Order' }),
    d.orders.map(o => h('div', { className: 'card' },
      h('pre', { textContent: `${o.code} [${o.status}]${o.idtrx ? ' | ' + o.idtrx : ''}\n${o.name} | ${o.note}\n${o.items.map(i => i.name + ' × ' + i.qty).join(', ')}\n${rp(o.amount_to_pay || o.total)}` }),
      h('div', { className: 'row' },
        btn('Sinkronkan', async () => { const r = await api('sync', { code: o.code }); toast(`Status: ${r.status}`); await admin(); }, 'sm'),
        ['PAID', 'DONE', 'BATAL'].map(status => btn(status, () => send('setstatus')({ code: o.code, status }), 'sm'))
      )
    ))
  );
}
async function refresh() {
  data = await api('catalog');
  $('info').textContent = `${data.store.status} • harga ${data.tier || 'publik'}`;
  $('ann').textContent = data.store.announcement || '';
  const old = $('cat').value;
  $('cat').replaceChildren(h('option', { value: '', textContent: 'Semua kategori' }), ...[...new Set(data.products.map(p => p.category))].map(c => h('option', { textContent: c })));
  $('cat').value = old; if ($('cat').selectedIndex < 0) $('cat').value = '';
  const links = data.store.links || [];
  $('links').replaceChildren(...links.map(l => h('a', { textContent: l.label, href: l.url, target: '_blank', rel: 'noopener' })));
  applyNotices(data.store.notices);
  render();
}

$('nav').append(
  btn('Keranjang', showCart, 'main'),
  btn('Wishlist', showWish),
  btn('Tools JB', tools),
  btn('Riwayat', history),
  btn('FAQ', showFaq),
  btn('Mode harga', tier)
);
$('bannerClose').onclick = () => $('banner').classList.add('hidden');
$('q').oninput = $('cat').onchange = $('stk').onchange = $('sort').onchange = render;
$('x').onclick = () => { stopPoll(); $('dlg').close(); };
let taps = 0, timer;
$('logo').onclick = () => { clearTimeout(timer); timer = setTimeout(() => (taps = 0), 800); if (++taps === 5) { taps = 0; run(admin)(); } };
refresh().catch(e => ($('list').textContent = e.message));
