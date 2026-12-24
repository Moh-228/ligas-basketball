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

## Fase actual
**Fase 2** (cuentas, ligas, anotadores, suscripción, competencias, equipos, jugadores): construida, en revisión. Ver [docs/FASE-2.md](docs/FASE-2.md). Verificar con `npm test` y `npm run typecheck`. Falta correr en Supabase real y en un teléfono.

Fase 0 (prueba de lectura, [docs/PLAN-FASE-0.md](docs/PLAN-FASE-0.md)) aprobada y pendiente de hojas; debe cerrarse antes de la fase 6.
