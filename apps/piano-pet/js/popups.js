// ===== ごほうび・バッジ告知・記録の演出（#441 で app.js から分けた） =====
// 記録の確定（app.js）・えさやり・購入から呼ばれる。app.js は import しない（ホームにいるかは引数で受け取る）。
import { state } from './state.js';
import { setText } from './html.js';
import { playSound } from './sound.js';
import { todayStr } from './game.js';

// 記録・えさやり演出の動画モジュール（./cat-video.js・#227/#294）。記録ビューかショップへ入ったとき
// idle で読み込み、現スタイルのクリップを prefetch する。押されるまで＝記録が確定するまで不要なので動的 import（#284）。
// celebrateRecord は import 結果（or null）を待ってから再生判定するので、素早く記録しても取りこぼさない。
let catVideoPromise = null;
export const catVideo = () => catVideoPromise;
export function primeCatVideo(kind = 'record') {
  if (kind === 'record') loadReward();   // ごほうびの1枚も先読み
  const primeKind = (m) => (kind === 'feed' ? m.primeFeed : m.prime)(state.pet.catStyle);
  if (catVideoPromise) { catVideoPromise.then((m) => m && primeKind(m)).catch(() => {}); return; }
  const load = () => import('./cat-video.js')
    .then((m) => { primeKind(m); return m; })
    .catch(() => null);   // オフライン等。読めなければ既存CSS演出のまま
  catVideoPromise = new Promise((resolve) => {
    const run = () => resolve(load());
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 2000 });
    else setTimeout(run, 200);
  });
}

// 記録直後の猫の演出（中身は reward-view.js）。戻り値＝ごほうびを出してよい合図
export async function celebrateRecord(info) {
  const mod = await loadReward();
  await mod?.celebrateRecord(info, catVideoPromise);
}

// 記録のごほうび（#464）。ホームで出せるまでためて、1枚にまとめる（reward-view.js）
let rewardPromise = null;
const loadReward = () => (rewardPromise ??= import('./reward-view.js').catch(() => (rewardPromise = null)));
const pending = [];
let waiting = 0;        // 動画を見終わるのを待っている記録の数
let rewardNav = null;   // { isHome, goStamp, goal }
export function initRewards(nav) { rewardNav = nav; }
let dropped = 0;        // 捨てた回数。捨てる前の記録ぶんが あとから届いても ためない
// 記録を消した・直したときは、ためたぶんを捨てる（もう無い コインやレベルを祝わない）
export function dropReward() {
  pending.length = 0;
  dropped += 1;
}
// 記録の確定時に呼ぶ。戻り値に ごほうびを渡すと、出せるときに出す
export function holdReward() {
  waiting += 1;
  const held = dropped;
  return (reward) => {
    waiting -= 1;
    if (held === dropped) pending.push(reward);
    showPendingReward();
  };
}
const canShow = () => !waiting && pending.length && rewardNav.isHome();
const isPlain = (r) => !(r.welcome || r.coins || r.level || r.bonus || r.frozen || r.badges.length);
export async function showPendingReward() {
  if (!canShow()) return;
  // 増えていない記録だけなら、これまでどおり自動で消える お知らせ
  const plain = pending.every(isPlain);
  const mod = plain ? null : await loadReward();
  if (!canShow() || mod?.waitForDialogs(showPendingReward)) return;
  const list = pending.splice(0);
  if (mod) mod.showReward(list, { today: todayStr(), goal: rewardNav.goal(), goStamp: rewardNav.goStamp });
  else showCoinPopup(list.reduce((sum, r) => sum + r.coins + r.bonus, 0));
}

