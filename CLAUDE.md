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
- `delete-account` usa las claves antiguas (`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`): confirmar que eliminar la cuenta funciona en el proyecto real.
- Para publicar: servicio de correo con dominio propio.
- Fase 6: corregir una hoja o quién jugó rehace las estadísticas desde las capturas; resolverlo para partidos leídos de una foto.
- Iconos y pantalla de arranque: fase 7.
- Fase 0 (prueba de lectura, [docs/PLAN-FASE-0.md](docs/PLAN-FASE-0.md)): aprobada, esperando hojas reales; debe cerrarse antes de la fase 6.

## Fase actual
Ninguna en curso. La siguiente es la **fase 6**: no empezarla sin el visto bueno del usuario; antes debe cerrarse la fase 0.
