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
- **2** (cuentas, ligas, anotadores, suscripción, competencias, equipos, jugadores): terminada el 2026-12-24; el usuario confirmó que funciona en Supabase real y en su iPhone. [docs/FASE-2.md](docs/FASE-2.md).
- **3** (calendario, partidos, hoja digital con y sin conexión): terminada el 2026-12-25; el usuario confirmó que funciona. [docs/FASE-3.md](docs/FASE-3.md).
- **4** (tabla, desempates, estadísticas y líderes): terminada el 2026-12-25; el usuario confirmó que funciona. [docs/FASE-4.md](docs/FASE-4.md).
- **5** (eliminatorias): terminada el 2026-12-25; el usuario confirmó que funciona. [docs/FASE-5.md](docs/FASE-5.md).

## Decisiones (no están en PROMPT.md)
- Desempates: diferencia y puntos a favor de todos los partidos de la tabla; al separarse un empate, los que siguen iguales vuelven al primer criterio. No presentarse ambos es derrota para los dos.
- Acceso con código por correo (OTP), sin contraseña. Supabase necesita SMTP propio y `{{ .Token }}` en las plantillas "Confirm sign up" y "Magic link or OTP".
- La invitación no envía correo: se comparte el código (vence en 7 días) o la persona la ve al entrar.
- Prueba gratis de 30 días, solo en la primera liga del organizador. Una suscripción activa vencida tiene 7 días de margen antes de quedar en solo lectura.
- La suscripción se activa a mano con SQL; no hay pantalla de administrador.
- Una liga solo se transfiere a un anotador activo.
- Rutas en `src/app/`; lógica en `src/features` y `src/lib`.
- Pruebas de base de datos con PGlite (no requieren Docker). Comandos de Supabase contra el proyecto real con `--remote`.
- Eliminatorias: "todos contra todos" puede tenerlas (opcional); no se generan con partidos por jugar; si una corrección cambia una serie cuya siguiente ronda ya se jugó, se conserva lo jugado y la llave queda "Revisar".
- Solo tema claro. Diseño en [MASTER.md](design-system/ligas-basketball/MASTER.md).

## Pendientes
- Probar en Android, con lector de pantalla, letra grande y tableta.
- Eliminar la cuenta en el proyecto real: el 2026-12-27 la función `delete-account` estaba activa y las migraciones al día, pero falta que el usuario haga la prueba. La función usa las claves antiguas (`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`); si falla, revisar eso primero.
- Para publicar: servicio de correo con dominio propio.
- Lectura de fotos y plantillas de hoja (fases 0 y 6): función futura, fuera de la primera versión (marcado en PROMPT.md el 2026-12-27, sin presupuesto para pagar cada lectura). No proponerlas hasta que el usuario las retome.
- Iconos y pantalla de arranque: fase 7.
- Al retomarla: la herramienta de la fase 0 está en [tools/phase0](tools/phase0/README.md) (6 hojas; faltan datos capturados a mano y credenciales) y debe cerrarse antes de la fase 6. Resolver además que corregir una hoja o quién jugó rehace las estadísticas desde las capturas, también en partidos leídos de una foto.
- Formatos de las hojas FIBA 5x5 y 3x3: [docs/HOJAS-FIBA.md](docs/HOJAS-FIBA.md). El 2026-12-26 la hoja digital agregó tipos de falta y tiempos muertos; el usuario confirmó que funciona.
- "¿Quién juega?" avisa qué equipos no tienen jugadores y el organizador va desde ahí a registrarlos (2026-12-27): falta verlo en el teléfono.

## Fase actual
Ninguna en curso. La siguiente es la **fase 7**. El 2026-12-27 se presentó su plan y aún no está aprobado; no empezarla sin el visto bueno del usuario. Partes: (1) vista pública sin cuenta, entrando con el enlace de la liga; (2) pulido: iconos, arranque, accesibilidad, Android; (3) preparación para tiendas. Propuesto sin confirmar: vista pública solo dentro de la app y apellidos abreviados por defecto en divisiones nuevas.