// ポップアップ共通の単発表示。duration 後にフェードアウトし、transitionend で hidden に戻す。
// 素朴に once リスナーを張ると、連続表示（えさやり連打等）のときに前回のリスナーが残り、
// 表示アニメの transitionend で新しいポップアップを途中で hidden にしてしまう（#261 バグ修正）。
// 要素ごとに前回のタイマー・リスナーを張り替えて競合を断つ。onHidden は完全に消えた後に呼ぶ。
const popupCycles = new WeakMap();
// 別のポップアップが出るときは、残っている前のもの（購入時のバッジ等）を即座に畳む。
// 半透明で重なると両方とも読めない（#396）。畳んだものの onHidden（バッジ連鎖・えさやり後の
// バッジ告知）は捨てずに返し、新しく出したものが閉じたあとに回す。
// クリップ再生中のえさやりカードは動画ごと消えてしまうので畳まない。
function dismissOtherPopups(popup) {
  const carried = [];
  for (const other of document.querySelectorAll('.coin-popup.coin-popup--show')) {
    if (other === popup || other.classList.contains('coin-popup--clip')) continue;
    const c = popupCycles.get(other);
    if (c) {
      clearTimeout(c.timer);
      clearTimeout(c.fadeTimer);
      other.removeEventListener('transitionend', c.onEnd);
      popupCycles.delete(other);
      if (c.onHidden) carried.push(c.onHidden);
      carried.push(...c.deferred);
    }
    other.classList.remove('coin-popup--show');
    other.hidden = true;
  }
  return carried;
}
function showPopup(popup, duration, onHidden) {
  const carried = dismissOtherPopups(popup);
  const prev = popupCycles.get(popup);
  if (prev) {
    if (!prev.finished) carried.push(...prev.deferred);
    clearTimeout(prev.timer);
    clearTimeout(prev.fadeTimer);
    popup.removeEventListener('transitionend', prev.onEnd);
  }
  popup.hidden = false;
  void popup.getBoundingClientRect();   // リフローを挟んでアニメーションを確実に再生
  popup.classList.add('coin-popup--show');
  const cycle = { onHidden, deferred: carried, finished: false };
  const finish = () => {
    if (cycle.finished) return;
    cycle.finished = true;
    popup.removeEventListener('transitionend', cycle.onEnd);
    clearTimeout(cycle.fadeTimer);
    popup.hidden = true;
    onHidden?.();
    // onHidden が同じポップアップで続きを出した（バッジの連鎖）なら、回ってきた分はその後ろへ
    const next = popupCycles.get(popup);
    if (next && next !== cycle && !next.finished) next.deferred.push(...cycle.deferred);
    else cycle.deferred.forEach((f) => f());
  };
  cycle.onEnd = finish;
  const hide = () => {
    if (popupCycles.get(popup) !== cycle || cycle.hiding) return;   // 次の表示に張り替え済み／フェード中
    cycle.hiding = true;
    clearTimeout(cycle.timer);
    popup.classList.remove('coin-popup--show');
    popup.addEventListener('transitionend', cycle.onEnd);
    // prefers-reduced-motion（transition:none）だと opacity 遷移自体が起きず transitionend が
    // 永久に来ない。CSSの遷移時間（0.25s）に余裕を持たせた保険タイマーで確定させる
    // （放置すると showNext のバッジ連鎖が1件目で止まり、hidden も立たず role="status" の
    // 全画面オーバーレイがアクセシブルツリーに残り続ける）。400ms は cat-video.js の
    // 同種の保険タイマー（transition が効かない環境向け）と揃えた値。
    cycle.fadeTimer = setTimeout(finish, 400);
  };
  cycle.timer = setTimeout(hide, duration);
  popupCycles.set(popup, cycle);
  popup.onclick = hide;   // タップで次へ送る（#400）
  return hide;   // duration を待たずに閉じる（えさやりクリップの終了・スキップ・#294）
}

// コインだけのお知らせ（レッスン日の取りこみ・1枚が読めないとき）。0 は「きろくを なおしたよ」（#396）
export function showCoinPopup(coins) {
  const popup = document.getElementById('coinPopup');
  if (!popup) return;
  if (coins) playSound('coin', state);
  setText('coinPopupIcon', coins ? '🪙' : '✏️');
  setText('coinPopupLabel', coins ? 'コイン ゲット！' : 'きろくを なおしたよ');
  setText('coinPopupAmount', coins ? `+${coins}` : '');
  showPopup(popup, 2000);
}

// えさやりのポップアップ（なかよし上昇）。まず従来の静止カード（もぐもぐ）を出し、えさやり
// クリップ（#294）の再生が始まったらカードをクリップ表示に切り替えて、見終わる／タップまで出し続ける。
// クリップが出せなければ従来どおり 1800ms で閉じる。onHidden は閉じきった後に呼ぶ（連打で前回の
// サイクルが張り替えられると前回分は呼ばれないので、呼び出し側はキューを吐く冪等なものを渡す）。
export function showFeedPopup(food, onHidden, newStar) {
  const popup = document.getElementById('feedPopup');
  const host = document.getElementById('feedClip');
  if (!popup) return;
  setText('feedPopupIcon', food.icon);
  setText('feedPopupGain', `+${food.affinity}`);
  document.getElementById('feedPopupStar').hidden = !newStar;
  popup.classList.remove('coin-popup--clip');
  let closed = false;
  showPopup(popup, 1800, () => { closed = true; onHidden?.(); });
  if (!host || !catVideoPromise) return;
  let hide = null;
  catVideoPromise
    .then((m) => m?.playFeedClip(host, state.pet.catStyle, food.id, () => hide?.()).then((ok) => {
      if (!ok) return;
      // モジュール読み込みが遅く、静止カードが閉じきってから再生が始まったら出さずに畳む
      // （開き直すと onHidden＝バッジ告知が2回走る）
      if (closed) { m.stopClip(host); return; }
      popup.classList.add('coin-popup--clip');
      hide = showPopup(popup, FEED_CLIP_MAX_MS, () => {
        popup.classList.remove('coin-popup--clip');
        onHidden?.();
      });
    }))
    .catch(() => {});
}
// クリップ（8秒）の ended／保険タイマーで閉じるので、これは両方が来なかったときの上限。
const FEED_CLIP_MAX_MS = 12000;

// バッジ獲得ポップアップ（前のフェードアウト完了を待って順番に表示）。表示中に次の獲得が来ても、
// 出ているものを置き換えず後ろに並べる（置き換えると読む前に消え、続きの連鎖も失われる・#428）。
const badgeQueue = [];
let badgeShowing = false;
export function showBadgePopup(badges) {
  // 3つ以上は2つ目以降を1枚にまとめる（#400）
  if (badges.length > 2) {
    const rest = badges.slice(1);
    badges = [badges[0], { icon: rest.slice(0, 3).map((b) => b.icon).join(''), name: rest.map((b) => b.name).join('・') }];
  }
  badgeQueue.push(...badges);
  if (!badgeShowing) showNextBadge();
}
function showNextBadge() {
  const b = badgeQueue.shift();
  badgeShowing = !!b;
  if (!b) return;
  setText('badgePopupIcon', b.icon);
  setText('badgePopupName', b.name);
  playSound('levelup', state);
  showPopup(document.getElementById('badgePopup'), 2200, showNextBadge);
}
