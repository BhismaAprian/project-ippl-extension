'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, RotateCcw, Send, X } from 'lucide-react';
import { resolveCopilotMemoryKey } from '@/lib/copilot-context-builder';
import { useUserRole } from '@/components/RoleContext';
import { useWorkspace } from '@/components/WorkspaceContext';

interface DrawerMessage {
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
}

const COPILOT_MEMORY_STORAGE_KEY = 'si_copilot_memory_v1';

const CONTEXT_CHIPS: Record<string, string[]> = {
  project: [
    'Produk mana di project ini yang paling menjanjikan margin dan momentumnya?',
    'Buat ringkasan diferensiasi produk dari keluhan bintang 1-2 kompetitor',
    'Berapa rentang HPP maksimal agar profit bersih minimal 20%?'
  ],
  market: [
    'Di rentang harga mana celah pasar paling aman untuk masuk?',
    'Apakah listing baru (<6 bln) masih bisa menembus top sales?',
    'Apa tanda konsentrasi toko top di keyword ini?'
  ],
  shop: [
    'Apa 3 produk terlaris toko ini dan produk mana yang sedang habis stok?',
    'Seberapa rentan toko ini berdasarkan skor Pareto 80/20?',
    'Celah harga atau katalog apa yang bisa saya masuki di 4 marketplace?'
  ],
  competitor_lab: [
    'Apakah harga jual saya sudah kompetitif dibanding pasar dan aman untuk iklan?',
    'Paket bundling apa yang cocok agar profit bersih naik tanpa terlihat mahal?',
    'Keluhan varian apa yang paling mendesak diperbaiki?'
  ],
  pdp_buyer: [
    'Apakah produk ini layak dibeli sekarang atau lebih baik cek alternatif lain?',
    'Apa risiko terbesar dari ulasan bintang 1-2 produk ini?',
    'Berapa kisaran harga wajar lintas 4 marketplace untuk item ini?'
  ],
  dashboard: [
    'Keyword mana dari sesi terakhir yang paling layak dieksekusi pertama?',
    'Bandingkan risiko pasar dan potensi margin rata-rata dari riset tersimpan',
    'Apa langkah validasi berikutnya sebelum belanja stok?'
  ]
};

function createGreetingMessage(chipLabel: string): DrawerMessage {
  return {
    role: 'assistant',
    content: `Asisten AI terhubung penuh dengan konteks "${chipLabel}". Ajukan pertanyaan atau lanjutkan diskusi tentang toko, keyword, maupun produk ini.`
  };
}

