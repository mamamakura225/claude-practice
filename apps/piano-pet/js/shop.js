// ===== ショップの純粋ロジック =====
// アイテムIDと装備時の見た目は cat-image.js の ITEM_BOX / ITEM_ANCHOR_TYPE に対応する。
// slot は装備スロット（同一スロットは1つだけ装備できる）。
// unlockLevel は購入解放に必要な「なかよしレベル」(#126・価格帯で割当)。判定は購入時のみ
// （canBuy）に効き、装備・描画は所持/装備のみで判定＝affinity 低下でも所持品は保持される。
import { affinityLevel, foodSpent } from './feed.js';

export const SHOP_ITEMS = [
  { id: 'ribbon', name: 'あかい リボン', price: 25, slot: 'neck', icon: '🎀', unlockLevel: 1 },
  { id: 'bowtie', name: 'ループリボン', price: 35, slot: 'neck', icon: '🎗️', unlockLevel: 1 },
  { id: 'hat', name: 'むぎわら ぼうし', price: 40, slot: 'head', icon: '👒', unlockLevel: 1 },
  { id: 'cap', name: 'キャップ', price: 40, slot: 'head', icon: '🧢', unlockLevel: 1 },
  { id: 'bowTieBlue', name: 'みずたまの ネクタイ', price: 40, slot: 'neck', icon: '👔', unlockLevel: 1 },
  { id: 'flower', name: 'おはな', price: 45, slot: 'head', icon: '🌸', unlockLevel: 2 },
  { id: 'bandana', name: 'バンダナ', price: 45, slot: 'neck', icon: '🔺', unlockLevel: 2 },
  { id: 'collar', name: 'ほしの くびわ', price: 50, slot: 'neck', icon: '⭐', unlockLevel: 2 },
  { id: 'strawberryHat', name: 'いちごの ぼうし', price: 50, slot: 'head', icon: '🍓', unlockLevel: 2 },
  { id: 'beret', name: 'ベレーぼう', price: 55, slot: 'head', icon: '🎨', unlockLevel: 2 },
  { id: 'bell', name: 'すずのくびわ', price: 55, slot: 'neck', icon: '🔔', unlockLevel: 2 },
  { id: 'partyHat', name: 'パーティぼうし', price: 55, slot: 'head', icon: '🥳', unlockLevel: 2 },
  { id: 'scarf', name: 'マフラー', price: 60, slot: 'neck', icon: '🧣', unlockLevel: 4 },
  { id: 'headphones', name: 'ヘッドホン', price: 60, slot: 'head', icon: '🎧', unlockLevel: 2 },
  { id: 'glasses', name: 'めがね', price: 65, slot: 'face', icon: '👓', unlockLevel: 4 },
  { id: 'roundGlasses', name: 'まるめがね', price: 65, slot: 'face', icon: '🕶️', unlockLevel: 4 },
  { id: 'sailorHat', name: 'セーラーぼう', price: 65, slot: 'head', icon: '⛵', unlockLevel: 4 },
  { id: 'bunnyEars', name: 'うさみみ', price: 65, slot: 'head', icon: '🐰', unlockLevel: 4 },
  { id: 'noteNecklace', name: 'おんぷの ペンダント', price: 65, slot: 'neck', icon: '🎵', unlockLevel: 4 },
  { id: 'sunglasses', name: 'サングラス', price: 70, slot: 'face', icon: '😎', unlockLevel: 4 },
  { id: 'gradCap', name: 'そつぎょうぼう', price: 70, slot: 'head', icon: '🎓', unlockLevel: 4 },
  { id: 'pearls', name: 'しんじゅの ネックレス', price: 70, slot: 'neck', icon: '📿', unlockLevel: 4 },
  { id: 'cape', name: 'ミニマント', price: 75, slot: 'back', icon: '🧥', unlockLevel: 6 },
  { id: 'heartGlasses', name: 'ハートめがね', price: 75, slot: 'face', icon: '😍', unlockLevel: 6 },
  { id: 'balloon', name: 'ふうせん', price: 80, slot: 'back', icon: '🎈', unlockLevel: 6 },
  { id: 'monocle', name: 'かためがね', price: 80, slot: 'face', icon: '🧐', unlockLevel: 6 },
  { id: 'starGlasses', name: 'ほしめがね', price: 80, slot: 'face', icon: '🤩', unlockLevel: 6 },
  { id: 'backpack', name: 'リュック', price: 85, slot: 'back', icon: '🎒', unlockLevel: 6 },
  { id: 'tophat', name: 'シルクハット', price: 90, slot: 'head', icon: '🎩', unlockLevel: 6 },
  { id: 'beeWings', name: 'はちのはね', price: 90, slot: 'back', icon: '🐝', unlockLevel: 6 },
  { id: 'dragonWings', name: 'ドラゴンの はね', price: 95, slot: 'back', icon: '🐉', unlockLevel: 6 },
  { id: 'medal', name: 'きんメダル', price: 100, slot: 'neck', icon: '🏅', unlockLevel: 6 },
  { id: 'guitar', name: 'ギター', price: 100, slot: 'back', icon: '🎸', unlockLevel: 6 },
  { id: 'wings', name: 'てんしのはね', price: 110, slot: 'back', icon: '🪽', unlockLevel: 6 },
  { id: 'butterflyWings', name: 'ちょうのはね', price: 120, slot: 'back', icon: '🦋', unlockLevel: 8 },
  { id: 'wizardHat', name: 'まほうの ぼうし', price: 120, slot: 'head', icon: '🧙', unlockLevel: 8 },
  { id: 'stars', name: 'ほしの はね', price: 125, slot: 'back', icon: '🌠', unlockLevel: 8 },
  { id: 'flowerCrown', name: 'はなかんむり', price: 130, slot: 'head', icon: '💮', unlockLevel: 8 },
  { id: 'crown', name: 'おうかん', price: 150, slot: 'head', icon: '👑', unlockLevel: 8 },
  // 置物・小物系（シーン配置型・#226）。slot:'scene' は排他なし複数配置で、装備とは別管理
  // （placedItems）。価格・解放Lvは既存帯に合わせる。描画枠・layer は cat-image.js の SCENE_BOX。
  { id: 'yarnBall', name: 'けいとだま', price: 40, slot: 'scene', icon: '🧶', unlockLevel: 1 },
  { id: 'fishToy', name: 'おさかなの ぬいぐるみ', price: 45, slot: 'scene', icon: '🐟', unlockLevel: 1 },
  { id: 'snowman', name: 'ゆきだるま', price: 45, slot: 'scene', icon: '⛄', unlockLevel: 1 },
  { id: 'lantern', name: 'ランタン', price: 50, slot: 'scene', icon: '🕯️', unlockLevel: 2 },
  { id: 'plant', name: 'かんようしょくぶつ', price: 55, slot: 'scene', icon: '🪴', unlockLevel: 2 },
  { id: 'cushion', name: 'クッション', price: 60, slot: 'scene', icon: '🛋️', unlockLevel: 2 },
  { id: 'teddy', name: 'くまのぬいぐるみ', price: 60, slot: 'scene', icon: '🧸', unlockLevel: 2 },
  { id: 'window', name: 'まど', price: 65, slot: 'scene', icon: '🪟', unlockLevel: 4 },
  { id: 'moon', name: 'おつきさま', price: 65, slot: 'scene', icon: '🌙', unlockLevel: 4 },
  { id: 'miniPiano', name: 'ミニピアノ', price: 70, slot: 'scene', icon: '🎹', unlockLevel: 4 },
  { id: 'present', name: 'プレゼントばこ', price: 75, slot: 'scene', icon: '🎁', unlockLevel: 4 },
  { id: 'tree', name: 'ミニツリー', price: 80, slot: 'scene', icon: '🎄', unlockLevel: 4 },
  { id: 'lamp', name: 'フロアランプ', price: 85, slot: 'scene', icon: '💡', unlockLevel: 6 },
  { id: 'rocket', name: 'ロケット', price: 85, slot: 'scene', icon: '🚀', unlockLevel: 6 },
  { id: 'sofa', name: 'ソファ', price: 90, slot: 'scene', icon: '🪑', unlockLevel: 6 },
  { id: 'rainbow', name: 'にじ', price: 100, slot: 'scene', icon: '🌈', unlockLevel: 6 },
];

