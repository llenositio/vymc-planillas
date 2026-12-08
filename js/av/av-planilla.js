/**
 * Módulo de Planilla Mensual de Acomodadores y Audio / Video (planillas_av)
 * Incluye motor de descarte inteligente (Aptitud + Ausencia + Cruce ES/FS separado + No duplicar en misma reunión),
 * selector de mes en pantalla, indicador de disponibilidad VyMC sin recuadro rojo,
 * contador de asignaciones (N), resaltado buscador y envío WhatsApp cuadrilla/individual/planilla completa.
 */

window.programaMesAV = [];
window.ausenciasMes = [];
window.estadoPlanillaVyMCMes = {
    mes: '',
    existe: false,
    semanas: []
};

function obtenerIdCongregacionPlanillaAV() {
    return window.congregacionIdActual || (window.congregacionActual ? window.congregacionActual.id : null);
}

function escaparHTMLPlanillaAV(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function limpiarNombreAV(valor) {
    if (!valor || typeof valor !== 'string') return '';
    return valor.split('(')[0].replace(/\s+/g, ' ').trim();
}

/**
 * Resuelve la clave canónica de un hermano por ID cuando figura en las listas
 * cargadas en memoria (window.listaHermanosAV / window.listaHermanosGeneral),
 * o por texto normalizado si no está en esas listas.
 */
function obtenerClaveHermanoAV(ref) {
    if (ref === null || ref === undefined) return '';

    const listas = [
        ...(Array.isArray(window.listaHermanosAV) ? window.listaHermanosAV : []),
        ...(Array.isArray(window.listaHermanosGeneral) ? window.listaHermanosGeneral : [])
    ];

    if (typeof ref === 'object') {
        const idObj = ref.hermano_id ?? ref.id;
        if (idObj !== null && idObj !== undefined && idObj !== '') {
            return `id:${Number(idObj)}`;
        }
        const nomObj = limpiarNombreAV(ref.nombre || '');
        if (!nomObj) return '';
        const matchObj = listas.find(h => limpiarNombreAV(h.nombre || '').toLowerCase() === nomObj.toLowerCase());
        const idMatch = matchObj ? (matchObj.hermano_id ?? matchObj.id) : null;
        return idMatch ? `id:${Number(idMatch)}` : `nom:${nomObj.toLowerCase()}`;
    }

    const limpio = limpiarNombreAV(String(ref));
    if (!limpio) return '';

    const match = listas.find(h => limpiarNombreAV(h.nombre || '').toLowerCase() === limpio.toLowerCase());
    const idMatch = match ? (match.hermano_id ?? match.id) : null;
    return idMatch ? `id:${Number(idMatch)}` : `nom:${limpio.toLowerCase()}`;
}

function parsearDatosPlanillaVyMC(datosRaw) {
    if (!datosRaw) return [];
    let parsed = datosRaw;
    if (typeof datosRaw === 'string') {
        try {
            parsed = JSON.parse(datosRaw);
        } catch (err) {
            console.error("Error parseando datos de planilla VyMC:", err);
            return [];
        }
    }
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.semanas)) return parsed.semanas;
    if (parsed && Array.isArray(parsed.programa)) return parsed.programa;
    return [];
}

function obtenerMesActivoPlanillaAV() {
    const selMes = document.getElementById('selectMesPlanillaAV');
    const selAnio = document.getElementById('selectAnioPlanillaAV');
    if (selMes && selAnio && selMes.value && selAnio.value) {
        return `${selMes.value} ${selAnio.value}`.trim().toUpperCase();
    }

    const inputMes = document.getElementById('inputNombreMes');
    if (inputMes && inputMes.value && inputMes.value.trim()) {
        return inputMes.value.trim().toUpperCase();
    }

    if (window.nombreMesGlobal && String(window.nombreMesGlobal).trim()) {
        return String(window.nombreMesGlobal).trim().toUpperCase();
    }

    const ahora = new Date();
    const meses = [
        'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
        'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
    ];
    return `${meses[ahora.getMonth()]} ${ahora.getFullYear()}`;
}

