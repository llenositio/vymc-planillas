import { state, isSuperadmin } from './terr-state.js';
import {
  showToast,
  getDistanceMeters,
  daysAgo,
  formatRelativeDate,
  escapeHtml
} from './terr-ui-helpers.js';

let selectedSubterritoryId = 'ALL';
let leafletMap = null;
let baseTileLayer = null;
let satelliteTileLayer = null;
let useSatelliteLayer = false;
let userLocationMarker = null;
let showDnvModal = false;
let isMapExpanded = false;

// Guardar encuadre actual para que el mapa no salte ni haga zoom al marcar/desmarcar
let savedMapCenter = null;
let savedMapZoom = null;
let shouldFitBoundsNextRender = true;

// Control de sincronización en vivo entre celular y compu
let realtimeChannel = null;
let activeManzanasContainer = null;
let visibilityListenerAttached = false;
let locationListenerAttached = false;

function getSb() {
  return window.supabaseClient || window.supabase;
}

function createOsmLayer() {
  return window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap'
  });
}

function createSatelliteLayer() {
  return window.L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 19,
      attribution: 'Tiles © Esri'
    }
  );
}

function syncSatelliteButtonUi() {
  const btn = document.getElementById('btn-toggle-satellite');
  if (!btn) return;
  if (useSatelliteLayer) {
    btn.textContent = '🗺️ Mapa';
    btn.className =
      'bg-emerald-700 hover:bg-emerald-600 active:scale-95 text-white font-bold px-3 py-2.5 rounded-xl text-xs shadow-sm transition shrink-0';
  } else {
    btn.textContent = '🛰️ Satélite';
    btn.className =
      'bg-slate-800 hover:bg-slate-700 active:scale-95 text-white font-bold px-3 py-2.5 rounded-xl text-xs shadow-sm transition shrink-0';
  }
}

function applyBaseLayerToMap() {
  if (!leafletMap || typeof window.L === 'undefined') return;
  if (!baseTileLayer) baseTileLayer = createOsmLayer();
  if (!satelliteTileLayer) satelliteTileLayer = createSatelliteLayer();

  if (useSatelliteLayer) {
    if (leafletMap.hasLayer(baseTileLayer)) leafletMap.removeLayer(baseTileLayer);
    if (!leafletMap.hasLayer(satelliteTileLayer)) satelliteTileLayer.addTo(leafletMap);
  } else {
    if (leafletMap.hasLayer(satelliteTileLayer)) leafletMap.removeLayer(satelliteTileLayer);
    if (!leafletMap.hasLayer(baseTileLayer)) baseTileLayer.addTo(leafletMap);
  }
  syncSatelliteButtonUi();
}

function requestOnDemandGps({ silent = false, onSuccess = null } = {}) {
  if (!navigator.geolocation) {
    if (!silent) showToast('Tu navegador no soporta geolocalización', 'warning');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.userLocation = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude
      };
      window.dispatchEvent(
        new CustomEvent('user-location-updated', { detail: state.userLocation })
      );
      if (typeof onSuccess === 'function') onSuccess(state.userLocation);
    },
    (err) => {
      if (!silent) {
        showToast('No se pudo obtener la ubicación GPS: ' + (err?.message || ''), 'warning');
      }
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
  );
}

function canMarkTerritory() {
  const role = state.profile?.role;
  return (
    isSuperadmin() ||
    ['admin_congregacion', 'admin', 'editor_territorios', 'conductor'].includes(role)
  );
}

function isCompletedToday(lastCompletedAt) {
  const d = daysAgo(lastCompletedAt);
  return d !== null && d === 0;
}

