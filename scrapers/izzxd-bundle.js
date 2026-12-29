/**
 * All-in-One Scraper Bundle
 * Creator: IzzXd
 * Saluran: https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325
 * Note: pliss guys jangan di klaim 100% buatan lu, lu boleh kok modifikasi trs share lagi tapi tolong jangan ilangin header creator sama ch-nya
 *
 * Modules bundled:
 *  - wtrlab        (WTR-LAB Novel Scraper)
 *  - komikstation  (KomikStation Scraper)
 *  - applemusic    (Apple Music Scraper)
 *  - komiku        (Komiku Scraper)
 *  - komikcast     (Komikcast Scraper)
 *  - donghive      (Donghive Scraper)
 *  - moviezone     (MovieZone Scraper)
 *  - bilibili      (Bilibili / Bstation Scraper)
 *  - tiktok        (TikTok Search & Downloader)
 *  - vidbox        (VidBox Scraper)
 *  - donghuafilm   (DonghuaFilm Scraper)
 *  - reelshort     (ReelShort Drama Scraper)
 *  - oppadrama     (oppadrama)
 *  - bacaln        (bacaln)
 *  - drakorid      (Drakorid Scraper)
 *  - anichin       (anichinv2 scrape)
 *  - youtube       (YouTube Search + Downloader)
 */

/* =========================================================================
 * SHARED DEPENDENCIES
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const zlib = require('zlib');
const vm = require('vm');
const { URL, URLSearchParams } = require('url');
const axios = require('axios');
const cheerio = require('cheerio');

let HttpsProxyAgent = null;
let SocksProxyAgent = null;
try {
    ({ HttpsProxyAgent } = require('https-proxy-agent'));
    ({ SocksProxyAgent } = require('socks-proxy-agent'));
} catch (_) { /* optional deps */ }

/* =========================================================================
 * SHARED CRYPTO CTX GUARD (Creator/Saluran/Note hash check)
 * ========================================================================= */
const SHARED_P = ["fJMupwGtP5IrlSHzB608x3nEdfsErTvFeMd081GnP5Ap", "w3XyVqs9w32RI6cD+GrEeJYnpgT4PsEolCOiAao8xw=="];
const SHARED_K = [0x4d, 0xa1, 0x17, 0xc3, 0x62, 0x9e, 0x0b, 0xf4];

