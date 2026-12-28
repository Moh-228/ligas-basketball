Actúa como desarrollador senior de apps móviles. Vamos a construir por fases una app para administrar ligas y torneos de basquetbol, que se ofrecerá por suscripción a ligas independientes. Código en inglés, interfaz en español.

STACK
- Expo (última versión estable), React Native, TypeScript estricto, Expo Router
- Supabase: PostgreSQL, Auth, Storage, Edge Functions y RLS
- Lectura de fotos: modelo de IA con visión, llamado solo desde una Edge Function. Nunca pongas claves en la app. [Función futura, fuera de la primera versión]
- Android e iOS. No uses librerías exclusivas de una plataforma.

VARIAS LIGAS (MULTI-TENANT)
- Cada liga es una organización con datos separados. Toda tabla con datos de una liga lleva organization_id y RLS.
- Incluye pruebas que demuestren que una liga no puede leer ni modificar datos privados de otra.

CUENTAS Y ROLES
- Organizador: titular de la suscripción. Administra su liga y captura o corrige cualquier partido.
- Anotador: lo invita el organizador por correo o código. Tiene su propio acceso (nunca comparte la contraseña del organizador), depende de esa liga y captura solo los partidos asignados. El organizador puede revocarlo; sus capturas se conservan.
- Público: consulta sin cuenta, solo lectura.
- Una persona puede ser anotador en varias ligas.
- Capitanes y entrenadores no capturan.

SUSCRIPCIÓN
- Pertenece a la organización, no al usuario. Los anotadores heredan el acceso de la liga y no pagan.
- Estados: prueba, activa, periodo de gracia, vencida, cancelada.
- Si vence, la liga queda en solo lectura: no se borra nada y el público sigue viendo los resultados. [SUPUESTO]
- El permiso se valida en el backend, no solo en la interfaz.
- Aísla el cobro en un módulo que admita compras dentro de la app (App Store y Google Play) y pago web. En la primera versión, un administrador de la plataforma activa las suscripciones a mano. [SUPUESTO]

COMPETENCIAS
- Tipo: liga o torneo
- Modalidad: 3x3 o 5x5
- Categorías configurables: cadete, juvenil, libre, etc.
- Ramas: varonil, femenil y mixta
- No valides edades ni pidas fecha de nacimiento.
- Cada combinación de categoría y rama tiene sus equipos, calendario, tabla y eliminatorias.
- Formato: todos contra todos, grupos + eliminatorias, o eliminación directa

REGLAS (configurables por competencia) [SUPUESTO]
- 5x5: 4 periodos de 10 min, canastas de 1, 2 y 3, 5 faltas personales, tiempo extra si hay empate
- 3x3: un periodo de 10 min o primero en llegar a 21, canastas de 1 y 2, control por faltas de equipo
- Tabla 5x5: victoria 2 pts, derrota 1, no presentarse 0
- Tabla 3x3: orden por victorias
- Desempate en orden editable: enfrentamiento directo, diferencia de puntos, puntos a favor

ELIMINATORIAS
- Clasifican 8 por defecto; el organizador puede cambiarlo.
- La cantidad debe ser par. Sin pases directos solo se permite 2, 4, 8, 16 o 32.
- Con otra cantidad par, como 6, 10 o 12, avisa que habrá rondas incompletas y ofrece: ajustar el número, o autorizar pases directos para los mejores clasificados.
- Solo se aceptan números impares si el organizador autoriza explícitamente los pases directos.
- Cruces por posición (1 contra 8, 2 contra 7...). El ganador avanza automáticamente.
- Series a un partido por defecto, o al mejor de 3. [SUPUESTO]

FUNCIONES
1. Equipos y jugadores: nombre, número y foto opcional. Un jugador puede estar en varios equipos o categorías.
2. Partidos: fecha, hora, sede, anotador asignado, estado (programado, en juego, finalizado, no presentado) y marcador.
3. Estadísticas por jugador: tiros anotados de 1, 2 y 3 (en 3x3 solo de 1 y 2) y faltas. Los puntos se calculan desde los tiros. Totales, promedios y líderes. Deja el modelo preparado para agregar otras estadísticas.
4. Tabla de posiciones calculada automáticamente.
5. Hoja digital: captura rápida por jugador, con deshacer y soporte sin conexión que sincronice después.
6. Foto de la hoja (abajo). Guarda en las mismas tablas que la hoja digital. [Función futura, fuera de la primera versión]
7. Vista pública: calendario, resultados, tablas, llaves y líderes.

