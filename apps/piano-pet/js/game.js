// ===== ゲームロジック（純粋関数群） =====

import { combineSongs, songTotals, isSongMaster } from './record-form.js';
import { AFFINITY_LEVELS } from './feed.js';
import { isDate } from './storage.js';
import { itemById } from './shop.js';

// ----- レベル・XP -----

// 各レベルに到達するために必要な累計XP
function xpForLevel(level) {
  if (level <= 1) return 0;
  if (level === 2) return 20;
  if (level === 3) return 50;
  if (level === 4) return 90;
  if (level === 5) return 140;
  // レベル6以降：前レベルから+60ずつ
  return 140 + (level - 5) * 60;
}

export function calcLevel(totalXp) {
  let lv = 1;
  while (xpForLevel(lv + 1) <= totalXp) lv++;
  return lv;
}

// レベルバー表示用：現レベル内の進捗情報
export function xpProgress(totalXp) {
  const level = calcLevel(totalXp);
  const floor = xpForLevel(level);
  const ceiling = xpForLevel(level + 1);
  return {
    level,
    xpInLevel: totalXp - floor,
    xpPerLevel: ceiling - floor,
    toNextLevel: ceiling - totalXp,
  };
}

// ----- 今日の目標 -----

// 1日の練習目標（回数）の既定値。親が調整しないときの初期値（#238）。
export const DAILY_GOAL = 10;

// 親が調整できる目標回数の範囲（#238）。
const MIN_DAILY_GOAL = 5;
const MAX_DAILY_GOAL = 20;

// 目標達成ボーナスの閾値（#238で意図的に「固定10」に据え置き）。
// 可変目標（pet.dailyGoal）とは分離する。recomputeState は全履歴に calcRewards を
// 再適用するため、報酬閾値を可変目標に連動させると過去の記録のコインまで遡って
// 増減してしまう（下げれば水増し・上げれば娘のコインが減る）。表示上の目標だけを可変にし、
// 報酬計算はこの固定閾値で安定させる。
export const GOAL_BONUS_THRESHOLD = 10;

// 親が入力した目標回数を有効範囲（5〜20の整数）に丸める（#238）。
// 未設定（null/undefined/空文字）や数値化できない値は既定 DAILY_GOAL に落とす
// （Number(null)===0 の JS 仕様で「未設定」が最小値に化けるのを防ぐ）。
export function clampDailyGoal(value) {
  if (value === null || value === undefined || value === '') return DAILY_GOAL;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DAILY_GOAL;
  return Math.min(MAX_DAILY_GOAL, Math.max(MIN_DAILY_GOAL, n));
}

// その日の合計回数と目標への進捗を返す
export function dailyProgress(sessions, date, goal = DAILY_GOAL) {
  const count = (sessions ?? [])
    .filter((s) => s.date === date)
    .reduce((sum, s) => sum + (Number(s.totalCount) || 0), 0);
  return {
    count,
    goal,
    remaining: Math.max(0, goal - count),
    achieved: count >= goal,
    ratio: goal > 0 ? Math.min(1, count / goal) : 0,
  };
}

// その記録で「今日の目標にはじめて届いた」かを判定する（#227）。達成したあとの追加記録では
// false になり、同じ日に何度も動画が出ない。日付は常に todayStr() で測るので過去日の記録では
// 立たない（今日の合計が動かないため）。
export function crossedDailyGoal(prevSessions, nextSessions, date, goal) {
  return !dailyProgress(prevSessions, date, goal).achieved
      && dailyProgress(nextSessions, date, goal).achieved;
}

// 目標の 🐾 の粒。15 を超える目標は10粒に割る（floor なので、満たすまで最後の1粒は埋まらない）
export function goalPaws(count, target) {
  const n = target > 15 ? 10 : target;
  return { n, filled: Math.min(n, Math.floor((count * n) / target)) };
}

// 間に3日以上の空白（バッジ okaeri と ホームの おかえり で同じ境界）
const isLongGap = (from, to) => dayDiff(from, to) - 1 >= 3;

// 最後の記録から3日以上あいているか（記録なし・先の日付の記録があるときは false）
export function isAway(sessions, today) {
  const last = sessions.map((s) => s.date).filter(isDate).sort().at(-1);
  return !!last && isLongGap(last, today);
}

// ----- ストリーク -----

// 同時に持てるお休み券の上限
export const MAX_FREEZES = 2;

// お休み券を付与するマイルストーン（3日 / 7日ごと）
function isFreezeMilestone(streakCurrent) {
  return streakCurrent === 3 || (streakCurrent > 0 && streakCurrent % 7 === 0);
}

