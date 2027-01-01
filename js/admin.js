(() => {
  const endpoint = '/api/admin/inscripciones';
  const el = id => document.getElementById(id);
  const filters = el('filters');
  const registry = el('registry');
  const junior = () => registry.value === 'menores';
  const editor = el('editor');
  const record = el('record');
  const confirmation = el('confirm');
  const voucherDialog = el('voucher-dialog');
  const djDialog = el('dj-dialog');
  const linkDialog = el('link-dialog');
  const preview = el('preview');
  const declarationPdf = () => import('./declaration-pdf.js?v=6');
  const signedFields = ['nombres', 'apellidos', 'documento', 'edad', 'celular', 'categoria'];
  const approveDJ = el('dj-approve');
  const saveDJ = el('dj-save');
  const notifyDJ = el('dj-notify');
  const main = document.querySelector('main');
  const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
  const date = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
  let view = 'activos';
  let page = 1;
  let listRequest;
  let searchTimer;
  let selected;
  let detailRequest;
  let voucherRequest;
  let djRequest;
  let viewedDJ;
  let working = false;

  async function api(params, method = 'GET', body, signal) {
    const options = { method, signal, cache: 'no-store' };
    if (body instanceof FormData) options.body = body;
    else if (body) {
      options.body = JSON.stringify(body);
      options.headers = { 'Content-Type': 'application/json' };
    }
    const response = await fetch(endpoint + '?' + new URLSearchParams({ ...params, registro: registry.value }), options);
    if (response.status === 401) {
      location.replace('/#acceso-administrativo');
      throw new Error('Sesión vencida.');
    }
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error || 'No se pudo completar la operación.');
    }
    return params.action && method === 'GET' ? response.blob() : response.json();
  }

  function showMessage(text, warning = false) {
    el('message').textContent = text;
    el('message').classList.toggle('warning', warning);
  }

  function parameters() {
    return { ...Object.fromEntries(new FormData(filters)), view, page };
  }

  function node(tag, value, className) {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function iconButton(label, className, onClick) {
    const button = node('button', '', 'icon-button ' + className);
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.onclick = onClick;
    return button;
  }

  function documentButton(row, label, type) {
    const declaration = type === 'dj';
    const action = row.djApproved ? 'Aprobada' : row.deleted_at ? 'Ver DJ' : 'Revisar';
    const eye = iconButton(declaration ? label + ' · ' + action : label, 'eye',
      () => declaration ? showDeclaration(row) : showVoucher(row));
    eye.append(el('eye-icon').content.cloneNode(true));
    if (declaration) {
      eye.classList.add('dj-review');
      eye.classList.toggle('approved', Boolean(row.djApproved));
      eye.append(node('span', action));
    }
    eye.setAttribute('aria-haspopup', 'dialog');
    eye.setAttribute('aria-controls', declaration ? 'dj-dialog' : 'voucher-dialog');
    return eye;
  }

  function paymentControl(row, participant) {
    const select = record.elements.estado.cloneNode(true);
    select.removeAttribute('name');
    select.removeAttribute('required');
    select.disabled = Boolean(row.deleted_at);
    select.value = row.estado;
    select.className = 'state ' + row.estado.toLowerCase();
    select.setAttribute('aria-label', 'Estado de pago de ' + participant);
    select.onchange = () => {
      const estado = select.value;
      if (working || estado === row.estado) {
        select.value = row.estado;
        return;
      }
      execute(async () => {
        try {
          await api({ id: row.id }, 'PUT', { revision: row.revision, estado });
          select.className = 'state ' + estado.toLowerCase();
          return 'Pago de ' + participant + ' actualizado a ' + estado.toLowerCase() + '.';
        } catch (error) {
          select.value = row.estado;
          throw error;
        }
      });
    };
    return select;
  }

  function render(result, automatic) {
    el('age-update').hidden = junior() || !['migrar', 'revisar'].includes(result.ageRule);
    el('enable-17').hidden = result.ageRule !== 'migrar';
    el('age-update-info').textContent = result.ageRule === 'migrar'
      ? 'La base de adultos todavía exige 18 años. Actualiza el mínimo para Mujeres Libre y Varones Libre.'
      : 'La base de adultos tiene una restricción de edad que requiere revisión manual.';
    for (const [key, value] of Object.entries(result.stats)) {
      el(key).textContent = key === 'recaudacion' ? money.format(value / 100) : value;
    }
    if (automatic && el('rows').contains(document.activeElement)) return;
    const history = view === 'historial';
    const titles = history ? ['Fecha', 'Acción', 'N.º original', 'Inscripción', 'Sesión'] :
      [view === 'papelera' ? 'N.º original' : 'N.º de orden', 'Participante', 'Edad', 'Categoría', 'Ciudad',
        'Pago', 'Voucher', 'DJ', 'Monto', 'Acciones'];
    const heading = document.createElement('tr');
    for (const title of titles) heading.append(node('th', title));
    el('columns').replaceChildren(heading);
    const fragment = document.createDocumentFragment();
    for (const row of result.rows) {
      const tr = document.createElement('tr');
      function cell(content) {
        const td = document.createElement('td');
        td.dataset.label = titles[tr.children.length];
        td.append(content ?? '—');
        tr.append(td);
      }
      const order = row.numero_orden ? '#' + row.numero_orden : '—';
      if (history) {
        cell(date.format(row.created_at * 1000));
        cell(row.action);
        cell(order);
        cell(row.registration_id);
        cell(row.actor);
      } else {
        cell(node('strong', order));
        const participant = row.nombres + ' ' + row.apellidos;
        const name = node('strong', participant);
        name.append(node('small', row.tipo_documento + ' ' + row.documento));
        cell(name);
        cell(row.edad);
        cell(row.categoria);
        cell(row.ciudad);
        cell(paymentControl(row, participant));
        cell(row.hasVoucher && !row.purging ? documentButton(row, 'Ver voucher de ' + participant, 'voucher') : '—');
        cell(row.hasDeclaration && !row.purging ? documentButton(row, 'Ver declaración jurada de ' + participant, 'dj')
          : row.purging ? '—' : junior() || row.deleted_at || row.tipo_documento !== 'DNI'
            ? node('span', 'Sin DJ', 'no-dj') : linkButton(row, participant));
        cell(money.format(row.monto_centimos / 100));
        const actions = node('div', '', 'row-actions');
        const button = node('button', row.purging ? 'Reintentar borrado' : 'Ver detalle');
        button.addEventListener('click', () => showRecord(row.id));
        actions.append(button);
        const remove = iconButton((row.deleted_at ? 'Eliminar definitivamente a ' : 'Mover a la papelera a ') + participant,
          'danger', () => removeRegistration(row));
        remove.textContent = '×';
        remove.setAttribute('aria-haspopup', 'dialog');
        actions.append(remove);
        cell(actions);
      }
      fragment.append(tr);
    }
    el('rows').replaceChildren(fragment);
    const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
    const count = result.total === 1 ? '1 registro' : result.total + ' registros';
    el('count').textContent = `${count} · Página ${page} de ${pages}`;
    el('prev').disabled = page <= 1;
    el('next').disabled = page >= pages;
  }

  async function refresh(notice = '', automatic = false) {
    listRequest?.abort();
    const request = new AbortController();
    listRequest = request;
    try {
      const result = await api(parameters(), 'GET', null, request.signal);
      if (request.signal.aborted) return;
      if (page > 1 && !result.rows.length) {
        page = Math.max(1, Math.ceil(result.total / result.pageSize));
        return refresh(notice);
      }
      render(result, automatic);
      showMessage(notice || (result.total ? '' : 'No se encontraron registros.'));
    } catch (error) {
      if (!request.signal.aborted) showMessage(error.message || 'No se pudo actualizar la lista. Intenta nuevamente.', true);
    } finally {
      if (listRequest === request) listRequest = null;
    }
  }

  function restart() {
    page = 1;
    clearTimeout(searchTimer);
    refresh();
  }
  function selectView(name) {
    view = name;
    for (const tab of document.querySelectorAll('[data-view]')) {
      tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
    }
    filters.hidden = view === 'historial';
    filters.elements.dj.hidden = filters.elements.dj.disabled = junior() || view !== 'activos';
    el('export').hidden = view !== 'activos';
    filters.reset();
    el('rows').replaceChildren();
    el('columns').replaceChildren();
    restart();
  }
  registry.onchange = () => {
    el('age-update').hidden = true;
    filters.elements.categoria.hidden = junior();
    el('new').hidden = junior();
    el('mujeres').parentElement.hidden = junior();
    el('varones').parentElement.hidden = junior();
    for (const stat of document.querySelectorAll('.stats dd')) stat.textContent = '—';
    el('count').textContent = '';
    selectView('activos');
  };
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.addEventListener('click', () => selectView(tab.dataset.view));
  }
  filters.addEventListener('submit', event => { event.preventDefault(); restart(); });
  filters.addEventListener('input', event => {
    if (event.target.type !== 'search') return restart();
    clearTimeout(searchTimer);
    listRequest?.abort();
    searchTimer = setTimeout(restart, 300);
  });
  el('prev').onclick = () => { page--; refresh(); };
  el('next').onclick = () => { page++; refresh(); };
  el('refresh').onclick = () => refresh();
  el('export').onclick = async () => {
    el('export').disabled = true;
    try {
      const file = await api({ ...parameters(), action: 'csv' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = junior() ? 'umsha-menores.csv' : 'umsha-inscritos.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      el('export').disabled = false;
    }
  };

  function fieldGroup(selector, visible) {
    for (const label of record.querySelectorAll(selector)) {
      label.hidden = !visible;
      label.querySelector('input, select').disabled = !visible;
    }
  }

  async function showRecord(id) {
    if (editor.open) return;
    selected = null;
    record.reset();
    record.hidden = true;
    el('title').textContent = id ? 'Detalle de inscripción' : 'Nuevo inscrito';
    el('error').textContent = '';
    el('details').textContent = 'Cargando…';
    editor.showModal();
    const request = new AbortController();
    detailRequest = request;
    try {
      const row = id ? await api({ id }, 'GET', null, request.signal) : null;
      if (!editor.open || request.signal.aborted) return;
      selected = row;
      const trash = Boolean(row?.deleted_at);
      fieldGroup('[data-new]', !row);
      fieldGroup('[data-saved]', Boolean(row));
      for (const field of record.querySelectorAll('#fields label:not([data-new], [data-saved]) :is(input, select)')) {
        field.disabled = junior() || Boolean(row?.dj && signedFields.includes(field.name));
      }
      el('declaration').hidden = !row?.dj || Boolean(row.purging);
      el('fields').disabled = trash;
      el('save').hidden = trash;
      el('save').textContent = row ? 'Guardar cambios' : 'Registrar participante';
      el('voucher').hidden = !row?.hasVoucher || Boolean(row.purging);
      el('remove').hidden = !row;
      el('remove').textContent = row?.purging ? 'Reintentar borrado' : trash ? 'Eliminar definitivamente' : 'Mover a papelera';
      el('restore').hidden = !trash || Boolean(row.purging);
      if (row) {
        el('title').textContent = (trash ? 'Inscripción original #' : 'Inscripción #') + row.numero_orden;
        for (const field of record.querySelectorAll('input, select')) {
          if (Object.hasOwn(row, field.name) && field.type !== 'checkbox') field.value = row[field.name] ?? '';
        }
        const details = [row.id, date.format(new Date(row.fecha_registro)), row.distancia + ' km',
          row.metodo_pago, money.format(row.monto_centimos / 100), row.consentimiento ? 'Con consentimiento' : 'Sin consentimiento'];
        if (row.numero_original !== row.numero_orden) details.unshift('N.º original ' + row.numero_original);
        if (row.dj) details.push('Los datos de la DJ aceptada están protegidos.');
        if (trash) details.push('En papelera desde ' + date.format(row.deleted_at * 1000));
        if (row.purging) details.push('Borrado incompleto. Reintenta para finalizar.');
        el('details').textContent = details.join(' · ');
      } else {
        el('details').textContent = '6 km · Preventa S/ 35 · Yape · Después del alta, usa «Enviar DJ» en la fila del participante.';
      }
      record.hidden = false;
    } catch (error) {
      if (request.signal.aborted) return;
      el('details').textContent = '';
      el('error').textContent = error.message;
    }
  }

  el('new').onclick = () => showRecord();
  el('declaration').onclick = () => showDeclaration(selected);
  el('close').onclick = () => editor.close();
  editor.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  editor.addEventListener('close', () => {
    detailRequest?.abort();
    selected = null;
    record.reset();
  });

  function participantSummary(row) {
    return row.nombres + ' ' + row.apellidos + ' · DNI ' + row.documento + ' · ' + money.format(row.monto_centimos / 100);
  }

  el('voucher').onclick = () => showVoucher(selected);
  el('voucher-close').onclick = () => voucherDialog.close();
  voucherDialog.addEventListener('close', () => {
    voucherRequest?.abort();
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.removeAttribute('src');
    preview.hidden = true;
    el('voucher-person').textContent = '';
  });
  async function showVoucher(row) {
    if (voucherDialog.open || !row) return;
    const request = new AbortController();
    voucherRequest = request;
    el('voucher-person').textContent = participantSummary(row);
    el('voucher-status').textContent = 'Cargando el voucher…';
    voucherDialog.showModal();
    try {
      const blob = await api({ id: row.id, action: 'voucher' }, 'GET', null, request.signal);
      if (request.signal.aborted) return;
      preview.src = URL.createObjectURL(blob);
      await preview.decode();
      if (request.signal.aborted) return;
      preview.hidden = false;
      el('voucher-status').textContent = '';
    } catch {
      if (!request.signal.aborted) el('voucher-status').textContent = 'No se pudo mostrar el voucher. Vuelve a intentarlo.';
    }
  }

  el('dj-close').onclick = () => djDialog.close();
  djDialog.addEventListener('cancel', event => {
    if (el('dj-close').disabled) event.preventDefault();
  });

  function showApprovalState(row) {
    const approved = Boolean(row.dj.aprobada_en);
    const readOnly = Boolean(row.deleted_at || row.purging);
    const phone = whatsappNumber(row.celular);
    approveDJ.hidden = approved || readOnly;
    el('dj-guidance').hidden = readOnly;
    if (approved && !readOnly) {
      el('dj-guidance').textContent = phone ? 'Revisa el mensaje y pulsa Enviar en WhatsApp.'
        : 'Verifica el celular de la inscripción y su código de país para poder notificar.';
    }
    notifyDJ.hidden = readOnly;
    notifyDJ.disabled = !approved || readOnly || !phone;
    approveDJ.disabled = false;
    saveDJ.hidden = !approved;
    saveDJ.disabled = false;
    el('dj-state').classList.toggle('approved', approved);
    el('dj-state').textContent = approved ? 'Aprobada · ' + date.format(row.dj.aprobada_en * 1000)
      : readOnly ? 'En la papelera · Solo lectura' : 'Pendiente de aprobación';
  }

  approveDJ.onclick = async () => {
    const row = viewedDJ;
    if (!djDialog.open || !row || row.dj.aprobada_en || approveDJ.hidden || approveDJ.disabled) return;
    approveDJ.disabled = true;
    el('dj-close').disabled = true;
    el('dj-error').textContent = '';
    el('dj-state').textContent = 'Registrando aprobación…';
    let stamp;
    try {
      const { prepareApprovalStamp } = await declarationPdf();
      stamp = await prepareApprovalStamp(row.categoria);
      const result = await api({ id: row.id }, 'PATCH', {
        action: 'aprobar_dj', revision: row.revision, confirm: true
      });
      // Mantener la revisión del editor solo si también mostraba esta versión.
      if (selected?.id === row.id && selected.revision === row.revision) selected.revision = result.revision;
      row.revision = result.revision;
      row.dj.aprobada_en = result.aprobada_en;
      showApprovalState(row);
      saveDJ.disabled = true;
      const page = el('dj-page');
      page.scrollTo(page.scrollWidth, page.scrollHeight);
      await stamp(page.querySelector('canvas'));
      saveDJ.disabled = false;
      saveDJ.focus({ preventScroll: true });
      refresh();
    } catch (error) {
      if (!stamp) {
        showApprovalState(row);
        el('dj-error').textContent = 'No se pudo cargar el sello. Vuelve a intentarlo.';
      } else {
        el('dj-state').textContent = '';
        el('dj-error').textContent = error instanceof TypeError
          ? 'No se pudo verificar la aprobación. Cierra y vuelve a abrir la DJ para consultar su estado.'
          : error.message;
        refresh();
      }
    } finally {
      el('dj-close').disabled = false;
    }
  };

  notifyDJ.onclick = () => {
    const row = viewedDJ;
    if (!djDialog.open || !row?.dj.aprobada_en || notifyDJ.disabled) return;
    const message = '¡Hola! La organización de Umsha Run Fest 2027 revisó y aprobó la declaración jurada de ' +
      row.nombres + ' ' + row.apellidos + '.';
    openWhatsApp(whatsappNumber(row.celular), message);
  };

  saveDJ.onclick = async () => {
    const row = viewedDJ;
    if (!row?.dj.aprobada_en || saveDJ.disabled) return;
    saveDJ.disabled = true;
    el('dj-error').textContent = '';
    try {
      const { downloadDeclaration } = await declarationPdf();
      await downloadDeclaration(row, row.dj);
    } catch {
      if (viewedDJ === row) el('dj-error').textContent = 'No se pudo guardar el PDF. La DJ sigue aprobada. Vuelve a intentarlo.';
    } finally {
      if (viewedDJ === row) saveDJ.disabled = false;
    }
  };

  function setZoom(expanded) {
    el('dj-page').classList.toggle('expanded', expanded);
    el('dj-zoom').textContent = expanded ? 'Ajustar' : 'Ampliar';
    el('dj-zoom').setAttribute('aria-pressed', String(expanded));
  }
  el('dj-zoom').onclick = () => setZoom(!el('dj-page').classList.contains('expanded'));
  djDialog.addEventListener('close', () => {
    djRequest?.abort();
    viewedDJ = null;
    el('dj-person').textContent = '';
    el('dj-status').textContent = '';
    el('dj-state').textContent = '';
    el('dj-error').textContent = '';
    el('dj-zoom').hidden = true;
    approveDJ.hidden = saveDJ.hidden = true;
    notifyDJ.disabled = true;
    el('dj-view').hidden = true;
    el('dj-page').replaceChildren();
    setZoom(false);
  });
  async function showDeclaration(row) {
    if (djDialog.open || !row) return;
    const request = new AbortController();
    djRequest = request;
    el('dj-category').textContent = junior() ? 'Infantil y Juvenil Libre' : row.categoria;
    el('dj-guidance').textContent = junior() ? 'Revisa los datos del menor y del responsable. El sello es permanente.'
      : 'Revisa los datos del participante y su contacto de emergencia. El sello es permanente.';
    el('dj-person').textContent = participantSummary(row);
    el('dj-status').textContent = 'Cargando la declaración jurada…';
    djDialog.showModal();
    try {
      const [details, { previewDeclaration }] = await Promise.all([
        api({ id: row.id }, 'GET', null, request.signal),
        declarationPdf()
      ]);
      if (request.signal.aborted) return;
      const canvas = await previewDeclaration(details, details.dj);
      if (request.signal.aborted || !djDialog.open) return;
      viewedDJ = details;
      const sheet = node('div', '', 'dj-sheet');
      sheet.append(canvas);
      el('dj-page').replaceChildren(sheet);
      showApprovalState(details);
      el('dj-status').textContent = '';
      el('dj-zoom').hidden = false;
      el('dj-view').hidden = false;
      el('dj-page').scrollTo(0, 0);
    } catch (error) {
      if (!request.signal.aborted) el('dj-status').textContent = 'No se pudo mostrar la declaración jurada. Vuelve a intentarlo.';
    }
  }

  function ask(question, explanation) {
    el('question').textContent = question;
    el('explanation').textContent = explanation;
    confirmation.returnValue = '';
    confirmation.showModal();
    return new Promise(resolve => {
      confirmation.addEventListener('close', () => resolve(confirmation.returnValue === 'yes'), { once: true });
    });
  }

  function linkButton(row, person) {
    const expired = row.linkExpires && !row.linkActive;
    const label = row.linkActive ? 'Enlace vigente' : expired ? 'Enlace vencido' : 'Enviar DJ';
    const button = node('button', label, 'dj-link' + (row.linkActive ? ' live' : expired ? ' expired' : ''));
    button.type = 'button';
    button.setAttribute('aria-label', label + ' · ' + person);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'link-dialog');
    button.onclick = () => showLink(row);
    return button;
  }

  function whatsappNumber(value) {
    const raw = (value || '').replace(/[ ()-]/g, '');
    if (/^9\d{8}$/.test(raw)) return '51' + raw;
    if (/^519\d{8}$/.test(raw) || /^\+[1-9]\d{6,14}$/.test(raw)) return raw.replace(/^\+/, '');
    return '';
  }

  function openWhatsApp(phone, message) {
    if (phone) window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
  }

  function showLink(row) {
    if (linkDialog.open || junior() || working) return;
    const close = el('link-close');
    const generate = el('link-generate');
    const url = el('link-url');
    const status = el('link-status');
    const ready = el('link-ready');
    const send = el('link-send');
    const phone = whatsappNumber(row.celular);
    el('link-person').textContent = row.nombres + ' ' + row.apellidos + ' · ' + row.categoria + ' · ' + row.celular;
    el('link-help').textContent = phone ? 'Comprueba el destinatario y pulsa Enviar en WhatsApp. El participante deberá ingresar su DNI.'
      : 'Verifica el número con su código de país. Puedes copiar el enlace y compartirlo en privado.';
    send.disabled = !phone;
    ready.hidden = true;
    status.textContent = row.linkActive ? '' : (row.linkFailures >= 5 ? 'Se bloqueó por cinco DNI incorrectos. '
      : row.linkExpires ? 'El enlace anterior venció. ' : '') + 'El enlace personal durará 72 horas y permitirá un solo envío.';
    generate.textContent = row.linkExpires ? 'Generar nuevo enlace' : 'Generar enlace';
    linkDialog.showModal();

    async function loadLink(renew) {
      if (generate.disabled) return;
      if (renew && !ready.hidden && !await ask('¿Generar un nuevo enlace?',
        'El anterior dejará de funcionar de inmediato, incluso si el participante está completando su DJ.')) return;
      close.disabled = generate.disabled = true;
      ready.hidden = true;
      url.value = '';
      status.textContent = 'Preparando enlace…';
      try {
        const result = await api({ id: row.id }, 'PATCH', { action: 'enlace_dj', revision: row.revision, renew });
        if (result.renewRequired) {
          status.textContent = 'Se necesita un enlace nuevo. Al generarlo, el anterior dejará de funcionar.';
          return;
        }
        row.revision = result.revision;
        row.linkExpires = result.expira_en;
        const expires = date.format(result.expira_en * 1000);
        url.value = location.origin + '/declaracion#token=' + result.token;
        el('link-expiry').textContent = 'Vence el ' + expires + ' (hora de Lima).';
        generate.textContent = 'Generar nuevo enlace';
        ready.hidden = false;
        status.textContent = '';
        send.onclick = () => {
          if (Date.now() >= result.expira_en * 1000) {
            status.textContent = 'El enlace venció. Genera uno nuevo.';
            return;
          }
          const message = [
            '🏃 *UMSHA RUN FEST 2027*', '¡Hola, ' + row.nombres + '! 👋',
            'Tu inscripción en *' + row.categoria + '* ya está registrada. Completa y acepta tu declaración jurada aquí',
            url.value, 'Ingresa tu DNI para continuar. Este enlace es personal y vence el ' + expires + ' (hora de Lima).',
            'No necesitas volver a inscribirte ni realizar otro pago.', '¡Nos vemos en la carrera! 🌴'
          ].join('\n\n');
          openWhatsApp(phone, message);
        };
      } catch (error) {
        status.textContent = error.message + ' Cierra y actualiza la lista para volver a intentarlo.';
      } finally {
        close.disabled = generate.disabled = false;
      }
    }
    el('link-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url.value);
        status.textContent = 'Enlace copiado.';
      } catch {
        url.select();
        status.textContent = 'Copia el enlace seleccionado.';
      }
    };
    generate.onclick = () => loadLink(Boolean(row.linkExpires));
    if (row.linkActive) loadLink(false);
  }
  el('link-close').onclick = () => linkDialog.close();
  linkDialog.oncancel = event => { if (el('link-close').disabled) event.preventDefault(); };
  linkDialog.onclose = () => {
    el('link-url').value = el('link-person').textContent = '';
    el('link-send').onclick = el('link-generate').onclick = el('link-copy').onclick = null;
    refresh();
  };
  el('decision').onsubmit = event => { event.preventDefault(); confirmation.close('yes'); };
  el('cancel').onclick = () => confirmation.close();

  async function execute(operation) {
    if (working) return;
    working = true;
    const inEditor = editor.open;
    main.inert = true;
    clearTimeout(searchTimer);
    listRequest?.abort();
    el('error').textContent = '';
    const buttons = editor.querySelectorAll('button');
    for (const button of buttons) button.disabled = true;
    try {
      const notice = await operation();
      if (notice) {
        if (inEditor) editor.close();
        await refresh(notice);
      }
    } catch (error) {
      await refresh();
      if (inEditor) el('error').textContent = error.message + ' Si el registro cambió, cierra y vuelve a abrir el detalle.';
      else showMessage(error.message, true);
    } finally {
      for (const button of buttons) button.disabled = false;
      main.inert = false;
      working = false;
    }
  }

  el('enable-17').onclick = () => execute(async () => {
    if (junior() || !await ask('¿Habilitar inscripciones desde los 17 años?',
      'Se actualizará la restricción de edad de la base de adultos. Las edades actuales y los registros se conservarán.')) return;
    await api({ action: 'habilitar_17' }, 'PATCH', { confirm: true });
    return 'Mujeres Libre y Varones Libre admiten participantes desde los 17 años.';
  });

  record.onsubmit = event => {
    event.preventDefault();
    if (selected?.deleted_at) return;
    const data = new FormData(record);
    if (!junior() && selected?.dj) {
      for (const key of signedFields) data.set(key, selected[key]);
    }
    execute(async () => {
      if (!selected) {
        for (const [key, value] of Object.entries({ tipo_documento: 'DNI', distancia: '6', monto_centimos: '3500', metodo_pago: 'YAPE' })) {
          data.set(key, value);
        }
        const receipt = await api({}, 'POST', data);
        return 'Inscripción registrada con pago pendiente. N.º original ' + receipt.numero_orden + '.';
      }
      await api({ id: selected.id }, 'PUT', { ...Object.fromEntries(data), revision: selected.revision });
      return 'Cambios guardados.';
    });
  };
  el('restore').onclick = () => execute(async () => {
    await api({ id: selected.id }, 'PATCH', { revision: selected.revision, action: 'restaurar' });
    return 'Inscripción restaurada.';
  });
  el('remove').onclick = () => removeRegistration(selected);
  function removeRegistration(row) {
    const { id, revision, nombres, apellidos, documento, deleted_at } = row;
    const person = nombres + ' ' + apellidos + ' · DNI ' + documento;
    execute(async () => {
      if (!deleted_at) {
        if (!await ask('¿Mover esta inscripción a la papelera?', person + '. Podrás restaurarla desde la papelera.')) return;
        await api({ id }, 'PATCH', { revision, action: 'papelera', confirm: true });
        return 'Inscripción en la papelera.';
      }
      const files = row.dj || row.hasDeclaration ? 'la inscripción, el voucher y la declaración jurada' : 'la inscripción y el voucher';
      if (!await ask('¿Eliminar definitivamente la inscripción?',
        person + '. Se eliminarán ' + files + '. Esta acción es irreversible.')) return;
      const { token } = await api({ id }, 'PATCH', { revision, action: 'preparar' });
      await api({ id }, 'DELETE', { revision, token, confirm: true });
      return 'Inscripción eliminada definitivamente.';
    });
  }

  function sync() {
    if (!document.hidden && !listRequest && !working && !voucherDialog.open && !djDialog.open && !linkDialog.open && !editor.open) refresh('', true);
  }
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  setInterval(sync, 30000);
  registry.onchange();
})();