function sincronizarControlesMesAV(mesClave) {
    const limpio = String(mesClave || '').trim().toUpperCase();
    if (!limpio) return;

    const selMes = document.getElementById('selectMesPlanillaAV');
    const selAnio = document.getElementById('selectAnioPlanillaAV');
    const partes = limpio.split(/\s+/);

    if (selMes && selAnio && partes.length >= 2) {
        const mesParte = partes[0].toUpperCase();
        const anioParte = partes[partes.length - 1];
        if (Array.from(selMes.options).some(o => o.value === mesParte)) {
            selMes.value = mesParte;
        }
        if (Array.from(selAnio.options).some(o => o.value === anioParte)) {
            selAnio.value = anioParte;
        }
    }
}

function asegurarBarraSelectorMesAV() {
    const contenedor = document.getElementById('contenedorPlanillaAV');
    if (!contenedor || !contenedor.parentNode) return;

    if (document.getElementById('barraSelectorMesPlanillaAV')) return;

    const meses = [
        'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
        'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
    ];
    const anioActual = new Date().getFullYear();
    const anioMaximo = Math.max(anioActual + 2, 2032);
    const anios = [];
    for (let y = anioActual - 2; y <= anioMaximo; y++) {
        anios.push(String(y));
    }

    const mesActual = obtenerMesActivoPlanillaAV();
    const partes = mesActual.split(/\s+/);
    const mesSel = meses.includes(partes[0]) ? partes[0] : meses[new Date().getMonth()];
    const anioSel = anios.includes(partes[partes.length - 1]) ? partes[partes.length - 1] : String(anioActual);

    const optMeses = meses.map(m => `<option value="${m}" ${m === mesSel ? 'selected' : ''}>${m}</option>`).join('');
    const optAnios = anios.map(a => `<option value="${a}" ${a === anioSel ? 'selected' : ''}>${a}</option>`).join('');

    const barra = document.createElement('div');
    barra.id = 'barraSelectorMesPlanillaAV';
    barra.className = 'mb-3 p-2.5 bg-slate-100 border border-slate-300 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs no-print';
    barra.innerHTML = `
        <div class="flex flex-wrap items-center gap-2">
            <span class="font-extrabold text-slate-800 uppercase">Mes de la planilla:</span>
            <select id="selectMesPlanillaAV" onchange="window.prepararCambioMesPlanillaAV()" class="bg-white border border-slate-300 rounded px-2.5 py-1 font-bold text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500">
                ${optMeses}
            </select>
            <select id="selectAnioPlanillaAV" onchange="window.prepararCambioMesPlanillaAV()" class="bg-white border border-slate-300 rounded px-2.5 py-1 font-bold text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500">
                ${optAnios}
            </select>
            <button type="button" id="btnCargarMesPlanillaAV" onclick="window.cargarPlanillaAVDesdeSupabase()" class="bg-slate-800 hover:bg-slate-900 text-white font-bold px-3 py-1 rounded transition cursor-pointer">
                Cargar Mes
            </button>
        </div>
        <span id="estadoMesVyMCAV" class="text-[11px] font-bold text-slate-600"></span>
    `;

    contenedor.parentNode.insertBefore(barra, contenedor);
}

function actualizarIndicadorEstadoVyMCAV() {
    const badge = document.getElementById('estadoMesVyMCAV');
    if (!badge) return;

    const mes = window.estadoPlanillaVyMCMes?.mes || obtenerMesActivoPlanillaAV();
    if (window.estadoPlanillaVyMCMes?.existe) {
        badge.className = 'text-[11px] font-bold text-emerald-700';
        badge.textContent = `Planilla VyMC de ${mes}: disponible`;
    } else {
        badge.className = 'text-[11px] font-bold text-slate-600';
        badge.textContent = `MES NO DISPONIBLE (${mes} sin planilla VyMC)`;
    }
}

/**
 * Al cambiar el desplegable de mes o año, limpia los datos del mes anterior
 * para evitar mezclar fechas o asignaciones de otro mes antes de hacer "Cargar Mes".
 */
