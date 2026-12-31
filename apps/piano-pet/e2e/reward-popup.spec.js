import {
  test, expect, ymd, session, makeState, seed, fixRandom, gotoHome, record, expectStreak, readLocal, rewardSheet, closeReward,
  openHistoryCard,
} from './helpers.js';

// 記録後のごほうび：1枚にまとめる（#464）・出る内容・行き先・後始末。バッジのお知らせ（記録以外で出る）もここ。
const sheet = rewardSheet;
const item = (page, type) => sheet(page).locator(`.reward-item--${type}`);
const badges = (page) => sheet(page).locator('.reward-badges li');
const ready = (page) => page.locator('#rewardSheet.is-ready');   // 指のタップが効く状態
const stampBtn = (page) => ready(page).getByRole('button', { name: '🐾 スタンプを おしに いこう' });
const okBtn = (page) => ready(page).getByRole('button', { name: 'やったね！' });
const badge = (page) => page.locator('#badgePopup');
const badgeName = (page) => page.locator('#badgePopupName');

// 1枚が何回出たかをページ内で数える
const countSheets = (page) => page.addInitScript(() => {
  window.__sheets = 0;
  document.addEventListener('DOMContentLoaded', () => new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) if (n.id === 'rewardSheet') window.__sheets += 1;
  }).observe(document.body, { childList: true }));
});
const sheetCount = (page) => page.evaluate(() => window.__sheets);

const card = { id: 1, startDate: ymd(20), size: 7, reward: 'アイス', emoji: '🍦' };
const withCard = (over = {}) => makeState({
  badges: ['first_practice'], sessions: [session(1)], ...over,
  pet: { stampBook: { card, pressed: [], done: [] }, ...over.pet },
});
// 盛りだくさん：ひさしぶりに戻り、レベルが上がり、おまけが当たり、バッジがたくさん取れる
// （おかえりは3日以上の空白、お休み券は2日ぶんまでなので、この2つは同じ記録では出ない）
const everything = () => withCard({
  pet: { xp: 16 },
  streak: { current: 1, best: 1, lastPracticeDate: ymd(4) },
  sessions: [session(4)],
});

