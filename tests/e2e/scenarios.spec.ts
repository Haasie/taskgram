import { expect, test, type Locator, type Page } from '@playwright/test';
import { bump, FIXTURE_IDS, reset, state, waitForSw } from './helpers.js';

/** Op de telefoon staat de vaste navigatie in de zwevende tabbalk. */
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Hoofdnavigatie' }).getByRole('button', { name, exact: true });

/** Opent een taak: op desktop klapt hij in de lijst open, op de telefoon als sheet. Geeft het gebied met de editor terug. */
async function openTask(page: Page, row: Locator, title: string, isMobile: boolean): Promise<Locator> {
  if (isMobile) {
    await row.getByText(title).click();
    return page.getByRole('dialog', { name: title });
  }
  await row.getByText(title).dblclick();
  return row;
}

test.beforeEach(async ({ page }) => {
  page.on('console', (msg) => console.log('BROWSER LOG:', msg.text()));
  page.on('pageerror', (err) => console.log('BROWSER ERR:', err));
  await reset();
});

test('E1: Seeded inbox tasks and overdue task @mobile', async ({ page, isMobile }) => {
  if (isMobile) {
    await page.goto('/');
    await tab(page, 'Inbox').click();
    await expect(page.getByText('Inbox taak 1')).toBeVisible();
    await expect(page.getByText('Inbox taak 2')).toBeVisible();
    await expect(page.getByText('Inbox taak 3')).toBeVisible();

    await tab(page, 'Vandaag').click();
    await expect(page.getByText('Achterstallige taak')).toBeVisible();
  } else {
    await page.goto('/#/inbox');
    await expect(page.getByText('Inbox taak 1')).toBeVisible();
    await expect(page.getByText('Inbox taak 2')).toBeVisible();
    await expect(page.getByText('Inbox taak 3')).toBeVisible();

    await page.goto('/#/today');
    await expect(page.getByText('Achterstallige taak')).toBeVisible();
    const taskRows = page.locator('main [data-task-id]');
    await expect(taskRows.first()).toContainText('Achterstallige taak');
  }
});

test('E2: Quick entry creates task @mobile', async ({ page, isMobile }) => {
  await page.goto(isMobile ? '/' : '/#/today');

  await page.getByRole('button', { name: 'Nieuwe taak' }).click();
  await page.getByPlaceholder('Nieuwe taak').fill('Nieuwe vandaag taak');
  const entry = page.getByRole('dialog', { name: 'Nieuwe taak' });
  await entry.getByRole('button', { name: 'Vandaag', exact: true }).click();
  await entry.getByRole('button', { name: 'Toevoegen' }).click();

  await expect(page.getByText('Nieuwe vandaag taak')).toBeVisible();

  await expect.poll(async () => {
    const s = await state();
    return s.entities.find((e) => e.content.includes('Nieuwe vandaag taak'));
  }).toBeDefined();
});

test('E3: Complete and undo task @mobile', async ({ page, isMobile }) => {
  // Op de telefoon opent de app direct op Vandaag.
  await page.goto(isMobile ? '/' : '/#/today');
  await expect(page).toHaveURL(/#\/today/);

  const row = page.locator(`[data-task-id="${FIXTURE_IDS.OVERDUE_TASK}"]`);
  await expect(row).toBeVisible();

  // Complete task
  await row.getByRole('checkbox', { name: 'Voltooien' }).click();

  // Toast with undo button appears
  const undoButton = page.getByRole('button', { name: 'Ongedaan maken' });
  await expect(undoButton).toBeVisible();
  await expect(row).not.toBeVisible();

  // Undo completion
  await undoButton.click();
  await expect(page.locator(`[data-task-id="${FIXTURE_IDS.OVERDUE_TASK}"]`)).toBeVisible();

  await expect.poll(async () => {
    const s = await state();
    return s.entities.find((e) => e.id === FIXTURE_IDS.OVERDUE_TASK)?.status;
  }).toBe('next');

  // Complete again and let it sync
  await page.locator(`[data-task-id="${FIXTURE_IDS.OVERDUE_TASK}"]`).getByRole('checkbox', { name: 'Voltooien' }).click();
  await expect.poll(async () => {
    const s = await state();
    return s.entities.find((e) => e.id === FIXTURE_IDS.OVERDUE_TASK)?.status;
  }).toBe('done');
});

test('E4: Recurrence creates successor', async ({ page }) => {
  await page.goto('/#/inbox');
  await page.getByText('Inbox taak 2').dblclick();

  await page.getByRole('button', { name: /^Herhalen/ }).click();
  await page.getByRole('dialog').locator('select').first().selectOption('weekly');
  await page.getByRole('button', { name: 'Opslaan' }).click();

  await expect(page.getByText(/Elke week/)).toBeVisible();

  // Complete task
  await page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_2}"]`).getByRole('checkbox', { name: 'Voltooien' }).click();

  // Wait for parent completion on server
  await expect.poll(async () => {
    const s = await state();
    return s.entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_2)?.status;
  }).toBe('done');

  // Verify successor in server state
  const sAfter = await state();
  const successors = sAfter.entities.filter((e) => e.metadata?.recurrence_parent_id === FIXTURE_IDS.INBOX_TASK_2);
  expect(successors.length).toBe(1);
  expect(successors[0]?.status).toBe('scheduled');

  // Successor visible in Gepland
  await page.goto('/#/upcoming');
  await expect(page.getByText('Inbox taak 2')).toBeVisible();

  // Reload page and verify still exactly one successor
  await page.reload();
  const sReload = await state();
  expect(sReload.entities.filter((e) => e.metadata?.recurrence_parent_id === FIXTURE_IDS.INBOX_TASK_2).length).toBe(1);
});

test('E5: Offline outbox and sync', async ({ page, context }) => {
  await page.goto('/#/inbox');
  await waitForSw(page);
  await expect(page.getByText('Inbox taak 1')).toBeVisible();
  await page.reload();
  await waitForSw(page);
  await expect(page.getByText('Inbox taak 1')).toBeVisible();

  await context.setOffline(true);
  await page.reload();

  await page.goto('/#/inbox');
  await expect(page.getByText('Inbox taak 1')).toBeVisible();
  await expect(page.getByText('Inbox taak 2')).toBeVisible();

  // Complete one task offline
  await page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_1}"]`).getByRole('checkbox', { name: 'Voltooien' }).click();

  // Rename another task offline
  await page.getByText('Inbox taak 2').dblclick();
  const titleTextarea = page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_2}"] textarea`).first();
  await titleTextarea.fill('Inbox taak 2 hernoemd');
  await titleTextarea.blur();

  // Indicator shows pending changes
  await expect(page.getByText('2 wijzigingen wachten')).toBeVisible();

  // Reload while offline to ensure persistence in IndexedDB outbox
  await page.reload();
  await expect(page.getByText('2 wijzigingen wachten')).toBeVisible();

  // Return online
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));

  // Indicator clears
  await expect(page.getByText('2 wijzigingen wachten')).not.toBeVisible();

  // __state reflects both changes
  await expect.poll(async () => {
    const s = await state();
    const t1 = s.entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_1);
    const t2 = s.entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_2);
    return t1?.status === 'done' && t2?.content?.includes('Inbox taak 2 hernoemd');
  }).toBe(true);
});

