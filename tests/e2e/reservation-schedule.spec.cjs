const { test, expect, request } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const fs = require('node:fs');

const API = process.env.E2E_SHARED_SERVER === '1' ? 'http://localhost:3100/api' : 'http://localhost:4100/api';
const origin = 'http://localhost:3100';
const dayNames = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const configurable = ['slotMinutes', 'capacity', 'minPeople', 'maxPeople', 'minNoticeMinutes', 'maxAdvanceDays', 'weeklySchedule', 'dateOverrides'];
const shiftDate = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const draftFrom = config => Object.fromEntries(configurable.map(key => [key, config[key]]));

async function getJson(client, path) {
  const response = await client.get(API + path);
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

async function write(client, method, path, data) {
  const { csrfToken } = await getJson(client, '/csrf');
  return client.fetch(API + path, { method, data, headers: { Origin: origin, 'X-CSRF-Token': csrfToken } });
}

async function assertNoSeriousA11y(page, selector) {
  const results = await new AxeBuilder({ page }).include(selector).analyze();
  expect(results.violations.filter(item => ['serious', 'critical'].includes(item.impact))
    .map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) }))).toEqual([]);
}

async function capture(page, name, project) {
  fs.mkdirSync('docs/evidence/screenshots', { recursive: true });
  await page.screenshot({ path: `docs/evidence/screenshots/${name}-${project}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy();
}

test.beforeEach(async ({ context }) => {
  // Real HTTP and PostgreSQL, with the browser's production API origin redirected
  // to the isolated E2E server. No operational database or account is used.
  await context.route('http://localhost:4000/api/**', async route => {
    try {
      const response = await route.fetch({
        url: route.request().url().replace('localhost:4000', 'localhost:4100'),
        maxRetries: ['GET', 'HEAD'].includes(route.request().method()) ? 2 : 0,
      });
      await route.fulfill({ response });
    } catch (error) {
      if (/ABORTED|NS_BINDING_ABORTED/.test(route.request().failure()?.errorText || '')) return;
      throw error;
    }
  });
});

test('reservas: horarios ERP persistidos, calendario seguro, cupo y reservas protegidas', async ({ page, context }, info) => {
  test.setTimeout(210000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  let adminApi, original, reservationId;
  let cancelled = false;

  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill('qa-admin@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('Qa-isolated-only-9827!');
  await page.getByRole('button', { name: /Iniciar sesión/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
  // Retain this isolated administrator session while the browser registers a
  // separate customer. It is also used to restore settings after the journey.
  adminApi = await request.newContext({ storageState: await context.storageState() });
  original = (await getJson(adminApi, '/admin/settings')).booking;

  try {
    const initial = await getJson(adminApi, '/reservations/config');
    const targetDate = shiftDate(initial.minDate, 2);
    const closedDate = shiftDate(targetDate, 1);
    await page.goto('/admin/configuracion');
    await page.getByRole('button', { name: 'Editar horarios y reglas', exact: true }).click();
    const form = page.getByRole('form', { name: 'Configuración de reservas' });
    await form.getByLabel(/^Duración de cada reserva \(minutos\)/).fill('60');
    await form.getByLabel(/^Personas por horario/).fill('4');
    await form.getByLabel(/^Mínimo de personas por reserva/).fill('1');
    await form.getByLabel(/^Máximo de personas por reserva/).fill('4');
    await form.getByLabel(/^Anticipación mínima \(minutos\)/).fill('30');
    await form.getByLabel(/^Anticipación máxima \(días\)/).fill('30');
    for (const name of dayNames) {
      await form.getByLabel('Abierto el ' + name, { exact: true }).check();
      await form.getByLabel(`Desde · ${name} · período 1`, { exact: true }).fill('09:00');
      await form.getByLabel(`Hasta · ${name} · período 1`, { exact: true }).fill('11:00');
    }
    await form.getByRole('button', { name: '+ Añadir excepción', exact: true }).click();
    await form.getByLabel('Fecha de excepción 1', { exact: true }).fill(targetDate);
    await form.getByLabel('Abierto el día de excepción 1', { exact: true }).check();
    await form.getByLabel('Desde · excepción 1 · período 1', { exact: true }).fill('10:00');
    await form.getByLabel('Hasta · excepción 1 · período 1', { exact: true }).fill('11:00');
    await form.getByRole('button', { name: '+ Añadir excepción', exact: true }).click();
    await form.getByLabel('Fecha de excepción 2', { exact: true }).fill(closedDate);
    await form.getByLabel('Abierto el día de excepción 2', { exact: true }).uncheck();
    await form.getByRole('button', { name: 'Guardar disponibilidad', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'La disponibilidad de reservas se actualizó correctamente.' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Disponibilidad de reservas', exact: true })).toBeVisible();
    await assertNoSeriousA11y(page, '.adminShell');
    await capture(page, 'erp-horarios-reservas', info.project.name);

    const saved = await getJson(adminApi, '/reservations/config');
    expect(saved.capacity).toBe(4);
    expect(saved.maxPeople).toBe(4);
    expect(saved.revision).toBeGreaterThan(original.revision);
    expect(saved.weeklySchedule).toEqual(dayNames.map((_, i) => ({ weekday: i + 1, periods: [{ start: '09:00', end: '11:00' }] })));
    expect(saved.dateOverrides).toEqual([{ date: targetDate, periods: [{ start: '10:00', end: '11:00' }] }, { date: closedDate, periods: [] }]);
    const calendar = await getJson(adminApi, '/reservations/calendar?people=4');
    expect(calendar.days.find(day => day.date === targetDate)).toMatchObject({ open: true, available: true, availableSlots: 1 });
    expect(calendar.days.find(day => day.date === closedDate)).toMatchObject({ open: false, available: false, availableSlots: 0 });
    const availability = await getJson(adminApi, `/reservations/availability?date=${targetDate}&people=4`);
    expect(availability.slots.map(slot => slot.time)).toEqual(['10:00']);
    const stale = await write(adminApi, 'PATCH', '/admin/settings/booking', { ...draftFrom(saved), revision: saved.revision - 1 });
    expect(stale.status(), await stale.text()).toBe(409);

    await context.clearCookies();
    await page.goto('/registro');
    await page.getByLabel('Nombre completo').fill('Reserva horarios QA ' + info.project.name);
    await page.getByLabel('Correo electrónico').fill(`booking-${info.project.name}-${Date.now()}@example.test`);
    await page.getByLabel('Contraseña', { exact: true }).fill('Booking-QA-only-729!');
    await page.getByLabel(/Confirmar contraseña|Confirmar tu contraseña|Repite/).fill('Booking-QA-only-729!');
    await page.getByRole('button', { name: /Crear cuenta|Registrarme|Registrarse/ }).click();
    await expect(page).toHaveURL(/\/perfil$/);
    const invalidRequests = [];
    page.on('request', req => {
      if (req.url().includes('/reservations/availability') && new URL(req.url()).searchParams.get('date') === '0077-12-10') invalidRequests.push(req.url());
    });
    await page.goto('/reservas?date=0077-12-10&people=4');
    await expect(page.locator('#booking-date')).toHaveJSProperty('tagName', 'BUTTON');
    await expect(page.locator('#booking-date')).not.toContainText('0077');
    await expect(page.locator('#booking-people')).toHaveValue('4');
    await expect(page.locator('input[type="date"]')).toHaveCount(0);
    if (await page.locator('#booking-date').getAttribute('aria-expanded') !== 'true') await page.locator('#booking-date').click();
    // Wait for the calendar to mount before deciding that a date is in another month.
    const calendarView=page.locator('#booking-calendar');
    await expect(calendarView.getByRole('button',{name:/^Elegir /}).first()).toBeVisible();
    const targetButton = page.getByRole('button', { name: new RegExp(`^Elegir ${targetDate}:`) });
    for (let next = 0; next < 2 && !await targetButton.count(); next++) {
      const label=calendarView.locator('[aria-live="polite"]');
      const previousMonth=await label.textContent();
      await page.getByRole('button', { name: 'Mes siguiente', exact: true }).click();
      await expect(label).not.toHaveText(previousMonth);
    }
    await expect(targetButton).toBeEnabled();
    const closedButton = page.getByRole('button', { name: new RegExp(`^Elegir ${closedDate}:`) });
    if (await closedButton.count()) await expect(closedButton).toBeDisabled();
    await assertNoSeriousA11y(page, '#booking-calendar');
    await capture(page, 'reservas-calendario-disponible', info.project.name);
    await targetButton.click();
    const time = page.getByRole('button', { name: /^10:00/ });
    await expect(time).toBeEnabled();
    await time.click();
    const confirm = page.getByRole('button', { name: 'Confirmar reserva', exact: true });
    await expect(confirm).toBeEnabled();
    await capture(page, 'reservas-fecha-confirmada', info.project.name);
    const creation = page.waitForResponse(response => response.request().method() === 'POST' && /\/api\/reservations$/.test(response.url()));
    await confirm.click();
    const result = await creation;
    expect(result.status(), await result.text()).toBe(201);
    reservationId = (await result.json()).id;
    await expect(page.getByRole('heading', { name: 'Tu mesa está reservada', exact: true })).toBeVisible();
    expect(invalidRequests).toEqual([]);

    const full = await getJson(adminApi, `/reservations/availability?date=${targetDate}&people=1`);
    expect(full.slots[0]).toMatchObject({ time: '10:00', available: false, remaining: 0 });
    const fullCalendar = await getJson(adminApi, '/reservations/calendar?people=1');
    expect(fullCalendar.days.find(day => day.date === targetDate)).toMatchObject({ open: true, available: false, availableSlots: 0 });
    const closeOccupied = await write(adminApi, 'PATCH', '/admin/settings/booking', {
      ...draftFrom(saved), revision: saved.revision,
      dateOverrides: [{ date: targetDate, periods: [] }, { date: closedDate, periods: [] }],
    });
    expect(closeOccupied.status(), await closeOccupied.text()).toBe(409);
    const shrinkOccupied = await write(adminApi, 'PATCH', '/admin/settings/booking', {
      ...draftFrom(saved), revision: saved.revision, capacity: 3, maxPeople: 3,
    });
    expect(shrinkOccupied.status(), await shrinkOccupied.text()).toBe(409);
    expect((await getJson(adminApi, '/reservations/config')).revision).toBe(saved.revision);

    const cancellation = await write(context.request, 'POST', `/reservations/${reservationId}/cancel`, {});
    expect(cancellation.status(), await cancellation.text()).toBe(200);
    cancelled = true;
    expect((await getJson(context.request, `/reservations/${reservationId}`)).status).toBe('cancelled');
    const reopened = await getJson(adminApi, `/reservations/availability?date=${targetDate}&people=4`);
    expect(reopened.slots[0]).toMatchObject({ available: true, remaining: 4 });
    expect(pageErrors).toEqual([]);
  } finally {
    try {
      if (reservationId && !cancelled) {
        const response = await write(context.request, 'POST', `/reservations/${reservationId}/cancel`, {});
        expect(response.status(), await response.text()).toBe(200);
      }
      if (original && adminApi) {
        const latest = await getJson(adminApi, '/reservations/config');
        const restored = await write(adminApi, 'PATCH', '/admin/settings/booking', { ...draftFrom(original), revision: latest.revision });
        expect(restored.status(), await restored.text()).toBe(200);
      }
    } finally { if (adminApi) await adminApi.dispose(); }
  }
});
