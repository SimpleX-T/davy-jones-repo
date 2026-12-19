// Stitch_Report (lab Req 14): skeleton, all seven organs with donors and licenses, the repair
// history round by round, and the creature concept. Plain document flow, so everything is
// reachable with Tab (links) and readable by screen readers.
import { ORGANS, type CreatureData, type RepairHistoryEntry } from '@djr/shared';
import { ORGAN_COLOURS, ORGAN_GLYPH } from '@/scenes/characters/organs';

function bundleSummary(e: RepairHistoryEntry['errorBundle']): string {
  const parts = [
    e.bundlerErrors.length && `${e.bundlerErrors.length} bundler`,
    e.runtimeExceptions.length && `${e.runtimeExceptions.length} runtime`,
    e.consoleErrors.length && `${e.consoleErrors.length} console`,
    e.smokeCheckFailures.length && `${e.smokeCheckFailures.length} check`,
  ].filter(Boolean);
  const first =
    e.bundlerErrors[0]?.message ??
    e.runtimeExceptions[0]?.message ??
    e.smokeCheckFailures[0]?.actual ??
    e.consoleErrors[0]?.message;
  return parts.length ? `${parts.join(', ')} error(s)${first ? ` — ${first}` : ''}` : 'Clean run';
}

function language(c: CreatureData): string {
  return c.autopsy.evidence.find((e) => /language/i.test(e.label))?.value ?? c.fusionPlan.runtime;
}

export function StitchReport({ creature }: { creature: CreatureData }) {
  const skeleton = creature.autopsy.repoId;
  const donors = new Map(creature.donors.map((d) => [d.organ, d]));
  const s = creature.awakeningSession;
  return (
    <article className="stitch-report" data-testid="stitch-report" aria-label="Stitch report">
      <section>
        <h3>Skeleton</h3>
        <p>
          {skeleton.startsWith('startup/') ? (
            <strong>{skeleton}</strong>
          ) : (
            <a href={`https://github.com/${skeleton}`} target="_blank" rel="noreferrer">
              {skeleton}
            </a>
          )}{' '}
          · {language(creature)} · {creature.autopsy.cause}: {creature.autopsy.seaMetaphor}
        </p>
      </section>
      <section>
        <h3>Organs</h3>
        <table>
          <thead>
            <tr>
              <th scope="col">Organ</th>
              <th scope="col">Donor</th>
              <th scope="col">Language</th>
              <th scope="col">License</th>
            </tr>
          </thead>
          <tbody>
            {ORGANS.map((o) => {
              const d = donors.get(o);
              const repo = d?.repoId ?? skeleton;
              return (
                <tr key={o}>
                  <td>
                    <span style={{ color: ORGAN_COLOURS[o] }} aria-hidden>
                      {ORGAN_GLYPH[o]}
                    </span>{' '}
                    {o}
                  </td>
                  <td>
                    <a href={`https://github.com/${repo}`} target="_blank" rel="noreferrer">
                      {repo}
                    </a>
                    {!d && <small> (original)</small>}
                  </td>
                  <td>{d?.primaryLanguage ?? language(creature)}</td>
                  <td>
                    {d?.spdxLicense ??
                      creature.sourceFiles.find((f) => f.primaryOrgan === o)?.provenanceRegions[0]
                        ?.spdxLicense ??
                      '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section>
        <h3>Repair history</h3>
        <p>
          {s.repairHistory.length} of {s.maxRounds} rounds · final milestone:{' '}
          {s.currentMilestone ?? 'none'}
        </p>
        <ol className="repair-history">
          {s.repairHistory.map((r) => (
            <li key={r.round}>
              <strong>Round {r.round}</strong> — {r.milestoneReached.replace('_', ' ')}
              <div>Errors: {bundleSummary(r.errorBundle)}</div>
              <div>
                Patch:{' '}
                {r.patch?.entries.length
                  ? r.patch.entries.map((p) => `${p.path} (${p.reason})`).join('; ')
                  : 'none'}
              </div>
              {r.narrationText && <blockquote>{r.narrationText}</blockquote>}
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h3>Concept</h3>
        <p>{creature.fusionPlan.creatureConcept}</p>
      </section>
    </article>
  );
}
