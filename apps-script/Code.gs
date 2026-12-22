/**
 * ============================================================================
 * BUAS (APLIKASI BUKTI ANTAR SURAT) - BACKEND GOOGLE APPS SCRIPT
 * Database: Google Spreadsheet + Google Drive
 * ============================================================================
 * Status TO:
 * - BELUM  -> Pin Merah di Peta
 * - ULANG  -> Pin HITAM di Peta (Admin tandai Periksa Ulang; saat biller input
 *             kembali, data masuk sebagai BARIS BARU tanpa menimpa data lama!)
 * - SUDAH  -> Pin Hijau di Peta
 *
 * FUNGSI PENTING DI TOOLBAR APPS SCRIPT:
 * - setupSpreadsheet()            -> Setup awal dari Spreadsheet kosong.
 * - migrateAddColumns()           -> Tambahkan kolom baru (jam_nyala,
 *                                    pemakaian_kwh, catatan_admin, kunjungan_ke)
 *                                    TANPA menghapus data lama Anda!
 * - syncMasterPhotosFromDrive()   -> Cocokkan file foto ACMT di folder Drive
 *                                    `EVIDEN_BILLER_PLN / FOTO_MASTER_TO` ke
 *                                    kolom foto_kwh & foto_bangunan otomatis!
 */

var SHEET_USERS = 'USERS';
var SHEET_PELANGGAN = 'DATA_PELANGGAN';
var SHEET_LAPORAN = 'LAPORAN_EVIDEN';
var SHEET_SESSIONS = 'SESSIONS';
var DRIVE_ROOT_FOLDER_NAME = 'EVIDEN_BILLER_PLN';
var DRIVE_MASTER_PHOTO_FOLDER = 'FOTO_MASTER_TO';
var SESSION_HOURS = 16;

function setupSpreadsheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Sheet USERS (bersih: hanya menyisakan akun Admin; biller ditambah oleh Admin)
  var shUsers = getOrCreateSheet_(ss, SHEET_USERS);
  if (shUsers.getLastRow() === 0) {
    shUsers.appendRow(['username', 'password_hash', 'nama_petugas', 'role', 'unit', 'aktif']);
    formatHeader_(shUsers, '#004764');
    shUsers.appendRow(['admin', hashPassword_('admin123'), 'Administrator', 'admin', 'ALL', 'YA']);
  }

  // 2. Sheet DATA_PELANGGAN (bersih: hanya header, siap diisi Master TO asli)
  var shPel = getOrCreateSheet_(ss, SHEET_PELANGGAN);
  if (shPel.getLastRow() === 0) {
    shPel.appendRow([
      'unit', 'idpel', 'nama', 'tarif', 'daya', 'alamat',
      'lat', 'lng', 'foto_kwh', 'foto_bangunan',
      'jam_nyala', 'pemakaian_kwh',
      'petugas_assigned', 'status', 'catatan_admin', 'updated_at'
    ]);
    formatHeader_(shPel, '#004764');
  }

  // 3. Sheet LAPORAN_EVIDEN (Append-only: data lama TIDAK pernah ditimpa!)
  var shLap = getOrCreateSheet_(ss, SHEET_LAPORAN);
  if (shLap.getLastRow() === 0) {
    shLap.appendRow([
      'id_laporan', 'waktu_input', 'kunjungan_ke', 'unit', 'idpel', 'nama', 'tarif', 'daya', 'alamat',
      'jam_nyala', 'pemakaian_kwh', 'petugas_username', 'petugas_nama',
      'status_serah', 'keterangan', 'foto_eviden_url', 'foto_rumah_url',
      'gps_pelanggan', 'gps_input_hidden', 'akurasi_gps_m', 'jarak_dari_pelanggan_m'
    ]);
    formatHeader_(shLap, '#005b7f');
  }

  // 4. Sheet SESSIONS (1 biller = 1 sesi aktif + tracking perangkat & waktu login)
  var shSess = getOrCreateSheet_(ss, SHEET_SESSIONS);
  if (shSess.getLastRow() === 0) {
    shSess.appendRow(['token', 'username', 'nama_petugas', 'role', 'unit', 'expires_at', 'login_at', 'device_info']);
    formatHeader_(shSess, '#334155');
    shSess.hideSheet();
  }

  var root = getOrCreateRootFolder_();
  var masterPhotoFolder = getOrCreateMasterPhotoFolder_();
  Logger.log('Setup selesai! Folder Eviden: ' + root.getUrl() + ' | Folder Foto Master: ' + masterPhotoFolder.getUrl());
}

/**
 * AMAN UNTUK DATA LAMA:
 * Menambahkan kolom baru (jam_nyala, pemakaian_kwh, catatan_admin, kunjungan_ke)
 * ke sheet yang sudah terisi data TANPA menghapus baris Anda.
 */
