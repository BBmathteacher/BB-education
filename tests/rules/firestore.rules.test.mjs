// Firestore Rules テスト（BB Education 1.9D）
// 実行：cd tests/rules && npm install && npx firebase emulators:exec --only firestore --project demo-bb-education "node firestore.rules.test.mjs"
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, runTransaction, query, where, orderBy, limit, serverTimestamp, Timestamp } from 'firebase/firestore';
import { createHash } from 'node:crypto';

const ADMIN = 'qx4YDp06BTN2Cq4jcMkvBMOfDw83';
const CLASS_A = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLASS_B = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ART = createHash('sha256').update(JSON.stringify(['2026-12-01', '心耕'])).digest('hex');
const rules = readFileSync(fileURLToPath(new URL('../../firebase/firestore.rules', import.meta.url)), 'utf8');

const env = await initializeTestEnvironment({ projectId: 'demo-bb-education', firestore: { rules } });
const google = (uid, email = uid + '@example.jp', verified = true) => env.authenticatedContext(uid, { email, email_verified: verified, firebase: { sign_in_provider: 'google.com' } }).firestore();
const anon = uid => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const password = uid => env.authenticatedContext(uid, { email: uid + '@example.jp', firebase: { sign_in_provider: 'password' } }).firestore();
const guest = () => env.unauthenticatedContext().firestore();
const admin = password(ADMIN);
const adminGoogle = google(ADMIN);

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e.message || e)); }
}

async function seed() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const put = (p, d) => setDoc(doc(db, ...p), d);
    await put(['bbEducationPublic', 'columns'], { columns: [] });
    await put(['bbEducationAdmin', 'classes'], { rows: [{ id: CLASS_A, code: '123456', active: true }, { id: CLASS_B, code: '654321', active: true }] });
    await put(['bbEducationAdmin', 'roster_' + CLASS_A], { rows: [{ number: 1, name: '生徒A' }] });
    await put(['bbEducationAdmin', 'roster_' + CLASS_B], { rows: [{ number: 1, name: '生徒B' }] });
    await put(['bbEducationAdmin', 'identity_studentA'], { uid: 'studentA', studentId: 'sid-a' });
    await put(['bbEducationAdmin', 'notes_sid-a'], { rows: [] });
    await put(['bbEducationTeacherRequests', 'teacherA'], { name: 'A', school: 'S', email: 'teacherA@example.jp', status: 'approved' });
    await put(['bbEducationTeacherAccess', 'teacherA'], { classes: { [CLASS_A]: { name: '1組' } } });
    await put(['bbEducationTeacherRequests', 'teacherP'], { name: 'P', school: 'S', email: 'teacherP@example.jp', status: 'pending' });
    await put(['bbEducationTeacherAccess', 'teacherP'], { classes: { [CLASS_A]: { name: '1組' } } });
    await put(['bbEducationStudentAccess', 'studentA'], { approved: true, classes: { [CLASS_A]: { name: '1組', number: 1 } } });
    await put(['bbEducationStudentAccess', 'anonOld'], { approved: true, classes: { [CLASS_A]: { name: '1組', number: 2 } } });
    await put(['bbEducationClassSettings', CLASS_A], { features: { classReaction: true }, updatedAt: Timestamp.now() });
    await put(['bbEducationClassSettings', CLASS_B], { features: { classReaction: false }, updatedAt: Timestamp.now() });
    await put(['bbEducationStudentRequests', 'studentA_123456'], { uid: 'studentA', code: '123456', number: 1, name: '生徒A', status: 'pending' });
    await put(['bbEducationStudentRequests', 'studentA_654321'], { uid: 'studentA', code: '654321', number: 1, name: '生徒A', status: 'approved', classId: CLASS_B });
    await put(['mathPracticeMaterials', 'm1'], { published: false });
    await put(['mathPracticeQuestions', 'q1'], { published: false });
    await put(['mathPracticeAttempts', 'att1'], { uid: 'mpStudent' });
    await put(['mathPracticeReports', 'other_q9'], { questionId: 'q9', subject: '数学A', unit: '', reasons: [0], comment: '', status: '未対応', createdAt: Timestamp.now() });
    await put(['bbEducationShinkou', ART, 'votes', 'studentA'], { stamp: 'read' });
    await put(['users', 'mathTeacher'], { role: 'teacher' });
  });
}