export async function loadBlocksAndFaces() {
  const supabase = getSb();
  if (!state.congregation?.id || !supabase) return;

  const [terrRes, subRes, blkRes, faceRes, dnvRes] = await Promise.all([
    supabase
      .from('terr_territories')
      .select('*')
      .eq('congregation_id', state.congregation.id)
      .order('code_or_name', { ascending: true }),
    supabase
      .from('terr_subterritories')
      .select('*, terr_territories(code_or_name)')
      .eq('congregation_id', state.congregation.id)
      .order('code', { ascending: true }),
    supabase
      .from('terr_blocks')
      .select('*')
      .eq('congregation_id', state.congregation.id)
      .order('name', { ascending: true }),
    supabase
      .from('terr_block_faces')
      .select('*')
      .eq('congregation_id', state.congregation.id)
      .order('street_name', { ascending: true }),
    supabase
      .from('terr_do_not_visit_houses')
      .select('*')
      .eq('congregation_id', state.congregation.id)
  ]);

  if (!terrRes.error) state.territories = terrRes.data || [];
  if (!subRes.error) state.subterritories = subRes.data || [];
  if (!blkRes.error) state.blocks = blkRes.data || [];
  if (!faceRes.error) state.blockFaces = faceRes.data || [];
  if (!dnvRes.error) state.dnvHouses = dnvRes.data || [];
}

function updateLiveUserMarker(loc) {
  if (!leafletMap || !loc || typeof window.L === 'undefined') return;
  const latLng = [loc.lat, loc.lng];
  if (userLocationMarker) {
    userLocationMarker.setLatLng(latLng);
  } else {
    userLocationMarker = window.L.circleMarker(latLng, {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: '#2563eb',
      fillOpacity: 1
    })
      .addTo(leafletMap)
      .bindPopup('Tu ubicación actual');
  }
}

