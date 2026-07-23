/* ==========================================
   1. ESTADO GLOBAL DE LA APLICACIÓN (testeo)
   ========================================== */
const State = {
    ventas: [],
    vehiculosDb: [],
    marcaActual: 'Volkswagen',
    mesActual: '2026-07', 
    objetivoGananciaMes: 40000000, 
    objetivoMargenMes: 8.0 
};

/* ==========================================
   2. DATOS DE PRUEBA (MOCK DATA)
   ========================================== */
const mockVentas = [
    { fecha: '2026-07-17', marca: 'Volkswagen', modelo: 'Taos', valorFacturado: 57900000, mcNoFacturado: 1300000, costoUnidad: 57000000, incentivoFabrica: 2500000, bonoPatentamiento: 500000, otrosIngresos: 0, otrosCostos: 150000 },
    { fecha: '2026-07-17', marca: 'Ford', modelo: 'Ranger', valorFacturado: 61000000, mcNoFacturado: 0, costoUnidad: 59000000, incentivoFabrica: 1500000, bonoPatentamiento: 200000, otrosIngresos: 0, otrosCostos: 125000 },
    { fecha: '2026-07-18', marca: 'Ford', modelo: 'Territory', valorFacturado: 45000000, mcNoFacturado: 500000, costoUnidad: 43000000, incentivoFabrica: 1000000, bonoPatentamiento: 100000, otrosIngresos: 0, otrosCostos: 100000 },
    { fecha: '2026-07-19', marca: 'Volkswagen', modelo: 'Amarok', valorFacturado: 65000000, mcNoFacturado: 0, costoUnidad: 61000000, incentivoFabrica: 2000000, bonoPatentamiento: 300000, otrosIngresos: 0, otrosCostos: 200000 },
    { fecha: '2026-07-20', marca: 'Ford', modelo: 'Ranger', valorFacturado: 62000000, mcNoFacturado: 0, costoUnidad: 59500000, incentivoFabrica: 1500000, bonoPatentamiento: 200000, otrosIngresos: 0, otrosCostos: 125000 }
];

// Base de datos de vehículos con Precios de Lista (CON IVA) y Tasas
const mockVehiculos = [
    { id: 1, marca: 'Volkswagen', modelo: 'Taos', version: 'Highline 250 TSI', precioLista: 71390000, iva: 21, costoEstimado: 55000000, incentivo: 2500000, bono: 500000, mc: 1000000 },
    { id: 2, marca: 'Volkswagen', modelo: 'Amarok', version: 'V6 Extreme', precioLista: 75140000, iva: 10.5, costoEstimado: 62000000, incentivo: 2000000, bono: 300000, mc: 0 },
    { id: 3, marca: 'Volkswagen', modelo: 'Polo', version: 'Track', precioLista: 30250000, iva: 21, costoEstimado: 23000000, incentivo: 1000000, bono: 0, mc: 0 },
    { id: 4, marca: 'Ford', modelo: 'Ranger', version: 'Limited+ 3.0 V6', precioLista: 71825000, iva: 10.5, costoEstimado: 60000000, incentivo: 1500000, bono: 200000, mc: 0 },
    { id: 5, marca: 'Ford', modelo: 'Territory', version: 'Titanium', precioLista: 55660000, iva: 21, costoEstimado: 42500000, incentivo: 1000000, bono: 100000, mc: 500000 }
];

/* ==========================================
   3. FUNCIONES CORE DE CÁLCULO
   ========================================== */
const formatoMoneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

// Lógica financiera idéntica a tu Excel
function calcularOperacion(v) {
    // Para el divisor del margen solo se toma el Facturado + MC
    const ingresoBase = (v.valorFacturado || 0) + (v.mcNoFacturado || 0);
    
    // Los incentivos/bonos van a la ganancia física pero NO inflan el Facturado base
    const beneficiosExtra = (v.incentivoFabrica || 0) + (v.bonoPatentamiento || 0) + (v.otrosIngresos || 0);
    const costoTotal = (v.costoUnidad || 0) + (v.otrosCostos || 0);
    
    const gananciaBruta = ingresoBase + beneficiosExtra - costoTotal;
    const margenPct = ingresoBase > 0 ? (gananciaBruta / ingresoBase) * 100 : 0;
    
    return { ingresoBase, gananciaBruta, margenPct };
}