test('E6: Conflict resolution', async ({ page, context }) => {
  await page.goto('/#/inbox');
  await waitForSw(page);
  await expect(page.getByText('Inbox taak 3')).toBeVisible();
  await page.reload();
  await waitForSw(page);
  await expect(page.getByText('Inbox taak 3')).toBeVisible();

  await context.setOffline(true);
  await page.goto('/#/inbox');
  await expect(page.getByText('Inbox taak 3')).toBeVisible();

  // Rename task offline
  await page.getByText('Inbox taak 3').dblclick();
  const titleTextarea = page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_3}"] textarea`).first();
  await titleTextarea.fill('Inbox taak 3 lokaal gewijzigd');
  await titleTextarea.blur();

  await expect(page.getByText('1 wijziging wacht')).toBeVisible();

  // Simulate external change on server
  await bump(FIXTURE_IDS.INBOX_TASK_3);

  // Return online
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));

  // Conflict indicator appears
  await expect(page.getByText('1 conflict')).toBeVisible();
  // Server title shown in UI
  await expect(page.getByText('Inbox taak 3 (extern gewijzigd)')).toBeVisible();

  // Open conflict dialog
  await page.getByText('1 conflict').click();

  // Click "Mijn wijziging toepassen"
  const applyBtn = page.getByRole('button', { name: 'Mijn wijziging toepassen' });
  await expect(applyBtn).toBeVisible();
  await applyBtn.click();

  // Conflict indicator clears
  await expect(page.getByText('1 conflict')).not.toBeVisible();

  // __state has local title
  await expect.poll(async () => {
    const s = await state();
    const t3 = s.entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_3);
    return t3?.content;
  }).toBe('Inbox taak 3 lokaal gewijzigd');
});

test('E7: Settings persistence', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Instellingen' }).click();
  await expect(page.getByText('Dagelijks overzicht')).toBeVisible();

  // Eerste tijdveld = ochtendoverzicht (het tweede is de avondpush).
  const timeInput = page.locator('input[type="time"]').first();
  await expect(timeInput).toHaveValue('07:30');

  await timeInput.fill('08:45');
  await page.getByRole('button', { name: 'Sluiten' }).click();

  // Re-open settings to verify persistence
  await page.getByRole('button', { name: 'Instellingen' }).click();
  await expect(page.locator('input[type="time"]').first()).toHaveValue('08:45');
});

test('E8: Mobile navigation @mobile', async ({ page, isMobile }) => {
  if (isMobile) {
    // Start op Vandaag; de tabbalk wisselt met één tik, ook naar het lijstenoverzicht en weer terug.
    await page.goto('/');
    await expect(page).toHaveURL(/#\/today/);
    await expect(page.getByRole('heading', { name: 'Vandaag' })).toBeVisible();

    await tab(page, 'Inbox').click();
    await expect(page.getByText('Inbox taak 1')).toBeVisible();
    await expect(tab(page, 'Inbox')).toHaveAttribute('aria-current', 'page');

    await tab(page, 'Lijsten').click();
    await expect(page.getByRole('heading', { name: 'Lijsten' })).toBeVisible();

    // Een lijst zonder eigen tab (Logboek) heeft een terugknop naar de lijsten.
    await page.locator('aside nav').getByRole('button', { name: /Logboek/ }).click();
    await page.getByRole('button', { name: 'Lijsten', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Lijsten' })).toBeVisible();
  } else {
    await page.goto('/');
    await expect(page).toHaveURL(/.*#\/today/);
    await expect(page.getByRole('navigation')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Vandaag' })).toBeVisible();
  }
});

test('E9: Checklist items Enter key', async ({ page }) => {
  await page.goto('/#/inbox');
  await page.getByText('Inbox taak 1').dblclick();

  await page.getByRole('button', { name: '+ Checklist-item' }).click();
  const firstInput = page.getByPlaceholder('Item').first();
  await firstInput.fill('Eerste checklist item');
  await firstInput.press('Enter');

  const secondInput = page.getByPlaceholder('Item').nth(1);
  await secondInput.fill('Tweede checklist item');
  await secondInput.press('Enter');

  // Trigger blur on task editor to save
  await page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_1}"] textarea`).first().focus();
  await page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_1}"] textarea`).first().blur();

  // Verify server state received checklist items
  await expect.poll(async () => {
    const s = await state();
    const t = s.entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_1);
    const cl = t?.metadata?.checklist as Array<{ text: string }> | undefined;
    return (
      cl?.some((item) => item.text === 'Eerste checklist item') &&
      cl?.some((item) => item.text === 'Tweede checklist item')
    );
  }).toBe(true);

  // Reload page and re-open to verify UI persistence
  await page.reload();
  await page.getByText('Inbox taak 1').dblclick();
  await expect(page.locator('input[placeholder="Item"]').first()).toHaveValue('Eerste checklist item');
  await expect(page.locator('input[placeholder="Item"]').nth(1)).toHaveValue('Tweede checklist item');
});

test('E10: Language switching and password login UI', async ({ page }) => {
  await page.goto('/');

  // 1. Open settings dialog
  await page.getByRole('button', { name: 'Instellingen' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  // 2. Switch language from Nederlands to English
  const langSelect = page.getByRole('combobox', { name: /Taal|Language/ });
  await langSelect.selectOption('en');

  // Close Settings dialog (in English, 'Sluiten' -> 'Close')
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();

  // 3. Verify list names change to English
  await expect(page.getByRole('button', { name: /Inbox/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Today/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Upcoming/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Anytime/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Someday/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Waiting/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Logbook/ })).toBeVisible();

  // 4. Verify reload preserves the English setting
  await page.reload();
  await expect(page.getByRole('button', { name: /Today/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Upcoming/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Anytime/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Someday/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Waiting/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Logbook/ })).toBeVisible();

  // 5. Test password mode and login UI
  let loggedInUser: string | null = null;

  await page.route('**/auth/config', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ mode: 'password', user: loggedInUser })
    });
  });

  await page.route('**/auth/login', async (route) => {
    const postData = route.request().postDataJSON();
    const user = postData?.username ?? postData?.user;
    const pass = postData?.password ?? postData?.pass;
    if (user === 'alice' && pass === 'secret123') {
      loggedInUser = 'alice';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, user: 'alice' })
      });
    } else {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'Invalid credentials' } })
      });
    }
  });

  // Reload with logged out password mode
  await page.reload();

  // Verify LoginScreen appears
  await expect(page.locator('form input[type="text"]')).toBeVisible();
  await expect(page.locator('form input[type="password"]')).toBeVisible();

  // Attempt login with wrong password
  await page.locator('form input[type="text"]').fill('alice');
  await page.locator('form input[type="password"]').fill('wrong');
  await page.locator('form button[type="submit"]').click();

  // Error is shown
  await expect(page.getByRole('alert')).toBeVisible();

  // Enter correct credentials
  await page.locator('form input[type="password"]').fill('secret123');
  await page.locator('form button[type="submit"]').click();

  // Main app restored
  await expect(page.getByRole('button', { name: /Today/ })).toBeVisible();
});