function setupLiveSync(container) {
  activeManzanasContainer = container;
  const congId = state.congregation?.id;
  const supabase = getSb();
  if (!congId || !supabase) return;

  if (!realtimeChannel) {
    realtimeChannel = supabase
      .channel(`faces-live-${congId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'terr_block_faces',
          filter: `congregation_id=eq.${congId}`
        },
        (payload) => {
          const updated = payload.new;
          if (!updated) return;
          const idx = state.blockFaces.findIndex((f) => f.id === updated.id);
          if (idx !== -1) {
            state.blockFaces[idx] = { ...state.blockFaces[idx], ...updated };
            if (
              activeManzanasContainer &&
              document.getElementById('terr-leaflet-map')
            ) {
              renderManzanasView(activeManzanasContainer, { skipFetch: true });
            }
          }
        }
      )
      .subscribe();
  }

  if (!visibilityListenerAttached) {
    visibilityListenerAttached = true;
    document.addEventListener('visibilitychange', async () => {
      if (
        document.visibilityState === 'visible' &&
        activeManzanasContainer &&
        document.getElementById('terr-leaflet-map')
      ) {
        await loadBlocksAndFaces();
        renderManzanasView(activeManzanasContainer, { skipFetch: true });
      }
    });
  }

  if (!locationListenerAttached) {
    locationListenerAttached = true;
    window.addEventListener('user-location-updated', (e) => {
      updateLiveUserMarker(e.detail || state.userLocation);
    });
  }
}

function getFaceAgeColor(lastCompletedAt) {
  const days = daysAgo(lastCompletedAt);
  if (days === null || days > 90) {
    return { hex: '#e11d48', badge: 'bg-rose-100 text-rose-800', label: 'Atrasada' };
  }
  if (days > 45) {
    return { hex: '#f59e0b', badge: 'bg-amber-100 text-amber-800', label: 'Intermedia' };
  }
  return { hex: '#10b981', badge: 'bg-emerald-100 text-emerald-800', label: 'Reciente' };
}

function getInsetFaceCoords(lineCoords, block) {
  if (!Array.isArray(lineCoords) || lineCoords.length < 2 || !block) return lineCoords;

  let centerLat = block.center_lat;
  let centerLng = block.center_lng;
  if (
    (!centerLat || !centerLng) &&
    Array.isArray(block.polygon_coords) &&
    block.polygon_coords.length >= 3
  ) {
    centerLat = block.polygon_coords.reduce((s, p) => s + p[0], 0) / block.polygon_coords.length;
    centerLng = block.polygon_coords.reduce((s, p) => s + p[1], 0) / block.polygon_coords.length;
  }
  if (!centerLat || !centerLng) return lineCoords;

  const [p1, p2] = lineCoords;
  const midLat = (p1[0] + p2[0]) / 2;
  const midLng = (p1[1] + p2[1]) / 2;

  const toCenterLat = centerLat - midLat;
  const toCenterLng = centerLng - midLng;
  const dist = Math.hypot(toCenterLat, toCenterLng);
  if (dist === 0) return lineCoords;

  const offsetScale = Math.min(0.000065 / dist, 0.18);
  const dLat = toCenterLat * offsetScale;
  const dLng = toCenterLng * offsetScale;

  const trim = 0.1;
  const q1 = [
    p1[0] + (p2[0] - p1[0]) * trim + dLat,
    p1[1] + (p2[1] - p1[1]) * trim + dLng
  ];
  const q2 = [
    p2[0] - (p2[0] - p1[0]) * trim + dLat,
    p2[1] - (p2[1] - p1[1]) * trim + dLng
  ];

  return [q1, q2];
}

export function renderManzanasView(container, options = {}) {
  setupLiveSync(container);

  if (!options.skipFetch) {
    loadBlocksAndFaces().then(() => {
      if (document.getElementById('terr-leaflet-map')) {
        renderManzanasView(container, { skipFetch: true });
      }
    });
  }

  if (!state.userLocation) {
    requestOnDemandGps({
      silent: true,
      onSuccess: (loc) => updateLiveUserMarker(loc)
    });
  }

  const editable = canMarkTerritory();

  const filteredSubterritories =
    selectedSubterritoryId === 'ALL'
      ? state.subterritories
      : state.subterritories.filter((s) => s.id === selectedSubterritoryId);

  const filteredBlocks =
    selectedSubterritoryId === 'ALL'
      ? state.blocks
      : state.blocks.filter((b) => b.subterritory_id === selectedSubterritoryId);

  const blockIds = new Set(filteredBlocks.map((b) => b.id));
  const filteredFaces = state.blockFaces.filter((f) => blockIds.has(f.block_id));

  const mapHeightClass = isMapExpanded
    ? 'h-[82vh] min-h-[540px]'
    : 'h-[58vh] min-h-[420px]';

  container.innerHTML = `
    <div class="space-y-4 pb-24">
      <div class="bg-white p-3 sm:p-4 rounded-2xl shadow-sm border border-slate-200 space-y-2.5">
        <div class="flex flex-wrap gap-2">
          <select id="filter-subterritory"
            class="flex-1 min-w-[180px] px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white">
            <option value="ALL">Todos los territorios (${state.subterritories.length})</option>
            ${state.subterritories
              .map(
                (s) =>
                  `<option value="${s.id}" ${
                    selectedSubterritoryId === s.id ? 'selected' : ''
                  }>Territorio ${escapeHtml(s.code)}</option>`
              )
              .join('')}
          </select>

          <button type="button" id="btn-toggle-satellite"
            class="bg-slate-800 hover:bg-slate-700 active:scale-95 text-white font-bold px-3 py-2.5 rounded-xl text-xs shadow-sm transition shrink-0"
            title="Activar o desactivar capa satelital">
            🛰️ Satélite
          </button>

          <button type="button" id="btn-center-location"
            class="bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-bold px-3 py-2.5 rounded-xl text-xs shadow-sm transition shrink-0"
            title="Centrar el mapa en tu ubicación actual">
            📍 Centrar
          </button>

          <button type="button" id="btn-toggle-map-size"
            class="bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 font-bold px-3 py-2.5 rounded-xl text-xs border border-slate-300 transition shrink-0"
            title="Agrandar o achicar el mapa">
            ${isMapExpanded ? '⤡ Normal' : '⤢ Ampliar'}
          </button>

          <button type="button" id="btn-add-dnv"
            class="bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-bold px-3 py-2.5 rounded-xl text-xs shadow-sm transition shrink-0"
            title="Marcar casa No Visitar">
            🚫 Casa
          </button>
        </div>

        ${
          editable
            ? `<div class="bg-blue-50 border border-blue-200 text-blue-950 px-3 py-2 rounded-xl text-[11px] font-semibold">
                👆 <b>Modo Conductor:</b> Tocá una <b>vereda</b> para marcar/desmarcar esa cara, o tocá el <b>centro de la manzana</b> para marcar/desmarcar las 4 caras juntas.
              </div>`
            : ''
        }

        <div id="terr-leaflet-map" class="w-full ${mapHeightClass} rounded-xl border border-slate-200 z-10 touch-manipulation transition-all"></div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 px-1">
          <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></i> &lt;45 días</span>
          <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></i> 45-90 días</span>
          <span class="flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block"></i> &gt;90d / Nunca</span>
          <span class="flex items-center gap-1 font-bold text-rose-700">🚫 ${state.dnvHouses.length} No Visitar</span>
        </div>
      </div>

      <div class="space-y-2.5">
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-500 px-1">
          Cuadras / Caras de Manzana (${filteredFaces.length})
        </h3>

        ${
          filteredFaces.length === 0
            ? `<div class="bg-white p-6 rounded-2xl text-center text-slate-500 border border-slate-200 text-sm">
                No hay manzanas cargadas todavía para este filtro.
              </div>`
            : filteredFaces
                .map((face) => {
                  const block = state.blocks.find((b) => b.id === face.block_id);
                  const sub = state.subterritories.find((s) => s.id === block?.subterritory_id);
                  const colorInfo = getFaceAgeColor(face.last_completed_at);
                  const doneToday = isCompletedToday(face.last_completed_at);

                  return `
                    <div class="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <div class="flex items-center gap-2">
                          ${
                            sub
                              ? `<span class="text-[11px] font-extrabold bg-blue-50 text-blue-900 px-2 py-0.5 rounded">T-${escapeHtml(
                                  sub.code
                                )}</span>`
                              : ''
                          }
                          ${
                            block
                              ? `<span class="text-xs font-bold text-slate-500">Mz. ${escapeHtml(
                                  block.name
                                )}</span>`
                              : ''
                          }
                        </div>
                        <div class="font-extrabold text-slate-900 text-base mt-1">
                          ${escapeHtml(face.street_name)} ${escapeHtml(face.number_range || '')}
                        </div>
                        <div class="mt-1">
                          <span class="text-xs font-semibold px-2 py-0.5 rounded-full ${colorInfo.badge}">
                            ${formatRelativeDate(face.last_completed_at)}
                          </span>
                        </div>
                      </div>
                      ${
                        editable
                          ? `<button type="button" data-face-id="${face.id}"
                              class="toggle-face-btn min-h-[44px] ${
                                doneToday
                                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              } active:scale-95 font-bold px-3.5 py-2 rounded-xl text-xs shadow-sm transition shrink-0">
                              ${doneToday ? '↩ Desmarcar' : '✓ Hecha hoy'}
                            </button>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </div>
    ${showDnvModal ? renderDnvModalHtml() : ''}
  `;

  initLeafletMap(container, filteredSubterritories, filteredBlocks, filteredFaces, editable);

  document.getElementById('filter-subterritory').onchange = (e) => {
    selectedSubterritoryId = e.target.value;
    shouldFitBoundsNextRender = true;
    renderManzanasView(container, { skipFetch: true });
  };

  document.getElementById('btn-toggle-satellite').onclick = () => {
    useSatelliteLayer = !useSatelliteLayer;
    applyBaseLayerToMap();
  };

  document.getElementById('btn-center-location').onclick = () => {
    const centrarEn = (loc) => {
      if (!leafletMap || !loc) return;
      shouldFitBoundsNextRender = false;
      savedMapCenter = { lat: loc.lat, lng: loc.lng };
      savedMapZoom = Math.max(leafletMap.getZoom() || 16, 17);
      leafletMap.setView([loc.lat, loc.lng], savedMapZoom, { animate: true });
      updateLiveUserMarker(loc);
    };

    if (state.userLocation) {
      centrarEn(state.userLocation);
      requestOnDemandGps({ silent: true, onSuccess: centrarEn });
    } else {
      showToast('Buscando tu ubicación GPS...', 'info');
      requestOnDemandGps({
        silent: false,
        onSuccess: centrarEn
      });
    }
  };

  document.getElementById('btn-toggle-map-size').onclick = () => {
    isMapExpanded = !isMapExpanded;
    renderManzanasView(container, { skipFetch: true });
  };

  document.getElementById('btn-add-dnv').onclick = () => {
    showDnvModal = true;
    renderManzanasView(container, { skipFetch: true });
  };

  if (editable) {
    document.querySelectorAll('.toggle-face-btn').forEach((btn) => {
      btn.onclick = async () => {
        const faceId = btn.getAttribute('data-face-id');
        await toggleFaceCompleted(faceId, container);
      };
    });
  }

  if (showDnvModal) {
    bindDnvModalEvents(container);
  }
}

function initLeafletMap(container, subterritories, blocks, faces, editable) {
  const mapEl = document.getElementById('terr-leaflet-map');
  if (!mapEl || typeof window.L === 'undefined') return;

  if (leafletMap) {
    savedMapCenter = leafletMap.getCenter();
    savedMapZoom = leafletMap.getZoom();
    leafletMap.remove();
    leafletMap = null;
    baseTileLayer = null;
    satelliteTileLayer = null;
    userLocationMarker = null;
  }

  const defaultLat = savedMapCenter?.lat || state.userLocation?.lat || -38.0055;
  const defaultLng = savedMapCenter?.lng || state.userLocation?.lng || -57.5426;
  const defaultZoom = savedMapZoom || 16;

  leafletMap = window.L.map('terr-leaflet-map', {
    tap: true,
    tapTolerance: 18
  }).setView([defaultLat, defaultLng], defaultZoom);

  applyBaseLayerToMap();

  leafletMap.on('moveend zoomend', () => {
    if (leafletMap) {
      savedMapCenter = leafletMap.getCenter();
      savedMapZoom = leafletMap.getZoom();
    }
  });

  const bounds = [];

  if (selectedSubterritoryId === 'ALL') {
    state.territories.forEach((t) => {
      if (Array.isArray(t.polygon_coords) && t.polygon_coords.length >= 3) {
        window.L.polygon(t.polygon_coords, {
          color: '#475569',
          weight: 2,
          dashArray: '6, 6',
          fillOpacity: 0.03,
          interactive: false
        }).addTo(leafletMap);
        t.polygon_coords.forEach((pt) => bounds.push(pt));
      }
    });
  }

  subterritories.forEach((sub) => {
    if (Array.isArray(sub.polygon_coords) && sub.polygon_coords.length >= 3) {
      window.L.polygon(sub.polygon_coords, {
        color: '#1e3a8a',
        weight: 2.5,
        fillColor: '#3b82f6',
        fillOpacity: 0.04,
        interactive: false
      }).addTo(leafletMap);
      sub.polygon_coords.forEach((pt) => bounds.push(pt));
    }
  });

  blocks.forEach((b) => {
    const blockFaces = state.blockFaces.filter((f) => f.block_id === b.id);
    const allDoneToday =
      blockFaces.length > 0 && blockFaces.every((f) => isCompletedToday(f.last_completed_at));

    if (Array.isArray(b.polygon_coords) && b.polygon_coords.length >= 3) {
      const poly = window.L.polygon(b.polygon_coords, {
        color: '#94a3b8',
        weight: 1,
        fillColor: allDoneToday ? '#10b981' : '#94a3b8',
        fillOpacity: allDoneToday ? 0.28 : 0.1
      }).addTo(leafletMap);

      if (editable) {
        poly.on('click', async (ev) => {
          window.L.DomEvent.stopPropagation(ev);
          await toggleWholeBlock(b.id, container);
        });
      } else {
        poly.bindPopup(`<b>Manzana ${escapeHtml(b.name)}</b>`);
      }

      const centerLat =
        b.center_lat ||
        b.polygon_coords.reduce((acc, p) => acc + p[0], 0) / b.polygon_coords.length;
      const centerLng =
        b.center_lng ||
        b.polygon_coords.reduce((acc, p) => acc + p[1], 0) / b.polygon_coords.length;

      const labelIcon = window.L.divIcon({
        className: 'block-center-label',
        html: `<div style="
          background:${allDoneToday ? '#059669' : '#1e293b'};
          color:#fff;
          font-weight:800;
          font-size:12px;
          width:28px;
          height:28px;
          border-radius:9999px;
          display:flex;
          align-items:center;
          justify-content:center;
          border:2px solid #fff;
          box-shadow:0 1px 4px rgba(0,0,0,0.35);
          cursor:pointer;
        ">${escapeHtml(b.name)}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      const labelMarker = window.L.marker([centerLat, centerLng], { icon: labelIcon }).addTo(
        leafletMap
      );
      if (editable) {
        labelMarker.on('click', async (ev) => {
          window.L.DomEvent.stopPropagation(ev);
          await toggleWholeBlock(b.id, container);
        });
      }

      b.polygon_coords.forEach((pt) => bounds.push(pt));
    }
  });

  faces.forEach((face) => {
    const colorInfo = getFaceAgeColor(face.last_completed_at);
    const parentBlock = state.blocks.find((b) => b.id === face.block_id);
    if (Array.isArray(face.line_coords) && face.line_coords.length >= 2) {
      const insetCoords = getInsetFaceCoords(face.line_coords, parentBlock);

      window.L.polyline(insetCoords, {
        color: colorInfo.hex,
        weight: 6,
        opacity: 0.95,
        interactive: false
      }).addTo(leafletMap);

      const hitArea = window.L.polyline(insetCoords, {
        color: '#000000',
        weight: 22,
        opacity: 0.01,
        interactive: true
      }).addTo(leafletMap);

      if (editable) {
        hitArea.on('click', async (ev) => {
          window.L.DomEvent.stopPropagation(ev);
          await toggleFaceCompleted(face.id, container);
        });
      } else {
        hitArea.bindPopup(
          `<b>${escapeHtml(face.street_name)} ${escapeHtml(face.number_range || '')}</b><br>${formatRelativeDate(
            face.last_completed_at
          )}`
        );
      }

      face.line_coords.forEach((pt) => bounds.push(pt));
    }
  });

  state.dnvHouses.forEach((h) => {
    if (h.lat && h.lng) {
      const dnvMarker = window.L.circleMarker([h.lat, h.lng], {
        radius: 9,
        color: '#881337',
        fillColor: '#e11d48',
        fillOpacity: 1
      }).addTo(leafletMap);
      dnvMarker.bindPopup(
        `<b>🚫 NO VISITAR</b><br>${escapeHtml(h.street)} ${escapeHtml(h.street_number)}<br><small>${escapeHtml(
          h.notes || ''
        )}</small>`
      );
      bounds.push([h.lat, h.lng]);
    }
  });

  if (state.userLocation) {
    updateLiveUserMarker(state.userLocation);
  }

  if (shouldFitBoundsNextRender && bounds.length > 0) {
    leafletMap.fitBounds(bounds, { padding: [25, 25], maxZoom: 17 });
    savedMapCenter = leafletMap.getCenter();
    savedMapZoom = leafletMap.getZoom();
    shouldFitBoundsNextRender = false;
  }

  setTimeout(() => {
    if (leafletMap) leafletMap.invalidateSize();
  }, 100);
}