function readAllMemoryMap(): Record<string, DrawerMessage[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(COPILOT_MEMORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DrawerMessage[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveMemoryThread(memoryKey: string, list: DrawerMessage[]) {
  if (typeof window === 'undefined' || !memoryKey) return;
  try {
    const map = readAllMemoryMap();
    map[memoryKey] = list.slice(-24);
    const keys = Object.keys(map);
    if (keys.length > 20) {
      for (const oldKey of keys.slice(0, keys.length - 20)) {
        delete map[oldKey];
      }
    }
    window.sessionStorage.setItem(COPILOT_MEMORY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Abaikan quota sessionStorage
  }
}

export function GlobalCopilotDrawer() {
  const { role } = useUserRole();
  const {
    copilotOpen,
    setCopilotOpen,
    pendingPrompt,
    consumePendingPrompt,
    activePageContext
  } = useWorkspace();

  const memoryMeta = useMemo(
    () => resolveCopilotMemoryKey(activePageContext),
    [activePageContext]
  );

  const [messages, setMessages] = useState<DrawerMessage[]>([
    createGreetingMessage('Ringkasan Command Center')
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const loadedKeyRef = useRef<string>('');

  const pageType = String(activePageContext?.pageType || (role === 'buyer' ? 'pdp_buyer' : 'dashboard'));
  const chips = CONTEXT_CHIPS[pageType] || CONTEXT_CHIPS.dashboard;

  useEffect(() => {
    if (loadedKeyRef.current === memoryMeta.memoryKey) return;
    loadedKeyRef.current = memoryMeta.memoryKey;
    const savedMap = readAllMemoryMap();
    const savedThread = savedMap[memoryMeta.memoryKey];
    if (Array.isArray(savedThread) && savedThread.length > 0) {
      setMessages(savedThread);
    } else {
      setMessages([createGreetingMessage(memoryMeta.chipLabel)]);
    }
    setErrorMsg('');
  }, [memoryMeta.memoryKey, memoryMeta.chipLabel]);

  function updateAndPersistMessages(nextList: DrawerMessage[]) {
    setMessages(nextList);
    saveMemoryThread(memoryMeta.memoryKey, nextList);
  }

  function handleResetConversation() {
    const fresh = [createGreetingMessage(memoryMeta.chipLabel)];
    updateAndPersistMessages(fresh);
    setErrorMsg('');
  }

  async function askQuestion(rawText: string) {
    const clean = rawText.trim();
    if (!clean || loading) return;
    setErrorMsg('');

    const nextHistory: DrawerMessage[] = [...messages, { role: 'user', content: clean }];
    updateAndPersistMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/copilot-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          persona: role,
          messages: nextHistory.slice(-12).map((m) => ({ role: m.role, content: m.content })),
          activeContext: activePageContext
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data?.answer) {
        updateAndPersistMessages([
          ...nextHistory,
          { role: 'assistant', content: String(data.answer), provider: String(data.provider || 'local') }
        ]);
      } else {
        setErrorMsg(data?.error || 'Respons AI belum tersedia. Coba ulangi beberapa detik lagi.');
      }
    } catch {
      setErrorMsg('Koneksi ke endpoint AI gagal. Periksa server lokal port 3001.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!copilotOpen) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => closeBtnRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(t);
      returnFocusRef.current?.focus?.();
    };
  }, [copilotOpen]);

  useEffect(() => {
    if (!copilotOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setCopilotOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copilotOpen, setCopilotOpen]);

  useEffect(() => {
    if (copilotOpen && pendingPrompt) {
      const p = pendingPrompt;
      consumePendingPrompt();
      void askQuestion(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copilotOpen, pendingPrompt]);

  if (!copilotOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCopilotOpen(false);
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="si-copilot-drawer-title"
        className="w-full max-w-md h-full bg-white border-l border-[#E6E6E0] shadow-[-10px_0_32px_rgba(26,25,24,0.12)] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-[#E6E6E0] bg-[#F9F9F7] space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-[#1A1918] text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="si-copilot-drawer-title" className="text-sm font-bold text-[#1A1918]">
                  Copilot {role === 'seller' ? 'Penjual' : 'Pembeli'}
                </h2>
                <p className="text-[11px] text-[#52524C]">
                  Memori percakapan tersimpan per entitas aktif
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleResetConversation}
                aria-label="Reset percakapan entitas ini"
                title="Mulai ulang chat untuk konteks ini"
                className="min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-full border border-[#E6E6E0] bg-white text-[11px] font-semibold text-[#52524C] hover:text-[#1A1918]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Chat</span>
              </button>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setCopilotOpen(false)}
                aria-label="Tutup panel Tanya AI"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white text-[#1A1918] hover:bg-[#F4F4F2]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Active Context Indicator Chip */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-white border border-[#E6E6E0] text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#00AA5B] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="font-bold text-[#1A1918] truncate">
                  Konteks Aktif: {memoryMeta.chipLabel}
                </div>
                <div className="text-[10px] text-[#52524C] truncate">{memoryMeta.detailText}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-[#E6E6E0] space-y-2 bg-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#52524C]">
            Pertanyaan Cepat
          </p>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={loading}
                onClick={() => void askQuestion(chip)}
                className="text-left text-xs px-3 py-1.5 rounded-full border border-[#E6E6E0] bg-[#F9F9F7] text-[#1A1918] hover:border-[#1A1918] transition-colors disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-[#F4F4F2]">
          {messages.map((m, idx) => (
            <div
              key={`${memoryMeta.memoryKey}-${m.role}-${idx}`}
              className={`rounded-[14px] px-4 py-3 text-sm leading-relaxed border ${
                m.role === 'user'
                  ? 'ml-8 bg-[#1A1918] text-white border-[#1A1918]'
                  : 'mr-6 bg-white text-[#1A1918] border-[#E6E6E0]'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.provider && (
                <p className="text-[11px] text-[#52524C] mt-2">
                  Mesin analisis: {m.provider}
                </p>
              )}
            </div>
          ))}
          {loading && (
            <div className="mr-6 rounded-[14px] px-4 py-3 text-xs text-[#52524C] bg-white border border-[#E6E6E0]">
              Menyusun jawaban dari data riset aktif...
            </div>
          )}
          {errorMsg && (
            <div className="rounded-[12px] px-4 py-3 text-xs text-red-800 bg-red-50 border border-red-200">
              {errorMsg}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askQuestion(input);
          }}
          className="p-4 border-t border-[#E6E6E0] bg-white flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tulis pertanyaan tentang data ini..."
            aria-label="Pertanyaan untuk Copilot AI"
            className="field-input flex-1"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Kirim pertanyaan"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-[#1A1918] text-white hover:bg-[#32302E] disabled:opacity-40"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      </aside>
    </div>
  );
}
