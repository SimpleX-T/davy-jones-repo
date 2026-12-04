// Curated showcase endpoints: Infamous Wrecks, Lost Startups, and instant startup autopsy lookup.
import type { FastifyPluginAsync } from 'fastify';
import {
  findShowcaseEntry,
  SHOWCASE_STARTUPS,
  SHOWCASE_WRECKS,
  type ShowcaseEntry,
} from '../services/showcase/data';

function toSummary(e: ShowcaseEntry) {
  return {
    owner: e.owner,
    repo: e.repo,
    title: e.title,
    tagline: e.tagline,
    kind: e.kind,
    language: e.language,
    stars: e.stars,
    years: e.years,
    cause: e.autopsy.cause,
    seaMetaphor: e.autopsy.seaMetaphor,
  };
}

export const showcaseRoutes: FastifyPluginAsync = async (app) => {
  app.get('/api/showcase/wrecks', async () => SHOWCASE_WRECKS.map(toSummary));
  app.get('/api/showcase/startups', async () => SHOWCASE_STARTUPS.map(toSummary));

  app.get<{ Params: { slug: string } }>('/api/wreck/startup/:slug', async (req, reply) => {
    const hit = findShowcaseEntry(`startup/${req.params.slug}`);
    if (!hit) {
      return reply
        .code(404)
        .send({ error: 'not_found', message: `No lost startup named ${req.params.slug}.` });
    }
    return {
      autopsy: hit.autopsy,
      traits: hit.traits,
      owned: false,
    };
  });
};
