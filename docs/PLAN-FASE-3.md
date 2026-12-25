# Plan de la fase 3: calendario, partidos y hoja digital

Estado: **aprobado** el 2026-12-24, con las decisiones de la sección 10. Avance en [FASE-3.md](FASE-3.md). PROMPT.md manda sobre este documento.

## 1. Lo que encontré en el código actual

La base de la fase 1 ya tiene `matches`, `match_events` (con identificador creado en el teléfono), `match_player_stats` y auditoría. Hay que cambiar esto:

| Hoy | Problema | Cambio |
|---|---|---|
| Anotador y organizador insertan directo en `match_events` y `match_player_stats`. | Se puede saltar el control de "quién está capturando" y escribir estadísticas sin canastas. | Se escribe solo con funciones del backend. Se quita la escritura directa. |
| El organizador puede cambiar estado y marcador con un `update`. | Un marcador podría no coincidir con las canastas. | Solo puede editar fecha, sede, anotador, jornada y equipos. |
| Se puede borrar cualquier partido (arrastra sus eventos). | Se pierde un resultado. | Solo se borran partidos programados sin capturas. |
| Un anotador no puede escribir en un partido finalizado. | Un reintento de envío después de finalizar fallaría. | La función de sincronizar acepta repetidos sin error. |
| Nada impide anular dos veces la misma canasta. | Deshacer duplicado. | Una sola anulación por evento. |
| `matches` no tiene jornada. | No se puede agrupar el calendario. | Columna `round`. |

Los cambios van en migraciones nuevas. Varias pruebas actuales escriben directo y habrá que adaptarlas.

## 2. Calendario

### Generación

Por categoría y rama. El organizador elige: una o dos vueltas, fecha de inicio, días de juego, horarios y sedes.

1. Rotación "todos contra todos". Con equipos impares, uno descansa por jornada.
2. En grupos + eliminatorias se genera dentro de cada grupo. Antes se reparten los equipos en grupos (a mano o por sorteo).
3. Local y visitante se alternan lo más parejo posible; en la segunda vuelta se invierten.
4. Cada jornada cae en un día de juego y llena horarios y sedes. Se saltan las sedes ya ocupadas por otras categorías. Si no caben, pasan al siguiente día de juego.
5. Se muestra una **vista previa**. Nada se guarda hasta confirmar, y se guarda todo o nada.

La fecha y hora se interpretan en la zona horaria de la liga; la conversión la hace la base de datos.

Regenerar solo se permite si ningún partido de esa categoría ha empezado. Si llega un equipo tarde, se usa "Agregar partidos faltantes", que no toca los existentes.

**Eliminación directa:** en esta fase solo se crean partidos a mano. Las llaves son de la fase 5.

### Edición a mano

- Crear, editar y borrar un partido: equipos, jornada, fecha, hora, sede y anotador.
- Mover una jornada completa a otra fecha.
- Avisos (no bloquean): sede ocupada a esa hora, equipo dos veces el mismo día, anotador en dos partidos a la vez.
- Con capturas iniciadas ya no se cambian los equipos ni se borra el partido.
- Solo el organizador, con suscripción vigente. Se valida en el backend.

### Partidos

Estados: programado → en juego → finalizado, o no presentado. El marcador de "no presentado" sale de las reglas (20-0 en 5x5, 21-0 en 3x3; 0-0 si faltan ambos). Lo pueden marcar el organizador y el anotador asignado.

## 3. Hoja digital

### Cómo se captura

1. Se abre el partido y se marca **quién juega** (todos preseleccionados). Sirve para que los promedios de la fase 4 cuenten bien los partidos jugados.
2. Se toca un jugador y luego +1, +2, +3 o Falta. Botones de 64 dp en la mitad inferior.
3. "Deshacer" fijo y visible; cada captura se confirma en pantalla (y con vibración).
4. Selector de periodo. Sin reloj.
5. "Jugador sin registrar": la canasta cuenta para el equipo y el organizador la asigna después. El anotador no puede crear jugadores.
6. "Finalizar": muestra el resumen y pide confirmación. No permite empate.

El teléfono muestra un marcador provisional. El oficial y las estadísticas los calcula el backend a partir de los eventos. Las reglas del partido se copian al iniciarlo, así un cambio de reglas no altera un juego en curso.

