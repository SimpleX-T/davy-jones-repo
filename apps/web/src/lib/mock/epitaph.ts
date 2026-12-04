// Deterministic epitaph from Autopsy fields only (lab Req 10.9: the fallback when the epitaph LLM
// task fails, and the mock's card). Every fact comes straight from the autopsy.
import type { Autopsy } from '@djr/shared';

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

export function minimalEpitaph(a: Autopsy): {
  title: string;
  metaphor: string;
  dates: string;
  lines: string[];
} {
  return {
    title: a.repoId,
    metaphor: a.seaMetaphor,
    dates: `${fmt(a.dates.created)} — ${a.dates.lastCommit ? fmt(a.dates.lastCommit) : a.dates.diedAt ? fmt(a.dates.diedAt) : 'Unknown'}`,
    lines: a.evidence.slice(0, 4).map((e) => `${e.label}: ${e.value}`),
  };
}

/** Draw the 1200×630 Epitaph_Card in the browser (mock mode; the server renders the real one). */
export async function drawEpitaphCard(a: Autopsy): Promise<string> {
  const e = minimalEpitaph(a);
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 630;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  const g = ctx.createLinearGradient(0, 0, 0, 630);
  g.addColorStop(0, '#0b1426');
  g.addColorStop(1, '#03060c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.strokeStyle = '#b8960a';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, 1128, 558);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb7c9';
  ctx.font = 'italic 28px Georgia, serif';
  ctx.fillText('Here lies', 600, 130);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 62px Georgia, serif';
  ctx.fillText(e.title, 600, 205, 1040);
  ctx.fillStyle = '#d8b860';
  ctx.font = '32px Georgia, serif';
  ctx.fillText(e.metaphor, 600, 262, 1040);
  ctx.fillStyle = '#9fb7c9';
  ctx.font = '26px Georgia, serif';
  ctx.fillText(e.dates, 600, 312);
  ctx.fillStyle = '#c8d0d8';
  ctx.font = '24px ui-monospace, monospace';
  e.lines.forEach((l, i) => ctx.fillText(l, 600, 380 + i * 40, 1040));
  ctx.fillStyle = '#4dffd2';
  ctx.font = '22px Georgia, serif';
  ctx.fillText("Davy Jones' Repo", 600, 560);
  return c.toDataURL('image/png');
}
