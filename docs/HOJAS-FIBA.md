# Hojas FIBA 5x5 y 3x3: qué trae cada una

Sacado de 12 hojas de ejemplo (6 de cada formato) que el usuario entregó el 2026-12-26. Están fuera del repositorio. Sirven de base para las plantillas de la fase 6.

## 5x5

| Zona | Cómo se llena | En la app |
|---|---|---|
| Encabezado | Equipos A y B, competencia, fecha, hora, sede, número de juego, árbitros | Partido y competencia; árbitros y número de juego no se guardan |
| Faltas de equipo | 4 casillas por periodo con X; las que sobran con `=` | Se calculan; avisa al llegar a 4 |
| Tiempos muertos | El minuto en la casilla; sin usar `=`. 2 en la primera mitad, 3 en la segunda, 1 por tiempo extra | Botón **T. muerto** (sin minuto) |
| Jugadores | Licencia, nombre, `(CAP)`, número | Nombre y número |
| Entró | X si jugó; X en círculo si fue titular | Quién jugó (sin titulares) |
| Faltas | 5 casillas: `P`, `T`, `U`, `D`, con 1, 2 o 3 si hubo tiros libres (`P2`); `GD` descalificación de partido; rayas después de quedar fuera | Tipo de falta (sin tiros libres ni `GD`) |
| Entrenador | `C` (suya) o `B` (de la banca) | Ficha **Entrenador** |
| Marcador progresivo | Canasta de 2 o 3: diagonal sobre el total; tiro libre: punto relleno; al lado, número del jugador; triple: número en círculo | Canastas +1, +2, +3 |
| Fin de periodo | Círculo en el último total y línea gruesa; al final, doble línea y diagonales | Periodo de cada captura |
| Color | Un color en periodos 1 y 3, otro en 2, 4 y extras | No aplica |
| Cierre | Parciales, marcador final, ganador, firmas | Se calculan; no hay firmas |

## 3x3

| Zona | Cómo se llena | En la app |
|---|---|---|
| Tiempo muerto | Una casilla: X usado, `=` sin usar | Botón **T. muerto** (1) |
| Faltas de equipo | 1 a 9 y 10+ con X | Se calculan; avisa en 7 y 10 |
| Jugadores | 3 o 4: nombre y número | Nombre y número |
| Antideportivas | `U` en la columna 1 o 2 | Falta antideportiva |
| Marcador progresivo (hasta 23) | 1 punto: diagonal; tiro libre: punto relleno; 2 puntos: diagonal y número en círculo | Canastas +1, +2 |
| Cierre | Marcador en tiempo regular y en tiempo extra, firmas, protesta | Se calculan; no hay firmas ni protesta |

## Reglas que aplica la hoja digital

- Fuera en 5x5: 5 faltas; 2 técnicas o antideportivas (en cualquier combinación); o 1 descalificante.
- Fuera en 3x3: 2 antideportivas o 1 descalificante. No hay límite personal.
- Faltas de equipo: las del entrenador no cuentan. En 3x3 la antideportiva y la descalificante cuentan 2.
- Solo avisa: se puede capturar de todos modos. El tiempo muerto sí se bloquea al agotarse (se puede deshacer).

No se revisa la descalificación del entrenador.

## Lo que la app no guarda

Licencia, titulares, árbitros y oficiales, número de juego, capitán, número de tiros libres concedidos, minuto del tiempo muerto, firmas y protesta. Las estadísticas, la tabla y las llaves no los necesitan.

## Para la fase 0

Estas 12 hojas están hechas en computadora. No miden qué tan bien se lee la letra a mano en una foto de celular: para cerrar la fase 0 faltan fotos de hojas llenadas a mano, como pide [PLAN-FASE-0.md](PLAN-FASE-0.md).
