// Vercel Serverless API: Full Reseller + JB Kalkulator + Payment Gateway Webhook
const crypto = require('crypto');

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';
const PAYMENT_SERVER_KEY = process.env.PAYMENT_SERVER_KEY || '';
const PAYMENT_IS_PRODUCTION = process.env.PAYMENT_IS_PRODUCTION === 'true';

let supabase = null;
if (SUPABASE_URL && SUPABASE_KEY) {
  try {
    const { createClient } = require('@supabase/supabase-js');
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  } catch (e) {
    console.warn('Supabase client not initialized:', e.message);
  }
}

// Fee Matrix (Payment Gateway + JB Escrow)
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

  const url = (req.url || '').split('?')[0];

  try {
    // Health Check
    if (url === '/api/health') {
      return res.status(200).json({
        status: 'ok',
        supabaseConnected: !!supabase,
        gatewayConfigured: !!PAYMENT_SERVER_KEY,
        mode: PAYMENT_IS_PRODUCTION ? 'production' : 'sandbox',
        timestamp: new Date().toISOString()
      });
    }

    // Get Products
    if (url === '/api/products' && req.method === 'GET') {
      if (supabase) {
        const { data, error } = await supabase.from('products').select('*').order('id', { ascending: true });
        if (!error && data) return res.status(200).json({ products: data });
      }
      return res.status(200).json({ products: [], source: 'local-fallback' });
    }

    // JB Kalkulator Endpoint
    if (url === '/api/jb/calculate' && req.method === 'POST') {
      const { amount = 0, markupPercent = 10, method = 'QRIS', bearer = 'buyer', includeEscrow = true } = req.body || {};
      const base = Number(amount) || 0;
      const markup = Math.round((base * (Number(markupPercent) || 0)) / 100);
      const escrowFee = includeEscrow ? calcEscrowFee(base) : 0;
      const subBeforeGateway = base + markup + (bearer === 'buyer' ? escrowFee : 0);
      const gatewayFee = calcGatewayFee(subBeforeGateway, method);

      const totalBuyer = bearer === 'buyer' ? base + markup + escrowFee + gatewayFee : base + markup;
      const netProfit = bearer === 'buyer' ? markup : markup - escrowFee - gatewayFee;

      return res.status(200).json({
        baseAmount: base,
        markup,
        escrowFee,
        gatewayFee,
        totalBuyer,
        netProfit,
        method,
        bearer
      });
    }

    // Create Payment Gateway Order
    if (url === '/api/payment/create' && req.method === 'POST') {
      const { customerName, customerWa, items, subtotal, discount = 0, paymentMethod = 'QRIS', referralCode = '', notes = '' } = req.body || {};
      const orderId = 'INV-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      const fee = calcGatewayFee(subtotal - discount, paymentMethod);
      const total = Math.max(0, (Number(subtotal) || 0) - (Number(discount) || 0) + fee);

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
      }

      // Midtrans Snap / Real Gateway Integration Stub (uses PAYMENT_SERVER_KEY from Vercel Env)
      let paymentUrl = null;
      if (PAYMENT_SERVER_KEY && process.env.PAYMENT_GATEWAY === 'midtrans') {
        const snapBase = PAYMENT_IS_PRODUCTION
          ? 'https://app.midtrans.com/snap/v1/transactions'
          : 'https://app.sandbox.midtrans.com/snap/v1/transactions';
        const auth = Buffer.from(PAYMENT_SERVER_KEY + ':').toString('base64');
        const response = await fetch(snapBase, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Basic ' + auth
          },
          body: JSON.stringify({
            transaction_details: { order_id: orderId, gross_amount: total },
            customer_details: { first_name: customerName, phone: customerWa }
          })
        });
        const data = await response.json();
        paymentUrl = data.redirect_url || null;
      }

      return res.status(200).json({
        success: true,
        order: orderRecord,
        paymentUrl,
        qrisPayload: paymentMethod === 'QRIS' ? `00020101021226680016ID.CO.QRIS.WWW0118936009990000000001520454995303360540${total}5802ID5912JBSTORE${orderId}` : null
      });
    }

    // Payment Gateway Webhook Callback
    if (url === '/api/payment/webhook' && req.method === 'POST') {
      const payload = req.body || {};
      const orderId = payload.order_id || '';
      const statusCode = payload.status_code || '';
      const grossAmount = payload.gross_amount || '';
      const signatureKey = payload.signature_key || '';

      if (PAYMENT_SERVER_KEY && signatureKey) {
        const expected = crypto
          .createHash('sha512')
          .update(orderId + statusCode + grossAmount + PAYMENT_SERVER_KEY)
          .digest('hex');
        if (expected !== signatureKey) {
          return res.status(403).json({ error: 'Invalid signature key' });
        }
      }

      const txStatus = payload.transaction_status || payload.status || 'PAID';
      const mappedStatus = ['settlement', 'capture', 'PAID', 'paid'].includes(txStatus) ? 'PAID' : txStatus.toUpperCase();

      if (supabase && orderId) {
        await supabase.from('orders').update({ payment_status: mappedStatus }).eq('order_id', orderId);
        await supabase.from('payment_logs').insert([{
          order_id: orderId,
          gateway: process.env.PAYMENT_GATEWAY || 'midtrans',
          status: mappedStatus,
          raw_payload: payload
        }]);
      }

      return res.status(200).json({ received: true, orderId, status: mappedStatus });
    }

    // Track Order
    if (url === '/api/orders/track' && req.method === 'GET') {
      const orderId = new URL('http://localhost' + req.url).searchParams.get('order_id') || '';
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
