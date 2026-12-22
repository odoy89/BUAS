/**
 * MODUL PETA INTERAKTIF & JALUR TO TERDEKAT (Leaflet.js)
 * - Titik Merah: TO Belum Diisi (menampilkan nomor urut 1, 2, 3... saat jalur aktif)
 * - Titik Hijau: TO Sudah Diisi
 * - Klik titik langsung membuka form input eviden pelanggan
 * - Toggle Peta Jalan (OpenStreetMap) & Satelit (Esri)
 * - Pin Ungu khusus Admin untuk memverifikasi lokasi GPS Aktual (Hidden)
 */
window.AppMap = (function () {
  let map = null;
  let osmLayer = null;
  let satLayer = null;
  let isSatellite = false;
  let markersLayer = null;
  let routeLayer = null;
  let userMarker = null;
  let adminGpsLayer = null;
  let onSelectCustomerCb = null;

  function init(containerId, onSelectCustomer) {
    onSelectCustomerCb = onSelectCustomer;
    if (map) {
      map.invalidateSize();
      return;
    }

    map = L.map(containerId, {
      zoomControl: false,
      attributionControl: false
    }).setView([-5.4175, 105.2583], 14);
    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    });
    satLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 }
    );

    osmLayer.addTo(map);
    markersLayer = L.layerGroup().addTo(map);
    routeLayer = L.layerGroup().addTo(map);
    adminGpsLayer = L.layerGroup().addTo(map);
  }

  function invalidate() {
    if (map) setTimeout(() => map.invalidateSize(), 120);
  }

  function toggleTileLayer() {
    if (!map) return false;
    if (isSatellite) {
      map.removeLayer(satLayer);
      osmLayer.addTo(map);
      isSatellite = false;
    } else {
      map.removeLayer(osmLayer);
      satLayer.addTo(map);
      isSatellite = true;
    }
    return isSatellite;
  }

  function createPinIcon(type, label) {
    const cls =
      type === 'done'
        ? 'pin-done'
        : type === 'ulang'
        ? 'pin-ulang'
        : type === 'admin-gps'
        ? 'pin-admin-gps'
        : 'pin-pending';
    return L.divIcon({
      className: '',
      html: `<div class="pin-marker ${cls}"><span>${label}</span></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
      popupAnchor: [0, -30]
    });
  }

  /**
   * Render semua titik pelanggan di peta.
   * routeIndexMap: { [idpel]: 1, 2, 3... } jika jalur rute sedang aktif.
   */
  function renderCustomers(customers, routeIndexMap = {}, fitToBounds = false) {
    if (!map || !markersLayer) return;
    markersLayer.clearLayers();
    adminGpsLayer.clearLayers();

    const bounds = [];

    customers.forEach((c) => {
      if (c.lat === null || c.lng === null || isNaN(c.lat) || isNaN(c.lng)) return;

      const isDone = c.status === 'SUDAH';
      const isUlang = c.status === 'ULANG';
      const orderNum = routeIndexMap[c.idpel];
      const pinType = isDone ? 'done' : isUlang ? 'ulang' : 'pending';
      const label = isDone ? '✓' : (orderNum ? String(orderNum) : (isUlang ? '!' : '•'));
      const marker = L.marker([c.lat, c.lng], {
        icon: createPinIcon(pinType, label),
        zIndexOffset: isUlang ? 180 : isDone ? 10 : 100
      });

      // Tooltip lengkap saat hover: Unit, IDPEL, Nama, Tarif/Daya, Jam Nyala, kWh, Status
      const unitLine = c.unit ? `<small style="color:#005b7f;font-weight:700">Unit ${window.AppUtils.escapeHtml(c.unit)}</small><br>` : '';
      const tarifDaya = `${window.AppUtils.escapeHtml(c.tarif || '-')}/${window.AppUtils.escapeHtml(c.daya || 0)} VA`;
      const jnTxt = c.jam_nyala !== '' && c.jam_nyala != null ? ` • JN ${window.AppUtils.escapeHtml(c.jam_nyala)}` : '';
      const kwhTxt = c.pemakaian_kwh !== '' && c.pemakaian_kwh != null ? ` • ${window.AppUtils.escapeHtml(c.pemakaian_kwh)} kWh` : '';
      const stColor = isDone ? '#059669' : isUlang ? '#111827' : '#dc2626';
      const stLabel = isDone ? 'SUDAH DIISI' : isUlang ? 'PERIKSA ULANG (TO HITAM)' : 'BELUM DIISI';
      const noteLine = isUlang && c.catatan_admin ? `<br><small style="color:#b45309">Catatan: ${window.AppUtils.escapeHtml(c.catatan_admin)}</small>` : '';
      marker.bindTooltip(
        `${unitLine}<strong>${window.AppUtils.escapeHtml(c.nama)}</strong><br>` +
        `<span style="font-family:monospace">${window.AppUtils.escapeHtml(c.idpel)}</span> • ${tarifDaya}${jnTxt}${kwhTxt}<br>` +
        `<strong style="color:${stColor}">${stLabel}</strong>${noteLine}`,
        { direction: 'top', offset: [0, -28] }
      );

      // Klik titik langsung buka kartu pelanggan & input eviden!
      marker.on('click', () => {
        if (onSelectCustomerCb) onSelectCustomerCb(c);
      });

      marker.addTo(markersLayer);
      bounds.push([c.lat, c.lng]);

      // Khusus Admin: jika ada data gps_input_hidden, tampilkan pin ungu + garis selisih
      if (c.eviden && c.eviden.gps_input_hidden) {
        const parts = c.eviden.gps_input_hidden.split(',').map(Number);
        if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
          const gpsMarker = L.marker([parts[0], parts[1]], {
            icon: createPinIcon('admin-gps', 'G'),
            zIndexOffset: 50
          });
          gpsMarker.bindTooltip(
            `GPS Input (${window.AppUtils.escapeHtml(c.eviden.petugas_nama)})<br>IDPEL: ${window.AppUtils.escapeHtml(c.idpel)} • Jarak: ${window.AppUtils.formatDistance(c.eviden.jarak_dari_pelanggan_m)}`,
            { direction: 'top', offset: [0, -22] }
          );
          gpsMarker.on('click', () => {
            if (onSelectCustomerCb) onSelectCustomerCb(c);
          });
          gpsMarker.addTo(adminGpsLayer);

          L.polyline([[c.lat, c.lng], [parts[0], parts[1]]], {
            color: '#4f46e5',
            weight: 2,
            dashArray: '5, 6',
            opacity: 0.78
          }).addTo(adminGpsLayer);
        }
      }
    });

    if (fitToBounds && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [38, 38], maxZoom: 16 });
    }
  }

  function setUserLocation(lat, lng, pan = false) {
    if (!map || lat === null || lng === null) return;
    if (userMarker) {
      userMarker.setLatLng([lat, lng]);
    } else {
      userMarker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: '',
          html: '<div class="user-pulse-dot"></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        }),
        zIndexOffset: 500
      }).addTo(map);
      userMarker.bindTooltip('Posisi Anda Sekarang', { direction: 'top' });
    }
    if (pan) {
      map.setView([lat, lng], 16, { animate: true });
    }
  }

  function drawRoute(coords, isRoad = true) {
    if (!map || !routeLayer) return;
    routeLayer.clearLayers();
    if (!coords || coords.length < 2) return;

    // Garis luar putih untuk kontras di peta satelit/jalan
    L.polyline(coords, {
      color: '#ffffff',
      weight: 7,
      opacity: 0.85
    }).addTo(routeLayer);

    const line = L.polyline(coords, {
      color: '#005b7f',
      weight: 4.5,
      opacity: 0.95,
      dashArray: isRoad ? null : '8, 8'
    }).addTo(routeLayer);

    map.fitBounds(line.getBounds(), { padding: [42, 42], maxZoom: 16 });
  }

  function clearRoute() {
    if (routeLayer) routeLayer.clearLayers();
  }

  function focusPoint(lat, lng, zoom = 17) {
    if (!map || lat === null || lng === null) return;
    map.setView([lat, lng], zoom, { animate: true });
  }

  return {
    init,
    invalidate,
    toggleTileLayer,
    renderCustomers,
    setUserLocation,
    drawRoute,
    clearRoute,
    focusPoint
  };
})();