function migrateAddColumns() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var shPel = ss.getSheetByName(SHEET_PELANGGAN);
  if (shPel && shPel.getLastRow() >= 1) {
    ensureColumnsByName_(shPel, ['jam_nyala', 'pemakaian_kwh', 'catatan_admin'], '#004764');
  }

  var shLap = ss.getSheetByName(SHEET_LAPORAN);
  if (shLap && shLap.getLastRow() >= 1) {
    ensureColumnsByName_(shLap, ['jam_nyala', 'pemakaian_kwh', 'kunjungan_ke'], '#005b7f');
  }

  var masterFolder = getOrCreateMasterPhotoFolder_();
  Logger.log('Migrasi kolom selesai! Data lama tetap aman. Folder Foto Master: ' + masterFolder.getUrl());
}

function syncMasterPhotosFromDrive() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shPel = ss.getSheetByName(SHEET_PELANGGAN);
  if (!shPel || shPel.getLastRow() <= 1) {
    Logger.log('DATA_PELANGGAN masih kosong.');
    return;
  }

  var folder = getOrCreateMasterPhotoFolder_();
  var files = folder.getFiles();
  var kwhMap = {};
  var bgnMap = {};

  while (files.hasNext()) {
    var f = files.next();
    var name = f.getName();
    var match = name.match(/(\d{10,15})/);
    if (!match) continue;
    var idpel = match[1];
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var url = 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w1000';
    var lower = name.toLowerCase();
    if (lower.indexOf('bangunan') !== -1 || lower.indexOf('rumah') !== -1 || lower.indexOf('bgn') !== -1) {
      bgnMap[idpel] = url;
    } else {
      kwhMap[idpel] = url;
    }
  }

  var hm = getHeaderMap_(shPel);
  var rows = shPel.getDataRange().getValues();
  var updated = 0;

  for (var i = 1; i < rows.length; i++) {
    var id = String(cell_(rows[i], hm.idpel) || '').trim();
    if (!id) continue;
    if (kwhMap[id] && hm.foto_kwh >= 0) {
      shPel.getRange(i + 1, hm.foto_kwh + 1).setValue(kwhMap[id]);
      updated++;
    }
    if (bgnMap[id] && hm.foto_bangunan >= 0) {
      shPel.getRange(i + 1, hm.foto_bangunan + 1).setValue(bgnMap[id]);
      updated++;
    }
  }

  Logger.log('Sinkronisasi selesai! Total link foto master terpasang: ' + updated);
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

