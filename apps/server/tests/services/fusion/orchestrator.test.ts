import { describe, expect, it } from 'vitest';
import { ExhaustedError, ORGANS, type StitchEvent, type StitchStage } from '@djr/shared';
import { parseProvenanceHeader } from '@/services/fusion/provenance';
import { HAPPY, SKELETON_REPO, stitchHarness } from '../../helpers/stitch-harness';

async function runFresh(sessionId: string, handlers = HAPPY) {
  const h = stitchHarness(handlers);
  const stages: StitchStage[] = [];
  const update = h.store.update.bind(h.store);
  h.store.update = (id, patch, stage, creature) => {
    if (stage) stages.push(stage);
    return update(id, patch, stage, creature);
  };
  h.service.open(sessionId, SKELETON_REPO);
  await h.service.ensureRunning(sessionId);
  const events = h.store.eventsAfter(sessionId, 0).map((m) => m.event);
  return { ...h, stages, events };
}

const types = (events: StitchEvent[]) => [...new Set(events.map((e) => e.type))];

describe('Orchestrator (task 11.2)', () => {
  it('runs every stage in order, persisting each transition, and stores the creature', async () => {
    const { stages, events, store } = await runFresh('s1');
    expect(stages).toEqual([
      'donor_embedding',
      'donor_selection',
      'fusion_planning',
      'code_generation',
      'credits_generation',
      'complete',
    ]);
    expect(types(events)).toEqual([
      'skeleton_ready',
      'donors_selected',
      'donors_extracted',
      'plan_ready',
      'file_started',
      'file_written',
      'organ_attached',
      'generation_complete',
      'stitch_complete',
    ]);
    const done = events.at(-1) as Extract<StitchEvent, { type: 'stitch_complete' }>;
    const creature = store.getCreature(done.creatureId)!;
    expect(creature.files.map((f) => f.path)).toContain('CREDITS.md');
    const credits = creature.files.find((f) => f.path === 'CREDITS.md')!.content;
    for (const f of creature.files) {
      if (f.path.endsWith('.json') || f.path === 'CREDITS.md') continue;
      const header = parseProvenanceHeader(f.content.replace(/^<!doctype html>\n/, ''))!;
      expect(credits).toContain(
        `[${header.donorId}](https://github.com/${header.donorId}) | ${header.license}`,
      );
    }
    expect(credits).toContain('Copyright (c) 2019 Donor Authors');
    const selected = (
      events.find((e) => e.type === 'donors_selected') as Extract<
        StitchEvent,
        { type: 'donors_selected' }
      >
    ).donors;
    expect(selected.map((d) => d.organ)).toEqual(ORGANS);
    expect(new Set(selected.map((d) => d.repoId)).size).toBe(7);
  });

  it('a session already at code_generation skips skeleton extraction and donor selection', async () => {
    const first = await runFresh('s2');
    const row = first.store.get('s2')!;
    // Rewind to code generation with only two files written.
    first.store.update('s2', { files: row.state.files!.slice(0, 2) }, 'code_generation');
    first.llm.calls.length = 0;
    await first.service.ensureRunning('s2');
    const tasks = new Set(first.llm.calls.map((c) => c.task));
    expect(tasks).toEqual(new Set(['codegen']));
    expect(first.llm.calls).toHaveLength(row.state.plan!.files.length - 2);
    expect(first.store.get('s2')!.stage).toBe('complete');
  });

  it('an exhausted provider chain ends in stitch_failed { reason: "llm_unavailable" }', async () => {
    const { events, store } = await runFresh('s3', {
      ...HAPPY,
      'fusion.plan': () => new ExhaustedError('all_providers_failed', 'fusion.plan', []),
    });
    expect(events.at(-1)).toEqual({ type: 'stitch_failed', reason: 'llm_unavailable' });
    expect(store.get('s3')).toMatchObject({
      stage: 'fusion_planning',
      state: { failure: 'llm_unavailable' },
    });
  });

  it('is deterministic: same repo and donors → same creature id and byte-identical files', async () => {
    const a = await runFresh('d1');
    const b = await runFresh('d2');
    const idOf = (events: StitchEvent[]) => (events.at(-1) as { creatureId: string }).creatureId;
    expect(idOf(a.events)).toBe(idOf(b.events));
    expect(a.store.getCreature(idOf(a.events))!.files).toEqual(
      b.store.getCreature(idOf(b.events))!.files,
    );
  });

  it('only ever calls the five pipeline tasks (Property 9)', async () => {
    const { llm } = await runFresh('s4');
    for (const c of llm.calls)
      expect([
        'skeleton.extract',
        'donor.extract',
        'fusion.plan',
        'codegen',
        'embeddings',
      ]).toContain(c.task);
  });
});
