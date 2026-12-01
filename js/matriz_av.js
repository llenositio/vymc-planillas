/**
 * Módulo unificado de Matriz de Elegibles Acomodadores / Audio y Video (hermanos_av)
 */

window.listaHermanosAV = window.listaHermanosAV || [];
window.listaHermanosGeneral = window.listaHermanosGeneral || [];

window.puestosConfigAV = window.puestosConfigAV || [
    { key: 'puerta', label: 'PUERTA', colorES: 'bg-emerald-800 text-white', colorFS: 'bg-emerald-700 text-white' },
    { key: 'aud1', label: 'AUD 1', colorES: 'bg-blue-800 text-white', colorFS: 'bg-blue-700 text-white' },
    { key: 'aud2', label: 'AUD 2', colorES: 'bg-teal-800 text-white', colorFS: 'bg-teal-700 text-white' },
    { key: 'mic1', label: 'MIC 1', colorES: 'bg-indigo-800 text-white', colorFS: 'bg-indigo-700 text-white' },
    { key: 'mic2', label: 'MIC 2', colorES: 'bg-purple-800 text-white', colorFS: 'bg-purple-700 text-white' },
    { key: 'audio', label: 'AUDIO', colorES: 'bg-amber-800 text-white', colorFS: 'bg-amber-700 text-white' },
    { key: 'video', label: 'VIDEO', colorES: 'bg-rose-800 text-white', colorFS: 'bg-rose-700 text-white' }
];

function obtenerIdCongregacionAV() {
    return window.congregacionIdActual || (window.congregacionActual ? window.congregacionActual.id : null);
}

function puedeEditarMatrizAV() {
    return ['super_admin', 'admin_congregacion', 'editor_av'].includes(window.rolUsuarioActual);
}

/**
 * Carga los elegibles de AV desde Supabase.
 * Carga varones por defecto e incluye a hermanas si están registradas en 'hermanos_av'.
 */
window.cargarElegiblesAVDesdeSupabase = async function() {
    const idCongre = obtenerIdCongregacionAV();
    if (!idCongre) {
        console.warn("No hay congregación seleccionada aún para AV.");
        return;
    }

    const { data: hermanosGral, error: errHermanos } = await db
        .from('hermanos')
        .select('id, nombre, celular, sexo, congregacion_id')
        .eq('congregacion_id', idCongre)
        .order('nombre', { ascending: true });

    if (errHermanos) {
        console.error("Error cargando lista general de hermanos:", errHermanos);
        return;
    }

    window.listaHermanosGeneral = hermanosGral || [];

    const { data: aptitudesAV, error: errAV } = await db
        .from('hermanos_av')
        .select('*')
        .eq('congregacion_id', idCongre);

    if (errAV) {
        console.error("Error cargando aptitudes AV:", errAV);
    }

    const mapaAptitudes = {};
    (aptitudesAV || []).forEach(item => {
        if (item.hermano_id !== null && item.hermano_id !== undefined) {
            mapaAptitudes[Number(item.hermano_id)] = item;
        }
    });

    window.listaHermanosAV = window.listaHermanosGeneral
        .filter(h => {
            const hId = Number(h.id);
            const tieneAptitudRegistrada = !!mapaAptitudes[hId];
            return h.sexo === 'V' || tieneAptitudRegistrada;
        })
        .map(h => {
            const hId = Number(h.id);
            const apt = mapaAptitudes[hId] || {};
            const celLimpio = (h.celular && h.celular !== 'Sin teléfono') ? String(h.celular).trim() : '';

            const obj = {
                hermano_id: hId,
                id: hId,
                nombre: h.nombre,
                sexo: h.sexo,
                telefono: celLimpio,
                celular: celLimpio
            };

            window.puestosConfigAV.forEach(p => {
                obj[`${p.key}_es`] = !!apt[`${p.key}_es`];
                obj[`${p.key}_fs`] = !!apt[`${p.key}_fs`];
            });

            return obj;
        });

    if (typeof window.renderizarMatrizAV === 'function') {
        window.renderizarMatrizAV();
    }
};

