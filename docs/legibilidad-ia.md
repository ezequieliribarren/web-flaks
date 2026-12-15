# Legibilidad para buscadores y asistentes de IA

Revisión del 15/12/2026, partiendo del informe de Hostinger del 5/11/2026 (70/100, 8 de 26 comprobaciones pendientes).
El objetivo es que el sitio se entienda mejor, no un puntaje. Nada de esto garantiza que un buscador muestre resultados enriquecidos ni que una IA recomiende FLAKS.

## Estado de los 8 puntos

| # | Punto | Estado | Detalle |
|---|---|---|---|
| 1 | Enlaces desde Inicio | Contacto y legales: ya resuelto. Quiénes somos: pendiente | El pie enlaza `/#contacto` y `/privacidad` en todas las páginas. No existe una página ni una sección "Quiénes somos": hay que escribir ese contenido antes de enlazarlo. No hay términos y condiciones aprobados, así que no se agregó ninguno. |
| 2 | Datos estructurados | Corregido | Ya había Organization + LocalBusiness + ProfessionalService (un solo `@id`) y Service en las 5 páginas de servicio. Se agregó `@id` a cada Service, WebSite en la portada, la descripción visible del pie en Organization, y autor/editor de blog y recursos apuntando al mismo `@id`. Se corrigió el escape de `<` en `toJsonLd`, que no escapaba nada. |
| 3 | /llms.txt | Ya resuelto, mejorado | Ya respondía texto UTF-8. Ahora se arma con los mismos datos que las páginas (`data/services.json`, `data/site.json`, blog y recursos) e incluye contacto y páginas clave. |
| 4 | Content-Signal en robots.txt | Pendiente (falta decisión) | `robots.txt` no se tocó. Propuesta abajo. |
| 5 | Markdown por Accept | Descartado por ahora | El sitio pasa por Cloudflare y no se pudo verificar si cachea HTML; con `Accept` podría mezclar versiones. `llms.txt` ya cumple el papel de versión liviana. Propuesta abajo. |
| 6 | Encabezado Link | Pendiente (propuesta) | Sin Markdown alternativo no hace falta. Cómo anunciar llms.txt, abajo. |
| 7 | WebMCP | Descartado | No hay una acción segura para exponer a un asistente sin tocar formularios o datos de clientes. |
| 8 | MCP Server Card | Descartado | No existe un servidor MCP de FLAKS; publicar una ficha sería falso. |

## Propuesta: Quiénes somos

Una sección corta en la portada (`/#quienes-somos`) o una página `/quienes-somos` con quiénes forman FLAKS, desde cuándo trabajan y cómo. Necesita texto aprobado por FLAKS. Después, sumar el enlace en la columna "Empresa" del pie (`views/partials/footer.ejs`) y la URL en el sitemap y en `llms.txt`.

## Propuesta: Content-Signal

Hoy `robots.txt` permite todo salvo `/api/` y no declara preferencias de uso. La directiva Content-Signal solo expresa una preferencia; no obliga a nadie a cumplirla.

Si se aprueba, quedaría así (en `routes/sitemap.js`), sin cambiar los permisos actuales:

```
User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=<yes|no>
Allow: /
Disallow: /api/

Sitemap: https://flaks.com.ar/sitemap.xml
```

Decisión pendiente: si se permite usar el contenido para entrenar modelos (`ai-train`). `search` y `ai-input` en `yes` acompañan el objetivo de que buscadores y asistentes citen el sitio.

Ojo: si se activa en Cloudflare la opción de robots.txt administrado, Cloudflare agrega sus propias líneas; conviene revisar que no queden dos políticas distintas.

## Propuesta: Markdown y encabezado Link

- Para anunciar `llms.txt` sin cambiar el HTML: en la ruta `/` agregar
  `res.append('Link', '<https://flaks.com.ar/llms.txt>; rel="describedby"; type="text/plain"')`.
  Se usa `append` y no `set` para no pisar otros `Link`. Hoy la portada no envía ningún encabezado `Link`.
- Markdown por `Accept: text/markdown` en `/`: antes de hacerlo, confirmar en Cloudflare que el HTML no se cachea (o que la regla de caché distingue `Accept`). Si se hace, devolver `text/markdown; charset=utf-8`, sumar `Accept` al `Vary` existente con `res.vary('Accept')` y probar las dos respuestas detrás del CDN.

## Otras observaciones

- Cloudflare reemplaza el email del pie por "[email protected]" (Email Obfuscation). Un asistente que lee el HTML no ve el email; sí aparece en `llms.txt` y en el JSON-LD. Cambiarlo es una decisión de CDN, fuera de esta etapa.
- LocalBusiness no tiene dirección de calle porque el sitio no la muestra. No agregarla si no se publica.

## Cómo validar

```
PORT=3100 GTM_ID= NODE_ENV=production node server.js
curl -i localhost:3100/llms.txt        # text/plain; charset=utf-8
curl -s localhost:3100/robots.txt
curl -s localhost:3100/sitemap.xml
```

Después del despliegue: volver a escanear en Hostinger y comparar con el 70/100 del 5/11; pasar la portada y una página de servicio por el validador de schema.org.
