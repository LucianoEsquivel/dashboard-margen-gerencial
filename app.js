/* ==========================================
   1. ESTADO GLOBAL Y API
   ========================================== */
const URL_GOOGLE_SCRIPT = "https://script.google.com/macros/s/AKfycbyofh0L0mdxOGrq4oGtgwoWoEUhpzqTj7vXdiREVqLKt_0pIm6CEtNF5vxfSZ0UdDxODg/exec";

const State = {
    ventas: [],
    vehiculosDb: [],
    marcaActual: 'Volkswagen',
    mesActual: '2026-07',
    objetivoMargenMes: 8.0
};

/* ==========================================
   2. HERRAMIENTAS DE FORMATO (MONEDA)
   ========================================== */
const formatoMoneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

function deMonedaANumero(str) {
    if (typeof str === 'number') return str;
    return Number(String(str).replace(/\D/g, '')) || 0;
}

function formatearInputMoneda(e) {
    let valor = String(e.target.value).replace(/\D/g, '');
    if (valor === '') { e.target.value = ''; return; }
    e.target.value = '$ ' + new Intl.NumberFormat('es-AR').format(valor);
}

function setInputMoneda(id, numero) {
    const el = document.getElementById(id);
    if (!numero || numero === 0) { el.value = ''; } 
    else { el.value = '$ ' + new Intl.NumberFormat('es-AR').format(Math.round(numero)); }
}

/* ==========================================
   3. BASE DE DATOS EN VIVO (APPS SCRIPT)
   ========================================== */
async function cargarBaseDeDatos() {
    try {
        const respuesta = await fetch(URL_GOOGLE_SCRIPT);
        const datosJson = await respuesta.json(); 
        
        const limpiarNumero = (val) => {
            if (typeof val === 'number') return val;
            return Number(String(val).replace(/[^0-9,-]+/g, '').replace(',', '.')) || 0;
        };

        const vehiculosFormateados = [];
        if (datosJson.vehiculos) {
            datosJson.vehiculos.forEach(item => {
                const id = String(item['ID'] || '').trim();
                if (!id) return; 
                
                const marca = String(item['Marca'] || '').trim();
                const ivaDecimal = limpiarNumero(item['IVA']);
                const ivaPct = ivaDecimal < 1 && ivaDecimal > 0 ? ivaDecimal * 100 : (ivaDecimal || 21); 
                
                let precioBase = limpiarNumero(item['Valor facturado']);
                let costoBase = limpiarNumero(item['Costo unidad']);
                const incentivo = limpiarNumero(item['Incentivo fábrica']);
                
                if (marca.toUpperCase() === 'FORD') {
                    precioBase = precioBase / (1 + (ivaPct / 100));
                    costoBase = costoBase / (1 + (ivaPct / 100));
                }

                vehiculosFormateados.push({
                    id: id, marca: marca, modelo: String(item['Modelo'] || '').trim(),
                    version: String(item['Version'] || '').trim(), precioLista: precioBase, 
                    iva: ivaPct, costoEstimado: costoBase, incentivo: incentivo, bono: 0, mc: 0 
                });
            });
            State.vehiculosDb = vehiculosFormateados;
        }

        const ventasFormateadas = [];
        if (datosJson.ventas) {
            datosJson.ventas.forEach(item => {
                const fecha = String(item['Fecha'] || '').trim();
                if (!fecha || fecha === 'NaT') return;
                
                const marca = String(item['Marca'] || '').trim();
                const ivaDecimal = limpiarNumero(item['IVA'] || 21); 
                const ivaPct = ivaDecimal < 1 && ivaDecimal > 0 ? ivaDecimal * 100 : ivaDecimal; 
                
                // Leemos las columnas con los nombres nuevos actualizados
                let valorFacturado = limpiarNumero(item['precio venta']);
                let costoUnidad = limpiarNumero(item['Costo unidad']);
                
                // Limpieza de IVA rigurosa
                valorFacturado = valorFacturado / (1 + (ivaPct / 100));
                
                if (marca.toUpperCase() === 'FORD') {
                    costoUnidad = costoUnidad / (1 + (ivaPct / 100));
                }

                ventasFormateadas.push({
                    fecha: fecha, marca: marca, modelo: String(item['Modelo'] || '').trim(),
                    valorFacturado: valorFacturado,
                    mcNoFacturado: limpiarNumero(item['MC no facturado ($)']),
                    costoUnidad: costoUnidad,
                    incentivoFabrica: limpiarNumero(item['Incentivo fábrica ($)']),
                    bonoPatentamiento: limpiarNumero(item['Bono patentamiento ($)']),
                    otrosIngresos: limpiarNumero(item['Otros ingresos ($)']),
                    otrosCostos: limpiarNumero(item['Otros costos ($)'])
                });
            });
            State.ventas = ventasFormateadas;
        }
        
    } catch (error) {
        console.error("Error al cargar la BD:", error);
        alert("Hubo un error al conectar con Google Sheets.");
    }
}

