'use client';

import { useState } from 'react';
import { Bot, ChevronRight, MessageSquare, Send, Sparkles } from 'lucide-react';

interface CopilotMessage {
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  evidenceUsed?: string[];
}

interface CopilotPanelProps {
  persona: 'seller' | 'buyer';
  activeContext: Record<string, unknown>;
}

const SELLER_CHIPS = [
  'Di rentang harga mana celah paling aman?',
  'Apakah listing baru (<6 bln) masih bisa bersaing?',
  'Bagaimana posisi harga terhadap median pasar?'
];

const BUYER_CHIPS = [
  'Apakah produk ini layak dibeli sekarang?',
  'Apa risiko atau keluhan utama yang perlu dicek?',
  'Bantu cek kecukupan anggaran paket ini'
];

export function CopilotPanel({ persona, activeContext }: CopilotPanelProps) {
  const [open, setOpen] = useState(true);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      role: 'assistant',
      content:
        persona === 'seller'
          ? 'Copilot Penjual aktif. Ajukan pertanyaan berdasarkan dataset riset pasar atau simulasi margin yang tampil di layar.'
          : 'Copilot Pembeli aktif. Tanyakan analisis kelayakan harga, garansi, atau rincian paket belanja di layar.'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const chips = persona === 'seller' ? SELLER_CHIPS : BUYER_CHIPS;

  async function askCopilot(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;

    const nextMessages: CopilotMessage[] = [...messages, { role: 'user', content: clean }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/copilot-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          persona,
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
          activeContext
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data?.answer) {
        setMessages([
          ...nextMessages,
          {
            role: 'assistant',
            content: data.answer,
            provider: data.provider,
            evidenceUsed: Array.isArray(data.evidenceUsed) ? data.evidenceUsed : []
          }
        ]);
      } else {
        setMessages([
          ...nextMessages,
          {
            role: 'assistant',
            content: data?.error || 'Copilot sedang tidak dapat menjawab. Coba lagi sesaat lagi.'
          }
        ]);
      }
    } catch {
      setMessages([
        ...nextMessages,
        {
          role: 'assistant',
          content: 'Koneksi ke endpoint Copilot terganggu. Pastikan server Web App berjalan di port 3001.'
        }
      ]);
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <div className="fixed bottom-5 right-5 z-40">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn-primary shadow-brutal px-4 py-2.5 text-sm"
        >
          <MessageSquare className="w-4 h-4" aria-hidden="true" />
          <span>Buka AI Copilot</span>
        </button>
      </div>
    );
  }

  return (
      <aside
      aria-label="Data-Grounded AI Copilot"
      className="ledger-card flex flex-col h-full max-h-[680px] sticky top-20 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#E6E6E0] bg-[#F9F9F7] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 text-white ${
              persona === 'seller' ? 'bg-[#D44318]' : 'bg-[#1A1918]'
            }`}
          >
            <Bot className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-bold text-sm text-[#1A1918] truncate">
              AI Copilot ({persona === 'seller' ? 'Penjual' : 'Pembeli'})
            </h2>
            <p className="text-[11px] font-medium text-[#52524C] truncate">
              Berbasis data layar aktif
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Lipat panel Copilot"
          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white hover:bg-[#F4F4F2] text-[#1A1918]"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-white">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[92%] rounded-[14px] border px-3 py-2 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[#1A1918] text-white border-[#1A1918] font-medium'
                  : 'bg-[#F9F9F7] text-[#1A1918] border-[#E6E6E0]'
              }`}
            >
              <p className="whitespace-pre-line">{msg.content}</p>
              {msg.evidenceUsed && msg.evidenceUsed.length > 0 && (
                <div className="mt-1.5 pt-1 border-t border-[#E6E6E0] text-[10px] font-medium text-[#52524C] flex items-center gap-1 flex-wrap">
                  <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Bukti: {msg.evidenceUsed.join(', ')}</span>
                  {msg.provider && <span>({msg.provider})</span>}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div role="status" className="text-xs font-semibold text-[#52524C] bg-[#F9F9F7] border border-[#E6E6E0] rounded-full px-3 py-2 inline-block">
            Membaca data layar aktif...
          </div>
        )}
      </div>

      <div className="px-3.5 py-2.5 border-t border-[#E6E6E0] bg-[#F9F9F7] space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => askCopilot(chip)}
              disabled={loading}
              className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-[#E6E6E0] bg-white hover:border-[#1A1918] text-[#1A1918] text-left transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askCopilot(input);
          }}
          className="flex gap-1.5"
        >
          <label htmlFor={`copilot-input-${persona}`} className="sr-only">
            Tanyakan pada AI Copilot
          </label>
          <input
            id={`copilot-input-${persona}`}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanyakan data di layar..."
            className="field-input text-xs min-h-[38px] py-1.5 px-2.5 flex-1"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Kirim pertanyaan Copilot"
            className="btn-primary min-h-[38px] px-3 py-1.5 shrink-0"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </aside>
  );
}
