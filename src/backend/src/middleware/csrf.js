import { AppError } from '../AppError.js';
import { isSafeMethod } from './safeMethods.js';

export function createCsrfMiddleware(sessions) {
    return (req, res, next) => {
        // Management-scoped API tokens authenticate writes without a browser session,
        // so they carry no CSRF token. Read-only tokens never reach a write.
        if (isSafeMethod(req.method) || req.apiToken || sessions.verifyCsrfToken(req)) {
            return next();
        }
        // No headerless exemption: every browser write needs a valid context.
        throw new AppError('CSRF_INVALID');
    };
}
