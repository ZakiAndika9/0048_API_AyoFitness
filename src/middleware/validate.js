import { ZodError } from 'zod';
import { fail } from '../utils/response.js';

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message
      }));
      return fail(res, 400, 'Data permintaan tidak valid.', errors);
    }
    req.body = result.data;
    return next();
  };
}

function validatePart(schema, source, target) {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) return fail(res, 400, 'Parameter tidak valid.', result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })));
    req[target] = result.data;
    return next();
  };
}
export function validateQuery(schema) { return validatePart(schema, 'query', 'validatedQuery'); }
export function validateParams(schema) { return validatePart(schema, 'params', 'validatedParams'); }

export function isZodError(error) {
  return error instanceof ZodError;
}
