// Vercel Serverless API: Full Reseller + JB Kalkulator + Hero Payment
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';
const PAYMENT_SERVER_KEY = process.env.PAYMENT_SERVER_KEY || ''; // APIKEY Hero Payment
const HERO_BASE = 'https://pay.malawalipayment.web.id/payment';

let supabase = null;
if (SUPABASE_URL && SUPABASE_KEY) {
  try {
    const { createClient } = require('@supabase/supabase-js');
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  } catch (e) {
    console.warn('Supabase client not initialized:', e.message);
  }
}

const GATEWAY_FEES = {
  QRIS: { type: 'percent', value: 0.7, min: 0 },
  VA_BCA: { type: 'flat', value: 4000 },
  VA_BRI: { type: 'flat', value: 4000 },
  VA_MANDIRI: { type: 'flat', value: 4000 },
  EWALLET_DANA: { type: 'percent', value: 1.5, min: 0 },
  EWALLET_OVO: { type: 'percent', value: 1.5, min: 0 },
  EWALLET_GOPAY: { type: 'percent', value: 2.0, min: 0 },
  MINIMARKET: { type: 'flat', value: 5000 }
};

function calcEscrowFee(amount) {
  if (amount <= 50000) return 3000;
  if (amount <= 250000) return 5000;
  if (amount <= 500000) return 10000;
  if (amount <= 1000000) return 15000;
  return Math.round(amount * 0.02);
}