// ============================================================================
// HTTP ENTRY POINTS
// ============================================================================

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'ping';
  if (action === 'ping') {
    return jsonResponse_({
      ok: true,
      service: 'BUAS API v2.3 (Status ULANG Hitam + Append-Only History)',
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
      case 'deleteEviden':
        return jsonResponse_(handleDeleteEviden_(session, body));
      case 'getReports':
        return jsonResponse_(handleGetReports_(session));
      case 'importCustomers':
        return jsonResponse_(handleImportCustomers_(session, body));
      case 'resetCustomerStatus':
        return jsonResponse_(handleResetCustomerStatus_(session, body));
      case 'uploadMasterPhoto':
        return jsonResponse_(handleUploadMasterPhoto_(session, body));
      case 'createUser':
        return jsonResponse_(handleCreateUser_(session, body));
      case 'getUsers':
        return jsonResponse_(handleGetUsers_(session));
      case 'forceLogoutUser':
        return jsonResponse_(handleForceLogoutUser_(session, body));
      case 'toggleUserActive':
        return jsonResponse_(handleToggleUserActive_(session, body));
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
  if (!username || !password) return { ok: false, error: 'Username dan password wajib diisi.' };

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shUsers = ss.getSheetByName(SHEET_USERS);
  if (!shUsers) return { ok: false, error: 'Sheet USERS belum ada. Jalankan setupSpreadsheet() terlebih dahulu.' };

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
      if (!valid) return { ok: false, error: 'Password salah.' };

      var token = Utilities.getUuid() + '-' + Utilities.getUuid().slice(0, 8);
      var expiresAt = new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString();
      var loginAt = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
      var deviceInfo = String(body.device_info || 'Browser').slice(0, 80);

      var lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try {
        var shSess = getOrCreateSheet_(ss, SHEET_SESSIONS);
        ensureColumnsByName_(shSess, ['login_at', 'device_info'], '#334155');
        cleanupExpiredSessions_(shSess);

        // ATURAN 1 USER BILLER = 1 PERANGKAT AKTIF:
        // Hapus semua sesi aktif lama milik biller ini sehingga tidak bisa dipakai 2 HP bersamaan!
        if (rowRole !== 'admin') {
          var sRows = shSess.getDataRange().getValues();
          for (var s = sRows.length - 1; s >= 1; s--) {
            if (String(sRows[s][1] || '').trim().toLowerCase() === rowUser) {
              shSess.deleteRow(s + 1);
            }
          }
        }

        shSess.appendRow([token, rowUser, rowNama, rowRole, rowUnit, expiresAt, loginAt, deviceInfo]);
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
      if (String(data[i][0]) === String(token)) shSess.deleteRow(i + 1);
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
  var countMap = {};
  if (shLap && shLap.getLastRow() > 1) {
    var lm = getHeaderMap_(shLap);
    var lapRows = shLap.getDataRange().getValues();
    for (var r = 1; r < lapRows.length; r++) {
      var lIdpel = String(cell_(lapRows[r], lm.idpel) || '').trim();
      if (!lIdpel) continue;
      countMap[lIdpel] = (countMap[lIdpel] || 0) + 1;
      var entry = {
        id_laporan: String(cell_(lapRows[r], lm.id_laporan) || ''),
        waktu_input: formatDateCell_(cell_(lapRows[r], lm.waktu_input)),
        kunjungan_ke: Number(cell_(lapRows[r], lm.kunjungan_ke)) || countMap[lIdpel],
        unit: String(cell_(lapRows[r], lm.unit) || '').trim(),
        petugas_username: String(cell_(lapRows[r], lm.petugas_username) || ''),
        petugas_nama: String(cell_(lapRows[r], lm.petugas_nama) || ''),
        status_serah: String(cell_(lapRows[r], lm.status_serah) || ''),
        keterangan: String(cell_(lapRows[r], lm.keterangan) || ''),
        foto_eviden_url: String(cell_(lapRows[r], lm.foto_eviden_url) || ''),
        foto_rumah_url: String(cell_(lapRows[r], lm.foto_rumah_url) || '')
      };
      if (session.role === 'admin') {
        entry.gps_input_hidden = String(cell_(lapRows[r], lm.gps_input_hidden) || '');
        entry.akurasi_gps_m = Number(cell_(lapRows[r], lm.akurasi_gps_m)) || null;
        var jm = cell_(lapRows[r], lm.jarak_dari_pelanggan_m);
        entry.jarak_dari_pelanggan_m = jm !== '' && jm !== null && jm !== undefined ? Number(jm) : null;
      }
      reportMap[lIdpel] = entry;
    }
  }

  var pm = getHeaderMap_(shPel);
  var rows = shPel.getDataRange().getValues();
  var list = [];
  var unitSet = {};
  var sessUnitUpper = String(session.unit || '').trim().toUpperCase();

  for (var i = 1; i < rows.length; i++) {
    var unit = String(cell_(rows[i], pm.unit) || '').trim();
    var idpel = String(cell_(rows[i], pm.idpel) || '').trim();
    if (!idpel) continue;

    var assigned = String(cell_(rows[i], pm.petugas_assigned) || '').trim().toLowerCase();

    if (session.role !== 'admin') {
      if (sessUnitUpper && sessUnitUpper !== 'ALL' && unit && unit.toUpperCase() !== sessUnitUpper) {
        continue;
      }
      if (assigned && assigned !== 'all' && assigned !== session.username) {
        continue;
      }
    }

    if (unit) unitSet[unit] = true;

    var statusRaw = String(cell_(rows[i], pm.status) || '').trim().toUpperCase();
    var latestRep = reportMap[idpel] || null;

    var normStatus = 'BELUM';
    if (statusRaw === 'ULANG' || statusRaw === 'PERIKSA ULANG') {
      normStatus = 'ULANG';
    } else if (statusRaw === 'SUDAH' || (statusRaw === '' && latestRep !== null)) {
      normStatus = 'SUDAH';
    } else {
      normStatus = 'BELUM';
    }

    var jamNyala = cell_(rows[i], pm.jam_nyala);
    var pemakaianKwh = cell_(rows[i], pm.pemakaian_kwh);
    var catatanAdmin = String(cell_(rows[i], pm.catatan_admin) || '').trim();

    list.push({
      unit: unit,
      idpel: idpel,
      nama: String(cell_(rows[i], pm.nama) || ''),
      tarif: String(cell_(rows[i], pm.tarif) || ''),
      daya: Number(cell_(rows[i], pm.daya)) || 0,
      alamat: String(cell_(rows[i], pm.alamat) || ''),
      lat: parseCoord_(cell_(rows[i], pm.lat)),
      lng: parseCoord_(cell_(rows[i], pm.lng)),
      foto_kwh: String(cell_(rows[i], pm.foto_kwh) || ''),
      foto_bangunan: String(cell_(rows[i], pm.foto_bangunan) || ''),
      jam_nyala: jamNyala !== '' && jamNyala !== null && jamNyala !== undefined ? jamNyala : '',
      pemakaian_kwh: pemakaianKwh !== '' && pemakaianKwh !== null && pemakaianKwh !== undefined ? pemakaianKwh : '',
      petugas_assigned: assigned,
      status: normStatus,
      catatan_admin: catatanAdmin,
      updated_at: formatDateCell_(cell_(rows[i], pm.updated_at)),
      kunjungan_count: countMap[idpel] || 0,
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

/**
 * APPEND-ONLY: Setiap input eviden baru (termasuk dari TO Periksa Ulang / Hitam)
 * selalu menambah BARIS BARU di LAPORAN_EVIDEN tanpa pernah menimpa data lama!
 */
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
  var fotoEvidenUrl = saveBase64PhotoToDrive_(fotoEvidenBase64, idpel + '_EVIDEN_' + stamp + '.jpg', false);
  var fotoRumahUrl = saveBase64PhotoToDrive_(fotoRumahBase64, idpel + '_RUMAH_' + stamp + '.jpg', false);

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

    ensureColumnsByName_(shLap, ['jam_nyala', 'pemakaian_kwh', 'kunjungan_ke'], '#005b7f');

    var pm = getHeaderMap_(shPel);
    var lm = getHeaderMap_(shLap);
    var pelRows = shPel.getDataRange().getValues();
    var foundRowIdx = -1;
    var cust = null;

    for (var i = 1; i < pelRows.length; i++) {
      if (String(cell_(pelRows[i], pm.idpel) || '').trim() === idpel) {
        foundRowIdx = i + 1;
        cust = {
          unit: String(cell_(pelRows[i], pm.unit) || '').trim(),
          nama: String(cell_(pelRows[i], pm.nama) || ''),
          tarif: String(cell_(pelRows[i], pm.tarif) || ''),
          daya: Number(cell_(pelRows[i], pm.daya)) || 0,
          alamat: String(cell_(pelRows[i], pm.alamat) || ''),
          lat: parseCoord_(cell_(pelRows[i], pm.lat)),
          lng: parseCoord_(cell_(pelRows[i], pm.lng)),
          jam_nyala: cell_(pelRows[i], pm.jam_nyala),
          pemakaian_kwh: cell_(pelRows[i], pm.pemakaian_kwh)
        };
        break;
      }
    }

    if (foundRowIdx === -1) {
      return { ok: false, error: 'IDPEL ' + idpel + ' tidak ditemukan di DATA_PELANGGAN.' };
    }

    // Hitung riwayat & cek kepemilikan: jika status sudah SUDAH dan dikerjakan biller lain, tolak edit oleh biller!
    var prevCount = 0;
    var lastOfficer = '';
    if (shLap.getLastRow() > 1) {
      var lapRows = shLap.getDataRange().getValues();
      for (var r = 1; r < lapRows.length; r++) {
        if (String(cell_(lapRows[r], lm.idpel) || '').trim() === idpel) {
          prevCount++;
          lastOfficer = String(cell_(lapRows[r], lm.petugas_username) || '').trim().toLowerCase();
        }
      }
    }
    var currentCustStatus = String(cell_(pelRows[foundRowIdx - 1], pm.status) || '').trim().toUpperCase();
    if (session.role !== 'admin' && currentCustStatus === 'SUDAH' && lastOfficer && lastOfficer !== session.username) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        error: 'TO ini sudah diinput oleh petugas lain (' + lastOfficer + '). Anda hanya dapat mengedit data input milik Anda sendiri.'
      };
    }
    var kunjunganKe = prevCount + 1;

    var now = new Date();
    var waktuStr = Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    var idLaporan = 'LAP-' + Utilities.formatDate(now, 'Asia/Jakarta', 'yyyyMMdd-HHmmss') + '-' + idpel.slice(-4) + '-K' + kunjunganKe;
    var gpsPelStr = (cust.lat !== null && cust.lng !== null) ? (cust.lat + ',' + cust.lng) : '';
    var gpsHiddenStr = (inputLat !== null && inputLng !== null) ? (inputLat + ',' + inputLng) : '';
    var jarakM = '';
    if (cust.lat !== null && cust.lng !== null && inputLat !== null && inputLng !== null) {
      jarakM = Math.round(haversineMeters_(cust.lat, cust.lng, inputLat, inputLng));
    }

    var lapColsCount = shLap.getLastColumn();
    var newRow = [];
    for (var c = 0; c < lapColsCount; c++) newRow.push('');
    var setCol = function (key, val) {
      if (lm[key] !== undefined && lm[key] >= 0) newRow[lm[key]] = val;
    };

    setCol('id_laporan', idLaporan);
    setCol('waktu_input', waktuStr);
    setCol('kunjungan_ke', kunjunganKe);
    setCol('unit', cust.unit);
    setCol('idpel', idpel);
    setCol('nama', cust.nama);
    setCol('tarif', cust.tarif);
    setCol('daya', cust.daya);
    setCol('alamat', cust.alamat);
    setCol('jam_nyala', cust.jam_nyala !== undefined && cust.jam_nyala !== null ? cust.jam_nyala : '');
    setCol('pemakaian_kwh', cust.pemakaian_kwh !== undefined && cust.pemakaian_kwh !== null ? cust.pemakaian_kwh : '');
    setCol('petugas_username', session.username);
    setCol('petugas_nama', session.nama);
    setCol('status_serah', statusSerah);
    setCol('keterangan', keterangan);
    setCol('foto_eviden_url', fotoEvidenUrl);
    setCol('foto_rumah_url', fotoRumahUrl);
    setCol('gps_pelanggan', gpsPelStr);
    setCol('gps_input_hidden', gpsHiddenStr);
    setCol('akurasi_gps_m', akurasiM);
    setCol('jarak_dari_pelanggan_m', jarakM);

    // Tambah baris baru (TIDAK MENIMPA data lama)
    shLap.appendRow(newRow);

    if (pm.status >= 0) shPel.getRange(foundRowIdx, pm.status + 1).setValue('SUDAH');
    if (pm.catatan_admin >= 0) shPel.getRange(foundRowIdx, pm.catatan_admin + 1).setValue('');
    if (pm.updated_at >= 0) shPel.getRange(foundRowIdx, pm.updated_at + 1).setValue(waktuStr);

    var resultEviden = {
      id_laporan: idLaporan,
      waktu_input: waktuStr,
      kunjungan_ke: kunjunganKe,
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

    return { ok: true, message: 'Eviden kunjungan #' + kunjunganKe + ' berhasil disimpan!', idpel: idpel, eviden: resultEviden };
  } finally {
    lock.releaseLock();
  }
}

/**
 * HAK AKSES HAPUS EVIDEN:
 * - Biller HANYA boleh menghapus data eviden yang diinput oleh dirinya sendiri.
 * - Admin boleh menghapus laporan mana saja.
 * - Master TO di DATA_PELANGGAN tidak pernah dihapus (status kembali ke BELUM jika tidak ada riwayat lain).
 */
function handleDeleteEviden_(session, body) {
  var idLaporan = String(body.id_laporan || '').trim();
  var idpel = String(body.idpel || '').trim();
  if (!idLaporan && !idpel) return { ok: false, error: 'ID laporan atau IDPEL wajib ada.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shLap = ss.getSheetByName(SHEET_LAPORAN);
    var shPel = ss.getSheetByName(SHEET_PELANGGAN);
    if (!shLap || shLap.getLastRow() <= 1) return { ok: false, error: 'Data laporan tidak ditemukan.' };

    var lm = getHeaderMap_(shLap);
    var rows = shLap.getDataRange().getValues();
    var targetRowIdx = -1;
    var targetIdpel = idpel;

    // Cari dari baris paling baru ke atas
    for (var i = rows.length - 1; i >= 1; i--) {
      var rowLapId = String(cell_(rows[i], lm.id_laporan) || '').trim();
      var rowIdpel = String(cell_(rows[i], lm.idpel) || '').trim();
      var match = idLaporan ? (rowLapId === idLaporan) : (rowIdpel === idpel);
      if (match) {
        var owner = String(cell_(rows[i], lm.petugas_username) || '').trim().toLowerCase();
        if (session.role !== 'admin' && owner !== session.username) {
          return {
            ok: false,
            code: 'FORBIDDEN',
            error: 'Ditolak: Anda hanya bisa menghapus data eviden milik Anda sendiri.'
          };
        }
        targetRowIdx = i + 1;
        targetIdpel = rowIdpel;
        break;
      }
    }

    if (targetRowIdx === -1) return { ok: false, error: 'Data eviden tidak ditemukan.' };

    shLap.deleteRow(targetRowIdx);

    // Cek apakah masih ada laporan lain tersisa untuk IDPEL ini
    var remaining = 0;
    if (shLap.getLastRow() > 1) {
      var afterRows = shLap.getDataRange().getValues();
      for (var r = 1; r < afterRows.length; r++) {
        if (String(cell_(afterRows[r], lm.idpel) || '').trim() === targetIdpel) remaining++;
      }
    }

    // Jika sudah tidak ada eviden tersisa, kembalikan status TO ke BELUM
    if (remaining === 0 && shPel && shPel.getLastRow() > 1) {
      var pm = getHeaderMap_(shPel);
      var pelRows = shPel.getDataRange().getValues();
      for (var p = 1; p < pelRows.length; p++) {
        if (String(cell_(pelRows[p], pm.idpel) || '').trim() === targetIdpel) {
          if (pm.status >= 0) shPel.getRange(p + 1, pm.status + 1).setValue('BELUM');
          if (pm.updated_at >= 0) shPel.getRange(p + 1, pm.updated_at + 1).setValue('');
          break;
        }
      }
    }

    return { ok: true, idpel: targetIdpel, message: 'Data eviden berhasil dihapus.' };
  } finally {
    lock.releaseLock();
  }
}

/**
 * KHUSUS ADMIN: Tandai TO menjadi ULANG (Periksa Ulang -> Pin HITAM di Peta)
 * Data bukti sebelumnya di LAPORAN_EVIDEN tetap tersimpan utuh (tidak dihapus/ditimpa).
 */
function handleResetCustomerStatus_(session, body) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Administrator yang dapat menandai Periksa Ulang.' };
  }
  var idpel = String(body.idpel || '').trim();
  var newStatus = String(body.status || 'ULANG').trim().toUpperCase();
  var catatan = String(body.catatan_admin || '').trim();
  if (!idpel) return { ok: false, error: 'IDPEL wajib ada.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shPel = ss.getSheetByName(SHEET_PELANGGAN);
    ensureColumnsByName_(shPel, ['catatan_admin'], '#004764');

    var pm = getHeaderMap_(shPel);
    var rows = shPel.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(cell_(rows[i], pm.idpel) || '').trim() === idpel) {
        if (pm.status >= 0) shPel.getRange(i + 1, pm.status + 1).setValue(newStatus);
        if (pm.catatan_admin >= 0) shPel.getRange(i + 1, pm.catatan_admin + 1).setValue(catatan);
        return {
          ok: true,
          idpel: idpel,
          status: newStatus,
          message: 'TO ' + idpel + ' ditandai ' + newStatus + ' (pin hitam di peta, data lama tetap tersimpan).'
        };
      }
    }
    return { ok: false, error: 'IDPEL tidak ditemukan.' };
  } finally {
    lock.releaseLock();
  }
}