const report = (qid, extra = {}) => ({ questionId: qid, subject: '数学A', unit: '集合', reasons: [0, 2], comment: '', status: '未対応', createdAt: serverTimestamp(), ...extra });
const req = (uid, code = '123456', extra = {}) => ({ uid, code, number: 3, name: '生徒C', status: 'pending', ...extra });

await seed();
console.log('一般（未ログイン）');
await t('公開記事を読める', () => assertSucceeds(getDoc(doc(guest(), 'bbEducationPublic', 'columns'))));
await t('公開記事を書けない', () => assertFails(setDoc(doc(guest(), 'bbEducationPublic', 'columns'), { columns: [] })));
await t('クラス一覧を読めない', () => assertFails(getDoc(doc(guest(), 'bbEducationAdmin', 'classes'))));
await t('名簿を読めない', () => assertFails(getDoc(doc(guest(), 'bbEducationAdmin', 'roster_' + CLASS_A))));

console.log('管理者');
await t('メール認証の管理者が管理文書を読み書き', async () => {
  await assertSucceeds(getDoc(doc(admin, 'bbEducationAdmin', 'classes')));
  await assertSucceeds(setDoc(doc(admin, 'bbEducationAdmin', 'notes_sid-a'), { rows: [] }));
});
await t('Google認証の管理者（同UID）も可', () => assertSucceeds(getDoc(doc(adminGoogle, 'bbEducationAdmin', 'classes'))));
await t('申請一覧を取得', () => assertSucceeds(getDocs(collection(admin, 'bbEducationStudentRequests'))));
await t('教員を承認', () => assertSucceeds(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'approved', reviewedAt: new Date().toISOString() })));
await seed();
await t('公開記事を更新', () => assertSucceeds(setDoc(doc(admin, 'bbEducationPublic', 'columns'), { columns: [] })));
await t('クラス別機能設定を保存', () => assertSucceeds(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), { features: { testCraft: true }, updatedAt: serverTimestamp() })));
await t('スタンプ件数集計のため一覧取得', () => assertSucceeds(getDocs(collection(admin, 'bbEducationShinkou', ART, 'votes'))));

console.log('匿名認証（廃止）');
const a = anon('anonOld');
await t('自分の所属文書も読めない', () => assertFails(getDoc(doc(a, 'bbEducationStudentAccess', 'anonOld'))));
await t('参加申請できない', () => assertFails(setDoc(doc(a, 'bbEducationStudentRequests', 'anonOld_123456'), req('anonOld'))));
await t('教員申請できない', () => assertFails(setDoc(doc(a, 'bbEducationTeacherRequests', 'anonOld'), { name: 'x', school: 'y', email: '', status: 'pending' })));
await t('スタンプできない', () => assertFails(setDoc(doc(a, 'bbEducationShinkou', ART, 'votes', 'anonOld'), { stamp: 'read' })));
await t('クラス設定を読めない', () => assertFails(getDoc(doc(a, 'bbEducationClassSettings', CLASS_A))));