window.prepararCambioMesPlanillaAV = function() {
    const mesElegido = obtenerMesActivoPlanillaAV();
    window.programaMesAV = [];
    window.estadoPlanillaVyMCMes = {
        mes: mesElegido,
        existe: false,
        semanas: []
    };
    window.renderizarPlanillaAV();
};

window.cambiarMesPlanillaAV = async function() {
    window.prepararCambioMesPlanillaAV();
    await window.cargarPlanillaAVDesdeSupabase();
};

/**
 * Consulta si existe y está cargada la planilla de VyMC para el mes indicado.
 * Requiere que existan semanas válidas guardadas para ese mes_ano en 'planillas'.
 */
async function obtenerPlanillaVyMCParaMes(mesClave) {
    const idCongre = obtenerIdCongregacionPlanillaAV();
    const mesNorm = String(mesClave || '').trim().toUpperCase();

    if (!idCongre || !mesNorm) {
        return { existe: false, semanas: [] };
    }

    const { data, error } = await db
        .from('planillas')
        .select('mes_ano, datos')
        .eq('congregacion_id', idCongre)
        .eq('mes_ano', mesNorm)
        .maybeSingle();

    if (error) {
        console.error("Error verificando planilla VyMC del mes:", error);
        return { existe: false, semanas: [] };
    }

    const semanas = parsearDatosPlanillaVyMC(data?.datos);
    const tieneSemanasValidas = Array.isArray(semanas) && semanas.length > 0 && semanas.some(s => {
        const tieneFecha = Boolean(String(s?.semana || '').trim() && String(s?.semana || '').trim().toUpperCase() !== 'FECHA');
        const tienePartes = Array.isArray(s?.partes) && s.partes.some(p => String(p?.tit || '').trim() || String(p?.asig || '').trim());
        const tieneAsignados = Boolean(
            String(s?.presidencia || '').trim() ||
            String(s?.oracionIni || '').trim() ||
            String(s?.domPresi || '').trim() ||
            String(s?.domLector || '').trim() ||
            String(s?.asigViajanteEntreSemana || '').trim() ||
            String(s?.asigViajanteDiscPub || '').trim()
        );
        return tieneFecha || tienePartes || tieneAsignados;
    });

    if (data && tieneSemanasValidas) {
        return { existe: true, semanas };
    }

    return { existe: false, semanas: [] };
}

/**
 * Carga las ausencias de la congregación desde Supabase
 */
window.cargarAusenciasDesdeSupabase = async function() {
    const idCongre = obtenerIdCongregacionPlanillaAV();
    if (!idCongre) return;

    const { data, error } = await db
        .from('ausencias')
        .select('*')
        .eq('congregacion_id', idCongre);

    if (error) {
        console.error("Error cargando ausencias:", error);
        return;
    }

    window.ausenciasMes = data || [];
};

/**
 * Convierte una cadena YYYY-MM-DD a objeto Date en hora local (00:00:00) para evitar desfases UTC
 */
function parsearFechaLocal(fechaStr) {
    if (!fechaStr) return null;
    const limpio = String(fechaStr).split('T')[0];
    const partes = limpio.split('-');
    if (partes.length !== 3) return null;
    return new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]), 0, 0, 0);
}

/**
 * Convierte un texto de semana (ej. "2-8 DE NOVIEMBRE") y mes (ej. "NOVIEMBRE 2026")
 * en un rango de fechas aproximado { inicio, fin } en hora local
 */
function parsearRangoSemana(textoSemana, mesAnoStr) {
    if (!textoSemana) return null;

    const mesesMap = {
        'ENERO': 0, 'FEBRERO': 1, 'MARZO': 2, 'ABRIL': 3,
        'MAYO': 4, 'JUNIO': 5, 'JULIO': 6, 'AGOSTO': 7,
        'SEPTIEMBRE': 8, 'OCTUBRE': 9, 'NOVIEMBRE': 10, 'DICIEMBRE': 11
    };

    const strUpper = (mesAnoStr || "").toUpperCase();
    let anio = new Date().getFullYear();
    const matchAnio = strUpper.match(/\d{4}/);
    if (matchAnio) anio = parseInt(matchAnio[0]);

    let mesIdx = new Date().getMonth();
    for (const [nombreMes, idx] of Object.entries(mesesMap)) {
        if (strUpper.includes(nombreMes)) {
            mesIdx = idx;
            break;
        }
    }

    const nums = textoSemana.match(/\d+/g);
    if (!nums || nums.length === 0) return null;

    const diaIni = parseInt(nums[0]);
    const diaFin = nums.length > 1 ? parseInt(nums[1]) : diaIni + 6;

    const inicio = new Date(anio, mesIdx, diaIni, 0, 0, 0);
    let fin = new Date(anio, mesIdx, diaFin, 23, 59, 59);
    if (diaFin < diaIni) {
        fin = new Date(anio, mesIdx + 1, diaFin, 23, 59, 59);
    }

    return { inicio, fin };
}

