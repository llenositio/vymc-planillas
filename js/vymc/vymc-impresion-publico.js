/* IMPRESIÓN A4: 2 SEMANAS POR PÁGINA */
window.prepararEImprimir = function() {
    const areaPrint = document.querySelector('.print-area');
    const semanas = Array.isArray(window.programaMes) ? window.programaMes : [];
    const semanaActivaOriginal = (typeof window.semanaActivaIdx === 'number' && window.semanaActivaIdx >= 0) ? window.semanaActivaIdx : 0;

    if (!areaPrint || semanas.length === 0) {
        window.print();
        return;
    }

    const contenidoOriginal = areaPrint.innerHTML;
    let htmlTotalPrint = '';

    for (let i = 0; i < semanas.length; i += 2) {
        htmlTotalPrint += `<div class="hoja-print">`;

        if (i === 0) {
            htmlTotalPrint += `
                <div class="text-center mb-2 border-b-2 border-slate-900 pb-1">
                    <h2 class="text-sm font-black text-slate-900 uppercase tracking-widest">
                        PROGRAMA DE REUNIONES - MES DE ${window.nombreMesGlobal || "---"}
                    </h2>
                </div>
            `;
        }

        htmlTotalPrint += generarHTMLSemanaImpresion(i);

        if (i + 1 < semanas.length) {
            htmlTotalPrint += generarHTMLSemanaImpresion(i + 1);
        }

        htmlTotalPrint += `</div>`;
    }

    areaPrint.innerHTML = htmlTotalPrint;

    let restaurado = false;
    const restaurarVista = () => {
        if (restaurado) return;
        restaurado = true;
        window.removeEventListener('afterprint', restaurarVista);
        areaPrint.innerHTML = contenidoOriginal;
        if (typeof window.cargarSemanaEnPlanilla === 'function') {
            window.cargarSemanaEnPlanilla(semanaActivaOriginal);
        }
    };

    window.addEventListener('afterprint', restaurarVista);

    setTimeout(() => {
        window.print();
        setTimeout(restaurarVista, 250);
    }, 150);
};

function generarHTMLSemanaImpresion(idx) {
    const semanas = Array.isArray(window.programaMes) ? window.programaMes : [];
    const sem = semanas[idx];
    if (!sem) return '';

    if (typeof window.cargarSemanaEnPlanilla === 'function') {
        window.cargarSemanaEnPlanilla(idx);
    }

    const cuerpoActual = document.getElementById('cuerpoTablaPlanilla');
    const clonCuerpo = cuerpoActual ? cuerpoActual.cloneNode(true) : null;

    if (clonCuerpo && cuerpoActual) {
        const selectsOrig = cuerpoActual.querySelectorAll('select');
        const selectsClon = clonCuerpo.querySelectorAll('select');
        selectsOrig.forEach((sel, i) => {
            if (selectsClon[i]) {
                selectsClon[i].value = sel.value;
            }
        });
    }

    const htmlCuerpo = clonCuerpo ? clonCuerpo.innerHTML : '';

    return `
        <div class="semana-bloque-print">
            <table class="tabla-semana-print">
                <colgroup>
                    <col class="c-tiempo">
                    <col style="width: 25% !important;">
                    <col style="width: 35% !important;">
                    <col style="width: 5% !important;">
                    <col style="width: 5% !important;">
                    <col style="width: 5% !important;">
                    <col style="width: 5% !important;">
                    <col style="width: 5% !important;">
                    <col style="width: 5% !important;">
                    <col style="width: 5% !important;">
                </colgroup>
                <thead>
                    <tr>
                        <th colspan="10" class="py-0.5 text-center bg-slate-100 border-b-2 border-slate-900 font-black text-xs text-slate-900">
                            Semana del ${sem.semana || '---'} , ${sem.lectura || '---'}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    ${htmlCuerpo}
                </tbody>
            </table>
        </div>
    `;
}
