/**
 * Módulo de Integración con Supabase + Autenticación Multi-Inquilino (Google OAuth) + Vista Pública en Tiempo Real (VyMC y AV)
 */

const SUPABASE_URL = "https://logscbqojxfyrewfoqas.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_ycK_RSR1KXlpwFtMb9Skgg_d01qRpM-";

window.db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
    }
});
window.supabaseClient = window.db;

window.usuarioActual = null;
window.perfilActual = null;
window.perfilUsuarioActual = null;
window.congregacionIdActual = null;
window.congregacionActual = null;
window.slugCongregacionActual = "";
window.rolUsuarioActual = null;
window.mesesPublicadosTableroVyMC = window.mesesPublicadosTableroVyMC || [];
window.mesesPublicadosTableroAV = window.mesesPublicadosTableroAV || [];
let canalRealtimePublico = null;
let listenerVisibilidadAVRegistrado = false;

// Roles habilitados para ingresar al Gestor VyMC y AV
const ROLES_PERMITIDOS_GESTOR_VYMC_AV = [
    'super_admin',
    'admin_congregacion',
    'editor_vymc',
    'mensajero_vymc',
    'editor_av',
    'mensajero_acomodador'
];

function normalizarMesParametro(mes) {
    if (!mes) return 'ACTUAL';
    try {
        return decodeURIComponent(mes).replace(/-/g, ' ').toUpperCase();
    } catch (_) {
        return String(mes).replace(/-/g, ' ').toUpperCase();
    }
}

function buscarCongregacionPorSlugOId(congregaciones, slug) {
    if (!Array.isArray(congregaciones) || !slug) return null;
    const slugLimpio = String(slug).toLowerCase().replace(/\s+/g, '');
    return congregaciones.find(c =>
        (c.nombre && c.nombre.toLowerCase().replace(/\s+/g, '') === slugLimpio) ||
        String(c.id) === String(slug)
    ) || null;
}

function reemplazarCanalRealtimePublico(nombreCanal, configSuscripcion, onCambio) {
    if (canalRealtimePublico) {
        db.removeChannel(canalRealtimePublico);
        canalRealtimePublico = null;
    }

    canalRealtimePublico = db
        .channel(nombreCanal)
        .on('postgres_changes', configSuscripcion, onCambio)
        .subscribe();
}

function normalizarListaMesesPublicados(rawLista) {
    if (!Array.isArray(rawLista)) return [];
    const vistos = new Set();
    const limpios = [];
    rawLista.forEach((item) => {
        const txt = String(item || '').trim().toUpperCase();
        if (!txt || vistos.has(txt)) return;
        vistos.add(txt);
        limpios.push(txt);
    });
    return limpios.sort((a, b) => {
        const numA = typeof window.parsearMesAnoANumero === 'function' ? (window.parsearMesAnoANumero(a) || 0) : 0;
        const numB = typeof window.parsearMesAnoANumero === 'function' ? (window.parsearMesAnoANumero(b) || 0) : 0;
        if (numA && numB && numA !== numB) return numA - numB;
        return a.localeCompare(b, 'es');
    });
}

window.cargarMesesPublicadosTableroVyMC = async function(congId = window.congregacionIdActual) {
    if (!congId) {
        window.mesesPublicadosTableroVyMC = [];
        return [];
    }

    const { data, error } = await db
        .from('vymc_tablero_meses')
        .select('meses_publicados')
        .eq('congregacion_id', congId)
        .maybeSingle();

    if (error) {
        console.error("Error cargando meses publicados de VyMC:", error);
        return window.mesesPublicadosTableroVyMC || [];
    }

    const lista = normalizarListaMesesPublicados(data?.meses_publicados);
    window.mesesPublicadosTableroVyMC = lista;
    if (typeof window.refrescarSelectorMesesTableroVyMC === 'function') {
        window.refrescarSelectorMesesTableroVyMC();
    }
    return lista;
};