function calcGatewayFee(amount, method) {
  const rule = GATEWAY_FEES[method] || { type: 'flat', value: 0 };
  if (rule.type === 'percent') {
    return Math.max(rule.min || 0, Math.round((amount * rule.value) / 100));
  }
  return rule.value;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const parsedUrl = new URL('http://localhost' + (req.url || '/'));
  const url = parsedUrl.pathname;

  try {
    // 1. Health Check
    if (url === '/api/health') {
      return res.status(200).json({
        status: 'ok',
        gateway: 'heropay',
        supabaseConnected: !!supabase,
        gatewayConfigured: !!PAYMENT_SERVER_KEY,
        timestamp: new Date().toISOString()
      });
    }

    // 2. Get Products
    if (url === '/api/products' && req.method === 'GET') {
      if (supabase) {
        const { data, error } = await supabase.from('products').select('*').order('id', { ascending: true });
        if (!error && data) return res.status(200).json({ products: data });
      }
      return res.status(200).json({ products: [], source: 'local-fallback' });
    }

    // 3. JB Kalkulator
    if (url === '/api/jb/calculate' && req.method === 'POST') {
      const { amount = 0, markupPercent = 10, method = 'QRIS', bearer = 'buyer', includeEscrow = true } = req.body || {};
      const base = Number(amount) || 0;
      const markup = Math.round((base * (Number(markupPercent) || 0)) / 100);
      const escrowFee = includeEscrow ? calcEscrowFee(base) : 0;
      const subBeforeGateway = base + markup + (bearer === 'buyer' ? escrowFee : 0);
      const gatewayFee = calcGatewayFee(subBeforeGateway, method);

      const totalBuyer = bearer === 'buyer' ? base + markup + escrowFee + gatewayFee : base + markup;
      const netProfit = bearer === 'buyer' ? markup : markup - escrowFee - gatewayFee;

      return res.status(200).json({ baseAmount: base, markup, escrowFee, gatewayFee, totalBuyer, netProfit, method, bearer });
    }

    // 4. Create Payment via Hero Payment
    if (url === '/api/payment/create' && req.method === 'POST') {
      const { customerName, customerWa, items, subtotal, discount = 0, paymentMethod = 'QRIS', referralCode = '', notes = '' } = req.body || {};
      const fee = calcGatewayFee(subtotal - discount, paymentMethod);
      const total = Math.max(0, Math.round((Number(subtotal) || 0) - (Number(discount) || 0) + fee));
      let orderId = 'INV-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      let heroData = null;

      if (PAYMENT_SERVER_KEY && total > 0) {
        const heroRes = await fetch(`${HERO_BASE}/create?apikey=${encodeURIComponent(PAYMENT_SERVER_KEY)}&amount=${total}`);
        heroData = await heroRes.json();
        if (heroData?.data?.idtrx || heroData?.idtrx) {
          orderId = heroData?.data?.idtrx || heroData?.idtrx;
        }
      }

      const orderRecord = {
        order_id: orderId,
        customer_name: customerName || 'Guest',
        customer_wa: customerWa || '-',
        items: items || [],
        subtotal: Number(subtotal) || 0,
        fee,
        discount: Number(discount) || 0,
        total,
        payment_method: paymentMethod,
        payment_status: 'PENDING',
        referral_code: referralCode,
        notes
      };

      if (supabase) {
        await supabase.from('orders').insert([orderRecord]);
        if (heroData) {
          await supabase.from('payment_logs').insert([{
            order_id: orderId,
            gateway: 'heropay',
            status: 'CREATED',
            raw_payload: heroData
          }]);
        }
      }

      return res.status(200).json({
        success: true,
        order: orderRecord,
        paymentUrl: heroData?.data?.qr_url || heroData?.data?.payment_url || heroData?.qr_url || null,
        qrisPayload: heroData?.data?.qr_string || heroData?.qr_string || null,
        heroResponse: heroData
      });
    }

    // 5. Check Payment Status via Hero Payment
    if (url === '/api/payment/check' && req.method === 'GET') {
      const idtrx = parsedUrl.searchParams.get('idtrx') || '';
      if (!idtrx) return res.status(400).json({ error: 'Parameter idtrx wajib diisi' });

      const heroRes = await fetch(`${HERO_BASE}/check?apikey=${encodeURIComponent(PAYMENT_SERVER_KEY)}&idtrx=${encodeURIComponent(idtrx)}`);
      const heroData = await heroRes.json();

      const rawStatus = String(heroData?.data?.status || heroData?.status || '').toUpperCase();
      if (supabase && rawStatus && ['PAID', 'SUCCESS', 'LUNAS', 'SETTLEMENT'].includes(rawStatus)) {
        await supabase.from('orders').update({ payment_status: 'PAID' }).eq('order_id', idtrx);
      }

      return res.status(200).json({ idtrx, status: rawStatus, heroResponse: heroData });
    }

    // 6. Delete Payment via Hero Payment
    if (url === '/api/payment/delete' && req.method === 'GET') {
      const idtrx = parsedUrl.searchParams.get('idtrx') || '';
      if (!idtrx) return res.status(400).json({ error: 'Parameter idtrx wajib diisi' });

      const heroRes = await fetch(`${HERO_BASE}/delete?apikey=${encodeURIComponent(PAYMENT_SERVER_KEY)}&idtrx=${encodeURIComponent(idtrx)}`);
      const heroData = await heroRes.json();
      return res.status(200).json(heroData);
    }

    // 7. Mutasi User Hero Payment
    if (url === '/api/payment/mutasi' && req.method === 'GET') {
      const limit = parsedUrl.searchParams.get('limit') || '10';
      const heroRes = await fetch(`${HERO_BASE}/mutasi-user?apikey=${encodeURIComponent(PAYMENT_SERVER_KEY)}&limit=${encodeURIComponent(limit)}`);
      const heroData = await heroRes.json();
      return res.status(200).json(heroData);
    }

    // 8. Track Order (Supabase)
    if (url === '/api/orders/track' && req.method === 'GET') {
      const orderId = parsedUrl.searchParams.get('order_id') || '';
      if (supabase && orderId) {
        const { data } = await supabase.from('orders').select('*').eq('order_id', orderId).single();
        if (data) return res.status(200).json({ order: data });
      }
      return res.status(404).json({ error: 'Order tidak ditemukan' });
    }

    return res.status(404).json({ error: 'Endpoint tidak ditemukan', url });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
