import { describe, it, expect, vi, afterEach } from 'vitest';
import { mergeSameDaySessions, recomputeState, checkBadges } from '../js/game.js';
import { spentCoins } from '../js/shop.js';
import { catMarkup } from '../js/cat-image.js';
import {
  normalizeState,
  cloudFields,
  mergeCloud,
  mergeSessionsKeepLarger,
  mergeCloudInitial,
  saveState,
  cloudDigest,
  migrate,
  CLOUD_FIELDS,
  SCHEMA_VERSION,
} from '../js/storage.js';

describe('normalizeState', () => {
  it('空入力で DEFAULTS を返す', () => {
    const s = normalizeState();
    expect(s.pet).toEqual({ name: 'きーちゃん', level: 1, xp: 0, coins: 0, equippedItems: [], placedItems: [], itemLayout: {}, affinity: 0, foodSpent: 0, coinGrant: 0, dailyGoal: 10, catStyle: 'tora', childName: '', childAvatar: 'chick', lessonDates: [], lessonRemoved: [], stampBook: { card: null, pressed: [], done: [] }, wishItem: null });
    expect(s.inventory).toEqual([]);
    expect(s.streak).toEqual({ current: 0, best: 0, lastPracticeDate: null, freezes: 0 });
    expect(s.badges).toEqual([]);
    expect(s.sessions).toEqual([]);
    expect(s.settings).toEqual({ soundOn: true });
  });

  it('ネストした既存値を保持しつつ不足キーを補完する', () => {
    const s = normalizeState({ pet: { coins: 50 }, streak: { current: 3 } });
    expect(s.pet.coins).toBe(50);
    expect(s.pet.level).toBe(1);          // 補完
    expect(s.streak.current).toBe(3);
    expect(s.streak.freezes).toBe(0);     // 補完
    expect(s.settings.soundOn).toBe(true);
  });

  it('version を現行スキーマバージョンに揃える', () => {
    expect(normalizeState().version).toBe(SCHEMA_VERSION);
  });

  it('itemLayout が無ければ空オブジェクトで補完する（#168）', () => {
    expect(normalizeState().pet.itemLayout).toEqual({});
    const s = normalizeState({ pet: { itemLayout: { crown: { x_pct: 50, y_pct: 20 } } } });
    expect(s.pet.itemLayout).toEqual({ crown: { x_pct: 50, y_pct: 20 } });
  });

  it('deletedDates は日付形式のものだけ・重複を除いて残す（#319）', () => {
    expect(normalizeState().deletedDates).toEqual([]);
    const s = normalizeState({ deletedDates: ['2026-01-01', '2026-01-01', 'x', 42, '2026/01/02'] });
    expect(s.deletedDates).toEqual(['2026-01-01']);   // 形式（YYYY-MM-DD）のみ検査＝sessions と同じ規則
    expect(normalizeState({ deletedDates: 'wiped' }).deletedDates).toEqual([]);
  });

  it('deletedDates が CLOUD_FIELDS に入っている（#319）', () => {
    expect(CLOUD_FIELDS).toContain('deletedDates');
    expect(Object.keys(cloudFields(normalizeState()))).toContain('deletedDates');
  });
});

