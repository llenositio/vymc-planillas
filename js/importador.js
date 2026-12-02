window.abrirModalImportador = function() {
    const m = document.getElementById('modalImportador');
    if (m) m.classList.remove('hidden');
    if (typeof window.volverAPasoTextoCrudo === 'function') {
        window.volverAPasoTextoCrudo();
    }
};

window.cerrarModalImportador = function() {
    const m = document.getElementById('modalImportador');
    if (m) m.classList.add('hidden');
};

window.volverAPasoTextoCrudo = function() {
    const paso1 = document.getElementById('pasoModalTextoCrudo');
    const paso2 = document.getElementById('pasoModalFormateado');
    const btn1 = document.getElementById('btnConvertirCrudo');
    const btn2 = document.getElementById('btnCargarAPlanilla');

    if (paso1) paso1.classList.remove('hidden');
    if (paso2) paso2.classList.add('hidden');
    if (btn1) btn1.classList.remove('hidden');
    if (btn2) btn2.classList.add('hidden');
};

function esLineaEncabezadoOSeccion(linea) {
    const l = String(linea || '').trim();
    if (!l) return true;
    return (
        l.includes("TESOROS DE LA BIBLIA") ||
        l.includes("SEAMOS MEJORES MAESTROS") ||
        l.includes("NUESTRA VIDA CRISTIANA") ||
        l.startsWith("Canción") ||
        l.startsWith("Cancion") ||
        l.startsWith("Palabras de conclusión") ||
        l.startsWith("Palabras de conclusion") ||
        /^\(\d+\s*min[s]?\.\)$/i.test(l) ||
        /^\[.*\]$/.test(l) ||
        /^Respuesta$/i.test(l) ||
        /^PARA MEDITAR:/i.test(l)
    );
}

window.convertirTextoCrudoADelimitado = function() {
    const rawEl = document.getElementById('inputTextoCrudo');
    if (!rawEl || !rawEl.value.trim()) {
        alert("Pega primero el texto del programa.");
        return;
    }

    const raw = rawEl.value;
    const lineas = raw.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const resultadoLineas = [];

    let semanaTexto = "";
    let lecturaTexto = "";

    const regexRangoSemana = /\d+\s*(?:DE\s+[A-ZÁÉÍÓÚÑ]+\s+)?(?:-|A)\s*\d+\s+DE\s+[A-ZÁÉÍÓÚÑ]+/i;

    for (let i = 0; i < lineas.length; i++) {
        const l = lineas[i];
        if (regexRangoSemana.test(l)) {
            semanaTexto = l;
            if (lineas[i + 1] && !esLineaEncabezadoOSeccion(lineas[i + 1]) && !/^\d+\./.test(lineas[i + 1])) {
                lecturaTexto = lineas[i + 1];
            }
            break;
        }
    }

    if (semanaTexto) {
        resultadoLineas.push(
            lecturaTexto
                ? `Semana del ${semanaTexto} // ${lecturaTexto}`
                : `Semana del ${semanaTexto}`
        );
    }

    for (let i = 0; i < lineas.length; i++) {
        const l = lineas[i];

        if (l.includes("TESOROS DE LA BIBLIA")) {
            resultadoLineas.push("TESOROS DE LA BIBLIA");
            continue;
        }
        if (l.includes("SEAMOS MEJORES MAESTROS")) {
            resultadoLineas.push("SEAMOS MEJORES MAESTROS");
            continue;
        }
        if (l.includes("NUESTRA VIDA CRISTIANA")) {
            resultadoLineas.push("NUESTRA VIDA CRISTIANA");
            continue;
        }

        if ((l.startsWith("Canción") || l.startsWith("Cancion")) && l.includes("introducción")) {
            const partesIntro = l.split('|');
            resultadoLineas.push(`${partesIntro[0].trim()} // ${partesIntro[1] ? partesIntro[1].trim() : ''}`);
            resultadoLineas.push("Oracion");
            continue;
        }

        if ((l.startsWith("Canción") || l.startsWith("Cancion")) && !l.includes("oración") && !l.includes("oracion") && !l.includes("introducción") && !l.includes("introduccion")) {
            resultadoLineas.push(l);
            continue;
        }

        if (l.includes("Palabras de conclusión") || l.includes("Palabras de conclusion")) {
            const partesFin = l.split('|');
            resultadoLineas.push(`${partesFin[0].trim()} |`);
            if (partesFin[1]) resultadoLineas.push(partesFin[1].trim());
            continue;
        }

        const matchNum = l.match(/^(\d+)\.\s*(.+)/);
        if (matchNum) {
            const numParte = matchNum[1];
            const restTexto = matchNum[2];
            let tiempo = "5 min";

            for (let j = i; j <= Math.min(i + 4, lineas.length - 1); j++) {
                const matchTiempo = lineas[j].match(/\((\d+\s*min[s]?\.)\)/i);
                if (matchTiempo) {
                    tiempo = matchTiempo[1];
                    break;
                }
            }

            if (numParte === "1") {
                resultadoLineas.push(`${tiempo} // ${l} // Discurso`);
            } else if (numParte === "2") {
                const extraPerlas = lecturaTexto ? `Preguntas y respuestas, ${lecturaTexto}` : `Preguntas y respuestas`;
                resultadoLineas.push(`${tiempo} // ${l} // ${extraPerlas}`);
            } else if (numParte === "3") {
                const detLectura = restTexto.replace(/\(\d+\s*min[s]?\.\)/i, '').trim();
                resultadoLineas.push(`${tiempo} // 3. Lectura de la Biblia // ${detLectura}`);
            } else {
                const partesLinea = restTexto.split('.');
                const titulo = `${numParte}. ${partesLinea[0].trim()}`;
                let descripcion = partesLinea.slice(1).join('.').replace(/\(\d+\s*min[s]?\.\)/i, '').trim();

                if (!descripcion && lineas[i + 1]) {
                    let k = i + 1;
                    while (k < lineas.length && /^\(\d+\s*min[s]?\.\)$/i.test(lineas[k])) {
                        k++;
                    }
                    if (lineas[k] && !esLineaEncabezadoOSeccion(lineas[k]) && !/^\d+\./.test(lineas[k])) {
                        descripcion = lineas[k].replace(/\(\d+\s*min[s]?\.\)/i, '').trim();
                    }
                }

                resultadoLineas.push(`${tiempo} // ${titulo} // ${descripcion}`);
            }
        }
    }

    const outEl = document.getElementById('outputTextoDelimitado');
    if (outEl) outEl.value = resultadoLineas.join('\n');

    const paso1 = document.getElementById('pasoModalTextoCrudo');
    const paso2 = document.getElementById('pasoModalFormateado');
    const btn1 = document.getElementById('btnConvertirCrudo');
    const btn2 = document.getElementById('btnCargarAPlanilla');

    if (paso1) paso1.classList.add('hidden');
    if (paso2) paso2.classList.remove('hidden');
    if (btn1) btn1.classList.add('hidden');
    if (btn2) btn2.classList.remove('hidden');
};

