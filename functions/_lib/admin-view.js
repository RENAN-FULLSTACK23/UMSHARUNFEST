const categories = '<option value="MUJERES LIBRE">Mujeres Libre</option><option value="VARONES LIBRE">Varones Libre</option>';
const states = '<option value="PENDIENTE">Pendiente</option><option value="CONFIRMADO">Confirmado</option><option value="OBSERVADO">Observado</option>';

export const adminView = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Inscripciones | UMSHA RUN FEST 2027</title>
  <link rel="icon" type="image/x-icon" href="/ImagenesApoyo/others/umsha-mono.ico?v=1c33963a">
  <link rel="stylesheet" href="/css/styles.css?v=11">
  <link rel="stylesheet" href="/css/admin.css?v=10">
  <script src="/js/admin.js?v=12" defer></script>
</head>
<body>
<header class="top"><div class="wrap row">
  <a class="brand" href="/" aria-label="Volver a la portada"><span>UMSHA</span><strong>RUN<span>FEST</span></strong><small>RIOJA · PERÚ</small></a>
  <form action="/admin" method="post"><button>Cerrar sesión</button></form>
</div></header>
<main class="wrap">
  <div class="row heading">
    <h1>Inscripciones <em>2027</em></h1>
    <select id="registry" aria-label="Registro de inscripciones">
      <option value="adultos">Adultos</option>
      <option value="menores">Infantil y Juvenil Libre · DJ</option>
    </select>
    <button id="new" class="accent">+ Nuevo inscrito</button>
  </div>
  <section id="age-update" class="row" hidden aria-label="Edad mínima de las categorías libres">
    <span id="age-update-info"></span>
    <button type="button" class="accent" id="enable-17">Habilitar desde los 17 años</button>
  </section>
  <dl class="stats" aria-label="Resumen de inscripciones activas">
    <div><dt>Activos</dt><dd id="total">—</dd></div>
    <div><dt>Mujeres</dt><dd id="mujeres">—</dd></div>
    <div><dt>Varones</dt><dd id="varones">—</dd></div>
    <div><dt>Pendientes</dt><dd id="pendientes">—</dd></div>
    <div><dt>Confirmados</dt><dd id="confirmados">—</dd></div>
    <div><dt>Observados</dt><dd id="observados">—</dd></div>
    <div><dt>Recaudación confirmada</dt><dd id="recaudacion">—</dd></div>
  </dl>
  <div class="row toolbar">
    <nav aria-label="Registros">
      <button data-view="activos" aria-pressed="true">Inscritos</button>
      <button data-view="papelera" aria-pressed="false">Papelera</button>
      <button data-view="historial" aria-pressed="false">Historial</button>
    </nav>
    <button id="refresh">Actualizar</button>
  </div>
  <form id="filters" role="search">
    <input name="q" type="search" aria-label="Buscar por orden (ej. #12), nombre, DNI, ciudad o equipo" placeholder="Orden (#12), nombre, DNI, ciudad o equipo" maxlength="100">
    <select name="categoria" aria-label="Categoría"><option value="">Todas las categorías</option>${categories}</select>
    <select name="estado" aria-label="Estado de pago"><option value="">Todos los pagos</option>${states}</select>
    <select name="dj" aria-label="Estado de la declaración jurada">
      <option value="">Todas las declaraciones</option>
      <option value="sin">Sin DJ</option>
      <option value="vigente">Enlace vigente</option>
      <option value="vencido">Enlace vencido</option>
      <option value="pendientes">Pendientes de revisión</option>
      <option value="aprobadas">Aprobadas</option>
    </select>
    <button id="export" type="button">Exportar CSV para Excel</button>
  </form>
  <p role="status" id="message"></p>
  <table aria-label="Resultados"><thead id="columns"></thead><tbody id="rows"></tbody></table>
  <div class="row pagination">
    <span id="count"></span>
    <div><button id="prev" disabled>Anterior</button> <button id="next" disabled>Siguiente</button></div>
  </div>
</main>
<dialog id="editor" aria-labelledby="title">
  <div class="row"><h2 id="title">Inscripción</h2><button id="close" type="button" aria-label="Cerrar">×</button></div>
  <p id="details"></p>
  <form id="record">
    <fieldset id="fields">
      <label>Nombres<input name="nombres" required maxlength="60"></label>
      <label>Apellidos<input name="apellidos" required maxlength="60"></label>
      <label>DNI<input name="documento" required pattern="[0-9]{8}" maxlength="8" inputmode="numeric"></label>
      <label>Edad al día de la carrera<input name="edad" type="number" min="17" max="120" required></label>
      <label>Celular<input name="celular" type="tel" maxlength="24" required></label>
      <label>Ciudad<input name="ciudad" maxlength="100" required></label>
      <label>Categoría<select name="categoria" required><option value="">Elegir categoría</option>${categories}<option hidden value="INFANTIL Y JUVENIL LIBRE">Infantil y Juvenil Libre</option></select></label>
      <label>Equipo (opcional)<input name="team" maxlength="100"></label>
      <label data-saved>Estado del pago<select name="estado" required>${states}</select></label>
      <label class="wide" data-new>Voucher · JPG, JPEG, PNG o WebP hasta 5 MB<input type="file" name="voucher" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" required></label>
      <label class="wide check" data-new><input type="checkbox" name="consentimiento" value="1" required> El participante aceptó las condiciones y autorizó el uso de sus datos.</label>
    </fieldset>
    <button type="button" id="voucher" hidden>Ver voucher privado</button>
    <button type="button" id="declaration" aria-haspopup="dialog" aria-controls="dj-dialog" hidden>Ver declaración jurada</button>
    <div class="row actions">
      <button type="button" class="danger" id="remove" hidden>Mover a papelera</button>
      <button type="button" id="restore" hidden>Restaurar</button>
      <button class="accent" id="save">Guardar cambios</button>
    </div>
  </form>
  <p id="error" role="alert"></p>
