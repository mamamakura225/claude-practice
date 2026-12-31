import { test, expect, ymd, session, makeState, seed, readLocal, openSettings } from './helpers.js';

// バッジ画面（#462）：もうすぐ！・棚・押したときの説明・新着
const nav = (page, name) => page.locator(`.nav-btn[data-nav="${name}"]`);
const tile = (page, id) => page.locator(`.badge-card[data-badge="${id}"]`);
const openBadges = async (page) => {
  await nav(page, 'badges').click();
  await expect(page.locator('#badgeGrid .badge-grid').first()).toBeVisible();
};

test.describe('バッジ画面（#462）', () => {
  test('もうすぐ！は近い順に3つ。まだの絵は薄く、押すと条件と進み具合が出る @compat', async ({ page }) => {
    await seed(page, makeState({ sessions: Array.from({ length: 9 }, (_, i) => session(i + 1, 10)) }));
    await page.goto('/#/badges');
    const soon = page.locator('.badge-soon__item');
    await expect(soon).toHaveCount(3);
    await expect(soon.first()).toContainText('きろく 10にち');
    await expect(soon.first()).toContainText('あと 1 にち');

    const locked = tile(page, 'days_20');
    await expect(locked).toHaveAccessibleName('きろく 20にち（まだ）');
    await expect(locked.locator('.badge-card__icon')).toHaveText('🍀');
    await expect(locked.locator('.badge-card__icon')).toHaveCSS('opacity', '0.45');
    await expect(locked.locator('.badge-card__name')).toHaveCSS('opacity', '1');
    await expect(tile(page, 'big_day')).toHaveCount(0);
    await expect(tile(page, 'streak_30')).toHaveCount(0);
    await expect(page.locator('#badgesCount')).toContainText('/ 58 こ ゲット！');

    await locked.click();
    const detail = page.locator('.badge-detail');
    await expect(detail).toContainText('20にち きろくした');
    await expect(detail).toContainText('まだ：9 / 20（あと 11 にち）');
    await expect(locked).toHaveAttribute('aria-expanded', 'true');
    await expect(locked).toBeFocused();
    await tile(page, 'first_practice').click();
    await expect(detail).toHaveCount(1);
    await expect(detail).toContainText('ゲットしたよ！');
    await tile(page, 'first_practice').click();
    await expect(detail).toHaveCount(0);
  });

  test('最高記録で決まるバッジは、近くても「もうすぐ！」に出さず、「あと」も出さない', async ({ page }) => {
    await seed(page, makeState({ sessions: [session(0, 19)], streak: { current: 4, best: 4, lastPracticeDate: ymd(0) } }));
    await page.goto('/#/badges');
    const soon = page.locator('.badge-soon__item');
    await expect(soon.first()).toBeVisible();
    for (const name of ['いっぱい ひけたね', 'れんぞく 5にち']) await expect(soon.filter({ hasText: name })).toHaveCount(0);

    const detail = page.locator('.badge-detail');
    await tile(page, 'day_20').click();
    await expect(detail).toContainText('まだ：いちばん おおくて 19かい（20かいで ゲット）');
    await expect(detail).not.toContainText('あと');
    await tile(page, 'streak_5').click();
    await expect(detail).toContainText('まだ：いちばん ながくて 4にち（5にちで ゲット）');
    await expect(detail).not.toContainText('あと');
  });

  test('画面の読み込み中に行き来しても、新着は消えない', async ({ page }) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route(/badge-view\.js/, async (route) => { await gate; await route.continue(); });
    await seed(page, makeState({ sessions: [session(0), session(10)] }));
    await page.goto('/');
    await expect(nav(page, 'badges')).toHaveClass(/has-new/);
    await nav(page, 'badges').click();
    await nav(page, 'home').click();
    await nav(page, 'badges').click();
    release();
    await expect(page.locator('.badge-grid').first()).toBeVisible();
    await expect(page.locator('.badge-arrived')).toContainText('あたらしい バッジが とどいたよ！');
  });

  for (const [width, columns] of [[412, 3], [768, 5]]) {
    test(`幅 ${width}px では ${columns} 列`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await seed(page, makeState());
      await page.goto('/#/badges');
      const grid = page.locator('.badge-grid').first();
      await expect(grid).toBeVisible();
      expect(await grid.evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(columns);
      await expect(page.locator('.badge-soon__item')).toHaveCount(0);   // 全部0なら節ごと出さない
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  test('これまで使っていた端末は、足したバッジを新着で知らせ、開いたら消える', async ({ page }) => {
    await seed(page, makeState({ sessions: [session(0), session(10)], badges: ['first_practice', 'practice_again'] }));
    await page.goto('/');
    await expect(nav(page, 'badges')).toHaveClass(/has-new/);
    await expect(nav(page, 'badges')).toHaveAccessibleName('バッジ、あたらしい バッジが あるよ');
    await expect(page.locator('#badgePopup')).toBeHidden();   // 起動時はポップアップを出さない

    await openBadges(page);
    const arrived = page.locator('.badge-arrived');
    await expect(arrived).toContainText('あたらしい バッジが とどいたよ！');
    await expect(arrived.getByRole('img')).toHaveAccessibleName('おかえり！');   // 足したぶんだけ
    await expect(nav(page, 'badges')).not.toHaveClass(/has-new/);
    await tile(page, 'okaeri').click();
    await expect(arrived).toHaveCount(1);   // 描き直しても、この表示のあいだは残る

    await nav(page, 'home').click();
    await openBadges(page);
    await expect(arrived).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.badge-grid').first()).toBeVisible();
    await expect(arrived).toHaveCount(0);
    await expect(nav(page, 'badges')).not.toHaveClass(/has-new/);
  });

  test('新しい端末（獲得が無い）では何も出さない', async ({ page }) => {
    await seed(page, makeState());
    await page.goto('/');
    await expect(page.locator('#goRecordBtn')).toBeVisible();
    await expect(nav(page, 'badges')).not.toHaveClass(/has-new/);
    await openBadges(page);
    await expect(page.locator('.badge-arrived')).toHaveCount(0);
  });

  test('10こめのスタンプを押すと、演出のあとに告知する', async ({ page }) => {
    const done = { id: 1, startDate: ymd(40), size: 9, reward: 'アイス', emoji: '🍦',
      dates: Array.from({ length: 9 }, (_, i) => ymd(30 - i)), redeemedOn: ymd(20) };
    await seed(page, makeState({
      sessions: [session(1, 10)], badges: ['first_practice', 'card_1'],
      pet: { stampBook: { card: { id: 2, startDate: ymd(2), size: 5, reward: 'アイス', emoji: '🍦' }, pressed: [], done: [done] } },
    }));
    await page.goto('/#/stamp');
    await expect(page.locator('#badgePopup')).toBeHidden();
    await page.locator('.sb-press').click();
    await expect(page.locator('#badgePopupName')).toHaveText('ぺたぺた 10こ');
    expect((await readLocal(page)).badges).toContain('stamp_10');
  });

  test('カードがうまったら、お祝いを閉じてから告知し、ごほうびを あげた直後に card_1 が付く', async ({ page }) => {
    const days = [5, 4, 3, 2, 1];
    // 9こ押してある（5こは個数を減らす前の押印）。最後の1こで カードがうまり、10こになる
    await seed(page, makeState({
      sessions: days.map((b) => session(b, 12)),
      badges: ['first_practice'],
      pet: { stampBook: { card: { id: 1, startDate: ymd(20), size: 5, reward: 'アイス', emoji: '🍦' },
        pressed: [30, 29, 28, 27, 26, 5, 4, 3, 2].map((b) => ymd(b)), done: [] } },
    }));
    await page.goto('/#/stamp');
    await page.locator('.sb-press').click();
    const party = page.getByRole('dialog', { name: 'ごほうび ゲット' });
    await expect(party).toBeVisible();
    await page.waitForTimeout(500);   // 「出ない」ことの証拠時間
    await expect(page.locator('#badgePopup')).toBeHidden();
    await party.getByRole('button', { name: 'やったね！' }).click();
    await expect(page.locator('#badgePopupName')).toHaveText('ぺたぺた 10こ');
    await expect(page.locator('#badgePopup')).toBeHidden();

    await nav(page, 'home').click();
    await openSettings(page);
    await page.click('#stampRedeemBtn');
    await expect(page.locator('#badgePopupName')).toContainText('ごほうび 1まいめ');
    expect((await readLocal(page)).badges).toContain('card_1');
  });
});
