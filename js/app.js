/*
  Visor de documentos PDF para GitHub Pages.
  Lista los PDF de la carpeta configurada leyendo el repositorio con la API
  pública de GitHub, de modo que basta con subir un PDF para que aparezca.

  Estructura esperada:  documentos/<supuesto>/<sección>/<documento>.pdf
*/
(() => {
  "use strict";

  const C = Object.assign({ carpeta: "documentos" }, window.VISOR_CONFIG || {});
  const $ = (s) => document.querySelector(s);
  const PDFJS = window.pdfjsLib;
  if (PDFJS) PDFJS.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const estado = {
    docs: [],
    grupos: [],
    grupo: null,         // supuesto activo
    texto: "",
    abiertas: new Set(), // secciones desplegadas (clave grupo|sección)
    sel: -1,             // documento en la vista previa (índice en estado.docs)
    completo: -1         // documento abierto a pantalla completa
  };

  /* ---------- Textos de cabecera ---------- */
  $("#titulo").textContent = C.titulo || "Visor de documentos";
  $("#antetitulo").textContent = C.antetitulo || "Documentación simulada";
  $("#descripcion").textContent = C.descripcion || "";
  const tituloPagina = (C.titulo || "Visor de documentos") + " — El Profesor Who";
  document.title = tituloPagina;

  /* ---------- Utilidades ---------- */
  const normalizar = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Los nombres de archivo suelen ir sin tildes: corregimos las palabras más habituales.
  const TILDES = {
    liquidacion: "liquidación", notificacion: "notificación", comunicacion: "comunicación",
    confirmacion: "confirmación", financiacion: "financiación", documentacion: "documentación",
    cesion: "cesión", gestion: "gestión", operacion: "operación", nomina: "nómina", nominas: "nóminas",
    credito: "crédito", creditos: "créditos", pagare: "pagaré", pagares: "pagarés",
    electronica: "electrónica", electronico: "electrónico", deposito: "depósito", poliza: "póliza",
    prestamo: "préstamo", interes: "interés", periodo: "período", numero: "número", ordenes: "órdenes"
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

  const ICONOS = [
    [/libro registro|mayor/, "fa-book"],
    [/factoring|confirming|forfaiting|anticipo|descuento|remesa/, "fa-hand-holding-dollar"],
    [/factura/, "fa-file-invoice"],
    [/albaran|pedido|envio|transporte/, "fa-truck"],
    [/nomina|rlc|rnt|seguros sociales|personal/, "fa-money-check"],
    [/recibo|ticket/, "fa-receipt"],
    [/banco|bancari|extracto|transferencia|prestamo|cuenta/, "fa-building-columns"],
    [/letra|pagare|cheque|efecto|sepa|mandato/, "fa-money-bill-wave"],
    [/modelo|hacienda|iva|irpf|impuesto/, "fa-landmark"],
    [/contrato|oferta|escritura/, "fa-file-signature"],
    [/inventario|existencia|almacen/, "fa-boxes-stacked"]
  ];
  const icono = (texto) => {
    const t = normalizar(texto);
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

  function describir(ruta, tam) {
    const prefijo = C.carpeta.replace(/^\/+|\/+$/g, "") + "/";
    const relativa = ruta.slice(prefijo.length);
    const partes = relativa.split("/");
    const archivo = partes.pop();
    const titulo = limpiar(archivo.replace(/\.pdf$/i, ""));
    const grupo = partes.length ? limpiar(partes[0]) : "General";
    const seccion = partes.length > 1 ? partes.slice(1).map(limpiar).join(" · ") : "Documentos";
    const num = (archivo.match(/^(\d+)[\s._-]/) || [])[1] || "";
    const url = ruta.split("/").map(encodeURIComponent).join("/");
    return { relativa, titulo, grupo, seccion, num, url, tam };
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

  /* ---------- Pestañas de supuestos ---------- */
  function pintarPestanas() {
    $("#pestanas").innerHTML = estado.grupos.map((g, i) => {
      const n = estado.docs.filter((d) => d.grupo === g).length;
      const activo = g === estado.grupo;
      const corto = (C.nombresCortos || {})[g] || g;
      return `<button class="pestana" role="tab" aria-selected="${activo}" data-grupo="${escapar(g)}" title="${escapar(g)}">
        <span class="pestana-num">${i + 1}</span><span class="pestana-nombre">${escapar(g)}</span><span class="pestana-corto">${escapar(corto)}</span>
        <span class="pestana-total">${n} doc.</span></button>`;
    }).join("");
  }

  $("#pestanas").addEventListener("click", (e) => {
    const b = e.target.closest(".pestana");
    if (!b || b.dataset.grupo === estado.grupo) return;
    cambiarGrupo(b.dataset.grupo);
  });

  function cambiarGrupo(grupo, docInicial) {
    estado.grupo = grupo;
    estado.texto = "";
    $("#buscar").value = "";
    const docsGrupo = estado.docs.filter((d) => d.grupo === grupo);
    const primero = docInicial !== undefined ? estado.docs[docInicial] : docsGrupo[0];
    estado.abiertas = new Set(primero ? [grupo + "|" + primero.seccion] : []);
    pintarPestanas();
    pintarAcordeon();
    if (primero && !esMovil()) seleccionar(estado.docs.indexOf(primero));
    else limpiarPreview();
  }

  /* ---------- Acordeón ---------- */
  function pintarAcordeon() {
    const q = normalizar(estado.texto.trim());
    const secciones = [];
    estado.docs.forEach((d, i) => {
      if (d.grupo !== estado.grupo) return;
      if (q && !normalizar(d.titulo + " " + d.seccion).includes(q)) return;
      let s = secciones[secciones.length - 1];
      if (!s || s.nombre !== d.seccion) secciones.push(s = { nombre: d.seccion, docs: [] });
      s.docs.push(i);
    });

    if (!secciones.length) {
      $("#acordeon").innerHTML = `<p class="acordeon-vacio">Ningún documento coincide con la búsqueda.</p>`;
      return;
    }

    $("#acordeon").innerHTML = secciones.map((s) => {
      const clave = estado.grupo + "|" + s.nombre;
      const abierta = q ? true : estado.abiertas.has(clave);
      return `<div class="apartado${abierta ? " abierta" : ""}">
        <button class="seccion-cab" aria-expanded="${abierta}" data-clave="${escapar(clave)}">
          <i class="fa-solid ${icono(s.nombre)} seccion-icono"></i>
          <span class="seccion-nombre">${escapar(s.nombre)}</span>
          <span class="seccion-total">${s.docs.length}</span>
          <i class="fa-solid fa-chevron-down seccion-flecha"></i>
        </button>
        <ul class="seccion-docs">${s.docs.map((i) => {
          const d = estado.docs[i];
          return `<li><button class="doc${i === estado.sel ? " activo" : ""}" data-i="${i}" title="${escapar(d.titulo)}">
            <span class="doc-num">${escapar(d.num || "·")}</span><span class="doc-titulo">${escapar(d.titulo)}</span></button></li>`;
        }).join("")}</ul>
      </div>`;
    }).join("");
  }

  $("#acordeon").addEventListener("click", (e) => {
    const cab = e.target.closest(".seccion-cab");
    if (cab) {
      const clave = cab.dataset.clave;
      if (estado.abiertas.has(clave)) estado.abiertas.delete(clave); else estado.abiertas.add(clave);
      const sec = cab.parentElement;
      sec.classList.toggle("abierta");
      cab.setAttribute("aria-expanded", sec.classList.contains("abierta"));
      return;
    }
    const doc = e.target.closest(".doc");
    if (!doc) return;
    const i = Number(doc.dataset.i);
    if (esMovil()) irA(i);            // en el móvil no hay vista previa: abrimos directamente
    else seleccionar(i);
  });
  $("#acordeon").addEventListener("dblclick", (e) => {
    const doc = e.target.closest(".doc");
    if (doc) irA(Number(doc.dataset.i));
  });

  $("#buscar").addEventListener("input", (e) => { estado.texto = e.target.value; pintarAcordeon(); });

  const esMovil = () => window.matchMedia("(max-width: 900px)").matches;

  /* ---------- Renderizado de PDF (vista previa y pantalla completa) ---------- */
  function crearLienzo(contenedor, opciones) {
    return { contenedor, pdf: null, turno: 0, escala: null, ajuste: 1, ...opciones };
  }

  async function cargar(v, doc) {
    const turno = ++v.turno;
    v.escala = null;
    v.contenedor.innerHTML = `<div class="cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando documento…</div>`;
    v.contenedor.scrollTop = 0;
    if (v.pdf) { v.pdf.destroy(); v.pdf = null; }

    if (!PDFJS) {
      // Sin PDF.js (CDN bloqueado): usamos el visor del navegador.
      v.contenedor.innerHTML = `<iframe src="${doc.url}" title="${escapar(doc.titulo)}"></iframe>`;
      return;
    }
    try {
      const pdf = await PDFJS.getDocument(doc.url).promise;
      if (turno !== v.turno) return pdf.destroy();
      v.pdf = pdf;
      await pintar(v);
    } catch (err) {
      if (turno !== v.turno) return;
      v.contenedor.innerHTML = `<div class="aviso"><strong>No se ha podido abrir el documento.</strong><br>
        Si lo acabáis de subir, GitHub tarda un par de minutos en publicarlo. Probad también a
        <a href="${doc.url}" target="_blank" rel="noopener">abrirlo en otra pestaña</a>.</div>`;
    }
  }

  // conservar = true: vuelve a dibujar a otra escala sin parpadeo (se dibuja aparte y se cambia de golpe,
  // manteniendo la posición de desplazamiento). Se usa al hacer zoom.
  async function pintar(v, conservar) {
    const pdf = v.pdf;
    if (!pdf) return;
    const turno = ++v.turno;
    const z = v.contenedor;
    const ancho = z.clientWidth - v.margen;
    const ratio = window.devicePixelRatio || 1;
    const primera = await pdf.getPage(1);
    if (turno !== v.turno) return;
    v.ajuste = Math.min(ancho / primera.getViewport({ scale: 1 }).width, v.maxAjuste);
    const escala = v.escala ?? v.ajuste;
    if (v.alCambiarEscala) v.alCambiarEscala(escala);

    const nuevos = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pagina = i === 1 ? primera : await pdf.getPage(i);
      if (turno !== v.turno) return;
      const vp = pagina.getViewport({ scale: escala });
      // Los móviles no admiten lienzos enormes: limitamos la resolución a unos 16 megapíxeles por página.
      const r = Math.min(ratio, Math.sqrt(16e6 / (vp.width * vp.height)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width * r);
      canvas.height = Math.floor(vp.height * r);
      canvas.style.width = Math.floor(vp.width) + "px";
      canvas.style.height = Math.floor(vp.height) + "px";
      canvas.dataset.w = vp.width;
      canvas.dataset.h = vp.height;
      canvas.setAttribute("aria-label", "Página " + i + " de " + pdf.numPages);
      if (conservar) nuevos.push(canvas);
      else {
        if (i === 1) z.replaceChildren(canvas); else z.appendChild(canvas);
        if (i === 1) { v.escalaPintada = v.escalaVisual = escala; if (v.alPintar) v.alPintar(); }
      }
      await pagina.render({
        canvasContext: canvas.getContext("2d"),
        viewport: vp,
        transform: r !== 1 ? [r, 0, 0, r, 0, 0] : null
      }).promise;
    }
    if (conservar && turno === v.turno) {
      const sl = z.scrollLeft, st = z.scrollTop;
      z.replaceChildren(...nuevos);
      z.scrollLeft = sl; z.scrollTop = st;
      v.escalaPintada = v.escalaVisual = escala;
      if (v.alPintar) v.alPintar();
    }
  }

  const preview = crearLienzo($("#preview"), { margen: 32, maxAjuste: 1.6 });
  const completo = crearLienzo($("#paginas"), {
    margen: window.innerWidth < 760 ? 16 : 40,
    maxAjuste: 1.5,
    alCambiarEscala: (e) => { $("#zoom").textContent = Math.round(e * 100) + " %"; },
    // Si el documento ampliado no cabe a lo ancho, el gesto horizontal sirve para moverlo, no para cambiar de documento.
    alPintar: () => {
      const z = $("#paginas");
      z.classList.toggle("ancho", z.scrollWidth > z.clientWidth + 4);
    }
  });

  /* ---------- Vista previa ---------- */
  function seleccionar(i) {
    const d = estado.docs[i];
    if (!d) return;
    estado.sel = i;
    document.querySelectorAll(".doc.activo").forEach((b) => b.classList.remove("activo"));
    const boton = document.querySelector(`.doc[data-i="${i}"]`);
    if (boton) boton.classList.add("activo");
    $("#preview-cat").hidden = false;
    $("#preview-cat").innerHTML = `<i class="fa-solid ${icono(d.seccion + " " + d.titulo)}"></i> ${escapar(d.seccion)}${d.num ? " · Doc. " + escapar(d.num) : ""}`;
    $("#preview-titulo").textContent = d.titulo;
    $("#ampliar").disabled = false;
    cargar(preview, d);
  }

  function limpiarPreview() {
    estado.sel = -1;
    preview.turno++;
    $("#preview-cat").hidden = true;
    $("#preview-titulo").textContent = "Selecciona un documento";
    $("#ampliar").disabled = true;
    preview.contenedor.innerHTML = `<div class="preview-vacio"><i class="fa-regular fa-file-lines"></i><p>Elige un documento en el menú de la izquierda.</p></div>`;
  }

  $("#preview").addEventListener("click", (e) => {
    if (estado.sel >= 0 && !e.target.closest("a")) irA(estado.sel);
  });
  $("#ampliar").addEventListener("click", () => estado.sel >= 0 && irA(estado.sel));

  /* ---------- Pantalla completa ---------- */
  const docsDelGrupo = () => estado.docs.map((d, i) => i).filter((i) => estado.docs[i].grupo === estado.grupo);

  function abrirCompleto(i) {
    const d = estado.docs[i];
    if (!d) return;
    if (d.grupo !== estado.grupo) cambiarGrupo(d.grupo, i);
    if (estado.sel !== i && !esMovil()) {
      estado.abiertas.add(d.grupo + "|" + d.seccion);
      pintarAcordeon();
      seleccionar(i);
    }
    estado.completo = i;
    const lista = docsDelGrupo();
    const pos = lista.indexOf(i);

    $("#visor-titulo").textContent = d.titulo;
    $("#visor-cat").innerHTML = `<i class="fa-solid ${icono(d.seccion + " " + d.titulo)}"></i> ${escapar(d.seccion)}${d.num ? " · " + escapar(d.num) : ""}`;
    $("#abrir").href = d.url;
    $("#descargar").href = d.url;
    $("#descargar").setAttribute("download", d.relativa.split("/").pop());
    $("#anterior").disabled = pos <= 0;
    $("#siguiente").disabled = pos === lista.length - 1;
    $("#posicion").textContent = (pos + 1) + " / " + lista.length;
    mostrarPista();
    document.title = d.titulo + " — Visor de documentos";

    $("#visor").hidden = false;
    document.body.classList.add("sin-scroll");
    $("#cerrar").focus();
    cargar(completo, d);
  }

  function cerrarCompleto() {
    completo.turno++;
    if (completo.pdf) { completo.pdf.destroy(); completo.pdf = null; }
    estado.completo = -1;
    $("#visor").hidden = true;
    $("#paginas").innerHTML = "";
    document.body.classList.remove("sin-scroll");
    document.title = tituloPagina;
  }

  const irA = (i) => { location.hash = "ver=" + encodeURIComponent(estado.docs[i].relativa); };
  const atras = () => {
    history.replaceState(null, "", location.pathname + location.search);
    cerrarCompleto();
  };
  const desplazar = (paso) => {
    const lista = docsDelGrupo();
    const destino = lista[lista.indexOf(estado.completo) + paso];
    if (destino !== undefined) irA(destino);
  };

  $("#cerrar").addEventListener("click", atras);
  $("#anterior").addEventListener("click", () => desplazar(-1));
  $("#siguiente").addEventListener("click", () => desplazar(1));
  /* ---------- Zoom ---------- */
  const limitar = (e) => Math.min(4, Math.max(completo.ajuste * 0.6, e));

  // Amplía al instante estirando lo ya dibujado y manteniendo quieto el punto (fx, fy) de la pantalla.
  function zoomVisual(nueva, fx, fy, origen) {
    const z = $("#paginas");
    const o = origen || { sl: z.scrollLeft, st: z.scrollTop, fx, fy, escala: completo.escalaVisual };
    const k = nueva / completo.escalaPintada;
    z.querySelectorAll("canvas").forEach((c) => {
      c.style.width = Math.floor(c.dataset.w * k) + "px";
      c.style.height = Math.floor(c.dataset.h * k) + "px";
    });
    const f = nueva / o.escala;
    z.scrollLeft = (o.sl + o.fx) * f - fx;
    z.scrollTop = (o.st + o.fy) * f - fy;
    completo.escalaVisual = nueva;
    $("#zoom").textContent = Math.round(nueva * 100) + " %";
  }

  let redibujo;
  function fijarZoom(nueva, fx, fy) {
    if (!completo.pdf || !completo.escalaPintada) return;
    const z = $("#paginas");
    nueva = limitar(nueva);
    if (Math.abs(nueva - completo.ajuste) / completo.ajuste < 0.04) nueva = completo.ajuste;
    zoomVisual(nueva, fx ?? z.clientWidth / 2, fy ?? z.clientHeight / 2);
    completo.escala = nueva;
    clearTimeout(redibujo);
    redibujo = setTimeout(() => pintar(completo, true), 120);
  }

  const zoom = (f) => fijarZoom((completo.escalaVisual || completo.ajuste) * f);
  $("#mas").addEventListener("click", () => zoom(1.2));
  $("#menos").addEventListener("click", () => zoom(1 / 1.2));
  $("#ajustar").addEventListener("click", () => { completo.escala = null; pintar(completo, true); });

  document.addEventListener("keydown", (e) => {
    if ($("#visor").hidden) return;
    if (e.key === "Escape") atras();
    else if (e.key === "+" || e.key === "=") zoom(1.2);
    else if (e.key === "-") zoom(1 / 1.2);
    else if (e.key === "ArrowRight" && e.altKey) desplazar(1);
    else if (e.key === "ArrowLeft" && e.altKey) desplazar(-1);
  });

  let temporizador;
  window.addEventListener("resize", () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      completo.margen = window.innerWidth < 760 ? 16 : 40;
      if (!$("#visor").hidden && completo.escala === null) pintar(completo);
      if (preview.pdf && !esMovil()) pintar(preview);
    }, 200);
  });

  /* ---------- Deslizar para cambiar de documento (pantallas táctiles) ---------- */
  (() => {
    const zona = $("#paginas");
    let x0 = 0, y0 = 0, dx = 0, activo = false, horizontal = null;

    const recolocar = (animado) => {
      zona.style.transition = animado ? "transform .2s ease, opacity .2s ease" : "none";
      zona.style.transform = "";
      zona.style.opacity = "";
    };
    const enBorde = (sentido) => {
      const lista = docsDelGrupo();
      const pos = lista.indexOf(estado.completo);
      return sentido > 0 ? pos >= lista.length - 1 : pos <= 0;
    };

    zona.addEventListener("touchstart", (e) => {
      activo = e.touches.length === 1 && !zona.classList.contains("ancho");
      if (!activo) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
      dx = 0; horizontal = null;
      zona.style.transition = "none";
    }, { passive: true });

    zona.addEventListener("touchmove", (e) => {
      if (!activo) return;
      if (e.touches.length !== 1) { activo = false; recolocar(true); return; }
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (horizontal === null && (Math.abs(mx) > 10 || Math.abs(my) > 10)) horizontal = Math.abs(mx) > Math.abs(my) * 1.2;
      if (!horizontal) return;
      dx = mx;
      const resistencia = enBorde(dx < 0 ? 1 : -1) ? 0.3 : 1;   // en el primero y el último, el gesto "rebota"
      zona.style.transform = `translateX(${dx * resistencia}px)`;
      zona.style.opacity = String(1 - Math.min(Math.abs(dx) / 700, 0.35));
    }, { passive: true });

    const soltar = () => {
      if (!activo) return;
      activo = false;
      const paso = dx < 0 ? 1 : -1;
      const umbral = Math.min(90, zona.clientWidth * 0.22);
      if (!horizontal || Math.abs(dx) < umbral || enBorde(paso)) return recolocar(true);

      // Sale el documento actual hacia el lado del gesto y entra el siguiente por el contrario.
      zona.style.transition = "transform .16s ease-in, opacity .16s ease-in";
      zona.style.transform = `translateX(${paso > 0 ? -100 : 100}%)`;
      zona.style.opacity = "0";
      setTimeout(() => {
        desplazar(paso);
        zona.style.transition = "none";
        zona.style.transform = `translateX(${paso > 0 ? 35 : -35}%)`;
        void zona.offsetWidth;
        recolocar(true);
      }, 160);
    };
    zona.addEventListener("touchend", soltar);
    zona.addEventListener("touchcancel", () => { activo = false; recolocar(true); });
  })();

  /* ---------- Pellizcar para ampliar y doble toque (pantallas táctiles) ---------- */
  (() => {
    const zona = $("#paginas");
    let pellizco = null;
    const medio = (t, r) => ({ x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top });
    const distancia = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    zona.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 2 || !completo.pdf) return;
      clearTimeout(redibujo);
      const m = medio(e.touches, zona.getBoundingClientRect());
      pellizco = { d0: distancia(e.touches), escala: completo.escalaVisual, sl: zona.scrollLeft, st: zona.scrollTop, fx: m.x, fy: m.y };
    }, { passive: true });

    zona.addEventListener("touchmove", (e) => {
      if (!pellizco || e.touches.length !== 2) return;
      e.preventDefault();                 // que el navegador no amplíe toda la página
      const m = medio(e.touches, zona.getBoundingClientRect());
      const nueva = limitar(pellizco.escala * distancia(e.touches) / pellizco.d0);
      zoomVisual(nueva, m.x, m.y, pellizco);   // amplía y, a la vez, sigue el movimiento de los dos dedos
    }, { passive: false });

    const fin = (e) => {
      if (!pellizco || e.touches.length >= 2) return;
      pellizco = null;
      let nueva = completo.escalaVisual;
      if (Math.abs(nueva - completo.ajuste) / completo.ajuste < 0.04) {
        zoomVisual(completo.ajuste, zona.clientWidth / 2, 0);
        nueva = completo.ajuste;
      }
      completo.escala = nueva;
      pintar(completo, true);
    };
    zona.addEventListener("touchend", fin);
    zona.addEventListener("touchcancel", fin);

    // Doble toque: amplía al 220 % del ancho de pantalla en el punto tocado, o vuelve al ancho de pantalla.
    let ultimo = { t: 0, x: 0, y: 0 }, inicio = null;
    zona.addEventListener("touchstart", (e) => {
      inicio = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null;
    }, { passive: true });
    zona.addEventListener("touchend", (e) => {
      if (!inicio || e.touches.length || !e.changedTouches.length) return;
      const t = e.changedTouches[0];
      if (Math.hypot(t.clientX - inicio.x, t.clientY - inicio.y) > 12 || Date.now() - inicio.t > 300) { ultimo.t = 0; return; }
      const ahora = Date.now();
      if (ahora - ultimo.t < 320 && Math.hypot(t.clientX - ultimo.x, t.clientY - ultimo.y) < 40) {
        ultimo.t = 0;
        const r = zona.getBoundingClientRect();
        const ampliado = completo.escalaVisual > completo.ajuste * 1.05;
        fijarZoom(ampliado ? completo.ajuste : completo.ajuste * 2.2, t.clientX - r.left, t.clientY - r.top);
      } else ultimo = { t: ahora, x: t.clientX, y: t.clientY };
    });

    // Safari (iPhone) usa sus propios eventos de gesto para ampliar la página: los anulamos dentro del visor.
    ["gesturestart", "gesturechange"].forEach((n) =>
      document.addEventListener(n, (e) => { if (!$("#visor").hidden) e.preventDefault(); }, { passive: false }));
  })();

  // Aviso del gesto: solo en pantallas táctiles y solo las primeras veces.
  function mostrarPista() {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    let vistas = 0;
    try { vistas = Number(localStorage.getItem("visor:pista") || 0); } catch (e) { /* sin almacenamiento */ }
    if (vistas >= 2) return;
    try { localStorage.setItem("visor:pista", String(vistas + 1)); } catch (e) { /* nada */ }
    const pista = $("#pista");
    pista.hidden = false;
    pista.classList.remove("fuera");
    clearTimeout(mostrarPista.t);
    mostrarPista.t = setTimeout(() => {
      pista.classList.add("fuera");
      setTimeout(() => { pista.hidden = true; }, 400);
    }, 2600);
  }

  /* ---------- Enlaces directos: #ver=carpeta/archivo.pdf ---------- */
  function segunHash() {
    const m = location.hash.match(/^#ver=(.+)$/);
    if (!m) { if (!$("#visor").hidden) cerrarCompleto(); return; }
    const relativa = decodeURIComponent(m[1]);
    const i = estado.docs.findIndex((d) => d.relativa === relativa);
    if (i >= 0) abrirCompleto(i);
  }
  window.addEventListener("hashchange", segunHash);

  /* ---------- Arranque ---------- */
  (async () => {
    $("#acordeon").innerHTML = `<div class="cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando documentos…</div>`;
    try {
      estado.docs = await cargarDocumentos();
      estado.grupos = [...new Set(estado.docs.map((d) => d.grupo))];
      if (!estado.docs.length) {
        $("#explorador").hidden = true;
        const aviso = $("#aviso");
        aviso.hidden = false;
        aviso.innerHTML = `<strong>Todavía no hay documentos.</strong> Subid los PDF a la carpeta <code>${escapar(C.carpeta)}/</code> del repositorio y aparecerán aquí en un par de minutos.`;
        return;
      }
      cambiarGrupo(estado.grupos[0]);
      segunHash();
    } catch (err) {
      $("#explorador").hidden = true;
      const aviso = $("#aviso");
      aviso.hidden = false;
      aviso.innerHTML = `<strong>No he podido cargar la lista de documentos.</strong><br>${err.message}`;
    }
  })();
})();