test.describe('ごほうびの1枚', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });   // 動画は下の describe で見る
    await countSheets(page);
  });

  for (const [width, height] of [[412, 740], [320, 568]]) {
    test(`盛りだくさんでも1枚にまとまり、${width}x${height} でも ボタンが見える`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seed(page, everything());
      await fixRandom(page, 0);   // おまけが当たる
      await gotoHome(page);
      await record(page, 20);

      await expect(sheet(page)).toBeVisible();
      const order = await sheet(page).locator('.reward-body > *').evaluateAll((els) => els.map((el) => el.className.replace('reward-item', '').trim()));
      expect(order).toEqual(['reward-item--welcome', 'reward-item--coins', 'reward-item--level', 'reward-item--bonus', '']);
      await expect(item(page, 'level')).toHaveText('レベル 2 に アップ！🎉');
      await expect(item(page, 'bonus')).toHaveText('🎁 きょうの おまけ +3');
      await expect(badges(page)).toHaveCount(3);
      await expect(sheet(page)).toContainText(/ほか \d+ こ/);

      for (const btn of await sheet(page).locator('button').all()) {
        const box = await btn.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
      }
      // 中身は スクロールで ぜんぶ届く
      await sheet(page).locator('.reward-badges').scrollIntoViewIfNeeded();
      await expect(sheet(page).locator('.reward-badges')).toBeInViewport();
      expect(await sheetCount(page)).toBe(1);
      await expect(page.locator('#coinPopup')).toBeHidden();
      await expect(badge(page)).toBeHidden();
    });
  }

  test('自動では閉じない。やったね！・背景・Esc・戻る で閉じる', async ({ page }) => {
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await record(page, 1);
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(5000);   // 前は2秒で消えていた
    await expect(sheet(page)).toBeVisible();
    await expect(okBtn(page)).toBeFocused();
    await expect(sheet(page)).toHaveAttribute('aria-modal', 'true');
    await okBtn(page).click();
    await expect(sheet(page)).toHaveCount(0);

    await record(page, 1, { song: null });
    await expect(sheet(page)).toBeVisible();
    await expect(ready(page)).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(sheet(page)).toHaveCount(0);

    await record(page, 1, { song: null });
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);

    await record(page, 1, { song: null });
    await expect(sheet(page)).toBeVisible();
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    expect(await sheetCount(page)).toBe(4);   // 1回の記録で1枚
  });

  test('目標に届いてカードがあれば、ボタンから スタンプを押しに行ける。押したあとは やったね！だけ', async ({ page }) => {
    await seed(page, withCard());
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await record(page, 10);
    await expect(sheet(page).getByRole('button', { name: 'あとで' })).toBeVisible();
    await expect(okBtn(page)).toHaveCount(0);
    await stampBtn(page).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('#view-stamp')).toBeVisible();
    await page.locator('.sb-press').last().click();
    await expect(page.locator('.sb-cell--done')).toHaveCount(1);

    await page.click('.nav-btn[data-nav="home"]');
    await record(page, 1, { song: null });
    await expect(okBtn(page)).toBeVisible();
    await expect(stampBtn(page)).toHaveCount(0);
  });

  test('「あとで」は ホームに残る', async ({ page }) => {
    await seed(page, withCard());
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await record(page, 10);
    await closeReward(page);
    await expect(page.locator('#view-home')).toBeVisible();
  });

  for (const [name, state, count] of [
    ['カードが無い', makeState(), 10],
    ['目標に届かない', withCard(), 3],
  ]) {
    test(`${name}ときは やったね！だけ`, async ({ page }) => {
      await seed(page, state);
      await fixRandom(page, 0.999);
      await gotoHome(page);
      await record(page, count);
      await expect(okBtn(page)).toBeVisible();
      await expect(sheet(page).locator('button')).toHaveCount(1);
    });
  }

  test('お休み券で連続を守った記録は、同じ1枚に バッジ2つと並ぶ', async ({ page }) => {
    await seed(page, makeState({
      streak: { current: 1, best: 1, lastPracticeDate: ymd(2), freezes: 1 },
      sessions: [{ ...session(2), songs: ['あ', 'い', 'う', 'え'].map((name) => ({ name, count: 1 })), totalCount: 4 }],
    }));
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await expectStreak(page, undefined, 1);
    await record(page, 3);
    await expect(item(page, 'freeze')).toHaveText('🎫 おやすみけんで れんぞくを まもったよ');
    await expect(badges(page)).toHaveText([/また れんしゅうしたね/, /いろいろな きょく/]);
    expect((await readLocal(page)).streak.freezes).toBe(0);
  });

  test('同じ内容で記録し直しても祝わず「きろくを なおしたよ」だけで、自動で消える（#396）', async ({ page }) => {
    await seed(page, makeState({ badges: ['first_practice'], sessions: [session(0)] }));
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await record(page, 0, { song: null });   // 当日ぶんで復元された内容のまま送信
    const coin = page.locator('#coinPopup');
    await expect(coin).toHaveClass(/coin-popup--show/);
    await expect(page.locator('#coinPopupLabel')).toHaveText('きろくを なおしたよ');
    await expect(page.locator('#coinPopupAmount')).toHaveText('');
    await expect(coin).toBeHidden({ timeout: 5000 });
    expect(await sheetCount(page)).toBe(0);
  });

  test('1枚の画面が読めなくても「コイン ゲット！」は出る', async ({ page }) => {
    await page.route(/\/js\/reward-view\.js/, (route) => route.abort());
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await record(page, 3);
    await expect(page.locator('#coinPopup')).toHaveClass(/coin-popup--show/);
    await expect(page.locator('#coinPopupLabel')).toHaveText('コイン ゲット！');
    await expect(page.locator('#coinPopupAmount')).toHaveText('+3');
    await expect(sheet(page)).toHaveCount(0);
  });
});

