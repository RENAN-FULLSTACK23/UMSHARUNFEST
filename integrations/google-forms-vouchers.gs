// Añadir este archivo al Apps Script asociado al formulario, no al de la hoja de respuestas.
function vincularVoucherAlEnviar(evento) {
  const respuesta = evento.response;
  const campos = respuesta.getItemResponses()
    .filter(item => item.getItem().getTitle() === 'Código de voucher');
  if (campos.length !== 1) throw new Error('Configura un único campo «Código de voucher».');
  const voucherId = String(campos[0].getResponse()).trim().toLowerCase();
  const registrationId = respuesta.getId();
  const token = PropertiesService.getScriptProperties().getProperty('VOUCHER_LINK_TOKEN');
  if (!token || !registrationId) throw new Error('Falta la configuración del vínculo de vouchers.');

  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ voucherId, registrationId }),
    muteHttpExceptions: true
  };
  for (let intento = 1; intento <= 3; intento++) {
    const resultado = UrlFetchApp.fetch('https://umsharunfest.pages.dev/api/voucher-link', options);
    const status = resultado.getResponseCode();
    if (status === 200 || status === 201) return;
    if (status < 500 || intento === 3) throw new Error('Vínculo pendiente. Estado HTTP ' + status + '.');
    Utilities.sleep(1000 * intento);
  }
}
