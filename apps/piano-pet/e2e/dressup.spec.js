import { test, expect, makeState, seed, readLocal, fixRandom, gotoHome } from './helpers.js';
import { SHOP_ITEMS } from '../js/shop.js';

// きせかえ：衣装のドラッグ（#168）・ピンチ拡縮（#205）・まえ／うしろ（#270）
test.describe('きせかえ 自由配置', () => {
  const ribbon = (page, layer = '') => page.locator(`#catStage ${layer} .cat__item[data-item="ribbon"]`);
  const layoutOf = async (page) => (await readLocal(page)).pet.itemLayout?.ribbon;

  // リボン(neck)を装備済みで編集モードに入る
  async function startEditing(page, pet = {}) {
    await seed(page, makeState({ pet: { equippedItems: ['ribbon'], itemLayout: {}, ...pet }, inventory: ['ribbon'] }));
    await gotoHome(page);
    await page.click('#dressupToggle');
    await expect(page.locator('#catStage')).toHaveClass(/cat-stage--editing/);
  }

  // ステージの (x, y) 割合の位置へドラッグする
  async function dragTo(page, x, y) {
    await page.locator('#catStage .cat').scrollIntoViewIfNeeded();   // パネル操作でスクロールしていることがある
    const stage = await page.locator('#catStage .cat').boundingBox();
    const box = await ribbon(page).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * x, stage.y + stage.height * y, { steps: 8 });
    await page.mouse.up();
  }

  test('ドラッグした位置が itemLayout に記録され、既定の位置の近くでも吸着しない', { tag: '@compat' }, async ({ page }) => {
    await startEditing(page);
    await dragTo(page, 0.2, 0.2);
    const layout = await layoutOf(page);
    expect(layout.x_pct).toBeLessThan(40);
    expect(layout.y_pct).toBeLessThan(40);

    await dragTo(page, 0.5, 0.5);   // 首の既定位置（≒中央）の至近（位置スナップは廃止・#214）
    const back = await layoutOf(page);
    expect(back.x_pct).toBeGreaterThan(40);
    expect(back.x_pct).toBeLessThan(60);
  });

  // 2本指の入力は mouse で出せないので PointerEvent を直接撃つ（#325）
  test('ピンチ: 小さな揺れでは変わらず、超えた所から飛ばずに拡縮し、元の大きさに吸着、0.3〜3倍に収まる', async ({ page }) => {
    await startEditing(page);
    const scales = await page.evaluate(() => {
      const item = () => document.querySelector('#catStage .cat__item[data-item="ribbon"]');
      const box = item().getBoundingClientRect();
      const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
      const fire = (type, pointerId, dx) => item().dispatchEvent(new PointerEvent(type, {
        pointerId, clientX: cx + dx, clientY: cy, bubbles: true, cancelable: true,
      }));
      fire('pointerdown', 1, 0);
      fire('pointerdown', 2, 100);
      const at = (dx) => { fire('pointermove', 2, dx); return Number(item().dataset.scale); };
      const seen = { start: Number(item().dataset.scale), inDeadzone: at(109), justOver: at(111), twice: at(222), nearBase: at(114), max: at(2000), min: at(10) };
      fire('pointerup', 2, 10);
      fire('pointerup', 1, 0);
      return seen;
    });
    // 基準は首 0.8。デッドゾーン（10px）を超えた時点で基準を取り直すので、そこではまだ 0.8
    expect(scales).toEqual({ start: 0.8, inDeadzone: 0.8, justOver: 0.8, twice: 1.6, nearBase: 0.8, max: 3, min: 0.3 });
    const layout = await layoutOf(page);
    expect(layout.scale).toBe(0.3);
    expect(layout).toMatchObject({ x_pct: 50, y_pct: 50 });   // ピンチでは動かない
  });

  test('パネルでうしろへ送ると背面レイヤーに移り、ドラッグ後も layer が残る', async ({ page }) => {
    await startEditing(page);
    await page.click('#dressupPanel summary');   // まえ／うしろ は たたんである
    const chip = page.locator('#dressupPanel .layer-panel__chip[data-item="ribbon"]');
    await expect(chip).toHaveAttribute('data-layer', 'front');
    // 編集中は本体が半透明＝うしろへ送ったアイテムが透けて見える
    await expect(page.locator('#catStage .cat__body')).toHaveCSS('opacity', '0.55');
    await expect(ribbon(page, '.cat__front')).toHaveCount(1);

    await chip.click();
    await expect(ribbon(page, '.cat__scene--back')).toHaveCount(1);
    await expect(ribbon(page, '.cat__front')).toHaveCount(0);
    expect((await layoutOf(page)).layer).toBe('back');

    await dragTo(page, 0.3, 0.3);
    const moved = await layoutOf(page);
    expect(moved.layer).toBe('back');
    expect(moved.x_pct).toBeLessThan(45);

    await page.click('#dressupToggle');
    await expect(page.locator('#dressupPanel')).toBeHidden();
    await expect(page.locator('#catStage .cat__body')).toHaveCSS('opacity', '1');

    await page.reload();   // 起動時の描画にも保存した layer が効く
    await expect(ribbon(page, '.cat__scene--back')).toHaveCount(1);
    await expect(ribbon(page, '.cat__front')).toHaveCount(0);
  });

  // クラウド doc 由来の equippedItems に細工した文字列が入っていても、属性へ生で埋めない（#312）
  test('細工した equippedItems はレイヤーパネルに描画されず、スクリプトも走らない', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await startEditing(page, { equippedItems: ['ribbon', 'x" onmouseover="window.__pwned=1'] });
    await expect(page.locator('#dressupPanel .layer-panel__chip')).toHaveCount(1);
    await expect(page.locator('#dressupPanel .layer-panel__chip[data-item="ribbon"]')).toHaveCount(1);
    await expect(page.locator('#dressupPanel .own-tile')).toHaveCount(1);
    expect(await page.locator('#dressupPanel *[onmouseover]').count()).toBe(0);
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('編集モード中は猫タップで なで演出（喜び/しっぽふり）が出ない', async ({ page }) => {
    await fixRandom(page, 0.999);
    await startEditing(page);
    await page.click('#catStage');
    // クラスはタップと同時に付く。not.toHaveClass は剥がれる（1.2秒）まで待って通ってしまうので瞬間値で見る
    expect(await page.locator('#catStage .cat').getAttribute('class')).not.toMatch(/cat--(happy|wiggle)/);
  });
});

