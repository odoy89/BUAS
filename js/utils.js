/**
 * UTILITAS APLIKASI BILLER
 * - Kompresi & Watermark Foto di HP (Canvas)
 * - Perhitungan Jarak Haversine & Optimasi Jalur TO Terdekat (Nearest Neighbor + 2-opt)
 * - Rute Jalan Raya OSRM & Link Navigasi Google Maps
 * - Antrean Offline (LocalStorage) & Export Excel (CSV)
 */
window.AppUtils = (function () {
  const QUEUE_KEY = 'biller_offline_queue_v1';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, type = 'info', duration = 3200) {
    const wrap = document.getElementById('toast-container');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function formatNowIndo() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    if ([lat1, lon1, lat2, lon2].some((v) => v === null || v === undefined || isNaN(v))) {
      return null;
    }
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(meters) {
    if (meters === null || meters === undefined || isNaN(meters)) return '-';
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(2)} km`;
  }

  /**
   * Ambil GPS diam-diam di background (untuk hidden GPS saat input).
   */
  function getSilentGps(timeoutMs = 10000) {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracy: Math.round(pos.coords.accuracy || 0)
          });
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 }
      );
    });
  }

  /**
   * Kompres foto kamera HP (3-5MB -> ~80-130KB JPEG) + watermark info IDPEL & waktu.
   * Catatan: Koordinat GPS TIDAK dicetak pada watermark agar tetap hidden dari biller.
   */
  function compressAndWatermarkImage(file, meta = {}) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak valid.'));
        img.onload = () => {
          const maxW = (window.APP_CONFIG && window.APP_CONFIG.PHOTO_MAX_WIDTH) || 1024;
          const quality = (window.APP_CONFIG && window.APP_CONFIG.PHOTO_QUALITY) || 0.72;
          const enableWm = window.APP_CONFIG ? window.APP_CONFIG.ENABLE_WATERMARK !== false : true;

          let w = img.width;
          let h = img.height;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          if (enableWm) {
            const barH = Math.max(44, Math.round(h * 0.11));
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.fillRect(0, h - barH, w, barH);

            const fontSize = Math.max(12, Math.round(barH * 0.32));
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${fontSize}px sans-serif`;
            const line1 = `${meta.label || 'EVIDEN'} • ${meta.unit ? meta.unit + ' • ' : ''}IDPEL: ${meta.idpel || '-'}`;
            const line2 = `${meta.waktu || formatNowIndo()} • Petugas: ${meta.petugas || '-'}`;
            ctx.fillText(line1, 12, h - barH + fontSize + 5);
            ctx.fillStyle = '#cbd5e1';
            ctx.font = `${Math.max(11, fontSize - 2)}px sans-serif`;
            ctx.fillText(line2, 12, h - 8);
          }

          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Optimasi urutan TO terdekat / searah jalan menggunakan Nearest Neighbor + 2-opt.
   */
  function optimizeRouteOrder(startLat, startLng, pendingCustomers) {
    const valid = pendingCustomers.filter((c) => c.lat !== null && c.lng !== null && !isNaN(c.lat) && !isNaN(c.lng));
    if (valid.length <= 1) return valid;

    // 1. Nearest Neighbor dari titik awal (posisi biller atau TO pertama)
    const remaining = valid.slice();
    const ordered = [];
    let curLat = startLat;
    let curLng = startLng;

    if (curLat === null || curLng === null) {
      const first = remaining.shift();
      ordered.push(first);
      curLat = first.lat;
      curLng = first.lng;
    }

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineMeters(curLat, curLng, remaining[i].lat, remaining[i].lng);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      ordered.push(next);
      curLat = next.lat;
      curLng = next.lng;
    }

    // 2. Perhalus urutan dengan 2-opt (mengurangi jalur menyilang / bolak-balik)
    const totalLen = (arr) => {
      let sum = 0;
      if (startLat !== null && startLng !== null && arr.length > 0) {
        sum += haversineMeters(startLat, startLng, arr[0].lat, arr[0].lng);
      }
      for (let i = 0; i < arr.length - 1; i++) {
        sum += haversineMeters(arr[i].lat, arr[i].lng, arr[i + 1].lat, arr[i + 1].lng);
      }
      return sum;
    };

    let improved = true;
    let guard = 0;
    while (improved && guard < 40) {
      improved = false;
      guard++;
      for (let i = 0; i < ordered.length - 2; i++) {
        for (let k = i + 1; k < ordered.length - 1; k++) {
          const candidate = ordered
            .slice(0, i)
            .concat(ordered.slice(i, k + 1).reverse())
            .concat(ordered.slice(k + 1));
          if (totalLen(candidate) + 5 < totalLen(ordered)) {
            for (let m = 0; m < ordered.length; m++) ordered[m] = candidate[m];
            improved = true;
          }
        }
      }
    }

    return ordered;
  }

  /**
   * Ambil jalur jalan raya searah dari OSRM gratis (fallback ke garis langsung jika offline).
   */
  async function fetchOsrmRoadRoute(waypoints) {
    if (!waypoints || waypoints.length < 2) {
      return { coords: [], distanceM: 0, durationSec: 0, isRoad: false };
    }
    // Batasi maksimal 25 titik untuk request OSRM publik
    const limited = waypoints.slice(0, 25);
    const coordStr = limited.map((p) => `${p.lng},${p.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('OSRM non-200');
      const data = await res.json();
      if (data.code === 'Ok' && data.routes && data.routes[0]) {
        const route = data.routes[0];
        const latLngs = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        return {
          coords: latLngs,
          distanceM: route.distance || 0,
          durationSec: route.duration || 0,
          isRoad: true
        };
      }
    } catch (_) {
      // Fallback ke garis langsung antar titik TO
    }

    let approxDist = 0;
    const fallback = limited.map((p, idx) => {
      if (idx > 0) {
        approxDist += haversineMeters(limited[idx - 1].lat, limited[idx - 1].lng, p.lat, p.lng) || 0;
      }
      return [p.lat, p.lng];
    });
    return {
      coords: fallback,
      distanceM: approxDist,
      durationSec: Math.round(approxDist / 6.5), // perkiraan kecepatan motor ~23 km/jam
      isRoad: false
    };
  }

  function buildSingleGmapsUrl(lat, lng) {
    if (lat === null || lng === null || isNaN(lat) || isNaN(lng)) return '#';
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=two-wheeler`;
  }

  function buildMultiStopGmapsUrl(origin, orderedStops) {
    if (!orderedStops || !orderedStops.length) return '#';
    // Google Maps URL mendukung hingga 9 waypoint + 1 tujuan akhir
    const slice = orderedStops.slice(0, 10);
    const dest = slice[slice.length - 1];
    const waypoints = slice.slice(0, -1).map((c) => `${c.lat},${c.lng}`).join('|');

    const params = new URLSearchParams({
      api: '1',
      destination: `${dest.lat},${dest.lng}`,
      travelmode: 'two-wheeler'
    });
    if (origin && origin.lat !== null && origin.lng !== null) {
      params.set('origin', `${origin.lat},${origin.lng}`);
    }
    if (waypoints) {
      params.set('waypoints', waypoints);
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  // ==================== ANTREAN OFFLINE ====================
  function getQueue() {
    try {
      return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    } catch (_) {
      return [];
    }
  }

  function saveQueue(list) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(list));
  }

  function enqueueEviden(payload) {
    const q = getQueue();
    // Ganti jika IDPEL sama sudah ada di antrean
    const filtered = q.filter((item) => item.idpel !== payload.idpel);
    filtered.push({ ...payload, queued_at: formatNowIndo() });
    saveQueue(filtered);
    return filtered.length;
  }

  function removeQueuedByIdpel(idpel) {
    const q = getQueue().filter((item) => item.idpel !== idpel);
    saveQueue(q);
    return q.length;
  }

  // ==================== CSV IMPORT & EXPORT ====================
  function parseCsvLine(line) {
    const res = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === ',' || ch === ';') && !inQuotes) {
        res.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    res.push(cur.trim());
    return res;
  }

  function parseCsvCustomers(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idx = (name) => headers.indexOf(name);

    const out = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const getCol = (name, fallbackIdx) => {
        const pos = idx(name);
        return pos >= 0 ? (cols[pos] || '') : (cols[fallbackIdx] || '');
      };
      const idpel = getCol('idpel', 1);
      if (!idpel) continue;
      out.push({
        unit: getCol('unit', 0),
        idpel,
        nama: getCol('nama', 2),
        tarif: getCol('tarif', 3),
        daya: Number(getCol('daya', 4) || 0),
        alamat: getCol('alamat', 5),
        lat: Number(String(getCol('lat', 6)).replace(',', '.')),
        lng: Number(String(getCol('lng', 7)).replace(',', '.')),
        foto_kwh: getCol('foto_kwh', 8),
        foto_bangunan: getCol('foto_bangunan', 9),
        jam_nyala: getCol('jam_nyala', 10),
        pemakaian_kwh: getCol('pemakaian_kwh', 11),
        petugas_assigned: getCol('petugas_assigned', 12).toLowerCase()
      });
    }
    return out;
  }

  function normalizeImageUrl(url) {
    if (!url) return '';
    const s = String(url).trim();
    if (!s || s.startsWith('data:')) return s;
    // Otomatis ubah semua format link share Google Drive (/file/d/ID/view, open?id=ID, uc?id=ID) agar langsung tampil di <img>
    const mFile = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (mFile) return `https://drive.google.com/thumbnail?id=${mFile[1]}&sz=w1000`;
    const mId = s.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*[?&]?id=([a-zA-Z0-9_-]+)/);
    if (mId) return `https://drive.google.com/thumbnail?id=${mId[1]}&sz=w1000`;
    return s;
  }

  function toClickableDriveUrl(url) {
    if (!url) return '';
    const m = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m && String(url).includes('drive.google.com/thumbnail')) {
      return `https://drive.google.com/file/d/${m[1]}/view`;
    }
    return String(url);
  }

  function exportReportsToCsv(reports) {
    const headers = [
      'ID Laporan',
      'Waktu Input',
      'Kunjungan Ke',
      'Unit',
      'IDPEL',
      'Nama Pelanggan',
      'Tarif',
      'Daya',
      'Alamat',
      'Jam Nyala',
      'Pemakaian kWh',
      'Username Petugas',
      'Nama Petugas',
      'Status Penyerahan',
      'Keterangan',
      'Maps Pelanggan',
      'Maps Saat Input (Hidden)',
      'Akurasi GPS (m)',
      'Selisih Jarak (m)',
      'Link Foto kWh',
      'Link Foto Bangunan',
      'Link Foto Eviden Surat',
      'Link Foto Rumah'
    ];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = reports.map((r) => [
      r.id_laporan,
      r.waktu_input,
      r.kunjungan_ke || 1,
      r.unit || '',
      r.idpel,
      r.nama,
      r.tarif,
      r.daya,
      r.alamat,
      r.jam_nyala != null ? r.jam_nyala : '',
      r.pemakaian_kwh != null ? r.pemakaian_kwh : '',
      r.petugas_username,
      r.petugas_nama,
      r.status_serah,
      r.keterangan,
      r.gps_pelanggan,
      r.gps_input_hidden,
      r.akurasi_gps_m,
      r.jarak_dari_pelanggan_m,
      toClickableDriveUrl(r.foto_kwh),
      toClickableDriveUrl(r.foto_bangunan),
      toClickableDriveUrl(r.foto_eviden_url),
      toClickableDriveUrl(r.foto_rumah_url)
    ].map(esc).join(','));

    const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_Eviden_BUAS_${formatNowIndo().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return {
    escapeHtml,
    showToast,
    formatNowIndo,
    haversineMeters,
    formatDistance,
    getSilentGps,
    compressAndWatermarkImage,
    optimizeRouteOrder,
    fetchOsrmRoadRoute,
    buildSingleGmapsUrl,
    buildMultiStopGmapsUrl,
    getQueue,
    enqueueEviden,
    removeQueuedByIdpel,
    parseCsvCustomers,
    normalizeImageUrl,
    exportReportsToCsv
  };
})();