export function updateStreak(streak, practiceDate) {
  const last = streak.lastPracticeDate;
  const freezes = streak.freezes ?? 0;

  // 同日の二重記録はストリークを変化させない
  if (last === practiceDate) return { ...streak, freezes, frozeDays: 0 };

  // 初回、または前日に練習していれば連続
  if (last === null || prevDay(practiceDate) === last) {
    const current = last === null ? 1 : streak.current + 1;
    return { current, best: Math.max(streak.best, current), lastPracticeDate: practiceDate, freezes, frozeDays: 0 };
  }

  // 間が空いた：抜けた日数ぶんのお休み券があれば連続を維持（消費）
  const missed = dayDiff(last, practiceDate) - 1;
  if (missed >= 1 && freezes >= missed) {
    const current = streak.current + 1;
    return {
      current,
      best: Math.max(streak.best, current),
      lastPracticeDate: practiceDate,
      freezes: freezes - missed,
      frozeDays: missed,
    };
  }

  // 救済できない → 1からリセット
  return { current: 1, best: Math.max(streak.best, 1), lastPracticeDate: practiceDate, freezes, frozeDays: 0 };
}

// ----- コイン・XP報酬計算 -----

export function calcRewards(totalCount, streakCurrent) {
  let coins = totalCount;
  let xp = totalCount;

  // 目標達成ボーナス（GOAL_BONUS_THRESHOLD=10 回以上・固定）。
  // 可変目標（pet.dailyGoal）とは分離＝過去の記録を再計算しても金額が動かない（#238）。
  if (totalCount >= GOAL_BONUS_THRESHOLD) {
    coins += 5;
    xp += 3;
  }

  // ストリークマイルストーンボーナス（その日のストリークがちょうど達成した回数）
  if (streakCurrent === 7) coins += 30;
  else if (streakCurrent === 3) coins += 10;

  return { coins, xp };
}

// ----- レッスン日（#393） -----

// レッスン日の固定報酬。自宅練習の報酬（calcRewards）とは独立で、練習も記録した日は上乗せ。
export const LESSON_COINS = 10;
export const LESSON_XP = 5;

// 今日以前の有効なレッスン日（YYYY-MM-DD・昇順・重複なし）。先の予定は対象外で、その日が来たら加算される。
export function lessonDaysUpTo(lessonDates, today) {
  const valid = (Array.isArray(lessonDates) ? lessonDates : [])
    .filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today);
  return [...new Set(valid)].sort();
}

// まだ連続に反映されていないレッスン日が、記録しようとする日付までにあるか。
// あれば applySession の逐次更新ではなく全再計算で確定する（app.js submitRecord）。
export function hasUncreditedLesson(state, date) {
  const last = state.streak?.lastPracticeDate ?? null;
  return lessonDaysUpTo(state.pet?.lessonDates, date).some((d) => last === null || d > last);
}

// ----- きょうのおまけ（#148） -----

// 練習した日だけ低確率で猫がくれるプチ報酬コイン。
export const BONUS_CHANCE = 0.2; // 低確率（その日初回の記録でのみ抽選）
export const BONUS_COINS = 3;    // 既存コインを流用したプチ報酬

// 0..1 の乱数を受け取り、当たれば付与コイン、外れれば0を返す（純粋関数・テスト可能）。
export function rollDailyBonus(roll) {
  return roll < BONUS_CHANCE ? BONUS_COINS : 0;
}

// ----- バッジ判定 -----

// 記録の間隔で決まるバッジは、あとから記録が増えると条件が消えるので、全再計算でも引き継ぐ
const KEPT_BADGES = ['okaeri', 'okaeri_5', 'reunion_song', 'reunion_3', 'comeback'];
export const keptBadges = (badges) => (badges ?? []).filter((id) => KEPT_BADGES.includes(id));

// 3日以上のブランク（カレンダー上の素の日付間隔。お休み券の救済は考慮しない）のあと、
// 3日以上連続で記録できた実績があるか（#309・comeback）。streak.current/best は
// お休み券で救済された連続も等しく含むため、既存の streak_* とは別に「本当に途切れた
// あとの立て直し」だけをここで検出する。
function hadComeback(sessions) {
  const dates = [...new Set(sessions.map((s) => s.date))].sort();
  let run = 1;
  let sawGap = false;
  for (let i = 1; i < dates.length; i += 1) {
    const missed = dayDiff(dates[i - 1], dates[i]) - 1;
    if (missed >= 3) {
      sawGap = true;
      run = 1;
    } else if (missed === 0) {
      run += 1;
    } else {
      run = 1;
    }
    if (sawGap && run >= 3) return true;
  }
  return false;
}

