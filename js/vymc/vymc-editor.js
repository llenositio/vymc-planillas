/* HELPER DE PERMISOS DE EDICIÓN VyMC */
function puedeEditarPlanillaVyMC() {
    return ['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual);
}

function escaparAtributoHTML(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function mostrarAvisoAsignacion(mensaje, tipo = 'warning') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensaje, tipo);
    } else {
        alert(mensaje);
    }
}

function sincronizarTiempoRealPlanilla() {
    if (typeof window.recalcularHistorialEnTiempoReal === 'function') {
        window.recalcularHistorialEnTiempoReal(false);
    }
}

function normalizarTextoVyMC(valor) {
    return String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Normalizador centralizado de partes de VyMC para evitar criterios dispares
 * ante ediciones manuales, abreviaturas o errores de tipeo.
 */
function detectarTipoParteVyMC(parte = {}, numSalas = 1) {
    const seccion = normalizarTextoVyMC(parte.seccion || '');
    const titulo = normalizarTextoVyMC(parte.tit || '');
    const desc = normalizarTextoVyMC(parte.desc || parte.tipo || parte.detalle || '');
    const textoCompleto = `${titulo} ${desc}`.trim();

    const esEstudioBiblico =
        seccion === 'vida' &&
        (titulo.includes('estudio biblico') || textoCompleto.includes('estudio biblico de la congregacion'));

    let catSelect = 'nvc';
    if (seccion === 'tesoros') {
        if (titulo.startsWith('1.')) {
            catSelect = 'disc';
        } else if (titulo.startsWith('2.') || textoCompleto.includes('perlas escondidas')) {
            catSelect = 'perlas';
        } else if (
            titulo.startsWith('3.') ||
            textoCompleto.includes('lectura de la biblia') ||
            titulo.includes('lectura')
        ) {
            catSelect = 'lec';
        }
    } else if (seccion === 'maestros') {
        catSelect = 'smm';
    } else if (seccion === 'vida') {
        if (esEstudioBiblico) {
            catSelect = 'eb';
        } else if (
            /\bne+cesidad(?:es)?\s+l[ou]cal(?:es)?\b/.test(textoCompleto) ||
            /\bnec\.?\s*loc\.?\b/.test(textoCompleto) ||
            textoCompleto.includes('necesidades locales') ||
            textoCompleto.includes('necesidades lucales') ||
            textoCompleto.includes('nec loc') ||
            textoCompleto.includes('nec. loc')
        ) {
            catSelect = 'nvcNL';
        } else {
            catSelect = 'nvcC';
        }
    }

    const esLecturaBibliaSalas =
        seccion === 'tesoros' &&
        (numSalas || 1) > 1 &&
        (titulo.startsWith('3.') || titulo.includes('lectura'));

    const llevaAyudante = seccion === 'maestros' && !titulo.includes('discurso');

    return {
        catSelect,
        esEstudioBiblico,
        esLecturaBibliaSalas,
        llevaAyudante
    };
}

function limpiarTextoCandidatoEditor(valor) {
    if (!valor || typeof valor !== 'string') return '';
    return valor.split('(')[0].replace(/\s+/g, ' ').trim();
}

/**
 * Resuelve la identidad canónica de una asignación (por ID de hermano en window.listaHermanos
 * si existe, o por texto normalizado si es un nombre libre / viajante) para evitar
 * desfasajes cuando se edita el nombre de un hermano.
 */
function obtenerClaveIdentidadAsignacion(valor) {
    const limpio = limpiarTextoCandidatoEditor(String(valor ?? ''));
    if (!limpio) return '';

    const upper = limpio.toUpperCase();
    if (limpio.startsWith('--') || upper.includes('ELEGIR') || upper.includes('ASIGNAR')) {
        return '';
    }

    const lista = Array.isArray(window.listaHermanos) ? window.listaHermanos : [];
    const porId = lista.find((h) => h && h.id !== undefined && h.id !== null && String(h.id) === limpio);
    if (porId) {
        return `id:${String(porId.id)}`;
    }

    const target = limpio.toLowerCase();
    const porNombre = lista.find(
        (h) => h && limpiarTextoCandidatoEditor(h.nombre || '').toLowerCase() === target
    );
    if (porNombre && porNombre.id !== undefined && porNombre.id !== null) {
        return `id:${String(porNombre.id)}`;
    }

    return `nom:${target}`;
}

function obtenerValorAsignacionPorId(sem, idSelect) {
    if (!sem) return '';
    if (idSelect === 'sel-presidencia') return sem.presidencia || '';
    if (idSelect === 'sel-oracionIni') return sem.oracionIni || '';
    if (idSelect === 'sel-repaso') return sem.repaso || '';
    if (idSelect === 'sel-oracionFin') return sem.oracionFin || '';
    if (idSelect === 'sel-domPresi') return sem.domPresi || '';
    if (idSelect === 'sel-domLector') return sem.domLector || '';
    if (idSelect === 'sel-conductorAtalaya') return sem.asigConductorAtalaya || '';
    if (idSelect === 'sel-oracionDomFin') return sem.asigOracionDomFin || '';
    if (idSelect.startsWith('sel-parte-ayu-')) {
        const idx = parseInt(idSelect.replace('sel-parte-ayu-', ''), 10);
        return sem.partes?.[idx]?.asigAyudante || '';
    }
    if (idSelect.startsWith('sel-parteB-ayu-')) {
        const idx = parseInt(idSelect.replace('sel-parteB-ayu-', ''), 10);
        return sem.partes?.[idx]?.asigBAyudante || '';
    }
    if (idSelect.startsWith('sel-parteC-ayu-')) {
        const idx = parseInt(idSelect.replace('sel-parteC-ayu-', ''), 10);
        return sem.partes?.[idx]?.asigCAyudante || '';
    }
    if (idSelect.startsWith('sel-parteB-')) {
        const idx = parseInt(idSelect.replace('sel-parteB-', ''), 10);
        return sem.partes?.[idx]?.asigB || '';
    }
    if (idSelect.startsWith('sel-parteC-')) {
        const idx = parseInt(idSelect.replace('sel-parteC-', ''), 10);
        return sem.partes?.[idx]?.asigC || '';
    }
    if (idSelect.startsWith('sel-parte-')) {
        const idx = parseInt(idSelect.replace('sel-parte-', ''), 10);
        return sem.partes?.[idx]?.asig || '';
    }
    return '';
}

function extraerIndiceParteDeSelect(idSelect) {
    const match = String(idSelect || '').match(/^sel-parte[BC]?(?:-ayu)?-(\d+)$/);
    return match ? parseInt(match[1], 10) : null;
}

function esRolAgrupadoPresidencia(idSelect) {
    return idSelect === 'sel-presidencia' || idSelect === 'sel-repaso';
}

function duplicadoEnMismaParte(sem, idSelectExcluido, candidato) {
    const claveCandidata = obtenerClaveIdentidadAsignacion(candidato);
    const parteIdx = extraerIndiceParteDeSelect(idSelectExcluido);
    if (!sem || !claveCandidata || parteIdx === null) return false;

    const p = sem.partes?.[parteIdx];
    if (!p) return false;

    const slotsMismaParte = [
        { id: `sel-parte-${parteIdx}`, val: p.asig },
        { id: `sel-parte-ayu-${parteIdx}`, val: p.asigAyudante },
        { id: `sel-parteB-${parteIdx}`, val: p.asigB },
        { id: `sel-parteB-ayu-${parteIdx}`, val: p.asigBAyudante },
        { id: `sel-parteC-${parteIdx}`, val: p.asigC },
        { id: `sel-parteC-ayu-${parteIdx}`, val: p.asigCAyudante }
    ];

    return slotsMismaParte.some(
        (s) => s.id !== idSelectExcluido && obtenerClaveIdentidadAsignacion(s.val) === claveCandidata
    );
}

function asignadoEnOtroLugarDelMes(idSelectExcluido, candidato) {
    const claveCandidata = obtenerClaveIdentidadAsignacion(candidato);
    const semanas = Array.isArray(window.programaMes) ? window.programaMes : [];
    const idxSemanaActual = window.semanaActivaIdx;
    if (!claveCandidata || semanas.length === 0) return false;

    const mismoGrupoPresidencia = (idxSem, idSlot) =>
        idxSem === idxSemanaActual &&
        esRolAgrupadoPresidencia(idSelectExcluido) &&
        esRolAgrupadoPresidencia(idSlot);

    return semanas.some((sem, idxSem) => {
        if (!sem) return false;

        const slotsGenerales = [
            { id: 'sel-presidencia', val: sem.presidencia },
            { id: 'sel-oracionIni', val: sem.oracionIni },
            { id: 'sel-repaso', val: sem.repaso },
            { id: 'sel-oracionFin', val: sem.oracionFin },
            { id: 'sel-domPresi', val: sem.domPresi },
            { id: 'sel-domLector', val: sem.domLector },
            { id: 'sel-conductorAtalaya', val: sem.asigConductorAtalaya },
            { id: 'sel-oracionDomFin', val: sem.asigOracionDomFin }
        ];

        const chocaEnGeneral = slotsGenerales.some((s) => {
            const esElMismoSlot = idxSem === idxSemanaActual && s.id === idSelectExcluido;
            if (esElMismoSlot || mismoGrupoPresidencia(idxSem, s.id)) return false;
            return obtenerClaveIdentidadAsignacion(s.val) === claveCandidata;
        });
        if (chocaEnGeneral) return true;

        return (sem.partes || []).some((p, pIdx) => {
            if (!p) return false;
            const vals = [
                { id: `sel-parte-${pIdx}`, val: p.asig },
                { id: `sel-parte-ayu-${pIdx}`, val: p.asigAyudante },
                { id: `sel-parteB-${pIdx}`, val: p.asigB },
                { id: `sel-parteB-ayu-${pIdx}`, val: p.asigBAyudante },
                { id: `sel-parteC-${pIdx}`, val: p.asigC },
                { id: `sel-parteC-ayu-${pIdx}`, val: p.asigCAyudante }
            ];
            return vals.some((v) => {
                const esElMismoSlot = idxSem === idxSemanaActual && v.id === idSelectExcluido;
                if (esElMismoSlot) return false;
                return obtenerClaveIdentidadAsignacion(v.val) === claveCandidata;
            });
        });
    });
}

/* SELECTOR DE MESES PUBLICADOS EN TABLERO (NOMBRE Y AÑO EXPLÍCITOS) */
let mesesDisponiblesTableroVyMC = [];
let popoverMesesTableroAbierto = false;

function obtenerCandidatosMesesTablero() {
    const candidatos = new Set();

    const mesActualInput = (document.getElementById('inputNombreMes')?.value || '').trim().toUpperCase();
    const mesActualGlobal = String(window.nombreMesGlobal || '').trim().toUpperCase();
    if (mesActualInput && mesActualInput !== 'ACTUAL') candidatos.add(mesActualInput);
    if (mesActualGlobal && mesActualGlobal !== 'ACTUAL') candidatos.add(mesActualGlobal);

    (mesesDisponiblesTableroVyMC || []).forEach((m) => {
        const lim = String(m || '').trim().toUpperCase();
        if (lim) candidatos.add(lim);
    });

    (window.historialAsignaciones || []).forEach((p) => {
        const lim = String(p?.mes_ano || '').trim().toUpperCase();
        if (lim) candidatos.add(lim);
    });

    (window.mesesPublicadosTableroVyMC || []).forEach((m) => {
        const lim = String(m || '').trim().toUpperCase();
        if (lim) candidatos.add(lim);
    });

    return Array.from(candidatos).sort((a, b) => {
        const numA = typeof window.parsearMesAnoANumero === 'function' ? (window.parsearMesAnoANumero(a) || 0) : 0;
        const numB = typeof window.parsearMesAnoANumero === 'function' ? (window.parsearMesAnoANumero(b) || 0) : 0;
        if (numA && numB && numA !== numB) return numA - numB;
        return a.localeCompare(b, 'es');
    });
}

async function cargarMesesDisponiblesDesdePlanillas() {
    const congId = window.congregacionIdActual || window.congregacionActual?.id;
    const sb = window.db || window.supabaseClient;
    if (!congId || !sb) return [];

    const { data, error } = await sb
        .from('planillas')
        .select('mes_ano')
        .eq('congregacion_id', congId);

    if (!error && Array.isArray(data)) {
        mesesDisponiblesTableroVyMC = data
            .map((r) => String(r.mes_ano || '').trim().toUpperCase())
            .filter(Boolean);
    }
    return obtenerCandidatosMesesTablero();
}

function asegurarContenedorSelectorMesesTablero() {
    let wrap = document.getElementById('vymc-tablero-meses-control');
    if (wrap) return wrap;

    const btnGuardar = document.querySelector("button[onclick*='guardarMesManual']");
    const btnImprimir = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Imprimir')
    );
    const inputMes = document.getElementById('inputNombreMes');

    wrap = document.createElement('div');
    wrap.id = 'vymc-tablero-meses-control';
    wrap.className = 'relative inline-flex items-center';

    if (btnGuardar && btnGuardar.parentElement) {
        btnGuardar.parentElement.appendChild(wrap);
        return wrap;
    }

    if (btnImprimir && btnImprimir.parentElement) {
        btnImprimir.parentElement.appendChild(wrap);
        return wrap;
    }

    const ancla = inputMes?.closest('.flex, .grid, div');
    if (ancla && ancla.parentElement) {
        ancla.parentElement.appendChild(wrap);
        return wrap;
    }

    return null;
}

