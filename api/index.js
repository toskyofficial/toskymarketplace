const crypto = require('crypto');
const E = process.env;
const HEROPAY_BASE = 'https://pay.malawalipayment.web.id';

async function db(path, method = 'GET', body) {
  const r = await fetch(`${E.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    body: body && JSON.stringify(body),
    headers: {
      apikey: E.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${E.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation,resolution=merge-duplicates',
    },
  });
  if (!r.ok) {
    console.error(await r.text());
    throw new Error('Database menolak permintaan');
  }
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const sign = s => crypto.createHmac('sha256', E.SESSION_SECRET).update(s).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sign(String(a))), Buffer.from(sign(String(b))));

function session(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|; )${name}=(\\w+)\\.(\\d+)\\.(\\w+)`));
  return m && +m[2] > Date.now() && same(m[3], sign(`${name}.${m[1]}.${m[2]}`)) ? m[1] : null;
}

function cookie(res, name, role) {
  const exp = Date.now() + 4 * 36e5;
  res.setHeader(
    'Set-Cookie',
    `${name}=${role}.${exp}.${sign(`${name}.${role}.${exp}`)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${role ? 14400 : 0}`
  );
}

async function limit(req, kind, max) {
  const k = kind + ':' + (req.headers['x-real-ip'] || 'unknown');
  await db('hits', 'POST', { k });
  const since = new Date(Date.now() - 9e5).toISOString();
  const n = await db(`hits?select=k&k=eq.${encodeURIComponent(k)}&at=gt.${since}&limit=${max + 1}`);
  if (n.length > max) throw new Error('Terlalu banyak percobaan, coba 15 menit lagi');
}

const txt = (v, n) => String(v ?? '').slice(0, n);
const int = v => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1e9) throw new Error('Angka tidak valid');
  return n;
};
const priceKey = t => (t ? 'price_' + t : 'price');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DEFAULT_NOTICES = {
  marquee: { on: true, tone: 'info', text: 'Selamat datang di TOSKY MARKET — Checkout instan via QRIS & WA Admin' },
  popup: { on: false, once: true, title: 'Info Promo', text: 'Cek promo terbaru di grup resmi kami.', btn_label: 'Join Grup WA', btn_url: 'https://chat.whatsapp.com/LkQMQdOsijT7twZRCSAkZk' },
  banner: { on: false, tone: 'promo', text: '' },
};

