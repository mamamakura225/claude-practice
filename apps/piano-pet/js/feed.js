// ===== えさやりの純粋ロジック =====
// コインの使い道その2（ショップの装備に対し、こちらは消費型）。
// えさをあげると「なかよし度(affinity)」が増える。コインの消費総額は
// pet.foodSpent に積み上げ、記録の編集・削除時の全再計算（recomputeState）で
// 所持コインが復活しないようにする（装備の spentCoins と同じ役割）。
// 価格は #250 で SHOP_ITEMS と揃えて半額化（ミルクの 7.5 は 7 に切り下げ、fish5<milk7<treat15）。
export const FOODS = [
  { id: 'fish',  name: 'おさかな', price: 5, icon: '🐟', affinity: 1 },
  { id: 'milk',  name: 'ミルク',   price: 7, icon: '🥛', affinity: 1 },
  { id: 'treat', name: 'ケーキ', price: 15, icon: '🍰', affinity: 3 },
];

export function foodById(id) {
  return FOODS.find((f) => f.id === id) ?? null;
}

// ===== なかよしレベルとご褒美（#124・#216） =====
// affinity（なかよし度）のしきい値で「なかよしレベル」が上がり、ご褒美が解放される。
// 解放状態は affinity から決定的に導出する（専用フラグを持たない）。affinity は
// recomputeState が pet ごと保持するため、全再計算でも解放状態は矛盾しない。
//
// 刻みは「えさやりの成果がすぐ見える」よう前半ほど近い（#216）。レベル番号で報酬を判定している
// 消費側: shop.unlockLevel / bondCelebrateChance / recordClipChance / tierFromBond / エンブレム。
export const AFFINITY_LEVELS = [
  { level: 1, name: 'ともだち',         min: 0,  reward: 'いっしょに あそぼう' },
  { level: 2, name: 'なかよし',         min: 3,  reward: 'ホームの ねこに ハートの しるしが つくよ' },
  { level: 3, name: 'だいすき',         min: 7,  reward: 'ねこの ひょうじょうが もっと ゆたかに なるよ' },
  { level: 4, name: 'だいだいすき',     min: 12, reward: 'なでると ときどき とくべつな えんしゅつ' },
  { level: 5, name: 'ベストフレンド',   min: 18, reward: 'ハートが キラキラ ひかって えんしゅつも ふえるよ' },
  { level: 6, name: 'きずな',           min: 25, reward: 'とくべつな えんしゅつが もっと でやすく なるよ' },
  { level: 7, name: 'さいこうのなかま', min: 33, reward: 'なで えんしゅつが さらに でやすく なるよ' },
  { level: 8, name: 'えいえんのきずな', min: 42, reward: 'さいこうの なかよし えんしゅつ' },
];

// affinity 値（数値）→ 現在のなかよしレベル情報＋次レベルへの進捗。
export function affinityLevel(value) {
  const v = Math.max(0, Number(value) || 0);
  let idx = 0;
  for (let i = 0; i < AFFINITY_LEVELS.length; i += 1) {
    if (v >= AFFINITY_LEVELS[i].min) idx = i;
  }
  const cur = AFFINITY_LEVELS[idx];
  const next = AFFINITY_LEVELS[idx + 1] ?? null;
  return {
    level: cur.level,
    name: cur.name,
    min: cur.min,
    value: v,
    next,
    isMax: !next,
    toNext: next ? next.min - v : 0,
    ratio: next ? (v - cur.min) / (next.min - cur.min) : 1,
  };
}

// なかよし最大のあとは 10 ごとに「きずなの ほし」が1つ。保存せず affinity から導く。最大の前は null
export function bondStars(value) {
  const over = (Number(value) || 0) - AFFINITY_LEVELS.at(-1).min;
  return over < 0 ? null : { stars: Math.floor(over / 10), toNext: 10 - (over % 10) };
}

// 全ご褒美に解放フラグ（unlocked）を付けて返す。ショップの解放リスト表示用。
export function affinityRewards(value) {
  const current = affinityLevel(value).level;
  return AFFINITY_LEVELS.map((l) => ({
    level: l.level,
    name: l.name,
    min: l.min,
    reward: l.reward,
    unlocked: current >= l.level,
  }));
}

// なでなで時に「とくべつな えんしゅつ」(playCelebrate) が出る確率。
// なかよしレベル4で解放、レベルが上がるほど出やすくなる（#124 専用演出 / #216 で 8段階へ再マップ）。
export function bondCelebrateChance(level) {
  if (level >= 8) return 0.55;
  if (level >= 7) return 0.5;
  if (level >= 6) return 0.4;
  if (level >= 5) return 0.3;
  if (level >= 4) return 0.2;
  return 0;
}

// 練習記録のあと、短尺動画クリップが出る確率（#227・#296で 12/20/30/40 → 25/40/55/70 に引き上げ。
// 引き上げの理由は docs/features.md「記録の動画クリップ演出」の設計判断）。なかよしレベルが上がるほど出やすい。
// なでなで（bondCelebrateChance）と違い Lv1 から出るのは、記録が1日数回しかなく、始めたばかりの
// 子が一度も見られないまま終わるのを避けるため。目標達成の記録は確率を飛ばして必ず再生する（app.js）。
export function recordClipChance(level) {
  if (level >= 8) return 0.70;
  if (level >= 6) return 0.55;
  if (level >= 4) return 0.40;
  return 0.25;
}

// これまでにえさへ使ったコイン総額（recomputeState の spent 計算に合算する）
export function foodSpent(state) {
  return state.pet?.foodSpent ?? 0;
}

export function affinity(state) {
  return state.pet?.affinity ?? 0;
}

// えさやり可否：実在するえさで、コインが価格以上
export function canFeed(state, id) {
  const food = foodById(id);
  if (!food) return false;
  return (state.pet?.coins ?? 0) >= food.price;
}

// えさをあげる：コインを引き、なかよし度と消費総額を加算した新 state を返す（不可なら無変更）
export function feedCat(state, id) {
  if (!canFeed(state, id)) return state;
  const food = foodById(id);
  return {
    ...state,
    pet: {
      ...state.pet,
      coins: state.pet.coins - food.price,
      affinity: (state.pet.affinity ?? 0) + food.affinity,
      foodSpent: (state.pet.foodSpent ?? 0) + food.price,
    },
  };
}
