import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi · Shopping Intelligence',
  description:
    'Kebijakan Privasi resmi Shopping Intelligence untuk Chrome Extension Manifest V3 dan Web Command Center.'
};

const PERMISSION_ROWS = [
  {
    perm: 'activeTab & tabs',
    purpose:
      'Membaca URL tab marketplace aktif (Shopee, Tokopedia, Lazada, Blibli) serta membuka dan menutup tab pembanding atau panen ulasan sementara secara sopan saat diminta pengguna.'
  },
  {
    perm: 'sidePanel',
    purpose:
      'Menampilkan antarmuka Shopping Intelligence Companion secara persisten di Chrome Side Panel.'
  },
  {
    perm: 'storage',
    purpose:
      'Menyimpan tembolok analisis, folder riset lokal, riwayat kata kunci, serta kunci API pribadi pengguna di perangkat (chrome.storage.local).'
  },
  {
    perm: 'scripting',
    purpose:
      'Menjalankan skrip ekstraksi pembacaan pasif pada halaman produk, pencarian, atau toko marketplace yang didukung saat pengguna memicu analisis.'
  },
  {
    perm: 'alarms',
    purpose:
      'Menjalankan antrean ulang sinkronisasi cloud otomatis saat koneksi pulih jika pengguna memilih masuk dengan akun Google.'
  }
];

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#F4F4F2] text-[#1A1918]">
      <header className="border-b border-[#E6E6E0] bg-white">
        <div className="max-w-[900px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <img
              src="/logo.jpeg"
              alt="Logo Shopping Intelligence"
              width={30}
              height={30}
              className="w-7 h-7 rounded-full object-cover border border-[#E6E6E0]"
            />
            <span className="font-bold text-sm text-[#1A1918]">Shopping Intelligence</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link href="/" className="inline-flex items-center gap-1 text-[#52524C] hover:text-[#1A1918]">
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Beranda</span>
            </Link>
            <Link href="/dashboard" className="btn-primary text-xs min-h-[36px] px-4">
              Buka Dashboard
            </Link>
          </div>
        </div>
      </header>

      <article className="max-w-[900px] mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="bg-white border border-[#E6E6E0] rounded-[18px] p-6 sm:p-8 space-y-6">
          <div className="space-y-2 pb-5 border-b border-[#E6E6E0]">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Kepatuhan Chrome Web Store &amp; Perlindungan Data</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#1A1918]">
              Kebijakan Privasi Shopping Intelligence
            </h1>
            <p className="text-xs text-[#52524C]">
              Terakhir diperbarui: 13 Desember 2026 · Berlaku untuk Chrome Extension MV3 &amp; Web Command Center
            </p>
          </div>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold text-[#1A1918]">1. Data Publik Marketplace yang Diproses</h2>
            <p className="text-sm text-[#52524C] leading-relaxed">
              Shopping Intelligence hanya membaca informasi produk publik (judul, harga, rating, estimasi terjual, ulasan teks publik, keterangan garansi, dan URL katalog) pada halaman Shopee, Tokopedia, Lazada, Blibli, atau TikTok Shop ketika Anda secara eksplisit membuka Side Panel atau menekan tombol analisis. Ekstensi tidak pernah membaca kata sandi, cookie sesi marketplace, riwayat transaksi belanja pribadi, atau informasi kartu pembayaran marketplace.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold text-[#1A1918]">2. Mode Tamu Lokal (chrome.storage.local)</h2>
            <p className="text-sm text-[#52524C] leading-relaxed">
              Anda dapat menggunakan Shopping Intelligence sepenuhnya tanpa membuat akun. Dalam Mode Tamu, seluruh hasil riset pasar, folder produk, snapshot toko, ulasan tersimpan, dan kunci API pribadi hanya disimpan secara lokal pada peramban Anda melalui <code className="px-1.5 py-0.5 rounded bg-[#F4F4F2] text-xs">chrome.storage.local</code> dan <code className="px-1.5 py-0.5 rounded bg-[#F4F4F2] text-xs">localStorage</code>.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold text-[#1A1918]">3. Sinkronisasi Cloud Opsional &amp; Keamanan Supabase RLS</h2>
            <p className="text-sm text-[#52524C] leading-relaxed">
              Apabila Anda memilih masuk menggunakan Google OAuth, alamat email dan profil dasar digunakan semata-mata untuk mengisolasi data riset Anda pada database Supabase yang dilindungi kebijakan Row Level Security (RLS) ketat (<code className="px-1.5 py-0.5 rounded bg-[#F4F4F2] text-xs">auth.uid() = user_id</code>). Hanya akun Anda sendiri yang dapat membaca, mengubah, atau menghapus data riset dan arsip ulasan Anda.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold text-[#1A1918]">4. Tidak Ada Penjualan Data ke Pihak Ketiga</h2>
            <p className="text-sm text-[#52524C] leading-relaxed">
              Kami tidak pernah menjual, menyewakan, atau membagikan data pengguna maupun riwayat penjelajahan kepada pengiklan, broker data, atau pihak ketiga mana pun. Pemrosesan AI (Groq, Google Gemini, Exa) hanya menerima teks produk dan ulasan publik yang Anda pilih untuk dianalisis. Transaksi langganan Pro (Sandbox) diproses langsung melalui Midtrans Snap tanpa menyimpan nomor kartu di server kami.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-[#1A1918]">5. Transparansi Izin Chrome Extension (Manifest V3)</h2>
            <div className="overflow-x-auto border border-[#E6E6E0] rounded-[12px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F9F9F7] border-b border-[#E6E6E0] text-[#52524C]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Izin</th>
                    <th className="py-2.5 px-4 font-semibold">Tujuan Teknis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6E0]">
                  {PERMISSION_ROWS.map((row) => (
                    <tr key={row.perm}>
                      <td className="py-2.5 px-4 font-semibold text-[#1A1918] whitespace-nowrap">{row.perm}</td>
                      <td className="py-2.5 px-4 text-[#52524C] leading-relaxed">{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold text-[#1A1918]">6. Hak Penghapusan Data &amp; Kontak</h2>
            <p className="text-sm text-[#52524C] leading-relaxed">
              Anda dapat menghapus sesi riset, folder produk, snapshot toko, atau keluar dari akun kapan saja melalui antarmuka Web Dashboard maupun menghapus data lokal secara permanen dengan mencopot pemasangan ekstensi dari <code className="px-1.5 py-0.5 rounded bg-[#F4F4F2] text-xs">chrome://extensions</code>. Pertanyaan privasi dapat disampaikan melalui repositori resmi Shopping Intelligence.
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
