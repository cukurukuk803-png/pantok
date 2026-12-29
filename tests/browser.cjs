if (process.platform === 'android') Object.defineProperty(process, 'platform', { value: 'linux' });
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.PANTOK_TEST_URL || 'http://127.0.0.1:3210';
const categories = ['gaming', 'cooking', 'travel', 'tech', 'art', 'animals'].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1), icon: '', query: id }));
const titles = ['Jalan kecil, cerita besar', 'Warna baru untuk ruangmu', 'Satu ide, banyak kemungkinan', 'Langit sore di kota', 'Sudut tenang akhir pekan', 'Membuat sesuatu dari awal', 'Cerita di balik lensa', 'Perjalanan berikutnya'];
const videos = titles.map((title, i) => ({ video_id: String(1000 + i), title, author: ['langkah.kecil', 'ruangwarna', 'ceritapagi', 'lensa.kota'][i % 4], cover: `https://fixture.test/${i}.svg`, play_count: (i + 1) * 1230, like_count: 120, comment_count: 4, duration: 20 + i * 3, category: 'travel' }));
const dramas = titles.slice(0, 5).map((title, i) => ({ type: 'drama', drama_id: String(i + 1), title, cover_url: `https://fixture.test/${i}.svg`, description: 'Cerita untuk pengujian tampilan Pantok.', total_episodes: 12, genre: 'Drama' }));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  const browser = await chromium.connectOverCDP(process.env.PANTOK_CDP_URL || 'http://127.0.0.1:9333');
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'id-ID', serviceWorkers: 'block', acceptDownloads: true });
  let session = false, saved = [], failSave = false;
  const errors = [], checks = [];
  await context.addInitScript(() => localStorage.setItem('pantok_lang', 'id'));
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'fixture.test') {
      const i = Number(url.pathname.match(/\d+/)?.[0] || 0);
      const colors = [['#668b77','#183e34','#c2d1ad'], ['#ba8b70','#593c36','#e2c397'], ['#8a9aa7','#2e4057','#d9d4c7'], ['#b78893','#522f48','#dab5b4']][i % 4];
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="${colors[0]}"/><circle cx="420" cy="200" r="90" fill="${colors[2]}"/><path d="M0 480L160 320L350 600L600 380V800H0Z" fill="${colors[1]}"/><path d="M0 680Q250 420 600 720V800H0Z" fill="${colors[0]}"/><text x="36" y="748" font-family="sans-serif" font-size="14" fill="white">PANTOK · TEST FIXTURE ${i + 1}</text></svg>` });
    }
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const path = url.pathname;
    if (path === '/api/handshake') return json({ token: 'fixture', expires_at: Date.now() + 3600000 });
    if (path === '/api/categories') return json({ categories });
    if (path === '/api/user/session' && route.request().method() === 'POST') { session = true; return json({ session_id: 'fixture', categories: ['gaming','cooking','travel'] }); }
    if (path === '/api/user/session') return session ? json({ session_id: 'fixture', categories: ['gaming','cooking','travel'], saved_ids: saved.map((v) => v.video_id), saved_items: saved }) : json({ error: 'no_session' }, 404);
    if (path === '/api/user/session/saved') {
      if (failSave) return json({ error: 'internal_error' }, 500);
      const body = route.request().postDataJSON();
      saved = saved.filter((video) => video.video_id !== body.video_id);
      if (body.saved) saved.push(body.video);
      return json({ saved_ids: saved.map((video) => video.video_id) });
    }
    if (path === '/api/fyp') return json({ items: videos, has_more: false, cache_warming: false, page: 1 });
    if (path === '/api/trending') return json({ items: videos });
    if (path === '/api/search') {
      const q = url.searchParams.get('q');
      await wait(q === 'slow' ? 650 : 30);
      return json({ query: q, videos: [{ ...videos[0], title: q }], users: [], total: 1 });
    }
    if (path === '/api/archive') {
      const q = url.searchParams.get('q');
      if (q === 'slow') await wait(650);
      return json({ items: q ? [{ ...videos[0], title: q }] : videos, has_more: false, page: 1, stats: { total: 8, comments: 40, categories: categories.map((c) => ({ ...c, count: 2 })) } });
    }
    if (path === '/api/drama/categories') return json({ categories: [{ name: 'Drama', count: 5 }] });
    if (path === '/api/drama') return json({ dramas: url.searchParams.has('q') ? [dramas[0]] : dramas, has_more: false });
    if (/\/episodes$/.test(path)) return json({ episodes: [] });
    if (path === '/api/profile') return json({ error: 'unavailable' }, 503);
    if (path === '/api/comments') return json({ comments: [] });
    return json({ ok: true });
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const nav = async (name) => page.locator('.side-nav:visible, .nav:visible').getByRole('button', { name, exact: true }).click();
  const check = (name) => { checks.push(name); console.log('PASS', name); };
  try {
    await page.goto(base);
    await page.locator('.cat-card').first().waitFor();
    assert.equal(await page.locator('.onboard-footer button').isDisabled(), true);
    for (let i = 0; i < 3; i++) await page.locator('.cat-card').nth(i).click();
    assert.equal(await page.locator('.onboard-footer button').isEnabled(), true);
    await page.screenshot({ path: 'artifacts/onboarding-desktop.png' });
    await page.locator('.onboard-footer button').click();
    await page.locator('.feed-item').first().waitFor();
    check('onboarding requires three interests and enters the app');
    await page.screenshot({ path: 'artifacts/feed-desktop.png' });
    const saveButton = page.locator('.feed-item').first().getByRole('button', { name: 'Simpan', exact: true });
    await saveButton.click();
    await page.waitForFunction(() => document.querySelector('.feed-item [aria-label="Simpan"]')?.getAttribute('aria-pressed') === 'true');
    assert.equal(saved.length, 1);
    failSave = true;
    await saveButton.click();
    await page.locator('.toast').filter({ hasText: 'Gagal menyimpan' }).waitFor();
    assert.equal(await saveButton.getAttribute('aria-pressed'), 'true');
    failSave = false;
    check('save persists metadata; failed unsave keeps the saved state');
    await nav('Koleksi kamu');
    await page.locator('.media-tile').first().waitFor();
    await page.locator('.library-tabs').getByRole('button', { name: 'Riwayat', exact: true }).click();
    assert.equal(await page.locator('.media-tile').count(), 1);
    await page.getByRole('textbox', { name: 'Cari judul atau kreator di koleksi' }).fill('not-found');
    await page.getByText('Tidak ada yang cocok', { exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Cari judul atau kreator di koleksi' }).fill('');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Ekspor koleksi' }).click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^pantok-library-/);
    check('collection history, search empty state, and JSON export work');
    await page.getByRole('button', { name: 'Pengaturan', exact: true }).last().click();
    await page.locator('.sheet.on').waitFor();
    await wait(100);
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('[role="dialog"]'))), true);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('[role="dialog"]'))), true);
    await page.getByRole('button', { name: 'Kurangi animasi', exact: true }).click();
    assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.sheet.on'));
    assert.equal(await page.locator('.app-shell').evaluate((el) => el.inert), false);
    check('dialog focus trap, Escape, and reduced-motion preference work');
    await nav('Temukan');
    await page.locator('.media-tile').first().waitFor();
    await page.screenshot({ path: 'artifacts/discover-desktop.png' });
    const search = page.locator('.discover-page input');
    await search.fill('slow'); await search.press('Enter');
    await search.fill('latest'); await search.press('Enter');
    await page.locator('.media-title').filter({ hasText: 'latest' }).waitFor();
    await wait(750);
    assert.equal(await page.locator('.media-title').first().textContent(), 'latest');
    await page.getByRole('button', { name: 'Tutup', exact: true }).click();
    await page.getByText('Pencarian terakhir', { exact: true }).waitFor();
    check('new search wins over slow responses and recent searches persist');
    await nav('Arsip');
    const archiveSearch = page.locator('.archive-tools input');
    await archiveSearch.fill('slow'); await wait(350); await archiveSearch.fill('latest');
    await page.locator('.media-title').filter({ hasText: 'latest' }).waitFor(); await wait(750);
    assert.equal(await page.locator('.media-title').first().textContent(), 'latest');
    check('archive cancels stale filter requests');
    await nav('Drama');
    await page.locator('.drama-tab-view input').fill('one');
    await page.locator('.drama-card-title').first().waitFor();
    assert.equal(await page.locator('.drama-card-title').count(), 1);
    check('single drama search result remains visible');
    await nav('Koleksi kamu');
    await page.locator('.library-tabs').getByRole('button', { name: 'Cari kreator' }).click();
    await page.getByPlaceholder('@username').fill('missing');
    await page.locator('.creator-panel').getByRole('button', { name: 'Cari', exact: true }).click();
    await page.locator('.creator-panel').getByRole('button', { name: 'Coba lagi' }).waitFor();
    check('creator lookup failures expose a retry');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await nav('Temukan');
      await page.locator('.media-tile').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.locator('.sidebar').isVisible(), width >= 900);
      await page.screenshot({ path: `artifacts/discover-${width}.png` });
      await nav(width >= 900 ? 'Koleksi kamu' : 'Koleksi');
      assert.equal(await page.evaluate(() => document.querySelector('.library-page').scrollWidth <= document.querySelector('.library-page').clientWidth + 1), true);
    }
    check('320, 390, 768, 1440 px layouts reflow without horizontal overflow');
    assert.deepEqual(errors, []);
    check('no uncaught browser exceptions');
    fs.writeFileSync('artifacts/browser-results.json', JSON.stringify({ browser: browser.version(), checks, errors, fixtures: true }, null, 2));
  } catch (error) {
    await page.screenshot({ path: 'artifacts/failure.png' }).catch(() => {});
    console.error(await page.locator('body').innerText().catch(() => ''));
    throw error;
  } finally { await context.close(); await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
