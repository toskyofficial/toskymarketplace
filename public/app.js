const DEFAULT_PRODUCTS = [
  { id: 1, sku: 'JB-001', name: 'Akun Sultan FF Max Level', category: 'Akun Game', price: 350000, reseller_price: 310000, stock: 5, sold: 42, badge: 'Terlaris', description: 'Full skin evo, bundle langka, data aman garansi rekber.' },
  { id: 2, sku: 'JB-002', name: 'Diamond MLBB 1000 DM', category: 'Top Up', price: 240000, reseller_price: 222000, stock: 999, sold: 318, badge: 'Instan', description: 'Proses otomatis 1-3 menit via ID & Server.' },
  { id: 3, sku: 'JB-003', name: 'Jasa Rekber Aman (Escrow)', category: 'Jasa JB', price: 15000, reseller_price: 10000, stock: 999, sold: 512, badge: 'Resmi', description: 'Penengah transaksi jual beli akun & item terpercaya.' },
  { id: 4, sku: 'JB-004', name: 'Akun PUBG Mythic Fashion', category: 'Akun Game', price: 750000, reseller_price: 680000, stock: 3, sold: 19, badge: 'Rare', description: 'Koleksi set mythic, senjata upgradeable, bind aman.' },
  { id: 5, sku: 'JB-005', name: 'Voucher Google Play 100K', category: 'Voucher', price: 102000, reseller_price: 96500, stock: 120, sold: 140, badge: 'Promo', description: 'Kode digital terkirim otomatis setelah pembayaran lunas.' },
  { id: 6, sku: 'JB-006', name: 'Jasa Suntik Sosmed Premium', category: 'Digital', price: 45000, reseller_price: 32000, stock: 500, sold: 205, badge: 'Garansi', description: 'Peningkatan followers & engagement real-active.' }
];

const GATEWAY_FEES = {
  QRIS: { type: 'percent', value: 0.7 },
  VA_BCA: { type: 'flat', value: 4000 },
  VA_BRI: { type: 'flat', value: 4000 },
  VA_MANDIRI: { type: 'flat', value: 4000 },
  EWALLET_DANA: { type: 'percent', value: 1.5 },
  EWALLET_OVO: { type: 'percent', value: 1.5 },
  EWALLET_GOPAY: { type: 'percent', value: 2.0 },
  MINIMARKET: { type: 'flat', value: 5000 }
};

const FEATURES_75 = [
  'Katalog produk multi-kategori','Harga ecer & harga reseller','Badge stok & terlaris','Pencarian cepat real-time','Filter kategori pill','Keranjang persist localStorage','Checkout satu halaman','Kalkulator JB otomatis','Hitung fee rekber bertingkat','Simulasi fee QRIS/VA/E-Wallet','Hitung margin laba bersih','Toggle penanggung biaya (buyer/seller)','Salin rincian kalkulator','Bagikan rincian ke WhatsApp','Integrasi API Midtrans/Tripay/Xendit','Webhook status pembayaran','Verifikasi signature SHA-512','Dukungan QRIS dinamis','Virtual Account BCA/BRI/Mandiri','E-Wallet DANA/OVO/GoPay','Pembayaran Alfamart/Indomaret','Log mutasi pembayaran Supabase','Auto-generate Invoice ID','Lacak pesanan via Order ID','Riwayat transaksi lokal','Kode voucher diskon % & flat','Minimal belanja voucher','Link referral & afiliasi reseller','Salin link referral instan','Komisi otomatis reseller','Panel statistik dashboard','PWA Manifest installable','Service Worker offline cache','Tombol Install App (A2HS)','UI Dark Glassmorphism','Efek neon glow senada logo','Navigasi bottom bar mobile-first','Toast notifikasi interaktif','Modal checkout responsif','Desain mobile 360px+','Validasi form checkout','Format mata uang Rupiah (IDR)','Auto-update jumlah keranjang','Skema SQL Supabase lengkap','Seed data produk otomatis','Tabel orders JSONB','Tabel resellers & tier','Tabel vouchers','Tabel payment_logs','CORS headers serverless API','Endpoint /api/health','Endpoint /api/products','Endpoint /api/jb/calculate','Endpoint /api/payment/create','Endpoint /api/payment/webhook','Endpoint /api/orders/track','Fallback data lokal saat offline','Environment variables Vercel','Mode sandbox & production','Konfigurasi vercel.json siap pakai','Konfigurasi package.json lengkap','File .env.example siap isi','Anti-duplikasi Order ID','Support dropship/catatan order','Multi-item cart kuantitas','Hapus item dari keranjang','Hitung ulang subtotal otomatis','Diskon voucher real-time','Simpan pesanan ke localStorage','Tampilan status PENDING/PAID','Copywriting promosi siap share','Keamanan secret key di backend','Struktur modular rapi','Deploy instan GitHub -> Vercel','Dokumentasi README lengkap'
];

