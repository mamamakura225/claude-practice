import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BADGES,
  badgeById,
  isEarned,
  badgesWithStatus,
  earnedCount,
  newlyEarned,
  unseenBadges,
  markBadgesSeen,
} from '../js/badges.js';
import { badgeProgress, checkBadges, recomputeState } from '../js/game.js';
import { mergeCloudInitial } from '../js/storage.js';

// ===== 境界値の材料 =====
const stateWith = (over = {}) => ({
  pet: {}, inventory: [], badges: [], sessions: [], streak: { current: 0, best: 0 }, ...over,
});
const dayAt = (n) => new Date(Date.UTC(2025, 0, 1) + n * 86400000).toISOString().slice(0, 10);
const rec = (offset, totalCount = 1, songs = []) => ({ date: dayAt(offset), totalCount, songs });
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const of = (sessions) => stateWith({ sessions });
const song = (name, count = 1) => ({ name, count });
const days = (n) => of(range(n, (i) => rec(i * 2)));                  // 記録日が n 日
const total = (n) => of([rec(0, n)]);                                 // 累計・1日の量が n 回
const goalDays = (n) => of(range(n, (i) => rec(i, 10)));
const streakOf = (n) => stateWith({ streak: { current: 0, best: n } });
const distinctSongs = (n) => of([rec(0, n, range(n, (i) => song(`s${i}`)))]);
const masters = (n) => of([rec(0, 1, range(n, (i) => song(`s${i}`, 50)))]);
const sameSongDays = (n) => of(range(n, (i) => rec(i, 1, [song(i % 2 ? ' a ' : 'a')])));
const comebacks = (n) => of(range(n + 1, (i) => rec(i * 4)));         // 3日あきを n 回
const reunionGaps = (n) => of([rec(0, 1, range(3, (i) => song(`s${i}`))), rec(14, n, range(n, (i) => song(`s${i}`)))]);
const stampDates = (n) => stateWith({ pet: { stampBook: {
  card: null, pressed: range(n, (i) => dayAt(i)).slice(0, 4),
  done: [{ dates: range(n, (i) => dayAt(i)).slice(3) }],            // 4件目は pressed と重複（1こに数える）
} } });

// id → [ちょうど足りる状態, 1つ足りない状態]
const BOUNDARIES = {
  first_practice: [days(1), days(0)],
  practice_again: [days(2), days(1)],
  days_10: [days(10), days(9)],
  days_20: [days(20), days(19)],
  month_30: [days(30), days(29)],
  days_50: [days(50), days(49)],
  days_75: [days(75), days(74)],
  days_100: [days(100), days(99)],
  days_150: [days(150), days(149)],
  challenge_100: [total(100), total(99)],
  challenge_300: [total(300), total(299)],
  challenge_500: [total(500), total(499)],
  challenge_750: [total(750), total(749)],
  challenge_1000: [total(1000), total(999)],
  day_20: [total(20), total(19)],
  big_day: [total(50), total(49)],
  streak_3: [streakOf(3), streakOf(2)],
  streak_5: [streakOf(5), streakOf(4)],
  streak_7: [streakOf(7), streakOf(6)],
  streak_14: [streakOf(14), streakOf(13)],
  streak_30: [streakOf(30), streakOf(29)],
  goal_hit_5: [goalDays(5), goalDays(4)],
  goal_hit_20: [goalDays(20), goalDays(19)],
  goal_hit_40: [goalDays(40), goalDays(39)],
  song_day_10: [of([rec(0, 10, [song('a', 6), song('a ', 4)])]), of([rec(0, 9, [song('a', 9)])])],
  songs_5: [distinctSongs(5), distinctSongs(4)],
  songs_10: [distinctSongs(10), distinctSongs(9)],
  songs_20: [distinctSongs(20), distinctSongs(19)],
  repertoire_day_5: [distinctSongs(5), distinctSongs(4)],
  song_master_first: [of([rec(0, 50, [song('a', 50)])]), of([rec(0, 49, [song('a', 49)])])],
  song_master_3: [masters(3), masters(2)],
  song_master_5: [masters(5), masters(4)],
  song_100: [of([rec(0, 60, [song('a', 60)]), rec(1, 40, [song('a', 40)])]), of([rec(0, 99, [song('a', 99)])])],
  song_days_5: [sameSongDays(5), sameSongDays(4)],
  song_days_10: [sameSongDays(10), sameSongDays(9)],
  song_days_30: [sameSongDays(30), sameSongDays(29)],
  reunion_song: [
    of([rec(0, 1, [song('a')]), rec(14, 1, [song('a')])]),
    of([rec(0, 1, [song('a')]), rec(13, 1, [song('a')]), rec(14, 1, [song('b'), song('a', 0)])]),
  ],
  reunion_3: [reunionGaps(3), reunionGaps(2)],
  day_songs_3: [distinctSongs(3), of([rec(0, 2, [song('a'), song('b'), song('c', 0), song(' ')])])],
  concert_30: [
    of(range(30, (i) => rec(i, 3, [song('a'), song('b'), song('c')]))),
    of(range(30, (i) => rec(i, 3, i ? [song('a'), song('b'), song('c')] : [song('a'), song('b')]))),
  ],
  okaeri: [of([rec(0), rec(4)]), of([rec(0), rec(3)])],
  okaeri_5: [comebacks(5), comebacks(4)],
  comeback: [of([rec(0), rec(4), rec(5), rec(6)]), of([rec(0), rec(4), rec(5)])],
  week_3: [of([rec(0), rec(3), rec(6)]), of([rec(0), rec(3), rec(7)])],
  piano_100days: [of([rec(0), rec(100)]), of([rec(0), rec(99)])],
  piano_365: [of([rec(0), rec(365)]), of([rec(0), rec(364)])],
  first_outfit: [stateWith({ inventory: ['ribbon'] }), stateWith({ inventory: ['yarnBall'] })],
  affinity_max: [stateWith({ pet: { affinity: 42 } }), stateWith({ pet: { affinity: 41 } })],
  stamp_10: [stampDates(10), stampDates(9)],
  card_1: [stateWith({ pet: { stampBook: { card: null, pressed: [], done: [{ dates: [] }] } } }), stateWith()],
  days_5: [days(5), days(4)],
  week_5: [of(range(5, (i) => rec(i))), of([rec(0), rec(1), rec(2), rec(3), rec(7)])],
  challenge_50: [total(50), total(49)],
  challenge_200: [total(200), total(199)],
  goal_hit_1: [goalDays(1), total(9)],
  goal_hit_10: [goalDays(10), goalDays(9)],
  songs_3: [distinctSongs(3), distinctSongs(2)],
  song_days_3: [sameSongDays(3), sameSongDays(2)],
  stamp_30: [stampDates(30), stampDates(29)],
  card_3: [3, 2].map((n) => stateWith({ pet: { stampBook: { card: null, pressed: [], done: range(n, () => ({ dates: [] })) } } })),
};

