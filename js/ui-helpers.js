/**
 * Helpers de Interfaz de Usuario (Selects con prioridad inteligente,
 * marcas de parejas de 1 a 5 grados en rojo y botones WhatsApp)
 */

function escaparHTMLUI(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function escaparJSStringUI(valor) {
    return String(valor ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, ' ');
}

window.fNom = function(str) {
    if (!str || str.includes('--') || str.includes('ELEGIR') || str.includes('ASIGNAR')) return '';
    return String(str).split('(')[0].trim();
};

window.obtenerOpcionesHermanos = function(cat) {
    if (!Array.isArray(window.listaHermanos)) return [];
    return window.listaHermanos.filter(h => {
        if (!h || !h.nombre) return false;
        if (!cat) return true;
        if (cat === 'orac') return h.oracion === true || h.oracion === 'X';
        if (cat === 'pres') return h.pres_vymc === true || h.pres_vymc === 'X';
        if (cat === 'disc') return h.disc_tesoros === true || h.disc_tesoros === 'X';
        if (cat === 'perlas') return h.perlas === true || h.perlas === 'X';
        if (cat === 'lec') return h.lec_biblia === true || h.lec_biblia === 'X';
        if (cat === 'smm') return h.smm === true || h.smm === 'X';
        if (cat === 'nvc') return h.nvc === true || h.nvc === 'X';
        if (cat === 'eb') return h.ebc === true || h.ebc === 'X';
        if (cat === 'lectorL') return h.lector_ebc === true || h.lector_ebc === 'X';
        if (cat === 'presPub') return h.pres_pub === true || h.pres_pub === 'X';
        if (cat === 'lectorW') return h.lector_atalaya === true || h.lector_atalaya === 'X';
        return true;
    });
};

/**
 * Busca la contraparte asignada en la misma parte y sala (titular/estudiante <-> ayudante)
 * para marcar parejas en ambos sentidos
 */
function obtenerCompaneroAsignadoEnParte(idSelect) {
    const match = String(idSelect || '').match(/^sel-parte([BC]?)(-ayu)?-(\d+)$/);
    if (!match) return '';

    const salaSuffix = match[1] || '';
    const esAyudante = Boolean(match[2]);
    const parteIdx = parseInt(match[3], 10);

    const semanas = Array.isArray(window.programaMes) ? window.programaMes : [];
    const idxSem = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;
    const parte = semanas[idxSem]?.partes?.[parteIdx];
    if (!parte) return '';

    if (esAyudante) {
        if (salaSuffix === 'B') return window.fNom(parte.asigB);
        if (salaSuffix === 'C') return window.fNom(parte.asigC);
        return window.fNom(parte.asig);
    } else {
        if (salaSuffix === 'B') return window.fNom(parte.asigBAyudante);
        if (salaSuffix === 'C') return window.fNom(parte.asigCAyudante);
        return window.fNom(parte.asigAyudante);
    }
}

/**
 * Devuelve estilo inline en 5 grados de rojo (tope en 5 veces) sin modificar el orden
 */
function obtenerEstiloGradoPareja(vecesPareja) {
    const grado = Math.min(Math.max(parseInt(vecesPareja, 10) || 0, 0), 5);
    if (grado <= 0) return '';

    const paletasRojo = {
        1: 'background-color: #fee2e2; color: #7f1d1d;',
        2: 'background-color: #fecaca; color: #7f1d1d; font-weight: 600;',
        3: 'background-color: #fca5a5; color: #450a0a; font-weight: 700;',
        4: 'background-color: #f87171; color: #ffffff; font-weight: 700;',
        5: 'background-color: #dc2626; color: #ffffff; font-weight: 800;'
    };

    return paletasRojo[grado] || '';
}

window.crearSelectHTML = function(id, cat, valorActual = "", placeholder = "ELEGIR") {
    if (typeof window.procesarHistorialAsignaciones === 'function' && (!window.historialPorHermanoRol || Object.keys(window.historialPorHermanoRol).length === 0)) {
        const rango = typeof window.obtenerRangoEstadisticasSeleccionado === 'function'
            ? window.obtenerRangoEstadisticasSeleccionado()
            : { desdeNum: null, hastaNum: null };
        window.procesarHistorialAsignaciones(rango.desdeNum, rango.hastaNum);
    }

    let aptos = window.obtenerOpcionesHermanos(cat);

    // Mapeo de categoría del select a clave del motor de historial
    const mapCatHistorial = {
        'pres': 'presi',
        'orac': 'oraciones',
        'disc': 'discurso',
        'perlas': 'perlas',
        'lec': 'lectura',
        'smm': 'smm',
        'nvc': 'nvc',
        'eb': 'estudioBiblico',
        'lectorL': 'lectorLibro',
        'presPub': 'presiDom',
        'lectorW': 'lectorAtalaya'
    };

    const claveMotor = mapCatHistorial[cat] || cat;
    if (typeof window.obtenerSugeridosPorRol === 'function') {
        aptos = window.obtenerSugeridosPorRol(claveMotor, aptos);
    }

    const conteoActivo = {};
    if (Array.isArray(window.programaMes)) {
        const sumar = (nombreRaw, cantidad = 1) => {
            const nomLimpio = window.fNom(nombreRaw);
            if (nomLimpio) {
                conteoActivo[nomLimpio] = (conteoActivo[nomLimpio] || 0) + cantidad;
            }
        };

        window.programaMes.forEach(sem => {
            if (!sem) return;

            // Presidencia y Repaso cuentan como 1 sola asignación si es la misma persona en la semana
            const nomPresi = window.fNom(sem.presidencia);
            const nomRepaso = window.fNom(sem.repaso);
            if (nomPresi && nomRepaso && nomPresi === nomRepaso) {
                sumar(nomPresi, 1);
            } else {
                sumar(sem.presidencia, 1);
                sumar(sem.repaso, 1);
            }

            // La oración final (y el resto de asignaciones) cuentan aparte
            const otrasPersonas = [
                sem.oracionIni, sem.oracionFin,
                sem.domPresi, sem.domLector, sem.asigViajanteEntreSemana,
                sem.asigViajanteDiscPub, sem.asigViajanteDiscFin, sem.asigConductorAtalaya,
                sem.asigOracionDomFin
            ];
            (sem.partes || []).forEach(p => {
                if (!p) return;
                otrasPersonas.push(p.asig, p.asigAyudante, p.asigB, p.asigBAyudante, p.asigC, p.asigCAyudante);
            });
            otrasPersonas.forEach(p => sumar(p, 1));
        });
    }

    const companeroActual = obtenerCompaneroAsignadoEnParte(id);
    const valorLimpio = window.fNom(valorActual) || (valorActual || '').trim();
    let options = `<option value="">-- ${escaparHTMLUI(placeholder)} --</option>`;

    const armarOpcion = (nombreCandidato, estaSeleccionado) => {
        const cantMes = conteoActivo[nombreCandidato] || 0;
        const badge = cantMes > 0 ? ` (⚠️ ${cantMes} asig.)` : '';
        const vecesPareja = companeroActual && typeof window.obtenerVecesPareja === 'function'
            ? window.obtenerVecesPareja(companeroActual, nombreCandidato)
            : 0;
        const estiloPareja = obtenerEstiloGradoPareja(vecesPareja);
        const styleAttr = estiloPareja ? ` style="${estiloPareja}"` : '';
        const sel = estaSeleccionado ? ' selected' : '';
        return `<option value="${escaparHTMLUI(nombreCandidato)}"${styleAttr}${sel}>${escaparHTMLUI(nombreCandidato)}${badge}</option>`;
    };

    const estaEnAptos = aptos.some(h => h.nombre === valorLimpio);
    if (valorLimpio && !estaEnAptos) {
        options += armarOpcion(valorLimpio, true);
    }

    aptos.forEach(h => {
        options += armarOpcion(h.nombre, h.nombre === valorLimpio);
    });

    const asignacionesActual = valorLimpio ? (conteoActivo[valorLimpio] || 0) : 0;

    let bgClase = "bg-transparent text-amber-900 border-slate-300";
    if (valorLimpio && asignacionesActual > 1) {
        bgClase = "bg-amber-200 text-amber-950 font-black border-2 border-amber-500 shadow-sm";
    } else if (valorLimpio && asignacionesActual === 1) {
        bgClase = "bg-emerald-50 text-emerald-950 font-bold border-slate-300";
    }

    return `<select id="${escaparHTMLUI(id)}" class="select-asig flex-1 text-xs py-1 px-1 rounded outline-none focus:ring-1 focus:ring-amber-500 transition-colors ${bgClase}" onchange="guardarAsignacionSemana('${escaparJSStringUI(id)}')">${options}</select>`;
};

window.crearBotonWhatsAppHTML = function(nombreHermano, nombreAyudante = "", intervencion = "", sala = "Sala Principal") {
    if (!nombreHermano || !String(nombreHermano).trim()) return '';
    const semanas = Array.isArray(window.programaMes) ? window.programaMes : [];
    const idx = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;
    const sem = semanas[idx];
    const fechaSemana = sem ? (sem.semana || '') : '';

    const hTit = escaparJSStringUI(nombreHermano);
    const hAyu = escaparJSStringUI(nombreAyudante);
    const intTxt = escaparJSStringUI(intervencion);
    const fSem = escaparJSStringUI(fechaSemana);
    const salaTxt = escaparJSStringUI(sala);

    return `
        <button type="button" onclick="enviarWhatsAppAsignacion('${hTit}', '${hAyu}', '${fSem}', '${intTxt}', '${salaTxt}')" 
                class="no-print ml-1 text-emerald-600 hover:text-emerald-800 transition inline-flex items-center shrink-0" 
                title="Enviar S-89 por WhatsApp">
            <i class="fa-brands fa-whatsapp text-base"></i>
        </button>
    `;
};