window.guardarMesesPublicadosTableroVyMC = async function(mesesArray, congId = window.congregacionIdActual) {
    if (!['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual)) {
        alert("Tu usuario no tiene permisos para modificar los meses publicados en el tablero.");
        return false;
    }
    if (!congId) {
        alert("No hay congregación activa seleccionada.");
        return false;
    }

    const listaNormalizada = normalizarListaMesesPublicados(mesesArray);
    const { error } = await db
        .from('vymc_tablero_meses')
        .upsert(
            {
                congregacion_id: congId,
                meses_publicados: listaNormalizada,
                updated_at: new Date().toISOString()
            },
            { onConflict: 'congregacion_id' }
        );

    if (error) {
        console.error("Error guardando meses publicados en tablero VyMC:", error);
        alert("No se pudieron guardar los meses para el tablero: " + error.message);
        return false;
    }

    window.mesesPublicadosTableroVyMC = listaNormalizada;
    if (typeof window.refrescarSelectorMesesTableroVyMC === 'function') {
        window.refrescarSelectorMesesTableroVyMC();
    }
    window.dispatchEvent(
        new CustomEvent('vymc-tablero-actualizado', {
            detail: { congregacionId: congId, meses: listaNormalizada }
        })
    );
    return true;
};

window.renderizarMesesVyMCEnTableroAnuncios = async function(contenedor, congId = window.congregacionIdActual) {
    if (!contenedor || !congId) return;

    const mesesElegidos = await window.cargarMesesPublicadosTableroVyMC(congId);
    if (!mesesElegidos || mesesElegidos.length === 0) {
        contenedor.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div class="flex items-center gap-2">
                    <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        VyMC · Programa
                    </span>
                    <h4 class="text-base font-black text-slate-900">Planilla de Reuniones VyMC</h4>
                </div>
                <span class="text-[11px] text-slate-400 font-semibold">Sin meses seleccionados</span>
            </div>
            <p class="text-xs text-slate-500">
                No hay meses de VyMC habilitados para el tablero en este momento.
            </p>
        `;
        return;
    }

    const { data: planillas, error } = await db
        .from('planillas')
        .select('mes_ano, html_publico')
        .eq('congregacion_id', congId)
        .in('mes_ano', mesesElegidos);

    if (error) {
        console.error("Error cargando snapshots VyMC para tablero:", error);
        contenedor.innerHTML = `
            <p class="text-xs text-rose-700 font-semibold">
                Error al cargar la planilla de VyMC: ${error.message}
            </p>
        `;
        return;
    }

    const mapaSnapshots = new Map(
        (planillas || []).map((p) => [String(p.mes_ano || '').trim().toUpperCase(), p.html_publico || ''])
    );

    const bloquesHtml = mesesElegidos.map((mesLabel) => {
        const snap = mapaSnapshots.get(mesLabel);
        if (!snap) {
            return `
                <div class="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-center text-xs text-amber-900 font-semibold">
                    El mes <b>${mesLabel}</b> está seleccionado para el tablero, pero aún no tiene una planilla guardada.
                </div>
            `;
        }
        return `
            <div class="space-y-2">
                <div class="flex items-center justify-between border-b border-amber-200 pb-1.5">
                    <span class="text-xs font-black uppercase tracking-wider text-amber-950">
                        ${mesLabel}
                    </span>
                    <span class="text-[11px] text-slate-500 font-semibold">
                        Actualizada en tiempo real
                    </span>
                </div>
                <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white p-2">
                    ${snap}
                </div>
            </div>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div class="flex items-center gap-2">
                <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    VyMC · Programa
                </span>
                <h4 class="text-base font-black text-slate-900">
                    Planillas VyMC Publicadas (${mesesElegidos.join(' · ')})
                </h4>
            </div>
            <span class="text-[11px] text-slate-500 font-semibold">
                Meses habilitados: ${mesesElegidos.join(', ')}
            </span>
        </div>
        <div class="space-y-6">
            ${bloquesHtml}
        </div>
    `;
};

/* ============================================================================
   TABLERO DE ANUNCIOS — SELECTOR Y RENDERIZADO DE PLANILLA AV
   ============================================================================ */

window.cargarMesesPublicadosTableroAV = async function(congId = window.congregacionIdActual) {
    if (!congId) {
        window.mesesPublicadosTableroAV = [];
        return [];
    }

    const { data, error } = await db
        .from('av_tablero_meses')
        .select('meses_publicados')
        .eq('congregacion_id', congId)
        .maybeSingle();

    if (error) {
        console.warn("Error cargando meses publicados de AV:", error.message || error);
        return window.mesesPublicadosTableroAV || [];
    }

    const lista = normalizarListaMesesPublicados(data?.meses_publicados);
    window.mesesPublicadosTableroAV = lista;
    if (typeof window.refrescarSelectorMesesTableroAV === 'function') {
        window.refrescarSelectorMesesTableroAV();
    }
    return lista;
};

window.guardarMesesPublicadosTableroAV = async function(mesesArray, congId = window.congregacionIdActual) {
    if (!['super_admin', 'admin_congregacion', 'editor_av'].includes(window.rolUsuarioActual)) {
        alert("Tu usuario no tiene permisos para modificar los meses publicados de AV en el tablero.");
        return false;
    }
    if (!congId) {
        alert("No hay congregación activa seleccionada.");
        return false;
    }

    const listaNormalizada = normalizarListaMesesPublicados(mesesArray);
    const { error } = await db
        .from('av_tablero_meses')
        .upsert(
            {
                congregacion_id: congId,
                meses_publicados: listaNormalizada,
                updated_at: new Date().toISOString()
            },
            { onConflict: 'congregacion_id' }
        );

    if (error) {
        console.error("Error guardando meses publicados en tablero AV:", error);
        alert("No se pudieron guardar los meses de AV para el tablero: " + error.message);
        return false;
    }

    window.mesesPublicadosTableroAV = listaNormalizada;
    if (typeof window.refrescarSelectorMesesTableroAV === 'function') {
        window.refrescarSelectorMesesTableroAV();
    }
    window.dispatchEvent(
        new CustomEvent('av-tablero-actualizado', {
            detail: { congregacionId: congId, meses: listaNormalizada }
        })
    );
    return true;
};

window.obtenerMesesDisponiblesHistorialAV = async function(congId = window.congregacionIdActual) {
    const mesesSet = new Set();

    if (congId) {
        const { data, error } = await db
            .from('planillas_av')
            .select('mes_ano')
            .eq('congregacion_id', congId);

        if (!error && Array.isArray(data)) {
            data.forEach((row) => {
                const m = String(row?.mes_ano || '').trim().toUpperCase();
                if (m) mesesSet.add(m);
            });
        }
    }

    const mesActualAV = String(
        window.mesPlanillaAVActual ||
        window.nombreMesAV ||
        window.nombreMesGlobal ||
        ''
    ).trim().toUpperCase();
    if (mesActualAV && mesActualAV !== 'ACTUAL') {
        mesesSet.add(mesActualAV);
    }

    (window.mesesPublicadosTableroAV || []).forEach((m) => mesesSet.add(m));
    return normalizarListaMesesPublicados(Array.from(mesesSet));
};

function construirHtmlTablaAVDesdeSemanas(semanasAV, nombreCongre, mesLabel) {
    const listaSemanas = Array.isArray(semanasAV) ? semanasAV : [];
    if (listaSemanas.length === 0) {
        return `
            <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-center text-xs text-emerald-900 font-semibold">
                El mes <b>${mesLabel}</b> está seleccionado para el tablero, pero aún no tiene semanas cargadas en la planilla AV.
            </div>
        `;
    }

    const puestos = (Array.isArray(window.puestosConfigAV) && window.puestosConfigAV.length > 0)
        ? window.puestosConfigAV
        : [
            { key: 'puerta', label: 'PUERTA' },
            { key: 'aud1', label: 'AUD 1' },
            { key: 'aud2', label: 'AUD 2' },
            { key: 'mic1', label: 'MIC 1' },
            { key: 'mic2', label: 'MIC 2' },
            { key: 'audio', label: 'AUDIO' },
            { key: 'video', label: 'VIDEO' }
        ];

    let tablaHtml = `
        <div class="text-center mb-3 border-b border-slate-300 pb-2">
            <p class="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Congregación ${nombreCongre || ''}</p>
            <h5 class="text-sm sm:text-base font-black text-slate-900 uppercase tracking-wide">
                ACOMODADORES Y AUDIO / VIDEO — ${mesLabel}
            </h5>
        </div>
        <div class="overflow-x-auto">
            <table class="w-full text-xs border-collapse border-2 border-slate-900 bg-white">
                <thead>
                    <tr class="bg-slate-900 text-white uppercase text-[11px] font-extrabold">
                        <th class="border border-slate-600 px-2 py-2 text-center">Semana</th>
                        <th class="border border-slate-600 px-2 py-2 text-center">Reunión</th>
    `;

    puestos.forEach((p) => {
        tablaHtml += `<th class="border border-slate-600 px-2 py-2 text-center">${p.label}</th>`;
    });

    tablaHtml += `</tr></thead><tbody>`;

    listaSemanas.forEach((sem, sIdx) => {
        const filasDia = [
            { etiqueta: 'Entre Semana', badge: 'bg-sky-100 text-sky-900 border-sky-300', campo: 'puestosES' },
            { etiqueta: 'Fin de Semana', badge: 'bg-amber-100 text-amber-900 border-amber-300', campo: 'puestosFS' }
        ];

        filasDia.forEach((dia, dIdx) => {
            const asignados = sem[dia.campo] || {};
            const bgFila = (sIdx % 2 === 0) ? 'bg-white' : 'bg-slate-50';
            tablaHtml += `<tr class="${bgFila}">`;

            if (dIdx === 0) {
                tablaHtml += `
                    <td rowspan="2" class="border border-slate-400 px-2 py-2 font-black text-slate-900 text-center align-middle bg-slate-100 uppercase">
                        ${sem.fecha || ''}
                    </td>
                `;
            }

            tablaHtml += `
                <td class="border border-slate-400 px-1.5 py-1.5 text-center align-middle">
                    <span class="inline-block px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${dia.badge}">
                        ${dia.etiqueta}
                    </span>
                </td>
            `;

            puestos.forEach((p) => {
                const nom = (asignados[p.key] || '').trim();
                tablaHtml += `
                    <td class="border border-slate-400 px-2 py-1.5 text-center align-middle font-bold uppercase ${nom ? 'text-slate-900' : 'text-slate-300'}">
                        ${nom || '—'}
                    </td>
                `;
            });

            tablaHtml += `</tr>`;
        });
    });

    tablaHtml += `</tbody></table></div>`;
    return tablaHtml;
}

window.renderizarMesesAVEnTableroAnuncios = async function(contenedor, congId = window.congregacionIdActual) {
    if (!contenedor || !congId) return;

    const mesesElegidos = await window.cargarMesesPublicadosTableroAV(congId);
    if (!mesesElegidos || mesesElegidos.length === 0) {
        contenedor.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div class="flex items-center gap-2">
                    <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                        Acomodadores / AV · Programa
                    </span>
                    <h4 class="text-base font-black text-slate-900">Planilla de Acomodadores y Audio / Video</h4>
                </div>
                <span class="text-[11px] text-slate-400 font-semibold">Sin meses seleccionados</span>
            </div>
            <p class="text-xs text-slate-500">
                No hay meses de Acomodadores / AV habilitados para el tablero en este momento.
            </p>
        `;
        return;
    }

    const { data: planillasAV, error } = await db
        .from('planillas_av')
        .select('mes_ano, datos')
        .eq('congregacion_id', congId)
        .in('mes_ano', mesesElegidos);

    if (error) {
        console.error("Error cargando planillas AV para tablero:", error);
        contenedor.innerHTML = `
            <p class="text-xs text-rose-700 font-semibold">
                Error al cargar la planilla de Acomodadores / AV: ${error.message}
            </p>
        `;
        return;
    }

    const mapaPlanillas = new Map(
        (planillasAV || []).map((p) => {
            const clave = String(p.mes_ano || '').trim().toUpperCase();
            const parsed = typeof p.datos === 'string' ? JSON.parse(p.datos || '[]') : (p.datos || []);
            return [clave, parsed];
        })
    );

    const nombreCongre = window.congregacionActual?.nombre || '';

    const bloquesHtml = mesesElegidos.map((mesLabel) => {
        const semanas = mapaPlanillas.get(mesLabel);
        if (!semanas) {
            return `
                <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-center text-xs text-emerald-900 font-semibold">
                    El mes <b>${mesLabel}</b> está seleccionado para el tablero, pero aún no tiene una planilla AV guardada en el historial.
                </div>
            `;
        }

        const tablaHtml = construirHtmlTablaAVDesdeSemanas(semanas, nombreCongre, mesLabel);
        return `
            <div class="space-y-2">
                <div class="flex items-center justify-between border-b border-emerald-200 pb-1.5">
                    <span class="text-xs font-black uppercase tracking-wider text-emerald-950">
                        ${mesLabel}
                    </span>
                    <span class="text-[11px] text-slate-500 font-semibold">
                        Actualizada en tiempo real
                    </span>
                </div>
                <div class="rounded-xl border border-slate-200 bg-white p-2">
                    ${tablaHtml}
                </div>
            </div>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div class="flex items-center gap-2">
                <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                    Acomodadores / AV · Programa
                </span>
                <h4 class="text-base font-black text-slate-900">
                    Planillas Acomodadores / AV Publicadas (${mesesElegidos.join(' · ')})
                </h4>
            </div>
            <span class="text-[11px] text-slate-500 font-semibold">
                Meses habilitados: ${mesesElegidos.join(', ')}
            </span>
        </div>
        <div class="space-y-6">
            ${bloquesHtml}
        </div>
    `;
};

function asegurarSelectorTableroAVEnVista() {
    const secAV = document.getElementById('sec-av_planilla');
    if (!secAV) return null;

    let wrap = document.getElementById('selectorTableroAVWrap');
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'selectorTableroAVWrap';
        wrap.className = 'relative inline-block';
        wrap.innerHTML = `
            <button type="button" id="btnToggleSelectorTableroAV"
                class="inline-flex items-center gap-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border border-emerald-300 font-extrabold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer shadow-xs">
                <i class="fa-solid fa-bullhorn text-emerald-700"></i>
                <span id="lblSelectorTableroAV">Tablero AV: Ninguno</span>
                <i class="fa-solid fa-chevron-down text-[10px]"></i>
            </button>
            <div id="panelOpcionesTableroAV"
                class="hidden absolute left-0 mt-1.5 w-72 max-w-[85vw] bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-40 space-y-2">
                <div class="text-[11px] font-black uppercase tracking-wider text-slate-500 px-1">
                    Meses AV en Tablero de Anuncios
                </div>
                <div id="listaCheckboxesTableroAV" class="max-h-56 overflow-y-auto space-y-1 text-xs"></div>
            </div>
        `;

        const objetivo = secAV.querySelector('button[onclick*="guardarPlanillaAVEnSupabase"]')?.parentElement
            || secAV.firstElementChild;
        if (objetivo) {
            objetivo.appendChild(wrap);
        } else {
            secAV.prepend(wrap);
        }

        const btn = wrap.querySelector('#btnToggleSelectorTableroAV');
        const panel = wrap.querySelector('#panelOpcionesTableroAV');
        btn?.addEventListener('click', (e) => {
            e.stopPropagation();
            panel?.classList.toggle('hidden');
        });

        document.addEventListener('click', (e) => {
            if (!wrap.contains(e.target)) {
                panel?.classList.add('hidden');
            }
        });
    }

    const puedeEditarAV = ['super_admin', 'admin_congregacion', 'editor_av'].includes(window.rolUsuarioActual);
    wrap.classList.toggle('hidden', !puedeEditarAV);
    return wrap;
}

window.refrescarSelectorMesesTableroAV = async function() {
    const wrap = asegurarSelectorTableroAVEnVista();
    if (!wrap || wrap.classList.contains('hidden')) return;

    const lbl = wrap.querySelector('#lblSelectorTableroAV');
    const listaBox = wrap.querySelector('#listaCheckboxesTableroAV');
    const seleccionados = new Set(window.mesesPublicadosTableroAV || []);

    if (lbl) {
        lbl.textContent = seleccionados.size > 0
            ? `Tablero AV: ${Array.from(seleccionados).join(' · ')}`
            : 'Tablero AV: Ninguno';
    }

    if (!listaBox) return;
    const disponibles = await window.obtenerMesesDisponiblesHistorialAV(window.congregacionIdActual);

    if (!disponibles || disponibles.length === 0) {
        listaBox.innerHTML = `<div class="px-2 py-3 text-slate-400 text-center">No hay meses guardados en el historial AV.</div>`;
        return;
    }

    listaBox.innerHTML = disponibles.map((mes) => {
        const checked = seleccionados.has(mes) ? 'checked' : '';
        return `
            <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-emerald-50 cursor-pointer select-none">
                <input type="checkbox" value="${mes}" ${checked} class="chk-mes-tablero-av rounded border-slate-300 text-emerald-600 focus:ring-emerald-500">
                <span class="font-bold text-slate-800">${mes}</span>
            </label>
        `;
    }).join('');

    listaBox.querySelectorAll('.chk-mes-tablero-av').forEach((chk) => {
        chk.addEventListener('change', async () => {
            const elegidos = Array.from(listaBox.querySelectorAll('.chk-mes-tablero-av:checked')).map((el) => el.value);
            await window.guardarMesesPublicadosTableroAV(elegidos, window.congregacionIdActual);
        });
    });
};

// Verificar sesión o activar Vista Pública al cargar la página
window.addEventListener('DOMContentLoaded', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const congreSlugParam = urlParams.get('c');
    const mesParam = urlParams.get('m');
    const vistaParam = (urlParams.get('v') || urlParams.get('vista') || '').toLowerCase();

    // MODO VISTA PÚBLICA (FOTO HTML DEL MES COMPLETO + ACTUALIZACIÓN EN TIEMPO REAL)
    if (congreSlugParam) {
        document.body.classList.add('modo-publico');
        mostrarPantallaLogin(false);
        if (vistaParam === 'av') {
            await cargarPlanillaAVVistaPublica(congreSlugParam, mesParam);
        } else {
            await cargarPlanillaVistaPublica(congreSlugParam, mesParam);
        }
        return;
    }

    // MODO ADMINISTRACIÓN (REQUIERE AUTENTICACIÓN CON GOOGLE)
    const { data: { session } } = await db.auth.getSession();
    if (session) {
        await cargarPerfilUsuario(session.user);
    } else {
        mostrarVistaLoginGoogle();
        mostrarPantallaLogin(true);
    }

    // Escuchar cambios de sesión OAuth al volver de Google
    db.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session && !window.usuarioActual) {
            await cargarPerfilUsuario(session.user);
        }
    });
});

