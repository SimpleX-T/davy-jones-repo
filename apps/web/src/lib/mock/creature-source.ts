// Source of the fixture creature: a small React app that really runs in Sandpack's `react`
// template. Each file carries the provenance header the stitching pipeline writes.

function header(organ: string, donor: string, donorFile: string, license: string): string {
  return `/*\n * Organ: ${organ}\n * Donor: ${donor} (${donorFile})\n * License: ${license}\n * Stitched by Davy Jones' Repo\n */\n`;
}

export const CREATURE_FILES: {
  path: string;
  organ: string;
  donor: string;
  donorFile: string;
  license: string;
  body: string;
}[] = [
  {
    path: 'index.js',
    organ: 'Legs',
    donor: 'drowned-fleet/lantern-cms',
    donorFile: 'bin/start.js',
    license: 'MIT',
    body: `import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`,
  },
  {
    path: 'App.js',
    organ: 'Face',
    donor: 'drowned-fleet/lantern-cms',
    donorFile: 'src/editor/PageEditor.jsx',
    license: 'MIT',
    body: `import { useEffect, useState } from "react";
import { tideMood } from "./organs/brain";
import { loadNotices, saveNotices } from "./organs/heart";
import { toSemaphore } from "./organs/arms";
import { squawk } from "./organs/voice";
import { readManifest } from "./organs/eyes";

export default function App() {
  const [notices, setNotices] = useState(() => loadNotices());
  const [draft, setDraft] = useState("");
  const [manifest, setManifest] = useState("");

  useEffect(() => saveNotices(notices), [notices]);

  const post = (text) => {
    const t = text.trim();
    if (!t) return;
    setNotices((n) => [{ id: Date.now(), text: t, mood: tideMood(t) }, ...n].slice(0, 12));
    setDraft("");
  };

  return (
    <main className="board">
      <h1>Ahoy. The tide is turning.</h1>
      <p className="sub">Harbour notice board — a lantern editor with a tide-table brain.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          post(draft);
        }}
      >
        <input
          aria-label="Notice"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Pin a notice to the board"
        />
        <button type="submit">Pin it</button>
      </form>
      <details>
        <summary>Paste a cargo manifest</summary>
        <textarea aria-label="Manifest" value={manifest} onChange={(e) => setManifest(e.target.value)} rows={3} />
        <button type="button" onClick={() => readManifest(manifest).forEach(post)}>
          Read it
        </button>
      </details>
      <ul>
        {notices.map((n) => (
          <li key={n.id}>
            <span className={"mood mood-" + n.mood.level}>{n.mood.label}</span>
            <span className="text">{n.text}</span>
            <code title="semaphore">{toSemaphore(n.text)}</code>
            <button type="button" onClick={() => squawk(n.text)} aria-label="Read aloud">
              ♪
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
`,
  },
  {
    path: 'organs/brain.js',
    organ: 'Brain',
    donor: 'old-harbour/tide-tables',
    donorFile: 'tides/predict.py',
    license: 'MIT',
    body: `// Adapted from a tide predictor: harmonic "constituents" become word weights.
const CONSTITUENTS = { storm: -3, wreck: -2, late: -1, calm: 2, fair: 2, arrived: 3, ahoy: 1 };

export function tideMood(text) {
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  const height = words.reduce((h, w) => h + (CONSTITUENTS[w] || 0), 0) + (text.endsWith("!") ? 1 : 0);
  if (height >= 2) return { level: "high", label: "High tide" };
  if (height <= -2) return { level: "low", label: "Low tide" };
  return { level: "slack", label: "Slack water" };
}
`,
  },
  {
    path: 'organs/heart.js',
    organ: 'Heart',
    donor: 'fogbell/buoy-cache',
    donorFile: 'cache/buoy.go',
    license: 'BSD-3-Clause',
    body: `// The buoy cache kept readings between storms; here it keeps notices between visits.
const KEY = "harbour-notices";

export function loadNotices() {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveNotices(list) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the heart skips a beat */
  }
}
`,
  },
  {
    path: 'organs/arms.js',
    organ: 'Arms',
    donor: 'gullwing/semaphore-api',
    donorFile: 'lib/semaphore/encoder.rb',
    license: 'MIT',
    body: `// Semaphore encoder: every letter becomes a pair of flag positions (1–8).
export function toSemaphore(text) {
  return text
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 8)
    .split("")
    .map((c) => {
      const n = c.charCodeAt(0) - 65;
      return String(1 + (n % 8)) + String(1 + Math.floor(n / 8));
    })
    .join(" ");
}
`,
  },
  {
    path: 'organs/voice.js',
    organ: 'Voice',
    donor: 'parrot-labs/squawk',
    donorFile: 'squawk/say.lua',
    license: 'MIT',
    body: `// The parrot's voice: speak through the browser if it can, otherwise squawk in the console.
export function squawk(text) {
  const line = "Squawk! " + text;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    const u = new SpeechSynthesisUtterance(line);
    u.pitch = 1.6;
    window.speechSynthesis.speak(u);
  } else {
    console.log(line);
  }
  return line;
}
`,
  },
  {
    path: 'organs/eyes.js',
    organ: 'Eyes',
    donor: 'spyglass/manifest-reader',
    donorFile: 'src/parse_manifest.c',
    license: 'Unlicense',
    body: `// Manifest reader: one cargo line per notice, "#" lines are the purser's comments.
export function readManifest(text) {
  return text
    .split(/\\r?\\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}
`,
  },
  {
    path: 'styles.css',
    organ: 'Face',
    donor: 'drowned-fleet/lantern-cms',
    donorFile: 'src/editor/editor.css',
    license: 'MIT',
    body: `body { margin: 0; background: #0d1117; color: #e8eaf0; font-family: Georgia, serif; }
.board { max-width: 40rem; margin: 2rem auto; padding: 0 1rem; }
h1 { font-size: 1.8rem; margin: 0 0 0.3rem; }
.sub { color: #9fb0c0; margin: 0 0 1rem; }
form, details { display: flex; gap: 0.5rem; margin-bottom: 0.8rem; flex-wrap: wrap; }
input, textarea { flex: 1; background: #161b22; color: inherit; border: 1px solid #30363d; padding: 0.5rem; border-radius: 4px; }
button { background: #0070ff; color: white; border: 0; border-radius: 4px; padding: 0.5rem 0.8rem; cursor: pointer; }
ul { list-style: none; padding: 0; }
li { display: flex; gap: 0.6rem; align-items: center; padding: 0.5rem 0; border-bottom: 1px solid #21262d; }
.text { flex: 1; }
.mood { font-size: 0.75rem; padding: 0.1rem 0.4rem; border-radius: 3px; background: #30363d; }
.mood-high { background: #1f6f4a; } .mood-low { background: #7a2a2a; }
code { color: #406880; font-size: 0.75rem; }
`,
  },
];

