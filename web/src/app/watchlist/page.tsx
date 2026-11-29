'use client';

import { useEffect, useState } from 'react';
import { RefreshCw, Trash2, ExternalLink, Check, AlertCircle } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { createSupabaseBrowserClient, getBackendApiUrl, getClientAuthHeaders } from '@/lib/supabase/client';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';

const BACKEND_URL = getBackendApiUrl();

interface PricePoint {
  id: number;
  price: number;
  observed_at: string;
}

interface WatchlistProduct {
  id: string;
  marketplace: string;
  url: string;
  title: string;
  image_url: string | null;
}

interface WatchlistItem {
  id: string;
  product_id: string;
  target_price: number;
  alert_enabled: boolean;
  last_notified_at: string | null;
  latest_price: number | null;
  product: WatchlistProduct | null;
  price_history: PricePoint[];
}

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<string>('Menyiapkan pemantauan...');
  const [editingTarget, setEditingTarget] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function fetchWatchlist(refresh = false) {
    setLoading(true);
    setErrorMsg(null);
    try {
      const authHeaders = await getClientAuthHeaders();
      if (!authHeaders.Authorization) {
        setItems([]);
        setLoading(false);
        return;
      }
      const res = await fetch(`${BACKEND_URL}/api/watchlist${refresh ? '?refresh=true' : ''}`, {
        headers: authHeaders
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memuat daftar watchlist dari backend.');
      }
      setItems(data.items || []);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchWatchlist(false);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setRealtimeStatus('Mode lokal aktif (sinkronisasi via backend API)');
      return;
    }

    const channel = supabase
      .channel('watchlist-dashboard-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'watchlists' }, () => {
        fetchWatchlist(false);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'price_history' }, () => {
        fetchWatchlist(false);
      })
      .subscribe((status) => {
        setRealtimeStatus(`Status Realtime: ${status}`);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleUpdateTarget(item: WatchlistItem) {
    const raw = editingTarget[item.id];
    const parsed = parseInt((raw || '').replace(/[^\d]/g, ''), 10);
    if (isNaN(parsed) || parsed < 100) return;

    const authHeaders = await getClientAuthHeaders();
    await fetch(`${BACKEND_URL}/api/watchlist/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ target_price: parsed })
    });
    await fetchWatchlist(false);
  }

  async function handleToggleAlert(item: WatchlistItem) {
    const authHeaders = await getClientAuthHeaders();
    await fetch(`${BACKEND_URL}/api/watchlist/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ alert_enabled: !item.alert_enabled })
    });
    await fetchWatchlist(false);
  }

  async function handleDelete(id: string) {
    const authHeaders = await getClientAuthHeaders();
    await fetch(`${BACKEND_URL}/api/watchlist/${id}`, {
      method: 'DELETE',
      headers: authHeaders
    });
    await fetchWatchlist(false);
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b-2 border-black">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-black">
            Smart Watchlist &amp; Price Ledger
          </h1>
          <p className="text-sm text-slate-700 mt-1">{realtimeStatus}</p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => fetchWatchlist(true)}
          className="btn-primary text-sm shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{loading ? 'Memeriksa Harga...' : 'Periksa Harga Sekarang'}</span>
        </button>
      </section>

      {errorMsg && (
        <div role="alert" className="p-4 rounded-xl border-2 border-black bg-red-100 text-red-950 text-sm font-semibold flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div role="status" className="surface-recessed p-8 text-center text-sm font-heading font-bold text-slate-700">
          Memuat daftar pantauan dan riwayat harga faktual...
        </div>
      ) : items.length === 0 ? (
        <div className="surface-recessed p-8 sm:p-10 text-center space-y-2">
          <h2 className="font-heading font-extrabold text-lg text-black">Belum Ada Produk Dipantau</h2>
          <p className="text-sm text-slate-700 max-w-lg mx-auto">
            Buka halaman produk di Shopee, Tokopedia, Lazada, atau Blibli, lalu klik tombol &quot;Simpan ke Watchlist&quot; pada Chrome Extension Side Panel untuk mulai mencatat riwayat harga.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {items.map((item) => {
            const product = item.product;
            const currentPrice = item.latest_price;
            const reachedTarget = currentPrice !== null && currentPrice <= item.target_price;
            const chartData = (item.price_history || []).map((pt) => ({
              date: new Date(pt.observed_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
              price: pt.price
            }));

            return (
              <article key={item.id} className="surface-focal p-5 space-y-4">
                <div className="flex items-start gap-3.5">
                  {product?.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.title}
                      width={80}
                      height={80}
                      className="w-20 h-20 object-cover rounded-lg border-2 border-black shrink-0 bg-white"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-lg border-2 border-black bg-[#F6F1E2] shrink-0 flex items-center justify-center text-xs font-bold text-slate-600">
                      NO IMG
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <MarketplaceBadge marketplace={product?.marketplace || 'tokopedia'} />
                      {reachedTarget && (
                        <span className="text-[11px] font-heading font-extrabold px-2 py-0.5 rounded border-2 border-black bg-brutal-mint text-black">
                          TARGET TERCAPAI
                        </span>
                      )}
                    </div>
                    <h2 className="font-heading font-bold text-base text-black line-clamp-2">{product?.title || '-'}</h2>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="text-lg font-heading font-black text-emerald-800">
                        {currentPrice !== null ? `Rp ${currentPrice.toLocaleString('id-ID')}` : 'Menunggu observasi'}
                      </span>
                      <span className="text-xs font-bold text-slate-600">
                        Target: Rp {Number(item.target_price).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-heading font-bold text-slate-700">
                    Bagaimana pergerakan harga yang tercatat? (IDR)
                  </div>
                  <div className="h-44 w-full border-2 border-black rounded-lg bg-[#FFFDF5] p-2">
                    {chartData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#CBD5E1" />
                          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#1E293B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#1E293B' }} width={72} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="price"
                            stroke="#1E293B"
                            strokeWidth={3}
                            dot={{ r: 4, fill: '#FBBF24', stroke: '#000', strokeWidth: 2 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-600">
                        Menunggu titik observasi riwayat harga pertama.
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t-2 border-black">
                  <div className="flex items-center gap-2">
                    <label htmlFor={`target-input-${item.id}`} className="sr-only">
                      Ubah harga target (IDR)
                    </label>
                    <input
                      id={`target-input-${item.id}`}
                      type="number"
                      placeholder={String(item.target_price)}
                      value={editingTarget[item.id] ?? ''}
                      onChange={(e) => setEditingTarget({ ...editingTarget, [item.id]: e.target.value })}
                      className="field-input w-36"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateTarget(item)}
                      className="btn-primary text-xs px-3"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Set Target</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleAlert(item)}
                      className={`min-h-[44px] px-3 rounded-lg border-2 border-black font-heading font-bold text-xs ${
                        item.alert_enabled ? 'bg-brutal-mint text-black' : 'bg-[#F6F1E2] text-slate-700'
                      }`}
                    >
                      {item.alert_enabled ? 'Alert Aktif' : 'Alert Mati'}
                    </button>
                    {product?.url && (
                      <a
                        href={product.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Buka halaman toko untuk ${product.title}`}
                        className="btn-secondary text-xs px-3"
                      >
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Hapus ${product?.title || 'item'} dari watchlist`}
                      className="btn-secondary text-red-700 text-xs px-3"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