// ショップの絞り込みカテゴリ（#299）。id は slot と一致させ、'all' だけ全件。
// 追加アイテムの slot が既知（head/face/neck/back/scene）でさえあれば、カテゴリ側の改修は要らない。
export const SHOP_CATEGORIES = [
  { id: 'all', name: 'ぜんぶ', icon: '🛍️' },
  { id: 'head', name: 'あたま', icon: '👒' },
  { id: 'face', name: 'かお', icon: '👓' },
  { id: 'neck', name: 'くび', icon: '🎀' },
  { id: 'back', name: 'せなか', icon: '🧥' },
  { id: 'scene', name: 'おきもの', icon: '🧸' },
];

// 未知のカテゴリidは 'all' と同じ（全件）に落とす＝一覧が空になって買えなくなる事故を避ける。
export function itemsInCategory(categoryId) {
  return SHOP_ITEMS.filter((it) => categoryId === 'all' || it.slot === categoryId || !SHOP_CATEGORIES.some((c) => c.id === categoryId));
}

export function itemById(id) {
  return SHOP_ITEMS.find((it) => it.id === id) ?? null;
}

export function isOwned(state, id) {
  return (state.inventory ?? []).includes(id);
}

// 所持アイテムの購入に使ったコイン総額。支払額ではなく現行価格で毎回導出するため、price を
// 変えると次の recomputeState で既存ユーザーへ差額が反映される（#250 の設計判断・features.md）。
export function spentCoins(state) {
  return (state.inventory ?? []).reduce((sum, id) => sum + (itemById(id)?.price ?? 0), 0);
}