/** CSS and JSON carry no comment header. */
const headerless = (path: string) => path.endsWith('.css') || path.endsWith('.json');

export function creatureFileContent(f: (typeof CREATURE_FILES)[number]): string {
  return (headerless(f.path) ? '' : header(f.organ, f.donor, f.donorFile, f.license)) + f.body;
}

export function headerLineCount(f: (typeof CREATURE_FILES)[number]): number {
  return headerless(f.path) ? 0 : 6;
}

/**
 * The same creature as a dependency-free Node server: the fixture for `webcontainers` creatures
 * (it needs a real Node process, so it cannot run in Sandpack).
 */
export const NODE_CREATURE_FILES: typeof CREATURE_FILES = [
  {
    path: 'package.json',
    organ: 'Legs',
    donor: 'drowned-fleet/lantern-cms',
    donorFile: 'package.json',
    license: 'MIT',
    body:
      JSON.stringify(
        {
          name: 'harbour-notice-board',
          private: true,
          type: 'module',
          scripts: { start: 'node server.js' },
        },
        null,
        2,
      ) + '\n',
  },
  {
    path: 'organs/voice.js',
    organ: 'Voice',
    donor: 'parrot-labs/squawk',
    donorFile: 'src/squawk.lua',
    license: 'MIT',
    body: `export function speak(words) {
  const line = String(words ?? '').trim();
  return line ? line[0].toUpperCase() + line.slice(1) : 'Ahoy.';
}
`,
  },
  {
    path: 'server.js',
    organ: 'Legs',
    donor: 'drowned-fleet/lantern-cms',
    donorFile: 'bin/start.js',
    license: 'MIT',
    body: `import { createServer } from 'node:http';
import { speak } from './organs/voice.js';

const notices = [];

const page = () => \`<!DOCTYPE html><html><head><title>Harbour notice board</title>
<style>body{font-family:Georgia,serif;background:#0b0e15;color:#e8e4da;padding:2rem}</style></head>
<body><h1>\${speak('ahoy. The tide is turning.')}</h1>
<form method="post"><input name="n" placeholder="Pin a notice"><button>Pin it</button></form>
<ul>\${notices.map((n) => \`<li>\${n}</li>\`).join('')}</ul></body></html>\`;

createServer((req, res) => {
  if (req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const n = new URLSearchParams(body).get('n');
      if (n) notices.push(n.replace(/[<>&]/g, ''));
      res.writeHead(303, { location: '/' }).end();
    });
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html' }).end(page());
}).listen(3000, () => console.log('The creature is listening on port 3000'));
`,
  },
];