function obtenerSemanasVyMCActivas(indexSemana) {
    if (Array.isArray(window.estadoPlanillaVyMCMes?.semanas) && window.estadoPlanillaVyMCMes.semanas[indexSemana]) {
        return window.estadoPlanillaVyMCMes.semanas;
    }
    return null;
}

/**
 * Obtiene las claves canónicas (por ID cuando existe) de hermanos con parte en VyMC/Reunión Pública
 * discriminando estrictamente entre Entre Semana ('ES') y Fin de Semana ('FS').
 */
function obtenerAsignadosReunionPorTipo(indexSemana, tipoDia) {
    const asignados = new Set();
    const semanasVyMC = obtenerSemanasVyMCActivas(indexSemana);
    if (!semanasVyMC || !semanasVyMC[indexSemana]) {
        return asignados;
    }

    const sem = semanasVyMC[indexSemana];

    const agregarSiExiste = (valor) => {
        const clave = obtenerClaveHermanoAV(valor);
        if (clave) asignados.add(clave);
    };

    if (tipoDia === 'ES') {
        const camposES = [
            sem.presidencia,
            sem.oracionIni,
            sem.repaso,
            sem.oracionFin,
            sem.asigViajanteEntreSemana
        ];
        camposES.forEach(agregarSiExiste);

        (sem.partes || []).forEach(p => {
            if (!p) return;
            [p.asig, p.asigAyudante, p.asigB, p.asigBAyudante, p.asigC, p.asigCAyudante].forEach(agregarSiExiste);
        });
    } else if (tipoDia === 'FS') {
        const camposFS = [
            sem.domPresi,
            sem.domLector,
            sem.asigConductorAtalaya,
            sem.asigOracionDomFin,
            sem.asigViajanteDiscPub,
            sem.asigViajanteDiscFin
        ];
        camposFS.forEach(agregarSiExiste);
    }

    return asignados;
}

/**
 * Calcula el conteo actual de asignaciones AV en el mes para cada hermano (anclado a ID)
 */
function obtenerConteoMensualAV() {
    const conteo = {};
    (window.programaMesAV || []).forEach(sem => {
        Object.values(sem.puestosES || {}).forEach(nombre => {
            const limpio = limpiarNombreAV(nombre);
            const clave = obtenerClaveHermanoAV(limpio);
            if (clave) conteo[clave] = (conteo[clave] || 0) + 1;
        });
        Object.values(sem.puestosFS || {}).forEach(nombre => {
            const limpio = limpiarNombreAV(nombre);
            const clave = obtenerClaveHermanoAV(limpio);
            if (clave) conteo[clave] = (conteo[clave] || 0) + 1;
        });
    });
    return conteo;
}

/**
 * Motor de filtrado inteligente:
 * 1. Filtra por aptitud en la Matriz AV (es / fs)
 * 2. Descarta por Ausencias registradas en la semana
 * 3. Descarta por Cruce de asignación en la misma reunión (ES vs ES / FS vs FS)
 * 4. Descarta a quienes ya están asignados en OTRO puesto de esa misma reunión
 * 5. Ordena por menor cantidad de asignaciones en el mes y devuelve { nombre, conteoMes }
 */