test('E11: Update notice when a new service worker takes over', async ({ page }) => {
  await page.goto('/#/inbox');
  await waitForSw(page);
  // Herladen zodat de service worker deze pagina beheert (zoals bij een terugkerende gebruiker).
  await page.reload();
  await waitForSw(page);
  await expect(page.getByText('Inbox taak 1')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
  const bar = page.getByTestId('update-bar');
  await expect(bar).toContainText('Nieuwe versie van Taskgram');
  await expect(bar.getByRole('button', { name: 'Herladen' })).toBeVisible();

  // "Later" verbergt het balkje tot de volgende nieuwe versie.
  await bar.getByRole('button', { name: 'Later' }).click();
  await expect(bar).toBeHidden();
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
  await expect(bar).toBeVisible();
});

test('E12: Quick Add Magic, favorites and saved filters', async ({ page }) => {
  await page.goto('/#/inbox');
  await expect(page.getByText('Inbox taak 1')).toBeVisible();

  // Quick Add Magic: label, project, prioriteit en datum uit de titel.
  await page.getByRole('button', { name: 'Nieuwe taak' }).click();
  await page.getByPlaceholder('Nieuwe taak').fill('Offerte sturen +alfa *mail !4 morgen');
  await expect(page.getByTestId('quick-add-magic')).toContainText('Project Alfa');
  await page.getByRole('button', { name: 'Toevoegen' }).click();

  await expect
    .poll(async () => (await state()).entities.find((e) => e.content === 'Offerte sturen'))
    .toMatchObject({
      status: 'scheduled',
      tags: ['mail'],
      metadata: expect.objectContaining({ priority: 4, project_id: FIXTURE_IDS.PROJECT_1 })
    });

  // Favoriet via sneltoets f.
  const row = page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_2}"]`);
  await row.click();
  await page.keyboard.press('f');
  await page.goto('/#/favorites');
  await expect(page.locator('main').getByText('Inbox taak 2')).toBeVisible();
  await expect(page.locator('main').getByText('Inbox taak 1')).not.toBeVisible();
  await expect
    .poll(async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_2)?.metadata?.favorite)
    .toBe(true);

  // Filter op prioriteit en opslaan.
  await page.goto('/#/filter?prio=4');
  await expect(page.locator('main').getByText('Offerte sturen')).toBeVisible();
  await expect(page.locator('main').getByText('Inbox taak 1')).not.toBeVisible();
  page.once('dialog', (d) => void d.accept('Belangrijk'));
  await page.getByRole('button', { name: 'Opslaan als filter' }).click();
  await expect(page.locator('nav').getByRole('button', { name: 'Belangrijk' })).toBeVisible();
  await page.goto('/#/today');
  await page.locator('nav').getByRole('button', { name: 'Belangrijk' }).click();
  await expect(page.locator('main').getByText('Offerte sturen')).toBeVisible();
});

test('E13: Project board moves tasks between columns', async ({ page }) => {
  await page.goto(`/#/project/${FIXTURE_IDS.PROJECT_1}`);
  await page.getByRole('button', { name: 'Bord' }).click();

  const card = page.locator(`[data-task-id="${FIXTURE_IDS.PROJECT_TASK_1}"]`);
  await expect(page.getByTestId('board-column-todo').locator(`[data-task-id="${FIXTURE_IDS.PROJECT_TASK_1}"]`)).toBeVisible();

  const from = await card.boundingBox();
  const to = await page.getByTestId('board-column-waiting').boundingBox();
  await page.mouse.move(from!.x + 40, from!.y + 12);
  await page.mouse.down();
  await page.mouse.move(from!.x + 60, from!.y + 20, { steps: 5 });
  await page.mouse.move(to!.x + to!.width / 2, to!.y + 40, { steps: 15 });
  await page.mouse.up();

  await expect(page.getByTestId('board-column-waiting').locator(`[data-task-id="${FIXTURE_IDS.PROJECT_TASK_1}"]`)).toBeVisible();
  await expect
    .poll(async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.PROJECT_TASK_1)?.status)
    .toBe('waiting');

  // Layout blijft per project bewaard.
  await page.reload();
  await expect(page.getByTestId('board-column-waiting')).toBeVisible();
});

