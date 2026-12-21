# Declaraciones juradas de Infantil y Juvenil Libre

## Activación en Cloudflare Pages

1. Crea una base D1 independiente, por ejemplo `umsha-dj-menores-2027`. En su consola ejecuta el contenido de [sql/dj-menores.sql](sql/dj-menores.sql). Comprueba que existan las tablas `inscripciones` y `declaraciones`. Consulta la [guía de D1](https://developers.cloudflare.com/d1/get-started/) si necesitas localizar la consola.
2. En **Workers & Pages**, abre el proyecto de Pages. En **Settings → Bindings → Add → D1 database** usa el nombre exacto `DJ_MENORES` y selecciona la nueva base. Conserva la base `INSCRIPCIONES` y el bucket privado `VOUCHERS` que ya usa el proyecto.
3. Despliega de nuevo el proyecto con las funciones, `DJ_2/`, los archivos de la página y `js/vendor/pdf-lib/`. El [enlace de D1 en Pages](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases) se aplica al volver a desplegar. Si pruebas en Preview, configura allí recursos de prueba separados.
4. Antes de aceptar pagos, prueba con datos ficticios en el entorno de prueba. Verifica la tarifa, la aceptación, la entrega del voucher y la descarga del documento en el panel.

Sin `DJ_MENORES`, la API responde con un aviso de registro de menores no habilitado. Las inscripciones de adultos siguen usando la configuración anterior.

## Registro y consulta

- Se envía una declaración por participante de 10 a 16 años al 24 de enero de 2027. La tarifa es S/ 25. Las dos categorías de adultos mantienen S/ 35 y un mínimo de 18 años.
- **Confirmar declaración** incorpora la autorización al formulario. **Enviar inscripción y declaración** remite los datos con el voucher. Cambiar los datos del menor o del responsable requiere otra aceptación. El borrador del formulario principal se guarda en el navegador. La declaración del adulto se mantiene en memoria hasta enviar o recargar la página.
- La nueva D1 guarda la inscripción y la declaración enlazadas por el código de inscripción, con la versión del PDF, la aceptación, la fecha local de la declaración y la hora de recepción del servidor. Los comprobantes van al bucket privado. Cada base tiene su propio correlativo y control de DNI duplicado.
- En **Administración → Infantil y Juvenil Libre · DJ → Ver detalle** se puede descargar la declaración, revisar el voucher y actualizar el estado de pago. El panel conserva los datos aceptados sin permitir su edición. Al eliminar definitivamente la inscripción también se elimina su declaración.
- La copia se genera en el navegador a partir de la plantilla original y los datos guardados. Conserva el PDF, la vista previa `DJ_2/declaracion.png` y el sello. Si actualizas la plantilla, conserva la versión previa para las descargas anteriores, vuelve a renderizar la vista previa y actualiza la versión SHA-256 en `js/registration-rules.js`.
- El sello indica la aceptación mediante casilla. La aprobación de la organización queda en blanco. El sistema no comprueba la identidad del responsable contra un padrón externo.
