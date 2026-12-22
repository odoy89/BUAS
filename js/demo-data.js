/**
 * DATA DEMO REALISTIS (Aktif hanya jika APP_CONFIG.DEMO_MODE = true)
 * Daftar Unit otomatis dibaca dinamis dari Master TO di database.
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
    { username: 'admin', password: '123', nama: 'Administrator', role: 'admin', unit: 'ALL', aktif: 'YA' },
    { username: 'biller1', password: '123', nama: 'Asep Suryana', role: 'biller', unit: 'ULP TANJUNG KARANG', aktif: 'YA' },
    { username: 'biller2', password: '123', nama: 'Budi Santoso', role: 'biller', unit: 'ULP TELUK BETUNG', aktif: 'YA' }
  ];

  const customers = [
    {
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234501',
      nama: 'H. Dedi Mulyadi',
      tarif: 'R1',
      daya: 1300,
      alamat: 'Jl. Radin Intan No. 12, Tanjung Karang',
      lat: -5.41752,
      lng: 105.25831,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234501 • R1/1300 VA', '#0f4c75', '#1b6ca8', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Pagar Hitam • No. 12', '#1e3a5f', '#0f766e', 'house'),
      jam_nyala: 142.5,
      pemakaian_kwh: 185,
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234502',
      nama: 'Siti Aminah',
      tarif: 'R1M',
      daya: 900,
      alamat: 'Jl. Kartini No. 45, Tanjung Karang',
      lat: -5.41482,
      lng: 105.25591,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234502 • R1M/900 VA', '#0f4c75', '#2563eb', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Ruko Cat Krem • No. 45', '#0f766e', '#115e59', 'house'),
      jam_nyala: 98.2,
      pemakaian_kwh: 88,
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234503',
      nama: 'Toko Makmur Jaya',
      tarif: 'B1',
      daya: 2200,
      alamat: 'Jl. Ahmad Yani No. 88, Tanjung Karang',
      lat: -5.42015,
      lng: 105.26095,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234503 • B1/2200 VA', '#1e40af', '#0284c7', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Toko Roller Door Biru • No. 88', '#334155', '#0f4c75', 'house'),
      jam_nyala: 215.0,
      pemakaian_kwh: 473,
      petugas_assigned: 'biller1',
      status: 'SUDAH',
      updated_at: '2026-12-22 08:15:20'
    },
    {
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234504',
      nama: 'Rudi Hartono',
      tarif: 'R2',
      daya: 3500,
      alamat: 'Jl. Diponegoro No. 34, Tanjung Karang',
      lat: -5.42292,
      lng: 105.26335,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234504 • R2/3500 VA', '#0f4c75', '#0e7490', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Tingkat Putih • No. 34', '#1e293b', '#0f766e', 'house'),
      jam_nyala: 168.0,
      pemakaian_kwh: 588,
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234505',
      nama: 'Warung Bu Yati',
      tarif: 'B1',
      daya: 1300,
      alamat: 'Jl. Sudirman No. 19, Enggal',
      lat: -5.42135,
      lng: 105.26625,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234505 • B1/1300 VA', '#0369a1', '#0f4c75', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Warung Pojok Kanopi Hijau', '#065f46', '#0f766e', 'house'),
      jam_nyala: 184.6,
      pemakaian_kwh: 240,
      petugas_assigned: 'biller1',
      status: 'BELUM',
      updated_at: ''
    },
    {
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234507',
      nama: 'Nining Suryani',
      tarif: 'R1',
      daya: 900,
      alamat: 'Jl. Majapahit No. 22, Enggal',
      lat: -5.41942,
      lng: 105.26285,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234507 • R1/900 VA', '#0f4c75', '#155e75', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Teras Keramik • No. 22', '#0f172a', '#1e3a5f', 'house'),
      jam_nyala: 112.0,
      pemakaian_kwh: 101,
      petugas_assigned: 'biller1',
      status: 'SUDAH',
      updated_at: '2026-12-22 08:28:05'
    },
    {
      unit: 'ULP TELUK BETUNG',
      idpel: '531001234508',
      nama: 'CV Cahaya Abadi',
      tarif: 'B2',
      daya: 6600,
      alamat: 'Jl. Ikan Hiu No. 55, Teluk Betung',
      lat: -5.44423,
      lng: 105.26242,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234508 • B2/6600 VA', '#1e3a8a', '#0369a1', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Kantor 2 Lantai Kaca', '#1e293b', '#0f4c75', 'house'),
      jam_nyala: 245.5,
      pemakaian_kwh: 1620,
      petugas_assigned: 'biller2',
      status: 'BELUM',
      updated_at: ''
    },
    {
      unit: 'ULP WAY HALIM',
      idpel: '531001234509',
      nama: 'Hendra Wijaya',
      tarif: 'R1',
      daya: 2200,
      alamat: 'Jl. Kimaja No. 14, Way Halim',
      lat: -5.38865,
      lng: 105.27410,
      foto_kwh: svgPlaceholder('Foto kWh Meter', 'IDPEL 531001234509 • R1/2200 VA', '#1d4ed8', '#0284c7', 'kwh'),
      foto_bangunan: svgPlaceholder('Foto Bangunan', 'Rumah Pagar Kayu • No. 14', '#334155', '#1e3a8a', 'house'),
      jam_nyala: 156.0,
      pemakaian_kwh: 343,
      petugas_assigned: '',
      status: 'BELUM',
      updated_at: ''
    }
  ];

  const reports = [
    {
      id_laporan: 'LAP-20261222-081520-4503',
      waktu_input: '2026-12-22 08:15:20',
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234503',
      nama: 'Toko Makmur Jaya',
      tarif: 'B1',
      daya: 2200,
      alamat: 'Jl. Ahmad Yani No. 88, Tanjung Karang',
      petugas_username: 'biller1',
      petugas_nama: 'Asep Suryana',
      status_serah: 'Diterima penghuni/wakil pelanggan',
      keterangan: 'Diterima kasir toko atas nama Ibu Rina',
      foto_eviden_url: svgPlaceholder('Foto Eviden Antar Surat', 'IDPEL 531001234503 • Diterima Wakil', '#047857', '#0f766e', 'kwh'),
      foto_rumah_url: svgPlaceholder('Foto Rumah Pelanggan', 'Jl. Ahmad Yani No. 88', '#0f4c75', '#0369a1', 'house'),
      gps_pelanggan: '-5.42015,105.26095',
      gps_input_hidden: '-5.42021,105.26099',
      akurasi_gps_m: 12,
      jarak_dari_pelanggan_m: 8
    },
    {
      id_laporan: 'LAP-20261222-082805-4507',
      waktu_input: '2026-12-22 08:28:05',
      unit: 'ULP TANJUNG KARANG',
      idpel: '531001234507',
      nama: 'Nining Suryani',
      tarif: 'R1',
      daya: 900,
      alamat: 'Jl. Majapahit No. 22, Enggal',
      petugas_username: 'biller1',
      petugas_nama: 'Asep Suryana',
      status_serah: 'Diselipkan di bangunan / pagar',
      keterangan: 'Rumah kosong, surat diselipkan di sela pagar besi',
      foto_eviden_url: svgPlaceholder('Foto Eviden Antar Surat', 'IDPEL 531001234507 • Diselipkan Pagar', '#b45309', '#d97706', 'kwh'),
      foto_rumah_url: svgPlaceholder('Foto Rumah Pelanggan', 'Jl. Majapahit No. 22', '#1e3a5f', '#0f766e', 'house'),
      gps_pelanggan: '-5.41942,105.26285',
      gps_input_hidden: '-5.41795,105.26400',
      akurasi_gps_m: 18,
      jarak_dari_pelanggan_m: 207
    }
  ];

  return { users, customers, reports };
})();
