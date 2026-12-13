# FlaksBot — Fase 1: auditoría y arquitectura

> **Cambio de rumbo (13/12/2026):** se descartó el chat en vivo con operadores. FlaksBot quedó como un widget simple que reemplaza al WhatsApp flotante en todo el sitio: pide nombre, rubro y número, guarda el prospecto y abre WhatsApp. El panel es una lista de prospectos (fecha, hora, nombre, WhatsApp, rubro, contactado sí/no). La migración `004_simple_leads.sql` elimina las tablas de conversaciones, mensajes, visitantes y notificaciones; las secciones de abajo sobre chat, polling, bandeja y operadores en línea ya **no aplican**.


Estado: **propuesta para aprobación** (10/12/2026). Rama: `feature/flaksbot`. No hay nada publicado en producción.

---

## 1. Auditoría del proyecto actual

| Tema | Hallazgo |
|---|---|
| Stack | Node.js ≥ 20 + **Express 5** + EJS, renderizado en el servidor. Sin bundler: el JS y el CSS se sirven tal cual desde `public/`. |
| Base de datos | **No hay.** El contenido vive en JSON (`data/`). |
| Autenticación | **No hay.** Ni sesiones, ni usuarios, ni panel administrativo. |
| Panel interno reutilizable | **No existe en este repositorio.** (Ver pregunta abierta A.) |
| Seguridad actual | `helmet` con CSP por request (nonce + `strict-dynamic`), `express-rate-limit`, honeypot en `/api/contacto`, `trust proxy` activo (Cloudflare delante). |
| Correo | `nodemailer` con SMTP de Hostinger (`ventas@flaks.com.ar`), ya funcionando. |
| Medición | GTM `GTM-TWHGP8NC` por `dataLayer`. Sin banner de consentimiento. |
| Despliegue | App Node.js en hPanel de Hostinger, `main` con redeploy automático. **Cualquier push a `main` va a producción.** |
| Pruebas | `scripts/qa/e2e.mjs` y `a11y.mjs` (Playwright). |
| Identidad visual | Fuente **Inter** autoalojada. **Archivo no está en el repositorio.** Fondo del sitio `#150f2e`, acento `#00ff7f`. |

**Diferencia con el pedido:** el sitio usa `#150f2e` y no `#332E46` / `#130F1E`. Para el widget uso exactamente los colores del pedido, que son configurables por empresa. Archivo hay que autoalojarla (licencia OFL, sin costo).

## 2. Límites de la infraestructura (Hostinger Business, Node.js)

Según la documentación de Hostinger consultada el 10/12/2026 (a confirmar en el hPanel del plan contratado):

- **No acepta WebSockets entrantes.** Socket.IO como servidor no funciona. → Tiempo real por **polling adaptativo** (ver 3.4).
- Límites compartidos por todo el plan: ~**60 procesos de entrada** y ~**120 procesos (NPROC)**, además de memoria. Muchas conexiones largas abiertas son un riesgo. → **No uso long polling ni SSE**: son peticiones cortas.
- Una petición se corta a los **120 s**.
- Incluye una base **MySQL** administrada. Cantidad y almacenamiento exactos: confirmar en el hPanel.
- Desde julio de 2026 Hostinger vende "Unlimited" en lugar de "Business": los números pueden diferir.

**Consecuencia:** la arquitectura es *Node/Express + MySQL + polling*, sin servicios pagos adicionales. Si más adelante el volumen lo exige, la única salida es un VPS (costo aparte, requiere tu autorización).

## 3. Arquitectura propuesta

### 3.1 Decisión general
FlaksBot vive **dentro de este repositorio** como un módulo aislado (`flaksbot/`), montado en Express bajo `/flaksbot`. No se toca ninguna ruta, vista ni estilo existente salvo **una línea** que carga el widget en el layout.

```
flaksbot/
  server/        rutas API, servicios (bot, resumen, notificaciones), acceso a datos
  db/migrations/ 001_*.sql … (reproducibles) + runner
  admin/         vistas EJS y JS del panel
  scripts/       crear superadmin, backup, retención de datos
public/flaksbot/
  widget.js      widget embebible (Shadow DOM)
  admin.js/css
docs/flaksbot/   arquitectura, instalación, manual, backups, informe de pruebas
```

