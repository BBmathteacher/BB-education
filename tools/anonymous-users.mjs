// 匿名認証ユーザーの確認・削除（管理者が自分の端末で実行する。リポジトリに鍵を置かない）
//
// 認証：Application Default Credentials（`gcloud auth application-default login`）。
//       サービスアカウント鍵ファイルは使わない／コミットしない。
//
// 1) 確認（既定。何も削除しない）
//    cd tools && npm install && node anonymous-users.mjs --project bb-education-cf310 --out ../reports/anon-YYYYMMDD.json
//    → 匿名ユーザーの件数・UID・作成日時・最終ログイン・Firestore 上の参照件数を出力
//
// 2) 削除（確認結果の件数と対象範囲を指定した場合のみ）
//    cd tools && npm install && node anonymous-users.mjs --project bb-education-cf310 --scope bb --delete --expect-count 12 --report ../reports/anon-YYYYMMDD.json
//      --scope bb  : BB Education の申請・所属に参照があり、Math Practice に参照がない匿名ユーザーだけ
//      --scope all : すべての匿名ユーザー（Math Practice 試用版の報告者も含む。要追加承認）
//    削除するのは Firebase Authentication のアカウントだけ。Firestore の学習履歴・提出物・申請・所属は削除しない。
//    管理者UID・Google/メール等のプロバイダを持つアカウントは条件にかかわらず対象外。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const ADMIN_UID = 'qx4YDp06BTN2Cq4jcMkvBMOfDw83';
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : undefined; };
const flag = n => args.includes('--' + n);
const project = opt('project');
if (project !== 'bb-education-cf310') { console.error('--project bb-education-cf310 を指定してください'); process.exit(2); }

initializeApp({ credential: applicationDefault(), projectId: project });
const auth = getAuth(), db = getFirestore();

const isAnonymous = u => u.providerData.length === 0 && !u.email && !u.phoneNumber && u.uid !== ADMIN_UID;

async function listAnonymous() {
  const out = []; let token;
  do {
    const page = await auth.listUsers(1000, token);
    for (const u of page.users) if (isAnonymous(u)) out.push(u);
    token = page.pageToken;
  } while (token);
  return out;
}

async function refs(uid) {
  const count = async q => (await q.count().get()).data().count;
  const exists = async p => (await db.doc(p).get()).exists ? 1 : 0;
  const bb = {
    studentRequests: await count(db.collection('bbEducationStudentRequests').where('uid', '==', uid)),
    studentAccess: await exists('bbEducationStudentAccess/' + uid),
    identity: await exists('bbEducationAdmin/identity_' + uid),
    teacherRequests: await exists('bbEducationTeacherRequests/' + uid),
  };
  const mp = {
    users: await exists('users/' + uid),
    attempts: await count(db.collection('mathPracticeAttempts').where('uid', '==', uid)),
    reports: await count(db.collection('mathPracticeReports').where('__name__', '>=', db.doc('mathPracticeReports/' + uid + '_')).where('__name__', '<', db.doc('mathPracticeReports/' + uid + '`'))),
  };
  return { bb, mp, bbTotal: Object.values(bb).reduce((a, b) => a + b, 0), mpTotal: Object.values(mp).reduce((a, b) => a + b, 0) };
}

const users = await listAnonymous();
console.log(`匿名ユーザー：${users.length} 件（管理者・Google・メール等は除外済み）`);
const rows = [];
for (const u of users) {
  const r = await refs(u.uid);
  rows.push({ uid: u.uid, created: u.metadata.creationTime, lastSignIn: u.metadata.lastSignInTime, ...r });
}
const bbOnly = rows.filter(r => r.bbTotal > 0 && r.mpTotal === 0);
const mpRef = rows.filter(r => r.mpTotal > 0);
const none = rows.filter(r => r.bbTotal === 0 && r.mpTotal === 0);
console.log(`  BB Education のみ参照あり：${bbOnly.length}`);
console.log(`  Math Practice に参照あり ：${mpRef.length}`);
console.log(`  参照なし                 ：${none.length}`);

if (!flag('delete')) {
  const out = opt('out');
  if (out) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify({ project, at: new Date().toISOString(), rows }, null, 2)); console.log('確認結果：' + out + '（UIDを含むためコミットしない）'); }
  console.log('確認のみ。削除は --delete --scope --expect-count --report を指定して実行してください。');
  process.exit(0);
}

const scope = opt('scope');
const expect = Number(opt('expect-count'));
const report = opt('report');
if (!['bb', 'all'].includes(scope) || !Number.isInteger(expect) || !report) { console.error('--scope bb|all・--expect-count・--report が必要です'); process.exit(2); }
const approved = new Set(JSON.parse(readFileSync(report, 'utf8')).rows.map(r => r.uid));
const targets = (scope === 'bb' ? bbOnly : rows).filter(r => approved.has(r.uid));
if (targets.length !== expect) { console.error(`対象 ${targets.length} 件が --expect-count ${expect} と一致しません。中止します。`); process.exit(3); }

// 削除直前に1件ずつ再確認（その後に Google 連携された等のアカウントを除外）
const deletable = [];
for (const t of targets) {
  const u = await auth.getUser(t.uid).catch(() => null);
  if (u && isAnonymous(u)) deletable.push(u.uid);
}
if (deletable.length !== expect) { console.error(`再確認で ${deletable.length} 件に変化しました。中止します。`); process.exit(3); }
const res = await auth.deleteUsers(deletable);
console.log(`削除：成功 ${res.successCount} 件・失敗 ${res.failureCount} 件（Firestore のデータは削除していません）`);
for (const e of res.errors) console.log('  失敗', deletable[e.index], e.error.code);