/**
 * Renderiza la tabla HTML de la Matriz de Elegibles AV
 */
window.renderizarMatrizAV = function() {
    const contenedor = document.getElementById('contenedorMatrizAV');
    if (!contenedor) return;

    const puedeEditar = puedeEditarMatrizAV();
    let html = '';

    if (puedeEditar) {
        const hermanasDisponibles = (window.listaHermanosGeneral || []).filter(h =>
            h.sexo === 'M' && !window.listaHermanosAV.some(av => Number(av.hermano_id) === Number(h.id))
        );

        html += `
            <div class="mb-3 flex items-center justify-between bg-slate-100 p-2.5 rounded-lg border border-slate-200 flex-wrap gap-2">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-slate-700">Agregar Hermana (Excepcional):</span>
                    <select id="selectAgregarHermanaAV" class="bg-white border border-slate-300 text-xs rounded px-2 py-1 outline-none focus:ring-1 focus:ring-emerald-500">
                        <option value="">-- Seleccionar Hermana --</option>
        `;

        hermanasDisponibles.forEach(h => {
            html += `<option value="${h.id}">${h.nombre}</option>`;
        });

        html += `
                    </select>
                    <button onclick="window.agregarHermanaAMatrizAV()" class="bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold px-2.5 py-1 rounded transition shadow-sm">
                        + Incluir en Matriz
                    </button>
                </div>

                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-slate-700">Gestión de Columnas:</span>
                    <button onclick="window.agregarPuestoAV()" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1 rounded transition flex items-center gap-1 shadow-sm">
                        <i class="fa-solid fa-plus"></i> Agregar Puesto
                    </button>
                </div>
            </div>
        `;
    }

    html += `
        <div class="overflow-x-auto shadow-md rounded-lg border border-slate-200">
            <table class="w-full text-xs text-left text-slate-700 bg-white">
                <thead class="text-[11px] uppercase bg-slate-800 !text-white font-bold tracking-wider">
                    <tr>
                        <th class="px-3 py-2 border-b border-slate-700 !text-white">Hermano / Hermana</th>
                        <th class="px-2 py-2 border-b border-slate-700 text-center w-12 !text-white">Sexo</th>
    `;

    window.puestosConfigAV.forEach((p, pIdx) => {
        const botonEliminar = puedeEditar
            ? `<button onclick="window.eliminarPuestoAV(${pIdx})" title="Eliminar puesto" class="ml-1 text-rose-300 hover:text-white font-bold px-1">✕</button>`
            : '';

        html += `
            <th class="px-2 py-2 text-center border-b border-slate-700 !text-white ${p.colorES}">
                <span contenteditable="${puedeEditar}" onblur="window.actualizarNombrePuestoAV(${pIdx}, this.innerText)" class="editable-field !text-white outline-none cursor-pointer hover:bg-slate-700/50 px-1 rounded">${p.label} ES</span>
            </th>
            <th class="px-2 py-2 text-center border-b border-slate-700 !text-white ${p.colorFS}">
                <div class="flex items-center justify-center">
                    <span contenteditable="${puedeEditar}" onblur="window.actualizarNombrePuestoAV(${pIdx}, this.innerText)" class="editable-field !text-white outline-none cursor-pointer hover:bg-slate-700/50 px-1 rounded">${p.label} FS</span>
                    ${botonEliminar}
                </div>
            </th>
        `;
    });

    html += `
                        <th class="px-2 py-2 border-b border-slate-700 text-center w-12 !text-white">Acción</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 font-medium">
    `;

    (window.listaHermanosAV || []).forEach((h) => {
        const esMujer = h.sexo === 'M';
        const bgFila = esMujer ? 'bg-pink-50/60 hover:bg-pink-100/60' : 'hover:bg-slate-50';
        const hId = Number(h.hermano_id);

        html += `<tr class="${bgFila} transition">`;
        html += `
            <td class="px-3 py-1.5 font-bold text-slate-900 whitespace-nowrap">
                ${h.nombre} ${esMujer ? '<span class="text-[10px] text-pink-600 font-normal ml-1">(Excepcional)</span>' : ''}
            </td>
        `;
        html += `<td class="px-2 py-1.5 text-center font-black ${esMujer ? 'text-pink-600' : 'text-slate-600'}">${h.sexo}</td>`;

        window.puestosConfigAV.forEach(p => {
            const campoES = `${p.key}_es`;
            const campoFS = `${p.key}_fs`;
            const checkedES = h[campoES] ? 'checked' : '';
            const checkedFS = h[campoFS] ? 'checked' : '';
            const disabled = !puedeEditar ? 'disabled' : '';

            html += `
                <td class="px-2 py-1 text-center">
                    <input type="checkbox" ${checkedES} ${disabled}
                           onchange="window.actualizarAptitudAVInmediata(${hId}, '${campoES}', this.checked)"
                           class="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:cursor-not-allowed">
                </td>
                <td class="px-2 py-1 text-center">
                    <input type="checkbox" ${checkedFS} ${disabled}
                           onchange="window.actualizarAptitudAVInmediata(${hId}, '${campoFS}', this.checked)"
                           class="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:cursor-not-allowed">
                </td>
            `;
        });

        html += `
            <td class="px-2 py-1 text-center">
                ${puedeEditar ? `
                <button onclick="window.quitarHermanoDeMatrizAV(${hId})" title="Quitar de la matriz" class="text-rose-500 hover:text-rose-700 font-bold p-1">
                    <i class="fa-solid fa-trash-can"></i>
                </button>` : ''}
            </td>
        </tr>`;
    });

    html += `
                </tbody>
            </table>
        </div>
    `;

    contenedor.innerHTML = html;
};

