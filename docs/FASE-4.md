# Fase 4: estadísticas y tabla de posiciones

Plan aprobado: [PLAN-FASE-4.md](PLAN-FASE-4.md).

| Parte | Estado |
|---|---|
| 1. Tabla y desempates | Terminada: el usuario confirmó que funciona |
| 2. Jugadores y líderes | Sin empezar |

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
