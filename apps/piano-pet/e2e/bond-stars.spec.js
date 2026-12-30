import { test, expect, makeState, seed, gotoHome } from './helpers.js';

// きずなの ほし：なかよし最大（42）のあとは 10 ごとに ⭐。保存せず affinity から導く。

async function openShop(page, affinity) {
  await seed(page, makeState({ pet: { coins: 200, affinity }, badges: ['affinity_max'] }));
  await page.emulateMedia({ reducedMotion: 'reduce' });   // クリップを出さず、静止カードで確かめる
  await page.goto('/#/shop');
  await expect(page.locator('#feedList .shop-card')).toHaveCount(3, { timeout: 10000 });
}
const feed = (page, id) => page.click(`.shop-btn[data-action="feed"][data-id="${id}"]`);

test('名前のダイアログに ほしの数と つぎまでの棒、ショップにも数が出る', async ({ page }) => {
  await seed(page, makeState({ pet: { affinity: 55 } }));
  await gotoHome(page);
  await page.click('#petName');
  await expect(page.locator('#statStars')).toHaveText('1');
  await expect(page.locator('#statBondNext')).toHaveText('つぎの ほしまで あと 7');
  await expect(page.locator('#statBondbar')).toHaveAttribute('aria-valuenow', '30');
  await page.click('#petOverlay [data-action="close-pet"]:not(.settings-overlay__backdrop)');
  await page.click('.nav-btn[data-nav="shop"]');
  await expect(page.locator('#feedBondName')).toHaveText('えいえんのきずな ⭐×1');
});

test('最大の前は ほしを出さない', async ({ page }) => {
  await seed(page, makeState({ pet: { affinity: 41 } }));
  await gotoHome(page);
  await page.click('#petName');
  await expect(page.locator('#statBondNext')).toHaveText('つぎの レベルまで あと 1');
  await expect(page.locator('#statStars')).toHaveCount(0);
});

test('えさやりで ほしが増えたときだけ、えさやりの お知らせに出る', async ({ page }) => {
  await openShop(page, 50);
  const line = page.locator('#feedPopupStar');
  await feed(page, 'fish');   // 51：まだ 0こ
  await expect(page.locator('#feedPopup')).toBeVisible();
  await expect(line).toBeHidden();
  await expect(page.locator('#feedPopup')).toBeHidden({ timeout: 5000 });
  await feed(page, 'fish');   // 52：1こめ
  await expect(line).toBeVisible();
  await expect(line).toHaveText('⭐ きずなの ほし が ふえたよ！');
  await expect(page.locator('#feedBondName')).toHaveText('えいえんのきずな ⭐×1');
});
