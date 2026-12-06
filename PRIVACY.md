# Kebijakan Privasi — Shopping Intelligence

**Terakhir diperbarui:** 7 Desember 2026  
**Target Aplikasi:** Ekstensi Google Chrome Manifest V3 **Shopping Intelligence**

Kebijakan Privasi ini menjelaskan bagaimana ekstensi peramban **Shopping Intelligence** menangani data saat Anda menggunakan antarmuka Chrome Side Panel untuk menganalisis produk dan membandingkan penawaran pada marketplace Indonesia (Shopee, Tokopedia, Lazada, dan Blibli).

---

## 1. Prinsip Privasi Utama (Zero PII Collection)

Shopping Intelligence dirancang dengan arsitektur pemrosesan sisi klien (*client-side*) tanpa pengumpulan data pribadi ke server pengembang:

- **Tidak Mengumpulkan Informasi Identitas Pribadi (PII):** Ekstensi tidak mengumpulkan, menyimpan, atau mengirimkan nama, alamat email, nomor telepon, alamat pengiriman, maupun identitas pribadi pengguna ke server pengembang.
- **Tidak Mengakses Kredensial atau Cookie Sesi:** Ekstensi tidak pernah membaca `document.cookie`, `chrome.cookies`, `localStorage`/`sessionStorage` milik halaman marketplace, kata sandi, token akun marketplace, maupun informasi pembayaran/dompet digital.
- **Tidak Melacak Riwayat Penjelajahan Latar Belakang:** Ekstensi tidak menjalankan pelacakan penjelajahan otomatis, tidak menyisipkan pelacak iklan (*analytics tracker*), dan tidak melakukan *mass crawling* otomatis di latar belakang.

---

## 2. Alur Data Berdasarkan Interaksi Eksplisit Pengguna

Sesuai kebijakan akses eksplisit:

1. **Inspeksi DOM Pasif (Non-Destructive):** Ekstensi hanya membaca atribut produk publik (judul, harga nominal, rating, ulasan teks publik, deskripsi garansi, nama toko, dan URL halaman produk) pada tab aktif Shopee, Tokopedia, Lazada, atau Blibli ketika pengguna secara eksplisit membuka Side Panel atau menekan tombol analisis/pengumpulan kandidat.
2. **Tanpa Otomasi Transaksi:** Ekstensi tidak memiliki otoritas untuk melakukan checkout otomatis, mengisi formulir pembayaran, atau memodifikasi keranjang belanja pengguna.
3. **Kepatuhan Anti-Bot (Non-Evasion):** Ekstensi tidak melakukan bypass CAPTCHA atau tantangan keamanan platform. Apabila tantangan keamanan terdeteksi, proses ekstraksi dihentikan seketika.

---

## 3. Penyimpanan Lokal pada Perangkat Pengguna

Data operasional disimpan secara lokal pada peramban Anda melalui API penyimpanan terisolasi milik Chrome (`chrome.storage.local` dan `chrome.storage.session`):

- **Tembolok Analisis Produk (Cache):** Disimpan secara lokal berdasarkan URL produk dengan masa retensi 24 jam agar pemuatan ulang lebih cepat dan tetap dapat diakses saat luring.
- **Kunci API Pribadi Pengguna:** Kunci API milik pengguna sendiri untuk layanan pihak ketiga (**Groq**, **Google Gemini**, **Exa**, dan **Magpie**) yang dimasukkan melalui menu *Settings* di Side Panel disimpan secara lokal di `chrome.storage.local` dan tidak pernah dikirimkan ke server pengembang.
- **Riwayat Kata Kunci & Daftar Pantauan Lokal:** Riwayat kata kunci pengumpulan kandidat halaman pencarian (*SRP Collector*) dan status sesi tab sementara disimpan secara lokal dan dapat dihapus pengguna kapan saja dari antarmuka ekstensi atau dengan menghapus data ekstensi di pengaturan peramban Chrome.