</dialog>
<template id="eye-icon">
  <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
</template>
<dialog id="voucher-dialog" aria-labelledby="voucher-title" aria-describedby="voucher-person">
  <div class="row">
    <h2 id="voucher-title">Voucher de pago</h2>
    <button id="voucher-close" class="icon-button" aria-label="Cerrar documento" autofocus>×</button>
  </div>
  <p id="voucher-person"></p>
  <p id="voucher-status" role="status"></p>
  <img id="preview" alt="Comprobante de pago" hidden>
</dialog>
<dialog id="dj-dialog" aria-labelledby="dj-title" aria-describedby="dj-person">
  <div class="row dj-heading">
    <div>
      <span id="dj-category" class="dj-category"></span>
      <h2 id="dj-title">Declaración jurada</h2>
    </div>
    <div class="row">
      <button type="button" id="dj-zoom" aria-pressed="false" aria-controls="dj-page" hidden>Ampliar</button>
      <button type="button" id="dj-close" class="icon-button" aria-label="Cerrar declaración" autofocus>×</button>
    </div>
  </div>
  <p id="dj-person"></p>
  <p id="dj-status" role="status"></p>
  <section id="dj-view" aria-label="Revisión de la declaración" hidden>
    <div id="dj-page" tabindex="0" role="region" aria-label="Declaración jurada del participante"></div>
    <div class="row dj-actions">
      <div>
        <span id="dj-state" role="status"></span>
        <p id="dj-guidance"></p>
        <p id="dj-error" role="alert"></p>
      </div>
      <button type="button" id="dj-approve" class="accent" aria-describedby="dj-guidance" hidden>Aprobar DJ</button>
      <button type="button" id="dj-save" class="accent" hidden>Guardar DJ (PDF)</button>
      <button type="button" id="dj-notify" aria-describedby="dj-guidance" disabled>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M20.5 3.5A11.8 11.8 0 0 0 2 17.8L.5 23.5l5.9-1.5A11.8 11.8 0 0 0 20.5 3.5ZM12 21a9.6 9.6 0 0 1-4.9-1.3l-.4-.2-3.5.9.9-3.4-.2-.4A9.6 9.6 0 1 1 12 21Zm5.3-7.2c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.2l-1 1.2c-.2.2-.3.2-.6.1-.3-.2-1.2-.5-2.2-1.4-.8-.7-1.4-1.6-1.6-1.9-.1-.3 0-.5.2-.6l.4-.5.3-.5c.1-.2 0-.4 0-.5L9.2 7c-.2-.5-.4-.4-.6-.4H8c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.2.2 2 3.1 4.9 4.3 1.8.8 2.5.9 3.4.8 1-.1 1.8-.8 2-1.5.3-.7.3-1.2.2-1.3-.1-.2-.3-.3-.6-.4Z"/></svg>
        Notificar al WhatsApp
      </button>
    </div>
  </section>
</dialog>
<dialog id="link-dialog" aria-labelledby="link-title" aria-describedby="link-person">
  <div class="row">
    <h2 id="link-title">Enviar declaración jurada</h2>
    <button type="button" id="link-close" class="icon-button" aria-label="Cerrar" autofocus>×</button>
  </div>
  <p id="link-person"></p>
  <div id="link-ready" hidden>
    <label>Enlace personal<input id="link-url" readonly autocomplete="off"></label>
    <p id="link-expiry"></p>
    <div class="row">
      <button id="link-copy" type="button">Copiar enlace</button>
      <button id="link-send" type="button" class="accent">Enviar por WhatsApp ↗</button>
    </div>
    <p id="link-help"></p>
  </div>
  <p id="link-status" role="status"></p>
  <button id="link-generate" type="button">Generar enlace</button>
</dialog>
<dialog id="confirm" aria-labelledby="question" aria-describedby="explanation">
  <form id="decision">
    <h2 id="question"></h2>
    <p id="explanation"></p>
    <div class="row actions"><button type="button" id="cancel" autofocus>Cancelar</button><button class="danger" id="accept">Aceptar</button></div>
  </form>
</dialog>
</body>
</html>`;