console.log('生徒（Google）');
const s = google('studentA');
const n = google('newStudent');
await t('新規：参加申請（トランザクション）', () => assertSucceeds(runTransaction(n, async tx => {
  const ref = doc(n, 'bbEducationStudentRequests', 'newStudent_123456');
  const old = await tx.get(ref); if (old.exists()) throw Error('exists');
  tx.set(ref, req('newStudent'));
})));
await t('申請を status=approved で作れない', () => assertFails(setDoc(doc(n, 'bbEducationStudentRequests', 'newStudent_654321'), req('newStudent', '654321', { status: 'approved' }))));
await t('他人のUIDで申請できない', () => assertFails(setDoc(doc(n, 'bbEducationStudentRequests', 'studentA_654321'), req('studentA', '654321'))));
await t('余分な項目つき申請は拒否', () => assertFails(setDoc(doc(n, 'bbEducationStudentRequests', 'newStudent_654321'), req('newStudent', '654321', { classId: CLASS_B }))));
await t('自分の申請を承認に変更できない', () => assertFails(updateDoc(doc(n, 'bbEducationStudentRequests', 'newStudent_123456'), { status: 'approved' })));
await t('他人の申請を読めない', () => assertFails(getDoc(doc(s, 'bbEducationStudentRequests', 'newStudent_123456'))));
await t('自分の所属を読める', () => assertSucceeds(getDoc(doc(s, 'bbEducationStudentAccess', 'studentA'))));
await t('他人の所属を読めない', () => assertFails(getDoc(doc(s, 'bbEducationStudentAccess', 'anonOld'))));
await t('自分の所属を書き換えられない', () => assertFails(setDoc(doc(s, 'bbEducationStudentAccess', 'studentA'), { approved: true, classes: { [CLASS_B]: {} } })));
await t('所属クラスの名簿を読めない（教員・管理者のみ）', () => assertFails(getDoc(doc(s, 'bbEducationAdmin', 'roster_' + CLASS_A))));
await t('共通ID・指導記録を読めない', async () => {
  await assertFails(getDoc(doc(s, 'bbEducationAdmin', 'identity_studentA')));
  await assertFails(getDoc(doc(s, 'bbEducationAdmin', 'notes_sid-a')));
});
await t('所属クラスの機能設定を読める', () => assertSucceeds(getDoc(doc(s, 'bbEducationClassSettings', CLASS_A))));
await t('所属外クラスの機能設定を読めない', () => assertFails(getDoc(doc(s, 'bbEducationClassSettings', CLASS_B))));
await t('機能設定を書けない', () => assertFails(setDoc(doc(s, 'bbEducationClassSettings', CLASS_A), { features: {}, updatedAt: serverTimestamp() })));
await t('自分のスタンプを読み書き・取消', async () => {
  await assertSucceeds(getDoc(doc(s, 'bbEducationShinkou', ART, 'votes', 'studentA')));
  await assertSucceeds(setDoc(doc(s, 'bbEducationShinkou', ART, 'votes', 'studentA'), { stamp: 'agree' }));
  await assertSucceeds(deleteDoc(doc(s, 'bbEducationShinkou', ART, 'votes', 'studentA')));
});
await t('不正なスタンプ値は拒否', () => assertFails(setDoc(doc(s, 'bbEducationShinkou', ART, 'votes', 'studentA'), { stamp: 'x' })));
await t('他人のスタンプを読めない・一覧できない', async () => {
  await assertFails(getDoc(doc(n, 'bbEducationShinkou', ART, 'votes', 'studentA')));
  await assertFails(getDocs(collection(n, 'bbEducationShinkou', ART, 'votes')));
});
await t('メール/パスワード認証では生徒データを読めない', () => assertFails(getDoc(doc(password('studentA'), 'bbEducationStudentAccess', 'studentA'))));

console.log('教員（Google）');
const ta = google('teacherA');
const tp = google('teacherP');
await t('新規：教員申請（pending）', () => assertSucceeds(setDoc(doc(google('teacherN', 'n@example.jp'), 'bbEducationTeacherRequests', 'teacherN'), { name: 'N', school: 'S', email: 'n@example.jp', status: 'pending' })));
await t('教員申請を approved で作れない', () => assertFails(setDoc(doc(google('teacherM'), 'bbEducationTeacherRequests', 'teacherM'), { name: 'M', school: 'S', email: 'teacherM@example.jp', status: 'approved' })));
await t('他人のメールアドレスで申請できない', () => assertFails(setDoc(doc(google('teacherK', 'k@example.jp'), 'bbEducationTeacherRequests', 'teacherK'), { name: 'K', school: 'S', email: 'other@example.jp', status: 'pending' })));
await t('自分を承認できない', () => assertFails(updateDoc(doc(tp, 'bbEducationTeacherRequests', 'teacherP'), { status: 'approved' })));
await t('承認済み：担当クラスの名簿を読める', () => assertSucceeds(getDoc(doc(ta, 'bbEducationAdmin', 'roster_' + CLASS_A))));
await t('承認済み：担当外クラスの名簿を読めない', () => assertFails(getDoc(doc(ta, 'bbEducationAdmin', 'roster_' + CLASS_B))));
await t('承認済み：クラス一覧・共通ID・指導記録を読めない', async () => {
  await assertFails(getDoc(doc(ta, 'bbEducationAdmin', 'classes')));
  await assertFails(getDoc(doc(ta, 'bbEducationAdmin', 'identity_studentA')));
  await assertFails(getDoc(doc(ta, 'bbEducationAdmin', 'notes_sid-a')));
});
await t('承認済み：名簿を書き換えられない', () => assertFails(setDoc(doc(ta, 'bbEducationAdmin', 'roster_' + CLASS_A), { rows: [] })));
await t('承認済み：担当を自分で追加できない', () => assertFails(setDoc(doc(ta, 'bbEducationTeacherAccess', 'teacherA'), { classes: { [CLASS_B]: {} } })));
await t('承認済み：担当クラスの機能設定を読める', () => assertSucceeds(getDoc(doc(ta, 'bbEducationClassSettings', CLASS_A))));
await t('承認済み：担当外の機能設定を読めない', () => assertFails(getDoc(doc(ta, 'bbEducationClassSettings', CLASS_B))));
await t('承認済み：生徒申請一覧を読めない', () => assertFails(getDocs(collection(ta, 'bbEducationStudentRequests'))));
await t('未承認：担当設定があっても名簿を読めない', () => assertFails(getDoc(doc(tp, 'bbEducationAdmin', 'roster_' + CLASS_A))));
await t('他人の担当設定を読めない', () => assertFails(getDoc(doc(tp, 'bbEducationTeacherAccess', 'teacherA'))));

