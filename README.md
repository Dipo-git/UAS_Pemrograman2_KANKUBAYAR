# KanKuBayar — Aplikasi Web Pembayaran Tagihan & Top-Up (Simulasi)

> **Disclaimer Penting:**  
> **KanKuBayar** adalah aplikasi web frontend **client-side murni** (tanpa backend server, tanpa database online, dan **tanpa transaksi uang nyata**) yang dibangun untuk memenuhi tugas **UAS Pemrograman 2**. Seluruh saldo, nomor Virtual Account, QRIS, kode Teller, dan status pembayaran disimpan secara lokal di browser menggunakan `localStorage`.

---

## Identitas Pembuat

| Informasi | Detail |
| :--- | :--- |
| **Nama** | Dipo Arya Mukti |
| **NIM** | `231011400987` *(NIM Ganjil — Fokus Utama Tampilan Desktop 1280px–1440px)* |
| **Mata Kuliah** | Pemrograman 2 (UAS) |
| **Tema Desain** | Google Stitch — *KanKuBayar Fintech Design System* (Emerald Teal `#0F766E` + Slate Neutrals) |

---

## Cara Menjalankan

Tidak memerlukan instalasi `npm`, build tool, maupun server backend:

1. Buka folder `UAS_Pemrograman2`.
2. Klik dua kali file **`index.html`** untuk membukanya langsung di browser modern (Chrome, Edge, Firefox), **atau** akses melalui XAMPP di:
   ```text
   http://localhost/UAS_Pemrograman2/
   ```
3. *(Disarankan)* Pastikan terhubung ke internet agar CDN (Tailwind CSS, Font Awesome 6, Google Fonts, `qrcode.js`, `jsPDF`, dan `Chart.js`) termuat penuh.

---

## Daftar Fitur Utama

### 1. Dashboard Beranda & Wallet Simulasi
- Kartu **Saldo KanKuBayar** (default `Rp 5.750.000`) dengan tombol tampil/sembunyikan saldo, **Top Up Simulasi (+Rp 250.000)**, dan **Reset Saldo**.
- Carousel promo ringkas (3 slide interaktif).
- Grafik donat **`Chart.js`** real-time pengeluaran per kategori (terupdate otomatis saat transaksi baru masuk atau riwayat dihapus).
- 6 kartu **Akses Cepat Layanan** yang langsung membuka section & kategori terkait.
- Tabel **Transaksi Terakhir** (5 transaksi terbaru).

### 2. Bayar Tagihan Multi-Layanan
- 4 kategori: **Listrik PLN**, **Air PDAM**, **Internet & TV Kabel**, dan **Seminar / Event**.
- Validasi regex real-time (8–12 digit angka untuk PLN/PDAM/Internet; 6–15 karakter alfanumerik untuk Seminar).
- Simulasi loading skeleton (`800–1500ms`) dan tombol contoh ID uji agar mudah dicoba.
- Penanganan edge case: ID tidak ditemukan & tagihan berstatus **Sudah Lunas** (tombol bayar terkunci).

### 3. Biaya Kuliah / SPP *(Fitur Unggulan)*
- **Mode Cari berdasarkan NIM (12 digit):** menampilkan profil mahasiswa + tabel 6–7 item cicilan semester, checkbox multi-select, **"Pilih Semua yang Belum Lunas"**, kalkulasi total real-time, serta kunci otomatis pada item yang sudah **Lunas**.
- **Mode Cari berdasarkan Kode Tagihan:** mendukung pencarian kode langsung termasuk **`986248962486438`** (`Tagihan UTS | Semester 20252 | Belum Lunas`).

### 4. Isi Pulsa & Paket Data
- **6 Provider Seluler Indonesia:** Telkomsel, XL Axiata, Indosat Ooredoo, Tri (3), Smartfren, dan Axis.
- **Auto-detect prefix nomor HP** saat mengetik 4 digit pertama (contoh `0812` → Telkomsel).
- Validasi ketidakcocokan jika user sengaja memilih provider yang berbeda dari prefix nomor HP.
- Tab **Pulsa Reguler** (5 nominal tetap + input custom minimal Rp 10.000) dan tab **Paket Data** (4 paket populer per provider).
- Panel ringkasan pesanan live preview (nomor tujuan, provider, produk, biaya admin, total harga).

