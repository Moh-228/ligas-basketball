# Fase 1: modelo de datos, RLS y datos de ejemplo

## Qué hay

| Archivo | Contenido |
|---|---|
| `supabase/migrations/` | Tablas, reglas de datos, RLS y funciones públicas |
| `supabase/seed.sql` | Dos ligas inventadas: Norte (5x5, activa) y Sur (3x3, en prueba) |
| `supabase/tests/` | Aislamiento entre ligas, roles, suscripción y reglas de datos |

## Cómo verificar

```powershell
npm install
```

```powershell
npm test
```

```powershell
npm run typecheck
```

Las pruebas usan PGlite (PostgreSQL dentro de Node) con una imitación mínima de Supabase: roles, `auth.users` y `auth.uid()`. No necesitan Docker.

## Pendiente de verificar en Supabase real

Las migraciones y el seed **no se han ejecutado en Supabase**. Con Docker Desktop instalado y abierto:

```powershell
npx supabase init
```

```powershell
npx supabase start
```

```powershell
npx supabase db reset
```

Debe aplicar las migraciones y el seed sin errores. Hay que hacerlo antes de cerrar la fase 2.

## Decisiones tomadas al construir

- Las pruebas están en TypeScript sobre PGlite, no en pgTAP como decía la propuesta.
- "Activa" vencida conserva 7 días de gracia; el estado se evalúa por fecha, sin tareas programadas.
- El público solo accede con funciones `public_*` y el enlace de la liga.
- Revocar anotadores funciona aunque la suscripción esté vencida.

## Lo que queda para fases siguientes

| Fase | Pendiente |
|---|---|
| 2 | Crear liga, invitar y aceptar anotadores, borrar cuenta, almacenamiento de fotos |
| 3 | Finalizar partido, recibir capturas sin conexión y retener las de anotadores revocados o ligas vencidas |
| 4 | Cálculo de tabla, desempates, estadísticas y líderes públicos |
| 5 | Generación y avance de llaves |
| 6 | Escritura de lecturas de fotos desde la Edge Function |