function handleUploadMasterPhoto_(session, body) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Administrator yang dapat mengunggah foto master.' };
  }
  var idpel = String(body.idpel || '').trim();
  var kind = String(body.kind || 'kwh').trim().toLowerCase();
  var base64 = body.photo_base64 || '';
  if (!idpel || !base64) return { ok: false, error: 'IDPEL dan foto wajib ada.' };

  var fileName = idpel + '_' + (kind === 'bangunan' ? 'bangunan' : 'kwh') + '.jpg';
  var url = saveBase64PhotoToDrive_(base64, fileName, true);

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shPel = ss.getSheetByName(SHEET_PELANGGAN);
    var pm = getHeaderMap_(shPel);
    var rows = shPel.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(cell_(rows[i], pm.idpel) || '').trim() === idpel) {
        var colIdx = kind === 'bangunan' ? pm.foto_bangunan : pm.foto_kwh;
        if (colIdx >= 0) shPel.getRange(i + 1, colIdx + 1).setValue(url);
        return { ok: true, idpel: idpel, kind: kind, url: url };
      }
    }
    return { ok: false, error: 'IDPEL ' + idpel + ' belum ada di DATA_PELANGGAN.' };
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
  var shPel = ss.getSheetByName(SHEET_PELANGGAN);
  if (!shLap || shLap.getLastRow() <= 1) return { ok: true, reports: [] };

  var masterMap = {};
  if (shPel && shPel.getLastRow() > 1) {
    var pm = getHeaderMap_(shPel);
    var pRows = shPel.getDataRange().getValues();
    for (var p = 1; p < pRows.length; p++) {
      var pid = String(cell_(pRows[p], pm.idpel) || '').trim();
      if (!pid) continue;
      masterMap[pid] = {
        foto_kwh: String(cell_(pRows[p], pm.foto_kwh) || ''),
        foto_bangunan: String(cell_(pRows[p], pm.foto_bangunan) || ''),
        jam_nyala: cell_(pRows[p], pm.jam_nyala),
        pemakaian_kwh: cell_(pRows[p], pm.pemakaian_kwh),
        current_status: String(cell_(pRows[p], pm.status) || '').trim().toUpperCase()
      };
    }
  }

  var lm = getHeaderMap_(shLap);
  var rows = shLap.getDataRange().getValues();
  var reports = [];
  for (var i = rows.length - 1; i >= 1; i--) {
    var rIdpel = String(cell_(rows[i], lm.idpel) || '').trim();
    var mast = masterMap[rIdpel] || {};
    var rJn = cell_(rows[i], lm.jam_nyala);
    var rKwh = cell_(rows[i], lm.pemakaian_kwh);
    var rJarak = cell_(rows[i], lm.jarak_dari_pelanggan_m);
    var rAkurasi = cell_(rows[i], lm.akurasi_gps_m);
    var rKunj = cell_(rows[i], lm.kunjungan_ke);

    reports.push({
      id_laporan: String(cell_(rows[i], lm.id_laporan) || ''),
      waktu_input: formatDateCell_(cell_(rows[i], lm.waktu_input)),
      kunjungan_ke: Number(rKunj) || 1,
      unit: String(cell_(rows[i], lm.unit) || '').trim(),
      idpel: rIdpel,
      nama: String(cell_(rows[i], lm.nama) || ''),
      tarif: String(cell_(rows[i], lm.tarif) || ''),
      daya: Number(cell_(rows[i], lm.daya)) || 0,
      alamat: String(cell_(rows[i], lm.alamat) || ''),
      jam_nyala: (rJn !== '' && rJn !== null && rJn !== undefined) ? rJn : (mast.jam_nyala || ''),
      pemakaian_kwh: (rKwh !== '' && rKwh !== null && rKwh !== undefined) ? rKwh : (mast.pemakaian_kwh || ''),
      petugas_username: String(cell_(rows[i], lm.petugas_username) || ''),
      petugas_nama: String(cell_(rows[i], lm.petugas_nama) || ''),
      status_serah: String(cell_(rows[i], lm.status_serah) || ''),
      keterangan: String(cell_(rows[i], lm.keterangan) || ''),
      foto_kwh: mast.foto_kwh || '',
      foto_bangunan: mast.foto_bangunan || '',
      current_status: mast.current_status || 'SUDAH',
      foto_eviden_url: String(cell_(rows[i], lm.foto_eviden_url) || ''),
      foto_rumah_url: String(cell_(rows[i], lm.foto_rumah_url) || ''),
      gps_pelanggan: String(cell_(rows[i], lm.gps_pelanggan) || ''),
      gps_input_hidden: String(cell_(rows[i], lm.gps_input_hidden) || ''),
      akurasi_gps_m: rAkurasi !== '' && rAkurasi !== null && rAkurasi !== undefined ? Number(rAkurasi) : null,
      jarak_dari_pelanggan_m: rJarak !== '' && rJarak !== null && rJarak !== undefined ? Number(rJarak) : null
    });
  }

  return { ok: true, reports: reports };
}

