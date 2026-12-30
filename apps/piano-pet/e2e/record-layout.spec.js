import { test, expect, ymd, session, makeState, seed, readLocal, fixRandom, gotoHome, addSong, openParent } from './helpers.js';

// 記録画面の作り（#461）：1画面に収まること、親の欄、曲チップ、まとめて、カレンダーからの記録、日付変更の確認。
const SONGS = ['かえるのうた', 'きらきらぼし', 'ちょうちょう', 'メリーさんの ひつじ', 'よろこびのうた', 'ぶんぶんぶん',
  'チェルニー百番練習曲の とても ながい なまえの きょく', 'むすんでひらいて'];
const eight = () => SONGS.map((name, i) => session(SONGS.length - i, 2, name));   // 最後の曲ほど最近

async function open(page, sessions = eight()) {
  await seed(page, makeState({ sessions, badges: ['first_practice', 'practice_again'] }));
  await page.goto('/#/record');
  await expect(page.locator('#stampCard .stamp-cell').first()).toBeVisible({ timeout: 10000 });
}

// 画面内の矩形と、送信ボタンがマス・下ナビと重なる数
const layout = (page) => page.evaluate(() => {
  const rect = (el) => el.getBoundingClientRect();
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const submit = rect(document.getElementById('recordSubmitBtn'));
  const nav = rect(document.querySelector('.bottom-nav'));
  const cells = [...document.querySelectorAll('.stamp-cell')].map(rect);
  const needed = [...document.querySelectorAll('.song-chip, .song-more, .stamp-cell, #undoStampBtn, #recordSubmitBtn')].map(rect);
  return {
    onCells: cells.filter((c) => hit(c, submit)).length,
    onNav: hit(submit, nav),
    outside: needed.filter((r) => r.top < 0 || r.bottom > nav.top).length,
    scrollY: window.scrollY,
  };
});