// クラウド doc（認証なし・#258）や取り込んだバックアップ JSON は信頼できない入力であり、
// normalizeState がアプリ内で唯一の入口ガードになる。型不正がここを通ると app.js の
// モジュールトップで throw して**アプリ全体が起動不能**になり、壊れた値は localStorage に
// 残るためリロードでも復旧しない（#272）。
describe('normalizeState の型矯正（#272）', () => {
  it('配列であるべきフィールドが配列でなければ既定（空配列）へ倒す', () => {
    const s = normalizeState({
      sessions: { a: 1 },
      inventory: 'ribbon',
      badges: 42,
      pet: { equippedItems: null, placedItems: 'cushion' },
    });
    expect(s.sessions).toEqual([]);
    expect(s.inventory).toEqual([]);
    expect(s.badges).toEqual([]);
    expect(s.pet.equippedItems).toEqual([]);
    expect(s.pet.placedItems).toEqual([]);
  });

  it('sessions の null / 非オブジェクト要素を落とす（配列であることだけでは足りない）', () => {
    const s = normalizeState({ sessions: [null, 'x', 5, { date: '2026-01-01', totalCount: 3 }] });
    expect(s.sessions).toEqual([{ date: '2026-01-01', totalCount: 3, songs: [] }]);
  });

  // #311: 配列・オブジェクト判定だけでは足りず、要素の中身（date / totalCount / songs）まで矯正する。
  // これらが通り抜けると起動経路（app.js モジュールトップの mergeSameDaySessions）や
  // recomputeState が throw / NaN 化してコイン・XP が全損する。
  describe('sessions 要素の中身の矯正（#311）', () => {
    it('date が形式不正な要素は落とす（既定値で埋めると連続日数・ヒートマップが嘘になる）', () => {
      const s = normalizeState({ sessions: [
        { date: '2026-01-01', totalCount: 3 },
        { date: 'not-a-date', totalCount: 9 },
        { date: 20260102, totalCount: 4 },
        { totalCount: 7 },
      ] });
      expect(s.sessions).toEqual([{ date: '2026-01-01', totalCount: 3, songs: [] }]);
    });

    it('date 不正な要素が2件以上あっても recomputeState が throw しない（旧: RangeError）', () => {
      const broken = normalizeState({ sessions: [
        { date: 'x', totalCount: 1 }, { date: 'y', totalCount: 2 },
        { date: '2026-01-01', totalCount: 3 },
      ] });
      expect(() => recomputeState(broken, spentCoins(broken))).not.toThrow();
    });

    it('totalCount 欠損を 0 に矯正し、coins/xp が NaN 化しない（旧: NaN → 永続化で null）', () => {
      const broken = normalizeState({ sessions: [{ date: '2026-01-01', songs: [{ name: 'A', count: 5 }] }] });
      const live = recomputeState(broken, spentCoins(broken));
      expect(Number.isNaN(live.pet.coins)).toBe(false);
      expect(Number.isNaN(live.pet.xp)).toBe(false);
    });

    it('songs が非配列（数値・オブジェクト）でも空配列へ倒し、起動経路が throw しない（旧: TypeError）', () => {
      const s = normalizeState({ sessions: [
        { date: '2026-01-01', songs: 5 },
        { date: '2026-01-02', songs: { a: 1 } },
      ] });
      expect(s.sessions.map((v) => v.songs)).toEqual([[], []]);
      expect(() => mergeSameDaySessions(s.sessions)).not.toThrow();
    });

    it('songs が文字列でも [\'a\',\'b\',\'c\'] に化けず除去する', () => {
      const s = normalizeState({ sessions: [{ date: '2026-01-01', songs: 'abc' }] });
      expect(s.sessions[0].songs).toEqual([]);
    });

    it('challenge_100 は totalCount 欠損セッションが混ざっても加算が止まらない（game.js:192）', () => {
      const state = normalizeState({ sessions: [
        { date: '2026-01-01', totalCount: 60 },
        { date: '2026-01-02' },
        { date: '2026-01-03', totalCount: 60 },
      ] });
      expect(checkBadges(state)).toContain('challenge_100');
    });
  });

  // #428: 型は合っていても中身が壊れた値が、起動・記録を止める／数値を連結に化けさせる。
  describe('中身の矯正（#428）', () => {
    it('実在しない日付の記録・レッスン日・墓標を落とし、recomputeState が throw しない（旧: RangeError）', () => {
      const s = normalizeState({
        sessions: [{ date: '2026-11-00', totalCount: 3 }, { date: '2026-02-30', totalCount: 3 }, { date: '2026-11-01', totalCount: 4 }],
        deletedDates: ['2026-13-01', '2026-11-02'],
        pet: { lessonDates: ['2026-11-00', '2026-11-03'] },
        streak: { lastPracticeDate: '2026-11-00' },
      });
      expect(s.sessions.map((v) => v.date)).toEqual(['2026-11-01']);
      expect(s.pet.lessonDates).toEqual(['2026-11-03']);
      expect(s.deletedDates).toEqual(['2026-11-02']);
      expect(s.streak.lastPracticeDate).toBeNull();
      expect(() => recomputeState(s, 0, '2026-11-30')).not.toThrow();
    });

    it('自由配置の壊れた値を落とし、猫の描画が throw しない（旧: scale が文字列で TypeError＝起動不能）', () => {
      const s = normalizeState({ pet: { equippedItems: ['crown', 'hat'], itemLayout: {
        crown: { x_pct: 'a', y_pct: 20, scale: '1.2', layer: 'side' },
        hat: { x_pct: 40, y_pct: 20, scale: 1.2, layer: 'back' },
        cape: null,
      } } });
      expect(s.pet.itemLayout).toEqual({ crown: {}, hat: { x_pct: 40, y_pct: 20, scale: 1.2, layer: 'back' }, cape: {} });
      expect(() => catMarkup(s.pet)).not.toThrow();
    });

    it('文字列の数値は数値にそろえ（旧: 加算が連結に化ける）、数値でない・無限大は既定へ倒す', () => {
      const s = normalizeState({
        pet: { coins: '10', affinity: '5', foodSpent: null, xp: Infinity, level: 'x' },
        streak: { current: '3', freezes: {} },
        sessions: [{ date: '2026-11-01', totalCount: Infinity, bonusCoins: '3' }],
      });
      expect(s.pet).toMatchObject({ coins: 10, affinity: 5, foodSpent: 0, xp: 0, level: 1 });
      expect(normalizeState({ pet: { foodSpent: -500, affinity: -1 } }).pet).toMatchObject({ foodSpent: 0, affinity: 0 });   // 負だと再計算でコインが増える
      expect(s.streak).toMatchObject({ current: 3, freezes: 0 });
      expect(s.sessions[0]).toMatchObject({ totalCount: 0, bonusCoins: 3 });
      expect(recomputeState(s, 0, '2026-11-30').pet.coins).toBe(3);
    });
  });

  it('pet / streak / settings / itemLayout が非オブジェクトでも既定へ倒す', () => {
    const s = normalizeState({ pet: 'x', streak: [1, 2], settings: 7 });
    expect(s.pet.coins).toBe(0);
    expect(s.pet.itemLayout).toEqual({});
    expect(s.streak.current).toBe(0);
    expect(s.settings.soundOn).toBe(true);
    expect(normalizeState({ pet: { itemLayout: null } }).pet.itemLayout).toEqual({});
  });

  it('state 自体が配列・プリミティブでも DEFAULTS を返す', () => {
    expect(normalizeState([1, 2, 3]).sessions).toEqual([]);
    expect(normalizeState('broken').pet.coins).toBe(0);
  });

  it('型不正な state を通しても起動経路（mergeSameDaySessions / recomputeState）が落ちない', () => {
    const broken = normalizeState({ sessions: { a: 1 }, inventory: 'ribbon', pet: { coins: 'x' } });
    expect(() => mergeSameDaySessions(broken.sessions)).not.toThrow();
    expect(() => recomputeState(broken, spentCoins(broken))).not.toThrow();
  });

  it('クラウド由来の壊れたデータを取り込んでも state は健全なまま（mergeCloud 経路）', () => {
    const local = normalizeState({ sessions: [{ date: '2026-01-01', totalCount: 3 }] });
    const merged = mergeCloud(local, { sessions: 'wiped', inventory: { a: 1 } });
    expect(merged.sessions).toEqual([]);
    expect(merged.inventory).toEqual([]);
    expect(() => mergeSameDaySessions(merged.sessions)).not.toThrow();
  });
});

