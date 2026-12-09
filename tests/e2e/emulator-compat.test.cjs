// 互換性テスト：実際のアプリのコードを、統合版 Rules を読み込んだ Firebase エミュレータで動かす。
// 本番（bb-education-cf310）には接続しない：projectId を demo-bb-education に差し替え、外部通信は遮断する。
//
//   cd tests/e2e && npm install
//   npx firebase emulators:exec --only auth,firestore --project demo-bb-education \
//     "node emulator-compat.test.cjs"
//
// 環境変数
//   BB_INDEX  : 試験する BB Education の HTML（既定：リポジトリの index.html）。main の旧版を試すときに指定
//   BB_LABEL  : 結果表示用の名前（既定 "branch"）
//   MP_DIR    : Math Practice のチェックアウト（指定時のみ問題報告のテストを実行）
//   SDK_DIR   : firebase npm パッケージ（既定 node_modules/firebase）
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const PROJECT = 'demo-bb-education';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
const ROOT = path.resolve(__dirname, '../..');
const BB_INDEX = path.resolve(process.env.BB_INDEX || path.join(ROOT, 'index.html'));
const LABEL = process.env.BB_LABEL || 'branch';
const MP_DIR = process.env.MP_DIR ? path.resolve(process.env.MP_DIR) : null;
const SDK = path.resolve(process.env.SDK_DIR || path.join(__dirname, 'node_modules/firebase'));
const SDKV = JSON.parse(fs.readFileSync(path.join(SDK, 'package.json'), 'utf8')).version;
const ADMIN_UID = 'qx4YDp06BTN2Cq4jcMkvBMOfDw83';
const ADMIN = { email: 'admin@example.test', password: 'admin-pass-123' };
const CLASS_ID = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

initializeApp({ projectId: PROJECT });
const adb = getFirestore(), aauth = getAuth();

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || !detail ? '' : '\n       ' + detail)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 8000) { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch {} await sleep(150); } return v; }
const getDoc = async p => { const s = await adb.doc(p).get(); return s.exists ? s.data() : null; };