function asegurarContenedorPrintAreaPublico() {
    let contenedor = document.querySelector('.print-area');
    if (contenedor) return contenedor;

    const secPlanilla = document.getElementById('sec-planilla')
        || document.querySelector('.tab-content:not(#sec-hub)')
        || document.body;

    if (secPlanilla && secPlanilla.classList) {
        secPlanilla.classList.remove('hidden');
    }

    contenedor = document.createElement('div');
    contenedor.className = 'print-area';
    (secPlanilla || document.body).prepend(contenedor);
    return contenedor;
}

/**
 * Renderiza el snapshot HTML público de VyMC con formato de tablero y suscribe cambios en tiempo real
 */
async function renderizarSnapshotPublicoDesdeBD(congreId, mesBuscado) {
    const { data: planillaData, error: planillaError } = await db
        .from('planillas')
        .select('html_publico, mes_ano')
        .eq('congregacion_id', congreId)
        .eq('mes_ano', mesBuscado)
        .maybeSingle();

    const contenedor = asegurarContenedorPrintAreaPublico();
    if (!contenedor) return;

    if (planillaError) {
        console.error("Error cargando planilla pública:", planillaError);
        contenedor.innerHTML = `
            <p class="text-xs text-rose-700 font-semibold">
                Error al cargar la planilla de VyMC: ${planillaError.message}
            </p>
        `;
        return;
    }

    const nombreCongre = window.congregacionActual?.nombre || '';
    const snap = planillaData?.html_publico || '';

    const cuerpoMesHtml = snap
        ? `
            <div class="space-y-2">
                <div class="flex items-center justify-between border-b border-amber-200 pb-1.5">
                    <span class="text-xs font-black uppercase tracking-wider text-amber-950">
                        ${mesBuscado}
                    </span>
                    <span class="text-[11px] text-slate-500 font-semibold">
                        Actualizada en tiempo real
                    </span>
                </div>
                <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white p-2">
                    ${snap}
                </div>
            </div>
        `
        : `
            <div class="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-center text-xs text-amber-900 font-semibold">
                No hay una planilla guardada aún para el mes de <b>${mesBuscado}</b>.
            </div>
        `;

    contenedor.innerHTML = `
        <div class="rounded-2xl border border-amber-200 bg-white p-4 sm:p-5 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div class="flex items-center gap-2">
                    <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        VyMC · Programa
                    </span>
                    <h4 class="text-base font-black text-slate-900">
                        Planillas VyMC Publicadas (${mesBuscado})${nombreCongre ? ` — ${nombreCongre}` : ''}
                    </h4>
                </div>
                <span class="text-[11px] text-slate-500 font-semibold">
                    Vista de solo lectura · Actualizada en tiempo real
                </span>
            </div>
            <div class="space-y-6">
                ${cuerpoMesHtml}
            </div>
        </div>
    `;
}