### 5. 3 Metode Pembayaran Wajib & Bukti Pembayaran
- **Virtual Account:** pilihan bank BCA, BNI, Mandiri, BRI + generate nomor VA unik + tombol **Salin** + accordion langkah transfer.
- **QRIS:** QR code asli di-generate dengan **`qrcode.js`** + countdown timer mundur **`05:00` → `00:00`** (dengan pembersihan `clearInterval` saat modal ditutup dan tombol **Generate Ulang QR** saat kedaluwarsa).
- **Bayar di Teller / Kasir:** kode bayar unik (`BK-XXXX-XXXX`) + tombol salin + 4 lokasi loket/mitra simulasi.
- **Modal Bukti Pembayaran / Struk:**
  - **Cetak Struk** (`window.print()` dengan `@media print` sehingga hanya area struk yang tercetak rapi).
  - **Download PDF** (file PDF terstruktur dibuat dengan **`jsPDF`**).

### 6. Riwayat Transaksi, Tema & Aksesibilitas
- 4 kartu KPI (Total Transaksi, Total Pengeluaran, Transaksi Lunas, Kategori Terbanyak).
- Grafik distribusi **`Chart.js`** collapsible + pencarian kata kunci + filter kategori + filter status + sortir (Terbaru/Terlama/Terbesar/Terkecil).
- Tombol **Lihat Struk** untuk membuka/cetak/unduh ulang bukti transaksi lama.
- **Hapus Semua Riwayat** memakai modal konfirmasi kustom (tanpa `window.confirm()`).
- **Dark / Light Mode** persisten di `localStorage`.
- **Aksesibilitas dasar:** `skip-link`, atribut ARIA (`role="dialog"`, `aria-modal="true"`, `aria-selected`, `aria-label`), focus outline jelas, serta navigasi keyboard (`Tab`, `Enter`, `Space`, `Escape`).

---

## Tabel Data Uji / Akun Dummy (untuk Dosen)

| Kategori | Kode / ID Uji | Keterangan | Status Awal |
| :--- | :--- | :--- | :--- |
| **PLN** | `123456789012` | Dipo Arya Mukti (Rp 425.000 + denda Rp 15.000) | Belum Lunas |
| **PLN** | `538419204410` | Budi Santoso (Rp 248.000, tanpa denda) | Belum Lunas |
| **PLN** | `540012345678` | Siti Aminah *(uji edge case terkunci)* | **Sudah Lunas** |
| **PLN** | `521109887766` | Raka Pratama (Rp 785.000 + denda Rp 35.000) | Belum Lunas |
| **PDAM** | `0041982210` | Dipo Arya Mukti (Rp 185.000 + denda Rp 7.500) | Belum Lunas |
| **PDAM** | `0099112233` | Dewi Lestari *(uji edge case terkunci)* | **Sudah Lunas** |
| **Internet** | `8829104421` | Biznet Home 100 Mbps (Rp 375.000) | Belum Lunas |
| **Internet** | `122334455667` | IndiHome 50 Mbps (Rp 325.000 + denda Rp 15.000) | Belum Lunas |
| **Seminar** | `SEM-TI-2026A` | Seminar Nasional TI & AI 2026 (Rp 150.000) | Belum Lunas |
| **Seminar** | `WS-WEB-001` | Workshop Modern Web Frontend (Rp 85.000) | Belum Lunas |
| **Seminar** | `SEM-CYBER99` | Cyber Security Summit *(uji edge case terkunci)* | **Sudah Lunas** |
| **SPP (NIM)** | `231011400987` | Dipo Arya Mukti — 7 item (3 Lunas, 4 Belum Lunas) | Campuran |
| **SPP (NIM)** | `210675432100` | Nadia Kusuma Putri — 6 item | Campuran |
| **SPP (NIM)** | `221011400123` | Raka Pratama Wijaya — 6 item | Campuran |
| **SPP (Kode)** | `986248962486438` | **Tagihan UTS** • Semester `20252` (Rp 450.000) | Belum Lunas |
| **SPP (Kode)** | `986248962486512` | Tagihan UAS • Semester `20252` (Rp 500.000) | Belum Lunas |
| **SPP (Kode)** | `986248962486999` | Biaya Registrasi KRS *(uji edge case terkunci)* | **Sudah Lunas** |

### Prefix Nomor HP (Auto-Detect Provider)
- **Telkomsel:** `0811`, `0812`, `0813`, `0821`, `0822`, `0823`, `0851`, `0852`, `0853`
- **XL Axiata:** `0817`, `0818`, `0819`, `0859`, `0877`, `0878`
- **Indosat Ooredoo:** `0814`, `0815`, `0816`, `0855`, `0856`, `0857`, `0858`
- **Tri (3):** `0895`, `0896`, `0897`, `0898`, `0899`
- **Smartfren:** `0881`–`0889`
- **Axis:** `0831`, `0832`, `0833`, `0838`