window.obtenerElegiblesAVPorTipo = function(puestoKey, tipoDia, indexSemana, valorActual = "") {
    if (!window.estadoPlanillaVyMCMes?.existe) return [];

    const campoAptitud = (tipoDia === 'ES') ? `${puestoKey}_es` : `${puestoKey}_fs`;
    const semanaObj = window.programaMesAV[indexSemana];
    const textoSemana = semanaObj ? semanaObj.fecha : "";
    const mesAno = obtenerMesActivoPlanillaAV();

    const rangoSemana = parsearRangoSemana(textoSemana, mesAno);
    const asignadosReunion = obtenerAsignadosReunionPorTipo(indexSemana, tipoDia);
    const claveActual = obtenerClaveHermanoAV(valorActual);
    const conteoMensual = obtenerConteoMensualAV();

    const ocupadosMismaReunion = new Set();
    if (semanaObj) {
        const mapaPuestos = (tipoDia === 'ES') ? (semanaObj.puestosES || {}) : (semanaObj.puestosFS || {});
        Object.entries(mapaPuestos).forEach(([kPuesto, nom]) => {
            if (kPuesto !== puestoKey) {
                const claveOcupado = obtenerClaveHermanoAV(nom);
                if (claveOcupado) ocupadosMismaReunion.add(claveOcupado);
            }
        });
    }

    const filtrados = (window.listaHermanosAV || []).filter(h => {
        const claveHermano = obtenerClaveHermanoAV(h);

        if (claveActual && claveHermano === claveActual) return true;

        // 1. Filtro de Aptitud
        if (!h[campoAptitud]) return false;

        // 2. Filtro de Ausencias
        if (rangoSemana && Array.isArray(window.ausenciasMes) && window.ausenciasMes.length > 0) {
            const hId = Number(h.hermano_id ?? h.id);
            const estaAusente = window.ausenciasMes.some(a => {
                if (Number(a.hermano_id) !== hId) return false;
                const fIni = parsearFechaLocal(a.fecha_inicio);
                const fFin = parsearFechaLocal(a.fecha_fin);
                if (!fIni || !fFin) return false;
                fFin.setHours(23, 59, 59, 999);
                return (fIni <= rangoSemana.fin && fFin >= rangoSemana.inicio);
            });
            if (estaAusente) return false;
        }

        // 3. Filtro de Cruce con la misma reunión (ES solo bloquea ES; FS solo bloquea FS)
        if (claveHermano && asignadosReunion.has(claveHermano)) return false;

        // 4. Filtro de no repetir puesto en la misma reunión
        if (claveHermano && ocupadosMismaReunion.has(claveHermano)) return false;

        return true;
    });

    return filtrados
        .map(h => {
            const claveHermano = obtenerClaveHermanoAV(h);
            return {
                ...h,
                conteoMes: conteoMensual[claveHermano] || 0
            };
        })
        .sort((a, b) => {
            if (a.conteoMes !== b.conteoMes) return a.conteoMes - b.conteoMes;
            return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
        });
};

function normalizarMapaPuestosAV(mapaRaw) {
    const limpioObj = {};
    if (!mapaRaw || typeof mapaRaw !== 'object') return limpioObj;
    Object.entries(mapaRaw).forEach(([k, v]) => {
        const nombreLimpio = limpiarNombreAV(String(v || ''));
        if (nombreLimpio && !nombreLimpio.startsWith('--')) {
            limpioObj[k] = nombreLimpio;
        }
    });
    return limpioObj;
}

/**
 * Carga la planilla mensual AV desde Supabase exigiendo que la planilla VyMC
 * del mes seleccionado esté disponible (de ella salen las fechas y restricciones).
 */