## 4. Deshacer

- Nada se borra: deshacer agrega un evento `void` que apunta al anulado.
- El botón anula la última captura vigente; tocarlo varias veces retrocede una por una.
- Desde el historial se puede anular cualquier captura, no solo la última.
- Funciona igual con o sin conexión.
- No hay "rehacer": se vuelve a capturar.
- Con el partido finalizado ya no hay deshacer; se corrige (sección 8).

## 5. Sin conexión

### Cómo funciona

- **Preparación (con conexión):** al abrir la app se descargan los partidos asignados con equipos, jugadores, reglas y capturas previas. Cada partido muestra "Listo para usar sin conexión".
- **Captura:** cada toque se guarda primero en SQLite en el teléfono y se ve al instante. La red nunca frena la captura.
- **Envío:** automático al recuperar conexión, al volver a la app y con un botón manual. En orden y en lotes.
- **Estado siempre visible:** "Sincronizado", "12 capturas por enviar" o "Requiere revisión".
- **Finalizar sin conexión:** queda "por enviar"; el backend lo finaliza cuando ya tiene todos los eventos.
- No se puede cerrar sesión ni eliminar la cuenta con capturas pendientes sin una advertencia clara. Si se desinstala la app, lo no enviado se pierde.

Riesgo a resolver primero: con la sesión vencida y sin red, la app no debe mandarte a iniciar sesión. Se comprueba al principio de la parte 3.

### Cómo no se duplican las canastas

1. El teléfono crea el identificador (UUID) **al tocar el botón**, no al enviar. Un reintento manda el mismo.
2. El backend inserta "si no existe" por ese identificador.
3. El teléfono marca "enviado" solo con la respuesta del servidor. Si la respuesta se pierde, reenvía y no pasa nada.
4. Un solo envío a la vez.
5. Finalizar también se puede repetir sin efecto.

Un doble toque accidental son dos canastas distintas: se ignora un segundo toque idéntico en menos de medio segundo y queda deshacer.

### Si dos personas capturan el mismo partido

El identificador único **no** protege de esto: dos personas anotando la misma canasta crean dos eventos distintos. Por eso **nunca se mezclan capturas automáticamente**.

- **Un solo teléfono captura** cada partido. Se reserva al abrir la hoja (o al descargar y empezar).
- Otro teléfono con conexión ve quién está capturando y la última sincronización. Puede **tomar el control** el organizador, o la misma cuenta desde otro teléfono. Continúa desde lo ya sincronizado.
- Lo que llegue después del teléfono anterior, o de un segundo teléfono que capturó sin conexión, se **guarda retenido**: no suma.
- El organizador ve ambos marcadores y elige conservar el oficial o usar la versión del otro teléfono. Todo queda en auditoría.

El mismo mecanismo retiene las capturas de un **anotador revocado** o de una **liga vencida**: no se pierden ni se aplican solas. El organizador las aprueba o descarta (si venció, al reactivar).

## 6. 3x3 y 5x5

| | 5x5 | 3x3 |
|---|---|---|
| Periodos | 4 de 10 min | 1 de 10 min |
| Canastas | +1, +2, +3 | +1, +2 |
| Final | Al terminar el 4.º periodo | Al terminar el tiempo o al llegar a 21 |
| Empate | Tiempos extra hasta desempatar | Tiempo extra: gana quien anote 2 puntos **(propuesta)** |
| Faltas personales | A la 5.ª el jugador queda marcado fuera | Se registran para estadística |
| Faltas de equipo | Contador por periodo, informativo | Aviso en la 7.ª y la 10.ª **(propuesta)** |
| No presentado | 20-0 | 21-0 |

La app **avisa** (21 puntos, 5.ª falta, fin por tiempo extra) pero no finaliza ni impide por sí sola: quien anota confirma, porque manda lo que decidió el árbitro. El backend sí rechaza canastas de 3 en 3x3.

## 7. Cambios al modelo de datos

- `matches`: `round`, copia de reglas y número de revisión.
- Nueva `match_captures`: qué usuario y teléfono tiene el partido.
- `match_events`: teléfono, orden local y estado (`aplicado`, `retenido`, `descartado`).
- Nueva tabla de asistencia por partido.
- Reglas 3x3: tiempo extra y avisos de faltas de equipo.
- Funciones: guardar calendario, iniciar o tomar captura, sincronizar, finalizar, marcar no presentado, corregir y resolver retenidos.