describe('migrate', () => {
  it('version を持たないレガシーデータを現行バージョンに引き上げる', () => {
    const legacy = { pet: { coins: 50 }, sessions: [{ date: '2026-01-01' }] };
    const m = migrate(legacy);
    expect(m.version).toBe(SCHEMA_VERSION);
    expect(m.pet.coins).toBe(50);          // データは保持
    expect(m.sessions).toHaveLength(1);
  });

  it('現行バージョンは 2 で、v0→v1→v2 は構造を変えない（バージョン差の固定）', () => {
    // SCHEMA_VERSION シンボルだけで書くと、将来 MIGRATIONS に実処理を足しても
    // 既存テストは通ったまま素通りする。実際の番号と「何もしない」ことを固定しておく。
    expect(SCHEMA_VERSION).toBe(2);
    const legacy = { pet: { coins: 3 }, sessions: [{ date: '2026-01-01', totalCount: 1 }], inventory: ['ribbon'] };
    const m = migrate(legacy);
    expect(m).toEqual({ ...legacy, version: 2 });   // version 付与以外の差分が無い
    // v1 のデータ（itemLayout 導入前）も構造は変えず版だけ上がる
    const v1 = { version: 1, pet: { coins: 3 }, sessions: [] };
    expect(migrate(v1)).toEqual({ ...v1, version: 2 });
  });

  it('現行バージョンのデータはそのまま (冪等)', () => {
    const current = { version: SCHEMA_VERSION, pet: { coins: 7 } };
    const m = migrate(current);
    expect(m).toEqual(current);
  });

  it('空/未定義入力でも version 付きオブジェクトを返す', () => {
    expect(migrate().version).toBe(SCHEMA_VERSION);
    expect(migrate(null).version).toBe(SCHEMA_VERSION);
  });

  it('現行より新しいデータはバージョンを下げない (ダウングレード保護)', () => {
    const future = { version: SCHEMA_VERSION + 5, pet: { coins: 1 } };
    const m = migrate(future);
    expect(m.version).toBe(SCHEMA_VERSION + 5);
    expect(m.pet.coins).toBe(1);
  });
});