async function toggleFaceCompleted(faceId, container) {
  const supabase = getSb();
  if (!supabase) return;
  const idx = state.blockFaces.findIndex((f) => f.id === faceId);
  if (idx === -1) return;

  const face = state.blockFaces[idx];
  const alreadyToday = isCompletedToday(face.last_completed_at);

  if (alreadyToday) {
    const { error } = await supabase
      .from('terr_block_faces')
      .update({
        last_completed_at: null,
        last_completed_by: null
      })
      .eq('id', faceId);

    if (error) {
      showToast('Error al desmarcar cuadra: ' + error.message, 'error');
      return;
    }

    state.blockFaces[idx].last_completed_at = null;
    state.blockFaces[idx].last_completed_by = null;
    showToast(`↩ Desmarcada: ${face.street_name}`, 'info');
    renderManzanasView(container, { skipFetch: true });
    return;
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('terr_block_faces')
    .update({
      last_completed_at: nowIso,
      last_completed_by: state.profile.id
    })
    .eq('id', faceId);

  if (error) {
    showToast('Error al registrar cuadra: ' + error.message, 'error');
    return;
  }

  await supabase.from('terr_block_face_logs').insert({
    congregation_id: state.congregation.id,
    face_id: faceId,
    user_id: state.profile.id,
    completed_at: nowIso
  });

  state.blockFaces[idx].last_completed_at = nowIso;
  showToast(`✓ Marcada hecha hoy: ${face.street_name}`, 'success');
  renderManzanasView(container, { skipFetch: true });
}

async function toggleWholeBlock(blockId, container) {
  const supabase = getSb();
  if (!supabase) return;
  const block = state.blocks.find((b) => b.id === blockId);
  const blockFaces = state.blockFaces.filter((f) => f.block_id === blockId);
  if (!block || blockFaces.length === 0) return;

  const allDoneToday = blockFaces.every((f) => isCompletedToday(f.last_completed_at));
  const faceIds = blockFaces.map((f) => f.id);

  if (allDoneToday) {
    const { error } = await supabase
      .from('terr_block_faces')
      .update({
        last_completed_at: null,
        last_completed_by: null
      })
      .in('id', faceIds);

    if (error) {
      showToast('Error al desmarcar manzana: ' + error.message, 'error');
      return;
    }

    state.blockFaces.forEach((f) => {
      if (f.block_id === blockId) {
        f.last_completed_at = null;
        f.last_completed_by = null;
      }
    });

    showToast(`↩ Manzana ${block.name} desmarcada por completo`, 'info');
    renderManzanasView(container, { skipFetch: true });
    return;
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('terr_block_faces')
    .update({
      last_completed_at: nowIso,
      last_completed_by: state.profile.id
    })
    .in('id', faceIds);

  if (error) {
    showToast('Error al marcar manzana completa: ' + error.message, 'error');
    return;
  }

  const pendingFaces = blockFaces.filter((f) => !isCompletedToday(f.last_completed_at));
  if (pendingFaces.length > 0) {
    await supabase.from('terr_block_face_logs').insert(
      pendingFaces.map((f) => ({
        congregation_id: state.congregation.id,
        face_id: f.id,
        user_id: state.profile.id,
        completed_at: nowIso
      }))
    );
  }

  state.blockFaces.forEach((f) => {
    if (f.block_id === blockId) {
      f.last_completed_at = nowIso;
    }
  });

  showToast(`✓ Manzana ${block.name} completa marcada hoy`, 'success');
  renderManzanasView(container, { skipFetch: true });
}

export function checkDnvProximityAlert(lat, lng) {
  if (!state.dnvHouses?.length) return;
  for (const house of state.dnvHouses) {
    const dist = getDistanceMeters(lat, lng, house.lat, house.lng);
    if (dist <= 25) {
      showToast(
        `⚠️ ALERTA NO VISITAR a ${dist} m: ${house.street} ${house.street_number}`,
        'error'
      );
      break;
    }
  }
}

function getAvailableStreetsForDnv() {
  const targetBlockIds =
    selectedSubterritoryId !== 'ALL'
      ? new Set(
          (state.blocks || [])
            .filter((b) => b.subterritory_id === selectedSubterritoryId)
            .map((b) => b.id)
        )
      : null;

  const facesInSub = targetBlockIds
    ? (state.blockFaces || []).filter((f) => targetBlockIds.has(f.block_id))
    : state.blockFaces || [];

  const sourceFaces = facesInSub.length > 0 ? facesInSub : state.blockFaces || [];

  const uniqueMap = new Map();
  for (const face of sourceFaces) {
    const clean = String(face.street_name || '').trim();
    if (!clean) continue;
    const key = clean
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, clean);
    }
  }

  return Array.from(uniqueMap.values()).sort((a, b) =>
    a.localeCompare(b, 'es', { sensitivity: 'base' })
  );
}

