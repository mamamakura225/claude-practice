// 記録のあとの「ごほうび」1枚（遅延読込・features.md #記録後のごほうび演出）
import { escapeHtml } from './html.js';
import { openDialog, closeDialog } from './dialog.js';
import { cardStatus } from './stamp-book.js';
import { playSound } from './sound.js';
import { state } from './state.js';
import { playCelebrate, playHappy } from './cat-image.js';
import { affinity, affinityLevel, recordClipChance } from './feed.js';

const BADGES_SHOWN = 3;
const READY_MS = 500;   // 出てすぐの指のタップは、動画を飛ばす連打の2打目とみなす

export { waitForDialogs } from './dialog.js';

// 連続日数の節目（このどれかに到達したら特別演出）。日常のお祝いと差をつける（#81）。
const STREAK_CELEBRATIONS = new Set([3, 7, 14, 30, 50, 100]);

// 記録直後の猫の演出を出し分ける。優先順位は 目標達成・おかえり（returned） > 節目 > 通常の確率。
// 目標にはじめて届いた記録は必ず動画、それ以外の通常記録だけ確率で動画を差し込む（節目は
// 既存の playCelebrate を温存）。動画が出せなければ既存のCSS演出にフォールバックする（#227）。
// isHome(): いまホームを表示しているか（読み込みを待つ間に離れたらクリップを畳む・#428）
export function celebrateRecord({ leveled, badgeCount, streakCurrent, streakAdvanced, goalReached, returned, isHome }, catVideoPromise) {
  // 連続日数は「その値であるあいだ」ずっと真になる状態なので、`leveled` / `badgeCount` と同じく
  // **この記録で節目に到達したか**で見る。状態のまま見ると節目の日は全記録が節目扱いになり、
  // その日はクリップが一本も出なくなる（#305）。
  const milestone = leveled || badgeCount > 0 || (streakAdvanced && STREAK_CELEBRATIONS.has(streakCurrent));
  // catEl は fallback の中で取り直す。動画待ち（最大〜3秒）の間にクラウド onSnapshot →
  // renderHome() が挟まると #catStage は作り直され、先に掴んだノードは detach 済みになる。
  const fallback = () => {
    const catEl = document.querySelector('#catStage .cat');
    return milestone ? playCelebrate(catEl) : playHappy(catEl);
  };
  const level = affinityLevel(affinity(state)).level;
  const wantVideo = goalReached || returned || (!milestone && Math.random() < recordClipChance(level));
  // 戻り値＝ごほうびを出してよい合図。動画のときは見終わるまで待つ（#400）
  if (!wantVideo || !catVideoPromise) { fallback(); return Promise.resolve(); }
  return new Promise((resolve) => {
    const noClip = () => { fallback(); resolve(); };
    catVideoPromise.then((m) => {
      if (!m) { noClip(); return; }
      return m.tryPlay(state.pet.catStyle, resolve).then((ok) => {
        if (!ok) noClip();
        else if (!isHome()) m.stopClip(document.getElementById('catVideo'));   // 読み込みを待つ間にホームを離れた（#428）
      });
    }).catch(noClip);
  });
}

// 出せない間（動画中・ホームを離れた間）にたまった記録ぶんを1枚にまとめる
export function mergeRewards(list) {
  return list.reduce((a, r) => ({
    welcome: a.welcome || r.welcome,
    coins: a.coins + r.coins,
    level: Math.max(a.level, r.level),
    bonus: a.bonus + r.bonus,
    frozen: a.frozen || r.frozen,
    badges: [...a.badges, ...r.badges],
  }));
}

// 1枚に出すもの（上から）。該当するものだけ
export function rewardItems({ welcome, coins, level, bonus, frozen, badges }) {
  return [
    welcome && { type: 'welcome', text: 'おかえり！ また きけて うれしいな' },
    coins > 0 && { type: 'coins', text: `🪙 +${coins} コイン` },
    level > 0 && { type: 'level', text: `レベル ${level} に アップ！🎉` },
    bonus > 0 && { type: 'bonus', text: `🎁 きょうの おまけ +${bonus}` },
    frozen && { type: 'freeze', text: '🎫 おやすみけんで れんぞくを まもったよ' },
    badges.length > 0 && { type: 'badges', badges: badges.slice(0, BADGES_SHOWN), more: Math.max(0, badges.length - BADGES_SHOWN) },
  ].filter(Boolean);
}

// 今日が目標に届いていて、今日のスタンプが まだ押されていない
export function canStamp(state, today, goal) {
  const st = cardStatus(state, today);
  return st.todayCount >= goal && st.slots.some((s) => s.date === today && !s.pressed);
}

function itemMarkup(item) {
  if (item.type !== 'badges') return `<p class="reward-item reward-item--${item.type}">${item.text}</p>`;
  const list = item.badges.map((b) => `<li><span aria-hidden="true">${escapeHtml(b.icon)}</span><span>${escapeHtml(b.name)}</span></li>`).join('');
  return `<div class="reward-item"><p>あたらしい バッジ</p><ul class="reward-badges">${list}</ul>`
    + `${item.more ? `<p>ほか ${item.more} こ</p>` : ''}</div>`;
}

export function showReward(list, { today, goal, goStamp }) {
  const reward = mergeRewards(list);
  const stamp = canStamp(state, today, goal);
  const el = document.createElement('div');
  el.id = 'rewardSheet';
  el.className = 'settings-overlay reward-sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'ごほうび');
  el.setAttribute('aria-describedby', 'rewardBody');
  el.innerHTML = '<div class="settings-overlay__backdrop"></div><div class="settings-panel">'
    + `<div class="reward-body" id="rewardBody">${rewardItems(reward).map(itemMarkup).join('')}</div>`
    + (stamp
      ? '<button type="button" class="settings-btn settings-btn--block" data-go="stamp">🐾 スタンプを おしに いこう</button>'
        + '<button type="button" class="settings-btn settings-btn--block settings-btn--ghost reward-later">あとで</button>'
      : '<button type="button" class="settings-btn settings-btn--block">やったね！</button>')
    + '</div>';
  const close = () => { closeDialog(el); el.remove(); };
  el.addEventListener('click', (e) => {
    // 指・マウスだけ待たせる（キーボードで押した click は detail が 0）
    if (e.detail && !el.classList.contains('is-ready')) return;
    const btn = e.target.closest('button');
    if (btn) {
      close();
      if (btn.dataset.go) goStamp();
    } else if (e.target.classList.contains('settings-overlay__backdrop')) close();
  });
  document.body.append(el);
  openDialog(el, { onClose: close, initial: el.querySelector('button') });
  setTimeout(() => el.classList.add('is-ready'), READY_MS);
  // 音は1つだけ（重ねると割れる）
  if (reward.level || reward.badges.length) playSound('levelup', state);
  else if (reward.coins || reward.bonus) playSound('coin', state);
}