async function cargarPlanillaVistaPublica(slug, mes) {
    const mesBuscado = normalizarMesParametro(mes);

    const { data: congregaciones, error: congreError } = await db
        .from('congregaciones')
        .select('id, nombre');

    if (congreError || !congregaciones || congregaciones.length === 0) {
        console.error("Error obteniendo congregaciones para la vista pública");
        return;
    }

    const congreEncontrada = buscarCongregacionPorSlugOId(congregaciones, slug);
    if (!congreEncontrada) {
        console.error("Congregación no encontrada para la vista pública:", slug);
        return;
    }

    window.congregacionIdActual = congreEncontrada.id;
    window.congregacionActual = congreEncontrada;

    // 1. Carga inicial de la foto HTML
    await renderizarSnapshotPublicoDesdeBD(congreEncontrada.id, mesBuscado);

    // 2. Suscripción en tiempo real para actualizar la foto si cambia la planilla
    reemplazarCanalRealtimePublico(
        `publico-${congreEncontrada.id}-${mesBuscado}`,
        {
            event: '*',
            schema: 'public',
            table: 'planillas',
            filter: `congregacion_id=eq.${congreEncontrada.id}`
        },
        (payload) => {
            const registro = payload.new || payload.old;
            const mesRegistro = normalizarMesParametro(registro?.mes_ano);
            if (registro && mesRegistro === mesBuscado) {
                renderizarSnapshotPublicoDesdeBD(congreEncontrada.id, mesBuscado);
            }
        }
    );
}

window.renderizarSnapshotPublicoDesdeBD = renderizarSnapshotPublicoDesdeBD;
window.cargarPlanillaVistaPublica = cargarPlanillaVistaPublica;

/**
 * Renderiza la vista pública ("modo foto" de solo lectura) de la Planilla Mensual AV
 */
async function renderizarSnapshotPublicoAVDesdeBD(congreId, nombreCongre, mesBuscado) {
    const { data: avData, error: avError } = await db
        .from('planillas_av')
        .select('datos, mes_ano, updated_at')
        .eq('congregacion_id', congreId)
        .eq('mes_ano', mesBuscado)
        .maybeSingle();

    const contenedor = asegurarContenedorPrintAreaPublico();
    if (!contenedor) return;

    if (avError || !avData || !avData.datos) {
        contenedor.innerHTML = `
            <div class="text-center py-12 text-slate-500 font-bold">
                <p class="text-base">No hay una Planilla de Acomodadores y Audio/Video publicada aún para ${mesBuscado}.</p>
            </div>
        `;
        return;
    }

    const semanasAV = typeof avData.datos === 'string' ? JSON.parse(avData.datos) : (avData.datos || []);
    const puestos = (Array.isArray(window.puestosConfigAV) && window.puestosConfigAV.length > 0)
        ? window.puestosConfigAV
        : [
            { key: 'puerta', label: 'PUERTA' },
            { key: 'aud1', label: 'AUD 1' },
            { key: 'aud2', label: 'AUD 2' },
            { key: 'mic1', label: 'MIC 1' },
            { key: 'mic2', label: 'MIC 2' },
            { key: 'audio', label: 'AUDIO' },
            { key: 'video', label: 'VIDEO' }
        ];

    let html = `
        <div class="text-center mb-4 border-b-2 border-slate-900 pb-2">
            <p class="text-xs font-bold text-emerald-700 uppercase tracking-wider">Congregación ${nombreCongre}</p>
            <h2 class="text-lg sm:text-xl font-black text-slate-900 uppercase tracking-wide">
                ACOMODADORES Y AUDIO / VIDEO — ${mesBuscado}
            </h2>
        </div>
        <div class="overflow-x-auto">
            <table class="w-full text-xs border-collapse border-2 border-slate-900 bg-white">
                <thead>
                    <tr class="bg-slate-900 text-white uppercase text-[11px] font-extrabold">
                        <th class="border border-slate-600 px-2 py-2 text-center">Semana</th>
                        <th class="border border-slate-600 px-2 py-2 text-center">Reunión</th>
    `;

    puestos.forEach(p => {
        html += `<th class="border border-slate-600 px-2 py-2 text-center">${p.label}</th>`;
    });

    html += `</tr></thead><tbody>`;

    semanasAV.forEach((sem, sIdx) => {
        const filasDia = [
            { etiqueta: 'Entre Semana', badge: 'bg-sky-100 text-sky-900 border-sky-300', campo: 'puestosES' },
            { etiqueta: 'Fin de Semana', badge: 'bg-amber-100 text-amber-900 border-amber-300', campo: 'puestosFS' }
        ];

        filasDia.forEach((dia, dIdx) => {
            const asignados = sem[dia.campo] || {};
            const bgFila = (sIdx % 2 === 0) ? 'bg-white' : 'bg-slate-50';
            html += `<tr class="${bgFila}">`;

            if (dIdx === 0) {
                html += `
                    <td rowspan="2" class="border border-slate-400 px-2 py-2 font-black text-slate-900 text-center align-middle bg-slate-100 uppercase">
                        ${sem.fecha || ''}
                    </td>
                `;
            }

            html += `
                <td class="border border-slate-400 px-1.5 py-1.5 text-center align-middle">
                    <span class="inline-block px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${dia.badge}">
                        ${dia.etiqueta}
                    </span>
                </td>
            `;

            puestos.forEach(p => {
                const nom = (asignados[p.key] || '').trim();
                html += `
                    <td class="border border-slate-400 px-2 py-1.5 text-center align-middle font-bold uppercase ${nom ? 'text-slate-900' : 'text-slate-300'}">
                        ${nom || '—'}
                    </td>
                `;
            });

            html += `</tr>`;
        });
    });

    html += `
                </tbody>
            </table>
        </div>
        <p class="text-[11px] text-slate-400 text-right mt-2">
            Vista de solo lectura · Actualizada automáticamente en tiempo real
        </p>
    `;

    contenedor.innerHTML = html;
}

async function cargarPlanillaAVVistaPublica(slug, mes) {
    const mesBuscado = normalizarMesParametro(mes);

    const { data: congregaciones, error: congreError } = await db
        .from('congregaciones')
        .select('id, nombre');

    if (congreError || !congregaciones || congregaciones.length === 0) return;

    const congreEncontrada = buscarCongregacionPorSlugOId(congregaciones, slug);
    if (!congreEncontrada) return;

    window.congregacionIdActual = congreEncontrada.id;
    window.congregacionActual = congreEncontrada;

    // 1. Carga inicial
    await renderizarSnapshotPublicoAVDesdeBD(congreEncontrada.id, congreEncontrada.nombre, mesBuscado);

    // 2. Suscripción Realtime en Supabase
    reemplazarCanalRealtimePublico(
        `publico-av-${congreEncontrada.id}-${mesBuscado}`,
        {
            event: '*',
            schema: 'public',
            table: 'planillas_av',
            filter: `congregacion_id=eq.${congreEncontrada.id}`
        },
        (payload) => {
            const registro = payload.new || payload.old;
            const mesRegistro = normalizarMesParametro(registro?.mes_ano);
            if (registro && mesRegistro === mesBuscado) {
                renderizarSnapshotPublicoAVDesdeBD(congreEncontrada.id, congreEncontrada.nombre, mesBuscado);
            }
        }
    );

    // 3. Refresco automático al volver a abrir la pestaña en el celular
    if (!listenerVisibilidadAVRegistrado) {
        listenerVisibilidadAVRegistrado = true;
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && window.congregacionIdActual) {
                renderizarSnapshotPublicoAVDesdeBD(congreEncontrada.id, congreEncontrada.nombre, mesBuscado);
            }
        });
    }
}

window.renderizarSnapshotPublicoAVDesdeBD = renderizarSnapshotPublicoAVDesdeBD;
window.cargarPlanillaAVVistaPublica = cargarPlanillaAVVistaPublica;

function mostrarVistaLoginGoogle() {
    const vGoogle = document.getElementById('loginVistaGoogle');
    const vPendiente = document.getElementById('loginVistaPendiente');
    if (vGoogle) vGoogle.classList.remove('hidden');
    if (vPendiente) vPendiente.classList.add('hidden');
}

async function mostrarVistaSolicitudPendiente(perfil, motivoBloqueoRol = false) {
    const vGoogle = document.getElementById('loginVistaGoogle');
    const vPendiente = document.getElementById('loginVistaPendiente');
    if (vGoogle) vGoogle.classList.add('hidden');
    if (vPendiente) vPendiente.classList.remove('hidden');

    const saludo = document.getElementById('txtPendienteSaludo');
    const detalle = document.getElementById('txtPendienteDetalle');
    const bloqueSelect = document.getElementById('bloqueSeleccionCongreInicial');

    const nombre = perfil?.full_name || window.usuarioActual?.user_metadata?.full_name || window.usuarioActual?.email || 'Hermano/a';

    if (motivoBloqueoRol) {
        const rolNombre = formatearNombreRol(perfil?.role || perfil?.rol || 'publicador');
        if (saludo) saludo.textContent = `Hola, ${nombre}. Acceso restringido en este módulo.`;
        if (detalle) detalle.textContent = `Tu cuenta tiene asignado el rol "${rolNombre}", que corresponde únicamente al sistema de Territorios y no tiene permiso para ingresar al Gestor VyMC y AV.`;
        if (bloqueSelect) bloqueSelect.classList.add('hidden');
        return;
    }

    if (saludo) saludo.textContent = `¡Hola, ${nombre}! Tu cuenta está pendiente de aprobación.`;

    if (perfil?.status === 'blocked') {
        if (detalle) detalle.textContent = 'Tu acceso se encuentra bloqueado. Comunicate con el administrador de tu congregación.';
        if (bloqueSelect) bloqueSelect.classList.add('hidden');
        return;
    }

    if (perfil?.congregacion_id) {
        if (detalle) detalle.textContent = 'Ya enviaste tu solicitud para tu congregación. Cuando un administrador la apruebe, podrás ingresar.';
        if (bloqueSelect) bloqueSelect.classList.add('hidden');
        return;
    }

    if (bloqueSelect) bloqueSelect.classList.remove('hidden');
    const select = document.getElementById('selectCongregacionSolicitud');
    if (select) {
        const { data: congregaciones } = await db
            .from('congregaciones')
            .select('id, nombre, ciudad')
            .order('nombre', { ascending: true });

        if (congregaciones && congregaciones.length > 0) {
            select.innerHTML = `<option value="">-- Seleccioná tu congregación --</option>` +
                congregaciones.map(c => `<option value="${c.id}">${c.nombre}${c.ciudad ? ' (' + c.ciudad + ')' : ''}</option>`).join('');
        } else {
            select.innerHTML = `<option value="">No hay congregaciones disponibles aún</option>`;
        }
    }
}

