'use client';

import { useState } from 'react';
import { Upload, Trash2, ShieldAlert, CheckCircle2, XCircle, Ruler } from 'lucide-react';
import { getBackendApiUrl, getClientAuthHeaders } from '@/lib/supabase/client';

const BACKEND_URL = getBackendApiUrl();

interface TryOnResult {
  mode: string;
  providerUsed: string;
  suitabilityScore?: number;
  ingredientNotes?: string[];
  beforeAfterSimulation?: {
    previewUrl: string | null;
    summary: string;
  };
  dimensionGuide?: {
    detectedDimensions: string;
    scaleNote: string;
  };
  compatibilityStatus?: string;
  summary?: string;
  storedPhotoPath?: string | null;
  disclaimer: string;
}

const MODE_OPTIONS = [
  { id: 'skincare', label: 'Wajah & Skincare', defaultTitle: 'Serum Niacinamide 10% + Zinc' },
  { id: 'kasur', label: 'Dimensi & Furnitur', defaultTitle: 'Kasur Springbed Central 160x200' },
  { id: 'ram', label: 'My Gear Guard', defaultTitle: 'RAM Laptop 16GB DDR5 SODIMM' }
];

export default function TryOnPage() {
  const [category, setCategory] = useState('skincare');
  const [productTitle, setProductTitle] = useState('Serum Niacinamide 10% + Zinc');
  const [ingredientsOrDesc, setIngredientsOrDesc] = useState('Aqua, Niacinamide, Zinc PCA, Panthenol');
  const [sizeSpec, setSizeSpec] = useState('160 x 200');
  const [memoryType, setMemoryType] = useState('DDR4');
  const [skinType, setSkinType] = useState('kombinasi');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [result, setResult] = useState<TryOnResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function selectMode(nextCategory: string, defaultTitle: string) {
    setCategory(nextCategory);
    setProductTitle(defaultTitle);
    setResult(null);
    setErrorMsg(null);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoName(`${Date.now()}-${file.name}`);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setNotice(null);

    try {
      const authHeaders = await getClientAuthHeaders();
      const specifications: Record<string, string> = {};
      if (category === 'kasur' || category === 'furnitur' || category === 'fashion') {
        specifications.size = sizeSpec;
      }
      if (category === 'ram' || category === 'laptop' || category === 'komponen') {
        specifications.memory_type = memoryType;
      }

      const res = await fetch(`${BACKEND_URL}/api/tryon/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders
        },
        body: JSON.stringify({
          category,
          product: {
            title: productTitle,
            ingredients: ingredientsOrDesc,
            specifications
          },
          skinProfile: { skin_type: skinType },
          photoDataUrl,
          photoPath: photoName
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 401) {
          throw new Error('Sesi belum aktif. Buka halaman Akun untuk masuk atau aktifkan mode uji lokal.');
        }
        throw new Error(data.error || 'Gagal menjalankan analisis Try-On.');
      }
      setResult(data);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeletePhoto() {
    const targetPath = result?.storedPhotoPath || photoName;
    setPhotoDataUrl(null);
    setPhotoName(null);

    if (targetPath) {
      try {
        const authHeaders = await getClientAuthHeaders();
        await fetch(`${BACKEND_URL}/api/tryon/photo`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders
          },
          body: JSON.stringify({ photoPath: targetPath })
        });
      } catch {
        // Penghapusan state lokal tetap berlanjut
      }
    }
    setNotice('Foto unggahan Anda telah dihapus permanen.');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-black">
            Adaptive Try-On &amp; Kompatibilitas
          </h1>
          <p className="text-sm text-slate-700 mt-1">
            Evaluasi adaptif untuk bahan skincare, skala dimensi ruangan, serta kompatibilitas spesifikasi My Gear.
          </p>
        </div>

        <div role="group" aria-label="Pilih mode evaluasi" className="flex flex-wrap gap-2">
          {MODE_OPTIONS.map((opt) => {
            const selected = category === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectMode(opt.id, opt.defaultTitle)}
                className={`min-h-[42px] px-3.5 py-2 rounded-lg border-2 border-black font-heading font-bold text-xs sm:text-sm transition-colors ${
                  selected ? 'bg-brutal-yellow text-black shadow-brutal-sm' : 'bg-white text-slateInk hover:bg-[#F6F1E2]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 surface-focal p-6 space-y-4">
          <form onSubmit={handleAnalyze} className="space-y-4">
            <div>
              <label htmlFor="tryon-category" className="block text-xs font-heading font-bold uppercase mb-1.5">
                Kategori Spesifik
              </label>
              <select
                id="tryon-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="field-input"
              >
                <option value="skincare">Skincare / Wajah</option>
                <option value="makeup">Makeup</option>
                <option value="kacamata">Kacamata</option>
                <option value="fashion">Fashion / Pakaian</option>
                <option value="kasur">Kasur / Furnitur</option>
                <option value="ram">RAM / Komponen Laptop</option>
              </select>
            </div>

            <div>
              <label htmlFor="tryon-title" className="block text-xs font-heading font-bold uppercase mb-1.5">
                Nama Produk yang Diuji
              </label>
              <input
                id="tryon-title"
                type="text"
                value={productTitle}
                onChange={(e) => setProductTitle(e.target.value)}
                className="field-input"
                required
              />
            </div>

            {(category === 'skincare' || category === 'makeup' || category === 'kacamata') && (
              <>
                <div>
                  <label htmlFor="tryon-skin" className="block text-xs font-heading font-bold uppercase mb-1.5">
                    Profil Kondisi Kulit
                  </label>
                  <select
                    id="tryon-skin"
                    value={skinType}
                    onChange={(e) => setSkinType(e.target.value)}
                    className="field-input"
                  >
                    <option value="normal">Normal</option>
                    <option value="berminyak">Berminyak</option>
                    <option value="kering">Kering</option>
                    <option value="kombinasi">Kombinasi</option>
                    <option value="sensitif">Sensitif</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tryon-ingredients" className="block text-xs font-heading font-bold uppercase mb-1.5">
                    Daftar Bahan Aktif / Deskripsi
                  </label>
                  <textarea
                    id="tryon-ingredients"
                    rows={3}
                    value={ingredientsOrDesc}
                    onChange={(e) => setIngredientsOrDesc(e.target.value)}
                    className="field-input min-h-[88px]"
                  />
                </div>
              </>
            )}

            {(category === 'kasur' || category === 'furnitur' || category === 'fashion') && (
              <div>
                <label htmlFor="tryon-size" className="block text-xs font-heading font-bold uppercase mb-1.5">
                  Dimensi / Ukuran Produk
                </label>
                <input
                  id="tryon-size"
                  type="text"
                  value={sizeSpec}
                  onChange={(e) => setSizeSpec(e.target.value)}
                  placeholder="Contoh: 160 x 200 atau XL"
                  className="field-input"
                />
              </div>
            )}

            {(category === 'ram' || category === 'laptop' || category === 'komponen') && (
              <div>
                <label htmlFor="tryon-memory" className="block text-xs font-heading font-bold uppercase mb-1.5">
                  Tipe Memori / Spesifikasi Kunci
                </label>
                <input
                  id="tryon-memory"
                  type="text"
                  value={memoryType}
                  onChange={(e) => setMemoryType(e.target.value)}
                  placeholder="Contoh: DDR4 atau DDR5"
                  className="field-input"
                />
              </div>
            )}

            <div className="p-4 rounded-xl border-2 border-dashed border-black bg-[#F6F1E2] space-y-3">
              <div className="text-xs font-heading font-bold uppercase text-black">
                Foto Referensi Privat (Hapus Permanen Kapan Saja)
              </div>
              <label
                htmlFor="tryon-photo-input"
                className="btn-secondary w-full text-xs sm:text-sm"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{photoName ? 'Ganti Foto Terpilih' : 'Pilih Foto Wajah / Ruangan'}</span>
              </label>
              <input
                id="tryon-photo-input"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
              />
              {photoDataUrl && (
                <div className="pt-1 flex items-center justify-between gap-3">
                  <img
                    src={photoDataUrl}
                    alt="Pratinjau foto unggahan pengguna"
                    width={72}
                    height={72}
                    className="w-[72px] h-[72px] object-cover rounded-lg border-2 border-black bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleDeletePhoto}
                    className="btn-secondary text-red-700 text-xs px-3"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Hapus Foto Permanen</span>
                  </button>
                </div>
              )}
            </div>

            {errorMsg && (
              <div role="alert" className="p-3 rounded-lg border-2 border-black bg-red-100 text-red-900 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            {notice && (
              <div role="status" className="p-3 rounded-lg border-2 border-black bg-emerald-100 text-emerald-950 text-xs font-semibold">
                {notice}
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Mengevaluasi...' : 'Jalankan Evaluasi Adaptif'}
            </button>
          </form>
        </section>

        <section aria-label="Hasil evaluasi Try-On" className="lg:col-span-7 surface-flat p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b-2 border-black">
            <h2 className="text-lg font-heading font-extrabold text-black">
              Hasil Evaluasi
            </h2>
            {result && (
              <span className="text-xs font-heading font-bold px-2.5 py-1 rounded-md border-2 border-black bg-[#F6F1E2] text-black">
                {result.mode}
              </span>
            )}
          </div>

          {!result ? (
            <div className="py-14 px-6 surface-recessed text-center space-y-2">
              <p className="font-heading font-bold text-base text-black">Belum Ada Evaluasi Dijalankan</p>
              <p className="text-xs text-slate-700 max-w-md mx-auto">
                Isi detail produk di panel kiri lalu tekan &quot;Jalankan Evaluasi Adaptif&quot; untuk melihat skor kecocokan bahan, panduan skala dimensi, atau hasil cek My Gear.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {result.mode === 'FACE_SKINCARE' && (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl border-2 border-black bg-emerald-100 flex items-center justify-between">
                    <span className="font-heading font-bold text-sm text-black">Skor Kecocokan Profil</span>
                    <span className="text-2xl font-heading font-black text-black">{result.suitabilityScore}%</span>
                  </div>
                  <div className="p-4 rounded-xl border-2 border-black bg-[#FFFDF5] space-y-2">
                    <div className="text-xs font-heading font-bold uppercase text-black">Catatan Bahan Aktif</div>
                    <ul className="list-disc pl-5 text-sm text-slate-800 space-y-1">
                      {(result.ingredientNotes || []).map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                  {result.beforeAfterSimulation?.previewUrl && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-xl border-2 border-black bg-white text-center space-y-1.5">
                        <div className="text-xs font-heading font-bold">Sebelum</div>
                        <img
                          src={result.beforeAfterSimulation.previewUrl}
                          alt="Foto asli sebelum simulasi"
                          width={240}
                          height={160}
                          className="w-full h-40 object-cover rounded-lg border border-black"
                        />
                      </div>
                      <div className="p-2.5 rounded-xl border-2 border-black bg-white text-center space-y-1.5">
                        <div className="text-xs font-heading font-bold">Simulasi Ilustratif</div>
                        <img
                          src={result.beforeAfterSimulation.previewUrl}
                          alt="Simulasi ilustratif produk"
                          width={240}
                          height={160}
                          className="w-full h-40 object-cover rounded-lg border border-black brightness-105 contrast-105"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {result.mode === 'BODY_ROOM_SCALE' && result.dimensionGuide && (
                <div className="p-4 rounded-xl border-2 border-black bg-[#FFFDF5] space-y-2">
                  <div className="flex items-center gap-2 font-heading font-bold text-black">
                    <Ruler className="w-4 h-4" aria-hidden="true" />
                    <span>Panduan Skala Dimensi: {result.dimensionGuide.detectedDimensions}</span>
                  </div>
                  <p className="text-sm text-slate-700">{result.dimensionGuide.scaleNote}</p>
                </div>
              )}

              {result.compatibilityStatus && (
                <div
                  className={`p-4 rounded-xl border-2 border-black space-y-1.5 ${
                    result.compatibilityStatus === 'COMPATIBLE'
                      ? 'bg-emerald-100'
                      : result.compatibilityStatus === 'INCOMPATIBLE'
                        ? 'bg-red-100'
                        : 'bg-[#F6F1E2]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-heading font-black text-base text-black">
                    {result.compatibilityStatus === 'COMPATIBLE' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-800" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-800" aria-hidden="true" />
                    )}
                    <span>Status My Gear: {result.compatibilityStatus}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900">{result.summary}</p>
                </div>
              )}

              <div className="p-3.5 rounded-lg border-2 border-black bg-[#F6F1E2] text-xs text-slate-800 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-black" aria-hidden="true" />
                <span>{result.disclaimer}</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
