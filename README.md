# RuangUang – Personal Finance Tracker

Aplikasi web pencatatan dan pemantauan keuangan pribadi & keluarga yang responsif, bekerja secara lokal dengan **IndexedDB**, dan dapat dipasang sebagai **PWA (Progressive Web App)** untuk penggunaan offline di tablet (Huawei MatePad 12X / HarmonyOS Firefox), laptop Windows (Firefox), maupun smartphone.

## Fitur Utama

- **Siklus Keuangan Khusus (Tanggal 25 – 24)**: Pemilihan periode menggunakan format nama bulan & tahun (contoh: `November 2026`, `Desember 2026`, `Januari 2027`) dengan batas tanggal otomatis.
- **Manajemen Akun & Kategori**: Akun awal (Bank Mandiri, BCA, DANA, Cash, ShopeePay, Bank Lain) serta kategori Pemasukan dan Pengeluaran yang dapat ditambah, diubah, dan dihapus dengan validasi histori.
- **4 Jenis Transaksi Lengkap**: Pemasukan (`INCOME`), Pengeluaran (`EXPENSE`), Transfer Antar Akun (`TRANSFER`), dan Saldo Awal (`OPENING_BALANCE`). Mendukung backdate, edit, dan hapus dengan konfirmasi.
- **Alokasi Dana & Budget**: Alokasi dana berbasis tujuan tanpa mengurangi saldo akun, serta budget kategori dengan progress bar dan ambang peringatan 70%, 90%, 100%, dan >100% (non-blocking).
- **Jadwal Pemasukan Rutin**: Pengingat estimasi pemasukan rutin tanpa otomatis membuat transaksi.
- **Dashboard & Laporan**: Ringkasan saldo, grafik SVG offline, riwayat saldo akun, laporan transfer/alokasi/budget, serta ekspor **CSV** dan **Excel (.xlsx)** sesuai filter aktif.
- **Backup, Restore & Import**: Backup penuh database ke JSON, restore JSON dengan validasi & opsi backup pra-restore, dan wizard import CSV dengan pemetaan kolom serta deteksi duplikat.
- **Privasi 100% Lokal**: Tidak mengirim data ke server eksternal maupun layanan analitik apa pun.

## Struktur File

```text
RuangUang/
├── index.html              # Halaman utama aplikasi
├── style.css               # Desain responsif (hijau tua & putih)
├── app.js                  # Logika aplikasi, IndexedDB, grafik SVG, ekspor/impor
├── manifest.webmanifest    # Konfigurasi PWA
├── sw.js                   # Service Worker offline & cache versioning
├── icons/
│   ├── icon-192.png        # Ikon PWA 192x192
│   ├── icon-512.png        # Ikon PWA 512x512
│   └── icon.svg            # Ikon vektor
└── README.md               # Panduan instalasi & deployment
```

## Cara Menjalankan Secara Lokal

Karena Service Worker dan PWA membutuhkan protokol `http://` atau `https://` (bukan `file://`), jalankan menggunakan web server lokal sederhana:

```bash
# Menggunakan Python
python -m http.server 8080

# Atau menggunakan Node.js
npx serve . -l 8080
```

Lalu buka `http://localhost:8080` di browser Firefox.

## Panduan Deployment ke GitHub Pages

1. Buat repository baru di GitHub (misalnya `ruanguang`).
2. Unggah seluruh file (`index.html`, `style.css`, `app.js`, `manifest.webmanifest`, `sw.js`, dan folder `icons/`) ke branch `main` (root repository).
3. Buka menu **Settings → Pages** di repository GitHub Anda.
4. Pada bagian **Build and deployment**, pilih **Source: Deploy from a branch**, lalu pilih branch `main` dan folder `/ (root)`, kemudian klik **Save**.
5. Tunggu 1–2 menit hingga GitHub Pages menerbitkan URL aplikasi Anda (`https://<username>.github.io/ruanguang/`).

> **Catatan Pembaruan Versi:** Setiap kali Anda memperbarui `app.js`, `style.css`, atau `index.html`, naikkan nilai `CACHE_VERSION` di file `sw.js` (misalnya dari `ruanguang-v1.0.0` menjadi `ruanguang-v1.0.1`). Service Worker menggunakan strategi *Network-First* untuk kode aplikasi sehingga versi terbaru langsung dimuat saat online.

## Cara Memasang PWA di Perangkat

### Huawei MatePad 12X (HarmonyOS / Firefox)
1. Buka URL GitHub Pages RuangUang menggunakan Firefox.
2. Ketuk ikon **Menu (⋮)** di bilah alamat Firefox.
3. Pilih **Pasang / Tambah ke Layar Utama (Add to Home screen / Install)**.
4. Ikon **RuangUang** akan muncul di layar utama tablet dan dapat dibuka seperti aplikasi mandiri serta berjalan offline.

### Laptop Windows (Firefox / Edge / Chrome)
- Pada Edge/Chrome: klik ikon **Install** di sisi kanan bilah alamat.
- Pada Firefox: buka halaman aplikasi; aset otomatis tersimpan offline oleh Service Worker, dan Anda bisa menyematkan tab atau membuat pintasan aplikasi.

## Catatan Sinkronisasi Data

Versi `1.0.0` menyimpan data secara lokal per browser dan per perangkat menggunakan IndexedDB. Data antara tablet dan laptop tidak tersinkronisasi secara otomatis. Untuk memindahkan atau mencadangkan data antar perangkat, buka menu **Data → Backup Seluruh Database ke JSON**, lalu lakukan **Restore Database dari JSON** di perangkat tujuan.