window.refrescarSelectorMesesTableroVyMC = async function() {
    const wrap = asegurarContenedorSelectorMesesTablero();
    if (!wrap) return;

    const puedeEditar = puedeEditarPlanillaVyMC();
    if (!puedeEditar) {
        popoverMesesTableroAbierto = false;
        wrap.innerHTML = '';
        return;
    }

    const seleccionados = Array.isArray(window.mesesPublicadosTableroVyMC)
        ? window.mesesPublicadosTableroVyMC.map((m) => String(m || '').trim().toUpperCase()).filter(Boolean)
        : [];

    const disponibles = await cargarMesesDisponiblesDesdePlanillas();

    const resumenBoton = seleccionados.length > 0
        ? `Tablero: ${seleccionados.join(' · ')}`
        : 'Tablero: Ningún mes';

    const popoverHtml = popoverMesesTableroAbierto
        ? `
            <div id="vymc-tablero-meses-popover"
                class="fixed left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 top-36 w-[min(22rem,calc(100vw-2rem))] bg-white border border-slate-300 rounded-2xl shadow-2xl p-4 z-50 space-y-3">
                <div class="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span class="text-xs font-black text-slate-900 uppercase tracking-wide">
                        Meses en Tablero de Anuncios
                    </span>
                    <button type="button" id="btn-cerrar-popover-meses"
                        class="text-slate-400 hover:text-slate-700 text-xs font-bold px-2 py-0.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                        ✕
                    </button>
                </div>
                <p class="text-[11px] text-slate-500 leading-snug">
                    Marcá el mes y año exacto que querés mostrar en el Tablero:
                </p>
                <div id="vymc-lista-checks-meses" class="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                    ${
                        disponibles.length > 0
                            ? disponibles.map((mesLabel) => {
                                const checked = seleccionados.includes(mesLabel) ? 'checked' : '';
                                return `
                                    <label class="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-amber-50/70 cursor-pointer text-xs font-bold text-slate-800 transition">
                                        <input type="checkbox" value="${escaparAtributoHTML(mesLabel)}" ${checked}
                                            class="chk-mes-tablero w-4 h-4 rounded text-amber-600 cursor-pointer shrink-0" />
                                        <span class="truncate">${escaparAtributoHTML(mesLabel)}</span>
                                    </label>
                                `;
                            }).join('')
                            : `<div class="text-xs text-slate-500 py-4 text-center">
                                Guardá o seleccioná un mes/año (ej. <b>DICIEMBRE 2026</b>) para mostrarlo.
                               </div>`
                    }
                </div>
                <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button type="button" id="btn-limpiar-meses-tablero"
                        class="text-[11px] font-bold text-slate-500 hover:text-rose-600 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 transition cursor-pointer">
                        Quitar todos
                    </button>
                    <button type="button" id="btn-aplicar-meses-tablero"
                        class="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition cursor-pointer">
                        Guardar en Tablero
                    </button>
                </div>
            </div>
        `
        : '';

    wrap.innerHTML = `
        <button type="button" id="btn-toggle-meses-tablero"
            class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition shadow-xs cursor-pointer ${
                seleccionados.length > 0
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300'
                    : 'bg-amber-600 hover:bg-amber-700 text-white border-amber-700'
            }"
            title="Elegir qué meses (mes y año) se muestran en el Tablero de Anuncios">
            <i class="fa-solid fa-bullhorn ${seleccionados.length > 0 ? 'text-amber-600' : 'text-white'}"></i>
            <span class="max-w-[210px] truncate">${escaparAtributoHTML(resumenBoton)}</span>
            <i class="fa-solid fa-chevron-down text-[10px] opacity-80"></i>
        </button>
        ${popoverHtml}
    `;

    document.getElementById('btn-toggle-meses-tablero')?.addEventListener('click', (e) => {
        e.stopPropagation();
        popoverMesesTableroAbierto = !popoverMesesTableroAbierto;
        window.refrescarSelectorMesesTableroVyMC();
    });

    document.getElementById('btn-cerrar-popover-meses')?.addEventListener('click', () => {
        popoverMesesTableroAbierto = false;
        window.refrescarSelectorMesesTableroVyMC();
    });

    document.getElementById('btn-limpiar-meses-tablero')?.addEventListener('click', () => {
        wrap.querySelectorAll('.chk-mes-tablero').forEach((chk) => {
            chk.checked = false;
        });
    });

    document.getElementById('btn-aplicar-meses-tablero')?.addEventListener('click', async () => {
        const elegidos = Array.from(wrap.querySelectorAll('.chk-mes-tablero:checked'))
            .map((chk) => String(chk.value || '').trim().toUpperCase())
            .filter(Boolean);

        const btnAplicar = document.getElementById('btn-aplicar-meses-tablero');
        if (btnAplicar) {
            btnAplicar.disabled = true;
            btnAplicar.textContent = 'Guardando...';
        }

        const ok = typeof window.guardarMesesPublicadosTableroVyMC === 'function'
            ? await window.guardarMesesPublicadosTableroVyMC(elegidos)
            : false;

        if (ok) {
            popoverMesesTableroAbierto = false;
            await window.refrescarSelectorMesesTableroVyMC();
        } else if (btnAplicar) {
            btnAplicar.disabled = false;
            btnAplicar.textContent = 'Guardar en Tablero';
        }
    });
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        window.refrescarSelectorMesesTableroVyMC();
    }, 300);

    document.addEventListener('click', (e) => {
        if (!popoverMesesTableroAbierto) return;
        const wrap = document.getElementById('vymc-tablero-meses-control');
        if (wrap && !wrap.contains(e.target)) {
            popoverMesesTableroAbierto = false;
            window.refrescarSelectorMesesTableroVyMC();
        }
    });
});