test('E20: Werkradar toont projectkaarten en bewaart radarvelden', async ({ page }) => {
  await page.goto('/#/today');
  await page.locator('nav').getByRole('button', { name: 'Werkradar', exact: true }).click();
  await expect(page).toHaveURL(/#\/radar\/work/);
  await expect(page.getByTestId('radar-view')).toBeVisible();
  const card = page.getByTestId('radar-card').filter({ hasText: 'Radarproject' });
  await expect(card).toContainText('Oranje');
  await expect(card).toContainText('Opleveren');
  await expect(card).toContainText('nog 3 dagen');
  await expect(card).toContainText('1 volgende');

  await card.getByRole('button', { name: 'Bewerken' }).click();
  await card.getByRole('combobox').selectOption('rood');
  await card.getByRole('textbox').nth(1).fill('Requirements opleveren');
  await card.getByRole('button', { name: 'Opslaan' }).click();
  await expect(card).toContainText('Rood');
  await expect(card).toContainText('Requirements opleveren');
  await expect
    .poll(async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.RADAR_PROJECT)?.metadata)
    .toMatchObject({ rag: 'rood', volgende_stap: 'Requirements opleveren', code: 'P01' });

  await card.getByRole('button', { name: 'Radarproject', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/project/${FIXTURE_IDS.RADAR_PROJECT}`));
  await expect(page.locator('main').getByText('Radartaak')).toBeVisible();
});

async function setModule(page: import('@playwright/test').Page, enabled: boolean) {
  const res = await page.request.put('/api/modules/leesdossier', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } });
  expect(res.ok()).toBe(true);
}

async function seedBook(metadata: Record<string, unknown>) {
  const res = await fetch('http://localhost:4010/api/entities', {
    method: 'POST',
    headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'document', content: String(metadata.title), status: null, tags: ['book'], metadata })
  });
  if (!res.ok) throw new Error(`seed book failed: ${res.status}`);
}

test('E21: Leesdossier-module aan/uit, lege staat, bewerken en herladen @mobile', async ({ page, isMobile }) => {
  await setModule(page, false);
  const bookCalls: string[] = [];
  page.on('request', (r) => r.url().includes('/api/modules/leesdossier/') && bookCalls.push(r.url()));

  // Uit: geen menu-item, route bestaat niet, geen data-calls.
  await page.goto('/#/lezen');
  await expect(page).not.toHaveURL(/#\/lezen/);
  await expect(page.getByRole('button', { name: 'Leesdossier' })).toHaveCount(0);
  expect(bookCalls).toEqual([]);

  // Aanzetten via instellingen.
  // Op de telefoon staat de instellingenknop op het lijstenoverzicht (#/).
  await page.goto(isMobile ? '/#/' : '/#/today');
  await page.getByRole('button', { name: 'Instellingen' }).first().click();
  const toggle = page.getByRole('switch', { name: 'Leesdossier' });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.getByRole('button', { name: 'Sluiten' }).click();
  await page.locator('nav').getByRole('button', { name: 'Leesdossier' }).click();
  await expect(page).toHaveURL(/#\/lezen/);

  // Lege staat.
  await expect(page.getByText('Nog geen boeken.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Lezend' })).toContainText('0');

  // Toevoegen.
  await page.getByRole('button', { name: '+ Boek' }).click();
  await page.getByLabel('Titel', { exact: true }).fill('Zuid');
  await page.getByLabel('Auteur', { exact: true }).fill('Ernest Shackleton');
  await page.getByLabel('Categorie', { exact: true }).selectOption('reis');
  await page.getByRole('button', { name: 'Opslaan' }).click();
  const backlog = page.getByRole('region', { name: 'Backlog' });
  await expect(backlog).toContainText('Zuid');
  await expect(backlog).toContainText('Ernest Shackleton · Reizen & Cultuur');

  // → Wachtrij, ▶ Start, voortgang, uit + sterren; overleeft herladen.
  await backlog.getByRole('button', { name: '→ Wachtrij' }).click();
  const queue = page.getByRole('region', { name: 'Wachtrij' });
  await expect(queue).toContainText('Zuid');
  await queue.getByRole('button', { name: '▶ Start' }).click();
  const reading = page.getByRole('region', { name: 'Nu lezend' });
  await expect(reading).toContainText('Zuid');
  const slider = reading.getByRole('slider', { name: 'Voortgang Zuid' });
  await slider.focus();
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  await expect(reading).toContainText('10%');
  await expect.poll(async () => (await state()).entities.find((e) => e.metadata?.title === 'Zuid')?.metadata).toMatchObject({ status: 'lezend', progress: 10 });

  await page.reload();
  await expect(page.getByRole('region', { name: 'Nu lezend' })).toContainText('10%');

  // Bewerken via het paneel.
  await page.getByRole('region', { name: 'Nu lezend' }).getByRole('button', { name: 'Bewerk' }).click();
  await page.getByLabel('Notitie', { exact: true }).fill('Endurance-expeditie, leiderschap');
  await page.getByLabel('Aanbevolen door', { exact: true }).fill('@ijsbeer');
  await page.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.getByRole('region', { name: 'Nu lezend' })).toContainText('Endurance-expeditie');

  await page.getByRole('region', { name: 'Nu lezend' }).getByRole('button', { name: '✓ Uit' }).click();
  const done = page.getByRole('region', { name: 'Uitgelezen' });
  await done.getByRole('button', { name: '4 sterren' }).click();
  await expect(done.getByRole('group', { name: 'Beoordeling: 4 van 5' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Uitgelezen' }).getByRole('group', { name: 'Beoordeling: 4 van 5' })).toBeVisible();
  await expect.poll(async () => (await state()).entities.find((e) => e.metadata?.title === 'Zuid')?.content).toBe('Zuid — Ernest Shackleton\n\nEndurance-expeditie, leiderschap');

  // Export.
  await page.getByRole('button', { name: 'Export MD' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown' })).toHaveValue(/## Uitgelezen\n- \[\[Zuid\]\] — Ernest Shackleton — ★★★★☆/);
  await page.keyboard.press('Escape');

  // Verwijderen met bevestiging in de pagina.
  await page.getByRole('region', { name: 'Uitgelezen' }).getByRole('button', { name: 'Zuid' }).click();
  await page.getByRole('button', { name: 'Verwijder' }).click();
  await page.getByRole('button', { name: 'Ja, verwijder' }).click();
  await expect(page.getByText('Nog geen boeken.')).toBeVisible();

  // Weer uit: menu-item weg, route weg.
  // Elders uitgezet (bijv. ander apparaat): na herladen verdwijnen route en menu-item.
  await setModule(page, false);
  await page.reload();
  await expect(page).not.toHaveURL(/#\/lezen/);
  await expect(page.locator('nav').getByRole('button', { name: 'Leesdossier' })).toHaveCount(0);
});

test('E22: Leesdossier in licht en donker, ook op telefoonbreedte @mobile', async ({ page }, info) => {
  await setModule(page, true);
  await seedBook({ title: 'Ghost in the Wires', author: 'Kevin Mitnick', status: 'lezend', cat: 'sec', progress: 35, started: '2026-10-01' });
  await seedBook({ title: 'The Nord Stream Conspiracy', author: 'Pancevski', status: 'te-lezen', cat: 'pol', order: 1, note: 'verschenen juni 2026' });
  await seedBook({ title: 'Driehoek van macht', author: 'Alexander Stubb', status: 'te-lezen', cat: 'pol', order: 2, verify: true });
  await seedBook({ title: 'How to Hack Like a Legend: Breaking Windows', status: 'te-lezen', cat: 'sec', verify: true });
  await seedBook({ title: 'The Kite Runner', author: 'Khaled Hosseini', status: 'uit', cat: 'fic' });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/lezen');
    await expect(page.getByRole('region', { name: 'Nu lezend' })).toContainText('Ghost in the Wires');
    await expect(page.getByText('te checken')).toHaveCount(2);
    await expect(page.getByRole('region', { name: 'Gestaakt' })).toHaveCount(0);
    const bg = await page.locator('.ld').evaluate((el) => getComputedStyle(el).backgroundColor);
    // Modules delen de achtergrond van de rest van de app.
    expect(bg).toBe(scheme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/leesdossier-${info.project.name}-${scheme}.png`, fullPage: true });
  }
  await setModule(page, false);
});

test('E23: Leesdossier synct voortgang uit KOReader en voegt onbekende boeken toe', async ({ page }) => {
  await setModule(page, true);
  await seedBook({ title: 'Zuid', author: 'Ernest Shackleton', status: 'te-lezen', cat: 'reis', order: 1 });
  const ts = Math.floor(Date.UTC(2026, 9, 28, 22, 52) / 1000);
  await fetch('http://localhost:4010/__kosync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify([
      { document: 'aaa111', percentage: 0.54, timestamp: ts, device: 'PBTouchHDPlus', title: 'Zuid: De Endurance-expeditie', authors: 'Ernest Shackleton', filename: 'Zuid.epub' },
      { document: 'bbb222', percentage: 0.2, timestamp: ts, device: 'PBTouchHDPlus', title: 'Onbekend Boek', authors: 'Iemand; Ander', filename: null }
    ])
  });

  await page.goto('/#/lezen');
  await expect(page.getByText('KOReader-sync: nog niet gesynct.')).toBeVisible();
  await page.getByRole('button', { name: '⟳ Sync KOReader' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'KOReader-sync' })).toContainText('bijgewerkt: Zuid');

  // Uit de wachtrij naar Nu lezend, met de voortgang uit KOReader.
  const reading = page.getByRole('region', { name: 'Nu lezend' });
  await expect(reading).toContainText('Zuid');
  await expect(reading).toContainText('54%');
  await expect(reading).toContainText('sinds 2026-10-28');
  await expect.poll(async () => (await state()).entities.find((e) => e.metadata?.title === 'Zuid')?.metadata).toMatchObject({ status: 'lezend', progress: 54, kosync_document: 'aaa111' });

  // Onbekend document toevoegen.
  const unknown = page.getByRole('region', { name: 'Onbekend in KOReader' });
  await expect(unknown).toContainText('Onbekend Boek');
  await unknown.getByLabel('Categorie voor Onbekend Boek').selectOption('fic');
  await unknown.getByRole('button', { name: '+ Toevoegen' }).click();
  await expect(page.getByRole('region', { name: 'Onbekend in KOReader' })).toHaveCount(0);
  await expect(reading).toContainText('Onbekend Boek');
  await expect(reading).toContainText('Iemand, Ander');

  // Tweede sync: niets nieuws, geen dubbelen.
  await page.getByRole('button', { name: '⟳ Sync KOReader' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'KOReader-sync' })).toContainText('niets nieuws');
  expect((await state()).entities.filter((e) => e.tags.includes('book') && e.status !== 'archived')).toHaveLength(2);
  await setModule(page, false);
});

