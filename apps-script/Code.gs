/**
 * ============================================================================
 * APLIKASI BILLER PLN - BACKEND GOOGLE APPS SCRIPT (Spreadsheet + Google Drive)
 * ============================================================================
 * Fitur Keamanan & Stabilitas:
 * 1. Autentikasi token sesi di server (Sheet SESSIONS) & hash password SHA-256.
 * 2. Strict Role Filtering: GPS Aktual saat input (gps_input_hidden) TIDAK
 *    PERNAH dikirim ke frontend untuk role 'biller', hanya untuk 'admin'.
 * 3. LockService untuk mencegah data bentrok saat banyak biller input bersamaan.
 * 4. Penyimpanan foto eviden & rumah otomatis terorganisir per bulan di Drive.
 * 5. Kompatibel dengan Frontend PWA mandiri (tanpa iframe Apps Script) sehingga
 *    GPS dan kamera HP berjalan lancar.
 *
 * CARA SETUP PERTAMA KALI:
 * 1. Buka Google Spreadsheet baru -> menu Extensions -> Apps Script.
 * 2. Paste seluruh kode ini ke file Code.gs, lalu Simpan (Ctrl+S).
 * 3. Pilih fungsi `setupSpreadsheet` di toolbar atas -> klik Run (izinkan akses).
 * 4. Klik Deploy -> New deployment -> pilih tipe "Web app":
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy URL Web App yang muncul, lalu tempel ke file `js/config.js` di frontend.
 */

var SHEET_USERS = 'USERS';
var SHEET_PELANGGAN = 'DATA_PELANGGAN';
var SHEET_LAPORAN = 'LAPORAN_EVIDEN';
var SHEET_SESSIONS = 'SESSIONS';
var DRIVE_ROOT_FOLDER_NAME = 'EVIDEN_BILLER_PLN';
var SESSION_HOURS = 16; // Masa berlaku login biller/admin (jam)

/**
 * Jalankan fungsi ini SEKALI saja dari editor Apps Script untuk membuat semua
 * sheet, header, akun contoh, data pelanggan contoh, dan folder Google Drive.
 */
function setupSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Sheet USERS
  var shUsers = getOrCreateSheet_(ss, SHEET_USERS);
  if (shUsers.getLastRow() === 0) {
    shUsers.appendRow([
      'username',
      'password_hash',
      'nama_petugas',
      'role',
      'rayon',
      'aktif'
    ]);
    formatHeader_(shUsers, '#0f4c75');

    // Akun default (segera ganti password di spreadsheet setelah uji coba!)
    shUsers.appendRow(['admin', hashPassword_('admin123'), 'Administrator ULP', 'admin', 'ALL', 'YA']);
    shUsers.appendRow(['biller1', hashPassword_('123456'), 'Asep Suryana', 'biller', 'RAYON-A', 'YA']);
    shUsers.appendRow(['biller2', hashPassword_('123456'), 'Budi Santoso', 'biller', 'RAYON-B', 'YA']);
  }

  // 2. Sheet DATA_PELANGGAN (Master TO)
  var shPel = getOrCreateSheet_(ss, SHEET_PELANGGAN);
  if (shPel.getLastRow() === 0) {
    shPel.appendRow([
      'idpel',
      'nama',
      'tarif',
      'daya',
      'alamat',
      'lat',
      'lng',
      'foto_kwh',
      'foto_bangunan',
      'petugas_assigned',
      'status',
      'updated_at'
    ]);
    formatHeader_(shPel, '#0f4c75');

    // Contoh 3 data TO awal
    shPel.appendRow([
      '531001234501', 'H. Dedi Mulyadi', 'R1', 1300,
      'Jl. Merdeka No. 12, Kel. Sukamaju', -6.914744, 107.609810,
      '', '', 'biller1', 'BELUM', ''
    ]);
    shPel.appendRow([
      '531001234502', 'Siti Aminah', 'R1M', 900,
      'Jl. Braga No. 45, Kel. Braga', -6.917828, 107.609318,
      '', '', 'biller1', 'BELUM', ''
    ]);
    shPel.appendRow([
      '531001234503', 'Toko Makmur Jaya', 'B1', 2200,
      'Jl. Asia Afrika No. 88, Kel. Cikawao', -6.921231, 107.611420,
      '', '', 'biller1', 'BELUM', ''
    ]);
  }

  // 3. Sheet LAPORAN_EVIDEN (Hasil Input Lapangan + Hidden GPS)
  var shLap = getOrCreateSheet_(ss, SHEET_LAPORAN);
  if (shLap.getLastRow() === 0) {
    shLap.appendRow([
      'id_laporan',
      'waktu_input',
      'idpel',
      'nama',
      'tarif',
      'daya',
      'alamat',
      'petugas_username',
      'petugas_nama',
      'status_serah',
      'keterangan',
      'foto_eviden_url',
      'foto_rumah_url',
      'gps_pelanggan',
      'gps_input_hidden',
      'akurasi_gps_m',
      'jarak_dari_pelanggan_m'
    ]);
    formatHeader_(shLap, '#1b6ca8');
  }

  // 4. Sheet SESSIONS (disembunyikan agar tidak teredit manual)
  var shSess = getOrCreateSheet_(ss, SHEET_SESSIONS);
  if (shSess.getLastRow() === 0) {
    shSess.appendRow(['token', 'username', 'nama_petugas', 'role', 'rayon', 'expires_at']);
    formatHeader_(shSess, '#334155');
    shSess.hideSheet();
  }

  // 5. Folder Google Drive untuk foto eviden
  var folder = getOrCreateRootFolder_();

  Logger.log('Setup selesai! Folder Drive: ' + folder.getUrl());
}

