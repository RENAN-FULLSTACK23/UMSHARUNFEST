const storeName = 'inscripcion';

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
}

function transaction(db, edit) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('El borrador cambió.'));
    edit(tx.objectStore(storeName));
  });
}

export async function openRegistrationDraft() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('umsha-runfest-2027', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Almacenamiento ocupado.'));
  });
  db.onversionchange = () => db.close();
  const values = Object.create(null);
  let token;
  await transaction(db, store => {
    store.openCursor().onsuccess = event => {
      const cursor = event.target.result;
      if (cursor) {
        if (cursor.key === '_token') token = cursor.value;
        else values[cursor.key] = cursor.value;
        cursor.continue();
      } else if (!token) {
        token = newToken();
        store.put(token, '_token');
      }
    };
  });

  function editCurrent(edit) {
    // Una pestaña antigua no debe reponer los datos de una inscripción ya confirmada.
    return transaction(db, store => {
      const current = store.get('_token');
      current.onsuccess = () => {
        if (current.result === token) edit(store);
        else store.transaction.abort();
      };
    });
  }

  const draft = {
    get token() { return token; },
    save(changes) {
      return editCurrent(store => {
        for (const [field, value] of Object.entries(changes)) {
          if (value === null || value === '') store.delete(field);
          else store.put(value, field);
        }
      });
    },
    async finish() {
      const next = newToken();
      await editCurrent(store => {
        store.clear();
        store.put(next, '_token');
      });
      token = next;
    }
  };
  return { values, draft };
}