/* RENDERIZADO DE PLANILLA SEMANAL */
window.renderizarSelectorSemanas = function() {
    const contenedor = document.getElementById('selectorSemanas');
    if (!contenedor) return;
    contenedor.innerHTML = '';

    (window.programaMes || []).forEach((sem, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const activa = idx === window.semanaActivaIdx;
        btn.className = `px-3 py-1 rounded-md text-xs font-bold transition ${activa ? 'bg-amber-600 text-white shadow' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'}`;
        btn.innerText = `Sem ${idx + 1}${sem.semana && sem.semana !== 'FECHA' ? ': ' + sem.semana : ''}`;
        btn.onclick = () => window.cargarSemanaEnPlanilla(idx);
        contenedor.appendChild(btn);
    });
};

window.cargarSemanaEnPlanilla = function(idx) {
    if (!Array.isArray(window.programaMes) || !window.programaMes[idx]) return;
    window.semanaActivaIdx = idx;
    const sem = window.programaMes[idx];
    if (!Array.isArray(sem.canciones)) sem.canciones = ["", "", ""];
    if (!Array.isArray(sem.partes)) sem.partes = [];

    if (typeof window.sincronizarSelectMesVyMC === 'function') {
        window.sincronizarSelectMesVyMC();
    }
    sincronizarTiempoRealPlanilla();

    const puedeEditar = puedeEditarPlanillaVyMC();
    const ceAttr = puedeEditar ? 'true' : 'false';
    const disAttr = puedeEditar ? '' : 'disabled';

    window.renderizarSelectorSemanas();

    const radios = document.getElementsByName('tipoSemana');
    radios.forEach(r => {
        r.checked = (r.value === sem.tipoSemana);
        r.disabled = !puedeEditar;
    });

    const selSalas = document.getElementById('selectNumSalas');
    if (selSalas) {
        selSalas.value = sem.numSalas || 1;
        selSalas.disabled = !puedeEditar;
    }

    const banner = document.getElementById('bannerEventoEspecial');
    const tabla = document.getElementById('tablaPlanillaCompleta');

    if (sem.tipoSemana === 'asamblea' || sem.tipoSemana === 'conmemoracion') {
        if (banner) {
            banner.classList.remove('hidden');
            if (sem.tipoSemana === 'asamblea') {
                banner.className = "mb-4 p-8 rounded-xl text-center font-black text-xl bg-red-100 text-red-900 border-2 border-red-300 uppercase tracking-wider";
                banner.innerHTML = `<i class="fa-solid fa-building-columns text-3xl block mb-2"></i> Semana de Asamblea Regional o de Circuito<br><span class="text-sm font-semibold">No se celebran reuniones entre semana ni de fin de semana en el Salón del Reino.</span>`;
            } else {
                banner.className = "mb-4 p-8 rounded-xl text-center font-black text-xl bg-purple-100 text-purple-900 border-2 border-purple-300 uppercase tracking-wider";
                banner.innerHTML = `<i class="fa-solid fa-wine-glass text-3xl block mb-2"></i> Semana de la Conmemoración de la Muerte de Cristo<br><span class="text-sm font-semibold">Programa especial de la Conmemoración.</span>`;
            }
        }
        if (tabla) tabla.classList.add('hidden');
        return;
    } else {
        if (banner) banner.classList.add('hidden');
        if (tabla) tabla.classList.remove('hidden');
    }

    const thead = document.getElementById('cabeceraTablaPlanilla');
    const tbody = document.getElementById('cuerpoTablaPlanilla');
    if (!thead || !tbody) return;

    thead.innerHTML = `
        <tr>
            <th colspan="11" class="py-1.5 text-center bg-slate-100 border-b-2 border-slate-900 font-black text-xs sm:text-sm text-slate-900">
                Semana del <span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoSemana('semana', this.innerText)" class="editable-field uppercase">${sem.semana || ''}</span> , 
                <span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoSemana('lectura', this.innerText)" class="editable-field uppercase">${sem.lectura || ''}</span>
            </th>
        </tr>
    `;

    let filasHTML = '';

    // 1. FILAS SUPERIORES: CANCIÓN 1 Y PRESIDENCIA / ORACIÓN INICIAL
    filasHTML += `
        <tr>
            <td class="c-tiempo">1 min</td>
            <td class="font-medium" colspan="2">
                Canción N° <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.canciones[0] || '')}" onchange="actualizarCancion(0, this.value)">. Presidencia: Palabras de introducción.
            </td>
            <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                <div class="flex items-center justify-center gap-1">
                    ${crearSelectHTML('sel-presidencia', 'pres', sem.presidencia)}
                    ${crearBotonWhatsAppHTML(sem.presidencia, '', 'Presidencia de la reunión')}
                </div>
            </td>
            <td class="text-center no-print"></td>
        </tr>
        <tr>
            <td class="c-tiempo"></td>
            <td class="font-medium" colspan="2">Oración</td>
            <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                <div class="flex items-center justify-center gap-1">
                    ${crearSelectHTML('sel-oracionIni', 'orac', sem.oracionIni)}
                    ${crearBotonWhatsAppHTML(sem.oracionIni, '', 'Oración inicial')}
                </div>
            </td>
            <td class="text-center no-print"></td>
        </tr>
    `;

    let tesorosRenderizado = false;
    let maestrosRenderizado = false;
    let vidaRenderizado = false;

    const numSalas = sem.numSalas || 1;

    sem.partes.forEach((parte, pIdx) => {
        const { catSelect, esEstudioBiblico, esLecturaBibliaSalas, llevaAyudante } =
            detectarTipoParteVyMC(parte, numSalas);

        // En semana de Visita del Viajante se omite el Estudio Bíblico de la Congregación
        if (sem.tipoSemana === 'viajante' && esEstudioBiblico) {
            return;
        }

        if (parte.seccion === 'tesoros' && !tesorosRenderizado) {
            filasHTML += `
                <tr>
                    <th class="bg-tesoros text-white c-tiempo"><i class="fa-solid fa-gem text-xs"></i></th>
                    <th colspan="9" class="bg-tesoros text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Tesoros de la Biblia</th>
                    <th class="bg-tesoros text-white text-center no-print">
                        ${puedeEditar ? `<button type="button" onclick="agregarParteSeccion('tesoros')" class="text-white hover:text-amber-300 text-xs" title="Agregar parte"><i class="fa-solid fa-plus"></i></button>` : ''}
                    </th>
                </tr>
            `;
            tesorosRenderizado = true;
        }

        if (parte.seccion === 'maestros' && !maestrosRenderizado) {
            let subcabeceraSalas = '';
            if (numSalas === 1) {
                subcabeceraSalas = `<th colspan="7" class="bg-maestros text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Seamos mejores maestros</th>`;
            } else if (numSalas === 2) {
                subcabeceraSalas = `
                    <th colspan="2" class="bg-maestros text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Seamos mejores maestros</th>
                    <th colspan="4" class="bg-amber-800 text-white py-1 text-center text-[10px] font-bold uppercase border-l border-amber-500">Sala Principal</th>
                    <th colspan="3" class="bg-amber-900 text-white py-1 text-center text-[10px] font-bold uppercase border-l border-amber-500">Sala B</th>
                `;
            } else if (numSalas === 3) {
                subcabeceraSalas = `
                    <th colspan="2" class="bg-maestros text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Seamos mejores maestros</th>
                    <th colspan="3" class="bg-amber-800 text-white py-1 text-center text-[10px] font-bold uppercase border-l border-amber-500">Sala A</th>
                    <th colspan="2" class="bg-amber-900 text-white py-1 text-center text-[10px] font-bold uppercase border-l border-amber-500">Sala B</th>
                    <th colspan="2" class="bg-amber-950 text-white py-1 text-center text-[10px] font-bold uppercase border-l border-amber-500">Sala C</th>
                `;
            }

            if (numSalas === 1) {
                filasHTML += `
                    <tr>
                        <th class="bg-maestros text-white c-tiempo"><i class="fa-solid fa-wheat-awn text-xs"></i></th>
                        <th colspan="9" class="bg-maestros text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Seamos mejores maestros</th>
                        <th class="bg-maestros text-white text-center no-print">
                            ${puedeEditar ? `<button type="button" onclick="agregarParteSeccion('maestros')" class="text-white hover:text-amber-300 text-xs" title="Agregar parte"><i class="fa-solid fa-plus"></i></button>` : ''}
                        </th>
                    </tr>
                `;
            } else {
                filasHTML += `
                    <tr>
                        <th class="bg-maestros text-white c-tiempo"><i class="fa-solid fa-wheat-awn text-xs"></i></th>
                        ${subcabeceraSalas}
                        <th class="bg-maestros text-white text-center no-print">
                            ${puedeEditar ? `<button type="button" onclick="agregarParteSeccion('maestros')" class="text-white hover:text-amber-300 text-xs" title="Agregar parte"><i class="fa-solid fa-plus"></i></button>` : ''}
                        </th>
                    </tr>
                `;
            }
            maestrosRenderizado = true;
        }

        if (parte.seccion === 'vida' && !vidaRenderizado) {
            filasHTML += `
                <tr>
                    <th class="bg-vida text-white c-tiempo py-1">
                        <img src="Oveja.png" class="w-4 h-4 mx-auto object-contain" alt="Oveja">
                    </th>
                    <th colspan="9" class="bg-vida text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Nuestra vida cristiana</th>
                    <th class="bg-vida text-white text-center no-print">
                        ${puedeEditar ? `<button type="button" onclick="agregarParteSeccion('vida')" class="text-white hover:text-amber-300 text-xs" title="Agregar parte"><i class="fa-solid fa-plus"></i></button>` : ''}
                    </th>
                </tr>
                <tr>
                    <td class="px-2 font-bold" colspan="10">
                        Canción Nº: <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.canciones[1] || '')}" onchange="actualizarCancion(1, this.value)">
                    </td>
                    <td class="no-print"></td>
                </tr>
            `;
            vidaRenderizado = true;
        }

        let celdasAsignacionHTML = '';

        if (esEstudioBiblico) {
            celdasAsignacionHTML = `
                <td colspan="4" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs border-r border-slate-300">
                    <div class="flex items-center justify-center gap-1 px-1">
                        <span class="font-bold text-slate-700 normal-case shrink-0">Conductor:</span>
                        ${crearSelectHTML(`sel-parte-${pIdx}`, 'eb', parte.asig, 'Conductor')}
                        ${crearBotonWhatsAppHTML(parte.asig, '', 'Conductor Estudio Bíblico de la Congregación')}
                    </div>
                </td>
                <td colspan="3" class="font-black uppercase text-amber-950 bg-amber-100/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1 px-1">
                        <span class="font-bold text-slate-700 normal-case shrink-0">Lector:</span>
                        ${crearSelectHTML(`sel-parte-ayu-${pIdx}`, 'lectorL', parte.asigAyudante, 'Lector')}
                        ${crearBotonWhatsAppHTML(parte.asigAyudante, '', 'Lector Estudio Bíblico de la Congregación')}
                    </div>
                </td>
            `;
        } else if (esLecturaBibliaSalas) {
            if (numSalas === 2) {
                celdasAsignacionHTML = `
                    <td colspan="4" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs border-r border-slate-300">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parte-${pIdx}`, catSelect, parte.asig, 'Lector A')}
                            ${crearBotonWhatsAppHTML(parte.asig, '', parte.tit, 'Sala Principal')}
                        </div>
                    </td>
                    <td colspan="3" class="font-black uppercase text-amber-950 bg-amber-100/50 text-center text-xs">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parteB-${pIdx}`, catSelect, parte.asigB, 'Lector B')}
                            ${crearBotonWhatsAppHTML(parte.asigB, '', parte.tit, 'Sala Auxiliar B')}
                        </div>
                    </td>
                `;
            } else {
                celdasAsignacionHTML = `
                    <td colspan="3" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs border-r border-slate-300">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parte-${pIdx}`, catSelect, parte.asig, 'Lec. A')}
                            ${crearBotonWhatsAppHTML(parte.asig, '', parte.tit, 'Sala Principal')}
                        </div>
                    </td>
                    <td colspan="2" class="font-black uppercase text-amber-950 bg-amber-100/50 text-center text-xs border-r border-slate-300">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parteB-${pIdx}`, catSelect, parte.asigB, 'Lec. B')}
                            ${crearBotonWhatsAppHTML(parte.asigB, '', parte.tit, 'Sala Auxiliar B')}
                        </div>
                    </td>
                    <td colspan="2" class="font-black uppercase text-amber-950 bg-amber-200/50 text-center text-xs">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parteC-${pIdx}`, catSelect, parte.asigC, 'Lec. C')}
                            ${crearBotonWhatsAppHTML(parte.asigC, '', parte.tit, 'Sala Auxiliar C')}
                        </div>
                    </td>
                `;
            }
        } else if (parte.seccion === 'maestros' && numSalas > 1) {
            if (numSalas === 2) {
                celdasAsignacionHTML = `
                    <td colspan="4" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs border-r border-slate-300">
                        <div class="flex flex-col gap-0.5">
                            <div class="flex items-center justify-center gap-0.5">
                                ${crearSelectHTML(`sel-parte-${pIdx}`, catSelect, parte.asig, 'Titular A')}
                                ${crearBotonWhatsAppHTML(parte.asig, parte.asigAyudante, parte.tit, 'Sala Principal')}
                            </div>
                            ${llevaAyudante ? `
                            <div class="flex items-center justify-center gap-0.5 border-t border-slate-200 pt-0.5">
                                ${crearSelectHTML(`sel-parte-ayu-${pIdx}`, 'smmA', parte.asigAyudante, 'Ayud. A')}
                                ${crearBotonWhatsAppHTML(parte.asigAyudante, parte.asig, 'Ayudante en: ' + (parte.tit || ''), 'Sala Principal')}
                            </div>` : ''}
                        </div>
                    </td>
                    <td colspan="3" class="font-black uppercase text-amber-950 bg-amber-100/50 text-center text-xs">
                        <div class="flex flex-col gap-0.5">
                            <div class="flex items-center justify-center gap-0.5">
                                ${crearSelectHTML(`sel-parteB-${pIdx}`, catSelect, parte.asigB, 'Titular B')}
                                ${crearBotonWhatsAppHTML(parte.asigB, parte.asigBAyudante, parte.tit, 'Sala Auxiliar B')}
                            </div>
                            ${llevaAyudante ? `
                            <div class="flex items-center justify-center gap-0.5 border-t border-slate-200 pt-0.5">
                                ${crearSelectHTML(`sel-parteB-ayu-${pIdx}`, 'smmA', parte.asigBAyudante, 'Ayud. B')}
                                ${crearBotonWhatsAppHTML(parte.asigBAyudante, parte.asigB, 'Ayudante en: ' + (parte.tit || ''), 'Sala Auxiliar B')}
                            </div>` : ''}
                        </div>
                    </td>
                `;
            } else if (numSalas === 3) {
                celdasAsignacionHTML = `
                    <td colspan="3" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs border-r border-slate-300">
                        <div class="flex flex-col gap-0.5">
                            <div class="flex items-center justify-center gap-0.5">
                                ${crearSelectHTML(`sel-parte-${pIdx}`, catSelect, parte.asig, 'Tit. A')}
                                ${crearBotonWhatsAppHTML(parte.asig, parte.asigAyudante, parte.tit, 'Sala Principal')}
                            </div>
                            ${llevaAyudante ? `
                            <div class="flex items-center justify-center gap-0.5 border-t border-slate-200 pt-0.5">
                                ${crearSelectHTML(`sel-parte-ayu-${pIdx}`, 'smmA', parte.asigAyudante, 'Ayu. A')}
                                ${crearBotonWhatsAppHTML(parte.asigAyudante, parte.asig, 'Ayudante en: ' + (parte.tit || ''), 'Sala Principal')}
                            </div>` : ''}
                        </div>
                    </td>
                    <td colspan="2" class="font-black uppercase text-amber-950 bg-amber-100/50 text-center text-xs border-r border-slate-300">
                        <div class="flex flex-col gap-0.5">
                            <div class="flex items-center justify-center gap-0.5">
                                ${crearSelectHTML(`sel-parteB-${pIdx}`, catSelect, parte.asigB, 'Tit. B')}
                                ${crearBotonWhatsAppHTML(parte.asigB, parte.asigBAyudante, parte.tit, 'Sala Auxiliar B')}
                            </div>
                            ${llevaAyudante ? `
                            <div class="flex items-center justify-center gap-0.5 border-t border-slate-200 pt-0.5">
                                ${crearSelectHTML(`sel-parteB-ayu-${pIdx}`, 'smmA', parte.asigBAyudante, 'Ayu. B')}
                                ${crearBotonWhatsAppHTML(parte.asigBAyudante, parte.asigB, 'Ayudante en: ' + (parte.tit || ''), 'Sala Auxiliar B')}
                            </div>` : ''}
                        </div>
                    </td>
                    <td colspan="2" class="font-black uppercase text-amber-950 bg-amber-200/50 text-center text-xs">
                        <div class="flex flex-col gap-0.5">
                            <div class="flex items-center justify-center gap-0.5">
                                ${crearSelectHTML(`sel-parteC-${pIdx}`, catSelect, parte.asigC, 'Tit. C')}
                                ${crearBotonWhatsAppHTML(parte.asigC, parte.asigCAyudante, parte.tit, 'Sala Auxiliar C')}
                            </div>
                            ${llevaAyudante ? `
                            <div class="flex items-center justify-center gap-0.5 border-t border-slate-200 pt-0.5">
                                ${crearSelectHTML(`sel-parteC-ayu-${pIdx}`, 'smmA', parte.asigCAyudante, 'Ayu. C')}
                                ${crearBotonWhatsAppHTML(parte.asigCAyudante, parte.asigC, 'Ayudante en: ' + (parte.tit || ''), 'Sala Auxiliar C')}
                            </div>` : ''}
                        </div>
                    </td>
                `;
            }
        } else {
            if (llevaAyudante) {
                celdasAsignacionHTML = `
                    <td colspan="4" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs border-r border-slate-300">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parte-${pIdx}`, catSelect, parte.asig, 'Estudiante')}
                            ${crearBotonWhatsAppHTML(parte.asig, parte.asigAyudante, parte.tit, 'Sala Principal')}
                        </div>
                    </td>
                    <td colspan="3" class="font-black uppercase text-amber-950 bg-amber-100/50 text-center text-xs">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parte-ayu-${pIdx}`, 'smmA', parte.asigAyudante, 'Ayudante')}
                            ${crearBotonWhatsAppHTML(parte.asigAyudante, parte.asig, 'Ayudante en: ' + (parte.tit || ''), 'Sala Principal')}
                        </div>
                    </td>
                `;
            } else {
                celdasAsignacionHTML = `
                    <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                        <div class="flex items-center justify-center gap-1">
                            ${crearSelectHTML(`sel-parte-${pIdx}`, catSelect, parte.asig)}
                            ${crearBotonWhatsAppHTML(parte.asig, '', parte.tit, 'Sala Principal')}
                        </div>
                    </td>
                `;
            }
        }

        filasHTML += `
            <tr>
                <td class="c-tiempo"><span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoParte(${pIdx}, 't', this.innerText)" class="editable-field">${parte.t || ''}</span></td>
                <td class="font-medium"><span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoParte(${pIdx}, 'tit', this.innerText)" class="editable-field">${parte.tit || ''}</span></td>
                <td class="text-slate-600"><span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoParte(${pIdx}, 'desc', this.innerText)" class="editable-field">${parte.desc || ''}</span></td>
                ${celdasAsignacionHTML}
                <td class="text-center no-print w-8">
                    ${puedeEditar ? `
                    <button type="button" onclick="eliminarParte(${pIdx})" class="text-rose-500 hover:text-rose-700 transition p-1" title="Eliminar esta fila">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>` : ''}
                </td>
            </tr>
        `;
    });

    // 3. FILAS INFERIORES + FIN DE SEMANA
    if (sem.tipoSemana === 'viajante') {
        const tiempoViajanteSem = sem.tiempoViajanteEntreSemana || '30 min';
        const temaViajanteSem = (!sem.temaViajanteEntreSemana || sem.temaViajanteEntreSemana === 'undefined') ? 'Título del discurso' : sem.temaViajanteEntreSemana;
        const temaDiscPub = (!sem.temaDiscPub || sem.temaDiscPub === 'undefined') ? 'Título del discurso' : sem.temaDiscPub;
        const temaDiscFin = (!sem.temaDiscFin || sem.temaDiscFin === 'undefined') ? 'Discurso final: Título del discurso' : sem.temaDiscFin;

        filasHTML += `
            <tr>
                <td class="c-tiempo">3 min</td>
                <td class="font-medium" colspan="2">Repaso de esta reunión y adelanto de la próxima.</td>
                <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-repaso', 'pres', sem.repaso)}
                        ${crearBotonWhatsAppHTML(sem.repaso, '', 'Repaso de la reunión')}
                    </div>
                </td>
                <td class="text-center no-print"></td>
            </tr>
            <tr class="bg-blue-50/50">
                <td class="c-tiempo font-bold text-blue-900">
                    <span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoSemana('tiempoViajanteEntreSemana', this.innerText)" class="editable-field">${tiempoViajanteSem}</span>
                </td>
                <td class="font-bold text-blue-900" colspan="2">
                    <span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoSemana('temaViajanteEntreSemana', this.innerText)" class="editable-field">${temaViajanteSem}</span>
                </td>
                <td colspan="7" class="font-bold text-blue-950 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        <input type="text" ${disAttr} style="text-transform: none;" class="input-inline w-full text-blue-950 font-bold text-xs" placeholder="Nombre y apellido" value="${escaparAtributoHTML(sem.asigViajanteEntreSemana || '')}" onchange="actualizarCampoSemana('asigViajanteEntreSemana', this.value)">
                        ${crearBotonWhatsAppHTML(sem.asigViajanteEntreSemana, '', temaViajanteSem)}
                    </div>
                </td>
                <td class="text-center no-print"></td>
            </tr>
            <tr>
                <td class="c-tiempo"></td>
                <td class="font-medium" colspan="2">
                    Canción Nº <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.canciones[2] || '')}" onchange="actualizarCancion(2, this.value)"> y oración:
                </td>
                <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-oracionFin', 'orac', sem.oracionFin)}
                        ${crearBotonWhatsAppHTML(sem.oracionFin, '', 'Oración final')}
                    </div>
                </td>
                <td class="text-center no-print"></td>
            </tr>
            <tr>
                <th class="bg-blue-700 text-white c-tiempo py-1">
                    <img src="Torre.png" class="w-4 h-4 mx-auto object-contain" alt="Torre">
                </th>
                <th colspan="9" class="bg-blue-700 text-white py-1 text-center text-xs font-extrabold uppercase tracking-wider">Reunión de fin de semana</th>
                <th class="bg-blue-700 text-white text-center no-print"></th>
            </tr>
            <tr class="bg-blue-50/30">
                <td class="px-2 font-bold py-1.5" colspan="3">
                    <div class="flex items-center flex-wrap gap-1">
                        <span>Domingo, presidencia, canción N°</span>
                        <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.cancionDomIni || '')}" onchange="actualizarCampoSemana('cancionDomIni', this.value)">
                        <span>y oración</span>
                    </div>
                </td>
                <td class="px-2 font-bold py-1.5" colspan="7">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-domPresi', 'presPub', sem.domPresi)}
                        ${crearBotonWhatsAppHTML(sem.domPresi, '', 'Presidencia Reunión Pública (Domingo)')}
                    </div>
                </td>
                <td class="no-print"></td>
            </tr>
            <tr class="bg-blue-50/30">
                <td class="c-tiempo font-bold text-blue-900">30 min</td>
                <td class="px-2 font-bold text-blue-900" colspan="2">
                    <span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoSemana('temaDiscPub', this.innerText)" class="editable-field">${temaDiscPub}</span>
                </td>
                <td colspan="7" class="font-bold text-blue-950 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        <input type="text" ${disAttr} style="text-transform: none;" class="input-inline w-full text-blue-950 font-bold text-xs" placeholder="Nombre y apellido" value="${escaparAtributoHTML(sem.asigViajanteDiscPub || '')}" onchange="actualizarCampoSemana('asigViajanteDiscPub', this.value)">
                        ${crearBotonWhatsAppHTML(sem.asigViajanteDiscPub, '', temaDiscPub)}
                    </div>
                </td>
                <td class="no-print"></td>
            </tr>
            <tr class="bg-blue-50/30">
                <td class="c-tiempo">3 min</td>
                <td class="px-2 font-medium" colspan="9">
                    Canción N° <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.cancionDomMid || '')}" onchange="actualizarCampoSemana('cancionDomMid', this.value)">
                </td>
                <td class="no-print"></td>
            </tr>
            <tr class="bg-blue-50/30">
                <td class="c-tiempo">30 min</td>
                <td class="px-2 font-medium" colspan="2">Estudio de la Biblia a través de la Revista La Atalaya</td>
                <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-conductorAtalaya', 'pres', sem.asigConductorAtalaya)}
                        ${crearBotonWhatsAppHTML(sem.asigConductorAtalaya, '', 'Conductor de La Atalaya')}
                    </div>
                </td>
                <td class="no-print"></td>
            </tr>
            <tr class="bg-blue-50/30">
                <td class="c-tiempo font-bold text-blue-900">30 min</td>
                <td class="px-2 font-bold text-blue-900" colspan="2">
                    <span contenteditable="${ceAttr}" onpaste="limpiarTextoPegado(event)" onblur="actualizarCampoSemana('temaDiscFin', this.innerText)" class="editable-field">${temaDiscFin}</span>
                </td>
                <td colspan="7" class="font-bold text-blue-950 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        <input type="text" ${disAttr} style="text-transform: none;" class="input-inline w-full text-blue-950 font-bold text-xs" placeholder="Nombre y apellido" value="${escaparAtributoHTML(sem.asigViajanteDiscFin || '')}" onchange="actualizarCampoSemana('asigViajanteDiscFin', this.value)">
                        ${crearBotonWhatsAppHTML(sem.asigViajanteDiscFin, '', temaDiscFin)}
                    </div>
                </td>
                <td class="no-print"></td>
            </tr>
            <tr class="bg-blue-50/30">
                <td class="c-tiempo">3 min</td>
                <td class="px-2 font-medium" colspan="2">
                    Canción Nº <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.cancionDomFin || '')}" onchange="actualizarCampoSemana('cancionDomFin', this.value)"> y oración
                </td>
                <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-oracionDomFin', 'orac', sem.asigOracionDomFin)}
                        <input type="text" ${disAttr} style="text-transform: none;" class="input-inline w-40 border-b border-slate-400 text-blue-950 font-bold text-xs" placeholder="O escribir nombre..." value="${escaparAtributoHTML(sem.asigOracionDomFin || '')}" onchange="actualizarCampoSemana('asigOracionDomFin', this.value)">
                        ${crearBotonWhatsAppHTML(sem.asigOracionDomFin, '', 'Oración final (Domingo)')}
                    </div>
                </td>
                <td class="no-print"></td>
            </tr>
        `;
    } else {
        filasHTML += `
            <tr>
                <td class="c-tiempo">3 min</td>
                <td class="font-medium" colspan="2">Repaso de esta reunión y adelanto de la próxima.</td>
                <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-repaso', 'pres', sem.repaso)}
                        ${crearBotonWhatsAppHTML(sem.repaso, '', 'Repaso de la reunión')}
                    </div>
                </td>
                <td class="text-center no-print"></td>
            </tr>
            <tr>
                <td class="c-tiempo"></td>
                <td class="font-medium" colspan="2">
                    Canción Nº <input type="text" ${disAttr} class="input-inline w-8 border-b border-slate-400" value="${escaparAtributoHTML(sem.canciones[2] || '')}" onchange="actualizarCancion(2, this.value)"> y oración:
                </td>
                <td colspan="7" class="font-black uppercase text-amber-950 bg-amber-50/50 text-center text-xs">
                    <div class="flex items-center justify-center gap-1">
                        ${crearSelectHTML('sel-oracionFin', 'orac', sem.oracionFin)}
                        ${crearBotonWhatsAppHTML(sem.oracionFin, '', 'Oración final')}
                    </div>
                </td>
                <td class="text-center no-print"></td>
            </tr>
            <tr class="border-t-2 border-slate-900 bg-slate-50/50">
                <td class="px-2 font-bold py-1.5" colspan="3">
                    <div class="flex items-center gap-1">
                        <span>Domingo, presidencia:</span>
                        ${crearSelectHTML('sel-domPresi', 'presPub', sem.domPresi)}
                        ${crearBotonWhatsAppHTML(sem.domPresi, '', 'Presidencia Reunión Pública (Domingo)')}
                    </div>
                </td>
                <td class="px-2 font-bold py-1.5" colspan="7">
                    <div class="flex items-center justify-end gap-1">
                        <span>Lector:</span>
                        ${crearSelectHTML('sel-domLector', 'lectorW', sem.domLector)}
                        ${crearBotonWhatsAppHTML(sem.domLector, '', 'Lector de La Atalaya (Domingo)')}
                    </div>
                </td>
                <td class="text-center no-print"></td>
            </tr>
        `;
    }

    tbody.innerHTML = filasHTML;

    if (!puedeEditar) {
        tbody.querySelectorAll('select').forEach(sel => {
            sel.disabled = true;
        });
    }
};