/* ==========================================
   4. FUNCIONES CORE DE CÁLCULO
   ========================================== */
function calcularOperacion(v) {
    const ingresoBase = (v.valorFacturado || 0) + (v.mcNoFacturado || 0);
    const beneficiosExtra = (v.incentivoFabrica || 0) + (v.bonoPatentamiento || 0) + (v.otrosIngresos || 0);
    const costoTotal = (v.costoUnidad || 0) + (v.otrosCostos || 0);
    
    const gananciaBruta = ingresoBase + beneficiosExtra - costoTotal;
    const margenPct = ingresoBase > 0 ? (gananciaBruta / ingresoBase) * 100 : 0;
    
    return { ingresoBase, gananciaBruta, margenPct };
}

function obtenerVentasFiltradas() {
    return State.ventas.filter(v => {
        const fechaVenta = v.fecha.substring(0, 7);
        return fechaVenta === State.mesActual && v.marca.toUpperCase() === State.marcaActual.toUpperCase();
    });
}

function calcularTotales(ventas) {
    let ingresoTotal = 0, gananciaTotal = 0;
    ventas.forEach(v => {
        const calc = calcularOperacion(v);
        ingresoTotal += calc.ingresoBase; 
        gananciaTotal += calc.gananciaBruta;
    });
    const margenPct = ingresoTotal > 0 ? (gananciaTotal / ingresoTotal) * 100 : 0;
    return { ingresoTotal, gananciaTotal, margenPct };
}

function calcularDesgloseModelos(ventas) {
    const modelos = {};
    let totalUnidades = 0;
    
    ventas.forEach(v => {
        const calc = calcularOperacion(v);
        if (!modelos[v.modelo]) { 
            modelos[v.modelo] = { unidades: 0, ingresoTotal: 0, gananciaTotal: 0, ventasIndividuales: [] }; 
        }
        modelos[v.modelo].unidades += 1;
        modelos[v.modelo].ingresoTotal += calc.ingresoBase;
        modelos[v.modelo].gananciaTotal += calc.gananciaBruta;
        
        // Guardamos el detalle de la venta individual
        modelos[v.modelo].ventasIndividuales.push({
            fecha: v.fecha,
            ingreso: calc.ingresoBase,
            ganancia: calc.gananciaBruta,
            margen: calc.margenPct
        });
        
        totalUnidades += 1;
    });
    
    const resultado = [];
    for (const nombre in modelos) {
        const m = modelos[nombre];
        // Ordenamos las ventas individuales por fecha de más antigua a más reciente
        m.ventasIndividuales.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
        
        resultado.push({
            nombre: nombre, 
            unidades: m.unidades, 
            mixPct: (m.unidades / totalUnidades) * 100, 
            ingresoTotal: m.ingresoTotal, 
            gananciaTotal: m.gananciaTotal, 
            gananciaPromedioUnidad: m.gananciaTotal / m.unidades,
            margenPct: m.ingresoTotal > 0 ? (m.gananciaTotal / m.ingresoTotal) * 100 : 0,
            ventasIndividuales: m.ventasIndividuales
        });
    }
    return resultado.sort((a, b) => b.gananciaTotal - a.gananciaTotal);
}

/* ==========================================
   5. RENDERIZADO DEL DASHBOARD
   ========================================== */
