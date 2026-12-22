/**
 * ============================================================================
 * BUAS (BUKTI ANTAR SURAT) - BACKEND GOOGLE APPS SCRIPT
 * Database: Google Spreadsheet + Google Drive
 * ============================================================================
 * Kolom DATA_PELANGGAN (Master TO):
 * unit | idpel | nama | tarif | daya | alamat | lat | lng |
 * foto_kwh | foto_bangunan | jam_nyala | pemakaian_kwh |
 * petugas_assigned | status | updated_at
 *
 * CARA SETUP / RESET:
 * 1. Paste kode ini ke Kode.gs -> Simpan (Ctrl+S).
 * 2. Jalankan `setupSpreadsheet` (atau `resetAndSetupSpreadsheet` jika
 *    sebelumnya sudah ada sheet lama tanpa kolom jam_nyala & pemakaian_kwh).
 * 3. URL deployment /exec tetap sama (atau klik Terapkan -> Kelola deployment
 *    -> Edit -> Versi baru -> Terapkan).
 */

var SHEET_USERS = 'USERS';
var SHEET_PELANGGAN = 'DATA_PELANGGAN';
var SHEET_LAPORAN = 'LAPORAN_EVIDEN';
var SHEET_SESSIONS = 'SESSIONS';
var DRIVE_ROOT_FOLDER_NAME = 'EVIDEN_BILLER_PLN';
var SESSION_HOURS = 16;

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
      'unit',
      'aktif'
    ]);
    formatHeader_(shUsers, '#0b3b4e');

    shUsers.appendRow(['admin', hashPassword_('admin123'), 'Administrator', 'admin', 'ALL', 'YA']);
    shUsers.appendRow(['biller1', hashPassword_('123456'), 'Asep Suryana', 'biller', 'ULP TANJUNG KARANG', 'YA']);
    shUsers.appendRow(['biller2', hashPassword_('123456'), 'Budi Santoso', 'biller', 'ULP TELUK BETUNG', 'YA']);
  }

  // 2. Sheet DATA_PELANGGAN (Master TO lengkap dengan Jam Nyala & Pemakaian kWh)
  var shPel = getOrCreateSheet_(ss, SHEET_PELANGGAN);
  if (shPel.getLastRow() === 0) {
    shPel.appendRow([
      'unit',
      'idpel',
      'nama',
      'tarif',
      'daya',
      'alamat',
      'lat',
      'lng',
      'foto_kwh',
      'foto_bangunan',
      'jam_nyala',
      'pemakaian_kwh',
      'petugas_assigned',
      'status',
      'updated_at'
    ]);
    formatHeader_(shPel, '#0b3b4e');

    shPel.appendRow([
      'ULP TANJUNG KARANG', '531001234501', 'H. Dedi Mulyadi', 'R1', 1300,
      'Jl. Radin Intan No. 12, Tanjung Karang', -5.417520, 105.258310,
      '', '', 142.5, 185, 'biller1', 'BELUM', ''
    ]);
    shPel.appendRow([
      'ULP TANJUNG KARANG', '531001234502', 'Siti Aminah', 'R1M', 900,
      'Jl. Kartini No. 45, Tanjung Karang', -5.414820, 105.255910,
      '', '', 98.2, 88, 'biller1', 'BELUM', ''
    ]);
    shPel.appendRow([
      'ULP TELUK BETUNG', '531001234503', 'Toko Makmur Jaya', 'B1', 2200,
      'Jl. Ikan Hiu No. 88, Teluk Betung', -5.444230, 105.262420,
      '', '', 215.0, 473, 'biller2', 'BELUM', ''
    ]);
  }

  // 3. Sheet LAPORAN_EVIDEN
  var shLap = getOrCreateSheet_(ss, SHEET_LAPORAN);
  if (shLap.getLastRow() === 0) {
    shLap.appendRow([
      'id_laporan',
      'waktu_input',
      'unit',
      'idpel',
      'nama',
      'tarif',
      'daya',
      'alamat',
      'jam_nyala',
      'pemakaian_kwh',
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
    formatHeader_(shLap, '#006b8f');
  }

  // 4. Sheet SESSIONS
  var shSess = getOrCreateSheet_(ss, SHEET_SESSIONS);
  if (shSess.getLastRow() === 0) {
    shSess.appendRow(['token', 'username', 'nama_petugas', 'role', 'unit', 'expires_at']);
    formatHeader_(shSess, '#334155');
    shSess.hideSheet();
  }

  var folder = getOrCreateRootFolder_();
  Logger.log('Setup selesai! Folder Drive: ' + folder.getUrl());
}

function resetAndSetupSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var names = [SHEET_USERS, SHEET_PELANGGAN, SHEET_LAPORAN, SHEET_SESSIONS];
  for (var i = 0; i < names.length; i++) {
    var sh = ss.getSheetByName(names[i]);
    if (sh) sh.clear();
  }
  setupSpreadsheet();
}

function generatePasswordHashDemo() {
  var plain = 'passwordBaru123';
  Logger.log('Hash untuk "' + plain + '": ' + hashPassword_(plain));
}