function handleImportCustomers_(session, body) {
  if (session.role !== 'admin') {
    return { ok: false, code: 'FORBIDDEN', error: 'Hanya Administrator yang dapat menambah data TO.' };
  }
  var items = body.customers || [];
  var resetDuplicate = Boolean(body.reset_duplicate);
  if (!items.length) return { ok: false, error: 'Data pelanggan kosong.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shPel = ss.getSheetByName(SHEET_PELANGGAN);
    ensureColumnsByName_(shPel, ['jam_nyala', 'pemakaian_kwh', 'catatan_admin'], '#004764');

    var pm = getHeaderMap_(shPel);
    var totalCols = shPel.getLastColumn();
    var existing = shPel.getDataRange().getValues();
    var existingRowById = {};
    for (var i = 1; i < existing.length; i++) {
      var eid = String(cell_(existing[i], pm.idpel) || '').trim();
      if (eid) existingRowById[eid] = i + 1;
    }

    var toAppend = [];
    var skipped = 0;
    var updated = 0;

    for (var j = 0; j < items.length; j++) {
      var c = items[j];
      var idpel = String(c.idpel || '').trim();
      if (!idpel) { skipped++; continue; }

      if (existingRowById[idpel]) {
        if (resetDuplicate) {
          var rNum = existingRowById[idpel];
          if (pm.status >= 0) shPel.getRange(rNum, pm.status + 1).setValue('ULANG');
          if (c.jam_nyala !== undefined && c.jam_nyala !== '' && pm.jam_nyala >= 0) {
            shPel.getRange(rNum, pm.jam_nyala + 1).setValue(c.jam_nyala);
          }
          if (c.pemakaian_kwh !== undefined && c.pemakaian_kwh !== '' && pm.pemakaian_kwh >= 0) {
            shPel.getRange(rNum, pm.pemakaian_kwh + 1).setValue(c.pemakaian_kwh);
          }
          if (c.petugas_assigned && pm.petugas_assigned >= 0) {
            shPel.getRange(rNum, pm.petugas_assigned + 1).setValue(String(c.petugas_assigned).trim().toLowerCase());
          }
          updated++;
        } else {
          skipped++;
        }
        continue;
      }

      existingRowById[idpel] = true;
      var row = [];
      for (var k = 0; k < totalCols; k++) row.push('');
      var setC = function (key, val) {
        if (pm[key] !== undefined && pm[key] >= 0) row[pm[key]] = val;
      };
      setC('unit', String(c.unit || '').trim());
      setC('idpel', idpel);
      setC('nama', String(c.nama || '').trim());
      setC('tarif', String(c.tarif || '').trim());
      setC('daya', Number(c.daya) || 0);
      setC('alamat', String(c.alamat || '').trim());
      setC('lat', parseCoord_(c.lat) || '');
      setC('lng', parseCoord_(c.lng) || '');
      setC('foto_kwh', String(c.foto_kwh || '').trim());
      setC('foto_bangunan', String(c.foto_bangunan || '').trim());
      setC('jam_nyala', c.jam_nyala !== undefined && c.jam_nyala !== null ? c.jam_nyala : '');
      setC('pemakaian_kwh', c.pemakaian_kwh !== undefined && c.pemakaian_kwh !== null ? c.pemakaian_kwh : '');
      setC('petugas_assigned', String(c.petugas_assigned || '').trim().toLowerCase());
      setC('status', 'BELUM');
      setC('catatan_admin', '');
      setC('updated_at', '');
      toAppend.push(row);
    }

    if (toAppend.length > 0) {
      shPel.getRange(shPel.getLastRow() + 1, 1, toAppend.length, totalCols).setValues(toAppend);
    }

    return { ok: true, added: toAppend.length, updated: updated, skipped: skipped };
  } finally {
    lock.releaseLock();
  }
}

