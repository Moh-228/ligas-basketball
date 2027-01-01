# App de ligas de basquetbol

Especificación completa: [PROMPT.md](PROMPT.md) (manda sobre todo). Diseño aprobado: [docs/PROPUESTA.md](docs/PROPUESTA.md).

## Stack
Expo (última estable), React Native, TypeScript estricto, Expo Router. Supabase: PostgreSQL, Auth, Storage, Edge Functions, RLS. Android e iOS.

## Reglas permanentes
- Código en inglés, interfaz en español.
- Toda tabla con datos de una liga lleva `organization_id` y RLS, con pruebas de aislamiento.
- Permisos y suscripción se validan en el backend.
- Tablas, estadísticas y llaves se calculan en el backend.
- En la app nunca hay claves secretas; la IA se llama solo desde Edge Functions.
- Datos mínimos (puede haber menores); sin fotos de jugadores en la vista pública.
- Sin librerías exclusivas de una plataforma.
- Skill ui-ux-pro-max solo para pantallas; leer [MASTER.md](design-system/ligas-basketball/MASTER.md) antes de cada una. Sin colores escritos en componentes (`src/theme`).
- Textos en `src/i18n/es.ts`. Antes de usar APIs de Expo, consultar `npx @expo/agent-cli docs:search`; instalar paquetes con `npx @expo/agent-cli install`.
- Una fase a la vez: al terminar, ejecutar pruebas, explicar cómo verificar y detenerse.

## Fases terminadas
- **1** (modelo, migraciones, RLS, datos de ejemplo): [docs/FASE-1.md](docs/FASE-1.md).
- **2** (cuentas, ligas, anotadores, suscripción, competencias, equipos, jugadores): terminada el 2026-12-24; el usuario confirmó que funciona en Supabase real y en su iPhone. [docs/FASE-2.md](docs/FASE-2.md). El 2026-12-27 confirmó que eliminar la cuenta funciona en el proyecto real.
- **3** (calendario, partidos, hoja digital con y sin conexión): terminada el 2026-12-25; el usuario confirmó que funciona. [docs/FASE-3.md](docs/FASE-3.md).
- **4** (tabla, desempates, estadísticas y líderes): terminada el 2026-12-25; el usuario confirmó que funciona. [docs/FASE-4.md](docs/FASE-4.md).
- **5** (eliminatorias): terminada el 2026-12-25; el usuario confirmó que funciona. [docs/FASE-5.md](docs/FASE-5.md).

## Decisiones (no están en PROMPT.md)
- Desempates: diferencia y puntos a favor de todos los partidos de la tabla; al separarse un empate, los que siguen iguales vuelven al primer criterio. No presentarse ambos es derrota para los dos.
- Acceso con correo y contraseña (2027-01-01, sustituye a "solo código"); el registro y la recuperación usan código por correo. Las cuentas nuevas quedan pendientes hasta que el administrador las apruebe. Supabase necesita SMTP propio, "Confirm email" activo y `{{ .Token }}` en las plantillas "Confirm sign up" y "Reset password". [docs/ACCESO.md](docs/ACCESO.md).
- Todas las ligas son visibles sin cuenta, y sin sesión la app abre en la lista (2027-01-01).
- La invitación no envía correo: se comparte el código (vence en 7 días) o la persona la ve al entrar.
- Prueba gratis de 30 días, solo en la primera liga del organizador. Una suscripción activa vencida tiene 7 días de margen antes de quedar en solo lectura.
- La suscripción la activa el administrador de la plataforma en la app (2026-12-29). Administrador: cuenta en `platform_admins`, puesta solo con SQL; tiene permisos de organizador en todas las ligas ([docs/ADMINISTRADOR.md](docs/ADMINISTRADOR.md)).
- Una liga solo se transfiere a un anotador activo.
- Rutas en `src/app/`; lógica en `src/features` y `src/lib`.
- Pruebas de base de datos con PGlite (no requieren Docker). Comandos de Supabase contra el proyecto real con `--remote`.
- Eliminatorias: "todos contra todos" puede tenerlas (opcional); no se generan con partidos por jugar; si una corrección cambia una serie cuya siguiente ronda ya se jugó, se conserva lo jugado y la llave queda "Revisar".
- Tema oscuro en toda la app; la hoja digital tiene además un modo claro de alto contraste para el sol (2026-12-28, sustituye a "solo tema claro"). Rediseño en [docs/REDISENO.md](docs/REDISENO.md), por partes; manda [MASTER.md](design-system/ligas-basketball/MASTER.md).

