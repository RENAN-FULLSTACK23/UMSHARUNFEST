# Contador de UMSHA RUN FEST

En la [página del evento](https://umsharunfest.pages.dev/), toca debajo de la línea de la cabecera, a la altura de **Inscríbete**. Vuelve a tocar, pulsa fuera o usa Escape para cerrar el contador.

## Activación en Cloudflare Pages

El proyecto `umsharunfest` usa el enlace `VISITAS` en **Production** para acceder a `umsha-visitas`. Despliega desde la rama de producción con `functions/api/visitors.js` y `_routes.json`. La primera consulta o registro crea las tablas `umsha_visitors` y `umsha_counts` y el índice de actividad. La creación es automática y se puede repetir sobre la misma base.

Puedes consultar la [guía de enlaces D1 para Pages](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases). Mantén Web Analytics habilitado. Cloudflare añade su propio script, por lo que no hace falta pegar claves ni etiquetas adicionales en el HTML.

## Comprobación

Abre [la consulta de estadísticas](https://umsharunfest.pages.dev/api/visitors). Debe devolver tres números, `online`, `today` y `total`. Consultar esta dirección no registra visitas.

- Si aparece el HTML de la portada o un error 404, revisa que el despliegue haya incluido la función.
- Si aparece «Falta vincular D1 como VISITAS», comprueba el nombre en mayúsculas, el entorno de producción y el último despliegue.
- Para probar el conteo, abre la portada desde dos navegadores distintos. Recargar o abrir varias pestañas en uno de ellos debe mantener el mismo total.

## Cómo se calculan las cifras

| Indicador | Qué cuenta |
| --- | --- |
| En línea | Navegadores que enviaron actividad en los últimos 60 segundos. La actividad se envía aproximadamente cada 40 segundos mientras la página esté visible. |
| Hoy | Navegadores con actividad desde las 00:00 de Lima, incluso si ya salieron. |
| Total | Suma de los visitantes únicos de cada día desde la activación. Si un navegador vuelve otro día, suma una nueva visita. |

El panel se actualiza cada 15 segundos mientras está abierto y visible. Una salida puede tardar hasta un minuto en reflejarse, más el tiempo hasta la siguiente actualización. Las pestañas visibles reutilizan el último envío del mismo navegador. La consulta diaria y la acumulada leen dos filas agregadas de D1. El índice limita la consulta de presencia a los registros recientes.

La base guarda un identificador aleatorio por navegador y su última actividad. Cambiar de dispositivo, borrar el almacenamiento o usar navegación privada puede hacer que una persona cuente varias veces. El contador no importa datos anteriores de [Web Analytics](https://developers.cloudflare.com/web-analytics/data-metrics/high-level-metrics/), que mide visitas y páginas vistas con otros criterios.

Las cifras agregadas son públicas aunque la etiqueta esté oculta. La consulta no devuelve identificadores. Si se usa el entorno de vista previa para hacer pruebas, vincula otra base D1 para separar esas visitas de producción.