function handleGetUsers_(session) {
  if (session.role !== 'admin') return { ok: false, code: 'FORBIDDEN', error: 'Hanya Admin.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shUsers = ss.getSheetByName(SHEET_USERS);
  var shSess = ss.getSheetByName(SHEET_SESSIONS);

  // Petakan sesi aktif per username agar Admin bisa melihat siapa yang sedang login
  var activeSessMap = {};
  if (shSess && shSess.getLastRow() > 1) {
    var sRows = shSess.getDataRange().getValues();
    var now = Date.now();
    for (var s = 1; s < sRows.length; s++) {
      var exp = new Date(sRows[s][5]).getTime();
      if (isNaN(exp) || exp < now) continue;
      var uKey = String(sRows[s][1] || '').trim().toLowerCase();
      activeSessMap[uKey] = {
        login_at: formatDateCell_(sRows[s][6] || ''),
        device_info: String(sRows[s][7] || 'Aktif')
      };
    }
  }

  var rows = shUsers.getDataRange().getValues();
  var users = [];
  for (var i = 1; i < rows.length; i++) {
    var uname = String(rows[i][0] || '').trim().toLowerCase();
    if (!uname) continue;
    var act = activeSessMap[uname] || null;
    users.push({
      username: uname,
      nama: String(rows[i][2] || '').trim(),
      role: String(rows[i][3] || 'biller').trim().toLowerCase(),
      unit: String(rows[i][4] || 'ALL').trim(),
      aktif: String(rows[i][5] || 'YA').trim().toUpperCase(),
      is_online: Boolean(act),
      login_at: act ? act.login_at : '',
      device_info: act ? act.device_info : ''
    });
  }
  return { ok: true, users: users };
}

function handleForceLogoutUser_(session, body) {
  if (session.role !== 'admin') return { ok: false, code: 'FORBIDDEN', error: 'Hanya Admin.' };
  var targetUser = String(body.username || '').trim().toLowerCase();
  if (!targetUser) return { ok: false, error: 'Username wajib ada.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shSess = ss.getSheetByName(SHEET_SESSIONS);
    if (shSess && shSess.getLastRow() > 1) {
      var rows = shSess.getDataRange().getValues();
      for (var i = rows.length - 1; i >= 1; i--) {
        if (String(rows[i][1] || '').trim().toLowerCase() === targetUser) {
          shSess.deleteRow(i + 1);
        }
      }
    }
    return { ok: true, message: 'Sesi aktif ' + targetUser + ' berhasil dikeluarkan.' };
  } finally {
    lock.releaseLock();
  }
}

function handleToggleUserActive_(session, body) {
  if (session.role !== 'admin') return { ok: false, code: 'FORBIDDEN', error: 'Hanya Admin.' };
  var targetUser = String(body.username || '').trim().toLowerCase();
  var nextAktif = String(body.aktif || 'TIDAK').trim().toUpperCase();
  if (!targetUser) return { ok: false, error: 'Username wajib ada.' };
  if (targetUser === session.username) return { ok: false, error: 'Tidak bisa menonaktifkan akun Anda sendiri.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var shUsers = ss.getSheetByName(SHEET_USERS);
    var rows = shUsers.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim().toLowerCase() === targetUser) {
        shUsers.getRange(i + 1, 6).setValue(nextAktif);
        // Jika dinonaktifkan, langsung keluarkan sesi aktifnya juga
        if (nextAktif !== 'YA') {
          var shSess = ss.getSheetByName(SHEET_SESSIONS);
          if (shSess && shSess.getLastRow() > 1) {
            var sRows = shSess.getDataRange().getValues();
            for (var s = sRows.length - 1; s >= 1; s--) {
              if (String(sRows[s][1] || '').trim().toLowerCase() === targetUser) shSess.deleteRow(s + 1);
            }
          }
        }
        return { ok: true, username: targetUser, aktif: nextAktif };
      }
    }
    return { ok: false, error: 'User tidak ditemukan.' };
  } finally {
    lock.releaseLock();
  }
}

