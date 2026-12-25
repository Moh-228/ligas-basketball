# Fase 3: calendario, partidos y hoja digital

Plan aprobado: [PLAN-FASE-3.md](PLAN-FASE-3.md).

| Parte | Estado |
|---|---|
| 1. Calendario y partidos | Terminada: el usuario confirmó que funciona |
| 2. Hoja digital con conexión | Terminada: el usuario confirmó que funciona |
| 3. Sin conexión | Terminada: el usuario confirmó que funciona |

Fase 3 terminada el 2026-12-25. Las listas "Sin comprobar" de cada parte son lo que no se verificó al construirla.

## Parte 1: qué hay

| Pantalla (`src/app/`) | Qué hace |
|---|---|
| Pestañas `(tabs)` | Partidos, Ligas y Cuenta |
| `league/[id]/venues` | Sedes |
| `groups/[id]` | Repartir equipos en grupos, a mano o por sorteo |
| `generate/[id]` | Generar calendario con vista previa |
| `schedule/[id]` | Partidos por jornada y mover una jornada |
| `match/[id]` | Editar, asignar anotador, "no presentado" y borrar |

Backend: `supabase/migrations/20261224000003_schedule.sql`. Generador: `src/features/schedule.ts`.

## Antes de probar

Sube la migración a tu proyecto de Supabase:

```powershell
npx supabase db push --remote
```

Instala el selector de fecha y arranca (abre con Expo Go):

```powershell
npm install
```

```powershell
npm start
```

## Pasos para probar

1. En una liga, entra a **Sedes** y agrega una.
2. Abre una categoría con 5 equipos en formato de grupos. En **Grupos**, sortea y guarda. Los grupos necesitan al menos 2 equipos cada uno.
3. En **Calendario y partidos**, genera: fecha de inicio, días, al menos un horario, vista previa y guardar.
4. Comprueba que las fechas y horas sean las que elegiste.
5. Mueve una jornada.
6. Abre un partido: cambia la hora, asigna un anotador y guarda. Pon dos partidos a la misma hora y sede para ver el aviso.
7. Entra con la cuenta del anotador: en **Partidos** debe ver solo los suyos.
8. Marca "no presentado" y revisa el marcador; deshazlo con la cuenta del organizador.
9. Agrega un equipo y usa **Generar calendario → Agregar los que faltan**.

Revisa con atención los **selectores de fecha y hora** en el iPhone: es lo único que no pude ver.

## Qué se comprobó

- 118 pruebas automáticas y revisión de tipos.
- La app compila para Android.
- En el navegador a 375 px, contra un servidor falso con las migraciones reales: grupos, vista previa, guardar, mover jornada, editar partido, asignar anotador, aviso de sede y "no presentado".

## Sin comprobar

- Supabase real y iPhone.
- Selectores nativos de fecha y hora (en el navegador son campos de texto).
- Android en teléfono, lector de pantalla, letra grande y tableta.
- La vista de la cuenta del anotador en pantalla (los permisos sí tienen pruebas).

## Decisiones tomadas al construir

- Mover una jornada: la fecha nueva es la del primer partido pendiente; los demás conservan su separación en días y su hora.
- "Reemplazar el calendario" borra todos los partidos programados de la categoría, también los creados a mano.
- Un partido se considera de una hora para avisar de choques y para evitar sedes ocupadas.
- El grupo de un partido se deduce de sus equipos.

## Parte 2: qué hay

| Dónde | Qué hace |
|---|---|
| `sheet/[id]` | Quién juega, captura, deshacer, historial, finalizar, corregir y tomar el control |
| `match/[id]` | Botón "Abrir hoja", "Corregir hoja" o "Ver hoja" |

Backend: `supabase/migrations/20261225000001_scoresheet.sql`. Lógica: `src/features/scoresheet.ts`; cola de envío: `src/lib/eventQueue.ts`.

### Antes de probar

```powershell
npx supabase db push --remote
```

```powershell
npm install
```

```powershell
npm start
```

### Pasos para probar