window.enviarSolicitudCongregacion = async function() {
    const select = document.getElementById('selectCongregacionSolicitud');
    const btn = document.getElementById('btnEnviarSolicitudCongre');
    const congreId = select ? select.value : '';

    if (!congreId) {
        alert("Por favor seleccioná tu congregación.");
        return;
    }

    if (btn) btn.disabled = true;

    const { error } = await db
        .from('perfiles')
        .update({ congregacion_id: congreId })
        .eq('id', window.usuarioActual.id);

    if (btn) btn.disabled = false;

    if (error) {
        alert("Error al enviar la solicitud: " + error.message);
        return;
    }

    await cargarPerfilUsuario(window.usuarioActual);
};

async function cargarPerfilUsuario(user) {
    window.usuarioActual = user;

    let { data, error } = await db
        .from('perfiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

    if (!data && !error) {
        const esSuper = user.email === 'claudiollenolio@gmail.com';
        const nuevoPerfil = {
            id: user.id,
            email: user.email,
            full_name: user.user_metadata?.full_name || user.email.split('@')[0],
            role: esSuper ? 'super_admin' : 'publicador',
            status: esSuper ? 'approved' : 'pending',
            congregacion_id: null
        };
        const resInsert = await db.from('perfiles').upsert(nuevoPerfil).select().single();
        data = resInsert.data;
        error = resInsert.error;
    }

    if (error || !data) {
        console.error("Error cargando perfil:", error);
        mostrarVistaLoginGoogle();
        mostrarPantallaLogin(true);
        return;
    }

    window.perfilActual = data;
    window.perfilUsuarioActual = data;
    const rolEfectivo = data.role || data.rol || 'publicador';
    const estadoEfectivo = data.status || 'approved';

    if (rolEfectivo !== 'super_admin' && estadoEfectivo !== 'approved') {
        mostrarPantallaLogin(true);
        await mostrarVistaSolicitudPendiente(data, false);
        return;
    }

    window.congregacionIdActual = data.congregacion_id || null;
    window.rolUsuarioActual = rolEfectivo;

    const subtituloHeader = document.getElementById('subtituloUsuarioHeader');
    if (subtituloHeader) {
        subtituloHeader.textContent = `${data.full_name || user.email} · ${formatearNombreRol(rolEfectivo)}`;
    }

    mostrarPantallaLogin(false);

    if (rolEfectivo === 'super_admin') {
        await renderizarSelectorSuperAdmin();
    } else {
        await obtenerSlugCongregacion(window.congregacionIdActual);
    }

    aplicarRestriccionesPorRol(window.rolUsuarioActual);

    if (typeof window.onSesionListaParaHub === 'function') {
        await window.onSesionListaParaHub();
    } else if (typeof window.irAlHub === 'function') {
        window.irAlHub();
    }

    if (typeof cargarHermanosDesdeSupabase === 'function') await cargarHermanosDesdeSupabase();
    if (typeof cargarPlanillaDesdeSupabase === 'function') await cargarPlanillaDesdeSupabase();
    if (typeof window.cargarMesesPublicadosTableroVyMC === 'function') await window.cargarMesesPublicadosTableroVyMC();
    if (typeof window.cargarMesesPublicadosTableroAV === 'function') await window.cargarMesesPublicadosTableroAV();
    if (typeof window.cargarElegiblesAVDesdeSupabase === 'function') await window.cargarElegiblesAVDesdeSupabase();
    if (typeof window.cargarPlanillaAVDesdeSupabase === 'function') await window.cargarPlanillaAVDesdeSupabase();
}

function formatearNombreRol(rol) {
    const nombres = {
        super_admin: 'Super Admin',
        admin_congregacion: 'Admin Congregación',
        editor_vymc: 'Editor VyMC',
        mensajero_vymc: 'Mensajero VyMC',
        editor_av: 'Editor Acomodadores/AV',
        mensajero_acomodador: 'Mensajero Acomodador',
        editor_territorios: 'Editor Territorios',
        mensajero_territorios: 'Mensajero Territorios',
        conductor: 'Conductor',
        publicador: 'Publicador'
    };
    return nombres[rol] || rol;
}

/**
 * Controla la visibilidad y edición de elementos de la interfaz según los 10 roles
 */
function aplicarRestriccionesPorRol(rol) {
    const puedeEditarVyMC = ['super_admin', 'admin_congregacion', 'editor_vymc'].includes(rol);
    const puedeEditarAV = ['super_admin', 'admin_congregacion', 'editor_av'].includes(rol);
    const puedeGestionarUsuarios = ['super_admin', 'admin_congregacion', 'editor_vymc', 'editor_av'].includes(rol);

    const tabUsuarios = document.getElementById('tab-usuarios');
    if (tabUsuarios) {
        if (puedeGestionarUsuarios) tabUsuarios.classList.remove('hidden');
        else tabUsuarios.classList.add('hidden');
    }

    const bloqueNuevaCongre = document.getElementById('bloqueNuevaCongregacion');
    if (bloqueNuevaCongre) {
        if (rol === 'super_admin') bloqueNuevaCongre.classList.remove('hidden');
        else bloqueNuevaCongre.classList.add('hidden');
    }

    let estiloRestriccion = document.getElementById('estilo-restriccion-mensajero');
    if (!puedeEditarVyMC || !puedeEditarAV) {
        if (!estiloRestriccion) {
            estiloRestriccion = document.createElement('style');
            estiloRestriccion.id = 'estilo-restriccion-mensajero';
            document.head.appendChild(estiloRestriccion);
        }
        let css = '';
        if (!puedeEditarVyMC) {
            css += `
                #sec-planilla .select-asig,
                #sec-planilla [contenteditable="true"],
                #sec-planilla .input-inline,
                #sec-hermanos input,
                #sec-hermanos select {
                    pointer-events: none !important;
                }
                #sec-planilla .select-asig,
                #sec-hermanos select {
                    background: transparent !important;
                    border: none !important;
                    appearance: none !important;
                    -webkit-appearance: none !important;
                }
            `;
        }
        if (!puedeEditarAV) {
            css += `
                #sec-av_planilla select,
                #sec-av_planilla #inputTelGrupoAV,
                #sec-av_planilla [contenteditable="true"],
                #sec-av_matriz input,
                #sec-av_matriz select {
                    pointer-events: none !important;
                }
                #sec-av_planilla select {
                    background: transparent !important;
                    border: none !important;
                    appearance: none !important;
                    -webkit-appearance: none !important;
                }
            `;
        }
        estiloRestriccion.innerHTML = css;
    } else if (estiloRestriccion) {
        estiloRestriccion.remove();
    }

    const botonesEdicionVyMC = [
        document.querySelector("button[onclick='guardarMesManual()']"),
        document.querySelector("button[onclick='resetearPlanillaMes()']"),
        document.querySelector("button[onclick='agregarNuevaSemana()']"),
        document.querySelector("button[onclick='abrirModalImportador()']"),
        document.querySelector("button[onclick='eliminarSemanaActiva()']"),
        document.querySelector("button[onclick='agregarNuevoHermano()']")
    ];

    botonesEdicionVyMC.forEach(btn => {
        if (btn) btn.style.display = puedeEditarVyMC ? '' : 'none';
    });

    const btnGuardarAV = document.querySelector("button[onclick*='guardarPlanillaAVEnSupabase']");
    if (btnGuardarAV) btnGuardarAV.style.display = puedeEditarAV ? '' : 'none';

    const inputMes = document.getElementById('inputNombreMes');
    if (inputMes) inputMes.disabled = !puedeEditarVyMC;

    const radiosTipoSemana = document.querySelectorAll("input[name='tipoSemana']");
    radiosTipoSemana.forEach(r => r.disabled = !puedeEditarVyMC);

    const selectSalas = document.getElementById('selectNumSalas');
    if (selectSalas) selectSalas.disabled = !puedeEditarVyMC;
}

/**
 * Obtiene el slug y nombre de la congregación
 */
async function obtenerSlugCongregacion(id) {
    if (!id) return;
    const { data } = await db
        .from('congregaciones')
        .select('id, nombre')
        .eq('id', id)
        .single();

    if (data && data.nombre) {
        window.congregacionActual = data;
        window.slugCongregacionActual = data.nombre.toLowerCase().replace(/\s+/g, '');
    } else {
        window.congregacionActual = { id, nombre: id };
        window.slugCongregacionActual = id;
    }
}

/**
 * Renderiza el selector para Super Admin
 */
async function renderizarSelectorSuperAdmin() {
    const contenedor = document.getElementById('selector-congregacion-container');
    if (!contenedor) return;

    const { data: congregaciones, error } = await db
        .from('congregaciones')
        .select('id, nombre')
        .order('nombre', { ascending: true });

    if (error || !congregaciones || congregaciones.length === 0) {
        contenedor.innerHTML = `<span class="text-xs text-amber-300 font-bold">Sin congregaciones aún</span>`;
        return;
    }

    if (!window.congregacionIdActual && congregaciones.length > 0) {
        window.congregacionIdActual = congregaciones[0].id;
    }

    const congreActualObj = congregaciones.find(c => String(c.id) === String(window.congregacionIdActual)) || congregaciones[0];
    window.congregacionIdActual = congreActualObj.id;
    window.congregacionActual = congreActualObj;
    window.slugCongregacionActual = (congreActualObj.nombre || '').toLowerCase().replace(/\s+/g, '');

    let opciones = congregaciones.map(c =>
        `<option value="${c.id}" data-nombre="${c.nombre}" ${c.id === window.congregacionIdActual ? 'selected' : ''}>${c.nombre}</option>`
    ).join('');

    contenedor.innerHTML = `
        <div class="flex items-center gap-2 bg-slate-800 px-3 py-1.5 rounded-xl text-xs border border-slate-700 shadow-inner">
            <span class="font-extrabold text-amber-400 flex items-center gap-1">
                <i class="fa-solid fa-building-columns"></i> Congre:
            </span>
            <select id="selectCongreSuperAdmin" onchange="cambiarCongregacionSuperAdmin(this.value)" class="bg-slate-900 text-white font-bold rounded-lg px-2 py-1 outline-none border border-slate-600 cursor-pointer hover:border-amber-500 transition">
                ${opciones}
            </select>
        </div>
    `;
}

window.cambiarCongregacionSuperAdmin = async function(nuevaCongreId) {
    window.congregacionIdActual = nuevaCongreId;

    const select = document.getElementById('selectCongreSuperAdmin');
    if (select && select.selectedOptions[0]) {
        const nombreOpt = select.selectedOptions[0].getAttribute('data-nombre') || nuevaCongreId;
        window.congregacionActual = { id: nuevaCongreId, nombre: nombreOpt };
        window.slugCongregacionActual = nombreOpt.toLowerCase().replace(/\s+/g, '');
    }

    if (typeof window.onSesionListaParaHub === 'function') {
        await window.onSesionListaParaHub();
    }

    if (typeof cargarHermanosDesdeSupabase === 'function') await cargarHermanosDesdeSupabase();
    if (typeof cargarPlanillaDesdeSupabase === 'function') await cargarPlanillaDesdeSupabase();
    if (typeof window.cargarMesesPublicadosTableroVyMC === 'function') await window.cargarMesesPublicadosTableroVyMC();
    if (typeof window.cargarMesesPublicadosTableroAV === 'function') await window.cargarMesesPublicadosTableroAV();
    if (typeof window.cargarElegiblesAVDesdeSupabase === 'function') await window.cargarElegiblesAVDesdeSupabase();
    if (typeof window.cargarPlanillaAVDesdeSupabase === 'function') await window.cargarPlanillaAVDesdeSupabase();
    if (typeof window.cargarGestionUsuarios === 'function' && !document.getElementById('sec-usuarios')?.classList.contains('hidden')) {
        await window.cargarGestionUsuarios();
    }
};

window.iniciarSesionConGoogle = async function() {
    const btn = document.getElementById('btnLoginGoogle');
    if (btn) btn.disabled = true;

    const { error } = await db.auth.signInWithOAuth({
        provider: 'google',
        options: {
            redirectTo: window.location.origin + window.location.pathname
        }
    });

    if (error) {
        alert("Error al iniciar sesión con Google: " + error.message);
        if (btn) btn.disabled = false;
    }
};

window.cerrarSesion = async function() {
    await db.auth.signOut();
    window.usuarioActual = null;
    window.perfilActual = null;
    window.perfilUsuarioActual = null;
    window.congregacionIdActual = null;
    window.congregacionActual = null;
    window.slugCongregacionActual = "";
    window.rolUsuarioActual = null;
    window.listaHermanos = [];
    window.programaMes = [];
    window.mesesPublicadosTableroVyMC = [];
    window.mesesPublicadosTableroAV = [];

    const contenedor = document.getElementById('selector-congregacion-container');
    if (contenedor) contenedor.innerHTML = '';

    aplicarRestriccionesPorRol('super_admin');
    mostrarVistaLoginGoogle();
    mostrarPantallaLogin(true);
};

function mostrarPantallaLogin(mostrar) {
    const modalLogin = document.getElementById('modalLogin');
    if (modalLogin) {
        if (mostrar) {
            modalLogin.classList.remove('hidden');
        } else {
            modalLogin.classList.add('hidden');
        }
    }
}

/* ============================================================================
   GESTIÓN JERÁRQUICA DE USUARIOS Y CONGREGACIONES (CON DELEGACIÓN POR SECCIÓN)
   ============================================================================ */

window.crearCongregacionSuperAdmin = async function() {
    if (window.rolUsuarioActual !== 'super_admin') return;

    const inputNombre = document.getElementById('inputNuevaCongreNombre');
    const inputCiudad = document.getElementById('inputNuevaCongreCiudad');
    const nombre = inputNombre ? inputNombre.value.trim() : '';
    const ciudad = inputCiudad ? inputCiudad.value.trim() : 'Mar del Plata';

    if (!nombre) {
        alert("Ingresá el nombre de la congregación.");
        return;
    }

    const slug = nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, '-');

    const { data, error } = await db
        .from('congregaciones')
        .insert([{ nombre, ciudad, slug, activa: true }])
        .select()
        .single();

    if (error) {
        alert("Error creando congregación: " + error.message);
        return;
    }

    if (inputNombre) inputNombre.value = '';
    window.congregacionIdActual = data.id;
    window.congregacionActual = data;
    await renderizarSelectorSuperAdmin();
    await window.cargarGestionUsuarios();
};

