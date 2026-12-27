import {expect, test} from '@playwright/test';

test('manual flight entry, monthly history, and card layout work at each viewport', async ({page}) => {
  let flights: Record<string, unknown>[] = [];
  let flightSearchRequests = 0;
  const departureDate = await page.evaluate(() => new Date().toISOString().slice(0, 10));

  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = {};
    if (path === '/api/auth/me') data = {id: 'test-user', name: 'Traveler', role: 'admin'};
    else if (path === '/api/provider-warnings') data = {
      flightaware: 0,
      aerodatabox: 0,
      banners: {
        flightaware: {stopped: false},
        aerodatabox: {stopped: false}
      }
    };
    else if (path === '/api/flights' && request.method() === 'GET') data = flights;
    else if (path === '/api/flights' && request.method() === 'POST') {
      const flight = request.postDataJSON();
      flights = [{...flight, id: 'test-flight'}, ...flights];
      data = {id: 'test-flight'};
    } else if (path === '/api/flights/test-flight' && request.method() === 'DELETE') {
      flights = [];
      data = {ok: true};
    } else if (path === '/api/flights/search') {
      flightSearchRequests++;
      data = {matches: [], message: 'No mock results.'};
    } else if (path === '/api/preferences') data = {order: ['metrics', 'recent', 'friends', 'summary'], hidden: []};
    else if (path === '/api/leaderboard') data = {entries: []};
    else if (path === '/api/profile') data = {display_name: 'Traveler', avatar: '', leaderboard: false, share_history: false};
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(data)});
  });

  await page.goto('/');
  await expect(page.getByRole('heading', {name: '猜猜是誰又抵累？'})).toBeVisible();
  const names = await page.locator('nav button').allTextContents();
  expect(names.map(name => name.trim())).toEqual(['航班', '統計', '首頁', '地圖', '成就']);

  await page.getByRole('button', {name: '新增航班'}).click();
  await expect(page.getByRole('button', {name: '即將出發'})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', {name: '搜尋航班'})).toHaveClass(/primary/);
  const saveLater = page.getByRole('button', {name: '先儲存，稍後確認'});
  await expect(saveLater).toHaveClass(/secondary-action/);
  await expect(saveLater).not.toHaveClass(/primary/);
  await page.getByRole('button', {name: '歷史航班'}).click();
  await expect(page.getByText(/近期歷史航班可能由 FlightAware 查詢/)).toBeVisible();
  await expect(page.getByRole('button', {name: '搜尋歷史航班'})).toHaveClass(/primary/);
  await page.getByRole('button', {name: '手動輸入'}).click();
  await expect(page.getByRole('button', {name: '儲存航班'})).toHaveClass(/primary/);
  await page.getByLabel('航班編號').fill('BR52');
  await page.getByLabel('當地出發日期').fill(departureDate);
  await expect(page.getByLabel('航空公司')).toBeVisible();
  await page.getByLabel('航空公司').fill('EVA Air');
  await page.getByLabel('出發機場').fill('TPE');
  await page.getByLabel('抵達機場').fill('IAH');
  await page.getByLabel('航班狀態').selectOption('landed');
  await page.getByLabel('出發延誤（分鐘）').fill('30');
  await page.getByRole('button', {name: '儲存航班'}).click();
  await expect(page.getByText(`${departureDate} · BR52`)).toBeVisible();
  expect(flightSearchRequests).toBe(0);

  const card = page.locator('.flight-card-main').first();
  const status = page.locator('.flight-card-status').first();
  const mainBounds = await card.boundingBox();
  const statusBounds = await status.boundingBox();
  expect(mainBounds).not.toBeNull();
  expect(statusBounds).not.toBeNull();
  expect(statusBounds!.x).toBeGreaterThan(mainBounds!.x);
  await expect(status).toHaveCSS('text-align', 'right');

  await page.getByRole('button', {name: '航班', exact: true}).click();
  await expect(page.getByRole('heading', {name: /航班紀錄/})).toBeVisible();
  await expect(page.locator('.month-nav')).toContainText('1 班航班');
  await expect(page.getByText('差不多啦 · 晚出發 30 分鐘')).toBeVisible();
  await page.getByRole('button', {name: '上個月'}).click();
  await expect(page.locator('.month-nav')).toContainText('0 班航班');
  await page.getByRole('button', {name: '下個月'}).click();
  await expect(page.locator('.month-nav')).toContainText('1 班航班');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name: '刪除'}).click();
  await expect(page.getByText('這個月份沒有符合條件的航班。')).toBeVisible();
});

