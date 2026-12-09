const ROLES_GESTION_ANUNCIOS = new Set([
    'super_admin',
    'superadmin',
    'admin_congregacion',
    'admin',
    'editor_vymc',
    'editor_av',
    'editor_territorios'
]);

const MODULOS_POR_ROL = {
    super_admin: ['vymc', 'territorios', 'av', 'anuncios'],
    superadmin: ['vymc', 'territorios', 'av', 'anuncios'],
    admin_congregacion: ['vymc', 'territorios', 'av', 'anuncios'],
    admin: ['vymc', 'territorios', 'av', 'anuncios'],
    editor_vymc: ['vymc', 'anuncios'],
    editor_av: ['av', 'anuncios'],
    editor_territorios: ['territorios', 'anuncios'],
    mensajero_vymc: ['vymc', 'anuncios'],
    mensajero_acomodador: ['av', 'anuncios'],
    mensajero_territorios: ['territorios', 'anuncios'],
    conductor: ['territorios', 'anuncios'],
    publicador: ['territorios', 'anuncios']
};

const PESTANAS_POR_MODULO = {
    vymc: ['planilla', 'historial', 'estadisticas', 'hermanos'],
    av: ['av_planilla', 'av_matriz'],
    territorios: [
        'terr_edificios',
        'terr_manzanas',
        'terr_telefonos',
        'terr_salidas',
        'terr_estadisticas',
        'terr_admin'
    ],
    anuncios: ['anuncios'],
    usuarios: ['usuarios']
};

const PESTANAS_TERRITORIOS_PUBLICADOR = ['terr_edificios', 'terr_manzanas', 'terr_salidas'];

let moduloActivo = 'hub';
let pestañaActiva = 'hub';
let archivoPdfSeleccionado = null;
let terrModulos = null;
let terrDataLoadedForCong = null;
let gpsWatchId = null;
let canalRealtimeAnunciosVyMC = null;
let canalRealtimeAnunciosVyMCCongId = null;
let canalRealtimeAnunciosAV = null;
let canalRealtimeAnunciosAVCongId = null;
let canalRealtimeAV = null;
let canalRealtimeAVCongId = null;
let intervaloSyncAV = null;
let enlaceInicialProcesado = false;
let entradaPorEnlaceSinSesion = false;

function escapeHtmlFallback(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function importarModuloSeguro(ruta) {
    try {
        return await import(ruta);
    } catch (_) {
        return null;
    }
}

async function cargarModulosTerritorios() {
    if (terrModulos) return terrModulos;

    const [
        stateMod,
        edifMod,
        manzMod,
        telMod,
        salMod,
        estMod,
        admMod,
        revMod,
        uiMod
    ] = await Promise.all([
        importarModuloSeguro('./territorios/terr-state.js'),
        importarModuloSeguro('./territorios/terr-edificios.js'),
        importarModuloSeguro('./territorios/terr-manzanas.js'),
        importarModuloSeguro('./territorios/terr-telefonos.js'),
        importarModuloSeguro('./territorios/terr-salidas.js'),
        importarModuloSeguro('./territorios/terr-estadisticas.js'),
        importarModuloSeguro('./territorios/terr-admin.js'),
        importarModuloSeguro('./territorios/terr-revision-anual.js'),
        importarModuloSeguro('./territorios/terr-ui-helpers.js')
    ]);

    const hayAlguno = Boolean(
        stateMod || edifMod || manzMod || telMod || salMod || estMod || admMod || revMod || uiMod
    );
    if (!hayAlguno) return null;

    terrModulos = {
        terrState: stateMod?.state || { currentTab: 'edificios', congregation: null, profile: null },
        isTerrAdmin: stateMod?.isAdmin || (() => ['super_admin', 'superadmin', 'admin_congregacion', 'admin'].includes(obtenerRol())),
        canTerrAnnual: stateMod?.canManageAnnualReviews || (() => false),
        loadBuildings: edifMod?.loadBuildings || (async () => {}),
        renderEdificiosView: edifMod?.renderEdificiosView || null,
        loadBlocksAndFaces: manzMod?.loadBlocksAndFaces || (async () => {}),
        renderManzanasView: manzMod?.renderManzanasView || null,
        checkDnvProximityAlert: manzMod?.checkDnvProximityAlert || null,
        loadTelephonesBatch: telMod?.loadTelephonesBatch || (async () => {}),
        renderTelefonosView: telMod?.renderTelefonosView || null,
        loadSchedulesAndPoints: salMod?.loadSchedulesAndPoints || (async () => {}),
        renderSalidasView: salMod?.renderSalidasView || null,
        renderSalidasFotoEnContenedor: salMod?.renderSalidasFotoEnContenedor || null,
        loadTerrStatistics: estMod?.loadStatistics || (async () => {}),
        renderTerrEstadisticasView: estMod?.renderTerrEstadisticasView || estMod?.renderEstadisticasView || null,
        loadTerrAdminData: admMod?.loadAdminData || (async () => {}),
        renderTerrAdminView: admMod?.renderTerrAdminView || null,
        loadAnnualReviewData: revMod?.loadAnnualReviewData || (async () => {}),
        terrToast: uiMod?.showToast || null,
        terrEscapeHtml: uiMod?.escapeHtml || null
    };
    return terrModulos;
}

function esc(str) {
    if (terrModulos?.terrEscapeHtml) return terrModulos.terrEscapeHtml(str);
    return escapeHtmlFallback(str);
}

function mostrarAviso(msg, tipo = 'info') {
    if (terrModulos?.terrToast) {
        terrModulos.terrToast(msg, tipo);
    } else if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else {
        console.log(`[${tipo}] ${msg}`);
    }
}

function tieneSesionActiva() {
    return Boolean(window.rolUsuarioActual || window.perfilUsuarioActual || window.usuarioActual);
}

function obtenerRol() {
    if (tieneSesionActiva()) {
        return (
            window.rolUsuarioActual ||
            window.perfilUsuarioActual?.role ||
            window.perfilUsuarioActual?.rol ||
            terrModulos?.terrState?.profile?.role ||
            'publicador'
        );
    }
    return 'mensajero_acomodador';
}

function esSuperAdmin() {
    return ['super_admin', 'superadmin'].includes(obtenerRol());
}

function esPublicador() {
    return obtenerRol() === 'publicador';
}

function obtenerCongregacionId() {
    return (
        window.congregacionIdActual ||
        window.congregacionActual?.id ||
        terrModulos?.terrState?.congregation?.id ||
        null
    );
}

function obtenerNombreCongregacion() {
    return (
        window.congregacionActual?.nombre ||
        terrModulos?.terrState?.congregation?.nombre ||
        'Congregación'
    );
}

function getSupabaseClient() {
    return window.supabaseClient || window.supabase || window.db || null;
}

function normalizarTextoComparacion(texto) {
    return String(texto ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function normalizarMesParametro(mesParam) {
    if (!mesParam) return '';
    return decodeURIComponent(String(mesParam))
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
}

function leerParametrosEnlace() {
    const params = new URLSearchParams(window.location.search || '');
    const c = (params.get('c') || '').trim();
    const m = normalizarMesParametro(params.get('m') || '');
    const v = (params.get('v') || '').trim().toLowerCase();
    return {
        c,
        m,
        v,
        tieneParametros: Boolean(c || m || v)
    };
}

function actualizarEncabezadoMesAV() {
    const badgeMes = document.getElementById('badgeMesPlanillaAV');
    if (badgeMes) {
        badgeMes.remove();
    }
}

async function refrescarDatosPlanillaAV({ silencioso = false } = {}) {
    if (pestañaActiva !== 'av_planilla') return;
    actualizarEncabezadoMesAV();

    try {
        if (typeof window.cargarAusenciasDesdeSupabase === 'function') {
            await window.cargarAusenciasDesdeSupabase();
        }
        if (typeof window.cargarPlanillaAVDesdeSupabase === 'function') {
            await window.cargarPlanillaAVDesdeSupabase();
        } else if (typeof window.renderizarPlanillaAV === 'function') {
            window.renderizarPlanillaAV();
        }
        if (typeof window.refrescarSelectorMesesTableroAV === 'function') {
            await window.refrescarSelectorMesesTableroAV();
        }
        actualizarEncabezadoMesAV();
    } catch (err) {
        if (!silencioso) {
            console.warn('Error al refrescar planilla AV:', err?.message || err);
        }
    }
}

function suscribirRealtimeAV(congId) {
    const sb = getSupabaseClient();
    if (!sb || typeof sb.channel !== 'function' || !congId) return;
    if (canalRealtimeAV && String(canalRealtimeAVCongId) === String(congId)) {
        return;
    }

    if (canalRealtimeAV) {
        sb.removeChannel(canalRealtimeAV);
        canalRealtimeAV = null;
        canalRealtimeAVCongId = null;
    }

    const onCambioAV = async () => {
        if (pestañaActiva !== 'av_planilla') return;
        const congActual = obtenerCongregacionId();
        if (congActual && String(congActual) === String(congId)) {
            await refrescarDatosPlanillaAV({ silencioso: true });
        }
    };

    canalRealtimeAVCongId = congId;
    canalRealtimeAV = sb
        .channel(`planilla-av-live-${congId}`)
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'planillas_av', filter: `congregacion_id=eq.${congId}` },
            onCambioAV
        )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'av_planilla', filter: `congregacion_id=eq.${congId}` },
            onCambioAV
        )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'av_planillas', filter: `congregacion_id=eq.${congId}` },
            onCambioAV
        )
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'av_asignaciones', filter: `congregacion_id=eq.${congId}` },
            onCambioAV
        )
        .subscribe();

    if (intervaloSyncAV) clearInterval(intervaloSyncAV);
    intervaloSyncAV = setInterval(() => {
        if (
            pestañaActiva === 'av_planilla' &&
            document.visibilityState === 'visible' &&
            document.body.classList.contains('enlace-av-limpio')
        ) {
            refrescarDatosPlanillaAV({ silencioso: true });
        }
    }, 10000);
}

