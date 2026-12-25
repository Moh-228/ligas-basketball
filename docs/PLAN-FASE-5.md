# Plan de la fase 5: eliminatorias

Estado: **aprobado el 2026-12-25**, con las recomendaciones D1 a D3. Avance en [FASE-5.md](FASE-5.md).

| Parte | Qué incluye |
|---|---|
| 1. Generar las llaves | Opciones, pases directos, siembra, grupos, sorteo, pantalla de llaves y partidos de la primera ronda |
| 2. Avance y correcciones | Ganadores, series al mejor de 3, tercer lugar, no presentados y correcciones |

Al terminar cada parte: pruebas, cómo verificarla y alto.

## Decisiones que necesito

Cada una trae mi recomendación; el resto del plan la da por aceptada.

| # | Pregunta | Recomendación |
|---|---|---|
| D1 | ¿Una categoría "todos contra todos" puede tener eliminatorias (liguilla)? Hoy "grupos y eliminatorias" exige al menos 2 grupos, así que una tabla única no tendría llaves. | Sí, opcionales. |
| D2 | ¿Se pueden generar las llaves con partidos por jugar? | No. Se terminan, se marcan como no presentado o se borran. |
| D3 | Una corrección cambia quién ganó una serie y la siguiente ronda ya se jugó. ¿Qué pasa con lo jugado? | Se conserva, se avisa antes y la llave queda marcada "Revisar". No se borra ningún resultado. |

## Las llaves

Si los clasificados (N) son 2, 4, 8, 16 o 32, todos juegan la primera ronda. Si no, la llave toma el tamaño de la siguiente potencia de 2 y los lugares que sobran son **pases directos para los mejores sembrados**.

Los números son la siembra (1 es el mejor). `G` es "ganador de".

### 8 equipos (sin pases)

```
CUARTOS            SEMIFINALES        FINAL
1 ─┐
8 ─┴─ G1 ─┐
4 ─┐      ├─ GS1 ─┐
5 ─┴─ G2 ─┘       │
2 ─┐              ├─ CAMPEÓN
7 ─┴─ G3 ─┐       │
3 ─┐      ├─ GS2 ─┘
6 ─┴─ G4 ─┘
```

### 6 equipos (2 pases)

```
PRIMERA RONDA      SEMIFINALES        FINAL
1 (pasa directo) ─────┐
4 ─┐                  ├─ GS1 ─┐
5 ─┴─ G(4-5) ─────────┘       │
2 (pasa directo) ─────┐       ├─ CAMPEÓN
3 ─┐                  ├─ GS2 ─┘
6 ─┴─ G(3-6) ─────────┘
```

### 7 equipos (1 pase)

```
PRIMERA RONDA      SEMIFINALES        FINAL
1 (pasa directo) ─────┐
4 ─┐                  ├─ GS1 ─┐
5 ─┴─ G(4-5) ─────────┘       │
2 ─┐                          ├─ CAMPEÓN
7 ─┴─ G(2-7) ─────────┐       │
3 ─┐                  ├─ GS2 ─┘
6 ─┴─ G(3-6) ─────────┘
```

### 12 equipos (4 pases)

```
PRIMERA RONDA         CUARTOS            SEMIFINALES     FINAL
                      1 (directo) ─┐
8 ─┐                               ├─ C1 ─┐
9 ─┴─ G(8-9) ─────────────────────┘      │
                      4 (directo) ─┐      ├─ S1 ─┐
5 ─┐                               ├─ C2 ─┘      │
12 ┴─ G(5-12) ────────────────────┘             │
                      2 (directo) ─┐             ├─ CAMPEÓN
7 ─┐                               ├─ C3 ─┐      │
10 ┴─ G(7-10) ────────────────────┘      │      │
                      3 (directo) ─┐      ├─ S2 ─┘
6 ─┐                               ├─ C4 ─┘
11 ┴─ G(6-11) ────────────────────┘
```

Los ganadores no se vuelven a sembrar: la llave es fija.

## Cuántos clasifican y pases directos