function _ld() {
    const raw = Buffer.from(SHARED_P.join(''), 'base64');
    const out = Buffer.alloc(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw[i] ^ SHARED_K[i % SHARED_K.length];
    return out.toString('utf8');
}

function _hd() {
    try {
        const src = fs.readFileSync(__filename, 'utf8');
        const m = src.match(/^\s*\/\*\*[\s\S]*?\*\//);
        if (!m) return '';
        const keys = ['Creator:', 'Saluran:', 'Note:'];
        const lines = m[0].split('\n').map(l => l.replace(/^\s*\*?\s*/, '').replace(/\s+/g, ''));
        const pick = keys.map(k => lines.find(l => l.startsWith(k)));
        if (pick.some(x => !x)) return '';
        return crypto.createHash('sha256').update(pick.join('')).digest('hex');
    } catch (_) {
        return '';
    }
}

function _ck() {
    const h = _hd();
    if (!h || h !== _ld()) throw new Error('ctx invalid');
}

/* =========================================================================
 * MODULE: wtrlab
 * ========================================================================= */
const wtrlab = (() => {
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325';
    const BASE_URL = 'https://wtr-lab.com';
    const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const HTTP_RE = /^https?:\x2f\x2f/i;

    function fmtSuccess(t0, payload) {
        return { Creator: CREATOR, Saluran: SALURAN, time: `${Date.now() - t0}ms`, ...payload, status: true };
    }
    function fmtError(t0, err) {
        return { Creator: CREATOR, Saluran: SALURAN, time: `${Date.now() - t0}ms`, status: false, error: err?.message || String(err) };
    }
    function cleanMarkup(text) {
        if (!text) return '';
        return String(text).replace(/%\{([^|}]+)\|[^}]+\}/g, '$1').replace(/\r/g, '').trim();
    }
    function buildNovelUrl(rawId, slug) {
        if (!rawId) return null;
        return `${BASE_URL}/en/novel/${rawId}/${slug || 'novel'}`;
    }
    function formatNovelStatus(code) {
        if (code === 0) return 'Ongoing';
        if (code === 1) return 'Completed';
        if (code === 2) return 'Hiatus';
        return code ?? null;
    }
    function normalizeNovelCard(item) {
        const rawId = item.raw_id || item.id;
        const data = item.data || {};
        return {
            id: item.id || null,
            rawId: rawId || null,
            slug: item.slug || null,
            title: cleanMarkup(data.title || item.title || ''),
            author: cleanMarkup(data.author || item.author || '') || null,
            chapterCount: item.chapter_count ?? item.raw_chapter_count ?? 0,
            rating: item.rating ?? null,
            views: item.view_count ?? item.view ?? null,
            novelStatus: formatNovelStatus(item.status),
            cover: data.image || null,
            description: cleanMarkup(data.description || ''),
            url: buildNovelUrl(rawId, item.slug)
        };
    }
    async function apiRequest(url, options = {}) {
        _ck();
        const res = await axios({
            url: HTTP_RE.test(url) ? url : `${BASE_URL}${url}`,
            method: options.method || 'GET',
            data: options.data,
            timeout: options.timeout || 25000,
            headers: {
                'User-Agent': UA,
                'Accept': options.accept || 'application/json, text/html;q=0.9, */*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'Origin': BASE_URL,
                'Referer': options.referer || `${BASE_URL}/en`,
                ...(options.headers || {})
            }
        });
        return res.data;
    }
    function extractNextProps(html) {
        const m = String(html).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (!m) throw new Error('Data Next.js tidak ditemukan pada halaman WTR-LAB');
        const parsed = JSON.parse(m[1]);
        return parsed?.props?.pageProps || {};
    }
    function parseTargetInput(input) {
        const raw = String(input || '').trim();
        if (!raw) throw new Error('Slug, ID, atau URL novel diperlukan');
        const fullMatch = raw.match(/\/novel\/(\d+)(?:\/([^/?#]+))?(?:\/chapter-(\d+))?/i);
        if (fullMatch) {
            return { rawId: Number(fullMatch[1]), slug: fullMatch[2] || null, chapterNo: fullMatch[3] ? Number(fullMatch[3]) : null };
        }
        if (/^\d+$/.test(raw)) return { rawId: Number(raw), slug: null, chapterNo: null };
        const pathMatch = raw.match(/^(\d+)\/([^/?#]+)(?:\/chapter-(\d+))?$/i);
        if (pathMatch) {
            return { rawId: Number(pathMatch[1]), slug: pathMatch[2], chapterNo: pathMatch[3] ? Number(pathMatch[3]) : null };
        }
        return { rawId: null, slug: raw.replace(/^\/+|\/+$/g, ''), chapterNo: null };
    }
    async function resolveNovelTarget(input) {
        const parsed = parseTargetInput(input);
        if (parsed.rawId) return parsed;
        const queryText = parsed.slug.replace(/-/g, ' ');
        const res = await apiRequest('/api/search', {
            method: 'POST',
            data: { text: queryText },
            headers: { 'Content-Type': 'application/json' }
        });
        const list = Array.isArray(res?.data) ? res.data : [];
        const exact = list.find(x => x.slug === parsed.slug) || list[0];
        if (!exact || !exact.raw_id) throw new Error(`Novel "${input}" tidak ditemukan di WTR-LAB`);
        return { rawId: Number(exact.raw_id), slug: exact.slug, chapterNo: parsed.chapterNo };
    }
    function applyGlossaryTerms(line, terms) {
        if (!Array.isArray(terms) || terms.length === 0) return line;
        return line.replace(/※(\d+)[⛬〓]/g, (full, idx) => {
            const entry = terms[Number(idx)];
            if (entry && entry[0]) return String(entry[0]).replace(/_/g, '');
            return full;
        });
    }
    function formatChapterParagraphs(body, terms) {
        if (!Array.isArray(body)) return [];
        const out = [];
        for (const rawLine of body) {
            if (typeof rawLine !== 'string') continue;
            if (/^\s*\[(?:part:[^\]]+|image)\]\s*$/i.test(rawLine)) continue;
            const cleaned = applyGlossaryTerms(rawLine, terms).replace(/\s+/g, ' ').trim();
            if (cleaned) out.push(cleaned);
        }
        return out;
    }
    async function latest(page = 1, orderBy = 'update') {
        const t0 = Date.now();
        try {
            _ck();
            const p = Math.max(1, parseInt(page, 10) || 1);
            const sort = String(orderBy || 'update').trim();
            const html = await apiRequest(`/en/novel-list?orderBy=${encodeURIComponent(sort)}&page=${p}`);
            const props = extractNextProps(html);
            const results = (props.series || []).map(normalizeNovelCard);
            return fmtSuccess(t0, { page: p, orderBy: sort, total: results.length, totalCatalog: props.count ?? null, results });
        } catch (err) { return fmtError(t0, err); }
    }
    async function ranking(type = 'daily', page = 1) {
        const t0 = Date.now();
        try {
            _ck();
            const allowed = ['daily', 'weekly', 'monthly', 'all'];
            const kind = allowed.includes(String(type || '').toLowerCase()) ? String(type).toLowerCase() : 'daily';
            const p = Math.max(1, parseInt(page, 10) || 1);
            const html = await apiRequest(`/en/ranking/${kind}?page=${p}`);
            const props = extractNextProps(html);
            const list = Array.isArray(props.list) ? props.list : [];
            const results = list.map((item, idx) => ({ rank: (p - 1) * 10 + idx + 1, ...normalizeNovelCard(item) }));
            return fmtSuccess(t0, { type: kind, page: p, total: results.length, totalCatalog: props.count ?? null, results });
        } catch (err) { return fmtError(t0, err); }
    }
    async function search(query, limit = 20) {
        const t0 = Date.now();
        try {
            _ck();
            const q = String(query || '').trim();
            if (!q) throw new Error('Query pencarian wajib diisi');
            const cap = Math.max(1, parseInt(limit, 10) || 20);
            const res = await apiRequest('/api/search', {
                method: 'POST',
                data: { text: q },
                headers: { 'Content-Type': 'application/json' }
            });
            if (!res || res.success === false) throw new Error(res?.message || 'Pencarian WTR-LAB gagal');
            const results = (Array.isArray(res.data) ? res.data : []).slice(0, cap).map(normalizeNovelCard);
            return fmtSuccess(t0, { query: q, total: results.length, results });
        } catch (err) { return fmtError(t0, err); }
    }
    async function fetchAllChapters(rawId, totalExpected) {
        const batchSize = 500;
        const total = Math.max(1, Number(totalExpected) || 500);
        const chapters = [];
        for (let start = 1; start <= total; start += batchSize) {
            const end = Math.min(total, start + batchSize - 1);
            const res = await apiRequest(`/api/chapters/${rawId}?start=${start}&end=${end}`);
            const batch = Array.isArray(res?.chapters) ? res.chapters : [];
            if (batch.length === 0) break;
            chapters.push(...batch);
            if (batch.length < (end - start + 1)) break;
        }
        return chapters;
    }
    async function detail(target) {
        const t0 = Date.now();
        try {
            _ck();
            const resolved = await resolveNovelTarget(target);
            const reqUrl = buildNovelUrl(resolved.rawId, resolved.slug || 'x');
            const html = await apiRequest(reqUrl);
            const $ = cheerio.load(html);
            const genres = [];
            $('a[href*="genre="]').each((_, el) => {
                const g = $(el).text().replace(/\s+/g, ' ').trim();
                if (g && !genres.includes(g)) genres.push(g);
            });
            const props = extractNextProps(html);
            const serie = props.serie || {};
            const sdata = serie.serie_data || {};
            const meta = sdata.data || {};
            const slug = sdata.slug || resolved.slug;
            const rawId = sdata.raw_id || resolved.rawId;
            const rawChapters = await fetchAllChapters(rawId, sdata.chapter_count || 500);
            const chapters = rawChapters.map(ch => ({
                order: ch.order,
                id: ch.id,
                title: cleanMarkup(ch.title || `Chapter ${ch.order}`),
                rawName: ch.name || null,
                locked: Boolean(ch.locked),
                updatedAt: ch.updated_at || null,
                url: `${BASE_URL}/en/novel/${rawId}/${slug}/chapter-${ch.order}`
            }));
            const tags = Array.isArray(props.tags) ? props.tags.map(t => t.title).filter(Boolean) : [];
            return fmtSuccess(t0, {
                id: sdata.id || null, rawId, slug,
                title: cleanMarkup(meta.title || ''),
                author: cleanMarkup(meta.author || '') || null,
                novelStatus: formatNovelStatus(sdata.status),
                rating: sdata.rating ?? null,
                cover: meta.image || null,
                url: buildNovelUrl(rawId, slug),
                genres, tags,
                ranks: serie.ranks || null,
                synopsis: cleanMarkup(meta.description || ''),
                totalChapters: sdata.chapter_count || chapters.length,
                chapters
            });
        } catch (err) { return fmtError(t0, err); }
    }
    async function fetchChapterPayload(rawId, slug, chapterNo, service = 'ai') {
        const referer = `${BASE_URL}/en/novel/${rawId}/${slug || 'x'}/chapter-${chapterNo}`;
        const rg = await apiRequest('/api/reader/get', {
            method: 'POST', referer,
            headers: { 'Content-Type': 'application/json' },
            data: { translate: service, language: 'en', raw_id: Number(rawId), chapter_no: Number(chapterNo) }
        });
        if (!rg || !rg.success) {
            if (rg?.requireTurnstile) throw new Error('Chapter diblokir Cloudflare Turnstile oleh situs target');
            if (rg?.code === 'CHAPTER_LOCKED') throw new Error(`Chapter ${chapterNo} terkunci (memerlukan unlock akun)`);
            throw new Error(rg?.error || rg?.message || `Gagal memuat chapter ${chapterNo}`);
        }
        if (!rg.content_url) throw new Error(`Konten chapter ${chapterNo} belum tersedia`);
        const contentJson = await apiRequest(rg.content_url, { referer });
        const inner = contentJson?.data?.data || {};
        const terms = inner.glossary_data?.terms || [];
        const paragraphs = formatChapterParagraphs(inner.body || [], terms);
        return {
            rawId: Number(rawId),
            chapterId: rg.chapter?.id || null,
            chapterNo: rg.chapter?.order || Number(chapterNo),
            title: cleanMarkup(rg.chapter?.title || inner.title || `Chapter ${chapterNo}`),
            url: referer,
            navigation: {
                prev: chapterNo > 1 ? `${BASE_URL}/en/novel/${rawId}/${slug || 'x'}/chapter-${chapterNo - 1}` : null,
                next: `${BASE_URL}/en/novel/${rawId}/${slug || 'x'}/chapter-${chapterNo + 1}`
            },
            totalParagraphs: paragraphs.length,
            content: paragraphs.join('\n\n')
        };
    }
    async function read(target, chapterNo = null) {
        const t0 = Date.now();
        try {
            _ck();
            const resolved = await resolveNovelTarget(target);
            const chNum = parseInt(chapterNo ?? resolved.chapterNo ?? 1, 10) || 1;
            let slug = resolved.slug;
            if (!slug) {
                const det = await detail(resolved.rawId);
                if (det.status && det.slug) slug = det.slug;
            }
            const chapterData = await fetchChapterPayload(resolved.rawId, slug || 'novel', chNum);
            return fmtSuccess(t0, chapterData);
        } catch (err) { return fmtError(t0, err); }
    }
    async function bulkDownload(target, limitChapters = 0) {
        const t0 = Date.now();
        try {
            _ck();
            const det = await detail(target);
            if (!det.status) throw new Error(det.error || 'Gagal memuat detail novel');
            const unlocked = (det.chapters || []).filter(c => !c.locked);
            const cap = parseInt(limitChapters, 10) || 0;
            const selected = cap > 0 ? unlocked.slice(0, cap) : unlocked;
            const episodes = new Array(selected.length);
            const concurrency = 3;
            let idx = 0;
            async function worker() {
                while (idx < selected.length) {
                    const i = idx++;
                    const ch = selected[i];
                    try {
                        const data = await fetchChapterPayload(det.rawId, det.slug, ch.order);
                        episodes[i] = { order: data.chapterNo, title: data.title, url: data.url, totalParagraphs: data.totalParagraphs, content: data.content };
                    } catch (err) {
                        episodes[i] = { order: ch.order, title: ch.title, url: ch.url, totalParagraphs: 0, error: err.message };
                    }
                }
            }
            await Promise.all(Array.from({ length: Math.min(concurrency, selected.length || 1) }, worker));
            return fmtSuccess(t0, {
                rawId: det.rawId, title: det.title, slug: det.slug, cover: det.cover,
                totalChapters: episodes.length, episodes
            });
        } catch (err) { return fmtError(t0, err); }
    }
    return { latest, ranking, search, detail, read, bulkDownload, downloadAll: bulkDownload, dl: bulkDownload, apiRequest };
})();

/* =========================================================================
 * MODULE: komikstation
 * ========================================================================= */
const komikstation = (() => {
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325';
    const BASE_URL = 'https://komikstation.org';
    const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const HTTP_RE = /^https?:\x2f\x2f/i;

    function fmtSuccess(t0, payload) {
        return { Creator: CREATOR, Saluran: SALURAN, time: `${Date.now() - t0}ms`, ...payload, status: true };
    }
    function fmtError(t0, err) {
        return { Creator: CREATOR, Saluran: SALURAN, time: `${Date.now() - t0}ms`, status: false, error: err?.message || String(err) };
    }
    function cleanText(text) {
        if (!text) return '';
        return String(text).replace(/\s+/g, ' ').trim();
    }
    function extractSlug(url) {
        if (!url) return '';
        const trimmed = String(url).split('?')[0].replace(/\/+$/, '');
        return trimmed.split('/').pop() || '';
    }
    function pickImageUrl($, imgEl) {
        if (!imgEl || !imgEl.length) return '';
        const candidates = [imgEl.attr('data-src'), imgEl.attr('data-lazy-src'), imgEl.attr('src')];
        for (const c of candidates) if (c && HTTP_RE.test(c) && !c.startsWith('data:')) return c.trim();
        return '';
    }
    function isCloudflarePage(html) {
        const body = String(html || '');
        return body.includes('_cf_chl_opt') || /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(body);
    }
    async function apiRequest(urlOrPath, options = {}) {
        _ck();
        const targetUrl = HTTP_RE.test(urlOrPath) ? urlOrPath : `${BASE_URL}${urlOrPath}`;
        const res = await axios({
            url: targetUrl,
            method: options.method || 'GET',
            data: options.data,
            timeout: options.timeout || 25000,
            headers: {
                'User-Agent': UA,
                'Accept': options.accept || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
                'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
                'Referer': `${BASE_URL}/`,
                ...(options.headers || {})
            }
        });
        if (typeof res.data === 'string' && isCloudflarePage(res.data)) throw new Error('Halaman diblokir tantangan Cloudflare');
        return res;
    }
    function parseMangaCards($) {
        const results = [];
        $('.bsx').each((_, el) => {
            const a = $(el).find('a').first();
            const url = a.attr('href') || '';
            const title = cleanText(a.attr('title') || $(el).find('.tt').first().text());
            const cover = pickImageUrl($, $(el).find('img.ts-post-image').first()) || pickImageUrl($, $(el).find('noscript img').last());
            const typeEl = $(el).find('.limit .type').first().clone();
            typeEl.find('noscript, img').remove();
            const type = cleanText(typeEl.text());
            const latestChapter = cleanText($(el).find('.epxs').first().text());
            const rating = cleanText($(el).find('.numscore').first().text());
            if (title && url) results.push({
                title, slug: extractSlug(url), type: type || null,
                latestChapter: latestChapter || null,
                rating: rating ? Number(rating) || rating : null,
                cover: cover || null, url
            });
        });
        return results;
    }
    async function latest(page = 1, order = 'update') {
        const t0 = Date.now();
        try {
            _ck();
            const p = Math.max(1, parseInt(page, 10) || 1);
            const sort = String(order || 'update').trim();
            const res = await apiRequest(`/manga/?page=${p}&order=${encodeURIComponent(sort)}`);
            const $ = cheerio.load(res.data);
            const results = parseMangaCards($);
            const hasNext = Boolean($('.hpage a.r, .pagination .next').length);
            return fmtSuccess(t0, { page: p, order: sort, hasNext, total: results.length, results });
        } catch (err) { return fmtError(t0, err); }
    }
    async function popular(page = 1) { _ck(); return latest(page, 'popular'); }
    async function fetchAjaxSearch(query) {
        try {
            const body = new URLSearchParams({ action: 'ts_ac_do_search', ts_ac_query: query }).toString();
            const res = await apiRequest('/wp-admin/admin-ajax.php', {
                method: 'POST', data: body,
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }
            });
            const items = res.data?.series?.[0]?.all;
            return Array.isArray(items) ? items : [];
        } catch (_) { return []; }
    }
    async function search(query, page = 1) {
        const t0 = Date.now();
        try {
            _ck();
            const q = cleanText(query);
            if (!q) throw new Error('Query pencarian wajib diisi');
            const p = Math.max(1, parseInt(page, 10) || 1);
            const [ajaxItems, wpRes] = await Promise.all([
                p === 1 ? fetchAjaxSearch(q) : Promise.resolve([]),
                apiRequest(`/wp-json/wp/v2/search?search=${encodeURIComponent(q)}&per_page=20&page=${p}`).catch(() => null)
            ]);
            const richByUrl = new Map();
            for (const item of ajaxItems) {
                if (!item.post_link) continue;
                richByUrl.set(item.post_link.replace(/\/+$/, ''), {
                    title: cleanText(item.post_title), slug: extractSlug(item.post_link),
                    type: cleanText(item.post_type) || null, status: cleanText(item.post_status) || null,
                    latestChapter: item.post_latest ? cleanText(`${item.post_ch || 'Ch. '}${item.post_latest}`) : null,
                    genres: item.post_genres ? item.post_genres.split(',').map(cleanText).filter(Boolean) : [],
                    cover: item.post_image || null, url: item.post_link
                });
            }
            const results = [];
            const seen = new Set();
            const wpItems = Array.isArray(wpRes?.data) ? wpRes.data : [];
            for (const item of wpItems) {
                if (item.subtype !== 'manga' && !String(item.url || '').includes('/manga/')) continue;
                const key = String(item.url || '').replace(/\/+$/, '');
                if (!key || seen.has(key)) continue;
                seen.add(key);
                const rich = richByUrl.get(key);
                results.push(rich || {
                    title: cleanText(cheerio.load(`<span>${item.title || ''}</span>`)('span').text()),
                    slug: extractSlug(item.url), type: null, status: null, latestChapter: null, genres: [], cover: null, url: item.url
                });
            }
            if (p === 1) for (const [key, rich] of richByUrl.entries()) if (!seen.has(key)) { seen.add(key); results.unshift(rich); }
            const totalPages = parseInt(wpRes?.headers?.['x-wp-totalpages'] || '1', 10) || 1;
            return fmtSuccess(t0, { query: q, page: p, totalPages, total: results.length, results });
        } catch (err) { return fmtError(t0, err); }
    }
    function buildMangaUrl(slugOrUrl) {
        const raw = String(slugOrUrl || '').trim();
        if (!raw) throw new Error('Slug atau URL komik wajib diisi');
        if (HTTP_RE.test(raw)) return raw;
        const slug = raw.replace(/^manga\//i, '').replace(/^\/+|\/+$/g, '');
        return `${BASE_URL}/manga/${slug}/`;
    }
    async function detail(slugOrUrl) {
        const t0 = Date.now();
        try {
            _ck();
            const targetUrl = buildMangaUrl(slugOrUrl);
            const res = await apiRequest(targetUrl);
            const $ = cheerio.load(res.data);
            const h1 = $('h1.entry-title, h1').first().clone();
            h1.find('i').remove();
            const title = cleanText(h1.text());
            if (!title) throw new Error('Komik tidak ditemukan');
            const cover = pickImageUrl($, $('.thumb img').first()) || pickImageUrl($, $('.thumb noscript img').first());
            const rating = cleanText($('.num[itemprop="ratingValue"], .rating .num').first().text());
            const synopsis = cleanText($('.entry-content[itemprop="description"], .entry-content').first().text());
            const info = {};
            $('.tsinfo .imptdt').each((_, el) => {
                const val = cleanText($(el).children().first().text());
                const clone = $(el).clone();
                clone.children().remove();
                const key = cleanText(clone.text()).replace(/:$/, '').toLowerCase();
                if (key && val) info[key] = val;
            });
            $('.fmed, .spe span').each((_, el) => {
                const labelEl = $(el).find('b, strong').first();
                const key = cleanText(labelEl.text()).replace(/:$/, '').toLowerCase();
                const val = cleanText($(el).find('span').last().text()) || cleanText($(el).clone().find('b, strong').remove().end().text());
                if (key && val) info[key] = val;
            });
            const genres = [];
            $('.mgen a, .genre-info a').each((_, el) => {
                const g = cleanText($(el).text());
                if (g && !genres.includes(g)) genres.push(g);
            });
            const chapters = [];
            $('#chapterlist li').each((_, el) => {
                const a = $(el).find('.eph-num a').first();
                const cUrl = a.attr('href') || '';
                const cTitle = cleanText($(el).find('.chapternum').first().text() || a.text());
                const cDate = cleanText($(el).find('.chapterdate').first().text());
                const cNum = $(el).attr('data-num') || '';
                if (cUrl && cTitle) chapters.push({ number: cNum || null, title: cTitle, slug: extractSlug(cUrl), date: cDate || null, url: cUrl });
            });
            return fmtSuccess(t0, {
                title, slug: extractSlug(targetUrl), url: targetUrl,
                cover: cover || null,
                rating: rating ? Number(rating) || rating : null,
                comicStatus: info.status || null,
                type: info.tipe || info.type || null,
                released: info.terbitan || info.released || null,
                author: info.penulis || info.author || null,
                artist: info.ilustrator || info.artist || null,
                genres, synopsis, totalChapters: chapters.length, chapters
            });
        } catch (err) { return fmtError(t0, err); }
    }
    function buildChapterUrl(chapterSlugOrUrl) {
        const raw = String(chapterSlugOrUrl || '').trim();
        if (!raw) throw new Error('Slug atau URL chapter wajib diisi');
        if (HTTP_RE.test(raw)) return raw;
        return `${BASE_URL}/${raw.replace(/^\/+|\/+$/g, '')}/`;
    }
    function extractReaderImages(html, $) {
        const m = String(html).match(/ts_reader\.run\((\{[\s\S]*?\})\);/);
        if (m) {
            try {
                const reader = JSON.parse(m[1]);
                const sources = Array.isArray(reader.sources) ? reader.sources : [];
                const active = sources.find(s => Array.isArray(s.images) && s.images.length > 0);
                return {
                    images: active ? active.images.filter(u => HTTP_RE.test(u)) : [],
                    prevUrl: reader.prevUrl || null,
                    nextUrl: reader.nextUrl || null,
                    sources: sources.map(s => ({
                        source: s.source || 'default',
                        images: Array.isArray(s.images) ? s.images.filter(u => HTTP_RE.test(u)) : []
                    }))
                };
            } catch (_) {}
        }
        const imgs = [];
        $('#readerarea img').each((_, el) => {
            const src = pickImageUrl($, $(el));
            if (src && !imgs.includes(src)) imgs.push(src);
        });
        return {
            images: imgs,
            prevUrl: $('.ch-prev-btn').attr('href') || null,
            nextUrl: $('.ch-next-btn').attr('href') || null,
            sources: [{ source: 'dom', images: imgs }]
        };
    }
    async function read(chapterOrComicTarget, chapterNumber = null) {
        const t0 = Date.now();
        try {
            _ck();
            let targetUrl = '';
            if (chapterNumber !== null && chapterNumber !== undefined && String(chapterNumber).trim() !== '') {
                const det = await detail(chapterOrComicTarget);
                if (!det.status) throw new Error(det.error || 'Gagal memuat daftar chapter komik');
                const want = String(chapterNumber).trim().replace(/^ch(?:apter)?\s*/i, '');
                const matched = det.chapters.find(c =>
                    String(c.number || '') === want ||
                    c.title.toLowerCase() === String(chapterNumber).trim().toLowerCase() ||
                    c.slug.endsWith(`-chapter-${want.replace(/\./g, '-')}`)
                );
                if (!matched) throw new Error(`Chapter "${chapterNumber}" tidak ditemukan pada komik "${det.title}"`);
                targetUrl = matched.url;
            } else {
                targetUrl = buildChapterUrl(chapterOrComicTarget);
            }
            const res = await apiRequest(targetUrl);
            const $ = cheerio.load(res.data);
            const title = cleanText($('h1.entry-title, h1').first().text());
            if (!title) throw new Error('Halaman chapter tidak valid');
            const parsed = extractReaderImages(res.data, $);
            return fmtSuccess(t0, {
                title, slug: extractSlug(targetUrl), url: targetUrl,
                totalImages: parsed.images.length, images: parsed.images,
                navigation: { prev: parsed.prevUrl || null, next: parsed.nextUrl || null },
                sources: parsed.sources
            });
        } catch (err) { return fmtError(t0, err); }
    }
    async function bulkDownload(slugOrUrl, limitChapters = 0) {
        const t0 = Date.now();
        try {
            _ck();
            const det = await detail(slugOrUrl);
            if (!det.status) throw new Error(det.error || 'Gagal memuat detail komik');
            const cap = parseInt(limitChapters, 10) || 0;
            const selected = cap > 0 ? det.chapters.slice(0, cap) : det.chapters;
            const episodes = new Array(selected.length);
            const concurrency = 3;
            let idx = 0;
            async function worker() {
                while (idx < selected.length) {
                    const i = idx++;
                    const ch = selected[i];
                    const r = await read(ch.url);
                    episodes[i] = r.status
                        ? { number: ch.number, title: ch.title, slug: ch.slug, url: ch.url, totalImages: r.totalImages, images: r.images }
                        : { number: ch.number, title: ch.title, slug: ch.slug, url: ch.url, totalImages: 0, error: r.error };
                }
            }
            await Promise.all(Array.from({ length: Math.min(concurrency, selected.length || 1) }, worker));
            return fmtSuccess(t0, {
                title: det.title, slug: det.slug, cover: det.cover,
                totalChapters: episodes.length, episodes
            });
        } catch (err) { return fmtError(t0, err); }
    }
    return { latest, popular, search, detail, read, bulkDownload, downloadAll: bulkDownload, dl: bulkDownload, apiRequest };
})();

/* =========================================================================
 * MODULE: applemusic
 * ========================================================================= */
const applemusic = (() => {
    const WM = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325' };
    const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

    function getHighResArtwork(url, size = 1200) {
        if (!url || typeof url !== 'string') return '';
        return url.replace(/\{w\}x\{h\}bb\.\{f\}/i, `${size}x${size}bb.jpg`)
            .replace(/\/\d+x\d+bb/i, `/${size}x${size}bb`)
            .replace(/\/\d+x\d+w/i, `/${size}x${size}w`)
            .replace(/\/\d+x\d+bf/i, `/${size}x${size}bf`);
    }
    function parseAppleUrl(input) {
        if (!input || typeof input !== 'string') return { type: 'unknown', id: '' };
        const str = input.trim();
        if (/^\d+$/.test(str)) return { type: 'song', id: str };
        const songParam = str.match(/[?&]i=(\d+)/i);
        if (songParam) return { type: 'song', id: songParam[1] };
        const songMatch = str.match(/\/song\/(?:[^/]+\/)?(\d+)/i);
        if (songMatch) return { type: 'song', id: songMatch[1] };
        const albumMatch = str.match(/\/album\/(?:[^/]+\/)?(\d+)/i);
        if (albumMatch) return { type: 'album', id: albumMatch[1] };
        const artistMatch = str.match(/\/artist\/(?:[^/]+\/)?(\d+)/i);
        if (artistMatch) return { type: 'artist', id: artistMatch[1] };
        const playlistMatch = str.match(/\/playlist\/(?:[^/]+\/)?(pl\.[a-zA-Z0-9]+)/i);
        if (playlistMatch) return { type: 'playlist', id: playlistMatch[1], url: str };
        return { type: 'query', id: str, query: str };
    }
    async function resolveFullAudio(artist, title) {
        try {
            const query = `${artist || ''} - ${title || ''}`.trim();
            const form = new FormData();
            form.append('url', query);
            form.append('g-recaptcha-response', '');
            const res = await fetch('https://spotidown.app/action', {
                method: 'POST',
                headers: { 'User-Agent': UA, 'Referer': 'https://spotidown.app/en7', 'Origin': 'https://spotidown.app' },
                body: form
            });
            if (!res.ok) return null;
            const cookies = [];
            res.headers.forEach((v, k) => { if (k.toLowerCase() === 'set-cookie') cookies.push(v.split(';')[0]); });
            const json = await res.json();
            if (!json || json.error || !json.data) return null;
            const $ = cheerio.load(json.data);
            const firstForm = $('form[name="submitspurl"]').first();
            if (!firstForm.length) return null;
            const dataVal = firstForm.find('input[name="data"]').val();
            const baseVal = firstForm.find('input[name="base"]').val() || '';
            const tokenVal = firstForm.find('input[name="token"]').val();
            if (!dataVal || !tokenVal) return null;
            let parsedMeta = {};
            try { parsedMeta = JSON.parse(Buffer.from(dataVal, 'base64').toString('utf8')); } catch (_) {}
            const trackForm = new FormData();
            trackForm.append('data', dataVal);
            trackForm.append('base', baseVal);
            trackForm.append('token', tokenVal);
            const trackRes = await fetch('https://spotidown.app/action/track', {
                method: 'POST',
                headers: {
                    'User-Agent': UA, 'Referer': 'https://spotidown.app/en7', 'Origin': 'https://spotidown.app',
                    'Cookie': cookies.join('; ')
                },
                body: trackForm
            });
            if (!trackRes.ok) return null;
            const trackJson = await trackRes.json();
            if (!trackJson || trackJson.error || !trackJson.data) return null;
            const $t = cheerio.load(trackJson.data);
            let mp3Url = null;
            $t('a.abutton').each((_, el) => {
                const txt = $t(el).text().toLowerCase();
                const href = $t(el).attr('href');
                if (txt.includes('mp3') && href && href.startsWith('http')) mp3Url = href;
            });
            if (mp3Url) return { downloadUrl: mp3Url, duration: parsedMeta.duration || null, format: 'mp3', quality: '320kbps', isFullTrack: true };
        } catch (_) {}
        return null;
    }
    async function search(query, entity = 'song', limit = 20) {
        _ck();
        const t0 = Date.now();
        if (!query) throw new Error('Query pencarian diperlukan');
        let itunesEntity = 'song';
        if (entity === 'album') itunesEntity = 'album';
        else if (entity === 'artist') itunesEntity = 'musicArtist';
        const res = await axios.get('https://itunes.apple.com/search', {
            params: { term: query, entity: itunesEntity, limit: String(limit || 20) },
            headers: { 'User-Agent': UA }, timeout: 15000
        });
        const results = (res.data?.results || []).map(item => {
            const thumb = item.artworkUrl100 || item.artworkUrl60 || '';
            return {
                id: String(item.trackId || item.collectionId || item.artistId || ''),
                type: item.wrapperType || item.kind || itunesEntity,
                title: item.trackName || item.collectionName || item.artistName || '',
                artist: item.artistName || '',
                album: item.collectionName || '',
                genre: item.primaryGenreName || '',
                durationMs: item.trackTimeMillis || null,
                duration: item.trackTimeMillis ? `${Math.floor(item.trackTimeMillis / 60000)}:${String(Math.floor((item.trackTimeMillis % 60000) / 1000)).padStart(2, '0')}` : null,
                releaseDate: item.releaseDate || '',
                thumbnail: getHighResArtwork(thumb, 600),
                artworkOriginal: getHighResArtwork(thumb, 1400),
                previewUrl: item.previewUrl || null,
                appleUrl: item.trackViewUrl || item.collectionViewUrl || item.artistViewUrl || ''
            };
        });
        return { ...WM, time: `${Date.now() - t0}ms`, status: true, query, entity: itunesEntity, total: results.length, results };
    }
    async function getSong(idOrUrl) {
        _ck();
        const t0 = Date.now();
        let parsed = parseAppleUrl(idOrUrl);
        let id = parsed.id;
        if (parsed.type === 'query' || (!id && typeof idOrUrl === 'string')) {
            const sRes = await search(idOrUrl, 'song', 1);
            const first = sRes.results?.[0];
            if (!first) throw new Error(`Lagu "${idOrUrl}" tidak ditemukan di Apple Music`);
            id = first.id;
        }
        if (!id || !/^\d+$/.test(id)) throw new Error('ID atau URL lagu Apple Music tidak valid');
        const res = await axios.get(`https://itunes.apple.com/lookup?id=${id}`, { headers: { 'User-Agent': UA }, timeout: 15000 });
        const track = res.data?.results?.[0];
        if (!track) throw new Error(`Lagu dengan ID ${id} tidak ditemukan`);
        const thumb = track.artworkUrl100 || track.artworkUrl60 || '';
        const fullAudio = await resolveFullAudio(track.artistName, track.trackName);
        const resolvedDuration = fullAudio?.duration || (track.trackTimeMillis ? `${Math.floor(track.trackTimeMillis / 60000)}:${String(Math.floor((track.trackTimeMillis % 60000) / 1000)).padStart(2, '0')}` : null);
        return {
            ...WM, time: `${Date.now() - t0}ms`, status: true,
            data: {
                id: String(track.trackId || id),
                title: track.trackName || '',
                artist: track.artistName || '',
                artistId: String(track.artistId || ''),
                album: track.collectionName || '',
                albumId: String(track.collectionId || ''),
                trackNumber: track.trackNumber || 1,
                genre: track.primaryGenreName || '',
                releaseDate: track.releaseDate || '',
                durationMs: track.trackTimeMillis || null,
                duration: resolvedDuration,
                thumbnail: getHighResArtwork(thumb, 600),
                artworkHighRes: getHighResArtwork(thumb, 1400),
                artworkMax: getHighResArtwork(thumb, 3000),
                previewAudio: track.previewUrl || null,
                url: track.trackViewUrl || `https://music.apple.com/song/${id}`,
                download: {
                    directStream: fullAudio ? fullAudio.downloadUrl : (track.previewUrl || null),
                    format: fullAudio ? fullAudio.format : 'm4a-aac',
                    quality: fullAudio ? fullAudio.quality : 'preview-128kbps',
                    isFullTrack: Boolean(fullAudio && fullAudio.isFullTrack),
                    note: fullAudio ? 'Full audio MP3 320kbps' : 'Preview audio 30s'
                }
            }
        };
    }
    async function getAlbum(idOrUrl) {
        _ck();
        const t0 = Date.now();
        const parsed = parseAppleUrl(idOrUrl);
        const id = parsed.id;
        if (!id || !/^\d+$/.test(id)) throw new Error('ID atau URL album Apple Music tidak valid');
        const res = await axios.get(`https://itunes.apple.com/lookup?id=${id}&entity=song`, { headers: { 'User-Agent': UA }, timeout: 15000 });
        const items = res.data?.results || [];
        if (!items.length) throw new Error(`Album dengan ID ${id} tidak ditemukan`);
        const albumInfo = items.find(i => i.wrapperType === 'collection') || items[0];
        const tracks = items.filter(i => i.wrapperType === 'track');
        const thumb = albumInfo.artworkUrl100 || albumInfo.artworkUrl60 || '';
        return {
            ...WM, time: `${Date.now() - t0}ms`, status: true,
            data: {
                id: String(albumInfo.collectionId || id),
                title: albumInfo.collectionName || '',
                artist: albumInfo.artistName || '',
                artistId: String(albumInfo.artistId || ''),
                genre: albumInfo.primaryGenreName || '',
                releaseDate: albumInfo.releaseDate || '',
                copyright: albumInfo.copyright || '',
                trackCount: albumInfo.trackCount || tracks.length,
                thumbnail: getHighResArtwork(thumb, 600),
                coverHighRes: getHighResArtwork(thumb, 1400),
                url: albumInfo.collectionViewUrl || `https://music.apple.com/album/${id}`,
                tracks: tracks.map(t => ({
                    id: String(t.trackId),
                    trackNumber: t.trackNumber,
                    title: t.trackName,
                    artist: t.artistName,
                    durationMs: t.trackTimeMillis,
                    duration: t.trackTimeMillis ? `${Math.floor(t.trackTimeMillis / 60000)}:${String(Math.floor((t.trackTimeMillis % 60000) / 1000)).padStart(2, '0')}` : null,
                    previewAudio: t.previewUrl || null,
                    url: t.trackViewUrl || ''
                }))
            }
        };
    }
    async function getArtist(idOrUrl) {
        _ck();
        const t0 = Date.now();
        const parsed = parseAppleUrl(idOrUrl);
        const id = parsed.id;
        if (!id || !/^\d+$/.test(id)) throw new Error('ID atau URL artis Apple Music tidak valid');
        const [artistRes, albumRes] = await Promise.all([
            axios.get(`https://itunes.apple.com/lookup?id=${id}`, { headers: { 'User-Agent': UA }, timeout: 15000 }),
            axios.get(`https://itunes.apple.com/lookup?id=${id}&entity=album&limit=25`, { headers: { 'User-Agent': UA }, timeout: 15000 })
        ]);
        const artist = artistRes.data?.results?.[0];
        if (!artist) throw new Error(`Artis dengan ID ${id} tidak ditemukan`);
        const albums = (albumRes.data?.results || []).filter(i => i.wrapperType === 'collection').map(a => {
            const thumb = a.artworkUrl100 || a.artworkUrl60 || '';
            return {
                id: String(a.collectionId),
                title: a.collectionName,
                trackCount: a.trackCount,
                genre: a.primaryGenreName,
                releaseDate: a.releaseDate,
                thumbnail: getHighResArtwork(thumb, 500),
                url: a.collectionViewUrl
            };
        });
        return {
            ...WM, time: `${Date.now() - t0}ms`, status: true,
            data: {
                id: String(artist.artistId || id),
                name: artist.artistName || '',
                genre: artist.primaryGenreName || '',
                artistType: artist.artistType || '',
                url: artist.artistLinkUrl || `https://music.apple.com/artist/${id}`,
                totalAlbums: albums.length,
                albums
            }
        };
    }
    async function getPlaylist(urlOrId) {
        _ck();
        const t0 = Date.now();
        let playlistUrl = String(urlOrId).trim();
        if (/^pl\.[a-zA-Z0-9]+$/i.test(playlistUrl)) playlistUrl = `https://music.apple.com/us/playlist/${playlistUrl}`;
        const res = await axios.get(playlistUrl, { headers: { 'User-Agent': UA }, timeout: 20000 });
        const $ = cheerio.load(res.data);
        const ogTitle = $('meta[property="og:title"]').attr('content') || $('title').text().trim();
        const ogDesc = $('meta[property="og:description"]').attr('content') || '';
        const ogImage = $('meta[property="og:image"]').attr('content') || '';
        let tracks = [];
        const rawData = $('script#serialized-server-data').text();
        if (rawData) {
            try {
                const json = JSON.parse(rawData);
                const dataArr = json?.data || [];
                for (const rootItem of dataArr) {
                    const sections = rootItem?.data?.sections || [];
                    for (const sec of sections) {
                        const items = sec?.items || [];
                        if (items.length > 5) {
                            tracks = items.map(t => {
                                const artDict = t.artwork?.dictionary || t.artwork;
                                let artUrl = artDict?.url || '';
                                if (artUrl) artUrl = artUrl.replace('{w}x{h}bb.{f}', '800x800bb.jpg');
                                const tid = (String(t.id || '').match(/(\d+)$/) || [])[1] || t.id;
                                return {
                                    id: tid,
                                    title: t.title || '',
                                    artist: t.artistName || '',
                                    trackNumber: t.trackNumber || null,
                                    duration: t.duration || null,
                                    artwork: artUrl || null,
                                    previewAudio: t.previewUrl || t.audioPreviewUrl || null
                                };
                            });
                            break;
                        }
                    }
                }
            } catch (_) {}
        }
        return {
            ...WM, time: `${Date.now() - t0}ms`, status: true,
            data: {
                title: ogTitle.replace(/ on Apple Music$/i, '').trim(),
                curator: 'Apple Music',
                description: ogDesc,
                thumbnail: getHighResArtwork(ogImage, 600),
                coverHighRes: getHighResArtwork(ogImage, 1400),
                url: playlistUrl,
                totalTracks: tracks.length,
                tracks
            }
        };
    }
    async function bulkDownload(idOrUrl) { _ck(); return await getAlbum(idOrUrl); }
    async function download(idOrUrl) {
        _ck();
        const parsed = parseAppleUrl(idOrUrl);
        if (parsed.type === 'album') return await bulkDownload(idOrUrl);
        return await getSong(idOrUrl);
    }
    return {
        search,
        song: getSong, track: getSong,
        album: getAlbum, artist: getArtist, playlist: getPlaylist,
        download, dl: download,
        bulkDownload, downloadAll: bulkDownload
    };
})();

/* =========================================================================
 * MODULE: komiku
 * ========================================================================= */
const komiku = (() => {
    const BASE_URL = 'https://komiku.org';
    const API_URL = 'https://api.komiku.org';
    const HEADERS = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
    };
    async function fetchHtml(targetUrl) {
        _ck();
        const res = await axios.get(targetUrl, { headers: HEADERS, timeout: 15000 });
        return res.data;
    }
    function parseCards($) {
        const results = [];
        $('.bge').each((_, el) => {
            const wrap = $(el);
            const linkElem = wrap.find('.bgei a').first();
            const rawHref = linkElem.attr('href') || wrap.find('.kan a').first().attr('href') || '';
            const link = rawHref.startsWith('http') ? rawHref : `${BASE_URL}${rawHref}`;
            const slug = link.replace(/\/+$/, '').split('/').pop();
            const title = wrap.find('.kan h3').text().trim() || linkElem.attr('title') || '';
            const thumbnail = wrap.find('.bgei img').attr('src') || wrap.find('.bgei img').attr('data-src') || '';
            const typeElem = wrap.find('.tpe1_inf b').text().trim();
            const genreExtra = wrap.find('.tpe1_inf').clone().children().remove().end().text().trim();
            const description = wrap.find('.kan p').text().trim();
            const updated = wrap.find('.kan .judul2').text().trim();
            let firstChapter = null;
            let latestChapter = null;
            wrap.find('.new1 a').each((_, chEl) => {
                const chHref = $(chEl).attr('href') || '';
                const chLink = chHref.startsWith('http') ? chHref : `${BASE_URL}${chHref}`;
                const label = $(chEl).find('span').first().text().trim().toLowerCase();
                const chTitle = $(chEl).find('span').last().text().trim();
                const chObj = { title: chTitle, url: chLink, slug: chLink.replace(/\/+$/, '').split('/').pop() };
                if (label.includes('awal')) firstChapter = chObj;
                else if (label.includes('terbaru')) latestChapter = chObj;
            });
            if (title || slug) results.push({
                title, slug, url: link, thumbnail,
                type: typeElem || 'Unknown',
                theme: genreExtra || '',
                description, updated, firstChapter, latestChapter
            });
        });
        return results;
    }
    async function search(query, page = 1) {
        _ck();
        if (!query) throw new Error('Query pencarian diperlukan');
        const targetUrl = page > 1
            ? `${API_URL}/page/${page}/?post_type=manga&s=${encodeURIComponent(query)}`
            : `${API_URL}/?post_type=manga&s=${encodeURIComponent(query)}`;
        const html = await fetchHtml(targetUrl);
        const $ = cheerio.load(html);
        const results = parseCards($);
        return { query, page: Number(page), total: results.length, results };
    }
    async function list(type = 'all', page = 1) {
        _ck();
        const selectedType = (type || 'all').toLowerCase();
        let targetUrl;
        if (selectedType === 'all' || selectedType === 'terbaru') {
            targetUrl = page > 1 ? `${API_URL}/manga/page/${page}/` : `${API_URL}/manga/`;
        } else {
            targetUrl = page > 1
                ? `${API_URL}/manga/page/${page}/?tipe=${encodeURIComponent(selectedType)}`
                : `${API_URL}/manga/?tipe=${encodeURIComponent(selectedType)}`;
        }
        const html = await fetchHtml(targetUrl);
        const $ = cheerio.load(html);
        const results = parseCards($);
        return { type: selectedType, page: Number(page), total: results.length, results };
    }
    async function detail(idOrUrl) {
        _ck();
        if (!idOrUrl) throw new Error('ID / Slug / URL Komik diperlukan');
        let targetUrl = idOrUrl;
        if (!targetUrl.startsWith('http')) {
            const cleanSlug = targetUrl.replace(/^\/+|\/+$/g, '').replace(/^manga\//, '');
            targetUrl = `${BASE_URL}/manga/${cleanSlug}/`;
        }
        const html = await fetchHtml(targetUrl);
        const $ = cheerio.load(html);
        const title = $('#Judul h1 span[itemprop="name"]').text().trim() || $('h1').first().text().trim();
        const altTitle = $('.j2').text().trim();
        const thumbnail = $('.ims img').attr('src') || $('.ims img').attr('data-src') || '';
        const synopsis = $('#Informasi .desc').text().trim() || $('#Sinopsis p').text().trim();
        const info = {};
        $('.inftable tr').each((_, el) => {
            const key = $(el).find('td').first().text().replace(/:$/, '').trim();
            const valElem = $(el).find('td').last();
            if (key.toLowerCase() === 'genre') {
                const genres = [];
                valElem.find('li.genre a').each((__, g) => {
                    const gt = $(g).text().trim();
                    if (gt) genres.push(gt);
                });
                info['Genre'] = genres;
            } else {
                info[key] = valElem.text().trim();
            }
        });
        const previews = [];
        $('.ls1 img').each((_, el) => {
            const pSrc = $(el).attr('data-src') || $(el).attr('src') || '';
            if (pSrc && !previews.includes(pSrc)) previews.push(pSrc);
        });
        const chapters = [];
        $('#Daftar_Chapter tbody tr').each((_, el) => {
            const linkElem = $(el).find('td.judulseries a').first();
            if (linkElem.length) {
                const rawHref = linkElem.attr('href') || '';
                const chUrl = rawHref.startsWith('http') ? rawHref : `${BASE_URL}${rawHref}`;
                const chName = linkElem.find('span[itemprop="name"]').text().trim() || linkElem.text().trim();
                const chDate = $(el).find('td.tanggalseries').text().trim();
                const chSlug = chUrl.replace(/\/+$/, '').split('/').pop();
                chapters.push({ chapter: chName, slug: chSlug, url: chUrl, date: chDate });
            }
        });
        return {
            title, altTitle,
            slug: targetUrl.replace(/\/+$/, '').split('/').pop(),
            url: targetUrl, thumbnail, synopsis,
            type: info['Tipe'] || 'Unknown',
            theme: info['Tema'] || '',
            genres: info['Genre'] || [],
            author: info['Author'] || '',
            status: info['Status'] || '',
            rating: info['Rating'] || '',
            readDirection: info['Cara Baca'] || '',
            previews, totalChapters: chapters.length, chapters
        };
    }
    async function chapter(chapterUrlOrSlug) {
        _ck();
        if (!chapterUrlOrSlug) throw new Error('URL / Slug Chapter diperlukan');
        let targetUrl = chapterUrlOrSlug;
        if (!targetUrl.startsWith('http')) {
            const cleanSlug = targetUrl.replace(/^\/+|\/+$/g, '');
            targetUrl = `${BASE_URL}/${cleanSlug}/`;
        }
        const html = await fetchHtml(targetUrl);
        const $ = cheerio.load(html);
        const title = $('h1').first().text().trim();
        const images = [];
        $('#Baca_Komik img').each((_, el) => {
            const src = $(el).attr('src') || $(el).attr('data-src') || '';
            if (src && !src.includes('komiku-promosi') && !src.includes('iklan')) images.push(src);
        });
        const prevChapterRaw = $('.nxpr a.rl').first().attr('href') || '';
        const nextChapterRaw = $('.nxpr a.rr').first().attr('href') || '';
        const prevChapter = prevChapterRaw ? (prevChapterRaw.startsWith('http') ? prevChapterRaw : `${BASE_URL}${prevChapterRaw}`) : null;
        const nextChapter = nextChapterRaw ? (nextChapterRaw.startsWith('http') ? nextChapterRaw : `${BASE_URL}${nextChapterRaw}`) : null;
        return {
            title, url: targetUrl,
            slug: targetUrl.replace(/\/+$/, '').split('/').pop(),
            totalImages: images.length, images,
            navigation: { prev: prevChapter, next: nextChapter }
        };
    }
    async function bulkDownload(idOrUrl) {
        _ck();
        const comicDetail = await detail(idOrUrl);
        return {
            title: comicDetail.title, url: comicDetail.url, type: comicDetail.type,
            thumbnail: comicDetail.thumbnail,
            totalChapters: comicDetail.totalChapters,
            chapters: comicDetail.chapters
        };
    }
    return { search, list, detail, chapter, bulkDownload, dl: bulkDownload };
})();

/* =========================================================================
 * MODULE: komikcast
 * ========================================================================= */
const komikcast = (() => {
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325';
    const BASE_URL = 'https://komikcast.click';

    let proxyPool = [];
    let proxyIndex = 0;
    let lastProxyFetch = 0;

    async function fetchProxies() {
        const now = Date.now();
        if (proxyPool.length > 0 && (now - lastProxyFetch) < 300000) return proxyPool;
        const pool = [];
        try {
            const res = await axios.get('https://api.ikyyxd.my.id/v2l/proxy-free/ikyy-xsample', { timeout: 8000 });
            if (Array.isArray(res.data)) {
                res.data.forEach((p) => {
                    if (typeof p === 'string' && p.includes(':')) {
                        const parts = p.trim().split(':');
                        if (parts.length >= 4) pool.push({ type: 'http', url: `http://${parts[2]}:${parts[3]}@${parts[0]}:${parts[1]}` });
                    }
                });
            }
        } catch (_) {}
        if (pool.length < 5) {
            try {
                const res = await axios.get('https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&proxy_format=protocolipport&format=text&protocol=socks5&timeout=5000', { timeout: 8000 });
                if (typeof res.data === 'string') {
                    res.data.split('\n').forEach((line) => {
                        const clean = line.trim();
                        if (clean.startsWith('socks5://')) pool.push({ type: 'socks5', url: clean });
                    });
                }
            } catch (_) {}
        }
        if (pool.length > 0) { proxyPool = pool; lastProxyFetch = now; }
        return proxyPool;
    }
    function getNextProxyAgent() {
        if (!proxyPool.length) return null;
        const item = proxyPool[proxyIndex % proxyPool.length];
        proxyIndex++;
        if (item.type === 'socks5') {
            if (!SocksProxyAgent) return null;
            return new SocksProxyAgent(item.url);
        }
        if (!HttpsProxyAgent) return null;
        return new HttpsProxyAgent(item.url);
    }
    function formatResult(startTime, data) {
        return { Creator: CREATOR, Saluran: SALURAN, time: `${Date.now() - startTime}ms`, status: true, ...data };
    }
    function formatError(startTime, err) {
        let msg = (err && err.message) ? err.message : String(err);
        if (err && err.response && err.response.data) {
            const d = err.response.data;
            if (typeof d === 'string') msg = d;
            else if (d.error) msg = d.error;
            else if (d.message) msg = d.message;
        }
        return { Creator: CREATOR, Saluran: SALURAN, time: `${Date.now() - startTime}ms`, status: false, error: msg };
    }
    async function apiRequest(endpoint, options = {}) {
        _ck();
        const url = endpoint.startsWith('http') ? endpoint : `${BASE_URL}${endpoint}`;
        const method = (options.method || 'GET').toUpperCase();
        const data = options.data || undefined;
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
            'Referer': BASE_URL + '/',
            ...(options.headers || {})
        };
        let attempt = 0;
        const maxAttempts = options.forceProxy ? 4 : 3;
        let lastError = null;
        while (attempt < maxAttempts) {
            attempt++;
            let agent = null;
            if (options.forceProxy || attempt > 1) { await fetchProxies(); agent = getNextProxyAgent(); }
            try {
                const reqConfig = { method, url, headers, data, timeout: options.timeout || 25000 };
                if (agent) { reqConfig.httpsAgent = agent; reqConfig.httpAgent = agent; }
                const response = await axios(reqConfig);
                return response.data;
            } catch (err) {
                lastError = err;
                const status = err.response ? err.response.status : 0;
                const isRateLimit = status === 429 || status === 403 || (err.response && err.response.data && String(err.response.data).toLowerCase().includes('rate'));
                if (!isRateLimit && attempt === 1 && !options.forceProxy && err.code !== 'ECONNRESET' && err.code !== 'ETIMEDOUT') break;
            }
        }
        throw lastError;
    }
    function cleanSlug(input) {
        if (!input) return '';
        let str = String(input).trim();
        if (str.startsWith('http')) {
            try {
                const u = new URL(str);
                const segs = u.pathname.split('/').filter(Boolean);
                if (segs.length >= 2 && (segs[0] === 'manga' || segs[0] === 'read')) return segs[1];
                if (segs.length >= 1) return segs[segs.length - 1];
            } catch (_) {}
        }
        return str.replace(/^\/+(manga|read)\/+/, '').replace(/\/+.*$/, '');
    }
    async function search(query, page = 1, options = {}) {
        _ck();
        const startTime = Date.now();
        try {
            if (!query) throw new Error('Query pencarian diperlukan');
            const p = Math.max(1, parseInt(page, 10) || 1);
            const limit = options.limit || 24;
            const res = await apiRequest(`/api/manga?q=${encodeURIComponent(query)}&page=${p}&limit=${limit}`, options);
            if (!res || res.success === false) throw new Error(res?.error || 'Gagal mencari komik');
            const mangas = (res.mangas || []).map((m) => ({
                id: m.id, title: m.title, slug: m.slug, type: m.type, status: m.status, rating: m.rating,
                cover: m.coverUrl, synopsis: m.synopsis, author: m.author, totalChapters: m.totalChapters,
                latestChapter: m.latestChapter ? { title: m.latestChapter.title, slug: m.latestChapter.slug, url: `${BASE_URL}/read/${m.slug}/${m.latestChapter.slug}` } : null,
                detailUrl: `${BASE_URL}/manga/${m.slug}`
            }));
            return formatResult(startTime, {
                query, page: p, total: res.total || mangas.length, totalPages: res.totalPages || 1, results: mangas
            });
        } catch (err) { return formatError(startTime, err); }
    }
    async function latest(page = 1, limit = 24, options = {}) {
        _ck();
        const startTime = Date.now();
        try {
            const p = Math.max(1, parseInt(page, 10) || 1);
            const lim = Math.max(1, parseInt(limit, 10) || 24);
            const res = await apiRequest(`/api/manga?sort=latest&page=${p}&limit=${lim}`, options);
            if (!res || res.success === false) throw new Error(res?.error || 'Gagal memuat komik terbaru');
            const mangas = (res.mangas || []).map((m) => ({
                id: m.id, title: m.title, slug: m.slug, type: m.type, status: m.status, rating: m.rating,
                cover: m.coverUrl, author: m.author, totalChapters: m.totalChapters,
                latestChapter: m.latestChapter ? { title: m.latestChapter.title, slug: m.latestChapter.slug, url: `${BASE_URL}/read/${m.slug}/${m.latestChapter.slug}` } : null,
                detailUrl: `${BASE_URL}/manga/${m.slug}`
            }));
            return formatResult(startTime, { page: p, total: res.total || mangas.length, totalPages: res.totalPages || 1, results: mangas });
        } catch (err) { return formatError(startTime, err); }
    }
    async function detail(slugOrUrl, options = {}) {
        _ck();
        const startTime = Date.now();
        try {
            const slug = cleanSlug(slugOrUrl);
            if (!slug) throw new Error('Slug atau URL komik diperlukan');
            const html = await apiRequest(`/manga/${slug}`, options);
            const $ = cheerio.load(html);
            const title = $('h1').first().text().trim() || slug;
            let cover = $('img[alt*="' + title + '"]').first().attr('src') || $('img[src*="/mangas/"]').first().attr('src') || '';
            if (cover && !cover.startsWith('http')) cover = `${BASE_URL}${cover}`;
            let synopsis = '';
            $('p').each((i, el) => {
                const t = $(el).text().trim();
                if (t.length > synopsis.length && !t.includes('Komikcast') && !t.includes('Hak Cipta')) synopsis = t;
            });
            const genres = [];
            $('a[href*="/browse?genres="]').each((i, el) => {
                const g = $(el).text().trim();
                if (g && !genres.includes(g)) genres.push(g);
            });
            const chapters = [];
            const seen = new Set();
            $(`a[href*="/read/${slug}/"]`).each((i, el) => {
                const href = $(el).attr('href');
                if (href && !seen.has(href)) {
                    seen.add(href);
                    const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href}`;
                    const chSlug = href.replace(`/read/${slug}/`, '').replace(/^\/+|\/+$/g, '');
                    const chTitle = $(el).text().replace(/\s+/g, ' ').trim() || chSlug;
                    chapters.push({ title: chTitle, slug: chSlug, url: fullUrl });
                }
            });
            return formatResult(startTime, {
                title, slug, cover, synopsis, genres, totalChapters: chapters.length, chapters, url: `${BASE_URL}/manga/${slug}`
            });
        } catch (err) { return formatError(startTime, err); }
    }
    async function read(mangaSlugOrUrl, chapterSlugOrNumber, options = {}) {
        _ck();
        const startTime = Date.now();
        try {
            let mSlug = cleanSlug(mangaSlugOrUrl);
            let chSlug = '';
            if (String(mangaSlugOrUrl).includes('/read/')) {
                const parts = String(mangaSlugOrUrl).split('/read/')[1].split('/').filter(Boolean);
                if (parts.length >= 2) { mSlug = parts[0]; chSlug = parts[1]; }
                else if (parts.length === 1) { mSlug = parts[0]; }
            }
            if (!chSlug && chapterSlugOrNumber) {
                const cStr = String(chapterSlugOrNumber).trim();
                if (cStr.startsWith('chapter-')) chSlug = cStr;
                else if (/^\d+(\.\d+)?$/.test(cStr)) chSlug = `chapter-${cStr}`;
                else chSlug = cStr;
            }
            if (!mSlug || !chSlug) throw new Error('Slug komik dan slug/nomor chapter diperlukan');
            const html = await apiRequest(`/read/${mSlug}/${chSlug}`, options);
            const $ = cheerio.load(html);
            const images = [];
            $('img').each((i, el) => {
                const src = $(el).attr('src') || $(el).attr('data-src');
                const alt = $(el).attr('alt') || '';
                if (src && (src.includes('proxy.komikcast') || src.includes('cdn.') || alt.toLowerCase().includes('halaman') || alt.toLowerCase().includes('chapter'))) {
                    let directUrl = src;
                    if (src.includes('img-proxy?url=')) {
                        try {
                            const parsed = new URL(src);
                            const rawTarget = parsed.searchParams.get('url');
                            if (rawTarget) directUrl = decodeURIComponent(rawTarget);
                        } catch (_) {}
                    }
                    images.push({ page: images.length + 1, url: directUrl, proxyUrl: src, alt });
                }
            });
            const nextChapter = $('a:contains("Next")').attr('href') || $('a:contains("Selanjutnya")').attr('href') || null;
            const prevChapter = $('a:contains("Prev")').attr('href') || $('a:contains("Sebelumnya")').attr('href') || null;
            return formatResult(startTime, {
                mangaSlug: mSlug, chapterSlug: chSlug,
                totalImages: images.length, images,
                navigation: {
                    prev: prevChapter ? (prevChapter.startsWith('http') ? prevChapter : `${BASE_URL}${prevChapter}`) : null,
                    next: nextChapter ? (nextChapter.startsWith('http') ? nextChapter : `${BASE_URL}${nextChapter}`) : null
                },
                url: `${BASE_URL}/read/${mSlug}/${chSlug}`
            });
        } catch (err) { return formatError(startTime, err); }
    }
    async function bulkDownload(slugOrUrl, limitChapters = 0, options = {}) {
        _ck();
        const startTime = Date.now();
        try {
            const slug = cleanSlug(slugOrUrl);
            if (!slug) throw new Error('Slug atau URL komik diperlukan');
            const d = await detail(slug, options);
            if (!d.status) throw new Error(d.error || 'Gagal memuat detail komik');
            let chs = d.chapters || [];
            const maxCh = parseInt(limitChapters, 10) || 0;
            if (maxCh > 0 && chs.length > maxCh) chs = chs.slice(0, maxCh);
            const episodes = [];
            for (const ch of chs) {
                const r = await read(slug, ch.slug, options);
                if (r.status && r.images && r.images.length > 0) {
                    episodes.push({ title: ch.title, slug: ch.slug, url: ch.url, totalImages: r.totalImages, images: r.images.map(img => img.url) });
                } else {
                    episodes.push({ title: ch.title, slug: ch.slug, url: ch.url, totalImages: 0, images: [] });
                }
            }
            return formatResult(startTime, {
                title: d.title, slug: d.slug, cover: d.cover,
                totalChapters: episodes.length, episodes
            });
        } catch (err) { return formatError(startTime, err); }
    }
    return {
        search, latest, detail, read,
        bulkDownload, downloadAll: bulkDownload, dl: bulkDownload,
        apiRequest, fetchProxies
    };
})();

/* =========================================================================
 * MODULE: donghive
 * ========================================================================= */
const donghive = (() => {
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325';
    const BASE_URL = 'https://donghive.vip';
    const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

    const client = axios.create({
        baseURL: BASE_URL,
        headers: { 'User-Agent': USER_AGENT, 'Referer': BASE_URL },
        timeout: 20000
    });

    function formatUrl(pathOrUrl) {
        if (!pathOrUrl) return '';
        if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
        return `${BASE_URL.replace(/\/+$/, '')}/${String(pathOrUrl).replace(/^\/+/, '')}`;
    }
    function decodeBase64(str) {
        try { return Buffer.from(str, 'base64').toString('utf-8'); } catch (_) { return ''; }
    }
    async function extractDailymotion(dmId) {
        try {
            const res = await axios.get(`https://www.dailymotion.com/player/metadata/video/${dmId}`, {
                headers: { 'User-Agent': USER_AGENT }, timeout: 10000
            });
            const auto = res.data?.qualities?.auto;
            if (Array.isArray(auto) && auto.length > 0 && auto[0].url) {
                return { server: 'Dailymotion', quality: 'auto', type: 'hls', url: auto[0].url };
            }
        } catch (_) {}
        return null;
    }
    function extractDtube(uuid) {
        if (!uuid) return null;
        return {
            server: 'DTube', type: 'hls',
            master: `https://nas1.d.tube/videos/${uuid}/master.m3u8`,
            streams: [
                { quality: '720p', url: `https://nas1.d.tube/videos/${uuid}/720p/playlist.m3u8` },
                { quality: '360p', url: `https://nas1.d.tube/videos/${uuid}/360p/playlist.m3u8` }
            ]
        };
    }
    async function search(query) {
        if (!query) throw new Error('Parameter query pencarian tidak boleh kosong!');
        const res = await client.get(`/?s=${encodeURIComponent(query)}`);
        const $ = cheerio.load(res.data);
        const results = [];
        $('.bsx').each((i, el) => {
            const a = $(el).find('a');
            const title = a.attr('title') || $(el).find('.tt h2, .tt').first().text().trim();
            const url = a.attr('href');
            const img = $(el).find('img').attr('src') || $(el).find('img').attr('data-src');
            const type = $(el).find('.typez').text().trim();
            const ep = $(el).find('.bt .epx').text().trim();
            const sub = $(el).find('.bt .sb').text().trim();
            if (title && url) results.push({
                title, url, thumbnail: img || '',
                type: type || 'Donghua',
                episode: ep || '', sub: sub || 'Sub'
            });
        });
        return { Creator: CREATOR, Saluran: SALURAN, status: true, total: results.length, data: results };
    }
    async function latest() {
        const res = await client.get('/');
        const $ = cheerio.load(res.data);
        const items = [];
        $('.bsx').each((i, el) => {
            const a = $(el).find('a');
            const title = a.attr('title') || $(el).find('.tt h2, .tt').first().text().trim();
            const url = a.attr('href');
            const img = $(el).find('img').attr('src') || $(el).find('img').attr('data-src');
            const type = $(el).find('.typez').text().trim();
            const ep = $(el).find('.bt .epx').text().trim();
            const sub = $(el).find('.bt .sb').text().trim();
            if (title && url) items.push({
                title, url, thumbnail: img || '',
                type: type || 'Donghua',
                episode: ep || '', sub: sub || 'Sub'
            });
        });
        return { Creator: CREATOR, Saluran: SALURAN, status: true, total: items.length, data: items };
    }
    async function detail(urlOrSlug) {
        if (!urlOrSlug) throw new Error('Parameter URL atau slug anime tidak boleh kosong!');
        const targetUrl = formatUrl(urlOrSlug);
        const res = await client.get(targetUrl);
        const $ = cheerio.load(res.data);
        const title = $('h1.entry-title').text().trim() || $('title').text().replace(/\s*-\s*Donghive.*/i, '').trim();
        const thumbnail = $('.thumb img').attr('src') || $('.ts-post-image').attr('src') || '';
        const synopsis = $('.entry-content p').text().trim();
        const metadata = {};
        $('.spe span').each((i, el) => {
            const text = $(el).text();
            const parts = text.split(':');
            if (parts.length >= 2) {
                const key = parts[0].trim();
                const val = parts.slice(1).join(':').trim();
                metadata[key] = val;
            }
        });
        const genres = $('.genxed a').map((i, el) => $(el).text().trim()).get();
        const episodes = [];
        $('.eplister ul li').each((i, el) => {
            const epNum = $(el).find('.epl-num').text().trim();
            const epTitle = $(el).find('.epl-title').text().trim();
            const link = $(el).find('a').attr('href');
            const date = $(el).find('.epl-date').text().trim();
            if (link) episodes.push({
                episode: epNum || String(episodes.length + 1),
                title: epTitle || `Episode ${epNum}`, url: link, date: date || ''
            });
        });
        return {
            Creator: CREATOR, Saluran: SALURAN, status: true,
            data: { title, thumbnail, synopsis, metadata, genres, totalEpisodes: episodes.length, episodes }
        };
    }
    async function getEpisode(urlOrSlug) {
        if (!urlOrSlug) throw new Error('Parameter URL atau slug episode tidak boleh kosong!');
        const targetUrl = formatUrl(urlOrSlug);
        const res = await client.get(targetUrl);
        const $ = cheerio.load(res.data);
        const title = $('h1.entry-title').text().trim() || $('title').text().replace(/\s*-\s*Donghive.*/i, '').trim();
        const servers = [];
        const directStreams = [];
        const defaultIframe = $('iframe').first().attr('src');
        if (defaultIframe && !defaultIframe.includes('discord.com')) servers.push({ name: 'Default', embed: defaultIframe });
        $('select.mirror option').each((i, el) => {
            const name = $(el).text().trim();
            const val = $(el).attr('value');
            if (val) {
                const decoded = decodeBase64(val);
                const srcMatch = decoded.match(/src=["']([^"']+)["']/i);
                const embedSrc = srcMatch ? srcMatch[1] : '';
                if (embedSrc) servers.push({ name: name || `Server ${i}`, embed: embedSrc });
            }
        });
        const serverMap = new Map();
        for (const s of servers) if (s.embed && !serverMap.has(s.embed)) serverMap.set(s.embed, s);
        const uniqueServers = Array.from(serverMap.values());
        for (const s of uniqueServers) {
            if (s.embed.includes('dailymotion.com')) {
                const m = s.embed.match(/video=([a-zA-Z0-9]+)/);
                if (m && m[1]) {
                    const dmStream = await extractDailymotion(m[1]);
                    if (dmStream) directStreams.push(dmStream);
                }
            } else if (s.embed.includes('play.d.tube')) {
                const m = s.embed.match(/[?&]v=([a-zA-Z0-9\-]+)/);
                if (m && m[1]) {
                    const dtStream = extractDtube(m[1]);
                    if (dtStream) directStreams.push(dtStream);
                }
            }
        }
        let allEpisodesUrl = $('.navep .nvsc a, .allanime, a.allanime').attr('href') || null;
        if (!allEpisodesUrl) {
            $('.ts-breadcrumb a').each((i, el) => {
                const href = $(el).attr('href') || '';
                if (href && !href.endsWith('.vip/') && !href.includes('-episode-')) allEpisodesUrl = href;
            });
        }
        const navigation = {
            prev: $('.navep .prev a, .navep .nv-prev a').attr('href') || null,
            next: $('.navep .next a, .navep .nv-next a').attr('href') || null,
            allEpisodes: allEpisodesUrl
        };
        return {
            Creator: CREATOR, Saluran: SALURAN, status: true,
            data: { title, url: targetUrl, servers: uniqueServers, directStreams, navigation }
        };
    }
    async function bulkDownload(urlOrSlug) {
        if (!urlOrSlug) throw new Error('Parameter URL atau slug anime tidak boleh kosong!');
        const targetUrl = formatUrl(urlOrSlug);
        let animeDetail;
        if (targetUrl.includes('-episode-')) {
            const epData = await getEpisode(targetUrl);
            const seriesUrl = epData.data?.navigation?.allEpisodes;
            if (!seriesUrl) {
                return {
                    Creator: CREATOR, Saluran: SALURAN, status: true,
                    data: { title: epData.data.title, totalEpisodes: 1, episodes: [epData.data] }
                };
            }
            animeDetail = await detail(seriesUrl);
        } else {
            animeDetail = await detail(targetUrl);
        }
        const epList = animeDetail.data?.episodes || [];
        if (epList.length === 0) throw new Error('Tidak ada daftar episode yang ditemukan untuk anime ini.');
        const results = [];
        const concurrency = 5;
        for (let i = 0; i < epList.length; i += concurrency) {
            const chunk = epList.slice(i, i + concurrency);
            const chunkResults = await Promise.all(chunk.map(async (ep) => {
                try {
                    const epRes = await getEpisode(ep.url);
                    return {
                        episode: ep.episode, title: ep.title, url: ep.url, date: ep.date,
                        servers: epRes.data?.servers || [],
                        directStreams: epRes.data?.directStreams || []
                    };
                } catch (_) {
                    return { episode: ep.episode, title: ep.title, url: ep.url, date: ep.date, servers: [], directStreams: [] };
                }
            }));
            results.push(...chunkResults);
        }
        return {
            Creator: CREATOR, Saluran: SALURAN, status: true,
            data: {
                title: animeDetail.data.title,
                thumbnail: animeDetail.data.thumbnail,
                synopsis: animeDetail.data.synopsis,
                metadata: animeDetail.data.metadata,
                totalEpisodes: results.length,
                episodes: results
            }
        };
    }
    return { search, latest, detail, getEpisode, dl: bulkDownload, bulkDownload, downloadAll: bulkDownload };
})();

/* =========================================================================
 * MODULE: moviezone
 * ========================================================================= */
const moviezone = (() => {
    const TMDB_HOST = 'https://api.themoviedb.org/3';
    const TMDB_KEYS = ['4e44d9029b1270a757cddc766a1bcb63', '15d2ea6d0dc1d476efbca3eba2b9bbfb'];
    const WM = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325' };
    const GENRE_MAP = {
        12: 'Petualangan', 14: 'Fantasi', 16: 'Animasi', 18: 'Drama', 27: 'Horor', 28: 'Aksi',
        35: 'Komedi', 36: 'Sejarah', 37: 'Western', 53: 'Thriller', 80: 'Kriminal', 99: 'Dokumenter',
        878: 'Fiksi Ilmiah', 9648: 'Misteri', 10402: 'Musik', 10749: 'Romantis', 10751: 'Keluarga',
        10752: 'Perang', 10759: 'Aksi & Petualangan', 10762: 'Anak-anak', 10763: 'Berita',
        10764: 'Reality', 10765: 'Sci-Fi & Fantasi', 10766: 'Sinetron', 10767: 'Talkshow',
        10768: 'Perang & Politik', 10770: 'Film TV'
    };
    let currentKeyIndex = 0;
    function getKey() { return TMDB_KEYS[currentKeyIndex % TMDB_KEYS.length]; }
    function rotateKey() { currentKeyIndex = (currentKeyIndex + 1) % TMDB_KEYS.length; }
    async function apiRequest(endpoint, params = {}) {
        _ck();
        let attempts = 0;
        while (attempts < TMDB_KEYS.length) {
            const key = getKey();
            const urlObj = new URL(`${TMDB_HOST}${endpoint}`);
            urlObj.searchParams.set('api_key', key);
            urlObj.searchParams.set('language', 'id-ID');
            for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) urlObj.searchParams.set(k, String(v));
            try {
                const res = await fetch(urlObj.toString(), {
                    headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
                });
                if (res.status === 401 || res.status === 429) { rotateKey(); attempts++; continue; }
                if (!res.ok) throw new Error(`TMDB HTTP ${res.status}`);
                return await res.json();
            } catch (err) {
                if (attempts + 1 >= TMDB_KEYS.length) throw err;
                rotateKey(); attempts++;
            }
        }
        throw new Error('Gagal mengambil data dari provider film');
    }
    function parseSlug(input) {
        if (!input || typeof input !== 'string') return { type: 'movie', id: null, raw: '' };
        const raw = input.trim()
            .replace(/^https?:\/\/[^\/]+\/(?:movie|watch)\//, '')
            .split('?')[0].split('#')[0].replace(/^\/+|\/+$/g, '');
        if (/^tv-\d+$/i.test(raw)) return { type: 'tv', id: parseInt(raw.replace(/^tv-/i, ''), 10), raw };
        if (/^movie-\d+$/i.test(raw)) return { type: 'movie', id: parseInt(raw.replace(/^movie-/i, ''), 10), raw };
        if (/^\d+$/.test(raw)) return { type: 'unknown', id: parseInt(raw, 10), raw };
        const trailingId = raw.match(/-(\d+)$/);
        if (trailingId) {
            const isTv = raw.startsWith('tv-') || raw.includes('-series-');
            return { type: isTv ? 'tv' : 'movie', id: parseInt(trailingId[1], 10), raw };
        }
        return { type: 'query', id: null, raw };
    }
    function getStreamServers(id, type, season = 1, episode = 1, imdbId = '') {
        const isTv = type === 'Series' || type === 'tv';
        if (!isTv) return [
            { server: 'VidSrcWiki', url: `https://vidsrc.wiki/embed/movie/${id}` },
            { server: 'SuperEmbed', url: `https://multiembed.mov/?video_id=${id}&tmdb=1` },
            { server: 'VidSrc', url: `https://vidsrc.to/embed/movie/${id}` },
            { server: 'VidLink', url: `https://vidlink.pro/movie/${id}` },
            { server: '2Embed', url: `https://www.2embed.cc/embed/${id}` },
            { server: 'VSEmbed', url: `https://vsembed.ru/embed/movie/${imdbId || id}` },
            { server: 'VidFast', url: `https://vidfast.vc/movie/${id}` }
        ];
        const s = Number(season) || 1;
        const e = Number(episode) || 1;
        return [
            { server: 'VidSrcWiki', url: `https://vidsrc.wiki/embed/tv/${id}/${s}/${e}` },
            { server: 'SuperEmbed', url: `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}` },
            { server: 'VidSrc', url: `https://vidsrc.to/embed/tv/${id}/${s}/${e}` },
            { server: 'VidLink', url: `https://vidlink.pro/tv/${id}/${s}/${e}` },
            { server: '2Embed', url: `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}` },
            { server: 'VSEmbed', url: `https://vsembed.ru/embed/tv/${imdbId || id}/${s}/${e}` },
            { server: 'VidFast', url: `https://vidfast.vc/tv/${id}/${s}/${e}` }
        ];
    }
    function formatMovie(m, forcedType) {
        if (!m || typeof m !== 'object') return {};
        const mediaType = forcedType || m.media_type || (m.first_air_date ? 'tv' : 'movie');
        const isTv = mediaType === 'tv' || mediaType === 'Series';
        const releaseDate = m.release_date || m.first_air_date || '';
        const year = releaseDate ? releaseDate.split('-')[0] : '';
        const genres = Array.isArray(m.genre_ids)
            ? m.genre_ids.map(id => GENRE_MAP[id] || String(id))
            : (Array.isArray(m.genres) ? m.genres.map(g => (typeof g === 'object' ? g.name : g)) : []);
        return {
            id: m.id || null,
            title: m.title || m.name || '',
            slug: m.id ? `${isTv ? 'tv' : 'movie'}-${m.id}` : '',
            type: isTv ? 'Series' : 'Movie',
            year: year,
            rating: m.vote_average ? String(m.vote_average.toFixed(1)) : '',
            vote_count: m.vote_count || 0,
            poster: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : '',
            backdrop: m.backdrop_path ? `https://image.tmdb.org/t/p/original${m.backdrop_path}` : '',
            synopsis: m.overview || '',
            genres: genres
        };
    }
    async function search(query, page = 1) {
        _ck();
        const startTime = Date.now();
        if (!query || typeof query !== 'string') throw new Error('Query pencarian tidak boleh kosong');
        const data = await apiRequest('/search/multi', { query: query.trim(), page: Number(page) || 1, include_adult: false });
        const rawList = Array.isArray(data.results) ? data.results : [];
        const filtered = rawList.filter(item => item.media_type === 'movie' || item.media_type === 'tv');
        return {
            ...WM, time: `${Date.now() - startTime}ms`, status: true,
            query: query.trim(), page: Number(page) || 1,
            total: filtered.length, results: filtered.map(item => formatMovie(item))
        };
    }
    async function popular(page = 1, type = 'all') {
        const startTime = Date.now();
        let results = [];
        if (type === 'tv') {
            const data = await apiRequest('/tv/popular', { page });
            results = (data.results || []).map(m => formatMovie(m, 'tv'));
        } else if (type === 'movie') {
            const data = await apiRequest('/movie/popular', { page });
            results = (data.results || []).map(m => formatMovie(m, 'movie'));
        } else {
            const [mov, tv] = await Promise.all([
                apiRequest('/movie/popular', { page }).catch(() => ({ results: [] })),
                apiRequest('/tv/popular', { page }).catch(() => ({ results: [] }))
            ]);
            const mList = (mov.results || []).map(m => formatMovie(m, 'movie'));
            const tList = (tv.results || []).map(m => formatMovie(m, 'tv'));
            const max = Math.max(mList.length, tList.length);
            for (let i = 0; i < max; i++) {
                if (mList[i]) results.push(mList[i]);
                if (tList[i]) results.push(tList[i]);
            }
        }
        return { ...WM, time: `${Date.now() - startTime}ms`, status: true, type, page: Number(page), total: results.length, results };
    }
    async function trending() {
        const startTime = Date.now();
        const data = await apiRequest('/trending/all/day');
        const rawList = Array.isArray(data.results) ? data.results : [];
        const filtered = rawList.filter(item => item.media_type === 'movie' || item.media_type === 'tv');
        return { ...WM, time: `${Date.now() - startTime}ms`, status: true, total: filtered.length, results: filtered.map(item => formatMovie(item)) };
    }
    async function latest(type = 'all') {
        const startTime = Date.now();
        let results = [];
        if (type === 'tv') {
            const data = await apiRequest('/tv/on_the_air', { page: 1 });
            results = (data.results || []).map(m => formatMovie(m, 'tv'));
        } else if (type === 'movie') {
            const data = await apiRequest('/movie/now_playing', { page: 1 });
            results = (data.results || []).map(m => formatMovie(m, 'movie'));
        } else {
            const [mov, tv] = await Promise.all([
                apiRequest('/movie/now_playing', { page: 1 }).catch(() => ({ results: [] })),
                apiRequest('/tv/on_the_air', { page: 1 }).catch(() => ({ results: [] }))
            ]);
            const mList = (mov.results || []).map(m => formatMovie(m, 'movie'));
            const tList = (tv.results || []).map(m => formatMovie(m, 'tv'));
            const max = Math.max(mList.length, tList.length);
            for (let i = 0; i < max; i++) {
                if (mList[i]) results.push(mList[i]);
                if (tList[i]) results.push(tList[i]);
            }
        }
        return { ...WM, time: `${Date.now() - startTime}ms`, status: true, type, total: results.length, results };
    }
    async function upcoming() {
        const startTime = Date.now();
        const data = await apiRequest('/movie/upcoming', { page: 1 });
        const list = Array.isArray(data.results) ? data.results : [];
        return { ...WM, time: `${Date.now() - startTime}ms`, status: true, total: list.length, results: list.map(m => formatMovie(m, 'movie')) };
    }
    async function toprated(type = 'movie') {
        const startTime = Date.now();
        let results = [];
        if (type === 'tv') {
            const data = await apiRequest('/tv/top_rated', { page: 1 });
            results = (data.results || []).map(m => formatMovie(m, 'tv'));
        } else {
            const data = await apiRequest('/movie/top_rated', { page: 1 });
            results = (data.results || []).map(m => formatMovie(m, 'movie'));
        }
        return { ...WM, time: `${Date.now() - startTime}ms`, status: true, type, total: results.length, results };
    }
    async function resolveMovieOrTv(parsed) {
        if (parsed.id) {
            if (parsed.type === 'tv') {
                const data = await apiRequest(`/tv/${parsed.id}`, { append_to_response: 'external_ids' });
                return { data, isTv: true };
            }
            if (parsed.type === 'movie') {
                const data = await apiRequest(`/movie/${parsed.id}`, { append_to_response: 'external_ids' });
                return { data, isTv: false };
            }
            try {
                const data = await apiRequest(`/movie/${parsed.id}`, { append_to_response: 'external_ids' });
                return { data, isTv: false };
            } catch (_) {
                const data = await apiRequest(`/tv/${parsed.id}`, { append_to_response: 'external_ids' });
                return { data, isTv: true };
            }
        }
        const query = parsed.raw.replace(/[-_]+/g, ' ').trim();
        const searchData = await apiRequest('/search/multi', { query, page: 1 });
        const first = (searchData.results || []).find(r => r.media_type === 'movie' || r.media_type === 'tv');
        if (!first) throw new Error(`Film atau series "${query}" tidak ditemukan`);
        const isTv = first.media_type === 'tv';
        const detailData = await apiRequest(`/${isTv ? 'tv' : 'movie'}/${first.id}`, { append_to_response: 'external_ids' });
        return { data: detailData, isTv };
    }
    async function detail(slugInput) {
        _ck();
        const startTime = Date.now();
        const parsed = parseSlug(slugInput);
        if (!parsed.raw && !parsed.id) throw new Error('Slug film/series tidak boleh kosong');
        const { data, isTv } = await resolveMovieOrTv(parsed);
        const imdbId = data.external_ids?.imdb_id || '';
        const cleanSlug = `${isTv ? 'tv' : 'movie'}-${data.id}`;
        const releaseDate = data.release_date || data.first_air_date || '';
        const year = releaseDate ? releaseDate.split('-')[0] : '';
        const servers = getStreamServers(data.id, isTv ? 'tv' : 'movie', 1, 1, imdbId);
        const formatted = {
            id: data.id, imdbId, title: data.title || data.name || '', slug: cleanSlug,
            type: isTv ? 'Series' : 'Movie', year,
            rating: data.vote_average ? String(data.vote_average.toFixed(1)) : '',
            vote_count: data.vote_count || 0,
            poster: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : '',
            backdrop: data.backdrop_path ? `https://image.tmdb.org/t/p/original${data.backdrop_path}` : '',
            synopsis: data.overview || '',
            genres: (data.genres || []).map(g => g.name || g),
            status: data.status || '',
            runtime: data.runtime || (Array.isArray(data.episode_run_time) ? data.episode_run_time[0] : 0) || 0,
            seasons: isTv && Array.isArray(data.seasons)
                ? data.seasons.map(s => ({
                    season_number: s.season_number,
                    name: s.name || `Season ${s.season_number}`,
                    episode_count: s.episode_count || 0,
                    poster: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : ''
                }))
                : undefined,
            stream: !isTv ? { primaryIframe: servers[0].url, servers } : undefined
        };
        return { ...WM, time: `${Date.now() - startTime}ms`, status: true, data: formatted };
    }
    async function getEpisodes(slugInput, seasonNumber = 1) {
        const parsed = parseSlug(slugInput);
        if (!parsed.raw && !parsed.id) throw new Error('Slug series tidak boleh kosong');
        let tvId = parsed.id;
        if (!tvId) {
            const { data } = await resolveMovieOrTv(parsed);
            tvId = data.id;
        }
        const sNum = Number(seasonNumber) || 1;
        const data = await apiRequest(`/tv/${tvId}/season/${sNum}`);
        const rawEpisodes = Array.isArray(data.episodes) ? data.episodes : [];
        return rawEpisodes.map(ep => ({
            season: ep.season_number || sNum,
            episode: ep.episode_number,
            title: ep.name || `Episode ${ep.episode_number}`,
            airDate: ep.air_date || '',
            runtime: ep.runtime || 0,
            still: ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : '',
            overview: ep.overview || ''
        }));
    }
    async function bulkDownload(slugInput) {
        _ck();
        const startTime = Date.now();
        const parsed = parseSlug(slugInput);
        if (!parsed.raw && !parsed.id) throw new Error('Slug film/series tidak boleh kosong');
        const { data: movieData, isTv } = await resolveMovieOrTv(parsed);
        const imdbId = movieData.external_ids?.imdb_id || '';
        const cleanSlug = `${isTv ? 'tv' : 'movie'}-${movieData.id}`;
        const releaseDate = movieData.release_date || movieData.first_air_date || '';
        const year = releaseDate ? releaseDate.split('-')[0] : '';
        if (!isTv) {
            const servers = getStreamServers(movieData.id, 'movie', 1, 1, imdbId);
            return {
                ...WM, time: `${Date.now() - startTime}ms`, status: true,
                type: 'movie', id: movieData.id, title: movieData.title || '',
                slug: cleanSlug, year,
                poster: movieData.poster_path ? `https://image.tmdb.org/t/p/w500${movieData.poster_path}` : '',
                backdrop: movieData.backdrop_path ? `https://image.tmdb.org/t/p/original${movieData.backdrop_path}` : '',
                imdbId, primaryIframe: servers[0].url, servers
            };
        }
        const availableSeasons = Array.isArray(movieData.seasons) && movieData.seasons.length > 0
            ? movieData.seasons.map(s => s.season_number).filter(n => typeof n === 'number' && n > 0)
            : [1];
        const seasonPromises = availableSeasons.map(async (sNum) => {
            try {
                const rawEpisodes = await getEpisodes(cleanSlug, sNum);
                return rawEpisodes.map(ep => {
                    const epNum = ep.episode || 1;
                    const servers = getStreamServers(movieData.id, 'tv', sNum, epNum, imdbId);
                    return {
                        season: sNum, episode: epNum,
                        title: ep.title || `Episode ${epNum}`,
                        airDate: ep.airDate || '', runtime: ep.runtime || 0, still: ep.still || '',
                        primaryIframe: servers[0].url, servers
                    };
                });
            } catch (_) { return []; }
        });
        const seasonsResults = await Promise.all(seasonPromises);
        const allEpisodes = seasonsResults.flat();
        return {
            ...WM, time: `${Date.now() - startTime}ms`, status: true,
            type: 'series_bulk', id: movieData.id,
            title: movieData.name || movieData.title || '',
            slug: cleanSlug,
            total_seasons: availableSeasons.length,
            total_episodes: allEpisodes.length,
            episodes: allEpisodes
        };
    }
    return {
        search, popular, trending, latest, upcoming, toprated, detail, getEpisodes,
        dl: bulkDownload, bulkDownload, downloadAll: bulkDownload, extract: bulkDownload
    };
})();

/* =========================================================================
 * MODULE: bilibili
 * ========================================================================= */
const bilibili = (() => {
    const WM = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K' };
    const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';

    function extractState(html) {
        const startIdx = html.indexOf('window.__initialState');
        if (startIdx === -1) return null;
        const endIdx = html.indexOf('</script>', startIdx);
        if (endIdx === -1) return null;
        const code = html.substring(startIdx + 'window.__initialState='.length, endIdx).trim();
        try { return vm.runInNewContext('(' + code + ')'); } catch (_) { return null; }
    }
    async function search(query) {
        if (!query) throw new Error('Search query is required');
        const targetUrl = `https://www.bilibili.tv/en/search-result?q=${encodeURIComponent(query)}`;
        const res = await fetch(targetUrl, {
            headers: { 'User-Agent': USER_AGENT, 'Referer': 'https://www.bilibili.tv/' }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} when searching Bilibili`);
        const html = await res.text();
        const state = extractState(html);
        if (!state) throw new Error('Failed to parse search results state');
        const animeList = [];
        const videoList = [];
        const modules = state.searchAll?.allList || [];
        for (const mod of modules) {
            if (mod.type === 'ogv_subject' && Array.isArray(mod.items)) {
                for (const item of mod.items) {
                    const seasons = item.seasons || [];
                    for (const s of seasons) {
                        animeList.push({
                            title: s.title || item.title || '',
                            season_id: String(s.season_id || ''),
                            cover: s.cover || '',
                            views: s.view || '',
                            type: s.season_type || 'Anime',
                            description: s.description || '',
                            index_show: s.index_show || '',
                            url: `https://www.bilibili.tv/en/play/${s.season_id}`
                        });
                    }
                }
            } else if (mod.type === 'ugc' && Array.isArray(mod.items)) {
                for (const v of mod.items) {
                    videoList.push({
                        aid: String(v.aid || ''),
                        title: v.title || '',
                        cover: v.cover || '',
                        duration: v.duration || '',
                        views: v.view || '',
                        author: v.author?.nickname || '',
                        url: `https://www.bilibili.tv/en/video/${v.aid}`
                    });
                }
            }
        }
        return {
            ...WM, status: true, query,
            animeTotal: animeList.length, anime: animeList,
            videosTotal: videoList.length, videos: videoList
        };
    }
    async function getPlayStreams({ ep_id, aid }) {
        const params = new URLSearchParams({ platform: 'web' });
        if (ep_id) params.set('ep_id', ep_id);
        if (aid) params.set('aid', aid);
        const playUrl = `https://api.bilibili.tv/intl/gateway/web/playurl?${params.toString()}`;
        const res = await fetch(playUrl, {
            headers: {
                'User-Agent': USER_AGENT,
                'Referer': ep_id ? `https://www.bilibili.tv/en/play/${ep_id}` : `https://www.bilibili.tv/en/video/${aid}`
            }
        });
        if (!res.ok) return { videos: [], audios: [] };
        const json = await res.json();
        if (json.code !== 0 || !json.data?.playurl) {
            return { error_code: json.code, error_message: json.message, videos: [], audios: [] };
        }
        const rawVideos = json.data.playurl.video || [];
        const rawAudios = json.data.playurl.audio_resource || [];
        const videos = [];
        const seenQualities = new Set();
        for (const v of rawVideos) {
            const resObj = v.video_resource || {};
            const info = v.stream_info || {};
            if (resObj.url) {
                const key = `${resObj.quality}_${resObj.codecs}`;
                if (!seenQualities.has(key)) {
                    seenQualities.add(key);
                    videos.push({
                        quality: resObj.quality,
                        resolution: info.desc_words || `${resObj.width}x${resObj.height}`,
                        codecs: resObj.codecs || '',
                        bandwidth: resObj.bandwidth || 0,
                        size: resObj.size || 0,
                        url: resObj.url
                    });
                }
            }
        }
        const audios = [];
        for (const a of rawAudios) {
            if (a.url) audios.push({ quality: a.bandwidth || 0, codecs: a.codecs || '', size: a.size || 0, url: a.url });
        }
        return { videos, audios };
    }
    async function getSubtitles({ ep_id, aid }) {
        const params = new URLSearchParams({ platform: 'web', s_locale: 'en_US' });
        if (ep_id) params.set('episode_id', ep_id);
        if (aid) params.set('aid', aid);
        const subUrl = `https://api.bilibili.tv/intl/gateway/web/v2/subtitle?${params.toString()}`;
        try {
            const res = await fetch(subUrl, { headers: { 'User-Agent': USER_AGENT, 'Referer': 'https://www.bilibili.tv/' } });
            if (!res.ok) return [];
            const json = await res.json();
            const list = json.data?.subtitles || [];
            return list.map(s => ({ lang: s.lang || '', lang_key: s.lang_key || '', url: s.url || '' }));
        } catch (_) { return []; }
    }
    async function detail(target) {
        if (!target) throw new Error('Target URL or ID is required');
        let isVideo = false;
        let seasonId = null;
        let aid = null;
        if (String(target).includes('/video/')) {
            isVideo = true;
            const m = String(target).match(/\/video\/(\d+)/);
            aid = m ? m[1] : target;
        } else if (String(target).includes('/play/')) {
            const m = String(target).match(/\/play\/(\d+)(?:\/(\d+))?/);
            seasonId = m ? m[1] : target;
        } else {
            if (String(target).length > 8) { aid = String(target); isVideo = true; }
            else seasonId = String(target);
        }
        if (isVideo) {
            const pageUrl = `https://www.bilibili.tv/en/video/${aid}`;
            const res = await fetch(pageUrl, { headers: { 'User-Agent': USER_AGENT } });
            if (!res.ok) throw new Error(`HTTP ${res.status} fetching video`);
            const html = await res.text();
            const state = extractState(html);
            const arc = state?.ugc?.archive;
            if (!arc) throw new Error('Video details not found');
            return {
                ...WM, status: true, type: 'video', aid: String(arc.aid),
                title: arc.title, cover: arc.cover, description: arc.desc,
                duration: arc.duration, views: arc.stat?.views || '',
                likes: arc.stat?.like_count || '',
                author: arc.uploader?.name || '',
                authorAvatar: arc.uploader?.avatar || '',
                url: pageUrl
            };
        }
        const pageUrl = `https://www.bilibili.tv/en/play/${seasonId}`;
        const res = await fetch(pageUrl, { headers: { 'User-Agent': USER_AGENT } });
        if (!res.ok) throw new Error(`HTTP ${res.status} fetching anime`);
        const html = await res.text();
        const state = extractState(html);
        const season = state?.ogv?.season;
        if (!season) throw new Error('Anime season details not found');
        const sections = state?.ogv?.sectionsList || [];
        const episodes = [];
        for (const sec of sections) {
            const eps = sec.episodes || [];
            for (const ep of eps) {
                episodes.push({
                    episode_id: String(ep.episode_id),
                    title: ep.title_display || ep.long_title_display || '',
                    short_title: ep.short_title_display || '',
                    cover: ep.cover || '',
                    publish_time: ep.publish_time || '',
                    url: `https://www.bilibili.tv/en/play/${season.season_id}/${ep.episode_id}`
                });
            }
        }
        return {
            ...WM, status: true, type: 'anime',
            season_id: String(season.season_id),
            title: season.title,
            cover: season.horizontal_cover || season.cover || '',
            description: season.description || '',
            views: season.view || '',
            styles: Array.isArray(season.styles) ? season.styles.map(s => s.title || s) : [],
            total_episodes: episodes.length,
            episodes
        };
    }
    async function bulkDownload(target) {
        if (!target) throw new Error('Target URL or ID is required');
        let seasonId = null;
        let epId = null;
        let aid = null;
        const playMatch = String(target).match(/\/play\/(\d+)(?:\/(\d+))?/);
        if (playMatch) { seasonId = playMatch[1]; epId = playMatch[2] || null; }
        else if (String(target).includes('/video/')) {
            const m = String(target).match(/\/video\/(\d+)/);
            aid = m ? m[1] : target;
        } else seasonId = String(target);
        if (aid) {
            const vidDetail = await detail(aid);
            const [streams, subtitles] = await Promise.all([getPlayStreams({ aid }), getSubtitles({ aid })]);
            return {
                ...WM, status: true, type: 'video', aid: vidDetail.aid,
                title: vidDetail.title, cover: vidDetail.cover, url: vidDetail.url,
                videos: streams.videos, audios: streams.audios, subtitles
            };
        }
        if (epId) {
            const [streams, subtitles] = await Promise.all([getPlayStreams({ ep_id: epId }), getSubtitles({ ep_id: epId })]);
            return {
                ...WM, status: true, type: 'episode',
                season_id: seasonId, episode_id: epId,
                url: `https://www.bilibili.tv/en/play/${seasonId}/${epId}`,
                videos: streams.videos, audios: streams.audios, subtitles
            };
        }
        const animeDetail = await detail(seasonId);
        const episodesResult = [];
        for (const ep of animeDetail.episodes) {
            const [streams, subtitles] = await Promise.all([getPlayStreams({ ep_id: ep.episode_id }), getSubtitles({ ep_id: ep.episode_id })]);
            episodesResult.push({
                episode_id: ep.episode_id, title: ep.title, cover: ep.cover, url: ep.url,
                videos: streams.videos, audios: streams.audios, subtitles
            });
        }
        return {
            ...WM, status: true, type: 'anime_bulk',
            season_id: animeDetail.season_id,
            title: animeDetail.title, cover: animeDetail.cover,
            total_episodes: animeDetail.total_episodes, episodes: episodesResult
        };
    }
    return { search, detail, dl: bulkDownload, bulkDownload, downloadAll: bulkDownload };
})();