function actualizarDashboard() {
    const ventasFiltradas = obtenerVentasFiltradas();
    const totales = calcularTotales(ventasFiltradas);
    
    document.getElementById('kpi-margen-actual').innerText = totales.margenPct.toFixed(2) + '%';
    document.getElementById('kpi-margen-objetivo').innerText = State.objetivoMargenMes.toFixed(2) + '%';
    document.getElementById('kpi-ganancia-acumulada').innerText = formatoMoneda.format(totales.gananciaTotal);
    document.getElementById('kpi-margen-actual').style.color = totales.margenPct >= State.objetivoMargenMes ? 'var(--color-exito)' : 'var(--color-primario)';
    
    const desglose = calcularDesgloseModelos(ventasFiltradas);
    const tbody = document.getElementById('tbody-familias');
    tbody.innerHTML = '';
    
    desglose.forEach((m, index) => {
        const hasMultiple = m.unidades > 1;
        const tr = document.createElement('tr');
        if (hasMultiple) tr.className = 'fila-modelo';
        
        tr.innerHTML = `
            <td>
                ${hasMultiple ? `<span class="icono-desplegar" id="icono-${index}">▶</span>` : `<span style="width:25px; display:inline-block"></span>`}
                <strong>${m.nombre}</strong>
            </td>
            <td>${m.unidades}</td>
            <td>${formatoMoneda.format(m.ingresoTotal)}</td>
            <td>${formatoMoneda.format(m.gananciaTotal)}</td>
            <td><strong>${m.margenPct.toFixed(2)}%</strong></td>
        `;
        tbody.appendChild(tr);
        
        // Si hay más de 1 unidad, creamos la fila invisible con el detalle
        if (hasMultiple) {
            const trDetalle = document.createElement('tr');
            trDetalle.className = 'fila-detalle oculta';
            trDetalle.id = `detalle-${index}`;
            
            let htmlDetalle = `
                <td colspan="5">
                    <div class="contenedor-subtabla">
                        <table class="tabla-interna">
                            <thead>
                                <tr>
                                    <th>Fecha</th>
                                    <th>Ingreso Neto Real</th>
                                    <th>Ganancia Bruta</th>
                                    <th>Margen</th>
                                </tr>
                            </thead>
                            <tbody>
            `;
            
            m.ventasIndividuales.forEach(venta => {
                // Formateamos la fecha a DD/MM/YYYY
                const fechaFormateada = venta.fecha.split('-').reverse().join('/');
                htmlDetalle += `
                                <tr>
                                    <td>${fechaFormateada}</td>
                                    <td>${formatoMoneda.format(venta.ingreso)}</td>
                                    <td>${formatoMoneda.format(venta.ganancia)}</td>
                                    <td><strong>${venta.margen.toFixed(2)}%</strong></td>
                                </tr>
                `;
            });
            
            htmlDetalle += `
                            </tbody>
                        </table>
                    </div>
                </td>
            `;
            trDetalle.innerHTML = htmlDetalle;
            tbody.appendChild(trDetalle);
            
            // Le damos vida al click para abrir y cerrar
            tr.addEventListener('click', () => {
                trDetalle.classList.toggle('oculta');
                document.getElementById(`icono-${index}`).classList.toggle('rotado');
            });
        }
    });
    
    actualizarRecomendador(desglose, totales);
}