- **Por defecto:** la mayor potencia de 2 que no pase del número de equipos, máximo 8.
- **Otra cantidad** (6, 7, 12…): antes de generar aparece el aviso, por ejemplo: "Con 6 clasificados habrá una ronda incompleta: los 2 mejores pasan directo a semifinales". Se ofrece:
  - **Ajustar** a la potencia de 2 inferior o superior (la superior solo si hay equipos suficientes).
  - **Autorizar 2 pases directos**, con un botón aparte que nombra cuántos son.
- Con cantidad impar es igual: sin autorizar no se genera.
- Lo valida la base de datos, no solo la pantalla. Queda registrado quién autorizó, y la autorización se borra si cambia la cantidad.
- Con grupos se elige **cuántos clasifican por grupo** y la pantalla muestra el total. Con 3 grupos no se puede llegar a 8: serían 6 (2 pases) o 12 (4 pases).

## Cómo clasifican cuando hay grupos

1. Pasan los primeros N de cada grupo.
2. Siembra: primero todos los primeros lugares, luego los segundos, y así.
3. Entre equipos del mismo lugar (de grupos distintos) se compara, en este orden: porcentaje de victorias, puntos de tabla por partido (no en 3x3), diferencia por partido y puntos a favor por partido. Es por partido porque los grupos pueden tener distinto tamaño.
4. Si siguen iguales, el organizador los ordena antes de generar y queda registrado.

**Para que no se crucen dos del mismo grupo en la primera ronda:** se arman los cruces normales y, si uno repite grupo, se intercambia el rival de siembra más baja por el más cercano que lo resuelva. Los mejores sembrados no se mueven.

Ejemplo, 2 grupos y clasifican 4. La siembra por récord quedó 1=A1, 2=B1, 3=B2, 4=A2, 5=A3, 6=B3, 7=A4, 8=B4:

```
Cruce normal                Corregido
1 A1 vs 8 B4                1 A1 vs 8 B4
4 A2 vs 5 A3  ← mismo grupo 4 A2 vs 6 B3
2 B1 vs 7 A4                2 B1 vs 7 A4
3 B2 vs 6 B3  ← mismo grupo 3 B2 vs 5 A3
```

La regla solo cubre la primera ronda. Quien tiene pase directo puede enfrentar en la siguiente a uno de su grupo. Si no hubiera forma de evitar un cruce, la vista previa lo avisa.

## Eliminación directa (sin tabla)

Entran todos los equipos de la categoría y el organizador elige:

- **Sorteo:** lo hace el servidor. Se puede repetir mientras nadie haya jugado, y cada sorteo queda registrado.
- **A mano:** ordena la lista de equipos (mismo control que el desempate).

Si la cantidad no es potencia de 2, los pases van a los primeros del orden y hay que autorizarlos. Aquí no hay "ajustar el número": para dejar fuera un equipo, se borra antes. Los partidos agregados a mano antes de generar quedan fuera de la llave; la pantalla lo avisa.

## Empates sin resolver

No se generan las llaves si hay equipos compartiendo lugar y eso afecta:

- **quién clasifica** (el empate cruza el corte), o
- **los cruces** (el empate está entre los clasificados).

La pantalla nombra los equipos y lleva a **Posiciones** para decidir. Un empate por debajo del corte no estorba. Cuenta también el caso de equipos que no han jugado.

## Partidos por jugar (D2)

- Con partidos de la fase regular programados o en juego, no se genera. La pantalla dice cuántos y cuáles.
- Si hay parejas que nunca se enfrentaron (calendario incompleto), se avisa y el organizador confirma.
- Si hay capturas retenidas de esos partidos, se avisa.

## Series al mejor de 3

- La opción vale para toda la llave, incluido el tercer lugar.
- Al armarse la serie se crean los partidos 1 y 2. El mejor sembrado es local en el 1 y el 3.
- El **partido 3 solo se crea si hace falta** (1-1). Con 2-0 nunca existe, así que no se puede jugar.
- Si una corrección convierte el 1-1 en 2-0: el partido 3 se borra si no ha empezado. Si ya se jugó, se conserva (sus estadísticas cuentan), pero no decide nada.

## No presentados

