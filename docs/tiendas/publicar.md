# Cómo publicar

Lo hace el dueño de la app: cada paso usa sus cuentas. Apple cobra 99 USD al año y Google 25 USD una sola vez.

## Antes de compilar

1. **Identificador** `com.ligasbasketball.app` en `app.json` (iOS y Android). Cámbialo ahora si quieres otro: después de publicar no se puede.
2. **Responsable y correo** ya están en `src/lib/privacy.ts`; si los cambias, ejecuta `node tools/make-privacy.mts`.
3. **Publica** `docs/tiendas/privacidad.html` en una dirección pública (GitHub Pages, por ejemplo). Las dos tiendas la piden; Google pide además una dirección para pedir la eliminación de la cuenta: sirve la misma página.
4. Haz que alguien con conocimientos legales revise el aviso, sobre todo por los menores.
5. Configura el correo con dominio propio en Supabase (pendiente desde la fase 2).

## Cuenta para los revisores

Los revisores no pueden recibir el código por correo, así que su cuenta se crea ya verificada.

1. En Supabase: Authentication → Users → Add user → Create new user, con un correo tuyo, una contraseña larga y "Auto Confirm User".
2. Apruébala en la app: Cuenta → Administración → Usuarios.
3. Entra con esa cuenta y crea una liga de ejemplo con equipos, partidos y resultados. Activa su suscripción.
4. El correo y la contraseña van solo en las notas de revisión de cada tienda.

## Compilar

```powershell
npm install --global eas-cli
```

```powershell
eas login
```

```powershell
eas init
```

Las variables de `.env` no se suben. Créalas en los entornos `preview` y `production`:

```powershell
eas env:create --environment production --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value "https://TU-PROYECTO.supabase.co" --visibility plaintext
```

Repite con `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Nunca subas la clave secreta.

Primero una versión de prueba para tu Android, donde sí se ven el icono y el arranque:

```powershell
eas build --platform android --profile preview
```

Después las de tienda:

```powershell
eas build --platform all --profile production
```

## Enviar

```powershell
eas submit --platform ios
```

```powershell
eas submit --platform android
```

- **Google:** una cuenta personal nueva necesita una prueba cerrada con al menos 12 personas durante 14 días antes de publicar. La primera versión se sube a mano en Play Console.
- **Apple:** prueba antes en TestFlight.
- En los formularios de datos declara: correo, nombre, nombres de jugadores y fotos; sin publicidad ni rastreo; la app permite eliminar la cuenta.
- Clasificación por edad: sin contenido sensible. No la marques como app para niños.

## Riesgo de rechazo

La app no cobra nada, pero una liga vencida queda en solo lectura y el mensaje dice "activa la suscripción", que se activa fuera de la app. Apple puede pedir que se venda con compras dentro de la app (regla 3.1.1). Decide esto antes de enviar.
