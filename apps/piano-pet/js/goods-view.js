// ===== 持ち物を見せる画面の描画（遅延読込）：おみせ・買う確認の絵・きせかえ中の持ち物。操作は app.js =====
import { state } from './state.js';
import { escapeHtml, setText } from './html.js';
import { SHOP_ITEMS, SHOP_CATEGORIES, itemsInCategory, itemById, isOwned, isEquipped, isPlaced, isUnlocked, canBuy, wishOf } from './shop.js';
import { FOODS, canFeed, affinity, affinityLevel, affinityRewards, bondStars } from './feed.js';
import { itemImageSrc, itemLayer } from './cat-image.js';

// 実物の絵。読めないときだけ絵文字を出す
export function itemArt(item, size = 72) {
  return `<span class="item-art" aria-hidden="true"><img src="${itemImageSrc(item.id)}" alt="" width="${size}" height="${size}"`
    + ` loading="lazy" draggable="false" data-emoji="${item.icon}"></span>`;
}
document.addEventListener('error', (e) => {   // 画像の error は上へ伝わらないので capture で拾う
  const { emoji } = e.target.dataset ?? {};
  if (emoji) e.target.replaceWith(emoji);
}, true);

// キーボードで切れたタイルへ来たら見える位置へ（タップでは動かさない：押した途端にずれると click が外れる）
document.addEventListener('focusin', (e) => {
  if (e.target.matches('.own-tile:focus-visible')) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

// コイン不足は「あと ○ コイン」で次の目標として見せる（1かい＝1コイン・#360）
const shortBtn = (price) => `<button type="button" class="shop-btn shop-btn--locked" disabled>あと ${price - state.pet.coins} コイン</button>`;

function shopCardMarkup(item) {
  const owned = isOwned(state, item.id);
  // 置物（#226）は装備でなく「配置(placedItems)」。slotで判定し、ラベルと状態語を切り替える。
  const scene = item.slot === 'scene';
  const active = scene ? isPlaced(state, item.id) : isEquipped(state, item.id);

  // 未所持で「なかよしLv」未到達なら、見せるロック（#126）：非表示にせず目標として見せる。
  const locked = !owned && !isUnlocked(state, item.id);

  // 置物は配置トグル（togglePlace）、装着は装備トグル（toggleEquip）へ振り分ける。
  const action = scene ? 'place' : 'toggle';

  let btn;
  if (locked) {
    btn = `<button type="button" class="shop-btn shop-btn--locked" disabled>なかよしLv${item.unlockLevel}で あえる</button>`;
  } else if (!owned) {
    btn = canBuy(state, item.id)
      ? `<button type="button" class="shop-btn shop-btn--buy" data-action="buy" data-id="${item.id}">かう</button>`
      : shortBtn(item.price);
  } else if (active) {
    btn = `<button type="button" class="shop-btn shop-btn--unequip" data-action="${action}" data-id="${item.id}">${scene ? 'しまう' : 'はずす'}</button>`;
  } else {
    btn = `<button type="button" class="shop-btn shop-btn--equip" data-action="${action}" data-id="${item.id}">${scene ? 'おく' : 'みにつける'}</button>`;
  }

  const badge = active
    ? `<span class="shop-card__badge">${scene ? 'おうちに あるよ ✓' : 'みにつけてる ✓'}</span>`
    : '';   // ロック中はボタンが「なかよしLv○で あえる」と示すので、カード内では重ねて書かない（#399）
  const wished = wishOf(state)?.id === item.id;
  const heart = owned ? '' : `<button type="button" class="shop-wish" data-wish="${item.id}" aria-pressed="${wished}"`
    + ` aria-label="${escapeHtml(item.name)}を ほしいものに する">${wished ? '♥' : '♡'}</button>`;
  return `<div class="shop-card shop-tile${active ? ' shop-card--equipped' : ''}${locked ? ' shop-card--locked' : ''}" data-item="${item.id}">
    ${itemArt(item)}
    <span class="shop-card__name">${item.name}</span>
    <span class="shop-card__price">🪙 ${item.price}</span>
    ${badge}
    ${btn}
    ${heart}
  </div>`;
}

function feedCardMarkup(food) {
  const btn = canFeed(state, food.id)
    ? `<button type="button" class="shop-btn shop-btn--buy" data-action="feed" data-id="${food.id}">あげる</button>`
    : shortBtn(food.price);
  return `<div class="shop-card">
    <span class="shop-card__icon" aria-hidden="true">${food.icon}</span>
    <div class="shop-card__info">
      <span class="shop-card__name">${food.name}</span>
      <span class="shop-card__price">🪙 ${food.price}　💖 +${food.affinity}</span>
    </div>
    ${btn}
  </div>`;
}

// なかよし ごほうび解放リスト（#124）。affinity から解放状態を導出して表示する。
function bondRewardMarkup(r) {
  return `<li class="bond-reward${r.unlocked ? '' : ' is-locked'}">
    <span class="bond-reward__icon" aria-hidden="true">${r.unlocked ? '💝' : '🔒'}</span>
    <span class="bond-reward__body">
      <span class="bond-reward__name">Lv${r.level} ${r.name}</span>
      <span class="bond-reward__desc">${escapeHtml(r.reward)}</span>
    </span>
    <span class="bond-reward__req">${r.min}💖</span>
  </li>`;
}

function shopCategoryMarkup(c, shopCategory) {
  const on = c.id === shopCategory;
  return `<button type="button" class="shop-cat${on ? ' shop-cat--on' : ''}" data-cat="${c.id}" aria-pressed="${on}"><span aria-hidden="true">${c.icon}</span> ${c.name}</button>`;
}

// focusId: ホームの ♡ から来たときの品。見える位置へ出す
export function renderShop(shopCategory, focusId) {
  setText('shopCoins', state.pet.coins);
  setText('feedAffinity', affinity(state));
  const star = bondStars(affinity(state));
  setText('feedBondName', affinityLevel(affinity(state)).name + (star ? ` ⭐×${star.stars}` : ''));
  const feedEl = document.getElementById('feedList');
  if (feedEl) feedEl.innerHTML = FOODS.map(feedCardMarkup).join('');
  const rewardsEl = document.getElementById('bondRewards');
  if (rewardsEl) rewardsEl.innerHTML = affinityRewards(affinity(state)).map(bondRewardMarkup).join('');
  const listEl = document.getElementById('shopList');
  // 買える／買った品を先に、なかよしLv未到達のロック品は後ろへ（序盤はロックが大半で買える物が埋もれる・#399）
  const items = itemsInCategory(shopCategory);
  const open = (it) => isOwned(state, it.id) || isUnlocked(state, it.id);
  const sorted = [...items.filter(open), ...items.filter((it) => !open(it))];
  if (listEl) listEl.innerHTML = sorted.map(shopCardMarkup).join('');
  // ごはんも まだ持っていない品も1つも買えないときは、コインの増やし方を案内する（#399）
  const prices = [...FOODS.map((f) => f.price),
    ...SHOP_ITEMS.filter((it) => !isOwned(state, it.id) && isUnlocked(state, it.id)).map((it) => it.price)];
  const hintEl = document.getElementById('shopHint');
  if (hintEl) hintEl.hidden = state.pet.coins >= Math.min(...prices);
  const catsEl = document.getElementById('shopCats');
  if (catsEl) catsEl.innerHTML = SHOP_CATEGORIES.map((c) => shopCategoryMarkup(c, shopCategory)).join('');
  const heart = focusId && listEl?.querySelector(`.shop-wish[data-wish="${focusId}"]`);
  if (heart) {
    heart.closest('.shop-card').scrollIntoView({ block: 'center' });
    heart.focus({ preventScroll: true });
  }
}

// ----- 持ち物（実物の絵のタイル。タップで着脱） -----
const GROUPS = [['みに つける もの', (it) => it.slot !== 'scene'], ['おきもの', (it) => it.slot === 'scene']];

function tileMarkup(it) {
  const on = it.slot === 'scene' ? isPlaced(state, it.id) : isEquipped(state, it.id);
  return `<button type="button" class="own-tile" data-item="${it.id}" aria-pressed="${on}">`
    + `${itemArt(it, 48)}<span>${escapeHtml(it.name)}</span>`
    + `${on ? '<span class="own-tile__check" aria-hidden="true">✓</span>' : ''}</button>`;
}

// ----- まえ／うしろ（#270） -----
// 付けている装着＋置物を2段に並べ、タップで反対の段へ。一覧にするのは、うしろへ送って見えなくなったものも必ず戻せるように
const LAYER_ROWS = [['front', 'まえ'], ['back', 'うしろ']];
const LAYER_LABEL = Object.fromEntries(LAYER_ROWS);

function layerMarkup(open) {
  const layout = state.pet.itemLayout;
  // 未知IDは描画しない（allowlist・#312）。equippedItems/placedItems はクラウド doc 由来で任意文字列が入りうる
  const items = [...state.pet.equippedItems, ...state.pet.placedItems].map(itemById).filter(Boolean);
  if (!items.length) return '';
  const rows = LAYER_ROWS.map(([layer, label]) => {
    const to = LAYER_LABEL[layer === 'back' ? 'front' : 'back'];
    const chips = items.filter((it) => itemLayer(it.id, layout) === layer).map((it) =>
      `<button type="button" class="layer-panel__chip" data-item="${it.id}" data-layer="${layer}" aria-label="${it.name} を ${to} に する">`
        + `<span aria-hidden="true">${it.icon}</span><span>${it.name}</span></button>`).join('');
    return `<div class="layer-panel__row"><span class="layer-panel__label">${label}</span>`
      + `${chips || '<span class="layer-panel__empty">なし</span>'}</div>`;
  }).join('');
  return `<details class="layer-panel"${open ? ' open' : ''}><summary class="layer-panel__summary">まえ／うしろを かえる</summary>`
    + `${rows}<p class="layer-panel__hint">タップすると まえ／うしろ が かわるよ</p></details>`;
}

export function renderDressup(el) {
  if (!el || el.hidden) return;
  // 組み直しで落ちるフォーカス・段の横の位置・ひらいた まえ／うしろ を引き継ぐ
  const active = el.contains(document.activeElement) ? document.activeElement : null;
  const focusSel = active?.dataset.item && `.${active.classList[0]}[data-item="${active.dataset.item}"]`;
  const open = el.querySelector('details')?.open;
  const lefts = [...el.querySelectorAll('.own-grid')].map((row) => row.scrollLeft);
  const owned = SHOP_ITEMS.filter((it) => isOwned(state, it.id));
  el.innerHTML = owned.length
    ? GROUPS.map(([title, match]) => {
      const list = owned.filter(match);
      return list.length ? `<h2 class="shop-heading">${title}</h2><div class="own-grid">${list.map(tileMarkup).join('')}</div>` : '';
    }).join('') + layerMarkup(open)
    : '<p class="layer-panel__hint">まだ なにも もっていないよ</p>'
      + '<button type="button" class="layer-panel__shop" data-go="shop">🛍️ ショップへ</button>';
  el.querySelectorAll('.own-grid').forEach((row, i) => { row.scrollLeft = lefts[i] ?? 0; });
  if (focusSel) el.querySelector(focusSel)?.focus({ preventScroll: true });
}