window.cargarPlanillaAVDesdeSupabase = async function() {
    asegurarBarraSelectorMesAV();

    const idCongre = obtenerIdCongregacionPlanillaAV();
    const mesBuscado = obtenerMesActivoPlanillaAV();
    sincronizarControlesMesAV(mesBuscado);

    window.programaMesAV = [];
    window.estadoPlanillaVyMCMes = {
        mes: mesBuscado,
        existe: false,
        semanas: []
    };

    if (!idCongre) {
        window.renderizarPlanillaAV();
        return;
    }

    if (!Array.isArray(window.listaHermanosAV) || window.listaHermanosAV.length === 0) {
        if (typeof window.cargarElegiblesAVDesdeSupabase === 'function') {
            await window.cargarElegiblesAVDesdeSupabase();
        }
    }

    if (!Array.isArray(window.ausenciasMes) || window.ausenciasMes.length === 0) {
        if (typeof window.cargarAusenciasDesdeSupabase === 'function') {
            await window.cargarAusenciasDesdeSupabase();
        }
    }

    const estadoVyMC = await obtenerPlanillaVyMCParaMes(mesBuscado);
    window.estadoPlanillaVyMCMes = {
        mes: mesBuscado,
        existe: estadoVyMC.existe,
        semanas: estadoVyMC.semanas
    };
    actualizarIndicadorEstadoVyMCAV();

    if (!estadoVyMC.existe) {
        window.programaMesAV = [];
        window.renderizarPlanillaAV();
        return;
    }

    const { data, error } = await db
        .from('planillas_av')
        .select('*')
        .eq('congregacion_id', idCongre)
        .eq('mes_ano', mesBuscado)
        .maybeSingle();

    if (error) {
        console.error("Error cargando planilla AV:", error);
    }

    const inputTelGrupo = document.getElementById('inputTelGrupoAV');
    const datosGuardados = data?.datos
        ? (typeof data.datos === 'string' ? JSON.parse(data.datos) : (data.datos || []))
        : [];

    window.programaMesAV = estadoVyMC.semanas.map((s, idx) => {
        const previa = Array.isArray(datosGuardados) ? datosGuardados[idx] : null;
        return {
            fecha: s.semana || previa?.fecha || `SEMANA ${idx + 1}`,
            puestosES: normalizarMapaPuestosAV(previa?.puestosES),
            puestosFS: normalizarMapaPuestosAV(previa?.puestosFS)
        };
    });

    if (inputTelGrupo) {
        if (data && data.telefono_grupo) {
            inputTelGrupo.value = data.telefono_grupo;
        } else if (!inputTelGrupo.value) {
            const { data: previo } = await db
                .from('planillas_av')
                .select('telefono_grupo')
                .eq('congregacion_id', idCongre)
                .not('telefono_grupo', 'is', null)
                .limit(1)
                .maybeSingle();

            if (previo && previo.telefono_grupo) {
                inputTelGrupo.value = previo.telefono_grupo;
            }
        }
    }

    window.renderizarPlanillaAV();
};

/**
 * Renderiza la tabla mensual de Acomodadores / Audio y Video
 */
