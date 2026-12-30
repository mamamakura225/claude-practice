// バッジ画面（遅延読込）。進み具合は game.js の badgeProgress（判定と同じ値）
import { BADGES, badgeById, badgesWithStatus, earnedCount, markBadgesSeen, unseenBadges } from './badges.js';
import { badgeProgress } from './game.js';
import { setText } from './html.js';

const SHELVES = ['つづけた', 'かいすう', 'きょく', 'ねこ', 'おかえり'];
// 取るまで一覧に出さない（無理を勧めない）
const HIDDEN_UNTIL_EARNED = new Set(['big_day', 'streak_30']);
// 「もうすぐ！」に出さない（休むことを勧めない・待つだけ）。最高記録型（b.best）も出さない
const NOT_SOON = new Set(['okaeri', 'okaeri_5', 'comeback', 'piano_100days', 'piano_365']);
const SOON_MAX = 3;

let openId = null;
let arrived = [];   // この表示で知らせる新着の id

// 近い順の累計型バッジ（「もうすぐ！」とホームの「つぎの おたのしみ」で共通）
export function soonBadges(state, progress = badgeProgress(state)) {
  return badgesWithStatus(state)
    .filter((b) => !b.earned && !b.best && !NOT_SOON.has(b.id) && !HIDDEN_UNTIL_EARNED.has(b.id)
      && progress[b.id].have > 0 && progress[b.id].have < progress[b.id].need)
    .map((b) => ({ ...b, ...progress[b.id] }))
    .sort((a, b) => b.have / b.need - a.have / a.need);
}

function soonMarkup(items) {
  if (!items.length) return '';
  return `<section><h2 class="badge-heading">もうすぐ！</h2><ul class="badge-soon">${items.map((b) => `
    <li class="badge-soon__item">
      <span class="badge-soon__icon" aria-hidden="true">${b.icon}</span>
      <span>${b.name}</span>
      <span class="badge-soon__left">あと ${b.need - b.have} ${b.unit}</span>
      <span class="badge-soon__bar" aria-hidden="true"><i style="width:${Math.round((b.have / b.need) * 100)}%"></i></span>
    </li>`).join('')}</ul></section>`;
}

function detailMarkup(b, { have, need }) {
  let status = 'ゲットしたよ！';
  if (!b.earned) {
    status = 'まだだよ';
    if (b.best && have > 0) status = `まだ：いちばん ${b.best} ${have}${b.unit}（${need}${b.unit}で ゲット）`;
    else if (!b.best && need > 1 && have < need) status = `まだ：${have} / ${need}（あと ${need - have} ${b.unit}）`;
  }
  return `<div class="badge-detail" id="badgeDetail" role="status"><b>${b.name}</b><p>${b.desc}</p><p>${status}</p></div>`;
}

function shelfMarkup(shelf, list, progress) {
  const items = list.filter((b) => b.shelf === shelf);
  const open = items.find((b) => b.id === openId);
  return `<section><h2 class="badge-heading"><span>${shelf}</span><span>${items.filter((b) => b.earned).length} / ${items.length}</span></h2>
    <div class="badge-grid">${items.map((b) => `
      <button type="button" class="badge-card${b.earned ? '' : ' badge-card--locked'}" data-badge="${b.id}"
        aria-label="${b.name}（${b.earned ? 'ゲットした' : 'まだ'}）" aria-expanded="${b.id === openId}"${b.id === openId ? ' aria-describedby="badgeDetail"' : ''}>
        <span class="badge-card__icon" aria-hidden="true">${b.icon}</span>
        <span class="badge-card__name">${b.name}</span>
      </button>`).join('')}</div>${open ? detailMarkup(open, progress[open.id]) : ''}</section>`;
}

function arrivedMarkup() {
  if (!arrived.length) return '';
  const list = arrived.map(badgeById);
  return `<div class="badge-arrived" role="status"><p>あたらしい バッジが とどいたよ！</p>
    <p class="badge-arrived__icons" role="img" aria-label="${list.map((b) => b.name).join('、')}">${list.map((b) => b.icon).join(' ')}</p></div>`;
}

let current = null;

function draw(el) {
  const progress = badgeProgress(current);
  const list = badgesWithStatus(current).filter((b) => b.earned || !HIDDEN_UNTIL_EARNED.has(b.id));
  setText('badgesCount', `${earnedCount(current)} / ${list.length} こ ゲット！`);
  el.innerHTML = arrivedMarkup() + soonMarkup(soonBadges(current, progress).slice(0, SOON_MAX))
    + SHELVES.map((s) => shelfMarkup(s, list, progress)).join('');
  if (!el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => {
      const id = e.target.closest('.badge-card')?.dataset.badge;
      if (!id) return;
      openId = openId === id ? null : id;
      draw(el);
      el.querySelector(`.badge-card[data-badge="${id}"]`)?.focus();   // 組み直しで落ちるフォーカスを戻す
    });
  }
}

export function renderBadgeView(el, state, entering) {
  if (entering) {
    openId = null;
    arrived = [];
  }
  current = state;
  arrived = BADGES.map((b) => b.id).filter((id) => state.badges.includes(id)
    && (arrived.includes(id) || unseenBadges(state).some((u) => u.id === id)));
  markBadgesSeen(state);
  draw(el);
}