// ============================================================================
// HTTP ENTRY POINTS
// ============================================================================

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'ping';
  if (action === 'ping') {
    return jsonResponse_({
      ok: true,
      service: 'BUAS API (Google Sheets + Unit + Jam Nyala + kWh)',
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
    var rowUnit = String(data[i][4] || 'ALL').trim();
    var rowAktif = String(data[i][5] || 'YA').trim().toUpperCase();

    if (rowUser === username) {
      if (rowAktif !== 'YA' && rowAktif !== 'TRUE' && rowAktif !== '1') {
        return { ok: false, error: 'Akun Anda dinonaktifkan. Hubungi Administrator.' };
      }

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
        shSess.appendRow([token, rowUser, rowNama, rowRole, rowUnit, expiresAt]);
      } finally {
        lock.releaseLock();
      }

      return {
        ok: true,
        token: token,
        user: { username: rowUser, nama: rowNama, role: rowRole, unit: rowUnit },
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

function handleGetCustomers_(session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shPel = ss.getSheetByName(SHEET_PELANGGAN);
  var shLap = ss.getSheetByName(SHEET_LAPORAN);

  if (!shPel) return { ok: false, error: 'Sheet DATA_PELANGGAN tidak ditemukan.' };

  var reportMap = {};
  if (shLap && shLap.getLastRow() > 1) {
    var lapRows = shLap.getDataRange().getValues();
    for (var r = 1; r < lapRows.length; r++) {
      var lIdpel = String(lapRows[r][3] || '').trim();
      if (!lIdpel) continue;
      var entry = {
        id_laporan: String(lapRows[r][0] || ''),
        waktu_input: formatDateCell_(lapRows[r][1]),
        unit: String(lapRows[r][2] || '').trim(),
        petugas_username: String(lapRows[r][10] || ''),
        petugas_nama: String(lapRows[r][11] || ''),
        status_serah: String(lapRows[r][12] || ''),
        keterangan: String(lapRows[r][13] || ''),
        foto_eviden_url: String(lapRows[r][14] || ''),
        foto_rumah_url: String(lapRows[r][15] || '')
      };
      if (session.role === 'admin') {
        entry.gps_input_hidden = String(lapRows[r][17] || '');
        entry.akurasi_gps_m = Number(lapRows[r][18]) || null;
        entry.jarak_dari_pelanggan_m = lapRows[r][19] !== '' ? Number(lapRows[r][19]) : null;
      }
      reportMap[lIdpel] = entry;
    }
  }

  var rows = shPel.getDataRange().getValues();
  var list = [];
  var unitSet = {};
  var sessUnitUpper = String(session.unit || '').trim().toUpperCase();

  for (var i = 1; i < rows.length; i++) {
    var unit = String(rows[i][0] || '').trim();
    var idpel = String(rows[i][1] || '').trim();
    if (!idpel) continue;

    var assigned = String(rows[i][12] || '').trim().toLowerCase();

    if (session.role !== 'admin') {
      if (sessUnitUpper && sessUnitUpper !== 'ALL' && unit && unit.toUpperCase() !== sessUnitUpper) {
        continue;
      }
      if (assigned && assigned !== 'all' && assigned !== session.username) {
        continue;
      }
    }

    if (unit) unitSet[unit] = true;

    var latestRep = reportMap[idpel] || null;
    var statusRaw = String(rows[i][13] || '').trim().toUpperCase();
    var isDone = (statusRaw === 'SUDAH') || (latestRep !== null);

    list.push({
      unit: unit,
      idpel: idpel,
      nama: String(rows[i][2] || ''),
      tarif: String(rows[i][3] || ''),
      daya: Number(rows[i][4]) || 0,
      alamat: String(rows[i][5] || ''),
      lat: parseCoord_(rows[i][6]),
      lng: parseCoord_(rows[i][7]),
      foto_kwh: String(rows[i][8] || ''),
      foto_bangunan: String(rows[i][9] || ''),
      jam_nyala: rows[i][10] !== '' && rows[i][10] !== null ? rows[i][10] : '',
      pemakaian_kwh: rows[i][11] !== '' && rows[i][11] !== null ? rows[i][11] : '',
      petugas_assigned: assigned,
      status: isDone ? 'SUDAH' : 'BELUM',
      updated_at: formatDateCell_(rows[i][14]),
      eviden: latestRep
    });
  }

  return {
    ok: true,
    units: Object.keys(unitSet).sort(),
    customers: list,
    serverTime: new Date().toISOString()
  };
}

function handleSubmitEviden_(session, body) {
  var idpel = String(body.idpel || '').trim();
  var statusSerah = String(body.status_serah || '').trim();
  var keterangan = String(body.keterangan || '').trim();
  var fotoEvidenBase64 = body.foto_eviden_base64 || '';
  var fotoRumahBase64 = body.foto_rumah_base64 || '';

  var inputLat = parseCoord_(body.hidden_lat);
  var inputLng = parseCoord_(body.hidden_lng);
  var akurasiM = Number(body.hidden_accuracy) || '';

  if (!idpel) return { ok: false, error: 'IDPEL wajib ada.' };
  if (!statusSerah) return { ok: false, error: 'Pilihan status serah surat wajib dipilih.' };
  if (!fotoEvidenBase64) return { ok: false, error: 'Foto eviden antar surat wajib diunggah.' };
  if (!fotoRumahBase64) return { ok: false, error: 'Foto rumah wajib diunggah.' };

  var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  var fotoEvidenUrl = saveBase64PhotoToDrive_(fotoEvidenBase64, idpel + '_EVIDEN_' + stamp + '.jpg');
  var fotoRumahUrl = saveBase64PhotoToDrive_(fotoRumahBase64, idpel + '_RUMAH_' + stamp + '.jpg');

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (e) {
    return {
      ok: false,
      code: 'BUSY',
      error: 'Server sedang sibuk. Data aman di antrean HP, silakan kirim ulang.'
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
      if (String(pelRows[i][1] || '').trim() === idpel) {
        foundRowIdx = i + 1;
        cust = {
          unit: String(pelRows[i][0] || '').trim(),
          nama: String(pelRows[i][2] || ''),
          tarif: String(pelRows[i][3] || ''),
          daya: Number(pelRows[i][4]) || 0,
          alamat: String(pelRows[i][5] || ''),
          lat: parseCoord_(pelRows[i][6]),
          lng: parseCoord_(pelRows[i][7]),
          jam_nyala: pelRows[i][10] !== '' && pelRows[i][10] !== null ? pelRows[i][10] : '',
          pemakaian_kwh: pelRows[i][11] !== '' && pelRows[i][11] !== null ? pelRows[i][11] : ''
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
      cust.unit,
      idpel,
      cust.nama,
      cust.tarif,
      cust.daya,
      cust.alamat,
      cust.jam_nyala,
      cust.pemakaian_kwh,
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

    // Update status (kolom 14) & updated_at (kolom 15)
    shPel.getRange(foundRowIdx, 14).setValue('SUDAH');
    shPel.getRange(foundRowIdx, 15).setValue(waktuStr);

    var resultEviden = {
      id_laporan: idLaporan,
      waktu_input: waktuStr,
      unit: cust.unit,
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
      unit: String(rows[i][2] || '').trim(),
      idpel: String(rows[i][3] || ''),
      nama: String(rows[i][4] || ''),
      tarif: String(rows[i][5] || ''),
      daya: Number(rows[i][6]) || 0,
      alamat: String(rows[i][7] || ''),
      jam_nyala: rows[i][8] !== '' && rows[i][8] !== null ? rows[i][8] : '',
      pemakaian_kwh: rows[i][9] !== '' && rows[i][9] !== null ? rows[i][9] : '',
      petugas_username: String(rows[i][10] || ''),
      petugas_nama: String(rows[i][11] || ''),
      status_serah: String(rows[i][12] || ''),
      keterangan: String(rows[i][13] || ''),
      foto_eviden_url: String(rows[i][14] || ''),
      foto_rumah_url: String(rows[i][15] || ''),
      gps_pelanggan: String(rows[i][16] || ''),
      gps_input_hidden: String(rows[i][17] || ''),
      akurasi_gps_m: rows[i][18] !== '' ? Number(rows[i][18]) : null,
      jarak_dari_pelanggan_m: rows[i][19] !== '' ? Number(rows[i][19]) : null
    });
  }

  return { ok: true, reports: reports };
}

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
      existingIds[String(existing[i][1] || '').trim()] = true;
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
        String(c.unit || '').trim(),
        idpel,
        String(c.nama || '').trim(),
        String(c.tarif || '').trim(),
        Number(c.daya) || 0,
        String(c.alamat || '').trim(),
        parseCoord_(c.lat) || '',
        parseCoord_(c.lng) || '',
        String(c.foto_kwh || '').trim(),
        String(c.foto_bangunan || '').trim(),
        c.jam_nyala !== undefined && c.jam_nyala !== null ? c.jam_nyala : '',
        c.pemakaian_kwh !== undefined && c.pemakaian_kwh !== null ? c.pemakaian_kwh : '',
        String(c.petugas_assigned || '').trim().toLowerCase(),
        'BELUM',
        ''
      ]);
    }

    if (toAppend.length > 0) {
      shPel.getRange(shPel.getLastRow() + 1, 1, toAppend.length, 15).setValues(toAppend);
    }

    return { ok: true, added: toAppend.length, skipped: skipped };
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
      unit: String(rows[i][4] || 'ALL').trim(),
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
  var unit = String(body.unit || 'ALL').trim();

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
    shUsers.appendRow([username, hashPassword_(password), nama, role, unit, 'YA']);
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
      if (isNaN(exp) || exp < now) return null;
      return {
        token: String(rows[i][0]),
        username: String(rows[i][1]),
        nama: String(rows[i][2]),
        role: String(rows[i][3]),
        unit: String(rows[i][4])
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