test('E24: Werkradar en Privéradar zijn modules met een eigen schakelaar', async ({ page }) => {
  const set = async (id: string, enabled: boolean) =>
    expect((await page.request.put(`/api/modules/${id}`, { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } })).ok()).toBe(true);
  await set('werkradar', true);
  await page.goto('/#/today');
  const nav = page.locator('nav');
  await expect(nav.getByRole('button', { name: 'Werkradar', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Instellingen' }).first().click();
  const toggle = page.getByRole('switch', { name: 'Werkradar' });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.getByRole('button', { name: 'Sluiten' }).click();
  await expect(nav.getByRole('button', { name: 'Werkradar', exact: true })).toHaveCount(0);

  // Oude link werkt niet meer zolang de module uit staat.
  await page.goto('/#/radar/work');
  await expect(page).not.toHaveURL(/#\/radar\/work/);

  await set('werkradar', true);
  await page.goto('/#/radar/work');
  await page.reload();
  await expect(page.getByTestId('radar-view')).toBeVisible();
});

test('E26: module-instellingen in de UI en Leesdossier in het Engels', async ({ page }) => {
  await setModule(page, true);
  await seedBook({ title: 'Dune', author: 'Frank Herbert', status: 'uit', cat: 'sf', done_at: new Date().toISOString().slice(0, 10) });
  await page.goto('/#/today');
  await page.getByRole('button', { name: 'Instellingen' }).first().click();
  await page.getByText('Instellingen — Leesdossier').click();
  await page.getByLabel('Doel per kwartaal (boeken)').fill('6');
  await page.getByRole('button', { name: 'Toevoegen' }).first().click();
  await page.getByLabel('Id 9').fill('sf');
  await page.getByLabel('Label 9').fill('Sciencefiction');
  await page.getByRole('button', { name: 'Opslaan', exact: true }).first().click();
  await expect(page.getByText('Instellingen opgeslagen')).toBeVisible();

  // Ongeldige invoer: melding per veld, niets opgeslagen.
  await page.getByLabel('Doel per kwartaal (boeken)').fill('-3');
  await page.getByRole('button', { name: 'Opslaan', exact: true }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: 'minimaal 0' })).toBeVisible();
  await page.getByRole('button', { name: 'Sluiten' }).click();

  await page.goto('/#/lezen');
  const tiles = page.getByRole('list', { name: 'Tellers' });
  await expect(tiles).toContainText('1/6');
  await expect(page.getByRole('group', { name: 'Filter op categorie' })).toContainText('Sciencefiction');

  // Taal naar Engels: module-teksten volgen.
  await page.evaluate(() => localStorage.setItem('taskgram-lang', 'en'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Reading file' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Counters' })).toContainText('Goal');
  await expect(page.getByRole('region', { name: 'Finished' })).toContainText('Dune');
  await page.evaluate(() => localStorage.setItem('taskgram-lang', 'nl'));

  const res = await page.request.put('/api/modules/leesdossier/settings', { data: { reset: ['quarterGoal', 'categories'] }, headers: { 'x-requested-with': 'taskgram' } });
  expect(res.ok()).toBe(true);
  await setModule(page, false);
});

test('E27: Cockpit toont features per fase, risico’s in woorden en een hervat-commando', async ({ page }) => {
  const toggle = (enabled: boolean) =>
    page.request.put('/api/modules/cockpit', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } });
  expect((await toggle(true)).ok()).toBe(true);
  try {
    await page.goto('/#/cockpit');
    await expect(page.getByRole('heading', { name: 'Cockpit' })).toBeVisible();

    const building = page.getByRole('region', { name: 'Bouwen' });
    await expect(building).toContainText('Zoeken in notities');
    await expect(building).toContainText('feat/search');
    await expect(building).toContainText('Niet gecommit (3)');
    await expect(building).toContainText('Niet gepusht (2)');
    await expect(building).toContainText("claude --resume 'demo-session'");
    await expect(building).not.toContainText('.jsonl');

    await expect(page.getByRole('region', { name: 'Review' }).getByRole('link', { name: 'PR open' })).toHaveAttribute('href', 'https://github.com/example/notes/pull/7');
    await expect(page.getByRole('region', { name: 'Zonder feature' })).toContainText('Ontbreekt');
  } finally {
    await toggle(false);
  }
});

test('E29: Dagplanning: een taak afvinken blijft als "af" zichtbaar en is te heropenen @mobile', async ({ page }) => {
  const toggle = async (enabled: boolean) =>
    expect((await page.request.put('/api/modules/dagplanning', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } })).ok()).toBe(true);
  const statusOf = async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.OVERDUE_TASK)?.status;
  await toggle(true);
  try {
    await page.goto('/#/dagplanning');
    await expect(page.getByRole('heading', { name: 'Dagplanning' })).toBeVisible();

    // Selecteren (checkbox) en afronden (knop) zijn twee verschillende bedieningen.
    await expect(page.getByRole('checkbox', { name: 'Plannen: Achterstallige taak' })).toBeVisible();
    const complete = page.getByRole('button', { name: 'Afronden: Achterstallige taak' });
    const box = await complete.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await complete.click();

    const row = page.getByRole('listitem').filter({ hasText: 'Achterstallige taak' });
    await expect(row).toContainText('af');
    await expect(row.getByRole('checkbox')).toHaveCount(0);
    await expect.poll(statusOf).toBe('done');

    await row.getByRole('button', { name: 'Heropenen: Achterstallige taak' }).click();
    await expect(page.getByRole('checkbox', { name: 'Plannen: Achterstallige taak' })).toBeVisible();
    await expect.poll(statusOf).toBe('next');
  } finally {
    await toggle(false);
  }
});