## Pendientes
- 2027-01-01: directorio de ligas, detalle de partido, registro con contraseña y aprobación de cuentas. Falta configurar Supabase, `npx supabase db push` y probar en el teléfono ([docs/ACCESO.md](docs/ACCESO.md)).
- 2026-12-29: corregido el PDF de la hoja en iPhone (salía al 80 % y sin líneas) y agregada la administración (usuarios y ligas). Falta: `npx supabase db push`, nombrar al administrador, probar en el proyecto real y ver el PDF en iPhone.
- Agregado el 2026-12-28 (el usuario confirmó que el PDF se descarga; falta confirmar el borrado): borrar categorías sin uso y competencias (con confirmación), y hoja del partido en PDF (`src/lib/scoresheetHtml.ts`, con `expo-print`, `expo-sharing` y `expo-file-system`; en Expo Go hay que reescribir el PDF en `Paths.cache` antes de compartirlo). Borrar ligas no está hecho: solo se borran al eliminar la cuenta.
- Sin confirmar en dispositivo: lector de pantalla, letra grande y tableta.
- Para publicar: servicio de correo con dominio propio.
- Lectura de fotos y plantillas de hoja (fases 0 y 6): función futura, fuera de la primera versión (marcado en PROMPT.md el 2026-12-27, sin presupuesto para pagar cada lectura). No proponerlas hasta que el usuario las retome.
- El icono y la pantalla de arranque (`tools/make-icons.mts`) solo se ven en la app compilada.
- Al retomarla: la herramienta de la fase 0 está en [tools/phase0](tools/phase0/README.md) (6 hojas; faltan datos capturados a mano y credenciales) y debe cerrarse antes de la fase 6. Resolver además que corregir una hoja o quién jugó rehace las estadísticas desde las capturas, también en partidos leídos de una foto.
- Formatos de las hojas FIBA 5x5 y 3x3: [docs/HOJAS-FIBA.md](docs/HOJAS-FIBA.md). El 2026-12-26 la hoja digital agregó tipos de falta y tiempos muertos; el usuario confirmó que funciona.
- "¿Quién juega?" avisa qué equipos no tienen jugadores y el organizador va desde ahí a registrarlos (2026-12-27): falta verlo en el teléfono.

## Fase actual
**Fase 7**, parte 1 (vista pública sin cuenta) terminada: el 2026-12-28 el usuario confirmó que funciona. Parte 2 (pulido) terminada: el 2026-12-28 el usuario confirmó que funciona en su Android físico con Expo Go (tiene iPhone y Android; no proponer emulador). Parte 3 (tiendas) preparada el 2026-12-28: falta probar en el teléfono, que el usuario compile y publique ([docs/tiendas/publicar.md](docs/tiendas/publicar.md)). Partes y verificación: [docs/FASE-7.md](docs/FASE-7.md). La vista pública vive solo dentro de la app.

## Rediseño visual (rama `rediseno`)
Plan en cinco partes aprobado el 2026-12-28; una a la vez, con pruebas, commit y pausa: (1) tokens, componentes base y tabla de posiciones; (2) navegación, inicio y listados (instalar `expo-blur`, ya autorizada); (3) partidos y hoja digital, con modo sol; (4) estadísticas, llaves y vista pública; (5) cuenta, formularios, estados vacíos, animaciones, icono y arranque. Parte 1 (2026-12-28): el usuario dijo que está bien y pidió seguir. Parte 2 hecha el 2026-12-28: falta probar en el teléfono (barra, desenfoque en iPhone, panel inferior, deslizar, elegir foto y compartir código desde un panel). El usuario dijo que está bien y pidió seguir. Parte 3 hecha el 2026-12-28: falta probar en el teléfono (hoja en modo oscuro y sol, al sol; barra de estado; anotar con y sin conexión). El usuario pidió seguir. Parte 4 hecha el 2026-12-28: falta probar en el teléfono (chips de ronda, estadísticas de jugador, vista pública sin sesión). En iPhone, sin sesión la app abría en el aviso de privacidad (corregido el 2026-12-28 con `redirectTo`; no quitarlo). El usuario pidió seguir. Parte 5 hecha el 2026-12-28: falta probar en el teléfono (avisos flotantes, animación de carga con y sin reducir movimiento; icono y arranque solo en la app compilada). El rediseño está completo; la rama `rediseno` aún no se une a `main`.
