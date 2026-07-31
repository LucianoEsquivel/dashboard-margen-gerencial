/* ==========================================
   1. ESTADO GLOBAL Y API
   ========================================== */
const URL_GOOGLE_SCRIPT = "https://script.google.com/macros/s/AKfycbzJjzeuNh_Z535PJP4_VvEQysI5i62rp6INbrA4ZSIHEi3LyV9JDf3DNcQVeUcUFk06sA/exec";

const State = {
    ventas: [],
    vehiculosDb: [],
    marcaActual: 'Volkswagen',
    mesActual: '2026-07', 
    objetivoGananciaMes: 40000000, 
    objetivoMargenMes: 8.0
};

/* ==========================================
   2. DATOS (MOCK VENTAS & FETCH DB)
   ========================================== */
const mockVentas = [
    { fecha: '2026-07-17', marca: 'Volkswagen', modelo: 'Taos', valorFacturado: 57900000, mcNoFacturado: 1300000, costoUnidad: 57000000, incentivoFabrica: 2500000, bonoPatentamiento: 500000, otrosIngresos: 0, otrosCostos: 150000 },
    { fecha: '2026-07-17', marca: 'Ford', modelo: 'Ranger', valorFacturado: 61000000, mcNoFacturado: 0, costoUnidad: 59000000, incentivoFabrica: 1500000, bonoPatentamiento: 200000, otrosIngresos: 0, otrosCostos: 125000 },
    { fecha: '2026-07-18', marca: 'Ford', modelo: 'Territory', valorFacturado: 45000000, mcNoFacturado: 500000, costoUnidad: 43000000, incentivoFabrica: 1000000, bonoPatentamiento: 100000, otrosIngresos: 0, otrosCostos: 100000 },
    { fecha: '2026-07-19', marca: 'Volkswagen', modelo: 'Amarok', valorFacturado: 65000000, mcNoFacturado: 0, costoUnidad: 61000000, incentivoFabrica: 2000000, bonoPatentamiento: 300000, otrosIngresos: 0, otrosCostos: 200000 },
    { fecha: '2026-07-20', marca: 'Ford', modelo: 'Ranger', valorFacturado: 62000000, mcNoFacturado: 0, costoUnidad: 59500000, incentivoFabrica: 1500000, bonoPatentamiento: 200000, otrosIngresos: 0, otrosCostos: 125000 }
];

async function cargarBaseDeDatos() {
    try {
        const respuesta = await fetch(URL_GOOGLE_SCRIPT);
        const datosJson = await respuesta.json(); 
        
        const vehiculosFormateados = [];
        
        datosJson.forEach(item => {
            const id = String(item['ID'] || '').trim();
            if (!id) return; 
            
            const marca = String(item['Marca'] || '').trim();
            const modelo = String(item['Modelo'] || '').trim();
            const version = String(item['Version'] || '').trim();
            
            const limpiarNumero = (val) => {
                if (typeof val === 'number') return val;
                return Number(String(val).replace(/[^0-9,-]+/g, '').replace(',', '.')) || 0;
            };
            
            const ivaDecimal = limpiarNumero(item['IVA']);
            const ivaPct = ivaDecimal < 1 && ivaDecimal > 0 ? ivaDecimal * 100 : (ivaDecimal || 21); 
            
            let precioBase = limpiarNumero(item['Valor facturado']);
            let costoBase = limpiarNumero(item['Costo unidad']);
            const incentivo = limpiarNumero(item['Incentivo fábrica']);
            
            // Tratamiento inteligente de Impuestos (VW neto vs Ford Bruto)
            if (marca.toUpperCase() === 'FORD') {
                precioBase = precioBase / (1 + (ivaPct / 100));
                costoBase = costoBase / (1 + (ivaPct / 100));
            }

            vehiculosFormateados.push({
                id: id,
                marca: marca,
                modelo: modelo,
                version: version,
                precioLista: precioBase, // Se guarda neto en el motor interno
                iva: ivaPct,
                costoEstimado: costoBase, // Se guarda neto en el motor interno
                incentivo: incentivo,
                bono: 0,
                mc: 0 
            });
        });
        
        State.vehiculosDb = vehiculosFormateados;
        console.log("¡Base de datos conectada en vivo!", State.vehiculosDb);
        
    } catch (error) {
        console.error("Error al cargar la base de datos:", error);
        alert("Hubo un error al conectar con Google Sheets.");
    }
}

/* ==========================================
   3. FUNCIONES CORE DE CÁLCULO
   ========================================== */
const formatoMoneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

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
            modelos[v.modelo] = { unidades: 0, ingresoTotal: 0, gananciaTotal: 0 }; 
        }
        modelos[v.modelo].unidades += 1;
        modelos[v.modelo].ingresoTotal += calc.ingresoBase;
        modelos[v.modelo].gananciaTotal += calc.gananciaBruta;
        totalUnidades += 1;
    });
    
    const resultado = [];
    for (const nombre in modelos) {
        const m = modelos[nombre];
        resultado.push({
            nombre: nombre, 
            unidades: m.unidades, 
            mixPct: (m.unidades / totalUnidades) * 100, 
            ingresoTotal: m.ingresoTotal, 
            gananciaTotal: m.gananciaTotal, 
            gananciaPromedioUnidad: m.gananciaTotal / m.unidades,
            margenPct: m.ingresoTotal > 0 ? (m.gananciaTotal / m.ingresoTotal) * 100 : 0
        });
    }
    return resultado.sort((a, b) => b.gananciaTotal - a.gananciaTotal);
}

/* ==========================================
   4. RENDERIZADO DEL DASHBOARD
   ========================================== */
function actualizarDashboard() {
    const ventasFiltradas = obtenerVentasFiltradas();
    const totales = calcularTotales(ventasFiltradas);
    
    document.getElementById('kpi-margen-actual').innerText = totales.margenPct.toFixed(2) + '%';
    document.getElementById('kpi-margen-objetivo').innerText = State.objetivoMargenMes.toFixed(2) + '%';
    document.getElementById('kpi-ganancia-acumulada').innerText = formatoMoneda.format(totales.gananciaTotal);
    document.getElementById('kpi-ganancia-objetivo').innerText = formatoMoneda.format(State.objetivoGananciaMes);
    
    document.getElementById('kpi-margen-actual').style.color = totales.margenPct >= State.objetivoMargenMes ? 'var(--color-exito)' : 'var(--color-primario)';

    const brecha = State.objetivoGananciaMes - totales.gananciaTotal;
    
    const desglose = calcularDesgloseModelos(ventasFiltradas);
    const tbody = document.getElementById('tbody-familias');
    tbody.innerHTML = '';
    
    desglose.forEach(m => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${m.nombre}</strong></td>
            <td>${m.unidades}</td>
            <td>${formatoMoneda.format(m.ingresoTotal)}</td>
            <td>${formatoMoneda.format(m.gananciaTotal)}</td>
            <td><strong>${m.margenPct.toFixed(2)}%</strong></td>
        `;
        tbody.appendChild(tr);
    });
    
    actualizarRecomendador(desglose, brecha);
}

function actualizarRecomendador(desglose, brecha) {
    const contenedor = document.getElementById('contenedor-recomendaciones');
    contenedor.innerHTML = '';
    
    if (brecha <= 0 || desglose.length === 0) {
        contenedor.innerHTML = '<p style="color: var(--color-exito); font-weight:bold;">¡No hay brecha! Excelente trabajo en el mes.</p>';
        return;
    }
    
    desglose.forEach(m => {
        const brechaAsignada = brecha * (m.mixPct / 100);
        const unidadesSugeridas = Math.ceil(brechaAsignada / m.gananciaPromedioUnidad);
        
        if (unidadesSugeridas > 0) {
            const card = document.createElement('div');
            card.className = 'card-mix';
            // Versión detallada con rentabilidad promedio
            card.innerHTML = `
                <div class="mix-info">
                    <span class="modelo-nombre">${m.nombre}</span>
                    <span class="modelo-detalle">Aporta ${formatoMoneda.format(m.gananciaPromedioUnidad)} (Margen: ${m.margenPct.toFixed(1)}%) c/u</span>
                </div>
                <span class="modelo-cantidad">${unidadesSugeridas} unid.</span>
            `;
            contenedor.appendChild(card);
        }
    });
}

/* ==========================================
   5. LÓGICA DEL SIMULADOR A PANTALLA COMPLETA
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
    
    // Obtener modelos únicos para el primer selector
    const modelosUnicos = [...new Set(vehiculosMarca.map(v => v.modelo))];
    modelosUnicos.sort().forEach(mod => {
        const option = document.createElement('option');
        option.value = mod;
        option.innerText = mod;
        selectModelo.appendChild(option);
    });
    
    document.getElementById('sim-cantidad').value = 1;
    document.getElementById('sim-precio-lista').value = '';
    document.getElementById('sim-facturado').value = '';
    
    calcularImpactoEnVivo();
}

function autocompletarValoresSimulador() {
    const idVehiculo = document.getElementById('sim-version').value;
    const vehiculo = State.vehiculosDb.find(v => String(v.id) === String(idVehiculo));
    
    if (vehiculo) {
        // En el input mostramos SIEMPRE el precio inflado con IVA (para mantener el UX)
        // VW (que venía neto de fábrica) se infla acá, y Ford (que se limpió en el fetch) vuelve a inflarse.
        // Así, la función recalcularFacturado() hace la matemática perfecta para ambas al leer el dropdown de IVA.
        const precioConIva = vehiculo.precioLista * (1 + (vehiculo.iva / 100));
        
        document.getElementById('sim-precio-lista').value = Math.round(precioConIva);
        document.getElementById('sim-iva').value = vehiculo.iva; 
        document.getElementById('sim-mc').value = vehiculo.mc || 0;
        document.getElementById('sim-costo').value = Math.round(vehiculo.costoEstimado); 
        document.getElementById('sim-incentivo').value = Math.round(vehiculo.incentivo) || 0;
        document.getElementById('sim-bono').value = vehiculo.bono || 0;
        document.getElementById('sim-otros-ingresos').value = 0;
        document.getElementById('sim-otros-costos').value = 0;
        
        recalcularFacturado(); 
    }
}

function recalcularFacturado() {
    const precioLista = Number(document.getElementById('sim-precio-lista').value) || 0;
    const iva = Number(document.getElementById('sim-iva').value) || 21;
    
    // El sistema siempre deduce el IVA para saber la base real del cálculo.
    const facturado = precioLista / (1 + (iva / 100));
    document.getElementById('sim-facturado').value = Math.round(facturado);
    
    calcularImpactoEnVivo();
}

function calcularImpactoEnVivo() {
    const cantidad = Number(document.getElementById('sim-cantidad').value) || 1;
    
    const facturadoU = Number(document.getElementById('sim-facturado').value) || 0;
    const mcU = Number(document.getElementById('sim-mc').value) || 0;
    const otrosIngresosU = Number(document.getElementById('sim-otros-ingresos').value) || 0;
    
    const costoU = Number(document.getElementById('sim-costo').value) || 0;
    const incentivoU = Number(document.getElementById('sim-incentivo').value) || 0;
    const bonoU = Number(document.getElementById('sim-bono').value) || 0;
    const otrosCostosU = Number(document.getElementById('sim-otros-costos').value) || 0;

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
        elImpacto.style.color = 'var(--color-exito)';
        cajaImpacto.style.backgroundColor = '#f0fdf4';
        cajaImpacto.style.borderColor = '#bbf7d0';
    } else if (impacto < 0) {
        elImpacto.innerText = `Baja el margen en ${impacto.toFixed(2)} pts`;
        elImpacto.style.color = 'var(--color-alerta)';
        cajaImpacto.style.backgroundColor = '#fef2f2';
        cajaImpacto.style.borderColor = '#fecaca';
    } else {
        elImpacto.innerText = `Sin impacto (0.00 pts)`;
        elImpacto.style.color = 'var(--color-primario)';
        cajaImpacto.style.backgroundColor = '#f8fafc';
        cajaImpacto.style.borderColor = 'var(--color-borde)';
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
   6. LISTENERS
   ========================================== */
function inicializarEventos() {
    const selectInicio = document.getElementById('selector-marca-inicio');
    const btnIngresar = document.getElementById('btn-ingresar');
    
    selectInicio.addEventListener('change', (e) => {
        State.marcaActual = e.target.value;
        btnIngresar.disabled = false;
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

    // Eventos del Simulador (Dos pasos)
    document.getElementById('sim-modelo').addEventListener('change', (e) => {
        const modeloSeleccionado = e.target.value;
        const selectVersion = document.getElementById('sim-version');
        
        selectVersion.innerHTML = '<option value="" disabled selected>Seleccione versión...</option>';
        selectVersion.disabled = false;
        
        const versiones = State.vehiculosDb.filter(v => 
            v.marca.toUpperCase() === State.marcaActual.toUpperCase() && 
            v.modelo === modeloSeleccionado
        );
        
        versiones.forEach(v => {
            const option = document.createElement('option');
            option.value = v.id;
            option.innerText = v.version;
            selectVersion.appendChild(option);
        });
    });

    document.getElementById('sim-version').addEventListener('change', autocompletarValoresSimulador);
    
    document.getElementById('sim-precio-lista').addEventListener('input', recalcularFacturado);
    document.getElementById('sim-iva').addEventListener('change', recalcularFacturado);
    
    const inputsDirectos = ['sim-cantidad', 'sim-facturado', 'sim-mc', 'sim-costo', 'sim-incentivo', 'sim-bono', 'sim-otros-ingresos', 'sim-otros-costos'];
    inputsDirectos.forEach(id => {
        document.getElementById(id).addEventListener('input', calcularImpactoEnVivo);
    });
}

async function iniciarApp() {
    State.ventas = mockVentas; 
    await cargarBaseDeDatos(); 
    inicializarEventos();
}

document.addEventListener('DOMContentLoaded', iniciarApp);