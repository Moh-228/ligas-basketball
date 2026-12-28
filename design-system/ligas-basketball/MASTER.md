# Sistema de diseño: Ligas Basketball

**Estado: rediseño aprobado el 2026-12-28.** Sustituye al diseño claro del 2026-12-23.

Base: [docs/REDISENO.md](../../docs/REDISENO.md), con los cambios de este archivo, que mandan sobre él. PROMPT.md manda sobre todo. Si existe `pages/<pantalla>.md`, sus reglas tienen prioridad.

## Estilo

Tema oscuro, limpio, con esquinas amplias y espacio en blanco. El naranja solo marca lo que se puede tocar o lo prioritario. Sin degradados ni fondos animados.

- **Tema oscuro en toda la app.** La hoja digital tiene además un modo claro de alto contraste para el sol (`sun`), con un botón visible para cambiarlo.
- **Desenfoque** solo en la barra inferior y en los paneles, con fondo sólido en Android.
- **Transiciones compartidas:** fuera (en Expo Router son solo de iOS y están en alfa).
- Sin menú hamburguesa; sin fijar, archivar ni contadores de avisos (la app no tiene esas funciones).

## Color

Valores en `src/theme/index.ts`; `tests/theme.test.ts` comprueba el contraste de los dos temas.

| Token | Oscuro | Sol | Uso |
|---|---|---|---|
| `background` | `#0E0F12` | `#FFFFFF` | Fondo (nivel 0) |
| `surface` | `#181A20` | `#FFFFFF` | Tarjetas (nivel 1) |
| `raised` | `#22252E` | `#F1F5F9` | Paneles, barras flotantes (nivel 2) |
| `primary` | `#F97316` | `#9A3412` | Acción principal, activo |
| `primaryPressed` | `#EA580C` | `#7C2D12` | Presionado |
| `primarySoft` | naranja 14 % | `#FFEDD5` | Selección suave |
| `onPrimary` | `#0E0F12` | `#FFFFFF` | Texto sobre `primary` |
| `text` | `#F4F4F5` | `#000000` | Texto |
| `textMuted` | `#A1A1AA` | `#1F2937` | Texto secundario |
| `disabled` | `#52525B` | `#94A3B8` | Solo estados deshabilitados |
| `border` | `#71717A` | `#1F2937` | Borde de controles |
| `divider` | blanco 8 % | `#64748B` | Separadores decorativos |
| `error` | `#FB7185` | `#9F1239` | Errores y destructivas |
| `success` | `#4ADE80` | `#14532D` | Confirmaciones |
| `warningFill` / `onWarning` | `#3A3212` / `#FDE047` | `#FDE047` / `#422006` | Avisos y dudas |

Error, éxito y advertencia llevan siempre icono y texto. Nada se comunica solo con color.

## Tipografía

Una sola familia: **Source Sans 3** (400, 600, 700, 800). Cifras tabulares en marcadores y tablas.

| Token | Tamaño / línea | Peso |
|---|---|---|
| `score` | 64 / 68 | 800 |
| `title` | 32 / 38 | 800 |
| `heading` | 20 / 28 | 700 |
| `body` | 16 / 24 | 400 |
| `label` | 16 / 20 | 600 |
| `caption` | 13 / 18 | 400 |

Se respeta el tamaño de letra del sistema.

## Forma y tacto

- Espacio: 4, 8, 12, 16, 24, 32.
- Radios: 12 (campos), 20 (tarjetas), 28 (paneles), píldora (botones y chips).
- Tarjetas sin sombra: la diferencia de nivel la da el color.
- Objetivo táctil mínimo: 48 dp, con 8 dp de separación. En la hoja digital, 64 dp.
- Respuesta al tocar visible en menos de 100 ms. Duraciones en `motion`; respetar "reducir movimiento".

## Componentes

- **Botón:** píldora, alto 52. Un solo principal (naranja sólido) por pantalla; secundario con borde sutil; destructivo en `error`, siempre con confirmación.
- **Avisos flotantes:** para lo que no es grave ni irreversible. Lo grave conserva la confirmación; los errores siguen junto a lo que falló.
- **Deslizar:** solo donde la acción ya existe, y siempre con un botón visible además.
- **Carga:** esqueletos con la forma del contenido, no indicadores giratorios.
- **Encabezado:** título grande que al bajar pasa a la barra superior.
- **Estados:** cada pantalla define carga, vacío (con acción), error, sin conexión y solo lectura.
- **Navegación:** barra inferior en cápsula con las pestañas actuales.
- **Iconos:** Lucide (`lucide-react-native`), sin emojis.

## Hoja digital

Conserva su distribución: botones de 64 dp o más en la mitad inferior y "Deshacer" siempre visible y fijo. Sin desenfoque, gestos de deslizar ni animaciones que retrasen la captura.

## Implementación

Ningún color escrito en componentes: se leen con `useColors()`. No usar ui-styling, shadcn/ui ni componentes web. Librerías nuevas, solo con permiso.

## Checklist por pantalla

Leer este archivo antes; al terminar, revisar accesibilidad (lector de pantalla, letra grande, reducir movimiento) y `references/pro-rules.md` de la skill.
