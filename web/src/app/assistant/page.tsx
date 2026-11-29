'use client';

import { useState } from 'react';
import { Send, ShoppingBag, ExternalLink, CheckCircle2, AlertCircle } from 'lucide-react';
import { getBackendApiUrl, getClientAuthHeaders } from '@/lib/supabase/client';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface BundleItem {
  id: string;
  marketplace: string;
  product_url: string;
  title: string;
  price: number;
  image_url: string | null;
  role_label: string;
  selected_variant: string | null;
  ai_rationale: string;
}

interface Bundle {
  id: string;
  title: string;
  budget_limit: number | null;
  total_estimated_price: number;
  status: 'DRAFT' | 'READY_FOR_CHECKOUT';
  items: BundleItem[];
}

const BACKEND_URL = getBackendApiUrl();

const STARTER_PROMPTS = [
  'Paket Kasur & Bantal Budget 4 Juta',
  'Setup Laptop Kerja Budget 7 Juta',
  'Paket Skincare Harian Budget 400rb'
];

export default function AssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: 'Ceritakan kebutuhan belanja Anda beserta perkiraan anggaran, misalnya: "Cari paket kasur springbed 160x200 dan bantal dengan budget 4 juta".'
    }
  ]);
  const [input, setInput] = useState('');
  const [quickChips, setQuickChips] = useState<string[]>(STARTER_PROMPTS);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: clean }];
    setMessages(nextMessages);
    setInput('');
    setErrorMsg(null);
    setStatusNotice(null);
    setLoading(true);

    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(`${BACKEND_URL}/api/assistant/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders
        },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content }))
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 401) {
          throw new Error('Sesi belum aktif. Buka halaman Akun untuk masuk atau aktifkan mode uji lokal.');
        }
        throw new Error(data.error || 'Gagal memproses permintaan bundler.');
      }

      if (data.mode === 'CLARIFICATION') {
        const replyText = (data.questions || []).join('\n- ');
        setMessages([...nextMessages, { role: 'assistant', content: `Mohon klarifikasi singkat:\n- ${replyText}` }]);
        setQuickChips(data.quickChips || []);
      } else if (data.mode === 'BUNDLE_SYNTHESIS' && data.bundle) {
        setBundle(data.bundle);
        setQuickChips([]);
        setMessages([
          ...nextMessages,
          {
            role: 'assistant',
            content: `Paket "${data.bundle.title}" tersusun dengan ${data.bundle.items?.length || 0} item terverifikasi Gatekeeper.`
          }
        ]);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePrepareCart() {
    if (!bundle || preparing) return;
    setPreparing(true);
    setErrorMsg(null);

    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(`${BACKEND_URL}/api/bundles/${bundle.id}/prepare-cart`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders
        }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengirim status paket ke Chrome Extension.');
      }
      setBundle(data.bundle);
      setStatusNotice('Status diperbarui menjadi READY_FOR_CHECKOUT. Chrome Extension akan membuka tab produk dan daftar periksa varian untuk konfirmasi manual.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setPreparing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-black">
            AI Conversational Bundler
          </h1>
          <p className="text-sm text-slate-700 mt-1">
            Rakit paket lintas marketplace dalam batas anggaran, lalu kirim daftar periksa ke Chrome Extension tanpa auto-checkout.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section aria-label="Percakapan asisten belanja" className="lg:col-span-7 surface-focal p-5 flex flex-col min-h-[460px] lg:h-[600px]">
          <div className="flex-1 overflow-y-auto space-y-3 pr-1 pb-3">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl border-2 border-black px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-brutal-yellow text-black font-semibold'
                      : 'bg-[#F6F1E2] text-slateInk'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {loading && (
              <div role="status" className="text-xs font-heading font-bold text-slate-700 bg-[#F6F1E2] border-2 border-black rounded-lg px-3 py-2 inline-block">
                Mencari kandidat lintas marketplace dan menyaring aksesoris...
              </div>
            )}
          </div>

          {quickChips.length > 0 && (
            <div className="flex flex-wrap gap-2 py-3 border-t-2 border-black">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendMessage(chip)}
                  className="min-h-[38px] text-xs font-heading font-bold px-3 py-1.5 rounded-lg border-2 border-black bg-white hover:bg-[#F6F1E2] transition-colors text-left"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="mb-3 p-3 rounded-lg border-2 border-black bg-red-100 text-red-900 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex flex-col sm:flex-row gap-2 pt-2 border-t-2 border-black"
          >
            <label htmlFor="assistant-chat-input" className="sr-only">
              Kebutuhan belanja atau anggaran
            </label>
            <input
              id="assistant-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Contoh: Paket kasur 160x200 dan bantal budget 4 juta"
              className="field-input flex-1"
            />
            <button type="submit" disabled={loading || !input.trim()} className="btn-primary shrink-0">
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Kirim</span>
            </button>
          </form>
        </section>

        <section aria-label="Rincian paket hasil rakitan" className="lg:col-span-5 surface-flat p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-black">
              <h2 className="text-lg font-heading font-extrabold text-black">
                Daftar Paket Terpilih
              </h2>
              {bundle && (
                <span
                  className={`text-[11px] font-heading font-extrabold px-2.5 py-1 rounded-md border-2 border-black ${
                    bundle.status === 'READY_FOR_CHECKOUT' ? 'bg-brutal-mint text-black' : 'bg-[#F6F1E2] text-black'
                  }`}
                >
                  {bundle.status}
                </span>
              )}
            </div>

            {!bundle ? (
              <div className="py-10 px-4 surface-recessed text-center space-y-2">
                <ShoppingBag className="w-8 h-8 mx-auto text-slate-700" aria-hidden="true" />
                <p className="font-heading font-bold text-sm text-black">Belum Ada Paket Disusun</p>
                <p className="text-xs text-slate-700">
                  Kirim kebutuhan belanja di kolom chat atau klik salah satu contoh kebutuhan untuk merakit kombinasi terbaik sesuai anggaran.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {(bundle.items || []).map((item) => (
                  <article
                    key={item.id}
                    className="p-3.5 rounded-lg border-2 border-black bg-[#FFFDF5] flex items-start gap-3"
                  >
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.title}
                        width={64}
                        height={64}
                        className="w-16 h-16 object-cover rounded-lg border-2 border-black shrink-0 bg-white"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg border-2 border-black bg-[#F6F1E2] shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-600">
                        NO IMG
                      </div>
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-heading font-extrabold uppercase px-2 py-0.5 rounded border border-black bg-[#F6F1E2] text-black">
                          {item.role_label}
                        </span>
                        <MarketplaceBadge marketplace={item.marketplace} />
                      </div>
                      <h3 className="font-heading font-bold text-sm text-black line-clamp-2">{item.title}</h3>
                      <div className="text-base font-heading font-black text-emerald-800">
                        Rp {Number(item.price || 0).toLocaleString('id-ID')}
                      </div>
                      {item.ai_rationale && (
                        <p className="text-xs text-slate-700">{item.ai_rationale}</p>
                      )}
                      <a
                        href={item.product_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-heading font-bold text-black underline pt-1"
                      >
                        <span>Lihat di Toko</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {bundle && (
            <div className="pt-4 border-t-2 border-black space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-700">Total Estimasi</span>
                <span className="text-xl font-heading font-black text-black">
                  Rp {Number(bundle.total_estimated_price || 0).toLocaleString('id-ID')}
                </span>
              </div>
              {bundle.budget_limit && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Batas Anggaran</span>
                  <span className="font-bold">Rp {Number(bundle.budget_limit).toLocaleString('id-ID')}</span>
                </div>
              )}

              {statusNotice && (
                <div role="status" className="p-3 rounded-lg border-2 border-black bg-emerald-100 text-emerald-950 text-xs font-semibold flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{statusNotice}</span>
                </div>
              )}

              <button
                type="button"
                disabled={preparing || bundle.status === 'READY_FOR_CHECKOUT'}
                onClick={handlePrepareCart}
                className="btn-accent w-full text-sm sm:text-base"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>
                  {bundle.status === 'READY_FOR_CHECKOUT'
                    ? 'Terkirim ke Extension (READY_FOR_CHECKOUT)'
                    : preparing
                      ? 'Mengirim Sinyal...'
                      : 'Siapkan Keranjang di Extension'}
                </span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