test('E28: Dagplanning opent het ochtendritueel, toont capaciteit in woorden en sluit de dag af @mobile', async ({ page }) => {
  const toggle = async (enabled: boolean) =>
    expect((await page.request.put('/api/modules/dagplanning', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } })).ok()).toBe(true);
  await toggle(true);
  try {
    // Eerste keer openen vandaag: de app neemt je mee naar het ritueel.
    await page.goto('/#/today');
    await expect(page).toHaveURL(/#\/dagplanning/);
    await expect(page.getByRole('heading', { name: 'Dagplanning' })).toBeVisible();

    // Capaciteit per balk, met een woord (niet alleen kleur).
    const werk = page.getByRole('meter', { name: 'Werk' });
    await expect(werk).toHaveAttribute('aria-valuetext', /^(Ruimte|Krap|Overvol): /);
    await expect(page.getByText(/Correctie ×1,?\.?5 \(start\)/)).toBeVisible();
    // Welke schatter actief is staat in woorden op het scherm (de e2e-server heeft geen Mistral-sleutel).
    await expect(page.getByTestId('ai-status')).toHaveText('Schatting: regel — geen Mistral-sleutel');

    await page.getByRole('button', { name: 'Plan vastleggen' }).click();
    const ask = page.getByRole('alertdialog');
    const saved = page.getByText('Plan staat. Begin met de bovenste.');
    await expect(saved.or(ask)).toBeVisible();
    if (await ask.isVisible()) await ask.getByRole('button', { name: 'Ja, bewust' }).click();
    await expect(saved).toBeVisible();

    const plans = (await state()).entities.filter((e) => e.type === 'document' && e.tags.includes('dagplan'));
    expect(plans).toHaveLength(1);

    // Avond: afsluiten, zonder oordeel.
    await page.getByRole('button', { name: 'Opnieuw plannen' }).click();
    await page.getByRole('tab', { name: 'Avond' }).click();
    await expect(page.getByText(/Afgerond: \d+\. Bleef liggen: \d+\./)).toBeVisible();
    await page.getByRole('button', { name: 'Dag afsluiten' }).click();
    await expect(page.getByText('Dag afgesloten. Klaar voor vandaag.')).toBeVisible();

    // Tweede keer openen vandaag: geen overname meer.
    await page.goto('/#/today');
    await page.reload();
    await expect(page).toHaveURL(/#\/today/);
  } finally {
    await toggle(false);
  }
});

test('E30: Focustimer telt af, overleeft herladen en rondt de taak af @mobile', async ({ page, isMobile }, info) => {
  await page.clock.install();
  await page.goto('/#/today');
  const row = page.locator(`[data-task-id="${FIXTURE_IDS.OVERDUE_TASK}"]`);
  const editor = await openTask(page, row, 'Achterstallige taak', isMobile);
  await editor.getByRole('button', { name: 'Focustimer' }).click();

  const dialog = page.getByRole('dialog', { name: 'Focus' });
  await expect(dialog.getByRole('heading', { name: 'Achterstallige taak' })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: '25 min' })).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('radio', { name: '10 min' }).click();
  await expect(dialog.getByText('10:00')).toBeVisible();
  await page.screenshot({ path: info.outputPath('focus-setup.png') });

  await dialog.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(300);
  await page.clock.runFor('02:00');
  await expect(dialog.getByText('08:00')).toBeVisible();
  await page.screenshot({ path: info.outputPath('focus-running.png') });

  // Inklappen: een pil met de resterende tijd; herladen houdt de timer vast.
  await dialog.getByRole('button', { name: 'Verkleinen' }).click();
  const pill = page.getByRole('button', { name: 'Focustimer openen' });
  await expect(pill).toContainText('08:00');
  await page.screenshot({ path: info.outputPath('focus-pill.png') });
  await page.reload();
  await expect(pill).toBeVisible();
  await pill.click();

  await page.clock.runFor('08:01');
  await expect(dialog.getByText('Tijd is om')).toBeVisible();
  await page.screenshot({ path: info.outputPath('focus-done.png') });
  await dialog.getByRole('button', { name: 'Taak klaar' }).click();
  await expect(dialog).not.toBeVisible();

  await expect.poll(async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.OVERDUE_TASK)?.status).toBe('done');
});

test('E31: AI-opknipper stelt stapjes voor; alleen gekozen stappen komen in de checklist @mobile', async ({ page, isMobile }, info) => {
  // Geen echte AI in e2e: de server-API wordt in de browser nagebootst (de serverkant heeft eigen tests).
  let sent: unknown = null;
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: { breakdown: true } }));
  await page.route('**/api/ai/breakdown', async (r) => {
    sent = r.request().postDataJSON();
    await r.fulfill({ json: { steps: ['Open de map met bonnetjes', 'Pak de bovenste drie', 'Typ het eerste bedrag in'] } });
  });

  await page.goto('/#/inbox');
  const row = page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_1}"]`);
  const editor = await openTask(page, row, 'Inbox taak 1', isMobile);
  await editor.getByRole('button', { name: 'Opknippen in stapjes' }).click();

  const panel = page.getByRole('region', { name: 'Voorstel: kleine stapjes' });
  await expect(panel.getByRole('checkbox', { name: 'Stap Pak de bovenste drie overnemen' })).toBeChecked();
  expect(sent).toEqual({ title: 'Inbox taak 1', lang: 'nl' });
  await page.screenshot({ path: info.outputPath('breakdown.png') });

  await panel.getByRole('checkbox', { name: 'Stap Pak de bovenste drie overnemen' }).uncheck();
  await panel.getByRole('button', { name: 'Toevoegen (2)' }).click();
  await expect(panel).not.toBeVisible();
  await expect(editor.locator('input[placeholder="Item"]').first()).toHaveValue('Open de map met bonnetjes');

  await expect
    .poll(async () => {
      const t = (await state()).entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_1);
      return (t?.metadata?.checklist as { text: string }[] | undefined)?.map((i) => i.text);
    })
    .toEqual(['Open de map met bonnetjes', 'Typ het eerste bedrag in']);
});