/**
 * Helper untuk membuat hash password baru jika Admin ingin menambah user manual.
 * Cara pakai: isi password di bawah lalu jalankan fungsi ini dan lihat Execution Log.
 */
function generatePasswordHashDemo() {
  var plain = 'passwordBaru123';
  Logger.log('Hash untuk "' + plain + '": ' + hashPassword_(plain));
}

// ============================================================================
// ENTRY POINTS HTTP (GET & POST)
// ============================================================================

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'ping';
  if (action === 'ping') {
    return jsonResponse_({
      ok: true,
      service: 'PLN Biller API (Google Sheets)',
      timestamp: new Date().toISOString()
    });
  }
  return jsonResponse_({ ok: false, error: 'Gunakan metode POST untuk endpoint API.' });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var action = body.action || '';

    if (action === 'login') {
      return jsonResponse_(handleLogin_(body));
    }

    // Semua endpoint selain login wajib memiliki token valid
    var session = verifySession_(body.token);
    if (!session) {
      return jsonResponse_({ ok: false, code: 'UNAUTHORIZED', error: 'Sesi habis atau tidak valid. Silakan login ulang.' });
    }

    switch (action) {
      case 'logout':
        return jsonResponse_(handleLogout_(body.token));
      case 'getCustomers':
        return jsonResponse_(handleGetCustomers_(session));
      case 'submitEviden':
        return jsonResponse_(handleSubmitEviden_(session, body));
      case 'getReports':
        return jsonResponse_(handleGetReports_(session));
      case 'importCustomers':
        return jsonResponse_(handleImportCustomers_(session, body));
      case 'createUser':
        return jsonResponse_(handleCreateUser_(session, body));
      case 'getUsers':
        return jsonResponse_(handleGetUsers_(session));
      default:
        return jsonResponse_({ ok: false, error: 'Action tidak dikenal: ' + action });
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Server error: ' + (err && err.message ? err.message : String(err))
    });
  }
}

// ============================================================================
// HANDLERS
// ============================================================================