// 装備購入＋えさやりに使ったコイン総額。全再計算（recomputeState）の spent 引数に使う。
// 所持コイン = 獲得総額 - この値。どちらかが漏れると編集・削除で消費分が復活してしまう。
export function spentTotal(state) {
  return spentCoins(state) + foodSpent(state);
}

export function isEquipped(state, id) {
  return (state.pet?.equippedItems ?? []).includes(id);
}

// 解放可否（#126）：現在のなかよしレベルが unlockLevel 以上か。
// affinity から決定的に導出（専用フラグなし）。購入時のみ参照し装備/描画では使わない。
export function isUnlocked(state, id) {
  const item = itemById(id);
  if (!item) return false;
  return affinityLevel(state.pet?.affinity ?? 0).level >= item.unlockLevel;
}

// 購入可否：未所持・実在アイテム・なかよしLv解放済み・コインが価格以上
export function canBuy(state, id) {
  const item = itemById(id);
  if (!item || isOwned(state, id) || !isUnlocked(state, id)) return false;
  return (state.pet?.coins ?? 0) >= item.price;
}

// 購入：コインを引き、インベントリに追加した新 state を返す（不可なら無変更）
export function buyItem(state, id) {
  if (!canBuy(state, id)) return state;
  const item = itemById(id);
  return {
    ...state,
    pet: { ...state.pet, coins: state.pet.coins - item.price, ...(state.pet.wishItem === id && { wishItem: null }) },
    inventory: [...(state.inventory ?? []), id],
  };
}

// ♡ ほしい（1つだけ）。持っている品・知らない id は無いものとして扱う
export function wishOf(state) {
  const item = itemById(state.pet?.wishItem);
  return item && !isOwned(state, item.id) ? item : null;
}

// 別の品へ移す／同じ品なら外す。なかよしLv未到達でも選べる
export function toggleWish(state, id) {
  if (!itemById(id) || isOwned(state, id)) return state;
  return { ...state, pet: { ...state.pet, wishItem: state.pet.wishItem === id ? null : id } };
}

// 装備：所持品のみ。同一スロットの既存装備は外してから付ける。
export function equipItem(state, id) {
  if (!isOwned(state, id)) return state;
  const slot = itemById(id)?.slot;
  const kept = (state.pet.equippedItems ?? []).filter((eid) => itemById(eid)?.slot !== slot);
  return { ...state, pet: { ...state.pet, equippedItems: [...kept, id] } };
}

export function unequipItem(state, id) {
  return {
    ...state,
    pet: {
      ...state.pet,
      equippedItems: (state.pet.equippedItems ?? []).filter((eid) => eid !== id),
    },
  };
}

// 装備のトグル（所持していなければ無変更）
export function toggleEquip(state, id) {
  if (!isOwned(state, id)) return state;
  return isEquipped(state, id) ? unequipItem(state, id) : equipItem(state, id);
}

// ----- 置物・小物系（シーン配置型・#226） -----
// 装備（slot排他あり・equippedItems）と分離し、排他なしで複数配置できる pet.placedItems を別管理する。
// equipItem/spentCoins/cleanItemLayout 等の装着ロジックには一切触れない。
export function isPlaced(state, id) {
  return (state.pet?.placedItems ?? []).includes(id);
}

// 配置：所持品のみ。排他しないので既存配置はそのまま追加する（重複は防ぐ）。
export function placeItem(state, id) {
  if (!isOwned(state, id) || isPlaced(state, id)) return state;
  return { ...state, pet: { ...state.pet, placedItems: [...(state.pet.placedItems ?? []), id] } };
}

export function unplaceItem(state, id) {
  return {
    ...state,
    pet: {
      ...state.pet,
      placedItems: (state.pet.placedItems ?? []).filter((pid) => pid !== id),
    },
  };
}

// 配置のトグル（所持していなければ無変更）
export function togglePlace(state, id) {
  if (!isOwned(state, id)) return state;
  return isPlaced(state, id) ? unplaceItem(state, id) : placeItem(state, id);
}
