// 認証画面の回帰テスト（Firebase をスタブ化。本番には接続しない）
// 実行：node tests/e2e/auth-ui.test.cjs [スクリーンショット出力先]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const SHOTS = process.argv[2] || '';
const ADMIN = 'qx4YDp06BTN2Cq4jcMkvBMOfDw83';

// ---- Firebase スタブ（window.__fb で状態を操作） ----
const appStub = `export function initializeApp(c){return {options:c}}`;
const authStub = `
const fb = window.__fb;
export function getAuth(){return fb.auth}
export class GoogleAuthProvider{}
export function onAuthStateChanged(a,cb){fb.listeners.push(cb);setTimeout(()=>cb(fb.auth.currentUser),0);return()=>{}}
function emit(){for(const cb of fb.listeners)cb(fb.auth.currentUser)}
export async function signOut(){fb.log.push('signOut');fb.auth.currentUser=null;emit()}
export async function signInWithPopup(){fb.log.push('popup');const u=fb.nextGoogleUser;if(!u)throw Object.assign(Error('closed'),{code:'auth/popup-closed-by-user'});fb.auth.currentUser=u;emit();return {user:u}}
export async function signInWithEmailAndPassword(a,email){fb.log.push('password');fb.auth.currentUser=fb.users.admin;emit();return {user:fb.users.admin}}
export async function signInAnonymously(){fb.log.push('ANONYMOUS');throw Error('anonymous sign-in must not be called')}
`;
const fsStub = `
const fb = window.__fb;
const key = (p)=>p.join('/');
export function getFirestore(){return {}}
export function doc(db,...p){return {path:p,id:p[p.length-1]}}
export function collection(db,...p){return {path:p}}
function snap(r){const d=fb.docs[key(r.path)];return {id:r.id,ref:r,exists:()=>d!==undefined,data:()=>d&&JSON.parse(JSON.stringify(d))}}
export async function getDocFromServer(r){fb.reads.push(key(r.path));if(fb.deny.some(x=>key(r.path).startsWith(x)))throw Object.assign(Error('denied'),{code:'permission-denied'});return snap(r)}
export async function getDocs(c){const pre=key(c.path)+'/';const docs=Object.keys(fb.docs).filter(k=>k.startsWith(pre)&&!k.slice(pre.length).includes('/')).map(k=>snap({path:k.split('/'),id:k.split('/').pop()}));return {size:docs.length,docs}}
export async function setDoc(r,d){fb.writes.push(key(r.path));fb.docs[key(r.path)]=d}
export async function deleteDoc(r){delete fb.docs[key(r.path)]}
export async function runTransaction(db,fn){return fn({get:async r=>snap(r),set:(r,d)=>{fb.writes.push(key(r.path));fb.docs[key(r.path)]=d},update:(r,d)=>{fb.docs[key(r.path)]={...fb.docs[key(r.path)],...d}},delete:r=>{delete fb.docs[key(r.path)]}})}
export function query(...a){return a[0]} export function where(){return null}
export async function getCountFromServer(){return {data:()=>({count:0})}}
`;
const initScript = ({ admin, start }) => {
  const g = uid => ({ uid, isAnonymous: false, email: uid + '@example.jp', displayName: uid, providerData: [{ providerId: 'google.com' }] });
  const users = {
    admin: { uid: admin, isAnonymous: false, email: 'admin@example.jp', providerData: [{ providerId: 'password' }] },
    anon: { uid: 'anonOld', isAnonymous: true, providerData: [] },
    student: g('studentA'),
    teacher: g('teacherA'),
  };
  window.__fb = {
    users, listeners: [], log: [], reads: [], writes: [], deny: [],
    auth: { currentUser: start ? users[start] : null },
    nextGoogleUser: null,
    docs: {
      'bbEducationStudentAccess/studentA': { approved: true, classes: { c1: { name: '1年1組', year: 2026, subject: '数学', number: 1 } } },
      'bbEducationTeacherRequests/teacherA': { name: '教員A', school: '高校', email: 'teacherA@example.jp', status: 'approved' },
      'bbEducationTeacherAccess/teacherA': { classes: { c1: { name: '1年1組', year: 2026, subject: '数学' } } },
      'bbEducationAdmin/roster_c1': { rows: [{ number: 1, name: '名簿 生徒A' }, { number: 2, name: '名簿 生徒B' }] },
    },
  };
};

