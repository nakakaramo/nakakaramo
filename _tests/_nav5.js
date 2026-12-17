// 画面写真をまとめて撮る（目で見て点検するため）：全部の画面と、そこで押せるボタンで開く窓
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const FILE = path.resolve(process.argv[2] || '/home/claude/skinwise.html'), OUT = process.argv[3], DARK = process.env.DARK === '1';
const srv = http.createServer((q, r) => { if (/^\/vendor\//.test(q.url)) { r.writeHead(404); r.end(); return; } /* 2026-12-11 外の部品の写し（vendor）は、前のCDNと同じく読めない扱いにして、今までと同じ条件で確かめる */ if (/^\/fooddb\.json/.test(q.url)) { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(fs.readFileSync(require('path').join(__dirname, '..', 'fooddb.json'))); return; } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(FILE)); }).listen(0);
const URL0 = `http://localhost:${srv.address().port}/`;
const ROUTES = ['#/home', '#/home?care', '#/log', '#/log?life', '#/my', '#/my?rx', '#/my?oral', '#/my/c1', '#/my/r1', '#/my/o1', '#/combo', '#/combo/search', '#/ingredients', '#/routine', '#/routine?pm', '#/mycare', '#/account', '#/account/s/gender', '#/account/s/age', '#/account/s/height', '#/account/s/weight', '#/account/s/skintype', '#/account/s/concerns', '#/account/s/preg', '#/account/s/notify', '#/account/s/display', '#/account/s/install', '#/account/s/data', '#/account/s/about', '#/account/s/research', '#/account/s/privacy', '#/account/me', '#/scan', '#/care/diag', '#/care/guide', '#/terms', '#/privacy', '#/law', '#/visit', '#/trouble'];
const SKIP = /削除|消す|ログアウト|リセット|初期化|解約|申し込|支払|購入|退会|共有|ダウンロード|書き出|読み込む|復元|送信|ログイン|新規登録|印刷|通知を(オン|許可)/;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: DARK ? 'dark' : 'light', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.dismiss());
  await p.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p.goto(URL0); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.isPremium = () => true; window.open = () => null; const d = todayStr(); state.settings.onboarded = true; state.settings.permAsked2 = true; state.settings.concernKeys = ['acne', 'dry', 'spot']; state.settings.ageBand = '20代'; state.settings.gender = '女性';
    const P = (id, name, cat, ing, x) => Object.assign({ id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null }, x || {});
    state.myProducts = [P('c1', 'アヌア ドクダミ77 スージングトナー', '化粧水・トナー', '水、ドクダミエキス、グリセリン、ナイアシンアミド'), P('c2', 'ナイアシンアミド 美容液', '美容液・アンプル', '水、ナイアシンアミド'), P('c3', 'セラミド クリーム', 'クリーム', 'セラミドNP、スクワラン'), P('c4', 'スキンアクア UV SPF50+ PA++++', '日焼け止め', '酸化亜鉛', { timing: '朝' }), P('c5', 'アミノ酸 洗顔', '洗顔', 'ココイルグルタミン酸Na'),
      P('r1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', { brand: '処方薬', timing: '夜' }), P('r2', 'ヒルドイドソフト軟膏0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質', { brand: '処方薬' }), P('o1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸', { brand: '処方薬' }), P('o2', 'ビタミンCのサプリメント', ORAL_CAT, 'ビタミンC', { brand: 'サプリ', timing: '朝' })];
    state.skinLogs = Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, date: addDays(d, -i), condition: 2 + (i % 4), acneCount: i % 5, acneTypes: i % 3 ? [] : ['赤ニキビ'], redness: i % 4, dryness: (i + 1) % 5, oil: i % 3, usedProducts: ['c1', 'c2'], memo: i % 4 ? '' : 'メモ', photo: '' }));
    state.lifeLogs = Array.from({ length: 14 }, (_, i) => { const l = blankLife(addDays(d, -i)); l.bed = '23:30'; l.wake = '07:00'; l.exRecorded = true; l.exercise = i % 2 ? [{ type: 'ウォーキング', minutes: 30 }] : []; l.foods = [{ id: 'f' + i, meal: 'dinner', name: '鮭の塩焼き', kcal: 180, p: 20, f: 9, c: 0, veg: 0, qty: 1 }]; return l; });
    state = normalize(JSON.parse(JSON.stringify(state))); save(); try { closeModal(true); } catch (e) {} });

  p.setDefaultTimeout(3000); const res = [];
  for (const gap of [0, 5, 20]) {
    await p.evaluate(() => { location.hash = '#/home'; }).catch(() => {}); await p.waitForTimeout(700);
    await p.evaluate(() => { location.hash = '#/my/c1'; }); await p.waitForTimeout(500);
    await p.evaluate(async (gap) => { document.querySelector('.bn-item[data-r="log"]').click(); await new Promise((r) => setTimeout(r, gap)); document.querySelector('.bn-item[data-r="account"]').click(); }, gap);
    await p.waitForTimeout(1800);
    res.push([gap, p.url().replace(URL0, '/'), await p.evaluate(() => [NAV_D, document.querySelector('.bn-item.active').dataset.r]).catch(() => 'x')]);
  }
  console.log(JSON.stringify(res));
  await b.close(); srv.close(); process.exit(0);
})();