console.log('Math Practice（同一プロジェクト・既存ルールの維持）');
await t('生徒プロフィール作成', () => assertSucceeds(setDoc(doc(password('mp1'), 'users', 'mp1'), { role: 'student' })));
await t('教員ロールを自分で付与できない', () => assertFails(setDoc(doc(password('mp2'), 'users', 'mp2'), { role: 'teacher' })));
await t('演習履歴を自分のUIDで作成', () => assertSucceeds(setDoc(doc(password('mp1'), 'mathPracticeAttempts', 'x1'), { uid: 'mp1' })));
await t('問題報告（試用版の匿名ユーザー）', () => assertSucceeds(setDoc(doc(anon('trial1'), 'mathPracticeReports', 'trial1_q1'), report('q1'))));
await t('問題報告を管理者が読める', () => assertSucceeds(getDoc(doc(admin, 'mathPracticeReports', 'trial1_q1'))));
await t('BB Education の生徒は Math Practice の教員扱いにならない', () => assertFails(getDoc(doc(s, 'mathPracticeReports', 'trial1_q1'))));
await t('Math Practice 教員は BB Education 名簿を読めない', () => assertFails(getDoc(doc(password('mathTeacher'), 'bbEducationAdmin', 'roster_' + CLASS_A))));

// ================= 1.9D 本番照合による追加（回帰テスト） =================
await seed();
const mpT = password('mathTeacher');
const mpS = password('mpStudent');
console.log('追加：Math Practice 管理者（固定UID）');
await t('管理者：非公開の教材・問題を読める', async () => {
  await assertSucceeds(getDoc(doc(admin, 'mathPracticeMaterials', 'm1')));
  await assertSucceeds(getDoc(doc(admin, 'mathPracticeQuestions', 'q1')));
});
await t('管理者：教材・問題を作成・更新・削除', async () => {
  await assertSucceeds(setDoc(doc(admin, 'mathPracticeMaterials', 'm2'), { published: true }));
  await assertSucceeds(updateDoc(doc(admin, 'mathPracticeQuestions', 'q1'), { published: true }));
  await assertSucceeds(deleteDoc(doc(admin, 'mathPracticeMaterials', 'm2')));
  await assertSucceeds(deleteDoc(doc(admin, 'mathPracticeQuestions', 'q1')));
});
await t('管理者：他人の演習履歴を読める（Google 認証でも）', async () => {
  await assertSucceeds(getDoc(doc(admin, 'mathPracticeAttempts', 'att1')));
  await assertSucceeds(getDoc(doc(adminGoogle, 'mathPracticeAttempts', 'att1')));
});
await t('管理者：users に文書がなくても操作できる', () => assertSucceeds(setDoc(doc(adminGoogle, 'mathPracticeQuestions', 'q2'), { published: false })));
await t('Math Practice 教員：教材の作成・削除（従来どおり）', async () => {
  await assertSucceeds(setDoc(doc(mpT, 'mathPracticeMaterials', 'm3'), { published: false }));
  await assertSucceeds(deleteDoc(doc(mpT, 'mathPracticeMaterials', 'm3')));
});
await t('Math Practice 生徒：非公開教材を読めない・作れない', async () => {
  await assertFails(getDoc(doc(mpS, 'mathPracticeMaterials', 'm1')));
  await assertFails(setDoc(doc(mpS, 'mathPracticeMaterials', 'm4'), { published: true }));
});
await t('Math Practice 生徒：他人の演習履歴を読めない・改変できない', async () => {
  await assertFails(getDoc(doc(password('mpOther'), 'mathPracticeAttempts', 'att1')));
  await assertFails(updateDoc(doc(mpS, 'mathPracticeAttempts', 'att1'), { score: 100 }));
});

