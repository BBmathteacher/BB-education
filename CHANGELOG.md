# CHANGELOG — BB Education

## 1.9D（2026-12-09 公開：PR #2・main 83eb35d・GitHub Pages。Firestore Rules は管理者が同日反映）
- 教員・生徒の認証を Google に一本化。匿名ログイン・匿名登録・「この端末の登録済みアカウントで続ける」を廃止。既存の匿名セッションは読み込み時にログアウトして案内を表示
- ログアウトは常に Firebase からサインアウト。教員画面（名簿・氏名）をログアウト・アカウント切替時に初期化
- 心耕の記事・下書き・アプリ情報、スタンプ選択を localStorage に保存しない。旧版の端末データは管理者ログイン時に書き出し・削除を案内
- Firestore Rules（統合版・Math Practice 分を含む）`firebase/firestore.rules`。本番の現行ルールと照合し、Math Practice 管理者権限・申請の状態遷移・項目検証・削除禁止・get 限定・記事ID検証などを維持。`mathPracticeReports` を Math Practice の実装に合わせて新設
- クラス別利用機能設定 `bbEducationClassSettings/{classId}`（許可キー・bool・timestamp を検証）
- 匿名アカウントの確認・削除ツール `tools/anonymous-users.mjs`（既定は確認のみ・件数一致時のみ削除・Firestore データは削除しない）
- テスト：Rules 119件（エミュレータ）、画面 35件（Firebase スタブ・PC/タブレット/スマホ）、互換性テスト（実アプリのコード × エミュレータ上の新 Rules：1.9D・現行 main・Math Practice の問題報告）、CI 追加
- Rules 冒頭コメントを匿名ユーザーの実際の許可範囲に合わせて修正（テストで固定）
- 監査・設計・管理者手順：`docs/AUDIT-1.9D.md`、`docs/DESIGN-1.9C-1.9D.md`、`docs/ADMIN-STEPS-1.9D.md`

## Unreleased
- 共通開発管理ファイル（devcore.json・AGENTS.md・CLAUDE.md・HANDOVER.md・ROADMAP.md・CHANGELOG.md）を追加

## 1.9A まで（コミット履歴から作成、2026-12-09）
コミットの件名をそのまま日付ごとに並べています（英語の件名は原文のまま）。

### 2026-12-09
- Prioritize Google for new student registration and preserve existing anonymous sessions
- Improve session exit and returning Google student login
- Add authenticated Shinkou votes and admin per-article count queries
- Switch Shinkou stamps to original mascot artwork v2
- Use Shinkou mascot sprite when uploaded, retain SVG fallback
- Widen desktop Shinkou reader and align banner, article and stamps
- Add lightweight human mascot SVG artwork to six Shinkou stamps
- Add six local reader reaction stamps to Shinkou articles

### 2026-12-08
- Replace oversized student challenge with compact role-specific home panels
- Simplify home headings and guide navigation; compact app card actions
- Refine responsive UI spacing and prioritize learning summaries in student profiles
- Add safe rich text editing and published formatting for Shinkou columns
- Import latest public GitHub release into update editor for manual approval
- Remove excess top spacing in Shinkou reader
- Align Shinkou banner width with article and remove first-letter emphasis
- Refine Shinkou reader with editorial typography and forest green paper palette
- Reduce Shinkou reader header height and align back button to page left
- Display Shinkou admin article cards in two responsive columns
- Introduce grouped admin sidebar and live column dashboard
- Place Shinkou subtitle inline with heading
- Compact Shinkou home actions and rename weekly reading button
- Move app list to first student navigation tab
- Separate Shinkou article list from editor and improve writing layout
- Replace column modal with full-width editorial reader and archive
- Remove optional BB comment field from column editor while preserving existing data
- Compact column metadata into responsive single row
- Remove manual column sync controls and load cloud columns on admin login
- Add Google sign-in to administrator login with existing UID guard

### 2026-12-07
- Add administrator-only student guidance notes keyed by persistent student ID
- Add administrator student profile viewer from existing roster and membership
- Add teacher roster viewer using server reads scoped to assigned class
- Prepare teacher-specific class projection and authenticated home display
- Open approved teacher home after Google authentication and server approval check
- Add administrator-managed teacher class assignments with transactional validation
- Document shared roster integration contract v1
- Add academic year filter and ordering with April year default and archive confirmation
- Add roster copy from another class with preview and empty-target protection
- Improve roster import preview, export and protect approved seats from edits
- Assign persistent administrator-only student identity on class approval
- Add class code rotation with retired code reservation and confirmation
- Add transactional membership removal and deny student entry without active class summaries
- Simplify role selection and separate student registration options
- Add student-owned class summaries and class join entry point; requires access rule extension
- Record per-class membership on approval and add administrator membership overview
- Improve class cards, code copy and secondary settings layout
- Gate student home on admin-issued access record; retain prototype status
- Add admin student join review with roster matching and transactional seat uniqueness
- Fix student registration syntax and add pending class join prototype
- Add private class roster editor and simple CSV import; update footer version
- Add administrator class registry and unique six-digit class codes
- Add Google teacher registration request flow with pending status
- Add administrator teacher application review interface pending security rules deployment
- Enable administrator account management overview without changing authentication permissions
- ほか 15 件

### 2026-12-03
- Simplify Dev Core card to one prominent exploration button
- Remove duplicate app card titles and improve description contrast
- Use uploaded Dev Core artwork and display desktop banner without cropping
- Move Dev Core public card beside School Nexus
- Link Dev Core public roadmap from education portal
- Add public Dev Core introduction at bottom of portal
- Restore top artwork clearance on desktop banner
- Remove remaining top white strip on desktop banner
- Trim desktop banner white margins without replacing artwork
- Use uploaded wide desktop banner and retain original mobile banner
- Simplify app cards and align name and description inline
- Responsive banner height by viewport; preserve mobile artwork
- Improve shared app detail layout, typography and feature cards
- Align dashboard history buttons and display app banners in update rows
- Fix image paths to match uploaded root assets
- Fix image paths to match uploaded root assets
- Add recommended app workflows page
- Ver.1.02: align layout with Class Reaction and simplify home
