import { describe, it, expect } from 'vitest';
import { goalPaws, isAway, badgeProgress } from '../js/game.js';
import { pickTreat, wishTreat } from '../js/home-view.js';
import { soonBadges } from '../js/badge-view.js';

const rec = (date, totalCount = 3) => ({ date, totalCount, songs: [{ name: 'A', count: totalCount }] });
const state = (sessions) => ({
  sessions, badges: [], inventory: [], streak: { current: 0, best: 0 }, pet: {},
});

describe('おかえり（isAway）', () => {
  it('空白2日では出ず、3日で出る', () => {
    expect(isAway([rec('2026-03-07')], '2026-03-10')).toBe(false);
    expect(isAway([rec('2026-03-06')], '2026-03-10')).toBe(true);
  });
  it('バッジ okaeri と同じ境界（月またぎ）', () => {
    for (const [last, away] of [['2026-02-26', false], ['2026-02-25', true]]) {
      expect(isAway([rec(last)], '2026-03-01')).toBe(away);
      expect(badgeProgress(state([rec(last), rec('2026-03-01')])).okaeri.have).toBe(away ? 1 : 0);
    }
  });
  it('直前の記録日は並びによらず最後の日', () => {
    expect(isAway([rec('2026-03-01'), rec('2026-03-08')], '2026-03-10')).toBe(false);
  });
  it('記録なし・今日の記録・先の日付の記録・壊れた日付では出ない', () => {
    expect(isAway([], '2026-03-10')).toBe(false);
    expect(isAway([rec('2026-03-01'), rec('2026-03-10')], '2026-03-10')).toBe(false);
    expect(isAway([rec('2026-03-01'), rec('2026-03-11')], '2026-03-10')).toBe(false);
    expect(isAway([rec('2026-13-40')], '2026-03-10')).toBe(false);
  });
});

describe('目標の 🐾（goalPaws）', () => {
  it('15までは目標ぶんの粒を、弾いた数だけ埋める', () => {
    expect(goalPaws(0, 10)).toEqual({ n: 10, filled: 0 });
    expect(goalPaws(3, 10)).toEqual({ n: 10, filled: 3 });
    expect(goalPaws(14, 15)).toEqual({ n: 15, filled: 14 });
    expect(goalPaws(30, 5)).toEqual({ n: 5, filled: 5 });
  });
  it('15を超える目標は10粒。満たすまで最後の1粒は埋めない', () => {
    expect(goalPaws(8, 16)).toEqual({ n: 10, filled: 5 });
    expect(goalPaws(19, 20)).toEqual({ n: 10, filled: 9 });
    expect(goalPaws(20, 20)).toEqual({ n: 10, filled: 10 });
  });
});

describe('つぎの おたのしみ', () => {
  const soon = [{ icon: '📅', name: 'きろく 10にち', have: 9, need: 10, unit: 'にち' }];
  const badge = { go: 'badges', label: '📅 バッジまで あと 1にち', text: 'きろく 10にち', ready: false };
  const progress = { text: '1/7', ready: false };
  it('押せるスタンプが最優先', () => {
    expect(pickTreat({ text: 'おして', ready: true }, soon)).toMatchObject({ go: 'stamp', text: 'おして', ready: true });
  });
  it('押せなければ いちばん近いバッジ', () => {
    expect(pickTreat(progress, soon)).toEqual(badge);
    expect(pickTreat(null, soon)).toEqual(badge);
  });
  it('バッジが無ければ スタンプの進捗。どちらも無ければ出さない', () => {
    expect(pickTreat(progress, [])).toMatchObject({ go: 'stamp', text: '1/7', ready: false });
    expect(pickTreat(null, [])).toBeNull();
  });
  it('近い順の累計型だけ（最高記録型・待つだけのものは出さない）', () => {
    const list = soonBadges(state(Array.from({ length: 9 }, (_, i) => rec(`2026-03-0${i + 1}`, 19))));
    expect(list[0].id).toBe('days_10');
    expect(list.some((b) => b.best || ['okaeri', 'piano_100days'].includes(b.id))).toBe(false);
    expect(soonBadges(state([]))).toEqual([]);
  });
});

describe('つぎの おたのしみ：♡ ほしいもの', () => {
  const soon = [{ icon: '📅', name: 'きろく 10にち', have: 9, need: 10, unit: 'にち' }];
  const wishing = (pet, inventory = []) => wishTreat({ inventory, pet: { coins: 0, affinity: 0, ...pet } });
  it('押せるスタンプの次、近いバッジより先', () => {
    const wish = wishing({ wishItem: 'ribbon' });
    expect(pickTreat({ text: 'おして', ready: true }, soon, wish).go).toBe('stamp');
    expect(pickTreat({ text: '1/7', ready: false }, soon, wish)).toBe(wish);
    expect(pickTreat(null, soon, wish)).toBe(wish);
  });
  it('足りない・足りる・Lv未到達の文言', () => {
    expect(wishing({ wishItem: 'ribbon', coins: 5 })).toMatchObject({ go: 'shop', item: 'ribbon', text: '♡ あかい リボン まで あと 20 コイン', ready: false });
    expect(wishing({ wishItem: 'ribbon', coins: 25 })).toMatchObject({ text: '♡ あかい リボン が かえるよ！', ready: true });
    expect(wishing({ wishItem: 'scarf', coins: 999 })).toMatchObject({ label: '♡ マフラー', text: 'なかよしLv 4 で あえる', ready: false });
  });
  it('未選択・持っている品・知らない id では出さない', () => {
    expect(wishing({})).toBeNull();
    expect(wishing({ wishItem: 'ribbon' }, ['ribbon'])).toBeNull();
    expect(wishing({ wishItem: 'nope' })).toBeNull();
  });
});
