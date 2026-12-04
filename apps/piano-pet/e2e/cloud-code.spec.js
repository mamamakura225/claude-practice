import { test, expect, gotoHome, openSettings, seed, makeState, session, ymd, importJson, backupOf } from './helpers.js';

// クラウド保存先の推測不能化（がぞくコード・#233）。移行そのものはクラウド書き込みを伴うので通さない。
test.describe('がぞくコード（#233）', () => {
  const savedCode = (page) => page.evaluate(() => localStorage.getItem('piano-pet:cloud-ids'));

  test('未移行なら「うつす」だけが出る。形の違うコードはエラーを出して保存しない', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    await expect(page.locator('#cloudMigrateBtn')).toBeVisible();
    await expect(page.locator('#cloudMigrated')).toBeHidden();

    await page.fill('#cloudCodeInput', 'bad code');
    await page.click('#cloudJoinBtn');
    await expect(page.locator('#cloudStatus')).toContainText('かたち');
    expect(await savedCode(page)).toBeNull();
  });

  test('ほかの端末のコードに合流でき、次回以降そのコードが表示される', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    const code = 'pp-0123456789abcdef0123456789abcdef';
    await page.fill('#cloudCodeInput', code);
    // リロードを待たずに次へ進むと、破棄される直前のページを触ってしまう
    const reloaded = page.waitForEvent('load');
    await page.click('#cloudJoinBtn');
    await reloaded;

    await openSettings(page);
    await expect(page.locator('#cloudCodeValue')).toHaveText(code);
    await expect(page.locator('#cloudNotMigrated')).toBeHidden();
    expect(JSON.parse(await savedCode(page)).data).toBe(code);
  });

  // 2026-12-04：テスト用を開いたまま娘のコードを入れ、テストの記録が娘のデータに混ざった（#449）
  test('いまのアカウント名と、ふるい ばしょの あんないが出る', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    await expect(page.locator('#cloudAccountName')).toHaveText('娘');
    await expect(page.locator('#cloudLegacyNote')).toBeVisible();
  });

  test('データのある端末でつなぐときは、アカウント名を出して確かめる。やめたらコードを保存しない', async ({ page }) => {
    await seed(page, makeState({ sessions: [session(1, 10)] }));
    await gotoHome(page);
    await openSettings(page);
    const asked = [];
    page.once('dialog', (d) => { asked.push(d.message()); d.dismiss(); });
    await page.fill('#cloudCodeInput', 'pp-0123456789abcdef0123456789abcdef');
    await page.click('#cloudJoinBtn');
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('「娘」');
    expect(asked[0]).toContain('まざります');
    expect(await savedCode(page)).toBeNull();

    page.once('dialog', (d) => d.accept());
    const reloaded = page.waitForEvent('load');
    await page.click('#cloudJoinBtn');
    await reloaded;
    expect(JSON.parse(await savedCode(page)).data).toBe('pp-0123456789abcdef0123456789abcdef');
  });

  // 記録を全部消した端末も、削除の印が相手の記録を消す（#449 レビュー）
  test('削除の印だけ持つ端末でも確かめる', async ({ page }) => {
    await seed(page, makeState({ deletedDates: [ymd(3)] }));
    await gotoHome(page);
    await openSettings(page);
    const asked = [];
    page.once('dialog', (d) => { asked.push(d.message()); d.dismiss(); });
    await page.fill('#cloudCodeInput', 'pp-0123456789abcdef0123456789abcdef');
    await page.click('#cloudJoinBtn');
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('まざります');
    expect(await savedCode(page)).toBeNull();
  });

  test('空でも「娘」いがいの アカウントで つなぐときは 名前を出して確かめる', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('acct')) return;
      sessionStorage.setItem('acct', '1');
      localStorage.setItem('piano-pet:accounts', JSON.stringify({
        active: 'test', accounts: [{ id: 'data', name: '娘' }, { id: 'test', name: 'テスト用' }],
      }));
    });
    await gotoHome(page);
    await openSettings(page);
    await expect(page.locator('#cloudAccountName')).toHaveText('テスト用');
    const asked = [];
    page.once('dialog', (d) => { asked.push(d.message()); d.dismiss(); });
    await page.fill('#cloudCodeInput', 'pp-0123456789abcdef0123456789abcdef');
    await page.click('#cloudJoinBtn');
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('「テスト用」');
    expect(await savedCode(page)).toBeNull();
  });

  test('コード入りのファイルを読み込むときは、アカウント名と ばしょが かわることを出す', async ({ page }) => {
    await gotoHome(page);
    await openSettings(page);
    const asked = [];
    page.once('dialog', (d) => { asked.push(d.message()); d.dismiss(); });
    await importJson(page, backupOf(makeState(), { cloudDocId: 'pp-0123456789abcdef0123456789abcdef' }));
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('「娘」');
    expect(asked[0]).toContain('コードに かわります');
  });
});
