# Propuesta general

Estado: **pendiente de aprobación**. Todavía no hay código. PROMPT.md manda sobre este documento.

## 1. Contradicciones y huecos

Cada punto trae el criterio que aplicaría si no dices otra cosa.

### Contradicciones

| # | Qué choca | Criterio propuesto |
|---|---|---|
| C1 | "La cantidad de clasificados debe ser par" y "se aceptan impares si se autorizan pases directos". | 2, 4, 8, 16 o 32: se acepta sin más. Cualquier otra cantidad, par o impar, exige autorizar pases directos (a los mejores). Con una par se ofrece además ajustar el número. |
| C2 | "Los puntos se calculan desde los tiros" y "hay hojas que solo traen puntos totales". | Se guardan tiros (pueden ser desconocidos) y puntos totales. Si hay tiros, el total se calcula; si no, se guarda el total leído. Los promedios por tipo de tiro ignoran los partidos sin desglose. |
| C3 | "Nunca pongas claves en la app", pero la app necesita la URL y la clave pública de Supabase. | En la app solo va la clave pública, protegida por RLS. Las claves secretas (service role, IA) viven solo en el backend. |
| C4 | "La IA se llama solo desde una Edge Function", pero la fase 0 es un script independiente. | El script llama a la IA desde tu computadora con la clave en una variable de entorno. No forma parte de la app. |
| C5 | "Todo se calcula en el backend", pero la hoja digital funciona sin conexión. | El teléfono muestra un marcador provisional. El oficial, las tablas y las llaves los calcula el backend al sincronizar. |

### Huecos que afectan el modelo de datos

| # | Falta definir | Criterio propuesto |
|---|---|---|
| H1 | Marcador de un "no presentado" (afecta la diferencia de puntos). | Configurable por competencia. Por defecto 20-0 en 5x5 y 21-0 en 3x3. Si no se presentan ambos, 0-0 y 0 puntos para los dos. |
| H2 | La suma de puntos de jugadores no coincide con el marcador. | El marcador se guarda aparte. Se avisa y se permite confirmar con una nota. |
| H3 | Desempate entre 3 o más equipos, o empate total. | Mini tabla entre los empatados; si persiste, decide el organizador y queda registrado. |
| H4 | Grupos + eliminatorias: cuántos grupos, quién clasifica y cómo se cruzan. | Grupos configurables, clasifican los N primeros de cada uno. Siembra por lugar de grupo y luego por récord, evitando en primera ronda cruces del mismo grupo. |
| H5 | "8 clasificados por defecto" con menos de 8 equipos. | Por defecto, la mayor potencia de 2 que no pase del número de equipos, con máximo 8. |
| H6 | Partido por tercer lugar. | Opcional, desactivado. |
| H7 | ¿Un jugador puede estar en dos equipos de la misma categoría y rama? | No. En categorías o ramas distintas, sí. |
| H8 | ¿El anotador puede corregir un partido finalizado? | No. Solo el organizador. |
| H9 | Capturas sin sincronizar de un anotador revocado o de una liga que venció. | Quedan retenidas para que el organizador las apruebe (si venció, al reactivar). No se pierden ni se aplican solas. |
| H10 | ¿3x3 registra faltas por jugador? | Sí, para estadísticas; el control del juego usa las faltas de equipo. |
| H11 | Reloj de juego en la hoja digital. | Sin reloj. Solo selector de periodo y tiempo extra. |
| H12 | Duración de prueba y gracia; límites por plan. | Prueba 30 días, gracia 7 (con uso completo), sin límites por plan. "Cancelada" conserva acceso hasta el fin del periodo pagado. |

### Huecos de privacidad, tiendas y acceso (no frenan la fase 1)

