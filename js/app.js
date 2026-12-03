/*
  Visor de documentos PDF para GitHub Pages.
  Lista los PDF de la carpeta configurada leyendo el repositorio con la API
  pública de GitHub, de modo que basta con subir un PDF para que aparezca.
*/
(() => {
  "use strict";

  const C = Object.assign({ carpeta: "documentos" }, window.VISOR_CONFIG || {});
  const $ = (s) => document.querySelector(s);

  const estado = {
    docs: [],        // todos los documentos
    visibles: [],    // los que pasan el filtro
    categoria: "Todas",
    texto: "",
    actual: -1,      // índice en estado.docs del documento abierto
    pdf: null,
    escala: null,    // null = ajustar al ancho
    turno: 0         // evita mezclar renderizados si se cambia rápido
  };

  /* ---------- Textos de cabecera ---------- */
  $("#titulo").textContent = C.titulo || "Visor de documentos";
  $("#antetitulo").textContent = C.antetitulo || "Documentación simulada";
  $("#descripcion").textContent = C.descripcion || "";
  if (C.titulo) document.title = C.titulo + " — El Profesor Who";

  /* ---------- Utilidades ---------- */
  const normalizar = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  const escapar = (t) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const tamano = (bytes) => {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / 1024 / 1024).toFixed(1).replace(".", ",") + " MB";
  };

  const ICONOS = [
    [/libro registro|mayor/, "fa-book"],
    [/factoring|confirming|forfaiting|anticipo|descuento|remesa/, "fa-hand-holding-dollar"],
    [/factura/, "fa-file-invoice"],
    [/albaran|pedido|envio|transporte/, "fa-truck"],
    [/nomina|rlc|rnt|seguro social|seguros sociales|personal/, "fa-money-check"],
    [/recibo|ticket/, "fa-receipt"],
    [/banco|bancari|extracto|transferencia|prestamo|cuenta/, "fa-building-columns"],
    [/letra|pagare|cheque|efecto|sepa|mandato/, "fa-money-bill-wave"],
    [/modelo|hacienda|iva|irpf|impuesto/, "fa-landmark"],
    [/contrato|oferta/, "fa-file-signature"],
    [/contrato|escritura/, "fa-file-signature"],
    [/inventario|existencia|almacen/, "fa-boxes-stacked"]
  ];
  const icono = (doc) => {
    const t = normalizar(doc.seccion + " " + doc.titulo);
    for (const [re, ic] of ICONOS) if (re.test(t)) return ic;
    return "fa-file-pdf";
  };

  /* ---------- Repositorio ---------- */
  function detectarRepositorio() {
    let usuario = C.usuario, repositorio = C.repositorio;
    const host = location.hostname;
    if ((!usuario || !repositorio) && host.endsWith(".github.io")) {
      usuario = usuario || host.split(".")[0];
      const primero = location.pathname.split("/").filter(Boolean)[0];
      repositorio = repositorio || (primero && !primero.includes(".") ? primero : host);
    }
    return { usuario, repositorio };
  }

  function errorApi(r) {
    if (r.status === 403 || r.status === 429)
      return new Error("GitHub ha limitado temporalmente las consultas desde esta conexión. Esperad unos minutos y recargad la página.");
    if (r.status === 404)
      return new Error("No encuentro el repositorio. Revisad el usuario y el repositorio en <code>js/config.js</code>, y que el repositorio sea público.");
    return new Error("GitHub ha respondido con un error " + r.status + ".");
  }

  // Los nombres de archivo suelen ir sin tildes: corregimos las palabras más habituales.
  const TILDES = {
    liquidacion: "liquidación", notificacion: "notificación", comunicacion: "comunicación",
    confirmacion: "confirmación", financiacion: "financiación", documentacion: "documentación",
    cesion: "cesión", gestion: "gestión", operacion: "operación", operaciones: "operaciones",
    nomina: "nómina", nominas: "nóminas", credito: "crédito", creditos: "créditos",
    pagare: "pagaré", pagares: "pagarés", electronica: "electrónica", electronico: "electrónico",
    deposito: "depósito", poliza: "póliza", prestamo: "préstamo", interes: "interés",
    intereses: "intereses", periodo: "período", numero: "número", deposito: "depósito"
  };
  const tildar = (t) => t.replace(/[A-Za-z]+/g, (w) => {
    const c = TILDES[w.toLowerCase()];
    if (!c) return w;
    return w[0] === w[0].toUpperCase() ? c[0].toUpperCase() + c.slice(1) : c;
  });
  const limpiar = (t) => {
    const r = tildar(t.replace(/^\d+[\s._-]+/, "").replace(/_/g, " ").trim());
    return r.charAt(0).toUpperCase() + r.slice(1);
  };

  function describir(ruta, tam) {
    const prefijo = C.carpeta.replace(/^\/+|\/+$/g, "") + "/";
    const relativa = ruta.slice(prefijo.length);
    const partes = relativa.split("/");
    const archivo = partes.pop();
    const titulo = limpiar(archivo.replace(/\.pdf$/i, ""));   // "01_Factura" -> "Factura"
    const grupo = partes.length ? limpiar(partes[0]) : "General";
    const seccion = partes.slice(1).map(limpiar).join(" · ");
    const categoria = seccion || grupo;
    const url = ruta.split("/").map(encodeURIComponent).join("/");
    const num = (archivo.match(/^(\d+)[\s._-]/) || [])[1] || "";
    return { ruta, relativa, titulo, grupo, seccion, categoria, url, tam, num };
  }

  async function cargarDocumentos() {
    const { usuario, repositorio } = detectarRepositorio();
    if (!usuario || !repositorio)
      throw new Error("Indicad el usuario y el repositorio de GitHub en <code>js/config.js</code>.");

    const clave = "visor:" + usuario + "/" + repositorio;
    try {
      const guardado = JSON.parse(sessionStorage.getItem(clave) || "null");
      if (guardado && Date.now() - guardado.t < 60 * 1000) return guardado.docs;
    } catch (e) { /* sin almacenamiento: seguimos */ }

    const api = "https://api.github.com/repos/" + usuario + "/" + repositorio;
    let rama = C.rama;
    if (!rama) {
      const r = await fetch(api);
      if (!r.ok) throw errorApi(r);
      rama = (await r.json()).default_branch;
    }
    const r = await fetch(api + "/git/trees/" + encodeURIComponent(rama) + "?recursive=1");
    if (!r.ok) throw errorApi(r);
    const datos = await r.json();

    const prefijo = C.carpeta.replace(/^\/+|\/+$/g, "") + "/";
    const docs = datos.tree
      .filter((n) => n.type === "blob" && n.path.startsWith(prefijo) && /\.pdf$/i.test(n.path))
      .sort((a, b) => a.path.localeCompare(b.path, "es", { numeric: true }))
      .map((n) => describir(n.path, n.size));

    try { sessionStorage.setItem(clave, JSON.stringify({ t: Date.now(), docs })); } catch (e) { /* nada */ }
    return docs;
  }

  /* ---------- Listado ---------- */
  function pintarFiltros() {
    const grupos = ["Todas", ...new Set(estado.docs.map((d) => d.grupo))];
    $("#filtros").innerHTML = grupos.length > 2
      ? grupos.map((g) => `<button class="filtro" aria-pressed="${g === estado.categoria}" data-cat="${escapar(g)}">${escapar(g)}</button>`).join("")
      : "";
  }

  const tarjeta = (d) => `
      <a class="tarjeta" href="#ver=${encodeURIComponent(d.relativa)}">
        <span class="etiqueta"><i class="fa-solid ${icono(d)}"></i> ${d.num ? "Doc. " + escapar(d.num) : escapar(d.categoria)}</span>
        <h3>${escapar(d.titulo)}</h3>
        <div class="tarjeta-pie"><span>PDF${d.tam ? " · " + tamano(d.tam) : ""}</span><i class="fa-solid fa-arrow-right"></i></div>
      </a>`;

  function pintarListado() {
    const q = normalizar(estado.texto.trim());
    estado.visibles = estado.docs.filter((d) =>
      (estado.categoria === "Todas" || d.grupo === estado.categoria) &&
      (!q || normalizar(d.titulo + " " + d.grupo + " " + d.seccion).includes(q))
    );

    const n = estado.visibles.length;
    $("#recuento").textContent = n === 1 ? "1 documento" : n + " documentos";

    // Agrupamos por supuesto (primera carpeta) y sección (subcarpetas), respetando el orden.
    const bloques = [];
    for (const d of estado.visibles) {
      const ultimo = bloques[bloques.length - 1];
      if (ultimo && ultimo.grupo === d.grupo && ultimo.seccion === d.seccion) ultimo.docs.push(d);
      else bloques.push({ grupo: d.grupo, seccion: d.seccion, docs: [d] });
    }
    const unSoloGrupo = new Set(estado.docs.map((d) => d.grupo)).size < 2;
    let grupoPrevio = null;
    $("#rejilla").innerHTML = bloques.map((b) => {
      let cab = "";
      if (!unSoloGrupo && b.grupo !== grupoPrevio && estado.categoria === "Todas")
        cab += `<h3 class="grupo-titulo">${escapar(b.grupo)}</h3>`;
      grupoPrevio = b.grupo;
      if (b.seccion) cab += `<h4 class="seccion-titulo">${escapar(b.seccion)} <span>${b.docs.length}</span></h4>`;
      return `<section class="bloque">${cab}<div class="rejilla-tarjetas">${b.docs.map(tarjeta).join("")}</div></section>`;
    }).join("");

    const aviso = $("#aviso");
    if (!estado.docs.length) {
      aviso.hidden = false;
      aviso.innerHTML = `<strong>Todavía no hay documentos.</strong> Subid los PDF a la carpeta <code>${escapar(C.carpeta)}/</code> del repositorio y aparecerán aquí en un par de minutos.`;
    } else if (!n) {
      aviso.hidden = false;
      aviso.textContent = "Ningún documento coincide con la búsqueda.";
    } else {
      aviso.hidden = true;
    }
  }

  $("#buscar").addEventListener("input", (e) => { estado.texto = e.target.value; pintarListado(); });
  $("#filtros").addEventListener("click", (e) => {
    const b = e.target.closest(".filtro");
    if (!b) return;
    estado.categoria = b.dataset.cat;
    pintarFiltros();
    pintarListado();
  });

  /* ---------- Visor ---------- */
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }

  async function abrir(indice) {
    const doc = estado.docs[indice];
    if (!doc) return cerrar();
    estado.actual = indice;
    estado.escala = null;

    $("#visor-titulo").textContent = doc.titulo;
    $("#visor-cat").innerHTML = `<i class="fa-solid ${icono(doc)}"></i> ${escapar(doc.categoria)}${doc.num ? " · " + escapar(doc.num) : ""}`;
    $("#abrir").href = doc.url;
    $("#descargar").href = doc.url;
    $("#descargar").setAttribute("download", doc.relativa.split("/").pop());
    $("#anterior").disabled = indice === 0;
    $("#siguiente").disabled = indice === estado.docs.length - 1;
    document.title = doc.titulo + " — Visor de documentos";

    $("#visor").hidden = false;
    document.body.classList.add("sin-scroll");
    $("#cerrar").focus();

    const paginas = $("#paginas");
    const turno = ++estado.turno;
    paginas.innerHTML = `<div class="cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando documento…</div>`;
    paginas.scrollTop = 0;

    if (!window.pdfjsLib) {
      // Sin PDF.js (CDN bloqueado): usamos el visor del navegador.
      paginas.innerHTML = `<iframe src="${doc.url}" title="${escapar(doc.titulo)}"></iframe>`;
      return;
    }

    try {
      if (estado.pdf) { estado.pdf.destroy(); estado.pdf = null; }
      const pdf = await pdfjsLib.getDocument(doc.url).promise;
      if (turno !== estado.turno) return pdf.destroy();
      estado.pdf = pdf;
      await renderizar();
    } catch (err) {
      if (turno !== estado.turno) return;
      paginas.innerHTML = `<div class="aviso"><strong>No se ha podido abrir el documento.</strong><br>
        Si lo acabáis de subir, GitHub tarda un par de minutos en publicarlo. Probad también a
        <a href="${doc.url}" target="_blank" rel="noopener">abrirlo en otra pestaña</a>.</div>`;
    }
  }

  async function renderizar() {
    const pdf = estado.pdf;
    if (!pdf) return;
    const turno = ++estado.turno;
    const contenedor = $("#paginas");
    const ancho = contenedor.clientWidth - (window.innerWidth < 760 ? 16 : 40);
    const ratio = window.devicePixelRatio || 1;

    const primera = await pdf.getPage(1);
    const base = primera.getViewport({ scale: 1 });
    if (estado.escala === null) {
      // Ajustar al ancho, sin pasar del 150 % para que no quede enorme en pantallas anchas.
      estado.escalaAjuste = Math.min(ancho / base.width, 1.5);
    }
    const escala = estado.escala ?? estado.escalaAjuste;
    $("#zoom").textContent = Math.round(escala * 100) + " %";

    for (let i = 1; i <= pdf.numPages; i++) {
      const pagina = i === 1 ? primera : await pdf.getPage(i);
      if (turno !== estado.turno) return;
      const vp = pagina.getViewport({ scale: escala });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width * ratio);
      canvas.height = Math.floor(vp.height * ratio);
      canvas.style.width = Math.floor(vp.width) + "px";
      canvas.style.height = Math.floor(vp.height) + "px";
      canvas.setAttribute("aria-label", "Página " + i + " de " + pdf.numPages);
      if (i === 1) contenedor.replaceChildren(canvas); else contenedor.appendChild(canvas);
      await pagina.render({
        canvasContext: canvas.getContext("2d"),
        viewport: vp,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null
      }).promise;
    }
  }

  function zoom(factor) {
    if (!estado.pdf) return;
    const actual = estado.escala ?? estado.escalaAjuste ?? 1;
    estado.escala = Math.min(4, Math.max(0.3, actual * factor));
    renderizar();
  }

  function cerrar() {
    estado.turno++;
    estado.actual = -1;
    if (estado.pdf) { estado.pdf.destroy(); estado.pdf = null; }
    $("#visor").hidden = true;
    $("#paginas").innerHTML = "";
    document.body.classList.remove("sin-scroll");
    document.title = (C.titulo || "Visor de documentos") + " — El Profesor Who";
  }

  const irA = (indice) => { location.hash = "ver=" + encodeURIComponent(estado.docs[indice].relativa); };
  const volver = () => {
    history.replaceState(null, "", location.pathname + location.search);
    cerrar();
  };

  $("#cerrar").addEventListener("click", volver);
  $("#anterior").addEventListener("click", () => estado.actual > 0 && irA(estado.actual - 1));
  $("#siguiente").addEventListener("click", () => estado.actual < estado.docs.length - 1 && irA(estado.actual + 1));
  $("#mas").addEventListener("click", () => zoom(1.2));
  $("#menos").addEventListener("click", () => zoom(1 / 1.2));
  $("#ajustar").addEventListener("click", () => { estado.escala = null; renderizar(); });

  document.addEventListener("keydown", (e) => {
    if ($("#visor").hidden) return;
    if (e.key === "Escape") volver();
    else if (e.key === "+" || e.key === "=") zoom(1.2);
    else if (e.key === "-") zoom(1 / 1.2);
    else if (e.key === "ArrowRight" && e.altKey) $("#siguiente").click();
    else if (e.key === "ArrowLeft" && e.altKey) $("#anterior").click();
  });

  let temporizador;
  window.addEventListener("resize", () => {
    if ($("#visor").hidden || estado.escala !== null) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(renderizar, 200);
  });

  /* ---------- Enlaces directos: #ver=carpeta/archivo.pdf ---------- */
  function segunHash() {
    const m = location.hash.match(/^#ver=(.+)$/);
    if (!m) { if (!$("#visor").hidden) cerrar(); return; }
    const relativa = decodeURIComponent(m[1]);
    const i = estado.docs.findIndex((d) => d.relativa === relativa);
    if (i >= 0) abrir(i);
  }
  window.addEventListener("hashchange", segunHash);

  /* ---------- Arranque ---------- */
  (async () => {
    $("#rejilla").innerHTML = `<div class="cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando documentos…</div>`;
    try {
      estado.docs = await cargarDocumentos();
      pintarFiltros();
      pintarListado();
      segunHash();
    } catch (err) {
      $("#rejilla").innerHTML = "";
      $("#recuento").textContent = "";
      const aviso = $("#aviso");
      aviso.hidden = false;
      aviso.innerHTML = `<strong>No he podido cargar la lista de documentos.</strong><br>${err.message}`;
    }
  })();
})();