/**
 * Agrega una hermana excepcionalmente a la lista activa de la Matriz AV y crea su fila en Supabase
 */
window.agregarHermanaAMatrizAV = async function() {
    if (!puedeEditarMatrizAV()) return;

    const select = document.getElementById('selectAgregarHermanaAV');
    if (!select || !select.value) {
        alert("Por favor selecciona una hermana de la lista.");
        return;
    }

    const hermanoId = Number(select.value);
    if (window.listaHermanosAV.some(av => Number(av.hermano_id) === hermanoId)) {
        return;
    }

    const hermana = (window.listaHermanosGeneral || []).find(h => Number(h.id) === hermanoId);
    if (!hermana) return;

    const idCongre = obtenerIdCongregacionAV();
    if (idCongre) {
        const { error } = await db
            .from('hermanos_av')
            .upsert({
                congregacion_id: idCongre,
                hermano_id: hermanoId,
                updated_at: new Date().toISOString()
            }, { onConflict: 'congregacion_id,hermano_id' });

        if (error) {
            console.error("Error registrando hermana en hermanos_av:", error);
        }
    }

    const celLimpio = (hermana.celular && hermana.celular !== 'Sin teléfono') ? String(hermana.celular).trim() : '';
    const nuevoObj = {
        hermano_id: hermanoId,
        id: hermanoId,
        nombre: hermana.nombre,
        sexo: hermana.sexo,
        telefono: celLimpio,
        celular: celLimpio
    };

    window.puestosConfigAV.forEach(p => {
        nuevoObj[`${p.key}_es`] = false;
        nuevoObj[`${p.key}_fs`] = false;
    });

    window.listaHermanosAV.push(nuevoObj);
    window.renderizarMatrizAV();
};

/**
 * Quita a un hermano/hermana de la matriz AV y elimina su registro en Supabase
 */
