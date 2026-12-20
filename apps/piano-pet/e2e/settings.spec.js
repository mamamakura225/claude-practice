import { test, expect, fixRandom, gotoHome, openSettings, record } from './helpers.js';

// 親ゲートの内側の設定（アカウント切替 #182 / がめんの あかるさ #151）。
test.describe('せってい（親ゲートの内側）', () => {
  test('アカウントを切り替えると保存先が分かれ、記録が混ざらない（#182）', async ({ page }) => {
    await fixRandom(page, 0.999);
    await gotoHome(page);
    await record(page, 3);   // 娘（既定）
    await expect(page.locator('#statCoins')).toHaveText('3');

    const active = page.locator('#accountList .account-row--active .account-row__name');
    await page.reload();
    await openSettings(page);
    await expect(active).toHaveText('娘');
    page.once('dialog', (d) => d.accept());   // 切替前の確認（#455）
    await page.click('#accountList .account-switch');   // リロードを伴う
    await expect(page.locator('#statCoins')).toHaveText('0', { timeout: 10000 });   // 新品のアカウント
    const saved = await page.evaluate(() => ({
      daughter: JSON.parse(localStorage.getItem('piano-pet')),
      active: JSON.parse(localStorage.getItem('piano-pet:accounts')).active,
    }));
    expect(saved.active).toBe('test');
    expect(saved.daughter.pet.coins).toBe(3);

    await openSettings(page);
    await expect(active).toHaveText('テスト用');
    page.once('dialog', (d) => d.accept());
    await page.click('#accountList .account-switch');
    await expect(page.locator('#statCoins')).toHaveText('3', { timeout: 10000 });
  });

  test('アカウント切替は がぞくコードの となりにあり、先頭には置かない（#455）', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    const titles = await page.locator('#settingsMenu .settings-panel__title').allTextContents();
    expect(titles[0]).not.toBe('アカウント');
    const order = await page.evaluate(() => {
      const menu = document.getElementById('settingsMenu');
      const a = menu.querySelector('.settings-account');
      const c = menu.querySelector('.settings-cloud');
      return !!(a && c && (a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(order).toBe(true);
  });

  test('アカウント切替は確認で やめると、切り替わらず リロードもしない（#455）', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    await page.evaluate(() => { window.__marker = 'alive'; });
    let message = '';
    page.once('dialog', (d) => { message = d.message(); d.dismiss(); });
    await page.click('#accountList .account-switch');
    expect(message).toContain('テスト用');
    await expect(page.locator('#accountList .account-row--active .account-row__name')).toHaveText('娘');
    await expect(page.locator('#accountList .account-row--active .account-row__badge')).toHaveText('いま これ ✓');
    expect(await page.evaluate(() => window.__marker)).toBe('alive');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('piano-pet:accounts')?.toString() ?? '{}').active)).not.toBe('test');
  });

  test('アカウント切替の確認に きりかえ先の なまえが出て、OKで切り替わる（#455）', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    let message = '';
    page.once('dialog', (d) => { message = d.message(); d.accept(); });
    await page.click('#accountList .account-switch');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('piano-pet:accounts')).active)).toBe('test');
    expect(message).toContain('「テスト用」');
    expect(message).toContain('「娘」');
  });

  test('がめんの あかるさ: data-theme と保存値が変わり、選択中のボタンが見た目で分かる（#151/#396）', async ({ page }) => {
    await gotoHome(page);
    // 記録画面を一度開く（記録モードの表示同期が、テーマ側の選択表示を消していた・#396）
    await page.click('#goRecordBtn');
    await page.click('#recordBackBtn');
    await openSettings(page);

    const btn = (choice) => page.locator(`#themeSwitch [data-theme-choice="${choice}"]`);
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme ?? null);
    await expect(btn('auto')).toHaveClass(/is-active/);
    expect(await theme()).toBeNull();   // じどう＝属性を付けない
    for (const choice of ['dark', 'light', 'auto']) {
      await btn(choice).click();
      await expect(btn(choice)).toHaveClass(/is-active/);
      await expect(page.locator('#themeSwitch .is-active')).toHaveCount(1);
      expect(await theme()).toBe(choice === 'auto' ? null : choice);
      expect(await page.evaluate(() => localStorage.getItem('pp-theme'))).toBe(choice);
    }
  });
});
