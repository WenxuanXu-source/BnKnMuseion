import { librarySnapshot } from '../db.mjs';
import { methodNotAllowed, sendJson } from '../http.mjs';

export function handleLibrary(req, res, db) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  return sendJson(res, 200, librarySnapshot(db));
}
