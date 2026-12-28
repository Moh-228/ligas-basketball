# Fase 0: prueba de lectura de hojas

Mide qué tan bien lee un modelo las hojas llenadas a mano, antes de construir la fase 6. Es independiente de la app. Plan: [docs/PLAN-FASE-0.md](../../docs/PLAN-FASE-0.md).

El modelo copia lo que está escrito (canastas del marcador progresivo, faltas, parciales). El código calcula los tiros y puntos de cada jugador y revisa que todo cuadre. El reporte compara eso con lo que una persona capturó del papel.

## Datos (en `data/`, fuera de git)

| Archivo | Qué es | Quién lo llena |
|---|---|---|
| `photos/<hoja>.jpg` | Fotos | ya están |
| `sheets.csv` | Formato y grupo de cada hoja (`ajuste` o `final`) | ya está |
| `roster.csv` | Equipo, número y nombre. **Se envía al modelo** | ya está; revísalo |
| `truth-players.csv` | Tiros metidos y faltas de cada jugador | **tú, mirando el papel** |
| `truth-sheets.csv` | Marcador final de cada equipo | **tú** |

Cómo capturar:
- `made_1`: tiros de 1 punto metidos (tiros libres en 5x5). `made_2`: dobles (en 3x3, los tiros de 2 puntos). `made_3`: triples (en 3x3 siempre 0).
- `fouls`: número de faltas en la fila del jugador (en 3x3, solo las "U").
- Escribe `0` cuando no hubo. Escribe `?` si no se puede leer. Una celda vacía no se compara.
- Captura lo que dice el papel, aunque esté mal anotado. No uses el resultado del modelo como borrador: sesgaría la medición.

En `roster.csv`, dos números del equipo B (14 y 30) no están escritos en la hoja "3x3-lobos": salen del ejemplo impreso.

## Uso (PowerShell, desde esta carpeta)

```powershell
npm install
```

Ver cuántas hojas se enviarían y el costo estimado, sin enviar nada:

```powershell
npm run read
```

Leer las hojas de ajuste (cuesta dinero). Se envían las fotos y los nombres a la API de Anthropic:

```powershell
npm run read -- --set ajuste --model claude-sonnet-5-6 --yes
```

Comparar y generar `data/report.html` y `data/report.csv` (gratis):

```powershell
npm run report
```

Opciones de `read`: `--model` (`claude-sonnet-5-6`, `claude-opus-5-6`, `claude-haiku-5-5`), `--effort` (`low`, `medium`, `high`), `--set`, `--sheet`, `--yes`.

Para autenticarte: `ant auth login` (CLI de Anthropic, https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart), o una línea `ANTHROPIC_API_KEY=...` en el archivo `.env` de la raíz del proyecto. No pegues la clave en ningún chat.

Pruebas del comparador, con datos inventados y sin gastar: `npm test` y `npm run typecheck`.

## Notas

- Si un modelo rechaza una hoja, se reporta como error; no se usa otro modelo de respaldo, porque se mediría uno distinto.
- Claude Opus 5.6 requiere que la organización tenga retención de datos de 30 días.
- Con 6 hojas los resultados son preliminares: el plan pide 3 ligas con 5 a 10 hojas cada una.
- Las instrucciones de `templates/` se escribieron viendo estas 6 fotos; las hojas nuevas serán la prueba más honesta.