function obtenerVentasFiltradas() {
    return State.ventas.filter(v => {
        const fechaVenta = v.fecha.substring(0, 7);
        return fechaVenta === State.mesActual && v.marca === State.marcaActual;
    });
}

function calcularTotales(ventas) {
    let ingresoTotal = 0, gananciaTotal = 0;
    ventas.forEach(v => {
        const calc = calcularOperacion(v);
        ingresoTotal += calc.ingresoBase; // Sumamos la Base (Facturado + MC)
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
        if (!modelos[v.modelo]) { modelos[v.modelo] = { unidades: 0, ingresoTotal: 0, gananciaTotal: 0 }; }
        modelos[v.modelo].unidades += 1;
        modelos[v.modelo].ingresoTotal += calc.ingresoBase;
        modelos[v.modelo].gananciaTotal += calc.gananciaBruta;
        totalUnidades += 1;
    });
    const resultado = [];
    for (const nombre in modelos) {
        const m = modelos[nombre];
        resultado.push({
            nombre: nombre, unidades: m.unidades, mixPct: (m.unidades / totalUnidades) * 100, 
            ingresoTotal: m.ingresoTotal, gananciaTotal: m.gananciaTotal, gananciaPromedioUnidad: m.gananciaTotal / m.unidades,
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
    const elBrecha = document.getElementById('kpi-brecha');
    if (brecha > 0) {
        elBrecha.innerText = formatoMoneda.format(brecha);
        elBrecha.style.color = 'var(--color-alerta)';
    } else {
        elBrecha.innerText = '¡Objetivo Superado!';
        elBrecha.style.color = 'var(--color-exito)';
    }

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
        contenedor.innerHTML = '<p style="color: var(--color-exito); font-weight:bold;">No hay brecha. ¡Buen trabajo en el mes!</p>';
        return;
    }
    desglose.forEach(m => {
        const brechaAsignada = brecha * (m.mixPct / 100);
        const unidadesSugeridas = Math.ceil(brechaAsignada / m.gananciaPromedioUnidad);
        if (unidadesSugeridas > 0) {
            const card = document.createElement('div');
            card.className = 'card-mix';
            card.innerHTML = `<span class="modelo-nombre">${m.nombre}</span><span class="modelo-cantidad">${unidadesSugeridas} unid.</span>`;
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

    const selectVehiculo = document.getElementById('sim-vehiculo');
    selectVehiculo.innerHTML = '<option value="" disabled selected>Seleccione un vehículo...</option>';
    
    const vehiculosMarca = State.vehiculosDb.filter(v => v.marca === State.marcaActual);
    vehiculosMarca.forEach(v => {
        const option = document.createElement('option');
        option.value = v.id;
        option.innerText = `${v.modelo} - ${v.version}`;
        selectVehiculo.appendChild(option);
    });

    document.getElementById('sim-cantidad').value = 1;
    document.getElementById('sim-precio-lista').value = '';
    document.getElementById('sim-facturado').value = '';
    
    calcularImpactoEnVivo();
}

function autocompletarValoresSimulador() {
    const idVehiculo = Number(document.getElementById('sim-vehiculo').value);
    const vehiculo = State.vehiculosDb.find(v => v.id === idVehiculo);
    
    if (vehiculo) {
        document.getElementById('sim-precio-lista').value = vehiculo.precioLista;
        document.getElementById('sim-iva').value = vehiculo.iva;
        document.getElementById('sim-mc').value = vehiculo.mc || 0;
        document.getElementById('sim-costo').value = vehiculo.costoEstimado;
        document.getElementById('sim-incentivo').value = vehiculo.incentivo || 0;
        document.getElementById('sim-bono').value = vehiculo.bono || 0;
        document.getElementById('sim-otros-ingresos').value = 0;
        document.getElementById('sim-otros-costos').value = 0;
        
        recalcularFacturado(); 
    }
}

function recalcularFacturado() {
    const precioLista = Number(document.getElementById('sim-precio-lista').value) || 0;
    const iva = Number(document.getElementById('sim-iva').value) || 21;
    
    // Le quitamos el IVA al precio
    const facturado = precioLista / (1 + (iva / 100));
    document.getElementById('sim-facturado').value = Math.round(facturado);
    
    calcularImpactoEnVivo();
}

function calcularImpactoEnVivo() {
    const cantidad = Number(document.getElementById('sim-cantidad').value) || 1;
    
    // Leer valores de los inputs (Por unidad)
    const facturadoU = Number(document.getElementById('sim-facturado').value) || 0;
    const mcU = Number(document.getElementById('sim-mc').value) || 0;
    const otrosIngresosU = Number(document.getElementById('sim-otros-ingresos').value) || 0;
    
    const costoU = Number(document.getElementById('sim-costo').value) || 0;
    const incentivoU = Number(document.getElementById('sim-incentivo').value) || 0;
    const bonoU = Number(document.getElementById('sim-bono').value) || 0;
    const otrosCostosU = Number(document.getElementById('sim-otros-costos').value) || 0;

    // Calcular Operación en base a cantidad de vehículos
    const ingresoBaseOp = (facturadoU + mcU) * cantidad;
    const beneficiosExtraOp = (incentivoU + bonoU + otrosIngresosU) * cantidad;
    const costoTotalOp = (costoU + otrosCostosU) * cantidad;
    
    const gananciaOp = ingresoBaseOp + beneficiosExtraOp - costoTotalOp;
    const margenOpPct = ingresoBaseOp > 0 ? (gananciaOp / ingresoBaseOp) * 100 : 0;
    
    document.getElementById('res-margen-operacion').innerText = margenOpPct.toFixed(2) + '%';
    document.getElementById('res-ganancia-operacion').innerText = formatoMoneda.format(gananciaOp);

    // Contexto del Mes
    const totalesActuales = calcularTotales(obtenerVentasFiltradas());
    document.getElementById('res-margen-actual').innerText = totalesActuales.margenPct.toFixed(2) + '%';

    if (ingresoBaseOp === 0 && costoTotalOp === 0 && beneficiosExtraOp === 0) {
        document.getElementById('res-margen-proyectado').innerText = totalesActuales.margenPct.toFixed(2) + '%';
        document.getElementById('res-impacto').innerText = '0.00 pts';
        document.getElementById('res-ingreso-minimo').innerText = '$ 0';
        document.getElementById('res-mc-requerido').innerText = '$ 0';
        return;
    }

    // Impacto Proyectado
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

    // --- ASISTENTE DE CIERRE (Misma matemática que el Excel) ---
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
    // --- Inicio ---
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

    // --- Dashboard ---
    document.getElementById('selector-mes').value = State.mesActual;
    document.getElementById('selector-mes').addEventListener('change', (e) => { State.mesActual = e.target.value; actualizarDashboard(); });
    document.getElementById('selector-marca-rapido').addEventListener('change', (e) => {
        State.marcaActual = e.target.value; document.getElementById('titulo-marca-actual').innerText = State.marcaActual; actualizarDashboard();
    });

    // --- Simulador ---
    document.getElementById('btn-abrir-simulador').addEventListener('click', abrirSimulador);
    document.getElementById('btn-volver-dashboard').addEventListener('click', () => {
        document.getElementById('pantalla-simulador').classList.add('oculta');
        document.getElementById('pantalla-dashboard').classList.remove('oculta');
    });

    // Eventos del Simulador
    document.getElementById('sim-vehiculo').addEventListener('change', autocompletarValoresSimulador);
    
    // Eventos que provocan recálculo del Facturado base (Precio/IVA)
    document.getElementById('sim-precio-lista').addEventListener('input', recalcularFacturado);
    document.getElementById('sim-iva').addEventListener('change', recalcularFacturado);

    // Eventos que actualizan sólo los resultados
    const inputsDirectos = ['sim-cantidad', 'sim-facturado', 'sim-mc', 'sim-costo', 'sim-incentivo', 'sim-bono', 'sim-otros-ingresos', 'sim-otros-costos'];
    inputsDirectos.forEach(id => {
        document.getElementById(id).addEventListener('input', calcularImpactoEnVivo);
    });
}

function iniciarApp() {
    State.ventas = mockVentas; 
    State.vehiculosDb = mockVehiculos; 
    inicializarEventos();
}

document.addEventListener('DOMContentLoaded', iniciarApp);