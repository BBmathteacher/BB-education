# BB Education 1.9C（共通権限管理）・1.9D（Firebase 連携設計）

## 1.9C｜役割と権限

| 役割 | 認証 | 判定（Rules） | できること |
|---|---|---|---|
| 管理者 | メール/パスワード または Google（固定UID） | `request.auth.uid == 管理者UID` | すべて。4モード（管理者・教員体験・生徒体験・一般）を移動可 |
| 教員 | Google のみ | `bbEducationTeacherRequests/{uid}.status == 'approved'` | 自分の申請・担当設定を読む。**担当クラスの名簿のみ**読む |
| 生徒 | Google のみ | `bbEducationStudentAccess/{uid}.approved == true` | 自分の申請・所属を読む。所属クラスの機能設定を読む。心耕スタンプ |
| 一般 | なし | — | `bbEducationPublic`（公開記事・アプリ一覧）のみ |
| 匿名 | （廃止） | Google 以外は教員・生徒と判定しない | BB Education の非公開データに一切アクセスできない |

- 教員は管理者承認制（申請は `status:'pending'` でしか作れない。承認・却下・担当設定は管理者のみ）。
- 生徒はクラス登録・所属承認制（申請は自分のUID・6桁コード・`pending` のみ。所属は管理者が名簿照合して付与）。
- **担当クラス外へのアクセス禁止**：教員が読める `bbEducationAdmin` の文書は `roster_<担当classId>` だけ。クラス一覧（クラスコードを含む）・共通ID・指導記録・他クラスの名簿は不可。
- UI のチェック（`allowed()` 等）に加え、すべて Rules で検証（`tests/rules/firestore.rules.test.mjs`）。

### 共通ID
| ID | 形式 | 発行 | 用途 |
|---|---|---|---|
| ユーザーID | Firebase Auth UID | Google ログイン時 | 認証・本人確認 |
| 生徒ID `studentId` | UUID | 初回の所属承認時（`bbEducationAdmin/identity_<uid>`）。所属解除後も保持 | アプリ間で学習記録を結ぶキー（氏名・番号は表示属性） |
| クラスID `classId` | UUID | クラス作成時（`bbEducationAdmin/classes`） | 所属・担当・機能設定のキー。年度更新は新しいクラス |

既存の匿名アカウントで所属していた生徒が Google で再登録すると、UID が変わるため新しい生徒IDになる。
旧IDとの統合は `shared-roster-v1.md` のとおり**管理者確認まで保留**（自動統合しない）。

### クラス別利用機能設定（構造のみ）
`bbEducationClassSettings/{classId}` = `{ features: { <appId>: true|false }, updatedAt }`
- 書込：管理者のみ。読取（get）：管理者・承認済みの担当教員・所属生徒。一覧（list）は管理者のみ。
- 許可キー（値は bool のみ）：`classReaction`・`classSubmit`・`mathPractice`・`classDiscussion`・`testCraft`・`schoolNexus`・`indianPoker`。
  未知のキー・bool 以外は拒否。`updatedAt` は timestamp 必須（`serverTimestamp()` で保存）。画面（設定 UI）は未実装。

### 今後の課題（未実装）
- クラス別機能設定の**教員編集権限**：担当クラスのみ、許可キーの範囲で。現状は管理者のみ書込
- Math Practice の**担当クラス別権限**：現状は `users.role == "teacher"` の教員が全生徒の演習履歴を読める。BB Education の担当クラス（`bbEducationTeacherAccess`）と生徒ID で絞る

## 1.9D｜プロジェクトをまたぐ共通認証の設計（提案・未実装）

現状：BB Education と Math Practice は同一プロジェクト、Class Reaction・Class Submit・POKER LAB は別プロジェクト、
Class Discussion は利用者が設定、Test Craft・School Nexus は Firebase なし。**独立プロジェクトは維持する。**

### 方式：信頼できるサーバーでの権限検証＋カスタムトークン発行
```
生徒/教員 ─Googleログイン→ BB Education（bb-education-cf310）
   │ ID トークン（BB Education 発行）
   ▼
連携サーバー（Cloud Functions：bb-education-cf310、または各アプリ側）
   1. ID トークンを Admin SDK で検証（発行元・有効期限・sign_in_provider=google.com）
   2. Firestore で役割と所属を確認（教員：承認＋担当クラス／生徒：所属クラス）
   3. 対象アプリのクラス別機能設定が有効か確認
   4. 対象アプリのプロジェクトのサービスアカウントで createCustomToken(uid', claims)
        claims = { bbRole, bbStudentId, bbClasses:[classId…] }（最小限・氏名は入れない）
   ▼
対象アプリ ─signInWithCustomToken→ 自プロジェクトの Auth。Rules は request.auth.token.bbClasses 等で判定
```
- 鍵：各アプリのサービスアカウント鍵は**ファイルで持たない**。Functions の実行サービスアカウントに、対象プロジェクトの
  「サービス アカウント トークン作成者」ロールを付与する（IAM 権限の付与＝要承認）。
- 失効：クラス変更時は再発行が必要（カスタムトークンのクレームはログイン時点の値）。Rules で担当・所属の文書を併用して即時反映も可能。
- 課金：Cloud Functions は **Blaze プラン必須**。200人×3か月の想定呼び出し（ログイン時のみ、1人1日数回）は無料枠内の見込みだが、**実測前の推定**。
- 代替（課金なし）：連携を「生徒IDの表示とコピー」に留め、各アプリは独自認証のまま。自動連携はしない。

### 接続順（shared-roster-v1 の提案を維持）
Class Reaction → Class Submit → Math Practice → Class Discussion → Test Craft → School Nexus。
Math Practice は同一プロジェクトのため、トークン発行なしで `bbEducationStudentAccess` を Rules から参照する方式も取れる（要設計）。

### 実施前に必要な決定（管理者）
1. Blaze プランへの変更（または課金なしの代替を選ぶ）
2. IAM ロール付与（プロジェクト間）
3. 各アプリでの匿名認証の扱い（Math Practice 試用版・Class Reaction・Class Submit・POKER LAB の生徒）
