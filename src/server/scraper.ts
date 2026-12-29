import { execFile } from 'child_process';
import { MAX_BUFFER, SCRAPER, ROOT } from './config';
import { log } from './util';

export interface ScraperError extends Error {
  scraper?: string;
  stderr?: string;
  elapsed?: string;
}

function parseLastJson(stdout: string): unknown {
  if (!stdout) return null;
  const text = String(stdout);
  const lines = text.split('\n');
  const offsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  const end = text.lastIndexOf('}');
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = (lines[i] || '').trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) continue;
    const candidates: string[] = [];
    const startOffset = offsets[i] ?? 0;
    if (end > startOffset) candidates.push(text.slice(startOffset, end + 1));
    candidates.push(lines.slice(i).join('\n'));
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        /* next */
      }
    }
  }
  try {
    return JSON.parse(text.trim());
  } catch {
    return null;
  }
}

export function runScraper<T = Record<string, unknown>>(args: string[], timeoutMs = 120000): Promise<T> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    if (!env.CHROME_PATH) delete env.CHROME_PATH;
    const started = Date.now();
    execFile(
      process.execPath,
      [SCRAPER, ...args],
      { cwd: ROOT, maxBuffer: MAX_BUFFER, timeout: timeoutMs, killSignal: 'SIGKILL', env },
      (err, stdout, stderr) => {
        const elapsed = ((Date.now() - started) / 1000).toFixed(1);
        const parsed = parseLastJson(String(stdout || ''));
        if (parsed) {
          if (err) log(`scraper ${args[0]} exit ${err.code || 'signal'} in ${elapsed}s (json returned)`);
          resolve(parsed as T);
          return;
        }
        const tail = String(stderr || '').trim().split('\n').slice(-6).join(' | ').slice(0, 600);
        const message = err && (err.killed || err.signal)
          ? `scraper ${args[0]} timeout after ${timeoutMs}ms`
          : `scraper ${args[0]} failed: ${err ? err.message : 'no output'}`;
        const wrapped = new Error(message) as ScraperError;
        wrapped.scraper = args[0];
        wrapped.stderr = tail;
        wrapped.elapsed = elapsed;
        reject(wrapped);
      }
    );
  });
}