console.log('追加：教員申請の制約');
const tv = (uid, verified = true) => google(uid, uid + '@example.jp', verified);
const treq = uid => ({ name: '教員', school: '高校', email: uid + '@example.jp', status: 'pending' });
await t('email_verified=false では申請できない', () => assertFails(setDoc(doc(tv('tNV', false), 'bbEducationTeacherRequests', 'tNV'), treq('tNV'))));
await t('必須項目（school）欠落は拒否', () => assertFails(setDoc(doc(tv('tMiss'), 'bbEducationTeacherRequests', 'tMiss'), { name: '教員', email: 'tMiss@example.jp', status: 'pending' })));
await t('空の氏名・型違いは拒否', async () => {
  await assertFails(setDoc(doc(tv('tE'), 'bbEducationTeacherRequests', 'tE'), { ...treq('tE'), name: '' }));
  await assertFails(setDoc(doc(tv('tE'), 'bbEducationTeacherRequests', 'tE'), { ...treq('tE'), school: 123 }));
});
await t('管理者でも approved → rejected に変更できない', async () => {
  await assertFails(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherA'), { status: 'rejected', reviewedAt: new Date().toISOString() }));
});
await t('pending → pending や不明な状態には変更できない', async () => {
  await assertFails(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'pending', reviewedAt: new Date().toISOString() }));
  await assertFails(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'suspended', reviewedAt: new Date().toISOString() }));
});
await t('reviewedAt の型違い（数値・Timestamp）は拒否', async () => {
  await assertFails(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'approved', reviewedAt: Date.now() }));
  await assertFails(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'approved', reviewedAt: serverTimestamp() }));
});
await t('承認時に氏名・メールなど他の項目は変えられない', () => assertFails(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'approved', reviewedAt: new Date().toISOString(), name: '別人' })));
await t('教員申請は誰も削除できない（管理者・本人とも）', async () => {
  await assertFails(deleteDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP')));
  await assertFails(deleteDoc(doc(tp, 'bbEducationTeacherRequests', 'teacherP')));
});

console.log('追加：生徒申請の制約');
await t('管理者：pending → approved（classId 付与）', () => assertSucceeds(updateDoc(doc(admin, 'bbEducationStudentRequests', 'studentA_123456'), { status: 'approved', classId: CLASS_A })));
await seed();
await t('管理者：pending → rejected（classId は付けない）', async () => {
  await assertFails(updateDoc(doc(admin, 'bbEducationStudentRequests', 'studentA_123456'), { status: 'rejected', classId: CLASS_A }));
  await assertSucceeds(updateDoc(doc(admin, 'bbEducationStudentRequests', 'studentA_123456'), { status: 'rejected' }));
});
await seed();
await t('管理者：申請の氏名・番号は書き換えられない', () => assertFails(updateDoc(doc(admin, 'bbEducationStudentRequests', 'studentA_123456'), { status: 'approved', classId: CLASS_A, number: 9 })));
await t('管理者：処理済み申請は再変更できない', () => assertFails(updateDoc(doc(admin, 'bbEducationStudentRequests', 'studentA_654321'), { status: 'rejected' })));
await t('生徒申請は誰も削除できない', async () => {
  await assertFails(deleteDoc(doc(admin, 'bbEducationStudentRequests', 'studentA_123456')));
  await assertFails(deleteDoc(doc(s, 'bbEducationStudentRequests', 'studentA_123456')));
});
await t('本人：自分の申請は get できるが一覧（list）はできない', async () => {
  await assertSucceeds(getDoc(doc(s, 'bbEducationStudentRequests', 'studentA_123456')));
  await assertFails(getDocs(query(collection(s, 'bbEducationStudentRequests'), where('uid', '==', 'studentA'))));
});

console.log('追加：所属・担当のフィールド検証');
await t('生徒所属：正しい形式は保存できる', () => assertSucceeds(setDoc(doc(admin, 'bbEducationStudentAccess', 'studentA'), { approved: true, classes: { [CLASS_A]: { name: '1組' } } })));
await t('生徒所属：approved の型違い・余分な項目・classes 欠落は拒否', async () => {
  await assertFails(setDoc(doc(admin, 'bbEducationStudentAccess', 'studentA'), { approved: 'yes', classes: {} }));
  await assertFails(setDoc(doc(admin, 'bbEducationStudentAccess', 'studentA'), { approved: true, classes: {}, role: 'teacher' }));
  await assertFails(setDoc(doc(admin, 'bbEducationStudentAccess', 'studentA'), { approved: true }));
  await assertFails(setDoc(doc(admin, 'bbEducationStudentAccess', 'studentA'), { approved: true, classes: [CLASS_A] }));
});
await t('教員担当：正しい形式は保存、型違い・余分な項目は拒否', async () => {
  await assertSucceeds(setDoc(doc(admin, 'bbEducationTeacherAccess', 'teacherA'), { classes: { [CLASS_A]: { name: '1組' } } }));
  await assertFails(setDoc(doc(admin, 'bbEducationTeacherAccess', 'teacherA'), { classes: [CLASS_A] }));
  await assertFails(setDoc(doc(admin, 'bbEducationTeacherAccess', 'teacherA'), { classes: {}, approved: true }));
});

console.log('追加：未承認教員のアクセス拒否');
await t('未承認教員：自分の担当設定を読めない（承認済みのみ）', () => assertFails(getDoc(doc(tp, 'bbEducationTeacherAccess', 'teacherP'))));
await t('承認済み教員：自分の担当設定を読める', () => assertSucceeds(getDoc(doc(ta, 'bbEducationTeacherAccess', 'teacherA'))));
await t('未承認教員：担当クラスの機能設定を読めない', () => assertFails(getDoc(doc(tp, 'bbEducationClassSettings', CLASS_A))));
await t('未承認教員：自分の申請状況は読める', () => assertSucceeds(getDoc(doc(tp, 'bbEducationTeacherRequests', 'teacherP'))));
await t('却下済み教員：担当設定・名簿を読めない', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'bbEducationTeacherRequests', 'teacherR'), { name: 'R', school: 'S', email: 'teacherR@example.jp', status: 'rejected' }));
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'bbEducationTeacherAccess', 'teacherR'), { classes: { [CLASS_A]: {} } }));
  const tr = google('teacherR');
  await assertFails(getDoc(doc(tr, 'bbEducationTeacherAccess', 'teacherR')));
  await assertFails(getDoc(doc(tr, 'bbEducationAdmin', 'roster_' + CLASS_A)));
});
await t('承認済み教員：担当名簿も一覧（list）はできない', () => assertFails(getDocs(query(collection(ta, 'bbEducationAdmin'), where('rows', '!=', null)))));