/* =========================================================================
 * MODULE: tiktok
 * ========================================================================= */
const tiktok = (() => {
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K';
    const BASE_API = 'https://www.tikwm.com';
    const HEADERS = {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'accept': 'application/json, text/plain, */*',
        'accept-language': 'en-US,en;q=0.9,id;q=0.8',
        'referer': 'https://www.tikwm.com/',
        'origin': 'https://www.tikwm.com'
    };
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    function requestGet(targetUrl, retries = 3) {
        return new Promise(async (resolve, reject) => {
            for (let i = 0; i < retries; i++) {
                try {
                    const parsed = new URL(targetUrl);
                    const result = await new Promise((res, rej) => {
                        const req = https.get({
                            hostname: parsed.hostname,
                            path: parsed.pathname + parsed.search,
                            headers: { ...HEADERS, 'accept-encoding': 'gzip, br' },
                            timeout: 25000
                        }, (response) => {
                            const chunks = [];
                            let stream = response;
                            const encoding = response.headers['content-encoding'] || '';
                            if (encoding === 'gzip') stream = response.pipe(zlib.createGunzip());
                            else if (encoding === 'br') stream = response.pipe(zlib.createBrotliDecompress());
                            stream.on('data', chunk => chunks.push(chunk));
                            stream.on('end', () => res(Buffer.concat(chunks).toString('utf8')));
                            stream.on('error', rej);
                        });
                        req.on('error', rej);
                        req.on('timeout', () => { req.destroy(); rej(new Error('Request timeout')); });
                    });
                    if (!result.trim().startsWith('{')) throw new Error('Respon server bukan format JSON yang valid');
                    const json = JSON.parse(result);
                    if (json.code !== 0) throw new Error(json.msg || `TikWM error code ${json.code}`);
                    return resolve(json.data);
                } catch (err) {
                    if (i === retries - 1) return reject(err);
                    await sleep(1000 * (i + 1));
                }
            }
        });
    }
    function normalizeItem(v) {
        const id = v.video_id || v.id || '';
        const isPhoto = Array.isArray(v.images) && v.images.length > 0;
        return {
            id: id, type: isPhoto ? 'photo' : 'video',
            title: (v.title || '').trim(),
            url: `https://www.tiktok.com/@${v.author?.unique_id || 'user'}/${isPhoto ? 'photo' : 'video'}/${id}`,
            author: {
                uniqueId: v.author?.unique_id || '',
                nickname: v.author?.nickname || '',
                avatar: v.author?.avatar || '',
                signature: v.author?.signature || ''
            },
            duration: Number(v.duration) || 0,
            createTime: Number(v.create_time) || 0,
            createdAt: v.create_time ? new Date(Number(v.create_time) * 1000).toISOString() : null,
            stats: {
                playCount: Number(v.play_count) || 0,
                likeCount: Number(v.digg_count) || 0,
                commentCount: Number(v.comment_count) || 0,
                shareCount: Number(v.share_count) || 0,
                collectCount: Number(v.collect_count) || 0
            },
            music: {
                title: v.music_info?.title || '',
                author: v.music_info?.authorName || '',
                url: v.music_info?.play || v.music || ''
            },
            thumbnail: v.cover || v.origin_cover || '',
            images: v.images || [],
            video: {
                noWatermark: v.hdplay || v.play || '',
                watermark: v.wmplay || '',
                size: Number(v.hd_size || v.size) || 0
            }
        };
    }
    async function search(keyword, count = 15) {
        if (!keyword || typeof keyword !== 'string' || !keyword.trim()) throw new Error('Kata kunci pencarian tidak boleh kosong');
        const cleanKeyword = keyword.trim();
        const targetCount = Math.max(1, Math.min(count, 50));
        const results = [];
        const seenIds = new Set();
        let cursor = 0;
        while (results.length < targetCount && cursor < targetCount * 3) {
            const queryUrl = `${BASE_API}/api/feed/search/?keywords=${encodeURIComponent(cleanKeyword)}&count=30&cursor=${cursor}&HD=1`;
            const data = await requestGet(queryUrl);
            const videos = data?.videos || [];
            if (!videos.length) break;
            for (const item of videos) {
                const id = item.video_id || item.id;
                if (!id || seenIds.has(id)) continue;
                seenIds.add(id);
                results.push(normalizeItem(item));
                if (results.length >= targetCount) break;
            }
            cursor += 30;
            if (results.length < targetCount) await sleep(800);
        }
        if (!results.length) throw new Error(`Tidak ditemukan video untuk kata kunci: "${cleanKeyword}"`);
        return { Creator: CREATOR, Saluran: SALURAN, status: true, keyword: cleanKeyword, total: results.length, results };
    }
    async function download(videoUrl) {
        if (!videoUrl || typeof videoUrl !== 'string' || !videoUrl.trim()) throw new Error('URL video TikTok tidak boleh kosong');
        const cleanUrl = videoUrl.trim();
        const queryUrl = `${BASE_API}/api/?url=${encodeURIComponent(cleanUrl)}&hd=1`;
        const data = await requestGet(queryUrl);
        if (!data) throw new Error('Gagal mendapatkan metadata video dari tautan TikTok');
        return { Creator: CREATOR, Saluran: SALURAN, status: true, data: normalizeItem(data) };
    }
    function isTikTokUrl(input) {
        try {
            const u = new URL(input);
            const host = u.hostname.toLowerCase();
            return host.includes('tiktok.com') || host.includes('douyin.com') || host.includes('tt.site');
        } catch { return false; }
    }
    return { search, download, extract: download, isTikTokUrl };
})();