window.renderizarPlanillaAV = function() {
    asegurarBarraSelectorMesAV();
    actualizarIndicadorEstadoVyMCAV();

    const contenedor = document.getElementById('contenedorPlanillaAV');
    if (!contenedor) return;

    const mesActivo = obtenerMesActivoPlanillaAV();
    const vyMCDisponible = Boolean(window.estadoPlanillaVyMCMes?.existe);

    if (!vyMCDisponible) {
        contenedor.innerHTML = '';
        if (typeof window.renderizarTablaResumenAV === 'function') {
            window.renderizarTablaResumenAV();
        }
        return;
    }

    const esMensajero = (typeof window.rolUsuarioActual === 'string' && window.rolUsuarioActual.startsWith('mensajero_'));
    const puestos = window.puestosConfigAV || [];

    if (!Array.isArray(window.programaMesAV) || window.programaMesAV.length === 0) {
        contenedor.innerHTML = `<p class="text-center text-xs text-slate-500 py-6">No hay semanas cargadas para ${escaparHTMLPlanillaAV(mesActivo)}.</p>`;
        if (typeof window.renderizarTablaResumenAV === 'function') {
            window.renderizarTablaResumenAV();
        }
        return;
    }

    let html = `
        <table class="w-full text-xs border-collapse border border-slate-400 bg-white">
            <thead>
                <tr class="bg-slate-900 text-white uppercase text-[11px] font-extrabold">
                    <th class="border border-slate-600 px-2 py-2 w-36 text-center">Semana</th>
                    <th class="border border-slate-600 px-2 py-2 w-24 text-center">Reunión</th>
    `;

    puestos.forEach(p => {
        html += `<th class="border border-slate-600 px-2 py-2 text-center">${escaparHTMLPlanillaAV(p.label)}</th>`;
    });

    html += `
                    <th class="border border-slate-600 px-2 py-2 w-24 text-center no-print">Cuadrilla</th>
                </tr>
            </thead>
            <tbody>
    `;

    window.programaMesAV.forEach((sem, sIdx) => {
        const filasDia = [
            { tipo: 'ES', etiqueta: 'Entre Semana', badgeClase: 'bg-sky-100 text-sky-900 border-sky-300', campo: 'puestosES' },
            { tipo: 'FS', etiqueta: 'Fin de Semana', badgeClase: 'bg-amber-100 text-amber-900 border-amber-300', campo: 'puestosFS' }
        ];

        filasDia.forEach((dia, dIdx) => {
            const puestosAsignados = sem[dia.campo] || {};
            const bgFila = (sIdx % 2 === 0) ? 'bg-white' : 'bg-slate-50/70';

            html += `<tr class="${bgFila} hover:bg-emerald-50/40 transition">`;

            if (dIdx === 0) {
                html += `
                    <td rowspan="2" class="border border-slate-400 px-2 py-2 font-black text-slate-900 text-center align-middle bg-slate-100">
                        <span class="uppercase block">${escaparHTMLPlanillaAV(sem.fecha || '')}</span>
                    </td>
                `;
            }

            html += `
                <td class="border border-slate-400 px-1.5 py-1.5 text-center align-middle">
                    <span class="inline-block px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${dia.badgeClase}">
                        ${dia.etiqueta}
                    </span>
                </td>
            `;

            puestos.forEach(p => {
                const valorActual = limpiarNombreAV(puestosAsignados[p.key] || "");
                const elegibles = window.obtenerElegiblesAVPorTipo(p.key, dia.tipo, sIdx, valorActual);

                let opciones = `<option value="">-- Elegir --</option>`;
                elegibles.forEach(h => {
                    const selected = (obtenerClaveHermanoAV(h) === obtenerClaveHermanoAV(valorActual) && valorActual) ? 'selected' : '';
                    opciones += `<option value="${escaparHTMLPlanillaAV(h.nombre)}" ${selected}>${escaparHTMLPlanillaAV(h.nombre)} (${h.conteoMes})</option>`;
                });

                const disabledAttr = esMensajero ? 'disabled' : '';
                const selectBg = valorActual ? 'bg-emerald-50 font-bold text-slate-900' : 'bg-transparent text-slate-500';

                html += `
                    <td class="border border-slate-400 px-1 py-1 align-middle cel-asignacion-av" data-hermano="${escaparHTMLPlanillaAV(String(valorActual).toLowerCase())}">
                        <div class="flex items-center gap-1">
                            <select onchange="window.asignarHermanoAVPorTipo(${sIdx}, '${dia.tipo}', '${p.key}', this.value)"
                                    ${disabledAttr}
                                    class="w-full text-[11px] py-1 px-1 rounded border border-slate-300 outline-none focus:ring-1 focus:ring-emerald-500 uppercase ${selectBg}">
                                ${opciones}
                            </select>
                            ${valorActual ? `
                                <button type="button"
                                        onclick="window.enviarWhatsAppIndividualAV(${sIdx}, '${dia.tipo}', '${p.key}')"
                                        title="Enviar notificación por WhatsApp a ${escaparHTMLPlanillaAV(valorActual)}"
                                        class="no-print text-emerald-600 hover:text-emerald-800 shrink-0 px-0.5 transition">
                                    <i class="fa-brands fa-whatsapp text-sm"></i>
                                </button>
                            ` : ''}
                        </div>
                    </td>
                `;
            });

            html += `
                <td class="border border-slate-400 px-1.5 py-1 text-center align-middle no-print">
                    <button type="button"
                            onclick="window.enviarWhatsAppCuadrillaAV(${sIdx}, '${dia.tipo}')"
                            title="Enviar cuadrilla ${dia.etiqueta} al grupo de WhatsApp"
                            class="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold px-2 py-1 rounded shadow-sm inline-flex items-center gap-1 transition">
                        <i class="fa-brands fa-whatsapp"></i> Enviar
                    </button>
                </td>
            `;

            html += `</tr>`;
        });
    });

    html += `
            </tbody>
        </table>
    `;

    contenedor.innerHTML = html;

    if (typeof window.renderizarTablaResumenAV === 'function') {
        window.renderizarTablaResumenAV();
    }
    if (typeof window.actualizarResaltadoBuscador === 'function') {
        window.actualizarResaltadoBuscador();
    }
};