// 持ち物を実物の絵で並べ、その場で着脱する（#465）
test.describe('きせかえ 持ち物', () => {
  const tile = (page, id) => page.locator(`#dressupPanel .own-tile[data-item="${id}"]`);
  const worn = (page, id) => page.locator(`#catStage .cat__item[data-item="${id}"]`);
  const inventory = ['ribbon', 'bowtie', 'hat', 'yarnBall'];

  async function startEditing(page, pet = {}) {
    await seed(page, makeState({ pet: { equippedItems: ['ribbon'], ...pet }, inventory }));
    await gotoHome(page);
    await page.click('#dressupToggle');
  }

  test('タップで着脱・付け替え・置物を置け、編集モードとフォーカスとスクロール位置は保つ', async ({ page }) => {
    await startEditing(page);
    await expect(page.locator('#dressupPanel h2')).toHaveText(['みに つける もの', 'おきもの']);
    await expect(tile(page, 'ribbon')).toHaveAttribute('aria-pressed', 'true');
    await expect(tile(page, 'ribbon').locator('.own-tile__check')).toHaveText('✓');
    await expect(tile(page, 'ribbon').locator('img')).toHaveAttribute('src', 'img/cat/items/ribbon.webp');
    await expect(tile(page, 'yarnBall').locator('img')).toHaveAttribute('src', 'img/cat/scene/yarnBall.webp');

    await tile(page, 'bowtie').scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => window.scrollY);
    await tile(page, 'bowtie').click();   // 同じ くび は付け替え
    await expect(tile(page, 'bowtie')).toHaveAttribute('aria-pressed', 'true');
    await expect(tile(page, 'ribbon')).toHaveAttribute('aria-pressed', 'false');
    await expect(tile(page, 'ribbon').locator('.own-tile__check')).toHaveCount(0);
    await expect(worn(page, 'bowtie')).toHaveCount(1);
    await expect(worn(page, 'ribbon')).toHaveCount(0);
    await expect(tile(page, 'bowtie')).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
    await expect(page.locator('#catStage')).toHaveClass(/cat-stage--editing/);

    await tile(page, 'yarnBall').click();
    await expect(worn(page, 'yarnBall')).toHaveCount(1);
    await tile(page, 'yarnBall').click();
    await expect(worn(page, 'yarnBall')).toHaveCount(0);
    await tile(page, 'bowtie').click();   // はずす
    await expect(worn(page, 'bowtie')).toHaveCount(0);
    const st = await readLocal(page);
    expect(st.pet.equippedItems).toEqual([]);
    expect(st.pet.placedItems).toEqual([]);
    expect(st.pet.coins).toBe(0);
  });

  test('ドラッグした位置はほかの品を着脱しても残り、はずした品の配置は消える', async ({ page }) => {
    await startEditing(page, { itemLayout: { ribbon: { x_pct: 20, y_pct: 30 } } });
    await tile(page, 'hat').click();
    await expect(worn(page, 'ribbon')).toHaveAttribute('transform', /^translate\(40 60\)/);

    await page.locator('#catStage .cat').scrollIntoViewIfNeeded();
    const box = await worn(page, 'hat').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    const moved = (await readLocal(page)).pet.itemLayout.hat;
    expect(moved.x_pct).toBeGreaterThan(55);

    await tile(page, 'yarnBall').click();   // 着脱の組み直し後もドラッグした位置
    expect((await readLocal(page)).pet.itemLayout.hat).toEqual(moved);
    await tile(page, 'hat').click();
    expect((await readLocal(page)).pet.itemLayout.hat).toBeUndefined();
  });

  test('まえ／うしろ は閉じて始まり、ひらいたまま切り替えられる', async ({ page }) => {
    await startEditing(page);
    const box = page.locator('#dressupPanel details');
    await expect(box).not.toHaveAttribute('open', '');
    await box.locator('summary').click();
    await box.locator('.layer-panel__chip[data-item="ribbon"]').click();
    await expect(box).toHaveAttribute('open', '');
    await expect(box.locator('.layer-panel__chip[data-item="ribbon"]')).toBeFocused();
  });

  test('絵が読めないときだけ絵文字を出す', async ({ page }) => {
    await page.route('**/img/cat/items/hat.webp', (route) => route.abort());
    await startEditing(page);
    await expect(tile(page, 'hat').locator('.item-art')).toHaveText('👒');
    await expect(tile(page, 'hat').locator('img')).toHaveCount(0);
    await expect(tile(page, 'ribbon').locator('img')).toHaveCount(1);
  });

  for (const width of [412, 320]) {
    test(`幅 ${width}px で横にはみ出さない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await startEditing(page);
      await page.click('#dressupPanel summary');
      expect(await page.locator('#dressupPanel .own-tile').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).length)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('きせかえ 全部持っている', () => {
  const rows = (page) => page.locator('#dressupPanel .own-grid');
  const inside = (page, locator) => locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const row = el.parentElement.getBoundingClientRect();
    return r.left >= row.left - 0.5 && r.right <= row.right + 0.5;
  });

  async function startEditing(page) {
    await page.setViewportSize({ width: 412, height: 740 });
    await seed(page, makeState({ inventory: SHOP_ITEMS.map((it) => it.id) }));
    await gotoHome(page);
    await page.click('#dressupToggle');
    await expect(rows(page)).toHaveCount(2);
  }

  test('412×740 で 猫・できた！・2段が同時に見え、段は横に流れて続きが分かる', async ({ page }) => {
    await startEditing(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const nav = await page.locator('.bottom-nav').boundingBox();
    for (const sel of ['#catStage .cat', '#dressupToggle', '#dressupPanel .own-grid >> nth=0', '#dressupPanel .own-grid >> nth=1']) {
      const box = await page.locator(sel).boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
    }
    for (const i of [0, 1]) {
      const cut = await rows(page).nth(i).evaluate((row) => {
        const right = row.getBoundingClientRect().right;
        return [...row.children].some((t) => { const r = t.getBoundingClientRect(); return r.left < right - 16 && r.right > right + 8; });
      });
      expect(cut).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('着脱の描き直しで 横の位置とフォーカスを保つ', async ({ page }) => {
    await startEditing(page);
    await rows(page).nth(0).evaluate((el) => { el.scrollLeft = 900; });
    await rows(page).nth(1).evaluate((el) => { el.scrollLeft = 300; });
    const left = () => rows(page).evaluateAll((els) => els.map((el) => el.scrollLeft));
    const before = await left();
    const id = await rows(page).nth(0).evaluate((row) => {
      const r = row.getBoundingClientRect();
      return [...row.children].find((t) => t.getBoundingClientRect().left >= r.left).dataset.item;
    });
    const tile = page.locator(`#dressupPanel .own-tile[data-item="${id}"]`);
    await tile.click();
    await expect(tile).toHaveAttribute('aria-pressed', 'true');
    await expect(tile).toBeFocused();
    expect(await left()).toEqual(before);
  });

  test('キーボードで進むと、フォーカスしたタイルが見える位置へ来る', async ({ page }) => {
    await startEditing(page);
    await rows(page).nth(0).locator('.own-tile').first().focus();
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      expect(await inside(page, page.locator('.own-tile:focus'))).toBe(true);
    }
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Shift+Tab');
      expect(await inside(page, page.locator('.own-tile:focus'))).toBe(true);
    }
  });
});

test('持ち物の読み込みに失敗したら案内を出し、ほかの操作で持ち物が出てこない', async ({ page }) => {
  await page.route('**/js/dressup.js*', (route) => route.abort());
  await seed(page, makeState({ inventory: ['ribbon'] }));
  await gotoHome(page);
  await page.click('.nav-btn[data-nav="shop"]');   // 持ち物の描画（goods-view.js）は読込済みにしておく
  await expect(page.locator('#shopList .shop-card').first()).toBeVisible();
  await page.click('.nav-btn[data-nav="home"]');
  await page.click('#dressupToggle');
  await expect(page.locator('#dressupPanel')).toHaveText('よみこめませんでした。アプリを ひらきなおしてね');
  await page.click('#soundToggle');   // ホームの描き直し
  await expect(page.locator('#dressupPanel .own-tile')).toHaveCount(0);
  await expect(page.locator('#catStage')).not.toHaveClass(/cat-stage--editing/);
});
