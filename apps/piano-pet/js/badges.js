// ===== バッジ（実績）のカタログと純粋ヘルパー =====
// 取得判定と進み具合は game.js の badgeProgress / checkBadges が担い、state.badges に id 配列で
// 保存される。ここではその id に表示用メタ（名前・説明・アイコン）を対応づけ、
// 一覧表示や新規取得の差分計算を行う。

import { activeStorageKey } from './storage.js';

// best: 1日や1回の連続の最高記録で決まる（足し算でないので「あと N」を出さない）。値は説明の言い回し
// added: 50種・60種に増やしたぶん（見た印の無い端末では、これだけを新着にする）
// 表示順は易しい順（達成しやすいもの→難しいもの）
export const BADGES = [
  { id: 'first_practice', name: 'はじめての れんしゅう', desc: 'はじめて きろくした', icon: '🌱', shelf: 'つづけた', unit: 'かい' },
  { id: 'practice_again', name: 'また れんしゅうしたね', desc: '2にち きろくした', icon: '🐾', shelf: 'つづけた', unit: 'にち' },
  { id: 'goal_hit_1', name: 'はじめての 10かい', desc: '1にちで 10かい ひいた', icon: '✨', shelf: 'かいすう', unit: 'にち', added: true },
  { id: 'okaeri', name: 'おかえり！', desc: '3にち いじょう あけて きろくした', icon: '🏠', shelf: 'おかえり', unit: 'かい', added: true },
  { id: 'week_3', name: '7にちで 3にち', desc: '7にちの あいだに 3にち きろくした', icon: '📅', shelf: 'つづけた', unit: 'にち', added: true, best: 'おおくて' },
  { id: 'songs_3', name: '3つの きょく', desc: '3きょく れんしゅうした', icon: '🥁', shelf: 'きょく', unit: 'きょく', added: true },
  { id: 'streak_3', name: 'れんぞく 3にち', desc: '3にち つづけて れんしゅう', icon: '🔥', shelf: 'つづけた', unit: 'にち', best: 'ながくて' },
  { id: 'challenge_50', name: '50かい チャレンジ', desc: 'ぜんぶで 50かい ひいた', icon: '🍭', shelf: 'かいすう', unit: 'かい', added: true },
  { id: 'song_days_3', name: 'また あえた きょく', desc: 'おなじ きょくを 3にち ひいた', icon: '💌', shelf: 'きょく', unit: 'にち', added: true },
  { id: 'song_day_10', name: 'くりかえし めいじん', desc: 'おなじ きょくを 1にちで 10かい ひいた', icon: '🔁', shelf: 'きょく', unit: 'かい', best: 'おおくて' },
  { id: 'day_songs_3', name: 'ちいさな おんがくかい', desc: '1にちで 3きょく ひいた', icon: '🎤', shelf: 'きょく', unit: 'きょく', added: true, best: 'おおくて' },
  { id: 'days_5', name: 'きろく 5にち', desc: '5にち きろくした', icon: '🌼', shelf: 'つづけた', unit: 'にち', added: true },
  { id: 'streak_5', name: 'れんぞく 5にち', desc: '5にち つづけて れんしゅう', icon: '✋', shelf: 'つづけた', unit: 'にち', best: 'ながくて' },
  { id: 'week_5', name: '7にちで 5にち', desc: '7にちの あいだに 5にち きろくした', icon: '🐝', shelf: 'つづけた', unit: 'にち', added: true, best: 'おおくて' },
  { id: 'day_20', name: 'いっぱい ひけたね', desc: '1にちで 20かい ひいた', icon: '🍓', shelf: 'かいすう', unit: 'かい', best: 'おおくて' },
  { id: 'songs_5', name: 'いろいろな きょく', desc: '5きょく れんしゅうした', icon: '🎵', shelf: 'きょく', unit: 'きょく' },
  { id: 'song_days_5', name: 'なかよしの きょく', desc: 'おなじ きょくを 5にち ひいた', icon: '🤝', shelf: 'きょく', unit: 'にち', added: true },
  { id: 'reunion_song', name: 'ひさしぶりの きょく', desc: '14にち いじょう あけて おなじ きょくを ひいた', icon: '👋', shelf: 'きょく', unit: 'きょく', added: true },
  { id: 'streak_7', name: 'れんぞく 7にち', desc: '7にち つづけて れんしゅう', icon: '⭐', shelf: 'つづけた', unit: 'にち', best: 'ながくて' },
  { id: 'goal_hit_5', name: 'もくひょう たっせい', desc: '1にち10かい いじょうの ひが 5にち', icon: '🎯', shelf: 'かいすう', unit: 'にち' },
  { id: 'first_outfit', name: 'おきがえ じょうず', desc: 'ねこの おようふくを かった', icon: '👕', shelf: 'ねこ', unit: 'こ' },
  { id: 'stamp_10', name: 'ぺたぺた 10こ', desc: 'ねこスタンプを 10こ おした', icon: '🐱', shelf: 'ねこ', unit: 'こ', added: true },
  { id: 'card_1', name: 'ごほうび 1まいめ', desc: 'ごほうびカードを 1まい おえた', icon: '🎁', shelf: 'ねこ', unit: 'こ', added: true },
  { id: 'days_10', name: 'きろく 10にち', desc: '10にち きろくした', icon: '🌷', shelf: 'つづけた', unit: 'にち' },
  { id: 'goal_hit_10', name: 'もくひょう 10にち', desc: '1にち10かい いじょうの ひが 10にち', icon: '🔔', shelf: 'かいすう', unit: 'にち', added: true },
  { id: 'challenge_100', name: '100かい チャレンジ', desc: 'ぜんぶで 100かい ひいた', icon: '💯', shelf: 'かいすう', unit: 'かい' },
  { id: 'challenge_200', name: '200かい チャレンジ', desc: 'ぜんぶで 200かい ひいた', icon: '🍩', shelf: 'かいすう', unit: 'かい', added: true },
  { id: 'streak_14', name: 'れんぞく 14にち', desc: '14にち つづけて れんしゅう', icon: '🌈', shelf: 'つづけた', unit: 'にち', best: 'ながくて' },
  { id: 'days_20', name: 'きろく 20にち', desc: '20にち きろくした', icon: '🍀', shelf: 'つづけた', unit: 'にち' },
  { id: 'songs_10', name: 'きょく 10きょく', desc: '10きょく れんしゅうした', icon: '🎼', shelf: 'きょく', unit: 'きょく' },
  { id: 'song_days_10', name: 'だいすきな きょく', desc: 'おなじ きょくを 10にち ひいた', icon: '💗', shelf: 'きょく', unit: 'にち', added: true },
  { id: 'reunion_3', name: 'おもいでの 3きょく', desc: 'ひさしぶりの きょくが 3きょく', icon: '📖', shelf: 'きょく', unit: 'きょく', added: true },
  { id: 'repertoire_day_5', name: 'きょうは いろいろ', desc: '1にちで 5きょく れんしゅうした', icon: '🎶', shelf: 'きょく', unit: 'きょく', best: 'おおくて' },
  { id: 'challenge_300', name: '300かい チャレンジ', desc: 'ぜんぶで 300かい ひいた', icon: '🎈', shelf: 'かいすう', unit: 'かい' },
  { id: 'big_day', name: 'がんばりや', desc: '1にちで 50かい ひいた', icon: '💪', shelf: 'かいすう', unit: 'かい', best: 'おおくて' },
  { id: 'song_master_first', name: 'きょくマスター デビュー', desc: '1つの きょくを 50かい ひいた', icon: '🥇', shelf: 'きょく', unit: 'かい' },
  { id: 'song_100', name: 'ひとつを 100かい', desc: '1つの きょくを 100かい ひいた', icon: '🔂', shelf: 'きょく', unit: 'かい', added: true },
  { id: 'goal_hit_20', name: 'もくひょう めいじん', desc: '1にち10かい いじょうの ひが 20にち', icon: '🏹', shelf: 'かいすう', unit: 'にち' },
  { id: 'month_30', name: '1かげつ がんばった', desc: '30にち きろくした', icon: '🏆', shelf: 'つづけた', unit: 'にち' },
  { id: 'stamp_30', name: 'ぺたぺた 30こ', desc: 'ねこスタンプを 30こ おした', icon: '🐈', shelf: 'ねこ', unit: 'こ', added: true },
  { id: 'card_3', name: 'ごほうび 3まいめ', desc: 'ごほうびカードを 3まい おえた', icon: '🎀', shelf: 'ねこ', unit: 'こ', added: true },
  { id: 'okaeri_5', name: 'なんどでも おかえり', desc: 'おかえりが 5かい', icon: '🤗', shelf: 'おかえり', unit: 'かい', added: true },
  { id: 'streak_30', name: 'れんぞく 30にち', desc: '30にち つづけて れんしゅう', icon: '👑', shelf: 'つづけた', unit: 'にち', best: 'ながくて' },
  { id: 'days_50', name: 'きろく 50にち', desc: '50にち きろくした', icon: '🗓️', shelf: 'つづけた', unit: 'にち' },
  { id: 'song_days_30', name: 'ずっと いっしょの きょく', desc: 'おなじ きょくを 30にち ひいた', icon: '🧸', shelf: 'きょく', unit: 'にち', added: true },
  { id: 'concert_30', name: 'おんがくかい 30にち', desc: '3きょく いじょうの ひが 30にち', icon: '🎪', shelf: 'きょく', unit: 'にち', added: true },
  { id: 'songs_20', name: 'きょく 20きょく', desc: '20きょく れんしゅうした', icon: '🎹', shelf: 'きょく', unit: 'きょく' },
  { id: 'comeback', name: 'また はしりだしたね', desc: 'おやすみの あと また れんしゅうを つづけた', icon: '🌤️', shelf: 'おかえり', unit: 'かい' },
  { id: 'affinity_max', name: 'ねこと だいの なかよし', desc: 'なかよしレベルが さいこうに なった', icon: '💞', shelf: 'ねこ', unit: '💖' },
  { id: 'challenge_500', name: '500かい チャレンジ', desc: 'ぜんぶで 500かい ひいた', icon: '🚀', shelf: 'かいすう', unit: 'かい' },
  { id: 'goal_hit_40', name: 'もくひょう 40にち', desc: '1にち10かい いじょうの ひが 40にち', icon: '🥅', shelf: 'かいすう', unit: 'にち', added: true },
  { id: 'days_75', name: 'きろく 75にち', desc: '75にち きろくした', icon: '🌻', shelf: 'つづけた', unit: 'にち', added: true },
  { id: 'piano_100days', name: 'ピアノと 100にち', desc: 'はじめての きろくから 100にち たって きろくした', icon: '🕯️', shelf: 'つづけた', unit: 'にち', added: true },
  { id: 'song_master_3', name: 'きょくマスター 3きょく', desc: '3つの きょくを 50かいずつ ひいた', icon: '🎖️', shelf: 'きょく', unit: 'きょく' },
  { id: 'song_master_5', name: 'きょくマスター 5きょく', desc: '5つの きょくを 50かいずつ ひいた', icon: '🏅', shelf: 'きょく', unit: 'きょく', added: true },
  { id: 'days_100', name: '100にち きろく', desc: '100にち きろくした', icon: '🎂', shelf: 'つづけた', unit: 'にち' },
  { id: 'challenge_750', name: '750かい チャレンジ', desc: 'ぜんぶで 750かい ひいた', icon: '🛸', shelf: 'かいすう', unit: 'かい', added: true },
  { id: 'challenge_1000', name: '1000かい チャレンジ', desc: 'ぜんぶで 1000かい ひいた', icon: '🌟', shelf: 'かいすう', unit: 'かい' },
  { id: 'days_150', name: 'きろく 150にち', desc: '150にち きろくした', icon: '🌳', shelf: 'つづけた', unit: 'にち', added: true },
  { id: 'piano_365', name: 'ピアノと 1ねん', desc: 'はじめての きろくから 1ねん たって きろくした', icon: '🎊', shelf: 'つづけた', unit: 'にち', added: true },
];

