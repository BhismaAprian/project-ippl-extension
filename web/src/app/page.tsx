import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="space-y-8">
      {/* Focal Band: Asymmetric Editorial Workbench */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 surface-focal p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl font-heading font-black tracking-tight text-black leading-[1.12]">
              Rencanakan Belanja Lintas Marketplace Tanpa Tebakan Harga.
            </h1>
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-xl">
              Susun paket multi-item dalam batas anggaran Anda, cocokkan spesifikasi perangkat yang sudah dimiliki, dan pantau pergerakan harga faktual yang tersinkron langsung dengan Chrome Extension Side Panel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link href="/assistant" className="btn-primary text-sm sm:text-base px-5">
              Mulai Rakit Paket
            </Link>
            <Link href="/watchlist" className="btn-secondary text-sm sm:text-base px-5">
              Buka Smart Watchlist
            </Link>
          </div>
        </div>

        {/* Right Rail: Direct Task Routing List (No clone icon boxes) */}
        <aside className="lg:col-span-5 surface-recessed p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-heading font-extrabold text-black">
              Pilih Alur Kerja Langsung
            </h2>
            <p className="text-xs text-slate-700">
              Setiap alat terhubung dengan akun dan Chrome Extension Anda.
            </p>
          </div>

          <div className="space-y-2.5">
            <Link
              href="/assistant"
              className="block p-3.5 rounded-lg border-2 border-black bg-white hover:bg-brutal-yellow/25 transition-colors"
            >
              <div className="font-heading font-bold text-sm text-black">1. AI Conversational Bundler</div>
              <div className="text-xs text-slate-600 mt-0.5">
                Klarifikasi singkat, saring aksesoris nyasar, lalu kirim daftar periksa ke Extension.
              </div>
            </Link>

            <Link
              href="/try-on"
              className="block p-3.5 rounded-lg border-2 border-black bg-white hover:bg-brutal-yellow/25 transition-colors"
            >
              <div className="font-heading font-bold text-sm text-black">2. Adaptive Try-On &amp; Kompatibilitas</div>
              <div className="text-xs text-slate-600 mt-0.5">
                Uji kecocokan skincare, skala dimensi ruangan, atau kecocokan DDR4/DDR5 My Gear.
              </div>
            </Link>

            <Link
              href="/watchlist"
              className="block p-3.5 rounded-lg border-2 border-black bg-white hover:bg-brutal-yellow/25 transition-colors"
            >
              <div className="font-heading font-bold text-sm text-black">3. Smart Watchlist &amp; Target Harga</div>
              <div className="text-xs text-slate-600 mt-0.5">
                Catat riwayat harga terobservasi dari Extension dan terima peringatan saat target tercapai.
              </div>
            </Link>
          </div>
        </aside>
      </section>

      {/* Secondary Band: Concrete Workflow Strip (Varied rhythm from Hero) */}
      <section className="surface-flat p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-5 space-y-2">
          <h2 className="text-xl font-heading font-extrabold text-black">
            Simpan Spesifikasi Perangkat di My Gear
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            Catat laptop, tipe RAM, atau ukuran kasur Anda sekali saja. Saat menguji produk baru di Adaptive Try-On, sistem langsung memeriksa kecocokan atribut secara deterministik.
          </p>
        </div>

        <div className="md:col-span-4 surface-recessed p-4 space-y-1.5 text-xs text-slate-800">
          <div className="font-heading font-bold text-black">Contoh Pengecekan Deterministik</div>
          <div>Perangkat tersimpan: <code className="font-mono font-bold">DDR4 SODIMM</code></div>
          <div>Produk diuji: <code className="font-mono font-bold">RAM 16GB DDR5</code></div>
          <div className="font-heading font-bold text-red-700 pt-1">Hasil: INCOMPATIBLE terdeteksi sebelum checkout</div>
        </div>

        <div className="md:col-span-3 flex md:justify-end">
          <Link href="/gear" className="btn-accent w-full md:w-auto">
            Kelola My Gear
          </Link>
        </div>
      </section>
    </div>
  );
}