test.describe('出た直後の連打', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fixRandom(page, 0.999);
  });

  test('出た瞬間の指のタップは、ボタンにも背景にも効かない', async ({ page }) => {
    // 出た瞬間をページ内で叩く（detail が 1 以上なのが指やマウス）
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) {
        if (n.id !== 'rewardSheet') continue;
        for (const t of [n.querySelector('.settings-overlay__backdrop'), n.querySelector('button')]) {
          t.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        }
        window.__tapped = true;
      }
    }).observe(document.body, { childList: true })));
    await gotoHome(page);
    await record(page, 1);
    await expect.poll(() => page.evaluate(() => window.__tapped)).toBe(true);
    await expect(sheet(page)).toBeVisible();
  });

  test('キーボードの Enter は、出てすぐでも効く', async ({ page }) => {
    await gotoHome(page);
    await record(page, 1);
    await expect(okBtn(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toHaveCount(0);
  });
});

test.describe('バッジのお知らせ', () => {
  test('続けて獲得したバッジは、前のものを置き換えず順に出る（#428）', async ({ page }) => {
    await gotoHome(page);
    await badgeName(page).evaluate((el) => {
      window.__names = [];
      new MutationObserver(() => window.__names.push([el.textContent, performance.now()])).observe(el, { childList: true });
    });
    // 画面の操作では2回の獲得を同じ2秒に重ねられないので、アプリと同じモジュールを直接2回呼ぶ
    await page.evaluate(async () => {
      const { showBadgePopup } = await import('/js/popups.js');
      showBadgePopup([{ icon: '1', name: 'ひとつめ' }]);
      showBadgePopup([{ icon: '2', name: 'ふたつめ' }]);
    });
    await expect(badgeName(page)).toHaveText('ふたつめ', { timeout: 6000 });
    const names = await page.evaluate(() => window.__names);
    expect(names.map(([n]) => n)).toEqual(['ひとつめ', 'ふたつめ']);
    expect(names[1][1] - names[0][1]).toBeGreaterThan(2000);   // 1枚目も読める長さで出ている
  });

  // 記録のあとは1枚にまとめるので、お知らせはアプリと同じモジュールを直接呼んで確かめる
  const notify = (page, names) => page.evaluate(async (list) => {
    const { showBadgePopup } = await import('/js/popups.js');
    showBadgePopup(list.map((name) => ({ icon: '🌱', name })));
  }, names);

  test('バッジが3つ以上なら、2つ目以降を1枚にまとめて出す（#400）', async ({ page }) => {
    await gotoHome(page);
    await notify(page, ['ひとつめ', 'ふたつめ', 'みっつめ']);
    await expect(badgeName(page)).toHaveText('ひとつめ');
    await expect(badgeName(page)).toHaveText('ふたつめ・みっつめ', { timeout: 6000 });
    await expect(badge(page)).toBeHidden({ timeout: 5000 });   // まとめた後は続かない
  });

  test('ポップアップはタップで次へ送れる（#400）', async ({ page }) => {
    await gotoHome(page);
    await notify(page, ['ひとつめ']);
    await expect(badge(page)).toHaveClass(/coin-popup--show/);
    await badge(page).click();
    await expect(badge(page)).toBeHidden({ timeout: 1000 });   // 自然に消えるのは2.2秒後
  });

  test('条件を満たしているバッジは、起動した時点で一覧に付いている', async ({ page }) => {
    // 足したばかりのバッジ（記録10日）を、バッジ未取得のまま持っている端末
    await seed(page, makeState({ sessions: Array.from({ length: 10 }, (_, i) => session(i + 2, 1)) }));
    await gotoHome(page);
    await page.click('.nav-btn[data-nav="badges"]');
    const tile = page.locator('#badgeGrid .badge-card').filter({ hasText: 'きろく 10にち' });
    await expect(tile).not.toHaveClass(/badge-card--locked/);
    await expect(badge(page)).toBeHidden();   // 起動時は告知しない
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('piano-pet')).badges)).toContain('days_10');
  });

  // transition:none では transitionend が来ない。保険タイマーが無いと hidden へ戻らず、連鎖も止まる
  test('reduced-motion でも2枚が順に出て、最後は隠れる', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoHome(page);
    await page.evaluate(async () => {
      const { showBadgePopup } = await import('/js/popups.js');
      showBadgePopup([{ icon: '1', name: 'ひとつめ' }, { icon: '2', name: 'ふたつめ' }]);
    });
    await expect(badgeName(page)).toHaveText('ふたつめ', { timeout: 6000 });
    await expect(badge(page)).toBeHidden({ timeout: 6000 });
  });
});