async function geocodeDnvAddress(street, streetNumber) {
  const cleanStreet = String(street || '').trim();
  const cleanNumber = String(streetNumber || '').trim();
  if (!cleanStreet || !cleanNumber) return null;

  const city = String(
    state.settings?.city || state.settings?.ciudad || state.congregation?.city || ''
  ).trim();
  const country = String(
    state.settings?.country || state.settings?.pais || state.congregation?.country || 'Argentina'
  ).trim();

  const queries = [
    [cleanStreet, cleanNumber, city, country].filter(Boolean).join(', '),
    [`${cleanStreet} ${cleanNumber}`, city, country].filter(Boolean).join(', '),
    [`${cleanStreet} ${cleanNumber}`, country].filter(Boolean).join(', ')
  ];

  const uniqueQueries = [...new Set(queries)];

  for (const q of uniqueQueries) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json'
        }
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const lat = Number(data[0].lat);
        const lng = Number(data[0].lon);
        if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
          return { lat, lng };
        }
      }
    } catch (err) {
      console.error('Error al geocodificar dirección de No Visitar:', err);
    }
  }

  return null;
}

function renderDnvModalHtml() {
  const streets = getAvailableStreetsForDnv();

  return `
    <div class="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
      <div class="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-lg font-extrabold text-rose-700">🚫 Agregar Casa No Visitar</h3>
          <button type="button" id="close-dnv-modal" class="text-slate-400 hover:text-slate-700 text-xl font-bold">✕</button>
        </div>

        <form id="dnv-house-form" class="space-y-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Calle</label>
            <select id="dnv-street" required
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-semibold">
              <option value="">-- Seleccionar calle --</option>
              ${streets
                .map((st) => `<option value="${escapeHtml(st)}">${escapeHtml(st)}</option>`)
                .join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Número de puerta</label>
            <input type="text" id="dnv-number" required placeholder="Ej: 1842"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">Observación (opcional)</label>
            <input type="text" id="dnv-notes" placeholder="Ej: Pidió no recibir visitas"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <button type="submit" id="btn-save-dnv"
            class="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold py-3 rounded-xl text-sm shadow">
            Guardar ubicación de la dirección
          </button>
        </form>
      </div>
    </div>
  `;
}