function obtenerRolesAsignablesSegunMiRol(miRol) {
    if (miRol === 'super_admin' || miRol === 'admin_congregacion') {
        return [
            { value: 'admin_congregacion', label: 'Admin Congregación' },
            { value: 'editor_vymc', label: 'Editor VyMC' },
            { value: 'mensajero_vymc', label: 'Mensajero VyMC' },
            { value: 'editor_av', label: 'Editor Acomodadores/AV' },
            { value: 'mensajero_acomodador', label: 'Mensajero Acomodador' },
            { value: 'editor_territorios', label: 'Editor Territorios' },
            { value: 'mensajero_territorios', label: 'Mensajero Territorios' },
            { value: 'conductor', label: 'Conductor' },
            { value: 'publicador', label: 'Publicador' }
        ];
    }
    if (miRol === 'editor_vymc') {
        return [
            { value: 'editor_vymc', label: 'Editor VyMC' },
            { value: 'mensajero_vymc', label: 'Mensajero VyMC' }
        ];
    }
    if (miRol === 'editor_av') {
        return [
            { value: 'editor_av', label: 'Editor Acomodadores/AV' },
            { value: 'mensajero_acomodador', label: 'Mensajero Acomodador' }
        ];
    }
    if (miRol === 'editor_territorios') {
        return [
            { value: 'editor_territorios', label: 'Editor Territorios' },
            { value: 'mensajero_territorios', label: 'Mensajero Territorios' },
            { value: 'conductor', label: 'Conductor' },
            { value: 'publicador', label: 'Publicador' }
        ];
    }
    return [];
}

