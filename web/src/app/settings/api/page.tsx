'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { resolveExtensionId, saveExtensionId } from '@/lib/extension-bridge';
import { useWorkspace } from '@/components/WorkspaceContext';

interface ProviderStatus {
  provider: 'gemini' | 'groq' | 'exa' | 'magpie';
  label: string;
  envVar: string;
  role: string;
  configured: boolean;
}

interface ProbeCheck {
  provider: string;
  ok: boolean;
  configured: boolean;
  status?: number;
  latencyMs: number;
  detail: string;
}

export default function SettingsApiPage() {
  const { extensionStatus, syncFromExtension, isSyncing, setActivePageContext } = useWorkspace();

  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [checks, setChecks] = useState<Record<string, ProbeCheck>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [probing, setProbing] = useState(false);
  const [extIdInput, setExtIdInput] = useState('');

  useEffect(() => {
    setExtIdInput(resolveExtensionId());
    setActivePageContext({ pageType: 'settings_api' });
    void loadStatus();
  }, [setActivePageContext]);

  async function loadStatus() {
    setLoadingList(true);
    try {
      const res = await fetch('/api/settings/diagnostics');
      const data = await res.json();
      if (res.ok && Array.isArray(data.providers)) {
        setProviders(data.providers);
      }
    } finally {
      setLoadingList(false);
    }
  }

  async function runDiagnostics(target: 'all' | 'gemini' | 'groq' | 'exa' | 'magpie') {
    setProbing(true);
    try {
      const res = await fetch('/api/settings/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: target })
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.checks)) {
        setChecks((prev) => {
          const next = { ...prev };
          for (const c of data.checks as ProbeCheck[]) {
            next[c.provider] = c;
          }
          return next;
        });
      }
    } finally {
      setProbing(false);
    }
  }

  async function handleSaveAndSyncExtension(e: React.FormEvent) {
    e.preventDefault();
    if (extIdInput.trim()) saveExtensionId(extIdInput.trim());
    await syncFromExtension(extIdInput.trim() || undefined);
  }

  return (
    <div className="space-y-6">
      <section className="ledger-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#D44318]" aria-hidden="true" />
              <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
                Kelola API &amp; Diagnostik Koneksi
              </h1>
            </div>
            <p className="text-sm text-[#52524C]">
              Seluruh API key pihak ketiga dikelola secara eksklusif di server (`web/.env.local`) dan tidak pernah dikirim ke browser (NFR-11).
            </p>
          </div>

          <button
            type="button"
            disabled={probing || loadingList}
            onClick={() => void runDiagnostics('all')}
            className="btn-primary text-xs min-h-[42px] shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{probing ? 'Menguji Koneksi…' : 'Uji Semua API'}</span>
          </button>
        </div>

        <div className="ledger-subcard p-4 flex items-start gap-3 text-xs text-[#52524C]">
          <ShieldCheck className="w-4 h-4 text-[#D44318] shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Untuk mengaktifkan atau mengganti key, perbarui variabel lingkungan di berkas <code className="font-semibold text-[#1A1918]">web/.env.local</code> (<code className="text-[#1A1918]">GEMINI_API_KEY</code>, <code className="text-[#1A1918]">GROQ_API_KEY</code>, <code className="text-[#1A1918]">EXA_API_KEY</code>, <code className="text-[#1A1918]">MAGPIE_API_KEY</code>) lalu mulai ulang server Next.js.
          </p>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((p) => {
          const check = checks[p.provider];
          return (
            <div key={p.provider} className="ledger-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#1A1918]">{p.label}</h2>
                  <p className="text-xs text-[#52524C]">{p.role}</p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    p.configured
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-[#F9F9F7] text-[#52524C] border border-[#E6E6E0]'
                  }`}
                >
                  {p.configured ? 'Terkonfigurasi' : 'Belum Diisi'}
                </span>
              </div>

              <div className="ledger-subcard p-3 flex items-center justify-between text-xs">
                <span className="font-mono text-[#1A1918]">{p.envVar}</span>
                {check ? (
                  <span className={`inline-flex items-center gap-1 font-semibold ${check.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                    {check.ok ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : <XCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                    {check.detail} {check.latencyMs > 0 ? `(${check.latencyMs} ms)` : ''}
                  </span>
                ) : (
                  <span className="text-[#52524C]">Belum diuji</span>
                )}
              </div>

              <button
                type="button"
                disabled={probing}
                onClick={() => void runDiagnostics(p.provider)}
                className="btn-secondary text-xs min-h-[38px]"
              >
                Uji Koneksi {p.label.split(' ')[0]}
              </button>
            </div>
          );
        })}
      </section>

      {/* Extension Bridge Settings */}
      <section className="ledger-card p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#1A1918]">Jembatan Chrome Extension MV3</h2>
          <p className="text-xs text-[#52524C] mt-0.5">
            ID Ekstensi otomatis terdeteksi saat Anda menekan tombol &quot;Buka Dashboard&quot; dari halaman Shopee atau Tokopedia, atau masukkan manual di sini.
          </p>
        </div>

        <form onSubmit={handleSaveAndSyncExtension} className="flex flex-col sm:flex-row gap-2 max-w-xl">
          <input
            type="text"
            value={extIdInput}
            onChange={(e) => setExtIdInput(e.target.value)}
            placeholder="Tempel Chrome Extension ID..."
            aria-label="Chrome Extension ID"
            className="field-input flex-1 font-mono text-xs"
          />
          <button type="submit" disabled={isSyncing} className="btn-accent text-xs min-h-[42px] shrink-0">
            {isSyncing ? 'Menyinkronkan…' : 'Simpan & Uji Sambungan'}
          </button>
        </form>

        <p className="text-xs text-[#52524C]">
          Status saat ini:{' '}
          <strong className="text-[#1A1918]">
            {extensionStatus.connected
              ? `Terhubung (v${extensionStatus.version || '1.4.0'})`
              : `Belum tersambung (${extensionStatus.reason || 'Menunggu ID ekstensi'})`}
          </strong>
        </p>
      </section>
    </div>
  );
}