describe('badgeProgress と checkBadges の境界値', () => {
  it('全バッジに境界値がある', () => {
    expect(Object.keys(BOUNDARIES).sort()).toEqual(BADGES.map((b) => b.id).sort());
  });

  it.each(Object.entries(BOUNDARIES))('%s：ちょうどで取れ、1つ足りないと取れない', (id, [enough, short]) => {
    expect(checkBadges(enough)).toContain(id);
    expect(checkBadges(short)).not.toContain(id);
  });

  it('どの状態でも、have>=need と獲得が全バッジで一致する', () => {
    for (const state of [stateWith(), ...Object.values(BOUNDARIES).flat()]) {
      const met = Object.entries(badgeProgress(state)).filter(([, p]) => p.have >= p.need).map(([id]) => id);
      expect(checkBadges(state).sort()).toEqual(met.sort());
    }
  });

  it('実在しない日付でも落ちず、日付の間隔のバッジを誤って付けない', () => {
    const bad = [rec(0, 1, [song('a')]), { date: 'こわれた', totalCount: 1, songs: [song('a')] },
      { date: '2026-13-45', totalCount: 1, songs: [song('a')] }, { date: undefined, totalCount: 1 }];
    const got = checkBadges(of(bad));
    // 書式は正しいが実在しない日（Date.parse は 3月に繰り上げる）
    expect(checkBadges(of([rec(0), { date: '2025-02-30', totalCount: 1, songs: [] }]))).not.toContain('okaeri');
    for (const id of ['okaeri', 'week_3', 'piano_100days', 'reunion_song', 'song_days_5']) expect(got).not.toContain(id);
    expect(Object.values(badgeProgress(of(bad))).every((p) => Number.isFinite(p.have))).toBe(true);
  });
});

// 間隔で決まるバッジは、あとから記録が増えると条件が消える。取ったものは減らさない
describe('間隔で決まるバッジは全再計算でも残る', () => {
  const gapIds = ['okaeri', 'okaeri_5', 'reunion_song', 'reunion_3', 'comeback'];
  const songs3 = [song('a'), song('b'), song('c')];

  it('過去日の記録を足しても外れない', () => {
    const before = recomputeState(of([rec(14, 3, songs3), rec(0, 3, songs3)]));
    expect(before.badges).toEqual(expect.arrayContaining(['okaeri', 'reunion_song', 'reunion_3']));
    const after = recomputeState({ ...before, sessions: [...before.sessions, rec(2, 3, songs3), rec(7, 3, songs3), rec(12, 3, songs3)] });
    expect(after.badges).toEqual(expect.arrayContaining(['okaeri', 'reunion_song', 'reunion_3']));
  });

  it.each(gapIds)('%s は持っていれば引き継ぎ、持っていなければ付けない', (id) => {
    expect(recomputeState({ ...of([rec(0)]), badges: [id] }).badges).toContain(id);
    expect(recomputeState(of([rec(0)])).badges).not.toContain(id);
  });

  it('ほかのバッジは、資格を失えば外れる', () => {
    expect(recomputeState({ ...of([rec(0)]), badges: ['days_10'] }).badges).not.toContain('days_10');
  });

  it.each(['local', 'cloud'])('初回マージ：%s だけが持つバッジも残る', (side) => {
    const has = { ...of([rec(0)]), badges: gapIds };
    const none = of([rec(2)]);
    const merged = side === 'local' ? mergeCloudInitial(has, none) : mergeCloudInitial(none, has);
    expect(recomputeState(merged).badges).toEqual(expect.arrayContaining(gapIds));
  });
});