function handleLogin_(body) {
  var username = String(body.username || '').trim().toLowerCase();
  var password = String(body.password || '');

  if (!username || !password) {
    return { ok: false, error: 'Username dan password wajib diisi.' };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shUsers = ss.getSheetByName(SHEET_USERS);
  if (!shUsers) {
    return { ok: false, error: 'Sheet USERS belum ada. Jalankan setupSpreadsheet() terlebih dahulu.' };
  }

  var data = shUsers.getDataRange().getValues();
  var hashedInput = hashPassword_(password);

  for (var i = 1; i < data.length; i++) {
    var rowUser = String(data[i][0] || '').trim().toLowerCase();
    var rowPass = String(data[i][1] || '').trim();
    var rowNama = String(data[i][2] || '').trim();
    var rowRole = String(data[i][3] || 'biller').trim().toLowerCase();
    var rowRayon = String(data[i][4] || '').trim();
    var rowAktif = String(data[i][5] || 'YA').trim().toUpperCase();

    if (rowUser === username) {
      if (rowAktif !== 'YA' && rowAktif !== 'TRUE' && rowAktif !== '1') {
        return { ok: false, error: 'Akun Anda dinonaktifkan. Hubungi Administrator.' };
      }

      // Mendukung hash SHA-256 maupun password teks biasa jika admin input cepat di Sheet
      var valid = (rowPass === hashedInput) || (rowPass === password);
      if (!valid) {
        return { ok: false, error: 'Password salah.' };
      }

      var token = Utilities.getUuid() + '-' + Utilities.getUuid().slice(0, 8);
      var expiresAt = new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString();

      var lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try {
        var shSess = getOrCreateSheet_(ss, SHEET_SESSIONS);
        cleanupExpiredSessions_(shSess);
        shSess.appendRow([token, rowUser, rowNama, rowRole, rowRayon, expiresAt]);
      } finally {
        lock.releaseLock();
      }

      return {
        ok: true,
        token: token,
        user: {
          username: rowUser,
          nama: rowNama,
          role: rowRole,
          rayon: rowRayon
        },
        expiresAt: expiresAt
      };
    }
  }

  return { ok: false, error: 'Username tidak ditemukan.' };
}

function handleLogout_(token) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shSess = ss.getSheetByName(SHEET_SESSIONS);
  if (!shSess) return { ok: true };

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var data = shSess.getDataRange().getValues();
    for (var i = data.length - 1; i >= 1; i--) {
      if (String(data[i][0]) === String(token)) {
        shSess.deleteRow(i + 1);
      }
    }
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/**
 * Mengambil daftar pelanggan (TO).
 * - Admin: melihat semua pelanggan + ringkasan laporan terakhir (termasuk GPS hidden).
 * - Biller: melihat TO miliknya (atau yang petugas_assigned kosong / ALL),
 *   TANPA pernah menerima data gps_input_hidden.
 */
function handleGetCustomers_(session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shPel = ss.getSheetByName(SHEET_PELANGGAN);
  var shLap = ss.getSheetByName(SHEET_LAPORAN);

  if (!shPel) return { ok: false, error: 'Sheet DATA_PELANGGAN tidak ditemukan.' };

  // Peta laporan terakhir per IDPEL
  var reportMap = {};
  if (shLap && shLap.getLastRow() > 1) {
    var lapRows = shLap.getDataRange().getValues();
    for (var r = 1; r < lapRows.length; r++) {
      var lIdpel = String(lapRows[r][2] || '').trim();
      if (!lIdpel) continue;
      var entry = {
        id_laporan: String(lapRows[r][0] || ''),
        waktu_input: formatDateCell_(lapRows[r][1]),
        petugas_username: String(lapRows[r][7] || ''),
        petugas_nama: String(lapRows[r][8] || ''),
        status_serah: String(lapRows[r][9] || ''),
        keterangan: String(lapRows[r][10] || ''),
        foto_eviden_url: String(lapRows[r][11] || ''),
        foto_rumah_url: String(lapRows[r][12] || '')
      };
      // KEAMANAN: GPS input aktual HANYA dimasukkan jika role === 'admin'
      if (session.role === 'admin') {
        entry.gps_input_hidden = String(lapRows[r][14] || '');
        entry.akurasi_gps_m = Number(lapRows[r][15]) || null;
        entry.jarak_dari_pelanggan_m = lapRows[r][16] !== '' ? Number(lapRows[r][16]) : null;
      }
      reportMap[lIdpel] = entry;
    }
  }

  var rows = shPel.getDataRange().getValues();
  var list = [];

  for (var i = 1; i < rows.length; i++) {
    var idpel = String(rows[i][0] || '').trim();
    if (!idpel) continue;

    var assigned = String(rows[i][9] || '').trim().toLowerCase();
    // Filter khusus biller: hanya tampilkan TO yang ditugaskan ke biller tsb atau umum (kosong/all)
    if (session.role !== 'admin') {
      if (assigned && assigned !== 'all' && assigned !== session.username) {
        continue;
      }
    }

    var latestRep = reportMap[idpel] || null;
    var statusRaw = String(rows[i][10] || '').trim().toUpperCase();
    var isDone = (statusRaw === 'SUDAH') || (latestRep !== null);

    list.push({
      idpel: idpel,
      nama: String(rows[i][1] || ''),
      tarif: String(rows[i][2] || ''),
      daya: Number(rows[i][3]) || 0,
      alamat: String(rows[i][4] || ''),
      lat: parseCoord_(rows[i][5]),
      lng: parseCoord_(rows[i][6]),
      foto_kwh: String(rows[i][7] || ''),
      foto_bangunan: String(rows[i][8] || ''),
      petugas_assigned: assigned,
      status: isDone ? 'SUDAH' : 'BELUM',
      updated_at: formatDateCell_(rows[i][11]),
      eviden: latestRep
    });
  }

  return {
    ok: true,
    customers: list,
    serverTime: new Date().toISOString()
  };
}

/**
 * Menyimpan hasil input eviden dari biller / admin.
 * Menggunakan LockService agar aman saat banyak biller submit bersamaan.
 */
function handleSubmitEviden_(session, body) {
  var idpel = String(body.idpel || '').trim();
  var statusSerah = String(body.status_serah || '').trim();
  var keterangan = String(body.keterangan || '').trim();
  var fotoEvidenBase64 = body.foto_eviden_base64 || '';
  var fotoRumahBase64 = body.foto_rumah_base64 || '';

  // Koordinat tersembunyi saat input (hanya disimpan ke server, tidak ditampilkan ke biller)
  var inputLat = parseCoord_(body.hidden_lat);
  var inputLng = parseCoord_(body.hidden_lng);
  var akurasiM = Number(body.hidden_accuracy) || '';

  if (!idpel) return { ok: false, error: 'IDPEL wajib ada.' };
  if (!statusSerah) return { ok: false, error: 'Pilihan status serah surat wajib dipilih.' };
  if (!fotoEvidenBase64) return { ok: false, error: 'Foto eviden antar surat wajib diunggah.' };
  if (!fotoRumahBase64) return { ok: false, error: 'Foto rumah wajib diunggah.' };

  // Upload foto ke Google Drive DI LUAR lock agar tidak menahan antrean biller lain!
  var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  var fotoEvidenUrl = saveBase64PhotoToDrive_(fotoEvidenBase64, idpel + '_EVIDEN_' + stamp + '.jpg');
  var fotoRumahUrl = saveBase64PhotoToDrive_(fotoRumahBase64, idpel + '_RUMAH_' + stamp + '.jpg');

  var lock = LockService.getScriptLock();
  try {
    // Tunggu maksimal 25 detik jika sedang padat
    lock.waitLock(25000);
  } catch (e) {
    return {
      ok: false,
      code: 'BUSY',
      error: 'Server sedang sibuk menerima input biller lain. Data aman di antrean HP, silakan kirim ulang.'
    };
  }

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shPel = ss.getSheetByName(SHEET_PELANGGAN);
    var shLap = ss.getSheetByName(SHEET_LAPORAN);

    var pelRows = shPel.getDataRange().getValues();
    var foundRowIdx = -1;
    var cust = null;

    for (var i = 1; i < pelRows.length; i++) {
      if (String(pelRows[i][0] || '').trim() === idpel) {
        foundRowIdx = i + 1;
        cust = {
          nama: String(pelRows[i][1] || ''),
          tarif: String(pelRows[i][2] || ''),
          daya: Number(pelRows[i][3]) || 0,
          alamat: String(pelRows[i][4] || ''),
          lat: parseCoord_(pelRows[i][5]),
          lng: parseCoord_(pelRows[i][6])
        };
        break;
      }
    }

    if (foundRowIdx === -1) {
      return { ok: false, error: 'IDPEL ' + idpel + ' tidak ditemukan di DATA_PELANGGAN.' };
    }

    var now = new Date();
    var waktuStr = Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    var idLaporan = 'LAP-' + Utilities.formatDate(now, 'Asia/Jakarta', 'yyyyMMdd-HHmmss') + '-' + idpel.slice(-4);

    var gpsPelStr = (cust.lat !== null && cust.lng !== null) ? (cust.lat + ',' + cust.lng) : '';
    var gpsHiddenStr = (inputLat !== null && inputLng !== null) ? (inputLat + ',' + inputLng) : '';
    var jarakM = '';
    if (cust.lat !== null && cust.lng !== null && inputLat !== null && inputLng !== null) {
      jarakM = Math.round(haversineMeters_(cust.lat, cust.lng, inputLat, inputLng));
    }

    shLap.appendRow([
      idLaporan,
      waktuStr,
      idpel,
      cust.nama,
      cust.tarif,
      cust.daya,
      cust.alamat,
      session.username,
      session.nama,
      statusSerah,
      keterangan,
      fotoEvidenUrl,
      fotoRumahUrl,
      gpsPelStr,
      gpsHiddenStr,
      akurasiM,
      jarakM
    ]);

    // Update status di DATA_PELANGGAN menjadi SUDAH
    shPel.getRange(foundRowIdx, 11).setValue('SUDAH');
    shPel.getRange(foundRowIdx, 12).setValue(waktuStr);

    // Response untuk client: JANGAN kirim gps_input_hidden ke biller!
    var resultEviden = {
      id_laporan: idLaporan,
      waktu_input: waktuStr,
      petugas_username: session.username,
      petugas_nama: session.nama,
      status_serah: statusSerah,
      keterangan: keterangan,
      foto_eviden_url: fotoEvidenUrl,
      foto_rumah_url: fotoRumahUrl
    };

    if (session.role === 'admin') {
      resultEviden.gps_input_hidden = gpsHiddenStr;
      resultEviden.akurasi_gps_m = akurasiM;
      resultEviden.jarak_dari_pelanggan_m = jarakM;
    }

    return {
      ok: true,
      message: 'Eviden berhasil disimpan!',
      idpel: idpel,
      eviden: resultEviden
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Mengambil seluruh laporan eviden (KHUSUS ADMIN).
 * Menampilkan gps_input_hidden dan selisih jarak dari rumah pelanggan.
 */
function handleGetReports_(session) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Administrator yang dapat mengakses laporan lengkap.' };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shLap = ss.getSheetByName(SHEET_LAPORAN);
  if (!shLap || shLap.getLastRow() <= 1) {
    return { ok: true, reports: [] };
  }

  var rows = shLap.getDataRange().getValues();
  var reports = [];
  for (var i = rows.length - 1; i >= 1; i--) {
    reports.push({
      id_laporan: String(rows[i][0] || ''),
      waktu_input: formatDateCell_(rows[i][1]),
      idpel: String(rows[i][2] || ''),
      nama: String(rows[i][3] || ''),
      tarif: String(rows[i][4] || ''),
      daya: Number(rows[i][5]) || 0,
      alamat: String(rows[i][6] || ''),
      petugas_username: String(rows[i][7] || ''),
      petugas_nama: String(rows[i][8] || ''),
      status_serah: String(rows[i][9] || ''),
      keterangan: String(rows[i][10] || ''),
      foto_eviden_url: String(rows[i][11] || ''),
      foto_rumah_url: String(rows[i][12] || ''),
      gps_pelanggan: String(rows[i][13] || ''),
      gps_input_hidden: String(rows[i][14] || ''),
      akurasi_gps_m: rows[i][15] !== '' ? Number(rows[i][15]) : null,
      jarak_dari_pelanggan_m: rows[i][16] !== '' ? Number(rows[i][16]) : null
    });
  }

  return { ok: true, reports: reports };
}

/**
 * Import data TO pelanggan (KHUSUS ADMIN).
 */
function handleImportCustomers_(session, body) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Administrator yang dapat menambah data TO.' };
  }

  var items = body.customers || [];
  if (!items.length) return { ok: false, error: 'Data pelanggan kosong.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shPel = ss.getSheetByName(SHEET_PELANGGAN);
    var existing = shPel.getDataRange().getValues();
    var existingIds = {};
    for (var i = 1; i < existing.length; i++) {
      existingIds[String(existing[i][0] || '').trim()] = true;
    }

    var toAppend = [];
    var skipped = 0;
    for (var j = 0; j < items.length; j++) {
      var c = items[j];
      var idpel = String(c.idpel || '').trim();
      if (!idpel || existingIds[idpel]) {
        skipped++;
        continue;
      }
      existingIds[idpel] = true;
      toAppend.push([
        idpel,
        String(c.nama || '').trim(),
        String(c.tarif || '').trim(),
        Number(c.daya) || 0,
        String(c.alamat || '').trim(),
        parseCoord_(c.lat) || '',
        parseCoord_(c.lng) || '',
        String(c.foto_kwh || '').trim(),
        String(c.foto_bangunan || '').trim(),
        String(c.petugas_assigned || '').trim().toLowerCase(),
        'BELUM',
        ''
      ]);
    }

    if (toAppend.length > 0) {
      shPel.getRange(shPel.getLastRow() + 1, 1, toAppend.length, 12).setValues(toAppend);
    }

    return {
      ok: true,
      added: toAppend.length,
      skipped: skipped
    };
  } finally {
    lock.releaseLock();
  }
}