- **Menores:** la vista pública mostraría nombres en líderes y resultados. Propongo una opción por categoría para mostrar solo nombre e inicial del apellido.
- **Fotos de hojas:** contienen nombres y se envían a un proveedor de IA. Hace falta decirlo en el aviso de privacidad y definir cuánto tiempo se guardan.
- **Borrar la cuenta del organizador:** puede transferir la liga o eliminarla. Antes se le explica qué pasa en cada caso.
- **Tiendas:** con activación manual, la app no debe ofrecer ni enlazar un pago externo en iOS. Conviene revisar la regla de Apple antes de la fase 7.
- **Público:** entra a una liga por enlace o código. Sin directorio de ligas en la primera versión.
- **Inicio de sesión:** correo con código de un solo uso.
- **Zona horaria:** una por liga.

## 2. Arquitectura

```
App Expo ──► Supabase Auth
         ──► PostgreSQL (RLS; funciones SQL calculan tabla, estadísticas y llaves)
         ──► Storage privado (fotos de hojas y de jugadores)
         ──► Edge Functions ──► modelo de visión
Público  ──► solo funciones y vistas públicas con columnas seguras
```

Sin conexión: la hoja digital guarda eventos (canasta, falta, anulación) con un identificador creado en el teléfono. Al sincronizar no se duplican, y "deshacer" es anular un evento.

## 3. Modelo de datos

| Área | Tablas | Notas |
|---|---|---|
| Cuentas | `profiles`, `platform_admins` | Globales, sin `organization_id`. |
| Liga | `organizations`, `memberships`, `invitations` | `memberships`: rol organizador o anotador, activo o revocado. Una persona puede tener varias. |
| Suscripción | `subscriptions`, `subscription_events` | Una por liga. Estado, fechas y proveedor (`manual`, `app_store`, `play`, `web`). |
| Competencia | `competitions`, `categories`, `divisions` | `divisions` = competencia + categoría + rama. Ahí viven formato, desempates y configuración de eliminatorias. |
| Reglas | en `competitions` | Modalidad y reglas validadas. |
| Equipos | `teams`, `players`, `roster_entries` | El jugador es de la liga; el número, de la inscripción en el equipo. |
| Calendario | `venues`, `groups`, `group_teams`, `matches` | `matches`: estado, anotador asignado, marcador, equipo ausente, método de captura. |
| Captura | `match_events`, `match_player_stats` | Tiros de 1, 2 y 3, puntos, faltas (admiten `null`) y un campo `extra` para estadísticas futuras. |
| Resultados | `standings`, `playoff_series` | Calculadas por el backend. `playoff_series` enlaza cada serie con la siguiente. |
| Plantillas | `sheet_templates`, `sheet_template_versions` | Imagen de referencia, campos y significado de las marcas. |
| Lectura | `sheet_reads`, `sheet_read_corrections` | Fotos, modelo usado, JSON devuelto y correcciones, para medir precisión. |
| Auditoría | `audit_log` | Quién cambió qué y cuándo. |

Reglas de seguridad:

- Toda tabla de liga tiene `organization_id` y RLS. Las referencias usan clave compuesta (`organization_id`, `id`), así un partido no puede apuntar a un equipo de otra liga.
- Toda escritura comprueba rol y estado de la suscripción en el backend.
- El público no lee tablas directamente.
- Pruebas con pgTAP: la liga A no lee ni modifica datos privados de la liga B; anotador no asignado; anotador revocado; liga vencida.

## 4. Estructura de carpetas

```
app/                    rutas de Expo Router
  (public)/  (auth)/  (organizer)/  (scorer)/
src/
  features/             teams, matches, scoresheet, standings, playoffs, billing…
  components/           componentes compartidos
  theme/                tokens (sin colores sueltos en componentes)
  lib/                  cliente Supabase, sincronización sin conexión
  i18n/                 textos en español
supabase/
  migrations/  tests/  seed.sql
  functions/
    _shared/            esquema y validaciones de la lectura de hojas
tools/phase0/           script de evaluación (datos fuera del repositorio)
docs/
design-system/          se genera al inicio de la fase 2
```

`billing` queda aislado detrás de una interfaz, con el proveedor manual como único en la primera versión.

## 5. Fases

Las de PROMPT.md, sin cambios. Al terminar cada una: pruebas, cómo verificarla y alto. El plan de la fase 0 está en [PLAN-FASE-0.md](PLAN-FASE-0.md).
