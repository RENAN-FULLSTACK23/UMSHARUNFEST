(() => {
  const endpoint = '/api/admin/inscripciones';
  const el = id => document.getElementById(id);
  const filters = el('filters');
  const registry = el('registry');
  const junior = () => registry.value === 'menores';
  const editor = el('editor');
  const record = el('record');
  const confirmation = el('confirm');
  const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
  const date = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
  let view = 'activos';
  let page = 1;
  let listRequest;
  let searchTimer;
  let selected;
  let detailRequest;
  let preview;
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
    return params.action ? response.blob() : response.json();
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

  function render(result, automatic) {
    for (const [key, value] of Object.entries(result.stats)) {
      el(key).textContent = key === 'recaudacion' ? money.format(value / 100) : value;
    }
    if (automatic && el('rows').contains(document.activeElement)) return;
    const history = view === 'historial';
    const titles = history ? ['Fecha', 'Acción', 'N.º de orden', 'Inscripción', 'Sesión'] :
      ['N.º de orden', 'Participante', 'Categoría', 'Ciudad', 'Pago', 'Monto', ''];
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
        const name = node('strong', row.nombres + ' ' + row.apellidos);
        name.append(node('small', row.tipo_documento + ' ' + row.documento));
        cell(name);
        cell(row.categoria);
        cell(row.ciudad);
        cell(node('span', row.estado, 'state ' + row.estado.toLowerCase()));
        cell(money.format(row.monto_centimos / 100));
        const button = node('button', row.purging ? 'Reintentar borrado' : 'Ver detalle');
        button.addEventListener('click', () => showRecord(row.id));
        cell(button);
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
      if (!request.signal.aborted) showMessage('No se pudo actualizar la lista. Intenta nuevamente.', true);
    } finally {
      if (listRequest === request) listRequest = null;
    }
  }

  function restart() {
    page = 1;
    clearTimeout(searchTimer);
    refresh();
  }
  registry.onchange = () => {
    filters.reset();
    filters.elements.categoria.hidden = junior();
    el('new').hidden = junior();
    el('mujeres').parentElement.hidden = junior();
    el('varones').parentElement.hidden = junior();
    for (const stat of document.querySelectorAll('.stats dd')) stat.textContent = '—';
    el('rows').replaceChildren();
    el('count').textContent = '';
    restart();
  };
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.addEventListener('click', () => {
      view = tab.dataset.view;
      for (const button of tab.parentElement.children) button.setAttribute('aria-pressed', String(tab === button));
      filters.hidden = view === 'historial';
      el('export').hidden = view !== 'activos';
      filters.reset();
      el('rows').replaceChildren();
      el('columns').replaceChildren();
      restart();
    });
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
        field.disabled = junior();
      }
      el('declaration').hidden = !row?.dj;
      el('fields').disabled = trash;
      el('save').hidden = trash;
      el('save').textContent = row ? 'Guardar cambios' : 'Registrar participante';
      el('voucher').hidden = !row?.hasVoucher || Boolean(row.purging);
      el('remove').hidden = !row;
      el('remove').textContent = row?.purging ? 'Reintentar borrado' : trash ? 'Eliminar definitivamente' : 'Mover a papelera';
      el('restore').hidden = !trash || Boolean(row.purging);
      if (row) {
        el('title').textContent = 'Inscripción #' + row.numero_orden;
        for (const field of record.querySelectorAll('input, select')) {
          if (Object.hasOwn(row, field.name) && field.type !== 'checkbox') field.value = row[field.name] ?? '';
        }
        const details = [row.id, date.format(new Date(row.fecha_registro)), row.distancia + ' km',
          row.metodo_pago, money.format(row.monto_centimos / 100), row.consentimiento ? 'Con consentimiento' : 'Sin consentimiento'];
        if (trash) details.push('En papelera desde ' + date.format(row.deleted_at * 1000));
        if (row.purging) details.push('Borrado incompleto. Reintenta para finalizar.');
        el('details').textContent = details.join(' · ');
      } else {
        el('details').textContent = '6 km · Preventa S/ 35 · Yape · Pago pendiente de validación';
      }
      record.hidden = false;
    } catch (error) {
      if (request.signal.aborted) return;
      el('details').textContent = '';
      el('error').textContent = error.message;
    }
  }

  el('new').onclick = () => showRecord();
  el('declaration').onclick = async () => {
    const row = selected;
    try {
      const { downloadDeclaration } = await import('./declaration-pdf.js');
      if (selected === row) await downloadDeclaration(row, row.dj);
    } catch {
      el('error').textContent = 'No se pudo descargar la declaración jurada.';
    }
  };
  el('close').onclick = () => editor.close();
  editor.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  editor.addEventListener('close', () => {
    detailRequest?.abort();
    selected = null;
    if (preview) URL.revokeObjectURL(preview);
    preview = null;
    el('preview').removeAttribute('src');
    el('preview').hidden = true;
    el('voucher').textContent = 'Ver voucher privado';
    record.reset();
  });
  el('voucher').onclick = async () => {
    const row = selected;
    try {
      if (!preview) {
        const blob = await api({ id: row.id, action: 'voucher' }, 'GET', null, detailRequest.signal);
        if (selected !== row || preview) return;
        preview = URL.createObjectURL(blob);
        el('preview').src = preview;
      }
      el('preview').hidden = !el('preview').hidden;
      el('voucher').textContent = el('preview').hidden ? 'Ver voucher privado' : 'Ocultar voucher';
    } catch (error) {
      if (selected === row) el('error').textContent = error.message;
    }
  };

  function ask(question, explanation, final = false) {
    el('question').textContent = question;
    el('explanation').textContent = explanation;
    el('verification').hidden = !final;
    el('word').disabled = !final;
    el('word').required = final;
    el('word').value = '';
    el('accept').textContent = final ? 'Eliminar definitivamente' : 'Continuar';
    confirmation.returnValue = '';
    confirmation.showModal();
    return new Promise(resolve => {
      confirmation.addEventListener('close', () => resolve(confirmation.returnValue === 'yes'), { once: true });
    });
  }
  el('decision').onsubmit = event => { event.preventDefault(); confirmation.close('yes'); };
  el('cancel').onclick = () => confirmation.close();

  async function execute(operation) {
    if (working) return;
    working = true;
    el('error').textContent = '';
    const buttons = editor.querySelectorAll('button');
    for (const button of buttons) button.disabled = true;
    try {
      const notice = await operation();
      if (notice) {
        editor.close();
        refresh(notice);
      }
    } catch (error) {
      el('error').textContent = error.message + ' Si el registro cambió, cierra y vuelve a abrir el detalle.';
      refresh();
    } finally {
      for (const button of buttons) button.disabled = false;
      working = false;
    }
  }

  record.onsubmit = event => {
    event.preventDefault();
    if (selected?.deleted_at) return;
    const data = new FormData(record);
    execute(async () => {
      if (!selected) {
        for (const [key, value] of Object.entries({ tipo_documento: 'DNI', distancia: '6', monto_centimos: '3500', metodo_pago: 'YAPE' })) {
          data.set(key, value);
        }
        const receipt = await api({}, 'POST', data);
        return 'Inscripción #' + receipt.numero_orden + ' registrada con pago pendiente.';
      }
      await api({ id: selected.id }, 'PUT', { ...Object.fromEntries(data), revision: selected.revision });
      return 'Cambios guardados.';
    });
  };
  el('restore').onclick = () => execute(async () => {
    await api({ id: selected.id }, 'PATCH', { revision: selected.revision, action: 'restaurar' });
    return 'Inscripción restaurada.';
  });
  el('remove').onclick = () => execute(async () => {
    const { id, revision, nombres, apellidos, documento, deleted_at } = selected;
    const person = nombres + ' ' + apellidos + ' · DNI ' + documento;
    if (!deleted_at) {
      if (!await ask('¿Mover a la papelera?', person + '. Podrás restaurar la inscripción y su voucher.')) return;
      await api({ id }, 'PATCH', { revision, action: 'papelera', confirm: true });
      return 'Inscripción en la papelera.';
    }
    if (!await ask('¿Eliminar definitivamente?', person + '. Se borrarán los datos y el voucher.')) return;
    const { token } = await api({ id }, 'PATCH', { revision, action: 'preparar' });
    if (!await ask('Última confirmación', person + '. Esta acción es irreversible.', true)) return;
    await api({ id }, 'DELETE', { revision, token, confirm: el('word').value });
    return 'Inscripción eliminada definitivamente.';
  });

  function sync() {
    if (!document.hidden && !listRequest && !working) refresh('', true);
  }
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  setInterval(sync, 30000);
  registry.onchange();
})();
