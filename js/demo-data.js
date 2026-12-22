/**
 * DATA DEMO REALISTIS (Aktif hanya jika APP_CONFIG.DEMO_MODE = true)
 * Memudahkan pengujian seluruh fitur (Biller & Admin) langsung di browser.
 */
window.DEMO_SEED = (function () {
  function svgPlaceholder(title, subtitle, bg1, bg2, iconType) {
    const icon = iconType === 'kwh'
      ? `<rect x="115" y="45" width="90" height="110" rx="10" fill="#e2e8f0" stroke="#334155" stroke-width="4"/>
         <rect x="130" y="65" width="60" height="28" rx="4" fill="#0f172a"/>
         <text x="160" y="84" text-anchor="middle" fill="#38bdf8" font-family="monospace" font-size="13" font-weight="bold">0428.5</text>
         <circle cx="160" cy="118" r="14" fill="#0ea5e9" opacity="0.25"/>
         <text x="160" y="122" text-anchor="middle" fill="#0f172a" font-family="sans-serif" font-size="10" font-weight="bold">kWh</text>`
      : `<polygon points="160,38 95,88 225,88" fill="#f8fafc" stroke="#334155" stroke-width="4"/>
         <rect x="110" y="88" width="100" height="68" fill="#f1f5f9" stroke="#334155" stroke-width="4"/>
         <rect x="145" y="114" width="30" height="42" fill="#0ea5e9"/>
         <rect x="120" y="102" width="18" height="18" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
         <rect x="182" y="102" width="18" height="18" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="320" height="220" fill="url(#g)"/>
      ${icon}
      <rect x="0" y="168" width="320" height="52" fill="rgba(15,23,42,0.78)"/>
      <text x="16" y="190" fill="#ffffff" font-family="sans-serif" font-size="13" font-weight="bold">${title}</text>
      <text x="16" y="208" fill="#cbd5e1" font-family="sans-serif" font-size="11">${subtitle}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  }

  const users = [
    { username: 'admin', password: '123', nama: 'Administrator ULP', role: 'admin', rayon: 'ALL', aktif: 'YA' },
    { username: 'biller1', password: '123', nama: 'Asep Suryana', role: 'biller', rayon: 'RAYON-A', aktif: 'YA' },
    { username: 'biller2', password: '123', nama: 'Budi Santoso', role: 'biller', rayon: 'RAYON-B', aktif: 'YA' }
  ];

  // Titik pelanggan di area pusat kota (searah jalan) untuk demo rute TO terdekat
  const customers = [
    {
      idpel: '531001234501',
      nama: 'H. Dedi Mulyadi',
      tarif: 'R1',
      daya: 1300,
      alamat: 'Jl. Merdeka No. 12, Kel. Babakan Ciamis',
      lat: -6.91285,
      lng: 107.61042,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234501 • R1/1300 VA', '#0f4c75', '#1b6ca8', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Pagar Hitam • No. 12', '#1e3a5f', '#0f766e', 'house'),
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      idpel: '531001234502',
      nama: 'Siti Aminah',
      tarif: 'R1M',
      daya: 900,
      alamat: 'Jl. Braga No. 45, Kel. Braga',
      lat: -6.91672,
      lng: 107.60932,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234502 • R1M/900 VA', '#0f4c75', '#2563eb', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Ruko Cat Krem • No. 45', '#0f766e', '#115e59', 'house'),
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      idpel: '531001234503',
      nama: 'Toko Makmur Jaya',
      tarif: 'B1',
      daya: 2200,
      alamat: 'Jl. Asia Afrika No. 88, Kel. Cikawao',
      lat: -6.92115,
      lng: 107.61195,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234503 • B1/2200 VA', '#1e40af', '#0284c7', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Toko Roller Door Biru • No. 88', '#334155', '#0f4c75', 'house'),
      petugas_assigned: 'biller1',
      status: 'SUDAH',
      updated_at: '2026-12-22 08:15:20'
    },
    {
      idpel: '531001234504',
      nama: 'Rudi Hartono',
      tarif: 'R2',
      daya: 3500,
      alamat: 'Jl. Naripan No. 34, Kel. Kebon Pisang',
      lat: -6.91892,
      lng: 107.61435,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234504 • R2/3500 VA', '#0f4c75', '#0e7490', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Tingkat Putih • No. 34', '#1e293b', '#0f766e', 'house'),
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      idpel: '531001234505',
      nama: 'Warung Bu Yati',
      tarif: 'B1',
      daya: 1300,
      alamat: 'Jl. Sunda No. 19, Kel. Kebon Pisang',
      lat: -6.91735,
      lng: 107.61725,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234505 • B1/1300 VA', '#0369a1', '#0f4c75', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Warung Pojok Kanopi Hijau', '#065f46', '#0f766e', 'house'),
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      idpel: '531001234506',
      nama: 'Agus Setiawan',
      tarif: 'R1',
      daya: 2200,
      alamat: 'Jl. Veteran No. 7, Kel. Kebon Pisang',
      lat: -6.91548,
      lng: 107.61510,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234506 • R1/2200 VA', '#1d4ed8', '#0284c7', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Pagar Kayu • No. 7', '#334155', '#1e3a8a', 'house'),
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      idpel: '531001234507',
      nama: 'Nining Suryani',
      tarif: 'R1',
      daya: 900,
      alamat: 'Jl. Lembong No. 22, Kel. Braga',
      lat: -6.91592,
      lng: 107.61225,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234507 • R1/900 VA', '#0f4c75', '#155e75', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Teras Keramik • No. 22', '#0f172a', '#1e3a5f', 'house'),
      petugas_assigned: 'biller1',
      status: 'SUDAH',
      updated_at: '2026-12-22 08:28:05'
    },
    {
      idpel: '531001234508',
      nama: 'CV Cahaya Abadi',
      tarif: 'B2',
      daya: 6600,
      alamat: 'Jl. Tamblong No. 55, Kel. Kebon Pisang',
      lat: -6.91995,
      lng: 107.61310,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234508 • B2/6600 VA', '#1e3a8a', '#0369a1', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Kantor 2 Lantai Kaca', '#1e293b', '#0f4c75', 'house'),
      petugas_assigned: 'biller2',
      status: 'BELUM',
      updated_at: ''
    }
  ];

  const reports = [
    {
      id_laporan: 'LAP-20261222-081520-4503',
      waktu_input: '2026-12-22 08:15:20',
      idpel: '531001234503',
      nama: 'Toko Makmur Jaya',
      tarif: 'B1',
      daya: 2200,
      alamat: 'Jl. Asia Afrika No. 88, Kel. Cikawao',
      petugas_username: 'biller1',
      petugas_nama: 'Asep Suryana',
      status_serah: 'Diterima penghuni/wakil pelanggan',
      keterangan: 'Diterima kasir toko atas nama Ibu Rina',
      foto_eviden_url: svgPlaceholder('Foto Eviden Antar Surat', 'IDPEL 531001234503 • Diterima Wakil', '#047857', '#0f766e', 'kwh'),
      foto_rumah_url: svgPlaceholder('Foto Rumah Pelanggan', 'Jl. Asia Afrika No. 88', '#0f4c75', '#0369a1', 'house'),
      gps_pelanggan: '-6.92115,107.61195',
      gps_input_hidden: '-6.92121,107.61199',
      akurasi_gps_m: 12,
      jarak_dari_pelanggan_m: 8
    },
    {
      id_laporan: 'LAP-20261222-082805-4507',
      waktu_input: '2026-12-22 08:28:05',
      idpel: '531001234507',
      nama: 'Nining Suryani',
      tarif: 'R1',
      daya: 900,
      alamat: 'Jl. Lembong No. 22, Kel. Braga',
      petugas_username: 'biller1',
      petugas_nama: 'Asep Suryana',
      status_serah: 'Diselipkan di bangunan / pagar',
      keterangan: 'Rumah kosong, surat diselipkan di sela pagar besi',
      foto_eviden_url: svgPlaceholder('Foto Eviden Antar Surat', 'IDPEL 531001234507 • Diselipkan Pagar', '#b45309', '#d97706', 'kwh'),
      foto_rumah_url: svgPlaceholder('Foto Rumah Pelanggan', 'Jl. Lembong No. 22', '#1e3a5f', '#0f766e', 'house'),
      gps_pelanggan: '-6.91592,107.61225',
      gps_input_hidden: '-6.91445,107.61340',
      akurasi_gps_m: 18,
      jarak_dari_pelanggan_m: 207
    }
  ];

  return { users, customers, reports };
})();
