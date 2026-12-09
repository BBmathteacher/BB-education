# HANDOVER — BB Education

最終更新：2026-12-09　担当：Claude（ブランチ `claude/brave-babbage-pcs27o`、main 未マージ）

## 現在地
- **Ver.1.9D 公開済み**（2026-12-09 21:10 JST、PR #2 → main `83eb35d`、GitHub Pages 成功）
- 本番 Firestore Rules：統合版 `firebase/firestore.rules` を管理者が反映済み（2026-12-09）。未ログインでの本番確認：公開記事は読める・非公開は 403
- Firebase プロジェクト bb-education-cf310 は Math Practice と共用
- 反映・ロールバック手順：`docs/ADMIN-STEPS-1.9D.md`

## 未完了・既知の問題
- 匿名アカウントの確認・削除：未実施（管理者の指示があるまで実行しない）
- 本番でのログイン操作（教員・生徒・管理者の Google／メール）の確認は管理者による（作業環境から本番ログイン不可）
- 匿名で所属していた生徒は Google で再申請が必要（旧席の解除→承認）。旧生徒IDとの統合は保留
- Math Practice 体験版が匿名認証を使うため、プロジェクト全体の匿名認証は無効化しない
- 心耕の下書きは端末に保存しない：未保存の編集は再読み込みで失われる
- クラス別機能設定は Rules と構造のみ（管理画面は未実装）
- 既存不具合：アプリ情報（カタログ）のクラウド保存が invalid-argument（`info` が配列の配列）。Rules とは無関係で未修正
- 本番に `mathPracticeReports` の規則がないため、現在 Math Practice の問題報告は保存できていない可能性（公開で解消）
- リポジトリ直下に画像が多い（image-01〜09 等）。どれが使用中か未確認

## 次の作業
1. 本番でのログイン確認（`docs/ADMIN-STEPS-1.9D.md` 2-3 のチェック）
2. 匿名アカウントの確認（件数・UID）→ 承認 → `--scope bb` で削除
3. クラス別機能設定の管理画面と教員編集権限、Math Practice の担当クラス別権限、共通名簿連携 v1

## 注意（壊してはいけないもの・承認待ち）
- 生徒の氏名・番号・指導メモはリポジトリ・ログに出さない
- 管理者 UID の確認処理を弱めない。管理者のメール/パスワードログインは維持
- Math Practice の `users`・`mathPractice*` の規則（統合版に取り込み済み）

## 状態の根拠
`devcore.json` の各機能の `evidence` を参照。確認できなかったことは「未確認」と書いています。