Toda tabla nueva lleva `organization_id`, RLS y pruebas de aislamiento.

## 8. Corregir un partido finalizado

- Solo el organizador, con suscripción vigente y **con conexión** (así no hay dos correcciones cruzadas).
- Se abre la hoja en modo corrección. Los cambios son un borrador hasta tocar "Guardar corrección", que muestra antes y después y pide un motivo.
- Se aplica todo o nada: eventos, estadísticas y marcador se recalculan.
- `audit_log` guarda quién, cuándo, el motivo y los valores anteriores.
- Si alguien más corrigió mientras tanto, se rechaza y hay que recargar.
- Si cambia el ganador, se avisa claramente.
- También se puede pasar de finalizado a no presentado, y al revés.
- Capturas que lleguen tarde a un partido finalizado quedan retenidas.

La tabla de posiciones es de la fase 4 y las llaves de la fase 5. La función de corregir queda como único punto desde donde se recalcularán, y ahí se agregará el aviso de llave ya jugada.

## 9. Las tres partes

Al terminar cada una: pruebas, pasos para verificar y **alto**. Cada parte requiere `npx supabase db push --remote`.

### Parte 1: calendario y partidos

- Pestañas inferiores: Partidos, Ligas y Cuenta. La hoja se abre a pantalla completa.
- Sedes, grupos, generación con vista previa y edición a mano.
- Lista y detalle de partidos, asignación de anotador y "no presentado".

**Pruebas:** rotación con 2 a 16 equipos (cada par se enfrenta las veces correctas, nadie juega dos veces por jornada, descansos y localías parejos); horarios, sedes ocupadas y cambio de zona horaria; todo o nada al guardar; regenerar bloqueado con partidos empezados; aislamiento entre ligas; anotador y liga vencida no escriben.

**Tú pruebas:** generar un calendario con 5 equipos, mover una jornada, editar un partido, asignarlo a un anotador y verlo desde su cuenta.

### Parte 2: hoja digital con conexión

- Captura, asistencia, deshacer, historial, finalizar, corregir, 3x3 y 5x5, reserva del partido y toma de control.
- La hoja ya trabaja con eventos identificados en el teléfono, para no rehacerla en la parte 3.

**Pruebas:** marcador y estadísticas desde eventos; deshacer y anular dos veces; envío repetido sin duplicar; reglas de cada modalidad; finalizar dos veces o con empate; corrección y auditoría; permisos (no asignado, revocado, vencida, otra liga); segundo teléfono.

**Tú pruebas:** un partido 5x5 y uno 3x3 completos, deshacer, corregir y tomar el control con un segundo teléfono.

### Parte 3: sin conexión

- Descarga, SQLite, cola de envío, estado visible, retenidos y su revisión.
- Paquetes por agregar (`npx @expo/agent-cli install`, tras revisar su documentación): `expo-crypto` en la parte 2 y `expo-network` en la parte 3. `expo-sqlite` ya está.

**Pruebas:** cola con SQLite real en Node: red que falla antes y después de guardar, app cerrada a media cola, orden, lotes, reintentos; finalizar sin conexión; anotador revocado, liga vencida y dos teléfonos sin conexión; sesión vencida sin red.

**Tú pruebas:** en modo avión, capturar, cerrar la app, reabrir, seguir y reconectar; revisar que el marcador coincida. Repetir con dos teléfonos.

### Límites de las pruebas

PGlite usa una sola conexión: no prueba dos envíos simultáneos. Lo garantizan las restricciones únicas y los bloqueos de la base, y se confirma a mano con dos teléfonos. En cada pantalla se lee `MASTER.md` y se revisa accesibilidad; sigue pendiente probar en Android.

## 10. Decisiones que necesitan tu visto bueno

1. Un solo teléfono captura por partido; lo demás se retiene y decide el organizador.
2. 3x3: tiempo extra a 2 puntos y avisos en la 7.ª y 10.ª falta de equipo.
3. Marcar quién juega antes de empezar.
4. Corregir solo con conexión.
5. Eliminación directa sin generación automática hasta la fase 5.
6. El anotador asignado puede marcar "no presentado".
7. Pestañas: Partidos, Ligas y Cuenta.
