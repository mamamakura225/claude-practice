import { describe, it, expect } from 'vitest';
import { mergeRewards, rewardItems, canStamp } from '../js/reward-view.js';

const reward = (over = {}) => ({ welcome: false, coins: 0, level: 0, bonus: 0, frozen: false, badges: [], ...over });
const types = (over) => rewardItems(reward(over)).map((i) => i.type);
const b = (n) => Array.from({ length: n }, (_, i) => ({ icon: '🌱', name: `b${i}` }));

describe('ごほうびの1枚に出すもの（#464）', () => {
  it('ぜんぶ入りは決まった順', () => {
    expect(types({ welcome: true, coins: 3, level: 2, bonus: 3, frozen: true, badges: b(1) }))
      .toEqual(['welcome', 'coins', 'level', 'bonus', 'freeze', 'badges']);
  });

  it('該当するものだけ。+0 コインは出さない（#396）', () => {
    expect(types({ coins: 5 })).toEqual(['coins']);
    expect(types({ badges: b(1) })).toEqual(['badges']);
    expect(types({})).toEqual([]);
  });

  it('バッジは3つまで並べ、残りは数', () => {
    expect(rewardItems(reward({ badges: b(3) }))[0]).toMatchObject({ more: 0 });
    const [item] = rewardItems(reward({ badges: b(5) }));
    expect(item.badges.map((x) => x.name)).toEqual(['b0', 'b1', 'b2']);
    expect(item.more).toBe(2);
  });

  it('続けて記録したぶんは足し合わせる', () => {
    expect(mergeRewards([
      reward({ welcome: true, coins: 1, level: 2, badges: b(1) }),
      reward({ coins: 2, bonus: 3, frozen: true, badges: b(2) }),
    ])).toMatchObject({ welcome: true, coins: 3, level: 2, bonus: 3, frozen: true, badges: { length: 3 } });
  });
});

describe('スタンプを おしに いけるか', () => {
  const today = '2026-12-10';
  const state = (count, { card = { id: 1, startDate: '2026-12-01', size: 7 }, pressed = [] } = {}) => ({
    pet: { stampBook: { card, pressed, done: [] } },
    sessions: [{ date: today, totalCount: count }],
  });

  it('目標に届いて、今日のスタンプが まだなら いける', () => {
    expect(canStamp(state(10), today, 10)).toBe(true);
  });

  it('届かない・カードなし・押した後は いけない', () => {
    expect(canStamp(state(10), today, 15)).toBe(false);
    expect(canStamp(state(9), today, 5)).toBe(false);   // 目標が10より少なくても、スタンプは10回から
    expect(canStamp(state(10, { card: null }), today, 10)).toBe(false);
    expect(canStamp(state(10, { pressed: [today] }), today, 10)).toBe(false);
  });
});