async function resolverCongregacionDesdeParametro(paramC) {
    const sb = getSupabaseClient();
    if (!paramC) return null;

    if (sb && typeof sb.from === 'function') {
        try {
            const { data: congs, error } = await sb
                .from('congregaciones')
                .select('*');

            if (!error && Array.isArray(congs) && congs.length > 0) {
                const targetNorm = normalizarTextoComparacion(paramC);
                const match = congs.find((item) => {
                    if (!item) return false;
                    if (String(item.id || '') === paramC) return true;
                    const campos = [item.slug, item.codigo, item.nombre, item.ciudad];
                    return campos.some((val) => {
                        const n = normalizarTextoComparacion(val);
                        return n && (n === targetNorm || n.includes(targetNorm) || targetNorm.includes(n));
                    });
                });
                if (match) return match;
            }
        } catch (_) {}
    }

    const limpioNombre = decodeURIComponent(paramC).replace(/[-_]+/g, ' ').trim();
    return {
        id: paramC,
        nombre: limpioNombre ? limpioNombre.replace(/\b\w/g, (l) => l.toUpperCase()) : 'Congregación'
    };
}

async function mostrarVistaPublicaVyMCSinSesion(congregacionId, nombreCongre, mesBuscado) {
    document.body.classList.add('modo-publico');
    document.body.classList.remove('enlace-av-limpio');

    const header = document.getElementById('appHeader');
    if (header) header.classList.add('hidden');

    const secHub = document.getElementById('sec-hub');
    if (secHub) secHub.classList.add('hidden');

    document.querySelectorAll('.tab-content').forEach((sec) => {
        if (sec.id !== 'sec-hub') sec.classList.add('hidden');
    });

    let areaPrint = document.querySelector('.print-area');
    let secContenedora = areaPrint
        ? areaPrint.closest('.tab-content')
        : (document.getElementById('sec-planilla') || document.querySelector('.tab-content:not(#sec-hub)'));

    if (secContenedora) {
        secContenedora.classList.remove('hidden');
        if (!areaPrint) {
            areaPrint = document.createElement('div');
            areaPrint.className = 'print-area';
            secContenedora.prepend(areaPrint);
        }
    }

    const objetivoCong = congregacionId || nombreCongre;
    if (objetivoCong && typeof window.cargarPlanillaVistaPublica === 'function') {
        await window.cargarPlanillaVistaPublica(objetivoCong, mesBuscado || 'ACTUAL');
    } else if (areaPrint) {
        areaPrint.innerHTML = `
            <div class="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm text-center text-xs text-amber-900 font-semibold">
                No se pudo cargar la planilla de VyMC para ${esc(nombreCongre || 'la congregación')}.
            </div>
        `;
    }
}

