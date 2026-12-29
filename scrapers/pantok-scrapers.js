#!/usr/bin/env node
'use strict';

/**
 * ============================================================================
 * PANTOK SCRAPERS — ALL IN ONE (Combined)
 * ============================================================================
 * Gabungan 7 scraper jadi satu file, dipanggil lewat subcommand:
 *   node pantok-scrapers.js tiktoksearch "<query>" --limit 12 --json
 *   node pantok-scrapers.js ttstalk "@username"
 *   node pantok-scrapers.js comments "<url_or_id>" --replies
 *   node pantok-scrapers.js getdl "<url>"
 *   node pantok-scrapers.js tikip "@username"
 *   node pantok-scrapers.js stiker "<url>"
 *   node pantok-scrapers.js dramabox --locale in --no-play
 *
 * Semua output JSON tiap scraper TIDAK diubah formatnya dari versi asli,
 * supaya backend yang sudah memanggil via child_process tetap kompatibel.
 * Dependencies: playwright-core, axios, cheerio
 * ============================================================================
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const dns = require('dns');
const https = require('https');
const http = require('http');

let _chromium = null;
let _axios = null;
let _cheerio = null;
function getChromium() { if (!_chromium) _chromium = require('playwright-core').chromium; return _chromium; }
function getAxios() { if (!_axios) _axios = require('axios'); return _axios; }
function getCheerio() { if (!_cheerio) _cheerio = require('cheerio'); return _cheerio; }

const sleepShared = (ms) => new Promise((r) => setTimeout(r, ms));


/* ============================================================================
 * MODULE 1: tiktoksearch  (ex scrape-tiktoksearch.js)
 * ========================================================================= */
const ModTiktokSearch = (() => {
  const SEARCH_API_PATTERNS = [
    '/api/search/general/full/',
    '/api/search/item/full/',
    '/api/search/item/detail/',
  ];
  const DIGIT_RE = /^[0-9]+$/;

  function parseArgs(argv) {
    const args = { query: [], limit: 12, pages: 5, out: null, json: false, showBrowser: false, timeout: 120 };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      switch (a) {
        case '--limit': args.limit = Math.max(1, parseInt(argv[++i], 10) || 12); break;
        case '--pages': args.pages = Math.max(1, parseInt(argv[++i], 10) || 5); break;
        case '--timeout': args.timeout = Math.max(20, parseInt(argv[++i], 10) || 120); break;
        case '--out': args.out = argv[++i]; break;
        case '--json': args.json = true; break;
        case '--show-browser': args.showBrowser = true; break;
        case '--help': case '-h': args.help = true; break;
        default:
          if (a.startsWith('--')) { console.error(`Flag tidak dikenal: ${a} (diabaikan)`); }
          else args.query.push(a);
      }
    }
    return args;
  }

  function printHelp() {
    console.log(`TikTok Search Scraper

Usage:
  node pantok-scrapers.js tiktoksearch <query> [options]

Options:
  --limit N      Jumlah video maksimum (default 12)
  --pages N      Maksimum halaman/scroll (default 5)
  --timeout S    Timeout total dalam detik (default 120)
  --out FILE     Simpan JSON ke file tertentu (default: results/tiktok_<slug>.json)
  --json         Cetak JSON ke stdout setelah hasil tersimpan
  --show-browser Jalankan browser non-headless`);
  }

  function resolveChromiunCandidates() {
    const candidates = [];
    if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
    const home = process.env.HOME || '';
    try {
      const dir = path.join(home, '.cache', 'ms-playwright');
      const versions = fs.readdirSync(dir).filter(d => d.startsWith('chromium-')).sort().reverse();
      for (const v of versions) {
        const sub = fs.readdirSync(path.join(dir, v));
        const folder = sub.find(s => s.startsWith('chrome-linux'));
        if (folder) {
          for (const bin of ['chrome']) candidates.push(path.join(dir, v, folder, bin));
        }
      }
    } catch (_) { /* no playwright cache */ }
    for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable', '/usr/bin/chrome', '/snap/bin/chromium', '/usr/bin/headless_shell']) {
      candidates.push(p);
    }
    const prefix = process.env.PREFIX;
    if (prefix) {
      for (const p of [`${prefix}/bin/chromium-browser`, `${prefix}/bin/chromium`, `${prefix}/bin/google-chrome`]) {
        candidates.push(p);
      }
    }
    const ok = [];
    for (const exe of [...new Set(candidates)]) {
      try { fs.accessSync(exe, fs.constants.X_OK); ok.push(exe); } catch (_) { /* next */ }
    }
    return ok;
  }

  async function launchBrowser(showBrowser) {
    const chromium = getChromium();
    const candidates = resolveChromiunCandidates();
    const opts = {
      headless: !showBrowser,
      args: [
        '--no-sandbox', '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
        '--no-first-run', '--disable-dev-shm-usage',
      ],
    };
    let lastErr = null;
    for (const exe of candidates) {
      try { return await chromium.launch({ ...opts, executablePath: exe }); }
      catch (e) {
        lastErr = e;
        if (!String(e.message || e).includes('Target page, context or browser has been closed')) throw e;
      }
    }
    return chromium.launch(opts);
  }

  function extractHashtags(item) {
    const tags = [];
    if (Array.isArray(item.textExtra)) {
      for (const t of item.textExtra) {
        if (t && t.hashtagName && (!t.type || t.type === 1)) tags.push(t.hashtagName);
      }
    }
    if (tags.length === 0 && typeof item.desc === 'string') {
      const m = item.desc.match(/#([\p{L}\p{N}_]+)/gu) || [];
      for (const h of m) tags.push(h.slice(1));
    }
    if (tags.length === 0 && Array.isArray(item.challenges)) {
      for (const c of item.challenges) if (c && c.title) tags.push(c.title);
    }
    return [...new Set(tags)];
  }

  function num(v) {
    if (DIGIT_RE.test(String(v))) return Number(v);
    if (typeof v === 'number') return v;
    return 0;
  }

  function fmtNum(prefix, ...vals) {
    for (const v of vals) {
      const n = num(v);
      if (n > 0) return n;
    }
    return 0;
  }

  function mapItem(entry) {
    const it = entry.item || entry;
    if (!it || (!it.id && !(it.video && it.video.id))) return null;
    const author = it.author || {};
    const video = it.video || {};
    const stats = it.stats || {};
    const statsV2 = it.statsV2 || {};
    const music = it.music || {};
    const authorUrl = author.uniqueId ? `https://www.tiktok.com/@${author.uniqueId}` : '';
    const musicSlug = (music.title || '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
    const musicUrl = music.id ? `https://www.tiktok.com/music/${musicSlug ? musicSlug + '-' : ''}${music.id}` : '';
    const hashtags = extractHashtags(it);
    const createTime = it.createTime ? new Date(num(it.createTime) * 1000) : null;

    return {
      video_id: it.id || video.id || '',
      title: it.desc || '',
      video_url: `https://www.tiktok.com/@${author.uniqueId || '_'}/video/${it.id || video.id}`,
      author: author.uniqueId || '',
      author_url: authorUrl,
      cover: video.cover || '',
      play_count: fmtNum('', statsV2.playCount, stats.playCount),
      like_count: fmtNum('', statsV2.diggCount, stats.diggCount),
      comment_count: fmtNum('', statsV2.commentCount, stats.commentCount),
      share_count: fmtNum('', statsV2.shareCount, stats.shareCount),
      creator_time: createTime ? createTime.toISOString() : null,
      duration: num(video.duration),
      music: music.title || music.authorName
        ? { title: music.title || '', author: music.authorName || '', url: musicUrl }
        : null,
      hashtags,
    };
  }

  function parseResponses(responses, keyword) {
    const seen = new Set();
    let hasMore = false;
    const out = [];
    for (const r of responses) {
      if (r.keyword && r.keyword.toLowerCase() !== keyword.toLowerCase()) continue;
      if (!r.json || !Array.isArray(r.json.data)) continue;
      for (const entry of r.json.data) {
        if (entry && entry.isAd) continue;
        const mapped = mapItem(entry);
        if (!mapped || !mapped.video_id || seen.has(mapped.video_id)) continue;
        seen.add(mapped.video_id);
        out.push(mapped);
      }
      if (r.json.has_more === true) hasMore = true;
    }
    return { items: out, hasMore };
  }

  async function scrollPage(page) {
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      const els = Array.from(document.querySelectorAll('*')).filter(el =>
        el.scrollHeight > el.clientHeight + 50 && el.clientHeight > 200);
      els.forEach(el => { el.scrollBy(0, 2200); el.scrollTop = el.scrollHeight; });
    }).catch(() => { });
    await page.mouse.move(720, 450).catch(() => { });
    await page.mouse.wheel(0, 1600).catch(() => { });
  }

  async function runOnce(browser, args, query, log) {
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      viewport: { width: 1440, height: 900 },
      locale: 'en-US',
      timezoneId: 'Asia/Jakarta',
    });

    const responses = [];
    let page;
    let blocked = false;
    try {
      page = await context.newPage();
      page.on('response', async (res) => {
        try {
          const url = res.url();
          if (!SEARCH_API_PATTERNS.some(p => url.includes(p))) return;
          let keyword = '';
          const kwMatch = url.match(/[?&]keyword=([^&]*)/);
          if (kwMatch) keyword = decodeURIComponent(kwMatch[1]);
          const json = await res.json().catch(() => null);
          const status = res.status();
          if (json) responses.push({ url, status, keyword, json, at: Date.now() });
        } catch (_) { /* ignore */ }
      });

      try {
        await page.goto(`https://www.tiktok.com/search?q=${encodeURIComponent(query)}`, {
          waitUntil: 'domcontentloaded', timeout: 45000,
        });
      } catch (e) {
        log(`goto error: ${String(e.message || e).slice(0, 160)}`);
      }

      const title = (await page.title().catch(() => '')) || '';
      if (/verify|captcha|captchachallenge/i.test(title)) blocked = true;

      const startWait = Date.now();
      while (Date.now() - startWait < args.timeout * 1000) {
        const parsed = parseResponses(responses, query);
        if (parsed.items.length > 0) {
          log(`Data awal diterima: ${parsed.items.length} video (${((Date.now() - startWait) / 1000).toFixed(0)}s)`);
          await page.waitForTimeout(1500);
          break;
        }
        await page.waitForTimeout(2000);
        if (Date.now() - startWait > 6000) {
          await scrollPage(page);
          log(`Menunggu data API search... (${((Date.now() - startWait) / 1000).toFixed(0)}s)`);
        }
      }

      let idleRounds = 0;
      for (let i = 0; i < args.pages; i++) {
        const beforeItems = parseResponses(responses, query).items.length;
        if (beforeItems >= args.limit) break;
        await scrollPage(page);
        await page.waitForTimeout(3500);
        const after = parseResponses(responses, query).items.length;
        log(`Scroll hal ${i + 1}: items ${beforeItems} -> ${after}`);
        if (after === beforeItems) {
          idleRounds++;
          if (idleRounds >= 2) { log('Tidak ada item baru, berhenti scroll.'); break; }
        } else {
          idleRounds = 0;
        }
      }
    } catch (e) {
      log(`runOnce error: ${String(e.message || e).slice(0, 160)}`);
    } finally {
      try { if (page) { await page.close(); } } catch (_) { /* ignore */ }
      try { await context.close(); } catch (_) { /* ignore */ }
    }

    return { responses, blocked };
  }

  function printHuman(results) {
    const sep = '-'.repeat(60);
    results.forEach((v, i) => {
      const t = v.creator_time ? new Date(v.creator_time) : null;
      console.log(`\n#${i + 1} ${sep}`);
      console.log(`Author/Username Creator: ${v.author ? '@' + v.author : '-'}`);
      console.log(`author url/tautan profil: ${v.author_url || '-'}`);
      console.log(`Creator Time/Tanggal publikasi: ${t ? t.toISOString() : '-'}`);
      console.log(`Tittle/deskripsi/caption: ${v.title || '-'}`);
      console.log(`Play Count/Jumlah penayangan: ${v.play_count}`);
      console.log(`Like Count/jumlah like: ${v.like_count}`);
      console.log(`Comment Count/jumlah komen: ${v.comment_count}`);
      console.log(`Share Count/Jumlah dibagikan: ${v.share_count}`);
      console.log(`Duration/durasi video: ${v.duration ? v.duration + ' detik' : '-'}`);
      console.log(`Musik/informasi musik (jika tersedia): ${v.music ? `${v.music.title} — ${v.music.author}` : '-'}${v.music && v.music.url ? ` (${v.music.url})` : ''}`);
      console.log(`hashtags/hastag yg digunakan: ${v.hashtags.length ? v.hashtags.map(h => '#' + h).join(' ') : '-'}`);
      console.log(`Video url/Tautan video: ${v.video_url}`);
      console.log('');
      console.log(`Cover/Thumbnail: ${v.cover || '-'}`);
      console.log(`Video ID/ID unik video: ${v.video_id}`);
    });
  }

  async function main(argvRaw) {
    const args = parseArgs(argvRaw);
    if (args.help || args.query.length === 0) {
      printHelp();
      process.exit(args.help ? 0 : 1);
    }
    const query = args.query.join(' ').trim();
    if (!query) {
      console.error('Query kosong. Contoh: node pantok-scrapers.js tiktoksearch "kucing lucu" --limit 12');
      process.exit(1);
    }

    const log = (m) => { if (!args.json) console.error('[info]', m); };

    let browser;
    const started = Date.now();
    try {
      browser = await launchBrowser(args.showBrowser);
    } catch (e) {
      const msg = String(e.message || e);
      console.error('[error] Gagal menjalankan browser Chromium/Chrome.');
      console.error('[error] Detail:', msg.split('\n')[0].slice(0, 300));
      console.error('[error] Solusi:');
      console.error('        1) Termux:   pkg install chromium  lalu jalankan:  CHROME_PATH=$PREFIX/bin/chromium-browser node pantok-scrapers.js tiktoksearch "<query>"');
      console.error('        2) Ubuntu:   sudo apt install chromium-browser');
      console.error('        3) Windows:  sertakan path chrome.exe, mis:  CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" node pantok-scrapers.js tiktoksearch "<query>"');
      console.error('        4) Atau install browser Playwright: npx playwright install chromium');
      process.exit(1);
    }

    log(`Browser: ${browser.version() || 'chromium'}`);

    const tries = [1, 2];
    let scanned = { responses: [], blocked: false };
    try {
      for (const t of tries) {
        scanned = await runOnce(browser, args, query, log);
        const parsed = parseResponses(scanned.responses, query);
        log(`Percobaan ${t}: respon API=${scanned.responses.length}, video unik=${parsed.items.length}${scanned.blocked ? ' (terdeteksi halaman verifikasi)' : ''}`);
        if (parsed.items.length > 0) break;
        if (scanned.blocked) { log('Halaman verifikasi muncul, mencoba ulang...'); await sleepShared(5000); }
        else await sleepShared(3000);
      }
    } finally {
      try { await browser.close(); } catch (_) { /* ignore */ }
    }

    const { items, hasMore } = parseResponses(scanned.responses, query);
    if (items.length === 0) {
      console.error('[error] Tidak ada data yang berhasil diambil.');
      console.error('[error] Kemungkinan: koneksi lambat, IP diblokir/batas rate TikTok, atau query tanpa hasil. Coba lagi, ganti query, atau naikkan --timeout.');
      process.exit(1);
    }
    if (items.length < args.limit) {
      log(`Mendapat ${items.length} dari target ${args.limit}${hasMore ? '' : ' (tidak ada halaman lagi)'}`);
    }

    const results = items.slice(0, args.limit);
    const payload = {
      query,
      source: `https://www.tiktok.com/search?q=${encodeURIComponent(query)}`,
      scraped_at: new Date().toISOString(),
      count: results.length,
      results,
    };

    if (args.json) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      printHuman(results);
    }

    const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'search';
    const outPath = args.out || path.join('results', `tiktok_${slug}.json`);
    try {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
      console.error(`[ok] Total ${results.length} video. JSON tersimpan di: ${outPath} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    } catch (e) {
      console.error('[warn] Gagal menyimpan file JSON:', String(e.message || e).slice(0, 120));
    }
  }

  return { main };
})();

/* ============================================================================
 * MODULE 2: ttstalk  (ex scrape-ttstalk.js)
 * ========================================================================= */
const ModTtStalk = (() => {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';
  const GLOBAL_TIMEOUT_MS = 420000;
  const ENRICH_CONCURRENCY = Math.max(1, Math.min(3, Number(process.env.TTSTALK_CONCURRENCY) || 2));
  const MAX_NAME_RESULTS = 10;
  const COOKIE_FILE = path.join(os.tmpdir(), 'pantok_ttstalk_cookies.json');

  const DEBUG = !!process.env.TTSTALK_DEBUG;
  const dbg = (...a) => { if (DEBUG) console.error('[debug]', ...a); };

  function findChromiumExe() {
    const candidates = [
      process.env.TTSTALK_CHROME_PATH,
      process.env.CHROME_PATH,
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/snap/bin/chromium',
      path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux-arm64', 'chrome'),
      path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux', 'chrome'),
      '/data/data/com.termux/files/usr/bin/chromium-browser',
      '/data/data/com.termux/files/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ].filter(Boolean);
    for (const p of candidates) {
      try { if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; } catch (e) {}
    }
    try { return getChromium().executablePath(); } catch (e) {}
    return null;
  }

  function fail(message, extra) {
    const out = Object.assign({ status: 'gagal/error', message }, extra || {});
    console.log(JSON.stringify(out, null, 2));
    process.exit(1);
  }

  function num(v) {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function pickStats(userInfo) {
    if (!userInfo) return {};
    const a = userInfo.stats || {};
    const b = userInfo.statsV2 || {};
    if (Number.isFinite(num(a.followerCount))) return a;
    return b;
  }

  function mapFromUserData(user, stats) {
    const uniqueId = user && user.uniqueId ? user.uniqueId : null;
    const s = stats || {};
    let avatar = null;
    if (user && user.avatarLarger) avatar = user.avatarLarger;
    else if (user && user.avatarMedium) avatar = user.avatarMedium;
    else if (user && user.avatarThumb && user.avatarThumb.url_list && user.avatarThumb.url_list.length) avatar = user.avatarThumb.url_list[0];
    return {
      profile: avatar,
      name: user && user.nickname !== undefined && user.nickname !== null ? user.nickname : null,
      username: uniqueId ? '@' + uniqueId : null,
      verified: user ? (user.verified ? 'Ya' : 'Tidak') : null,
      private: user && user.privateAccount !== undefined && user.privateAccount !== null ? (user.privateAccount ? 'Ya' : 'Tidak') : null,
      followers: num(s.followerCount),
      following: num(s.followingCount),
      likes: num(s.heartCount != null ? s.heartCount : s.heart),
      videos: num(s.videoCount),
      bio: user && user.signature !== undefined && user.signature !== null ? user.signature : null,
      profile_url: uniqueId ? 'https://www.tiktok.com/@' + uniqueId : null,
      user_id: user && user.id ? user.id : null,
    };
  }

  function mapFromSearchUser(info) {
    const uid = info.uid || null;
    const uniqueId = info.unique_id || null;
    const verifyStr = info.custom_verify || '';
    let avatar = null;
    if (info.avatar_thumb && Array.isArray(info.avatar_thumb.url_list) && info.avatar_thumb.url_list.length) {
      const list = info.avatar_thumb.url_list;
      const jpeg = list.filter((u) => u.indexOf('.jpeg') > -1);
      avatar = (jpeg.length ? jpeg[jpeg.length - 1] : list[list.length - 1]) || null;
    }
    return {
      profile: avatar,
      name: info.nickname || null,
      username: uniqueId ? '@' + uniqueId : null,
      verified: verifyStr ? 'Ya' : 'Tidak',
      private: null,
      followers: num(info.follower_count),
      following: null,
      likes: num(info.total_favorited),
      videos: null,
      bio: info.signature || null,
      profile_url: uniqueId ? 'https://www.tiktok.com/@' + uniqueId : null,
      user_id: uid,
    };
  }

  function mergeAccounts(primary, fallback) {
    const out = Object.assign({}, primary);
    if (fallback) {
      for (const k of Object.keys(out)) {
        if (out[k] === null && fallback[k] !== null && fallback[k] !== undefined) out[k] = fallback[k];
      }
    }
    return out;
  }

  function extractUserData(json) {
    const scope = json && json.__DEFAULT_SCOPE__;
    const detail = scope && scope['webapp.user-detail'];
    if (!detail) return { statusCode: null, statusMsg: null, userInfo: null };
    return { statusCode: detail.statusCode, statusMsg: detail.statusMsg, userInfo: detail.userInfo || null };
  }

  async function makeLaunch() {
    const chromium = getChromium();
    const exe = findChromiumExe();
    if (!exe) fail('Executable Chromium/Chrome tidak ditemukan. Install Chromium (Termux: pkg install chromium) atau set TTSTALK_CHROME_PATH.');
    const browser = await chromium.launch({
      executablePath: exe,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled'],
    });
    const contextOpts = {
      userAgent: UA,
      viewport: { width: 1280, height: 850 },
      locale: 'en-US',
      timezoneId: 'Asia/Jakarta',
    };
    if (fs.existsSync(COOKIE_FILE)) {
      try { contextOpts.storageState = COOKIE_FILE; } catch (e) {}
    }
    const context = await browser.newContext(contextOpts);
    await context.route('**/*', (route) => {
      const type = route.request().resourceType();
      if (type === 'image' || type === 'media' || type === 'font') return route.abort();
      return route.continue();
    });
    return { browser, context };
  }

  async function saveCookies(context, force) {
    try {
      if (force || !fs.existsSync(COOKIE_FILE)) {
        const state = await context.storageState();
        fs.writeFileSync(COOKIE_FILE, JSON.stringify(state));
      }
    } catch (e) {}
  }

  async function waitForUniversal(page, timeoutMs) {
    let data = null;
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      data = await page.evaluate(() => {
        const s = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
        if (!s) return null;
        try { return JSON.parse(s.textContent); } catch (e) { return { __parse_error: true }; }
      }).catch(() => null);
      if (data && !data.__parse_error) return data;
      if (Date.now() > deadline) return data;
      await sleepShared(1000);
    }
  }

  async function fetchProfilePage(context, username, attempts) {
    try {
      for (let i = 1; i <= attempts; i++) {
        const page = await context.newPage();
        try {
          await page.goto('https://www.tiktok.com/@' + encodeURIComponent(username), { waitUntil: 'commit', timeout: 40000 });
        } catch (e) {
          dbg('goto err (attempt ' + i + '):', e.message.slice(0, 100));
        }
        const data = await waitForUniversal(page, 40000);
        const ext = data ? extractUserData(data) : null;
        await page.close().catch(() => {});
        dbg('profile', username, 'attempt', i, 'ext=', ext ? { sc: ext.statusCode, hasInfo: !!ext.userInfo, msg: ext.statusMsg } : null);
        if (ext && ext.userInfo && ext.statusCode === 0) {
          await saveCookies(context, false);
          return { ok: true, userInfo: ext.userInfo };
        }
        if (ext && ext.statusCode !== null && ext.statusCode !== 0) {
          return { ok: false, notFound: true, statusCode: ext.statusCode, statusMsg: ext.statusMsg || '' };
        }
        await sleepShared(1500);
      }
    } catch (e) {
      dbg('fetchProfilePage context error:', e.message.slice(0, 100));
    }
    return { ok: false, notFound: false };
  }

  async function searchUsers(context, keyword, need) {
    const page = await context.newPage();
    const payloads = [];
    page.on('response', (resp) => {
      if (/\/api\/search\/user\/full\//.test(resp.url())) {
        resp.json().then((j) => {
          if (j && Array.isArray(j.user_list)) payloads.push(j);
        }).catch(() => {});
      }
    });

    let loaded = false;
    for (let attempt = 1; attempt <= 3 && !loaded; attempt++) {
      try {
        await page.goto('https://www.tiktok.com/search/user?q=' + encodeURIComponent(keyword), { waitUntil: 'commit', timeout: 40000 });
      } catch (e) {
        dbg('search goto err (attempt ' + attempt + '):', e.message.slice(0, 100));
      }
      for (let i = 0; i < 45 && payloads.length === 0; i++) await sleepShared(1000);
      if (payloads.length > 0) loaded = true;
      else if (attempt < 3) {
        try { await page.reload({ waitUntil: 'commit', timeout: 40000 }); } catch (e) {}
      }
    }
    if (!loaded) {
      await page.close().catch(() => {});
      return { ok: false, reason: 'Halaman pencarian gagal dimuat (kemungkinan WAF TikTok, koneksi lambat, atau tidak tersedia di region)' };
    }
    await saveCookies(context, false);

    const seen = new Map();
    const collect = () => {
      for (const p of payloads) {
        for (const item of p.user_list || []) {
          const info = item.user_info || item.user;
          const id = info && (info.uid || info.sec_uid);
          if (!id) continue;
          if (!seen.has(id)) seen.set(id, info);
        }
      }
    };
    collect();

    let lastHasMore = payloads.length ? payloads[payloads.length - 1].has_more : 1;
    for (let scroll = 0; scroll < 10 && seen.size < need && lastHasMore !== 0; scroll++) {
      const before = seen.size;
      try {
        await page.mouse.wheel(0, 2500);
        await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); });
      } catch (e) {}
      for (let i = 0; i < 8 && seen.size === before; i++) {
        await sleepShared(1000);
        collect();
        if (payloads.length) lastHasMore = payloads[payloads.length - 1].has_more;
      }
      collect();
      if (payloads.length) lastHasMore = payloads[payloads.length - 1].has_more;
    }

    const users = Array.from(seen.values()).slice(0, need);
    await page.close().catch(() => {});
    return { ok: true, users };
  }

  async function enrichTargets(launchState, targets) {
    const out = new Array(targets.length).fill(null);
    const browsers = [launchState.browser];
    let current = launchState;
    let ctxDead = false;
    let idx = 0;

    const markDead = () => { ctxDead = true; };
    current.context.on('close', markDead);
    current.browser.on('disconnected', markDead);

    while (idx < targets.length) {
      ctxDead = false;
      const worker = async () => {
        for (;;) {
          if (ctxDead) return 'DEAD';
          const my = idx++;
          if (my >= targets.length) return;
          if (out[my] !== null) continue;
          const t = targets[my];
          let res = null;
          try {
            if (t.username) res = await fetchProfilePage(current.context, t.username, 2);
          } catch (e) {
            markDead();
          }
          if (res && res.ok) {
            out[my] = mergeAccounts(mapFromUserData(res.userInfo.user, pickStats(res.userInfo)), t.searchMap);
          } else if (!ctxDead) {
            out[my] = t.searchMap;
          }
          if (ctxDead && out[my] === null) idx = Math.min(idx, my);
          if (ctxDead) return 'DEAD';
        }
      };
      const n = Math.min(ENRICH_CONCURRENCY, targets.length - idx);
      const states = await Promise.all(Array.from({ length: Math.max(1, n) }, () => worker()));
      if (states.every((s) => s !== 'DEAD') || idx >= targets.length) break;
      if (idx < targets.length && ctxDead) {
        dbg('context/browser musnah, re-launch baru untuk sisa', targets.length - idx, 'akun');
        const rel = await makeLaunch();
        browsers.push(rel.browser);
        rel.context.on('close', markDead);
        rel.browser.on('disconnected', markDead);
        current = rel;
        ctxDead = false;
      }
    }

    return { browsers, results: out.map((v, i) => v || (targets[i] ? targets[i].searchMap : null)) };
  }

  async function closeAll(browsers) {
    for (const b of browsers) { try { await b.close(); } catch (e) {} }
  }

  function parseArg(argv) {
    const args = argv.filter((a) => a.trim() !== '');
    if (args.length === 0) return { valid: false, error: 'Query tidak boleh kosong. Contoh: node pantok-scrapers.js ttstalk "razeerh eduvibe" atau "@razeerh.edukasi"' };
    if (args.length > 1) return { valid: false, error: 'Gunakan satu query saja (diapit tanda kutip). Contoh: node pantok-scrapers.js ttstalk "razeerh eduvibe"' };
    const raw = args[0].trim().replace(/^["'`]+|["'`]+$/g, '').trim();
    if (!raw) return { valid: false, error: 'Query tidak valid.' };
    if (raw.charAt(0) === '@') {
      const uname = raw.slice(1).trim();
      if (!/^[A-Za-z0-9._]{1,35}$/.test(uname)) return { valid: false, error: 'Format username tidak valid: ' + raw + ' (hanya huruf, angka, titik, underscore)' };
      return { valid: true, mode: 'username', username: uname.toLowerCase() };
    }
    if (raw.length < 2 || raw.length > 100) return { valid: false, error: 'Query pencarian nama terlalu pendek atau terlalu panjang.' };
    return { valid: true, mode: 'name', keyword: raw };
  }

  async function main(argv) {
    const parsed = parseArg(argv);
    if (!parsed.valid) fail(parsed.error);

    const watchdog = setTimeout(() => fail('Timeout global: proses melebihi ' + GLOBAL_TIMEOUT_MS / 1000 + ' detik'), GLOBAL_TIMEOUT_MS);
    watchdog.unref();

    const browsersAll = [];
    try {
      const launch = await makeLaunch();
      browsersAll.push(launch.browser);

      if (parsed.mode === 'username') {
        const res = await fetchProfilePage(launch.context, parsed.username, 3);
        if (!res.ok) {
          if (res.notFound) fail('Akun @' + parsed.username + ' tidak ditemukan (' + (res.statusMsg ? res.statusMsg : 'statusCode ' + res.statusCode) + ')');
          fail('Gagal mengambil profil @' + parsed.username);
        }
        const acc = mapFromUserData(res.userInfo.user, pickStats(res.userInfo));
        clearTimeout(watchdog);
        await closeAll(browsersAll);
        console.log(JSON.stringify({ status: 'sukses', mode: 'username', count: 1, results: [acc] }, null, 2));
        process.exit(0);
      }

      const search = await searchUsers(launch.context, parsed.keyword, MAX_NAME_RESULTS);
      if (!search.ok) {
        clearTimeout(watchdog);
        await closeAll(browsersAll);
        fail(search.reason);
      }
      if (search.users.length === 0) {
        clearTimeout(watchdog);
        await closeAll(browsersAll);
        fail('Tidak ditemukan akun untuk "' + parsed.keyword + '"');
      }
      const targets = search.users.map((info) => ({ username: info.unique_id || null, searchMap: mapFromSearchUser(info) }));
      let results = (await enrichTargets(launch, targets)).results;
      results = results.filter((r) => r && r.username);
      const outPayload = { status: 'sukses', mode: 'name', query: parsed.keyword, count: results.length, results };
      if (results.length < MAX_NAME_RESULTS) outPayload.note = 'Hanya ditemukan ' + results.length + ' akun';
      clearTimeout(watchdog);
      await closeAll(browsersAll);
      console.log(JSON.stringify(outPayload, null, 2));
      process.exit(0);
    } catch (e) {
      await closeAll(browsersAll);
      fail('Gagal: ' + (e && e.message ? e.message : String(e)));
    }
  }

  return { main };
})();

