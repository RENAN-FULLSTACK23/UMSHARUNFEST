# Declaraciones juradas de Infantil y Juvenil Libre

## Comprobar la conexión en producción

Abre el [diagnóstico de menores](https://umsharunfest.pages.dev/api/inscripciones?registro=menores) en el mismo dominio donde se usa el formulario. La respuesta `{"disponible":true}` indica que la función recibe la vinculación D1 de menores, puede consultar las columnas necesarias de `inscripciones` y `declaraciones` y detecta el bucket de vouchers. La comprobación no recupera datos personales, no inserta inscripciones ni sube archivos. Para probar la escritura completa usa datos ficticios en un entorno de prueba.

Si aparece `"disponible":false`, revisa el código y el mensaje de **Administración → Infantil y Juvenil Libre · DJ**.

| Código | Qué revisar |
| --- | --- |
| `SIN_VINCULO` | El despliegue consultado no recibe `DJ_MENORES`. Comprueba el proyecto, el entorno y el último despliegue correcto. |
| `TIPO_INCORRECTO` | Configura el recurso como base D1. Un texto con el nombre de la base no proporciona acceso. |
| `BASE_COMPARTIDA` | Asigna a `DJ_MENORES` su propia base. Conserva `INSCRIPCIONES` para adultos. |
| `CONSULTA_FALLIDA` | Comprueba la disponibilidad de D1 y contrasta las tablas y columnas con [sql/dj-menores.sql](sql/dj-menores.sql). |
| `SIN_VOUCHERS` | Comprueba la vinculación R2 `VOUCHERS` del proyecto. |

## Configuración en Cloudflare Pages

En **Workers & Pages → umsharunfest → Settings → Bindings**, verifica el entorno **Production**. La variable `DJ_MENORES` debe apuntar a la base D1 `umsha-dj-menores-2027`. Conserva las vinculaciones `INSCRIPCIONES` y `VOUCHERS`. Si cambias una vinculación, guarda y [vuelve a desplegar el proyecto](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases). Las direcciones de Preview usan la configuración de ese entorno.

El formulario comprueba la disponibilidad al seleccionar **Infantil y Juvenil Libre**. Si el servidor indica que está inactiva, oculta los datos de pago y ofrece **Volver a comprobar**. Al enviar, el servidor vuelve a elegir la base según el campo `categoria`. Las inscripciones infantiles usan la D1 de menores para el control de intentos, la inscripción y la declaración. Nunca se desvían a la base de adultos si falta la vinculación.

## Registro y consulta

- Se envía una declaración por participante de 10 a 16 años al 24 de enero de 2027. La tarifa es S/ 25. [Mujeres Libre y Varones Libre](DJ_ADULTOS.md) mantienen la preventa de S/ 35 y admiten participantes desde los 17 años.
- **Confirmar declaración** incorpora la autorización al formulario. **Enviar inscripción y declaración** remite los datos con el voucher. Cambiar los datos del menor o del responsable requiere otra aceptación. El borrador del formulario principal se guarda en el navegador. La declaración del adulto se mantiene en memoria hasta enviar o recargar la página.
- La nueva D1 guarda la inscripción y la declaración enlazadas por el código de inscripción, con la versión del PDF, la aceptación, la fecha local de la declaración y la hora de recepción del servidor. Los comprobantes van al bucket privado. Cada base tiene su propio correlativo y control de DNI duplicado.
- El sello azul indica la aceptación mediante casilla. La copia del formulario público lleva solo ese sello. El sistema no comprueba la identidad del responsable contra un padrón externo.

## Aprobar y guardar la DJ

1. En **Administración → Infantil y Juvenil Libre · DJ → Inscritos**, busca la fila del menor. En la columna **DJ** pulsa el ojo que dice **Revisar**. También puedes abrir la misma ventana desde **Ver detalle → Ver declaración jurada**.
2. Comprueba los datos del menor y del responsable en el documento. Puedes usar **Ampliar**. Debajo de la DJ, pulsa **Aprobar DJ y aplicar sello**. La aprobación es definitiva. Cuando el servidor la confirma, aparece el sello verde en el recuadro derecho. El estado del pago se gestiona por separado.
3. Pulsa **Guardar DJ (PDF)** para descargar la copia con ambos sellos. Si cierras la ventana, puedes volver a abrir la declaración con el botón verde **Aprobada** de la misma fila.

Tras el despliegue, la primera consulta del panel de menores crea automáticamente `umsha_dj_aprobaciones` en `DJ_MENORES`. Las DJ anteriores quedan pendientes. Cada aprobación guarda la hora del servidor y el identificador abreviado de la sesión administrativa. También queda registrada en **Historial**. El panel impide retirar el sello o aprobar dos veces la misma DJ. La papelera conserva la aprobación y permite consultar la DJ. El borrado definitivo de la inscripción elimina la declaración y su aprobación asociada.

El navegador genera el PDF con los datos y sellos integrados en una sola imagen sobre la plantilla original. El sello es visual y carece de firma digital. Conserva el PDF, la vista previa `DJ_2/declaracion.png` y las dos imágenes de `DJ_2/sellos/`. Si actualizas la plantilla, conserva la versión previa para las descargas anteriores, vuelve a renderizar la vista previa y actualiza la versión SHA-256 en `js/registration-rules.js`.