function handleGetUsers_(session) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Admin.' };
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shUsers = ss.getSheetByName(SHEET_USERS);
  var rows = shUsers.getDataRange().getValues();
  var users = [];
  for (var i = 1; i < rows.length; i++) {
    users.push({
      username: String(rows[i][0] || '').trim(),
      nama: String(rows[i][2] || '').trim(),
      role: String(rows[i][3] || 'biller').trim().toLowerCase(),
      rayon: String(rows[i][4] || '').trim(),
      aktif: String(rows[i][5] || 'YA').trim().toUpperCase()
    });
  }
  return { ok: true, users: users };
}

function handleCreateUser_(session, body) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Admin.' };
  }
  var username = String(body.username || '').trim().toLowerCase();
  var password = String(body.password || '').trim();
  var nama = String(body.nama || '').trim();
  var role = String(body.role || 'biller').trim().toLowerCase();
  var rayon = String(body.rayon || '').trim();

  if (!username || !password || !nama) {
    return { ok: false, error: 'Username, password, dan nama petugas wajib diisi.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shUsers = ss.getSheetByName(SHEET_USERS);
    var rows = shUsers.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim().toLowerCase() === username) {
        return { ok: false, error: 'Username sudah terdaftar.' };
      }
    }
    shUsers.appendRow([username, hashPassword_(password), nama, role, rayon, 'YA']);
    return { ok: true, message: 'User berhasil ditambahkan.' };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// UTILITIES
