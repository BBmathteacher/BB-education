# 1.9D 本番反映手順・ロールバック手順（管理者用）

この作業環境には Firebase の認証情報がないため、本番の操作はすべて管理者が行います。
**管理者の確認が完了するまで、Rules の公開・main へのマージ・匿名アカウントの削除は行いません。**

## 0. 事前確認（反映当日）
- [ ] GitHub の作業ブランチ `claude/brave-babbage-pcs27o` の CI（Rules・画面・互換性）がすべて成功している
- [ ] 現行 Rules の全文を保存済み（ロールバック用。例：`firestore.rules.backup-YYYYMMDD`。リポジトリにはコミットしない）
- [ ] 作業開始時刻を記録（Firebase コンソールの Rules 履歴で版を特定するため）
- [ ] 授業時間外に実施（反映〜確認の数分間、匿名で利用中の生徒は所属を取得できなくなる）

## 1. 本番の現行 Rules との照合（完了：2026-12-09）
管理者確認済み：管理者UIDは BB Education と Math Practice で共通／Math Practice の管理権限は「管理者または `users/{uid}.role == "teacher"`」／`reviewedAt` は文字列。

### 1.9D 照合で反映した差分（2026-12-09）
- Math Practice：固定UIDの管理者（`isMathPracticeAdmin()`）と `isMathPracticeManager()`（管理者＋`users.role=="teacher"`）を復元。教材・問題の読み書き削除、演習履歴の閲覧
- 教員申請：`email_verified == true`、必須項目と型、`pending → approved/rejected` の1回のみ、`reviewedAt`（ISO 文字列）、変更可能項目は `status`・`reviewedAt` のみ、削除禁止
- 生徒申請：`pending → approved`（`classId` のみ追加）／`rejected`、他項目の変更禁止、削除禁止、本人は get のみ
- 生徒所属 `{approved: bool, classes: map}`・教員担当 `{classes: map}` の項目・型検証。教員担当の本人取得は承認済みのみ
- 担当クラス名簿は get のみ（list 不可）。心耕スタンプの記事IDは64桁16進
- `bbEducationAdmin` は再帰マッチ（`{path=**}`）を維持：管理者は配下のサブコレクションも従来どおり操作可。教員の名簿例外は最上位の `roster_*` 文書の get のみで、サブコレクションには及ばない
- `mathPracticeReports`：本番に規則がないため新設。Math-practice main `3f6688f` の実装（文書ID `<uid>_<questionId>`、7項目、理由 0〜3、コメント500字、`status:"未対応"`、`createdAt` サーバー時刻、体験版の匿名報告）に合わせた。作成のみ（再送信・改変不可）、閲覧と `status` 変更は管理者のみ、削除不可


### 互換性の確認（Firebase エミュレータ・実アプリのコード）
`tests/e2e/emulator-compat.test.cjs`。本番には接続しない（projectId を demo-bb-education に置換、外部通信を遮断）。
| クライアント | 結果 |
|---|---|
| BB Education 1.9D（このブランチ） | 教員申請→承認→担当設定、生徒申請→名簿照合承認→所属表示、教員の名簿取得、心耕の保存・スタンプ、所属解除：すべて成功。既存の匿名セッションは自動ログアウト |
| BB Education 現行（main `dc935ce`） | 上と同じ操作がすべて成功（Rules 公開後〜マージ前も Google 利用者・管理者は影響なし）。既存の匿名セッションの生徒は所属取得が拒否される（想定どおり） |
| Math Practice（main `3f6688f`） | 正式版・体験版（匿名）の問題報告：初回は保存、同じ問題の再送信は拒否され「送信できませんでした」と表示、既存の報告は不変。管理者の一覧取得・状態変更：成功 |

既存の不具合（Rules とは無関係・今回は修正しない）：BB Education の「アプリ情報（カタログ）のクラウド保存」は、
保存データに配列の配列（`info`）が含まれるため Firestore が `invalid-argument` で拒否する。現行版・1.9D とも同じ。

## 2. 本番反映（Rules → コードの順）
理由：現行コード（main）は新 Rules で動くことを確認済み。逆順は、新コードが旧 Rules で動くかを本番の Rules 本文で検証していないため避ける。

### 2-1. Rules の公開
1. Firebase コンソール → プロジェクト `bb-education-cf310` → Firestore Database → 「ルール」
2. エディタの内容をすべて削除し、リポジトリの `firebase/firestore.rules`（ブランチ `claude/brave-babbage-pcs27o`）の全文を貼り付け
   - 確認：1行目が `rules_version = '2';`、最後が `}` で終わる。エディタにエラー表示がない
3. 「公開」を押す（反映まで最大1分程度）
4. 「ルール プレイグラウンド」で3件確認（任意）
   - 未認証で `get /bbEducationPublic/columns` → 許可
   - 未認証で `get /bbEducationAdmin/classes` → 拒否
   - 認証済み（プロバイダ anonymous）で `create /mathPracticeReports/<uid>_q1` → 項目不足で拒否（項目を揃えれば許可）

### 2-2. 公開直後の確認（現行サイトのまま、5分以内）
- [ ] BB Education：管理者ログイン → ダッシュボード・クラス管理・教員承認・生徒参加申請の画面が開ける
- [ ] BB Education：Google の教員で「教員用」→ 担当クラス・名簿が表示される
- [ ] BB Education：Google の生徒で「生徒用」→ 所属クラスが表示される
- [ ] Math Practice：教員ログインで教材一覧、生徒ログインで演習・履歴保存、体験版で問題報告が「報告しました」になる
- 1つでも失敗したら **3-1（Rules のロールバック）** を実行

### 2-3. コードの反映（main へのマージ）
1. GitHub で `claude/brave-babbage-pcs27o` → `main` のプルリクエストを作成（または依頼）し、CI 成功を確認してマージ
2. GitHub Pages の「pages build and deployment」が成功するまで待つ（1〜2分）
3. 確認：
   - [ ] 生徒用ログインに「この端末の登録済みアカウントで続ける」がない／フッターが「Ver.1.9D」
   - [ ] 教員・生徒：Google でログイン → ログアウト → 再ログイン
   - [ ] 管理者：旧端末データの案内が出た場合は「JSONで書き出す」→ 保存を確認してから「端末から削除」
- 失敗したら **3-2（コードのロールバック）**

## 3. ロールバック
### 3-1. Rules（所要1分）
1. Firestore Database → 「ルール」→ 右側の履歴から、作業開始時刻より前の版を選ぶ
2. 内容が事前に保存した現行 Rules と一致することを確認して「公開」（履歴がない場合は保存したテキストを貼り付けて公開）
3. 2-2 の確認をもう一度行う
- 注意：Rules を戻しても、新 Rules 下で作成されたデータ（問題報告・クラス設定など）はそのまま残る

### 3-2. コード（所要2〜3分）
1. GitHub で main のマージコミットを Revert（プルリクエスト画面の「Revert」→ その PR をマージ）
2. Pages の再デプロイ完了後、旧版（1.9B-1）が表示されることを確認
- Rules は新版のままでよい（現行コードが新 Rules で動くことを確認済み）。ただし旧版では匿名の生徒は所属を取得できない

### 3-3. 戻せない操作
- 匿名アカウントの削除は**元に戻せない**。2〜3 が安定してから、件数・UID を確認して別日に実施（下記4）

## 4. 匿名アカウントの確認と削除（承認済み・対象限定・Rules とコードの反映後に別途実施）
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