export function badgeById(id) {
  return BADGES.find((b) => b.id === id) ?? null;
}

export function isEarned(state, id) {
  return (state?.badges ?? []).includes(id);
}

// カタログ順に取得状況を付与して返す
export function badgesWithStatus(state) {
  return BADGES.map((b) => ({ ...b, earned: isEarned(state, b.id) }));
}

export function earnedCount(state) {
  return BADGES.reduce((n, b) => n + (isEarned(state, b.id) ? 1 : 0), 0);
}

// 取得前後の badges 配列を比べ、新たに取得した（カタログに存在する）バッジを返す
export function newlyEarned(prevBadges = [], nextBadges = []) {
  const before = new Set(prevBadges);
  return nextBadges
    .filter((id) => !before.has(id) && badgeById(id))
    .map((id) => badgeById(id));
}

// ===== 新着（端末ローカル・アカウント別。同期しない） =====
let seenMemory = null;   // 保存に失敗しても、この起動のあいだは見たことにする
const seenKey = () => `${activeStorageKey()}:badges-seen`;

function readSeen() {
  const key = seenKey();
  if (seenMemory?.key === key) return seenMemory.ids;
  try {
    const ids = JSON.parse(localStorage.getItem(key));
    return Array.isArray(ids) ? ids : null;
  } catch {
    return null;
  }
}

export function unseenBadges(state) {
  const seen = readSeen();
  return BADGES.filter((b) => isEarned(state, b.id) && (seen ? !seen.includes(b.id) : b.added));
}

export function markBadgesSeen(state) {
  // 獲得の無い端末に空の印を残すと、合流後に旧30種まで新着になる
  if (!readSeen() && !state.badges?.length) return;
  // いちど見た印は残す（記録を消して取り直したぶんは、また知らせない）
  const ids = [...new Set([...(readSeen() ?? []), ...(state.badges ?? [])])];
  seenMemory = { key: seenKey(), ids };
  try { localStorage.setItem(seenMemory.key, JSON.stringify(ids)); } catch { /* 印が残らないだけ */ }
}
