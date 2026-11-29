import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { clientErrorLimiter } from '../../lib/rateLimit';

/**
 * Browser error reports. The web app posts uncaught errors here so they show up in the server log
 * (the only monitoring a free host offers). Reports carry no financial data: a truncated message
 * and stack, and the page path without its query string.
 */
export const telemetryRouter = Router();

const clientErrorSchema = z.object({
  kind: z.enum(['error', 'unhandledrejection', 'render']),
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  path: z.string().max(200),
  release: z.string().max(40).optional(),
});

telemetryRouter.post('/client-errors', clientErrorLimiter, (req, res) => {
  const input = parse(clientErrorSchema, req.body);
  logger.warn(
    {
      clientError: {
        kind: input.kind,
        message: input.message,
        stack: input.stack?.split('\n').slice(0, 12).join('\n'),
        path: input.path.split('?')[0]!.replace(/[0-9a-f-]{36}/gi, ':id'),
        release: input.release,
        signedIn: Boolean(req.user),
      },
    },
    'client error',
  );
  res.status(204).end();
});