// バッジ id → { have, need }。獲得の判定（checkBadges）と画面の進み具合はここだけから出す。
export function badgeProgress(state) {
  const { sessions, streak, pet } = state;
  const numberOf = (r) => Number(r.totalCount) || 0;
  const uniqueDays = new Set(sessions.map((r) => r.date)).size;
  const totalCount = sessions.reduce((s, r) => s + numberOf(r), 0);
  const bestStreak = Math.max(streak.current, streak.best);
  // sessions は同日を1件にまとめてあるので totalCount はその日の合計そのもの
  const bestDay = sessions.reduce((m, r) => Math.max(m, numberOf(r)), 0);
  // 可変 pet.dailyGoal ではなく固定閾値を使う（#238と同じ理由＝目標変更で過去の資格が動かない）
  const goalDays = sessions.filter((r) => numberOf(r) >= GOAL_BONUS_THRESHOLD).length;

  // 日付の間隔を見るバッジは、実在する日付だけを使う
  const dates = [...new Set(sessions.map((r) => r.date))].filter(isDate).sort();
  const gaps = dates.filter((d, i) => i > 0 && isLongGap(dates[i - 1], d)).length;
  let weekBest = 0;
  for (let i = 0, from = 0; i < dates.length; i += 1) {
    while (dayDiff(dates[from], dates[i]) > 6) from += 1;
    weekBest = Math.max(weekBest, i - from + 1);
  }
  const span = dates.length ? dayDiff(dates[0], dates[dates.length - 1]) : 0;

  // 曲名は trim だけして比べる（song-color.js の songHue と同じ扱い＝別の色がつく曲は別の曲）
  const songNames = new Set();
  let maxDaySongs = 0;        // 曲名だけを見る（songs_* / repertoire_day_5）
  let maxSongInDay = 0;
  const playedDays = new Map();   // 曲 → 弾いた日（回数0の行は数えない）
  const daySongs = new Map();     // 日 → 弾いた曲
  for (const r of sessions) {
    const dayNames = new Set((r.songs ?? []).map((s) => String(s?.name ?? '').trim()).filter(Boolean));
    for (const name of dayNames) songNames.add(name);
    maxDaySongs = Math.max(maxDaySongs, dayNames.size);
    // まとめの記録は1曲が複数行に分かれうるので、合算してから見る
    for (const { name, count } of combineSongs(r.songs)) {
      maxSongInDay = Math.max(maxSongInDay, count);
      if (!isDate(r.date)) continue;
      if (!playedDays.has(name)) playedDays.set(name, new Set());
      playedDays.get(name).add(r.date);
      if (!daySongs.has(r.date)) daySongs.set(r.date, new Set());
      daySongs.get(r.date).add(name);
    }
  }
  const songDays = [...playedDays.values()].map((set) => [...set].sort());
  const bestSongDays = songDays.reduce((m, d) => Math.max(m, d.length), 0);
  const reunions = songDays.filter((d) => d.some((x, i) => i > 0 && dayDiff(d[i - 1], x) >= 14)).length;
  const perDaySongs = [...daySongs.values()].map((set) => set.size);
  const totals = songTotals(sessions);
  const masters = totals.filter((s) => isSongMaster(s.count)).length;

  // equippedItems（装備中）は外すと減る可逆トグルなので使わない。inventory（所持）は
  // 購入を取り消す手段が無く単調増加＝一度取ったバッジが着せ替えで剥がれない（#309レビュー）。
  // 未知IDは無視する（`?.slot !== 'scene'` だと undefined で true になり無償付与・#326）。
  const hasWearable = (state.inventory ?? []).some((id) => {
    const it = itemById(id);
    return it && it.slot !== 'scene';
  });
  const book = pet?.stampBook;
  const stamps = new Set([...(book?.pressed ?? []), ...(book?.done ?? []).flatMap((c) => c.dates ?? [])]).size;

  const p = (have, need) => ({ have, need });
  return {
    first_practice: p(sessions.length, 1),
    practice_again: p(uniqueDays, 2),
    days_10: p(uniqueDays, 10),
    days_20: p(uniqueDays, 20),
    challenge_100: p(totalCount, 100),
    challenge_300: p(totalCount, 300),
    challenge_500: p(totalCount, 500),
    challenge_1000: p(totalCount, 1000),
    streak_3: p(bestStreak, 3),
    streak_5: p(bestStreak, 5),
    streak_7: p(bestStreak, 7),
    streak_14: p(bestStreak, 14),
    streak_30: p(bestStreak, 30),
    month_30: p(uniqueDays, 30),
    days_50: p(uniqueDays, 50),
    days_100: p(uniqueDays, 100),
    day_20: p(bestDay, 20),
    big_day: p(bestDay, 50),
    song_day_10: p(maxSongInDay, 10),
    goal_hit_5: p(goalDays, 5),
    goal_hit_20: p(goalDays, 20),
    songs_5: p(songNames.size, 5),
    songs_10: p(songNames.size, 10),
    songs_20: p(songNames.size, 20),
    repertoire_day_5: p(maxDaySongs, 5),
    song_master_first: p(masters, 1),
    song_master_3: p(masters, 3),
    first_outfit: p(hasWearable ? 1 : 0, 1),
    affinity_max: p(Math.max(0, Number(pet?.affinity) || 0), AFFINITY_LEVELS.at(-1).min),
    comeback: p(hadComeback(sessions) ? 1 : 0, 1),
    okaeri: p(gaps, 1),
    okaeri_5: p(gaps, 5),
    week_3: p(weekBest, 3),
    days_75: p(uniqueDays, 75),
    days_150: p(uniqueDays, 150),
    piano_100days: p(span, 100),
    piano_365: p(span, 365),
    challenge_750: p(totalCount, 750),
    goal_hit_40: p(goalDays, 40),
    song_days_5: p(bestSongDays, 5),
    song_days_10: p(bestSongDays, 10),
    song_days_30: p(bestSongDays, 30),
    song_100: p(totals[0]?.count ?? 0, 100),
    song_master_5: p(masters, 5),
    reunion_song: p(reunions, 1),
    reunion_3: p(reunions, 3),
    day_songs_3: p(perDaySongs.reduce((m, n) => Math.max(m, n), 0), 3),
    concert_30: p(perDaySongs.filter((n) => n >= 3).length, 30),
    stamp_10: p(stamps, 10),
    card_1: p(book?.done?.length ?? 0, 1),
    days_5: p(uniqueDays, 5),
    week_5: p(weekBest, 5),
    challenge_50: p(totalCount, 50),
    challenge_200: p(totalCount, 200),
    goal_hit_1: p(goalDays, 1),
    goal_hit_10: p(goalDays, 10),
    songs_3: p(songNames.size, 3),
    song_days_3: p(bestSongDays, 3),
    stamp_30: p(stamps, 30),
    card_3: p(book?.done?.length ?? 0, 3),
  };
}

