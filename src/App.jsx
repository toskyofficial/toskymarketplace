import React, { useState } from 'react';
import { ShoppingCart, MessageCircle, Search, Tag, ShieldCheck } from 'lucide-react';

const WHATSAPP_NUMBER = '6283819768092';

const PRODUCTS = [
  {
    id: 1,
    name: 'Panel Pterodactyl 1GB',
    category: 'Server',
    publicPrice: 5000,
    resellerPrice: 3000,
    desc: 'RAM 1GB, CPU 50%, aktif 30 hari, anti-delay.'
  },
  {
    id: 2,
    name: 'Panel Pterodactyl Unlimited',
    category: 'Server',
    publicPrice: 15000,
    resellerPrice: 10000,
    desc: 'Full resource, cocok untuk bot WhatsApp & web.'
  },
  {
    id: 3,
    name: 'Alight Motion Premium 1 Tahun',
    category: 'Aplikasi',
    publicPrice: 5000,
    resellerPrice: 2500,
    desc: 'Private akun, bebas watermark, support semua preset.'
  },
  {
    id: 4,
    name: 'Script Store & Auto Order',
    category: 'Script',
    publicPrice: 25000,
    resellerPrice: 15000,
    desc: 'Template web responsif siap deploy ke Vercel/GitHub.'
  }
];

function formatRupiah(num) {
  return 'Rp ' + num.toLocaleString('id-ID');
}

export default function App() {
  const [search, setSearch] = useState('');
  const [isReseller, setIsReseller] = useState(false);

  const filtered = PRODUCTS.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.category.toLowerCase().includes(search.toLowerCase())
  );

  const handleOrder = (product) => {
    const price = isReseller ? product.resellerPrice : product.publicPrice;
    const role = isReseller ? 'Reseller' : 'Publik';
    const text = encodeURIComponent(
      `Halo Admin, saya mau pesan:
` +
      `Produk: ${product.name}
` +
      `Harga (${role}): ${formatRupiah(price)}`
    );
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${text}`, '_blank');
  };

  return (
    <div className="min-h-screen px-4 py-8 max-w-4xl mx-auto">
      <header className="glass-card rounded-2xl p-6 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-sky-400" />
            Tosky Store
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Katalog produk digital — harga publik &amp; reseller.
          </p>
        </div>

        <button
          onClick={() => setIsReseller(!isReseller)}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition border ${
            isReseller
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
              : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
          } flex items-center gap-2 self-start sm:self-auto`}
        >
          <Tag className="w-4 h-4" />
          Mode: {isReseller ? 'Reseller' : 'Publik'}
        </button>
      </header>

      <div className="relative mb-6">
        <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari produk atau kategori..."
          className="w-full glass-card rounded-xl pl-11 pr-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-sky-400/50"
        />
      </div>

      <main className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="glass-card rounded-2xl p-5 flex flex-col justify-between hover:border-white/25 transition"
          >
            <div>
              <span className="inline-block text-xs px-2.5 py-1 rounded-full bg-white/10 text-zinc-300 mb-3">
                {item.category}
              </span>
              <h2 className="text-lg font-semibold">{item.name}</h2>
              <p className="text-sm text-zinc-400 mt-1">{item.desc}</p>
            </div>

            <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-400">
                  Harga {isReseller ? 'Reseller' : 'Publik'}
                </p>
                <p className="text-lg font-bold text-sky-300">
                  {formatRupiah(isReseller ? item.resellerPrice : item.publicPrice)}
                </p>
              </div>
              <button
                onClick={() => handleOrder(item)}
                className="px-4 py-2.5 rounded-xl bg-white text-black font-semibold text-sm flex items-center gap-2 hover:bg-zinc-200 transition"
              >
                <MessageCircle className="w-4 h-4" />
                Pesan
              </button>
            </div>
          </div>
        ))}
      </main>
    </div>
  );
}