describe('cloudFields', () => {
  it('CLOUD_FIELDS のみを抜き出し settings は含めない', () => {
    const state = normalizeState({ pet: { coins: 10 }, settings: { soundOn: false } });
    const picked = cloudFields(state);
    expect(Object.keys(picked).sort()).toEqual([...CLOUD_FIELDS].sort());
    expect(picked).not.toHaveProperty('settings');
    expect(picked.pet.coins).toBe(10);
  });
});

describe('mergeCloud', () => {
  it('クラウドのデータフィールドをローカルに重ねる', () => {
    const local = normalizeState({ pet: { coins: 5 } });
    const merged = mergeCloud(local, { pet: { coins: 99, level: 3 }, sessions: [{ date: '2026-01-01' }] });
    expect(merged.pet.coins).toBe(99);
    expect(merged.pet.level).toBe(3);
    expect(merged.sessions).toHaveLength(1);
  });

  it('端末ローカル設定(settings)はクラウドに無いので保持される', () => {
    const local = normalizeState({ settings: { soundOn: false }, pet: { coins: 1 } });
    const merged = mergeCloud(local, { pet: { coins: 7 } });
    expect(merged.settings.soundOn).toBe(false);   // 上書きされない
    expect(merged.pet.coins).toBe(7);
  });

  it('クラウドが空/欠損でもローカルを壊さない', () => {
    const local = normalizeState({ pet: { coins: 42 }, sessions: [{ date: '2026-01-01' }] });
    const merged = mergeCloud(local, null);
    expect(merged.pet.coins).toBe(42);
    expect(merged.sessions).toHaveLength(1);
  });
});

