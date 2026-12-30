import { test, expect, ymd, session, makeState, seed, readLocal, fixRandom, gotoHome, record, openParent, addSong } from './helpers.js';

// ホームの整理と おかえり（#463）
const WELCOME = 'まってたよ！ 1かい きかせて';
const msg = (page) => page.locator('#welcomeMsg');
const shown = /coin-popup--show/;
const lastDay = (back, extra = {}) => makeState({
  streak: { current: 1, best: 1, lastPracticeDate: ymd(back) },
  badges: ['first_practice'],
  sessions: [session(back)],
  ...extra,
});
// おかえりのポップアップが一度でも出たかを覚えておく
// ホームは HTML だけでも見えるので、「出ない」は描画が済んでから確かめる
const rendered = (page) => expect(page.locator('#statDays')).not.toBeEmpty();
const watchWelcome = (page) => page.addInitScript(() => {
  document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('welcomePopup');
    new MutationObserver(() => { if (!el.hidden) window.__welcomed = true; }).observe(el, { attributes: true });
  });
});
const welcomed = (page) => page.evaluate(() => !!window.__welcomed);

test.beforeEach(({ page }) => fixRandom(page, 0.999));

test.describe('おかえり', () => {
  test('空白2日では出ない（戻った記録でも おかえりは出ない）', async ({ page }) => {
    await watchWelcome(page);
    await seed(page, lastDay(3));
    await gotoHome(page);
    await rendered(page);
    await expect(msg(page)).toBeHidden();
    await record(page, 1);
    await expect(page.locator('#coinPopup')).toHaveClass(shown, { timeout: 15000 });
    expect(await welcomed(page)).toBe(false);
  });

  test('空白3日で出て、戻った日の最初の記録だけ おかえり。コインは足さない @compat', async ({ page }) => {
    await watchWelcome(page);
    await seed(page, lastDay(4));
    await gotoHome(page);
    await expect(msg(page)).toHaveText(WELCOME);

    await record(page, 1);
    await expect(msg(page)).toBeHidden();
    await expect(page.locator('#welcomePopup')).toHaveClass(shown, { timeout: 15000 });
    await expect(page.locator('#welcomePopup')).toContainText('おかえり！ また きけて うれしいな');
    await expect(page.locator('#coinPopup')).toBeHidden();   // おかえりが最初
    await expect(page.locator('#coinPopupAmount')).toHaveText('+1');
    await expect(page.locator('#statCoins')).toHaveText('1');

    // 同じ日の2回目
    await page.reload();
    await expect(msg(page)).toBeHidden();
    await record(page, 2, { song: null });
    await expect(page.locator('#coinPopup')).toHaveClass(shown, { timeout: 15000 });
    expect(await welcomed(page)).toBe(false);
  });

  test('戻った日の記録は抽選に外れても動画。見終わってから おかえり', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', '動画の再生は Chromium のみで確認する（clip.spec.js）');
    await seed(page, lastDay(4));
    await gotoHome(page);
    await record(page, 1);
    await expect(page.locator('#catVideo')).toHaveClass(/cat-video--show/);
    await expect(page.locator('#welcomePopup')).toBeHidden();
    await page.locator('#catVideo').click();
    await expect(page.locator('#welcomePopup')).toHaveClass(shown);
  });

  test('今日の記録があれば、前があいていても出ない', async ({ page }) => {
    await seed(page, lastDay(0, { sessions: [session(0), session(10)] }));
    await gotoHome(page);
    await rendered(page);
    await expect(msg(page)).toBeHidden();
  });

  test('過去日の後追いでは おかえりを出さず、ホームの言葉は残る', async ({ page }) => {
    await watchWelcome(page);
    await seed(page, lastDay(10));
    await gotoHome(page);
    await page.click('#goRecordBtn');
    await openParent(page);
    await page.fill('#recordDate', ymd(5));
    await addSong(page, 'ちょうちょ');
    await page.click('#stampCard');
    await page.click('#recordSubmitBtn');
    await expect(page.locator('#coinPopup')).toHaveClass(shown, { timeout: 15000 });
    expect(await welcomed(page)).toBe(false);
    await expect(msg(page)).toHaveText(WELCOME);   // 最後の記録は5日前
    expect((await readLocal(page)).sessions).toHaveLength(2);
  });

  test('記録なし・先の日付の記録では出ない', async ({ page }) => {
    await gotoHome(page);
    await expect(page.locator('#statDays')).toHaveText('きょうが はじめての ひ');
    await expect(msg(page)).toBeHidden();
    await page.evaluate((s) => localStorage.setItem('piano-pet', JSON.stringify(s)), lastDay(10, { sessions: [session(10), session(-2)] }));
    await page.reload();
    await expect(page.locator('#statDays')).toHaveText('いっしょに ひいた ひ 2にち');
    await expect(msg(page)).toBeHidden();
  });

  test('開いたまま日付をまたいで戻ると、今日の状態に直る', async ({ page }) => {
    const noon = new Date(); noon.setHours(12, 0, 0, 0);
    await page.clock.install({ time: noon });
    await seed(page, lastDay(3));
    await gotoHome(page);
    await rendered(page);
    await expect(msg(page)).toBeHidden();
    await page.clock.setSystemTime(noon.getTime() + 86400000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(msg(page)).toHaveText(WELCOME);
  });
});