test.describe('記録画面（#461）', () => {
  test.beforeEach(({ page }) => fixRandom(page, 0.999));

  for (const [width, height] of [[412, 800], [375, 740]]) {
    test(`${width}x${height}・曲8件で、スクロールなしに曲えらび・10マス・もどす・きろくするが見える`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await expect(page.locator('.song-chip')).toHaveCount(3);
      expect(await layout(page)).toEqual({ onCells: 0, onNav: false, outside: 0, scrollY: 0 });

      // 長い曲名は1行で省略
      const long = page.locator('.song-chip').filter({ hasText: 'チェルニー' }).locator('span');
      expect(await long.evaluate((el) => [el.scrollWidth > el.clientWidth, el.offsetHeight < 30])).toEqual([true, true]);

      for (let i = 0; i < 10; i += 1) await page.click('#stampCard');
      await expect(page.locator('#stampCard .stamp-cell')).toHaveCount(11);
      const after = await layout(page);
      expect([after.onCells, after.onNav, after.scrollY]).toEqual([0, false, 0]);
      await expect(page.locator('#recordSubmitBtn')).toBeInViewport({ ratio: 1 });
    });
  }

  for (const [width, height] of [[375, 667], [667, 375]]) {
    test(`${width}x${height} はスクロールしてよいが、末尾で送信ボタンはマスにも下ナビにも重ならない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const r = await layout(page);
      expect([r.onCells, r.onNav]).toEqual([0, false]);
    });
  }

  test('親の欄を開いても、送信ボタンはマスに重ならない', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await open(page);
    await openParent(page);
    expect((await layout(page)).onCells).toBe(0);
  });

  test('「ほかの きょく」で全部のチップが出る。選んだ曲は たたんだあとも見える', async ({ page }) => {
    await open(page);
    await page.click('.song-more');
    await expect(page.locator('.song-chip')).toHaveCount(8);
    await page.locator('.song-chip').filter({ hasText: 'かえるのうた' }).click();
    await expect(page.locator('.song-chip')).toHaveCount(4);
    await expect(page.locator('.song-chip[aria-pressed="true"]')).toHaveText('かえるのうた');
  });

  test('次に押す1マスだけに印が付き、押すと次へ移る', async ({ page }) => {
    await open(page);
    const cells = page.locator('#stampCard .stamp-cell');
    await expect(cells.nth(0)).toHaveClass(/is-next/);
    await page.click('#stampCard');
    await expect(page.locator('.stamp-cell.is-next')).toHaveCount(1);
    await expect(cells.nth(1)).toHaveClass(/is-next/);
  });

  test('親の欄は既定で閉じる。曲0件では開き、曲を足すと閉じる', async ({ page }) => {
    await open(page, []);
    const panel = page.locator('#recordParent');
    await expect(panel).toHaveJSProperty('open', true);
    await addSong(page, 'ちょうちょ');
    await expect(panel).toHaveJSProperty('open', false);
  });

  test('今日以外の日付は、欄を閉じても分かる', async ({ page }) => {
    await open(page);
    await expect(page.locator('#recordParent')).toHaveJSProperty('open', false);
    await expect(page.locator('#parentDateLabel')).toBeHidden();
    await openParent(page);
    await page.fill('#recordDate', ymd(20));
    await page.locator('#recordParent summary').click();
    const d = ymd(20);
    await expect(page.locator('#parentDateLabel')).toHaveText(`${Number(d.slice(5, 7))}月${Number(d.slice(8))}日の きろく`);
  });

  test('入力ずみで日付を変えるのをやめると、日付と入力がそのまま残る', async ({ page }) => {
    await open(page);
    await openParent(page);
    await page.fill('#recordDate', ymd(20));
    await page.click('#stampCard');
    let asked = 0;
    page.on('dialog', (d) => { asked += 1; d.dismiss(); });
    await page.fill('#recordDate', ymd(21));
    await expect(page.locator('#recordDate')).toHaveValue(ymd(20));
    await expect(page.locator('#recordTotal')).toHaveText('1');
    expect(asked).toBe(1);
  });

  test('2曲×5回は、ホームから おうちのひと → まとめて → ＋5 → ＋5 → きろくする で記録できる', async ({ page }) => {
    await seed(page, makeState({ sessions: eight(), badges: ['first_practice', 'practice_again'] }));
    await gotoHome(page);
    await page.click('#goRecordBtn');
    await page.click('#recordParent summary');
    await page.click('#modeBatchBtn');
    const plus = page.locator('.batch-row__plus5');
    await expect(plus).toHaveCount(3);
    await expect(page.locator('#newSongInput')).toBeHidden();   // 曲の追加はスタンプ用
    await plus.nth(0).click();
    await plus.nth(1).click();
    await page.click('#recordSubmitBtn');
    await expect(page.locator('#view-home')).toBeVisible();
    const today = (await readLocal(page)).sessions.find((s) => s.date === ymd());
    expect(today.songs).toEqual([{ name: 'むすんでひらいて', count: 5 }, { name: SONGS[6], count: 5 }]);   // 0回の曲は残らない
  });

  test('カレンダーの記録の無い日を押すと、その日付で記録画面が開く', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'));
    await seed(page, makeState({ sessions: [{ date: '2026-06-13', songs: [{ name: 'A', count: 2 }], totalCount: 2 }] }));
    await page.goto('/#/history');
    const empty = page.locator('#calGrid .cal-cell[data-date="2026-06-10"]');
    await expect(empty).toHaveAttribute('aria-label', '6/10：0かい・きろくする', { timeout: 10000 });
    await expect(page.locator('#calGrid button.cal-cell--future')).toHaveCount(0);
    await empty.click();
    await expect(page.locator('#view-record')).toBeVisible();
    await expect(page.locator('#recordDate')).toHaveValue('2026-06-10');
    await expect(page.locator('#recordParent')).toHaveJSProperty('open', true);
    await expect(page.locator('#recordTotal')).toHaveText('0');
  });
});
