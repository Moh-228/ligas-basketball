# Plan de la fase 0: prueba de lectura

Estado: **aplazada** (2026-12-27, sin presupuesto para las lecturas). Herramienta lista en [tools/phase0](../tools/phase0/README.md); falta capturar los datos reales y correr los modelos. El modelo entrega lo escrito (canastas del marcador, faltas, parciales) y el código calcula los datos por jugador.

## Objetivo

Saber, antes de construir la app, qué tan bien lee un modelo de visión las hojas reales, campo por campo, y cuánto cuesta cada lectura.

## Lo que necesito de ti

Por cada una de **al menos 3 ligas**:

1. Una hoja vacía y una llena de ejemplo.
2. **10 hojas reales** llenas (mínimo 5), fotografiadas con celular, incluyendo algunas en malas condiciones: sombra, inclinadas, arrugadas, con tachaduras.
3. Qué significa cada marca (por ejemplo, círculo, diagonal o tachado).
4. Los jugadores de ambos equipos (número y nombre).
5. Los datos reales capturados a mano. Te doy una plantilla CSV; lo ilegible se marca como ilegible, no se adivina. Conviene que una segunda persona revise.
6. Permiso de cada liga para usar sus hojas y enviarlas a un proveedor de IA, porque pueden traer nombres de menores.

Y una clave de API de Anthropic, que tú pones en un archivo local `.env`. No la pegues en el chat.

Los datos quedan en `tools/phase0/data/`, excluidos de git.

## Modelos a comparar

| Modelo | Precio por millón de tokens (entrada / salida) | Costo estimado por hoja |
|---|---|---|
| `claude-opus-5-6` | 4 / 20 USD | ~0.11 USD |
| `claude-sonnet-5-6` | 2 / 10 USD | ~0.05 USD |
| `claude-haiku-5-5` | 0.10 / 0.50 USD (hasta 100 mil tokens) | ~0.003 USD |

- Las estimaciones suponen unos 12 000 tokens de entrada y 3 000 de salida por hoja. Son un supuesto: el script reportará el consumo real.
- Una ronda completa de 30 hojas con los tres modelos costaría unos 5 USD; con ajustes, calcula de 20 a 30 USD. Te pediré confirmación antes de la primera corrida.
- El script deja el lector detrás de una interfaz, para probar otro proveedor si quieres.
- `claude-opus-5-6` requiere retención de datos de 30 días en la cuenta del proveedor.

## Qué se construye

Un script en TypeScript (Node), independiente de la app:

1. Lee las fotos, la descripción de la plantilla y los jugadores. **Nunca** ve los datos capturados a mano.
2. Pide al modelo un JSON con esquema: número, jugador, tiros de 1, 2 y 3, puntos, faltas y confianza por campo; más el marcador. Lo ilegible es `null`.
3. Valida el esquema, que los números existan y que la suma de puntos cuadre.
4. Compara contra lo capturado a mano.
5. Genera un reporte (HTML y CSV) por campo, liga y modelo, con los errores junto a su foto.

El esquema y las validaciones se escriben para reutilizarse en la fase 6.

## Qué se mide

- **Exactitud por campo**, separando: correcto, valor equivocado, omitido (`null` cuando sí se leía) e **inventado** (valor cuando no se leía).
- **Fila correcta:** si los datos quedaron en el jugador que era.
- **Hoja perfecta:** porcentaje de hojas sin ninguna corrección.
- **Errores detectados:** cuántos errores quedan marcados por baja confianza o por una validación. La confianza que declara el modelo puede no ser fiable; aquí se comprueba.
- **Costo y tiempo** por hoja.

## Método

1. Separar 2 hojas por liga para ajustar las instrucciones y la descripción de la plantilla.
2. Las demás quedan reservadas y solo se usan en la medición final.
3. Comparar los tres modelos con las mismas fotos y, con el mejor, probar resolución de imagen y nivel de esfuerzo.

## Criterio de éxito propuesto

| Métrica | Meta |
|---|---|
| Puntos, tiros y faltas por jugador | 95 % o más |
| Fila correcta | 98 % o más |
| Valores inventados | menos de 0.5 % |
| Errores marcados para revisión | 80 % o más |

Se evalúa por liga: un buen promedio no compensa una liga mala.

- **Se cumple:** seguimos igual y la fase 6 usa el modelo más barato que alcance las metas.
- **Falla en algún formato:** se prueba recorte por secciones o dos lecturas comparadas; si sigue mal, la hoja estándar imprimible gana prioridad.
- **Falla en general:** replanteamos la foto como ayuda de captura antes de invertir en la fase 6.

## Entregables y verificación

- `tools/phase0/` con instrucciones de uso.
- Pruebas del comparador con datos inventados (no gastan dinero).
- Reporte con la recomendación de modelo.
- Para verificar: correr el comando y revisar a mano 3 hojas contra el reporte.

## Orden de trabajo

1. Plantilla CSV y estructura de carpetas, para que empieces a juntar hojas.
2. Esquema, validaciones y comparador, con sus pruebas.
3. Llamada al modelo y reporte.
4. Prueba con las hojas de ajuste.
5. Medición final y recomendación.

## Si aún no tienes las hojas

Pasamos a la fase 1, como indica PROMPT.md. La fase 0 queda pendiente y debe cerrarse **antes de la fase 6**.
