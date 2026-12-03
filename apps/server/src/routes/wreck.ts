// GET /api/wreck/:owner/:repo, GET /api/wreck?url=…, GET /api/fleet/:username.
// Errors use WreckErrorSchema: bad_input 400, not_found 404, rate_limited 429, upstream 502.
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { parseGitHubUsername, parseRepoRef, type WreckError } from '@djr/shared';
import { GitHubHttpError, GitHubRateLimitError } from '../services/github/client';
import { RepoNotFoundError, UserNotFoundError, type WreckService } from '../services/autopsy';

function fail(reply: FastifyReply, status: number, body: WreckError) {
  return reply.code(status).send(body);
}

export const wreckRoutes: FastifyPluginAsync<{ wrecks: WreckService }> = async (
  app,
  { wrecks },
) => {
  const handle = async (reply: FastifyReply, work: () => Promise<unknown>) => {
    try {
      return await work();
    } catch (err) {
      if (err instanceof RepoNotFoundError || err instanceof UserNotFoundError) {
        return fail(reply, 404, { error: 'not_found', message: err.message });
      }
      if (err instanceof GitHubRateLimitError) {
        if (err.resetAt)
          reply.header(
            'Retry-After',
            Math.max(1, Math.ceil((err.resetAt.getTime() - Date.now()) / 1000)),
          );
        return fail(reply, 429, {
          error: 'rate_limited',
          message: 'The GitHub rate limit is spent; the sea is too rough for now.',
          ...(err.resetAt ? { retryAt: err.resetAt.toISOString() } : {}),
        });
      }
      if (err instanceof GitHubHttpError) {
        app.log.warn({ err }, 'github upstream error');
        return fail(reply, 502, { error: 'upstream', message: `GitHub answered ${err.status}` });
      }
      throw err;
    }
  };

  const wreck = (input: string, reply: FastifyReply) => {
    const ref = parseRepoRef(input);
    if (!ref)
      return fail(reply, 400, { error: 'bad_input', message: `Not a GitHub repository: ${input}` });
    return handle(reply, () => wrecks.autopsy(ref.repoId));
  };

  app.get<{ Params: { owner: string; repo: string } }>('/api/wreck/:owner/:repo', (req, reply) =>
    wreck(`${req.params.owner}/${req.params.repo}`, reply),
  );

  app.get<{ Querystring: { url?: string } }>('/api/wreck', (req, reply) =>
    wreck(req.query.url ?? '', reply),
  );

  app.get<{ Params: { username: string } }>('/api/fleet/:username', (req, reply) => {
    const user = parseGitHubUsername(req.params.username);
    if (!user)
      return fail(reply, 400, {
        error: 'bad_input',
        message: `Not a GitHub username: ${req.params.username}`,
      });
    return handle(reply, () => wrecks.fleet(user));
  });
};
