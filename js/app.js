/**
 * CONTROLLER UTAMA APLIKASI BILLER TO
 */
(function () {
  const $ = (id) => document.getElementById(id);

  const state = {
    session: null,
    customers: [],
    units: [],
    reports: [],
    users: [],
    activeTab: 'map',
    filterStatus: 'ALL',
    filterUnit: 'ALL',
    searchQuery: '',
    sortNearest: false,
    custPage: 1,
    custPageSize: 25,
    repPage: 1,
    repPageSize: 25,
    userLocation: null, // { lat, lng, accuracy }
    activeRoute: [],    // ordered pending customers
    routeIndexMap: {},  // { idpel: 1, 2, ... }
    selectedCustomer: null,
    pendingPhotos: {
      eviden: null,
      rumah: null
    },
    hiddenCaptureGps: null,
    parsedCsvItems: [],
    selectedMasterPhotoFiles: []
  };

  // ==================== INISIALISASI ====================
  document.addEventListener('DOMContentLoaded', () => {
    registerServiceWorker();
    startLiveClock();
    initLoginUI();
    bindGlobalEvents();

    const existing = AppApi.getSession();
    if (existing) {
      enterApp(existing);
    }
  });

  function startLiveClock() {
    const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const BULAN = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const pad = (n) => String(n).padStart(2, '0');

    const getTzLabel = (d) => {
      const offsetH = -d.getTimezoneOffset() / 60;
      if (offsetH === 7) return 'WIB';
      if (offsetH === 8) return 'WITA';
      if (offsetH === 9) return 'WIT';
      return 'LOCAL';
    };

    const tick = () => {
      const now = new Date();
      const dateStr = `${HARI[now.getDay()]}, ${now.getDate()} ${BULAN[now.getMonth()]} ${now.getFullYear()}`;
      const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const tz = getTzLabel(now);

      const h = now.getHours();
      const salam = h < 11 ? 'Selamat Pagi' : h < 15 ? 'Selamat Siang' : h < 18 ? 'Selamat Sore' : 'Selamat Malam';
      const nama = state.session && state.session.user ? (state.session.user.nama || state.session.user.username) : '';

      const greetEl = $('dash-greeting');
      if (greetEl) greetEl.textContent = nama ? `${salam}, ${nama}` : salam;

      const dateEl = $('dash-date-full');
      if (dateEl) dateEl.textContent = dateStr;

      const timeEl = $('dash-clock-time');
      if (timeEl) timeEl.textContent = timeStr;

      const tzEl = $('dash-clock-tz');
      if (tzEl) tzEl.textContent = tz;

      const loginClockEl = $('login-clock-line');
      if (loginClockEl) loginClockEl.textContent = `${dateStr} • ${timeStr} ${tz}`;
    };

    tick();
    setInterval(tick, 1000);
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function initLoginUI() {
    if (AppApi.isDemoMode()) {
      $('demo-banner').classList.remove('hidden');
      $('demo-quick-login').classList.remove('hidden');
    }

    document.querySelectorAll('[data-demo-user]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('login-username').value = btn.dataset.demoUser;
        $('login-password').value = btn.dataset.demoPass;
        $('login-form').requestSubmit();
      });
    });

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('login-error');
      const btn = $('btn-login');
      errEl.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'Memeriksa akun...';

      try {
        const ua = navigator.userAgent || '';
        const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : 'Device';
        const br = /Edg/i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : /Firefox/i.test(ua) ? 'Firefox' : 'Web';

        const res = await AppApi.request('login', {
          username: $('login-username').value.trim(),
          password: $('login-password').value,
          device_info: `${os} • ${br}`
        });
        if (!res.ok) {
          errEl.textContent = res.error || 'Login gagal.';
          errEl.classList.remove('hidden');
          return;
        }
        const sess = { token: res.token, user: res.user, expiresAt: res.expiresAt };
        AppApi.saveSession(sess);
        enterApp(sess);
      } catch (err) {
        errEl.textContent = err.message || 'Gagal terhubung ke server.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Masuk';
      }
    });
  }

  async function enterApp(session) {
    state.session = session;
    $('login-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');

    // Header user info
    const unitInfo = session.user.unit && session.user.unit !== 'ALL' ? ` • ${session.user.unit}` : '';
    $('user-name-label').textContent = (session.user.nama || session.user.username) + unitInfo;
    const badge = $('user-role-badge');
    badge.textContent = session.user.role === 'admin' ? 'ADMIN' : 'BILLER';
    badge.classList.toggle('admin', session.user.role === 'admin');

    // Tampilkan fitur khusus Admin hanya jika role === 'admin'
    const isAdmin = session.user.role === 'admin';
    $('nav-admin-tab').classList.toggle('hidden', !isAdmin);
    $('legend-admin-gps').classList.toggle('hidden', !isAdmin);

    // Init Peta
    AppMap.init('map', (cust) => openCustomerModal(cust));
    switchTab('map');

    // Ambil GPS awal diam-diam untuk posisi di peta & estimasi jarak
    refreshUserLocation(false);
    updateQueueBadge();

    // Muat data TO & Laporan
    await loadAllData(true);
  }

  async function loadAllData(fitMap = false) {
    try {
      const res = await AppApi.request('getCustomers');
      if (!res.ok) {
        if (res.code === 'UNAUTHORIZED') {
          AppUtils.showToast('Sesi berakhir atau akun login di perangkat lain. Silakan login ulang.', 'warn', 4500);
          logout(false);
          return;
        }
        AppUtils.showToast(res.error || 'Gagal memuat data pelanggan.', 'error');
        return;
      }

      state.customers = res.customers || [];
      // Bangun daftar Unit secara dinamis dari database (Master TO)
      const unitSet = new Set(res.units || []);
      state.customers.forEach((c) => {
        if (c.unit) unitSet.add(c.unit);
      });
      state.units = [...unitSet].sort();
      if (state.filterUnit !== 'ALL' && !state.units.includes(state.filterUnit)) {
        state.filterUnit = 'ALL';
      }
      populateUnitSelectors();

      updateDashboardStats();
      renderCustomerList();

      // Jika jalur aktif, perbarui agar TO yang sudah selesai otomatis hilang dari rute
      if (state.activeRoute.length > 0) {
        rebuildActiveRouteQuietly();
      } else {
        AppMap.renderCustomers(getUnitFilteredCustomers(), {}, fitMap);
      }

      if (state.session && state.session.user.role === 'admin') {
        const [repRes, usrRes] = await Promise.all([
          AppApi.request('getReports'),
          AppApi.request('getUsers')
        ]);
        if (repRes.ok) state.reports = repRes.reports || [];
        if (usrRes.ok) state.users = usrRes.users || [];
        renderAdminView();
      }
    } catch (err) {
      AppUtils.showToast(err.message || 'Gagal memuat data.', 'error');
    }
  }

  async function refreshUserLocation(panMap = true) {
    const gps = await AppUtils.getSilentGps(9000);
    if (gps) {
      state.userLocation = gps;
      AppMap.setUserLocation(gps.lat, gps.lng, panMap);
      if (state.sortNearest) renderCustomerList();
    } else if (panMap) {
      AppUtils.showToast('GPS belum aktif / izin lokasi ditolak browser.', 'warn');
    }
    return gps;
  }

  // ==================== NAVIGASI & EVENTS ====================
  function bindGlobalEvents() {
    // Bottom nav tabs
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Topbar buttons
    $('btn-refresh').addEventListener('click', async () => {
      AppUtils.showToast('Memuat ulang data...', 'info', 1400);
      await loadAllData(false);
    });
    $('btn-logout').addEventListener('click', () => logout(true));
    $('btn-queue-sync').addEventListener('click', syncOfflineQueue);

    // Auto sync ketika HP kembali online
    window.addEventListener('online', () => {
      if (AppUtils.getQueue().length > 0 && state.session) {
        AppUtils.showToast('Sinyal kembali! Mengirim antrean eviden...', 'info');
        syncOfflineQueue();
      }
    });

    // Dashboard quick actions
    const btnDashRoute = $('btn-dash-open-route');
    if (btnDashRoute) {
      btnDashRoute.addEventListener('click', () => {
        switchTab('map');
        buildNearestRoute();
      });
    }
    const btnDashRefresh = $('btn-dash-refresh');
    if (btnDashRefresh) {
      btnDashRefresh.addEventListener('click', async () => {
        AppUtils.showToast('Memuat ulang data...', 'info', 1400);
        await loadAllData(false);
      });
    }

    // Map FAB controls
    $('btn-build-route').addEventListener('click', buildNearestRoute);
    $('btn-clear-route').addEventListener('click', clearRoute);
    $('btn-my-location').addEventListener('click', () => refreshUserLocation(true));
    $('btn-toggle-layer').addEventListener('click', () => {
      const sat = AppMap.toggleTileLayer();
      AppUtils.showToast(sat ? 'Tampilan Peta Satelit' : 'Tampilan Peta Jalan', 'info', 1400);
    });
    $('btn-toggle-route-list').addEventListener('click', () => {
      const panel = $('route-panel');
      panel.classList.toggle('collapsed');
      const svg = $('btn-toggle-route-list').querySelector('svg');
      if (svg) svg.style.transform = panel.classList.contains('collapsed') ? 'rotate(180deg)' : '';
    });
    $('btn-open-gmaps-multi').addEventListener('click', () => {
      if (!state.activeRoute.length) return;
      const url = AppUtils.buildMultiStopGmapsUrl(state.userLocation, state.activeRoute);
      window.open(url, '_blank', 'noopener');
    });

    // List & Map Unit filters (sinkron antara Peta & Dashboard TO)
    const onUnitChange = (val) => {
      state.filterUnit = val;
      state.custPage = 1;
      $('map-filter-unit').value = val;
      $('list-filter-unit').value = val;
      updateDashboardStats();
      renderCustomerList();
      if (state.activeRoute.length > 0) {
        clearRoute();
      } else {
        AppMap.renderCustomers(getUnitFilteredCustomers(), {}, true);
      }
    };
    $('map-filter-unit').addEventListener('change', (e) => onUnitChange(e.target.value));
    $('list-filter-unit').addEventListener('change', (e) => onUnitChange(e.target.value));

    // List filters & search
    $('search-input').addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      state.custPage = 1;
      renderCustomerList();
    });
    document.querySelectorAll('.filter-chips .chip[data-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chips .chip[data-filter]').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.filterStatus = chip.dataset.filter;
        state.custPage = 1;
        renderCustomerList();
      });
    });
    $('btn-sort-nearest').addEventListener('click', async () => {
      state.sortNearest = !state.sortNearest;
      state.custPage = 1;
      $('btn-sort-nearest').classList.toggle('active', state.sortNearest);
      if (state.sortNearest && !state.userLocation) {
        await refreshUserLocation(false);
      }
      renderCustomerList();
    });

    // Pagination Daftar TO (25 / 50 / 100)
    $('pg-cust-size').addEventListener('change', (e) => {
      state.custPageSize = Number(e.target.value) || 25;
      state.custPage = 1;
      renderCustomerList();
    });
    $('pg-cust-prev').addEventListener('click', () => {
      if (state.custPage > 1) {
        state.custPage--;
        renderCustomerList();
        $('view-list').scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    $('pg-cust-next').addEventListener('click', () => {
      state.custPage++;
      renderCustomerList();
      $('view-list').scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Pagination Laporan Admin (25 / 50 / 100)
    $('pg-rep-size').addEventListener('change', (e) => {
      state.repPageSize = Number(e.target.value) || 25;
      state.repPage = 1;
      renderAdminReportsList();
    });
    $('pg-rep-prev').addEventListener('click', () => {
      if (state.repPage > 1) {
        state.repPage--;
        renderAdminReportsList();
      }
    });
    $('pg-rep-next').addEventListener('click', () => {
      state.repPage++;
      renderAdminReportsList();
    });

    // Customer Modal events
    $('btn-close-modal').addEventListener('click', closeCustomerModal);
    $('customer-modal').addEventListener('click', (e) => {
      if (e.target === $('customer-modal')) closeCustomerModal();
    });
    $('btn-focus-on-map').addEventListener('click', () => {
      const c = state.selectedCustomer;
      if (!c) return;
      closeCustomerModal();
      switchTab('map');
      AppMap.focusPoint(c.lat, c.lng, 18);
    });
    $('btn-show-reinput').addEventListener('click', () => {
      $('eviden-form').classList.remove('hidden');
      $('btn-show-reinput').classList.add('hidden');
    });
    $('btn-admin-reset-belum').addEventListener('click', () => {
      if (state.selectedCustomer) {
        resetCustomerToBelum(state.selectedCustomer.idpel, state.selectedCustomer.nama);
      }
    });
    $('btn-delete-my-eviden').addEventListener('click', () => {
      if (state.selectedCustomer && state.selectedCustomer.eviden) {
        deleteMyEviden(state.selectedCustomer.eviden.id_laporan, state.selectedCustomer.idpel, state.selectedCustomer.nama);
      }
    });

    // Sinkronkan radio 1-tap status penyerahan dengan select form
    document.querySelectorAll('input[name="status_serah_radio"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        $('input-status-serah').value = radio.value;
      });
    });

    // Photo capture handlers (kompres otomatis + watermark)
    $('input-foto-eviden').addEventListener('change', (e) => handlePhotoInput(e, 'eviden'));
    $('input-foto-rumah').addEventListener('change', (e) => handlePhotoInput(e, 'rumah'));
    $('eviden-form').addEventListener('submit', handleEvidenSubmit);

    // Lightbox zoom gambar
    document.addEventListener('click', (e) => {
      if (e.target.classList && e.target.classList.contains('zoomable-img') && e.target.src) {
        $('lightbox-img').src = e.target.src;
        $('lightbox-caption').textContent = e.target.alt || '';
        $('lightbox').classList.remove('hidden');
      }
    });
    $('btn-close-lightbox').addEventListener('click', () => $('lightbox').classList.add('hidden'));
    $('lightbox').addEventListener('click', (e) => {
      if (e.target === $('lightbox')) $('lightbox').classList.add('hidden');
    });

    // Admin actions
    $('btn-export-csv').addEventListener('click', () => {
      if (!state.reports.length) {
        AppUtils.showToast('Belum ada data laporan untuk di-export.', 'warn');
        return;
      }
      AppUtils.exportReportsToCsv(state.reports);
      AppUtils.showToast('File laporan Excel (CSV) berhasil diunduh.', 'success');
    });
    $('admin-filter-unit').addEventListener('change', () => { state.repPage = 1; renderAdminReportsList(); });
    $('admin-filter-officer').addEventListener('change', () => { state.repPage = 1; renderAdminReportsList(); });
    $('admin-filter-distance').addEventListener('change', () => { state.repPage = 1; renderAdminReportsList(); });

    // Modal Import TO & Upload Foto Master (Admin)
    $('btn-open-import').addEventListener('click', () => $('import-modal').classList.remove('hidden'));
    $('btn-close-import').addEventListener('click', () => $('import-modal').classList.add('hidden'));
    document.querySelectorAll('[data-imp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-imp-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.impTab;
        $('single-to-form').classList.toggle('hidden', tab !== 'single');
        $('csv-import-pane').classList.toggle('hidden', tab !== 'csv');
        $('photos-import-pane').classList.toggle('hidden', tab !== 'photos');
      });
    });
    $('single-to-form').addEventListener('submit', handleSingleToSubmit);
    $('input-csv-file').addEventListener('change', handleCsvFileSelect);
    $('btn-run-csv-import').addEventListener('click', handleCsvImportSubmit);
    $('input-master-photos').addEventListener('change', handleMasterPhotosSelect);
    $('btn-run-master-photos').addEventListener('click', handleMasterPhotosUpload);

    // Modal Tambah User (Admin)
    $('btn-open-user-modal').addEventListener('click', () => $('user-modal').classList.remove('hidden'));
    $('btn-close-user').addEventListener('click', () => $('user-modal').classList.add('hidden'));
    $('create-user-form').addEventListener('submit', handleCreateUserSubmit);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = $('view-' + tab);
    if (target) target.classList.add('active');

    if (tab === 'map') {
      AppMap.invalidate();
    } else if (tab === 'admin') {
      renderAdminView();
    }
  }

  async function logout(callServer = true) {
    if (callServer && state.session) {
      AppApi.request('logout').catch(() => {});
    }
    AppApi.clearSession();
    state.session = null;
    state.customers = [];
    state.units = [];
    state.filterUnit = 'ALL';
    state.reports = [];
    state.activeRoute = [];
    state.routeIndexMap = {};
    clearRoute();
    $('app-shell').classList.add('hidden');
    $('login-screen').classList.remove('hidden');
    $('login-password').value = '';
  }

  // ==================== FILTER UNIT DINAMIS ====================
  function getUnitFilteredCustomers() {
    if (!state.filterUnit || state.filterUnit === 'ALL') return state.customers;
    return state.customers.filter((c) => c.unit === state.filterUnit);
  }

  function populateUnitSelectors() {
    const hasMultipleUnits = state.units.length > 1;
    const isAdmin = state.session && state.session.user.role === 'admin';
    const showFilter = hasMultipleUnits || (isAdmin && state.units.length > 0);

    $('map-unit-bar').classList.toggle('hidden', !showFilter);
    $('list-filter-unit').classList.toggle('hidden', !showFilter);

    const optsHtml =
      `<option value="ALL">Semua Unit (${state.units.length})</option>` +
      state.units.map((u) => `<option value="${AppUtils.escapeHtml(u)}">${AppUtils.escapeHtml(u)}</option>`).join('');

    $('map-filter-unit').innerHTML = optsHtml;
    $('list-filter-unit').innerHTML = optsHtml;
    $('map-filter-unit').value = state.filterUnit;
    $('list-filter-unit').value = state.filterUnit;

    // Datalist saran unit untuk form Tambah TO & Tambah User Admin
    const dl = $('unit-datalist');
    if (dl) {
      dl.innerHTML = state.units.map((u) => `<option value="${AppUtils.escapeHtml(u)}"></option>`).join('');
    }
  }

  // ==================== DASHBOARD & DAFTAR TO ====================
  function updateDashboardStats() {
    const scoped = getUnitFilteredCustomers();
    const total = scoped.length;
    const done = scoped.filter((c) => c.status === 'SUDAH').length;
    const ulang = scoped.filter((c) => c.status === 'ULANG').length;
    const pending = total - done;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    $('map-stat-total').textContent = total;
    $('map-stat-done').textContent = done;
    $('map-stat-pending').textContent = total - done - ulang;
    const ulangWrap = $('map-stat-ulang-wrap');
    if (ulangWrap) {
      ulangWrap.classList.toggle('hidden', ulang === 0);
      $('map-stat-ulang').textContent = ulang;
    }

    $('stat-total').textContent = total;
    $('stat-done').textContent = done;
    $('stat-pending').textContent = pending;
    $('dash-percent').textContent = pct + '%';

    // Update SVG circular progress ring (circumference = 2 * PI * 40 = 251.33)
    const ringEl = $('dash-ring-fill');
    if (ringEl) {
      const circumference = 251.33;
      ringEl.style.strokeDashoffset = String(circumference - (circumference * pct) / 100);
    }

    const unitLabel = state.filterUnit !== 'ALL' ? ` • Unit: ${state.filterUnit}` : '';
    $('dash-subtitle').textContent =
      state.session && state.session.user.role === 'admin'
        ? `Total TO seluruh biller${unitLabel}`
        : `Petugas: ${state.session ? state.session.user.nama : '-'}${unitLabel}`;
  }

  function renderCustomerList() {
    const container = $('customer-list');
    const q = state.searchQuery;

    let items = getUnitFilteredCustomers().filter((c) => {
      if (state.filterStatus !== 'ALL' && c.status !== state.filterStatus) return false;
      if (q) {
        const hay = `${c.unit || ''} ${c.idpel} ${c.nama} ${c.alamat} ${c.tarif}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Hitung jarak dari posisi biller (jika GPS tersedia)
    const enriched = items.map((c) => {
      const dist = state.userLocation
        ? AppUtils.haversineMeters(state.userLocation.lat, state.userLocation.lng, c.lat, c.lng)
        : null;
      return { ...c, _dist: dist };
    });

    if (state.sortNearest && state.userLocation) {
      enriched.sort((a, b) => (a._dist == null ? Infinity : a._dist) - (b._dist == null ? Infinity : b._dist));
    } else {
      // Prioritas: ULANG (Hitam) paling atas -> BELUM (Merah) -> SUDAH (Hijau)
      const rankStatus = (s) => (s === 'ULANG' ? 0 : s === 'BELUM' ? 1 : 2);
      enriched.sort((a, b) => rankStatus(a.status) - rankStatus(b.status));
    }

    if (!enriched.length) {
      container.innerHTML = `<div class="empty-state">Tidak ada data pelanggan yang sesuai filter.</div>`;
      $('customer-pagination').classList.add('hidden');
      return;
    }

    // Pagination 25 / 50 / 100
    const totalItems = enriched.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / state.custPageSize));
    if (state.custPage > totalPages) state.custPage = totalPages;
    const startIdx = (state.custPage - 1) * state.custPageSize;
    const pageSlice = enriched.slice(startIdx, startIdx + state.custPageSize);

    const pgBar = $('customer-pagination');
    pgBar.classList.toggle('hidden', totalItems <= 10);
    $('pg-cust-info').textContent = `Menampilkan ${startIdx + 1}–${Math.min(startIdx + state.custPageSize, totalItems)} dari ${totalItems} TO`;
    $('pg-cust-page').textContent = `${state.custPage} / ${totalPages}`;
    $('pg-cust-prev').disabled = state.custPage <= 1;
    $('pg-cust-next').disabled = state.custPage >= totalPages;

    container.innerHTML = pageSlice
      .map((c) => {
        const isDone = c.status === 'SUDAH';
        const isUlang = c.status === 'ULANG';
        const rowCls = isUlang ? 'is-ulang' : isDone ? 'is-done' : '';
        const pillCls = isUlang ? 'ulang' : isDone ? 'done' : 'pending';
        const pillTxt = isUlang ? 'ULANG' : isDone ? 'SUDAH' : 'BELUM';

        const metaParts = [`${AppUtils.escapeHtml(c.tarif || '-')}/${AppUtils.escapeHtml(c.daya || 0)} VA`];
        if (c.jam_nyala !== '' && c.jam_nyala != null) metaParts.push(`JN ${AppUtils.escapeHtml(c.jam_nyala)}`);
        if (c.pemakaian_kwh !== '' && c.pemakaian_kwh != null) metaParts.push(`${AppUtils.escapeHtml(c.pemakaian_kwh)} kWh`);
        if (c._dist != null) metaParts.push(AppUtils.formatDistance(c._dist));
        if (state.routeIndexMap[c.idpel]) metaParts.push(`Urutan #${state.routeIndexMap[c.idpel]}`);

        const gmapsUrl = AppUtils.buildSingleGmapsUrl(c.lat, c.lng);
        const noteHtml = isUlang && c.catatan_admin
          ? `<div class="to-note-mini">Catatan: ${AppUtils.escapeHtml(c.catatan_admin)}</div>`
          : '';

        return `
          <div class="to-row ${rowCls}">
            <div class="to-row-main">
              <div class="to-row-line1">
                ${c.unit ? `<span class="to-unit">${AppUtils.escapeHtml(c.unit)}</span>` : ''}
                <span class="to-idpel">${AppUtils.escapeHtml(c.idpel)}</span>
                <span class="to-name">${AppUtils.escapeHtml(c.nama)}</span>
                <span class="status-pill ${pillCls}">${pillTxt}</span>
              </div>
              <div class="to-row-line2">
                <span>${metaParts.join(' • ')}</span>
                <span class="to-dot-sep">|</span>
                <span class="to-addr">${AppUtils.escapeHtml(c.alamat)}</span>
              </div>
              ${noteHtml}
            </div>
            <div class="to-row-right">
              <a href="${gmapsUrl}" target="_blank" rel="noopener" class="row-act-btn" title="Buka rute di Google Maps">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
                Maps
              </a>
              <button type="button" class="row-act-btn primary" data-open-idpel="${AppUtils.escapeHtml(c.idpel)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                View
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('[data-open-idpel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cust = state.customers.find((x) => x.idpel === btn.dataset.openIdpel);
        if (cust) openCustomerModal(cust);
      });
    });
  }

  // ==================== JALUR PETA TO TERDEKAT / SEARAH JALAN ====================
  async function buildNearestRoute() {
    const scoped = getUnitFilteredCustomers();
    const pending = scoped.filter(
      (c) => c.status !== 'SUDAH' && c.lat !== null && c.lng !== null && !isNaN(c.lat) && !isNaN(c.lng)
    );
    if (!pending.length) {
      AppUtils.showToast('Semua TO pada unit ini sudah selesai diisi!', 'success');
      clearRoute();
      return;
    }

    const btn = $('btn-build-route');
    const btnLbl = btn.querySelector('span');
    btn.disabled = true;
    if (btnLbl) btnLbl.textContent = 'Menyusun jalur...';

    try {
      // Coba ambil posisi GPS biller terbaru sebagai titik awal
      if (!state.userLocation) {
        await refreshUserLocation(false);
      }
      const startLat = state.userLocation ? state.userLocation.lat : null;
      const startLng = state.userLocation ? state.userLocation.lng : null;

      const ordered = AppUtils.optimizeRouteOrder(startLat, startLng, pending);
      state.activeRoute = ordered;
      state.routeIndexMap = {};
      ordered.forEach((c, idx) => {
        state.routeIndexMap[c.idpel] = idx + 1;
      });

      // Render ulang pin dengan nomor urut 1, 2, 3...
      AppMap.renderCustomers(scoped, state.routeIndexMap, false);
      renderCustomerList();

      // Hitung jalur jalan raya searah via OSRM
      const waypoints = [];
      if (state.userLocation) {
        waypoints.push({ lat: state.userLocation.lat, lng: state.userLocation.lng });
      }
      ordered.forEach((c) => waypoints.push({ lat: c.lat, lng: c.lng }));

      const routeRes = await AppUtils.fetchOsrmRoadRoute(waypoints);
      AppMap.drawRoute(routeRes.coords, routeRes.isRoad);

      // Tampilkan panel urutan TO
      $('btn-clear-route').classList.remove('hidden');
      $('route-panel').classList.remove('hidden');
      const mins = Math.max(1, Math.round((routeRes.durationSec || 0) / 60));
      $('route-summary-text').textContent = `${ordered.length} TO tersisa • Total ${AppUtils.formatDistance(routeRes.distanceM)} (~${mins} menit)`;

      renderRouteStopsList(ordered);
      AppUtils.showToast(`Jalur ${ordered.length} TO terdekat siap digunakan!`, 'success');
    } finally {
      btn.disabled = false;
      if (btnLbl) btnLbl.textContent = 'Jalur Terdekat';
    }
  }

  async function rebuildActiveRouteQuietly() {
    const scoped = getUnitFilteredCustomers();
    const pending = scoped.filter((c) => c.status !== 'SUDAH' && c.lat !== null && c.lng !== null);
    if (!pending.length) {
      clearRoute();
      return;
    }
    const startLat = state.userLocation ? state.userLocation.lat : null;
    const startLng = state.userLocation ? state.userLocation.lng : null;
    const ordered = AppUtils.optimizeRouteOrder(startLat, startLng, pending);
    state.activeRoute = ordered;
    state.routeIndexMap = {};
    ordered.forEach((c, idx) => (state.routeIndexMap[c.idpel] = idx + 1));

    AppMap.renderCustomers(scoped, state.routeIndexMap, false);
    const waypoints = state.userLocation ? [{ lat: state.userLocation.lat, lng: state.userLocation.lng }] : [];
    ordered.forEach((c) => waypoints.push({ lat: c.lat, lng: c.lng }));
    const routeRes = await AppUtils.fetchOsrmRoadRoute(waypoints);
    AppMap.drawRoute(routeRes.coords, routeRes.isRoad);
    renderRouteStopsList(ordered);
  }

  function renderRouteStopsList(ordered) {
    const listEl = $('route-stops-list');
    listEl.innerHTML = ordered
      .map((c, idx) => {
        const prevLat = idx === 0
          ? (state.userLocation ? state.userLocation.lat : null)
          : ordered[idx - 1].lat;
        const prevLng = idx === 0
          ? (state.userLocation ? state.userLocation.lng : null)
          : ordered[idx - 1].lng;
        const segDist = prevLat !== null ? AppUtils.haversineMeters(prevLat, prevLng, c.lat, c.lng) : null;

        return `
          <div class="route-stop-item" data-stop-idpel="${AppUtils.escapeHtml(c.idpel)}">
            <div class="route-stop-num">${idx + 1}</div>
            <div class="route-stop-info">
              <strong>${AppUtils.escapeHtml(c.nama)} (${AppUtils.escapeHtml(c.idpel)})</strong>
              <span>${AppUtils.escapeHtml(c.alamat)}${segDist != null ? ' • +' + AppUtils.formatDistance(segDist) : ''}</span>
            </div>
            <button type="button" class="btn btn-sm btn-primary">Input</button>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-stop-idpel]').forEach((row) => {
      row.addEventListener('click', () => {
        const cust = state.customers.find((x) => x.idpel === row.dataset.stopIdpel);
        if (cust) {
          AppMap.focusPoint(cust.lat, cust.lng, 17);
          openCustomerModal(cust);
        }
      });
    });
  }

  function clearRoute() {
    state.activeRoute = [];
    state.routeIndexMap = {};
    AppMap.clearRoute();
    AppMap.renderCustomers(getUnitFilteredCustomers(), {}, false);
    $('route-panel').classList.add('hidden');
    $('btn-clear-route').classList.add('hidden');
    renderCustomerList();
  }

  // ==================== MODAL DETAIL PELANGGAN & INPUT EVIDEN ====================
  function openCustomerModal(cust) {
    state.selectedCustomer = cust;
    state.pendingPhotos = { eviden: null, rumah: null };
    state.hiddenCaptureGps = null;

    // Diam-diam tangkap GPS aktual saat modal dibuka (tidak ditampilkan di UI biller!)
    AppUtils.getSilentGps(10000).then((gps) => {
      if (gps) {
        state.hiddenCaptureGps = gps;
        state.userLocation = gps;
        AppMap.setUserLocation(gps.lat, gps.lng, false);
      }
    });

    const isDone = cust.status === 'SUDAH';
    const isUlang = cust.status === 'ULANG';
    const isAdmin = state.session && state.session.user.role === 'admin';

    const pill = $('modal-status-pill');
    pill.textContent = isUlang ? 'PERIKSA ULANG' : isDone ? 'SUDAH DIISI' : 'BELUM DIISI';
    pill.className = 'status-pill ' + (isUlang ? 'ulang' : isDone ? 'done' : 'pending');

    // Banner catatan admin untuk TO Periksa Ulang (Hitam)
    const noteBox = $('modal-admin-note');
    noteBox.classList.toggle('hidden', !isUlang);
    if (isUlang) {
      $('modal-admin-note-text').textContent = cust.catatan_admin
        ? `Catatan Admin: ${cust.catatan_admin} — Data baru akan tersimpan sebagai kunjungan berikutnya tanpa menimpa data lama.`
        : 'Admin meminta pemeriksaan / pengantaran ulang untuk pelanggan ini. Data baru akan tersimpan tanpa menimpa data sebelumnya.';
    }

    $('modal-cust-name').textContent = cust.nama || '-';
    $('modal-cust-idpel').textContent = 'IDPEL: ' + cust.idpel;
    const unitPill = $('modal-cust-unit-pill');
    unitPill.textContent = cust.unit || 'Tanpa Unit';
    unitPill.classList.toggle('hidden', !cust.unit);
    $('modal-cust-tarif').textContent = `${cust.tarif || '-'} / ${cust.daya || 0} VA`;
    $('modal-cust-jamnyala').textContent =
      cust.jam_nyala !== '' && cust.jam_nyala != null ? `${cust.jam_nyala} jam` : '-';
    $('modal-cust-kwh').textContent =
      cust.pemakaian_kwh !== '' && cust.pemakaian_kwh != null ? `${cust.pemakaian_kwh} kWh` : '-';
    $('modal-cust-assigned').textContent = cust.petugas_assigned || 'Semua Biller';
    $('modal-cust-alamat').textContent = cust.alamat || '-';
    $('modal-gmaps-link').href = AppUtils.buildSingleGmapsUrl(cust.lat, cust.lng);

    // Foto referensi pelanggan (Foto kWh & Foto Bangunan)
    setOptionalImage($('modal-foto-kwh'), $('modal-foto-kwh-empty'), cust.foto_kwh, `Foto kWh - ${cust.idpel}`);
    setOptionalImage($('modal-foto-bangunan'), $('modal-foto-bangunan-empty'), cust.foto_bangunan, `Foto Bangunan - ${cust.nama}`);

    // Reset form input eviden
    $('eviden-form').reset();
    $('input-status-serah').value = '';
    document.querySelectorAll('input[name="status_serah_radio"]').forEach((r) => (r.checked = false));
    $('input-petugas-label').textContent = `${state.session.user.nama} (${state.session.user.username})`;
    $('eviden-error').classList.add('hidden');
    resetPhotoPreview('eviden');
    resetPhotoPreview('rumah');

    // Jika sudah pernah ada data eviden tercatat (baik SUDAH maupun ULANG)
    if (cust.eviden) {
      $('recorded-eviden-box').classList.remove('hidden');
      const kunjLabel = cust.eviden.kunjungan_ke ? `Kunjungan #${cust.eviden.kunjungan_ke} • ` : '';
      $('rec-waktu').textContent = kunjLabel + (cust.eviden.waktu_input || '-');
      $('rec-status').textContent = cust.eviden.status_serah || '-';
      $('rec-petugas').textContent = `${cust.eviden.petugas_nama || cust.eviden.petugas_username || '-'}`;
      $('rec-ket').textContent = cust.eviden.keterangan || '-';
      $('rec-foto-eviden').src = AppUtils.normalizeImageUrl(cust.eviden.foto_eviden_url);
      $('rec-foto-rumah').src = AppUtils.normalizeImageUrl(cust.eviden.foto_rumah_url);

      // Blok GPS Hidden HANYA tampil untuk Administrator!
      if (isAdmin && cust.eviden.gps_input_hidden) {
        $('rec-admin-gps-box').classList.remove('hidden');
        $('rec-hidden-gps').textContent = cust.eviden.gps_input_hidden;
        const j = cust.eviden.jarak_dari_pelanggan_m;
        const warnM = window.APP_CONFIG.ADMIN_DISTANCE_WARN_METERS || 100;
        $('rec-jarak-badge').innerHTML =
          j != null
            ? `<span class="status-pill ${j > warnM ? 'warn' : 'done'}">${AppUtils.formatDistance(j)} ${j > warnM ? '(Jauh!)' : '(Sesuai)'}</span>`
            : '-';
        const [gLat, gLng] = cust.eviden.gps_input_hidden.split(',').map(Number);
        $('rec-hidden-gmaps-link').href = AppUtils.buildSingleGmapsUrl(gLat, gLng);
      } else {
        $('rec-admin-gps-box').classList.add('hidden');
      }

      // Hak akses: Biller HANYA boleh edit/hapus data eviden milik dirinya sendiri; Admin boleh verifikasi & semua aksi
      const isOwnEviden = String(cust.eviden.petugas_username || '').toLowerCase() === String(state.session.user.username || '').toLowerCase();
      const canModify = isAdmin || isOwnEviden;

      if (isUlang) {
        $('eviden-form').classList.remove('hidden');
        $('btn-show-reinput').classList.add('hidden');
        $('btn-delete-my-eviden').classList.add('hidden');
        $('btn-admin-reset-belum').classList.add('hidden');
        $('rec-readonly-note').classList.add('hidden');
      } else {
        $('eviden-form').classList.add('hidden');
        $('btn-show-reinput').classList.toggle('hidden', !canModify);
        $('btn-delete-my-eviden').classList.toggle('hidden', !canModify);
        $('btn-delete-my-eviden').textContent = isAdmin && !isOwnEviden ? 'Hapus Eviden' : 'Hapus Inputan Saya';
        $('btn-admin-reset-belum').classList.toggle('hidden', !isAdmin);
        $('rec-readonly-note').classList.toggle('hidden', canModify);
      }
    } else {
      $('recorded-eviden-box').classList.add('hidden');
      $('btn-admin-reset-belum').classList.add('hidden');
      $('btn-delete-my-eviden').classList.add('hidden');
      $('rec-readonly-note').classList.add('hidden');
      $('eviden-form').classList.remove('hidden');
    }

    $('customer-modal').classList.remove('hidden');
  }

  function closeCustomerModal() {
    $('customer-modal').classList.add('hidden');
    state.selectedCustomer = null;
  }

  function setOptionalImage(imgEl, emptyEl, src, altText) {
    const cleanSrc = AppUtils.normalizeImageUrl(src);
    if (cleanSrc) {
      imgEl.src = cleanSrc;
      imgEl.alt = altText;
      imgEl.classList.remove('hidden');
      emptyEl.classList.add('hidden');
    } else {
      imgEl.removeAttribute('src');
      imgEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
    }
  }

  function resetPhotoPreview(kind) {
    $(`preview-${kind}-wrap`).classList.add('hidden');
    $(`placeholder-${kind}`).classList.remove('hidden');
    $(`preview-${kind}-img`).removeAttribute('src');
  }

  async function handlePhotoInput(event, kind) {
    const file = event.target.files && event.target.files[0];
    if (!file || !state.selectedCustomer) return;

    try {
      const label = kind === 'eviden' ? 'EVIDEN ANTAR SURAT' : 'FOTO RUMAH';
      const compressed = await AppUtils.compressAndWatermarkImage(file, {
        label,
        unit: state.selectedCustomer.unit || '',
        idpel: state.selectedCustomer.idpel,
        petugas: state.session.user.nama,
        waktu: AppUtils.formatNowIndo()
      });
      state.pendingPhotos[kind] = compressed;
      $(`preview-${kind}-img`).src = compressed;
      $(`preview-${kind}-wrap`).classList.remove('hidden');
      $(`placeholder-${kind}`).classList.add('hidden');
    } catch (err) {
      AppUtils.showToast(err.message || 'Gagal memproses foto.', 'error');
    }
  }

  async function handleEvidenSubmit(e) {
    e.preventDefault();
    const cust = state.selectedCustomer;
    if (!cust) return;

    const errEl = $('eviden-error');
    errEl.classList.add('hidden');

    const statusSerah = $('input-status-serah').value;
    const keterangan = $('input-keterangan').value.trim();

    if (!state.pendingPhotos.eviden) {
      errEl.textContent = 'Mohon ambil Foto Eviden Antar Surat terlebih dahulu.';
      errEl.classList.remove('hidden');
      return;
    }
    if (!state.pendingPhotos.rumah) {
      errEl.textContent = 'Mohon ambil Foto Rumah terlebih dahulu.';
      errEl.classList.remove('hidden');
      return;
    }
    if (!statusSerah) {
      errEl.textContent = 'Mohon pilih Status Penyerahan Surat.';
      errEl.classList.remove('hidden');
      return;
    }

    const btn = $('btn-submit-eviden');
    btn.disabled = true;
    btn.textContent = 'Menyimpan eviden...';

    try {
      // Ambil GPS diam-diam paling baru saat tombol simpan ditekan
      const freshGps = (await AppUtils.getSilentGps(5000)) || state.hiddenCaptureGps || state.userLocation;

      const payload = {
        idpel: cust.idpel,
        status_serah: statusSerah,
        keterangan: keterangan,
        foto_eviden_base64: state.pendingPhotos.eviden,
        foto_rumah_base64: state.pendingPhotos.rumah,
        hidden_lat: freshGps ? freshGps.lat : null,
        hidden_lng: freshGps ? freshGps.lng : null,
        hidden_accuracy: freshGps ? freshGps.accuracy : null
      };

      const res = await AppApi.request('submitEviden', payload);

      if (!res.ok) {
        if (res.code === 'UNAUTHORIZED') {
          AppUtils.showToast('Akun Anda dipakai login di perangkat lain. Silakan login ulang.', 'error', 5000);
          closeCustomerModal();
          logout(false);
          return;
        }
        if (res.code === 'BUSY') {
          AppUtils.enqueueEviden(payload);
          updateQueueBadge();
          AppUtils.showToast('Server sedang ramai. Data diamankan di antrean HP & siap dikirim ulang.', 'warn', 4500);
          closeCustomerModal();
          return;
        }
        errEl.textContent = res.error || 'Gagal menyimpan eviden.';
        errEl.classList.remove('hidden');
        return;
      }

      // Berhasil tersimpan -> perbarui state lokal & tampilan peta langsung!
      AppUtils.removeQueuedByIdpel(cust.idpel);
      updateQueueBadge();
      AppUtils.showToast(`Eviden ${cust.nama} berhasil tersimpan.`, 'success');
      closeCustomerModal();
      await loadAllData(false);
    } catch (err) {
      // Gagal jaringan / sinyal putus -> simpan otomatis di antrean offline HP!
      const fallbackGps = state.hiddenCaptureGps || state.userLocation;
      AppUtils.enqueueEviden({
        idpel: cust.idpel,
        status_serah: statusSerah,
        keterangan: keterangan,
        foto_eviden_base64: state.pendingPhotos.eviden,
        foto_rumah_base64: state.pendingPhotos.rumah,
        hidden_lat: fallbackGps ? fallbackGps.lat : null,
        hidden_lng: fallbackGps ? fallbackGps.lng : null,
        hidden_accuracy: fallbackGps ? fallbackGps.accuracy : null
      });
      updateQueueBadge();
      AppUtils.showToast('Sinyal terputus. Eviden tersimpan di antrean HP dan siap dikirim ulang.', 'warn', 5000);
      closeCustomerModal();
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Eviden';
    }
  }

  function updateQueueBadge() {
    const count = AppUtils.getQueue().length;
    $('queue-count').textContent = count;
    $('btn-queue-sync').classList.toggle('hidden', count === 0);
  }

  async function syncOfflineQueue() {
    const queue = AppUtils.getQueue();
    if (!queue.length) return;
    AppUtils.showToast(`Mengirim ${queue.length} antrean eviden...`, 'info', 2000);

    let sent = 0;
    for (const item of queue) {
      try {
        const res = await AppApi.request('submitEviden', item);
        if (res.ok) {
          AppUtils.removeQueuedByIdpel(item.idpel);
          sent++;
        }
      } catch (_) {
        break;
      }
    }
    updateQueueBadge();
    if (sent > 0) {
      AppUtils.showToast(`${sent} antrean eviden berhasil terkirim.`, 'success');
      await loadAllData(false);
    } else {
      AppUtils.showToast('Masih gagal mengirim antrean. Cek koneksi internet.', 'warn');
    }
  }

  // ==================== PANEL ADMINISTRATOR ====================
  function renderAdminView() {
    if (!state.session || state.session.user.role !== 'admin') return;

    // 0A. Peringkat Petugas (Biller paling banyak mengerjakan TO)
    const lbMap = {};
    state.customers.forEach((c) => {
      const assigned = c.petugas_assigned || '';
      if (assigned) {
        if (!lbMap[assigned]) lbMap[assigned] = { username: assigned, nama: assigned, assignedTotal: 0, doneCount: 0 };
        lbMap[assigned].assignedTotal++;
      }
      if (c.status === 'SUDAH' && c.eviden && c.eviden.petugas_username) {
        const u = c.eviden.petugas_username;
        if (!lbMap[u]) lbMap[u] = { username: u, nama: c.eviden.petugas_nama || u, assignedTotal: 0, doneCount: 0 };
        lbMap[u].nama = c.eviden.petugas_nama || lbMap[u].nama;
        lbMap[u].doneCount++;
      }
    });
    // Hitung juga dari laporan historis jika ada petugas yang sudah input
    state.reports.forEach((r) => {
      const u = r.petugas_username;
      if (!u) return;
      if (!lbMap[u]) lbMap[u] = { username: u, nama: r.petugas_nama || u, assignedTotal: 0, doneCount: 0 };
      lbMap[u].nama = r.petugas_nama || lbMap[u].nama;
    });

    const leaderboard = Object.values(lbMap).sort((a, b) => {
      if (b.doneCount !== a.doneCount) return b.doneCount - a.doneCount;
      return b.assignedTotal - a.assignedTotal;
    });

    $('admin-leaderboard').innerHTML = leaderboard.length
      ? leaderboard
          .map((item, idx) => {
            const rank = idx + 1;
            const rankCls = rank <= 3 ? `rank-${rank}` : '';
            const sisa = Math.max(0, item.assignedTotal - item.doneCount);
            const pct = item.assignedTotal > 0 ? Math.round((item.doneCount / item.assignedTotal) * 100) : (item.doneCount > 0 ? 100 : 0);
            return `
              <div class="lb-row">
                <div class="lb-rank ${rankCls}">#${rank}</div>
                <div class="lb-info">
                  <strong>${AppUtils.escapeHtml(item.nama)} <span class="muted-text">(${AppUtils.escapeHtml(item.username)})</span></strong>
                  <span>Target tugas: ${item.assignedTotal} TO • Sisa: ${sisa} TO • Progres ${pct}%</span>
                </div>
                <div class="lb-score">
                  <b>${item.doneCount}</b>
                  <small>TO Selesai</small>
                </div>
              </div>
            `;
          })
          .join('')
      : '<div class="muted-text">Belum ada aktivitas petugas.</div>';

    // 0B. Rekap Per Unit (Dinamis sesuai Master TO)
    const byUnit = {};
    state.customers.forEach((c) => {
      const key = c.unit || '(Tanpa Unit)';
      if (!byUnit[key]) byUnit[key] = { total: 0, done: 0 };
      byUnit[key].total++;
      if (c.status === 'SUDAH') byUnit[key].done++;
    });

    $('admin-unit-summary').innerHTML = Object.keys(byUnit)
      .sort()
      .map((u) => {
        const o = byUnit[u];
        const pct = o.total ? Math.round((o.done / o.total) * 100) : 0;
        return `
          <div class="officer-card">
            <strong>${AppUtils.escapeHtml(u)}</strong>
            <div class="officer-nums">Sudah: <b>${o.done}</b> • Belum: <b>${o.total - o.done}</b> • Total: <b>${o.total}</b> (${pct}%)</div>
            <div class="progress-track" style="margin:0;background:#e2e8f0;height:6px;">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('') || '<div class="muted-text">Belum ada data unit.</div>';

    // 1. Rekap Per Petugas
    const byOfficer = {};
    state.customers.forEach((c) => {
      const key = c.petugas_assigned || '(belum ditentukan)';
      if (!byOfficer[key]) byOfficer[key] = { total: 0, done: 0 };
      byOfficer[key].total++;
      if (c.status === 'SUDAH') byOfficer[key].done++;
    });

    const officerGrid = $('admin-officer-summary');
    officerGrid.innerHTML = Object.keys(byOfficer)
      .sort()
      .map((u) => {
        const o = byOfficer[u];
        const pct = o.total ? Math.round((o.done / o.total) * 100) : 0;
        return `
          <div class="officer-card">
            <strong>${AppUtils.escapeHtml(u)}</strong>
            <div class="officer-nums">Sudah: <b>${o.done}</b> • Belum: <b>${o.total - o.done}</b> • Total: <b>${o.total}</b> (${pct}%)</div>
            <div class="progress-track" style="margin:0;background:#e2e8f0;height:6px;">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('') || '<div class="muted-text">Belum ada data TO.</div>';

    // 2. Dropdown filter unit & petugas di laporan (dinamis dari database)
    const selUnit = $('admin-filter-unit');
    const prevUnit = selUnit.value;
    const uniqueUnits = [...new Set([...state.units, ...state.reports.map((r) => r.unit).filter(Boolean)])].sort();
    selUnit.innerHTML = `<option value="ALL">Semua Unit</option>` +
      uniqueUnits.map((u) => `<option value="${AppUtils.escapeHtml(u)}">${AppUtils.escapeHtml(u)}</option>`).join('');
    if (uniqueUnits.includes(prevUnit)) selUnit.value = prevUnit;

    const sel = $('admin-filter-officer');
    const prevVal = sel.value;
    const uniqueOfficers = [...new Set(state.reports.map((r) => r.petugas_username).filter(Boolean))].sort();
    sel.innerHTML = `<option value="ALL">Semua Petugas</option>` +
      uniqueOfficers.map((u) => `<option value="${AppUtils.escapeHtml(u)}">${AppUtils.escapeHtml(u)}</option>`).join('');
    if (uniqueOfficers.includes(prevVal)) sel.value = prevVal;

    renderAdminUsersList();
    renderAdminReportsList();
  }

  function renderAdminUsersList() {
    const el = $('admin-users-list');
    if (!el) return;
    if (!state.users.length) {
      el.innerHTML = '<div class="muted-text">Belum ada data user. Klik "Tambah User" untuk menambahkan petugas biller.</div>';
      return;
    }
    el.innerHTML = state.users
      .map((u) => {
        const isActive = u.aktif === 'YA';
        const isSelf = state.session && state.session.user.username === u.username;
        const statusBadge = !isActive
          ? '<span class="status-pill pending">NONAKTIF</span>'
          : u.is_online
          ? '<span class="status-pill done">ONLINE</span>'
          : '<span class="status-pill" style="background:#f1f5f9;color:#64748b;">OFFLINE</span>';
        const loginMeta = u.is_online
          ? `Login: ${AppUtils.escapeHtml(u.login_at || '-')} (${AppUtils.escapeHtml(u.device_info || '-')})`
          : 'Belum sedang login';
        const kickBtn = u.is_online && !isSelf
          ? `<button type="button" class="row-act-btn" data-kick-user="${AppUtils.escapeHtml(u.username)}">Keluarkan</button>`
          : '';
        const toggleBtn = !isSelf
          ? `<button type="button" class="row-act-btn ${isActive ? '' : 'primary'}" data-toggle-user="${AppUtils.escapeHtml(u.username)}" data-next-aktif="${isActive ? 'TIDAK' : 'YA'}">${isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>`
          : '';
        return `
          <div class="lb-row">
            <div class="lb-info">
              <strong>${AppUtils.escapeHtml(u.nama)} <span class="muted-text">(${AppUtils.escapeHtml(u.username)} • ${AppUtils.escapeHtml(u.role.toUpperCase())} • Unit: ${AppUtils.escapeHtml(u.unit)})</span></strong>
              <span>${loginMeta}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
              ${statusBadge}
              ${kickBtn}
              ${toggleBtn}
            </div>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('[data-kick-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uname = btn.dataset.kickUser;
        if (!confirm(`Paksa logout sesi aktif user "${uname}"?`)) return;
        const res = await AppApi.request('forceLogoutUser', { username: uname });
        if (res.ok) {
          AppUtils.showToast(`Sesi ${uname} berhasil dikeluarkan.`, 'success');
          await loadAllData(false);
        } else {
          AppUtils.showToast(res.error || 'Gagal mengeluarkan sesi.', 'error');
        }
      });
    });

    el.querySelectorAll('[data-toggle-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uname = btn.dataset.toggleUser;
        const nextAktif = btn.dataset.nextAktif;
        const res = await AppApi.request('toggleUserActive', { username: uname, aktif: nextAktif });
        if (res.ok) {
          AppUtils.showToast(`Akun ${uname} sekarang ${nextAktif === 'YA' ? 'AKTIF' : 'NONAKTIF'}.`, 'success');
          await loadAllData(false);
        } else {
          AppUtils.showToast(res.error || 'Gagal mengubah status akun.', 'error');
        }
      });
    });
  }

  function renderAdminReportsList() {
    const listEl = $('admin-report-list');
    const unitFilter = $('admin-filter-unit').value;
    const officerFilter = $('admin-filter-officer').value;
    const distFilter = $('admin-filter-distance').value;
    const warnLimit = window.APP_CONFIG.ADMIN_DISTANCE_WARN_METERS || 100;

    const filtered = state.reports.filter((r) => {
      if (unitFilter !== 'ALL' && r.unit !== unitFilter) return false;
      if (officerFilter !== 'ALL' && r.petugas_username !== officerFilter) return false;
      if (distFilter === 'WARN' && !(r.jarak_dari_pelanggan_m != null && r.jarak_dari_pelanggan_m > warnLimit)) return false;
      if (distFilter === 'OK' && !(r.jarak_dari_pelanggan_m != null && r.jarak_dari_pelanggan_m <= warnLimit)) return false;
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state">Belum ada laporan eviden yang cocok.</div>`;
      $('report-pagination').classList.add('hidden');
      return;
    }

    // Pagination Laporan Admin (25 / 50 / 100)
    const totalRep = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRep / state.repPageSize));
    if (state.repPage > totalPages) state.repPage = totalPages;
    const startIdx = (state.repPage - 1) * state.repPageSize;
    const repSlice = filtered.slice(startIdx, startIdx + state.repPageSize);

    $('report-pagination').classList.toggle('hidden', totalRep <= 10);
    $('pg-rep-info').textContent = `Menampilkan ${startIdx + 1}–${Math.min(startIdx + state.repPageSize, totalRep)} dari ${totalRep} laporan`;
    $('pg-rep-page').textContent = `${state.repPage} / ${totalPages}`;
    $('pg-rep-prev').disabled = state.repPage <= 1;
    $('pg-rep-next').disabled = state.repPage >= totalPages;

    listEl.innerHTML = repSlice
      .map((r) => {
        const isWarn = r.jarak_dari_pelanggan_m != null && r.jarak_dari_pelanggan_m > warnLimit;
        const distBadge =
          r.jarak_dari_pelanggan_m != null
            ? `<span class="status-pill ${isWarn ? 'warn' : 'done'}">${AppUtils.formatDistance(r.jarak_dari_pelanggan_m)} ${isWarn ? '(Jauh)' : '(Sesuai)'}</span>`
            : `<span class="status-pill">GPS N/A</span>`;

        const hiddenCoords = (r.gps_input_hidden || '').split(',').map(Number);
        const hiddenLink =
          hiddenCoords.length === 2 && !isNaN(hiddenCoords[0])
            ? `<a href="${AppUtils.buildSingleGmapsUrl(hiddenCoords[0], hiddenCoords[1])}" target="_blank" rel="noopener" class="link-inline">Buka Maps</a>`
            : '';

        const extraEnergy = [
          r.jam_nyala !== '' && r.jam_nyala != null ? `JN ${AppUtils.escapeHtml(r.jam_nyala)} jam` : '',
          r.pemakaian_kwh !== '' && r.pemakaian_kwh != null ? `${AppUtils.escapeHtml(r.pemakaian_kwh)} kWh` : ''
        ].filter(Boolean).join(' • ');

        const kunjBadge = `<span class="status-pill ${r.kunjungan_ke > 1 ? 'ulang' : ''}" style="${r.kunjungan_ke > 1 ? '' : 'background:#f1f5f9;color:#334155;'}">Kunjungan #${r.kunjungan_ke || 1}</span>`;

        return `
          <div class="report-card ${isWarn ? 'warn-border' : ''}">
            <div class="report-card-top">
              <div>
                <strong>${AppUtils.escapeHtml(r.nama)}</strong>
                <div class="cust-idpel">${r.unit ? AppUtils.escapeHtml(r.unit) + ' • ' : ''}${AppUtils.escapeHtml(r.idpel)} • ${AppUtils.escapeHtml(r.tarif)}/${AppUtils.escapeHtml(r.daya)} VA${extraEnergy ? ' • ' + extraEnergy : ''}</div>
                <div class="muted-text">${AppUtils.escapeHtml(r.alamat)}</div>
              </div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;">
                ${kunjBadge}
                ${distBadge}
              </div>
            </div>

            <div class="recorded-meta">
              <div><span class="k">Waktu Input</span><strong>${AppUtils.escapeHtml(r.waktu_input)}</strong></div>
              <div><span class="k">Petugas</span><strong>${AppUtils.escapeHtml(r.petugas_nama)} (${AppUtils.escapeHtml(r.petugas_username)})</strong></div>
              <div><span class="k">Status Serah</span><strong>${AppUtils.escapeHtml(r.status_serah)}</strong></div>
              <div><span class="k">Keterangan</span><span>${AppUtils.escapeHtml(r.keterangan || '-')}</span></div>
            </div>

            <div class="report-coords">
              <div>
                <div class="muted-text">Maps Pelanggan</div>
                <code>${AppUtils.escapeHtml(r.gps_pelanggan || '-')}</code>
              </div>
              <div>
                <div class="muted-text">Maps Saat Input (Hidden) ${hiddenLink}</div>
                <code>${AppUtils.escapeHtml(r.gps_input_hidden || 'Tidak terekam')}</code>
              </div>
            </div>

            <div class="ref-photos">
              <div class="ref-photo-box">
                <div class="ref-photo-lbl">Foto Eviden Antar Surat</div>
                <img src="${AppUtils.escapeHtml(AppUtils.normalizeImageUrl(r.foto_eviden_url))}" class="zoomable-img" loading="lazy" alt="Eviden ${AppUtils.escapeHtml(r.idpel)}" />
              </div>
              <div class="ref-photo-box">
                <div class="ref-photo-lbl">Foto Rumah</div>
                <img src="${AppUtils.escapeHtml(AppUtils.normalizeImageUrl(r.foto_rumah_url))}" class="zoomable-img" loading="lazy" alt="Rumah ${AppUtils.escapeHtml(r.idpel)}" />
              </div>
            </div>

            <div class="recorded-actions">
              <button type="button" class="btn btn-dark btn-sm" data-reset-idpel="${AppUtils.escapeHtml(r.idpel)}" data-reset-nama="${AppUtils.escapeHtml(r.nama)}">Periksa Ulang (TO Hitam)</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-reset-idpel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        resetCustomerToBelum(btn.dataset.resetIdpel, btn.dataset.resetNama);
      });
    });
  }

  // ==================== ADMIN: IMPORT TO & TAMBAH USER ====================
  async function handleSingleToSubmit(e) {
    e.preventDefault();
    const item = {
      unit: $('add-unit').value.trim(),
      idpel: $('add-idpel').value.trim(),
      nama: $('add-nama').value.trim(),
      tarif: $('add-tarif').value.trim(),
      daya: Number($('add-daya').value) || 0,
      alamat: $('add-alamat').value.trim(),
      lat: Number($('add-lat').value),
      lng: Number($('add-lng').value),
      foto_kwh: $('add-foto-kwh').value.trim(),
      foto_bangunan: $('add-foto-bangunan').value.trim(),
      jam_nyala: $('add-jamnyala').value !== '' ? Number($('add-jamnyala').value) : '',
      pemakaian_kwh: $('add-kwh').value !== '' ? Number($('add-kwh').value) : '',
      petugas_assigned: $('add-assigned').value.trim().toLowerCase()
    };

    try {
      const res = await AppApi.request('importCustomers', { customers: [item] });
      if (!res.ok) {
        AppUtils.showToast(res.error || 'Gagal menambah TO.', 'error');
        return;
      }
      if (res.added === 0) {
        AppUtils.showToast('IDPEL sudah ada di database.', 'warn');
        return;
      }
      AppUtils.showToast('Data TO berhasil ditambahkan.', 'success');
      $('single-to-form').reset();
      $('import-modal').classList.add('hidden');
      await loadAllData(false);
    } catch (err) {
      AppUtils.showToast(err.message, 'error');
    }
  }

  function handleCsvFileSelect(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      state.parsedCsvItems = AppUtils.parseCsvCustomers(ev.target.result);
      $('csv-preview-info').textContent = `Ditemukan ${state.parsedCsvItems.length} baris data pelanggan siap diunggah.`;
      $('btn-run-csv-import').disabled = state.parsedCsvItems.length === 0;
    };
    reader.readAsText(file);
  }

  async function handleCsvImportSubmit() {
    if (!state.parsedCsvItems.length) return;
    const btn = $('btn-run-csv-import');
    const resetDup = $('chk-reset-duplicate') ? $('chk-reset-duplicate').checked : false;
    btn.disabled = true;
    btn.textContent = 'Mengunggah...';
    try {
      const res = await AppApi.request('importCustomers', {
        customers: state.parsedCsvItems,
        reset_duplicate: resetDup
      });
      if (!res.ok) {
        AppUtils.showToast(res.error || 'Import CSV gagal.', 'error');
        return;
      }
      const msg = resetDup
        ? `Import selesai: ${res.added} baru, ${res.updated || 0} direset ke BELUM, ${res.skipped} dilewati.`
        : `Import selesai: ${res.added} TO baru ditambahkan (duplikat ditolak: ${res.skipped}).`;
      AppUtils.showToast(msg, 'success', 4500);
      state.parsedCsvItems = [];
      $('input-csv-file').value = '';
      $('csv-preview-info').textContent = '';
      $('import-modal').classList.add('hidden');
      await loadAllData(true);
    } catch (err) {
      AppUtils.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Upload CSV ke Database';
    }
  }

  async function deleteMyEviden(idLaporan, idpel, nama) {
    if (!confirm(`Hapus data eviden terakhir milik Anda untuk "${nama || idpel}" (${idpel})?`)) return;
    try {
      const res = await AppApi.request('deleteEviden', { id_laporan: idLaporan, idpel });
      if (!res.ok) {
        AppUtils.showToast(res.error || 'Gagal menghapus eviden.', 'error');
        return;
      }
      AppUtils.showToast('Data eviden berhasil dihapus.', 'success');
      closeCustomerModal();
      await loadAllData(false);
    } catch (err) {
      AppUtils.showToast(err.message, 'error');
    }
  }

  async function resetCustomerToBelum(idpel, nama) {
    const alasan = prompt(
      `Tandai "${nama || idpel}" (${idpel}) sebagai PERIKSA ULANG (TO warna HITAM)?\n\nData input sebelumnya TIDAK akan dihapus/ditimpa.\nMasukkan catatan alasan (opsional):`,
      'Foto/lokasi perlu diperiksa ulang'
    );
    if (alasan === null) return;
    try {
      const res = await AppApi.request('resetCustomerStatus', {
        idpel,
        status: 'ULANG',
        catatan_admin: alasan.trim()
      });
      if (!res.ok) {
        AppUtils.showToast(res.error || 'Gagal mengubah status.', 'error');
        return;
      }
      AppUtils.showToast(`TO ${idpel} ditandai PERIKSA ULANG (pin hitam di peta).`, 'success');
      closeCustomerModal();
      await loadAllData(false);
    } catch (err) {
      AppUtils.showToast(err.message, 'error');
    }
  }

  function handleMasterPhotosSelect(e) {
    const files = Array.from((e.target && e.target.files) || []);
    const matched = files
      .map((file) => {
        const m = file.name.match(/(\d{10,15})/);
        if (!m) return null;
        const lower = file.name.toLowerCase();
        const kind = (lower.includes('bangunan') || lower.includes('rumah') || lower.includes('bgn')) ? 'bangunan' : 'kwh';
        return { file, idpel: m[1], kind };
      })
      .filter(Boolean);

    state.selectedMasterPhotoFiles = matched;
    $('master-photos-info').textContent = matched.length
      ? `${matched.length} dari ${files.length} foto cocok format IDPEL siap diunggah ke Google Drive.`
      : 'Tidak ada nama file yang mengandung IDPEL (10-15 digit). Contoh: 531001234501_kwh.jpg';
    $('btn-run-master-photos').disabled = matched.length === 0;
  }

  async function handleMasterPhotosUpload() {
    const items = state.selectedMasterPhotoFiles || [];
    if (!items.length) return;
    const btn = $('btn-run-master-photos');
    btn.disabled = true;

    let okCount = 0;
    let failCount = 0;
    const prevWm = window.APP_CONFIG.ENABLE_WATERMARK;
    window.APP_CONFIG.ENABLE_WATERMARK = false;

    try {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        btn.textContent = `Mengunggah ${i + 1} / ${items.length}...`;
        try {
          const b64 = await AppUtils.compressAndWatermarkImage(it.file, {});
          const res = await AppApi.request('uploadMasterPhoto', {
            idpel: it.idpel,
            kind: it.kind,
            photo_base64: b64
          });
          if (res.ok) okCount++;
          else failCount++;
        } catch (_) {
          failCount++;
        }
      }
      AppUtils.showToast(`Upload foto master selesai: ${okCount} berhasil, ${failCount} gagal/IDPEL tidak ditemukan.`, okCount > 0 ? 'success' : 'warn', 4500);
      state.selectedMasterPhotoFiles = [];
      $('input-master-photos').value = '';
      $('master-photos-info').textContent = '';
      $('import-modal').classList.add('hidden');
      await loadAllData(false);
    } finally {
      window.APP_CONFIG.ENABLE_WATERMARK = prevWm;
      btn.disabled = false;
      btn.textContent = 'Upload Foto Master ke Drive';
    }
  }

  async function handleCreateUserSubmit(e) {
    e.preventDefault();
    try {
      const res = await AppApi.request('createUser', {
        username: $('new-u-username').value.trim(),
        password: $('new-u-password').value,
        nama: $('new-u-nama').value.trim(),
        role: $('new-u-role').value,
        unit: $('new-u-unit').value.trim() || 'ALL'
      });
      if (!res.ok) {
        AppUtils.showToast(res.error || 'Gagal menambah user.', 'error');
        return;
      }
      AppUtils.showToast('Akun petugas berhasil dibuat.', 'success');
      $('create-user-form').reset();
      $('user-modal').classList.add('hidden');
      await loadAllData(false);
    } catch (err) {
      AppUtils.showToast(err.message, 'error');
    }
  }
})();