window.cargarDelimitadoAPlanilla = async function() {
    if (typeof window.rolUsuarioActual === 'string' && !['super_admin', 'admin_congregacion', 'editor_vymc'].includes(window.rolUsuarioActual)) {
        alert("Tu usuario no tiene permisos para modificar la planilla VyMC.");
        return;
    }

    const outEl = document.getElementById('outputTextoDelimitado');
    if (!outEl || !outEl.value.trim()) {
        alert("No hay texto formateado para cargar.");
        return;
    }

    const idx = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;
    const semanaPrevia = (Array.isArray(window.programaMes) && window.programaMes[idx]) ? window.programaMes[idx] : {};
    const cancionesPrevias = Array.isArray(semanaPrevia.canciones) ? [...semanaPrevia.canciones] : ["", "", ""];

    const textoDelimitado = outEl.value;
    const lineas = textoDelimitado.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    const nuevaSemana = {
        ...semanaPrevia,
        semana: semanaPrevia.semana || "",
        lectura: semanaPrevia.lectura || "",
        canciones: cancionesPrevias,
        tipoSemana: semanaPrevia.tipoSemana || "normal",
        numSalas: semanaPrevia.numSalas || 1,
        partes: []
    };

    let seccionActual = "tesoros";

    lineas.forEach(linea => {
        if (linea.startsWith("TESOROS DE LA BIBLIA")) { seccionActual = "tesoros"; return; }
        if (linea.startsWith("SEAMOS MEJORES MAESTROS")) { seccionActual = "maestros"; return; }
        if (linea.startsWith("NUESTRA VIDA CRISTIANA")) { seccionActual = "vida"; return; }

        if (linea.startsWith("Cancion") || linea.startsWith("Canción")) {
            const num = linea.replace(/\D/g, '');
            if (num && !linea.includes("introducción") && !linea.includes("introduccion") && !linea.includes("oración") && !linea.includes("oracion")) {
                nuevaSemana.canciones[1] = num;
            }
            return;
        }

        if (linea.startsWith("Semana del")) {
            const partesHead = linea.split('//');
            if (partesHead[0]) nuevaSemana.semana = partesHead[0].replace('Semana del', '').trim();
            if (partesHead[1]) nuevaSemana.lectura = partesHead[1].trim();
            return;
        }

        const segmentos = linea.split('//').map(s => s.trim());
        if (
            segmentos.length >= 1 &&
            !linea.startsWith("Canción") &&
            !linea.startsWith("Cancion") &&
            !linea.startsWith("Palabras") &&
            !linea.startsWith("Oracion") &&
            !linea.startsWith("Oración")
        ) {
            let t = "";
            let tit = "";
            let desc = "";

            if (segmentos.length === 1) {
                tit = segmentos[0];
            } else if (segmentos.length === 2) {
                tit = segmentos[0];
                desc = segmentos[1];
            } else if (segmentos.length >= 3) {
                t = segmentos[0];
                tit = segmentos[1];
                desc = segmentos[2];
            }

            tit = tit.replace(/[\r\n]+/g, ' ');
            desc = desc.replace(/[\r\n]+/g, ' ');

            nuevaSemana.partes.push({
                seccion: seccionActual,
                t: t,
                tit: tit,
                desc: desc,
                participantes: seccionActual === 'maestros' ? 2 : 1,
                asig: ''
            });
        }
    });

    if (nuevaSemana.partes.length === 0) {
        alert("No se detectaron partes válidas en el texto para cargar en la semana.");
        return;
    }

    if (!Array.isArray(window.programaMes)) window.programaMes = [];
    window.programaMes[idx] = nuevaSemana;
    if (typeof window.renderizarSelectorSemanas === 'function') {
        window.renderizarSelectorSemanas();
    }
    if (typeof window.cargarSemanaEnPlanilla === 'function') {
        window.cargarSemanaEnPlanilla(idx);
    }
    if (typeof window.notificarYGuardarAutosave === 'function') {
        await window.notificarYGuardarAutosave();
    }

    window.cerrarModalImportador();
};
