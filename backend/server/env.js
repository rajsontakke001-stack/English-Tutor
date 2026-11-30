// Tiny .env loader (no dependency). Reads .env.local then .env; real environment variables win.
import { readFileSync } from 'node:fs';
import path from 'node:path';

export function loadDotEnv(root = process.cwd()) {
  for (const name of ['.env.local', '.env']) {
    let raw;
    try { raw = readFileSync(path.join(root, name), 'utf8'); } catch { continue; }
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v && process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  }
}
