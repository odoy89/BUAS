# Panduan Setup & Deploy Aplikasi BILLER TO (Database Google Spreadsheet)

Aplikasi ini dirancang dengan arsitektur **Hybrid PWA + Google Apps Script** agar:
- **GPS & Kamera HP lancar** (tidak kena blokir `iframe` Apps Script).
- **Hidden GPS saat input aman** — hanya tercatat di server/Spreadsheet dan **hanya dikirim ke login Administrator**, tidak pernah muncul di HP Biller.
- **Anti gagal sinyal / antre** — foto otomatis dikompres jadi ~100 KB di HP sebelum dikirim, `LockService` mencegah data bentrok di Sheet, dan jika server ramai/sinyal putus data aman di **Antrean Offline HP (📤)**.

---

## Langkah 1 — Coba Langsung (Mode Demo Lokal)
Saat pertama kali dibuka, `js/config.js` sudah diatur `DEMO_MODE: true` sehingga Anda bisa langsung mengetes semua fitur (Peta, Jalur TO Terdekat, Input Eviden, dan Panel Admin + Hidden GPS).

- **Akun Demo Biller:** username `biller1`, password `123`
- **Akun Demo Admin:** username `admin`, password `123`

Cara jalankan cepat di komputer (PowerShell di folder ini):
```powershell
python -m http.server 8080
```
Lalu buka di browser: `http://localhost:8080`

---

## Langkah 2 — Siapkan Database Google Spreadsheet & Apps Script
1. Buka [Google Sheets](https://sheets.google.com) dan buat **Spreadsheet baru** (beri nama misal: `DB_BILLER_PLN`).
2. Di menu atas klik **Extensions** → **Apps Script**.
3. Hapus kode bawaan di `Code.gs`, lalu copy-paste seluruh isi file `apps-script/Code.gs` dari folder ini.
4. Klik tombol **Save** (`Ctrl+S`).
5. Di toolbar atas pilih fungsi **`setupSpreadsheet`**, lalu klik **Run**.
   - Saat diminta izin (*Authorization required*), klik **Review Permissions** → pilih akun Google → **Advanced** → **Go to ... (unsafe)** → **Allow**.
   - Otomatis akan dibuat 4 Sheet (`USERS`, `DATA_PELANGGAN`, `LAPORAN_EVIDEN`, `SESSIONS`) dan 1 folder Google Drive bernama **`EVIDEN_BILLER_PLN`**.
6. Klik **Deploy** → **New deployment**:
   - Select type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Klik **Deploy**, lalu **Copy Web App URL** (yang berakhiran `/exec`).

> **Akun Default setelah `setupSpreadsheet()`:**
> - Admin: `admin` / `admin123`
> - Biller: `biller1` / `123456` dan `biller2` / `123456`
> *(Segera ganti password atau tambah petugas lewat menu Admin → Tambah Petugas!)*

---

## Langkah 3 — Sambungkan Aplikasi ke Google Spreadsheet
Buka file `js/config.js`, ubah dua baris berikut:
```js
APPS_SCRIPT_URL: 'https://script.google.com/macros/s/ISI_URL_DEPLOY_ANDA/exec',
DEMO_MODE: false,
```

---

## Langkah 4 — Hosting Gratis Frontend (Agar Biller Bisa Buka di HP)
Folder aplikasi ini 100% file statis (HTML/CSS/JS), jadi bisa di-hosting **gratis selamanya** (HTTPS aktif, wajib untuk akses GPS & Kamera HP):
- **Netlify Drop (Paling Cepat):** buka [app.netlify.com/drop](https://app.netlify.com/drop) → drag & drop folder `BILLER` (kecuali folder `apps-script` bila perlu) → langsung dapat link `https://xxx.netlify.app`.
- **Cloudflare Pages / Vercel / GitHub Pages:** upload isi folder ini, langsung dapat HTTPS gratis & cepat.
- Biller cukup buka link di **Chrome HP** → pilih menu titik tiga → **Tambahkan ke Layar Utama (Install App)**.

---

## Tips Agar Aman & Lancar untuk 100–200 Biller di Google Spreadsheet
Karena Google Apps Script punya batas ~30 eksekusi bersamaan dan Google Sheets melambat jika terlalu banyak baris:
1. **Pisah per ULP / Rayon / Koordinator (Sangat Disarankan):** Jika ada 150–200 biller, cukup duplikasi Spreadsheet + Web App URL untuk tiap kelompok (misal 1 Spreadsheet untuk 30–50 biller). Hasilnya jauh lebih cepat dan tidak pernah antre!
2. **Arsipkan Sheet Bulanan:** Di awal bulan baru, copy data `LAPORAN_EVIDEN` bulan lalu ke Spreadsheet arsip, lalu kosongkan baris data bulan lalu (sisakan baris header #1) agar Sheet selalu ringan.
3. **Import Massal Data TO:** Admin bisa langsung paste data pelanggan ke Sheet `DATA_PELANGGAN` atau upload lewat tombol **➕ Tambah / Import TO** menggunakan format `template_import_to.csv`.
4. **Pastikan Biller Membuka dari Chrome (Bukan Browser Dalam WhatsApp):** Supaya izin kamera & GPS berjalan lancar tanpa error.
