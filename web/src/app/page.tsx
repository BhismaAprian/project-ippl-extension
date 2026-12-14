'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Chrome,
  ShieldCheck
} from 'lucide-react';
import { EditorialReveal } from '@/components/EditorialMotion';
import { HeroInteractiveSandbox } from '@/components/HeroInteractiveSandbox';
import { CHROME_WEB_STORE_URL } from '@/lib/extension-bridge';

const MARKETPLACES = [
  { name: 'Shopee', color: '#EE4D2D' },
  { name: 'Tokopedia', color: '#00AA5B' },
  { name: 'Lazada', color: '#0F146D' },
  { name: 'Blibli', color: '#0086CA' }
];

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Buka Shopee, Tokopedia, Lazada, atau Blibli',
    shortDesc: 'Jelajahi halaman pencarian kata kunci, detail produk, atau profil toko seperti biasa.',
    previewEyebrow: 'Deteksi Halaman Otomatis',
    previewTitle: 'Overlay Ringan di Dalam Halaman Marketplace',
    previewCaption:
      'Ekstensi otomatis mengenali apakah Anda membuka halaman Pencarian (SRP), Produk (PDP), atau Toko, lalu menampilkan tombol aksi tanpa merusak tampilan asli.',
    previewMetrics: [
      { label: 'Mode Aktif', value: 'SRP · PDP · Toko' },
      { label: 'Kepatuhan Keamanan', value: 'Pasif & Non-Evasion' },
      { label: 'Akses Password', value: '0% (Zero PII)' }
    ]
  },
  {
    num: '02',
    title: 'Panen 200+ Produk & Ulasan Bintang 1-5 dalam 1 Klik',
    shortDesc: 'Kumpulkan data harga, estimasi omzet, stok habis, dan keluhan pembeli secara sopan.',
    previewEyebrow: 'Ekstraksi Terstruktur',
    previewTitle: 'Panen Katalog & Ulasan Pembeli Tanpa Salin Manual',
    previewCaption:
      'Satu klik mengumpulkan hingga 200+ produk organik (bebas iklan), mendeteksi SKU habis stok, dan merekam ulasan bintang 1 sampai 5 beserta nama produknya.',
    previewMetrics: [
      { label: 'Kapasitas Panen', value: 'Hingga 200+ SKU' },
      { label: 'Filter Ulasan', value: 'Bintang 1-2 & 4-5' },
      { label: 'Jeda Sopan', value: 'Berhenti Saat CAPTCHA' }
    ]
  },
  {
    num: '03',
    title: 'Bedah Profit, Judul SEO & Strategi di Web Dashboard',
    shortDesc: 'Validasi margin HPP, susun judul 95-255 karakter, dan bandingkan 2 toko secara adil.',
    previewEyebrow: 'Keputusan Berbasis Bukti',
    previewTitle: 'Command Center Penjual & Pembeli',
    previewCaption:
      'Seluruh hasil panen langsung tersinkronisasi ke Web Dashboard untuk menghitung Break-Even ROAS, Peringatan Harga AI, Duel 2 Toko (VS), dan Audit Keluhan.',
    previewMetrics: [
      { label: 'Kalkulator HPP', value: 'Margin & Break-Even ROAS' },
      { label: 'Builder Judul', value: '95 - 255 Karakter SEO' },
      { label: 'Penyimpanan', value: 'Lokal atau Cloud RLS' }
    ]
  }
];

const SELLER_CAPABILITIES = [
  {
    tag: 'Riset Pasar',
    title: 'Riset Pasar 200+ SKU & Skor Peluang Awam',
    desc: 'Pantau besar pasar 30 hari, tingkat monopoli Top-3, peluang toko baru, dan pita harga paling banyak terjual dalam 1 layar.'
  },
  {
    tag: 'Riset Toko',
    title: 'Riset Toko Kompetitor + Out-of-Stock Sniper',
    desc: 'Bedah omzet bulanan toko pesaing, ketergantungan Pareto 80/20, ulasan toko bintang 1-5, dan incar produk laris yang sedang habis stok.'
  },
  {
    tag: 'Head-to-Head',
    title: 'Duel Bandingkan 2 Toko (VS)',
    desc: 'Bandingkan 2 toko atau 2 kata kunci secara adil lewat 7 metrik inti termasuk rata-rata omzet per produk.'
  },
  {
    tag: 'Optimasi Listing',
    title: 'Pengaturan Generate Judul SEO (95-255 Karakter) & Harga P25-Median',
    desc: 'Ekstrak kata kunci frekuensi tinggi kompetitor, pilih kata utama di posisi terdepan, dan cek rekomendasi harga kompetitif.'
  },
  {
    tag: 'Unit Ekonomi',
    title: 'Kalkulator HPP, Margin & Break-Even ROAS',
    desc: 'Hitung profit bersih setelah biaya admin marketplace dan dapatkan peringatan otomatis jika harga jual overpriced.'
  }
];