async function abrirVistaDesdeEnlaceSinSesion() {
    const info = leerParametrosEnlace();
    if (!info.tieneParametros) return false;

    entradaPorEnlaceSinSesion = true;
    enlaceInicialProcesado = true;

    window.ocultarModalLogin();

    if (info.m) {
        window.nombreMesGlobal = info.m;
        const inputMes = document.getElementById('inputNombreMes');
        if (inputMes) inputMes.value = info.m;
        if (typeof window.actualizarTextoTituloMes === 'function') {
            window.actualizarTextoTituloMes(info.m);
        }
    }

    let congre = null;
    if (info.c) {
        congre = await resolverCongregacionDesdeParametro(info.c);
        if (congre) {
            window.congregacionIdActual = congre.id;
            window.congregacionActual = {
                ...(window.congregacionActual || {}),
                ...congre
            };
        }
    }

    if ((info.v === 'vymc' || info.v === 'planilla') && !tieneSesionActiva()) {
        await mostrarVistaPublicaVyMCSinSesion(
            congre?.id || info.c,
            congre?.nombre || info.c,
            info.m
        );
        return true;
    }

    const esVistaAV = info.v === 'av' || info.v === 'av_planilla' || info.v === 'av-planilla' || (!info.v && (info.c || info.m));
    if (esVistaAV && !tieneSesionActiva()) {
        document.body.classList.add('enlace-av-limpio');
    }

    sincronizarEstadoTerritorios();
    renderizarTarjetasHub();

    if (info.v === 'av' || info.v === 'av_planilla' || info.v === 'av-planilla') {
        await window.abrirModulo('av', 'av_planilla');
        return true;
    }
    if (info.v === 'av_matriz' || info.v === 'av-matriz') {
        await window.abrirModulo('av', 'av_matriz');
        return true;
    }
    if (info.v === 'vymc' || info.v === 'planilla') {
        await window.abrirModulo('vymc', 'planilla');
        return true;
    }
    if (info.v === 'territorios') {
        await window.abrirModulo('territorios');
        return true;
    }
    if (info.v === 'anuncios' || info.v === 'tablero') {
        await window.abrirModulo('anuncios');
        return true;
    }

    if (info.c || info.m) {
        await window.abrirModulo('av', 'av_planilla');
        return true;
    }

    window.irAlHub();
    return true;
}

export function puedeVerModulo(modulo) {
    if (modulo === 'hub') return true;
    if (modulo === 'vymc' && entradaPorEnlaceSinSesion && !tieneSesionActiva()) {
        return true;
    }
    if (modulo === 'usuarios') {
        if (!tieneSesionActiva() || esPublicador()) return false;
        const rol = obtenerRol();
        return ['super_admin', 'superadmin', 'admin_congregacion', 'admin'].includes(rol);
    }
    const rol = obtenerRol();
    const permitidos = MODULOS_POR_ROL[rol] || ['anuncios'];
    return permitidos.includes(modulo);
}

export function puedeGestionarAnuncios() {
    if (!tieneSesionActiva()) return false;
    return ROLES_GESTION_ANUNCIOS.has(obtenerRol());
}

function puedeAccederPestanaTerritorios(pestaña, mods = null) {
    if (!pestaña.startsWith('terr_')) return true;
    if (esSuperAdmin()) return true;
    if (esPublicador()) {
        return PESTANAS_TERRITORIOS_PUBLICADOR.includes(pestaña);
    }
    if (pestaña === 'terr_estadisticas' || pestaña === 'terr_admin') {
        return Boolean(mods?.isTerrAdmin && mods.isTerrAdmin());
    }
    return true;
}

function sincronizarEstadoTerritorios() {
    if (!terrModulos?.terrState) return;
    const congId = obtenerCongregacionId();
    const congNombre = obtenerNombreCongregacion();
    const rol = obtenerRol();

    if (congId) {
        terrModulos.terrState.congregation = {
            ...(terrModulos.terrState.congregation || {}),
            id: congId,
            nombre: congNombre
        };
    }

    if (window.perfilUsuarioActual || rol) {
        terrModulos.terrState.profile = {
            ...(terrModulos.terrState.profile || {}),
            ...(window.perfilUsuarioActual || {}),
            role: rol,
            status: window.perfilUsuarioActual?.status || 'approved',
            congregacion_id: congId,
            congregation_id: congId
        };
    }
}

async function asegurarPrimeraCongregacionSiSuperAdmin() {
    if (!esSuperAdmin()) return;
    if (obtenerCongregacionId()) return;

    const sb = getSupabaseClient();
    if (!sb || typeof sb.from !== 'function') return;

    const { data: congs } = await sb
        .from('congregaciones')
        .select('id, nombre')
        .order('nombre')
        .limit(1);

    if (Array.isArray(congs) && congs.length > 0) {
        const primera = congs[0];
        window.congregacionIdActual = primera.id;
        window.congregacionActual = primera;
        if (terrModulos?.terrState) {
            terrModulos.terrState.congregation = primera;
        }
    }
}

async function asegurarDatosTerritorios(force = false) {
    const mods = await cargarModulosTerritorios();
    if (!mods) return null;

    await asegurarPrimeraCongregacionSiSuperAdmin();
    sincronizarEstadoTerritorios();
    const congId = mods.terrState.congregation?.id;
    const sb = getSupabaseClient();
    if (!congId || !sb) return mods;

    if (!force && terrDataLoadedForCong === congId) return mods;

    if (!mods.terrState.settings && typeof sb.from === 'function') {
        const { data: settings } = await sb
            .from('terr_congregation_settings')
            .select('*')
            .eq('congregation_id', congId)
            .maybeSingle();
        mods.terrState.settings = settings || null;
    }

    const tasks = [
        mods.loadBuildings(),
        mods.loadBlocksAndFaces(),
        mods.loadSchedulesAndPoints()
    ];

    if (!esPublicador()) {
        tasks.push(mods.loadTelephonesBatch());
        if (mods.isTerrAdmin()) {
            tasks.push(mods.loadTerrAdminData(), mods.loadTerrStatistics());
        } else if (mods.canTerrAnnual()) {
            tasks.push(mods.loadAnnualReviewData());
        }
    }

    await Promise.allSettled(tasks);
    terrDataLoadedForCong = congId;
    iniciarGpsTerritorios(mods);
    return mods;
}

