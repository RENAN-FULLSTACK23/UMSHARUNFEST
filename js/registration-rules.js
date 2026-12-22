export const juniorCategory = 'INFANTIL Y JUVENIL LIBRE';
export const pdfVersion = '70772764c5c58e387b41aa3f30e75206a3546519811e3d61aba7166bfadb4d1a';
export const adultPdfVersion = 'fd21068c4c00aafcff59d9b30b7c8658daf36ff482369c1c0426d30598d00c26';
export const namePattern = /^\p{L}[\p{L}\p{M}]*(?:[ .’'-]\p{L}[\p{L}\p{M}]*)*\.?$/u;
export const textPattern = /^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N} .,’'()&+/#-]+$/u;

export function ageError(value, category) {
  const junior = category === juniorCategory;
  const min = category && !junior ? 17 : 10;
  const max = junior ? 16 : 120;
  return /^[1-9]\d{1,2}$/.test(value) && Number(value) >= min && Number(value) <= max
    ? '' : 'Ingresa la edad al 24 de enero de 2027, entre ' + min + ' y ' + max + ' años.';
}

export function validPhone(value) {
  return /^\+?[\d ()-]+$/.test(value) && /^\+?\d{7,15}$/.test(value.replace(/[ ()-]/g, ''));
}

export function limaDate() {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}