/* =========================================================================
 * MODULE: vidbox
 * ========================================================================= */
const vidbox = (() => {
    const BASE_URL = 'https://vidbox.cx';
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K';
    const client = axios.create({
        baseURL: BASE_URL, timeout: 15000,
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': BASE_URL
        }
    });
    async function search(query, type = 'all') {
        try {
            const res = await client.get('/search', { params: { q: query, type } });
            const $ = cheerio.load(res.data);
            const results = [];
            $('.vb-grid article.vb-tile').each((_, el) => {
                const link = $(el).find('a.vb-tile__link').attr('href') || '';
                const fullUrl = link.startsWith('http') ? link : BASE_URL + link;
                const title = $(el).find('.vb-tile__name').text().trim() || $(el).find('a.vb-tile__link').attr('title') || '';
                const year = $(el).find('.vb-tile__yr').text().trim() || null;
                const mediaType = $(el).find('.vb-tile__chip--type').text().trim() || (link.includes('/film/') ? 'Movie' : 'TV');
                const rating = $(el).find('.vb-tile__chip--rate').text().trim().replace(/\s+/g, ' ') || null;
                let poster = $(el).find('img.vb-tile__img').attr('src') || '';
                if (poster && !poster.startsWith('http')) poster = BASE_URL + poster;
                const ref = $(el).attr('data-vbk-ref') || null;
                if (title && link) results.push({ ref, title, type: mediaType, year, rating, poster, url: fullUrl });
            });
            return { Creator: CREATOR, Saluran: SALURAN, status: true, query, type, total: results.length, results };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function detail(target) {
        try {
            let path = target;
            if (path.startsWith(BASE_URL)) path = path.slice(BASE_URL.length);
            else if (path.startsWith('http')) { const u = new URL(path); path = u.pathname; }
            if (!path.startsWith('/')) path = '/' + path;
            const res = await client.get(path);
            const $ = cheerio.load(res.data);
            let schema = null;
            $('script[type="application/ld+json"]').each((_, el) => {
                try {
                    const j = JSON.parse($(el).html());
                    if (j['@type'] === 'Movie' || j['@type'] === 'TVSeries') schema = j;
                } catch (e) {}
            });
            const isMovie = path.includes('/film/');
            const title = $('h1.vb-mv__title').text().trim() || (schema && schema.name) || $('title').text().split('-')[0].trim();
            const synopsis = $('.vb-mv__overview').text().trim() || (schema && schema.description) || null;
            let poster = $('.vb-mv__poster img').attr('src') || (schema && schema.image && schema.image.url) || null;
            if (poster && !poster.startsWith('http')) poster = BASE_URL + poster;
            let backdrop = $('.vb-mv__back img').attr('src') || null;
            if (backdrop && !backdrop.startsWith('http')) backdrop = BASE_URL + backdrop;
            const genres = [];
            $('.vb-mv__genres a').each((_, el) => {
                const g = $(el).text().trim();
                if (g) genres.push(g);
            });
            const info = {
                Creator: CREATOR, Saluran: SALURAN, status: true,
                type: isMovie ? 'Movie' : 'TVSeries',
                title, url: BASE_URL + path, poster, backdrop, synopsis,
                genres: genres.length > 0 ? genres : (schema && schema.genre) || [],
                rating: (schema && schema.aggregateRating && schema.aggregateRating.ratingValue) || $('.vb-mv__rate').text().trim() || null,
                release_date: (schema && schema.datePublished) || $('.vb-mv__meta time').text().trim() || null,
                duration: (schema && schema.duration) || null,
                director: (schema && schema.director && schema.director.name) || null,
                actors: schema && Array.isArray(schema.actor) ? schema.actor.map(a => a.name) : []
            };
            if (isMovie) {
                const servers = [];
                $('.vb-player__tabs .vb-srv').each((_, el) => {
                    const name = $(el).attr('data-name') || $(el).text().trim();
                    const url = $(el).attr('data-url');
                    if (url) servers.push({ name, url });
                });
                info.servers = servers;
            } else {
                const seasons = [];
                const seasonSections = $('.vb-eps__grid');
                seasonSections.each((_, sec) => {
                    const seasonNum = parseInt($(sec).attr('data-season'), 10);
                    const episodes = [];
                    $(sec).find('.vb-epc').each((_, epBtn) => {
                        const epNum = parseInt($(epBtn).attr('data-episode'), 10);
                        const epTitle = $(epBtn).attr('title') || $(epBtn).find('.vb-epc__name').text().trim() || `Episode ${epNum}`;
                        const epUrl = $(epBtn).attr('data-episode-url') || '';
                        episodes.push({ episode: epNum, title: epTitle, api_path: epUrl });
                    });
                    if (episodes.length > 0) seasons.push({ season: seasonNum, total_episodes: episodes.length, episodes });
                });
                info.seasons = seasons;
            }
            return info;
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function episode(target, season, ep) {
        try {
            let slug = target;
            if (slug.includes('/show/')) {
                const parts = slug.split('/show/')[1].split('/')[0].split('-');
                slug = parts[0];
            } else if (slug.includes('/tv/')) {
                const parts = slug.split('/tv/')[1].split('/');
                slug = parts[0];
            }
            const epPath = `/tv/${slug}/episode/${season}/${ep}`;
            const res = await client.get(epPath, {
                headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' }
            });
            return { Creator: CREATOR, Saluran: SALURAN, status: true, data: res.data };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function dl(target) {
        try {
            const d = await detail(target);
            if (!d.status) return d;
            if (d.type === 'Movie') {
                return {
                    Creator: CREATOR, Saluran: SALURAN, status: true,
                    type: 'Movie', title: d.title, url: d.url, poster: d.poster,
                    servers: d.servers || []
                };
            }
            const flatEpisodes = [];
            (d.seasons || []).forEach(s => {
                (s.episodes || []).forEach(ep => {
                    flatEpisodes.push({ season: s.season, episode: ep.episode, title: ep.title, api_path: ep.api_path });
                });
            });
            let slug = target;
            if (slug.includes('/show/')) {
                const parts = slug.split('/show/')[1].split('/')[0].split('-');
                slug = parts[0];
            } else if (slug.includes('/tv/')) {
                const parts = slug.split('/tv/')[1].split('/');
                slug = parts[0];
            }
            const chunks = [];
            const chunkSize = 5;
            for (let i = 0; i < flatEpisodes.length; i += chunkSize) chunks.push(flatEpisodes.slice(i, i + chunkSize));
            const resolvedEpisodes = [];
            for (const chunk of chunks) {
                const resolvedChunk = await Promise.all(chunk.map(async (item) => {
                    try {
                        const epPath = item.api_path || `/tv/${slug}/episode/${item.season}/${item.episode}`;
                        const res = await client.get(epPath, {
                            headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
                            timeout: 10000
                        });
                        return { season: item.season, episode: item.episode, title: item.title, servers: res.data.playerSources || [] };
                    } catch (e) {
                        return { season: item.season, episode: item.episode, title: item.title, servers: [], error: e.message };
                    }
                }));
                resolvedEpisodes.push(...resolvedChunk);
            }
            return {
                Creator: CREATOR, Saluran: SALURAN, status: true,
                type: 'TVSeries', title: d.title, url: d.url,
                total_episodes: resolvedEpisodes.length, episodes: resolvedEpisodes
            };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    return { search, detail, dl, episode };
})();

/* =========================================================================
 * MODULE: donghuafilm
 * ========================================================================= */
const donghuafilm = (() => {
    const BASE_URL = 'https://donghuafilm.site';
    const API_BASE = 'https://donghuafilm.site/hcgi/platform/api';
    const CREATOR = 'IzzXd';
    const SALURAN = 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K';
    const client = axios.create({
        baseURL: API_BASE, timeout: 15000,
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': BASE_URL, 'Accept': 'application/json'
        }
    });
    function extractIframeSrc(html) {
        if (!html) return null;
        const match = html.match(/src=["']([^"']+)["']/i);
        return match ? match[1] : null;
    }
    async function latest(page = 1, perPage = 20) {
        try {
            const res = await client.get('/collections/animes/records', { params: { page, perPage, sort: '-updated' } });
            const items = (res.data.items || []).map(item => ({
                id: item.id, title: item.title, slug: item.slug, type: item.type, status: item.status,
                rating: item.rating, genres: item.genres, release_day: item.release_day,
                latest_episode: item.latest_episode, cover: item.cover, poster: item.poster,
                synopsis: item.synopsis, url: `${BASE_URL}/anime/${item.slug}`
            }));
            return {
                Creator: CREATOR, Saluran: SALURAN, status: true,
                page: res.data.page, perPage: res.data.perPage,
                totalItems: res.data.totalItems, totalPages: res.data.totalPages, results: items
            };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function search(keyword, page = 1, perPage = 20) {
        try {
            const safeK = keyword.replace(/['"\\]/g, '');
            const filter = `(title~'${safeK}' || slug~'${safeK}')`;
            const res = await client.get('/collections/animes/records', { params: { page, perPage, filter, sort: '-updated' } });
            const items = (res.data.items || []).map(item => ({
                id: item.id, title: item.title, slug: item.slug, type: item.type, status: item.status,
                rating: item.rating, genres: item.genres, release_day: item.release_day,
                latest_episode: item.latest_episode, cover: item.cover, poster: item.poster,
                synopsis: item.synopsis, url: `${BASE_URL}/anime/${item.slug}`
            }));
            return {
                Creator: CREATOR, Saluran: SALURAN, status: true, query: keyword,
                page: res.data.page, perPage: res.data.perPage,
                totalItems: res.data.totalItems, totalPages: res.data.totalPages, results: items
            };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function detail(target) {
        try {
            let identifier = target.trim();
            if (identifier.includes('/anime/')) identifier = identifier.split('/anime/')[1].split('/')[0].split('?')[0];
            else if (identifier.startsWith('http')) {
                const u = new URL(identifier);
                const parts = u.pathname.split('/').filter(Boolean);
                identifier = parts[parts.length - 1];
            }
            let anime = null;
            const isId = /^[a-z0-9]{15}$/.test(identifier);
            if (isId) {
                try {
                    const r = await client.get(`/collections/animes/records/${identifier}`);
                    anime = r.data;
                } catch (e) {}
            }
            if (!anime) {
                const r = await client.get('/collections/animes/records', { params: { filter: `(slug='${identifier}')`, perPage: 1 } });
                if (r.data.items && r.data.items.length > 0) anime = r.data.items[0];
            }
            if (!anime) {
                const r = await client.get('/collections/animes/records', { params: { filter: `(title~'${identifier}')`, perPage: 1 } });
                if (r.data.items && r.data.items.length > 0) anime = r.data.items[0];
            }
            if (!anime) return { Creator: CREATOR, Saluran: SALURAN, status: false, error: `Anime '${target}' not found` };
            const epRes = await client.get('/collections/episodes/records', {
                params: { filter: `(anime='${anime.id}')`, sort: '-number', perPage: 500 }
            });
            const episodes = (epRes.data.items || []).map(ep => ({
                id: ep.id, number: ep.number, title: ep.title || `Episode ${ep.number}`,
                duration: ep.duration, air_date: ep.air_date, source_type: ep.source_type,
                stream_url: ep.video_url || null, download_url: ep.download_url || null,
                embed_src: extractIframeSrc(ep.embed_html), video_qualities: ep.video_qualities || null
            }));
            return {
                Creator: CREATOR, Saluran: SALURAN, status: true,
                id: anime.id, title: anime.title, slug: anime.slug, type: anime.type,
                status_anime: anime.status, rating: anime.rating, genres: anime.genres,
                release_day: anime.release_day, latest_episode: anime.latest_episode,
                cover: anime.cover, poster: anime.poster, synopsis: anime.synopsis,
                url: `${BASE_URL}/anime/${anime.slug}`,
                total_episodes: episodes.length, episodes
            };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function episode(target, epNumber) {
        try {
            const d = await detail(target);
            if (!d.status) return d;
            const targetNum = parseInt(epNumber, 10);
            const found = (d.episodes || []).find(e => e.number === targetNum);
            if (!found) return {
                Creator: CREATOR, Saluran: SALURAN, status: false,
                error: `Episode ${epNumber} not found for ${d.title}`
            };
            return {
                Creator: CREATOR, Saluran: SALURAN, status: true,
                anime: { id: d.id, title: d.title, slug: d.slug, poster: d.poster },
                episode: found
            };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    async function dl(target) {
        try {
            const d = await detail(target);
            if (!d.status) return d;
            return {
                Creator: CREATOR, Saluran: SALURAN, status: true,
                id: d.id, title: d.title, slug: d.slug,
                total_episodes: d.total_episodes,
                episodes: (d.episodes || []).map(ep => ({
                    episode: ep.number, title: ep.title,
                    stream_url: ep.stream_url, download_url: ep.download_url, embed_src: ep.embed_src
                }))
            };
        } catch (err) {
            return { Creator: CREATOR, Saluran: SALURAN, status: false, error: err.message };
        }
    }
    return { latest, search, detail, dl, episode };
})();

/* =========================================================================
 * MODULE: reelshort
 * ========================================================================= */
const reelshort = (() => {
    const WM = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K' };
    const BASE = 'https://www.reelshort.com';
    const AES_KEY = Buffer.from('VvRSNGFynLBW7aCP', 'utf8');
    const AES_IV = Buffer.from('gLn8sxqpzyNjehDP', 'utf8');
    const HEADERS = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
    };
    function decryptPlayInfo(playInfo) {
        if (!playInfo || typeof playInfo !== 'string') return [];
        try {
            const decipher = crypto.createDecipheriv('aes-128-cbc', AES_KEY, AES_IV);
            let decrypted = decipher.update(playInfo, 'base64', 'utf8');
            decrypted += decipher.final('utf8');
            let jsonStr = decrypted;
            if (decrypted.startsWith('eJz') || decrypted.startsWith('eJw')) {
                const buf = Buffer.from(decrypted, 'base64');
                jsonStr = zlib.inflateSync(buf).toString('utf8');
            }
            const items = JSON.parse(jsonStr);
            if (!Array.isArray(items)) return [];
            return items.map(item => ({
                quality: `${item.Dpi}p`, dpi: item.Dpi, codec: item.Encode,
                bitrate: item.Bitrate ? `${item.Bitrate} kbps` : null,
                stream_url: item.PlayURL
            }));
        } catch { return []; }
    }
    async function search(query, page = 1) {
        const url = `${BASE}/search?keywords=${encodeURIComponent(query)}&page=${page}`;
        const res = await axios.get(url, { headers: HEADERS, timeout: 15000 });
        const $ = cheerio.load(res.data);
        const nextDataRaw = $('#__NEXT_DATA__').html();
        if (!nextDataRaw) return { ...WM, status: false, error: 'Failed to read ReelShort data' };
        const data = JSON.parse(nextDataRaw);
        const pageProps = data.props?.pageProps || {};
        const rawBooks = pageProps.books || [];
        const results = rawBooks.map(book => ({
            book_id: book.book_id || book._id,
            title: book.book_title,
            cover: book.book_pic,
            description: book.special_desc,
            share_text: book.share_text || null,
            total_episodes: book.chapter_count || null,
            read_count: book.read_count || null,
            collect_count: book.collect_count || null,
            tags: book.tag || book.theme || [],
            movie_url: `${BASE}/movie/${book.book_id || book._id}`
        }));
        return { ...WM, status: true, query, page: Number(page), total: pageProps.total || results.length, results };
    }
    async function detail(bookIdOrUrl) {
        let bookId = bookIdOrUrl.trim();
        if (bookId.includes('/movie/')) {
            const slugPart = bookId.split('/movie/')[1].split(/[?#]/)[0];
            const parts = slugPart.split('-');
            bookId = parts[parts.length - 1];
        }
        const url = `${BASE}/movie/${bookId}`;
        const res = await axios.get(url, { headers: HEADERS, timeout: 15000 });
        const $ = cheerio.load(res.data);
        const nextDataRaw = $('#__NEXT_DATA__').html();
        if (!nextDataRaw) return { ...WM, status: false, error: 'Failed to read ReelShort movie data' };
        const data = JSON.parse(nextDataRaw);
        const drama = data.props?.pageProps?.data || {};
        const streams = decryptPlayInfo(drama.start_play?.play_info);
        const episodes = (drama.online_base || []).map(ep => ({
            episode: ep.serial_number,
            chapter_id: ep.chapter_id,
            thumbnail: ep.video_pic,
            likes: ep.like_count || 0
        }));
        const tags = (drama.tag_list || []).map(t => t.tag_name).filter(Boolean);
        return {
            ...WM, status: true,
            book_id: drama.book_id || bookId,
            title: drama.book_title,
            sub_title: drama.book_sub_title || null,
            cover: drama.book_pic,
            description: drama.special_desc,
            language: drama.lang || 'en',
            tags,
            total_episodes: drama.total || episodes.length,
            read_count: drama.read_count || null,
            collect_count: drama.collect_count || null,
            sample_streams: streams.length > 0 ? streams : undefined,
            episodes: episodes.length > 0 ? episodes : undefined,
            url
        };
    }
    async function dl(bookIdOrUrl) {
        const d = await detail(bookIdOrUrl);
        return {
            ...WM, status: true,
            book_id: d.book_id, title: d.title,
            total_episodes: d.total_episodes,
            streams: d.sample_streams || [],
            url: d.url
        };
    }
    return { search, detail, dl, decryptPlayInfo };
})();

/* =========================================================================
 * MODULE: oppadrama
 * ========================================================================= */
const oppadrama = (() => {
    const BASE_URL = 'https://oppadrama.io';
    const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';
    const WM = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K' };
    function cleanText(text) {
        if (!text) return '';
        return text.replace(/\s+/g, ' ').trim();
    }
    function extractSlug(url) {
        if (!url) return '';
        const trimmed = url.replace(new RegExp('/+$'), '');
        const parts = trimmed.split('/');
        return parts.pop() || '';
    }
    async function requestHtml(url) {
        const res = await axios.get(url, {
            headers: {
                'User-Agent': USER_AGENT,
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
                'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
                'Referer': BASE_URL + '/'
            },
            timeout: 30000
        });
        return res.data;
    }
    function parseCards($) {
        const list = [];
        $('.bsx').each((_, el) => {
            const a = $(el).find('a').first();
            const url = a.attr('href') || '';
            const titleRaw = $(el).find('.tt').text().trim() || a.attr('title') || '';
            const title = titleRaw.split('\t')[0].trim() || cleanText(titleRaw);
            const thumb = $(el).find('img').first().attr('src') || '';
            const type = cleanText($(el).find('.typez').text());
            const ep = cleanText($(el).find('.epx').text());
            const status = cleanText($(el).find('.status').text());
            if (url && title) list.push({
                title, slug: extractSlug(url), url,
                thumbnail: thumb,
                type: type || undefined,
                episode: ep || undefined,
                status: status || undefined
            });
        });
        return list;
    }
    async function latest(page = 1) {
        const targetUrl = page > 1 ? `${BASE_URL}/page/${page}/` : `${BASE_URL}/`;
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const results = parseCards($);
        return { ...WM, status: true, page: Number(page) || 1, total: results.length, results };
    }
    async function search(query, page = 1) {
        if (!query) throw new Error('Query pencarian diperlukan');
        const pageParam = page > 1 ? `page/${page}/` : '';
        const targetUrl = `${BASE_URL}/${pageParam}?s=${encodeURIComponent(query)}`;
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const results = parseCards($);
        return { ...WM, status: true, query, page: Number(page) || 1, total: results.length, results };
    }
    async function detail(slugOrUrl) {
        if (!slugOrUrl) throw new Error('Slug atau URL drama diperlukan');
        let targetUrl = slugOrUrl;
        if (!new RegExp('^https?:' + '/' + '/', 'i').test(targetUrl)) {
            const cleanSlug = slugOrUrl.replace(new RegExp('^series/'), '').replace(new RegExp('/+$'), '');
            targetUrl = `${BASE_URL}/series/${cleanSlug}/`;
        }
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const title = cleanText($('h1.entry-title, h1').first().text());
        if (!title) throw new Error('Halaman drama tidak ditemukan');
        const thumbnail = $('.thumb img, .infox img, .entry-content img').first().attr('src') || '';
        const synopsis = cleanText($('.entry-content, .synopsis, .desc').first().text());
        const metadata = {};
        $('.info-content span, .spe span, .infox span').each((_, el) => {
            const raw = cleanText($(el).text());
            if (raw.includes(':')) {
                const idx = raw.indexOf(':');
                const key = raw.slice(0, idx).trim().toLowerCase();
                const val = raw.slice(idx + 1).trim();
                if (key && val) metadata[key] = val;
            }
        });
        const genres = [];
        $('.genxed a, .genre a').each((_, el) => {
            const g = cleanText($(el).text());
            if (g && !genres.includes(g)) genres.push(g);
        });
        const episodes = [];
        $('.eplister li, .episodelist li').each((_, el) => {
            const a = $(el).find('a').first();
            const epUrl = a.attr('href') || '';
            const epNum = cleanText($(el).find('.epl-num').text());
            const epTitle = cleanText($(el).find('.epl-title').text()) || cleanText(a.text());
            const epDate = cleanText($(el).find('.epl-date').text());
            if (epUrl) episodes.push({
                episode: epNum || undefined,
                title: epTitle || undefined,
                date: epDate || undefined,
                slug: extractSlug(epUrl),
                url: epUrl
            });
        });
        return {
            ...WM, status: true, title,
            slug: extractSlug(targetUrl), url: targetUrl,
            thumbnail, genres, metadata,
            synopsis: synopsis || undefined,
            totalEpisodes: episodes.length, episodes
        };
    }
    async function episode(slugOrUrl) {
        if (!slugOrUrl) throw new Error('Slug atau URL episode diperlukan');
        let targetUrl = slugOrUrl;
        if (!new RegExp('^https?:' + '/' + '/', 'i').test(targetUrl)) {
            const cleanSlug = slugOrUrl.replace(new RegExp('/+$'), '');
            targetUrl = `${BASE_URL}/${cleanSlug}/`;
        }
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const title = cleanText($('h1.entry-title, h1').first().text());
        if (!title) throw new Error('Halaman episode tidak ditemukan');
        let streamUrl = $('.player-embed iframe, #pembed iframe').attr('src') || '';
        const mirrors = [];
        $('.mirror option, select.mirror option, select option').each((_, el) => {
            const optVal = $(el).val() || '';
            const optText = cleanText($(el).text());
            if (optVal && optVal.length > 20) {
                try {
                    const decoded = Buffer.from(optVal, 'base64').toString('utf8');
                    const srcMatch = decoded.match(/src=["']([^"']+)["']/i);
                    if (srcMatch && srcMatch[1]) {
                        mirrors.push({ name: optText || 'Mirror', url: srcMatch[1] });
                        if (!streamUrl) streamUrl = srcMatch[1];
                    }
                } catch (e) {}
            }
        });
        const downloads = [];
        $('a').each((_, el) => {
            const href = $(el).attr('href') || '';
            const text = cleanText($(el).text());
            if (href && (href.includes('fpgo.xyz') || href.includes('drive.google') || href.includes('mega.nz') || text.toLowerCase() === 'download')) {
                if (!downloads.some(d => d.url === href)) downloads.push({ server: text || 'Download', url: href });
            }
        });
        const prevUrl = $('.naveps .nvs a[href*="episode"]:contains("Prev")').attr('href') || undefined;
        const nextUrl = $('.naveps .nvs a[href*="episode"]:contains("Next")').attr('href') || undefined;
        const seriesUrl = $('.naveps .nvs a[href*="series"]').attr('href') || $('.headpost a').attr('href') || undefined;
        return {
            ...WM, status: true, title,
            slug: extractSlug(targetUrl), url: targetUrl,
            streamUrl: streamUrl || undefined,
            mirrors: mirrors.length ? mirrors : undefined,
            downloads: downloads.length ? downloads : undefined,
            navigation: { prev: prevUrl, next: nextUrl, seriesUrl }
        };
    }
    return { latest, search, detail, episode };
})();

/* =========================================================================
 * MODULE: bacaln
 * ========================================================================= */
const bacaln = (() => {
    const BASE_URL = 'https://bacaln.com';
    const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';
    const WM = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K' };
    function cleanText(text) {
        if (!text) return '';
        return text.replace(/\s+/g, ' ').trim();
    }
    function extractSlug(url) {
        if (!url) return '';
        const trimmed = url.replace(/\/+$/, '');
        const parts = trimmed.split('/');
        return parts.pop() || '';
    }
    async function requestHtml(url) {
        const res = await axios.get(url, {
            headers: {
                'User-Agent': USER_AGENT,
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
                'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
                'Referer': BASE_URL + '/'
            },
            timeout: 30000
        });
        return res.data;
    }
    async function latest(page = 1) {
        const targetUrl = page > 1 ? `${BASE_URL}/page/${page}/` : `${BASE_URL}/`;
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const results = [];
        $('article').each((_, el) => {
            const linkEl = $(el).find('h2 a, h3 a, .entry-title a').first();
            const title = cleanText(linkEl.text()) || cleanText($(el).find('h2, h3').first().text());
            const url = linkEl.attr('href') || '';
            const thumb = $(el).find('img').first().attr('src') || '';
            const chapter = cleanText($(el).find('.epxs, .chapter, a[href*="chapter"]').first().text());
            const time = cleanText($(el).find('.entry-date, time, .posted-on').first().text());
            if (title && url) results.push({
                title, slug: extractSlug(url), url, thumbnail: thumb,
                latestChapter: chapter || undefined,
                updated: time || undefined
            });
        });
        return { ...WM, status: true, page: Number(page) || 1, total: results.length, results };
    }
    async function search(query, page = 1) {
        if (!query) throw new Error('Query pencarian diperlukan');
        const pageParam = page > 1 ? `&paged=${page}` : '';
        const targetUrl = `${BASE_URL}/?s=${encodeURIComponent(query)}${pageParam}`;
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const results = [];
        $('article').each((_, el) => {
            const linkEl = $(el).find('h2 a, h3 a, .entry-title a').first();
            const title = cleanText(linkEl.text());
            const url = linkEl.attr('href') || '';
            const thumb = $(el).find('img').first().attr('src') || '';
            const snippet = cleanText($(el).find('.entry-summary, p').first().text());
            if (title && url) results.push({
                title, slug: extractSlug(url), url, thumbnail: thumb,
                snippet: snippet || undefined
            });
        });
        return { ...WM, status: true, query, page: Number(page) || 1, total: results.length, results };
    }
    async function detail(slugOrUrl) {
        if (!slugOrUrl) throw new Error('Slug atau URL series diperlukan');
        let targetUrl = slugOrUrl;
        if (!new RegExp('^https?:' + '/' + '/', 'i').test(targetUrl)) {
            const cleanSlug = slugOrUrl.replace(new RegExp('^series/'), '').replace(new RegExp('/+$'), '');
            targetUrl = `${BASE_URL}/series/${cleanSlug}/`;
        }
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const title = cleanText($('h1').first().text());
        if (!title) throw new Error('Series tidak ditemukan atau halaman tidak valid');
        const thumbnail = $('.series-thumb img, .entry-content img, .thumb img').first().attr('src') || '';
        const synopsis = cleanText($('.series-synops, .synopsis, .entry-content').first().text());
        const genres = [];
        $('.series-genres a, .genre a').each((_, el) => {
            const g = cleanText($(el).text());
            if (g && !genres.includes(g)) genres.push(g);
        });
        const chapters = [];
        $('.series-chapterlist li, .eplister li, .chapter-list li, a[href*="chapter"]').each((_, el) => {
            const a = $(el).is('a') ? $(el) : $(el).find('a').first();
            const cUrl = a.attr('href') || '';
            const cTitle = cleanText(a.text());
            const cSlug = extractSlug(cUrl);
            if (cUrl && cTitle && !chapters.some(item => item.url === cUrl)) chapters.push({ title: cTitle, slug: cSlug, url: cUrl });
        });
        return {
            ...WM, status: true, title,
            slug: extractSlug(targetUrl), url: targetUrl,
            thumbnail, genres, synopsis,
            totalChapters: chapters.length, chapters
        };
    }
    async function read(slugOrUrl) {
        if (!slugOrUrl) throw new Error('Slug atau URL chapter diperlukan');
        let targetUrl = slugOrUrl;
        if (!new RegExp('^https?:' + '/' + '/', 'i').test(targetUrl)) {
            const cleanSlug = slugOrUrl.replace(new RegExp('/+$'), '');
            targetUrl = `${BASE_URL}/${cleanSlug}/`;
        }
        const html = await requestHtml(targetUrl);
        const $ = cheerio.load(html);
        const title = cleanText($('h1, .entry-title').first().text());
        if (!title) throw new Error('Chapter tidak ditemukan atau halaman tidak valid');
        const prevEl = $('a:contains("Prev"), a:contains("Previous"), .nav-previous a').first();
        const nextEl = $('a:contains("Next"), .nav-next a').first();
        const prevUrl = prevEl.attr('href') || null;
        const nextUrl = nextEl.attr('href') || null;
        const paragraphs = [];
        $('.entry-content p, #content p, .epcontent p, article p').each((_, el) => {
            const pText = cleanText($(el).text());
            if (pText && !pText.toLowerCase().includes('baca novel lainnya') && !pText.toLowerCase().includes('copyright')) paragraphs.push(pText);
        });
        return {
            ...WM, status: true, title,
            slug: extractSlug(targetUrl), url: targetUrl,
            navigation: { prev: prevUrl, next: nextUrl },
            totalParagraphs: paragraphs.length,
            content: paragraphs.join('\n\n')
        };
    }
    return { latest, search, detail, read };
})();

/* =========================================================================
 * MODULE: drakorid
 * ========================================================================= */
const drakorid = (() => {
    const BASE = 'https://drakorid.co';
    const SALURAN = 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K';

    function req(url, opts = {}) {
        return new Promise((resolve, reject) => {
            const u = new URL(url);
            const lib = u.protocol === 'https:' ? https : http;
            const r = lib.request({
                hostname: u.hostname,
                path: u.pathname + u.search,
                method: opts.method || 'GET',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
                    Accept: opts.method === 'POST' ? 'application/json, */*' : 'text/html,*/*;q=0.8',
                    'Accept-Encoding': 'identity',
                    'Accept-Language': 'id-ID,id;q=0.9',
                    Referer: BASE,
                    ...(opts.method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
                    ...(opts.headers || {}),
                },
            }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    const loc = res.headers.location;
                    return req(loc.startsWith('http') ? loc : BASE + loc, opts).then(resolve).catch(reject);
                }
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
            });
            r.on('error', reject);
            if (opts.body) r.write(opts.body);
            r.end();
        });
    }
    function parseList(html) {
        const clean = html.replace(/<aside[^>]*app-right-rail[\s\S]*?<\/aside>/gi, "");
        const map = new Map();
        const rx = /<a\b[^>]*href="https:\/\/drakorid\.co\/nonton\/([^"\/]+)\/?"[^>]*>([\s\S]*?)<\/a>/gi;
        let m;
        while ((m = rx.exec(clean)) !== null) {
            const slug = m[1];
            const tag = m[0];
            const inner = m[2];
            const t1 = (tag.match(/^<a[^>]*\btitle="([^"]+)"/i) || [])[1];
            const t2 = (inner.match(/<img[^>]*\balt="([^"]+)"/i) || [])[1];
            const t3 = inner.replace(/<[^>]+>/g, "").trim() || null;
            const poster = (inner.match(/<img[^>]*\bsrc="([^"]+)"/i) || [])[1] || null;
            const title = (t1 || t2 || t3 || "").trim();
            const prev = map.get(slug);
            if (!prev) map.set(slug, { title, slug, url: `${BASE}/nonton/${slug}/`, poster });
            else {
                if (!prev.title && title) prev.title = title;
                if (!prev.poster && poster) prev.poster = poster;
            }
        }
        return [...map.values()].filter((i) => i.title);
    }
    function parseDetailPage(html) {
        const get = (rx) => { const m = html.match(rx); return m ? m[1].trim() : null; };
        const title = get(/property="og:title"\s+content="([^"]+)"/i);
        const poster = get(/property='og:image'\s+content="([^"]+)"/i) || get(/property="og:image"\s+content="([^"]+)"/i);
        const synopsis = get(/name="twitter:card"\s+content="([^"]+)"/i);
        const token = get(/var token\s*=\s*"([^"]+)"/);
        const link = get(/var link\s*=\s*"([^"]+)"/);
        const mId = (() => { const m = html.match(/var mId\s*=\s*(\d+)/); return m ? parseInt(m[1]) : null; })();
        const mTipe = (() => { const m = html.match(/var mTipe\s*=\s*(\d+)/); return m ? parseInt(m[1]) : null; })();
        const episodes = [];
        const epRx = /data-episode="(\d+)"\s+data-ep-label="([^"]+)"/gi;
        let em;
        const seen = new Set();
        while ((em = epRx.exec(html)) !== null) {
            const num = parseInt(em[1]);
            if (!seen.has(num)) { seen.add(num); episodes.push({ episode: num, label: em[2] }); }
        }
        episodes.sort((a, b) => a.episode - b.episode);
        const genres = [];
        const gRx = /href="https:\/\/drakorid\.co\/kategori\/[^"]+">([^<]+)<\/a>/gi;
        let gm;
        while ((gm = gRx.exec(html)) !== null) {
            const g = gm[1].trim();
            if (g && !genres.includes(g)) genres.push(g);
        }
        return { title, poster, synopsis, genres, token, link, mId, mTipe, episodes };
    }
    async function getEpisodeEmbed(token, mId, link, epNumber) {
        const body = `token=${encodeURIComponent(token)}&id=${mId}&episode=${epNumber}`;
        const res = await req(`${BASE}/myapi/episode_detail.php`, {
            method: "POST", body,
            headers: { Referer: `${BASE}/nonton/${link}/` },
        });
        let data;
        try { data = JSON.parse(res.body); } catch { return null; }
        if (data.status !== 1) return null;
        return {
            watch_lite: `${BASE}/watch-lite/${link}/${epNumber}`,
            watch_max: `${BASE}/watch-max/${link}/${epNumber}`,
            watch_fast: `${BASE}/watch-fast/${link}/${epNumber}`,
            download_lite: `${BASE}/download-lite/${link}/${epNumber}`,
            download_fast: `${BASE}/download-fast/${link}/${epNumber}`,
            sid: data.sid || null,
            streaming_id: data.streaming || null,
            thumbnail: data.img || null,
            is_cdn: !!data.is_any_cdn,
        };
    }
    function out(obj) {
        return { creator: "IzzXd", saluran: SALURAN, ...obj };
    }
    async function cmdWatch(slug) {
        if (!slug) throw new Error("Kasih slug. Contoh: node drakorid.js watch between-steps-2026");
        const detailUrl = `${BASE}/nonton/${slug}/`;
        const res = await req(detailUrl);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const detail = parseDetailPage(res.body);
        const episodesWithEmbed = [];
        for (const ep of detail.episodes) {
            const embed = detail.token && detail.mId
                ? await getEpisodeEmbed(detail.token, detail.mId, detail.link || slug, ep.episode)
                : null;
            episodesWithEmbed.push({ ...ep, embed });
        }
        return out({
            url: detailUrl, title: detail.title, poster: detail.poster,
            synopsis: detail.synopsis, genres: detail.genres,
            total_episodes: detail.episodes.length,
            episodes: episodesWithEmbed,
        });
    }
    async function cmdOngoing() {
        const res = await req(`${BASE}/drama-ongoing/`);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const items = parseList(res.body);
        return out({ total: items.length, items });
    }
    async function cmdList(page = 1) {
        const res = await req(`${BASE}/list/${page}`);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const items = parseList(res.body);
        const hasNext = res.body.includes(`/list/${parseInt(page) + 1}`);
        return out({
            page: parseInt(page),
            next_page: hasNext ? parseInt(page) + 1 : null,
            total: items.length, items,
        });
    }
    async function cmdTrending() {
        const res = await req(`${BASE}/trending.html`);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const items = parseList(res.body);
        return out({ total: items.length, items });
    }
    async function cmdSearch(query) {
        if (!query) throw new Error("Kasih keyword. Contoh: node drakorid.js search goblin");
        const res = await req(`${BASE}/cari.html?q=${encodeURIComponent(query)}`);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const items = parseList(res.body);
        return out({ query, total: items.length, items });
    }
    async function cmdGenre(genre, page = 1) {
        if (!genre) throw new Error("Kasih genre. Contoh: node drakorid.js genre crime");
        const res = await req(`${BASE}/kategori/${genre}/${page}`);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const items = parseList(res.body);
        return out({ genre, page: parseInt(page), total: items.length, items });
    }
    return {
        watch: cmdWatch, ongoing: cmdOngoing, list: cmdList,
        trending: cmdTrending, search: cmdSearch, genre: cmdGenre
    };
})();

/* =========================================================================
 * MODULE: anichin
 * ========================================================================= */
const anichin = (() => {
    const BASE = 'https://v1.anichin.space';
    const META = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K' };
    const UA = 'Mozilla/5.0 (Linux; Android 13; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    async function get(url) {
        let err;
        for (let i = 0; i < 3; i++) {
            try {
                const res = await fetch(url, {
                    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'id-ID,id;q=0.9' },
                    signal: AbortSignal.timeout(30000)
                });
                if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
                return await res.text();
            } catch (e) {
                err = e;
                await sleep(1000 * (i + 1));
            }
        }
        throw err;
    }
    function balanced(text, start) {
        const open = text[start];
        const close = open === '[' ? ']' : '}';
        let depth = 0;
        let q = '';
        let esc = false;
        for (let i = start; i < text.length; i++) {
            const c = text[i];
            if (q) {
                if (esc) esc = false;
                else if (c === '\\') esc = true;
                else if (c === q) q = '';
                continue;
            }
            if (c === '"' || c === "'" || c === '`') q = c;
            else if (c === open) depth++;
            else if (c === close && --depth === 0) return text.slice(start, i + 1);
        }
        return null;
    }
    function toJson(src) {
        let out = '';
        let q = '';
        let esc = false;
        for (let i = 0; i < src.length; i++) {
            const c = src[i];
            if (q) {
                out += c;
                if (esc) esc = false;
                else if (c === '\\') esc = true;
                else if (c === q) q = '';
                continue;
            }
            if (c === '"') { q = c; out += c; continue; }
            const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
            if (m && /[{,]\s*$/.test(out) && /^\s*:/.test(src.slice(i + m[0].length))) {
                out += '"' + m[0] + '"';
                i += m[0].length - 1;
                continue;
            }
            if (src.startsWith('void 0', i)) { out += 'null'; i += 5; continue; }
            if (src.startsWith('!0', i)) { out += 'true'; i += 1; continue; }
            if (src.startsWith('!1', i)) { out += 'false'; i += 1; continue; }
            out += c;
        }
        return out;
    }
    function payload(html) {
        const i = html.indexOf('data: [');
        if (i === -1) return [];
        const raw = balanced(html, i + 6);
        if (!raw) return [];
        try { return JSON.parse(toJson(raw)); } catch { return []; }
    }
    function pageData(html) {
        const out = {};
        for (const n of payload(html)) {
            if (n && n.type === 'data' && n.data && typeof n.data === 'object') Object.assign(out, n.data);
        }
        return out;
    }
    function strip(s) {
        return String(s || '')
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
            .replace(/\s+/g, ' ').trim();
    }
    function links(html) {
        const seen = new Set();
        const out = [];
        const re = /<a[^>]+href="(\/(?:series|watch)\/[^"#?]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        let m;
        while ((m = re.exec(html))) {
            if (seen.has(m[1])) continue;
            seen.add(m[1]);
            out.push({ title: strip(m[2]), url: BASE + m[1], slug: m[1].split('/').pop() });
        }
        return out;
    }
    function walk(node, key, out) {
        if (Array.isArray(node)) { for (const x of node) walk(x, key, out); }
        else if (node && typeof node === 'object') {
            for (const k of Object.keys(node)) walk(node[k], k, out);
        } else if (typeof node === 'string') {
            if (/^https?:\/\//i.test(node) && !/\.(?:jpe?g|png|webp|avif|gif|svg|ico)(?:\?|$)/i.test(node)) out.push({ key, url: node });
            else if (/<iframe/i.test(node)) for (const m of node.matchAll(/src=["']([^"']+)["']/gi)) out.push({ key, url: m[1] });
        }
    }
    function media(data, html) {
        const out = [];
        walk(data, '', out);
        for (const m of html.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)) out.push({ key: 'iframe', url: m[1] });
        for (const m of html.matchAll(/https?:\/\/[^"'\\\s<>]+?\.(?:mp4|m3u8|mkv)[^"'\\\s<>]*/gi)) out.push({ key: 'video', url: m[0] });
        const seen = new Set();
        return out.filter(x => !seen.has(x.url) && seen.add(x.url));
    }
    async function page(path, params) {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(params || {})) if (v) q.set(k, v);
        const url = BASE + path + (q.toString() ? '?' + q : '');
        const html = await get(url);
        return { url, html, data: pageData(html) };
    }
    async function home() {
        const { url, data } = await page('/');
        return {
            source: url,
            trending: data.trendingSlider || [],
            popular: data.popularSeries || [],
            latest_episodes: data.latestEpisodes || []
        };
    }
    async function section(path, params) {
        const { url, html, data } = await page(path, params);
        const { filterOptions, ...rest } = data;
        return { source: url, data: rest, links: links(html) };
    }
    async function watch(slug) {
        const { url, html, data } = await page('/watch/' + slug);
        const { filterOptions, ...rest } = data;
        return { source: url, data: rest, media: media(rest, html) };
    }
    function objects(node, out) {
        if (Array.isArray(node)) { for (const x of node) objects(x, out); }
        else if (node && typeof node === 'object') {
            out.push(node);
            for (const k of Object.keys(node)) objects(node[k], out);
        }
    }
    function epNum(s) {
        const m = /(?:episode|ep)[-_ ]?(\d+)/i.exec(s);
        return m ? Number(m[1]) : null;
    }
    function episodes(data, html, slug) {
        const found = new Map();
        const add = (s, title) => { if (s && !found.has(s)) found.set(s, { slug: s, title: title || '' }); };
        const objs = [];
        objects(data, objs);
        const own = objs.filter(o => typeof o.slug === 'string' && o.series_slug === slug);
        for (const o of own) add(o.slug, o.title);
        if (!found.size) {
            for (const l of links(html)) if (l.url.includes('/watch/')) add(l.slug, l.title);
            for (const o of objs) if (typeof o.slug === 'string' && /(?:episode|ep)[-_]?\d+/i.test(o.slug)) add(o.slug, o.title);
        }
        return [...found.values()].map(e => ({ ...e, episode: epNum(e.slug) })).sort((x, y) => (x.episode ?? 0) - (y.episode ?? 0));
    }
    const skip = /cloudflare|google|facebook|twitter|w3\.org|schema\.org|wp\.com|anichin\.blog|whatsapp|telegram|t\.me|instagram/i;
    function embeds(list) {
        return list.filter(x => !x.url.startsWith(BASE) && !skip.test(x.url)).map(x => {
            let host = '';
            try { host = new URL(x.url).hostname; } catch {}
            return { server: x.key && x.key !== 'iframe' && x.key !== 'video' ? x.key : host, url: x.url };
        });
    }
    async function pool(list, size, fn) {
        const out = new Array(list.length);
        let idx = 0;
        await Promise.all(Array.from({ length: size }, async () => {
            while (idx < list.length) {
                const i = idx++;
                try { out[i] = await fn(list[i], i); }
                catch (e) { out[i] = { ...list[i], error: e.message }; }
                await sleep(300);
            }
        }));
        return out;
    }
    async function dl(slug) {
        const { url, html, data } = await page('/series/' + slug);
        const eps = episodes(data, html, slug);
        if (!eps.length) throw new Error('Episode tidak ketemu untuk: ' + slug);
        let done = 0;
        const result = await pool(eps, 3, async e => {
            const w = await watch(e.slug);
            done++;
            return { episode: e.episode, title: e.title, slug: e.slug, url: w.source, embeds: embeds(w.media) };
        });
        return { series: slug, source: url, total_episode: result.length, episodes: result };
    }
    async function searchAnichin(kata, page) {
        return await section('/series', { search: kata, q: kata, s: kata, page: page || '' });
    }
    async function listAnichin(page, order) {
        return await section('/series', { page, order: order || 'update' });
    }
    return {
        home, dl,
        list: listAnichin,
        search: searchAnichin,
        ongoing: (page) => section('/ongoing', { page }),
        completed: (page) => section('/completed', { page }),
        schedule: () => section('/schedule'),
        watch,
        section
    };
})();

/* =========================================================================
 * MODULE: youtube
 * ========================================================================= */
const youtube = (() => {
    const YT = 'https://www.youtube.com';
    const CNV = 'https://cnv.cx/v2';
    const FRAME = 'https://frame.y2meta-uk.com';
    const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
    const FALLBACK = { key: 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8', version: '2.20261002.10.00' };
    const META = { Creator: 'IzzXd', Saluran: 'https://whatsapp.com/channel/0029VbCv97v9Bb5tC5cZFl0K' };

    const yt = axios.create({
        timeout: 30000,
        headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Origin: YT, Referer: YT + '/' }
    });
    const cnv = axios.create({
        timeout: 30000,
        headers: { 'User-Agent': UA, Referer: FRAME + '/', Origin: FRAME }
    });
    async function getConfig() {
        try {
            const res = await axios.get(YT + '/?hl=en', {
                timeout: 10000,
                headers: { 'User-Agent': UA, Cookie: 'CONSENT=YES+1; SOCS=CAI' }
            });
            const html = String(res.data);
            const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
            const version = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
            return { key: key ? key[1] : FALLBACK.key, version: version ? version[1] : FALLBACK.version };
        } catch { return FALLBACK; }
    }
    const text = (o) => (o ? o.simpleText || (o.runs ? o.runs.map((r) => r.text).join('') : null) : null) || null;
    function collect(node, out) {
        if (Array.isArray(node)) { for (const n of node) collect(n, out); return; }
        if (!node || typeof node !== 'object') return;
        if (node.videoRenderer) out.push(node.videoRenderer);
        for (const k in node) if (k !== 'videoRenderer') collect(node[k], out);
    }
    function mapVideo(v) {
        const owner = v.ownerText && v.ownerText.runs ? v.ownerText.runs[0] : null;
        const path = owner && owner.navigationEndpoint && owner.navigationEndpoint.browseEndpoint
            ? owner.navigationEndpoint.browseEndpoint.canonicalBaseUrl : null;
        const snippet = v.detailedMetadataSnippets && v.detailedMetadataSnippets[0]
            ? text(v.detailedMetadataSnippets[0].snippetText) : null;
        return {
            videoId: v.videoId,
            title: text(v.title),
            url: `https://www.youtube.com/watch?v=${v.videoId}`,
            duration: text(v.lengthText),
            views: text(v.viewCountText),
            published: text(v.publishedTimeText),
            description: snippet || text(v.descriptionSnippet),
            channel: {
                name: text(v.ownerText),
                url: path ? YT + path : null,
                verified: (v.ownerBadges || []).some((b) => /VERIFIED/i.test((b.metadataBadgeRenderer || {}).style || ''))
            },
            thumbnail: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`
        };
    }
    async function search(query) {
        const cfg = await getConfig();
        const res = await yt.post(`${YT}/youtubei/v1/search?key=${cfg.key}&prettyPrint=false`, {
            context: { client: { clientName: 'WEB', clientVersion: cfg.version, hl: 'id', gl: 'ID' } },
            query, params: 'EgIQAQ=='
        }, {
            headers: { 'X-Youtube-Client-Name': '1', 'X-Youtube-Client-Version': cfg.version }
        });
        const found = [];
        collect(res.data, found);
        const seen = new Set();
        const results = [];
        for (const v of found) {
            if (!v.videoId || seen.has(v.videoId)) continue;
            seen.add(v.videoId);
            results.push(mapVideo(v));
        }
        if (!results.length) throw new Error('Hasil tidak ditemukan');
        return { query, total: results.length, results };
    }
    function extractVideoId(input) {
        const s = String(input).trim();
        if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
        const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
        return m ? m[1] : null;
    }
    async function getKey(videoId) {
        const res = await cnv.get(`${CNV}/sanity/key?id=${videoId}`);
        return res.data.key;
    }
    async function convert(key, videoId, format, videoQuality, audioBitrate) {
        const res = await cnv.post(`${CNV}/converter`,
            new URLSearchParams({
                link: `https://youtu.be/${videoId}`,
                format,
                audioBitrate: String(audioBitrate),
                videoQuality: String(videoQuality),
                filenameStyle: 'pretty',
                vCodec: 'h264'
            }).toString(),
            { headers: { 'Content-Type': 'application/x-www-form-urlencoded', accept: '*/*', key } }
        );
        return { url: (res.data && res.data.url) || null, filename: (res.data && res.data.filename) || null };
    }
    async function getTitle(videoId) {
        try {
            const res = await axios.get(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
            return res.data.title;
        } catch { return 'Unknown'; }
    }
    async function download(input) {
        const videoId = extractVideoId(input);
        if (!videoId) throw new Error('Video ID tidak valid');
        const [title, key] = await Promise.all([getTitle(videoId), getKey(videoId)]);
        const mp4Qualities = [1080, 720, 360, 240, 144];
        const mp3Qualities = [320, 256, 128];
        const [mp4, mp3] = await Promise.all([
            Promise.all(mp4Qualities.map(async (q) => {
                const { url, filename } = await convert(key, videoId, 'mp4', q, 128).catch(() => ({ url: null, filename: null }));
                return { quality: `${q}p`, format: 'mp4', url, filename };
            })),
            Promise.all(mp3Qualities.map(async (q) => {
                const { url, filename } = await convert(key, videoId, 'mp3', 720, q).catch(() => ({ url: null, filename: null }));
                return { quality: `${q}kbps`, format: 'mp3', url, filename };
            }))
        ]);
        return { videoId, title, url: `https://www.youtube.com/watch?v=${videoId}`, mp4, mp3 };
    }
    return { search, download, dl: download, extractVideoId };
})();

/* =========================================================================
 * PUBLIC EXPORT
 * ========================================================================= */
module.exports = {
    // metadata
    Creator: 'IzzXd',
    Saluran: 'https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325',

    // modules
    wtrlab,
    komikstation,
    applemusic,
    komiku,
    komikcast,
    donghive,
    moviezone,
    bilibili,
    tiktok,
    vidbox,
    donghuafilm,
    reelshort,
    oppadrama,
    bacaln,
    drakorid,
    anichin,
    youtube,

    // convenience aliases
    wtr: wtrlab,
    kstation: komikstation,
    am: applemusic,
    music: applemusic,
    bili: bilibili,
    tt: tiktok,
    donghua: donghuafilm,
    short: reelshort,
    drama: oppadrama,
    ln: bacaln,
    drakor: drakorid,
    ani: anichin,
    yt: youtube,

    // utilities
    _ck,
    _ld,
    _hd
};

/* =========================================================================
 * CLI ROUTER
 * ========================================================================= */
async function main() {
    const args = process.argv.slice(2);
    if (!args.length) {
        console.log('Usage:');
        console.log('  node bundle.js <module> <command> [...args]');
        console.log('');
        console.log('Modules & commands:');
        console.log('  wtrlab       latest [page] [orderBy] | ranking [type] [page] | search <q> [limit]');
        console.log('               detail <target> | read <target> [ch] | dl <target> [limit]');
        console.log('  komikstation latest [page] [order] | popular [page] | search <q> [page]');
        console.log('               detail <slug> | read <target> [ch] | dl <slug> [limit]');
        console.log('  applemusic   search <q> [type] | song <id|url> | album <id|url> | artist <id|url>');
        console.log('               playlist <url> | dl <id|url>');
        console.log('  komiku       search <q> [page] | list [type] [page] | detail <slug> | chapter <slug> | dl <slug>');
        console.log('  komikcast    search <q> [page] | latest [page] [limit] | detail <slug> | read <slug> <ch> | dl <slug>');
        console.log('  donghive     search <q> | latest | detail <slug> | ep <slug> | dl <slug>');
        console.log('  moviezone    search <q> [page] | popular [page] [type] | trending | latest [type]');
        console.log('               upcoming | toprated [type] | detail <slug> | dl <slug>');
        console.log('  bilibili     search <q> | detail <id|url> | dl <id|url>');
        console.log('  tiktok       <keyword> | search <keyword> | dl <url>');
        console.log('  vidbox       search <q> [type] | detail <slug> | episode <slug> <s> <e> | dl <slug>');
        console.log('  donghuafilm  latest [page] | search <q> [page] | detail <slug> | episode <slug> <n> | dl <slug>');
        console.log('  reelshort    search <q> [page] | detail <id|url> | dl <id|url>');
        console.log('  oppadrama    latest [page] | search <q> [page] | detail <slug> | episode <slug>');
        console.log('  bacaln       latest [page] | search <q> [page] | detail <slug> | read <slug>');
        console.log('  drakorid     ongoing | list [page] | trending | search <q> | watch <slug> | genre <g> [page]');
        console.log('  anichin      home | list [page] [order] | ongoing [page] | completed [page]');
        console.log('               schedule | search <q> [page] | dl <slug>');
        console.log('  youtube      search <q> | dl <url>');
        process.exit(0);
    }

    const modName = String(args[0] || '').toLowerCase();
    const sub = args[1];
    const rest = args.slice(2);

    const mod = module.exports[modName] || (modName === 'wtr' ? wtrlab : null);
    if (!mod) {
        console.error(`Unknown module: ${modName}`);
        process.exit(1);
    }

    try {
        let result;
        const fn = sub && typeof mod[sub] === 'function' ? mod[sub] : null;
        if (!fn) {
            console.error(`Unknown command for ${modName}: ${sub}`);
            process.exit(1);
        }
        result = await fn(...rest);
        console.log(JSON.stringify(result, null, 2));
    } catch (err) {
        console.log(JSON.stringify({
            Creator: module.exports.Creator,
            Saluran: module.exports.Saluran,
            status: false,
            error: err.message || String(err)
        }, null, 2));
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}