/**
 * Actualiza el texto de fecha de una semana en la planilla AV
 */
window.actualizarFechaSemanaAV = function(indexSemana, nuevoTexto) {
    if (!window.estadoPlanillaVyMCMes?.existe || !window.programaMesAV[indexSemana]) return;
    const limpio = nuevoTexto.trim().toUpperCase();
    if (limpio) {
        window.programaMesAV[indexSemana].fecha = limpio;
    }
};

/**
 * Asigna o limpia un hermano en un puesto ES o FS, re-renderiza y guarda en Supabase
 */
window.asignarHermanoAVPorTipo = async function(indexSemana, tipoDia, puestoKey, nombreHermano) {
    if (!window.estadoPlanillaVyMCMes?.existe) return;
    if (window.rolUsuarioActual && window.rolUsuarioActual.startsWith('mensajero_')) {
        return;
    }

    if (!window.programaMesAV[indexSemana]) return;
    const campoPuestos = (tipoDia === 'ES') ? 'puestosES' : 'puestosFS';
    if (!window.programaMesAV[indexSemana][campoPuestos]) {
        window.programaMesAV[indexSemana][campoPuestos] = {};
    }

    const limpio = nombreHermano ? limpiarNombreAV(String(nombreHermano)) : '';
    if (limpio) {
        window.programaMesAV[indexSemana][campoPuestos][puestoKey] = limpio;
    } else {
        delete window.programaMesAV[indexSemana][campoPuestos][puestoKey];
    }

    window.renderizarPlanillaAV();

    if (typeof window.guardarPlanillaAVEnSupabase === 'function') {
        await window.guardarPlanillaAVEnSupabase(true);
    }
};

/**
 * Guarda la planilla mensual AV y el teléfono de grupo en Supabase
 */
window.guardarPlanillaAVEnSupabase = async function(silencioso = false) {
    if (window.rolUsuarioActual && window.rolUsuarioActual.startsWith('mensajero_')) {
        if (!silencioso) alert("Tu usuario tiene rol de solo lectura y no puede guardar cambios.");
        return;
    }

    if (!window.estadoPlanillaVyMCMes?.existe) {
        if (!silencioso) alert("MES NO DISPONIBLE: Primero debe estar cargada la planilla VyMC de este mes.");
        return;
    }

    const idCongre = obtenerIdCongregacionPlanillaAV();
    if (!idCongre) {
        if (!silencioso) alert("Error: No hay sesión activa o congregación asignada.");
        return;
    }

    const mesClave = obtenerMesActivoPlanillaAV();
    sincronizarControlesMesAV(mesClave);

    const datosNormalizados = (window.programaMesAV || []).map(sem => ({
        fecha: sem.fecha || '',
        puestosES: normalizarMapaPuestosAV(sem.puestosES),
        puestosFS: normalizarMapaPuestosAV(sem.puestosFS)
    }));
    window.programaMesAV = datosNormalizados;

    const inputTelGrupo = document.getElementById('inputTelGrupoAV');
    const telGrupo = inputTelGrupo ? inputTelGrupo.value.trim() : "";

    const payload = {
        congregacion_id: idCongre,
        mes_ano: mesClave,
        datos: datosNormalizados,
        telefono_grupo: telGrupo,
        updated_at: new Date().toISOString()
    };

    const { error } = await db
        .from('planillas_av')
        .upsert(payload, { onConflict: 'congregacion_id,mes_ano' });

    if (error) {
        console.error("Error guardando Planilla AV:", error);
        if (!silencioso) alert("Error al guardar Planilla AV en Supabase: " + error.message);
    } else if (!silencioso) {
        alert("Planilla AV guardada correctamente en Supabase.");
    }
};