describe('mergeSessionsKeepLarger', () => {
  it('片側のみの日付は両方残す', () => {
    const local = [{ date: '2026-01-02', totalCount: 5 }];
    const cloud = [{ date: '2026-01-01', totalCount: 3 }];
    const m = mergeSessionsKeepLarger(local, cloud);
    expect(m.map((s) => s.date)).toEqual(['2026-01-02', '2026-01-01']); // 降順
  });

  it('同日衝突は totalCount の大きい方を採用（合算しない）', () => {
    const local = [{ date: '2026-01-01', totalCount: 5, songs: ['X'] }];
    const cloud = [{ date: '2026-01-01', totalCount: 7, songs: ['X', 'X'] }];
    const m = mergeSessionsKeepLarger(local, cloud);
    expect(m).toHaveLength(1);
    expect(m[0].totalCount).toBe(7);           // 12 にはしない（水増し防止）
    expect(m[0].songs).toEqual(['X', 'X']);
  });

  it('衝突時 bonusCoins は双方の max を救済する（おまけ消失防止 #148）', () => {
    // 練習量は cloud(5)が多いが、おまけ当選は local(3) 側だけ → 両方残す
    const local = [{ date: '2026-01-01', totalCount: 3, bonusCoins: 3 }];
    const cloud = [{ date: '2026-01-01', totalCount: 5, bonusCoins: 0 }];
    const m = mergeSessionsKeepLarger(local, cloud);
    expect(m[0].totalCount).toBe(5);   // 練習量の多い方を採用
    expect(m[0].bonusCoins).toBe(3);   // おまけは消さない
  });

  it('衝突時 praise / tempo も非nullを勝たせる（回数の少ない側のスタンプを捨てない #315）', () => {
    // ママ端末は 3回だが 💮🐢 を付けた。子タブレットは同日 9回でスタンプ無し。
    const local = [{ date: '2026-01-01', totalCount: 3, praise: 'hanamaru', tempo: 'slow' }];
    const cloud = [{ date: '2026-01-01', totalCount: 9 }];
    const m = mergeSessionsKeepLarger(local, cloud);
    expect(m[0].totalCount).toBe(9);        // keep-larger は維持
    expect(m[0].praise).toBe('hanamaru');   // スタンプは両端末から消えない
    expect(m[0].tempo).toBe('slow');
  });

  it('両側に別の praise が付いていたら先勝ち（ローカル）', () => {
    const local = [{ date: '2026-01-01', totalCount: 5, praise: 'jouzu' }];
    const cloud = [{ date: '2026-01-01', totalCount: 9, praise: 'ganbatta' }];
    expect(mergeSessionsKeepLarger(local, cloud)[0].praise).toBe('jouzu');
  });

  it('同回数の tie はローカルを残す（自分の書き込みのエコー等）', () => {
    const local = [{ date: '2026-01-01', totalCount: 5, songs: ['L'] }];
    const cloud = [{ date: '2026-01-01', totalCount: 5, songs: ['C'] }];
    const m = mergeSessionsKeepLarger(local, cloud);
    expect(m[0].songs).toEqual(['L']);
  });

  it('null/欠損入力でも壊れない', () => {
    expect(mergeSessionsKeepLarger(null, null)).toEqual([]);
    expect(mergeSessionsKeepLarger([{ totalCount: 1 }], null)).toEqual([]); // date 無しは捨てる
  });

  // #319: 片方で削除した日付は、もう片方に残っていても復活させない
  it('deletedDates にある日付は両側に残っていても除外する（tombstone）', () => {
    const local = [{ date: '2026-01-02', totalCount: 5 }];
    const cloud = [{ date: '2026-01-01', totalCount: 3 }, { date: '2026-01-02', totalCount: 9 }];
    const m = mergeSessionsKeepLarger(local, cloud, ['2026-01-01']);
    expect(m.map((s) => s.date)).toEqual(['2026-01-02']);   // 01-01 は復活しない
  });
});