function actualizarRecomendador(desglose, totales) {
    const contenedor = document.getElementById('contenedor-recomendaciones');
    contenedor.innerHTML = '';
    
    const obj = State.objetivoMargenMes / 100;
    const margenActual = totales.margenPct / 100;

    if (margenActual >= obj || desglose.length === 0) {
        contenedor.innerHTML = '<p style="color: var(--color-exito); font-weight:bold;">¡Objetivo porcentual superado! El mix actual es altamente rentable.</p>';
        return;
    }

    // Filtramos los modelos que realmente tiran el promedio para arriba (Modelos Salvadores)
    const modelosSalvadores = desglose.filter(m => (m.margenPct / 100) > obj);

    if (modelosSalvadores.length === 0) {
        contenedor.innerHTML = `<p style="color: var(--color-alerta); font-weight:bold;">No hay ningún modelo histórico cuyo margen supere el ${State.objetivoMargenMes}%. Se requiere revisar la política de bonificaciones.</p>`;
        return;
    }

    // Matemática: Calculamos cuántas unidades exactas se necesitan del mix de modelos rentables
    // para compensar el peso de las ventas de bajo margen.
    let sumUnidades = 0;
    modelosSalvadores.forEach(m => sumUnidades += m.unidades);

    let sigmaGanancia = 0;
    let sigmaIngreso = 0;
    
    modelosSalvadores.forEach(m => {
        const peso = m.unidades / sumUnidades;
        const gananciaPromedioUnidad = m.gananciaTotal / m.unidades;
        const ingresoPromedioUnidad = m.ingresoTotal / m.unidades;
        
        sigmaGanancia += peso * gananciaPromedioUnidad;
        sigmaIngreso += peso * ingresoPromedioUnidad;
    });

    // Fórmula: K = (Objetivo * IngresoActual - GananciaActual) / (PromGananciaSalvadora - Objetivo * PromIngresoSalvador)
    const faltaGanancia = (obj * totales.ingresoTotal) - totales.gananciaTotal;
    const poderSalvador = sigmaGanancia - (obj * sigmaIngreso);
    
    const unidadesGlobalesFaltantes = faltaGanancia / poderSalvador;

    modelosSalvadores.forEach(m => {
        const peso = m.unidades / sumUnidades;
        const unidadesSugeridas = Math.ceil(unidadesGlobalesFaltantes * peso);
        
        if (unidadesSugeridas > 0) {
            const card = document.createElement('div');
            card.className = 'card-mix';
            card.innerHTML = `
                <div class="mix-info">
                    <span class="modelo-nombre">${m.nombre}</span>
                    <span class="modelo-detalle">Margen histórico: ${m.margenPct.toFixed(2)}%</span>
                </div>
                <span class="modelo-cantidad">+ ${unidadesSugeridas} unid.</span>
            `;
            contenedor.appendChild(card);
        }
    });
}

/* ==========================================
   6. SIMULADOR A PANTALLA COMPLETA
   ========================================== */
function abrirSimulador() {
    document.getElementById('pantalla-dashboard').classList.add('oculta');
    document.getElementById('pantalla-simulador').classList.remove('oculta');
    document.getElementById('simulador-marca-label').innerText = State.marcaActual;
    
    const selectModelo = document.getElementById('sim-modelo');
    const selectVersion = document.getElementById('sim-version');
    selectModelo.innerHTML = '<option value="" disabled selected>Seleccione modelo...</option>';
    selectVersion.innerHTML = '<option value="" disabled selected>Seleccione modelo primero...</option>';
    selectVersion.disabled = true;
    
    const vehiculosMarca = State.vehiculosDb.filter(v => v.marca.toUpperCase() === State.marcaActual.toUpperCase());
    const modelosUnicos = [...new Set(vehiculosMarca.map(v => v.modelo))];
    modelosUnicos.sort().forEach(mod => {
        const option = document.createElement('option');
        option.value = mod; option.innerText = mod;
        selectModelo.appendChild(option);
    });
    
    document.getElementById('sim-cantidad').value = 1;
    const inputsMoneda = ['sim-precio-lista', 'sim-facturado', 'sim-mc', 'sim-costo', 'sim-incentivo', 'sim-bono', 'sim-otros-ingresos', 'sim-otros-costos'];
    inputsMoneda.forEach(id => document.getElementById(id).value = '');
    
    calcularImpactoEnVivo();
}

function autocompletarValoresSimulador() {
    const idVehiculo = document.getElementById('sim-version').value;
    const vehiculo = State.vehiculosDb.find(v => String(v.id) === String(idVehiculo));
    
    if (vehiculo) {
        const precioConIva = vehiculo.precioLista * (1 + (vehiculo.iva / 100));
        
        setInputMoneda('sim-precio-lista', precioConIva);
        document.getElementById('sim-iva').value = vehiculo.iva; 
        setInputMoneda('sim-mc', vehiculo.mc);
        setInputMoneda('sim-costo', vehiculo.costoEstimado);
        setInputMoneda('sim-incentivo', vehiculo.incentivo);
        setInputMoneda('sim-bono', vehiculo.bono);
        setInputMoneda('sim-otros-ingresos', 0);
        setInputMoneda('sim-otros-costos', 0);
        
        recalcularFacturado(); 
    }
}

