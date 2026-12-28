Actúa como un diseñador de UI/UX sénior y desarrollador mobile especializado en interfaces modernas. Tu tarea es rediseñar por completo la capa visual e interactiva de mi aplicación móvil para que se vea moderna, limpia y profesional, manteniendo intacta la lógica de negocio, la navegación funcional, el manejo de estado y el stack/dependencias actuales del proyecto.

Antes de escribir código, inspecciona la estructura actual de pantallas, componentes y tema para mapear dónde aplicar cada patrón sin sobrecargar ninguna vista.

1. PALETA DE COLORES Y TOKENS (MODO OSCURO + ACENTO NARANJA)
Crea o centraliza un sistema de tokens reutilizables (colores, radios, espaciados, elevaciones, tipografía y duraciones de animación) bajo estas reglas:
- Fondo base (nivel 0): #0E0F12 (carbón profundo; evita el negro puro plano #000000).
- Superficie de tarjetas y contenedores (nivel 1): #181A20.
- Superficies elevadas, modales, bottom sheets y barras flotantes (nivel 2): #22252E.
- Bordes sutiles y líneas divisorias: blanco con opacidad baja (rgba(255, 255, 255, 0.08)).
- Color secundario / de acento (naranja): #F97316 para acciones principales, íconos activos, indicadores y badges; #EA580C para estado presionado; rgba(249, 115, 22, 0.14) para fondos de selección suaves.
- Texto: #F4F4F5 para contenido principal (evita el blanco puro estridente), #A1A1AA para subtítulos/metadata y #52525B para estados deshabilitados.
- Contraste accesible: sobre botones o chips sólidos en naranja (#F97316), utiliza texto e íconos oscuros (#0E0F12) para asegurar excelente legibilidad.
- Usa el naranja con contención para guiar la vista únicamente hacia lo interactivo o prioritario, sin saturar la pantalla.

2. NAVEGACIÓN Y MENÚS (ENFOCADOS AL PULGAR)
- Menú colapsado (hamburguesa/lateral): mantenlo únicamente para ajustes, perfil avanzado o secciones secundarias, nunca para las vistas principales.
- Barra de navegación inferior flotante (Bottom Tab Bar): estilo cápsula separada ligeramente de los bordes, con 3 a 5 secciones principales y animación suave o elevación con acento naranja en el ícono activo.
- Hojas inferiores (Bottom Sheets): reemplaza menús contextuales y modales tradicionales de filtros, compartir o resúmenes por paneles deslizables desde abajo con esquinas superiores redondeadas, manija de arrastre (drag handle) visible y fondo atenuado en versión modal.
- Encabezado colapsable (Collapsing / Sticky Header): en las vistas de lectura o listados largos, usa un título amplio que se contraiga suavemente a una barra superior compacta al hacer scroll.
- Acordeones y revelación progresiva: agrupa opciones avanzadas o formularios extensos en secciones desplegables para evitar pantallas saturadas.
- Chips y filtros horizontales deslizables: etiquetas tipo píldora bajo los encabezados o barras de búsqueda para filtrar categorías con un solo toque.

3. DISTRIBUCIÓN VISUAL Y ACABADOS
- Bento Grid: usa cuadrículas modulares asimétricas para tableros, resúmenes, métricas o accesos rápidos, dando jerarquía visual clara mediante distintos tamaños de tarjeta.
- Glassmorphism sutil: aplica superficies semitransparentes con desenfoque de fondo (backdrop blur) y un borde fino casi imperceptible en barras flotantes, paneles superpuestos y modales, cuidando que no afecte el rendimiento ni la legibilidad.
- Esquinas consistentes y espacio en blanco: define radios de borde amplios y coherentes entre tarjetas, botones, hojas inferiores e imágenes, con márgenes y paddings generosos para que la interfaz respire.
- Botones tipo píldora y jerarquía tipográfica: mantén un solo botón principal sólido en naranja por pantalla (el resto secundarios con borde sutil o solo texto). Emplea una única familia tipográfica limpia con contrastes marcados de tamaño y peso entre títulos, subtítulos y cuerpo.

4. ESTADOS DE CARGA, VACÍOS Y AVISOS
- Skeleton Screens: sustituye los spinners genéricos de pantalla en blanco por bloques en tonos oscuros elevados con animación de brillo sutil (shimmer) que imiten la forma real de tarjetas, imágenes y líneas de texto.
- Estados vacíos accionables: cuando no haya datos o resultados, muestra un ícono o ilustración minimalista, un mensaje corto claro y un botón directo para invitar a la siguiente acción.
- Snackbars / Toasts flotantes: usa avisos breves, redondeados y con opción de acción rápida (por ejemplo, Deshacer) en lugar de alertas modales que bloqueen la pantalla.
- Controles estilizados y claridad de estado: rediseña interruptores (toggles), selectores, badges discretos de notificaciones sin leer y estados deshabilitados claramente diferenciados.

5. GESTOS Y MICROINTERACCIONES
- Retroalimentación háptica (Haptic Feedback): agrega vibraciones sutiles al confirmar acciones clave, alternar interruptores, completar gestos o tocar límites de desplazamiento (si la plataforma lo soporta nativamente o mediante la librería ya disponible).
- Acciones por deslizamiento (Swipe Actions): permite deslizar elementos de listas hacia la izquierda o derecha para acciones rápidas como fijar, archivar o eliminar.
- Transiciones de elementos compartidos (Shared Element Transitions): cuando se seleccione una tarjeta o miniatura para abrir su vista de detalle, expande el elemento con continuidad visual en lugar de un corte brusco.
- Microinteracciones y actualización: añade ligera reacción de escala al presionar botones, animación sutil en botones de guardado/favoritos y un gesto de pull-to-refresh animado coherente con el color naranja.

6. CRITERIOS DE IMPLEMENTACIÓN Y COHERENCIA
- Contención visual: no amontones todos los patrones en una sola pantalla; aplica cada componente donde tenga sentido funcional manteniendo el mismo sistema de espaciado, radios y curvas de animación en toda la app.
- Prioriza animaciones fluidas a 60 fps y respeto por las áreas seguras (safe areas) de dispositivos con notch o barra gestual inferior.
- Indica primero brevemente el plan de cambios por pantalla y los archivos que modificarás. Después, implementa primero el sistema de diseño/tokens y componentes base reutilizables, y luego refactoriza cada pantalla paso a paso.
- Si algún elemento requiere una librería externa nueva (por ejemplo, para blur, haptics o animaciones), pregúntame o explica cuál es la opción más ligera antes de instalarla; si es posible resolverlo con APIs nativas del proyecto actual, priorízalo.