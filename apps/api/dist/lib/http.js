import { z, ZodError } from 'zod';
export class HttpError extends Error {
    status;
    code;
    details;
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}
export const badRequest = (msg, details) => new HttpError(400, 'bad_request', msg, details);
export const unauthorized = (msg = 'Authentication required') => new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = 'You do not have permission to do this') => new HttpError(403, 'forbidden', msg);
export const notFound = (what = 'Resource') => new HttpError(404, 'not_found', `${what} not found`);
export const conflict = (msg) => new HttpError(409, 'conflict', msg);
export function parse(schema, data) {
    const r = schema.safeParse(data);
    if (!r.success)
        throw badRequest('Validation failed', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    return r.data;
}
export function errorHandler(err, req, reply) {
    if (err instanceof HttpError) {
        return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof ZodError) {
        return reply.status(400).send({ error: { code: 'bad_request', message: 'Validation failed', details: err.issues } });
    }
    if (err.statusCode && err.statusCode < 500) {
        return reply.status(err.statusCode).send({ error: { code: err.code ?? 'error', message: err.message } });
    }
    // Postgres unique violation
    if (err.code === '23505') {
        return reply.status(409).send({ error: { code: 'conflict', message: 'Already exists', details: err.detail } });
    }
    if (err.code === '23514' || err.code === '23503' || err.code === '22P02') {
        return reply.status(400).send({ error: { code: 'bad_request', message: 'Invalid data', details: err.detail ?? err.message } });
    }
    req.log.error(err);
    if (process.env.NODE_ENV === 'test')
        console.error('[500]', req.method, req.url, err.message);
    return reply.status(500).send({ error: { code: 'internal', message: 'Something went wrong' } });
}
export const pagination = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(24),
    offset: z.coerce.number().int().min(0).default(0),
});
export const uuid = z.string().uuid();
//# sourceMappingURL=http.js.map