PLANTILLAS DE HOJA [Función futura, fuera de la primera versión]
- Cada liga usa su propio formato en papel y puede tener varias plantillas.
- Al configurar una, el organizador sube una hoja vacía y otra llena. La IA propone dónde está cada dato y qué significa cada marca; el organizador corrige y aprueba.
- La plantilla guarda imagen de referencia, descripción de campos, significado de las marcas y versión.
- Si una hoja solo trae puntos totales, guarda el total y deja el desglose de tiros como desconocido, no como cero.
- Ofrece también una hoja estándar imprimible, diseñada para leerse bien.

LECTURA DE LA FOTO [Función futura, fuera de la primera versión]
a. El anotador elige el partido y toma o sube una o varias fotos.
b. La función recibe las fotos, la plantilla de la liga y los jugadores de ambos equipos.
c. La IA devuelve JSON validado con un esquema: número, jugador, tiros, puntos, faltas y confianza por campo.
d. Lo ilegible se devuelve como null. Nunca se inventa.
e. Se valida que la suma de puntos coincida con el marcador y que los números existan.
f. Una pantalla muestra foto y datos, resalta lo dudoso y permite corregir.
g. Solo se guarda cuando una persona confirma. La foto queda como respaldo privado.
h. Registra qué campos se corrigieron, para medir la precisión por plantilla.

REGLAS TÉCNICAS
- Posiciones, estadísticas y avance de llaves se calculan en el backend, no en las pantallas.
- Corregir un partido finalizado recalcula todo y registra quién hizo el cambio. Si afecta una llave ya jugada, avisa antes.
- Puede haber menores: guarda los datos mínimos y no muestres fotos de jugadores en la vista pública.
- Permite eliminar la cuenta desde la app. Si es el organizador, explica antes qué pasará con la liga.
- Pruebas automáticas para permisos, suscripción, tabla, desempates y llaves (incluye 6, 7, 8 y 12 equipos).

FUERA DE LA PRIMERA VERSIÓN
Función futura (se conserva descrita arriba, no se construye en la primera versión): lectura de la hoja por foto, plantillas de hoja (incluida la hoja estándar imprimible) y las fases 0 y 6.
Inscripciones y pagos de equipos, suspensiones de jugadores, validación de edades, notificaciones [SUPUESTO] y cobro automático de la suscripción [SUPUESTO].

DISEÑO Y SKILLS
- Usa la skill ui-ux-pro-max al diseñar, crear o revisar cualquier pantalla. No la uses para base de datos, RLS ni backend.
- Antes de la primera pantalla (inicio de la fase 2), genera el sistema de diseño con --design-system y guárdalo con --persist y --output-dir en la raíz del proyecto. Muéstrame colores, tipografía y estilo, y espera mi aprobación.
- Es una app móvil: ignora lo que sea de páginas web (hero, hover, cursor, scroll-snap, CSS, GSAP). Consulta también --stack react-native.
- Usa design-system solo para organizar los tokens y tradúcelos a un tema en TypeScript. Nada de colores escritos directo en los componentes.
- No uses ui-styling, shadcn/ui ni componentes web.
- El color de error debe ser distinto del color principal.
- Hoja digital: botones grandes, uso con una mano, buen contraste bajo el sol y deshacer siempre visible.
- En cada pantalla lee MASTER.md antes de empezar y revisa accesibilidad y el checklist de references/pro-rules.md al terminar.
- Si una skill contradice este prompt, manda este prompt.

FASES
0. Prueba de lectura: script independiente que evalúe hojas reales de al menos 3 ligas contra datos capturados a mano y reporte la precisión por campo [Función futura, fuera de la primera versión]
1. Modelo de datos, migraciones, RLS y datos de ejemplo con dos ligas
2. Autenticación, ligas, invitación de anotadores, estado de suscripción, competencias, categorías, equipos y jugadores
3. Calendario, partidos y hoja digital
4. Estadísticas y tabla de posiciones
5. Eliminatorias
6. Plantillas y foto de la hoja [Función futura, fuera de la primera versión]
7. Vista pública, pulido y preparación para tiendas

FORMA DE TRABAJO
Antes de programar, señala contradicciones o huecos y propón el modelo de datos y la estructura de carpetas. Espera mi aprobación. Trabaja una fase a la vez; al terminar cada una, ejecuta las pruebas, dime cómo verificarla y detente.

Empieza con la propuesta general y el plan de la fase 0. Si aún no tengo las hojas, continúa con la fase 1. (La fase 0 quedó después como función futura.)