function bindDnvModalEvents(container) {
  document.getElementById('close-dnv-modal').onclick = () => {
    showDnvModal = false;
    renderManzanasView(container, { skipFetch: true });
  };

  document.getElementById('dnv-house-form').onsubmit = async (e) => {
    e.preventDefault();
    const supabase = getSb();
    if (!supabase) return;

    const street = document.getElementById('dnv-street')?.value.trim() || '';
    const streetNumber = document.getElementById('dnv-number')?.value.trim() || '';
    const notes = document.getElementById('dnv-notes')?.value.trim() || '';
    const btn = document.getElementById('btn-save-dnv');

    if (!street || !streetNumber) {
      showToast('Seleccioná una calle y completá el número de puerta', 'error');
      return;
    }

    const originalBtnText = 'Guardar ubicación de la dirección';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Buscando ubicación de la dirección...';
    }

    const coords = await geocodeDnvAddress(street, streetNumber);
    if (!coords) {
      showToast(
        'No se pudo ubicar esa dirección en el mapa. Verificá la calle y la altura.',
        'error'
      );
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalBtnText;
      }
      return;
    }

    const { data, error } = await supabase
      .from('terr_do_not_visit_houses')
      .insert({
        congregation_id: state.congregation.id,
        street,
        street_number: streetNumber,
        lat: coords.lat,
        lng: coords.lng,
        notes,
        created_by: state.profile.id
      })
      .select()
      .single();

    if (error) {
      showToast('Error al guardar: ' + error.message, 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalBtnText;
      }
      return;
    }

    state.dnvHouses.push(data);
    showDnvModal = false;
    showToast('Casa No Visitar guardada en la ubicación de la dirección', 'success');
    renderManzanasView(container, { skipFetch: true });
  };
}