window.cargarGestionUsuarios = async function() {
    const contenedor = document.getElementById('contenedorGestionUsuarios');
    if (!contenedor) return;

    const miRol = window.rolUsuarioActual;
    const rolesAsignables = obtenerRolesAsignablesSegunMiRol(miRol);
    if (rolesAsignables.length === 0) {
        contenedor.innerHTML = `<p class="p-4 text-xs text-slate-500">No tenés permisos para gestionar usuarios.</p>`;
        return;
    }

    let query = db
        .from('perfiles')
        .select('id, email, full_name, role, status, congregacion_id, created_at')
        .order('status', { ascending: false })
        .order('full_name', { ascending: true });

    if (miRol !== 'super_admin') {
        query = query.eq('congregacion_id', window.congregacionIdActual);
    }

    const [{ data: usuarios, error }, { data: congregaciones }] = await Promise.all([
        query,
        db.from('congregaciones').select('id, nombre').order('nombre', { ascending: true })
    ]);

    if (error) {
        contenedor.innerHTML = `<p class="p-4 text-xs text-rose-600 font-bold">Error cargando usuarios: ${error.message}</p>`;
        return;
    }

    const listaCongres = congregaciones || [];
    const mapaCongres = Object.fromEntries(listaCongres.map(c => [c.id, c.nombre]));

    const filas = (usuarios || []).filter(u => u.role !== 'super_admin').map(u => {
        const estadoBadge = u.status === 'approved'
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Aprobado</span>`
            : u.status === 'blocked'
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">Bloqueado</span>`
                : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Pendiente</span>`;

        const esMiMismoUsuario = window.usuarioActual && u.id === window.usuarioActual.id;
        const puedeEditarEsteUsuario = !esMiMismoUsuario && (
            miRol === 'super_admin' ||
            miRol === 'admin_congregacion' ||
            u.status === 'pending' ||
            rolesAsignables.some(r => r.value === u.role)
        );

        const opcionesRol = rolesAsignables.map(r =>
            `<option value="${r.value}" ${u.role === r.value ? 'selected' : ''}>${r.label}</option>`
        ).join('');

        const selectorRolHtml = puedeEditarEsteUsuario
            ? `<select id="rol-user-${u.id}" data-status-actual="${u.status || 'approved'}" onchange="window.guardarEstadoYRolUsuario('${u.id}', this.dataset.statusActual)" class="border border-slate-300 rounded px-2 py-1 text-xs font-semibold bg-white cursor-pointer">
                ${!rolesAsignables.some(r => r.value === u.role) ? `<option value="${u.role}" selected>${formatearNombreRol(u.role)}</option>` : ''}
                ${opcionesRol}
               </select>`
            : `<span class="text-xs font-bold text-slate-700">${formatearNombreRol(u.role)}</span>`;

        const selectorCongreHtml = miRol === 'super_admin'
            ? `<select id="congre-user-${u.id}" data-status-actual="${u.status || 'approved'}" onchange="window.guardarEstadoYRolUsuario('${u.id}', this.dataset.statusActual)" class="border border-slate-300 rounded px-2 py-1 text-xs font-semibold bg-white cursor-pointer">
                <option value="">-- Sin asignar --</option>
                ${listaCongres.map(c => `<option value="${c.id}" ${u.congregacion_id === c.id ? 'selected' : ''}>${c.nombre}</option>`).join('')}
               </select>`
            : `<span class="text-xs text-slate-600">${mapaCongres[u.congregacion_id] || 'Sin asignar'}</span>`;

        const accionesHtml = puedeEditarEsteUsuario
            ? `<div class="flex items-center justify-center gap-1.5">
                <button type="button" onclick="window.guardarEstadoYRolUsuario('${u.id}', 'approved')" class="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-2.5 py-1 rounded transition">
                    Aprobar / Guardar
                </button>
                <button type="button" onclick="window.guardarEstadoYRolUsuario('${u.id}', 'blocked')" class="bg-rose-100 hover:bg-rose-200 text-rose-800 text-[11px] font-bold px-2.5 py-1 rounded transition">
                    Bloquear
                </button>
               </div>`
            : `<span class="text-[11px] text-slate-400">${esMiMismoUsuario ? 'Tu usuario' : 'Solo lectura'}</span>`;

        return `
            <tr class="border-b border-slate-200 hover:bg-slate-50">
                <td class="p-2.5 text-left">
                    <div class="font-bold text-xs text-slate-900">${u.full_name || 'Sin nombre'}</div>
                    <div class="text-[11px] text-slate-500">${u.email || ''}</div>
                </td>
                <td class="p-2.5 text-center">${selectorCongreHtml}</td>
                <td class="p-2.5 text-center">${selectorRolHtml}</td>
                <td class="p-2.5 text-center">${estadoBadge}</td>
                <td class="p-2.5 text-center">${accionesHtml}</td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <table class="w-full text-left border-collapse">
            <thead class="bg-slate-100 text-slate-700 text-[11px] uppercase font-extrabold border-b border-slate-300">
                <tr>
                    <th class="p-2.5">Hermano / Gmail</th>
                    <th class="p-2.5 text-center">Congregación</th>
                    <th class="p-2.5 text-center">Rol Asignado</th>
                    <th class="p-2.5 text-center">Estado</th>
                    <th class="p-2.5 text-center">Acciones</th>
                </tr>
            </thead>
            <tbody>
                ${filas || `<tr><td colspan="5" class="p-6 text-center text-xs text-slate-500">No hay usuarios registrados en esta congregación.</td></tr>`}
            </tbody>
        </table>
    `;
};

window.guardarEstadoYRolUsuario = async function(userId, nuevoStatus) {
    const rolesAsignables = obtenerRolesAsignablesSegunMiRol(window.rolUsuarioActual);
    if (rolesAsignables.length === 0) {
        alert("No tenés permisos para modificar usuarios.");
        return;
    }

    const selRol = document.getElementById(`rol-user-${userId}`);
    const selCongre = document.getElementById(`congre-user-${userId}`);

    const nuevoRol = selRol ? selRol.value : undefined;
    const nuevaCongre = selCongre ? (selCongre.value || null) : window.congregacionIdActual;

    if (nuevoRol && !rolesAsignables.some(r => r.value === nuevoRol)) {
        alert("No tenés permisos para asignar ese rol.");
        return;
    }

    if (nuevoStatus === 'approved' && !nuevaCongre) {
        alert("Debés asignar una congregación antes de aprobar al usuario.");
        return;
    }

    const payload = {
        status: nuevoStatus || 'approved',
        congregacion_id: nuevaCongre
    };
    if (nuevoRol) payload.role = nuevoRol;

    const { data, error } = await db
        .from('perfiles')
        .update(payload)
        .eq('id', userId)
        .select();

    if (error) {
        alert("Error al actualizar el usuario: " + error.message);
        await window.cargarGestionUsuarios();
        return;
    }

    if (!data || data.length === 0) {
        alert("Supabase bloqueó el cambio por permisos RLS en la tabla 'perfiles'. Ejecutá la política SQL de UPDATE para administradores en Supabase.");
        await window.cargarGestionUsuarios();
        return;
    }

    await window.cargarGestionUsuarios();
};

/* GENERADOR Y COPIADOR DE LINK PÚBLICO */
window.actualizarLinkPublico = function() {
    const inputMes = document.getElementById('inputNombreMes');
    const inputLink = document.getElementById('inputLinkPublico');
    if (!inputLink) return;

    const textoRaw = inputMes ? inputMes.value : '';
    const mesFormateado = textoRaw.trim() ? textoRaw.trim().toUpperCase().replace(/\s+/g, '-') : 'ACTUAL';

    const congreSlug = window.slugCongregacionActual || 'default';
    const urlBase = window.location.origin + window.location.pathname;

    inputLink.value = `${urlBase}?c=${encodeURIComponent(congreSlug)}&m=${encodeURIComponent(mesFormateado)}&v=vymc`;
};

window.copiarLinkPublico = function() {
    const inputLink = document.getElementById('inputLinkPublico');
    const lbl = document.getElementById('lblCopiarLink');
    if (!inputLink || !inputLink.value) return;

    navigator.clipboard.writeText(inputLink.value).then(() => {
        if (lbl) {
            const original = lbl.innerText;
            lbl.innerText = "¡Copiado!";
            setTimeout(() => { lbl.innerText = original; }, 2000);
        }
    }).catch(err => {
        console.error("Error al copiar link:", err);
    });
};

/* CARGAR Y GUARDAR HERMANOS */
window.cargarHermanosDesdeSupabase = async function() {
    if (!window.congregacionIdActual) return;

    const { data, error } = await db
        .from('hermanos')
        .select('*')
        .eq('congregacion_id', window.congregacionIdActual)
        .order('nombre', { ascending: true });

    if (error) {
        console.error("Error cargando hermanos:", error);
        return;
    }

    window.listaHermanos = data || [];
    if (typeof renderizarMatrizHermanos === 'function') renderizarMatrizHermanos();
    if (typeof renderizarTablaHistorial === 'function') renderizarTablaHistorial();
};

function refrescarVistasTrasCambioHermano() {
    if (typeof window.renderizarTablaHistorial === 'function') {
        window.renderizarTablaHistorial(false);
    }

    const activeEl = document.activeElement;
    const estaEditandoTexto = activeEl && (
        activeEl.closest('[contenteditable="true"]') ||
        activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA'
    );

    if (!estaEditandoTexto && Array.isArray(window.programaMes) && window.programaMes.length > 0 && typeof window.cargarSemanaEnPlanilla === 'function') {
        const idx = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;
        window.cargarSemanaEnPlanilla(idx);
    }
}

window.actualizarHermanoBD = async function(id, campo, valor) {
    if (!['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual)) {
        return;
    }

    const valorGuardar = (campo === 'condicion' && valor === '') ? null : valor;

    const { error } = await db
        .from('hermanos')
        .update({ [campo]: valorGuardar })
        .eq('id', id);

    if (error) {
        console.error("Error actualizando hermano:", error);
        return;
    }

    if (Array.isArray(window.listaHermanos)) {
        const hermanoLocal = window.listaHermanos.find(h => String(h.id) === String(id));
        if (hermanoLocal) {
            hermanoLocal[campo] = valorGuardar;
        }
    }

    refrescarVistasTrasCambioHermano();
};

window.agregarNuevoHermanoBD = async function() {
    if (!['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual)) {
        alert("Tu usuario no tiene permisos para agregar hermanos.");
        return;
    }

    if (!window.congregacionIdActual) return;

    const nuevo = {
        nombre: "NUEVO HERMANO",
        sexo: "V",
        condicion: "Pub",
        grupo: 1,
        congregacion_id: window.congregacionIdActual
    };

    const { error } = await db
        .from('hermanos')
        .insert([nuevo]);

    if (error) {
        console.error("Error agregando hermano:", error);
        return;
    }

    if (typeof cargarHermanosDesdeSupabase === 'function') {
        await cargarHermanosDesdeSupabase();
    }
};

window.eliminarHermanoBD = async function(id) {
    if (!['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual)) {
        alert("Tu usuario no tiene permisos para eliminar hermanos.");
        return;
    }

    const { error } = await db
        .from('hermanos')
        .delete()
        .eq('id', id);

    if (error) {
        console.error("Error eliminando hermano:", error);
        return;
    }

    window.listaHermanos = (window.listaHermanos || []).filter(h => String(h.id) !== String(id));
    if (typeof renderizarMatrizHermanos === 'function') renderizarMatrizHermanos();
    refrescarVistasTrasCambioHermano();
};

/* CARGAR PLANILLA (DESDE EDITOR) */
window.cargarPlanillaDesdeSupabase = async function() {
    if (!window.congregacionIdActual) return;

    const inputMes = document.getElementById('inputNombreMes');
    const mesBuscado = (inputMes && inputMes.value.trim()) ? inputMes.value.trim().toUpperCase() : 'ACTUAL';

    const { data, error } = await db
        .from('planillas')
        .select('*')
        .eq('congregacion_id', window.congregacionIdActual)
        .eq('mes_ano', mesBuscado)
        .maybeSingle();

    if (error) {
        console.error("Error cargando planilla:", error);
        return;
    }

    const idxActual = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;

    if (data && data.datos) {
        window.programaMes = typeof data.datos === 'string' ? JSON.parse(data.datos) : (data.datos || []);
        window.nombreMesGlobal = data.mes_ano || "";

        if (inputMes) inputMes.value = window.nombreMesGlobal;
        if (typeof actualizarTextoTituloMes === 'function') actualizarTextoTituloMes(window.nombreMesGlobal);

        const idxValido = Math.min(idxActual, Math.max(0, window.programaMes.length - 1));

        if (typeof renderizarSelectorSemanas === 'function') renderizarSelectorSemanas();
        if (typeof cargarSemanaEnPlanilla === 'function') cargarSemanaEnPlanilla(idxValido);
    } else {
        if (typeof inicializarMesDefault === 'function') {
            inicializarMesDefault(4);
        } else {
            window.programaMes = [];
        }
        if (typeof renderizarSelectorSemanas === 'function') renderizarSelectorSemanas();
        if (typeof cargarSemanaEnPlanilla === 'function') cargarSemanaEnPlanilla(0);
    }

    if (typeof window.actualizarLinkPublico === 'function') window.actualizarLinkPublico();
    if (typeof window.refrescarSelectorMesesTableroVyMC === 'function') window.refrescarSelectorMesesTableroVyMC();
};

/**
 * Genera la "foto estática HTML" unificada con TODAS las semanas del mes
 */
function generarSnapshotHTMLPublico() {
    if (!window.programaMes || window.programaMes.length === 0) return '';

    const semanaActivaOriginal = (typeof window.semanaActivaIdx === 'number') ? window.semanaActivaIdx : 0;

    const tempDiv = document.createElement('div');
    tempDiv.className = 'print-area bg-white p-3 sm:p-6 rounded-xl border border-slate-300';

    tempDiv.innerHTML = `
        <div class="text-center mb-4 border-b-2 border-slate-900 pb-2">
            <h2 class="text-xl font-black text-slate-900 uppercase tracking-widest">
                PROGRAMA DE REUNIONES - MES DE ${window.nombreMesGlobal || '---'}
            </h2>
        </div>
    `;

    window.programaMes.forEach((semana, index) => {
        if (typeof cargarSemanaEnPlanilla === 'function') {
            cargarSemanaEnPlanilla(index);
        }

        const areaPrint = document.querySelector('.print-area');
        if (!areaPrint) return;

        const tablaOriginal = areaPrint.querySelector('#tablaPlanillaCompleta');
        if (!tablaOriginal) return;

        const clonTabla = tablaOriginal.cloneNode(true);

        const selectsOriginales = tablaOriginal.querySelectorAll('select');
        const selectsClonados = clonTabla.querySelectorAll('select');

        selectsOriginales.forEach((sel, i) => {
            const textoSeleccionado = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
            const esVacio = !textoSeleccionado || textoSeleccionado.includes('-- ELEGIR --') || textoSeleccionado.includes('-- ASIGNAR --');

            const span = document.createElement('span');
            span.className = 'font-bold uppercase text-slate-900 text-[11px]';
            span.textContent = esVacio ? '' : textoSeleccionado.split('(')[0].trim();

            if (selectsClonados[i]) {
                selectsClonados[i].parentNode.replaceChild(span, selectsClonados[i]);
            }
        });

        clonTabla.querySelectorAll('.btn-accion-tabla, .fa-whatsapp, button').forEach(el => el.remove());

        const bloqueSemana = document.createElement('div');
        bloqueSemana.className = 'mb-6 semana-bloque-print';
        bloqueSemana.appendChild(clonTabla);
        tempDiv.appendChild(bloqueSemana);
    });

    if (typeof cargarSemanaEnPlanilla === 'function') {
        cargarSemanaEnPlanilla(semanaActivaOriginal);
    }

    return tempDiv.innerHTML;
}

/* GUARDAR EN SUPABASE (GENERA PAYLOAD + SNAPSHOT DEL MES COMPLETO) */
window.guardarPlanillaEnSupabase = async function() {
    if (!['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual)) {
        alert("Tu usuario no tiene permisos para modificar la planilla VyMC.");
        return;
    }

    if (!window.congregacionIdActual) {
        alert("Error: No hay sesión activa o congregación asignada.");
        return;
    }

    const inputMes = document.getElementById('inputNombreMes');
    if (inputMes && inputMes.value.trim()) {
        window.nombreMesGlobal = inputMes.value.trim().toUpperCase();
    }

    const mesClave = window.nombreMesGlobal || "ACTUAL";
    const htmlFoto = generarSnapshotHTMLPublico();

    const payload = {
        mes_ano: mesClave,
        datos: window.programaMes,
        html_publico: htmlFoto,
        congregacion_id: window.congregacionIdActual,
        updated_at: new Date().toISOString()
    };

    const { data, error } = await db
        .from('planillas')
        .upsert(payload, { onConflict: 'congregacion_id,mes_ano' })
        .select();

    if (error) {
        console.error("Error guardando en Supabase:", error);
        alert("Error al guardar en Supabase: " + error.message);
    } else {
        console.log("Guardado y snapshot completo generado con éxito:", data);
        const estado = document.getElementById('estadoGuardado');
        if (estado) {
            estado.classList.remove('opacity-0');
            setTimeout(() => estado.classList.add('opacity-0'), 2500);
        }
        if (typeof window.refrescarSelectorMesesTableroVyMC === 'function') {
            await window.refrescarSelectorMesesTableroVyMC();
        }
        window.dispatchEvent(
            new CustomEvent('vymc-tablero-actualizado', {
                detail: { congregacionId: window.congregacionIdActual, mesAno: mesClave }
            })
        );
    }
};