test('dashboard visibility persists and can be reset', async ({page}) => {
  let preferences: unknown = null;
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/preferences' && request.method() === 'PATCH') preferences = request.postDataJSON();
    const data = path === '/api/auth/me'
      ? {id: 'test-user', name: 'Traveler', role: 'owner'}
      : path === '/api/preferences'
        ? preferences ?? {order: ['metrics', 'recent', 'friends', 'summary'], hidden: []}
        : path === '/api/leaderboard'
          ? {entries: []}
          : [];
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(data)});
  });
  await page.goto('/');
  await page.getByText('自訂首頁版面').click();
  const rows = page.locator('.custom-row');
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    await expect(row.locator('.custom-row-toggle svg')).toBeVisible();
  }
  await expect(rows.first().getByRole('button', {name: '將航班統計上移'})).toBeDisabled();
  await expect(rows.last().getByRole('button', {name: '將旅程摘要下移'})).toBeDisabled();
  await page.getByRole('switch', {name: '顯示最近航班'}).uncheck();
  await expect(page.getByRole('heading', {name: '最近的航班紀錄'})).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', {name: '最近的航班紀錄'})).toHaveCount(0);
  await page.getByText('自訂首頁版面').click();
  await page.getByRole('button', {name: '還原首頁版面'}).click();
  await expect(page.getByRole('heading', {name: '最近的航班紀錄'})).toBeVisible();
});

test('statistics modules keep balanced rows at desktop and tablet widths', async ({page}) => {
  const flights = Array.from({length: 6}, (_, index) => ({
    id: `rank-${index}`, number: `AQ${index}`, date: '2025-01-15', airline: `Airline ${index}`,
    origin: 'TPE', destination: 'IAH', operational: 'landed', departure_delay: 20 + index,
    arrival_delay: 0, notes: '',
  }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === '/api/auth/me' ? {id: 'test-user', name: 'Traveler', role: 'admin'}
      : path === '/api/preferences' ? {order: ['metrics', 'recent', 'friends', 'summary'], hidden: []}
        : path === '/api/flights' ? flights
        : path === '/api/profile' ? {display_name: 'Traveler', avatar: '', leaderboard: false, share_history: false}
          : path === '/api/leaderboard' ? {entries: []}
            : [];
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(data)});
  });
  await page.goto('/');
  await page.getByRole('button', {name: '統計', exact: true}).click();
  const airlineModule = page.locator('.statistics-ranking-airline');
  await expect(airlineModule.locator('.ranking')).toHaveCount(5);
  await expect(airlineModule.locator('.pagination')).toContainText('共 6 筆');
  await airlineModule.getByRole('button', {name: '下一頁'}).click();
  await expect(airlineModule.locator('.ranking')).toHaveCount(1);
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  if (width > 720) {
    await expect(page.locator('.statistics-streak')).toBeVisible();
    await expect(page.locator('.statistics-period-module')).toBeVisible();
    const rects = await page.evaluate(() => Object.fromEntries(['outcome','data','streak','travel','ranking-airline','ranking-airport','period-module'].map(name => [name, document.querySelector(`.statistics-${name}`)!.getBoundingClientRect().toJSON()])));
    expect(rects.outcome.width).toBeGreaterThan(width * 0.3);
    expect(rects.data.width).toBeGreaterThan(width * 0.3);
    expect(Math.abs(rects.outcome.y - rects.data.y)).toBeLessThan(2);
    expect(Math.abs(rects.streak.y - rects.travel.y)).toBeLessThan(2);
    expect(rects.streak.y).toBeGreaterThan(rects.outcome.y);
    expect(rects['ranking-airline'].width).toBeGreaterThan(width * 0.3);
    expect(Math.abs(rects['ranking-airline'].width - rects['ranking-airport'].width)).toBeLessThan(2);
    expect(Math.abs(rects['ranking-airline'].y - rects['ranking-airport'].y)).toBeLessThan(2);
    expect(rects['period-module'].y).toBeGreaterThan(rects['ranking-airport'].y);
  } else {
    const cards = await page.locator('.statistics-module').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      return {x: rect.x, width: rect.width};
    }));
    expect(cards.every(card => card.x >= 0 && card.width <= width)).toBe(true);
  }
});
