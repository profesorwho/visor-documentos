# Visor de documentos

Web estática para GitHub Pages que muestra los PDF de la carpeta `documentos/`.
Basta con subir un PDF al repositorio para que aparezca en el visor.

## Puesta en marcha

1. Crea un repositorio **público** en GitHub, por ejemplo `visor-documentos`.
2. Sube todo el contenido de esta carpeta (incluido el archivo oculto `.nojekyll`).
3. En el repositorio: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   rama `main`, carpeta `/ (root)`. Guarda.
4. Al cabo de uno o dos minutos la web estará en `https://TU-USUARIO.github.io/visor-documentos/`.

Si tu cuenta de GitHub ya usa un dominio propio (por ejemplo, `profesorwho.com`), la web
quedará en `https://profesorwho.com/visor-documentos/`. En ese caso rellena `usuario`
y `repositorio` en `js/config.js`, porque el visor no puede deducirlos de la dirección.

## Subir documentos

1. En el repositorio, entra en la carpeta `documentos/`.
2. **Add file → Upload files**, arrastra los PDF y pulsa **Commit changes**.
3. Espera uno o dos minutos a que GitHub publique el cambio y recarga el visor.

Para borrar un documento, ábrelo en GitHub y usa el menú **··· → Delete file**.

### Cómo se organiza el listado

- **Primer nivel de carpetas = supuestos.** Cada carpeta de `documentos/` es una pestaña.
- **Segundo nivel = secciones del menú desplegable.** `documentos/1_Supuesto/2_Banco/03_Extracto.pdf` aparece en el
  supuesto «Supuesto», sección «Banco», con el número 03.
- **El nombre del archivo es el título.** Los guiones bajos se convierten en espacios y se añaden
  las tildes de las palabras habituales (liquidación, nómina, cesión…).
- **Orden.** Se ordena por nombre. Si quieres forzar un orden, pon un número delante
  (`01_`, `02_`…): se usa para ordenar y no se muestra.
- **Enlace directo.** Al abrir un documento, la dirección cambia a `…#ver=…`.
  Puedes copiarla y enviarla para abrir ese documento directamente.

## Límites que conviene conocer

- **Todo lo que subas es público.** Cualquiera que tenga la dirección puede ver y descargar
  los PDF. La página pide a los buscadores que no la indexen, pero eso no es una protección.
  Usa solo datos ficticios.
- La lista se obtiene de la API pública de GitHub, que admite unas 60 consultas por hora
  desde una misma conexión. Para un uso normal sobra; si se supera, el visor lo avisa.
- Si el repositorio es privado, la lista no se puede leer sin credenciales y el visor no funcionará.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de la página |
| `css/estilos.css` | Estilo (colores y tipografías de profesorwho.com) |
| `js/config.js` | Usuario, repositorio, carpeta y textos de cabecera |
| `js/app.js` | Listado, búsqueda, filtros y visor (PDF.js) |
| `documentos/` | Aquí van los PDF |
