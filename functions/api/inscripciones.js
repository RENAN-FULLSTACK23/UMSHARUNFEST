import { submitRegistration } from '../_lib/registration.js';

export function onRequest(context) {
  return submitRegistration(context);
}
