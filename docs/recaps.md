# Recaps privados de clientes

Página por cliente en `/clientes/<cliente>/<recap>` (por ejemplo `/clientes/tentaciones/recap-2026`), con un solo
diseño (`views/recap.ejs`, `public/css/recap.css`, `public/js/recap.js`) y los datos de cada cliente aparte.

## Seguridad

- **Datos cifrados:** el repositorio es público, así que los datos de cada recap se suben solo cifrados
  (AES-256-GCM) en `data/recaps/<cliente>/<recap>.enc`. La clave maestra vive en la variable `RECAPS_KEY`.
  Los JSON en claro van en `recaps-privados/`, que está en `.gitignore`.
- **Contraseña por cliente:** guardada como hash scrypt en `RECAP_PASS_<CLIENTE>` (por ejemplo `RECAP_PASS_TENTACIONES`),
  nunca en texto plano. Los datos se envían recién después de validar la contraseña.
- **Intentos:** 5 intentos fallidos por IP cada 15 minutos.
- **Sesión:** cookie HttpOnly, Secure y SameSite=Strict, válida 7 días, con botón para cerrar sesión. Cambiar la
  contraseña del cliente invalida todas sus sesiones abiertas.
- **Buscadores:** `noindex` en la página y en el encabezado `X-Robots-Tag`, sin caché, fuera del sitemap y sin links
  desde la web. `/clientes` no se bloquea en `robots.txt` a propósito: si Google no entra, no ve el noindex.
- Si falta el archivo, `RECAPS_KEY` o la contraseña del cliente, la ruta da 404.

## Sumar un cliente nuevo

Atajo: con el JSON en Descargas (o en `recaps-privados/`), `node scripts/recaps.js preparar <cliente>/<recap>` hace todo:
pide la contraseña, crea `RECAPS_KEY` si falta, cifra, guarda las variables en el `.env`, sube el `.enc` con git e
imprime las 2 variables para Hostinger. A mano son estos pasos:


1. Armá el JSON con el mismo formato que el de otro recap y guardalo en `recaps-privados/<cliente>-<recap>.json`.
2. Si es el primer recap de ese cliente, generá su contraseña: `node scripts/recaps.js hash` y cargá el resultado
   como `RECAP_PASS_<CLIENTE>` en el `.env` y en Hostinger.
3. Cifrá los datos: `node scripts/recaps.js cifrar <cliente>/<recap> recaps-privados/<cliente>-<recap>.json`.
4. Subí solo el `.enc` que se crea en `data/recaps/<cliente>/`.

`RECAPS_KEY` se genera una sola vez con `node scripts/recaps.js clave`. Si se pierde, hay que volver a cifrar todos los recaps.