function handleCreateUser_(session, body) {
  if (session.role !== 'admin') return { ok: false, code: 'FORBIDDEN', error: 'Hanya Admin.' };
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

function getHeaderMap_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return {};
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {};
  for (var i = 0; i < headers.length; i++) {
    var key = String(headers[i] || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (key) map[key] = i;
  }
  return map;
}

function ensureColumnsByName_(sheet, colNames, bgHex) {
  var hm = getHeaderMap_(sheet);
  for (var i = 0; i < colNames.length; i++) {
    var name = colNames[i];
    if (hm[name] === undefined) {
      var newCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, newCol).setValue(name).setBackground(bgHex).setFontColor('#ffffff').setFontWeight('bold');
      hm[name] = newCol - 1;
    }
  }
}

function cell_(row, idx) {
  if (idx === undefined || idx === null || idx < 0 || idx >= row.length) return '';
  return row[idx];
}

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
    if (!isNaN(exp) && exp < now) shSess.deleteRow(i + 1);
  }
}

function hashPassword_(plain) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(plain), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function saveBase64PhotoToDrive_(dataUrl, fileName, isMasterPhoto) {
  var parts = String(dataUrl).split(',');
  var base64Data = parts.length > 1 ? parts[1] : parts[0];
  var mimeMatch = parts[0].match(/data:(.*?);base64/);
  var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  var decoded = Utilities.base64Decode(base64Data);
  var blob = Utilities.newBlob(decoded, mimeType, fileName);

  var targetFolder = isMasterPhoto ? getOrCreateMasterPhotoFolder_() : getOrCreateMonthFolder_();
  var file = targetFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
}

function getOrCreateRootFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_ROOT_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_ROOT_FOLDER_NAME);
}

function getOrCreateMasterPhotoFolder_() {
  var root = getOrCreateRootFolder_();
  var sub = root.getFoldersByName(DRIVE_MASTER_PHOTO_FOLDER);
  if (sub.hasNext()) return sub.next();
  return root.createFolder(DRIVE_MASTER_PHOTO_FOLDER);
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