test('E32: zonder AI op de server is er geen opknipknop', async ({ page }) => {
  await page.goto('/#/inbox');
  const row = page.locator(`[data-task-id="${FIXTURE_IDS.INBOX_TASK_1}"]`);
  await row.getByText('Inbox taak 1').dblclick();
  await expect(row.getByRole('button', { name: 'Focustimer' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Opknippen in stapjes' })).toHaveCount(0);
});

test('E33: Dagplanning-tijdlijn zet het plan op tijd, start focus op de blokduur en reflowt na afronden @mobile', async ({ page }, info) => {
  const toggle = async (enabled: boolean) =>
    expect((await page.request.put('/api/modules/dagplanning', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } })).ok()).toBe(true);
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await page.clock.install({ time: new Date(`${iso}T09:00:00`) });
  await toggle(true);
  try {
    await page.goto('/#/dagplanning');
    await page.getByRole('button', { name: 'Plan vastleggen' }).click();
    const ask = page.getByRole('alertdialog');
    const saved = page.getByText('Plan staat. Begin met de bovenste.');
    await expect(saved.or(ask)).toBeVisible();
    if (await ask.isVisible()) await ask.getByRole('button', { name: 'Ja, bewust' }).click();
    await expect(saved).toBeVisible();

    await page.getByRole('tab', { name: 'Tijdlijn' }).click();
    const timeline = page.getByRole('region', { name: 'Tijdlijn' });
    await expect(timeline.getByText(/^Nu \d\d:\d\d$/)).toBeVisible();
    const focus = timeline.getByRole('button', { name: /^Focus op Achterstallige taak/ });
    await expect(focus).toBeVisible();
    await page.screenshot({ path: info.outputPath('timeline.png'), fullPage: true });

    // Focus start op de duur van het blok (schatting × correctie), niet op de standaard 25 min.
    const label = (await focus.getAttribute('aria-label')) ?? '';
    // Label eindigt op de duur in de notatie van de module: "(45m)", "(1u)" of "(1u 30m)".
    const [, h = '0', m = '0'] = label.match(/\((?:(\d+)u)?\s?(?:(\d+)m)?\)$/) ?? [];
    const minutes = Number(h) * 60 + Number(m);
    expect(minutes).toBeGreaterThan(0);
    await focus.click();
    const dialog = page.getByRole('dialog', { name: 'Focus' });
    await expect(dialog.getByRole('radio', { name: new RegExp(`^${minutes} min`) })).toHaveAttribute('aria-checked', 'true');
    await dialog.getByRole('button', { name: 'Stoppen' }).click();

    // Afronden vanuit de tijdlijn: de taak verhuist naar "Al af vandaag" en is te heropenen.
    await timeline.getByRole('button', { name: 'Afronden: Achterstallige taak' }).click();
    const doneSection = page.getByRole('region', { name: 'Al af vandaag' });
    await expect(doneSection.getByRole('button', { name: 'Heropenen: Achterstallige taak' })).toBeVisible();
    await expect(timeline.getByRole('button', { name: /^Focus op Achterstallige taak/ })).toHaveCount(0);
  } finally {
    await toggle(false);
  }
});

test('E34: Referentie toont vastgepinde documenten, zoekt en rendert Markdown @mobile', async ({ page }) => {
  const toggle = async (enabled: boolean) => {
    const res = await page.request.put('/api/modules/referentie', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } });
    expect(res.ok()).toBe(true);
  };
  const seed = async (content: string, tags: string[], metadata: Record<string, unknown> = {}) => {
    const res = await fetch('http://localhost:4010/api/entities', {
      method: 'POST',
      headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'document', content, status: null, tags, metadata })
    });
    if (!res.ok) throw new Error(`seed failed: ${res.status}`);
  };
  await seed('# Spiekbriefje Git\n\n| Wat | Commando |\n|---|---|\n| Nieuwe tak | `git switch -c x` |\n\n```sh\ngit log --oneline\n```\n\n<script>alert(1)</script>', ['vastpinnen', 'dev']);
  await seed('# Noodnummers\n\n- **Huisarts**: 020-1234567', ['vastpinnen']);
  await seed('# Niet vastgepind', ['dev']);
  await seed('# Spiekbriefje prompts\n\n## Sjabloon\nIk wil [resultaat].\nHet is voor [wie].', ['vastpinnen'], { title: 'Spiekbriefje prompts' });

  await toggle(true);
  try {
    await page.goto('/#/referentie');
    await expect(page.getByRole('heading', { name: 'Referentie' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Spiekbriefje Git/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Noodnummers/ })).toBeVisible();
    await expect(page.getByText('Niet vastgepind')).toHaveCount(0);

    // Openklappen: tabel, codeblok met kopieerknop, HTML blijft tekst.
    await page.getByRole('button', { name: /Spiekbriefje Git/ }).click();
    await expect(page.getByRole('cell', { name: 'git switch -c x' })).toBeVisible();
    await expect(page.getByText('git log --oneline')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kopieer code' })).toBeVisible();
    await expect(page.getByText('<script>alert(1)</script>')).toBeVisible();

    // metadata.title plus gelijke kop: titel één keer; losse regels blijven losse regels.
    await page.getByRole('button', { name: /Spiekbriefje prompts/ }).click();
    await expect(page.getByRole('heading', { name: 'Spiekbriefje prompts' })).toHaveCount(0);
    const sjabloon = page.getByText('Ik wil [resultaat].');
    await expect(sjabloon).toBeVisible();
    expect(await sjabloon.evaluate((el) => (el as HTMLElement).innerText)).toBe('Ik wil [resultaat].\nHet is voor [wie].');

    // Zoeken: één treffer klapt vanzelf open.
    await page.getByRole('searchbox', { name: 'Zoek in naslag' }).fill('huisarts');
    await expect(page.getByRole('button', { name: /Spiekbriefje Git/ })).toHaveCount(0);
    await expect(page.getByText('020-1234567')).toBeVisible();
    await expect(page.getByRole('heading', { name: '1 stuk' })).toBeVisible();
    await page.screenshot({ path: 'test-results/referentie.png', fullPage: true });
  } finally {
    await toggle(false);
  }
});

