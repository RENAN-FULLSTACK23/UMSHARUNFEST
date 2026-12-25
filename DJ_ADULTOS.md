# Declaraciones juradas de Mujeres Libre y Varones Libre

El registro de **Adultos** admite participantes que hayan cumplido 17 años al 24 de enero de 2027. La preventa es de S/ 35. Infantil y Juvenil Libre conserva su formulario de 10 a 16 años y su tarifa de S/ 25.

## 1. Conservar los recursos de Cloudflare

En **Workers & Pages → umsharunfest → Settings → Bindings**, revisa que el entorno de producción mantenga estas cuatro vinculaciones. La [guía de vinculaciones de Pages](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases) explica cómo corregirlas si falta alguna.

| Variable existente | Recurso | Uso |
| --- | --- | --- |
| `INSCRIPCIONES` | D1 `umsha-runfest-db` | Inscripciones, declaraciones y aprobaciones de adultos |
| `DJ_MENORES` | D1 `umsha-dj-menores-2027` | Inscripciones, declaraciones y aprobaciones de menores |
| `VISITAS` | D1 `umsha-visitas` | Contador de visitas |
| `VOUCHERS` | R2 `umsha-vouchers` | Comprobantes privados |

Conserva los nombres actuales. No agregues una base ni una variable `DJ_ADULTOS`. Las tablas con el mismo nombre en cada D1 pertenecen a registros distintos.

## 2. Publicar los cambios

1. En el control de código fuente de VS Code incluye los cambios de HTML, CSS, JavaScript, Functions y SQL. Comprueba que también incluiste [el PDF original de adultos](DJ_2/DJ_UMSHA_2027_Libre_17-mas.pdf) y [su vista previa](DJ_2/declaracion-libre.png). Conserva los archivos de menores y ambos sellos.
2. Publica la revisión con el procedimiento habitual del proyecto. Comprueba en **Workers & Pages → umsharunfest → Deployments** que la versión de producción corresponde a esa revisión.
3. Vuelve a abrir el administrador y selecciona **Adultos**. La primera consulta o inscripción crea las tablas auxiliares que falten. [sql/dj-adultos.sql](sql/dj-adultos.sql) contiene su definición para revisión o creación manual opcional en `umsha-runfest-db`. No hace falta ejecutarlo si usas el panel.

## 3. Habilitar los 17 años una sola vez

La tabla original tiene `CHECK (edad >= 18)`. Crear las tablas de DJ no cambia ese límite.