console.log('追加：管理者専用領域（再帰マッチ）');
await t('管理者：bbEducationAdmin 配下のサブコレクションも読み書き', async () => {
  await assertSucceeds(setDoc(doc(admin, 'bbEducationAdmin', 'archive', 'items', 'x1'), { v: 1 }));
  await assertSucceeds(getDoc(doc(admin, 'bbEducationAdmin', 'archive', 'items', 'x1')));
});
await t('管理者：bbEducationAdmin の一覧取得（所属管理画面）', () => assertSucceeds(getDocs(collection(admin, 'bbEducationAdmin'))));
await t('承認済み教員：roster 配下のサブコレクションは読めない', () => assertFails(getDoc(doc(ta, 'bbEducationAdmin', 'roster_' + CLASS_A, 'items', 'x1'))));

console.log('追加：匿名利用者のアクセス範囲');
const an = anon('anonX');
await t('匿名：公開記事は読める', () => assertSucceeds(getDoc(doc(an, 'bbEducationPublic', 'columns'))));
await t('匿名：教員申請・担当・名簿・所属・機能設定・スタンプはすべて不可', async () => {
  await assertFails(getDoc(doc(an, 'bbEducationTeacherAccess', 'anonX')));
  await assertFails(getDoc(doc(an, 'bbEducationAdmin', 'roster_' + CLASS_A)));
  await assertFails(getDoc(doc(an, 'bbEducationStudentRequests', 'anonX_123456')));
  await assertFails(getDoc(doc(an, 'bbEducationClassSettings', CLASS_A)));
  await assertFails(getDoc(doc(an, 'bbEducationShinkou', ART, 'votes', 'anonX')));
});
await t('匿名：Math Practice の非公開教材は読めない', () => assertFails(getDoc(doc(an, 'mathPracticeMaterials', 'm1'))));
await t('匿名：体験版の問題報告は作成できる', () => assertSucceeds(setDoc(doc(an, 'mathPracticeReports', 'anonX_qs035-1(1)-01'), report('qs035-1(1)-01', { subject: '数学Ⅱ' }))));
await t('匿名：自分の報告も含め報告は読めない', () => assertFails(getDoc(doc(an, 'mathPracticeReports', 'anonX_qs035-1(1)-01'))));