function recalcularFacturado() {
    const precioLista = deMonedaANumero(document.getElementById('sim-precio-lista').value);
    const iva = Number(document.getElementById('sim-iva').value) || 21;
    
    const facturado = precioLista / (1 + (iva / 100));
    setInputMoneda('sim-facturado', facturado);
    
    calcularImpactoEnVivo();
}

function calcularImpactoEnVivo() {
    const cantidad = Number(document.getElementById('sim-cantidad').value) || 1;
    
    const facturadoU = deMonedaANumero(document.getElementById('sim-facturado').value);
    const mcU = deMonedaANumero(document.getElementById('sim-mc').value);
    const otrosIngresosU = deMonedaANumero(document.getElementById('sim-otros-ingresos').value);
    
    const costoU = deMonedaANumero(document.getElementById('sim-costo').value);
    const incentivoU = deMonedaANumero(document.getElementById('sim-incentivo').value);
    const bonoU = deMonedaANumero(document.getElementById('sim-bono').value);
    const otrosCostosU = deMonedaANumero(document.getElementById('sim-otros-costos').value);

    const ingresoBaseOp = (facturadoU + mcU) * cantidad;
    const beneficiosExtraOp = (incentivoU + bonoU + otrosIngresosU) * cantidad;
    const costoTotalOp = (costoU + otrosCostosU) * cantidad;
    
    const gananciaOp = ingresoBaseOp + beneficiosExtraOp - costoTotalOp;
    const margenOpPct = ingresoBaseOp > 0 ? (gananciaOp / ingresoBaseOp) * 100 : 0;
    
    document.getElementById('res-margen-operacion').innerText = margenOpPct.toFixed(2) + '%';
    document.getElementById('res-ganancia-operacion').innerText = formatoMoneda.format(gananciaOp);

    const totalesActuales = calcularTotales(obtenerVentasFiltradas());
    document.getElementById('res-margen-actual').innerText = totalesActuales.margenPct.toFixed(2) + '%';

    if (ingresoBaseOp === 0 && costoTotalOp === 0 && beneficiosExtraOp === 0) {
        document.getElementById('res-margen-proyectado').innerText = totalesActuales.margenPct.toFixed(2) + '%';
        document.getElementById('res-impacto').innerText = '0.00 pts';
        document.getElementById('res-ingreso-minimo').innerText = '$ 0';
        document.getElementById('res-mc-requerido').innerText = '$ 0';
        return;
    }

    const nuevoIngresoTotal = totalesActuales.ingresoTotal + ingresoBaseOp;
    const nuevaGananciaTotal = totalesActuales.gananciaTotal + gananciaOp;
    const nuevoMargenPct = nuevoIngresoTotal > 0 ? (nuevaGananciaTotal / nuevoIngresoTotal) * 100 : 0;
    const impacto = nuevoMargenPct - totalesActuales.margenPct;

    document.getElementById('res-margen-proyectado').innerText = nuevoMargenPct.toFixed(2) + '%';
    
    const elImpacto = document.getElementById('res-impacto');
    const cajaImpacto = document.getElementById('caja-impacto');
    
    if (impacto > 0) {
        elImpacto.innerText = `Sube el margen en +${impacto.toFixed(2)} pts`;
        elImpacto.style.color = 'var(--color-exito)'; cajaImpacto.style.backgroundColor = '#f0fdf4'; cajaImpacto.style.borderColor = '#bbf7d0';
    } else if (impacto < 0) {
        elImpacto.innerText = `Baja el margen en ${impacto.toFixed(2)} pts`;
        elImpacto.style.color = 'var(--color-alerta)'; cajaImpacto.style.backgroundColor = '#fef2f2'; cajaImpacto.style.borderColor = '#fecaca';
    } else {
        elImpacto.innerText = `Sin impacto (0.00 pts)`;
        elImpacto.style.color = 'var(--color-primario)'; cajaImpacto.style.backgroundColor = '#f8fafc'; cajaImpacto.style.borderColor = 'var(--color-borde)';
    }

    const obj = State.objetivoMargenMes / 100;
    const I_actual = totalesActuales.ingresoTotal;
    const G_actual = totalesActuales.gananciaTotal;
    
    let ingresoMinimoTotalOp = (obj * I_actual - G_actual + costoTotalOp - beneficiosExtraOp) / (1 - obj);
    ingresoMinimoTotalOp = Math.max(0, ingresoMinimoTotalOp);
    
    const ingresoMinimoUnidad = ingresoMinimoTotalOp / cantidad;
    const mcRequeridoUnidad = Math.max(0, ingresoMinimoUnidad - facturadoU);

    document.getElementById('obj-meta-display').innerText = State.objetivoMargenMes.toFixed(2) + '%';
    document.getElementById('res-ingreso-minimo').innerText = formatoMoneda.format(ingresoMinimoUnidad);
    document.getElementById('res-mc-requerido').innerText = formatoMoneda.format(mcRequeridoUnidad);
}