test('E35: Weekreview toont wat stilligt en verwerkt keuzes, met ongedaan maken @mobile', async ({ page, context }, info) => {
  const toggle = async (enabled: boolean) => {
    const res = await page.request.put('/api/modules/weekreview', { data: { enabled }, headers: { 'x-requested-with': 'taskgram' } });
    expect(res.ok()).toBe(true);
  };
  const seed = async (body: Record<string, unknown>) => {
    const res = await fetch('http://localhost:4010/api/entities', {
      method: 'POST',
      headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
      body: JSON.stringify({ tags: [], metadata: {}, ...body })
    });
    if (!res.ok) throw new Error(`seed failed: ${res.status}`);
  };
  const find = async (content: string) => (await state()).entities.find((e) => e.content === content);
  await seed({ type: 'project', content: 'Project Stil', status: 'active', visibility: 'work' });
  await seed({ type: 'task', content: 'Offerte leverancier', status: 'waiting', visibility: 'work', metadata: { waiting_since: '2026-01-05' } });

  await toggle(true);
  try {
    await page.goto('/#/weekreview');
    await expect(page.getByRole('heading', { name: 'Weekreview' })).toBeVisible();
    const waiting = page.getByRole('region', { name: 'Wacht al lang' });
    const projects = page.getByRole('region', { name: 'Projecten' });
    await expect(waiting.getByText('Offerte leverancier')).toBeVisible();
    // Net gewijzigd, dus nog niet lang wachtend.
    await expect(waiting.getByText('Wachtende taak')).toHaveCount(0);
    await expect(projects.getByText('Project Alfa')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/weekreview-${info.project.name}.png`, fullPage: true });

    // Verplaatsen en ongedaan maken: de wachttijd blijft staan.
    await waiting.getByRole('button', { name: 'Ooit' }).click();
    await expect(waiting.getByText('Offerte leverancier')).toHaveCount(0);
    await expect.poll(async () => (await find('Offerte leverancier'))?.status).toBe('someday');
    await page.getByRole('button', { name: 'Ongedaan maken' }).click();
    await expect.poll(async () => (await find('Offerte leverancier'))?.metadata?.waiting_since).toBe('2026-01-05');
    expect((await find('Offerte leverancier'))?.status).toBe('waiting');

    // Offline herladen: de takenlijst komt uit de cache, zonder de afgeronde taken van de server.
    await waitForSw(page);
    await context.setOffline(true);
    await page.reload();
    await expect(waiting.getByText('Offerte leverancier')).toBeVisible();
    await expect(page.getByText('Afgeronde taken niet beschikbaar')).toBeVisible();
    await context.setOffline(false);
    await page.reload();
    await expect(page.getByText('Afgerond in 7 dagen')).toBeVisible();

    await waiting.getByRole('button', { name: 'Nog wachten' }).click();
    await expect(waiting.getByText('Offerte leverancier')).toHaveCount(0);

    // Een volgende actie lost het project op.
    const field = projects.getByRole('textbox', { name: 'Volgende actie voor Project Stil' });
    await field.fill('Eerste stap');
    await field.press('Enter');
    await expect(projects.getByText('Project Stil')).toHaveCount(0);
    const project = await find('Project Stil');
    await expect.poll(async () => (await find('Eerste stap'))?.metadata?.project_id).toBe(project!.id);
  } finally {
    await toggle(false);
  }
});

test('E36: herhaling via snelle invoer en de uitgebreide herhaalopties', async ({ page }) => {
  await page.goto('/#/inbox');
  await page.getByRole('button', { name: 'Nieuwe taak' }).click();
  await page.getByPlaceholder('Nieuwe taak').fill('Afval buiten zetten elke dag');
  await expect(page.getByTestId('quick-add-magic')).toContainText('Elke dag');
  await page.getByRole('button', { name: 'Toevoegen' }).click();
  await expect
    .poll(async () => (await state()).entities.find((e) => e.content === 'Afval buiten zetten')?.metadata?.recurrence)
    .toEqual({ type: 'daily', interval: 1 });

  await page.getByText('Inbox taak 2').dblclick();
  await page.getByRole('button', { name: /^Herhalen/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Herhaling instellen' });
  await dialog.locator('select').first().selectOption('monthly');
  await dialog.getByLabel(/^Op/).selectOption('weekday');
  await dialog.getByLabel('Welke').selectOption('-1');
  await dialog.getByLabel('Dagen van de week').selectOption('5');
  await dialog.getByLabel('Eindigt op (optioneel)').fill('2030-12-31');
  await expect(dialog.getByText('Elke maand op de laatste vrijdag, t/m 31 dec 2030')).toBeVisible();
  await page.screenshot({ path: 'test-results/herhaling.png' });
  await dialog.getByRole('button', { name: 'Opslaan' }).click();
  await expect
    .poll(async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_2)?.metadata?.recurrence)
    .toEqual({ type: 'monthly_weekday', interval: 1, nth: -1, weekday: 5, until: '2030-12-31' });
});

test('E37: een opgeslagen filter staat ook op een ander apparaat en is daar te verwijderen', async ({ page, browser }) => {
  const name = `Filter ${Date.now()}`;
  await page.goto('/#/filter?prio=4');
  page.once('dialog', (d) => void d.accept(name));
  await page.getByRole('button', { name: 'Opslaan als filter' }).click();
  await expect(page.locator('nav').getByRole('button', { name })).toBeVisible();

  const other = await browser.newContext({ baseURL: new URL(page.url()).origin, locale: 'nl-NL', viewport: { width: 1280, height: 860 } });
  try {
    const second = await other.newPage();
    await expect(async () => {
      await second.goto('/#/today');
      await second.reload();
      await expect(second.locator('nav').getByRole('button', { name })).toBeVisible({ timeout: 2000 });
    }).toPass();
    await second.locator('nav').getByRole('button', { name }).click();
    second.once('dialog', (d) => void d.accept());
    await second.getByRole('button', { name: 'Filter verwijderen' }).click();
    await expect.poll(async () => (await (await page.request.get('/api/filters')).json()).items.some((f: { name: string }) => f.name === name)).toBe(false);
  } finally {
    await other.close();
  }
  await page.reload();
  await expect(page.locator('nav').getByRole('button', { name: 'Inbox' })).toBeVisible();
  await expect(page.locator('nav').getByRole('button', { name })).toHaveCount(0);
});

test('E38: gedeelde link vult snelle invoer; een afgeronde taak is te vinden en te heropenen @mobile', async ({ page, isMobile }) => {
  await page.goto('/?title=Goed%20artikel&text=https%3A%2F%2Fvoorbeeld.nl%2Fx');
  const entry = page.getByRole('dialog', { name: 'Nieuwe taak' });
  await expect(entry.getByPlaceholder('Nieuwe taak')).toHaveValue('Goed artikel');
  expect(page.url()).not.toContain('voorbeeld');
  expect((await state()).entities.some((e) => e.content?.startsWith('Goed artikel'))).toBe(false);
  await entry.getByRole('button', { name: 'Toevoegen' }).click();
  await expect.poll(async () => (await state()).entities.find((e) => e.content === 'Goed artikel\n\nhttps://voorbeeld.nl/x')?.status).toBe('inbox');

  const res = await page.request.post(`/api/tasks/${FIXTURE_IDS.INBOX_TASK_1}/complete`, { data: { version: 1 }, headers: { 'x-requested-with': 'taskgram' } });
  expect(res.ok()).toBe(true);
  await page.goto(isMobile ? '/#/' : '/#/inbox');
  await page.reload();
  await page.getByRole('button', { name: /Snel zoeken/ }).click();
  await page.getByPlaceholder('Zoek taken, projecten, lijsten…').fill('taak inbox 1');
  await page.getByRole('button', { name: /✓ Inbox taak 1/ }).click();
  const done = page.getByRole('dialog', { name: 'Inbox taak 1' });
  await expect(done.getByText(/Afgerond op/)).toBeVisible();
  await done.getByRole('button', { name: 'Heropenen' }).click();
  await expect.poll(async () => (await state()).entities.find((e) => e.id === FIXTURE_IDS.INBOX_TASK_1)?.status).toBe('next');
});

test('E39: Gepland toont afspraken uit de privé-agenda @mobile', async ({ page }, info) => {
  await page.goto('/#/upcoming');
  const events = page.getByRole('list', { name: 'Afspraken' });
  await expect(events).toHaveCount(1);
  await expect(events.getByText('Verjaardag oma')).toBeVisible();
  await expect(events.getByText('10:00–11:00')).toBeVisible();
  await expect(events.getByText('Tandarts')).toBeVisible();
  await page.screenshot({ path: `test-results/agenda-${info.project.name}.png` });
});

test('E40: een project kopiëren neemt afgeronde taken mee als nieuwe taken', async ({ page }) => {
  await page.request.post(`/api/tasks/${FIXTURE_IDS.PROJECT_TASK_1}/complete`, { data: { version: 1 }, headers: { 'x-requested-with': 'taskgram' } });
  await page.goto(`/#/project/${FIXTURE_IDS.PROJECT_1}`);
  await page.getByRole('button', { name: 'Projectmenu' }).click();
  await page.getByRole('button', { name: 'Kopiëren…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Project kopiëren' });
  await dialog.getByLabel('Naam').fill('Project Beta');
  await page.screenshot({ path: 'test-results/kopie.png' });
  await dialog.getByRole('button', { name: 'Kopiëren', exact: true }).click();

  await expect(page.locator('main').getByText('Project taak 1')).toBeVisible();
  const { entities, edges } = await state();
  const copy = entities.find((e) => e.content === 'Project Beta')!;
  const task = entities.find((e) => e.metadata?.project_id === copy.id)!;
  expect(task).toMatchObject({ content: 'Project taak 1', status: 'next' });
  expect(edges.some((e) => e.source_id === task.id && e.target_id === copy.id && e.relation === 'part_of')).toBe(true);
  expect(entities.find((e) => e.id === FIXTURE_IDS.PROJECT_TASK_1)?.status).toBe('done');
});
