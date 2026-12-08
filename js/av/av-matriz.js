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

function limpiarCelularAV(celularRaw) {
    if (!celularRaw || celularRaw === 'Sin teléfono') return '';
    return String(celularRaw).trim();
}

function construirObjetoHermanoAV(hermanoBase, apt = {}) {
    const hId = Number(hermanoBase.id ?? hermanoBase.hermano_id);
    const celLimpio = limpiarCelularAV(hermanoBase.celular ?? hermanoBase.telefono);

    const obj = {
        hermano_id: hId,
        id: hId,
        nombre: hermanoBase.nombre,
        sexo: hermanoBase.sexo,
        telefono: celLimpio,
        celular: celLimpio
    };

    window.puestosConfigAV.forEach(p => {
        obj[`${p.key}_es`] = !!apt[`${p.key}_es`];
        obj[`${p.key}_fs`] = !!apt[`${p.key}_fs`];
    });

    return obj;
}

/**
 * Sincroniza un hermano actualizado por ID en las copias en memoria de AV
 * sin duplicar datos ni alterar sus aptitudes ya cargadas.
 */
window.sincronizarHermanoEnMatrizAV = function(hermanoActualizado) {
    if (!hermanoActualizado || (hermanoActualizado.id === undefined && hermanoActualizado.hermano_id === undefined)) {
        return;
    }

    const hId = Number(hermanoActualizado.id ?? hermanoActualizado.hermano_id);
    if (Number.isNaN(hId)) return;

    const celLimpio = limpiarCelularAV(hermanoActualizado.celular ?? hermanoActualizado.telefono);

    if (Array.isArray(window.listaHermanosGeneral)) {
        const idxGral = window.listaHermanosGeneral.findIndex(h => Number(h.id) === hId);
        if (idxGral !== -1) {
            window.listaHermanosGeneral[idxGral] = {
                ...window.listaHermanosGeneral[idxGral],
                ...hermanoActualizado,
                id: hId
            };
        }
    }

    if (Array.isArray(window.listaHermanosAV)) {
        const idxAV = window.listaHermanosAV.findIndex(av => Number(av.hermano_id ?? av.id) === hId);
        if (idxAV !== -1) {
            window.listaHermanosAV[idxAV] = {
                ...window.listaHermanosAV[idxAV],
                hermano_id: hId,
                id: hId,
                nombre: hermanoActualizado.nombre ?? window.listaHermanosAV[idxAV].nombre,
                sexo: hermanoActualizado.sexo ?? window.listaHermanosAV[idxAV].sexo,
                telefono: celLimpio,
                celular: celLimpio
            };
        }
    }

    if (typeof window.renderizarMatrizAV === 'function' && document.getElementById('contenedorMatrizAV')) {
        window.renderizarMatrizAV();
    }
};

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
            return construirObjetoHermanoAV(h, apt);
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
            h.sexo === 'M' && !window.listaHermanosAV.some(av => Number(av.hermano_id ?? av.id) === Number(h.id))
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
                    <button type="button" onclick="window.agregarHermanaAMatrizAV()" class="bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold px-2.5 py-1 rounded transition shadow-sm">
                        + Incluir en Matriz
                    </button>
                </div>

                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-slate-700">Gestión de Columnas:</span>
                    <button type="button" onclick="window.agregarPuestoAV()" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1 rounded transition flex items-center gap-1 shadow-sm">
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
            ? `<button type="button" onclick="window.eliminarPuestoAV(${pIdx})" title="Eliminar puesto" class="ml-1 text-rose-300 hover:text-white font-bold px-1">✕</button>`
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
        const hId = Number(h.hermano_id ?? h.id);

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
                <button type="button" onclick="window.quitarHermanoDeMatrizAV(${hId})" title="Quitar de la matriz" class="text-rose-500 hover:text-rose-700 font-bold p-1">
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
    if (window.listaHermanosAV.some(av => Number(av.hermano_id ?? av.id) === hermanoId)) {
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

    window.listaHermanosAV.push(construirObjetoHermanoAV(hermana, {}));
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

    window.listaHermanosAV = window.listaHermanosAV.filter(h => Number(h.hermano_id ?? h.id) !== hId);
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
        const item = window.listaHermanosAV.find(x => Number(x.hermano_id ?? x.id) === hId);
        if (item) item[campo] = !!valor;
    }
};