window.quitarHermanoDeMatrizAV = async function(hermanoId) {
    if (!puedeEditarMatrizAV()) return;
    if (!confirm("¿Deseas quitar a esta persona de la matriz AV?")) return;

    const hId = Number(hermanoId);
    const idCongre = obtenerIdCongregacionAV();

    if (idCongre) {
        const { error } = await db
            .from('hermanos_av')
            .delete()
            .eq('congregacion_id', idCongre)
            .eq('hermano_id', hId);

        if (error) {
            console.error("Error eliminando registro en hermanos_av:", error);
        }
    }

    window.listaHermanosAV = window.listaHermanosAV.filter(h => Number(h.hermano_id) !== hId);
    window.renderizarMatrizAV();
};

/**
 * Agrega un nuevo puesto (par de columnas ES / FS)
 */
window.agregarPuestoAV = function() {
    if (!puedeEditarMatrizAV()) return;

    const nombre = prompt("Ingresa el nombre del nuevo puesto (ej. PLATAFORMA, PARKING):");
    if (!nombre || !nombre.trim()) return;

    const labelLimpio = nombre.trim().toUpperCase();
    const keyLimpia = labelLimpio.toLowerCase().replace(/[^a-z0-9]/g, '_');

    if (window.puestosConfigAV.some(p => p.key === keyLimpia)) {
        alert("Ya existe un puesto con ese nombre.");
        return;
    }

    const colores = [
        { colorES: 'bg-cyan-800 text-white', colorFS: 'bg-cyan-700 text-white' },
        { colorES: 'bg-fuchsia-800 text-white', colorFS: 'bg-fuchsia-700 text-white' },
        { colorES: 'bg-lime-800 text-white', colorFS: 'bg-lime-700 text-white' }
    ];

    const colorElegido = colores[window.puestosConfigAV.length % colores.length];

    window.puestosConfigAV.push({
        key: keyLimpia,
        label: labelLimpio,
        ...colorElegido
    });

    window.renderizarMatrizAV();
};

/**
 * Elimina un puesto por índice
 */
window.eliminarPuestoAV = function(index) {
    if (!puedeEditarMatrizAV()) return;

    const puesto = window.puestosConfigAV[index];
    if (!puesto) return;

    if (confirm(`¿Estás seguro de eliminar el puesto "${puesto.label}" (ES y FS)?`)) {
        window.puestosConfigAV.splice(index, 1);
        window.renderizarMatrizAV();
    }
};

/**
 * Actualiza el nombre de un puesto en la configuración local
 */
window.actualizarNombrePuestoAV = function(index, nuevoTexto) {
    if (!puedeEditarMatrizAV()) return;

    if (!window.puestosConfigAV[index]) return;
    const textoLimpio = nuevoTexto.replace(/\s+(ES|FS)$/i, '').trim();
    if (textoLimpio) {
        window.puestosConfigAV[index].label = textoLimpio.toUpperCase();
    }
};

/**
 * Guarda o actualiza un checkbox individual directamente en Supabase
 */
window.actualizarAptitudAVInmediata = async function(hermanoId, campo, valor) {
    if (!puedeEditarMatrizAV()) return;

    const idCongre = obtenerIdCongregacionAV();
    if (!idCongre) return;

    const hId = Number(hermanoId);

    const payload = {
        congregacion_id: idCongre,
        hermano_id: hId,
        [campo]: !!valor,
        updated_at: new Date().toISOString()
    };

    const { error } = await db
        .from('hermanos_av')
        .upsert(payload, { onConflict: 'congregacion_id,hermano_id' });

    if (error) {
        console.error("Error guardando aptitud AV:", error);
        alert("Error al guardar cambio en Supabase: " + error.message);
    } else {
        const item = window.listaHermanosAV.find(x => Number(x.hermano_id) === hId);
        if (item) item[campo] = !!valor;
    }
};
```[cite: 37]

#### 2. `planilla_av.js` (unificado)
```javascript
/**
 * Módulo unificado de Planilla Mensual de Acomodadores y Audio / Video (planillas_av)
 * Incluye motor de descarte inteligente (Aptitud + Ausencia + Cruce ES/FS separado + No duplicar en misma reunión),
 * contador de asignaciones (N), sincronización con resumen/buscador y guardado en Supabase.
 */

