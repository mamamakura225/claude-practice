import { test, expect, session, makeState, seed, readLocal, fixRandom, ymd, openParent } from './helpers.js';
import { SHOP_ITEMS } from '../js/shop.js';

// iPad（幅700px以上・高さ500px以上）はホームと記録を2列にする。それ以外は1列のまま。
const SONGS = ['かえるのうた', 'きらきらぼし', 'ちょうちょう', 'メリーさんの ひつじ', 'よろこびのうた', 'ぶんぶんぶん',
  'チェルニー百番練習曲の とても ながい なまえの きょく', 'むすんでひらいて'];

async function open(page, [width, height], hash = '') {
  await page.setViewportSize({ width, height });
  await seed(page, makeState({
    pet: { coins: 200, equippedItems: ['ribbon'] },
    inventory: ['ribbon', 'cushion'],
    sessions: SONGS.map((name, i) => session(SONGS.length - i, 2, name)),
    badges: ['first_practice', 'practice_again'],
  }));
  await page.goto(`/${hash}`);
  await expect(page.locator(hash ? '#stampCard .stamp-cell' : '#nextTreat[data-go]').first()).toBeVisible({ timeout: 10000 });
}

// 表示中の要素の重なり（組の名前）・横のはみ出し・縦のスクロール量と、各要素の矩形
const measure = (page, selectors) => page.evaluate((sels) => {
  const boxes = sels.map((s) => [s, document.querySelector(s)?.getBoundingClientRect()]).filter(([, r]) => r?.width);
  const overlaps = [];
  boxes.forEach(([a, p], i) => boxes.slice(i + 1).forEach(([b, q]) => {
    if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) overlaps.push(`${a} × ${b}`);
  }));
  const root = document.documentElement;
  return {
    // 猫の画像の下の余白へ名前を寄せている（きせかえ中でなければ重なってよい）
    overlaps: overlaps.filter((o) => o !== '#catStage .cat × #petName'),
    outside: boxes.filter(([, r]) => r.left < 0 || r.right > root.clientWidth).map(([s]) => s),
    scroll: [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight],
    box: Object.fromEntries(boxes.map(([s, r]) => [s, { left: r.left, right: r.right, top: r.top, bottom: r.bottom }])),
  };
}, selectors);

const HOME = ['#view-home .app-header', '#catStage .cat', '#petName', '#dressupToggle', '#photoBtn', '#dressupPanel', '#stylePicker',
  '#goalBlock', '#statDays', '#nextTreat', '#goRecordBtn', '.bottom-nav'];
const RECORD = ['#view-record .app-header', '#recordParent', '#songChips', '#stampCard', '.stamp-progress', '#batchMode',
  '#undoStampBtn', '#recordSubmitBtn', '.bottom-nav'];

test.describe('iPad の2列', () => {
  test.beforeEach(({ page }) => fixRandom(page, 0.999));

  for (const size of [[1024, 768], [768, 1024]]) {
    test(`${size.join('x')} ホームは左に猫、右に目標と記録ボタン。スクロールなし`, async ({ page }) => {
      await open(page, size);
      const r = await measure(page, HOME);
      expect([r.overlaps, r.outside, r.scroll]).toEqual([[], [], [0, 0]]);
      for (const right of ['#goalBlock', '#statDays', '#nextTreat', '#goRecordBtn']) {
        expect(r.box[right].left).toBeGreaterThan(r.box['#catStage .cat'].right);
      }

      await page.click('#dressupToggle');
      await expect(page.locator('#dressupPanel .own-tile')).toHaveCount(2);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const d = await measure(page, HOME);
      expect([d.overlaps, d.outside, d.scroll[0]]).toEqual([[], [], 0]);
      expect(d.box['#dressupPanel'].left).toBeGreaterThan(d.box['#catStage .cat'].right);
    });

    test(`${size.join('x')} 記録は左に曲えらび、右にスタンプと送信。曲8件でスクロールなし`, async ({ page }) => {
      await open(page, size, '#/record');
      const r = await measure(page, RECORD);
      expect([r.overlaps, r.outside, r.scroll]).toEqual([[], [], [0, 0]]);
      for (const right of ['#stampCard', '#undoStampBtn', '#recordSubmitBtn']) {
        expect(r.box[right].left).toBeGreaterThan(r.box['#songChips'].right);
      }
      expect(r.box['#recordSubmitBtn'].top).toBeGreaterThan(r.box['#stampCard'].bottom);

      await openParent(page);
      const p = await measure(page, RECORD);
      expect([p.overlaps, p.outside, p.scroll[0]]).toEqual([[], [], 0]);
      await page.click('#modeBatchBtn');
      await expect(page.locator('.batch-row')).toHaveCount(3);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));   // 下の段は固定なので末尾で見る
      const b = await measure(page, RECORD);
      expect([b.overlaps, b.outside, b.scroll[0]]).toEqual([[], [], 0]);
    });
  }

  for (const size of [[1024, 768], [768, 1024]]) {
    test(`${size.join('x')} きせかえ中に まえ／うしろ を開いても、猫と「できた！」は動かない`, async ({ page }) => {
      await page.setViewportSize({ width: size[0], height: size[1] });
      const scene = SHOP_ITEMS.filter((it) => it.slot === 'scene').map((it) => it.id);
      const worn = [...new Map(SHOP_ITEMS.filter((it) => it.slot !== 'scene').map((it) => [it.slot, it.id])).values()];
      expect(worn).toHaveLength(4);
      await seed(page, makeState({ pet: { equippedItems: worn, placedItems: scene }, inventory: [...worn, ...scene] }));
      await page.goto('/');
      await page.click('#dressupToggle');
      await expect(page.locator('#dressupPanel .own-tile')).toHaveCount(worn.length + scene.length);
      const rects = () => page.evaluate(() => ['#catStage .cat', '#dressupToggle'].map((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [r.x + window.scrollX, r.y + window.scrollY, r.width, r.height].map(Math.round);
      }));
      const before = await rects();
      await page.click('.layer-panel__summary');
      await expect(page.locator('.layer-panel__chip')).toHaveCount(worn.length + scene.length);
      expect(await rects()).toEqual(before);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const open = await measure(page, HOME);
      expect([open.overlaps, open.outside, open.scroll[0]]).toEqual([[], [], 0]);
    });
  }

  test('844x390（スマホの横向き）で、曲を選んでハンコを押して記録できる', async ({ page }) => {
    await open(page, [844, 390], '#/record');
    await page.locator('.song-chip').first().click();
    await page.click('#stampCard');
    await page.click('#recordSubmitBtn');
    await expect(page.locator('#view-home')).toBeVisible();
    expect((await readLocal(page)).sessions.find((s) => s.date === ymd()).totalCount).toBe(1);
  });

  // 高さ500px未満（スマホの横向き）も1列
  for (const size of [[412, 740], [699, 1000], [844, 390], [932, 430]]) {
    test(`${size.join('x')} は1列のまま`, async ({ page }) => {
      await open(page, size);
      const home = await measure(page, HOME);
      expect(home.box['#goalBlock'].top).toBeGreaterThan(home.box['#catStage .cat'].bottom);
      await page.click('#goRecordBtn');
      await expect(page.locator('#stampCard .stamp-cell').first()).toBeVisible();
      const rec = await measure(page, RECORD);
      expect(rec.box['#stampCard'].top).toBeGreaterThan(rec.box['#songChips'].bottom);
    });
  }
});