// ============================================================================

function verifySession_(token) {
  if (!token) return null;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shSess = ss.getSheetByName(SHEET_SESSIONS);
  if (!shSess || shSess.getLastRow() <= 1) return null;

  var rows = shSess.getDataRange().getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]) === String(token)) {
      var exp = new Date(rows[i][5]).getTime();
      if (isNaN(exp) || exp < now) {
        return null;
      }
      return {
        token: String(rows[i][0]),
        username: String(rows[i][1]),
        nama: String(rows[i][2]),
        role: String(rows[i][3]),
        rayon: String(rows[i][4])
      };
    }
  }
  return null;
}

function cleanupExpiredSessions_(shSess) {
  var rows = shSess.getDataRange().getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 1; i--) {
    var exp = new Date(rows[i][5]).getTime();
    if (!isNaN(exp) && exp < now) {
      shSess.deleteRow(i + 1);
    }
  }
}

function hashPassword_(plain) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(plain), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function saveBase64PhotoToDrive_(dataUrl, fileName) {
  var parts = String(dataUrl).split(',');
  var base64Data = parts.length > 1 ? parts[1] : parts[0];
  var mimeMatch = parts[0].match(/data:(.*?);base64/);
  var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  var decoded = Utilities.base64Decode(base64Data);
  var blob = Utilities.newBlob(decoded, mimeType, fileName);

  var monthFolder = getOrCreateMonthFolder_();
  var file = monthFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Gunakan link thumbnail/uc agar bisa tampil di tag <img> laporan Admin
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
}

function getOrCreateRootFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_ROOT_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_ROOT_FOLDER_NAME);
}

function getOrCreateMonthFolder_() {
  var root = getOrCreateRootFolder_();
  var ym = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  var sub = root.getFoldersByName(ym);
  if (sub.hasNext()) return sub.next();
  return root.createFolder(ym);
}

function getOrCreateSheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  return sh ? sh : ss.insertSheet(name);
}

function formatHeader_(sheet, bgHex) {
  var range = sheet.getRange(1, 1, 1, sheet.getLastColumn());
  range.setBackground(bgHex).setFontColor('#ffffff').setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function parseCoord_(val) {
  if (val === null || val === undefined || val === '') return null;
  var num = Number(String(val).replace(',', '.').trim());
  return isNaN(num) ? null : num;
}

function formatDateCell_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val);
}

function haversineMeters_(lat1, lon1, lat2, lon2) {
  var R = 6371000;
  var dLat = (lat2 - lat1) * Math.PI / 180;
  var dLon = (lon2 - lon1) * Math.PI / 180;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
