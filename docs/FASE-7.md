# Fase 7: vista pública, pulido y preparación para tiendas

## Partes

1. **Vista pública** sin cuenta. Terminada: el usuario confirmó que funciona (2026-12-28).
2. **Pulido:** iconos y pantalla de arranque originales, accesibilidad, Android, tableta, letra grande, errores y falta de conexión.
3. **Tiendas:** identificadores, compilación, aviso de privacidad, acceso para el revisor, textos y capturas.

## Parte 1: qué hay

| Pantalla (`src/app/`) | Qué hace |
|---|---|
| `view` | Escribir el enlace de una liga; ligas ya vistas en este teléfono |
| `view/[slug]` | Competencias y categorías de la liga |
| `view/[slug]/[division]` | Calendario y resultados, tabla, llaves, líderes y equipos |
| `view/[slug]/team/[id]` | Plantel: nombre y número |

- Se entra con **Ver una liga**, desde el inicio de sesión o desde la pestaña Ligas.
- La página de la liga muestra su enlace público y un botón para compartirlo.
- Sin cuenta solo se llaman las funciones `public_*`: sin fotos, anotadores ni correos.
- En las divisiones nuevas los apellidos salen abreviados; las que ya existían no cambian.

## Verificar

Sube la migración (solo agrega columnas a dos funciones y cambia un valor por defecto):

```powershell
npx supabase db push --remote
```

```powershell
npm start
```

1. Sin sesión, toca **Ver una liga** y escribe el enlace de tu liga.
2. Entra a una categoría y revisa cada sección contra lo que ves como organizador.
3. Abre un equipo: deben salir nombres y números, sin fotos.
4. Cierra la app y vuelve a **Ver una liga**: la liga debe seguir en la lista.
5. Con sesión, entra a tu liga y toca **Compartir vista pública**.
6. Crea una categoría nueva con un equipo: en público el apellido sale como inicial. Se cambia en la pantalla de equipos.

## Qué se comprobó

- `npm test` y `npm run typecheck`.
- Las pantallas en el navegador a 375 px contra un servidor de prueba, sin sesión.

## Sin comprobar

- El usuario confirmó la vista pública; no detalló en qué dispositivo ni si probó compartir.
- Sin conexión, la vista pública muestra el error y el botón de reintentar; no guarda datos.

## Parte 2: qué hay

- **Icono y arranque:** balón sobre tres barras de la tabla, dibujo propio. Se rehacen con `node tools/make-icons.mts` (`assets/images/`).
- **Letra grande:** en la hoja digital, con texto grande el marcador se desplaza junto con los jugadores; los botones de captura crecen hasta 1.4 veces y las fichas de jugador crecen con el texto. Los nombres usan hasta dos líneas.
- **Pantallas de error:** pantalla inexistente, liga o equipo público que no existe y aviso si una pantalla falla, todo en español.
- Las listas vacías y los errores de conexión ya tenían mensaje y botón de reintentar.

### Verificar

```powershell
npm start
```

1. En el iPhone, sube el tamaño de letra al máximo (Ajustes → Accesibilidad → Pantalla y tamaño del texto) y recorre una hoja, una tabla y la vista pública.
2. Activa VoiceOver y anota una canasta y una falta.
3. En modo avión, abre una liga: debe decir que no hay conexión y ofrecer reintentar.
4. Android: con el emulador o un teléfono, `npm run android`.

El icono y la pantalla de arranque no se ven en Expo Go: se verán en la app compilada (parte 3).

### Qué se comprobó

- `npm test` y `npm run typecheck`.
- En el navegador: hoja a 375 px, horizontal y tableta, y las pantallas de "no existe".

### Sin comprobar

- El 2026-12-28 el usuario confirmó que funciona en su Android físico. No detalló si probó letra grande o lector de pantalla.
- El icono y el arranque en un dispositivo.

## Parte 3: qué hay

- `app.json`: identificadores de iOS y Android. `eas.json`: perfiles `preview` (APK) y `production`.
- Aviso de privacidad en la app (entrada y pestaña Cuenta) y como página en `docs/tiendas/privacidad.html`.
- Acceso con contraseña solo para el correo de `EXPO_PUBLIC_REVIEW_EMAIL`, para los revisores.
- [Textos](tiendas/textos.md) y [pasos para publicar](tiendas/publicar.md).

### Verificar

1. `npm start`: en la entrada y en Cuenta, abre "Aviso de privacidad" y revisa el texto.
2. Crea el usuario de revisión y prueba que entra con contraseña y que tu correo sigue recibiendo código.

### Sin comprobar

Nada de esta parte está probado en un teléfono, y no se ha compilado con EAS.