/* ==========================================
   7. LISTENERS
   ========================================== */
function inicializarEventos() {
    const selectInicio = document.getElementById('selector-marca-inicio');
    const btnIngresar = document.getElementById('btn-ingresar');
    
    selectInicio.addEventListener('change', (e) => {
        State.marcaActual = e.target.value; btnIngresar.disabled = false;
    });

    btnIngresar.addEventListener('click', () => {
        document.getElementById('pantalla-seleccion').classList.add('oculta');
        document.getElementById('pantalla-dashboard').classList.remove('oculta');
        document.getElementById('selector-marca-rapido').value = State.marcaActual;
        document.getElementById('titulo-marca-actual').innerText = State.marcaActual;
        actualizarDashboard();
    });

    document.getElementById('selector-mes').value = State.mesActual;
    document.getElementById('selector-mes').addEventListener('change', (e) => { State.mesActual = e.target.value; actualizarDashboard(); });
    
    document.getElementById('selector-marca-rapido').addEventListener('change', (e) => {
        State.marcaActual = e.target.value; 
        document.getElementById('titulo-marca-actual').innerText = State.marcaActual; 
        actualizarDashboard();
    });

    document.getElementById('btn-abrir-simulador').addEventListener('click', abrirSimulador);
    document.getElementById('btn-volver-dashboard').addEventListener('click', () => {
        document.getElementById('pantalla-simulador').classList.add('oculta');
        document.getElementById('pantalla-dashboard').classList.remove('oculta');
    });

    document.getElementById('sim-modelo').addEventListener('change', (e) => {
        const modeloSeleccionado = e.target.value;
        const selectVersion = document.getElementById('sim-version');
        
        selectVersion.innerHTML = '<option value="" disabled selected>Seleccione versión...</option>';
        selectVersion.disabled = false;
        
        const versiones = State.vehiculosDb.filter(v => v.marca.toUpperCase() === State.marcaActual.toUpperCase() && v.modelo === modeloSeleccionado);
        versiones.forEach(v => {
            const option = document.createElement('option');
            option.value = v.id; option.innerText = v.version;
            selectVersion.appendChild(option);
        });
    });

    document.getElementById('sim-version').addEventListener('change', autocompletarValoresSimulador);
    document.getElementById('sim-iva').addEventListener('change', recalcularFacturado);
    
    const inputsMoneda = ['sim-precio-lista', 'sim-facturado', 'sim-mc', 'sim-costo', 'sim-incentivo', 'sim-bono', 'sim-otros-ingresos', 'sim-otros-costos'];
    inputsMoneda.forEach(id => {
        const el = document.getElementById(id);
        el.addEventListener('input', (e) => {
            formatearInputMoneda(e); 
            if (id === 'sim-precio-lista') {
                recalcularFacturado();
            } else {
                calcularImpactoEnVivo();
            }
        });
    });
    
    document.getElementById('sim-cantidad').addEventListener('input', calcularImpactoEnVivo);
}

async function iniciarApp() {
    await cargarBaseDeDatos(); 
    inicializarEventos();
}

document.addEventListener('DOMContentLoaded', iniciarApp);