test.describe('動画とごほうびの順番（#400）', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', '動画の再生は Chromium のみで確認する（clip.spec.js）');
  // 節目にならない通常の記録・抽選は必ず当たり
  test.beforeEach(async ({ page }) => {
    await countSheets(page);
    await seed(page, makeState({
      pet: { xp: 8, coins: 8 },
      streak: { current: 1, best: 1, lastPracticeDate: ymd(1) },
      badges: ['first_practice', 'practice_again', 'week_3', 'song_days_3'],   // 今日の記録で「7にちで 3にち」「同じ曲 3にち」が付くと節目になる
      sessions: [session(3, 4), session(1, 4)],
    }));
    await fixRandom(page, 0);
    await gotoHome(page);
  });

  const video = (page) => page.locator('#catVideo');

  test('動画のあいだは出さず、スキップすると出る', async ({ page }) => {
    await record(page, 3);
    await expect(video(page)).toHaveClass(/cat-video--show/);
    await page.waitForTimeout(500);   // 「出ない」ことの証拠時間
    await expect(sheet(page)).toHaveCount(0);
    await video(page).click();
    await expect(sheet(page)).toBeVisible();
  });

  test('動画中に画面を移ったら、移った先にはかぶせず、ホームに戻ったときに出す', async ({ page }) => {
    await record(page, 3);
    await expect(video(page)).toHaveClass(/cat-video--show/);
    await page.click('.nav-btn[data-nav="history"]');
    await expect(page.locator('body')).not.toHaveClass(/cat-clip-playing/);
    await page.waitForTimeout(500);
    await expect(sheet(page)).toHaveCount(0);
    expect(await page.locator('#coinPopup').isHidden()).toBe(true);   // 自然に消えるので、待たずに見る
    await page.click('.nav-btn[data-nav="home"]');
    await expect(sheet(page)).toBeVisible();
    await expect(item(page, 'coins')).toHaveText('🪙 +3 コイン');
  });

  test('動画中にもう一度記録すると、あとの動画のあとに2回ぶんが1枚で出る', async ({ page }) => {
    await record(page, 1);
    await expect(video(page)).toHaveClass(/cat-video--show/);
    await record(page, 2, { song: null });
    await expect(video(page)).toHaveClass(/cat-video--show/);
    await page.waitForTimeout(500);
    await expect(sheet(page)).toHaveCount(0);
    await video(page).click();
    await expect(item(page, 'coins')).toHaveText('🪙 +3 コイン');
    expect(await sheetCount(page)).toBe(1);
  });
});