let products = [...DEFAULT_PRODUCTS];
let activeCategory = 'Semua';
let cart = JSON.parse(localStorage.getItem('jb_cart') || '[]');
let orders = JSON.parse(localStorage.getItem('jb_orders') || '[]');
let appliedDiscount = 0;

const rp = (n) => 'Rp' + (Number(n) || 0).toLocaleString('id-ID');

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => (t.style.display = 'none'), 2400);
}

function switchTab(tab) {
  document.querySelectorAll('.tab-section').forEach((s) => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  document.querySelector(`.nav-item[data-tab="${tab}"]`).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function calcEscrowFee(amount) {
  if (amount <= 50000) return 3000;
  if (amount <= 250000) return 5000;
  if (amount <= 500000) return 10000;
  if (amount <= 1000000) return 15000;
  return Math.round(amount * 0.02);
}

function calcGatewayFee(amount, method) {
  const rule = GATEWAY_FEES[method] || { type: 'flat', value: 0 };
  return rule.type === 'percent' ? Math.round((amount * rule.value) / 100) : rule.value;
}

function renderCategories() {
  const cats = ['Semua', ...new Set(products.map((p) => p.category))];
  document.getElementById('categoryPills').innerHTML = cats
    .map((c) => `<button class="pill ${c === activeCategory ? 'active' : ''}" onclick="setCategory('${c}')">${c}</button>`)
    .join('');
}

function setCategory(c) {
  activeCategory = c;
  renderCategories();
  renderProducts();
}

function renderProducts() {
  const q = (document.getElementById('searchInput').value || '').toLowerCase();
  const list = products.filter((p) => {
    const matchCat = activeCategory === 'Semua' || p.category === activeCategory;
    const matchQ = p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  document.getElementById('productGrid').innerHTML = list.map((p) => `
    <div class="glass product-card">
      <div>
        <div class="product-top">
          <span class="badge">${p.badge || p.category}</span>
          <span style="font-size:10px;color:var(--muted)">Terjual ${p.sold}</span>
        </div>
        <div class="product-title">${p.name}</div>
        <div class="product-desc">${p.description}</div>
      </div>
      <div>
        <div class="price-main">${rp(p.price)}</div>
        <div class="price-sub">Reseller: ${rp(p.reseller_price)}</div>
        <button class="btn btn-primary btn-block" style="margin-top:8px" onclick="addToCart(${p.id})">+ Keranjang</button>
      </div>
    </div>
  `).join('');
  document.getElementById('statProducts').textContent = products.length;
}

function addToCart(id) {
  const prod = products.find((p) => p.id === id);
  if (!prod) return;
  const ex = cart.find((c) => c.id === id);
  if (ex) ex.qty += 1;
  else cart.push({ id: prod.id, name: prod.name, price: prod.price, qty: 1 });
  saveCart();
  showToast('Ditambahkan ke keranjang!');
}

function removeFromCart(id) {
  cart = cart.filter((c) => c.id !== id);
  saveCart();
  renderCart();
}

function saveCart() {
  localStorage.setItem('jb_cart', JSON.stringify(cart));
  const totalQty = cart.reduce((s, c) => s + c.qty, 0);
  document.getElementById('cartCount').textContent = totalQty;
}

function openCartModal() {
  renderCart();
  document.getElementById('cartModal').classList.add('open');
}
function closeCartModal() {
  document.getElementById('cartModal').classList.remove('open');
}

function applyVoucher() {
  const code = (document.getElementById('voucherInput').value || '').trim().toUpperCase();
  const subtotal = cart.reduce((s, c) => s + c.price * c.qty, 0);
  if (code === 'RESELLER10' && subtotal >= 50000) {
    appliedDiscount = Math.round(subtotal * 0.1);
    showToast('Voucher RESELLER10 diterapkan (-10%)');
  } else if (code === 'JBGAS' && subtotal >= 100000) {
    appliedDiscount = 15000;
    showToast('Voucher JBGAS diterapkan (-Rp15.000)');
  } else {
    appliedDiscount = 0;
    showToast('Voucher tidak valid / belum memenuhi minimal');
  }
  renderCart();
}

function renderCart() {
  const wrap = document.getElementById('cartItems');
  if (!cart.length) {
    wrap.innerHTML = '<div style="color:var(--muted);font-size:13px">Keranjang masih kosong.</div>';
  } else {
    wrap.innerHTML = cart.map((c) => `
      <div class="calc-row">
        <span>${c.name} × ${c.qty}</span>
        <span>${rp(c.price * c.qty)} <button class="btn btn-ghost" style="padding:2px 7px;margin-left:6px" onclick="removeFromCart(${c.id})">✕</button></span>
      </div>
    `).join('');
  }
  const subtotal = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const method = document.getElementById('checkoutMethod').value;
  const fee = subtotal > 0 ? calcGatewayFee(Math.max(0, subtotal - appliedDiscount), method) : 0;
  const total = Math.max(0, subtotal - appliedDiscount + fee);
  document.getElementById('checkoutSummary').innerHTML = `
    <div class="calc-row"><span>Subtotal</span><span>${rp(subtotal)}</span></div>
    <div class="calc-row"><span>Diskon Voucher</span><span>-${rp(appliedDiscount)}</span></div>
    <div class="calc-row"><span>Fee Gateway (${method})</span><span>${rp(fee)}</span></div>
    <div class="calc-row"><span>Total Bayar</span><span>${rp(total)}</span></div>
  `;
}

async function submitCheckout() {
  if (!cart.length) return showToast('Keranjang masih kosong');
  const customerName = document.getElementById('custName').value.trim() || 'Guest';
  const customerWa = document.getElementById('custWa').value.trim() || '-';
  const paymentMethod = document.getElementById('checkoutMethod').value;
  const subtotal = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const referralCode = document.getElementById('refCodeInput')?.value || '';

  try {
    const res = await fetch('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerName, customerWa, items: cart, subtotal, discount: appliedDiscount, paymentMethod, referralCode })
    });
    const data = await res.json();
    if (data && data.order) {
      orders.unshift(data.order);
      localStorage.setItem('jb_orders', JSON.stringify(orders));
      if (data.paymentUrl) {
        window.open(data.paymentUrl, '_blank');
      }
      showToast('Order dibuat: ' + data.order.order_id);
      cart = [];
      appliedDiscount = 0;
      saveCart();
      renderOrderHistory();
      closeCartModal();
      switchTab('orders');
      return;
    }
  } catch (e) {
    console.warn('API fallback:', e);
  }

  // Fallback local order if API not deployed yet
  const orderId = 'INV-' + Date.now();
  const fee = calcGatewayFee(Math.max(0, subtotal - appliedDiscount), paymentMethod);
  orders.unshift({
    order_id: orderId,
    customer_name: customerName,
    customer_wa: customerWa,
    items: cart,
    subtotal,
    fee,
    discount: appliedDiscount,
    total: Math.max(0, subtotal - appliedDiscount + fee),
    payment_method: paymentMethod,
    payment_status: 'PENDING'
  });
  localStorage.setItem('jb_orders', JSON.stringify(orders));
  cart = [];
  appliedDiscount = 0;
  saveCart();
  renderOrderHistory();
  closeCartModal();
  switchTab('orders');
  showToast('Order dibuat: ' + orderId);
}

function renderOrderHistory() {
  document.getElementById('statOrders').textContent = orders.length;
  const el = document.getElementById('orderHistoryList');
  if (!orders.length) {
    el.innerHTML = 'Belum ada transaksi.';
    return;
  }
  el.innerHTML = orders.map((o) => `
    <div class="calc-row">
      <div><b>${o.order_id}</b><div style="font-size:11px;color:var(--muted)">${o.payment_method} • ${o.payment_status}</div></div>
      <div style="text-align:right"><b>${rp(o.total)}</b></div>
    </div>
  `).join('');
}

async function trackOrder() {
  const id = document.getElementById('trackInput').value.trim();
  if (!id) return;
  const local = orders.find((o) => o.order_id === id);
  if (local) {
    document.getElementById('trackResult').innerHTML = `<b>${local.order_id}</b> — Status: <span style="color:var(--warn)">${local.payment_status}</span> • Total: ${rp(local.total)}`;
    return;
  }
  try {
    const res = await fetch('/api/orders/track?order_id=' + encodeURIComponent(id));
    const data = await res.json();
    if (data.order) {
      document.getElementById('trackResult').innerHTML = `<b>${data.order.order_id}</b> — Status: <span style="color:var(--success)">${data.order.payment_status}</span> • Total: ${rp(data.order.total)}`;
      return;
    }
  } catch (e) {}
  document.getElementById('trackResult').textContent = 'Order ID tidak ditemukan.';
}

function updateCalc() {
  const base = Number(document.getElementById('calcAmount').value) || 0;
  const markupPct = Number(document.getElementById('calcMarkup').value) || 0;
  const method = document.getElementById('calcMethod').value;
  const bearer = document.getElementById('calcBearer').value;
  const includeEscrow = document.getElementById('calcEscrow').checked;

  const markup = Math.round((base * markupPct) / 100);
  const escrowFee = includeEscrow ? calcEscrowFee(base) : 0;
  const gatewayFee = calcGatewayFee(base + markup + (bearer === 'buyer' ? escrowFee : 0), method);
  const totalBuyer = bearer === 'buyer' ? base + markup + escrowFee + gatewayFee : base + markup;
  const netProfit = bearer === 'buyer' ? markup : markup - escrowFee - gatewayFee;

  window._lastCalcText = `*Rincian Kalkulator JB*%0AHarga Modal: ${rp(base)}%0AMarkup (${markupPct}%): ${rp(markup)}%0AFee Rekber: ${rp(escrowFee)}%0AFee Gateway (${method}): ${rp(gatewayFee)}%0ATotal Bayar Pembeli: ${rp(totalBuyer)}%0ALaba Bersih Reseller: ${rp(netProfit)}`;

  document.getElementById('calcResult').innerHTML = `
    <div class="calc-row"><span>Harga Modal / Transaksi</span><span>${rp(base)}</span></div>
    <div class="calc-row"><span>Markup Reseller (${markupPct}%)</span><span>${rp(markup)}</span></div>
    <div class="calc-row"><span>Fee Rekber / JB</span><span>${rp(escrowFee)}</span></div>
    <div class="calc-row"><span>Fee Gateway (${method})</span><span>${rp(gatewayFee)}</span></div>
    <div class="calc-row"><span>Laba Bersih Reseller</span><span style="color:var(--success)">${rp(netProfit)}</span></div>
    <div class="calc-row"><span>Total Bayar Pembeli</span><span>${rp(totalBuyer)}</span></div>
  `;
}

function copyCalcResult() {
  navigator.clipboard?.writeText(decodeURIComponent(window._lastCalcText || '').replace(/\*/g, ''));
  showToast('Rincian kalkulator disalin!');
}
function shareCalcWA() {
  window.open('https://wa.me/?text=' + (window._lastCalcText || ''), '_blank');
}
function copyReferralLink() {
  const code = document.getElementById('refCodeInput').value.trim() || 'RESELLER';
  navigator.clipboard?.writeText(window.location.origin + '/?ref=' + encodeURIComponent(code));
  showToast('Link referral disalin!');
}

function renderFeatures() {
  document.getElementById('featuresGrid').innerHTML = FEATURES_75
    .map((f, i) => `<div class="feat-item"><span class="feat-dot"></span><span><b>#${i + 1}</b> ${f}</span></div>`)
    .join('');
}

// Init
document.getElementById('btnOpenCart').addEventListener('click', openCartModal);
document.getElementById('searchInput').addEventListener('input', renderProducts);
document.getElementById('checkoutMethod').addEventListener('change', renderCart);
['calcAmount', 'calcMarkup', 'calcMethod', 'calcBearer', 'calcEscrow'].forEach((id) => {
  document.getElementById(id).addEventListener('input', updateCalc);
  document.getElementById(id).addEventListener('change', updateCalc);
});

renderCategories();
renderProducts();
updateCalc();
renderOrderHistory();
renderFeatures();
saveCart();

// Fetch live products from API/Supabase if available
fetch('/api/products')
  .then((r) => r.json())
  .then((d) => {
    if (d && Array.isArray(d.products) && d.products.length) {
      products = d.products;
      renderCategories();
      renderProducts();
    }
  })
  .catch(() => {});

// Register Service Worker & PWA Install Prompt
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const btn = document.getElementById('btnInstallPwa');
  btn.style.display = 'grid';
  btn.onclick = () => {
    deferredPrompt.prompt();
    deferredPrompt = null;
    btn.style.display = 'none';
  };
});