---

## 4. Transmisi Data ke Penyedia API Pihak Ketiga (HTTPS)

Ketika pengguna secara eksplisit memicu analisis produk, ringkasan ulasan, audit garansi, atau pencarian alternatif lintas marketplace, ekstensi mengirimkan data produk publik (seperti judul produk, cuplikan ulasan publik, spesifikasi, dan kueri pencarian) secara langsung dari peramban pengguna melalui koneksi terenkripsi **HTTPS** ke layanan API pihak ketiga yang dikonfigurasi oleh pengguna:

- **Groq API (`https://api.groq.com`):** Pemahaman atribut produk dan peringkasan tema ulasan publik.
- **Google Gemini API (`https://generativelanguage.googleapis.com`):** Penalaran perbandingan spesifikasi kandidat dan penyusunan rekomendasi.
- **Exa API (`https://api.exa.ai`):** Pencarian kandidat produk publik lintas marketplace dan verifikasi informasi garansi resmi.
- **Magpie API (`https://api.magpieiq.com`):** Pencarian katalog publik dan pembaruan metadata harga produk.

Penggunaan masing-masing layanan API pihak ketiga tersebut tunduk pada kebijakan privasi penyedia layanan terkait. Jika kunci API tidak diisi atau layanan tidak tersedia, ekstensi beroperasi dalam mode lokal deterministik tanpa mengirim permintaan ke layanan AI/pencarian cloud tersebut.

---

## 5. Penjelasan Izin Ekstensi (Chrome Manifest V3)

| Izin | Tujuan Teknis |
| :--- | :--- |
| `activeTab`, `tabs` | Membaca URL tab aktif marketplace yang didukung serta membuka dan menutup tab pencarian sementara secara deterministik saat pengguna memicu pencarian native. |
| `sidePanel` | Menampilkan antarmuka utama analisis secara persisten di Chrome Side Panel. |
| `storage` | Menyimpan tembolok analisis (24 jam), riwayat kata kunci lokal, dan kunci API pribadi di perangkat pengguna. |
| `scripting` | Menyuntikkan skrip ekstraksi pembacaan pasif pada halaman marketplace yang didukung apabila tab dibuka sebelum ekstensi terpasang. |
| `alarms` | Menjaga ketahanan sinkronisasi terjadwal opsional serta pemeriksaan periodik Watchlist target harga lokal pada perangkat pengguna. |
| `notifications` | Menampilkan notifikasi desktop lokal peramban Chrome ketika harga produk pada Watchlist lokal pengguna turun mencapai atau di bawah target harga yang ditentukan pengguna. |
| `host_permissions` (`https://`) | Membatasi akses baca hanya pada domain marketplace yang didukung (`shopee.co.id`, `tokopedia.com`, `lazada.co.id`, `blibli.com`) serta endpoint HTTPS penyedia API yang dikonfigurasi. |

---

## 6. Hak Pengguna & Penghapusan Data

Karena seluruh data tersimpan secara lokal di peramban pengguna, Anda memiliki kendali penuh untuk:

1. Menghapus kunci API pribadi kapan saja melalui menu **Pengaturan Kunci API** di Side Panel.
2. Menghapus riwayat kata kunci melalui tombol hapus pada antarmuka Side Panel.
3. Menghapus seluruh data lokal secara permanen dengan mencopot pemasangan (*uninstall*) ekstensi Shopping Intelligence dari `chrome://extensions`.

---

## 7. Perubahan Kebijakan Privasi & Kontak

Kebijakan Privasi ini dapat diperbarui sewaktu-waktu apabila terdapat perubahan fungsionalitas atau izin ekstensi. Versi terbaru akan selalu tersedia pada berkas `PRIVACY.md` di repositori resmi proyek ini.

Untuk pertanyaan terkait privasi atau pelaporan masalah teknis, silakan buka *Issue* pada repositori GitHub resmi **Shopping Intelligence**.