const BUYER_CAPABILITIES = [
  {
    title: 'Audit Kelayakan Produk (LAYAK BELI / PERLU CEK / TUNDA)',
    desc: 'Penilaian objektif dari kewajaran harga (40%), kualitas ulasan (40%), dan kejelasan garansi (20%).'
  },
  {
    title: 'Deteksi Varian Aksesoris Jebakan',
    desc: 'Pisahkan produk utama dari iklan aksesoris murah agar perbandingan harga tidak menyesatkan.'
  },
  {
    title: 'Review Audit Studio (Keluhan Bintang 1-2)',
    desc: 'Sorot keluhan berulang per varian dan aspek kualitas, pengiriman, serta kemasan sebelum membeli.'
  },
  {
    title: 'Pembanding Harga 4 Marketplace',
    desc: 'Bandingkan penawaran serupa lintas Shopee, Tokopedia, Lazada, dan Blibli lengkap dengan selisih Rupiah.'
  },
  {
    title: 'Keranjang Asistif Tanpa Auto-Checkout',
    desc: 'Susun daftar belanja rapi tanpa bot transaksi otomatis; keputusan checkout 100% di tangan Anda.'
  }
];

const FREE_PLAN_ITEMS = [
  'Mode Tamu lokal tanpa wajib membuat akun',
  'Riset Pasar hingga 40 produk per sesi',
  'Maksimal 2 folder Riset Produk',
  'Audit Kelayakan Beli & perbandingan 4 marketplace dasar',
  'Kalkulator HPP, margin profit & Break-Even ROAS'
];

const PRO_PLAN_ITEMS = [
  'Panen Riset Pasar mendalam hingga 200+ SKU per sesi',
  'Folder Riset Produk tanpa batas',
  'Generator Judul SEO (95-255 char) & 5 USP AI penuh',
  'Duel Bandingkan 2 Toko (VS) & arsip ulasan toko lengkap',
  'Sinkronisasi Supabase Cloud penuh lintas perangkat'
];

const FAQ_ITEMS = [
  {
    q: 'Apakah Shopping Intelligence bisa langsung dipakai tanpa login?',
    a: 'Bisa. Anda dapat langsung membuka Dashboard dalam Mode Tamu tanpa akun. Seluruh data riset disimpan secara lokal di peramban (localStorage dan chrome.storage.local). Login Google bersifat opsional bila Anda ingin sinkronisasi cloud antar perangkat.'
  },
  {
    q: 'Apakah privasi data dan akun marketplace saya aman?',
    a: 'Aman. Ekstensi hanya membaca informasi publik pada halaman produk, pencarian, atau toko yang Anda buka secara eksplisit. Ekstensi tidak membaca cookie sesi marketplace, kata sandi, atau data pembayaran, dan tidak pernah menjual data ke pihak ketiga. Seluruh rincian tersedia di halaman Kebijakan Privasi.'
  },
  {
    q: 'Bagaimana ekstensi menjaga batas aman rate-limit marketplace?',
    a: 'Setiap pemindaian halaman dan ulasan menggunakan jeda sopan (800 sampai 1500 ms), berjalan di bawah batas waktu keras, tidak pernah melakukan bypass CAPTCHA (kepatuhan ADR-08), dan berhenti otomatis jika platform menampilkan tantangan keamanan.'
  }
];

