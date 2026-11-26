import { ValidationError } from '../utils/errors.js';

export function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        const result = schemas.params.safeParse(req.params);
        if (!result.success) {
          throw new ValidationError(
            'Invalid route parameters',
            result.error.issues.map((i) => ({ path: `params.${i.path.join('.')}`, message: i.message }))
          );
        }
        req.params = result.data;
      }
      if (schemas.query) {
        const result = schemas.query.safeParse(req.query);
        if (!result.success) {
          throw new ValidationError(
            'Invalid query parameters',
            result.error.issues.map((i) => ({ path: `query.${i.path.join('.')}`, message: i.message }))
          );
        }
        req.query = result.data;
      }
      if (schemas.body) {
        const result = schemas.body.safeParse(req.body);
        if (!result.success) {
          throw new ValidationError(
            'Invalid request body',
            result.error.issues.map((i) => ({ path: `body.${i.path.join('.')}`, message: i.message }))
          );
        }
        req.body = result.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