function iniciarGpsTerritorios(mods) {
    if (!navigator.geolocation || gpsWatchId !== null) return;
    gpsWatchId = navigator.geolocation.watchPosition(
        (pos) => {
            mods.terrState.userLocation = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude
            };
            window.dispatchEvent(
                new CustomEvent('user-location-updated', { detail: mods.terrState.userLocation })
            );
            if (!esPublicador() && typeof mods.checkDnvProximityAlert === 'function') {
                mods.checkDnvProximityAlert(pos.coords.latitude, pos.coords.longitude);
            }
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
}

window.goToSalidasWithTerritories = async (territories = []) => {
    const mods = await cargarModulosTerritorios();
    if (mods && Array.isArray(territories) && territories.length > 0) {
        mods.terrState.proposedTerritories = territories.map(String);
        try {
            localStorage.setItem('terr_proposed_territories', JSON.stringify(mods.terrState.proposedTerritories));
        } catch {}
    }
    window.abrirModulo('territorios', 'terr_salidas');
};

function renderizarTarjetasHub() {
    const tarjetas = {
        vymc: document.getElementById('card-modulo-vymc'),
        territorios: document.getElementById('card-modulo-territorios'),
        av: document.getElementById('card-modulo-av'),
        anuncios: document.getElementById('card-modulo-anuncios')
    };

    Object.entries(tarjetas).forEach(([key, el]) => {
        if (!el) return;
        if (puedeVerModulo(key)) {
            el.classList.remove('hidden');
        } else {
            el.classList.add('hidden');
        }
    });

    const nombreCongre = obtenerNombreCongregacion();
    const rol = obtenerRol();
    const tituloEl = document.getElementById('hubBienvenidaTitulo');
    const subtituloEl = document.getElementById('hubBienvenidaSubtitulo');
    const headerSub = document.getElementById('subtituloUsuarioHeader');

    if (tituloEl) {
        tituloEl.textContent = `Bienvenido a la web de ${nombreCongre}`;
    }
    if (subtituloEl) {
        subtituloEl.innerHTML = `Rol actual: <span class="font-bold text-amber-300">${esc(rol)}</span> • Seleccioná un área para comenzar.`;
    }
    if (headerSub) {
        headerSub.textContent = `${nombreCongre} • Rol: ${rol}`;
    }

    const tabUsuarios = document.getElementById('tab-usuarios');
    if (tabUsuarios) {
        if (puedeVerModulo('usuarios')) {
            tabUsuarios.classList.remove('hidden');
        } else {
            tabUsuarios.classList.add('hidden');
        }
    }
}

function actualizarSubnavegacion() {
    const subnavs = {
        vymc: document.getElementById('subnav-vymc'),
        av: document.getElementById('subnav-av'),
        territorios: document.getElementById('subnav-territorios')
    };

    Object.entries(subnavs).forEach(([mod, el]) => {
        if (!el) return;
        if (moduloActivo === mod) {
            el.classList.remove('hidden');
            el.classList.add('flex');
        } else {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }
    });

    const nombreCongre = obtenerNombreCongregacion();
    const tituloHeader = document.getElementById('tituloHeaderModulo');
    const titulos = {
        hub: `web de la congre ${nombreCongre}`,
        vymc: 'Gestor VyMC',
        av: 'Acomodadores y Audio / Video',
        territorios: 'Territorios y Salidas',
        anuncios: 'Tablero de Anuncios',
        usuarios: 'Usuarios y Congregaciones'
    };
    if (tituloHeader) {
        tituloHeader.textContent = titulos[moduloActivo] || `web de la congre ${nombreCongre}`;
    }

    if (moduloActivo === 'territorios') {
        sincronizarEstadoTerritorios();
        const tabEdif = document.getElementById('tab-terr_edificios');
        const tabManz = document.getElementById('tab-terr_manzanas');
        const tabTel = document.getElementById('tab-terr_telefonos');
        const tabSal = document.getElementById('tab-terr_salidas');
        const tabEst = document.getElementById('tab-terr_estadisticas');
        const tabAdm = document.getElementById('tab-terr_admin');

        if (esSuperAdmin()) {
            [tabEdif, tabManz, tabTel, tabSal, tabEst, tabAdm].forEach((t) => t && t.classList.remove('hidden'));
        } else if (esPublicador()) {
            if (tabEdif) tabEdif.classList.remove('hidden');
            if (tabManz) tabManz.classList.remove('hidden');
            if (tabSal) tabSal.classList.remove('hidden');
            if (tabTel) tabTel.classList.add('hidden');
            if (tabEst) tabEst.classList.add('hidden');
            if (tabAdm) tabAdm.classList.add('hidden');
        } else {
            if (tabTel) tabTel.classList.remove('hidden');
            if (tabSal) tabSal.classList.remove('hidden');
            const adminTerr = Boolean(terrModulos?.isTerrAdmin && terrModulos.isTerrAdmin());
            if (tabEst) tabEst.classList.toggle('hidden', !adminTerr);
            if (tabAdm) tabAdm.classList.toggle('hidden', !adminTerr);
        }
    }
}

window.irAlHub = function () {
    sincronizarEstadoTerritorios();
    renderizarTarjetasHub();
    moduloActivo = 'hub';
    pestañaActiva = 'hub';

    document.querySelectorAll('.tab-content').forEach((sec) => sec.classList.add('hidden'));
    const secHub = document.getElementById('sec-hub');
    if (secHub) secHub.classList.remove('hidden');

    actualizarSubnavegacion();
};

window.abrirModulo = async function (modulo, pestañaInicial = null) {
    sincronizarEstadoTerritorios();
    if (!puedeVerModulo(modulo)) {
        mostrarAviso('No tenés permiso para acceder a este módulo.', 'warning');
        window.irAlHub();
        return;
    }

    moduloActivo = modulo;
    const header = document.getElementById('appHeader');
    if (header && !document.body.classList.contains('enlace-av-limpio')) {
        header.classList.remove('hidden');
    }

    if (modulo === 'anuncios') {
        await window.cambiarPestaña('anuncios');
        return;
    }

    if (modulo === 'usuarios') {
        await window.cambiarPestaña('usuarios');
        return;
    }

    const listaTabs = PESTANAS_POR_MODULO[modulo] || [];
    let destino = pestañaInicial && listaTabs.includes(pestañaInicial) ? pestañaInicial : listaTabs[0];

    if (modulo === 'territorios') {
        const mods = await asegurarDatosTerritorios();
        if (!mods && !esSuperAdmin()) {
            mostrarAviso('El módulo de Territorios aún no está cargado en js/Territorios/.', 'warning');
            window.irAlHub();
            return;
        }
        if (mods) {
            if (!esSuperAdmin() && esPublicador() && !PESTANAS_TERRITORIOS_PUBLICADOR.includes(destino)) {
                destino = 'terr_edificios';
            } else if (!esSuperAdmin() && !mods.isTerrAdmin() && (destino === 'terr_estadisticas' || destino === 'terr_admin')) {
                destino = 'terr_edificios';
            }
            mods.terrState.currentTab = destino.replace('terr_', '');
        }
    }

    await window.cambiarPestaña(destino);
};

window.cambiarPestaña = async function (pestaña) {
    sincronizarEstadoTerritorios();

    let moduloDestino = moduloActivo;
    for (const [mod, tabs] of Object.entries(PESTANAS_POR_MODULO)) {
        if (tabs.includes(pestaña)) {
            moduloDestino = mod;
            break;
        }
    }

    if (!puedeVerModulo(moduloDestino)) {
        mostrarAviso('Acceso restringido para tu rol.', 'warning');
        window.irAlHub();
        return;
    }

    if (pestaña.startsWith('terr_')) {
        const mods = await asegurarDatosTerritorios();
        if (!puedeAccederPestanaTerritorios(pestaña, mods)) {
            mostrarAviso('No tenés permiso para acceder a esa sección de Territorios.', 'warning');
            pestaña = 'terr_edificios';
            moduloDestino = 'territorios';
        }
    }

    moduloActivo = moduloDestino;
    pestañaActiva = pestaña;

    document.querySelectorAll('.tab-content').forEach((sec) => sec.classList.add('hidden'));

    document.querySelectorAll('header nav button').forEach((btn) => {
        btn.classList.remove('bg-amber-600', 'text-white', 'font-bold');
        btn.classList.add('text-slate-300');
    });

    const secActiva = document.getElementById(`sec-${pestaña}`);
    if (secActiva) secActiva.classList.remove('hidden');

    const tabBtn = document.getElementById(`tab-${pestaña}`);
    if (tabBtn) {
        tabBtn.classList.add('bg-amber-600', 'text-white', 'font-bold');
        tabBtn.classList.remove('text-slate-300');
    }

    actualizarSubnavegacion();

    if (pestaña === 'anuncios') {
        const subEl = document.getElementById('anunciosSubtituloCongre');
        if (subEl) {
            subEl.textContent = `Avisos, enlaces y archivos PDF de ${obtenerNombreCongregacion()}`;
        }
        const formBloque = document.getElementById('bloqueFormularioAnuncio');
        if (formBloque) {
            formBloque.classList.toggle('hidden', !puedeGestionarAnuncios());
        }
        await window.cargarAnunciosCongregacion();
        return;
    }

    if (pestaña === 'planilla') {
        if (typeof window.renderizarSelectorSemanas === 'function') {
            window.renderizarSelectorSemanas();
        }
        if (Array.isArray(window.programaMes) && window.programaMes.length > 0 && typeof window.cargarSemanaEnPlanilla === 'function') {
            const idx = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;
            window.cargarSemanaEnPlanilla(idx);
        }
        if (typeof window.refrescarSelectorMesesTableroVyMC === 'function') {
            window.refrescarSelectorMesesTableroVyMC();
        }
    } else if (pestaña === 'estadisticas' && typeof window.renderizarTablaHistorial === 'function') {
        window.renderizarTablaHistorial(false);
    } else if (pestaña === 'hermanos' && typeof window.renderizarMatrizHermanos === 'function') {
        window.renderizarMatrizHermanos();
    }

    if (pestaña === 'av_matriz') {
        if (typeof window.cargarElegiblesAVDesdeSupabase === 'function') {
            await window.cargarElegiblesAVDesdeSupabase();
        } else if (typeof window.renderizarMatrizAV === 'function') {
            window.renderizarMatrizAV();
        }
    } else if (pestaña === 'av_planilla') {
        const congId = obtenerCongregacionId();
        if (congId) suscribirRealtimeAV(congId);
        await refrescarDatosPlanillaAV({ silencioso: true });
    }

    if (pestaña.startsWith('terr_')) {
        const mods = await asegurarDatosTerritorios();
        const container = document.getElementById(`sec-${pestaña}`);
        if (!container) return;

        const subTab = pestaña.replace('terr_', '');
        const renderers = {
            edificios: mods?.renderEdificiosView,
            manzanas: mods?.renderManzanasView,
            salidas: mods?.renderSalidasView,
            telefonos: mods?.renderTelefonosView,
            estadisticas: mods?.renderTerrEstadisticasView,
            admin: mods?.renderTerrAdminView
        };

        if (mods) {
            mods.terrState.currentTab = subTab;
            if (subTab === 'telefonos' && (!esPublicador() || esSuperAdmin())) await mods.loadTelephonesBatch();
            if (subTab === 'estadisticas' && (esSuperAdmin() || (!esPublicador() && mods.isTerrAdmin()))) await mods.loadTerrStatistics();
            if (subTab === 'admin' && (esSuperAdmin() || (!esPublicador() && mods.isTerrAdmin()))) await mods.loadTerrAdminData();
        }

        const fnRender = renderers[subTab];
        if (typeof fnRender === 'function') {
            if (subTab === 'admin') {
                fnRender(container, async () => {
                    await asegurarDatosTerritorios(true);
                    window.cambiarPestaña(`terr_${mods.terrState.currentTab || 'edificios'}`);
                });
            } else {
                fnRender(container);
            }
        } else {
            container.innerHTML = `<div class="bg-white p-6 rounded-2xl border border-amber-200 text-sm text-slate-700">La vista de <b>${esc(subTab)}</b> no pudo cargarse (revisá los imports dentro de <code>js/Territorios/</code>).</div>`;
        }
    }

    if (pestaña === 'usuarios' && tieneSesionActiva() && !esPublicador() && typeof window.cargarGestionUsuarios === 'function') {
        window.cargarGestionUsuarios();
    }
};

function etiquetaCategoria(cat) {
    const mapa = {
        vymc: { texto: 'VyMC', clase: 'bg-amber-100 text-amber-900' },
        av: { texto: 'Acomodadores / AV', clase: 'bg-emerald-100 text-emerald-900' },
        territorios: { texto: 'Territorios', clase: 'bg-blue-100 text-blue-900' },
        general: { texto: 'General', clase: 'bg-slate-100 text-slate-800' }
    };
    return mapa[cat] || mapa.general;
}

async function renderizarPdfsEnCanvas(anuncios) {
    const pdfjsLib = window.pdfjsLib;
    if (!pdfjsLib) return;

    if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }

    for (const item of anuncios) {
        if (!item.pdf_url) continue;
        const box = document.getElementById(`pdf-canvas-box-${item.id}`);
        if (!box) continue;

        try {
            const loadingTask = pdfjsLib.getDocument({ url: item.pdf_url, withCredentials: false });
            const pdf = await loadingTask.promise;
            box.innerHTML = '';

            const containerWidth = Math.max(260, box.clientWidth - 16);

            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                const unscaledViewport = page.getViewport({ scale: 1 });
                const scale = Math.min(2.2, Math.max(0.85, containerWidth / unscaledViewport.width));
                const viewport = page.getViewport({ scale });

                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                canvas.width = Math.floor(viewport.width);
                canvas.height = Math.floor(viewport.height);
                canvas.className = 'w-full h-auto rounded-lg shadow-xs bg-white block';

                box.appendChild(canvas);
                await page.render({ canvasContext: ctx, viewport }).promise;
            }
        } catch (err) {
            console.warn('No se pudo renderizar PDF en canvas:', err?.message || err);
            box.innerHTML = `
                <div class="text-center py-6 space-y-2">
                    <p class="text-xs text-slate-600 font-semibold">No se pudo mostrar la vista previa directa en este navegador.</p>
                    <a href="${esc(item.pdf_url)}" target="_blank" rel="noopener noreferrer"
                        class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition">
                        <i class="fa-solid fa-file-pdf"></i>
                        <span>Ver PDF completo</span>
                    </a>
                </div>
            `;
        }
    }
}