---

## Struktur Folder

```text
UAS_Pemrograman2/
├── index.html          # Shell SPA, 6 section, modal, toast & CDN libraries
├── css/
│   └── style.css       # Custom properties Dark/Light mode, animasi, scrollbar & @media print
├── js/
│   ├── data.js         # Data simulasi tagihan, SPP, 6 provider, bank VA, Teller & FAQ
│   ├── utils.js        # Helper format Rupiah/tanggal, regex, generator ID/VA/Teller, Toast & localStorage
│   └── app.js          # Controller utama SPA, validasi, QRIS timer, PDF export & Chart.js
└── README.md           # Dokumentasi proyek & tabel data uji
```

---

## Library CDN yang Digunakan
- **Tailwind CSS (Play CDN)** — Utility-first CSS dengan design token Stitch
- **Font Awesome 6** — Ikon antarmuka vektor
- **Google Fonts** — *Plus Jakarta Sans*, *Inter*, dan *Geist Mono*
- **qrcode.js (`1.0.0`)** — Generator kode QRIS real-time
- **jsPDF (`2.5.1`)** — Export bukti pembayaran ke file PDF
- **Chart.js (`4.4.3`)** — Visualisasi statistik pengeluaran (Donut & Horizontal Bar)

---

## Screenshot & Link Demo *(Placeholder)*

- **Screenshot Desktop (1280px / 1440px):**
<img width="1920" height="1080" alt="Screenshot (726)" src="https://github.com/user-attachments/assets/436e589c-5397-4648-83a2-ce51d83c9528" />
<img width="1920" height="1080" alt="Screenshot (725)" src="https://github.com/user-attachments/assets/c38bf5d1-95d0-44dd-9565-275a86aeb5c7" />
<img width="1920" height="1080" alt="Screenshot (724)" src="https://github.com/user-attachments/assets/82f6565a-6596-4867-ab7e-16ccc278254a" />
<img width="1920" height="1080" alt="Screenshot (732)" src="https://github.com/user-attachments/assets/dd683458-b475-43a8-a741-7a79cc64416f" />
<img width="1920" height="1080" alt="Screenshot (731)" src="https://github.com/user-attachments/assets/eb878da5-a850-4875-911e-32ad2124250b" />
<img width="1920" height="1080" alt="Screenshot (730)" src="https://github.com/user-attachments/assets/56b7c429-8263-42c3-8987-225c6a89242d" />
<img width="1920" height="1080" alt="Screenshot (729)" src="https://github.com/user-attachments/assets/2246dc3e-07cb-4795-a4ed-e5455feaa7e7" />
<img width="1920" height="1080" alt="Screenshot (728)" src="https://github.com/user-attachments/assets/423b2948-93ef-43ff-a5f3-333582dafc03" />
<img width="1920" height="1080" alt="Screenshot (727)" src="https://github.com/user-attachments/assets/39f23c1d-efc3-4d4d-b61f-79b6b9469fa0" />


- **Screenshot Mobile:**
<img width="573" height="816" alt="screenshot-1797682044811" src="https://github.com/user-attachments/assets/3dc45a79-226a-4ed6-af5d-8070469e9da3" />
<img width="573" height="816" alt="screenshot-1797682027198" src="https://github.com/user-attachments/assets/4abf4334-d68f-41ab-bdfb-62c03f4003fb" />
<img width="573" height="816" alt="screenshot-1797682004240" src="https://github.com/user-attachments/assets/1c222361-18fe-4239-83f3-e4eef02e2ab9" />
<img width="573" height="816" alt="screenshot-1797681988074" src="https://github.com/user-attachments/assets/cc99139f-daf8-467f-aa9d-9bd104729b38" />
<img width="602" height="830" alt="screenshot-1797681961047" src="https://github.com/user-attachments/assets/cb3301ed-edb7-4bee-9991-5711b4ff2b87" />
<img width="573" height="816" alt="screenshot-1797682065357" src="https://github.com/user-attachments/assets/bfd3e1bc-285b-4d55-889b-86a884001457" />
   
- **Link Live Demo (GitHub Pages):**
  https://dipo-git.github.io/UAS_Pemrograman2_KANKUBAYAR/