1. **5x5:** abre un partido, toca "Abrir hoja", desmarca a alguien y empieza.
2. Anota canastas y faltas; usa "Deshacer" varias veces y "Anular" desde el historial.
3. Anota a "Sin registrar" y asigna la canasta a un jugador desde el historial.
4. Lleva a un jugador a 5 faltas: debe avisar y pedir un segundo toque.
5. Intenta finalizar empatado; desempata y finaliza.
6. Con el organizador, "Corregir hoja": cambia una canasta, escribe el motivo y guarda.
7. Cambia un finalizado a "no presentado" y deshazlo.
8. **3x3:** revisa que no haya +3, los avisos de 21 puntos y de 7 faltas de equipo, y el tiempo extra a 2 puntos.
9. **Dos teléfonos:** abre el mismo partido en el segundo, toma el control y anota en el primero: debe decir que sus capturas no cuentan.

### Qué se comprobó

- 140 pruebas automáticas, revisión de tipos y compilación para Android.
- En el navegador, contra un servidor falso con las migraciones reales: 5x5 a 375 px y en horizontal (quién juega, canastas, falta, deshacer, historial, finalizar, corregir con motivo y tomar el control).

### Sin comprobar

- Supabase real y teléfono; vibración y pantalla siempre encendida.
- 3x3 en pantalla (sus reglas sí tienen pruebas).
- Lector de pantalla, letra grande, tableta y Android en teléfono.

### Límites de esta parte

- Necesita conexión. Una captura que no sale se queda en el teléfono y se reintenta, pero abrir la hoja sin red es de la parte 3.
- Lo que llega de un teléfono sin el control se guarda retenido; la pantalla para revisarlo es de la parte 3.
- Los eventos retenidos de anotadores revocados o ligas vencidas también son de la parte 3: hoy el backend los rechaza y se quedan en el teléfono.

## Parte 3: qué hay

| Dónde | Qué hace |
|---|---|
| Partidos | Descarga los que tienes asignados; avisa "Listo para usar sin conexión", capturas por enviar o "Requiere revisión" |
| `sheet/[id]` | Funciona sin red: quién juega, captura, deshacer y finalizar |
| `match/[id]` | El organizador revisa las capturas que no sumaron: usar esa versión o descartar |
| Cuenta | Advierte antes de salir o eliminar la cuenta con datos sin enviar |

Backend: `supabase/migrations/20261225000002_held.sql`. Teléfono: `src/features/offline.ts` (lo guardado y el envío) y `src/lib/offline.ts` (red y sesión). Se guarda en SQLite mediante `localStorage` de `expo-sqlite`.

### Antes de probar

```powershell
npx supabase db push --remote
```

```powershell
npm install
```

```powershell
npm start
```

### Pasos para probar

1. Asígnate un partido (o entra como el anotador) y abre la pestaña Partidos: debe decir "Listo para usar sin conexión".
2. Pon el modo avión. Ábrelo, marca quién juega y anota; cierra la app, reábrela y sigue.
3. Finaliza sin conexión: queda "Finalizado en este teléfono".
4. Quita el modo avión: se envía solo y el marcador debe coincidir.
5. **Dos teléfonos:** ambos en modo avión anotan el mismo partido. El primero que reconecte cuenta; el otro queda por revisar. Con el organizador, abre el partido y prueba "Usar esa versión" y "Descartar".
6. **Sesión vencida:** deja el teléfono en modo avión más de una hora y abre la app: no debe pedirte iniciar sesión.

Con Expo Go, la app en desarrollo necesita a tu computadora para arrancar: para cerrarla y reabrirla en modo avión hace falta una compilación instalada. Sin ella, prueba el paso 2 sin cerrar la app.

### Qué se comprobó

- 155 pruebas, revisión de tipos y compilación para Android. La cola se prueba sobre un archivo SQLite real.
- En el navegador, contra un servidor falso: anotar sin red, recargar, lista sin conexión, finalizar sin red, envío al reconectar y "Usar esa versión".

### Sin comprobar

- Teléfono real en modo avión, cierre y reapertura de la app y sesión vencida.
- El aviso al cerrar sesión con datos pendientes, en pantalla.