describe('mergeCloudInitial', () => {
  it('cloud が無ければ正規化したローカルをそのまま返す', () => {
    const local = normalizeState({ pet: { coins: 9 }, sessions: [{ date: '2026-01-01', totalCount: 1 }] });
    const m = mergeCloudInitial(local, null);
    expect(m.pet.coins).toBe(9);
    expect(m.sessions).toHaveLength(1);
  });

  it('sessions は keep-larger、inventory は重複除く union', () => {
    const local = normalizeState({
      inventory: ['ribbon', 'hat'],
      sessions: [{ date: '2026-01-02', totalCount: 6 }],
    });
    const cloud = {
      inventory: ['ribbon', 'crown'],
      sessions: [{ date: '2026-01-01', totalCount: 3 }, { date: '2026-01-02', totalCount: 4 }],
    };
    const m = mergeCloudInitial(local, cloud);
    expect([...m.inventory].sort()).toEqual(['crown', 'hat', 'ribbon']);
    expect(m.sessions.find((s) => s.date === '2026-01-02').totalCount).toBe(6); // local 優先（大）
    expect(m.sessions.map((s) => s.date)).toEqual(['2026-01-02', '2026-01-01']);
  });

  it('equippedItems は union のうちマージ後 inventory に含まれるものだけ', () => {
    const local = normalizeState({ inventory: ['ribbon'], pet: { equippedItems: ['ribbon'] } });
    const cloud = { inventory: ['hat'], pet: { equippedItems: ['hat', 'crown'] } }; // crown は誰も所持しない
    const m = mergeCloudInitial(local, cloud);
    expect([...m.pet.equippedItems].sort()).toEqual(['hat', 'ribbon']); // crown は除外
  });

  it('placedItems も union のうちマージ後 inventory に含まれるものだけ（#226）', () => {
    const local = normalizeState({ inventory: ['cushion'], pet: { placedItems: ['cushion'] } });
    const cloud = { inventory: ['yarnBall'], pet: { placedItems: ['yarnBall', 'crown'] } }; // crown は誰も所持しない
    const m = mergeCloudInitial(local, cloud);
    expect([...m.pet.placedItems].sort()).toEqual(['cushion', 'yarnBall']); // crown は除外
  });

  it('affinity / foodSpent は max を採る', () => {
    const local = normalizeState({ pet: { affinity: 8, foodSpent: 30 } });
    const cloud = { pet: { affinity: 3, foodSpent: 55 } };
    const m = mergeCloudInitial(local, cloud);
    expect(m.pet.affinity).toBe(8);
    expect(m.pet.foodSpent).toBe(55);
  });

  it('coinGrant は max を採り、負や不正値は 0 にする', () => {
    const local = normalizeState({ pet: { coinGrant: 0 } });
    expect(mergeCloudInitial(local, { pet: { coinGrant: 1382 } }).pet.coinGrant).toBe(1382);
    expect(mergeCloudInitial(normalizeState({ pet: { coinGrant: 1382 } }), { pet: {} }).pet.coinGrant).toBe(1382);
    expect(normalizeState({ pet: { coinGrant: -5 } }).pet.coinGrant).toBe(0);
    expect(normalizeState({ pet: { coinGrant: 'x' } }).pet.coinGrant).toBe(0);
  });

  // #319: 端末Aで削除 → 端末B（古いコピー）を開いても復活しない
  it('deletedDates は両側 union、その日付の記録は復活しない（resync 経由）', () => {
    const local = normalizeState({
      deletedDates: ['2026-01-01'],
      sessions: [{ date: '2026-01-02', totalCount: 5 }],
    });
    const cloud = {
      deletedDates: [],
      sessions: [{ date: '2026-01-01', totalCount: 3 }, { date: '2026-01-02', totalCount: 5 }],
    };
    const m = mergeCloudInitial(local, cloud);
    expect(m.deletedDates).toEqual(['2026-01-01']);
    expect(m.sessions.map((s) => s.date)).toEqual(['2026-01-02']);   // 01-01 は消えたまま
  });

  it('itemLayout は union（cloud を土台にローカル上書き）で他端末の配置座標を消さない（#242）', () => {
    // 端末B（サスペンド復帰直後の古い state）に、端末A がクラウドで置いた yarnBall の座標が無い状況。
    const local = normalizeState({
      inventory: ['cushion', 'yarnBall'],
      pet: { placedItems: ['cushion'], itemLayout: { cushion: { x_pct: 40, y_pct: 60 } } },
    });
    const cloud = {
      inventory: ['cushion', 'yarnBall'],
      pet: { placedItems: ['yarnBall'], itemLayout: { yarnBall: { x_pct: 70, y_pct: 55 }, cushion: { x_pct: 10, y_pct: 10 } } },
    };
    const m = mergeCloudInitial(local, cloud);
    expect([...m.pet.placedItems].sort()).toEqual(['cushion', 'yarnBall']); // A の置物が消えない
    expect(m.pet.itemLayout.yarnBall).toEqual({ x_pct: 70, y_pct: 55 });    // A の座標を取り込む
    expect(m.pet.itemLayout.cushion).toEqual({ x_pct: 40, y_pct: 60 });     // 競合はローカル優先
  });
});

