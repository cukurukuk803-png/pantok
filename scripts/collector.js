#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = process.env.PANTOK_URL || 'http://127.0.0.1:3000';
const INTERVAL = Math.max(60000, Number(process.env.COLLECT_INTERVAL_MS) || 3 * 60 * 1000);
const MAX_INTERVAL = Math.max(INTERVAL, 5 * 60 * 1000);

let stopped = false;
let timer = null;
let nextDelay = INTERVAL;

function readKey() {
  if (process.env.PANTOK_ADMIN) return process.env.PANTOK_ADMIN.trim();
  try {
    return fs.readFileSync(path.join(ROOT, 'data', '.admin'), 'utf8').trim();
  } catch {
    return '';
  }
}

async function tick() {
  const key = readKey();
  if (!key) {
    console.error(`[collector] no admin key (${path.join(ROOT, 'data', '.admin')})`);
    return false;
  }
  const started = Date.now();
  try {
    const response = await fetch(`${BASE}/api/collect`, {
      method: 'POST',
      headers: { 'x-admin-key': key, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(30000),
    });
    const body = await response.text();
    const ok = response.ok && body.includes('"accepted":true');
    console.log(`[collector] ${new Date().toISOString()} trigger ${response.status} ${body.slice(0, 160)} (${Date.now() - started}ms)`);
    return ok;
  } catch (error) {
    console.error(`[collector] ${new Date().toISOString()} failed: ${error.message}`);
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    timer = setTimeout(resolve, ms);
  });
}

function shutdown(signal) {
  if (stopped) return;
  stopped = true;
  if (timer) clearTimeout(timer);
  console.log(`[collector] ${signal} received, stopping after current cycle`);
  process.exit(0);
}

async function loop() {
  console.log(`[collector] continuous mode target=${BASE} interval=${Math.round(INTERVAL / 1000)}s`);
  while (!stopped) {
    const ok = await tick();
    nextDelay = ok ? INTERVAL : Math.min(MAX_INTERVAL, Math.max(INTERVAL, nextDelay * 2));
    if (stopped) break;
    console.log(`[collector] next collection in ${Math.round(nextDelay / 1000)}s`);
    await sleep(nextDelay);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

loop().catch((error) => {
  console.error(`[collector] fatal: ${error.message}`);
  process.exit(1);
});