| Caso | Qué pasa |
|---|---|
| No se presenta un equipo | El otro gana ese partido con el marcador de las reglas (20-0 o 21-0). En serie de 3 pierde un juego, no la serie. |
| No se presenta ninguno, a un partido | Nadie avanza solo. El organizador reprograma (deshace el "no presentado") o elige quién avanza, con motivo registrado. |
| No se presenta ninguno, en serie | Ese juego no cuenta para nadie. Si tras 3 juegos nadie tiene 2 victorias, decide el organizador. |

## Tercer lugar

Opción del organizador, **apagada por defecto**. Requiere al menos 4 clasificados. La juegan los perdedores de las semifinales y se crea sola cuando ambas terminan.

## Correcciones

**Antes de guardar** una corrección que afecte las llaves, el servidor la detiene, la app explica qué va a cambiar y el organizador confirma. Aplica a corregir la hoja, cambiar a no presentado, deshacerlo y aceptar capturas retenidas.

| Qué cambió | La siguiente fase no ha empezado | Ya empezó |
|---|---|---|
| Un partido de la fase regular cambia quién clasifica o la siembra | Aviso "La tabla cambió" y botón **Volver a generar**. Las series que no cambian conservan fecha, sede y anotador. | La llave no se toca; queda el aviso. |
| Un partido de eliminatoria cambia el ganador de la serie | El ganador correcto toma su lugar en la siguiente serie (y el perdedor en la de tercer lugar), conservando fecha y sede. | Lo jugado se conserva y la llave queda marcada "Revisar" (D3). |
| Cambia el marcador pero no el ganador | No cambia nada en la llave. | Igual. |

"Empezó" significa que alguien ya abrió la hoja, hay capturas o se marcó un no presentado. Así no se cambian los equipos de un partido que un teléfono puede estar anotando sin conexión.

Mientras existan llaves no se pueden cambiar sus opciones, los grupos ni el orden manual de la siembra. **Borrar las llaves** solo se permite si ningún partido de eliminatoria ha empezado.

## Parte 1: generar las llaves

- **Migración:** funciones de vista previa, generar y borrar; tabla `playoff_brackets` (siembra usada, cómo se obtuvo, quién y cuándo), con `organization_id` y RLS; número de juego en `matches`. Las opciones ya existen en `divisions` y las series en `playoff_series`.
- **Protecciones:** rehacer el calendario no borra partidos de eliminatoria; estos no se pueden borrar ni cambiar de equipos a mano.
- **Pantallas:** fila **Llaves** en la categoría; configurar, vista previa y llaves por ronda en lista vertical (no un árbol ancho). El calendario muestra "Cuartos", "Semifinal", etc.
- **Partidos:** se crean sin fecha; se programan desde la pantalla de partido que ya existe.
- En esta parte los ganadores **todavía no avanzan**.

## Parte 2: avance y correcciones

- Las llaves se recalculan en la base con disparadores, como la tabla; la migración procesa lo que ya hayas jugado en la parte 1.
- Avance, series, partido 3, tercer lugar, campeón, decisión del organizador y avisos de corrección.

## Pruebas

Automáticas (PGlite), sobre las migraciones reales:

- **Llaves:** 6, 7, 8 y 12 equipos con los cruces de los dibujos; además 2, 3, 16 y 32.
- **Pases:** sin autorización no se genera; con ella, van a los mejores.
- **Grupos:** 2, 3 y 4 grupos, de distinto tamaño, sin cruces del mismo grupo en primera ronda.
- **Bloqueos:** empate en el corte, empate entre clasificados, empate fuera del corte (sí genera), partidos pendientes.
- **Sorteo y orden manual:** todos los equipos aparecen una sola vez.
- **Series:** 2-0 sin partido 3, 2-1, repetir la misma petición no duplica partidos.
- **No presentados:** uno, ambos, y dentro de una serie.
- **Correcciones:** cada fila de la tabla anterior, con y sin confirmación.
- **Permisos:** anotador, público, liga vencida y aislamiento entre ligas.

Además: revisión de tipos y prueba en el navegador a 375 px contra un servidor local. Supabase real y el iPhone los pruebas tú; Android, letra grande y lector de pantalla siguen pendientes.

## Fuera de esta fase

La vista pública de las llaves (fase 7). Las estadísticas y líderes ya incluyen los partidos de eliminatoria; la tabla no.