export default function LandingPage() {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const activeStep = WORKFLOW_STEPS[activeStepIdx] || WORKFLOW_STEPS[0];

  return (
    <div className="min-h-screen bg-[#F4F4F2] text-[#1A1918]">
      {/* Sticky Editorial Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#E6E6E0] bg-[#F4F4F2]/95 backdrop-blur">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2.5 shrink-0">
            <img
              src="/logo.jpeg"
              alt="Logo Shopping Intelligence"
              width={32}
              height={32}
              className="w-8 h-8 rounded-full object-cover border border-[#E6E6E0]"
            />
            <span className="font-bold text-sm sm:text-base tracking-tight text-[#1A1918]">
              Shopping Intelligence
            </span>
          </Link>

          <nav aria-label="Navigasi publik" className="hidden md:flex items-center gap-6 text-xs font-semibold text-[#52524C]">
            <a href="#simulasi" className="hover:text-[#1A1918] transition-colors">Simulasi</a>
            <a href="#cara-kerja" className="hover:text-[#1A1918] transition-colors">Cara Kerja</a>
            <a href="#fitur" className="hover:text-[#1A1918] transition-colors">Fitur Penjual &amp; Pembeli</a>
            <a href="#paket" className="hover:text-[#1A1918] transition-colors">Paket</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link href="/dashboard" className="btn-secondary text-xs min-h-[38px] px-4">
              Buka Dashboard
            </Link>
            <a
              href={CHROME_WEB_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary text-xs min-h-[38px] px-4 hidden sm:inline-flex"
            >
              <Chrome className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pasang Ekstensi Chrome</span>
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section (Asymmetric 7:5 + Interactive Live Sandbox) */}
      <section id="simulasi" className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left 7 Columns */}
          <EditorialReveal delayMs={0} className="lg:col-span-7 space-y-6 lg:pt-3">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#E6E6E0] text-xs font-semibold text-[#1A1918]">
              <span className="w-2 h-2 rounded-full bg-[#D44318]" aria-hidden="true" />
              <span>Chrome Extension MV3 + Web Command Center</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[48px] font-bold tracking-[-0.03em] leading-[1.09] text-[#1A1918]">
              Pahami Pasar Sebelum Jualan. Cek Kelayakan Sebelum Checkout.
            </h1>

            <p className="text-sm sm:text-base text-[#52524C] leading-relaxed max-w-xl">
              Satu ruang kerja editorial untuk memanen data pasar, membedah toko pesaing, membaca keluhan bintang 1 sampai 5, dan membandingkan harga secara akurat lintas{' '}
              <strong className="font-semibold text-[#1A1918]">Shopee, Tokopedia, Lazada, dan Blibli</strong>.
            </p>

            {/* Official 4-Marketplace Brand Strip */}
            <div className="flex flex-wrap items-center gap-2">
              {MARKETPLACES.map((m) => (
                <span
                  key={m.name}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] bg-white border border-[#E6E6E0] text-xs font-semibold text-[#1A1918]"
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} aria-hidden="true" />
                  <span>{m.name}</span>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={CHROME_WEB_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary text-sm min-h-[46px] px-6"
              >
                <Chrome className="w-4 h-4" aria-hidden="true" />
                <span>Pasang Ekstensi Gratis</span>
              </a>
              <Link href="/dashboard" className="btn-secondary text-sm min-h-[46px] px-5">
                <span>Coba Dashboard Sekarang</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            {/* 3 Tabular Proof Numbers */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#E6E6E0] max-w-lg">
              <div>
                <div className="text-xl sm:text-2xl display-num text-[#1A1918]">4 Marketplace</div>
                <div className="text-[11px] text-[#52524C] mt-0.5">Shopee, Tokped, Lazada, Blibli</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl display-num text-[#1A1918]">200+ Produk</div>
                <div className="text-[11px] text-[#52524C] mt-0.5">Kapasitas panen per sesi</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl display-num text-[#1A1918]">0 Auto-Checkout</div>
                <div className="text-[11px] text-[#52524C] mt-0.5">100% kendali pengguna</div>
              </div>
            </div>
          </EditorialReveal>

          {/* Right 5 Columns: Interactive Live Sandbox */}
          <EditorialReveal delayMs={120} className="lg:col-span-5">
            <HeroInteractiveSandbox />
          </EditorialReveal>
        </div>
      </section>

      {/* Strip Cara Kerja 3 Langkah Interaktif (Asymmetric 4:8) */}
      <section id="cara-kerja" className="border-t border-[#E6E6E0] bg-white py-14 lg:py-20">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <EditorialReveal className="max-w-2xl space-y-2">
            <div className="text-xs font-bold uppercase tracking-[0.08em] text-[#D44318]">
              Cara Kerja 3 Langkah
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1A1918] tracking-[-0.025em]">
              Alur Kerja Nyata dari Tab Marketplace ke Keputusan Terukur
            </h2>
          </EditorialReveal>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 4 Cols: Interactive Step Buttons */}
            <div className="lg:col-span-4 space-y-2.5" role="tablist" aria-label="Langkah cara kerja">
              {WORKFLOW_STEPS.map((step, idx) => {
                const active = idx === activeStepIdx;
                return (
                  <button
                    key={step.num}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveStepIdx(idx)}
                    className={`w-full text-left p-4 rounded-[16px] border transition-all ${
                      active
                        ? 'bg-[#F9F9F7] border-[#1A1918] border-l-[3px] border-l-[#D44318]'
                        : 'bg-white border-[#E6E6E0] hover:border-[#1A1918]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold tabular-nums shrink-0 ${
                          active ? 'bg-[#1A1918] text-white' : 'bg-[#F4F4F2] text-[#52524C]'
                        }`}
                      >
                        {step.num}
                      </span>
                      <div className="space-y-1 min-w-0">
                        <div className="text-sm font-bold text-[#1A1918] leading-snug">{step.title}</div>
                        <p className="text-xs text-[#52524C] leading-relaxed">{step.shortDesc}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right 8 Cols: Active Step Live Workflow Preview */}
            <EditorialReveal delayMs={80} className="lg:col-span-8">
              <div className="h-full bg-[#F9F9F7] border border-[#E6E6E0] rounded-[18px] p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#D44318]">
                      Langkah {activeStep.num} · {activeStep.previewEyebrow}
                    </span>
                    <span className="text-[11px] font-semibold text-[#52524C] tabular-nums">
                      {activeStepIdx + 1} / {WORKFLOW_STEPS.length}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-[#1A1918] tracking-[-0.02em]">
                    {activeStep.previewTitle}
                  </h3>
                  <p className="text-sm text-[#52524C] leading-relaxed max-w-2xl">
                    {activeStep.previewCaption}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {activeStep.previewMetrics.map((metric) => (
                    <div
                      key={metric.label}
                      className="bg-white border border-[#E6E6E0] rounded-[12px] p-4 space-y-1"
                    >
                      <div className="text-[11px] font-medium text-[#52524C]">{metric.label}</div>
                      <div className="text-sm font-bold text-[#1A1918] tabular-nums">{metric.value}</div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#E6E6E0] text-xs">
                  <span className="text-[#52524C]">
                    Semua fitur berjalan lokal di Mode Tamu tanpa kartu kredit.
                  </span>
                  <Link
                    href="/dashboard"
                    className="font-semibold text-[#1A1918] hover:text-[#D44318] inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Coba di Dashboard</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </EditorialReveal>
          </div>
        </div>
      </section>

      {/* Bento Grid Kapabilitas Nyata (Asymmetric 7:5 - Penjual vs Pembeli) */}
      <section id="fitur" className="py-14 lg:py-20">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <EditorialReveal className="max-w-2xl space-y-2">
            <div className="text-xs font-bold uppercase tracking-[0.08em] text-[#D44318]">
              Fitur Penjual &amp; Pembeli
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1A1918] tracking-[-0.025em]">
              Kapabilitas Nyata v1.12.0 Tanpa Fitur Kosong
            </h2>
          </EditorialReveal>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Blok Penjual (7 Cols) */}
            <EditorialReveal delayMs={0} className="lg:col-span-7 bg-white border border-[#E6E6E0] border-l-[3px] border-l-[#D44318] rounded-[18px] p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E6E6E0]">
                <div>
                  <h3 className="text-lg font-bold text-[#1A1918]">Untuk Penjual &amp; Riset Pasar</h3>
                  <p className="text-xs text-[#52524C] mt-0.5">
                    Validasi niche, bedah katalog pesaing, dan jaga profitabilitas iklan
                  </p>
                </div>
                <Link href="/riset-pasar" className="btn-secondary text-xs min-h-[36px] px-3.5">
                  Buka Riset Pasar
                </Link>
              </div>

              <div className="divide-y divide-[#E6E6E0]">
                {SELLER_CAPABILITIES.map((cap) => (
                  <div key={cap.title} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] bg-[#F9F9F7] border border-[#E6E6E0] text-[10px] font-bold uppercase tracking-wide text-[#52524C] shrink-0 sm:w-28 justify-center">
                      {cap.tag}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1A1918]">{cap.title}</div>
                      <p className="text-xs text-[#52524C] mt-0.5 leading-relaxed">{cap.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </EditorialReveal>

            {/* Blok Pembeli (5 Cols) */}
            <EditorialReveal delayMs={120} className="lg:col-span-5 bg-white border border-[#E6E6E0] rounded-[18px] p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E6E6E0]">
                <div>
                  <h3 className="text-lg font-bold text-[#1A1918]">Untuk Pembeli Cerdas</h3>
                  <p className="text-xs text-[#52524C] mt-0.5">
                    Cek kelayakan harga, ulasan negatif, dan garansi asli
                  </p>
                </div>
                <Link href="/assistant" className="btn-secondary text-xs min-h-[36px] px-3.5">
                  Cek Pembeli
                </Link>
              </div>

              <div className="space-y-3.5">
                {BUYER_CAPABILITIES.map((cap, idx) => (
                  <div key={cap.title} className="p-3.5 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-[#D44318] tabular-nums">0{idx + 1}</span>
                      <div className="text-xs font-bold text-[#1A1918]">{cap.title}</div>
                    </div>
                    <p className="text-xs text-[#52524C] leading-relaxed">{cap.desc}</p>
                  </div>
                ))}
              </div>
            </EditorialReveal>
          </div>
        </div>
      </section>

      {/* Section Paket Penggunaan (#paket & #harga) + FAQ */}
      <section id="paket" className="border-t border-[#E6E6E0] bg-white py-14 lg:py-20">
        <div id="harga" className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="space-y-8">
            <EditorialReveal className="max-w-2xl space-y-2">
              <div className="text-xs font-bold uppercase tracking-[0.08em] text-[#D44318]">
                Paket Penggunaan
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1A1918] tracking-[-0.025em]">
                Mulai Gratis di Mode Tamu, Siap Skala Saat Dibutuhkan
              </h2>
            </EditorialReveal>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
              <EditorialReveal delayMs={0} className="bg-[#F9F9F7] border border-[#E6E6E0] rounded-[18px] p-6 flex flex-col justify-between gap-6 editorial-card-lift">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-[#1A1918]">Paket Gratis</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[11px] font-semibold text-[#52524C]">
                      Mode Tamu &amp; Riset Dasar
                    </span>
                  </div>
                  <div className="text-3xl display-num text-[#1A1918]">
                    Rp 0 <span className="text-xs text-[#52524C] font-medium">/ selamanya</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-[#52524C]">
                    {FREE_PLAN_ITEMS.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#1A1918] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href="/dashboard" className="btn-primary w-full text-xs min-h-[42px]">
                  Coba Dashboard Gratis
                </Link>
              </EditorialReveal>

              <EditorialReveal delayMs={100} className="bg-white border border-[#E6E6E0] border-l-[3px] border-l-[#D44318] rounded-[18px] p-6 flex flex-col justify-between gap-6 editorial-card-lift">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-[#1A1918]">Paket Pro</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FFF8F5] border border-[#D44318]/30 text-[11px] font-bold text-[#D44318]">
                      Segera Hadir / Sandbox
                    </span>
                  </div>
                  <div className="text-3xl display-num text-[#1A1918]">
                    Rp 49.000 <span className="text-xs text-[#52524C] font-medium">/ bulan (pratinjau)</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-[#1A1918]">
                    {PRO_PLAN_ITEMS.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#D44318] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href="/pricing" className="btn-secondary w-full text-xs min-h-[42px]">
                  Lihat Paket Pro &amp; Uji Sandbox
                </Link>
              </EditorialReveal>
            </div>
          </div>

          {/* FAQ Accordion */}
          <div id="faq" className="pt-6 border-t border-[#E6E6E0] max-w-3xl space-y-4">
            <h2 className="text-xl font-bold text-[#1A1918]">Pertanyaan yang Sering Diajukan</h2>
            <div className="space-y-2.5">
              {FAQ_ITEMS.map((faq, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div key={faq.q} className="bg-[#F9F9F7] border border-[#E6E6E0] rounded-[14px] overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-semibold text-[#1A1918]"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#52524C] shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 pt-2 border-t border-[#E6E6E0] text-xs sm:text-sm text-[#52524C] leading-relaxed">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Clean Single-Strip Public Footer */}
      <footer className="border-t border-[#E6E6E0] bg-[#F4F4F2]">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 py-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#52524C]">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.jpeg"
              alt="Logo Shopping Intelligence"
              width={24}
              height={24}
              className="w-6 h-6 rounded-full object-cover border border-[#E6E6E0]"
            />
            <span className="font-semibold text-[#1A1918]">Shopping Intelligence</span>
            <span>· v1.13.0</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-medium">
            <a
              href={CHROME_WEB_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#1A1918] transition-colors"
            >
              <Chrome className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
              <span>Chrome Web Store</span>
            </a>
            <Link href="/pricing" className="hover:text-[#1A1918] transition-colors">
              Paket &amp; Harga
            </Link>
            <Link href="/privacy" className="inline-flex items-center gap-1 hover:text-[#1A1918] transition-colors">
              <ShieldCheck className="w-3.5 h-3.5 text-[#166534]" aria-hidden="true" />
              <span>Kebijakan Privasi</span>
            </Link>
            <Link href="/dashboard" className="hover:text-[#1A1918] transition-colors">
              Dashboard
            </Link>
            <Link href="/login?next=%2Fdashboard" className="hover:text-[#1A1918] transition-colors">
              Masuk Google
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