/* ============================================================================
 * MODULE 3: comments  (ex tiktok-comments.js — tik.ninja API)
 * ========================================================================= */
const ModComments = (() => {
  const TOKEN = 'c6b5ed8ac047b408dee0a0702cda07c37b6b27eae55e185f114c8ec5fc80adf4';
  const SEED = 'd57ea19a58675e5101470f3e2982e026a4c24fdbbf8b988762623804ffdc7183';
  const API_URL = 'https://tik.ninja/api.php';
  const COMMENT_COUNT = 20;
  const GLOBAL_TIMEOUT = 60000;

  const DEBUG = !!process.env.TTC_DEBUG;
  const dbg = (...a) => { if (DEBUG) console.error('[debug]', ...a); };

  function fail(message, extra) {
    const out = Object.assign({ status: 'gagal/error', message }, extra || {});
    console.log(JSON.stringify(out, null, 2));
    process.exit(1);
  }

  function fmt(n) {
    n = parseInt(n, 10) || 0;
    if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(n);
  }

  function fmtDate(ts) {
    if (!ts) return null;
    return new Date(parseInt(ts, 10) * 1000).toISOString().slice(0, 10);
  }

  function makeJsToken(action) {
    const bucket = Math.floor(Date.now() / 30000);
    const raw = `${SEED}:${TOKEN}:${bucket}:${action}:tik.ninja`;
    const token = crypto.createHash('sha256').update(raw).digest('hex');
    return { token, bucket: String(bucket) };
  }

  async function decryptEnvelope(payload) {
    if (!payload || payload._t !== 'p') return payload;
    const keyRaw = `${SEED}:${TOKEN}:response:tik.ninja`;
    const keyHash = crypto.createHash('sha256').update(keyRaw).digest();
    const iv = Buffer.from(payload._i, 'base64');
    const data = Buffer.from(payload._d, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-cbc', keyHash, iv);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8'));
  }

  async function api(action, params = {}) {
    const { token, bucket } = makeJsToken(action);
    const payload = {
      ...params,
      action,
      hp: '',
      js_token: token,
      js_bucket: bucket,
      __client_build: 'js-token-body-v3',
    };
    dbg('→', action, params);
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Token': TOKEN,
        'X-JS-Token': token,
        'X-JS-Bucket': bucket,
        'X-Client-Build': 'js-token-body-v3',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) fail(`HTTP ${res.status} dari API`);
    let data = await res.json();
    data = await decryptEnvelope(data);
    dbg('←', action, JSON.stringify(data).slice(0, 120));
    if (data.error) fail(data.error);
    return data.data;
  }

  function mapPost(p) {
    return {
      video_id: p.id || p.video_id || null,
      author: p.author ? '@' + p.author.unique_id : null,
      caption: p.title || null,
      play_count: fmt(p.play_count),
      like_count: fmt(p.digg_count),
      comment_count: fmt(p.comment_count),
      share_count: fmt(p.share_count),
      created_at: fmtDate(p.create_time),
    };
  }

  function mapComment(c) {
    return {
      comment_id: c.cid || c.id || null,
      user: c.user ? '@' + c.user.unique_id : null,
      text: c.text || null,
      likes: fmt(c.digg_count),
      reply_count: parseInt(c.reply_total, 10) || 0,
      created_at: fmtDate(c.create_time),
    };
  }

  function mapReply(c) {
    return {
      reply_id: c.cid || c.id || null,
      user: c.user ? '@' + c.user.unique_id : null,
      text: c.text || null,
      likes: fmt(c.digg_count),
      created_at: fmtDate(c.create_time),
    };
  }

  async function getPost(urlOrId) {
    dbg('getPost', urlOrId);
    return api('get_post', { url_or_id: urlOrId });
  }

  async function getAllComments(videoId) {
    const comments = [];
    let cursor = 0;
    let hasMore = true;
    while (hasMore) {
      const data = await api('get_comments', { video_id: videoId, cursor, count: COMMENT_COUNT });
      const batch = data.comments || [];
      comments.push(...batch);
      cursor = data.cursor || 0;
      hasMore = !!data.hasMore && batch.length > 0;
      dbg('comments fetched:', comments.length, 'hasMore:', hasMore);
    }
    return comments;
  }

  async function getReplies(videoId, commentId) {
    const replies = [];
    let cursor = 0;
    let hasMore = true;
    while (hasMore) {
      const data = await api('get_comment_replies', { video_id: videoId, comment_id: commentId, cursor, count: COMMENT_COUNT });
      const batch = data.comments || [];
      replies.push(...batch);
      cursor = data.cursor || 0;
      hasMore = !!data.hasMore && batch.length > 0;
    }
    return replies;
  }

  function parseArg(argv) {
    const args = argv.filter((a) => a.trim() !== '');
    if (!args.length) return { valid: false, error: 'URL atau video ID wajib diisi.\nContoh: node pantok-scrapers.js comments "https://www.tiktok.com/@user/video/123"' };

    let withReplies = false;
    let input = null;
    for (const a of args) {
      if (a === '--replies') { withReplies = true; continue; }
      input = a;
    }
    if (!input) return { valid: false, error: 'Input tidak ditemukan.' };

    const isVideoUrl = /tiktok\.com\/@[^/]+\/(video|photo)\/\d+/.test(input)
      || /^https?:\/\/(vm|vt)\.tiktok\.com\//.test(input)
      || /^https?:\/\/www\.tiktok\.com\/t\//.test(input);
    const isVideoId = /^\d{15,25}$/.test(input);
    if (!isVideoUrl && !isVideoId) return { valid: false, error: 'Input harus berupa URL video TikTok atau video ID (15–25 digit).' };

    return { valid: true, input, withReplies };
  }

  async function main(argv) {
    const parsed = parseArg(argv);
    if (!parsed.valid) fail(parsed.error);

    const watchdog = setTimeout(() => fail('Timeout: proses melebihi ' + GLOBAL_TIMEOUT / 1000 + ' detik'), GLOBAL_TIMEOUT);
    watchdog.unref();

    try {
      const postRaw = await getPost(parsed.input);
      const post = mapPost(postRaw);
      const videoId = postRaw.id || postRaw.video_id;
      if (!videoId) fail('Video ID tidak ditemukan dari respons API.');

      const commentCount = parseInt(postRaw.comment_count, 10) || 0;
      if (commentCount === 0) {
        clearTimeout(watchdog);
        console.log(JSON.stringify({ status: 'sukses', post, comments: [], total_fetched: 0 }, null, 2));
        process.exit(0);
      }

      const rawComments = await getAllComments(videoId);
      const comments = [];
      for (const c of rawComments) {
        const mapped = mapComment(c);
        if (parsed.withReplies && mapped.reply_count > 0) {
          const rawReplies = await getReplies(videoId, c.cid || c.id);
          mapped.replies = rawReplies.map(mapReply);
        }
        comments.push(mapped);
      }

      clearTimeout(watchdog);
      console.log(JSON.stringify({
        status: 'sukses',
        post,
        total_fetched: comments.length,
        with_replies: parsed.withReplies,
        comments,
      }, null, 2));
      process.exit(0);
    } catch (e) {
      clearTimeout(watchdog);
      fail('Gagal: ' + (e && e.message ? e.message : String(e)));
    }
  }

  return { main };
})();

