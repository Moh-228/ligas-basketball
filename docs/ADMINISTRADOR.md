# Cuenta de administrador de la plataforma

Es una cuenta normal (entra con código por correo) que además está en la tabla `platform_admins`. Esa tabla solo se escribe con SQL: la app no puede nombrar administradores.

## Activarla

1. Aplicar la migración al proyecto real:

```powershell
npx supabase db push
```

2. Entrar una vez en la app con el correo que será administrador (así se crea la cuenta). Conviene un correo aparte del de organizador.
3. En Supabase, en el editor SQL, cambiando el correo:

```sql
insert into public.platform_admins (user_id)
select id from auth.users where lower(email) = lower('TU_CORREO')
on conflict do nothing;
```

Para quitar el permiso: `delete from public.platform_admins where user_id = ...`.

## Qué puede hacer

En la app: pestaña **Cuenta → Administración**.

- **Usuarios:** buscar, desactivar, activar y eliminar. Al eliminar a un organizador se borran también sus ligas.
- **Ligas:** abrir y editar cualquiera (competencias, equipos, jugadores, partidos y hojas), activar la suscripción por 1 mes o 1 año, terminarla y eliminar la liga.

Las cuentas de administrador no se pueden desactivar ni eliminar desde esa pantalla. Un administrador puede escribir en ligas vencidas.

Una cuenta desactivada no puede iniciar sesión, y la base de datos le niega todo aunque tenga la app abierta. Sus datos no se borran.

## Cómo verificar

1. Con la cuenta de administrador aparece "Administración"; con las demás, no.
2. Desactivar una cuenta de prueba: esa persona ve "Tu cuenta está desactivada" al volver a la app y no puede pedir un código nuevo. Activarla y volver a entrar.
3. Abrir una liga ajena desde Ligas y cambiar algo.
4. Con datos de prueba: eliminar una liga y una cuenta.

Las pruebas (`supabase/tests/admin.test.ts`) usan una imitación de las tablas de sesión de Supabase: desactivar y eliminar cuentas hay que confirmarlo en el proyecto real.