/* ACCIONES DE EDICIÓN */
window.actualizarCampoSemana = function(campo, valor) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem) return;
    sem[campo] = String(valor ?? '').trim();
    if (campo === 'semana') window.renderizarSelectorSemanas();
    sincronizarTiempoRealPlanilla();
    window.notificarYGuardarAutosave();
};

window.actualizarCancion = function(idxCancion, valor) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem) return;
    if (!Array.isArray(sem.canciones)) sem.canciones = ["", "", ""];
    sem.canciones[idxCancion] = String(valor ?? '').trim();
    window.notificarYGuardarAutosave();
};

window.actualizarCampoParte = function(idxParte, campo, valor) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem || !Array.isArray(sem.partes) || !sem.partes[idxParte]) return;
    sem.partes[idxParte][campo] = String(valor ?? '').trim();
    sincronizarTiempoRealPlanilla();
    if (campo === 'tit' || campo === 'desc') {
        window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    }
    window.notificarYGuardarAutosave();
};

window.guardarAsignacionSemana = function(idSelect) {
    if (!puedeEditarPlanillaVyMC()) return;
    const el = document.getElementById(idSelect);
    if (!el) return;
    const val = el.value;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem) return;

    const valorAnterior = obtenerValorAsignacionPorId(sem, idSelect);

    if (val && duplicadoEnMismaParte(sem, idSelect, val)) {
        el.value = valorAnterior;
        mostrarAvisoAsignacion(`"${val}" no puede figurar dos veces en la misma parte.`, 'warning');
        return;
    }

    const tieneOtraAsignacionEnMes = val && asignadoEnOtroLugarDelMes(idSelect, val);

    if (idSelect === 'sel-presidencia') sem.presidencia = val;
    else if (idSelect === 'sel-oracionIni') sem.oracionIni = val;
    else if (idSelect === 'sel-repaso') sem.repaso = val;
    else if (idSelect === 'sel-oracionFin') sem.oracionFin = val;
    else if (idSelect === 'sel-domPresi') sem.domPresi = val;
    else if (idSelect === 'sel-domLector') sem.domLector = val;
    else if (idSelect === 'sel-conductorAtalaya') sem.asigConductorAtalaya = val;
    else if (idSelect === 'sel-oracionDomFin') sem.asigOracionDomFin = val;
    else if (idSelect.startsWith('sel-parte-ayu-')) {
        const idx = parseInt(idSelect.replace('sel-parte-ayu-', ''), 10);
        if (sem.partes && sem.partes[idx]) sem.partes[idx].asigAyudante = val;
    } else if (idSelect.startsWith('sel-parteB-ayu-')) {
        const idx = parseInt(idSelect.replace('sel-parteB-ayu-', ''), 10);
        if (sem.partes && sem.partes[idx]) sem.partes[idx].asigBAyudante = val;
    } else if (idSelect.startsWith('sel-parteC-ayu-')) {
        const idx = parseInt(idSelect.replace('sel-parteC-ayu-', ''), 10);
        if (sem.partes && sem.partes[idx]) sem.partes[idx].asigCAyudante = val;
    } else if (idSelect.startsWith('sel-parteB-')) {
        const idx = parseInt(idSelect.replace('sel-parteB-', ''), 10);
        if (sem.partes && sem.partes[idx]) sem.partes[idx].asigB = val;
    } else if (idSelect.startsWith('sel-parteC-')) {
        const idx = parseInt(idSelect.replace('sel-parteC-', ''), 10);
        if (sem.partes && sem.partes[idx]) sem.partes[idx].asigC = val;
    } else if (idSelect.startsWith('sel-parte-')) {
        const idx = parseInt(idSelect.replace('sel-parte-', ''), 10);
        if (sem.partes && sem.partes[idx]) sem.partes[idx].asig = val;
    }

    sincronizarTiempoRealPlanilla();
    window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    window.notificarYGuardarAutosave();

    if (tieneOtraAsignacionEnMes) {
        mostrarAvisoAsignacion(`Aviso: "${val}" ya tiene otra asignación este mes.`, 'info');
    }
};