console.log('追加：心耕スタンプの記事ID');
await t('64桁ハッシュ以外の記事IDは読み書き不可', async () => {
  await assertFails(setDoc(doc(s, 'bbEducationShinkou', 'art1', 'votes', 'studentA'), { stamp: 'read' }));
  await assertFails(setDoc(doc(s, 'bbEducationShinkou', ART.toUpperCase(), 'votes', 'studentA'), { stamp: 'read' }));
  await assertFails(getDoc(doc(admin, 'bbEducationShinkou', 'art1', 'votes', 'studentA')));
});

console.log('追加：クラス別機能設定');
const fs = f => ({ features: f, updatedAt: serverTimestamp() });
await t('許可キー・bool のみ保存できる', () => assertSucceeds(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), fs({ classReaction: true, classSubmit: false, mathPractice: true, classDiscussion: false, testCraft: true, schoolNexus: false, indianPoker: true }))));
await t('未知のキー・bool 以外の値は拒否', async () => {
  await assertFails(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), fs({ unknownApp: true })));
  await assertFails(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), fs({ classReaction: 'on' })));
  await assertFails(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), fs({ mathPractice: 1 })));
});
await t('updatedAt の型違い・欠落・余分な項目は拒否', async () => {
  await assertFails(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), { features: {}, updatedAt: '2026-12-09' }));
  await assertFails(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), { features: {} }));
  await assertFails(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), { features: {}, updatedAt: serverTimestamp(), note: 'x' }));
});
await t('管理者・担当教員・所属生徒以外は読めない（一般・他クラス生徒・Math Practice 教員）', async () => {
  await assertFails(getDoc(doc(guest(), 'bbEducationClassSettings', CLASS_A)));
  await assertFails(getDoc(doc(google('studentB'), 'bbEducationClassSettings', CLASS_A)));
  await assertFails(getDoc(doc(mpT, 'bbEducationClassSettings', CLASS_A)));
  await assertFails(getDocs(collection(ta, 'bbEducationClassSettings')));
});
await t('担当教員も設定を書けない', () => assertFails(setDoc(doc(ta, 'bbEducationClassSettings', CLASS_A), fs({ classReaction: false }))));