/* ============================================================================
 * MODULE 4: getdl  (ex scrape-getdl.js — getdl.space API)
 * ========================================================================= */
const ModGetdl = (() => {
  const SITE = 'https://getdl.space';
  const HOME = `${SITE}/en`;
  const API_SESSION = `${SITE}/api/session`;
  const API_DOWNLOAD = `${SITE}/api/download`;
  const UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

  function usage(code) {
    const txt = [
      'Penggunaan:',
      '  node pantok-scrapers.js getdl "<url-konten>" [opsi]',
      '',
      'Contoh:',
      '  node pantok-scrapers.js getdl "https://www.youtube.com/watch?v=dQw4w9WgXcQ"',
      '  node pantok-scrapers.js getdl "https://soundcloud.com/forss/flickermood" --out hasil.json',
      '  node pantok-scrapers.js getdl "https://www.facebook.com/watch/?v=10155462771873409" --no-size',
      '',
      'Opsi:',
      '  --out <file>     simpan JSON ke file',
      '  --no-size        lewati probe ukuran file (HEAD request)',
      '  --no-site        lewati scrape halaman utama GetDL',
      '  --timeout <ms>   timeout resolve (default 60000)',
      '  --retries <n>    retry saat rate limit/network error (default 3)',
      '  --compact        JSON satu baris',
      '  --help           bantuan ini',
    ].join('\n');
    console.error(txt);
    process.exit(code);
  }

  function parseArgs(argv) {
    const opts = { url: null, out: null, size: true, site: true, timeout: 60000, retries: 3, compact: false };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--help' || a === '-h') usage(0);
      else if (a === '--out') opts.out = argv[++i];
      else if (a === '--no-size') opts.size = false;
      else if (a === '--no-site') opts.site = false;
      else if (a === '--compact') opts.compact = true;
      else if (a === '--timeout') opts.timeout = parseInt(argv[++i], 10) || opts.timeout;
      else if (a === '--retries') opts.retries = Math.max(0, parseInt(argv[++i], 10) || 0);
      else if (a.startsWith('--')) { console.error(`Opsi tidak dikenal: ${a}`); usage(2); }
      else if (!opts.url) opts.url = a;
      else { console.error('Hanya satu URL konten yang boleh diberikan.'); usage(2); }
    }
    if (!opts.url) usage(2);
    try {
      const u = new URL(opts.url);
      if (!/^https?:$/.test(u.protocol)) throw new Error('protokol');
    } catch {
      console.error(`URL tidak valid: ${opts.url}`);
      usage(2);
    }
    return opts;
  }

  function humanSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return null;
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0, n = bytes;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function normalizeUrl(u) {
    if (typeof u !== 'string' || !u) return u;
    let s = u.replace(/\\u002f/gi, '/').replace(/\\\//g, '/');
    if (s !== u) s = s.trim();
    return s;
  }

  const PLATFORM_PATTERNS = {
    tiktok: /tiktok\.com/i,
    douyin: /(?:^|\/\/)(?:[\w-]+\.)*douyin\.com(?:\/|$)/i,
    instagram: /instagram\.com/i,
    facebook: /facebook\.com|fb\.watch/i,
    youtube: /youtube\.com|youtu\.be/i,
    twitter: /twitter\.com|x\.com/i,
    threads: /threads\.net/i,
    capcut: /capcut\.com/i,
    spotify: /spotify\.com/i,
    soundcloud: /soundcloud\.com/i,
    pinterest: /(?:www\.)?pinterest\.(?:com|co\.uk|ca|de|fr|jp)/i,
    bilibili: /(?:www\.)?bilibili\.(?:tv|com)/i,
    snapchat: /snapchat\.com/i,
    pixiv: /pixiv\.net/i,
  };

  function detectPlatform(url) {
    for (const [id, re] of Object.entries(PLATFORM_PATTERNS)) {
      if (re.test(url)) return id;
    }
    return null;
  }

  function makeClient() {
    const axios = getAxios();
    return axios.create({
      timeout: 25000,
      maxRedirects: 5,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
      },
    });
  }

  function errMessage(err) {
    if (!err) return 'unknown error';
    if (err.response && err.response.data && err.response.data.error) return err.response.data.error;
    if (err.code === 'ECONNABORTED') return 'Request timeout';
    return err.message || String(err);
  }

  async function scrapeSite(client) {
    const cheerio = getCheerio();
    const empty = {
      site_name: 'GetDL', site_url: SITE, site_description: null,
      supported_platforms: [], supported_features_jsonld: [], faq: [],
    };
    try {
      const { data: html } = await client.get(HOME, { timeout: 20000 });
      const $ = cheerio.load(html);

      const siteName =
        ($('header a span.font-display').first().text() || '').trim() ||
        ($('header a').first().text() || '').trim() || 'GetDL';
      const siteDescription =
        $('meta[name="description"]').attr('content') ||
        $('meta[property="og:description"]').attr('content') || null;

      const platforms = [];
      $('section').each((_, sec) => {
        const label = $(sec).find('p').first().text().trim().toLowerCase();
        if (label !== 'works with') return;
        $(sec).find('div').each((__, div) => {
          const $d = $(div);
          const name = $d.find('span.text-sm.font-medium').first().text().trim();
          if (name && !platforms.some((p) => p.name === name)) platforms.push({ name });
        });
      });

      const features = [];
      const faq = [];
      $('script[type="application/ld+json"]').each((_, el) => {
        let j;
        try { j = JSON.parse($(el).text()); } catch { return; }
        if (!j || typeof j !== 'object') return;
        if (j['@type'] === 'WebApplication' && Array.isArray(j.featureList)) features.push(...j.featureList);
        if (j['@type'] === 'FAQPage' && Array.isArray(j.mainEntity)) {
          for (const q of j.mainEntity) {
            if (q && q.name) faq.push({ question: q.name, answer: (q.acceptedAnswer && q.acceptedAnswer.text) || null });
          }
        }
      });

      const finalPlatforms = platforms.length > 0
        ? platforms
        : features.map((f) => ({ name: String(f).replace(/\s*downloader\s*$/i, '') }));

      return {
        site_name: siteName, site_url: SITE, site_description: siteDescription,
        supported_platforms: finalPlatforms, supported_features_jsonld: features, faq,
        _warning: finalPlatforms.length ? undefined : 'platform_list_empty',
      };
    } catch (err) {
      return { ...empty, _warning: `site_scrape_failed: ${errMessage(err)}` };
    }
  }

  async function createSession(client) {
    const res = await client.get(API_SESSION, { timeout: 15000, headers: { Referer: `${HOME}`, Origin: SITE } });
    const body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    if (!body || !body.success || !body.sessionId) {
      const e = new Error('Gagal membuat sesi di getdl.space');
      e.code = 'SESSION_CREATE_FAILED';
      throw e;
    }
    const setCookie = res.headers['set-cookie'] || [];
    const raw = setCookie.find((c) => /^getdl_sid=/i.test(c)) || '';
    const cookie = raw.split(';')[0];
    if (!cookie) {
      const e = new Error('Cookie getdl_sid tidak diterima dari server');
      e.code = 'NO_COOKIE';
      throw e;
    }
    return { sessionId: body.sessionId, cookie };
  }

  async function resolveContent(client, targetUrl, session, opts, sessionRef) {
    const delays = [8000, 15000, 25000];
    let lastError = null;

    for (let attempt = 0; attempt <= opts.retries; attempt++) {
      try {
        const res = await client.post(
          API_DOWNLOAD,
          { url: targetUrl, sessionId: session.sessionId },
          {
            timeout: opts.timeout,
            validateStatus: () => true,
            headers: { 'Content-Type': 'application/json', Origin: SITE, Referer: `${HOME}`, Cookie: session.cookie },
          }
        );
        let body = res.data;
        if (typeof body === 'string') {
          try { body = JSON.parse(body); } catch { body = null; }
        }

        if (body && body.success && body.data) return { body, session };

        const code = (body && body.code) || `HTTP_${res.status}`;

        if (code === 'SESSION_REQUIRED' && sessionRef.refreshed < 2) {
          sessionRef.refreshed++;
          session = await createSession(client);
          sessionRef.session = session;
          attempt--;
          continue;
        }

        if (code === 'RATE_LIMITED' && attempt < opts.retries) {
          const wait = delays[Math.min(attempt, delays.length - 1)];
          lastError = { code, message: (body && body.error) || 'Rate limited', http_status: res.status };
          await sleepShared(wait);
          continue;
        }

        if ((code === 'RESOLVE_FAILED' || res.status >= 500) && attempt < opts.retries && attempt < 1) {
          lastError = { code, message: (body && body.error) || 'Resolve failed', http_status: res.status };
          await sleepShared(4000);
          continue;
        }

        return {
          body, session,
          fatal: { code, message: (body && body.error) || `Permintaan gagal (HTTP ${res.status})`, http_status: res.status },
        };
      } catch (err) {
        const transient = ['ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'EPIPE'].includes(err.code);
        lastError = { code: err.code || 'NETWORK_ERROR', message: errMessage(err) };
        if (attempt < opts.retries && transient) {
          await sleepShared([2000, 5000, 10000][Math.min(attempt, 2)]);
          continue;
        }
        return { fatal: { code: lastError.code, message: lastError.message } };
      }
    }
    return { fatal: lastError || { code: 'UNKNOWN', message: 'Gagal total' } };
  }

  const NON_MEDIA_TYPE = /mpegurl|application\/x-mpegurl|text\/|application\/json|application\/xml|image\/svg/i;

  function headInfo(headers) {
    const len = parseInt(headers['content-length'], 10);
    return {
      content_type: String(headers['content-type'] || '').split(';')[0].trim() || null,
      bytes: Number.isFinite(len) && len > 0 ? len : null,
      content_range: String(headers['content-range'] || ''),
    };
  }

  function usableSize(info) {
    if (!info || !info.bytes || info.bytes <= 0) return false;
    if (info.content_type && NON_MEDIA_TYPE.test(info.content_type)) return false;
    return true;
  }

  async function probeMedia(client, url) {
    const out = { file_size_bytes: null, content_type: null };
    if (!url) return out;

    try {
      const res = await client.head(url, {
        timeout: 8000, maxRedirects: 5,
        headers: { Referer: `${HOME}`, Origin: SITE, Accept: '*/*' },
        validateStatus: (s) => s >= 200 && s < 400,
      });
      const info = headInfo(res.headers);
      out.content_type = info.content_type;
      if (usableSize(info)) { out.file_size_bytes = info.bytes; return out; }
    } catch { /* lanjut ke fallback */ }

    try {
      const res = await client.get(url, {
        timeout: 8000, maxRedirects: 5, responseType: 'stream',
        headers: { Referer: `${HOME}`, Origin: SITE, Range: 'bytes=0-0', Accept: '*/*' },
        validateStatus: (s) => s >= 200 && s < 400,
      });
      if (res.data && typeof res.data.destroy === 'function') res.data.destroy();
      const info = headInfo(res.headers);
      if (!out.content_type) out.content_type = info.content_type;

      const m = /\/(\d+)\s*$/.exec(info.content_range);
      if (m && !NON_MEDIA_TYPE.test(info.content_type || '')) {
        const total = parseInt(m[1], 10);
        if (Number.isFinite(total) && total > 1) out.file_size_bytes = total;
      } else if (usableSize(info) && !/^bytes 0-0\//.test(info.content_range)) {
        out.file_size_bytes = info.bytes;
      }
    } catch { /* abaikan */ }
    return out;
  }

  async function enrichMedia(client, downloads, concurrency = 5) {
    const results = new Array(downloads.length).fill(null);
    let idx = 0;
    const worker = async () => {
      while (idx < downloads.length) {
        const i = idx++;
        results[i] = await probeMedia(client, normalizeUrl(downloads[i].url));
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, downloads.length) }, worker));
    return results;
  }

  function normalizeAuthor(author) {
    if (!author) return null;
    if (typeof author === 'string') return { name: author, username: null, avatar: null };
    return {
      name: author.name || author.username || null,
      username: author.username || null,
      avatar: normalizeUrl(author.avatar || author.image || author.profile_pic) || null,
    };
  }

  function sizeFromLabel(label) {
    if (typeof label !== 'string') return null;
    const m = /(?:^|[\s\-–(])\s*(\d+(?:\.\d+)?)\s*(KB|MB|GB|TB|B)\s*\)?\s*$/i.exec(label);
    if (!m) return null;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n) || n <= 0) return null;
    const mult = { b: 1, kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 }[m[2].toLowerCase()];
    const bytes = Math.round(n * mult);
    return bytes > 0 ? bytes : null;
  }

  function buildMedia(downloads, probes) {
    if (!Array.isArray(downloads)) return [];
    return downloads.map((d, i) => {
      const probe = (probes && probes[i]) || {};
      let bytes = probe.file_size_bytes || null;
      let source = bytes ? 'head' : null;
      if (!bytes) {
        bytes = sizeFromLabel(d.label);
        if (bytes) source = 'label';
      }
      return {
        label: d.label || null, quality: d.quality || null, format: d.ext || null,
        content_type: probe.content_type || null, file_size_bytes: bytes,
        file_size_human: humanSize(bytes), file_size_source: source, url: normalizeUrl(d.url) || null,
      };
    });
  }

  function emit(output, opts) {
    const json = JSON.stringify(output, null, opts.compact ? 0 : 2);
    if (opts.out) {
      const file = path.resolve(opts.out);
      fs.writeFileSync(file, json + '\n', 'utf8');
      console.error(`Tersimpan: ${file}`);
      console.error(`Status  : ${output.status}`);
      if (output.error) console.error(`Error   : [${output.error.code}] ${output.error.message}`);
      if (output.content) console.error(`Media   : ${output.content.media_count} file`);
    } else {
      process.stdout.write(json + '\n');
    }
    process.exit(output.status === 'success' ? 0 : 1);
  }

  async function main(argv) {
    const opts = parseArgs(argv);
    const client = makeClient();
    const startedAt = new Date().toISOString();

    const output = {
      scraped_at: startedAt,
      source: { site_url: SITE, resolve_endpoint: API_DOWNLOAD, session_endpoint: API_SESSION, method: 'axios -> internal API (halaman adalah SPA Next.js, data tidak ada di HTML)' },
      site: null,
      query: { input_url: opts.url, detected_platform_client: detectPlatform(opts.url) },
      status: 'success', error: null, warning: null, content: null, metadata: null,
    };

    if (opts.site) {
      output.site = await scrapeSite(client);
      if (output.site._warning) { output.warning = output.site._warning; delete output.site._warning; }
    }

    let session;
    try {
      session = await createSession(client);
    } catch (err) {
      output.status = 'error';
      output.error = { code: err.code || 'SESSION_FAILED', message: errMessage(err) };
      return emit(output, opts);
    }

    const sessionRef = { session, refreshed: 0 };
    const result = await resolveContent(client, opts.url, session, opts, sessionRef);

    if (result.fatal || !result.body || !result.body.success || !result.body.data) {
      output.status = 'error';
      output.error = result.fatal || {
        code: (result.body && result.body.code) || 'UNKNOWN',
        message: (result.body && result.body.error) || 'Tidak ada data yang dikembalikan',
      };
      output.content = null;
      return emit(output, opts);
    }

    const data = result.body.data;
    const downloads = Array.isArray(data.downloads) ? data.downloads : [];

    let probes = null;
    if (opts.size && downloads.length) probes = await enrichMedia(client, downloads);

    const media = buildMedia(downloads, probes);
    if (media.length && !media.some((m) => m.file_size_bytes)) output.warning = 'file_sizes_unavailable';
    const formats = [...new Set(media.map((m) => m.format).filter(Boolean))];
    const byQuality = {};
    for (const m of media) {
      const key = m.format || 'unknown';
      byQuality[key] = (byQuality[key] || 0) + 1;
    }

    output.content = {
      platform: data.platform || detectPlatform(opts.url) || null,
      type: data.type || null,
      title: data.title || null,
      description: null,
      creator: normalizeAuthor(data.author),
      thumbnail: data.thumbnail || null,
      duration_seconds: Number.isFinite(data.duration) ? data.duration : null,
      duration_human: Number.isFinite(data.duration) ? new Date(data.duration * 1000).toISOString().substr(11, 8) : null,
      available_formats: formats,
      media_count: media.length,
      media,
    };

    if (media.length === 0) output.warning = 'no_media_found';

    output.metadata = {
      api_success: true,
      api_platform: data.platform || null,
      content_type: data.type || null,
      detected_platform_client: detectPlatform(opts.url),
      platform_from_client_matches_api: detectPlatform(opts.url) === null ? null : detectPlatform(opts.url) === (data.platform || null),
      download_counts_by_format: byQuality,
      pagination: { applied: false, reason: 'Satu URL konten = satu request resolusi (tidak ada pagination pada API GetDL)' },
      notes: [
        'field description tidak pernah dikembalikan oleh API GetDL -> null',
        'ukuran file: HEAD/Range Content-Length pada URL media, fallback dari ukuran yang tercantum di label; null jika keduanya tidak tersedia',
        'URL media bersifat sementara (signed/expiring) dan biasanya kedaluwarsa dalam hitungan menit-jam',
      ],
    };

    return emit(output, opts);
  }

  return { main, errMessage };
})();