window.programaMesAV = window.programaMesAV || [];
window.ausenciasMes = window.ausenciasMes || [];

function obtenerIdCongrePlanillaAV() {
    return window.congregacionIdActual || (window.congregacionActual ? window.congregacionActual.id : null);
}

function obtenerMesClavePlanillaAV() {
    const inputMes = document.getElementById('inputNombreMes');
    return (inputMes && inputMes.value.trim())
        ? inputMes.value.trim().toUpperCase()
        : (window.nombreMesGlobal || 'ACTUAL');
}

function refrescarHerramientasAV() {
    if (typeof window.renderizarTablaResumenAV === 'function') {
        window.renderizarTablaResumenAV();
    }
    if (typeof window.actualizarResaltadoBuscador === 'function') {
        window.actualizarResaltadoBuscador();
    }
}

window.cargarAusenciasDesdeSupabase = async function() {
    const idCongre = obtenerIdCongrePlanillaAV();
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

function parsearFechaLocal(fechaStr) {
    if (!fechaStr) return null;
    const limpio = String(fechaStr).split('T')[0];
    const partes = limpio.split('-');
    if (partes.length !== 3) return null;
    return new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]), 0, 0, 0);
}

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

function obtenerAsignadosReunionPorTipo(indexSemana, tipoDia) {
    const asignados = new Set();
    if (!Array.isArray(window.programaMes) || !window.programaMes[indexSemana]) {
        return asignados;
    }

    const sem = window.programaMes[indexSemana];

    if (tipoDia === 'ES') {
        [
            sem.presidencia,
            sem.oracionIni,
            sem.repaso,
            sem.oracionFin,
            sem.asigViajanteEntreSemana
        ].forEach(nombre => {
            if (nombre && nombre.trim() !== "") {
                asignados.add(nombre.trim().toLowerCase());
            }
        });

        (sem.partes || []).forEach(p => {
            [p.asig, p.asigAyudante, p.asigB, p.asigBAyudante, p.asigC, p.asigCAyudante].forEach(nombre => {
                if (nombre && nombre.trim() !== "") {
                    asignados.add(nombre.trim().toLowerCase());
                }
            });
        });
    } else if (tipoDia === 'FS') {
        [
            sem.domPresi,
            sem.domLector,
            sem.asigViajanteDiscPub,
            sem.asigViajanteDiscFin
        ].forEach(nombre => {
            if (nombre && nombre.trim() !== "") {
                asignados.add(nombre.trim().toLowerCase());
            }
        });
    }

    return asignados;
}

function obtenerConteoMensualAV() {
    const conteo = {};
    (window.programaMesAV || []).forEach(sem => {
        Object.values(sem.puestosES || {}).forEach(nombre => {
            if (nombre && nombre.trim()) {
                const k = nombre.trim().toLowerCase();
                conteo[k] = (conteo[k] || 0) + 1;
            }
        });
        Object.values(sem.puestosFS || {}).forEach(nombre => {
            if (nombre && nombre.trim()) {
                const k = nombre.trim().toLowerCase();
                conteo[k] = (conteo[k] || 0) + 1;
            }
        });
    });
    return conteo;
}

