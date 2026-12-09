# 1.9D 反映のための管理者作業（Firebase コンソール）

この作業環境には Firebase の認証情報がないため、以下は管理者の操作が必要です。**順番どおりに**行ってください。
各段階は元に戻せます（Rules はコンソールの履歴、コードは git revert）。

## 1. 現行 Rules の保存（変更前のバックアップ）
1. Firebase コンソール → プロジェクト `bb-education-cf310` → Firestore Database → 「ルール」
2. 表示されている全文をコピーし、手元に `firestore.rules.backup-20261209` として保存（リポジトリにはコミットしない／またはコミットして共有）
3. 全文を開発担当に共有 → `firebase/firestore.rules` との差分を確認し、現行にあって新版にない許可（他の用途）がないか照合する
   - 特に `mathPracticeReports` と、BB Education・Math Practice 以外のコレクション

### 1.9D 照合で反映した差分（2026-12-09）
- Math Practice：固定UIDの管理者（`isMathPracticeAdmin()`）と `isMathPracticeManager()`（管理者＋`users.role=="teacher"`）を復元。教材・問題の読み書き削除、演習履歴の閲覧
- 教員申請：`email_verified == true`、必須項目と型、`pending → approved/rejected` の1回のみ、`reviewedAt`（ISO 文字列）、変更可能項目は `status`・`reviewedAt` のみ、削除禁止
- 生徒申請：`pending → approved`（`classId` のみ追加）／`rejected`、他項目の変更禁止、削除禁止、本人は get のみ
- 生徒所属 `{approved: bool, classes: map}`・教員担当 `{classes: map}` の項目・型検証。教員担当の本人取得は承認済みのみ
- 担当クラス名簿は get のみ（list 不可）。心耕スタンプの記事IDは64桁16進
- `bbEducationAdmin` は再帰マッチ（`{path=**}`）を維持：管理者は配下のサブコレクションも従来どおり操作可。教員の名簿例外は最上位の `roster_*` 文書の get のみで、サブコレクションには及ばない
- `mathPracticeReports`：本番に規則がないため新設。Math-practice main `3f6688f` の実装（文書ID `<uid>_<questionId>`、7項目、理由 0〜3、コメント500字、`status:"未対応"`、`createdAt` サーバー時刻、体験版の匿名報告）に合わせた。作成のみ（再送信・改変不可）、閲覧と `status` 変更は管理者のみ、削除不可

**残る確認点**：本番の `isMathPracticeAdmin()` の UID が BB Education の管理者UIDと同じか（統合版は同じ前提）。
異なる場合は `isMathPracticeAdmin()` の UID を本番の値に置き換えてから公開する。

## 2. 新しい Rules の公開
差分確認が済んでから：
1. 同じ「ルール」画面で、`firebase/firestore.rules` の内容に置き換えて「公開」
2. 直後に確認：管理者ログイン → ダッシュボード・クラス管理・教員承認が開ける／Math Practice の教員・生徒ログインが動く
3. 問題があれば「ルール」画面の履歴から直前の版を選んで復元（1分以内に戻る）

> Math Practice のリポジトリの `firestore.rules` を単独で公開しないこと（BB Education の権限が消える）。

## 3. コードの反映（ブランチ `claude/brave-babbage-pcs27o` → main）
- Rules 公開後に main へマージ（逆順だと、旧 Rules の内容次第で新コードの一部が拒否される可能性）
- 公開後、ブラウザで：一般表示／教員 Google ログイン→名簿→ログアウト→再ログイン／生徒 Google ログイン→所属表示→ログアウト→再ログイン

## 4. 匿名アカウントの確認と削除（承認済み・対象限定）
自分の PC で（鍵ファイルは作らない）：
```
gcloud auth application-default login          # 管理者の Google アカウント
cd tools && npm install
node anonymous-users.mjs --project bb-education-cf310 --out ../reports/anon-20261209.json
```
- 表示される件数（BB Education のみ参照・Math Practice に参照・参照なし）を確認。`reports/` は UID を含むためコミットしない
- **BB Education 利用者のみ**削除（Math Practice 試用版の利用者は残す）：
```
node anonymous-users.mjs --project bb-education-cf310 --scope bb --delete --expect-count <確認した件数> --report ../reports/anon-20261209.json
```
- 削除されるのは Authentication のアカウントのみ。申請・所属・学習記録（Firestore）は残る
- Google・メール認証のユーザー、管理者アカウントは対象外（ツール内で二重に除外）
- `--scope all`（Math Practice 試用版の報告者・参照なしも含む）は Math Practice 側の方針決定後に実施

**コンソールで「匿名」ログイン方法を無効にしない**こと（Math Practice 試用版が止まる）。無効化は Math Practice の試用版を Google 認証に移行してから。

## 5. 匿名で所属していた生徒の再登録
- 生徒は Google でログイン → クラスコードで再申請 → 管理者が承認
- 同じ出席番号の席 `member_<classId>_<番号>` が旧匿名UIDで埋まっているため「この出席番号は登録済み」で承認できない。
  管理者画面「クラス所属管理」で旧所属を解除してから承認する（旧UIDの学習記録は残る。新旧の生徒IDの統合は保留）

## 6. 課金・権限が必要な項目（未実施・要判断）
| 項目 | 必要なもの | 費用 |
|---|---|---|
| プロジェクト間の共通認証（Cloud Functions） | Blaze プラン、IAM「サービス アカウント トークン作成者」付与 | 無料枠内の見込み（未実測） |
| 使用量の継続監視 | Cloud Monitoring 閲覧ロール | 無料 |
| 予算アラート | Cloud Billing → 予算とアラート（例：月 500 円で通知） | 無料 |