window.actualizarTipoSemana = function(nuevoTipo) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem) return;
    sem.tipoSemana = nuevoTipo;
    sincronizarTiempoRealPlanilla();
    window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    window.notificarYGuardarAutosave();
};

window.cambiarNumSalasSemana = function(num) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem) return;
    sem.numSalas = parseInt(num, 10) || 1;
    sincronizarTiempoRealPlanilla();
    window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    window.notificarYGuardarAutosave();
};

window.agregarParteSeccion = function(seccion) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem) return;
    if (!Array.isArray(sem.partes)) sem.partes = [];

    const nueva = {
        seccion: seccion,
        t: "5 min",
        tit: "Nueva intervención",
        desc: "Detalles",
        participantes: seccion === 'maestros' ? 2 : 1,
        asig: ""
    };

    const partes = sem.partes;

    if (seccion === 'vida') {
        const idxEstudio = partes.findIndex(p =>
            p.seccion === 'vida' && normalizarTextoVyMC(p.tit || '').includes('estudio biblico')
        );
        if (idxEstudio !== -1) {
            partes.splice(idxEstudio, 0, nueva);
            sincronizarTiempoRealPlanilla();
            window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
            window.notificarYGuardarAutosave();
            return;
        }
    }

    let ultimoIdxSeccion = -1;
    partes.forEach((p, idx) => {
        if (p.seccion === seccion) {
            ultimoIdxSeccion = idx;
        }
    });

    if (ultimoIdxSeccion !== -1) {
        partes.splice(ultimoIdxSeccion + 1, 0, nueva);
    } else {
        partes.push(nueva);
    }

    sincronizarTiempoRealPlanilla();
    window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    window.notificarYGuardarAutosave();
};

