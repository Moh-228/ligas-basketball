# Fase 2: cuentas, ligas, anotadores, suscripción, competencias, equipos y jugadores

Estado: **terminada** (2026-12-24).

## Qué hay

| Pantalla (`src/app/`) | Qué hace |
|---|---|
| `sign-in` | Entrar con correo y código |
| `index` | Mis ligas e invitaciones |
| `create-league`, `join` | Crear liga o unirse con código |
| `league/[id]` | Competencias, categorías, anotadores y estado de la suscripción |
| `competition/[id]` | Categorías y ramas, reglas |
| `division/[id]` | Equipos; nombres abreviados al público |
| `team/[id]` | Jugadores, número y foto |
| `account` | Nombre, cerrar sesión, transferir liga y eliminar cuenta |

El backend está en `supabase/migrations/20261224*` y `supabase/functions/delete-account/`.

## Verificar

```powershell
npm install
```

```powershell
npm test
```

```powershell
npm run typecheck
```

## Ejecutar la app

1. Crea un proyecto en Supabase (o instala Docker y usa uno local).
2. Enlaza el proyecto y sube migraciones y función:

```powershell
npx supabase link --project-ref TU_REFERENCIA
```

```powershell
npx supabase db push --remote
```

```powershell
npx supabase functions deploy delete-account
```

3. En Supabase, configura un SMTP propio e incluye `{{ .Token }}` en las plantillas "Confirm sign up" y "Magic link or OTP", para que llegue el código.
4. Copia `.env.example` como `.env` y pon la URL y la clave **pública**.
5. Arranca y abre con Expo Go:

```powershell
npm start
```

`db push` no carga los datos de ejemplo. El `seed.sql` es para bases locales (`npx supabase db reset`).

### Activar una suscripción a mano

En el editor SQL de Supabase:

```sql
update public.subscriptions
set status = 'active', current_period_end = now() + interval '1 month'
where organization_id = (select id from public.organizations where slug = 'mi-liga');
```

## Qué se comprobó

- Pruebas de base de datos en PGlite y de la lógica de la app.
- La app compila para Android.
- El usuario confirmó que funciona en un Supabase real y en su iPhone.
- El 2026-12-27 el usuario confirmó que eliminar la cuenta funciona en el proyecto real.
- Las pantallas se recorrieron en el navegador, a 375 px y en horizontal, con un servidor falso. Las dependencias web no se guardaron.

## Sin comprobar

- Teléfono Android, lector de pantalla, letra grande y tableta.

## Decisiones para revisar

- Las rutas viven en `src/app/` (convención actual de Expo), no en `app/` como decía la propuesta.
- La invitación por correo no envía ningún correo: se comparte el código, o la persona la ve al entrar.
- Solo la primera liga de un organizador tiene prueba gratis.
- No hay pantalla para el administrador de la plataforma; se activa con SQL.
- Sin pestañas inferiores todavía: llegan con el calendario en la fase 3.
- Desempates y eliminatorias se configuran en las fases 4 y 5.
- Iconos y pantalla de arranque propios quedan para la fase 7.