test.describe('ホーム', () => {
  test('ねこの名前を押すと レベルと なかよし。Esc と背景で閉じる @compat', async ({ page }) => {
    await seed(page, makeState({ pet: { xp: 25, affinity: 7 } }));
    await gotoHome(page);
    const name = page.locator('#petName');
    expect((await name.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await name.focus();   // WebKit はクリックではボタンにフォーカスしないので、戻り先はキー操作で確かめる
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'きーちゃん' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#statLevel')).toHaveText('2');
    await expect(page.locator('#statXpbar')).toHaveAttribute('aria-valuenow', '17');
    await expect(page.locator('#statToNext')).toHaveText('あと 25 かい で レベルアップ');
    await expect(page.locator('#statBondLevel')).toHaveText('3');
    await expect(page.locator('#statAffinity')).toHaveText('7');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(name).toBeFocused();
    await name.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();
  });

  test('つぎの おたのしみ：近いバッジを押すとバッジ画面へ', async ({ page }) => {
    await seed(page, makeState({ sessions: Array.from({ length: 9 }, (_, i) => session(i + 1, 10)) }));
    await gotoHome(page);
    await expect(page.locator('#nextTreatLabel')).toContainText('バッジまで あと 1にち');
    await expect(page.locator('#nextTreatText')).toHaveText('きろく 10にち');
    await page.click('#nextTreat');
    await expect(page.locator('#view-badges')).toBeVisible();
    await expect(page.locator('.badge-soon__item').first()).toContainText('きろく 10にち');
  });

  test('つぎの おたのしみが何も無ければ出さず、読めなくても静かに出さない', async ({ page }) => {
    await gotoHome(page);
    await expect(page.locator('#nextTreat')).toHaveAttribute('data-go', '');   // 読込が済んで、空
    await expect(page.locator('#nextTreat')).toBeHidden();
    await page.route(/\/js\/home-view\.js/, (route) => route.abort());
    await page.evaluate((s) => localStorage.setItem('piano-pet', JSON.stringify(s)), lastDay(1));
    const failed = page.waitForEvent('requestfailed', (req) => req.url().includes('/js/home-view.js'));
    await page.reload();
    await failed;
    await expect(page.locator('#statDays')).toHaveText('いっしょに ひいた ひ 1にち');
    await expect(page.locator('#nextTreat')).toBeHidden();
  });

  test('バッジの目標が無ければ、スタンプの進捗を出す', async ({ page }) => {
    await seed(page, makeState({ pet: { stampBook: { card: { id: 1, startDate: ymd(), size: 7, reward: 'アイス', emoji: '🍦' } } } }));
    await gotoHome(page);
    await expect(page.locator('#nextTreatText')).toHaveText('🐾 スタンプ 0/7 ・ 🍦 アイス');
    await page.click('#nextTreat');
    await expect(page.locator('#view-stamp')).toBeVisible();
  });

  test('ねこの名前の読込中に別の画面へ移ったら、ダイアログを開かない', async ({ page }) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route(/\/js\/home-view\.js/, async (route) => { await gate; await route.continue(); });
    await seed(page, lastDay(1));
    await gotoHome(page);
    await rendered(page);
    await page.click('#petName');
    await page.click('.nav-btn[data-nav="history"]');
    await expect(page.locator('#view-history')).toBeVisible();
    release();
    await expect(page.locator('#nextTreat')).toHaveAttribute('data-go', 'badges');   // 読込が済んだ
    await expect(page.locator('#petOverlay')).toBeHidden();
  });

  test('きせかえ中は猫を縮めない', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 740 });
    await gotoHome(page);
    await rendered(page);
    const width = async () => (await page.locator('#catStage .cat').boundingBox()).width;
    const before = await width();
    await page.click('#dressupToggle');
    await expect(page.locator('#catStage')).toHaveClass(/cat-stage--editing/);
    expect(await width()).toBeGreaterThan(before + 50);
  });

  const tallest = () => makeState({
    pet: { childName: 'あいうえおかきくけこさし', coins: 99999, lessonDates: [ymd()], stampBook: { card: { id: 1, startDate: ymd(20), size: 60, reward: 'あ'.repeat(20), emoji: '🎡' } } },
    streak: { current: 1, best: 1, lastPracticeDate: ymd(10) },
    sessions: [session(10, 10)],
  });

  for (const [width, height] of [[412, 740], [320, 568]]) {
    test(`いちばん高い状態でも ${width}x${height} で崩れない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seed(page, tallest());
      await gotoHome(page);
      await expect(msg(page)).toBeVisible();
      await expect(page.locator('#statLessonToday')).toBeVisible();
      await expect(page.locator('#nextTreat')).toBeVisible();
      const overflow = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - innerWidth,
        y: document.documentElement.scrollHeight - innerHeight,
      }));
      expect(overflow.x).toBeLessThanOrEqual(0);
      expect(await page.locator('#nextTreat').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
      for (const id of ['#soundToggle', '#settingsToggle', '#dressupToggle', '#photoBtn', '#petName', '#nextTreat']) {
        const box = await page.locator(id).boundingBox();
        expect(Math.min(box.width, box.height), id).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width, id).toBeLessThanOrEqual(width);
      }
      if (width === 412) {
        expect(overflow.y).toBeLessThanOrEqual(0);
        expect((await page.locator('#catStage .cat').boundingBox()).height).toBeGreaterThanOrEqual(200);
        const treat = await page.locator('#nextTreat').boundingBox();
        const btn = await page.locator('#goRecordBtn').boundingBox();
        expect(treat.y + treat.height).toBeLessThanOrEqual(btn.y);
      }
    });
  }
});