/* ============================================================================
 * MODULE 5: tikip  (ex scrape-tikip.js — tikip.us API + DNS-over-HTTPS)
 * ========================================================================= */
const ModTikip = (() => {
  const ENDPOINT_HOST = 'shinyfrydgdghfdgdgmouse-a6de.issam1996kech.workers.dev';
  const ENDPOINT_PATH = '/api/v1/profile';
  const ENDPOINT_URL = `https://${ENDPOINT_HOST}${ENDPOINT_PATH}`;
  const SOURCE = 'https://tikip.us';
  const DOH_PROVIDERS = [
    'https://cloudflare-dns.com/dns-query',
    'https://1.1.1.1/dns-query',
    'https://dns.google/resolve',
  ];
  const DEFAULT_TIMEOUT = 90000;
  const MAX_RETRY = 4;

  function parseArgs(argv) {
    const opts = { usernames: [], out: null, raw: false, compact: false, timeout: DEFAULT_TIMEOUT, noDoh: false, help: false };
    for (const arg of argv) {
      if (arg === '-h' || arg === '--help') opts.help = true;
      else if (arg === '--raw') opts.raw = true;
      else if (arg === '--compact') opts.compact = true;
      else if (arg === '--no-doh') opts.noDoh = true;
      else if (arg.startsWith('--out=')) opts.out = arg.slice('--out='.length);
      else if (arg.startsWith('-o=')) opts.out = arg.slice('-o='.length);
      else if (arg.startsWith('--timeout=')) {
        const t = parseInt(arg.slice('--timeout='.length), 10);
        if (Number.isFinite(t) && t > 0) opts.timeout = t;
      } else if (!arg.startsWith('-')) {
        arg.split(/[\s,]+/).filter(Boolean).forEach((u) => opts.usernames.push(u));
      }
    }
    return opts;
  }

  function printHelp() {
    console.log(`scrape-tikip - Scraper profil TikTok via Tikip.us

Penggunaan:
  node pantok-scrapers.js tikip "@username"
  node pantok-scrapers.js tikip username1 username2
  node pantok-scrapers.js tikip "@username" --out=hasil.json
  node pantok-scrapers.js tikip "@username" --raw --compact

Opsi:
  --out=FILE     Simpan hasil ke file (selain dicetak ke stdout)
  --raw          Sertakan respons mentah dari API
  --compact      Cetak JSON tanpa indentasi
  --timeout=MS   Timeout request per percobaan (default 90000)
  --no-doh       Jangan pakai DNS-over-HTTPS (pakai DNS sistem)
  -h, --help     Tampilkan bantuan`);
  }

  function normalizeUsername(input) {
    if (!input) return '';
    let u = String(input).trim();
    const m = u.match(/(?:tiktok\.com\/+@?|@)([A-Za-z0-9._]+)/i);
    if (m) u = m[1];
    return u.replace(/^@+/, '').replace(/[\/?#].*$/, '').trim();
  }

  async function resolveViaDoH(hostname, timeout) {
    const axios = getAxios();
    const errors = [];
    for (const base of DOH_PROVIDERS) {
      try {
        const url = `${base}${base.includes('?') ? '&' : '?'}name=${encodeURIComponent(hostname)}&type=A`;
        const res = await axios.get(url, { timeout: Math.min(timeout, 15000), headers: { accept: 'application/dns-json' } });
        const answers = Array.isArray(res.data && res.data.Answer) ? res.data.Answer : [];
        const a = answers.filter((x) => x && x.type === 1 && x.data).map((x) => x.data);
        if (a.length) return { ip: a[0], all: a, provider: base };
      } catch (e) {
        errors.push(`${base}: ${e.code || e.message}`);
      }
    }
    return { ip: null, all: [], errors };
  }

  function makeLookup(ip) {
    return function lookup(hostname, options, callback) {
      if (typeof options === 'function') { callback = options; options = {}; }
      if (ip && (!options.family || options.family === 4)) {
        if (options.all) return callback(null, [{ address: ip, family: 4 }]);
        return callback(null, ip, 4);
      }
      return dns.lookup(hostname, options, callback);
    };
  }

  function makeAgents(ip) {
    if (!ip) return {};
    const opts = { lookup: makeLookup(ip) };
    return { httpsAgent: new https.Agent(opts), httpAgent: new http.Agent(opts) };
  }

  function extractWaitSeconds(msg) {
    if (!msg) return null;
    const m = String(msg).match(/(\d+)\s*second/i);
    return m ? parseInt(m[1], 10) : null;
  }

  async function fetchProfile(username, opts, agents) {
    const axios = getAxios();
    let lastErr = null;

    for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
      try {
        const res = await axios.get(ENDPOINT_URL, {
          params: { username },
          timeout: opts.timeout,
          headers: {
            accept: 'application/json',
            'user-agent': 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36',
            origin: SOURCE,
            referer: SOURCE + '/',
          },
          ...agents,
        });

        const body = res.data;
        if (body && body.status === 'error') {
          const wait = extractWaitSeconds(body.error || body.message);
          if (wait != null && attempt < MAX_RETRY) {
            process.stderr.write(`  rate limited, menunggu ${wait}s (percobaan ${attempt}/${MAX_RETRY})...\n`);
            await sleepShared((wait + 1) * 1000);
            continue;
          }
          throw new Error(body.error || body.message || 'API mengembalikan status error');
        }
        return body;
      } catch (err) {
        lastErr = err;
        const status = err.response && err.response.status;
        if (status === 429) {
          const msg = (err.response.data && (err.response.data.error || err.response.data.message)) || err.message;
          const wait = extractWaitSeconds(msg);
          if (attempt < MAX_RETRY) {
            const delay = (wait != null ? wait + 1 : 30) * 1000;
            process.stderr.write(`  HTTP 429, menunggu ${Math.round(delay / 1000)}s (percobaan ${attempt}/${MAX_RETRY})...\n`);
            await sleepShared(delay);
            continue;
          }
        }
        const retriable = !err.response || (status >= 500 && status < 600) ||
          ['ECONNABORTED', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNRESET', 'EAI_AGAIN'].includes(err.code);
        if (retriable && attempt < MAX_RETRY) {
          const delay = Math.min(2000 * attempt, 8000);
          process.stderr.write(`  ${err.code || err.message}, retry dalam ${delay}ms (${attempt}/${MAX_RETRY})...\n`);
          await sleepShared(delay);
          continue;
        }
        break;
      }
    }
    throw lastErr;
  }

  function toDateInfo(val) {
    if (val == null || val === 0 || val === '0' || val === '' || val === false) {
      return { unix: null, iso: null, display: 'Never', available: false };
    }
    let t = Number(val);
    if (Number.isFinite(t) && t > 0) {
      if (t < 1e10) t *= 1000;
      const d = new Date(t);
      if (!isNaN(d.getTime())) {
        return {
          unix: Math.floor(t / 1000),
          iso: d.toISOString(),
          display: d.toLocaleString('en-US', {
            month: '2-digit', day: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: true, timeZone: 'UTC',
          }) + ' UTC',
          available: true,
        };
      }
    }
    const d2 = new Date(val);
    if (!isNaN(d2.getTime())) {
      return { unix: Math.floor(d2.getTime() / 1000), iso: d2.toISOString(), display: d2.toUTCString(), available: true };
    }
    return { unix: null, iso: null, display: 'Never', available: false };
  }

  function cleanRegion(code, name) {
    const c = code && String(code).trim();
    const n = name && String(name).trim();
    if (!c && !n) return { code: null, name: null, available: false };
    return { code: c || null, name: n || c || null, available: true };
  }

  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function buildOutput(username, body) {
    const data = (body && body.data) || {};
    const user = data.user || {};
    const stats = data.stats || {};
    const pick = (v, fallback) => (v != null && v !== '' ? v : fallback);

    const handleRaw = pick(user.uniqueId, data.username) || username;
    const handle = '@' + String(handleRaw).replace(/^@+/, '');

    const followers = num(pick(stats.followerCount, data.followers));
    const following = num(pick(stats.followingCount, data.following));
    const friends = num(pick(stats.friendCount, data.friends));
    const hearts = num(pick(stats.heartCount, pick(stats.heart, data.hearts)));
    const videos = num(pick(stats.videoCount, data.videos));

    const registeredRegion = cleanRegion(
      pick(data.registered_region, pick(data.locked_region, pick(user.registered_region, user.locked_region))),
      pick(data.registered_region_name, pick(data.locked_region_name, user.registered_region_name))
    );
    const currentRegion = cleanRegion(
      pick(data.current_region, user.current_region),
      pick(data.current_region_name, user.current_region_name)
    );

    const createdAt = toDateInfo(pick(user.createTime, data.created_at));
    const nicknameModifiedAt = toDateInfo(pick(user.nickNameModifyTime, pick(data.nick_name_modify_time, pick(data.nickname_modify_time, data.nickname_modified))));
    const usernameModifiedAt = toDateInfo(pick(user.uniqueIdModifyTime, pick(data.unique_id_modify_time, pick(data.username_modify_time, data.username_modified))));

    const avgLikesPerFollower = followers > 0 && hearts > 0 ? +(hearts / followers).toFixed(2) : 0;
    const avgLikesPerVideo = videos > 0 && hearts > 0 ? +(hearts / videos).toFixed(2) : 0;
    let engagementRate = 0;
    let engagementRateFormatted = '0.00%';
    if (followers > 0 && hearts > 0 && videos > 0) {
      engagementRate = ((hearts / videos) / followers) * 100;
      engagementRateFormatted = engagementRate < 0.01 ? '< 0.01%' : engagementRate.toFixed(2) + '%';
    }

    const dataAvailable = [followers, following, hearts, videos].some((v) => v > 0);
    const status = !data || Object.keys(data).length === 0 ? 'no_data' : (dataAvailable || user.uniqueId ? 'success' : 'partial');
    const warnings = (body && body.warnings) || [];

    return {
      source: SOURCE,
      method: 'api-endpoint (SPA -> JSON API)',
      endpoint: ENDPOINT_URL,
      searchedUsername: handle,
      fetchedAt: new Date().toISOString(),
      status,
      dataAvailability: {
        profile: !!(user.uniqueId || data.username),
        registeredRegion: registeredRegion.available,
        currentRegion: currentRegion.available,
        creationDate: createdAt.available,
        language: !!pick(user.language, data.language),
        followers: followers > 0, following: following > 0, friends: friends > 0,
        hearts: hearts > 0, videos: videos > 0,
        nicknameModifyTime: nicknameModifiedAt.available,
        usernameModifyTime: usernameModifiedAt.available,
      },
      profile: {
        username: handle,
        nickname: pick(user.nickname, data.nickname) || null,
        userId: String(pick(user.id, data.user_id) || '') || null,
        secUid: pick(user.secUid, data.sec_uid) || null,
        verified: !!(user.verified || data.verified),
        privateAccount: !!(user.privateAccount != null ? user.privateAccount : data.private),
        bio: pick(user.signature, data.bio) || null,
        bioLink: (user.bioLink && user.bioLink.link) || data.bio_link || null,
        language: (pick(user.language, data.language) || '').toString().toLowerCase() || null,
        region: {
          estimatedRegisteredRegion: registeredRegion.available ? registeredRegion : { code: null, name: null, available: false },
          estimatedCurrentRegion: currentRegion.available ? currentRegion : { code: null, name: null, available: false },
        },
        createdAt, nicknameModifiedAt, usernameModifiedAt,
      },
      stats: { followers, following, friends, hearts, videos },
      derived: { avgLikesPerFollower, avgLikesPerVideo, engagementRate: +engagementRate.toFixed(4), engagementRateFormatted },
      warnings,
    };
  }

  async function main(argv) {
    const opts = parseArgs(argv);
    if (opts.help || opts.usernames.length === 0) {
      printHelp();
      process.exit(opts.help ? 0 : 1);
    }

    let agents = {};
    if (!opts.noDoh) {
      process.stderr.write(`[dns] resolve ${ENDPOINT_HOST} via DoH...\n`);
      const r = await resolveViaDoH(ENDPOINT_HOST, opts.timeout);
      if (r.ip) {
        process.stderr.write(`[dns] -> ${r.ip} (${r.provider})\n`);
        agents = makeAgents(r.ip);
      } else {
        process.stderr.write(`[dns] DoH gagal, memakai DNS sistem.\n`);
      }
    }

    const results = [];
    const doRaw = opts.raw;

    for (let i = 0; i < opts.usernames.length; i++) {
      const username = normalizeUsername(opts.usernames[i]);
      if (!username) continue;
      process.stderr.write(`[${i + 1}/${opts.usernames.length}] lookup @${username}...\n`);

      try {
        const body = await fetchProfile(username, opts, agents);
        const out = buildOutput(username, body);
        if (doRaw) out.raw = body;
        results.push(out);
      } catch (err) {
        const status = err.response && err.response.status;
        const body = (err.response && err.response.data) || null;
        const apiCode = body && body.code ? body.code : null;
        const apiMsg = body && (body.error || body.message)
          ? body.error || body.message
          : err.code === 'ECONNABORTED' ? 'Request timeout. Coba lagi.' : err.message || String(err);
        results.push({
          source: SOURCE, endpoint: ENDPOINT_URL, searchedUsername: '@' + username,
          fetchedAt: new Date().toISOString(), status: 'error',
          errorCode: apiCode, error: apiMsg, httpStatus: status || null,
        });
      }
    }

    const single = results.length === 1;
    const output = single ? results[0] : { count: results.length, results };
    const json = JSON.stringify(output, null, opts.compact ? 0 : 2);

    console.log(json);

    if (opts.out) {
      const outPath = path.resolve(process.cwd(), opts.out);
      fs.writeFileSync(outPath, json + '\n', 'utf8');
      process.stderr.write(`[out] hasil disimpan ke ${outPath}\n`);
    }

    const allFailed = results.every((r) => r.status === 'error');
    process.exit(allFailed ? 1 : 0);
  }

  return { main };
})();

/* ============================================================================
 * MODULE 6: stiker  (ex scrape-stiker.js — TikTok comment sticker scraper)
 * ========================================================================= */
const ModStiker = (() => {
  const API_COMMENT = 'https://www.tiktok.com/api/comment/list/';
  const API_REPLY = 'https://www.tiktok.com/api/comment/list/reply/';
  const COUNT = 50;
  const UA_POOL = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  ];
  const CURSOR_BACKOFF = [0, 500, 1100, 2400, 4200, 7600];

  function sleep(ms) { return new Promise((res) => setTimeout(res, ms + Math.floor(Math.random() * 180))); }
  function nowIso() { return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  function toIsoSec(unix) {
    const n = Number(unix);
    if (!Number.isFinite(n) || n <= 0) return null;
    return new Date(n * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  function pickUa(attempt) { return UA_POOL[(attempt >= 0 ? attempt : 0) % UA_POOL.length]; }
  function mkHeaders(ua, referer) {
    return {
      'User-Agent': ua, Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
      Referer: referer || 'https://www.tiktok.com/', Origin: 'https://www.tiktok.com',
    };
  }

  async function httpJson(url, params, referer, log, attempts = 6) {
    const axios = getAxios();
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await axios.get(url, { params, headers: mkHeaders(pickUa(i), referer), timeout: 25000, maxRedirects: 5, validateStatus: () => true });
        if (res.status === 200 && res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
          if ('comments' in res.data || 'has_more' in res.data || 'status_code' in res.data) return res.data;
          throw new Error('bukan payload komentar (keys: ' + Object.keys(res.data).slice(0, 4).join(',') + ')');
        }
        if (res.status === 429 || res.status === 403 || res.status >= 500) throw new Error('HTTP ' + res.status);
        if (typeof res.data === 'string') throw new Error('HTML saat mencoba API (coba/melawan verifikasi TikTok)');
        throw new Error('HTTP ' + res.status);
      } catch (err) {
        if (log) log('warn', 'httpJson gagal (' + (i + 1) + '/' + attempts + '): ' + (err.response ? 'HTTP ' + (err.response.status) : err.message));
        if (i < attempts - 1) await sleep(CURSOR_BACKOFF[Math.min(i + 1, CURSOR_BACKOFF.length - 1)]);
      }
    }
    if (log) log('fail', 'httpJson GAGAL semua percobaan: ' + url + ' ' + JSON.stringify(params));
    return null;
  }

  function isTiktokHost(hostname) {
    return /^(?:www|m|vm|vt|t)\.tiktok\.com$/i.test(hostname) || /(?:^|\.)tiktok\.com$/i.test(hostname);
  }

  function extractVideoCandidate(text) {
    if (!text) return null;
    const patterns = [/(?:video|photo|v)\/(\d{6,})/, /item_id=(\d{6,})/, /aweme_id=(\d{6,})/, /player\/v1\/(\d{6,})/, /\/(\d{15,})/];
    for (const p of patterns) {
      const m = String(text).match(p);
      if (m) return m[1];
    }
    return null;
  }

  async function resolveTikTokUrl(input, log) {
    const axios = getAxios();
    const cheerio = getCheerio();
    let asUrl;
    try { asUrl = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); }
    catch { asUrl = new URL('https://www.tiktok.com/'); }
    if (!isTiktokHost(asUrl.hostname)) throw new Error('URL bukan host TikTok: ' + asUrl.hostname);

    let videoId = extractVideoCandidate(asUrl.pathname) || extractVideoCandidate(asUrl.search);
    let author = (asUrl.pathname.match(/\/@([^/]+)/) || [])[1] || null;
    let canonical = null;

    if (videoId && videoId.length > 0 && (asUrl.pathname.includes('/video/') || asUrl.pathname.includes('/photo/') || asUrl.pathname.includes('/player/'))) {
      canonical = 'https://www.tiktok.com/@' + (author || 'user') + '/video/' + videoId;
    } else {
      let finalUrl = null;
      let html = null;
      try {
        const res = await axios.get(asUrl.toString(), {
          headers: mkHeaders(pickUa(0), 'https://www.tiktok.com/'),
          timeout: 30000, maxRedirects: 8, validateStatus: () => true, responseType: 'text',
        });
        finalUrl = res.request && res.request.res && res.request.res.responseUrl ? res.request.res.responseUrl : null;
        html = typeof res.data === 'string' ? res.data : null;
        if (finalUrl) {
          videoId = videoId || extractVideoCandidate(finalUrl);
          author = author || ((finalUrl.match(/\/@([^/]+)/) || [])[1] || null);
        }
      } catch (err) {
        if (log) log('warn', 'redirect short-url gagal: ' + err.message);
      }

      if (!videoId && html) {
        try {
          const $ = cheerio.load(html);
          for (const sel of ['link[rel="canonical"]', 'meta[property="og:url"]']) {
            const v = sel.startsWith('meta') ? $(sel).attr('content') : $(sel).attr('href');
            if (v) {
              videoId = extractVideoCandidate(v);
              author = author || ((new URL(v, 'https://www.tiktok.com/').pathname.match(/\/@([^/]+)/) || [])[1] || null);
            }
            if (videoId) break;
          }
          if (!videoId) {
            const m = html.match(/"(?:videoId|vid|awemeId|item_id|itemId)"\s*:\s*"?(\d{15,})"?/);
            if (m) videoId = m[1];
          }
        } catch (err) {
          if (log) log('warn', 'parse HTML short-url gagal: ' + err.message);
        }
      }
      canonical = videoId ? 'https://www.tiktok.com/@' + (author || 'user') + '/video/' + videoId : asUrl.toString();
    }

    if (!videoId) throw new Error('tidak bisa menemukan video_id dari URL: ' + input);
    return { videoId, author, canonical, inputUrl: input };
  }

  async function fetchVideoInfo(videoId, log) {
    const axios = getAxios();
    const info = { video_url: null, video_id: videoId, author: null, title: null };
    try {
      const res = await axios.get('https://www.tiktok.com/oembed', {
        params: { url: 'https://www.tiktok.com/@user/video/' + videoId },
        headers: mkHeaders(UA_POOL[0], 'https://www.tiktok.com/'), timeout: 20000, validateStatus: () => true,
      });
      if (res.status === 200 && res.data && typeof res.data === 'object') {
        info.title = res.data.title || null;
        info.author = (res.data.author_name || '').replace(/\s+/g, '').toLowerCase() || null;
        info.thumbnail = res.data.thumbnail_url || null;
      } else if (log) log('warn', 'oembed HTTP ' + res.status);
    } catch (err) {
      if (log) log('warn', 'oembed gagal: ' + err.message);
    }
    return info;
  }

  function eachResolution(bucket) {
    const out = [];
    if (!bucket || typeof bucket !== 'object') return out;
    const keys = ['high_resolution_url', 'mid_resolution_url', 'low_resolution_url'];
    for (const k of keys) {
      const node = bucket[k];
      if (node && typeof node === 'object' && Array.isArray(node.url_list) && node.url_list.length > 0 && typeof node.url_list[0] === 'string') {
        out.push({ key: k, url: node.url_list[0], width: node.width ?? null, height: node.height ?? null });
      }
    }
    return out;
  }

  function collectAssets(node, out, depth, originKey) {
    if (!node || typeof node !== 'object' || depth > 4) return;
    if (out.length >= 24) return;
    if (Array.isArray(node)) {
      for (const v of node) collectAssets(v, out, depth + 1, originKey);
      return;
    }
    const keys = ['animated_url', 'static_url', 'image_url', 'animation_url', 'webp_url', 'url', 'url_list', 'high_resolution_url', 'mid_resolution_url', 'low_resolution_url'];
    for (const k of Object.keys(node)) {
      let hitKey = originKey;
      if (node[k] === null || node[k] === undefined) continue;
      if (k === 'animated_url' || k === 'animation_url') hitKey = 'animated';
      else if (k === 'static_url' || k === 'image_url' || k === 'webp_url' || k === 'high_resolution_url') hitKey = originKey === 'animated' ? 'animated' : 'static';
      if (Array.isArray(node[k])) {
        const urls = node[k].filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
        if (urls.length > 0) { out.push({ url: urls[0], urlAll: urls, width: null, height: null, via: hitKey || k, key: k }); continue; }
      } else if (typeof node[k] === 'string' && /^https?:\/\//i.test(node[k])) {
        out.push({ url: node[k], width: null, height: null, via: hitKey || k, key: k }); continue;
      } else if (typeof node[k] === 'object') {
        const rs = eachResolution(node[k]);
        if (rs.length > 0) { for (const r of rs) out.push({ url: r.url, width: r.width, height: r.height, via: hitKey || k, key: k }); continue; }
      }
      collectAssets(node[k], out, depth + 1, hitKey);
    }
  }

  function extractStickerFromComment(c) {
    const holder = c.cmt_sticker_struct || c.composer_sticker || c.cmt_emote_struct || c.sticker || c.composer_emote || c.emote || c.gif_sticker || null;
    if (!holder || typeof holder !== 'object') return null;
    const assets = [];
    collectAssets(holder, assets, 0, null);
    if (assets.length === 0) return null;
    const animated = assets.filter((a) => a.via === 'animated' || /\.awebp|\.lottie/i.test(a.url));
    const statics = assets.filter((a) => a.via !== 'animated' && !/\.awebp/i.test(a.url));
    const pool = animated.length > 0 ? animated : statics;
    const best = pool.find((a) => a.url) || pool[0];
    return {
      sticker_id: String(holder.id ?? holder.sticker_id ?? holder.emote_id ?? '') || null,
      sticker_type: holder.sticker_type ?? null,
      set_id: holder.set_id ?? null,
      name: holder.name || (holder.sticker_display_name ?? '') || null,
      url: best.url, width: best.width, height: best.height,
      animated_hint: animated.length > 0,
      animated_url: animated.length > 0 ? animated[0].url : null,
      static_url: statics.length > 0 ? statics[0].url : (animated.length > 0 ? animated[0].url : null),
    };
  }

  function classifyBuffer(buf) {
    const info = { format: 'unknown', ext: 'bin', is_animated: false, width: null, height: null };
    if (!Buffer.isBuffer(buf) || buf.length < 16) return info;
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) {
      info.format = 'webp'; info.ext = 'webp';
      info.is_animated = buf.includes(Buffer.from('ANIM')) && buf.includes(Buffer.from('ANMF'));
      const chunk = buf.toString('ascii', 12, 16);
      try {
        if (chunk === 'VP8X') { info.width = buf.readUintLE(24, 3) + 1; info.height = buf.readUintLE(27, 3) + 1; }
        else if (chunk === 'VP8 ') { info.width = buf.readUInt16LE(26) & 0x3fff; info.height = buf.readUInt16LE(28) & 0x3fff; }
        else if (chunk === 'VP8L' && buf[20] === 0x2f) {
          const b21 = buf[21], b22 = buf[22], b23 = buf[23], b24 = buf[24];
          info.width = ((b21 & 0xff) | ((b22 & 0x3f) << 8)) + 1;
          info.height = ((b23 & 0xff) | ((b24 & 0x0f) << 8)) + 1;
        }
      } catch (e) {}
    } else if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
      info.format = 'gif'; info.ext = 'gif'; info.is_animated = true;
      try { info.width = buf.readUInt16LE(6); info.height = buf.readUInt16LE(8); } catch (e) {}
    } else if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      info.format = 'png'; info.ext = 'png'; info.is_animated = buf.includes(Buffer.from('acTL'));
      try { info.width = buf.readUInt32BE(16); info.height = buf.readUInt32BE(20); } catch (e) {}
    } else if (buf[0] === 0xff && buf[1] === 0xd8) {
      info.format = 'jpeg'; info.ext = 'jpg'; info.is_animated = false;
      try {
        let i = 2, guard = 0;
        while (i < buf.length - 8 && guard++ < 1024) {
          if (buf[i] !== 0xff) { i++; continue; }
          const m = buf[i + 1];
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
            info.height = buf.readUInt16BE(i + 5); info.width = buf.readUInt16BE(i + 7); break;
          }
          const len = buf.readUInt16BE(i + 2);
          i += 2 + len;
        }
      } catch (e) {}
    }
    return info;
  }

  async function downloadAsset(url, log, attempts = 4) {
    const axios = getAxios();
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await axios.get(url, { headers: mkHeaders(pickUa(i), 'https://www.tiktok.com/'), timeout: 40000, maxRedirects: 5, responseType: 'arraybuffer', validateStatus: () => true });
        const ct = String((res.headers && res.headers['content-type']) || '').toLowerCase();
        if (res.status === 200 && res.data && res.data.length > 0) {
          if (ct.includes('text/html')) throw new Error('CDN kembalikan HTML');
          return Buffer.from(res.data);
        }
        throw new Error('HTTP ' + res.status);
      } catch (err) {
        if (log) log('warn', 'unduh gagal (' + (i + 1) + '/' + attempts + '): ' + err.message);
        if (i < attempts - 1) await sleep(CURSOR_BACKOFF[Math.min(i + 1, CURSOR_BACKOFF.length - 1)] + 400);
      }
    }
    return null;
  }

  function normalizeCommentUser(c) {
    const u = (c && c.user) || {};
    return { user_id: String(u.uid ?? u.user_id ?? '') || null, username: u.unique_id ?? u.uniqueId ?? u.username ?? null, nickname: u.nickname ?? null };
  }

  function normalizeParent(raw) {
    const s = raw == null ? '' : String(raw);
    if (!s || s === '0' || s === 'null' || s === 'undefined') return null;
    return s;
  }

  function createCtx(onLog, opts) {
    return {
      seen: new Set(), scanned: 0, rootScanned: 0, replyScanned: 0, threads: [], entries: [],
      root: { pages: 0, cursor: 0, has_more: false, stalled: 0 }, replyQueueDone: 0, opts,
    };
  }

  function inspectComment(ctx, c, parentCid, scope) {
    if (!c || c.cid === undefined || c.cid === null) return;
    const cid = String(c.cid);
    if (ctx.seen.has(cid)) return;
    ctx.seen.add(cid);
    if (scope === 'root') ctx.rootScanned++; else ctx.replyScanned++;
    ctx.scanned++;
    if (Number(c.reply_comment_total) > 0 && parentCid == null) ctx.threads.push({ cid, total: Number(c.reply_comment_total) });
    const st = extractStickerFromComment(c);
    if (!st) return;
    ctx.entries.push(buildEntry(cid, parentCid, c, st, ctx.entries.length + 1));
  }

  function buildEntry(cid, parentCid, c, st, seq) {
    return {
      comment_id: cid, parent_comment_id: normalizeParent(parentCid), user: normalizeCommentUser(c),
      sticker: {
        sticker_id: st.sticker_id, sticker_url: st.url, sticker_format: null, format: null,
        is_animated: st.animated_hint, width: st.width, height: st.height,
        sticker_type: st.sticker_type, animated_url: st.animated_url, static_url: st.static_url,
      },
      comment: {
        comment_type: 'sticker', text: typeof c.text === 'string' ? c.text : null,
        create_time: toIsoSec(c.create_time), create_time_unix: c.create_time ?? null,
        digg_count: c.digg_count ?? null, reply_comment_total: c.reply_comment_total ?? null,
      },
      download: { file_name: null, file_path: null, status: st.url ? 'pending' : 'not_available', size_bytes: null, error: st.url ? null : 'url tidak tersedia di sumber data' },
      _seq: seq,
    };
  }

  async function scanRootComments(ctx, referer, log) {
    let cursor = 0, hasMore = true, emptyStreak = 0;
    const { maxPages } = ctx.opts;
    while (hasMore && (maxPages === null || ctx.root.pages < maxPages)) {
      const page = await httpJson(API_COMMENT, { aid: 1988, aweme_id: ctx.videoId, count: COUNT, cursor }, referer, log);
      if (!page) {
        emptyStreak++;
        if (log) log('warn', 'root page gagal dimuat (streak ' + emptyStreak + ') cursor=' + cursor);
        cursor += COUNT;
        if (emptyStreak >= 3) break;
        continue;
      }
      emptyStreak = 0;
      const list = Array.isArray(page.comments) ? page.comments : [];
      for (const c of list) inspectComment(ctx, c, null, 'root');
      ctx.root.pages++;
      if (log) log('info', 'root halaman ' + ctx.root.pages + ' cursor=' + cursor + ' ditampilkan=' + list.length + ' unik=' + ctx.rootScanned + ' stiker=' + ctx.entries.length);
      const nc = Number(page.cursor);
      cursor = Number.isFinite(nc) && nc > cursor ? nc : cursor + COUNT;
      hasMore = !!(page.has_more === 1 || page.has_more === true);
      ctx.root.cursor = cursor;
      ctx.root.has_more = hasMore;
      if (list.length === 0) emptyStreak++;
      if (emptyStreak >= 3) { if (log) log('warn', 'root kosong berulang, hentikan'); break; }
      if (page.status_code === 10204) { if (log) log('fail', 'TikTok minta verifikasi (status_code 10204)'); ctx.root.verification = true; break; }
      await sleep(ctx.opts.requestDelay);
    }
  }

  async function scrapeTikTokStickers(inputUrl, options) {
    const startedAt = Date.now();
    const opts = Object.assign({ maxPages: null, maxStickers: null, scanReplies: true, requestDelay: 220, outputDir: path.join(process.cwd(), 'output'), onProgress: null }, options || {});
    const logs = [];
    const log = (level, msg) => {
      logs.push({ t: Date.now() - startedAt, level, msg });
      if (typeof opts.onProgress === 'function') opts.onProgress(level, msg);
    };

    const result = {
      platform: 'TikTok', scraper: 'TikTok Sticker Comment Scraper',
      video: { video_url: null, video_id: null, author: null },
      statistics: {}, stickers: [], pagination: { has_more: false, cursor: null, pages_scanned: 0 },
      scrape: { status: 'completed', timestamp: null, duration_ms: 0 },
    };

    try {
      log('info', 'meresolusi URL: ' + inputUrl);
      const resolved = await resolveTikTokUrl(inputUrl, log);
      result.video.video_url = resolved.canonical;
      result.video.video_id = resolved.videoId;
      result.video.author = resolved.author;
      const referer = resolved.canonical;
      log('info', 'video_id=' + resolved.videoId + ' author=' + (resolved.author || '?') + ' referer=' + referer);

      const ctx = createCtx(log, opts);
      ctx.videoId = resolved.videoId;
      ctx.opts = opts;

      const info = await fetchVideoInfo(resolved.videoId, log);
      result.video.title = info.title || null;
      if (info.thumbnail) result.video.thumbnail = info.thumbnail;

      await scanRootComments(ctx, referer, log);

      if (opts.scanReplies && ctx.threads.length > 0) {
        log('info', 'mulai pindai balasan: ' + ctx.threads.length + ' thread');
        for (let i = 0; i < ctx.threads.length; i++) {
          const t = ctx.threads[i];
          if (opts.maxStickers !== null && ctx.entries.length >= opts.maxStickers) break;
          let cursor = 0, hasMore = true, jail = 0, shown = false;
          while (hasMore && jail < 4) {
            const page = await httpJson(API_REPLY, { aid: 1988, item_id: ctx.videoId, comment_id: t.cid, count: COUNT, cursor }, referer, log, 5);
            if (!page) { jail++; cursor += COUNT; continue; }
            if (!shown) {
              shown = true; ctx.replyQueueDone++;
              if (i % 5 === 0 || i === ctx.threads.length - 1) log('info', 'balasan thread ' + (i + 1) + '/' + ctx.threads.length + ' cid=' + t.cid + ' unik=' + ctx.scanned + ' stiker=' + ctx.entries.length);
            }
            const list = Array.isArray(page.comments) ? page.comments : [];
            for (const c of list) inspectComment(ctx, c, t.cid, 'reply');
            const nc = Number(page.cursor);
            cursor = Number.isFinite(nc) && nc >= cursor && nc !== cursor ? nc : cursor + COUNT;
            hasMore = !!(page.has_more === 1 || page.has_more === true);
          }
          await sleep(Math.min(opts.requestDelay, 180));
        }
        log('info', 'balasan selesai: thread diproses=' + ctx.replyQueueDone + '/' + ctx.threads.length);
      }

      result.statistics = { total_comments_scanned: ctx.scanned, total_stickers_found: ctx.entries.length, total_stickers_downloaded: 0, total_download_failed: 0 };

      const outDir = path.join(opts.outputDir, resolved.videoId, 'stickers');
      fs.mkdirSync(outDir, { recursive: true });

      const stableNames = new Map();
      const entries = ctx.entries;
      if (opts.maxStickers !== null && entries.length > opts.maxStickers) entries.length = opts.maxStickers;

      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const su = e.sticker.sticker_url;
        if (!su) { result.statistics.total_download_failed++; continue; }
        let buf = null;
        if (stableNames.has(su)) buf = stableNames.get(su).buf;
        else {
          buf = await downloadAsset(su, log);
          if (buf && buf.length > 0) stableNames.set(su, { buf, analyze: classifyBuffer(buf) });
        }
        const analysis = stableNames.get(su) ? stableNames.get(su).analyze : null;
        if (!buf) {
          e.download.status = 'failed'; e.download.error = 'unduh gagal semua percobaan';
          result.statistics.total_download_failed++;
          log('fail', 'stiker ' + (i + 1) + '/' + entries.length + ' gagal diunduh');
          continue;
        }
        const det = analysis || classifyBuffer(buf);
        const idx = String(i + 1).padStart(3, '0');
        const fileName = 'sticker-' + idx + '.' + det.ext;
        const abs = path.join(outDir, fileName);
        fs.writeFileSync(abs, buf);
        const rel = ['output', resolved.videoId, 'stickers', fileName].join('/');
        e.download.file_name = fileName; e.download.file_path = rel; e.download.status = 'success'; e.download.size_bytes = buf.length;
        result.statistics.total_stickers_downloaded++;
        e.sticker.sticker_format = det.format; e.sticker.format = det.format;
        e.sticker.is_animated = det.is_animated || e.sticker.is_animated;
        if (det.width) e.sticker.width = det.width;
        if (det.height) e.sticker.height = det.height;
        if ((i + 1) % 10 === 0 || i === entries.length - 1) log('info', 'unduh ' + (i + 1) + '/' + entries.length + ' sukses=' + result.statistics.total_stickers_downloaded + ' gagal=' + result.statistics.total_download_failed);
        await sleep(120);
      }

      result.stickers = entries.map((e) => ({
        comment_id: e.comment_id, parent_comment_id: e.parent_comment_id, user: e.user,
        sticker: { sticker_id: e.sticker.sticker_id, sticker_url: e.sticker.sticker_url, sticker_format: e.sticker.sticker_format, format: e.sticker.format, is_animated: e.sticker.is_animated, width: e.sticker.width, height: e.sticker.height },
        comment: { comment_type: e.comment.comment_type, text: e.comment.text, create_time: e.comment.create_time },
        download: { file_name: e.download.file_name, file_path: e.download.file_path, status: e.download.status },
      }));

      result.pagination = { has_more: ctx.root.has_more, cursor: ctx.root.cursor > 0 ? ctx.root.cursor : null, pages_scanned: ctx.root.pages, reply_threads: ctx.threads.length, reply_threads_done: ctx.replyQueueDone };
      result.statistics.total_comments_scanned = ctx.scanned;
      result.scrape.status = 'completed';
    } catch (err) {
      log('fail', 'katastropik: ' + err.message);
      result.scrape.status = 'failed';
      result.scrape.error = err.message;
    }

    result.scrape.timestamp = nowIso();
    result.scrape.duration_ms = Date.now() - startedAt;
    result.scrape.logs = logs.slice(-40);

    try {
      if (result.video.video_id) {
        const resDir = path.join(opts.outputDir, result.video.video_id);
        fs.mkdirSync(resDir, { recursive: true });
        fs.writeFileSync(path.join(resDir, 'result.json'), JSON.stringify(result, null, 2));
      }
    } catch (err) {
      if (typeof opts.onProgress === 'function') opts.onProgress('fail', 'simpan result.json gagal: ' + err.message);
    }

    return result;
  }

  function parseArgs(argv) {
    const args = { url: null, maxPages: null, maxStickers: null, noReplies: false, delay: 220, outDir: null };
    for (const raw of argv) {
      if (/^--max-pages=(\d+)$/.test(raw)) args.maxPages = Number(raw.split('=')[1]);
      else if (/^--limit=(\d+)$/.test(raw)) args.maxStickers = Number(raw.split('=')[1]);
      else if (raw === '--no-replies') args.noReplies = true;
      else if (/^--delay=(\d+)$/.test(raw)) args.delay = Number(raw.split('=')[1]);
      else if (/^--out=(.+)$/.test(raw)) args.outDir = raw.split('=').slice(1).join('=');
      else if (/^--/.test(raw)) { console.error('argumen tidak dikenali: ' + raw); }
      else if (args.url === null) args.url = raw;
    }
    return args;
  }

  function printLog(level, msg) {
    const tag = { verbose: '[ ]', info: '[i]', warn: '[!]', fail: '[x]' }[level] || '[ ]';
    console.error(' ' + tag + ' ' + msg);
  }

  function outputResultPath(outDir, videoId) {
    return path.join(outDir || 'output', videoId, 'result.json');
  }

  async function main(argv) {
    const args = parseArgs(argv);
    if (!args.url) {
      console.error('TikTok Sticker Comment Scraper');
      console.error('');
      console.error('Pemakaian:');
      console.error('  node pantok-scrapers.js stiker "<url tiktok>" [opsi]');
      console.error('');
      console.error('Opsi:');
      console.error('  --max-pages=N   batasi halaman komentar root (default: semua)');
      console.error('  --limit=N       batasi jumlah stiker diunduh');
      console.error('  --no-replies    lewati pindaian balasan komentar');
      console.error('  --delay=MS      jeda antar request (default 220)');
      console.error('  --out=DIR       folder keluaran (default ./output)');
      process.exit(1);
    }
    console.error(' === TikTok Stiker Komentar === ');
    const result = await scrapeTikTokStickers(args.url, {
      maxPages: args.maxPages, maxStickers: args.maxStickers, scanReplies: !args.noReplies,
      requestDelay: args.delay, outputDir: args.outDir || path.join(process.cwd(), 'output'), onProgress: printLog,
    });
    const resPath = result.video.video_id ? outputResultPath(args.outDir, result.video.video_id) : null;
    if (resPath) console.error(' result.json : ' + resPath);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.scrape.status === 'completed' ? 0 : 1;
  }

  return { main };
})();

