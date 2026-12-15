# Legibilidad para buscadores y asistentes de IA

Revisión del 15/12/2026, partiendo del informe de Hostinger del 5/11/2026 (70/100, 8 de 26 comprobaciones pendientes).
El objetivo es que el sitio se entienda mejor, no un puntaje. Nada de esto garantiza que un buscador muestre resultados enriquecidos ni que una IA recomiende FLAKS.

## Estado de los 8 puntos

| # | Punto | Estado | Detalle |
|---|---|---|---|
| 1 | Enlaces desde Inicio | Corregido | El pie ya enlazaba `/#contacto` y `/privacidad`. Se agregaron `/nosotros` y `/contacto` (página propia con la sección de contacto de la portada). Antes, la página `/nosotros` (Quiénes somos), con el diseño de la portada y solo datos que el sitio ya publica, enlazada desde la columna "Empresa" del pie; `/quienes-somos` redirige ahí. No hay términos y condiciones aprobados, así que no se agregó ninguno. |
| 2 | Datos estructurados | Corregido | Ya había Organization + LocalBusiness + ProfessionalService (un solo `@id`) y Service en las 5 páginas de servicio. Se agregó `@id` a cada Service, WebSite en la portada, la descripción visible del pie en Organization, y autor/editor de blog y recursos apuntando al mismo `@id`. Se corrigió el escape de `<` en `toJsonLd`, que no escapaba nada. |
| 3 | /llms.txt | Ya resuelto, mejorado | Ya respondía texto UTF-8. Ahora se arma con los mismos datos que las páginas (`data/services.json`, `data/site.json`, blog y recursos) e incluye contacto y páginas clave. |
| 4 | Content-Signal en robots.txt | Corregido | Se agregó `Content-Signal: search=yes, ai-input=yes, ai-train=no` sin cambiar los permisos de rastreo. `ai-train` se puede pasar a `yes` en `routes/sitemap.js`. |
| 5 | Markdown por Accept | Corregido (15/12, pedido de FLAKS) | La portada y `/nosotros` devuelven `text/markdown` cuando el pedido trae `Accept: text/markdown`, armado desde `data/*.json` (`lib/markdown.js`). El HTML sigue por defecto y ambas respuestas llevan `Vary: Accept` y `Link rel=\"alternate\" type=\"text/markdown\"`. Cloudflare no cachea HTML por defecto; si se activa \"cache everything\" hay que excluir estas rutas. |
| 6 | Encabezado Link | Corregido | La portada envía `Link: <https://flaks.com.ar/llms.txt>; rel="describedby"; type="text/plain"`, agregado con `res.append` para no pisar otros `Link`. |
| 7 | WebMCP | Descartado | No hay una acción segura para exponer a un asistente sin tocar formularios o datos de clientes. |
| 8 | MCP Server Card | Descartado | No existe un servidor MCP de FLAKS; publicar una ficha sería falso. |

## Content-Signal

La directiva solo expresa una preferencia de uso; no obliga a nadie a cumplirla. Si se activa en Cloudflare la opción de robots.txt administrado, Cloudflare agrega sus propias líneas: conviene revisar que no queden dos políticas distintas.

## Propuesta: Markdown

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

## Escaneo del 15/12 (tarde)

- Cloudflare seguía sirviendo el `robots.txt` anterior en caché (sin Content-Signal) aunque el servidor ya mandaba el nuevo. Se resuelve purgando la caché de `/robots.txt` en Cloudflare o esperando que venza (el servidor pide 1 hora).
- No hay página de términos y condiciones aprobada. No se inventó: hace falta el texto de FLAKS.
