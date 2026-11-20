import type { FastifyReply } from 'fastify';
import type { ZodError } from 'zod';

/** Uniform 400 for request bodies that fail their contract schema. */
export function invalidRequest(reply: FastifyReply, error: ZodError): FastifyReply {
  return reply.code(400).send({
    error: 'invalid_request',
    issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  });
}