async function renderizarBloqueSalidasEnAnuncios(contenedor, congId) {
    if (!contenedor || !congId) return;

    let fotoBox = document.getElementById('bloque-foto-salidas-anuncios');
    if (!fotoBox) {
        fotoBox = document.createElement('div');
        fotoBox.id = 'bloque-foto-salidas-anuncios';
        fotoBox.className = 'col-span-full bg-white rounded-2xl border border-blue-200 shadow-sm p-5';
        contenedor.prepend(fotoBox);
    }

    const mods = await cargarModulosTerritorios();
    if (typeof mods?.renderSalidasFotoEnContenedor === 'function') {
        await mods.renderSalidasFotoEnContenedor(fotoBox, congId);
    } else {
        fotoBox.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900">
                        Territorios · Salidas
                    </span>
                    <h4 class="text-base font-black text-slate-900">Salidas a Predicar</h4>
                </div>
                <span class="text-[11px] text-slate-400 font-semibold">Módulo de salidas no disponible</span>
            </div>
        `;
    }
}

async function renderizarBloqueVyMCEnAnuncios(contenedor, congId) {
    if (!contenedor || !congId) return;
    if (typeof window.renderizarMesesVyMCEnTableroAnuncios !== 'function') return;

    let vymcBox = document.getElementById('bloque-foto-vymc-anuncios');
    if (!vymcBox) {
        vymcBox = document.createElement('div');
        vymcBox.id = 'bloque-foto-vymc-anuncios';
        vymcBox.className = 'col-span-full bg-white rounded-2xl border border-amber-200 shadow-sm p-5';

        const salidasBox = document.getElementById('bloque-foto-salidas-anuncios');
        if (salidasBox && salidasBox.parentNode === contenedor) {
            salidasBox.insertAdjacentElement('afterend', vymcBox);
        } else {
            contenedor.prepend(vymcBox);
        }
    }

    await window.renderizarMesesVyMCEnTableroAnuncios(vymcBox, congId);
}

async function renderizarBloqueAVEnAnuncios(contenedor, congId) {
    if (!contenedor || !congId) return;
    if (typeof window.renderizarMesesAVEnTableroAnuncios !== 'function') return;

    let avBox = document.getElementById('bloque-foto-av-anuncios');
    if (!avBox) {
        avBox = document.createElement('div');
        avBox.id = 'bloque-foto-av-anuncios';
        avBox.className = 'col-span-full bg-white rounded-2xl border border-emerald-200 shadow-sm p-5';

        const vymcBox = document.getElementById('bloque-foto-vymc-anuncios');
        const salidasBox = document.getElementById('bloque-foto-salidas-anuncios');
        if (vymcBox && vymcBox.parentNode === contenedor) {
            vymcBox.insertAdjacentElement('afterend', avBox);
        } else if (salidasBox && salidasBox.parentNode === contenedor) {
            salidasBox.insertAdjacentElement('afterend', avBox);
        } else {
            contenedor.prepend(avBox);
        }
    }

    await window.renderizarMesesAVEnTableroAnuncios(avBox, congId);
}

function suscribirRealtimeAnunciosVyMC(congId) {
    const sb = getSupabaseClient();
    if (!sb || typeof sb.channel !== 'function' || !congId) return;
    if (canalRealtimeAnunciosVyMC && String(canalRealtimeAnunciosVyMCCongId) === String(congId)) {
        return;
    }

    if (canalRealtimeAnunciosVyMC) {
        sb.removeChannel(canalRealtimeAnunciosVyMC);
        canalRealtimeAnunciosVyMC = null;
        canalRealtimeAnunciosVyMCCongId = null;
    }

    const refrescarSiEnTablero = async () => {
        if (pestañaActiva !== 'anuncios') return;
        const congActual = obtenerCongregacionId();
        const contenedor = document.getElementById('contenedorCuadritosAnuncios');
        if (congActual && String(congActual) === String(congId) && contenedor) {
            await renderizarBloqueVyMCEnAnuncios(contenedor, congActual);
        }
    };

    canalRealtimeAnunciosVyMCCongId = congId;
    canalRealtimeAnunciosVyMC = sb
        .channel(`tablero-vymc-${congId}`)
        .on(
            'postgres_changes',
            {
                event: '*',
                schema: 'public',
                table: 'vymc_tablero_meses',
                filter: `congregacion_id=eq.${congId}`
            },
            refrescarSiEnTablero
        )
        .on(
            'postgres_changes',
            {
                event: '*',
                schema: 'public',
                table: 'planillas',
                filter: `congregacion_id=eq.${congId}`
            },
            refrescarSiEnTablero
        )
        .subscribe();
}

function suscribirRealtimeAnunciosAVTablero(congId) {
    const sb = getSupabaseClient();
    if (!sb || typeof sb.channel !== 'function' || !congId) return;
    if (canalRealtimeAnunciosAV && String(canalRealtimeAnunciosAVCongId) === String(congId)) {
        return;
    }

    if (canalRealtimeAnunciosAV) {
        sb.removeChannel(canalRealtimeAnunciosAV);
        canalRealtimeAnunciosAV = null;
        canalRealtimeAnunciosAVCongId = null;
    }

    const refrescarSiEnTablero = async () => {
        if (pestañaActiva !== 'anuncios') return;
        const congActual = obtenerCongregacionId();
        const contenedor = document.getElementById('contenedorCuadritosAnuncios');
        if (congActual && String(congActual) === String(congId) && contenedor) {
            await renderizarBloqueAVEnAnuncios(contenedor, congActual);
        }
    };

    canalRealtimeAnunciosAVCongId = congId;
    canalRealtimeAnunciosAV = sb
        .channel(`tablero-av-${congId}`)
        .on(
            'postgres_changes',
            {
                event: '*',
                schema: 'public',
                table: 'av_tablero_meses',
                filter: `congregacion_id=eq.${congId}`
            },
            refrescarSiEnTablero
        )
        .on(
            'postgres_changes',
            {
                event: '*',
                schema: 'public',
                table: 'planillas_av',
                filter: `congregacion_id=eq.${congId}`
            },
            refrescarSiEnTablero
        )
        .subscribe();
}

window.cargarAnunciosCongregacion = async function () {
    const contenedor = document.getElementById('contenedorCuadritosAnuncios');
    if (!contenedor) return;

    await asegurarPrimeraCongregacionSiSuperAdmin();
    const congId = obtenerCongregacionId();
    const sb = getSupabaseClient();
    if (!congId || !sb) {
        contenedor.innerHTML = `<div class="col-span-full bg-white p-6 rounded-2xl text-center text-slate-500 border border-slate-200 text-sm">No hay congregación activa seleccionada.</div>`;
        return;
    }

    suscribirRealtimeAnunciosVyMC(congId);
    suscribirRealtimeAnunciosAVTablero(congId);
    contenedor.innerHTML = `<div class="col-span-full bg-white p-6 rounded-2xl text-center text-slate-500 border border-slate-200 text-sm">Cargando anuncios de ${esc(obtenerNombreCongregacion())}...</div>`;

    const { data, error } = await sb
        .from('anuncios_congregacion')
        .select('*')
        .eq('congregacion_id', congId)
        .order('creado_en', { ascending: false });

    if (error) {
        contenedor.innerHTML = `<div class="col-span-full bg-rose-50 p-6 rounded-2xl text-center text-rose-700 border border-rose-200 text-sm">Error al cargar anuncios: ${esc(error.message)}</div>`;
        await renderizarBloqueSalidasEnAnuncios(contenedor, congId);
        await renderizarBloqueVyMCEnAnuncios(contenedor, congId);
        await renderizarBloqueAVEnAnuncios(contenedor, congId);
        return;
    }

    const anuncios = data || [];
    const puedeBorrar = puedeGestionarAnuncios();

    const tarjetasHtml = anuncios.length === 0
        ? `<div class="col-span-full bg-white p-8 rounded-2xl text-center text-slate-500 border border-slate-200 text-sm">Todavía no hay anuncios publicados en esta congregación.</div>`
        : anuncios.map((item) => {
            const cat = etiquetaCategoria(item.categoria);
            const fechaStr = item.creado_en
                ? new Date(item.creado_en).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' })
                : '';

            const tienePdf = Boolean(item.pdf_url);
            const claseTarjeta = tienePdf
                ? 'md:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between gap-4 hover:shadow-md transition'
                : 'bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between gap-4 hover:shadow-md transition';

            const enlaceHtml = item.enlace_url
                ? `<a href="${esc(item.enlace_url)}" target="_blank" rel="noopener noreferrer"
                      class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition shadow-xs">
                      <i class="fa-solid fa-arrow-up-right-from-square"></i>
                      <span>${esc(item.enlace_texto || 'Abrir enlace')}</span>
                   </a>`
                : '';

            const pdfHtml = item.pdf_url
                ? `<div class="w-full space-y-2.5">
                      <div id="pdf-canvas-box-${esc(item.id)}"
                          class="w-full max-h-[75vh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-100 p-2 space-y-3">
                          <div class="text-xs text-slate-500 text-center py-6">Cargando páginas del PDF...</div>
                      </div>
                      <a href="${esc(item.pdf_url)}" target="_blank" rel="noopener noreferrer"
                          class="inline-flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold px-3.5 py-2 rounded-xl transition">
                          <i class="fa-solid fa-file-pdf text-rose-600"></i>
                          <span class="truncate max-w-[260px]">${esc(item.pdf_nombre || 'Abrir PDF en otra pestaña')}</span>
                      </a>
                   </div>`
                : '';

            const borrarHtml = puedeBorrar
                ? `<button type="button" onclick="window.eliminarAnuncio('${item.id}', '${esc(item.pdf_path || '')}')"
                      class="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg transition cursor-pointer" title="Eliminar anuncio">
                      <i class="fa-solid fa-trash-can"></i>
                   </button>`
                : '';

            return `
                <article class="${claseTarjeta}">
                    <div class="space-y-2.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${cat.clase}">
                                ${esc(cat.texto)}
                            </span>
                            <div class="flex items-center gap-2">
                                <span class="text-[11px] text-slate-400 font-medium">${esc(fechaStr)}</span>
                                ${borrarHtml}
                            </div>
                        </div>
                        <h4 class="text-base font-black text-slate-900 leading-snug">
                            ${esc(item.titulo)}
                        </h4>
                        ${
                            item.descripcion
                                ? `<p class="text-xs text-slate-600 whitespace-pre-line leading-relaxed">${esc(item.descripcion)}</p>`
                                : ''
                        }
                    </div>

                    ${
                        (enlaceHtml || pdfHtml)
                            ? `<div class="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">${enlaceHtml}${pdfHtml}</div>`
                            : ''
                    }
                </article>
            `;
        }).join('');

    contenedor.innerHTML = tarjetasHtml;

    await renderizarBloqueSalidasEnAnuncios(contenedor, congId);
    await renderizarBloqueVyMCEnAnuncios(contenedor, congId);
    await renderizarBloqueAVEnAnuncios(contenedor, congId);
    await renderizarPdfsEnCanvas(anuncios);
};

window.eliminarAnuncio = async function (anuncioId, pdfPath = '') {
    if (!puedeGestionarAnuncios()) return;
    const sb = getSupabaseClient();
    if (!sb || !anuncioId) return;

    if (pdfPath) {
        await sb.storage.from('anuncios-pdfs').remove([pdfPath]);
    }

    const { error } = await sb
        .from('anuncios_congregacion')
        .delete()
        .eq('id', anuncioId);

    if (error) {
        mostrarAviso('Error al eliminar anuncio: ' + error.message, 'error');
        return;
    }

    mostrarAviso('Anuncio eliminado.', 'success');
    await window.cargarAnunciosCongregacion();
};

function configurarDropPdf() {
    const dropZone = document.getElementById('zonaDropPdf');
    const fileInput = document.getElementById('anuncioPdfInput');
    const labelEl = document.getElementById('anuncioPdfLabel');
    const btnQuitar = document.getElementById('btnQuitarPdfAnuncio');
    const form = document.getElementById('formNuevoAnuncio');

    if (!dropZone || !fileInput) return;

    const asignarArchivo = (file) => {
        if (!file) return;
        const esPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (!esPdf) {
            mostrarAviso('Solo se permiten archivos PDF.', 'warning');
            return;
        }
        archivoPdfSeleccionado = file;
        if (labelEl) labelEl.textContent = `PDF seleccionado: ${file.name}`;
        if (btnQuitar) btnQuitar.classList.remove('hidden');
    };

    const limpiarArchivo = (e) => {
        if (e) e.stopPropagation();
        archivoPdfSeleccionado = null;
        fileInput.value = '';
        if (labelEl) labelEl.textContent = 'Soltá un archivo PDF acá o hacé clic para seleccionarlo';
        if (btnQuitar) btnQuitar.classList.add('hidden');
    };

    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => asignarArchivo(e.target.files?.[0]));

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('border-indigo-600', 'bg-indigo-100/60');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('border-indigo-600', 'bg-indigo-100/60');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('border-indigo-600', 'bg-indigo-100/60');
        asignarArchivo(e.dataTransfer?.files?.[0]);
    });

    if (btnQuitar) btnQuitar.addEventListener('click', limpiarArchivo);

    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!puedeGestionarAnuncios()) return;

            const sb = getSupabaseClient();
            await asegurarPrimeraCongregacionSiSuperAdmin();
            const congId = obtenerCongregacionId();
            if (!sb || !congId) {
                mostrarAviso('Falta la congregación activa.', 'error');
                return;
            }

            const titulo = document.getElementById('anuncioTitulo')?.value.trim() || '';
            const categoria = document.getElementById('anuncioCategoria')?.value || 'general';
            const descripcion = document.getElementById('anuncioDescripcion')?.value.trim() || '';
            const enlaceUrl = document.getElementById('anuncioEnlaceUrl')?.value.trim() || '';
            const enlaceTexto = document.getElementById('anuncioEnlaceTexto')?.value.trim() || '';

            if (!titulo) return;

            const btnSubmit = document.getElementById('btnPublicarAnuncio');
            if (btnSubmit) {
                btnSubmit.disabled = true;
                btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publicando...';
            }

            let pdfUrl = null;
            let pdfPath = null;
            let pdfNombre = null;

            try {
                if (archivoPdfSeleccionado) {
                    const cleanName = archivoPdfSeleccionado.name.replace(/[^a-zA-Z0-9._-]/g, '_');
                    pdfPath = `${congId}/${Date.now()}_${cleanName}`;
                    pdfNombre = archivoPdfSeleccionado.name;

                    const { error: uploadError } = await sb.storage
                        .from('anuncios-pdfs')
                        .upload(pdfPath, archivoPdfSeleccionado, {
                            contentType: 'application/pdf',
                            upsert: false
                        });

                    if (uploadError) throw uploadError;

                    const { data: pubData } = sb.storage
                        .from('anuncios-pdfs')
                        .getPublicUrl(pdfPath);
                    pdfUrl = pubData?.publicUrl || null;
                }

                const { data: authData } = await sb.auth.getUser();
                const userId = authData?.user?.id || terrModulos?.terrState?.authUser?.id || null;

                const { error: insertError } = await sb
                    .from('anuncios_congregacion')
                    .insert({
                        congregacion_id: congId,
                        titulo,
                        categoria,
                        descripcion: descripcion || null,
                        enlace_url: enlaceUrl || null,
                        enlace_texto: enlaceTexto || null,
                        pdf_url: pdfUrl,
                        pdf_path: pdfPath,
                        pdf_nombre: pdfNombre,
                        creado_por: userId
                    });

                if (insertError) throw insertError;

                form.reset();
                limpiarArchivo();
                mostrarAviso('Anuncio publicado en el tablero.', 'success');
                await window.cargarAnunciosCongregacion();
            } catch (err) {
                mostrarAviso('Error al publicar anuncio: ' + (err?.message || err), 'error');
            } finally {
                if (btnSubmit) {
                    btnSubmit.disabled = false;
                    btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Publicar Anuncio';
                }
            }
        });
    }
}

window.ocultarModalLogin = function () {
    const modal = document.getElementById('modalLogin');
    if (modal) modal.classList.add('hidden');
};

window.mostrarModalLogin = function (modo = 'google') {
    if (entradaPorEnlaceSinSesion && !tieneSesionActiva()) return;
    const modal = document.getElementById('modalLogin');
    const vistaGoogle = document.getElementById('loginVistaGoogle');
    const vistaPendiente = document.getElementById('loginVistaPendiente');
    if (modal) modal.classList.remove('hidden');
    if (vistaGoogle) vistaGoogle.classList.toggle('hidden', modo === 'pendiente');
    if (vistaPendiente) vistaPendiente.classList.toggle('hidden', modo !== 'pendiente');
};

window.onSesionListaParaHub = async function () {
    entradaPorEnlaceSinSesion = false;
    document.body.classList.remove('modo-publico', 'enlace-av-limpio');
    terrDataLoadedForCong = null;
    await asegurarPrimeraCongregacionSiSuperAdmin();
    sincronizarEstadoTerritorios();
    renderizarTarjetasHub();
    window.ocultarModalLogin();

    const header = document.getElementById('appHeader');
    if (header) header.classList.remove('hidden');

    const info = leerParametrosEnlace();
    if (info.tieneParametros && !enlaceInicialProcesado) {
        await abrirVistaDesdeEnlaceSinSesion();
        return;
    }

    if (!enlaceInicialProcesado) {
        window.irAlHub();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    configurarDropPdf();
    renderizarTarjetasHub();
    cargarModulosTerritorios().then((mods) => {
        if (mods) sincronizarEstadoTerritorios();
    });

    const infoEnlace = leerParametrosEnlace();
    if (infoEnlace.tieneParametros) {
        abrirVistaDesdeEnlaceSinSesion();
    }

    window.addEventListener('salidas-actualizadas', async (e) => {
        if (pestañaActiva !== 'anuncios') return;
        const congId = obtenerCongregacionId();
        const eventoCongId = e?.detail?.congregacionId;
        if (congId && eventoCongId && String(congId) !== String(eventoCongId)) return;
        const contenedor = document.getElementById('contenedorCuadritosAnuncios');
        if (contenedor && congId) {
            await renderizarBloqueSalidasEnAnuncios(contenedor, congId);
        }
    });

    window.addEventListener('vymc-tablero-actualizado', async (e) => {
        if (pestañaActiva !== 'anuncios') return;
        const congId = obtenerCongregacionId();
        const eventoCongId = e?.detail?.congregacionId;
        if (congId && eventoCongId && String(congId) !== String(eventoCongId)) return;
        const contenedor = document.getElementById('contenedorCuadritosAnuncios');
        if (contenedor && congId) {
            await renderizarBloqueVyMCEnAnuncios(contenedor, congId);
        }
    });

    window.addEventListener('av-tablero-actualizado', async (e) => {
        if (pestañaActiva !== 'anuncios') return;
        const congId = obtenerCongregacionId();
        const eventoCongId = e?.detail?.congregacionId;
        if (congId && eventoCongId && String(congId) !== String(eventoCongId)) return;
        const contenedor = document.getElementById('contenedorCuadritosAnuncios');
        if (contenedor && congId) {
            await renderizarBloqueAVEnAnuncios(contenedor, congId);
        }
    });

    document.addEventListener('change', (e) => {
        const target = e.target;
        if (!(target instanceof HTMLSelectElement)) return;
        if (!target.closest('#selector-congregacion-container')) return;

        const nuevoId = target.value || null;
        const nuevoNombre = target.selectedOptions?.[0]?.textContent?.trim() || 'Congregación';

        if (nuevoId) {
            window.congregacionIdActual = nuevoId;
            window.congregacionActual = {
                ...(window.congregacionActual || {}),
                id: nuevoId,
                nombre: nuevoNombre
            };
        }

        terrDataLoadedForCong = null;
        sincronizarEstadoTerritorios();
        renderizarTarjetasHub();

        if (moduloActivo === 'hub') {
            window.irAlHub();
        } else if (pestañaActiva === 'anuncios') {
            window.cargarAnunciosCongregacion?.();
        } else if (moduloActivo === 'territorios') {
            window.cambiarPestaña(pestañaActiva);
        } else {
            actualizarSubnavegacion();
        }
    });
});
