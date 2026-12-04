// Grounded Captain Narration service (.kiro/steering/captain-voice.md).
// Calls LLMRouter ('narration.captain'), strips banned AI phrases, verifies numbers/dates against
// autopsy.evidence, regenerates once on grounding failure, and falls back to deterministic prose.
import { ExhaustedError, type Autopsy } from '@djr/shared';
import type { PipelineLlm } from '../fusion/llm';

const BANNED_PHRASES = [
  /in the end/i,
  /at the end of the day/i,
  /it'?s worth noting/i,
  /that being said/i,
  /the fact of the matter/i,
  /to be fair/i,
  /let that sink in/i,
  /here'?s the thing/i,
  /the reality is/i,
  /make no mistake/i,
  /rest assured/i,
  /this ship has sailed/i,
];

const SYSTEM_PROMPT = `You are a weathered, sarcastic pirate captain guiding a voyager across a midnight sea of dead software projects.
Voice rules:
- Darkly funny, rough, conversational, direct, economical. Short sentences.
- Mock the project, its abandonment, or its ambition — NEVER mock the authors personally.
- Structure: Greeting (1 sentence), Life story (2 sentences), Death & evidence (2 sentences), Verdict (1 sentence). Total <= 115 words.
- STRICT GROUNDING: Only cite dates, numbers, and facts explicitly present in the provided Autopsy JSON. Never invent commit counts, years, names, or events.
- NEVER use AI clichés like "In the end", "At the end of the day", "It's worth noting", "That being said", "Let that sink in", "this ship has sailed".
- Output plain sentences separated by newlines (one sentence per line). No markdown, no stage directions, no bullet symbols.`;

export interface NarratedSentence {
  index: number;
  text: string;
  evidenceLabels: string[];
}

function allowedNumbers(autopsy: Autopsy): Set<string> {
  const blob = [
    autopsy.repoId,
    autopsy.cause,
    autopsy.seaMetaphor,
    autopsy.dates.created,
    autopsy.dates.lastCommit ?? '',
    autopsy.dates.diedAt ?? '',
    ...autopsy.evidence.flatMap((e) => [e.label, e.value]),
  ].join(' ');
  const nums = new Set<string>();
  for (const m of blob.matchAll(/\d[\d,]*/g)) {
    nums.add(m[0].replace(/,/g, ''));
  }
  return nums;
}

function isSentenceGrounded(sentence: string, allowed: Set<string>): boolean {
  if (BANNED_PHRASES.some((re) => re.test(sentence))) return false;
  for (const m of sentence.matchAll(/\b\d{4}\b|\b\d{2,}\b/g)) {
    const clean = m[0].replace(/,/g, '');
    if (!allowed.has(clean)) return false;
  }
  return true;
}

function splitSentences(raw: string): string[] {
  return raw
    .replace(/\r/g, '\n')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.replace(/^[\s\-*•"\d.)]+/, '').replace(/["]+$/, '').trim())
    .filter((s) => s.length >= 4);
}

function capWords(sentences: string[], maxWords = 120): string[] {
  const out: string[] = [];
  let words = 0;
  for (const s of sentences) {
    const w = s.split(/\s+/).length;
    if (words + w > maxWords && out.length >= 3) break;
    out.push(s);
    words += w;
  }
  return out;
}

function matchEvidenceLabels(sentence: string, autopsy: Autopsy): string[] {
  const lower = sentence.toLowerCase();
  const labels: string[] = [];
  for (const ev of autopsy.evidence) {
    const tokens = [
      ...ev.label.toLowerCase().split(/\W+/),
      ...ev.value.toLowerCase().split(/\W+/),
    ].filter((t) => t.length >= 4 || /^\d{2,}$/.test(t));
    if (tokens.some((t) => lower.includes(t))) {
      labels.push(ev.label);
    }
  }
  return labels.slice(0, 2);
}

/** Deterministic grounded captain monologue from Autopsy fields alone (never hallucinates). */
export function deterministicCaptainNarration(autopsy: Autopsy): NarratedSentence[] {
  const createdYear = autopsy.dates.created.slice(0, 4);
  const lastYear = (autopsy.dates.lastCommit ?? autopsy.dates.diedAt ?? '').slice(0, 4);
  const topEvidence = autopsy.evidence.slice(0, 3);
  const lines: string[] = [
    `Look alive, sailor — ${autopsy.repoId} just broke the surface.`,
    `Launched from port in ${createdYear}, with grand plans and no lifeboats.`,
  ];
  for (const ev of topEvidence) {
    lines.push(`The ledger reads ${ev.label}: ${ev.value}.`);
  }
  if (lastYear && lastYear !== createdYear) {
    lines.push(`By ${lastYear}, the lantern went dark and the sea claimed the hull.`);
  }
  lines.push(`Verdict: ${autopsy.cause}. ${autopsy.seaMetaphor}.`);
  return lines.map((text, index) => ({
    index,
    text,
    evidenceLabels: matchEvidenceLabels(text, autopsy),
  }));
}

export async function generateCaptainNarration(
  autopsy: Autopsy,
  promptVersion: string,
  llm?: PipelineLlm,
): Promise<NarratedSentence[]> {
  if (!llm) return deterministicCaptainNarration(autopsy);

  const allowed = allowedNumbers(autopsy);
  const userContent = JSON.stringify(
    {
      repoId: autopsy.repoId,
      cause: autopsy.cause,
      seaMetaphor: autopsy.seaMetaphor,
      contributingFactors: autopsy.contributingFactors,
      dates: autopsy.dates,
      evidence: autopsy.evidence.map(({ label, value }) => ({ label, value })),
    },
    null,
    2,
  );

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await llm.call('narration.captain', [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content:
            attempt === 0
              ? `Narrate this wreck using ONLY these facts:\n${userContent}`
              : `Previous attempt included an unverified claim. Rewrite strictly using ONLY numbers and dates present here:\n${userContent}`,
        },
      ], {
        promptVersion: `${promptVersion}:a${attempt}`,
        repoId: autopsy.repoId,
        lastCommitSha: autopsy.lastCommitSha,
        inputs: { hash: autopsy.hash, attempt },
        timeoutMs: 20_000,
      });

      if (raw instanceof ExhaustedError) break;
      const original = splitSentences(raw);
      const kept = original.filter((s) => isSentenceGrounded(s, allowed));
      const dropped = original.length - kept.length;
      const ratio = original.length > 0 ? kept.length / original.length : 0;

      if (kept.length >= 3 && dropped <= 1 && ratio >= 0.6) {
        return capWords(kept, 120).map((text, index) => ({
          index,
          text,
          evidenceLabels: matchEvidenceLabels(text, autopsy),
        }));
      }
    } catch {
      break;
    }
  }

  return deterministicCaptainNarration(autopsy);
}
