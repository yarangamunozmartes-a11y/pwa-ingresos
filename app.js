"use strict";
    const $ = (id) => document.getElementById(id);
    let movimientos = [];
    let ocupado = false;
    let conexion = null;
    let conectado = false;
    const STORAGE_KEY = "maria-pwa-connection-v1:" + new URL("./", window.location.href).pathname;
    let installPrompt;
    const badge = (text) => $("connectionBadge").textContent = text;
    const estadoConexion = (text, tipo = "") => {
      $("connectionStatus").textContent = text;
      $("connectionStatus").className = "status" + (tipo ? " " + tipo : "");
    };

    function validarUrl(value) {
      const url = new URL(value.trim());
      if (url.protocol !== "https:" || url.hostname !== "script.google.com" ||
          url.username || url.password || url.port || url.search || url.hash ||
          !/^\/(?:a\/macros\/[^/]+\/|macros\/)s\/[A-Za-z0-9_-]+\/exec\/?$/.test(url.pathname)) {
        throw new Error("Usa la URL de implementación de Apps Script que termina en /exec.");
      }
      return url.href.replace(/\/$/, "");
    }

    function guardarConexion() {
      try {
        localStorage.removeItem(STORAGE_KEY);
        if ($("rememberKey").checked && conexion) localStorage.setItem(STORAGE_KEY, JSON.stringify(conexion));
      } catch (_) {}
    }

    function recuperarConexion() {
      try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (!data || typeof data.key !== "string" || !data.key.trim()) return;
        conexion = { url: validarUrl(data.url), key: data.key };
        $("apiUrl").value = conexion.url;
        $("apiKey").value = conexion.key;
        $("rememberKey").checked = true;
      } catch (_) {
        try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      }
    }

    $("connectionForm").addEventListener("submit", async event => {
      event.preventDefault();
      if (ocupado) return;
      try {
        const url = validarUrl($("apiUrl").value);
        const key = $("apiKey").value.trim();
        if (!key) throw new Error("Introduce la clave privada de Apps Script.");
        conexion = {url, key};
        conectado = false;
        movimientos = [];
        cancelarEdicion();
        renderizar();
        try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
        await cargarDatos();
        if (conectado) {
          guardarConexion();
          estadoConexion("Conexión correcta.", "ok");
          $("connectionPanel").open = false;
        }
      } catch (error) {
        estadoConexion(textoError(error), "error");
      }
    });

    $("disconnectBtn").addEventListener("click", () => {
      if (ocupado) return;
      conexion = null;
      conectado = false;
      movimientos = [];
      $("apiKey").value = "";
      $("rememberKey").checked = false;
      guardarConexion();
      cancelarEdicion();
      renderizar();
      mensajeLista("Conecta Google Sheets para ver los movimientos.");
      badge("Sin conectar");
      estadoConexion("Acceso eliminado de este dispositivo.", "ok");
      estado("Conecta Google Sheets para registrar movimientos.");
      actualizarControles();
    });

    $("refreshBtn").addEventListener("click", cargarDatos);
    $("cancelBtn").addEventListener("click", cancelarEdicion);

    function hoy() {
      const date = new Date();
      const pad = n => String(n).padStart(2, "0");
      return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
    }
    $("fecha").value = hoy();

    function estado(mensaje, tipo = "") {
      $("estado").textContent = mensaje;
      $("estado").className = "status" + (tipo ? " " + tipo : "");
    }

    function actualizarControles() {
      const bloqueado = ocupado || !conectado || !navigator.onLine;
      $("submitBtn").disabled = bloqueado;
      $("refreshBtn").disabled = ocupado || !conexion || !navigator.onLine;
      $("connectBtn").disabled = ocupado || !navigator.onLine;
      $("disconnectBtn").disabled = ocupado;
      for (const id of ["apiUrl", "apiKey", "rememberKey"]) $(id).disabled = ocupado;
      $("cancelBtn").disabled = ocupado;
      for (const id of ["tipo", "fecha", "descripcion", "monto"]) $(id).disabled = bloqueado;
      document.querySelectorAll(".actions button").forEach(btn => btn.disabled = bloqueado);
    }

    function textoError(error) {
      return error && error.message ? error.message : String(error || "Error desconocido.");
    }

    async function llamarServidor(nombre, datos) {
      if (!conexion) throw new Error("Primero conecta Google Sheets.");
      if (!navigator.onLine) throw new Error("No hay conexión a Internet.");
      const body = nombre === "obtenerMovimientos" ? {action: "list"} : {...datos};
      body.key = conexion.key;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      try {
        // POST simple: sin cabeceras personalizadas y sin preflight de aplicación/json.
        const response = await fetch(conexion.url, {
          method: "POST",
          headers: {"Content-Type": "text/plain;charset=UTF-8"},
          body: JSON.stringify(body),
          redirect: "follow",
          credentials: "omit",
          signal: controller.signal,
          cache: "no-store"
        });
        if (!response.ok) throw new Error("Apps Script respondió con HTTP " + response.status + ".");
        const text = await response.text();
        let result;
        try { result = JSON.parse(text); }
        catch (_) { throw new Error("El servidor no devolvió JSON. Verifica la implementación pública y el Code.gs nuevo."); }
        if (!result || result.status === "error") throw new Error(result && result.message || "Operación rechazada.");
        return nombre === "obtenerMovimientos" ? result.movimientos : result;
      } catch (error) {
        if (error.name === "AbortError") throw new Error("Se agotó el tiempo de conexión.");
        if (error instanceof TypeError) throw new Error("No se pudo comunicar con Apps Script. Verifica la URL, los permisos y tu conexión.");
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }

    async function consultar() {
      const data = await llamarServidor("obtenerMovimientos");
      if (!Array.isArray(data)) throw new Error("El servidor no devolvió una lista de movimientos.");
      movimientos = data.map(m => ({
        id: String(m.id),
        fecha: String(m.fecha || ""),
        tipo: String(m.tipo),
        descripcion: String(m.descripcion || ""),
        monto: Number(m.monto)
      }));
      renderizar();
    }

    async function cargarDatos() {
      if (ocupado) return;
      ocupado = true;
      actualizarControles();
      badge("Conectando...");
      estado("Sincronizando con Google Sheets...");
      try {
        await consultar();
        conectado = true;
        badge("Conectado a Google Sheets");
        estadoConexion("Conexión correcta.", "ok");
        estado("Conectado a Google Sheets.", "ok");
      } catch (error) {
        conectado = false;
        badge(navigator.onLine ? "Error de conexión" : "Sin Internet");
        estadoConexion(textoError(error), "error");
        if (!movimientos.length) mensajeLista("No se pudieron cargar los movimientos.");
        estado(textoError(error), "error");
      } finally {
        ocupado = false;
        actualizarControles();
      }
    }

    function mensajeLista(mensaje) {
      const div = document.createElement("div");
      div.className = "loader";
      div.textContent = mensaje;
      $("listaMovimientos").replaceChildren(div);
    }

    function renderizar() {
      const lista = $("listaMovimientos");
      let ingresos = 0, egresos = 0;
      lista.replaceChildren();

      if (!movimientos.length) mensajeLista("Sin movimientos registrados aún.");
      [...movimientos].reverse().forEach(m => {
        const esIngreso = m.tipo === "Ingreso";
        const monto = Number.isFinite(m.monto) ? m.monto : 0;
        // Sumar en céntimos evita acumulaciones de coma flotante.
        if (esIngreso) ingresos += Math.round(monto * 100);
        else if (m.tipo === "Egreso") egresos += Math.round(monto * 100);

        const div = document.createElement("div");
        div.className = "item " + (esIngreso ? "ingreso" : "egreso");
        const info = document.createElement("div");
        info.className = "item-info";
        const titulo = document.createElement("h4");
        titulo.textContent = m.descripcion;
        const detalle = document.createElement("small");
        detalle.textContent = m.fecha.split("T")[0] + " • " + m.tipo;
        info.append(titulo, detalle);

        const right = document.createElement("div");
        right.className = "item-right";
        const amount = document.createElement("span");
        amount.className = "monto";
        amount.textContent = (esIngreso ? "+" : "-") + " S/ " + monto.toFixed(2);
        const actions = document.createElement("div");
        actions.className = "actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "Editar";
        edit.setAttribute("aria-label", "Editar " + m.descripcion);
        edit.addEventListener("click", () => editar(m.id));
        const del = document.createElement("button");
        del.type = "button";
        del.textContent = "Eliminar";
        del.setAttribute("aria-label", "Eliminar " + m.descripcion);
        del.addEventListener("click", () => eliminar(m.id));
        actions.append(edit, del);
        right.append(amount, actions);
        div.append(info, right);
        lista.appendChild(div);
      });

      $("totalIngresos").textContent = "S/ " + (ingresos / 100).toFixed(2);
      $("totalEgresos").textContent = "S/ " + (egresos / 100).toFixed(2);
      $("saldoTotal").textContent = "S/ " + ((ingresos - egresos) / 100).toFixed(2);
      actualizarControles();
    }

    $("txForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (ocupado || !conectado || !navigator.onLine) return;

      const id = $("editId").value;
      const payload = {
        action: id ? "update" : "create", id,
        fecha: $("fecha").value,
        tipo: $("tipo").value,
        descripcion: $("descripcion").value.trim(),
        monto: Number($("monto").value)
      };
      if (!payload.descripcion || !Number.isFinite(payload.monto) || payload.monto <= 0) {
        estado("Escribe una descripción y un monto mayor que cero.", "error");
        return;
      }
      ocupado = true;
      actualizarControles();
      $("submitBtn").textContent = "Guardando...";
      estado("Guardando en Google Sheets...");
      try {
        const result = await llamarServidor("guardarMovimiento", payload);
        if (!result || result.status !== (id ? "updated" : "ok")) {
          throw new Error("El servidor no confirmó el guardado.");
        }
        cancelarEdicion();

        // Si la escritura se confirmó, no pedir duplicar el movimiento ante un fallo de lectura.
        try {
          await consultar();
          estado(id ? "Movimiento actualizado." : "Movimiento guardado.", "ok");
        } catch (error) {
          estado("El movimiento se guardó, pero no se pudo actualizar la lista. Pulsa Actualizar.", "error");
        }
      } catch (error) {
        estado(textoError(error) + " Si no sabes si se guardó, pulsa Actualizar antes de reintentar.", "error");
      } finally {
        ocupado = false;
        $("submitBtn").textContent = $("editId").value ? "Actualizar Movimiento" : "Guardar Movimiento";
        actualizarControles();
      }
    });

    function editar(id) {
      if (ocupado || !conectado || !navigator.onLine) return;
      const m = movimientos.find(item => item.id === id);
      if (!m) return;
      $("editId").value = m.id;
      $("tipo").value = m.tipo;
      $("fecha").value = m.fecha.split("T")[0];
      $("descripcion").value = m.descripcion;
      $("monto").value = m.monto;
      $("submitBtn").textContent = "Actualizar Movimiento";
      $("cancelBtn").style.display = "block";
      estado("");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function cancelarEdicion() {
      $("txForm").reset();
      $("editId").value = "";
      $("fecha").value = hoy();
      $("submitBtn").textContent = "Guardar Movimiento";
      $("cancelBtn").style.display = "none";
      estado("");
    }

    async function eliminar(id) {
      if (ocupado || !conectado || !navigator.onLine || !confirm("¿Eliminar este registro?")) return;
      ocupado = true;
      actualizarControles();
      estado("Eliminando de Google Sheets...");
      try {
        const result = await llamarServidor("guardarMovimiento", { action: "delete", id });
        if (!result || result.status !== "deleted") {
          throw new Error("El servidor no confirmó la eliminación.");
        }
        if ($("editId").value === id) cancelarEdicion();
        try {
          await consultar();
          estado("Movimiento eliminado.", "ok");
        } catch (error) {
          estado("El movimiento se eliminó, pero no se pudo actualizar la lista. Pulsa Actualizar.", "error");
        }
      } catch (error) {
        estado(textoError(error), "error");
      } finally {
        ocupado = false;
        actualizarControles();
      }
    }

    window.addEventListener("offline", () => {
      conectado = false;
      badge("Sin Internet");
      estado("Sin conexión. No se pueden guardar cambios hasta volver a estar en línea.", "error");
      actualizarControles();
    });
    window.addEventListener("online", () => {
      actualizarControles();
      if (conexion) cargarDatos();
    });

    window.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      installPrompt = event;
      $("installBtn").hidden = false;
    });
    $("installBtn").addEventListener("click", async () => {
      if (!installPrompt) return;
      await installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      $("installBtn").hidden = true;
    });
    window.addEventListener("appinstalled", () => {
      $("installBtn").hidden = true;
      installPrompt = null;
    });
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("./sw.js").catch(error => console.error("Service worker:", error));
    }

    recuperarConexion();
    actualizarControles();
    if (conexion && navigator.onLine) cargarDatos();
    else {
      $("connectionPanel").open = !conexion;
      mensajeLista(conexion ? "Sin conexión a Internet." : "Conecta Google Sheets para ver los movimientos.");
      estado(conexion ? "Sin conexión a Internet." : "Introduce la URL y clave de Apps Script para empezar.");
    }