console.log('追加：Math Practice 問題報告');
await seed();
const r1 = password('mp1');
await t('ログイン生徒が報告を作成（app.js と同じ形式）', () => assertSucceeds(setDoc(doc(r1, 'mathPracticeReports', 'mp1_q5'), report('q5', { comment: '補足' }))));
await t('同じ問題の再送信（上書き）は不可', () => assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_q5'), report('q5', { reasons: [1] }))));
await t('他人のUIDの文書IDで作成できない', () => assertFails(setDoc(doc(r1, 'mathPracticeReports', 'other_q6'), report('q6'))));
await t('文書IDと questionId の不一致は拒否', () => assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_q7'), report('q8'))));
await t('他人の報告を改変・削除できない', async () => {
  await assertFails(updateDoc(doc(r1, 'mathPracticeReports', 'other_q9'), { status: '対応済み' }));
  await assertFails(updateDoc(doc(r1, 'mathPracticeReports', 'other_q9'), { comment: '改変' }));
  await assertFails(deleteDoc(doc(r1, 'mathPracticeReports', 'other_q9')));
});
await t('自分の報告も改変できない', () => assertFails(updateDoc(doc(r1, 'mathPracticeReports', 'mp1_q5'), { comment: '変更' })));
await t('理由：空・範囲外・重複・数値以外は拒否', async () => {
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_r1'), report('r1', { reasons: [] })));
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_r2'), report('r2', { reasons: [4] })));
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_r3'), report('r3', { reasons: [0, 0] })));
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_r4'), report('r4', { reasons: ['0'] })));
});
await t('理由：4項目すべては可', () => assertSucceeds(setDoc(doc(r1, 'mathPracticeReports', 'mp1_r5'), report('r5', { reasons: [0, 1, 2, 3] }))));
await t('コメント501文字・余分な項目・status 指定・createdAt 偽装は拒否', async () => {
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_c1'), report('c1', { comment: 'あ'.repeat(501) })));
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_c2'), report('c2', { uid: 'mp1' })));
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_c3'), report('c3', { status: '対応済み' })));
  await assertFails(setDoc(doc(r1, 'mathPracticeReports', 'mp1_c4'), report('c4', { createdAt: Timestamp.fromDate(new Date('2020-01-01')) })));
});
await t('コメント500文字は可', () => assertSucceeds(setDoc(doc(r1, 'mathPracticeReports', 'mp1_c5'), report('c5', { comment: 'あ'.repeat(500) }))));
await t('未ログインは報告できない', () => assertFails(setDoc(doc(guest(), 'mathPracticeReports', 'x_q1'), report('q1'))));
await t('管理者：一覧（createdAt 降順200件）を閲覧', () => assertSucceeds(getDocs(query(collection(admin, 'mathPracticeReports'), orderBy('createdAt', 'desc'), limit(200)))));
await t('管理者：対応状況を変更（未対応→確認中→対応済み）', async () => {
  await assertSucceeds(updateDoc(doc(admin, 'mathPracticeReports', 'other_q9'), { status: '確認中' }));
  await assertSucceeds(updateDoc(doc(admin, 'mathPracticeReports', 'other_q9'), { status: '対応済み' }));
});
await t('管理者：status 以外の改変・不明な状態は拒否', async () => {
  await assertFails(updateDoc(doc(admin, 'mathPracticeReports', 'other_q9'), { comment: '改変' }));
  await assertFails(updateDoc(doc(admin, 'mathPracticeReports', 'other_q9'), { status: '削除' }));
});
await t('Math Practice 教員・報告者・BB 教員は一覧を読めない', async () => {
  await assertFails(getDocs(collection(mpT, 'mathPracticeReports')));
  await assertFails(getDocs(collection(r1, 'mathPracticeReports')));
  await assertFails(getDoc(doc(r1, 'mathPracticeReports', 'mp1_q5')));
  await assertFails(getDocs(collection(ta, 'mathPracticeReports')));
});

console.log('追加：匿名ユーザーの許可範囲（Rules 冒頭コメントと一致）');
await seed();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'mathPracticeMaterials', 'pub1'), { published: true }));
const ax = anon('anonScope');
await t('匿名：自分の users を student で作成・読み取り（teacher は不可）', async () => {
  await assertFails(setDoc(doc(ax, 'users', 'anonScope'), { role: 'teacher' }));
  await assertSucceeds(setDoc(doc(ax, 'users', 'anonScope'), { role: 'student' }));
  await assertSucceeds(getDoc(doc(ax, 'users', 'anonScope')));
  await assertFails(getDoc(doc(ax, 'users', 'mathTeacher')));
});
await t('匿名：公開教材のみ読める', async () => {
  await assertSucceeds(getDoc(doc(ax, 'mathPracticeMaterials', 'pub1')));
  await assertFails(getDoc(doc(ax, 'mathPracticeMaterials', 'm1')));
});
await t('匿名：自分の演習履歴の作成・読み取り（他人は不可）', async () => {
  await assertSucceeds(setDoc(doc(ax, 'mathPracticeAttempts', 'ax1'), { uid: 'anonScope' }));
  await assertSucceeds(getDoc(doc(ax, 'mathPracticeAttempts', 'ax1')));
  await assertFails(setDoc(doc(ax, 'mathPracticeAttempts', 'ax2'), { uid: 'mpStudent' }));
  await assertFails(getDoc(doc(ax, 'mathPracticeAttempts', 'att1')));
});
await t('匿名：自分の教員申請文書の get は可・作成は不可', async () => {
  await assertSucceeds(getDoc(doc(ax, 'bbEducationTeacherRequests', 'anonScope')));
  await assertFails(setDoc(doc(ax, 'bbEducationTeacherRequests', 'anonScope'), { name: 'x', school: 'y', email: '', status: 'pending' }));
  await assertFails(getDoc(doc(ax, 'bbEducationTeacherRequests', 'teacherA')));
});
await t('匿名：生徒所属・生徒申請・担当・名簿・指導記録・一覧はすべて不可', async () => {
  await assertFails(getDoc(doc(ax, 'bbEducationStudentAccess', 'anonScope')));
  await assertFails(getDoc(doc(ax, 'bbEducationStudentRequests', 'anonScope_123456')));
  await assertFails(getDoc(doc(ax, 'bbEducationTeacherAccess', 'anonScope')));
  await assertFails(getDoc(doc(ax, 'bbEducationAdmin', 'notes_sid-a')));
  await assertFails(getDocs(collection(ax, 'bbEducationPublic')).then(() => getDocs(collection(ax, 'bbEducationAdmin'))));
  await assertFails(getDocs(collection(ax, 'mathPracticeReports')));
});

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