export function checkBadges(state) {
  const earned = new Set(state.badges);
  for (const [id, { have, need }] of Object.entries(badgeProgress(state))) {
    if (have >= need) earned.add(id);
  }
  return [...earned];
}

// ----- セッション適用（state を受け取り新 state + 報酬を返す） -----

export function applySession(state, { date, songs, totalCount }, bonusCoins = 0) {
  const updated = updateStreak(state.streak, date);
  const { coins, xp } = calcRewards(totalCount, updated.current);

  // マイルストーン到達でお休み券を付与（上限まで）
  const granted = isFreezeMilestone(updated.current) ? 1 : 0;
  const freezes = Math.min(MAX_FREEZES, updated.freezes + granted);
  const newStreak = {
    current: updated.current,
    best: updated.best,
    lastPracticeDate: updated.lastPracticeDate,
    freezes,
  };

  const newXp = state.pet.xp + xp;
  const newLevel = calcLevel(newXp);

  const newPet = {
    ...state.pet,
    xp: newXp,
    level: newLevel,
    coins: state.pet.coins + coins + bonusCoins,
  };

  // bonusCoins は乱数由来のため記録に保存し、全再計算（recomputeState）で復元する
  const record = { date, songs, totalCount, coinsEarned: coins, xpEarned: xp, bonusCoins };
  const partial = {
    ...state,
    pet: newPet,
    streak: newStreak,
    sessions: [record, ...state.sessions],
    // その日に再び記録したら墓標を外す（#319）
    deletedDates: (state.deletedDates ?? []).filter((d) => d !== date),
  };

  return {
    state: { ...partial, badges: checkBadges(partial) },
    rewards: {
      coins,
      xp,
      leveled: newLevel > state.pet.level,
      newLevel,
      frozeDays: updated.frozeDays,
      freezeGranted: freezes - updated.freezes,
      bonus: bonusCoins,
    },
  };
}

// ----- 全再計算（編集・削除後の整合用） -----

