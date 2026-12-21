# ピアノペット 設計の全体像（architecture）

> **なぜ・どう作るか（HOW）の入口**。ここは地図で、理由と実測値は各節（リンク先）が正本。同じ理由をここに写さない。要件は [requirements.md](./requirements.md)、書き方は [README.md](./README.md)。

## 構成の要点

| 観点 | 結論 | 詳細（正本） |
|---|---|---|
| 技術 | Vanilla JS（ES Modules）・ビルド無しで動く静的 PWA。配信時だけファイル単位で最小化（`dist/`） | [予算と最小化](./features.md#アセット総量とパフォーマンス予算) |
| 画面 | ハッシュベースの SPA。`app.js` が画面の切り替えと描画、役割ごとにモジュールへ分割 | [画面とナビゲーション](./features.md#画面とナビゲーション)・[app.js の分け方](./features.md#appjs-の分け方439) |
| 状態 | `state`（1つのオブジェクト）を localStorage に保存。`setState` だけが書き換える | [data-model.md 1・2章](./data-model.md#1-保存の全体像) |
| 同期 | ローカルファースト。クラウド（Firestore）は idle まで遅らせ、取れなくても動く | [data-model.md 6章](./data-model.md#6-クラウド同期) |
| オフライン | Service Worker：コードは network-first、メディアは cache-first | [Service Worker](./features.md#service-worker-のキャッシュ戦略) |
| 計測 | 操作の種類だけを送る。内容（曲名・こども名等）は送らない | [requirements.md 4.2](./requirements.md#42-セキュリティとプライバシー) |

## 層と依存の向き

```
画面（app.js・record-screen.js・popups.js・settings.js・*-view.js）
   ↓ 呼ぶ
ロジック（game.js・shop.js・feed.js・badges.js・history.js・stamp-book.js・lesson-settings.js 等・DOM を触らない）
   ↓ 読み書き
状態と永続化（state.js・storage.js ↔ cloud-sync.js・cloud.js・cloud-queue.js・backup.js・account.js）
```

- ロジック層は DOM を触らない純粋関数に寄せ、単体テスト（Vitest）で守る。画面をまたぐ流れは E2E（Playwright）で守る（→ [テストの方針](./features.md#テストの方針とカバレッジ)）
- 分けたモジュールは `app.js` を import しない（循環を作らない）。必要な関数は起動時に受け取る（→ [app.js の分け方](./features.md#appjs-の分け方439)の設計判断）

## 設計判断の置き場所

| テーマ | 置き場所 |
|---|---|
| 起動速度・遅延読込・gzip 予算 | features.md「アセット総量とパフォーマンス予算」 |
| SW のキャッシュ戦略・失敗レスポンスを焼かない | features.md「Service Worker のキャッシュ戦略」 |
| 同期のマージ規則（union／墓標／取れなかったときは送らない） | data-model.md 6章 |
| 壊れたデータ・XSS を前提にした防御（受容しているリスク） | requirements.md「受容しているリスク」 |
| がぞくコード（doc ID の推測不能化）・アカウント分離 | data-model.md 7・9章 |
| テスト方針（偽モジュールでクラウド同期・実体どうしの突き合わせ） | features.md「テストの方針とカバレッジ」 |
| 各機能の「なぜ」 | features.md 各節の末尾「設計判断」 |

共有の運用（`gen-sw`・`gen-config`・CI・外部サービス）は [CLAUDE.md](../../../CLAUDE.md)・[external-services.md](../../../docs/external-services.md)。
