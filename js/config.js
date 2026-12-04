/*
  Configuración del visor.

  Si publicáis la web en https://USUARIO.github.io/REPOSITORIO/
  no hace falta tocar nada: el visor deduce el usuario y el repositorio
  a partir de la dirección.

  Si la servís con un dominio propio (por ejemplo, profesorwho.com/visor/),
  rellenad "usuario" y "repositorio".
*/
window.VISOR_CONFIG = {
  usuario: "",          // p. ej. "mi-usuario-de-github"
  repositorio: "",      // p. ej. "visor-documentos"
  rama: "",             // vacío = rama principal del repositorio
  carpeta: "documentos",

  // Nombres cortos de los supuestos para el móvil (si falta alguno, se usa el nombre completo).
  nombresCortos: {
    "Financiación del circulante": "Financiación",
    "Descuento de efectos y remesas SEPA": "Descuento y SEPA",
    "Operaciones del tercer trimestre": "3.er trimestre"
  },

  titulo: "Visor de documentos",
  antetitulo: "Documentación simulada",
  descripcion: "Facturas, albaranes, recibos y demás documentos simulados para trabajar los supuestos de contabilidad."
};
