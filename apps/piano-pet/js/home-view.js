// ホームの「つぎの おたのしみ」と、ねこの名前を押すと出る レベル・なかよし（遅延読込）
import { soonBadges } from './badge-view.js';
import { homeSummary } from './stamp-view.js';
import { xpProgress } from './game.js';
import { affinity, affinityLevel, bondStars } from './feed.js';
import { wishOf, isUnlocked } from './shop.js';
import { escapeHtml, setText } from './html.js';

const LABEL = '🎯 つぎの おたのしみ';

// ♡ ほしいもの（無ければ null）
export function wishTreat(state) {
  const it = wishOf(state);
  if (!it) return null;
  const short = it.price - state.pet.coins;
  const treat = { go: 'shop', item: it.id, label: LABEL, ready: false };
  if (!isUnlocked(state, it.id)) return { ...treat, label: `♡ ${it.name}`, text: `なかよしLv ${it.unlockLevel} で あえる` };
  if (short > 0) return { ...treat, text: `♡ ${it.name} まで あと ${short} コイン` };
  return { ...treat, text: `♡ ${it.name} が かえるよ！`, ready: true };
}

// 1つだけ選ぶ：押せるスタンプ → ほしいもの → いちばん近いバッジ → スタンプの進捗
export function pickTreat(stamp, soon, wish) {
  if (wish && !stamp?.ready) return wish;
  const b = soon[0];
  if (b && !stamp?.ready) {
    return { go: 'badges', label: `${b.icon} バッジまで あと ${b.need - b.have}${b.unit}`, text: b.name, ready: false };
  }
  return stamp ? { go: 'stamp', label: LABEL, text: stamp.text, ready: stamp.ready } : null;
}

export function renderTreat(el, state, today) {
  const treat = pickTreat(homeSummary(state, today), soonBadges(state), wishTreat(state));
  el.classList.toggle('next-treat--empty', !treat);
  el.dataset.go = treat?.go ?? '';   // 空でも付ける（読込が済んだ印）
  el.dataset.item = treat?.item ?? '';
  if (!treat) return;
  el.classList.toggle('next-treat--ready', treat.ready);
  setText('nextTreatLabel', treat.label);
  // 🐾 は濃い色なので、ダークで見えるよう .paw で反転する
  el.querySelector('#nextTreatText').innerHTML = escapeHtml(treat.text).replace(/^🐾/, '<span class="paw">🐾</span>');
}

export function renderPetDialog(el, state) {
  const xp = xpProgress(state.pet.xp);
  const xpPct = Math.round((xp.xpInLevel / xp.xpPerLevel) * 100);
  const points = affinity(state);
  const bond = affinityLevel(points);
  const star = bondStars(points);   // 最大のあとは、棒を つぎの ほしまで にする
  const bondPct = star ? (10 - star.toNext) * 10 : Math.round(bond.ratio * 100);
  const bar = (name, fill, label, pct) => `<div class="${name}" id="${fill}bar" role="progressbar" aria-label="${label}"
    aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div class="${name}-fill" style="width:${pct}%"></div></div>`;
  el.innerHTML = `<h2 class="settings-panel__title" id="petTitle">${escapeHtml(state.pet.name)}</h2>
    <div class="pet-stat">
      <div class="level-line"><span class="level-badge">レベル <span id="statLevel">${xp.level}</span></span>
        <span class="level-next" id="statToNext">あと ${xp.toNextLevel} かい で レベルアップ</span></div>
      ${bar('xpbar', 'statXp', 'けいけんち', xpPct)}
    </div>
    <div class="pet-stat">
      <div class="level-line"><span class="level-badge">💖 なかよしレベル <span id="statBondLevel">${bond.level}</span></span>
        <span class="bond-name" id="statBondName">${bond.name}</span></div>
      ${star ? `<div class="level-line"><span class="level-badge">きずなの ほし ⭐×<span id="statStars">${star.stars}</span></span></div>` : ''}
      ${bar('bondbar', 'statBond', star ? 'きずなの ほし' : 'なかよしレベル', bondPct)}
      <p class="bond-next" id="statBondNext">${star ? `つぎの ほしまで あと ${star.toNext}` : `つぎの レベルまで あと ${bond.toNext}`}</p>
      <p class="bond-next">なかよし <span id="statAffinity">${points}</span></p>
    </div>
    <div class="settings-panel__actions"><button type="button" class="settings-btn" data-action="close-pet">とじる</button></div>`;
}