/* ============================================================================
 * MODULE 7: dramabox  (ex scrape-dramabox.js — axios + cheerio, no browser)
 * ========================================================================= */
const ModDramabox = (() => {
  const RETRIES = parseInt(process.env.RETRIES, 10) || 6;
  const TIMEOUT_MS = parseInt(process.env.TIMEOUT_MS, 10) || 25000;
  const CONCURRENCY = parseInt(process.env.CONCURRENCY, 10) || 5;
  const DELAY_MS = parseInt(process.env.DELAY_MS, 10) || 150;

  const APP_W = 'https://www.dramaboxapp.com';
  const APPID_PLAY = 'com.storymatrix.drama';
  const PLAY_URL = `https://play.google.com/store/apps/details?id=${APPID_PLAY}&hl=en`;
  const LOCALES = ['en', 'zhHans', 'ko', 'zh', 'es', 'in', 'ja', 'de', 'fr', 'pt', 'ar', 'th', 'tl', 'vi', 'it', 'tr', 'pl'];
  const FEED_POSITIONS = ['top-hits', 'must-sees', 'trending', 'hidden-gems'];

  const UAS = [
    'Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
  ];

  const nn = (v) => (v === undefined || v === null || v === '' ? null : v);
  const num = (v) => { if (typeof v === 'number') return v; if (v == null || v === '') return null; const n = Number(v); return Number.isNaN(n) ? null : n; };

  let uaIdx = Math.floor(Math.random() * UAS.length);
  function nextUA() { uaIdx = (uaIdx + 1) % UAS.length; return UAS[uaIdx]; }

  const stats = { requests: 0, retries: 0, ok: 0, fail: 0 };
  const warnings = [];

  async function request(url, opts = {}) {
    const axios = getAxios();
    const maxAttempts = opts.retries != null ? opts.retries : RETRIES;
    let lastErr = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        stats.requests += 1;
        const res = await axios({
          method: opts.method || 'GET', url, timeout: opts.timeout || TIMEOUT_MS,
          headers: Object.assign({
            'User-Agent': nextUA(),
            Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.8,id;q=0.7', 'Accept-Encoding': 'gzip, deflate, br',
            Referer: 'https://www.dramaboxapp.com/', Connection: 'keep-alive',
          }, opts.headers || {}),
          responseType: 'text', maxContentLength: opts.maxContentLength || 12 * 1024 * 1024, validateStatus: null,
        });

        if (res.status >= 200 && res.status < 300) {
          if (typeof res.data !== 'string' || res.data.length === 0) throw new Error('EMPTY_BODY');
          stats.ok += 1;
          return res.data;
        }

        const err = new Error(`HTTP_${res.status} ${url}`);
        err.permanent = res.status === 404 || res.status === 410;
        err.status = res.status;
        throw err;
      } catch (e) {
        lastErr = e;
        if (e.permanent || attempt === maxAttempts) break;
        stats.retries += 1;
        const base = e.status === 403 || e.status === 429 ? 3000 : Math.min(500 * Math.pow(2, attempt - 1), 9000);
        await sleepShared(base + Math.floor(Math.random() * 700));
        if (opts.onRetry) opts.onRetry(attempt, e);
      }
    }
    stats.fail += 1;
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  async function pool(items, worker, limit = CONCURRENCY) {
    const out = new Array(items.length);
    let cur = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cur < items.length) {
        const i = cur++;
        try { out[i] = await worker(items[i], i); }
        catch (e) { out[i] = { error: (e && e.message) || String(e), for_id: items[i] && items[i].id }; }
      }
    }));
    return out;
  }

  function extractNextData(html, label) {
    const cheerio = getCheerio();
    if (!html || typeof html !== 'string') throw new Error(`BODY KOSONG: ${label}`);
    try {
      const $ = cheerio.load(html);
      const el = $('#__NEXT_DATA__');
      if (el.length) {
        const txt = el.eq(0).text();
        if (txt) return JSON.parse(txt);
      }
    } catch (e) {
      if (/NEXT_DATA|cheerio CPU/.test(e.message)) throw e;
    }
    const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (m) { try { return JSON.parse(m[1]); } catch (e2) {} }
    throw new Error(`NEXT_DATA_TIDAK_DITEMUKAN: ${label}`);
  }

  function baseOf(locale) { return locale && locale !== 'en' ? `${APP_W}/${locale}` : APP_W; }
  function stripCover(cover) { if (!cover || typeof cover !== 'string') return null; return cover.split('@')[0]; }

  const LANG_MAP = {
    english: 'en', en: 'en', chinese: 'zh', zh: 'zh', korean: 'ko', japanese: 'ja', spanish: 'es',
    french: 'fr', german: 'de', portuguese: 'pt', indonesian: 'in', arabic: 'ar', thai: 'th',
    vietnamese: 'vi', italian: 'it', turkish: 'tr', polish: 'pl', tagalog: 'tl',
  };
  function langLabel(v) {
    if (!v) return null;
    const s = String(v).trim().toLowerCase();
    return LANG_MAP[s] || (s.length <= 5 ? s : null);
  }

  const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 百: 100, 千: 1000 };
  function cnNumToArabic(cn) {
    const s = String(cn).trim();
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    let total = 0, cur = 0;
    for (const ch of s) {
      const v = CN_NUM[ch];
      if (!v) return null;
      if (v === 10 || v === 100 || v === 1000) { total += (cur || 1) * v; cur = 0; } else cur = v;
    }
    return total + cur;
  }

  function localizedEpisodeTitle(name) {
    if (!name) return { title: null, original: null };
    const m = String(name).match(/^第([\d一二三四五六七八九十百]+)集$/);
    if (m) { const n = cnNumToArabic(m[1]); if (n) return { title: `Episode ${n}`, original: name }; }
    return { title: String(name), original: String(name) };
  }

  function statusLabel(item) {
    if (!item) return null;
    if (typeof item.status === 'string') {
      if (/complet/i.test(item.status)) return 'Completed';
      if (/ongo/i.test(item.status)) return 'Ongoing';
      return item.status;
    }
    if (item.lastUpdateTimeDisplay) {
      if (/complet/i.test(item.lastUpdateTimeDisplay)) return 'Completed';
      if (/ongo/i.test(item.lastUpdateTimeDisplay)) return 'Ongoing';
    }
    return null;
  }

  function dateOf(item) { return item.firstShelfTime || item.shelfTime || null; }
  function isNewRelease(item) {
    const d = dateOf(item);
    if (!d) return false;
    const t = new Date(String(d).replace(' ', 'T')).getTime();
    if (Number.isNaN(t)) return false;
    return Date.now() - t < 30 * 86400 * 1000;
  }

  function zhDictOf(props, locale) {
    const out = {};
    try {
      const common = props._nextI18Next && props._nextI18Next.initialI18nStore &&
        props._nextI18Next.initialI18nStore[locale] && props._nextI18Next.initialI18nStore[locale].common;
      if (common) for (const [k, v] of Object.entries(common)) if (/[\u4e00-\u9fff]/.test(k)) out[k] = v;
    } catch (e) {}
    return out;
  }

  function emptyCard(bookId) {
    return {
      drama_id: String(bookId), title: null, cover_url: null, thumbnail_url: null, description: null,
      genre: [], category: null, category_id: null, category_name: null, tags: [], country: null,
      language: null, subtitle_languages: [], dubbing_languages: [], release_date: null, update_date: null,
      drama_status: null, total_episodes: null, rating: null, popularity: null, view_count: null,
      view_count_display: null, follow_count: null, author: null, type_one: null, aliases: [],
      protagonist: null, drama_badge: [], web_url: null, placements: [], recommendation_status: null,
      feed: null, categories_detail: null, ui_languages: null, recommends: null, episodes: null,
    };
  }

  function recStatusOf(feedSection) {
    switch (feedSection) {
      case 'Untukmu': return 'FOR_YOU_RECOMMENDED';
      case 'Daftar Peringkat': return 'RANKED';
      case 'Terbaru': return 'NEW_LISTED';
      case 'Kategori': return 'CATEGORY_BROWSE';
      case 'Pencarian': return 'SEARCH_RESULT';
      case 'Detail': return 'DIRECT_DETAIL';
      default: return null;
    }
  }

  function cardFromItem(item, feed) {
    const bookId = String(item.bookId || item.action || item.originalBookId || '');
    if (!/^\d+$/.test(bookId)) return null;

    const view = num(item.viewCount);
    const follow = num(item.followCount);
    const genre = Array.isArray(item.typeTwoNames) ? item.typeTwoNames : item.typeTwoName ? [item.typeTwoName] : [];

    const placement = {
      feed_section: feed.feed_section, section_id: nn(feed.section_id), section_name: feed.section_name,
      section_position: nn(feed.section_position), display_position: nn(feed.display_position),
      ranking_position: nn(feed.ranking_position), category_id: nn(feed.category_id), category_name: nn(feed.category_name),
    };

    const badges = [];
    if (item.lastUpdateTimeDisplay && !/complet/i.test(String(item.lastUpdateTimeDisplay))) badges.push('Terbaru');
    if (feed.ranking_position != null && feed.ranking_position <= 3) if (!badges.includes('Terpopuler')) badges.push('Terpopuler');

    const card = emptyCard(bookId);
    card.title = item.bookName || item.name || null;
    card.cover_url = stripCover(item.cover || item.coverWap);
    card.thumbnail_url = item.cover || item.coverWap || null;
    card.description = item.introduction || null;
    card.genre = genre;
    card.category = item.typeTwoName || genre[0] || null;
    card.category_id = nn(feed.category_id);
    card.category_name = nn(feed.category_name);
    card.tags = Array.isArray(item.tags) ? item.tags : Array.isArray(item.labels) ? item.labels : [];
    card.country = null;
    card.language = langLabel(item.language) || langLabel(item.simpleLanguage);
    card.subtitle_languages = [];
    card.dubbing_languages = [];
    card.release_date = dateOf(item);
    card.update_date = item.shelfTime || null;
    card.drama_status = statusLabel(item);
    card.total_episodes = num(item.chapterCount);
    card.rating = num(item.ratings);
    card.view_count = num(item.viewCount);
    card.popularity = view != null ? view : follow;
    card.view_count_display = item.viewCountDisplay || null;
    card.drama_badge = badges;
    card.recommendation_status = recStatusOf(feed.feed_section);
    card.follow_count = follow;
    card.author = item.author || null;
    card.type_one = item.typeOneName || (Array.isArray(item.typeOneNames) ? item.typeOneNames[0] : null);
    card.aliases = item.alias ? [item.alias] : [];
    card.protagonist = item.protagonist || null;
    card.web_url = `${baseOf(feed.locale)}/film/${bookId}`;
    card.placements = [placement];
    card.feed = placement;
    return card;
  }

  class DramaBook {
    constructor() { this.map = new Map(); this.order = []; }
    add(item, feed) {
      const card = cardFromItem(item, feed);
      if (!card) return false;
      const prev = this.map.get(card.drama_id);
      if (prev) {
        const pa = JSON.stringify(prev.placements[0]);
        const pb = JSON.stringify(card.placements[0]);
        if (pa !== pb) prev.placements.push(card.placements[0]);
        if (prev.rating == null && card.rating != null) prev.rating = card.rating;
        if (prev.view_count == null && card.view_count != null) prev.view_count = card.view_count;
        if (prev.popularity == null && card.popularity != null) prev.popularity = card.popularity;
        for (const b of card.drama_badge) if (!prev.drama_badge.includes(b)) prev.drama_badge.push(b);
        return false;
      }
      this.map.set(card.drama_id, card);
      this.order.push(card.drama_id);
      return true;
    }
    list() { return this.order.map((id) => this.map.get(id)); }
  }

  function i18nLabel(props, locale, zhOrFallback) {
    const dict = zhDictOf(props, locale);
    if (dict[zhOrFallback]) return dict[zhOrFallback];
    return zhOrFallback;
  }

  async function scrapeHomepage(locale, book) {
    const html = await request(`${baseOf(locale)}/`);
    const props = extractNextData(html, 'dom').props.pageProps;
    const sections = [];

    (props.bigList || []).forEach((item, i) => {
      book.add(item, { locale, feed_section: 'Untukmu', section_id: 'bigList', section_name: i18nLabel(props, locale, '热门好剧'), section_position: 'homepage-banner', display_position: i + 1 });
    });
    sections.push({ feed_section: 'Untukmu', section_id: 'bigList', section_name: i18nLabel(props, locale, '热门好剧'), position: 'homepage-banner', total_items: (props.bigList || []).length });

    (props.smallData || []).forEach((section) => {
      const name = i18nLabel(props, locale, section.name);
      (section.items || []).forEach((item, i) => {
        book.add(item, { locale, feed_section: 'Untukmu', section_id: section.id, section_name: name, section_position: 'homepage', display_position: i + 1 });
      });
      sections.push({ feed_section: 'Untukmu', section_id: section.id, section_name: name, position: 'homepage', total_items: (section.items || []).length });
    });

    return { sections, props };
  }

  async function scrapeMoreSection(position, locale, book, maxPages, sectionOut, sectionSeen) {
    const props = extractNextData(await request(`${baseOf(locale)}/more/${position}`), `more ${position}`).props.pageProps;
    const sectionName = i18nLabel(props, locale, props.positionName);
    const data = props.moreData || {};
    const feed_section = position === 'top-hits' || position === 'trending' ? 'Daftar Peringkat' : 'Terbaru';
    const seen = sectionSeen.get(position) || new Set();
    sectionSeen.set(position, seen);

    const emit = (items, offset) => {
      items.forEach((item, i) => {
        book.add(item, {
          locale, feed_section, section_id: data.id != null ? data.id : null, section_name: sectionName,
          section_position: position, display_position: offset + i + 1,
          ranking_position: position === 'top-hits' || position === 'trending' ? offset + i + 1 : null,
        });
      });
    };
    const freshOf = (items) => {
      const fresh = [];
      for (const item of items) {
        const id = String(item.bookId || item.action || item.originalBookId || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        fresh.push(item);
      }
      return fresh;
    };

    const page1Fresh = freshOf(data.items || []);
    emit(page1Fresh, 0);
    sectionOut.push({ feed_section, section_id: data.id != null ? data.id : null, section_name: sectionName, position, page: 1, pages: props.pages || 1, total_items: page1Fresh.length });

    let runningOffset = page1Fresh.length;
    const maxPage = Math.min(props.pages || 1, maxPages);
    for (let p = 2; p <= maxPage; p++) {
      await sleepShared(DELAY_MS);
      let pProps;
      try { pProps = extractNextData(await request(`${baseOf(locale)}/more/${position}/${p}`), `more ${position} p${p}`).props.pageProps; }
      catch (e) { warnings.push(`more/${position} hal ${p}: ${e.message}`); break; }
      const fresh = freshOf((pProps.moreData && pProps.moreData.items) || []);
      if (!fresh.length) break;
      emit(fresh, runningOffset);
      runningOffset += fresh.length;
      sectionOut.push({ feed_section, section_id: (pProps.moreData && pProps.moreData.id) != null ? pProps.moreData.id : null, section_name: sectionName, position, page: p, pages: pProps.pages || props.pages || 1, total_items: fresh.length });
    }
  }

  async function categoriesOf(locale) {
    const props = extractNextData(await request(`${baseOf(locale)}/browse`), 'browse index').props.pageProps;
    return (props.types || []).filter((t) => t.id).map((t) => ({ category_id: t.id, category_name: t.name, category_slug: t.replaceName }));
  }

  function browsePageAdd(props, book, locale, catMeta) {
    const items = props.bookList || [];
    if (!items.length) return 0;
    const catName = i18nLabel(props, locale, props.typeTwoName && props.typeTwoName !== 'all' ? props.typeTwoName : 'Semua Drama');
    const offset = (catMeta && catMeta.offset) || 0;
    items.forEach((item, i) => {
      book.add(item, {
        locale, feed_section: 'Kategori', section_id: props.typeTwoId != null ? props.typeTwoId : (catMeta && catMeta.catId) || null,
        section_name: catName, section_position: catMeta && catMeta.section_position ? catMeta.section_position : props.typeTwoId,
        category_id: props.typeTwoId != null ? props.typeTwoId : (catMeta && catMeta.catId) || null, category_name: catName, display_position: offset + i + 1,
      });
    });
    return offset + items.length;
  }

  async function scrapeCategory(locale, book, catId, maxPages, catOut) {
    const props = extractNextData(await request(`${baseOf(locale)}/browse/${catId}`), `browse ${catId}`).props.pageProps;
    const catName = i18nLabel(props, locale, props.typeTwoName && props.typeTwoName !== 'all' ? props.typeTwoName : String(catId));
    let running = browsePageAdd(props, book, locale, { heading: catName, section_position: 'browse', catId, offset: 0 });
    catOut.push({ feed_section: 'Kategori', category_id: props.typeTwoId != null ? props.typeTwoId : catId, category_name: catName, page: 1, pages: props.pages || 0, total_running: running, added_this_page: props.bookList ? props.bookList.length : 0, kosong: (props.bookList || []).length === 0 ? 'tidak ada konten kategori ini pada lokal terpilih' : null });
    if (!running && (!props.bookList || !props.bookList.length)) return props.pages || 0;

    const maxPage = Math.min(props.pages || 1, maxPages);
    for (let p = 2; p <= maxPage; p++) {
      await sleepShared(DELAY_MS);
      try {
        const pProps = extractNextData(await request(`${baseOf(locale)}/browse/${catId}/${p}`), `browse ${catId} p${p}`).props.pageProps;
        const pageAdded = (pProps.bookList || []).length;
        running = browsePageAdd(pProps, book, locale, { heading: catName, section_position: 'browse', catId, offset: running });
        if (!pageAdded) break;
        catOut.push({ feed_section: 'Kategori', category_id: catId, category_name: catName, page: p, pages: pProps.pages || props.pages || running, total_running: running, added_this_page: pageAdded });
      } catch (e) { warnings.push(`browse ${catId} hal ${p}: ${e.message}`); break; }
    }
    return running;
  }

  async function scrapeSearch(query, locale, book, maxPages, searchOut) {
    const q = encodeURIComponent(query);
    const props = extractNextData(await request(`${baseOf(locale)}/search?searchValue=${q}`), 'search').props.pageProps;

    (props.bookList || []).forEach((item, i) => {
      book.add(item, { locale, feed_section: 'Pencarian', section_name: `Pencarian: ${query}`, section_position: 'search', display_position: i + 1 });
    });
    searchOut.push({
      query, page: props.pageNo || 1, pages: props.totalPage || 1, total_num: props.totalNum || null, added: (props.bookList || []).length,
      similar: (props.similarList || []).slice(0, 8).map((s) => ({ drama_id: s.bookId, title: s.bookName, cover_url: stripCover(s.cover), rating: num(s.ratings), genre: s.typeTwoNames || [], web_url: `${baseOf(locale)}/film/${s.bookId}` })),
    });

    const maxPage = Math.min(props.totalPage || 1, maxPages);
    let runningSearch = (props.bookList || []).length;
    for (let p = 2; p <= maxPage; p++) {
      await sleepShared(DELAY_MS);
      try {
        const pProps = extractNextData(await request(`${baseOf(locale)}/search/${p}?searchValue=${q}`), `search p${p}`).props.pageProps;
        const items = pProps.bookList || [];
        if (!items.length) break;
        items.forEach((item, i) => {
          book.add(item, { locale, feed_section: 'Pencarian', section_name: `Pencarian: ${query}`, section_position: 'search', display_position: runningSearch + i + 1 });
        });
        runningSearch += items.length;
        searchOut.push({ query, page: p, pages: pProps.totalPage || 1, total_num: pProps.totalNum, added: items.length, running: runningSearch, similar: [] });
      } catch (e) { warnings.push(`search hal ${p}: ${e.message}`); break; }
    }
  }

  function videoIdOf(ch) {
    const u = ch.mp4 || ch.m3u8Url || '';
    const m = u.match(/\/(\d+_\d)\//);
    if (m) return m[1];
    return nn(ch.id);
  }

  function resolutionOf(ch) {
    const u = ch.mp4 || ch.m3u8Url || '';
    const m = u.match(/\.(\d{3,4})p/);
    if (m) return `${m[1]}p`;
    return null;
  }

  async function scrapeDetail(bookId, locale, probeCount) {
    const props = extractNextData(await request(`${baseOf(locale)}/film/${bookId}`), `film ${bookId}`).props.pageProps;
    const info = props.bookInfo || {};
    const chapters = props.chapterList || [];

    const detail = {
      drama_id: String(info.bookId || bookId), title: info.bookName || null, cover_url: stripCover(info.cover),
      thumbnail_url: chapters.length && chapters[0].cover ? stripCover(chapters[0].cover) : stripCover(info.cover),
      description: info.introduction || null, genre: info.typeTwoNames || [],
      category: !!(info.typeTwoList && info.typeTwoList[0]) ? info.typeTwoList[0].name : info.typeTwoName || null,
      tags: info.tags || info.labels || [], country: null, language: langLabel(info.language) || langLabel(info.simpleLanguage),
      subtitle_languages: [], dubbing_languages: [], release_date: info.firstShelfTime || null, update_date: info.shelfTime || null,
      drama_status: statusLabel(info) || (chapters.some((c) => c.new) ? 'Ongoing' : 'Completed'),
      total_episodes: num(info.chapterCount) || chapters.length, rating: null, popularity: num(info.viewCount),
      view_count: num(info.viewCount), view_count_display: null, follow_count: num(info.followCount),
      author: info.author || null, type_one: info.typeOneName || null, aliases: info.alias ? [info.alias] : [],
      protagonist: info.protagonist || null, drama_badge: isNewRelease(info) ? ['Terbaru'] : [],
      web_url: `${baseOf(locale)}/film/${String(info.bookId || bookId)}`, placements: [], recommendation_status: 'DIRECT_DETAIL',
      category_id: !!(info.typeTwoList && info.typeTwoList[0]) ? info.typeTwoList[0].id : null,
      category_name: !!(info.typeTwoList && info.typeTwoList[0]) ? info.typeTwoList[0].name : null,
      feed: null, categories_detail: (info.typeTwoList || []).map((c) => ({ category_id: c.id, category_name: c.name, category_slug: c.replaceName })),
      ui_languages: props.languages || [], shelf_time: info.shelfTime || null, first_shelf_time: info.firstShelfTime || null,
      episode_tabs: props.tabData || [],
      recommends: (props.recommends || []).slice(0, 12).map((r) => ({ drama_id: r.bookId, title: r.bookName, cover_url: stripCover(r.cover), rating: num(r.ratings), genre: r.typeTwoNames || [], tags: r.tags || r.labels || [], popularity: num(r.viewCount), web_url: `${baseOf(locale)}/film/${r.bookId}` })),
      episodes: chapters.map((ch, i) => ({
        episode_id: String(ch.id), episode_number: num(ch.index) != null ? num(ch.index) + 1 : i + 1,
        episode_title: localizedEpisodeTitle(ch.name).title, episode_title_original: localizedEpisodeTitle(ch.name).original,
        episode_duration: num(ch.duration) != null ? Math.round(ch.duration / 1000) : null, episode_duration_ms: num(ch.duration),
        episode_access: ch.unlock === true ? 'FREE' : ch.unlock === false ? 'VIP' : 'UNKNOWN', trailer_url: null, rating: null, popularity: null,
        rank_index: /^0*\d+$/.test(String(ch.indexStr || '')) ? num(ch.indexStr) : null, display_position: i + 1, update_time: ch.utime || null,
        unit_price: num(ch.chapterPrice), is_new: ch.new === true ? true : null, video_id: videoIdOf(ch),
        playback_type: ch.m3u8Flag ? 'HLS_STREAM' : ch.mp4 ? 'MP4_DIRECT' : ch.unlock === false ? 'LOCKED' : 'UNKNOWN',
        stream_format: ch.m3u8Url ? 'HLS' : ch.mp4 ? 'MP4' : null, video_resolution: resolutionOf(ch), video_codec: null, audio_codec: null,
        video_duration: num(ch.duration) != null ? Math.round(ch.duration / 1000) : null, video_bitrate: null, frame_rate: null,
        audio_tracks: [], subtitle_tracks: [], subtitle_url: null, stream_url_hls: ch.m3u8Url || null, stream_url_mp4: ch.mp4 || null,
        thumbnail_url: ch.cover ? stripCover(ch.cover) : null, preview_url: ch.cover || null, drm_protection: false,
        playback_status: ch.mp4 || ch.m3u8Url ? 'AVAILABLE' : ch.unlock === false ? 'LOCKED_VIP' : 'UNKNOWN', playback_probe: null,
      })),
    };

    const probeList = probeCount && probeCount > 0 ? chapters.slice(0, probeCount).filter((c) => c.m3u8Url || c.mp4) : [];
    return { detail, chapters, probeList };
  }

  function hlsAttrs(s) {
    const out = {};
    const re = /([A-Z0-9-]+)=("[^"]*"|[^,]+)/g;
    let m;
    while ((m = re.exec(s))) out[m[1]] = m[2].replace(/^"|"$/g, '');
    return out;
  }

  async function probeHls(chapter) {
    const out = {
      probed: false, video_resolution: null, video_codec: null, audio_codec: null, video_bitrate: null,
      frame_rate: null, audio_tracks: [], subtitle_tracks: [], subtitle_url: null, video_duration: null,
      drm_protection: false, playback_status: 'UNKNOWN',
    };
    const url = chapter.m3u8Url || chapter.mp4;
    if (!url) { out.playback_status = 'NO_SOURCE'; return out; }
    try {
      const body = await request(url, { headers: { 'User-Agent': UAS[0], Accept: '*/*', Referer: 'https://www.dramaboxapp.com/' }, timeout: 15000, maxContentLength: 2 * 1024 * 1024 });
      out.probed = true;
      out.playback_status = 'PLAYABLE';

      if (body.includes('#EXT-X-STREAM-INF')) {
        const variant = body.match(/#EXT-X-STREAM-INF:([^\n]+)\n([^\n]+)/);
        if (variant) {
          const attrs = hlsAttrs(variant[1]);
          if (attrs.RESOLUTION) out.video_resolution = attrs.RESOLUTION;
          if (attrs.CODECS) {
            const codecs = attrs.CODECS.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
            if (codecs[0]) out.video_codec = codecs[0];
            if (codecs[1]) out.audio_codec = codecs[1];
          }
          if (attrs.BANDWIDTH) out.video_bitrate = Math.round(attrs.BANDWIDTH / 1000);
          if (attrs['FRAME-RATE']) out.frame_rate = parseFloat(attrs['FRAME-RATE']) || null;
        }
        [...body.matchAll(/#EXT-X-MEDIA:([^\n]+)/g)].forEach((m) => {
          const md = hlsAttrs(m[1]);
          if (md.TYPE === 'AUDIO') out.audio_tracks.push({ language: md.LANGUAGE || md.NAME || null, name: md.NAME || null, uri: nn(md.URI) });
          else if (md.TYPE === 'SUBTITLES' || md.TYPE === 'CLOSED-CAPTIONS') {
            out.subtitle_tracks.push({ language: md.LANGUAGE || md.NAME || null, name: md.NAME || null, kind: md.TYPE });
            if (md.URI && !out.subtitle_url) out.subtitle_url = md.URI;
          }
        });
      } else {
        const durs = [...body.matchAll(/#EXTINF:([\d.]+)/g)].map((m) => parseFloat(m[1]));
        if (durs.length) out.video_duration = Math.round(durs.reduce((a, b) => a + b, 0) * 10) / 10;
        if (/EXT-X-KEY:(?!.*METHOD=NONE)/.test(body)) out.drm_protection = true;
      }

      const res = resolutionOf(chapter);
      if (!out.video_resolution && res) out.video_resolution = res;
      return out;
    } catch (e) {
      out.playback_status = 'PROBE_GAGAL: ' + ((e && e.message) || e);
      return out;
    }
  }

  function applyProbe(ep, probe) {
    if (!ep || !probe) return false;
    if (probe.video_resolution) ep.video_resolution = probe.video_resolution;
    ep.video_codec = probe.video_codec; ep.audio_codec = probe.audio_codec; ep.video_bitrate = probe.video_bitrate;
    ep.frame_rate = probe.frame_rate; ep.audio_tracks = probe.audio_tracks; ep.subtitle_tracks = probe.subtitle_tracks;
    ep.subtitle_url = probe.subtitle_url;
    if (probe.video_duration != null) ep.video_duration = probe.video_duration;
    if (probe.drm_protection) ep.drm_protection = probe.drm_protection;
    ep.playback_status = probe.playback_status;
    ep.playback_probe = probe.probed ? 'm3u8' : null;
    return true;
  }

  async function scrapeGooglePlay() {
    const cheerio = getCheerio();
    const html = await request(PLAY_URL, { headers: { 'User-Agent': UAS[2], Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' }, retries: 5 });
    const $ = cheerio.load(html);

    let ld = null;
    $('script[type="application/ld+json"]').each((i, el) => {
      try { const j = JSON.parse($(el).text()); if (j['@type'] === 'SoftwareApplication') ld = j; } catch (e) {}
    });

    const pairs = [];
    $('div.wVqUob').each((i, el) => {
      const a = $(el).find('div.ClM7O').first().text().trim();
      const b = $(el).find('div.g1rdde').first().text().trim();
      if (a && b) pairs.push({ value: a, label: b });
    });
    const dlPair = pairs.find((p) => /download/i.test(p.label)) || pairs[0];

    const devName = (ld && ld.author && ld.author.name) || null;
    const devUrl = (ld && ld.author && ld.author.url) || null;
    const iap = /In-app purchases/.test(html);
    const atpRank = html.match(/"ClM7O">([^<]+)<\/div>\s*<div class="g1rdde">Downloads/);
    const offers = (ld && ld.offers) || [];

    return {
      title: (ld && ld.name) || ($('h1').first().text().trim() || null), package: APPID_PLAY, url: PLAY_URL,
      developer: devName, developer_url: nn(devUrl), icon_url: nn(ld && ld.image), description: nn(ld && ld.description),
      genre: nn(ld && ld.applicationCategory) || 'Entertainment', content_rating: (ld && ld.contentRating) || null,
      rating: (ld && ld.aggregateRating && Number(ld.aggregateRating.ratingValue)) || null,
      rating_count: (ld && ld.aggregateRating && Number(ld.aggregateRating.ratingCount)) || null,
      downloads: (atpRank && atpRank[1]) || (dlPair && dlPair.value) || null,
      price: offers.length ? String(offers[0].price) : null, price_currency: offers.length ? offers[0].priceCurrency : null,
      in_app_purchases: iap, availability: offers.length ? offers[0].availability : null, lang_page: 'en', scraped_at: new Date().toISOString(),
    };
  }

  function argval(argv, flag, envKey) {
    const i = argv.indexOf(flag);
    if (i !== -1 && argv[i + 1] != null && !argv[i + 1].startsWith('--')) return String(argv[i + 1]);
    if (envKey && process.env[envKey]) return String(process.env[envKey]);
    return null;
  }

  function findEpisode(detail, chapterId) {
    return detail && detail.episodes ? detail.episodes.find((e) => e.episode_id === String(chapterId)) : null;
  }

  function mergeDetail(card, det) {
    Object.assign(card, {
      title: det.title || card.title, cover_url: det.cover_url || card.cover_url, thumbnail_url: det.thumbnail_url || card.thumbnail_url,
      description: det.description || card.description, genre: det.genre && det.genre.length ? det.genre : card.genre,
      category: det.category || card.category, tags: det.tags && det.tags.length ? det.tags : card.tags,
      language: det.language || card.language, subtitle_languages: det.subtitle_languages || card.subtitle_languages,
      dubbing_languages: det.dubbing_languages || card.dubbing_languages, release_date: det.release_date || card.release_date,
      update_date: det.update_date || card.update_date, drama_status: det.drama_status || card.drama_status,
      total_episodes: det.total_episodes || card.total_episodes, popularity: det.popularity != null ? det.popularity : card.popularity,
      view_count: det.view_count != null ? det.view_count : card.view_count, view_count_display: card.view_count_display,
      follow_count: det.follow_count != null ? det.follow_count : card.follow_count, author: det.author || card.author,
      type_one: det.type_one || card.type_one, aliases: det.aliases && det.aliases.length ? det.aliases : card.aliases,
      protagonist: det.protagonist || card.protagonist,
      drama_badge: Array.from(new Set([...(card.drama_badge || []), ...(det.drama_badge || [])])),
      category_id: det.category_id != null ? det.category_id : (card.category_id != null ? card.category_id : null),
      category_name: det.category_name || (card.category_name || null), recommendation_status: card.recommendation_status || 'DIRECT_DETAIL',
      web_url: det.web_url || card.web_url, categories_detail: det.categories_detail, ui_languages: det.ui_languages,
      episode_tabs: det.episode_tabs, recommends: det.recommends,
    });
  }

  async function main(argv) {
    const locale = argval(argv, '--locale', 'LOCALE') || 'in';
    if (!LOCALES.includes(locale)) {
      console.error(`Locale tidak valid: ${locale}. Pilihan: ${LOCALES.join('|')}`);
      process.exit(1);
    }

    const fullMode = argv.includes('--full');
    const noPlay = argv.includes('--no-play');
    const explicitPages = argval(argv, '--pages', 'PAGES') != null ? parseInt(argval(argv, '--pages', 'PAGES'), 10) : null;
    const maxPages = fullMode ? (explicitPages || (argv.includes('--full-all-pages') ? 999 : 3)) : explicitPages || 1;
    const detailAll = parseInt(argval(argv, '--detail-all', 'DETAIL_ALL') || '0', 10) || (fullMode ? 10 : 6);
    const playbackProbe = parseInt(argval(argv, '--playback', 'PLAYBACK') == null ? '2' : argval(argv, '--playback', 'PLAYBACK'), 10) || 0;
    const idsFlag = argval(argv, '--id', 'DRAMA_ID');
    const catFlag = argval(argv, '--category', 'CATEGORY');
    const searchQ = argval(argv, '--search', 'SEARCH');
    const outFile = argval(argv, '--out', 'OUT');

    const meta = {
      scraper: `pantok-scrapers/dramabox`, engine: 'axios + cheerio (ringan, tanpa headless browser)',
      targets: [PLAY_URL, APP_W], locale, mode: argv.length ? argv.join(' ') : 'default', scraped_at: new Date().toISOString(),
      config: { retries: RETRIES, timeout_ms: TIMEOUT_MS, concurrency: CONCURRENCY, delay_ms: DELAY_MS, playback_probe_per_drama: playbackProbe },
    };

    const book = new DramaBook();
    const steps = [];
    let appInfo = null;
    const searchOut = [];
    let categories = [];
    const catOut = [];
    const moreOut = [];
    const sectionSeen = new Map();
    let homeSections = [];

    if (noPlay) steps.push('google_play dilewati (--no-play)');
    else {
      for (let att = 1; att <= 2 && !appInfo; att++) {
        try { appInfo = await scrapeGooglePlay(); steps.push('google_play OK'); }
        catch (e) { warnings.push(`google_play (percobaan ${att}): ${e.message}`); if (att < 2) await sleepShared(5000); }
      }
    }

    if (idsFlag) {
      const ids = idsFlag.split(',').map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
      const got = await pool(ids, async (id) => {
        await sleepShared(DELAY_MS);
        const d = await scrapeDetail(id, locale, playbackProbe);
        for (const ch of d.probeList) applyProbe(findEpisode(d.detail, ch.id), await probeHls(ch));
        return d.detail;
      });
      for (const det of got) {
        if (!det || det.error) { if (det && det.error) warnings.push(`detail ${det.for_id || ''}: ${det.error}`); continue; }
        book.add({
          bookId: det.drama_id, bookName: det.title, cover: det.cover_url, introduction: det.description,
          typeTwoNames: det.genre, tags: det.tags, viewCount: det.popularity, chapterCount: det.total_episodes,
          firstShelfTime: det.release_date, shelfTime: det.update_date, language: 'ENGLISH', typeOneName: det.type_one,
          alias: det.aliases.length ? det.aliases[0] : null, protagonist: det.protagonist,
        }, { locale, feed_section: 'Detail', section_id: det.drama_id, section_name: 'Detail Drama', section_position: 'film', display_position: null });
        const card = book.map.get(String(det.drama_id));
        if (card) { card.episodes = det.episodes; mergeDetail(card, det); }
      }
      steps.push(`detail ${got.filter((g) => g && !g.error).length}/${ids.length} drama OK`);
    } else {
      try { const home = await scrapeHomepage(locale, book); homeSections = home.sections; steps.push('homepage OK'); }
      catch (e) { warnings.push(`homepage: ${e.message}`); }
      for (const pos of FEED_POSITIONS) {
        await sleepShared(DELAY_MS);
        try { await scrapeMoreSection(pos, locale, book, maxPages, moreOut, sectionSeen); steps.push(`more:${pos} OK`); }
        catch (e) { warnings.push(`more ${pos}: ${e.message}`); }
      }
      if (catFlag) {
        const cats = catFlag.split(',').map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
        for (const cid of cats) {
          await sleepShared(DELAY_MS);
          try { await scrapeCategory(locale, book, cid, maxPages, catOut); steps.push(`kategori:${cid} OK`); }
          catch (e) { warnings.push(`kategori ${cid}: ${e.message}`); }
        }
      } else if (fullMode) {
        let catList = [];
        try { catList = await categoriesOf(locale); } catch (e) { warnings.push(`kategori index: ${e.message}`); }
        for (const cat of catList) {
          await sleepShared(DELAY_MS);
          try { await scrapeCategory(locale, book, cat.category_id, maxPages, catOut); }
          catch (e) { warnings.push(`kategori ${cat.category_id}: ${e.message}`); }
        }
        steps.push(`kategori penuh: ${catList.length} kategori`);
      }
      if (searchQ) {
        try { await scrapeSearch(searchQ, locale, book, Math.min(2, maxPages), searchOut); steps.push('pencarian OK'); }
        catch (e) { warnings.push(`pencarian: ${e.message}`); }
      }
    }

    if (!idsFlag) {
      const priority = [];
      const rest = [];
      for (const card of book.list()) {
        const rank = card.placements.some((p) => p.section_position === 'top-hits' || p.section_position === 'trending');
        (rank ? priority : rest).push(card.drama_id);
      }
      const detailIds = [...priority, ...rest].slice(0, detailAll).filter((id) => !book.map.get(id).episodes);
      if (detailIds.length) {
        await pool(detailIds, async (id) => {
          await sleepShared(DELAY_MS);
          const d = await scrapeDetail(id, locale, playbackProbe);
          for (const ch of d.probeList) applyProbe(findEpisode(d.detail, ch.id), await probeHls(ch));
          const card = book.map.get(String(d.detail.drama_id));
          if (card) { card.episodes = d.detail.episodes; mergeDetail(card, d.detail); }
          return true;
        });
        steps.push(`detail/${detailIds.length} drama teratas + probe playback`);
      }
    }

    try { categories = await categoriesOf(locale); steps.push('daftar kategori OK'); }
    catch (e) { warnings.push(`kategori ok: ${e.message}`); }

    const dramas = book.list();
    const ranking = {};
    for (const pos of ['top-hits', 'trending']) {
      const rows = dramas.filter((d) => d.placements.some((p) => p.section_position === pos))
        .map((d) => ({ d, best: Math.min(...d.placements.filter((p) => p.section_position === pos).map((p) => p.display_position)) }))
        .sort((a, b) => a.best - b.best)
        .map((x, i) => ({ ranking_position: i + 1, section_position: x.best, drama_id: x.d.drama_id, title: x.d.title, rating: x.d.rating, popularity: x.d.popularity, view_count_display: x.d.view_count_display, badges: x.d.drama_badge }));
      if (rows.length) ranking[pos === 'top-hits' ? 'Drama Terpopuler' : 'Sedang Tren'] = rows;
    }

    const result = {
      meta: Object.assign(meta, {
        http_stats: stats, steps_ok: steps, warnings: warnings.filter((v, i, a) => a.indexOf(v) === i),
        counts: {
          dramas: dramas.length, with_detail_episodes: dramas.filter((d) => d.episodes).length,
          total_episode_scraped: dramas.reduce((a, d) => a + (d.episodes ? d.episodes.length : 0), 0),
          feed_sections: homeSections.length + moreOut.length + catOut.length + searchOut.length,
          categories: categories.length, ranking_rows: Object.values(ranking).reduce((a, r) => a + r.length, 0),
        },
        notes: {
          metode: 'Baca NEXT_DATA halaman web statis (SSG/SSR) + parse manifest HLS. Tanpa Playwright/Puppeteer/Selenium.',
          feed_section: 'Untukmu = beranda; Daftar Peringkat = more/top-hits & more/trending; Terbaru = must-sees & hidden-gems; Kategori = /browse; Pencarian = /search',
          episode_access: 'FREE = unlock:true, VIP = perlu dibuka',
          subtitle_dubbing: 'bila tidak disediakan halaman web akan berupa array kosong',
          signed_urls: 'URL mp4/m3u8 berisi tanda tangan berbatas waktu (Expires), scraper ulang akan di-generate ulang',
          kolom_kosong: 'country & trailer_url tidak diekspos pada dramaboxapp.com -> null',
        },
      }),
      app_info_dramabox_googleplay: appInfo,
      feed_sections: { homepage: homeSections, more: moreOut, kategori: catOut, pencarian: searchOut },
      ranking, categories, search: searchOut.length ? searchOut : null, dramas,
    };

    result.dramas = result.dramas.map((d) => {
      const best = d.placements.find((p) => p.feed_section !== 'Detail' && p.display_position != null) || d.placements[0] ||
        { feed_section: 'Detail', section_id: d.drama_id, section_name: 'Detail Drama', section_position: 'film', display_position: null, ranking_position: null };
      d.feed = best;
      if (!d.recommendation_status) d.recommendation_status = recStatusOf(best.feed_section);
      if (d.category_id == null && best.category_id != null) d.category_id = best.category_id;
      if (!d.category_name && best.category_name) d.category_name = best.category_name;
      if (!d.drama_badge) d.drama_badge = [];
      if (d.episodes) {
        d.episode_count_scraped = d.episodes.length;
        d.episodes_free_vip = { free: d.episodes.filter((e) => e.episode_access === 'FREE').length, vip: d.episodes.filter((e) => e.episode_access === 'VIP').length };
      }
      return d;
    });

    const outPath = outFile || `hasil-dramabox-${Date.now()}.json`;
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2));

    console.log('==== DRAMABOX SCRAPER SELESAI ====');
    console.log(`Lokal        : ${locale}`);
    console.log(`HTTP         : ${stats.requests} req, ${stats.retries} retry, ${stats.ok} sukses, ${stats.fail} gagal`);
    if (appInfo) console.log(`Google Play  : ${appInfo.title} | rating ${appInfo.rating} (${appInfo.rating_count} ulasan) | downloads ${appInfo.downloads}`);
    console.log(`Dramas       : ${result.meta.counts.dramas} (${result.meta.counts.with_detail_episodes} detail penuh, ${result.meta.counts.total_episode_scraped} episode)`);
    console.log(`Peringkat    : ${Object.values(ranking).reduce((a, r) => a + r.length, 0)} baris | Kategori: ${categories.length}`);
    if (warnings.length) console.log(`Peringatan   : ${[...new Set(warnings)].slice(0, 6).join(' | ')}`);
    console.log(`Output       : ${path.resolve(outPath)}`);

    const hasilKosong = !result.dramas.length && !result.app_info_dramabox_googleplay;
    if (hasilKosong) { console.error('PERINGATAN AKHIR: hasil masih kosong total.'); process.exitCode = 2; }

    return result;
  }

  return { main };
})();

/* ============================================================================
 * CLI DISPATCHER
 * ========================================================================= */
function printMainHelp() {
  console.log(`PANTOK SCRAPERS — All In One

Usage:
  node pantok-scrapers.js <scraper> [args...]

Scrapers:
  tiktoksearch   Scrape video TikTok berdasarkan query/keyword (Playwright)
  ttstalk        Scrape profil TikTok via username atau nama (Playwright)
  comments       Ambil komentar + reply video TikTok (tik.ninja API)
  getdl          Download/resolve media 14+ platform (getdl.space API)
  tikip          Analitik akun TikTok mendalam (tikip.us API + DoH)
  stiker         Ambil sticker dari komentar video TikTok
  dramabox       Scrape katalog drama pendek DramaBox (axios + cheerio)

Contoh:
  node pantok-scrapers.js tiktoksearch "kucing lucu" --limit 12 --json
  node pantok-scrapers.js ttstalk "@razeerh.edukasi"
  node pantok-scrapers.js comments "https://www.tiktok.com/@user/video/123" --replies
  node pantok-scrapers.js getdl "https://www.youtube.com/watch?v=xxx" --no-site
  node pantok-scrapers.js tikip "@username"
  node pantok-scrapers.js stiker "https://vt.tiktok.com/xxx/" --limit=10
  node pantok-scrapers.js dramabox --locale in --no-play

Jalankan "node pantok-scrapers.js <scraper> --help" untuk opsi tiap scraper
(tidak semua scraper punya --help, beberapa langsung tampilkan error pemakaian).`);
}

async function dispatch() {
  const argv = process.argv.slice(2);
  const sub = argv[0];
  const rest = argv.slice(1);

  const table = {
    tiktoksearch: ModTiktokSearch.main,
    ttstalk: ModTtStalk.main,
    comments: ModComments.main,
    getdl: ModGetdl.main,
    tikip: ModTikip.main,
    stiker: ModStiker.main,
    dramabox: ModDramabox.main,
  };

  if (!sub || sub === '--help' || sub === '-h') {
    printMainHelp();
    process.exit(sub ? 0 : 1);
  }

  const fn = table[sub];
  if (!fn) {
    console.error(`Scraper tidak dikenal: "${sub}"`);
    console.error(`Pilihan: ${Object.keys(table).join(', ')}`);
    console.error('Jalankan "node pantok-scrapers.js --help" untuk bantuan.');
    process.exit(1);
  }

  try {
    await fn(rest);
  } catch (e) {
    console.error('[fatal]', (e && e.stack) || e);
    process.exit(1);
  }
}

process.on('uncaughtException', (e) => {
  console.error('Kesalahan internal tidak tertangani:', (e && e.message) || String(e));
  process.exit(1);
});
process.on('unhandledRejection', (e) => {
  console.error('Promise rejection tidak tertangani:', (e && e.message) || String(e));
  process.exit(1);
});

if (require.main === module) {
  dispatch();
}

module.exports = {
  ModTiktokSearch, ModTtStalk, ModComments, ModGetdl, ModTikip, ModStiker, ModDramabox,
};