### 3.2 Multiempresa (desde el día 1)
- Tabla `tenants`: identificador público (`site_key`), dominios autorizados, WhatsApp, colores, logo, horarios.
- **Todas** las tablas de negocio llevan `tenant_id` y **toda consulta lo filtra** mediante una única capa de acceso a datos (nunca SQL suelto en las rutas). Se prueba con tests de aislamiento.
- Instalación en un sitio de cliente: una sola línea
  `<script src="https://flaks.com.ar/flaksbot/widget.js" data-key="fb_xxxxxxxx" async></script>`
- La API valida el `Origin` contra los dominios autorizados del tenant (CORS por tenant).
- El widget usa **Shadow DOM**, para que el CSS del sitio del cliente no lo rompa y viceversa.
- Roles: `superadmin` (FLAKS), `admin` y `operador` por empresa.

### 3.3 Base de datos (MySQL, InnoDB, utf8mb4)

| Tabla | Contenido |
|---|---|
| `tenants` | Empresas / instalaciones. |
| `tenant_domains` | Dominios autorizados. |
| `users` | Operadores y administradores (hash **scrypt**, `tenant_id`, rol, disponibilidad). |
| `sessions` | Sesiones del panel (token aleatorio hasheado, expiración). |
| `flows`, `flow_nodes` | Flujos conversacionales configurables (preguntas, opciones, validaciones, orden, siguiente paso). |
| `visitors` | Visitante anónimo (token aleatorio de 128 bits, UTM, primera URL, referrer). |
| `leads` | Prospecto: nombre, empresa, rubro, teléfono, email, servicio, necesidad, web actual, resumen, **etapa comercial**, operador, etiquetas, **consentimiento (texto, fecha, IP hasheada)**. |
| `conversations` | Una por visitante/episodio. **`attention_status` separado** de la etapa comercial. |
| `messages` | Historial (visitante, bot, operador, sistema, nota interna). Índices por `conversation_id, id`. |
| `whatsapp_handoffs` | `requested_at`, `clicked_at`, **`confirmed_at` + `confirmed_by`**. Tres hechos distintos, nunca mezclados. |
| `events` | Eventos de medición y auditoría funcional. |
| `stage_history` | Historial de cambios de etapa comercial. |
| `quick_replies`, `notifications`, `audit_log` | Respuestas rápidas, avisos, registro de acciones administrativas. |
| `schema_migrations` | Control de migraciones. |

Estados **independientes**:
- Etapa comercial: nueva consulta → prospecto calificado → contactado → presupuesto enviado → en seguimiento → venta concretada / no concretado.
- Atención: automática → pendiente de operador → humana activa → derivación a WhatsApp solicitada → contacto por WhatsApp confirmado → finalizada.

### 3.4 Tiempo real sin WebSockets
- **Visitante:** `GET /flaksbot/api/poll?after=<id>` (petición corta, responde al instante, `204` si no hay nada).
  - Ventana abierta y con actividad: cada 3 s.
  - Sin actividad 2 min: 8 s. Pestaña oculta: 30 s. Widget cerrado: no consulta (solo al abrir o cargar la página).
- **Operador:** bandeja cada 4 s con `ETag`/`since` (respuesta mínima si no hay cambios).
- Límite por visitante y por IP; el servidor ignora sondeos demasiado frecuentes.
- **Evitar doble respuesta bot/operador:** `conversations.handler` (`bot` | `human`) cambia en una transacción atómica al tomar el chat; el bot no responde si `handler = human`.
- Antes de afirmar cuántos chats simultáneos soporta el plan, se mide (Fase 8).

### 3.5 Bot (reglas, sin IA)
- Un motor de flujos recorre `flow_nodes`: tipos `message`, `options`, `question` (con validación: texto, teléfono, email), `handoff_human`, `handoff_whatsapp`.
- El visitante puede pedir una persona **en cualquier momento**, sin completar el flujo.
- El **resumen** se arma con una plantilla (sin API de IA).
- Para IA futura: interfaz `responder(conversación) → mensaje` con un proveedor intercambiable. Hoy hay uno solo (el motor de reglas).