window.eliminarParte = function(idxParte) {
    if (!puedeEditarPlanillaVyMC()) return;
    const sem = window.programaMes[window.semanaActivaIdx];
    if (!sem || !Array.isArray(sem.partes)) return;
    sem.partes.splice(idxParte, 1);
    sincronizarTiempoRealPlanilla();
    window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    window.notificarYGuardarAutosave();
};

window.agregarNuevaSemana = function() {
    if (!puedeEditarPlanillaVyMC()) return;
    if (!Array.isArray(window.programaMes)) window.programaMes = [];
    window.programaMes.push(crearEstructuraSemanaEjemplo());
    window.semanaActivaIdx = window.programaMes.length - 1;
    sincronizarTiempoRealPlanilla();
    window.cargarSemanaEnPlanilla(window.semanaActivaIdx);
    window.notificarYGuardarAutosave();
};

window.eliminarSemanaActiva = function() {
    if (!puedeEditarPlanillaVyMC()) return;
    if (!Array.isArray(window.programaMes) || window.programaMes.length <= 1) {
        alert("Debe haber al menos una semana en el programa.");
        return;
    }
    if (confirm("¿Eliminar esta semana del programa?")) {
        window.programaMes.splice(window.semanaActivaIdx, 1);
        window.semanaActivaIdx = 0;
        sincronizarTiempoRealPlanilla();
        window.cargarSemanaEnPlanilla(0);
        window.notificarYGuardarAutosave();
    }
};

