# Plan de la fase 4: estadísticas y tabla de posiciones

Estado: **aprobado el 2026-12-25**, con D1 a D4 como se proponen. PROMPT.md manda sobre este documento.

## Partes

| Parte | Qué entrega |
|---|---|
| 1. Tabla y desempates | Cálculo de la tabla, desempates, orden editable de criterios, decisión manual del organizador y pantalla de posiciones por grupo |
| 2. Jugadores y líderes | Totales, promedios, líderes, tiros desconocidos y corrección de "quién jugó" |

Al terminar cada parte: pruebas, pasos para probar y alto.

## Cómo se calcula y cuándo

Todo se calcula en PostgreSQL. La app solo lee y muestra.

**Tabla.** Se guarda en `standings` (ya existe). Una función recalcula la categoría completa desde los partidos cerrados; no suma ni resta sobre lo que había, así que repetirla da lo mismo. La disparan disparadores de la base, para que ninguna ruta se la salte:

| Cambio | Ejemplos |
|---|---|
| Un partido se cierra, se corrige o deja de estar cerrado | Finalizar, corregir, "no presentado", deshacerlo, "usar esa versión" |
| Cambian los equipos o los grupos | Agregar o borrar un equipo, guardar grupos |
| Cambia cómo se ordena | Orden de desempate, reglas de puntos, decisión manual |

El recálculo ocurre en la misma transacción que el cambio: o se guardan los dos o ninguno. Si terminan dos partidos de la misma categoría a la vez, un candado por categoría los pone en fila. La migración calcula también las tablas de los partidos que ya tienes.

**Totales, promedios y líderes.** No se guardan: una función SQL los suma al consultarlos desde `match_player_stats` (una fila por jugador y partido, ya se escribe al finalizar), tomando solo partidos finalizados. Siempre están al día y con el tamaño de estas ligas la consulta es barata.

## 3x3 y 5x5

| | 5x5 | 3x3 |
|---|---|---|
| Orden de la tabla | Puntos de tabla: ganar 2, perder 1, no presentarse 0 | Victorias |
| Columnas | JJ, G, P, PF, PC, DIF, PTS | JJ, G, P, PF, PC, DIF |
| Marcador por no presentarse (por defecto) | 20-0 | 21-0 |
| Tiros | de 1, 2 y 3 | de 1 y 2; el triple no aparece |
| Desempates | Los mismos criterios | Los mismos criterios |

Las faltas de equipo del 3x3 no afectan la tabla.

## Desempates

Orden por defecto: enfrentamiento directo, diferencia de puntos, puntos a favor. El organizador puede cambiar el orden en cada categoría.

- **Enfrentamiento directo:** una mini tabla solo con los partidos entre los empatados (puntos de tabla en 5x5, victorias en 3x3).
- **Diferencia y puntos a favor:** con todos los partidos de la tabla (del grupo, si hay grupos).
- **Al separarse una parte del empate,** los que siguen iguales vuelven a empezar desde el primer criterio, solo entre ellos.
- **Si no se han enfrentado parejo** (algún par de empatados no ha jugado entre sí, o unos se han visto más veces que otros), el enfrentamiento directo se salta por ahora.

La tabla indica qué criterio resolvió cada empate.

### Ejemplo con 2 equipos (5x5)

| Equipo | G-P | PTS | DIF |
|---|---|---|---|
| Águilas | 3-1 | 7 | +30 |
| Búhos | 3-1 | 7 | +12 |

Entre ellos ganó Búhos 68-64. **Búhos queda primero**, aunque Águilas tenga mejor diferencia, porque el enfrentamiento directo va antes.

### Ejemplo con 3 equipos (5x5)

Grupo de 4. Cóndores, Dragones y Era ganan a Fénix y se ganan en círculo:

| Partido | Marcador |
|---|---|
| Cóndores - Dragones | 60-50 |
| Dragones - Era | 55-52 |
| Era - Cóndores | 70-66 |
| Cóndores - Fénix | 80-50 |
| Dragones - Fénix | 75-55 |
| Era - Fénix | 62-50 |

| Equipo | PTS | Mini tabla | PF | PC | DIF |
|---|---|---|---|---|---|
| Cóndores | 5 | 1-1 (3 pts) | 206 | 170 | +36 |
| Dragones | 5 | 1-1 (3 pts) | 180 | 167 | +13 |
| Era | 5 | 1-1 (3 pts) | 184 | 171 | +13 |

1. Enfrentamiento directo: los tres tienen 3 puntos. No separa.
2. Diferencia: **Cóndores primero** (+36). Dragones y Era siguen iguales (+13).
3. Vuelve a empezar solo con Dragones y Era: Dragones ganó 55-52. **Dragones segundo, Era tercero**, aunque Era tenga más puntos a favor.

### Si el empate sigue

- Los equipos comparten posición (por ejemplo 1, 1, 3), se muestran en orden alfabético y la tabla dice **"Empate sin resolver"**.
- El organizador puede fijar el orden. Queda en la bitácora quién y cuándo.
- Esa decisión vale mientras sigan empatados los mismos equipos con los mismos números. Si un resultado o una corrección lo cambia, se descarta.
- En la fase 5, no se podrán armar las eliminatorias con un empate sin resolver que afecte quién clasifica o los cruces.

## No presentados

| | Se presentó | No se presentó | No se presentó nadie |
|---|---|---|---|
| Partido jugado | sí | sí | sí, ambos |
| Resultado | victoria | derrota | derrota ambos |
| Puntos de tabla (5x5) | 2 | 0 | 0 |
| PF / PC | 20 / 0 (3x3: 21 / 0) | 0 / 20 (0 / 21) | 0 / 0 |

Cuentan también en el enfrentamiento directo y en la diferencia.

En los **promedios de jugadores no cuentan**: ningún jugador suma partido jugado ni puntos, ni siquiera los del equipo que sí se presentó.

## Qué partidos cuentan

- Cuentan: **finalizados** y **no presentados** (son resultados cerrados).
- No cuentan: programados, en juego, capturas retenidas y lo que sigue solo en el teléfono ("Finalizado en este teléfono").
- Las eliminatorias no cuentan para la tabla. Los líderes incluirán todos los partidos finalizados.

**Al corregir un partido finalizado** se rehacen las estadísticas de ese partido y la tabla de la categoría en la misma operación; totales y líderes salen al día en la siguiente consulta. Quién corrigió y por qué ya queda registrado. Si se cambia a "no presentado", se quitan las estadísticas de sus jugadores. Si se deshace, el partido vuelve a "en juego" y deja de contar hasta finalizarlo otra vez. El aviso sobre llaves ya jugadas es de la fase 5.

## Tablas por grupo

- Una pantalla **Posiciones** por categoría y rama, con un bloque por grupo (A, B, …), cada uno con sus propias posiciones y desempates.
- Todos contra todos: una sola tabla. Eliminación directa: no hay tabla.
- Los equipos sin partidos aparecen en ceros. Sin grupos armados, se avisa que faltan.
- Un partido creado a mano entre equipos de distintos grupos no cuenta en ninguna tabla, y la pantalla lo avisa.
- En teléfono: Pos, Equipo, JJ, G, P, DIF y PTS; al tocar un equipo se ven PF, PC y no presentados.
- La ven el organizador y los anotadores, con conexión. La vista pública es de la fase 7.

## Totales, promedios y líderes (parte 2)

- **Partido jugado:** partido finalizado donde el jugador quedó marcado en "quién juega" o aparece en una captura.
- Se separan por categoría y rama. Quien juega en dos categorías tiene dos registros.
- Canastas de "Sin registrar" cuentan para el marcador y la tabla, pero para ningún jugador.
- Líderes (primeros 10): puntos por partido, puntos totales, triples (solo 5x5), canastas de 2 y de 1. Los empatados comparten posición.
- La pantalla de cada equipo muestra totales y promedios por jugador.