### 3.6 WhatsApp
Enlace oficial `https://wa.me/<número>?text=<urlencode>`. Se registra la **solicitud**, el **clic** y la **confirmación manual** por separado; un clic jamás cuenta como atendido ni como venta.

### 3.7 Seguridad
- Contraseñas con `scrypt` (módulo `crypto` de Node, sin dependencias nuevas). Cookie `HttpOnly`, `Secure`, `SameSite=Lax`, rotación al iniciar sesión.
- CSRF: token por sesión en cabecera para todo `POST/PUT/DELETE` del panel + `SameSite`.
- XSS: todo mensaje se inserta como texto (`textContent`), nunca como HTML; CSP propia para el panel.
- SQL: **solo consultas parametrizadas** (`mysql2`).
- Rate limiting por IP y por visitante en cada endpoint público; honeypot y tiempo mínimo en el alta de datos.
- Identificadores públicos no predecibles (128 bits aleatorios). Nunca se exponen ids numéricos al visitante.
- Secretos solo en variables de entorno; `.env.example` sin valores reales.
- Privacidad: texto de consentimiento antes de guardar datos personales, retención configurable, **anonimización** y borrado. Cumplimiento de la Ley 25.326 (Argentina) a validar por un profesional.
- Medición: **ningún dato personal** en eventos de GA4 / GTM / Meta.

### 3.8 Medición
Eventos por `dataLayer`: `flaksbot_open`, `flaksbot_conversation_started`, `flaksbot_lead_captured`, `flaksbot_human_requested`, `flaksbot_whatsapp_click`, `flaksbot_whatsapp_confirmed`, `flaksbot_conversation_closed`. Solo parámetros no personales (`flow`, `service`, `tenant`). Se suman con un archivo de importación de GTM, como los anteriores.

## 4. Plan por fases

| Fase | Entregable | Cómo se verifica |
|---|---|---|
| 1 | Este documento + rama | Aprobación tuya |
| 2 | Migraciones, capa de datos multiempresa, login, roles, script de superadmin | Tests de login, permisos y **aislamiento entre empresas** |
| 3 | Widget (Shadow DOM, accesible, responsive) + motor de flujos + flujo de desarrollo web | e2e con Playwright; revisión visual escritorio y celular |
| 4 | Chat humano: toma de control, respuestas rápidas, notas, transferencia, polling | e2e visitante ↔ operador sin recargar |
| 5 | Derivación a WhatsApp y eventos | Tres estados distintos registrados |
| 6 | Panel: resumen con datos reales, bandeja de 3 columnas, Kanban, base de prospectos, CSV | e2e y revisión visual |
| 7 | Configuración reutilizable, alta de una empresa de prueba con otro dominio | Instalación en un HTML ajeno |
| 8 | Seguridad, accesibilidad, carga | Informe de pruebas |
| 9 | Documentación y puesta en producción **solo con tu aprobación** | Checklist de reversión |

Al final de cada fase informo: qué se hizo, archivos, pruebas, limitaciones y commit.

## 5. Costos
Sin costo adicional previsto: MySQL, Node y SMTP ya están en el plan de Hostinger. Se descartan APIs de IA, servicios de chat y VPS salvo que lo autorices.

## 6. Preguntas abiertas
- **A.** ¿Existe un tablero interno de FLAKS (otro repositorio o servicio) donde deba integrarse la sección FlaksBot? En este repositorio no hay ninguno; si no existe, construyo el panel independiente en `/flaksbot/admin`.
- **B.** Base de datos local para probar: no hay MySQL instalado en esta computadora. Para probar con la misma base que producción hay que instalar MariaDB (compatible con MySQL) en local.
- **C.** Datos para crear las cuentas de Ezequiel y Germán (email). Las contraseñas las defino cada uno con un script; yo no las conozco ni se guardan en el repositorio.
- **D.** Credenciales de la base MySQL de Hostinger (las cargás vos en las variables de entorno del hosting cuando llegue la Fase 9; nunca en el repositorio).

## 7. Riesgos
- Sin WebSockets, la latencia de respuesta es de 3 a 8 s (aceptable para un chat comercial, no instantánea).
- El plan compartido limita procesos y memoria: hay que medir antes de instalarlo en varios clientes.
- Un push a `main` despliega: todo el trabajo queda en la rama y se integra solo con tu aprobación.