window.obtenerElegiblesAVPorTipo = function(puestoKey, tipoDia, indexSemana, valorActual = "") {
    const campoAptitud = (tipoDia === 'ES') ? `${puestoKey}_es` : `${puestoKey}_fs`;
    const semanaObj = (window.programaMesAV || [])[indexSemana];
    const textoSemana = semanaObj ? semanaObj.fecha : "";
    const mesAno = obtenerMesClavePlanillaAV();

    const rangoSemana = parsearRangoSemana(textoSemana, mesAno);
    const asignadosReunion = obtenerAsignadosReunionPorTipo(indexSemana, tipoDia);
    const valorActualNorm = (valorActual || "").trim().toLowerCase();
    const conteoMensual = obtenerConteoMensualAV();

    const ocupadosMismaReunion = new Set();
    if (semanaObj) {
        const mapaPuestos = (tipoDia === 'ES') ? (semanaObj.puestosES || {}) : (semanaObj.puestosFS || {});
        Object.entries(mapaPuestos).forEach(([kPuesto, nom]) => {
            if (kPuesto !== puestoKey && nom && nom.trim() !== "") {
                ocupadosMismaReunion.add(nom.trim().toLowerCase());
            }
        });
    }

    const filtrados = (window.listaHermanosAV || []).filter(h => {
        const nombreNorm = (h.nombre || "").trim().toLowerCase();

        if (valorActualNorm && nombreNorm === valorActualNorm) return true;
        if (!h[campoAptitud]) return false;

        if (rangoSemana && Array.isArray(window.ausenciasMes) && window.ausenciasMes.length > 0) {
            const hId = Number(h.hermano_id);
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

        if (asignadosReunion.has(nombreNorm)) return false;
        if (ocupadosMismaReunion.has(nombreNorm)) return false;

        return true;
    });

    return filtrados
        .map(h => {
            const nombreNorm = (h.nombre || "").trim().toLowerCase();
            return {
                ...h,
                conteoMes: conteoMensual[nombreNorm] || 0
            };
        })
        .sort((a, b) => {
            if (a.conteoMes !== b.conteoMes) return a.conteoMes - b.conteoMes;
            return a.nombre.localeCompare(b.nombre);
        });
};

window.cargarPlanillaAVDesdeSupabase = async function() {
    const idCongre = obtenerIdCongrePlanillaAV();
    if (!idCongre) return;

    if (!Array.isArray(window.listaHermanosAV) || window.listaHermanosAV.length === 0) {
        if (typeof window.cargarElegiblesAVDesdeSupabase === 'function') {
            await window.cargarElegiblesAVDesdeSupabase();
        }
    }

    const mesBuscado = obtenerMesClavePlanillaAV();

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

    if (data && data.datos) {
        window.programaMesAV = typeof data.datos === 'string' ? JSON.parse(data.datos) : (data.datos || []);
        if (inputTelGrupo) {
            inputTelGrupo.value = data.telefono_grupo || '';
        }
    } else {
        const semanasBase = (Array.isArray(window.programaMes) && window.programaMes.length > 0)
            ? window.programaMes
            : [{ semana: "SEMANA 1" }, { semana: "SEMANA 2" }, { semana: "SEMANA 3" }, { semana: "SEMANA 4" }];

        window.programaMesAV = semanasBase.map((s, idx) => ({
            fecha: s.semana || `SEMANA ${idx + 1}`,
            puestosES: {},
            puestosFS: {}
        }));

        if (inputTelGrupo && !inputTelGrupo.value) {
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

window.renderizarPlanillaAV = function() {
    const contenedor = document.getElementById('contenedorPlanillaAV');
    if (!contenedor) return;

    const esMensajero = (typeof window.rolUsuarioActual === 'string' && window.rolUsuarioActual.startsWith('mensajero_'));
    const puestos = window.puestosConfigAV || [];

    if (!Array.isArray(window.programaMesAV) || window.programaMesAV.length === 0) {
        contenedor.innerHTML = `<p class="text-center text-xs text-slate-500 py-6">No hay semanas cargadas. Guarda o carga un mes en la Planilla VyMC.</p>`;
        refrescarHerramientasAV();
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
        html += `<th class="border border-slate-600 px-2 py-2 text-center">${p.label}</th>`;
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
                        <span contenteditable="${!esMensajero}" 
                              onblur="window.actualizarFechaSemanaAV(${sIdx}, this.innerText)"
                              class="editable-field uppercase block">${sem.fecha || ''}</span>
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
                const valorActual = puestosAsignados[p.key] || "";
                const elegibles = window.obtenerElegiblesAVPorTipo(p.key, dia.tipo, sIdx, valorActual);

                let opciones = `<option value="">-- Elegir --</option>`;
                elegibles.forEach(h => {
                    const selected = (h.nombre === valorActual) ? 'selected' : '';
                    opciones += `<option value="${h.nombre}" ${selected}>${h.nombre} (${h.conteoMes})</option>`;
                });

                const disabledAttr = esMensajero ? 'disabled' : '';
                const selectBg = valorActual ? 'bg-emerald-50 font-bold text-slate-900' : 'bg-transparent text-slate-500';
                const dataHermano = String(valorActual).toLowerCase().replace(/"/g, '&quot;');

                html += `
                    <td class="border border-slate-400 px-1 py-1 align-middle cel-asignacion-av" data-hermano="${dataHermano}">
                        <div class="flex items-center gap-1">
                            <select onchange="window.asignarHermanoAVPorTipo(${sIdx}, '${dia.tipo}', '${p.key}', this.value)"
                                    ${disabledAttr}
                                    class="w-full text-[11px] py-1 px-1 rounded border border-slate-300 outline-none focus:ring-1 focus:ring-emerald-500 uppercase ${selectBg}">
                                ${opciones}
                            </select>
                            ${valorActual ? `
                                <button type="button"
                                        onclick="window.enviarWhatsAppIndividualAV(${sIdx}, '${dia.tipo}', '${p.key}')"
                                        title="Enviar notificación por WhatsApp a ${valorActual}"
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
    refrescarHerramientasAV();
};

window.actualizarFechaSemanaAV = function(indexSemana, nuevoTexto) {
    if (!window.programaMesAV[indexSemana]) return;
    const limpio = nuevoTexto.trim().toUpperCase();
    if (limpio) {
        window.programaMesAV[indexSemana].fecha = limpio;
        refrescarHerramientasAV();
    }
};

window.asignarHermanoAVPorTipo = function(indexSemana, tipoDia, puestoKey, nombreHermano) {
    if (window.rolUsuarioActual && window.rolUsuarioActual.startsWith('mensajero_')) {
        return;
    }

    if (!window.programaMesAV[indexSemana]) return;
    const campoPuestos = (tipoDia === 'ES') ? 'puestosES' : 'puestosFS';
    if (!window.programaMesAV[indexSemana][campoPuestos]) {
        window.programaMesAV[indexSemana][campoPuestos] = {};
    }

    window.programaMesAV[indexSemana][campoPuestos][puestoKey] = nombreHermano || "";
    window.renderizarPlanillaAV();
};

window.guardarPlanillaAVEnSupabase = async function(silencioso = false) {
    if (window.rolUsuarioActual && window.rolUsuarioActual.startsWith('mensajero_')) {
        if (!silencioso) alert("Tu usuario tiene rol de solo lectura y no puede guardar cambios.");
        return;
    }

    const idCongre = obtenerIdCongrePlanillaAV();
    if (!idCongre) {
        if (!silencioso) alert("Error: No hay sesión activa o congregación asignada.");
        return;
    }

    const mesClave = obtenerMesClavePlanillaAV();
    const inputTelGrupo = document.getElementById('inputTelGrupoAV');
    const telGrupo = inputTelGrupo ? inputTelGrupo.value.trim() : "";

    const payload = {
        congregacion_id: idCongre,
        mes_ano: mesClave,
        datos: window.programaMesAV,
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
```[cite: 36]

#### 3. `herramientas_av.js` (unificado desde `herramientas_av_2.js`)
```javascript
/**
 * Módulo unificado de Herramientas Auxiliares para Planilla AV:
 * - Buscador y resaltador en tiempo real por hermano
 * - Tabla resumen de conteo mensual (ES / FS / Total)
 */

window.actualizarResaltadoBuscador = function() {
    const input = document.getElementById('inputBuscarHermanoAV');
    const textoConteo = document.getElementById('textoConteoBuscadoAV');
    const celdas = document.querySelectorAll('.cel-asignacion-av');

    if (!input) return;

    const filtro = input.value.trim().toLowerCase();
    let coincidencias = 0;

    celdas.forEach(celda => {
        const hermanoCelda = (celda.getAttribute('data-hermano') || '').toLowerCase();
        celda.classList.remove('bg-amber-200', 'ring-2', 'ring-amber-500');

        if (filtro.length >= 2 && hermanoCelda.includes(filtro)) {
            celda.classList.add('bg-amber-200', 'ring-2', 'ring-amber-500');
            coincidencias++;
        }
    });

    if (textoConteo) {
        if (filtro.length >= 2) {
            textoConteo.textContent = coincidencias === 1
                ? `Se encontró 1 asignación en el mes para "${input.value.trim()}".`
                : `Se encontraron ${coincidencias} asignaciones en el mes para "${input.value.trim()}".`;
        } else {
            textoConteo.textContent = '';
        }
    }
};

window.renderizarTablaResumenAV = function() {
    const contenedor = document.getElementById('contenedorTablaVerdeAV');
    if (!contenedor) return;

    const conteo = {};

    (window.programaMesAV || []).forEach(sem => {
        const puestosES = sem.puestosES || {};
        const puestosFS = sem.puestosFS || {};

        Object.values(puestosES).forEach(nombre => {
            if (nombre && nombre.trim()) {
                const key = nombre.trim();
                if (!conteo[key]) conteo[key] = { es: 0, fs: 0, total: 0 };
                conteo[key].es++;
                conteo[key].total++;
            }
        });

        Object.values(puestosFS).forEach(nombre => {
            if (nombre && nombre.trim()) {
                const key = nombre.trim();
                if (!conteo[key]) conteo[key] = { es: 0, fs: 0, total: 0 };
                conteo[key].fs++;
                conteo[key].total++;
            }
        });
    });

    const listaOrdenada = Object.entries(conteo).sort((a, b) => {
        if (b[1].total !== a[1].total) return b[1].total - a[1].total;
        return a[0].localeCompare(b[0]);
    });

    let html = `
        <div class="bg-emerald-50 border border-emerald-300 rounded-lg p-3 shadow-sm">
            <h4 class="text-xs font-bold text-emerald-900 uppercase mb-2 border-b border-emerald-200 pb-1 flex items-center gap-1.5">
                <i class="fa-solid fa-chart-simple text-emerald-600"></i> Resumen de Asignaciones del Mes
            </h4>
    `;

    if (listaOrdenada.length === 0) {
        html += `<p class="text-xs text-emerald-800/80 italic">Aún no hay hermanos asignados en esta planilla.</p>`;
    } else {
        html += `
            <div class="max-h-48 overflow-y-auto border border-emerald-200 rounded bg-white">
                <table class="w-full text-[11px] text-left border-collapse">
                    <thead class="bg-emerald-800 text-white uppercase font-bold sticky top-0">
                        <tr>
                            <th class="px-2 py-1">Hermano / Hermana</th>
                            <th class="px-2 py-1 text-center w-12">ES</th>
                            <th class="px-2 py-1 text-center w-12">FS</th>
                            <th class="px-2 py-1 text-center w-14">Total</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-emerald-100">
        `;

        listaOrdenada.forEach(([nombre, stats]) => {
            html += `
                <tr class="hover:bg-emerald-50/70">
                    <td class="px-2 py-1 font-bold text-slate-800">${nombre}</td>
                    <td class="px-2 py-1 text-center text-sky-800 font-semibold">${stats.es}</td>
                    <td class="px-2 py-1 text-center text-amber-800 font-semibold">${stats.fs}</td>
                    <td class="px-2 py-1 text-center font-black text-emerald-900 bg-emerald-50">${stats.total}</td>
                </tr>
            `;
        });

        html += `
                    </tbody>
                </table>
            </div>
        `;
    }

    html += `</div>`;
    contenedor.innerHTML = html;
};
