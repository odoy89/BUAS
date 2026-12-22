/**
 * KONFIGURASI APLIKASI BILLER
 * ----------------------------------------------------------------------------
 * 1. Saat pertama kali dibuka tanpa URL Apps Script, aplikasi berjalan di
 *    MODE DEMO (data contoh tersimpan lokal di browser) agar langsung bisa dites.
 * 2. Setelah Anda men-deploy `apps-script/Code.gs`, tempel URL Web App di bawah
 *    ini lalu ubah `DEMO_MODE` menjadi `false`.
 */
window.APP_CONFIG = {
  APP_NAME: 'BILLER TO - Antar Surat',
  // Tempel URL Web App Google Apps Script Anda di sini (akhiran /exec):
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxXSOyeyNEVAVuXete-n16Yzql99HPGG04Hp4NvCVzwTYQfsTkkgi8czHY0de3mWL4/exec',
  // true = pakai data demo lokal (bisa langsung dicoba tanpa Google Sheets)
  // false = tersambung ke Google Spreadsheet via APPS_SCRIPT_URL
  DEMO_MODE: false,

  // Pengaturan kompresi foto di HP (hemat kuota & cepat upload ke Google Drive)
  PHOTO_MAX_WIDTH: 1024,
  PHOTO_QUALITY: 0.72,
  ENABLE_WATERMARK: true,

  // Batas jarak (meter) untuk penanda peringatan lokasi di Laporan Admin
  ADMIN_DISTANCE_WARN_METERS: 100,

  // Pilihan combo status penerimaan surat (sesuai alur)
  STATUS_OPTIONS: [
    'Diterima penghuni/wakil pelanggan',
    'Diselipkan di bangunan / pagar'
  ]
};
