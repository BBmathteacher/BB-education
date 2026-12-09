# BB Education 1.9D 監査記録（STEP 0・STEP 3）

調査日：2026-12-09　調査方法：各リポジトリの main ブランチのコードを読む（読み取りのみ）。
**本番の Firebase コンソール・利用量・現行ルールは参照していない**（この作業環境に Firebase の認証情報がないため）。
以下「確認済み」はコード上の確認、「未取得」は本番での確認が必要な項目。

## STEP 0｜BB Education の現状（1.9B-1、main `da40870`）

| 項目 | 内容 |
|---|---|
| 構成 | `index.html` 1ファイル（GitHub 上の静的配信）。ビルド・テスト・CI なし |
| Firebase | プロジェクト `bb-education-cf310`、JS SDK 10.14.1（Auth・Firestore のみ。Storage・Functions 不使用） |
| 管理者 | 固定UID `qx4Y…Dw83`。メール/パスワードと Google の両方でログイン可（UID 一致を確認） |
| 教員 | Google ログイン → `bbEducationTeacherRequests/{uid}`（pending）→ 管理者承認 → 担当クラス `bbEducationTeacherAccess/{uid}` |
| 生徒 | Google（新規）または **匿名（既存・「この端末の登録済みアカウントで続ける」）** → 参加申請 `bbEducationStudentRequests/{uid}_{code}` → 管理者が名簿照合して承認 |
| 匿名の扱い | ログアウトしても匿名セッションを保持（共有端末で前の生徒のまま残る） |
| 端末保存 | `localStorage['bb-education-094']` に心耕の**下書きを含む記事**・更新履歴・アプリ情報。**未ログインでも起動時に読み込んで表示**。スタンプ選択も `bb-shinkou-stamp:*` に保存 |
| Firestore Rules | **リポジトリに存在しない**（コンソールでのみ管理）。現行内容は未取得 |

### 重大な発見

1. **Math Practice が同じプロジェクト `bb-education-cf310` を使っている**（`Math-practice/firebase-config.js`）。
   - Firestore Rules はプロジェクトで1つ。Math Practice の README は「リポジトリの `firestore.rules` を公開」と案内しているが、
     そのファイルには `bbEducation*` の規則がない。**そのまま公開すると BB Education の全機能が拒否される。**
   - 逆も同じ：BB Education 用の Rules だけを公開すると Math Practice が止まる。→ 統合版 `firebase/firestore.rules` を作成。
   - Math Practice は `mathPracticeReports` を使っているが、リポジトリのルールに記載がない＝**本番の現行ルールはリポジトリと異なる**。
2. **Math Practice の試用版（`trial.html`）が匿名認証を使う**。同じプロジェクトの匿名ユーザーには Math Practice 利用者が混在する。
   - 「匿名ユーザーをすべて削除」すると Math Practice 試用版の報告者のアカウントも消える。
   - コンソールで匿名ログインを無効化すると Math Practice 試用版が動かなくなる。
3. 共通名簿仕様 `docs/shared-roster-v1.md` は「教員担当権限の実装・検証まで接続しない」としており、本作業もその前提を維持。

## STEP 3｜Firebase 構成監査（8アプリ）

| アプリ | Firebase プロジェクト | 認証 | Firestore | Storage | その他 | ルールのリポジトリ管理 |
|---|---|---|---|---|---|---|
| BB Education | bb-education-cf310 | 管理者：メール＋Google／教員・生徒：Google（1.9D） | あり | なし | — | 1.9D で追加（`firebase/firestore.rules`） |
| Math Practice | **bb-education-cf310（共有）** | メール/パスワード、Google（教員）、匿名（試用版） | `users`・`mathPractice*` | なし | — | あり（ただし本番と不一致の可能性） |
| Class Reaction | class-reaction-v18 | メール/パスワード（教員）、匿名（生徒） | `groups`・`codes`・`teachers`、`onSnapshot` で常時購読 | 設定のみ | 端末保存 `cr18:<uid>` | なし |
| Class Submit | class-submit2 | Google（教員、`@neg.edu.pref.shizuoka.jp` に限定）、匿名（「お試し参加」生徒） | あり | なし（旧写真は Google Drive） | 端末保存 `submit-presets-<uid>` | なし |
| Class Discussion | 利用者が設定を入力（`cloud.html`） | メール/パスワード、匿名（デモ） | `discussionRooms`・`discussionAiQuota` | なし | **Cloud Functions（OpenAI API、Secret 使用）＝Blaze 課金** | あり（`discussion.firestore.rules`） |
| Test Craft | なし | なし | なし | なし | 端末保存のみ | — |
| School Nexus | なし | なし | なし | なし | 端末保存 `nexus01` のみ | — |
| Indian Poker（POKER LAB） | poker-lab-fcbe5 | Google（教員）、匿名（生徒） | `rooms` 配下、`onSnapshot` 多用 | なし | 端末保存（教員画面） | なし |

### 通信量・保存容量（200人×3か月の見積り前提）
- **未取得**：各プロジェクトの実測（読み書き回数・転送量・保存容量）。コンソールの「使用量」タブか Cloud Monitoring の閲覧権限が必要。
- コード上の傾向（確認済み）：常時購読 `onSnapshot` を使う Class Reaction・POKER LAB が読み取り回数の主因になりやすい。
  BB Education は `getDocFromServer` の都度取得のみで、Rules の `get()`（教員・生徒判定で1〜2回）が加算される。
- 課金：Class Discussion の Cloud Functions は Blaze プラン必須（OpenAI 料金は別）。他は Spark（無料枠）で動く構成。

### セキュリティ上の懸念（コード上）
- 匿名認証を使うアプリ：Math Practice（試用版）・Class Reaction・Class Submit・Class Discussion（デモ）・POKER LAB。
  BB Education の Google 一本化は他アプリに影響しないが、**プロジェクト単位の匿名無効化は Math Practice に影響**。
- Rules をリポジトリ管理していないアプリ（Class Reaction・Class Submit・POKER LAB）は、変更履歴・テストがない。
- サービスアカウント鍵・トークンのコミット：8リポジトリの現行ファイル（500KB 以下のテキスト）に秘密鍵・GitHub トークン・OpenAI キーの形式は見つからなかった。履歴（過去のコミット）は未検査。Web API キーは公開前提の値で秘密ではない。

## 未確認（管理者の確認が必要）
- 本番 Firestore の現行ルール全文（`bb-education-cf310`）
- 本番 Authentication の匿名ユーザー件数・作成日分布
- 各プロジェクトの使用量・課金プラン
- `bbEducationAdmin` 等に本作業で把握していない文書・コレクションがないか
