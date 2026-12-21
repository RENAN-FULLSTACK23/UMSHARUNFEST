# Vouchers de pago de UMSHA RUN FEST

La página de inscripción enlaza a la carga privada. La carga devuelve un código aleatorio. El participante copia ese código en Google Forms. Al enviar el formulario, Apps Script vincula el voucher con el ID de la respuesta. El pago sigue pendiente de verificación por los organizadores.

## Activación

1. Ejecuta [el SQL de vouchers](sql/vouchers.sql) en la consola D1 de `umsha-visitas`. Solo agrega tablas e índices de vouchers. El proyecto conserva el binding `VISITAS` para D1 y utiliza `VOUCHERS` para el bucket privado `umsha-vouchers`.
2. Crea un widget administrado de [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/) autorizado para `umsharunfest.pages.dev`. En el entorno Production del proyecto Pages, agrega `VOUCHER_TURNSTILE_SITE_KEY` como variable pública y `VOUCHER_TURNSTILE_SECRET` como secreto. La función verifica el token, el dominio y la acción `voucher_upload`.
3. Genera dos tokens aleatorios distintos de 32 bytes, codificados como 64 caracteres hexadecimales en minúsculas. Guarda sus valores como secretos de Pages `VOUCHER_ADMIN_TOKEN` y `VOUCHER_LINK_TOKEN`. Conserva el primero en el gestor de contraseñas de los administradores y el segundo en las propiedades privadas de Apps Script. Con OpenSSL puedes ejecutar `openssl rand -hex 32` dos veces.
4. En Google Forms, agrega una pregunta obligatoria de respuesta corta titulada exactamente **Código de voucher**. En la validación de respuesta usa la expresión regular `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`. Si el formulario ya pide una copia del comprobante, retira ese requisito al activar el flujo nuevo para evitar dos cargas.
5. Copia [el script de integración](integrations/google-forms-vouchers.gs) al proyecto Apps Script **del formulario**. Guarda `VOUCHER_LINK_TOKEN` como propiedad del script y crea el [activador instalable](https://developers.google.com/apps-script/guides/triggers/installable) **Desde el formulario → Al enviar formulario** para `vincularVoucherAlEnviar`.
6. Publica la versión en Cloudflare Pages y completa una inscripción de prueba. Comprueba el código y el ID de la respuesta en la consulta administrativa. Mantén desactivados `r2.dev` y los dominios públicos del bucket.

Google Forms verifica el formato antes del envío. La existencia del voucher y el vínculo se comprueban después del envío. Un código inexistente o ya utilizado queda sin vincular. Revisa las ejecuciones fallidas de Apps Script para resolver esos casos antes de confirmar el pago.

## Consultar y descargar

Las consultas se autentican con la cabecera `Authorization: Bearer <token de administrador>`. Pasa el valor desde tu gestor de secretos o desde una variable de sesión local. La credencial de Apps Script solo puede vincular. Las respuestas privadas no se guardan en caché.

| Solicitud | Resultado |
| --- | --- |
| `GET /api/voucher-admin?id=UUID` | Datos del voucher y su vínculo, si existe |
| `GET /api/voucher-admin?registration=ID` | Consulta por ID de respuesta de Google Forms |
| `GET /api/voucher-admin?id=UUID&download=1` | Descarga como archivo adjunto |

Ejemplo desde PowerShell con `VOUCHER_ADMIN_TOKEN` ya definido como variable de sesión y `$id` con el código del voucher.

```powershell
$adminHeaders = @{ Authorization = "Bearer $env:VOUCHER_ADMIN_TOKEN" }
Invoke-RestMethod -Headers $adminHeaders -Uri "https://umsharunfest.pages.dev/api/voucher-admin?id=$id"
Invoke-WebRequest -Headers $adminHeaders -Uri "https://umsharunfest.pages.dev/api/voucher-admin?id=$id&download=1" -OutFile "voucher-$id"
```

## Controles y alcance

- Se valida el archivo recibido, independientemente del nombre y del MIME que indique el navegador. PNG incluye comprobación de CRC y datos comprimidos. JPG y WebP se validan por estructura y cabeceras de imagen. Los tres formatos tienen límites de tamaño y resolución.
- Se admiten hasta 5 MiB, 8192 px por lado y 16 megapíxeles. Se rechazan los PNG y WebP animados.
- Turnstile precede a la cuota de 5 intentos en 10 minutos por IP y 3000 diarios en UTC para el sitio. La base registra la IP con un identificador derivado mediante HMAC. Las cuotas vencidas se pueden limpiar con `DELETE FROM umsha_voucher_limits WHERE expires_at <= unixepoch();`.
- Un código solo se vincula a una inscripción y cada inscripción solo puede tener un código. Un reintento con el mismo par es válido. El voucher se guarda en R2 aunque el participante abandone antes de enviar el formulario. El organizador debe definir el plazo de conservación antes de borrar esos archivos.