// sessions を唯一の正として、XP・レベル・コイン・ストリーク・バッジを
// ゼロから再計算する。記録を日付昇順で再生し applySession と同じ規則を辿る。
// spent は購入済みアイテムに使ったコイン総額（所持コイン = 獲得総額 - spent）。
export function recomputeState(state, spent = 0, today = todayStr()) {
  // 同日1件を入口で保証（運ばれてきた重複の二重清算を防ぐ・#316。重複なしなら元配列参照が返る）
  const sessions = mergeSameDaySessions(state.sessions ?? []);

  // 元の並びは保ちつつ、再生は日付昇順で行う。練習記録の無いレッスン日も1日分の「練習した日」として並べる（#393）。
  const bySessionDate = new Map(sessions.map((s, i) => [s.date, i]));
  const lessons = new Set(lessonDaysUpTo(state.pet?.lessonDates, today));
  const dates = [...new Set([...bySessionDate.keys(), ...lessons])].sort();

  let streak = { current: 0, best: 0, lastPracticeDate: null, freezes: 0 };
  let totalXp = 0;
  let earned = 0;
  const recomputed = sessions.slice();

  for (const date of dates) {
    const i = bySessionDate.get(date);
    const s = i === undefined ? null : sessions[i];
    const updated = updateStreak(streak, date);
    const granted = isFreezeMilestone(updated.current) ? 1 : 0;
    streak = {
      current: updated.current,
      best: updated.best,
      lastPracticeDate: updated.lastPracticeDate,
      freezes: Math.min(MAX_FREEZES, updated.freezes + granted),
    };
    if (s) {
      const { coins, xp } = calcRewards(s.totalCount, updated.current);
      totalXp += xp;
      earned += coins + (s.bonusCoins || 0); // きょうのおまけ（#148）は保存値を保持
      recomputed[i] = { ...s, coinsEarned: coins, xpEarned: xp };
    }
    // レッスン日は記録の有無によらず固定報酬を上乗せ（#393。coinsEarned には含めない）
    if (lessons.has(date)) {
      totalXp += LESSON_XP;
      earned += LESSON_COINS;
    }
  }

  const partial = {
    ...state,
    pet: {
      ...state.pet,
      xp: totalXp,
      level: calcLevel(totalXp),
      // coinGrant: 記録の外で足したコイン（データ混入の補填など）。獲得総額に足す
      coins: Math.max(0, earned + (state.pet?.coinGrant ?? 0) - spent),
    },
    streak,
    sessions: recomputed,
    // 記録が存在する日付は墓標から外す（削除後に再記録した／統合された・#319）
    deletedDates: (state.deletedDates ?? []).filter((d) => !recomputed.some((s) => s.date === d)),
    // バッジは取り直す（資格を失えば外れる。KEPT_BADGES だけは残す）
    badges: keptBadges(state.badges),
  };
  return { ...partial, badges: checkBadges(partial) };
}

// ----- ユーティリティ -----

// ローカルの暦日を YYYY-MM-DD で返す（UTC変換でズレないようローカル要素から組む）
export function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// 日付文字列の前日を返す（UTC基準で計算するのでタイムゾーン非依存）
function prevDay(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// 2つの日付文字列の差（日数）。to が from より後なら正（UTC基準）。
function dayDiff(fromStr, toStr) {
  const a = Date.parse(fromStr + 'T00:00:00Z');
  const b = Date.parse(toStr + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

// ----- 同日セッション統合 -----

// sessions 配列内の同じ日付のエントリを1件にまとめる（songs・totalCount を合算）。
// 変化がなければ元の配列参照をそのまま返す。
export function mergeSameDaySessions(sessions) {
  const seen = new Map();
  const result = [];
  for (const s of sessions) {
    const d = s.date;
    if (!seen.has(d)) {
      seen.set(d, result.length);
      result.push({ ...s, songs: [...(s.songs ?? [])], totalCount: Number(s.totalCount) || 0 });
    } else {
      const idx = seen.get(d);
      const prev = result[idx];
      result[idx] = {
        ...prev,
        // 同日同曲は1行に合算する（#186）
        songs: combineSongs([...prev.songs, ...(s.songs ?? [])]),
        totalCount: prev.totalCount + (Number(s.totalCount) || 0),
        // 付与値は非nullを勝たせる（#315・設計判断は docs/data-model.md）。...prev だけだと
        // 先勝ち側の値で上書きされ、当たったおまけ・親のスタンプが無言で消える。
        bonusCoins: Math.max(Number(prev.bonusCoins) || 0, Number(s.bonusCoins) || 0),
        praise: prev.praise ?? s.praise ?? null,
        tempo: prev.tempo ?? s.tempo ?? null,
      };
    }
  }
  return result.length === sessions.length ? sessions : result;
}
