# Sistema de diseño: Ligas Basketball

**Estado: PROPUESTA, pendiente de aprobación. No crear pantallas hasta que se apruebe.**

Base generada con ui-ux-pro-max (`--design-system`, categoría Sports, estilo Vibrant & Block-based) y adaptada a mano: PROMPT.md manda. Se descartó de la salida: rojo como color principal (era igual al de error), fondo y texto rojizos (poco legibles al sol), y todo lo de web (hero, hover, cursor, scroll-snap, CSS).

Si existe `pages/<pantalla>.md`, sus reglas tienen prioridad sobre este archivo.

## Estilo

Bloques sólidos y planos, alto contraste, pocos elementos por pantalla. Sin degradados, desenfoques ni fondos animados. Solo tema claro en la primera versión (uso bajo el sol).

## Color

Contraste calculado sobre el color indicado.

| Token | Hex | Uso | Contraste |
|---|---|---|---|
| `primary` | `#1E3A8A` | Acciones principales, navegación activa | 10.4 con blanco |
| `onPrimary` | `#FFFFFF` | Texto sobre `primary` | |
| `accent` | `#C2410C` | Identidad de basquetbol: partido en juego, destacados. Nunca para errores | 5.2 con blanco |
| `onAccent` | `#FFFFFF` | | |
| `background` | `#F8FAFC` | Fondo | |
| `surface` | `#FFFFFF` | Tarjetas, hojas, barras | |
| `text` | `#0F172A` | Texto | 17.1 sobre fondo |
| `textMuted` | `#334155` | Texto secundario | 9.9 sobre fondo |
| `fillMuted` | `#E2E8F0` | Relleno neutro | |
| `border` | `#64748B` | Borde de controles | 4.6 sobre fondo |
| `divider` | `#CBD5E1` | Separadores decorativos | |
| `error` | `#B91C1C` | Errores y acciones destructivas | 6.5 con blanco |
| `success` | `#166534` | Confirmaciones | 7.1 con blanco |
| `warningFill` | `#FEF08A` | Avisos y datos dudosos | |
| `onWarning` | `#713F12` | Texto sobre aviso | 7.5 |

`accent` y `error` se parecen en luminosidad: un error siempre lleva icono y texto, nunca solo color.

## Tipografía

- **Bebas Neue**: marcadores y títulos de pantalla. Nunca en texto corrido ni botones pequeños.
- **Source Sans 3**: todo lo demás (400, 600, 700), con cifras tabulares en tablas.

| Token | Tamaño / línea | Fuente |
|---|---|---|
| `score` | 64 / 68 | Bebas Neue |
| `title` | 32 / 36 | Bebas Neue |
| `heading` | 20 / 28 | Source Sans 3 700 |
| `body` | 16 / 24 | Source Sans 3 400 |
| `label` | 16 / 20 | Source Sans 3 600 |
| `caption` | 13 / 18 | Source Sans 3 400 |

Se respeta el tamaño de letra del sistema.

## Espaciado, forma y tacto

- Espacio: 4, 8, 12, 16, 24, 32.
- Radios: 8 (controles), 12 (tarjetas).
- Sombras: ninguna en tarjetas (se usan bordes); solo en hojas inferiores y diálogos.
- Objetivo táctil mínimo: 48 dp, con 8 dp de separación. En la hoja digital, 64 dp.
- Respuesta al tocar: visible en menos de 100 ms (`Pressable` con estado presionado).

## Componentes (React Native)

- **Botón principal:** `primary`, alto 52, texto `label`. Uno por pantalla.
- **Botón secundario:** `surface` con borde `primary` de 2.
- **Botón destructivo:** `error`, siempre con confirmación.
- **Campo:** etiqueta visible arriba, borde `border`, alto 52, error debajo con icono.
- **Lista:** filas de 56 o más, separadas por `divider`.
- **Estados:** cada pantalla define carga, vacío, error, sin conexión y solo lectura (suscripción vencida).
- **Navegación:** pestañas inferiores (máximo 5) con icono y texto.
- **Iconos:** Lucide (`lucide-react-native`), sin emojis.

## Hoja digital

Botones de 64 dp o más en la mitad inferior, uso con una mano, "Deshacer" siempre visible y fijo, sin gestos como única forma de hacer algo, confirmación visual de cada captura.

## Implementación

Tokens en `src/theme/` (TypeScript). Ningún color escrito en componentes. No usar ui-styling, shadcn/ui ni componentes web.

## Checklist por pantalla

Leer este archivo antes; al terminar, revisar accesibilidad y `references/pro-rules.md` de la skill (iconos, respuesta al tacto, contraste, áreas seguras).