describe('新着（unseenBadges / markBadgesSeen）', () => {
  let store;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
    });
  });
  const ids = (state) => unseenBadges(state).map((b) => b.id);

  // seenMemory が残るので、順番に確かめる
  it('印が無い端末は足したぶんだけ。見たあとは、増えたぶんだけ', () => {
    const state = { badges: ['first_practice', 'okaeri'] };
    expect(ids(state)).toEqual(['okaeri']);
    expect(ids({ badges: ['first_practice'] })).toEqual([]);
    markBadgesSeen(state);
    expect(ids(state)).toEqual([]);
    expect(ids({ badges: [...state.badges, 'days_10'] })).toEqual(['days_10']);
    expect(JSON.parse(store.get('piano-pet:badges-seen'))).toEqual(state.badges);
  });

  it('印が無く獲得も0件なら保存しない（合流後に旧30種が新着にならない）', () => {
    vi.stubGlobal('localStorage', {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
    });
    store.set('piano-pet:accounts', JSON.stringify({ active: 'test', accounts: [{ id: 'test', name: 't' }] }));
    markBadgesSeen({ badges: [] });
    expect(store.has('piano-pet:test:badges-seen')).toBeFalsy();
    expect(ids({ badges: ['first_practice', 'okaeri'] })).toEqual(['okaeri']);
  });

  it('保存に失敗しても、この起動のあいだは見たことになる', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('quota'); },
    });
    markBadgesSeen({ badges: ['okaeri'] });
    expect(ids({ badges: ['okaeri'] })).toEqual([]);
  });
});

describe('カタログ', () => {
  // 判定の側（badgeProgress）を実体として突き合わせる。カタログを正にすると、判定だけ足して
  // 載せ忘れた（取れたのに一覧に出ない）事故が見えない。
  it('判定（badgeProgress）とカタログの id が過不足なく一致する', () => {
    const ids = Object.keys(badgeProgress(stateWith()));
    expect(ids.sort()).toEqual(BADGES.map((b) => b.id).sort());
  });

  it('60種あり、絵と棚と単位がそろっている', () => {
    expect(BADGES).toHaveLength(60);
    expect(new Set(BADGES.map((b) => b.icon)).size).toBe(60);
    expect(BADGES.filter((b) => b.added)).toHaveLength(30);
    for (const b of BADGES) expect(['つづけた', 'かいすう', 'きょく', 'ねこ', 'おかえり'], b.id).toContain(b.shelf);
  });

  it('id が重複しない', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });

  it('badgeById は未知IDで null', () => {
    expect(badgeById('first_practice').icon).toBeTruthy();
    expect(badgeById('nope')).toBeNull();
  });
});

describe('isEarned / earnedCount', () => {
  it('state.badges を参照する', () => {
    const state = { badges: ['first_practice', 'streak_3'] };
    expect(isEarned(state, 'first_practice')).toBe(true);
    expect(isEarned(state, 'month_30')).toBe(false);
    expect(earnedCount(state)).toBe(2);
  });

  it('badges 未定義でも落ちない', () => {
    expect(isEarned({}, 'first_practice')).toBe(false);
    expect(earnedCount({})).toBe(0);
  });
});

describe('badgesWithStatus', () => {
  it('カタログ順で earned フラグを付ける', () => {
    const result = badgesWithStatus({ badges: ['streak_3'] });
    expect(result).toHaveLength(BADGES.length);
    expect(result.map((b) => b.id)).toEqual(BADGES.map((b) => b.id));
    expect(result.find((b) => b.id === 'streak_3').earned).toBe(true);
    expect(result.find((b) => b.id === 'first_practice').earned).toBe(false);
  });
});

describe('newlyEarned', () => {
  it('新たに増えたバッジのメタを返す', () => {
    const gained = newlyEarned(['first_practice'], ['first_practice', 'streak_3']);
    expect(gained.map((b) => b.id)).toEqual(['streak_3']);
  });

  it('変化なしなら空', () => {
    expect(newlyEarned(['first_practice'], ['first_practice'])).toEqual([]);
  });

  it('カタログに無いidは無視する', () => {
    expect(newlyEarned([], ['unknown_badge'])).toEqual([]);
  });
});