// ---------- static servers ----------
function serve(root, overrides = {}) {
  const types = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = overrides[rel] || path.join(root, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith('/') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

// ---------- Firebase SDK の差し替え（エミュレータ接続・Google ログインの模擬） ----------
const G = `https://www.gstatic.com/firebasejs/${SDKV}`;
const wrappers = {
  'firebase-app.js': `import * as A from '${G}/firebase-app.js'; export * from '${G}/firebase-app.js';
export function initializeApp(o, n) { return A.initializeApp({ ...o, projectId: '${PROJECT}', authDomain: '${PROJECT}.firebaseapp.com' }, n); }`,
  'firebase-auth.js': `import * as A from '${G}/firebase-auth.js'; export * from '${G}/firebase-auth.js';
export function getAuth(app) { const a = A.getAuth(app); if (!a.__emu) { A.connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true }); a.__emu = 1; } window.__auth = a; window.__authMod = A; return a; }
export async function signInWithPopup(auth) { const p = window.__nextGoogle; if (!p) throw Object.assign(Error('popup closed'), { code: 'auth/popup-closed-by-user' });
  return A.signInWithCredential(auth, A.GoogleAuthProvider.credential(JSON.stringify({ sub: p.sub, email: p.email, email_verified: true, name: p.name }))); }`,
  'firebase-firestore.js': `import * as F from '${G}/firebase-firestore.js'; export * from '${G}/firebase-firestore.js';
export function getFirestore(app) { const d = F.getFirestore(app); if (!d.__emu) { F.connectFirestoreEmulator(d, '127.0.0.1', 8080); d.__emu = 1; } return d; }`,
};

async function newPage(browser, origin, { mp = false, viewport = { width: 1280, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1' && u.port !== '9099' && u.port !== '8080' && !u.href.startsWith(origin)) return route.abort();
    if (u.hostname === '127.0.0.1') {
      if (mp && u.pathname === '/firebase-config.js') return route.fulfill({ contentType: 'text/javascript', body:
        `window.MATH_PRACTICE_FIREBASE_CONFIG={apiKey:"fake-api-key",authDomain:"${PROJECT}.firebaseapp.com",projectId:"${PROJECT}",appId:"demo"};
(function(){const o=firebase.initializeApp.bind(firebase);firebase.initializeApp=function(c,n){const a=o(c,n);if(n==='trial-reports'){a.auth().useEmulator('http://127.0.0.1:9099');a.firestore().useEmulator('127.0.0.1',8080);}return a;};})();` });
      return route.continue();
    }
    if (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) {
      const [, , ver, file] = u.pathname.split('/');
      if (ver === SDKV || /-compat\.js$/.test(file)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, file)) });
      if (wrappers[file]) return route.fulfill({ contentType: 'text/javascript', body: wrappers[file] });
    }
    return route.abort(); // 外部通信（本番 Firebase・フォント等）はすべて遮断
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.answers = []; page.dialogs = []; page.errors = [];
  page.on('dialog', d => { page.dialogs.push(d.message()); d.accept(d.type() === 'prompt' ? page.answers.shift() : undefined).catch(() => {}); });
  page.on('pageerror', e => page.errors.push(e.message));
  return { ctx, page };
}

// ---------- BB Education ----------
async function bbGoogle(page, base, who) {
  await page.goto(base); await page.waitForTimeout(500);
  await page.evaluate(w => { window.__nextGoogle = w; }, who);
}
async function bbAdmin(browser, base) {
  const { ctx, page } = await newPage(browser, base);
  await page.goto(base); await page.waitForTimeout(500);
  await page.click('#adminLogin');
  await page.fill('#bbAuthForm [name=email]', ADMIN.email);
  await page.fill('#bbAuthForm [name=password]', ADMIN.password);
  await page.click('#bbAuthForm button:has-text("メールでログイン")');
  await page.waitForFunction(() => window.bbAdminActive === true);
  return { ctx, page };
}
const lastDialog = page => page.dialogs[page.dialogs.length - 1] || '';

async function runBB(browser) {
  const server = await serve(ROOT, { '/index.html': BB_INDEX });
  const base = `http://127.0.0.1:${server.address().port}/index.html`;
  console.log(`BB Education（${LABEL}：${path.relative(ROOT, BB_INDEX) || BB_INDEX}）× 統合版 Rules`);
  await adb.doc('bbEducationAdmin/classes').set({ rows: [{ id: CLASS_ID, name: '1年1組', year: 2026, subject: '数学', code: '123456', active: true, archived: false }] });
  await adb.doc('bbEducationAdmin/roster_' + CLASS_ID).set({ rows: [{ number: 1, name: '試験 一郎' }] });
  const T = { sub: 'g-teacher-' + LABEL, email: `teacher-${LABEL}@example.test`, name: '教員' };
  const S = { sub: 'g-student-' + LABEL, email: `student-${LABEL}@example.test`, name: '生徒' };

  // 教員申請
  let { ctx, page } = await newPage(browser, base);
  await bbGoogle(page, base, T);
  page.answers.push('試験 教員', '試験高校');
  await page.click('#login'); await page.click('#mc button:has-text("教員用")'); await page.click('#mc button:has-text("Googleでログイン")');
  await until(() => /申請を受け付けました/.test(lastDialog(page)));
  const tUid = await page.evaluate(() => window.__auth.currentUser.uid);
  const treq = await getDoc('bbEducationTeacherRequests/' + tUid);
  check('教員：Google で申請（pending・email 一致）', treq && treq.status === 'pending' && treq.email === T.email, JSON.stringify(treq) + ' / ' + lastDialog(page));
  await ctx.close();

  // 管理者：教員承認・担当設定
  ({ ctx, page } = await bbAdmin(browser, base));
  check('管理者：メール/パスワードでログイン', true);
  await page.evaluate(() => window.bbTeacherApprovals());
  await page.click('#editor .record:has-text("試験 教員") button:has-text("承認")');
  const tok = await until(async () => (await getDoc('bbEducationTeacherRequests/' + tUid))?.status === 'approved' ? getDoc('bbEducationTeacherRequests/' + tUid) : null);
  check('管理者：教員を承認（reviewedAt 文字列）', tok && typeof tok.reviewedAt === 'string', JSON.stringify(tok) + ' / ' + lastDialog(page));
  await page.evaluate(u => window.bbTeacherClasses(u), tUid);
  await page.check('#editor input[type=checkbox]');
  await page.click('#editor button:has-text("担当クラスを保存")');
  await until(() => /担当クラスを保存しました|保存失敗/.test(lastDialog(page)));
  const tacc = await getDoc('bbEducationTeacherAccess/' + tUid);
  check('管理者：担当クラスを保存', tacc && tacc.classes && tacc.classes[CLASS_ID], lastDialog(page));
  await ctx.close();

  // 生徒：参加申請
  ({ ctx, page } = await newPage(browser, base));
  await bbGoogle(page, base, S);
  page.answers.push('123456', '1', '試験 一郎');
  await page.click('#login'); await page.click('#mc button:has-text("生徒用")'); await page.click('#mc button:has-text("新規登録")'); await page.click('#mc button:has-text("Googleで登録")');
  await until(() => /参加申請を送信しました|登録できません/.test(lastDialog(page)));
  const sUid = await page.evaluate(() => window.__auth.currentUser.uid);
  check('生徒：Google で参加申請', (await getDoc(`bbEducationStudentRequests/${sUid}_123456`))?.status === 'pending', lastDialog(page));
  await ctx.close();

  // 管理者：名簿照合・承認
  ({ ctx, page } = await bbAdmin(browser, base));
  await page.evaluate(() => window.bbStudentApprovals());
  await page.click('#editor .record:has-text("試験 一郎") button:has-text("名簿照合・承認")');
  const acc = await until(() => getDoc('bbEducationStudentAccess/' + sUid));
  const req = await getDoc(`bbEducationStudentRequests/${sUid}_123456`);
  const ident = await getDoc('bbEducationAdmin/identity_' + sUid);
  check('管理者：生徒を承認（所属・共通ID・席・所属記録・申請更新）',
    acc?.approved === true && acc.classes?.[CLASS_ID] && ident?.studentId && req?.status === 'approved' && req.classId === CLASS_ID
    && await getDoc(`bbEducationAdmin/member_${CLASS_ID}_1`) && await getDoc(`bbEducationAdmin/membership_${sUid}_${CLASS_ID}`),
    JSON.stringify({ acc, req, ident }) + ' / ' + lastDialog(page));
  // 心耕・アプリ情報の保存（管理者の既存機能）
  await until(() => page.evaluate(() => window.columnsReadyForEditor?.()));
  const col = await page.evaluate(() => window.bbSaveColumns());
  check('管理者：心耕をクラウド保存（管理者用・公開用）', col === true && await getDoc('bbEducationAdmin/columns') && await getDoc('bbEducationPublic/columns'), String(col) + ' / ' + lastDialog(page));
  page.dialogs.length = 0;
  const cat = await page.evaluate(() => window.bbSaveCatalog());
  if (cat === true) check('管理者：アプリ情報（カタログ）をクラウド保存', true);
  else {
    // 既存の不具合（Rules とは無関係）：info が配列の配列で、Firestore が保存できない（invalid-argument）
    check('管理者：カタログ保存が Rules で拒否されない', !/permission-denied/.test(lastDialog(page)), lastDialog(page));
    console.log('  KNOWN 既存の不具合（Rules と無関係・本テストの合否に含めない）：カタログ保存 ' + lastDialog(page));
  }
  await ctx.close();

  // 生徒：ログイン・所属表示・スタンプ
  ({ ctx, page } = await newPage(browser, base));
  await bbGoogle(page, base, S);
  await page.click('#login'); await page.click('#mc button:has-text("生徒用")'); await page.click('#mc button:has-text("Googleでログイン")');
  const own = await until(() => page.locator('#bbOwnClasses').innerText().catch(() => ''));
  check('生徒：所属クラスを表示', /1年1組/.test(own || ''), lastDialog(page));
  const article = { date: '2026-12-01', title: '試験記事' };
  const stampErr = await page.evaluate(c => window.bbStampSave(c, 'agree').then(() => '', e => e.message), article);
  const hash = require('crypto').createHash('sha256').update(JSON.stringify([article.date, article.title])).digest('hex');
  check('生徒：心耕スタンプを保存（記事ID=64桁ハッシュ）', !stampErr && (await getDoc(`bbEducationShinkou/${hash}/votes/${sUid}`))?.stamp === 'agree', stampErr);
  const loaded = await page.evaluate(c => window.bbStampLoad(c), article);
  check('生徒：自分のスタンプを読み込み', loaded === 'agree', loaded);
  check('生徒：JS エラーなし', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();

  // 教員：担当クラスの名簿
  ({ ctx, page } = await newPage(browser, base));
  await bbGoogle(page, base, T);
  await page.click('#login'); await page.click('#mc button:has-text("教員用")'); await page.click('#mc button:has-text("Googleでログイン")');
  await page.waitForSelector('#teacher button:has-text("名簿を見る")');
  await page.click('#teacher button:has-text("名簿を見る")');
  const roster = await until(async () => { const t = await page.locator('#teacher').innerText(); return /試験 一郎/.test(t) ? t : ''; });
  check('教員：担当クラスの名簿を取得', !!roster);
  check('教員：JS エラーなし', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();

  // 管理者：所属解除
  ({ ctx, page } = await bbAdmin(browser, base));
  await page.evaluate(() => window.bbMemberships());
  await page.click('#editor button:has-text("所属解除")');
  const after = await until(async () => { const a = await getDoc('bbEducationStudentAccess/' + sUid); return a && !a.classes[CLASS_ID] ? a : null; });
  check('管理者：所属解除（席・所属記録を削除）', after && after.approved === false && !(await getDoc(`bbEducationAdmin/member_${CLASS_ID}_1`)), lastDialog(page));
  check('管理者：JS エラーなし', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();

  // 既存の匿名セッション
  ({ ctx, page } = await newPage(browser, base));
  await page.goto(base); await page.waitForTimeout(500);
  const anonUid = await page.evaluate(() => window.__authMod.signInAnonymously(window.__auth).then(c => c.user.uid));
  await adb.doc('bbEducationStudentAccess/' + anonUid).set({ approved: true, classes: { [CLASS_ID]: { name: '1年1組', year: 2026, subject: '数学', number: 2 } } });
  await page.waitForTimeout(500);
  const stillSigned = await page.evaluate(() => !!window.__auth.currentUser);
  if (stillSigned) {
    // 旧版：匿名のまま残る → 生徒画面を開こうとすると Rules で拒否される
    page.dialogs.length = 0;
    await page.evaluate(() => window.bbStudentHome());
    await until(() => page.dialogs.length);
    check('匿名（旧版の挙動）：所属の取得は Rules で拒否', /permission-denied|承認済みクラスがありません/.test(lastDialog(page)), lastDialog(page));
  } else {
    check('匿名（1.9D）：自動でログアウトし案内を表示', /匿名ログイン/.test(await page.locator('#mc').innerText()));
  }
  await ctx.close();
  server.close();
}

// ---------- Math Practice：問題報告 ----------
async function runMP(browser) {
  const server = await serve(MP_DIR);
  const origin = `http://127.0.0.1:${server.address().port}`;
  console.log(`Math Practice（${MP_DIR}）問題報告 × 統合版 Rules`);
  await adb.doc('users/' + ADMIN_UID).set({ uid: ADMIN_UID, email: ADMIN.email, role: 'admin', app: 'math-practice' });
  await adb.doc('mathPracticeMaterials/qs035-probability').set({ title: '場合の数と確率（QS）', unit: '数学A', published: true });
  for (const q of [
    { id: 'qs035-130-1', text: '5人を1列に並べる方法は何通りか。', choices: ['24通り', '60通り', '120通り', '720通り'], answer: 2, subunit: '順列' },
    { id: 'qs035-131-1', text: '5人から3人を選ぶ組合せは何通りか。', choices: ['10通り', '20通り', '60通り', '15通り'], answer: 0, subunit: '組合せ' },
  ]) await adb.doc('mathPracticeQuestions/' + q.id).set({ ...q, materialId: 'qs035-probability', subject: '数学A', chapter: '場合の数と確率', section: '場合の数', problemNumber: q.id.slice(6), kind: '原題', explanation: 'seed', published: true });

  async function login(page, role, email, password, signup = false) {
    await page.goto(origin + '/?emulator=1');
    await page.waitForFunction(() => /準備完了|未ログイン|ログインしていません/.test(document.getElementById('save-status').textContent), null, { timeout: 20000 });
    await page.click(`[data-role="${role}"]`);
    await page.waitForSelector('#auth-dialog[open]');
    if (signup) await page.click('#auth-signup');
    await page.fill('#auth-form [name="email"]', email);
    await page.fill('#auth-form [name="password"]', password);
    await page.click('#auth-submit');
  }
  async function report(page, dialogTitle, reasons, comment) {
    await page.click('button:has-text("問題を報告")');
    const d = page.locator('dialog[open]').filter({ hasText: dialogTitle });
    for (const r of reasons) await d.locator(`input[value="${r}"]`).check();
    if (comment) await d.locator('textarea').fill(comment);
    await d.locator('[data-send]').click();
    const msg = await until(async () => { const t = await d.locator('[role=status], [data-status]').first().innerText(); return /報告しました|送信できませんでした/.test(t) ? t : ''; });
    await d.locator('[data-close]').click();
    return msg;
  }

  // 生徒（メール/パスワード）：正式版
  let { ctx, page } = await newPage(browser, origin, { mp: true });
  await login(page, 'student', 'mp-student@example.test', 'student-pass', true);
  await page.waitForSelector('#student-view:not(.hidden)', { timeout: 20000 });
  const free = page.locator('#student-view .panel').filter({ hasText: 'フリー演習の設定' });
  await free.locator('[data-f="subject"]').selectOption('数学A');
  await free.locator('[data-f="start"]').click();
  await page.waitForSelector('#practice-view:not(.hidden)');
  const uid = await page.evaluate(() => window.mathPracticeUser.uid);
  const qText = await page.locator('#question-text').innerText();
  const qid = /並べる/.test(qText) ? 'qs035-130-1' : 'qs035-131-1';
  const m1 = await report(page, '問題を報告する', [0, 2], '初回の補足');
  const r1 = await getDoc(`mathPracticeReports/${uid}_${qid}`);
  check('正式版：初回送信を保存（文書ID・7項目・理由・未対応・サーバー時刻）', /報告しました/.test(m1) && r1 && Object.keys(r1).sort().join() === 'comment,createdAt,questionId,reasons,status,subject,unit'
    && r1.questionId === qid && JSON.stringify(r1.reasons) === '[0,2]' && r1.status === '未対応' && r1.subject === '数学A' && r1.createdAt?.toDate, m1 + ' ' + JSON.stringify(r1));
  const m2 = await report(page, '問題を報告する', [1], '二回目');
  const r2 = await getDoc(`mathPracticeReports/${uid}_${qid}`);
  check('正式版：重複送信は拒否され、画面にエラーを表示', /送信できませんでした/.test(m2), m2);
  check('正式版：重複送信で既存の報告が変わらない', JSON.stringify(r2.reasons) === '[0,2]' && r2.comment === '初回の補足');
  check('正式版：生徒画面で JS エラーなし', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();

  // 体験版（匿名）
  ({ ctx, page } = await newPage(browser, origin, { mp: true }));
  await page.goto(origin + '/trial.html');
  await page.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 20000 });
  await page.click('#start');
  await page.waitForSelector('#quiz:not([hidden])');
  const t1 = await report(page, '問題を報告する', [3], '');
  const anon = await page.evaluate(() => firebase.app('trial-reports').auth().currentUser?.uid);
  const anonUser = anon ? await aauth.getUser(anon) : null;
  const trialDocs = (await adb.collection('mathPracticeReports').get()).docs.filter(d => d.id.startsWith(anon + '_'));
  check('体験版：匿名ユーザーで初回送信を保存', /報告しました/.test(t1) && anonUser && anonUser.providerData.length === 0 && trialDocs.length === 1
    && JSON.stringify(trialDocs[0].data().reasons) === '[3]', t1 + ' ' + trialDocs.length);
  const t2 = await report(page, '問題を報告する', [0], '');
  check('体験版：同じ問題の重複送信は拒否（既存は不変）', /送信できませんでした/.test(t2) && JSON.stringify((await trialDocs[0].ref.get()).data().reasons) === '[3]', t2);
  check('体験版：JS エラーなし', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();

  // 管理者：一覧・対応状況の変更
  ({ ctx, page } = await newPage(browser, origin, { mp: true }));
  await login(page, 'admin', ADMIN.email, ADMIN.password);
  await page.waitForSelector('#teacher-view:not(.hidden)', { timeout: 20000 });
  await page.click('#teacher-view [data-tab="insights"]'); // 管理者の報告パネルは「学習状況」タブ
  await page.waitForSelector('button:has-text("報告一覧を取得")', { timeout: 20000 });
  await page.click('button:has-text("報告一覧を取得")');
  const panel = page.locator('section.panel').filter({ hasText: '問題報告・品質管理' });
  await until(async () => (await panel.locator('.admin-row').count()) >= 2);
  check('管理者：報告一覧を取得（正式版・体験版の2件）', (await panel.locator('.admin-row').count()) === 2, await panel.innerText());
  await panel.locator('.admin-row').filter({ hasText: qid }).locator('select').selectOption('確認中');
  check('管理者：対応状況を変更', !!(await until(async () => (await getDoc(`mathPracticeReports/${uid}_${qid}`)).status === '確認中')), lastDialog(page));
  check('管理者：JS エラーなし', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();
  server.close();
}

(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await aauth.createUser({ uid: ADMIN_UID, email: ADMIN.email, password: ADMIN.password, emailVerified: true });
  const browser = await chromium.launch();
  try {
    await runBB(browser);
    if (MP_DIR) await runMP(browser);
  } catch (e) { fail++; console.log('  FAIL 例外：' + (e.stack || e).toString().split('\n').slice(0, 3).join(' | ')); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
