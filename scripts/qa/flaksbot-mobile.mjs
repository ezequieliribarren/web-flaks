import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const base = process.env.BASE || 'http://127.0.0.1:3196';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext(devices['iPhone 13']);
  await context.route('https://**/*', (route) => route.abort());
  const page = await context.newPage();
  const api = '**/flaksbot/api/public/';
  await page.route(api + 'event', (route) => route.fulfill({ status: 204 }));
  const landing = base + '/landing-page?utm_medium=cpc';
  const captured = () => page.evaluate(() => (window.dataLayer || []).filter((entry) => entry.event === 'flaksbot_lead_captured'));

  for (const outcome of [
    { status: 201, body: { ok: true, saved: true, created: true }, count: 1, promo: false },
    { status: 500, body: { ok: false }, count: 0, promo: false },
    { status: 200, body: { ok: true, saved: true, created: false }, count: 0, promo: true },
  ]) {
    await page.unroute(api + 'lead');
    let finishSave;
    let received;
    const pendingSave = new Promise((resolve) => { finishSave = resolve; });
    const requestReceived = new Promise((resolve) => { received = resolve; });
    await page.route(api + 'lead', async (route) => {
      received(route.request().postDataJSON());
      await pendingSave;
      await route.fulfill({ status: outcome.status, json: outcome.body });
    });
    await page.goto(landing);
    await page.locator('a[data-flaksbot-wa]').evaluate((link) => link.addEventListener('click', (event) => event.preventDefault()));
    const trigger = outcome.promo ? page.locator('[data-promo-cta]') : page.locator('.s-hero [data-flaksbot-budget]');
    if (outcome.promo) await page.locator('#para-quien').scrollIntoViewIfNeeded();
    await trigger.tap();
    const widget = page.locator('[data-flaksbot]');
    await widget.locator('#fb-name').fill('Prueba móvil');
    await widget.locator('#fb-biz').fill('Estudio');
    await widget.locator('#fb-tel').fill('1155550123');
    await widget.locator('button[type=submit]').tap();
    const payload = await requestReceived;
    assert.equal(payload.source, outcome.promo ? 'promo' : 'float');
    assert.equal(payload.utm.utm_medium, 'cpc');
    assert.equal((await captured()).length, 0);
    finishSave();
    if (outcome.body.saved) await widget.getByText('¡Listo, Prueba!', { exact: false }).waitFor();
    else await widget.getByText('No pudimos guardar tu consulta.', { exact: false }).waitFor();
    assert.equal((await captured()).length, outcome.count);
    assert.match(await page.locator('a[data-flaksbot-wa]').getAttribute('href'), /^https:\/\/wa\.me\//);
    if (outcome.promo) assert.match(decodeURIComponent(await page.locator('a[data-flaksbot-wa]').getAttribute('href')), /5% de descuento/);
  }
  console.log('Móvil: presupuesto y promo, guardado, fallo y duplicado OK.');
} finally {
  await browser.close();
}