1. Como precaución, antes de actualizar revisa la recuperación de [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) y anota la hora y el total de inscripciones. Si exportas una copia, guárdala en privado y fuera de la carpeta pública del sitio.
2. En **Administrador → Adultos** pulsa **Habilitar desde los 17 años** y luego **Aceptar**. El aviso desaparece al terminar. Hasta ese momento se avisa a los participantes de 17 años antes del pago.
3. Abre el [diagnóstico de adultos](https://umsharunfest.pages.dev/api/inscripciones?registro=adultos) en el dominio desplegado. La respuesta esperada es `{"disponible":true,"edad_minima":17}`. El diagnóstico comprueba el límite de edad y la disponibilidad de las vinculaciones sin consultar datos personales. El guardado de una DJ se verifica aparte.

La opción aparece al detectar la restricción original. Si el diagnóstico ya indica 17 y no hay aviso, el paso está completo. Si indica 18 y el panel pide revisión manual, comprueba el esquema antes de modificarlo. No borres la tabla `inscripciones` ni repitas las altas.

El panel renombra temporalmente la columna de edad, añade la columna nueva con `CHECK (edad >= 17)`, copia y comprueba todas las edades, registra el cambio en Historial y elimina la columna temporal. La [operación por lotes de D1](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) revierte el conjunto si falla una sentencia. Las claves de inscripción, los números de orden, los pagos y los vouchers se conservan.

La columna `edad` queda al final de la tabla con `NOT NULL DEFAULT 17`, por el requisito de [SQLite al añadir columnas](https://www.sqlite.org/lang_altertable.html#alter_table_add_column). El formulario y el servidor exigen la edad real. En cualquier importación externa indica los nombres de las columnas y la edad explícitamente.

## 4. Comprobar las tablas y los registros

Estas consultas son opcionales y de solo lectura. En **D1 → umsha-runfest-db → Console** ejecuta cada una por separado como explica la [guía de la consola D1](https://developers.cloudflare.com/d1/get-started/).

```sql
SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'inscripciones';

SELECT COUNT(*) AS inscritos FROM inscripciones;

SELECT COUNT(*) AS declaraciones, COUNT(a.inscripcion_id) AS aprobadas
FROM declaraciones d
LEFT JOIN umsha_dj_aprobaciones a ON a.inscripcion_id = d.inscripcion_id;

PRAGMA foreign_key_check;
```

La última consulta debe devolver cero filas. Las inscripciones anteriores al despliegue y las altas manuales se identifican como **Sin DJ**. La aceptación de condiciones generales no se usa para crear una declaración. Una ficha sin DJ no se puede aprobar. Evita volver a registrar al mismo participante.

| Tabla | Campos y relación |
| --- | --- |
| `inscripciones` | Mantiene el DNI único por tipo de documento, datos personales, categoría y pago. La DJ utiliza los datos ya registrados. |
| `declaraciones` | `inscripcion_id` es clave primaria y referencia a la inscripción. Guarda `emergencia_nombre`, `emergencia_telefono`, `lugar_firma`, `fecha_firma`, `version_pdf`, `aceptada` y `recibida_en`. |
| `umsha_dj_aprobaciones` | `inscripcion_id` es clave primaria y referencia a la DJ. Guarda `aprobada_en` y `actor`, identificador abreviado de la sesión administrativa. |

## 5. Solicitar una DJ pendiente por WhatsApp

Publica también `declaracion.html`, `css/declaracion.css`, `js/declaracion.js`, las funciones del servidor y `_routes.json`. Al abrir el panel de adultos se crea `umsha_dj_enlaces` en la D1 de adultos. Usa las vinculaciones y la clave administrativa ya configuradas.

1. En **Administrador → Adultos → Inscritos** elige **Sin DJ**. Aparecen todas las fichas sin declaración, incluidas las que ya tienen enlace. También puedes filtrar por **Enlace vigente**, **Enlace vencido**, **Pendientes de revisión** y **Aprobadas**. **Todas las declaraciones** restablece el filtro. El CSV respeta los filtros.
2. Pulsa **Enviar DJ → Generar enlace**. Comprueba el celular y pulsa **Enviar por WhatsApp**. Verifica el destinatario y confirma el envío en WhatsApp. También puedes usar **Copiar enlace** para compartirlo en privado. El panel registra la generación del enlace, sin confirmar la entrega del mensaje.
3. El enlace personal dura 72 horas. **Enlace vigente** permite volver a compartirlo sin reiniciar el plazo ni los intentos. **Generar nuevo enlace** anula el anterior y cualquier verificación en curso. Si se agotan los cinco intentos de DNI, el enlace aparece en **Enlace vencido** con el motivo al abrirlo.
4. El participante ingresa los ocho dígitos de su DNI antes de ver los datos. El sistema compara el DNI con la inscripción. Esto no acredita la identidad contra una fuente externa. Cada verificación correcta habilita el envío durante 30 minutos, como máximo hasta el vencimiento del enlace, y sustituye a la anterior. Si se agota ese tiempo, puede volver a abrir el enlace vigente y verificarse.
5. El participante completa el contacto de emergencia y el lugar, revisa la fecha de Lima y el documento, marca la aceptación y pulsa **Confirmar y enviar DJ**. Si cambia los datos debe volver a aceptar. Tras el envío, el enlace deja de funcionar y la ficha aparece en **Pendientes de revisión**. Pulsa **Actualizar** si aún no ves el cambio.

El flujo sirve también para altas manuales. Los cambios en datos impresos o el traslado a la papelera invalidan el enlace pendiente. El cambio de pago lo conserva. El enlace lleva el código en el fragmento `#token=`. Comparte la dirección completa, sin incluir el DNI en el mensaje.

Para probar el flujo del servidor con inscripciones ficticias y SQLite en memoria, usa Node 22.17 o compatible y ejecuta `node --experimental-sqlite --experimental-default-type=module tests/declaracion.mjs`.

## 6. Revisar y guardar

- Seleccionar **Mujeres Libre** o **Varones Libre** abre la DJ del participante. El PDF toma los nombres, DNI, edad, celular y categoría del formulario. Varones Libre corresponde a la casilla «Hombres Libre». El participante completa su contacto de emergencia y lugar de declaración. La fecha usa la hora de Lima.
- Tras leer la DJ, el participante marca la aceptación, comprueba el sello azul y pulsa **Confirmar declaración**. El envío final guarda la inscripción y su DJ juntas. Si cambia un dato impreso, debe volver a aceptar.
- En **Administrador → Adultos → Inscritos → DJ → Revisar**, comprueba el documento y pulsa **Aprobar DJ**. La aprobación es definitiva. La animación se reproduce una vez y **Guardar DJ (PDF)** descarga el documento con ambos sellos. El pago se confirma por separado.
- Para conservar la declaración aceptada, el panel protege los datos impresos. Se pueden editar la ciudad, el equipo y el pago. Al restaurar desde la papelera se conserva la DJ. El borrado definitivo elimina también la declaración y su aprobación.
- Los sellos son visuales. El sistema reconstruye cada copia con la plantilla guardada y los datos de D1. Conserva los originales y su versión en `js/registration-rules.js`.