describe('レッスン日 pet.lessonDates（#393）', () => {
  it('既定は空配列。不正値・重複は矯正され、昇順にそろう', () => {
    expect(normalizeState({}).pet.lessonDates).toEqual([]);
    expect(normalizeState({ pet: { lessonDates: 'abc' } }).pet.lessonDates).toEqual([]);
    expect(normalizeState({ pet: { lessonDates: ['2026-11-05', 'x', '2026-11-03', '2026-11-05', 7, null] } }).pet.lessonDates)
      .toEqual(['2026-11-03', '2026-11-05']);
  });

  it('初回マージは両側の union（取りこぼさない）', () => {
    const local = normalizeState({ pet: { lessonDates: ['2026-11-03'] } });
    const cloud = { pet: { lessonDates: ['2026-11-10', '2026-11-03'] } };
    expect(mergeCloudInitial(local, cloud).pet.lessonDates).toEqual(['2026-11-03', '2026-11-10']);
  });

  it('realtime（cloud-wins）では解除も伝わる', () => {
    const local = normalizeState({ pet: { lessonDates: ['2026-11-03'] } });
    expect(mergeCloud(local, { pet: { lessonDates: [] } }).pet.lessonDates).toEqual([]);
  });

  it('初回マージでは解除の墓標が効き、もう1台に残った登録が復活しない', () => {
    const local = normalizeState({ pet: { lessonDates: [], lessonRemoved: ['2026-11-03'] } });
    const cloud = { pet: { lessonDates: ['2026-11-03', '2026-11-10'], lessonRemoved: [] } };
    const m = mergeCloudInitial(local, cloud);
    expect(m.pet.lessonDates).toEqual(['2026-11-10']);
    expect(m.pet.lessonRemoved).toEqual(['2026-11-03']);
  });
});

describe('cloudDigest（#428）', () => {
  // Firestore はマップのキーをソートして返す
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v !== null && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const state = normalizeState({
    pet: { coins: 3, itemLayout: { crown: { x_pct: 1, y_pct: 2, scale: 1.2, layer: 'back' } } },
    streak: { current: 1, best: 2, lastPracticeDate: '2026-11-01', freezes: 1 },
    sessions: [{ date: '2026-11-01', songs: [{ name: 'A', count: 3 }], totalCount: 3, praise: 'jouzu' }],
  });

  it('キー順だけ違う同じ内容は同じ、中身が違えば違う', () => {
    expect(cloudDigest(normalizeState(sorted(cloudFields(state))))).toBe(cloudDigest(state));
    expect(cloudDigest({ ...state, streak: { ...state.streak, freezes: 0 } })).not.toBe(cloudDigest(state));
  });

  it('normalizeState の streak / pet のキー順は入力に左右されない', () => {
    const n = normalizeState(sorted(cloudFields(state)));
    expect(Object.keys(n.streak)).toEqual(['current', 'best', 'lastPracticeDate', 'freezes']);
    expect(Object.keys(n.pet)).toEqual(Object.keys(normalizeState().pet));
  });
});

describe('saveState（#428）', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('容量超過でも投げずに false を返し、次の保存で最新の state が書かれる', () => {
    let full = true;
    const store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); store.set(k, v); },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(saveState({ n: 1 })).toBe(false);
    full = false;
    expect(saveState({ n: 2 })).toBe(true);
    expect(JSON.parse(store.get('piano-pet'))).toEqual({ n: 2 });
  });
});

describe('♡ ほしいもの（pet.wishItem）', () => {
  const of = (wishItem, extra = {}) => ({ pet: { wishItem }, ...extra });
  it('実在する品だけ残し、型違い・知らない id は null', () => {
    expect(normalizeState(of('crown')).pet.wishItem).toBe('crown');
    for (const v of ['nope', 1, {}, ['crown'], undefined]) expect(normalizeState(of(v)).pet.wishItem).toBeNull();
  });
  it('初回マージはローカル優先、無ければクラウド', () => {
    expect(mergeCloudInitial(of('crown'), of('ribbon')).pet.wishItem).toBe('crown');
    expect(mergeCloudInitial(of(null), of('ribbon')).pet.wishItem).toBe('ribbon');
    expect(mergeCloudInitial(of('crown'), of(null)).pet.wishItem).toBe('crown');
  });
  it('マージ後に持っている品は無いものにする', () => {
    expect(mergeCloudInitial(of('crown'), of('ribbon', { inventory: ['crown'] })).pet.wishItem).toBe('ribbon');
    expect(mergeCloudInitial(of('crown'), of(null, { inventory: ['crown'] })).pet.wishItem).toBeNull();
  });
  it('realtime の取り込みでも残る', () => {
    expect(mergeCloud(normalizeState({}), of('crown')).pet.wishItem).toBe('crown');
  });
});
