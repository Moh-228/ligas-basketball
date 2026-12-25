# Fase 4: estadísticas y tabla de posiciones

Plan aprobado: [PLAN-FASE-4.md](PLAN-FASE-4.md). Fase 4 terminada el 2026-12-25. Las listas "Sin comprobar" de cada parte son lo que no se verificó al construirla.

| Parte | Estado |
|---|---|
| 1. Tabla y desempates | Terminada: el usuario confirmó que funciona |
| 2. Jugadores y líderes | Terminada: el usuario confirmó que funciona |

## Parte 1: qué hay

| Dónde | Qué hace |
|---|---|
| `division/[id]` | Fila **Posiciones** (no sale en eliminación directa) |
| `standings/[id]` | Tabla por grupo; al tocar un equipo, PF, PC, no presentados y criterio de desempate. El organizador decide empates sin resolver y ordena los criterios |

Backend: `supabase/migrations/20261225000003_standings.sql`. La tabla se rehace con disparadores de la base cada vez que cambia un resultado.

## Antes de probar

La migración calcula también las tablas de los partidos que ya tienes.

```powershell
npx supabase db push --remote
```

```powershell
npm start
```

## Pasos para probar

1. Abre una categoría con grupos y partidos finalizados y entra a **Posiciones**. Comprueba a mano los números de un equipo.
2. Finaliza otro partido desde la hoja y vuelve: la tabla debe cambiar.
3. Marca un partido como **no presentado**: ganador 2 puntos, el otro 0, marcador 20-0. Deshazlo y la tabla regresa.
4. Corrige un finalizado cambiando el ganador y revisa la tabla.
5. **Empate:** haz que dos equipos queden con los mismos puntos; debe ir primero el que ganó entre ellos.
6. **Empate sin resolver:** tres equipos que se ganen en círculo con el mismo marcador (A 60-50 B, B 60-50 C, C 60-50 A). Toca **Decidir empate**, ordénalos y guarda. Después **Deshacer decisión**.
7. Cambia el **orden de desempate** y revisa que la tabla responda.
8. **3x3:** la tabla no tiene columna PTS y se ordena por victorias.
9. Entra como anotador: ve la tabla, sin botones para cambiar nada.
10. Con letra grande en el iPhone, cada equipo debe verse en dos líneas y sin cortes.

## Qué se comprobó

- 180 pruebas (25 nuevas de la tabla, con los dos ejemplos del plan) y revisión de tipos.
- En el navegador, contra un servidor local con las migraciones reales, a 375 px y en horizontal: dos grupos, abrir un equipo, decidir un empate y cambiar el orden de desempate.

## Sin comprobar

- Supabase real y iPhone.
- Letra grande, lector de pantalla, tableta y Android.
- 3x3, la vista del anotador y la liga vencida en pantalla (sus reglas sí tienen pruebas).
- Dos partidos finalizando a la vez: las pruebas usan una sola conexión.

## Decisiones tomadas al construir

- Antes de que alguien juegue, los equipos comparten el lugar 1 sin decir "Empate sin resolver".
- El organizador puede deshacer una decisión de empate.
- Las filas sin desempate manual se rehacen solas; una decisión se descarta al cambiar los números de los equipos empatados.

## Parte 2: qué hay

| Dónde | Qué hace |
|---|---|
| `division/[id]` | Fila **Líderes** |
| `leaders/[id]` | Los 10 primeros en puntos por partido, puntos totales, triples (solo 5x5), canastas de 2 y de 1 |
| `team/[id]` | Sección **Estadísticas**; al tocar un jugador, totales y promedios |
| `sheet/[id]` | En un partido finalizado, el organizador tiene **Corregir quién jugó**, con motivo |

Backend: `supabase/migrations/20261225000004_player_stats.sql`. Nada se guarda: se suma al consultarlo.

### Antes de probar

```powershell
npx supabase db push --remote
```

```powershell
npm start
```

### Pasos para probar

1. Abre un equipo con partidos finalizados: en **Estadísticas**, suma a mano los puntos de un jugador y divide entre sus partidos.
2. Entra a **Líderes** y cambia de lista. En promedio solo salen quienes jugaron la mitad de los partidos de su equipo.
3. Finaliza otro partido y vuelve: los números deben cambiar.
4. **Corregir hoja → Corregir quién jugó:** marca a alguien, escribe el motivo y guarda. Sube sus partidos jugados y baja su promedio.
5. Desmarca a quien anotó: sigue contando.
6. Marca un partido como **no presentado**: no cambia el promedio de nadie.
7. **3x3:** no aparece "Triples".
8. Entra como anotador: ve líderes y estadísticas, sin corregir.

Los tiros desconocidos ("—" y "Dato conocido en X de Y partidos") no se pueden crear desde la app: la hoja digital siempre tiene el desglose. Llegarán con la foto (fase 6); hoy se prueban en las pruebas automáticas.

### Qué se comprobó

- 193 pruebas (13 nuevas) y revisión de tipos.
- En el navegador a 375 px, contra un servidor local con las migraciones reales: líderes, estadísticas del equipo con tiros desconocidos y corregir quién jugó.

### Sin comprobar

- Supabase real y iPhone.
- Letra grande, lector de pantalla, horizontal, tableta y Android en las pantallas de esta parte.
- 3x3, la vista del anotador y la liga vencida en pantalla (sus reglas sí tienen pruebas).

### Pendiente para la fase 6

Corregir una hoja o quién jugó rehace las estadísticas desde las capturas. Un partido leído de una foto no tiene capturas, así que habrá que resolverlo antes de guardar lecturas.

### Decisiones tomadas al construir

- El equipo que se muestra de un jugador es el actual; quien salió de la categoría conserva el último con el que jugó.
- Los promedios se redondean a un decimal y los líderes que muestran el mismo número comparten lugar. Si hay empate en el 10, salen todos.
- Los líderes incluyen todos los partidos finalizados de la categoría.