function serve() {
  const types = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript' };
  const server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || !detail ? '' : '\n       ' + detail)); };

(async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const browser = await chromium.launch();

  async function open(start, viewport = { width: 1280, height: 900 }, preStorage = null) {
    const ctx = await browser.newContext({ viewport });
    await ctx.route('https://www.gstatic.com/firebasejs/**', route => {
      const u = route.request().url();
      const body = u.endsWith('firebase-app.js') ? appStub : u.endsWith('firebase-auth.js') ? authStub : fsStub;
      route.fulfill({ status: 200, contentType: 'text/javascript', body });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.addInitScript(initScript, { admin: ADMIN, start });
    if (preStorage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('__seeded', '1'); } }, preStorage);
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => { page.__dialogs = (page.__dialogs || []).concat(d.message()); d.accept(page.__prompt ? page.__prompt.shift() : undefined); });
    await page.goto(base);
    await page.waitForTimeout(400);
    return { ctx, page, errors };
  }

  console.log('STEP 1：Google認証');
  {
    const { ctx, page, errors } = await open(null);
    await page.click('#login');
    await page.click('#mc button:has-text("生徒用")');
    const html = await page.locator('#mc').innerHTML();
    check('生徒ログイン画面に「この端末の登録済みアカウントで続ける」がない', !html.includes('この端末の登録済みアカウント'));
    check('生徒ログインは Google のみ', html.includes('Googleでログイン'));
    await page.click('#mc button:has-text("新規登録")');
    check('新規登録は Google のみ', (await page.locator('#mc').innerText()).includes('Googleで登録'));
    check('JS エラーなし（未ログイン）', errors.length === 0, errors.join(' / '));
    await ctx.close();
  }
  {
    const { ctx, page } = await open('anon');
    const log = await page.evaluate(() => window.__fb.log);
    check('既存の匿名セッションは読み込み時に終了する', log.includes('signOut'), JSON.stringify(log));
    check('匿名ログイン終了の案内を表示', (await page.locator('#mc').innerText()).includes('匿名ログイン'));
    const reads = await page.evaluate(() => window.__fb.reads);
    check('匿名セッションで非公開データを読まない', !reads.some(r => r.startsWith('bbEducationStudentAccess') || r.startsWith('bbEducationAdmin')), reads.join(','));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(null);
    await page.evaluate(() => { window.__fb.nextGoogleUser = window.__fb.users.student; });
    await page.click('#login'); await page.click('#mc button:has-text("生徒用")'); await page.click('#mc >> text=Googleでログイン');
    await page.waitForTimeout(300);
    check('生徒：Googleログイン後に所属クラスを表示', (await page.locator('#bbOwnClasses').innerText().catch(() => '')).includes('1年1組'));
    await page.click('#login'); await page.waitForTimeout(300);
    const log = await page.evaluate(() => window.__fb.log);
    check('生徒：ログアウトで signOut する', log.filter(x => x === 'signOut').length === 1, JSON.stringify(log));
    check('生徒：ログアウト後に所属クラスが残らない', await page.locator('#bbOwnClasses').count() === 0);
    // 再ログイン
    await page.evaluate(() => { window.__fb.nextGoogleUser = window.__fb.users.student; });
    await page.click('#login'); await page.click('#mc button:has-text("生徒用")'); await page.click('#mc >> text=Googleでログイン');
    await page.waitForTimeout(300);
    check('生徒：再ログインできる', (await page.locator('#bbOwnClasses').innerText().catch(() => '')).includes('1年1組'));
    check('匿名ログインを一度も呼ばない', !(await page.evaluate(() => window.__fb.log)).includes('ANONYMOUS'));
    check('JS エラーなし（生徒）', errors.length === 0, errors.join(' / '));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(null);
    await page.evaluate(() => { window.__fb.nextGoogleUser = window.__fb.users.teacher; });
    await page.click('#login'); await page.click('#mc button:has-text("教員用")'); await page.click('#mc >> text=Googleでログイン・登録');
    await page.waitForTimeout(300);
    await page.click('#teacher >> text=名簿を見る'); await page.waitForTimeout(200);
    const t1 = await page.locator('#teacher').innerText();
    check('教員：担当クラスの名簿を表示', t1.includes('名簿 生徒A'));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'teacher-pc.png'), fullPage: false });
    await page.click('#login'); await page.waitForTimeout(300);
    const t2 = await page.locator('#teacher').innerText();
    check('教員：ログアウト後に名簿・氏名が画面に残らない', !t2.includes('名簿 生徒A') && !t2.includes('教員A'), t2.slice(0, 200));
    check('教員：ログアウトで signOut する', (await page.evaluate(() => window.__fb.log)).includes('signOut'));
    // 別アカウント（生徒）で入り直しても教員データが見えない
    await page.evaluate(() => { window.__fb.nextGoogleUser = window.__fb.users.student; });
    await page.click('#login'); await page.click('#mc button:has-text("生徒用")'); await page.click('#mc >> text=Googleでログイン');
    await page.waitForTimeout(300);
    check('アカウント切替後に前の利用者の名簿が残らない', !(await page.locator('body').innerText()).includes('名簿 生徒A'));
    check('JS エラーなし（教員）', errors.length === 0, errors.join(' / '));
    await ctx.close();
  }

  console.log('非公開データの端末保存');
  {
    const legacy = { 'bb-education-094': JSON.stringify({ columns: [{ title: '未公開の下書き', date: '2026-12-01', body: '秘密' }], updates: [], info: [] }), 'bb-shinkou-stamp:["2026-12-01","x"]': 'read' };
    const { ctx, page } = await open(null, undefined, legacy);
    check('未ログインで旧版の下書きを表示しない', !(await page.locator('body').innerText()).includes('未公開の下書き'));
    const keys = await page.evaluate(() => Object.keys(localStorage));
    check('旧スタンプ選択の端末保存を削除', !keys.some(k => k.startsWith('bb-shinkou-stamp:')), keys.join(','));
    await page.evaluate(() => { window.__fb.nextGoogleUser = window.__fb.users.student; });
    await page.click('#login'); await page.click('#mc button:has-text("生徒用")'); await page.click('#mc >> text=Googleでログイン');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => Object.keys(localStorage));
    check('生徒ログイン後も新たな端末保存をしない', after.every(k => k === 'bb-education-094'), after.join(','));
    await ctx.close();
  }
  {
    const legacy = { 'bb-education-094': JSON.stringify({ columns: [], updates: [], info: [] }) };
    const { ctx, page, errors } = await open('admin', undefined, legacy);
    await page.waitForTimeout(300);
    check('管理者：旧端末データの書き出し・削除の案内を表示', await page.locator('#bbLegacyLocal').count() === 1);
    page.__dialogs = [];
    await page.click('#bbLegacyLocal >> text=端末から削除');
    check('管理者：削除操作で旧端末データを消す', await page.evaluate(() => localStorage.getItem('bb-education-094')) === null);
    check('管理者：モード切替ボタンを表示', await page.locator('#adminModesTop').isVisible());
    for (const m of ['teacher', 'student', 'public', 'admin']) {
      await page.evaluate(x => window.bbMode(x), m);
      await page.evaluate(() => document.getElementById('modal').open && document.getElementById('modal').close());
    }
    check('管理者：4モードを移動して管理画面に戻れる', await page.locator('#admin').isVisible());
    check('JS エラーなし（管理者）', errors.length === 0, errors.join(' / '));
    await ctx.close();
  }

  console.log('表示（スマートフォン・タブレット・PC）');
  for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['tablet', { width: 820, height: 1180 }], ['pc', { width: 1440, height: 900 }]]) {
    const { ctx, page, errors } = await open(null, vp);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name}：横スクロールが出ない`, overflow <= 1, 'overflow ' + overflow + 'px');
    await page.click('#login'); await page.click('#mc button:has-text("生徒用")');
    const box = await page.locator('#modal').boundingBox();
    check(`${name}：ログイン画面が画面内に収まる`, box && box.x >= 0 && box.x + box.width <= vp.width + 1, JSON.stringify(box));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `login-${name}.png`) });
    check(`${name}：JS エラーなし`, errors.length === 0, errors.join(' / '));
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
