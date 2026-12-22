/**
 * API CLIENT (Mendukung Google Apps Script Web App & Mode Demo Lokal)
 * - Menggunakan POST text/plain agar bebas error CORS preflight di Apps Script.
 * - Mode Demo meniru persis aturan keamanan server (hidden GPS hanya untuk Admin).
 */
window.AppApi = (function () {
  const SESSION_KEY = 'biller_session_v1';
  const DEMO_DB_KEY = 'biller_demo_db_v3';

  function isDemoMode() {
    const cfg = window.APP_CONFIG || {};
    return Boolean(cfg.DEMO_MODE || !cfg.APPS_SCRIPT_URL);
  }

  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!s || !s.token) return null;
      if (s.expiresAt && new Date(s.expiresAt).getTime() < Date.now()) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch (_) {
      return null;
    }
  }

  function saveSession(sess) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  // ==================== DEMO LOCAL DATABASE ====================
  function loadDemoDb() {
    try {
      const raw = localStorage.getItem(DEMO_DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const fresh = JSON.parse(JSON.stringify(window.DEMO_SEED));
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(fresh));
    return fresh;
  }

  function saveDemoDb(db) {
    try {
      localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
    } catch (_) {
      // Jika quota localStorage penuh di demo mode (foto base64), tetap lanjutkan di memori
    }
  }

  async function callDemo(action, payload) {
    await new Promise((r) => setTimeout(r, 180));
    const db = loadDemoDb();

    if (action === 'login') {
      const u = String(payload.username || '').trim().toLowerCase();
      const p = String(payload.password || '');
      const found = db.users.find((x) => x.username.toLowerCase() === u);
      if (!found) return { ok: false, error: 'Username tidak ditemukan. (Demo: biller1 / admin, pass: 123)' };
      if (found.aktif !== 'YA') return { ok: false, error: 'Akun dinonaktifkan.' };
      if (found.password !== p) return { ok: false, error: 'Password salah. (Demo pass: 123)' };

      return {
        ok: true,
        token: 'demo-token-' + found.username + '-' + Date.now(),
        user: { username: found.username, nama: found.nama, role: found.role, unit: found.unit || 'ALL' },
        expiresAt: new Date(Date.now() + 16 * 3600 * 1000).toISOString()
      };
    }

    const sess = getSession();
    if (!sess) return { ok: false, code: 'UNAUTHORIZED', error: 'Silakan login ulang.' };

    if (action === 'logout') return { ok: true };

    if (action === 'getCustomers') {
      const reportMap = {};
      db.reports.forEach((rep) => {
        const clean = {
          id_laporan: rep.id_laporan,
          waktu_input: rep.waktu_input,
          petugas_username: rep.petugas_username,
          petugas_nama: rep.petugas_nama,
          status_serah: rep.status_serah,
          keterangan: rep.keterangan,
          foto_eviden_url: rep.foto_eviden_url,
          foto_rumah_url: rep.foto_rumah_url
        };
        // KEAMANAN: GPS input aktual HANYA diberikan ke Admin!
        if (sess.user.role === 'admin') {
          clean.gps_input_hidden = rep.gps_input_hidden;
          clean.akurasi_gps_m = rep.akurasi_gps_m;
          clean.jarak_dari_pelanggan_m = rep.jarak_dari_pelanggan_m;
        }
        reportMap[rep.idpel] = clean;
      });

      const sessUnitUpper = String(sess.user.unit || '').trim().toUpperCase();
      const list = db.customers
        .filter((c) => {
          if (sess.user.role === 'admin') return true;
          const cUnit = String(c.unit || '').trim().toUpperCase();
          if (sessUnitUpper && sessUnitUpper !== 'ALL' && cUnit && cUnit !== sessUnitUpper) {
            return false;
          }
          const assigned = (c.petugas_assigned || '').toLowerCase();
          return !assigned || assigned === 'all' || assigned === sess.user.username;
        })
        .map((c) => ({
          ...c,
          status: c.status === 'ULANG' ? 'ULANG' : (c.status === 'SUDAH' || reportMap[c.idpel] ? 'SUDAH' : 'BELUM'),
          eviden: reportMap[c.idpel] || null
        }));

      const units = [...new Set(list.map((c) => c.unit).filter(Boolean))].sort();
      return { ok: true, units, customers: list };
    }

    if (action === 'submitEviden') {
      const cust = db.customers.find((c) => c.idpel === payload.idpel);
      if (!cust) return { ok: false, error: 'IDPEL tidak ditemukan.' };

      const prevReps = db.reports.filter((r) => r.idpel === cust.idpel);
      const lastRep = prevReps.length ? prevReps[prevReps.length - 1] : null;
      if (sess.user.role !== 'admin' && cust.status === 'SUDAH' && lastRep && lastRep.petugas_username !== sess.user.username) {
        return { ok: false, code: 'FORBIDDEN', error: 'TO ini sudah diinput oleh petugas lain. Anda hanya dapat mengedit data milik Anda sendiri.' };
      }

      const nowStr = window.AppUtils.formatNowIndo();
      const idLap = 'LAP-' + Date.now() + '-' + cust.idpel.slice(-4);
      const gpsPel = `${cust.lat},${cust.lng}`;

      // Jika GPS demo tidak tersedia di desktop, simulasikan titik dekat lokasi pelanggan
      const hLat = payload.hidden_lat !== null && payload.hidden_lat !== undefined
        ? payload.hidden_lat
        : Number((cust.lat + (Math.random() - 0.5) * 0.0004).toFixed(6));
      const hLng = payload.hidden_lng !== null && payload.hidden_lng !== undefined
        ? payload.hidden_lng
        : Number((cust.lng + (Math.random() - 0.5) * 0.0004).toFixed(6));
      const jarak = Math.round(window.AppUtils.haversineMeters(cust.lat, cust.lng, hLat, hLng) || 0);

      const prevCount = db.reports.filter((r) => r.idpel === cust.idpel).length;
      const kunjunganKe = prevCount + 1;
      const rep = {
        id_laporan: idLap + '-K' + kunjunganKe,
        waktu_input: nowStr,
        kunjungan_ke: kunjunganKe,
        unit: cust.unit || '',
        idpel: cust.idpel,
        nama: cust.nama,
        tarif: cust.tarif,
        daya: cust.daya,
        alamat: cust.alamat,
        jam_nyala: cust.jam_nyala != null ? cust.jam_nyala : '',
        pemakaian_kwh: cust.pemakaian_kwh != null ? cust.pemakaian_kwh : '',
        petugas_username: sess.user.username,
        petugas_nama: sess.user.nama,
        status_serah: payload.status_serah,
        keterangan: payload.keterangan || '',
        foto_eviden_url: payload.foto_eviden_base64,
        foto_rumah_url: payload.foto_rumah_base64,
        gps_pelanggan: gpsPel,
        gps_input_hidden: `${hLat},${hLng}`,
        akurasi_gps_m: payload.hidden_accuracy || 10,
        jarak_dari_pelanggan_m: jarak
      };

      // Hapus laporan lama untuk IDPEL yang sama jika input ulang, atau simpan terbaru di belakang
      db.reports.push(rep);
      cust.status = 'SUDAH';
      cust.catatan_admin = '';
      cust.updated_at = nowStr;
      saveDemoDb(db);

      const retEviden = {
        id_laporan: rep.id_laporan,
        waktu_input: rep.waktu_input,
        petugas_username: rep.petugas_username,
        petugas_nama: rep.petugas_nama,
        status_serah: rep.status_serah,
        keterangan: rep.keterangan,
        foto_eviden_url: rep.foto_eviden_url,
        foto_rumah_url: rep.foto_rumah_url
      };
      if (sess.user.role === 'admin') {
        retEviden.gps_input_hidden = rep.gps_input_hidden;
        retEviden.akurasi_gps_m = rep.akurasi_gps_m;
        retEviden.jarak_dari_pelanggan_m = rep.jarak_dari_pelanggan_m;
      }

      return { ok: true, message: 'Eviden berhasil disimpan (Mode Demo)!', idpel: cust.idpel, eviden: retEviden };
    }

    if (action === 'getReports') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Khusus Administrator.' };
      return { ok: true, reports: db.reports.slice().reverse() };
    }

    if (action === 'importCustomers') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Khusus Administrator.' };
      let added = 0;
      let updated = 0;
      let skipped = 0;
      (payload.customers || []).forEach((c) => {
        if (!c.idpel) { skipped++; return; }
        const existing = db.customers.find((x) => x.idpel === c.idpel);
        if (existing) {
          if (payload.reset_duplicate) {
            existing.status = 'BELUM';
            existing.updated_at = '';
            updated++;
          } else {
            skipped++;
          }
          return;
        }
        db.customers.push({ ...c, status: 'BELUM', updated_at: '' });
        added++;
      });
      saveDemoDb(db);
      return { ok: true, added, updated, skipped };
    }

    if (action === 'deleteEviden') {
      const idx = db.reports.findIndex((r) => payload.id_laporan ? r.id_laporan === payload.id_laporan : r.idpel === payload.idpel);
      if (idx === -1) return { ok: false, error: 'Data eviden tidak ditemukan.' };
      const target = db.reports[idx];
      if (sess.user.role !== 'admin' && target.petugas_username !== sess.user.username) {
        return { ok: false, code: 'FORBIDDEN', error: 'Anda hanya boleh menghapus data eviden milik Anda sendiri.' };
      }
      db.reports.splice(idx, 1);
      const stillHas = db.reports.some((r) => r.idpel === target.idpel);
      if (!stillHas) {
        const cust = db.customers.find((c) => c.idpel === target.idpel);
        if (cust) { cust.status = 'BELUM'; cust.updated_at = ''; }
      }
      saveDemoDb(db);
      return { ok: true, idpel: target.idpel, message: 'Eviden berhasil dihapus.' };
    }

    if (action === 'resetCustomerStatus') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Khusus Administrator.' };
      const c = db.customers.find((x) => x.idpel === payload.idpel);
      if (!c) return { ok: false, error: 'IDPEL tidak ditemukan.' };
      c.status = payload.status || 'ULANG';
      c.catatan_admin = payload.catatan_admin || '';
      saveDemoDb(db);
      return { ok: true, idpel: c.idpel, status: c.status };
    }

    if (action === 'uploadMasterPhoto') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Khusus Administrator.' };
      const c = db.customers.find((x) => x.idpel === payload.idpel);
      if (!c) return { ok: false, error: 'IDPEL tidak ditemukan.' };
      if (payload.kind === 'bangunan') c.foto_bangunan = payload.photo_base64;
      else c.foto_kwh = payload.photo_base64;
      saveDemoDb(db);
      return { ok: true, idpel: c.idpel, kind: payload.kind, url: payload.photo_base64 };
    }

    if (action === 'getUsers') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Hanya Admin.' };
      return {
        ok: true,
        users: db.users.map((u) => ({
          username: u.username,
          nama: u.nama,
          role: u.role,
          unit: u.unit || 'ALL',
          aktif: u.aktif || 'YA',
          is_online: u.username === sess.user.username,
          login_at: u.username === sess.user.username ? window.AppUtils.formatNowIndo() : '',
          device_info: u.username === sess.user.username ? 'Perangkat Ini' : ''
        }))
      };
    }

    if (action === 'forceLogoutUser') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Hanya Admin.' };
      return { ok: true, message: 'Sesi user dikeluarkan (Demo).' };
    }

    if (action === 'toggleUserActive') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Hanya Admin.' };
      const u = db.users.find((x) => x.username === payload.username);
      if (u) { u.aktif = payload.aktif; saveDemoDb(db); }
      return { ok: true };
    }

    if (action === 'createUser') {
      if (sess.user.role !== 'admin') return { ok: false, error: 'Khusus Administrator.' };
      const u = String(payload.username || '').trim().toLowerCase();
      if (db.users.some((x) => x.username.toLowerCase() === u)) {
        return { ok: false, error: 'Username sudah terdaftar.' };
      }
      db.users.push({
        username: u,
        password: payload.password,
        nama: payload.nama,
        role: payload.role || 'biller',
        unit: payload.unit || 'ALL',
        aktif: 'YA'
      });
      saveDemoDb(db);
      return { ok: true, message: 'User berhasil ditambahkan (Mode Demo).' };
    }

    return { ok: false, error: 'Action demo tidak dikenal.' };
  }

  // ==================== REAL APPS SCRIPT REQUEST ====================
  async function request(action, payload = {}) {
    if (isDemoMode()) {
      return callDemo(action, payload);
    }

    const sess = getSession();
    const body = {
      action,
      token: sess ? sess.token : '',
      ...payload
    };

    const res = await fetch(window.APP_CONFIG.APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });

    if (!res.ok) {
      throw new Error('Gagal terhubung ke server Google Apps Script (HTTP ' + res.status + ').');
    }

    const data = await res.json();
    if (data && data.code === 'UNAUTHORIZED') {
      clearSession();
    }
    return data;
  }

  return {
    isDemoMode,
    getSession,
    saveSession,
    clearSession,
    request
  };
})();