test.describe('動画のあいだの操作と ごほうび', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', '動画の再生は Chromium のみで確認する（clip.spec.js）');
  test.beforeEach(async ({ page }) => {
    await countSheets(page);
    await seed(page, makeState({
      pet: { xp: 8, coins: 8 },
      streak: { current: 1, best: 1, lastPracticeDate: ymd(1) },
      badges: ['first_practice', 'practice_again', 'week_3', 'song_days_3'],
      sessions: [session(3, 4), session(1, 4)],
    }));
    await fixRandom(page, 0);
    await gotoHome(page);
  });

  const video = (page) => page.locator('#catVideo');
  const playing = (page) => expect(video(page)).toHaveClass(/cat-video--show/);
  // ダイアログの背景が動画を覆うので、クリックでなくイベントで飛ばす
  const endVideo = async (page) => {
    await video(page).dispatchEvent('click');
    await expect(page.locator('body')).not.toHaveClass(/cat-clip-playing/);
  };

  for (const [name, open, overlay] of [
    ['じぶんの アイコン', '#view-home .child-avatar', '#avatarOverlay'],
    ['おうちのひと', '#settingsToggle', '#settingsOverlay'],
    ['ねこの なまえ', '#petName', '#petOverlay'],
  ]) {
    test(`「${name}」を開いている間は割り込まず、閉じたら1枚だけ出る`, async ({ page }) => {
      await record(page, 3);
      await playing(page);
      await page.click(open);
      await expect(page.locator(overlay)).toBeVisible();
      await endVideo(page);
      await page.waitForTimeout(500);   // 「出ない」ことの証拠時間
      await expect(sheet(page)).toHaveCount(0);
      expect(await page.evaluate((sel) => document.querySelector(sel).contains(document.activeElement), overlay)).toBe(true);

      await page.keyboard.press('Escape');
      await expect(page.locator(overlay)).toBeHidden();
      await expect(item(page, 'coins')).toHaveText('🪙 +3 コイン');
      expect(await sheetCount(page)).toBe(1);
    });
  }

  // 動画の途中で きろく へ移り、ためた状態にする
  async function holdAndOpenToday(page) {
    await record(page, 3);
    await playing(page);
    await page.click('.nav-btn[data-nav="history"]');
    await expect(page.locator('body')).not.toHaveClass(/cat-clip-playing/);
    const today = page.locator(`.history-card[data-date="${ymd()}"]`);
    await openHistoryCard(today);
    return today;
  }
  const expectNothing = async (page) => {
    await page.click('.nav-btn[data-nav="home"]');
    await page.waitForTimeout(500);
    await expect(sheet(page)).toHaveCount(0);
    expect(await sheetCount(page)).toBe(0);
  };

  test('ためている間に記録を消したら、消えたぶんは祝わない', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    const today = await holdAndOpenToday(page);
    await today.locator('[data-action="delete-session"]').click();
    await expectNothing(page);
  });

  test('ためている間に「なおす」で直したら、古いぶんは祝わない', async ({ page }) => {
    const today = await holdAndOpenToday(page);
    await today.locator('[data-action="edit-session"]').click();
    await page.click('#undoStampBtn');
    await page.click('#recordSubmitBtn');
    await expect(page.locator('#view-history')).toBeVisible();
    await expectNothing(page);
  });

  test('動画中に同じ日を減らして送り直したら、「きろくを なおしたよ」だけ', async ({ page }) => {
    await record(page, 3);
    await playing(page);
    await page.click('#goRecordBtn');
    await page.click('#undoStampBtn');
    await page.click('#recordSubmitBtn');
    await expect(page.locator('#coinPopupLabel')).toHaveText('きろくを なおしたよ');
    await expect(sheet(page)).toHaveCount(0);
    expect(await sheetCount(page)).toBe(0);
  });
});

// test.use({ reducedMotion }) は効かないので emulateMedia で指定する
test.describe('prefers-reduced-motion', () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  test('ハンコに短い手応え（色の変化）が、いま押したマスにだけ残る', async ({ page }) => {
    await seed(page, makeState({ sessions: [session(5)] }));
    await page.goto('/#/record');
    await expect(page.locator('#stampCard')).toBeVisible({ timeout: 10000 });
    await page.click('#stampCard');
    await page.click('#stampCard');
    const anims = await page.locator('.stamp-cell.is-filled').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
    expect(anims).toEqual(['none', 'stamp-fade']);   // 全マスだと押すたびにカード全体が点滅する
  });
});
