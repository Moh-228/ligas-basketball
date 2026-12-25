# Fase 5: eliminatorias

Plan aprobado: [PLAN-FASE-5.md](PLAN-FASE-5.md), con las tres recomendaciones (D1 a D3).

| Parte | Estado |
|---|---|
| 1. Generar las llaves | Terminada: el usuario confirmó que funciona |
| 2. Avance y correcciones | Terminada: el usuario confirmó que funciona |

## Parte 1: qué hay

| Dónde | Qué hace |
|---|---|
| `division/[id]` | Fila **Llaves** |
| `playoffs/[id]` | Configurar, vista previa, generar, ver las llaves por ronda y borrarlas |
| `schedule/[id]` | Los partidos de las llaves salen por etapa (Cuartos, Semifinales…) |
| `match/[id]` | En un partido de las llaves no se cambian los equipos ni se borra |

Backend: `supabase/migrations/20261225000005_playoffs.sql`. El avance de ganadores llega con la parte 2.

## Antes de probar

```powershell
npx supabase db push --remote
```

```powershell
npm start
```

## Pasos para probar

1. En una categoría con la fase regular terminada entra a **Llaves**, ve la vista previa y compara la siembra con **Posiciones**.
2. Elige 6 clasificados: debe avisar, pedir que autorices 2 pases y ofrecer usar 4.
3. Genera. En las llaves, los dos mejores dicen **Pasa directo**.
4. Abre un partido: pon fecha, sede y anotador. No deja cambiar los equipos.
5. **Borra las llaves** y vuelve a generarlas **al mejor de 3** y con tercer lugar: cada cruce trae juego 1 y 2.
6. Abre la hoja de un partido de las llaves: ya no se pueden borrar.
7. **Grupos:** revisa que en la primera ronda nadie juegue contra uno de su grupo.
8. **Eliminación directa:** prueba **Sorteo** y **A mano**.
9. Deja un partido de la fase regular sin jugar, o un empate sin resolver: no deja generar.
10. Como anotador: ve las llaves, sin botones para cambiarlas.

## Qué se comprobó

- 239 pruebas (46 nuevas de llaves) y revisión de tipos.
- En el navegador a 375 px, contra un servidor local con las migraciones reales: 6 clasificados con pases, generar, calendario, orden a mano, sorteo al mejor de 3 con tercer lugar y pantalla de partido.

## Sin comprobar

- Supabase real y iPhone.
- Letra grande, lector de pantalla, horizontal, tableta y Android.
- En pantalla: empate entre grupos, bloqueos, vista del anotador y liga vencida (sus reglas sí tienen pruebas, salvo los textos).

## Decisiones tomadas al construir

- Las opciones de eliminatorias de una categoría solo las escribe la base al generar las llaves.
- Para cambiar algo, se borran las llaves y se generan de nuevo (solo si ningún partido empezó).
- Máximo 32 clasificados.
- La primera ronda se nombra por su tamaño (Cuartos, Octavos…), también cuando hay pases directos.

## Parte 2: qué hay

| Dónde | Qué hace |
|---|---|
| `playoffs/[id]` | Ganadores, campeón y tercer lugar, elegir quién avanza, "Revisar", "La tabla cambió" y **Volver a generar** |
| `sheet/[id]`, `match/[id]`, revisión de capturas | Si un cambio afecta las eliminatorias, avisa qué cambia y pide **Guardar de todos modos** |

Backend: `supabase/migrations/20261225000006_playoff_advance.sql`. La base recalcula las llaves cada vez que se cierra o corrige un partido, y al instalarse procesa lo ya jugado.

## Antes de probar la parte 2

```powershell
npx supabase db push --remote
```

```powershell
npm start
```

## Pasos para probar la parte 2

Usa una categoría de prueba: lo jugado no se puede borrar.

1. Genera las llaves a un partido, con 4 clasificados y tercer lugar.
2. Juega las semifinales: los ganadores aparecen en la final y los perdedores en tercer lugar.
3. Pon fecha a la final. Corrige una semifinal para que gane el otro (hoja, **Cambiar a no presentado**): primero avisa; al guardar, la final cambia de equipo y conserva la fecha.
4. Juega la final y corrige otra vez la semifinal: la final se conserva y dice **Revisar**.
5. **Al mejor de 3** (otra categoría): con 2-0 no hay juego 3; con 1-1 aparece, en casa del mejor sembrado.
6. Marca **No llegó ninguno** en un partido: aparece elegir quién avanza, con motivo.
7. Genera sin jugar nada y corrige un resultado de la fase regular que cambie la siembra: avisa, y en las llaves sale **Volver a generar**.
8. Juega las finales: arriba aparece el campeón.

## Qué se comprobó en la parte 2

- 261 pruebas (22 nuevas) y revisión de tipos.
- En el navegador a 375 px, contra un servidor local: campeón, elegir quién avanza (sin guardarlo), aviso de una corrección, **Guardar de todos modos** y la marca **Revisar**.

## Sin comprobar en la parte 2

- Supabase real y iPhone.
- En pantalla: **Volver a generar**, decisión guardada, series al mejor de 3, aviso al quitar un no presentado y en capturas retenidas (la base sí tiene pruebas de avance, series, decisión, volver a generar y correcciones; no de capturas retenidas con llaves).
- Letra grande, lector de pantalla, horizontal, tableta y Android.

## Decisiones tomadas al construir la parte 2

- Quién avanza solo se elige cuando todos los partidos de la serie están cerrados y ninguno dio ganador. Si después se reprograma, la elección se borra.
- El aviso de una corrección aparece también si cambia la siembra aunque las llaves se armen de nuevo después.
- La llave de ejemplo de `seed.sql` quedó como "a mano" para que no parezca desactualizada.
