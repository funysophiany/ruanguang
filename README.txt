RUANGUANG FULL — Versi 1.0 (beta)
Aplikasi pencatat keuangan pribadi untuk Firefox/HarmonyOS dan browser modern.

Fitur:
- Dashboard saldo gabungan, pemasukan/pengeluaran per periode 25–24, saldo akun, kategori.
- Transaksi pemasukan, pengeluaran, transfer, saldo awal; edit dan hapus.
- Akun/kategori tambah, edit, nonaktif/aktif.
- Fund allocation dan hitung sisa otomatis dari transaksi pengeluaran tertaut.
- Budget per kategori/periode dengan status warning; transaksi tidak diblokir.
- Income schedule: uang jajan tanggal 25 dan gaji hari terakhir bulan; hanya pengingat.
- Laporan dengan filter tanggal, akun, jenis; export CSV dan Excel-compatible .xls.
- Import CSV dengan preview dan deteksi duplikat sederhana.
- Backup/restore JSON.
- IndexedDB dan service worker untuk offline setelah kunjungan online awal.

Cara deploy:
1. Ekstrak ZIP. Upload isi folder (index.html, app.js, manifest.webmanifest, sw.js, icons/) ke GitHub Pages atau hosting HTTPS.
2. Buka URL HTTPS tersebut menggunakan Firefox pada MatePad.
3. Tunggu hingga aplikasi selesai dimuat saat online. Setelah itu cache offline dapat bekerja.
4. Firefox Android: menu ⋮ > Install / Add to Home screen jika opsi tersedia. Jika tidak tersedia, gunakan bookmark Firefox.
5. Buat backup berkala lewat menu Import/Export atau Pengaturan.

PENTING:
- Data tersimpan di browser/perangkat yang digunakan. Tidak tersinkron otomatis ke perangkat lain.
- Membersihkan data situs Firefox, reset browser, atau uninstall browser dapat menghapus database. Simpan backup JSON di tempat lain.
- CSV import mengenali header date/tanggal, description/deskripsi/keterangan, debit/pengeluaran, credit/pemasukan; tanggal harus YYYY-MM-DD.
- Import duplikat diperiksa berdasarkan tanggal, jumlah, jenis, catatan.
- Versi ini beta: uji dengan transaksi contoh dahulu dan backup sebelum memasukkan data keuangan sebenarnya.
- Export Excel berupa Spreadsheet XML .xls yang dapat dibuka oleh Microsoft Excel/LibreOffice.