window.resetearPlanillaMes = function() {
    if (!puedeEditarPlanillaVyMC()) return;
    if (confirm("¿Restaurar la planilla mensual a sus valores por defecto?")) {
        inicializarMesDefault(4);
        window.semanaActivaIdx = 0;
        sincronizarTiempoRealPlanilla();
        window.cargarSemanaEnPlanilla(0);
        window.notificarYGuardarAutosave();
    }
};

window.guardarMesManual = function() {
    if (!puedeEditarPlanillaVyMC()) return;
    if (typeof window.sincronizarSelectMesVyMC === 'function') {
        window.sincronizarSelectMesVyMC();
    }
    const input = document.getElementById('inputNombreMes');
    if (input) window.nombreMesGlobal = input.value.trim().toUpperCase();
    sincronizarTiempoRealPlanilla();
    window.notificarYGuardarAutosave();
};

/* GUARDADO SILENCIOSO EN SUPABASE (INCLUYE SNAPSHOT PÚBLICO) */
let timeoutAutosave = null;
window.notificarYGuardarAutosave = async function() {
    if (!puedeEditarPlanillaVyMC()) return;
    if (timeoutAutosave) clearTimeout(timeoutAutosave);

    timeoutAutosave = setTimeout(async () => {
        if (typeof window.guardarPlanillaEnSupabase === 'function') {
            await window.guardarPlanillaEnSupabase();
        }
        if (typeof window.actualizarLinkPublico === 'function') {
            window.actualizarLinkPublico();
        }
    }, 600);
};
