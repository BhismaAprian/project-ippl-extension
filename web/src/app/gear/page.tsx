'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import { getBackendApiUrl, getClientAuthHeaders } from '@/lib/supabase/client';

const BACKEND_URL = getBackendApiUrl();

interface GearItem {
  id: string;
  gear_name: string;
  category: string;
  specifications: Record<string, string>;
}

export default function GearPage() {
  const [items, setItems] = useState<GearItem[]>([]);
  const [gearName, setGearName] = useState('');
  const [category, setCategory] = useState('laptop');
  const [memoryType, setMemoryType] = useState('DDR4');
  const [formFactor, setFormFactor] = useState('SODIMM');
  const [sizeSpec, setSizeSpec] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadGear() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const authHeaders = await getClientAuthHeaders();
      if (!authHeaders.Authorization) {
        setItems([]);
        setLoading(false);
        return;
      }
      const res = await fetch(`${BACKEND_URL}/api/gear`, { headers: authHeaders });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memuat inventaris My Gear.');
      }
      setItems(data.items || []);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadGear();
  }, []);

  async function handleAddGear(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const authHeaders = await getClientAuthHeaders();
      const specifications: Record<string, string> = {};
      if (category === 'laptop' || category === 'ram') {
        if (memoryType) specifications.memory_type = memoryType;
        if (formFactor) specifications.form_factor = formFactor;
      }
      if (sizeSpec.trim()) {
        specifications.size = sizeSpec.trim();
      }

      const res = await fetch(`${BACKEND_URL}/api/gear`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ gear_name: gearName, category, specifications })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Sesi belum aktif. Masuk melalui halaman Akun terlebih dahulu.');
      }
      setGearName('');
      await loadGear();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const authHeaders = await getClientAuthHeaders();
    await fetch(`${BACKEND_URL}/api/gear/${id}`, {
      method: 'DELETE',
      headers: authHeaders
    });
    await loadGear();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-heading font-black text-black">
          My Gear Inventory
        </h1>
        <p className="text-sm text-slate-700 mt-1">
          Daftar perangkat dan ukuran milik Anda sebagai acuan pencocokan kompatibilitas deterministik.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 surface-focal p-6 space-y-4">
          <h2 className="text-lg font-heading font-extrabold text-black pb-2 border-b-2 border-black">
            Tambah Perangkat atau Ukuran
          </h2>

          <form onSubmit={handleAddGear} className="space-y-3.5">
            <div>
              <label htmlFor="gear-name-input" className="block text-xs font-heading font-bold uppercase mb-1.5">
                Nama Perangkat / Barang
              </label>
              <input
                id="gear-name-input"
                type="text"
                value={gearName}
                onChange={(e) => setGearName(e.target.value)}
                placeholder="Contoh: Laptop Kerja ASUS / Kasur Kamar Utama"
                className="field-input"
                required
              />
            </div>

            <div>
              <label htmlFor="gear-category-select" className="block text-xs font-heading font-bold uppercase mb-1.5">
                Kategori
              </label>
              <select
                id="gear-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="field-input"
              >
                <option value="laptop">Laptop</option>
                <option value="ram">RAM</option>
                <option value="kasur">Kasur</option>
                <option value="komponen">Komponen PC</option>
              </select>
            </div>

            {(category === 'laptop' || category === 'ram') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="gear-memory-input" className="block text-xs font-heading font-bold uppercase mb-1.5">
                    Tipe RAM
                  </label>
                  <input
                    id="gear-memory-input"
                    type="text"
                    value={memoryType}
                    onChange={(e) => setMemoryType(e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="gear-formfactor-input" className="block text-xs font-heading font-bold uppercase mb-1.5">
                    Form Factor
                  </label>
                  <input
                    id="gear-formfactor-input"
                    type="text"
                    value={formFactor}
                    onChange={(e) => setFormFactor(e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="gear-size-input" className="block text-xs font-heading font-bold uppercase mb-1.5">
                Dimensi / Ukuran (Opsional)
              </label>
              <input
                id="gear-size-input"
                type="text"
                value={sizeSpec}
                onChange={(e) => setSizeSpec(e.target.value)}
                placeholder="Contoh: 160x200"
                className="field-input"
              />
            </div>

            {errorMsg && (
              <div role="alert" className="p-3 rounded-lg border-2 border-black bg-red-100 text-red-950 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button type="submit" disabled={saving} className="btn-accent w-full">
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Menyimpan...' : 'Simpan ke My Gear'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 surface-flat p-6 space-y-4">
          <h2 className="text-lg font-heading font-extrabold text-black pb-2 border-b-2 border-black">
            Perangkat Tersimpan ({items.length})
          </h2>

          {loading ? (
            <div role="status" className="surface-recessed p-8 text-center text-sm font-heading font-bold text-slate-700">
              Memuat inventaris My Gear...
            </div>
          ) : items.length === 0 ? (
            <div className="surface-recessed p-8 text-center space-y-1.5">
              <p className="font-heading font-bold text-sm text-black">Inventaris Masih Kosong</p>
              <p className="text-xs text-slate-700">
                Tambahkan laptop, RAM, atau ukuran kasur di formulir sebelah kiri agar Adaptive Try-On dapat memvalidasi kecocokan komponen secara otomatis.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="p-4 rounded-xl border-2 border-black bg-[#FFFDF5] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-heading font-extrabold uppercase px-2 py-0.5 rounded border border-black bg-[#F6F1E2] text-black">
                      {item.category}
                    </span>
                    <div className="font-heading font-bold text-base text-black mt-1">{item.gear_name}</div>
                    <div className="text-xs text-slate-700 mt-0.5">
                      {Object.entries(item.specifications || {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Hapus ${item.gear_name} dari My Gear`}
                    className="btn-secondary text-red-700 px-3 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
