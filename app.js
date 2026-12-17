const API_URL = "https://script.google.com/macros/s/AKfycbwxLV0-xTamu9C88viphX9Rp2RdbIWNIyKeijutvsAS8tzLvYkiUGKiXmpnPyS6mSPA/exec";

const form = document.getElementById("form-movimiento");
const btnGuardar = document.getElementById("btn-guardar");
const estado = document.getElementById("estado");
const lista = document.getElementById("lista-movimientos");
const totalIngresosEl = document.getElementById("total-ingresos");
const totalEgresosEl = document.getElementById("total-egresos");
const balanceEl = document.getElementById("balance");

document.addEventListener("DOMContentLoaded", cargarMovimientos);

async function cargarMovimientos() {
  estado.textContent = "Cargando datos...";
  try {
    const res = await fetch(API_URL);
    const datos = await res.json();
    renderizar(datos);
    estado.textContent = "";
  } catch (err) {
    estado.textContent = "Error al conectar con Google Sheets.";
    console.error(err);
  }
}

function renderizar(datos) {
  lista.innerHTML = "";
  let ingresos = 0;
  let egresos = 0;

  [...datos].reverse().forEach(item => {
    const monto = Number(item.monto) || 0;
    if (item.tipo === "Ingreso") ingresos += monto;
    else egresos += monto;

    const li = document.createElement("li");
    const claseMonto = item.tipo === "Ingreso" ? "verde" : "rojo";
    const signo = item.tipo === "Ingreso" ? "+" : "-";

    li.innerHTML = `
      <div class="item-info">
        <strong>${item.concepto}</strong>
        <span class="item-fecha">${formatearFecha(item.fecha)}</span>
      </div>
      <span class="${claseMonto}"><strong>${signo} S/ ${monto.toFixed(2)}</strong></span>
    `;
    lista.appendChild(li);
  });

  totalIngresosEl.textContent = `S/ ${ingresos.toFixed(2)}`;
  totalEgresosEl.textContent = `S/ ${egresos.toFixed(2)}`;
  balanceEl.textContent = `S/ ${(ingresos - egresos).toFixed(2)}`;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  btnGuardar.disabled = true;
  estado.textContent = "Guardando...";

  const nuevo = {
    fecha: new Date().toLocaleString("es-PE"),
    tipo: document.getElementById("tipo").value,
    concepto: document.getElementById("concepto").value.trim(),
    monto: parseFloat(document.getElementById("monto").value)
  };

  try {
    await fetch(API_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nuevo)
    });

    form.reset();
    estado.textContent = "¡Guardado en Google Sheets!";
    setTimeout(cargarMovimientos, 800);
  } catch (err) {
    estado.textContent = "No se pudo guardar.";
    console.error(err);
  } finally {
    btnGuardar.disabled = false;
  }
});

function formatearFecha(fecha) {
  if (!fecha) return "";
  return String(fecha);
}