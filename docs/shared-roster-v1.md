# BB Education 共通名簿連携仕様 v1（接続準備・未公開API）
## 管理元
BB Education / Firebase bb-education-cf310。既存の各アプリの認証・データは変更しない。
## 現行データ
- bbEducationAdmin/classes: rows（id, name, year, subject, code, active, archived）
- bbEducationAdmin/roster_<classId>: rows（number, name）。承認前は共通IDなし。
- bbEducationAdmin/identity_<uid>: uid, studentId。新規承認時に発行し所属解除後も保持。
- bbEducationAdmin/membership_<uid>_<classId>: uid, studentId（旧記録は欠損可）, classId, number, className, year, subject。
- bbEducationStudentAccess/<uid>: approved, classes。本人用の所属表示であり、外部アプリへのアクセス許可ではない。
## 接続契約（予定）
アプリ内の学習記録は studentId と classId をキーとして保持。氏名・番号は表示属性。年度更新は新規クラス。同じ認証UIDのIDを維持。異なるUIDの統合は管理者確認まで保留。
管理者用の名簿を公開せず、教員は担当クラスのみ、生徒は本人の記録のみ取得する。教員担当権限の実装・検証が済むまで接続を有効にしない。匿名認証を含む既存アプリのルールも監査する。
## 接続順（提案）
Class Reaction、Class Submit、Math Practice、Class Discussion、Test Craft、School Nexus。各アプリで既存データとの対応表を検証し、移行前にバックアップ。欠損IDは推測せず保留。
## リリース条件
認証・権限・クラス隔離・年度変更・所属解除・旧データ移行をエミュレータと実環境で検証。現時点では仕様書のみ。共有API・SDK・権限ルール変更・各アプリ実装は未実施。
