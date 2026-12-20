import { test, expect, ymd, session, makeState, seed, readLocal, openHistoryCard } from './helpers.js';

// きろく一覧の件数上限（#360）。全件を並べると1年で数万 px になり、下の操作が事実上たどれない。
test('きろく一覧は直近14件だけ出し、「もっと みる」で残りを足す', async ({ page }) => {
  await seed(page, makeState({   // 2026-01-01〜01-20（元配列は昇順）
    sessions: Array.from({ length: 20 }, (_, i) => session(`2026-01-${String(i + 1).padStart(2, '0')}`, i + 1)),
  }));
  await page.goto('/#/history');
  const cards = page.locator('#historyList .history-card');
  await expect(cards).toHaveCount(14);
  await expect(cards.first()).toContainText('1月20日');
  await expect(cards.last()).toContainText('1月7日');

  const more = page.locator('#historyList [data-action="more-history"]');
  await expect(more).toHaveText('もっと みる（あと 6けん）');
  await more.click();
  await expect(cards).toHaveCount(20);
  await expect(more).toHaveCount(0);
  // 組み直しで body に落ちず、足した先頭（15件目＝1月6日）へフォーカスが移る
  await expect(page.locator(':focus')).toHaveCount(1);
  expect(await page.evaluate(() => document.activeElement.closest('.history-card')?.textContent ?? '')).toContain('1月6日');
  await expect(cards.last()).toContainText('1月1日');

  // 足したあとの行でも操作は正しい記録に当たる
  await openHistoryCard(cards.last());
  await cards.last().locator('[data-action="set-mark"][data-mark="praise"]').first().click();
  const st = await readLocal(page);
  expect(st.sessions.find((s) => s.date === '2026-01-01').praise).toBe('hanamaru');
  await expect(cards).toHaveCount(20);   // スタンプの再描画で畳まれない

  // 「なおす」→保存で戻ったときは畳まない（直した記録が見えなくならない）
  await openHistoryCard(cards.last());   // スタンプの組み直しでも閉じていない
  await cards.last().locator('[data-action="edit-session"]').click();
  await page.click('#stampCard');
  await page.click('#recordSubmitBtn');
  await expect(page.locator('#view-history')).toBeVisible();
  await expect(cards).toHaveCount(20);

  // ナビから入り直すと直近14件へ戻る
  await page.click('.nav-btn[data-nav="home"]');
  await page.click('.nav-btn[data-nav="history"]');
  await expect(cards).toHaveCount(14);
});

// きろくカードはたたんで出す（#454）。評価・なおす・けすは ひらいたときだけ。
test.describe('きろくカードのたたみ（#454）', () => {
  test('たたんだカードは けす が見えず、1曲・評価なしで 250px 以下', async ({ page }) => {
    await seed(page, makeState({ sessions: [session('2026-01-01', 3)] }));
    await page.goto('/#/history');
    const card = page.locator('#historyList .history-card');
    await expect(card).toHaveCount(1);
    await expect(card.locator('[data-action="delete-session"]')).toBeHidden();
    await expect(card.locator('[data-action="edit-session"]')).toBeHidden();
    const box = await card.boundingBox();
    expect(box.height).toBeLessThanOrEqual(250);
  });

  test('はなまるが付いた記録は、たたんだままでも絵文字が見える', async ({ page }) => {
    await seed(page, makeState({ sessions: [{ ...session('2026-01-01', 3), praise: 'hanamaru' }] }));
    await page.goto('/#/history');
    const summary = page.locator('#historyList .history-card .history-card__marks');
    await expect(summary).toBeVisible();
    await expect(summary.locator('[aria-label="はなまる"]')).toBeVisible();
  });

  test('ひらいてスタンプを押しても、カードはひらいたまま・押した印が付く', async ({ page }) => {
    await seed(page, makeState({ sessions: [session('2026-01-01', 3), session('2026-01-02', 3)] }));
    await page.goto('/#/history');
    const card = page.locator('#historyList .history-card[data-date="2026-01-02"]');
    await openHistoryCard(card);
    const stamp = card.locator('.praise-stamp').first();
    await stamp.click();
    await expect(card.locator('.praise-stamp').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator('.history-card__more')).toHaveJSProperty('open', true);
    await expect(page.locator('#historyList .history-card[data-date="2026-01-01"] .history-card__more')).toHaveJSProperty('open', false);
  });

  test('カレンダーの日を押すと、そのカードがひらき「なおす」にフォーカスが移る', async ({ page }) => {
    await seed(page, makeState({ sessions: [session(1, 3)] }));
    await page.goto('/#/history');
    await page.click(`#calGrid .cal-cell[data-date="${ymd(1)}"]`);
    const card = page.locator(`#historyList .history-card[data-date="${ymd(1)}"]`);
    await expect(card.locator('.history-card__more')).toHaveJSProperty('open', true);
    await expect(card.locator('[data-action="edit-session"]')).toBeFocused();
  });
});