### Tiros desconocidos

Desconocido se guarda vacío, nunca cero. Cada dato tiene su propio divisor: solo los partidos donde se conoce.

| Partido | De 1 | De 2 | De 3 | Puntos |
|---|---|---|---|---|
| 1 | 2 | 3 | 2 | 14 |
| 2 (solo total) | ? | ? | ? | 10 |
| 3 | 0 | 4 | 1 | 11 |

- Puntos por partido: 35 / 3 = **11.7**
- Triples por partido: 3 / **2** = **1.5** (no 3 / 3)

Se muestra "con desglose en 2 de 3 partidos". Si ningún partido lo tiene, aparece "—". Los líderes por tipo de tiro suman solo lo conocido y lo indican. Hoy la hoja digital siempre tiene desglose; los desconocidos llegarán con la foto (fase 6), así que se prueban con datos cargados por SQL.

### Corregir "quién jugó"

Hoy no se puede cambiar la asistencia de un partido finalizado, y de ella salen los partidos jugados. Propongo que el organizador la corrija desde "Corregir hoja", con motivo y registro.

## Cambios previstos

| Dónde | Parte 1 | Parte 2 |
|---|---|---|
| Migración nueva | Cálculo, disparadores, decisión manual, columna del criterio aplicado | Funciones de estadísticas y líderes (incluida la pública, sin fotos y con nombres abreviados si así está la categoría), corrección de asistencia |
| Pantallas | `standings/[id]` y acceso desde `division/[id]` | `leaders/[id]`, estadísticas en `team/[id]`, asistencia en `sheet/[id]` |
| Otros | Quitar de `seed.sql` las posiciones escritas a mano | |

Antes de cada pantalla: MASTER.md y la skill ui-ux-pro-max.

## Pruebas

**Parte 1**
- Tabla 5x5 y 3x3, con puntos, victorias y marcadores.
- Los dos ejemplos de este documento, con esos números.
- Volver a empezar tras separar un equipo; enfrentamiento directo saltado si no se han visto parejo.
- Empate total: posición compartida, decisión del organizador y su descarte tras una corrección.
- No presentado de uno y de ambos.
- En juego y capturas retenidas no cuentan.
- Recálculo al finalizar, corregir, pasar a "no presentado", deshacerlo, "usar esa versión" y cambiar el orden de desempate.
- Grupos independientes.
- Permisos: nadie escribe la tabla a mano; un anotador no cambia criterios ni decide empates; liga vencida en solo lectura.
- Aislamiento: la liga B no ve ni altera la tabla de la liga A.

**Parte 2**
- Totales, promedios y partidos jugados, con el ejemplo de tiros desconocidos.
- No presentados fuera de los promedios; 3x3 sin triples.
- Líderes: mínimo de partidos, empates y correcciones.
- Corrección de asistencia: solo organizador, con motivo.
- Aislamiento entre ligas y función pública sin fotos.

Las pruebas usan PGlite, con una sola conexión: **no pueden probar dos partidos finalizando a la vez**. Además, deben seguir pasando las 155 actuales y la revisión de tipos.

## Decisiones que necesito que confirmes

| # | Decisión | Propongo |
|---|---|---|
| D1 | Diferencia y puntos a favor en un empate: ¿de todos los partidos o solo entre empatados? | De todos: es lo que se ve en la tabla. FIBA usa primero solo los partidos entre empatados. |
| D2 | Mínimo de partidos para ser líder en promedio | La mitad de los partidos jugados por su equipo, hacia arriba. |
| D3 | No se presentó nadie | Derrota para ambos, 0 puntos. |
| D4 | Corregir "quién jugó" en finalizados | Incluirlo en la parte 2. |
