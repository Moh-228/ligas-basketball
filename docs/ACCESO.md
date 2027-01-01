# Acceso: ligas a la vista y cuentas con aprobación

Cambios del 2027-01-01.

## Qué hace

- Sin sesión la app abre en **Ligas**: todas, con buscador.
- Al tocar un partido se ve el marcador, el marcador por periodo y las estadísticas de los jugadores de ambos equipos. Las estadísticas salen al finalizar; mientras se juega, solo el marcador (jala para actualizar).
- **¿Eres organizador o anotador?** lleva a entrar, crear cuenta o recuperar la contraseña.
- Una cuenta nueva verifica su correo con un código y queda pendiente hasta que el administrador la apruebe en **Cuenta → Administración → Usuarios**. Mientras tanto puede ver las ligas.
- Las cuentas que ya existían quedan aprobadas. No tienen contraseña: la crean con **Olvidé mi contraseña**.

## Configurar Supabase

Hazlo en este orden.

1. Authentication → Sign In / Providers → Email: activa **Confirm email** y pon **Minimum password length** en 8. Sin "Confirm email" no se envía el código al registrarse.
2. Authentication → Emails: las plantillas **Confirm sign up** y **Reset password** deben incluir `{{ .Token }}`.
3. Sube la migración:

```powershell
npx supabase db push
```

El correo sigue necesitando el SMTP propio. Si la app se actualiza antes que la base de datos, la lista de ligas y el detalle del partido dan error.

## Verificar

```powershell
npm start
```

1. Sin sesión: la app abre en Ligas. Entra a una liga, a una categoría y toca un partido finalizado.
2. **Crear cuenta** con un correo nuevo, escribe el código y comprueba que dice "pendiente de aprobación".
3. Con la cuenta de administrador, apruébala. En el otro teléfono toca **Comprobar de nuevo**.
4. Cierra sesión y usa **Olvidé mi contraseña** con una cuenta que ya existía.

## Qué se comprobó

- `npm test` y `npm run typecheck`.
- En el navegador a 375 px, contra un servidor de prueba con la base de datos real en memoria y el acceso simulado: lista de ligas, detalle de partido, registro, cuenta pendiente y aprobación.

## Sin comprobar

- Nada contra Supabase real: ni los correos con código, ni la recuperación de contraseña.
- Nada en un teléfono.
