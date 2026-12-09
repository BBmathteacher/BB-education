# CHANGELOG

## 1.9D（未公開・ブランチ `claude/brave-babbage-pcs27o`）
- 教員・生徒の認証を Google に一本化。匿名ログイン・匿名登録・「この端末の登録済みアカウントで続ける」を廃止。既存の匿名セッションは読み込み時にログアウトして案内を表示
- ログアウトは常に Firebase からサインアウト。教員画面（名簿・氏名）をログアウト・アカウント切替時に初期化
- 心耕の記事・下書き・アプリ情報、スタンプ選択を localStorage に保存しない。旧版の端末データは管理者ログイン時に書き出し・削除を案内（未ログイン時は読まない）
- Firestore Rules（統合版・Math Practice 分を含む）`firebase/firestore.rules`：管理者・教員（承認制・担当クラスの名簿のみ）・生徒（所属承認制）・一般を分離。匿名は非公開データ不可
- クラス別利用機能設定 `bbEducationClassSettings/{classId}` の構造と権限
- 匿名アカウントの確認・削除ツール `tools/anonymous-users.mjs`（既定は確認のみ、件数一致時のみ削除、Firestore データは削除しない）
- テスト：Rules 55件（エミュレータ）、画面 35件（Firebase スタブ・PC/タブレット/スマホ）
- 監査・設計文書：`docs/AUDIT-1.9D.md`、`docs/DESIGN-1.9C-1.9D.md`、`docs/ADMIN-STEPS-1.9D.md`