async function heroCall(path, params, { retry = false } = {}) {
  if (!E.HEROPAY_API_KEY) throw new Error('Pembayaran otomatis belum dikonfigurasi');
  const q = new URLSearchParams({ apikey: E.HEROPAY_API_KEY, ...params });
  const delays = retry ? [0, 2000, 4000, 8000] : [0];
  let lastErr = new Error('Gagal menghubungi payment gateway');

  for (let i = 0; i < delays.length; i++) {
    if (delays[i]) await sleep(delays[i]);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const r = await fetch(`${HEROPAY_BASE}${path}?${q.toString()}`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (r.status === 401) throw new Error('Autentikasi payment gateway ditolak (401)');
      if (r.status === 429) {
        lastErr = new Error('Terlalu banyak permintaan ke payment gateway (429)');
        if (retry && i < delays.length - 1) continue;
        throw lastErr;
      }
      if (r.status === 503) {
        lastErr = new Error('Payment gateway sedang sibuk (503)');
        if (retry && i < delays.length - 1) continue;
        throw lastErr;
      }
      const data = await r.json().catch(() => null);
      if (!data) throw new Error('Respons payment gateway tidak valid');
      return data;
    } catch (e) {
      clearTimeout(timer);
      if (e.name === 'AbortError') {
        lastErr = new Error('Koneksi ke payment gateway timeout');
        if (retry && i < delays.length - 1) continue;
        throw lastErr;
      }
      if (!retry || i === delays.length - 1) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}

async function syncOrderPayment(o) {
  if (o.status !== 'PENDING' || !o.idtrx) return o.status;
  const res = await heroCall('/payment/check', { idtrx: o.idtrx }, { retry: true });
  const code = String(res.code || '').toUpperCase();

  if (code === 'PAYMENT_EXPIRED') {
    await db(`orders?code=eq.${encodeURIComponent(o.code)}&status=eq.PENDING`, 'PATCH', { status: 'EXPIRED' });
    return 'EXPIRED';
  }
  if (code === 'PAYMENT_CANCELLED') {
    await db(`orders?code=eq.${encodeURIComponent(o.code)}&status=eq.PENDING`, 'PATCH', { status: 'BATAL' });
    return 'BATAL';
  }

  const paidByCode = code === 'PAYMENT_PAID' || code === 'PAYMENT_ALREADY_PAID';
  const saldoAdded = Number(res.saldo_added ?? res.result?.amount_paid ?? res.result?.amount_to_pay ?? 0);
  const paidBySaldo = res.status === true && saldoAdded > 0;

  if (paidByCode || paidBySaldo) {
    const expected = Number(o.amount_to_pay || o.total);
    if (saldoAdded > 0 && saldoAdded !== expected) {
      await db(`orders?code=eq.${encodeURIComponent(o.code)}&status=eq.PENDING`, 'PATCH', { status: 'PERLU_ADMIN' });
      return 'PERLU_ADMIN';
    }
    const newStatus = await db('rpc/pay_order', 'POST', { p: o.code });
    return typeof newStatus === 'string' ? newStatus : 'PAID';
  }
  return o.status;
}

async function getDelivery(items) {
  const delivery = [];
  for (const i of items) {
    const [p] = await db(`products?id=eq.${int(i.id)}&select=delivery`);
    if (p?.delivery) delivery.push(`${i.name}: ${p.delivery}`);
  }
  return delivery;
}

const actions = {
  async catalog(b, req) {
    const tier = session(req, 'tier');
    const [p, s] = await Promise.all([db('products?active=is.true&order=id.desc'), db('settings?id=eq.1')]);
    const store = s[0] || { status: 'BUKA', announcement: '', links: [], faq: [], notices: DEFAULT_NOTICES };
    if (!store.notices) store.notices = DEFAULT_NOTICES;
    return {
      tier,
      store,
      products: p.map(x => ({
        id: x.id,
        name: x.name,
        category: x.category,
        badge: x.badge || '',
        description: x.description,
        stock: x.stock,
        price_original: x.price_original || 0,
        price: x[priceKey(tier)],
      })),
    };
  },
  async tier(b, req, res) {
    await limit(req, 'pin', 5);
    const t = ['reseller', 'partner', 'ceo'].find(t => {
      const p = E['PIN_' + t.toUpperCase()];
      return p && same(p, b.pin);
    });
    if (!t) throw new Error('PIN salah');
    cookie(res, 'tier', t);
    return { tier: t };
  },
  async logout(b, req, res) {
    cookie(res, 'tier', '');
    return {};
  },
  async order(b, req) {
    await limit(req, 'order', 10);
    const tier = session(req, 'tier');
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 20) throw new Error('Keranjang tidak valid');
    const [s] = await db('settings?id=eq.1');
    if (s.status === 'TUTUP') throw new Error('Toko sedang tutup');

    let total = 0;
    const items = [], seen = new Set();
    for (const i of b.items) {
      const id = int(i.id), qty = int(i.qty);
      const [p] = await db(`products?id=eq.${id}&active=is.true`);
      if (!p || !qty || qty > p.stock || seen.has(id)) throw new Error('Stok tidak cukup atau item tidak valid');
      seen.add(id);
      const price = p[priceKey(tier)];
      total += price * qty;
      items.push({ id, qty, name: p.name, price });
    }

    let voucher = txt(b.voucher, 30).trim().toUpperCase() || null;
    if (voucher) {
      const [v] = await db(`vouchers?code=eq.${encodeURIComponent(voucher)}&active=is.true`);
      if (!v || total < v.min_total) throw new Error('Voucher tidak berlaku');
      total -= Math.min(total, v.kind === 'persen' ? Math.floor((total * Math.min(v.value, 100)) / 100) : v.value);
    }

    const code = 'TOSKY-' + crypto.randomBytes(5).toString('hex').toUpperCase();
    const token = crypto.randomBytes(24).toString('hex');
    await db('orders', 'POST', { code, token, name: txt(b.name, 60), note: txt(b.note, 300), tier, items, voucher, total, status: 'PENDING' });

    let pay = { idtrx: null, qris_url: null, amount_to_pay: total, unique_code: 0, fee: 0, expires_at: null, error: null };
    try {
      const res = await heroCall('/payment/create', { amount: String(total) }, { retry: false });
      if (res.status && res.result?.idtrx) {
        pay = {
          idtrx: res.result.idtrx,
          qris_url: res.result.qris_url || null,
          amount_to_pay: Number(res.result.amount_to_pay || total),
          unique_code: Number(res.result.unique_code || 0),
          fee: Number(res.result.fee || 0),
          expires_at: res.result.expires_at || null,
          error: null,
        };
        await db(`orders?code=eq.${encodeURIComponent(code)}`, 'PATCH', {
          idtrx: pay.idtrx,
          qris_url: pay.qris_url,
          amount_to_pay: pay.amount_to_pay,
          unique_code: pay.unique_code,
          fee: pay.fee,
          expires_at: pay.expires_at,
        });
      } else {
        pay.error = txt(res.message || res.code || 'Gagal membuat QRIS', 160);
      }
    } catch (e) {
      pay.error = txt(e.message || 'Gagal menghubungi Hero Payment', 160);
    }

    return { code, token, items, total, ...pay };
  },
  async status(b) {
    const [o] = await db(`orders?code=eq.${encodeURIComponent(txt(b.code, 30))}`);
    if (!o || !same(o.token, b.token)) throw new Error('Order tidak ditemukan');
    let st = o.status;
    if (st === 'PENDING' && o.idtrx) {
      try { st = await syncOrderPayment(o); } catch {}
    }
    const delivery = st === 'PAID' || st === 'DONE' ? await getDelivery(o.items) : [];
    return {
      code: o.code,
      status: st,
      total: o.total,
      amount_to_pay: o.amount_to_pay || o.total,
      unique_code: o.unique_code || 0,
      fee: o.fee || 0,
      qris_url: o.qris_url || null,
      expires_at: o.expires_at || null,
      delivery,
    };
  },
  async cancel(b) {
    const [o] = await db(`orders?code=eq.${encodeURIComponent(txt(b.code, 30))}`);
    if (!o || !same(o.token, b.token)) throw new Error('Order tidak ditemukan');
    if (o.status !== 'PENDING') throw new Error(`Order berstatus ${o.status}, tidak bisa dibatalkan`);
    if (o.idtrx) {
      const current = await syncOrderPayment(o);
      if (current !== 'PENDING') {
        const delivery = current === 'PAID' || current === 'DONE' ? await getDelivery(o.items) : [];
        return { status: current, delivery };
      }
      await heroCall('/payment/delete', { idtrx: o.idtrx }, { retry: false });
    }
    await db(`orders?code=eq.${encodeURIComponent(o.code)}&status=eq.PENDING`, 'PATCH', { status: 'BATAL' });
    return { status: 'BATAL', delivery: [] };
  },
  async login(b, req, res) {
    await limit(req, 'admin', 5);
    if (!E.ADMIN_PASSWORD || !same(E.ADMIN_PASSWORD, b.password)) throw new Error('Password salah');
    cookie(res, 'adm', 'admin');
    return {};
  },
};

const admin = {
  async data() {
    const [products, orders, vouchers, s] = await Promise.all([
      db('products?order=id.desc'),
      db('orders?select=code,idtrx,name,note,tier,items,total,amount_to_pay,status,created_at&order=created_at.desc&limit=100'),
      db('vouchers'),
      db('settings?id=eq.1'),
    ]);
    const store = s[0] || { status: 'BUKA', announcement: '', links: [], faq: [], notices: DEFAULT_NOTICES };
    if (!store.notices) store.notices = DEFAULT_NOTICES;
    return { products, orders, vouchers, store };
  },
  async product(b) {
    const p = {
      name: txt(b.name, 100),
      category: txt(b.category, 40),
      badge: txt(b.badge, 24),
      description: txt(b.description, 1000),
      delivery: txt(b.delivery, 2000),
      active: b.active !== 'tidak',
      price_original: int(b.price_original || 0),
    };
    for (const k of ['stock', 'price', 'price_reseller', 'price_partner', 'price_ceo']) p[k] = int(b[k]);
    await (b.id ? db(`products?id=eq.${int(b.id)}`, 'PATCH', p) : db('products', 'POST', p));
  },
  async delproduct(b) {
    await db(`products?id=eq.${int(b.id)}`, 'DELETE');
  },
  async voucher(b) {
    await db('vouchers', 'POST', {
      code: txt(b.code, 30).trim().toUpperCase(),
      kind: b.kind,
      value: int(b.value),
      min_total: int(b.min_total),
      active: b.active !== 'tidak',
    });
  },
  async delvoucher(b) {
    await db(`vouchers?code=eq.${encodeURIComponent(txt(b.code, 30))}`, 'DELETE');
  },
  async store(b) {
    const patch = {
      status: ['BUKA', 'SIBUK', 'TUTUP'].includes(b.status) ? b.status : 'BUKA',
      announcement: txt(b.announcement, 300),
    };
    if (b.links_json) {
      const parsed = JSON.parse(b.links_json);
      if (Array.isArray(parsed)) patch.links = parsed;
    }
    if (b.faq_json) {
      const parsed = JSON.parse(b.faq_json);
      if (Array.isArray(parsed)) patch.faq = parsed;
    }
    if (b.notices_json) {
      const parsed = JSON.parse(b.notices_json);
      if (parsed && typeof parsed === 'object') patch.notices = parsed;
    }
    await db('settings?id=eq.1', 'PATCH', patch);
  },
  async setstatus(b) {
    const code = encodeURIComponent(txt(b.code, 30));
    if (b.status === 'PAID') return void (await db('rpc/pay_order', 'POST', { p: b.code }));
    const from = { DONE: 'PAID', BATAL: 'PENDING' }[b.status];
    if (!from) throw new Error('Status tidak valid');
    await db(`orders?code=eq.${code}&status=eq.${from}`, 'PATCH', { status: b.status });
  },
  async sync(b) {
    const [o] = await db(`orders?code=eq.${encodeURIComponent(txt(b.code, 30))}`);
    if (!o) throw new Error('Order tidak ditemukan');
    const st = await syncOrderPayment(o);
    return { status: st };
  },
  async mutasi() {
    const res = await heroCall('/payment/mutasi-user', { limit: '10' }, { retry: false });
    return { mutasi: res };
  },
  async backup() {
    const [products, vouchers, s] = await Promise.all([db('products?order=id.asc'), db('vouchers'), db('settings?id=eq.1')]);
    return { backup: { exported_at: new Date().toISOString(), store: s[0], vouchers, products } };
  },
  async restore(b) {
    const d = b.data || {};
    if (d.store) {
      await db('settings?id=eq.1', 'PATCH', {
        status: ['BUKA', 'SIBUK', 'TUTUP'].includes(d.store.status) ? d.store.status : 'BUKA',
        announcement: txt(d.store.announcement, 300),
        links: Array.isArray(d.store.links) ? d.store.links : [],
        faq: Array.isArray(d.store.faq) ? d.store.faq : [],
        notices: d.store.notices && typeof d.store.notices === 'object' ? d.store.notices : DEFAULT_NOTICES,
      });
    }
    if (Array.isArray(d.vouchers)) {
      for (const v of d.vouchers) {
        await db('vouchers', 'POST', {
          code: txt(v.code, 30).trim().toUpperCase(),
          kind: v.kind === 'nominal' ? 'nominal' : 'persen',
          value: int(v.value),
          min_total: int(v.min_total || 0),
          active: v.active !== false,
        });
      }
    }
  },
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json'))
      return res.status(405).json({ error: 'Metode ditolak' });
    if (!E.SESSION_SECRET || E.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET minimal 32 karakter');
    const b = req.body || {};
    const own = (o, k) => Object.hasOwn(o, k) && o[k];
    let fn = own(actions, b.a);
    if (!fn) {
      if (session(req, 'adm') !== 'admin') return res.status(401).json({ error: 'Login admin dulu' });
      fn = own(admin, b.a);
    }
    if (!fn) return res.status(404).json({ error: 'Aksi tidak dikenal' });
    res.status(200).json((await fn(b, req, res)) || {});
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
