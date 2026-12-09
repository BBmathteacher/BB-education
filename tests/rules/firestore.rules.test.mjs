// Firestore Rules テスト（BB Education 1.9D）
// 実行：cd tests/rules && npm install && npx firebase emulators:exec --only firestore --project demo-bb-education "node firestore.rules.test.mjs"
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, runTransaction } from 'firebase/firestore';

const ADMIN = 'qx4YDp06BTN2Cq4jcMkvBMOfDw83';
const CLASS_A = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLASS_B = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const rules = readFileSync(fileURLToPath(new URL('../../firebase/firestore.rules', import.meta.url)), 'utf8');

const env = await initializeTestEnvironment({ projectId: 'demo-bb-education', firestore: { rules } });
const google = (uid, email = uid + '@example.jp') => env.authenticatedContext(uid, { email, firebase: { sign_in_provider: 'google.com' } }).firestore();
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
    await put(['bbEducationClassSettings', CLASS_A], { features: { classReaction: true } });
    await put(['bbEducationClassSettings', CLASS_B], { features: { classReaction: false } });
    await put(['bbEducationShinkou', 'art1', 'votes', 'studentA'], { stamp: 'read' });
    await put(['users', 'mathTeacher'], { role: 'teacher' });
  });
}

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
await t('教員を承認', () => assertSucceeds(updateDoc(doc(admin, 'bbEducationTeacherRequests', 'teacherP'), { status: 'approved' })));
await seed();
await t('公開記事を更新', () => assertSucceeds(setDoc(doc(admin, 'bbEducationPublic', 'columns'), { columns: [] })));
await t('クラス別機能設定を保存', () => assertSucceeds(setDoc(doc(admin, 'bbEducationClassSettings', CLASS_A), { features: { testCraft: true } })));
await t('スタンプ件数集計のため一覧取得', () => assertSucceeds(getDocs(collection(admin, 'bbEducationShinkou', 'art1', 'votes'))));

console.log('匿名認証（廃止）');
const a = anon('anonOld');
await t('自分の所属文書も読めない', () => assertFails(getDoc(doc(a, 'bbEducationStudentAccess', 'anonOld'))));
await t('参加申請できない', () => assertFails(setDoc(doc(a, 'bbEducationStudentRequests', 'anonOld_123456'), req('anonOld'))));
await t('教員申請できない', () => assertFails(setDoc(doc(a, 'bbEducationTeacherRequests', 'anonOld'), { name: 'x', school: 'y', email: '', status: 'pending' })));
await t('スタンプできない', () => assertFails(setDoc(doc(a, 'bbEducationShinkou', 'art1', 'votes', 'anonOld'), { stamp: 'read' })));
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
await t('機能設定を書けない', () => assertFails(setDoc(doc(s, 'bbEducationClassSettings', CLASS_A), { features: {} })));
await t('自分のスタンプを読み書き・取消', async () => {
  await assertSucceeds(getDoc(doc(s, 'bbEducationShinkou', 'art1', 'votes', 'studentA')));
  await assertSucceeds(setDoc(doc(s, 'bbEducationShinkou', 'art1', 'votes', 'studentA'), { stamp: 'agree' }));
  await assertSucceeds(deleteDoc(doc(s, 'bbEducationShinkou', 'art1', 'votes', 'studentA')));
});
await t('不正なスタンプ値は拒否', () => assertFails(setDoc(doc(s, 'bbEducationShinkou', 'art1', 'votes', 'studentA'), { stamp: 'x' })));
await t('他人のスタンプを読めない・一覧できない', async () => {
  await assertFails(getDoc(doc(n, 'bbEducationShinkou', 'art1', 'votes', 'studentA')));
  await assertFails(getDocs(collection(n, 'bbEducationShinkou', 'art1', 'votes')));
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
await t('問題報告（試用版の匿名ユーザー）', () => assertSucceeds(setDoc(doc(anon('trial1'), 'mathPracticeReports', 'trial1_q1'), { questionId: 'q1' })));
await t('問題報告を教員が読める', () => assertSucceeds(getDoc(doc(password('mathTeacher'), 'mathPracticeReports', 'trial1_q1'))));
await t('BB Education の生徒は Math Practice の教員扱いにならない', () => assertFails(getDoc(doc(s, 'mathPracticeReports', 'trial1_q1'))));
await t('Math Practice 教員は BB Education 名簿を読めない', () => assertFails(getDoc(doc(password('mathTeacher'), 'bbEducationAdmin', 'roster_' + CLASS_A))));

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
