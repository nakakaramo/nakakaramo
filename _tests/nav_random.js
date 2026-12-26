// 2026-12-17 ページの切り替えの点検（Keiichiro「一回で全部見つけて」）：下のタブ・戻る・進む・左からなぞる・画面の中のリンク・続けて押すを120回まぜて、空の画面・はみ出し・止まったスクロール・タブの印・エラーを見る。毎晩の見回りで使う
// 画面写真をまとめて撮る（目で見て点検するため）：全部の画面と、そこで押せるボタンで開く窓
const chromium = require('playwright')[process.env.BR || 'chromium']; /* BR=webkit：iPhoneと同じ仕組み */ const http = require('http'), fs = require('fs'), path = require('path');
const FILE = path.resolve(process.argv[2] || '/home/claude/skinwise.html'), OUT = process.argv[3], DARK = process.env.DARK === '1';
const srv = http.createServer((q, r) => { if (/^\/vendor\//.test(q.url)) { r.writeHead(404); r.end(); return; } /* 2026-12-11 外の部品の写し（vendor）は、前のCDNと同じく読めない扱いにして、今までと同じ条件で確かめる */ if (/^\/fooddb\.json/.test(q.url)) { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(fs.readFileSync(require('path').join(__dirname, '..', 'fooddb.json'))); return; } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(FILE)); }).listen(0);
const URL0 = `http://localhost:${srv.address().port}/`;
const ROUTES = ['#/home', '#/home?care', '#/log', '#/log?life', '#/my', '#/my?rx', '#/my?oral', '#/my/c1', '#/my/r1', '#/my/o1', '#/combo', '#/combo/search', '#/ingredients', '#/routine', '#/routine?pm', '#/mycare', '#/account', '#/account/s/gender', '#/account/s/age', '#/account/s/height', '#/account/s/weight', '#/account/s/skintype', '#/account/s/concerns', '#/account/s/preg', '#/account/s/notify', '#/account/s/display', '#/account/s/install', '#/account/s/data', '#/account/s/about', '#/account/s/research', '#/account/s/privacy', '#/account/me', '#/scan', '#/care/diag', '#/care/guide', '#/terms', '#/privacy', '#/law', '#/visit', '#/trouble'];
const SKIP = /削除|消す|ログアウト|リセット|初期化|解約|申し込|支払|購入|退会|共有|ダウンロード|書き出|読み込む|復元|送信|ログイン|新規登録|印刷|通知を(オン|許可)/;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: DARK ? 'dark' : 'light', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p = await ctx.newPage(); if (process.env.APP === '1') await p.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; }); /* APP=1：アプリ版として */ const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.dismiss());
  await p.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p.goto(URL0); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.isPremium = () => true; window.open = () => null; const d = todayStr(); state.settings.onboarded = true; state.settings.permAsked2 = true; state.settings.concernKeys = ['acne', 'dry', 'spot']; state.settings.ageBand = '20代'; state.settings.gender = '女性';
    const P = (id, name, cat, ing, x) => Object.assign({ id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null }, x || {});
    state.myProducts = [P('c1', 'アヌア ドクダミ77 スージングトナー', '化粧水・トナー', '水、ドクダミエキス、グリセリン、ナイアシンアミド'), P('c2', 'ナイアシンアミド 美容液', '美容液・アンプル', '水、ナイアシンアミド'), P('c3', 'セラミド クリーム', 'クリーム', 'セラミドNP、スクワラン'), P('c4', 'スキンアクア UV SPF50+ PA++++', '日焼け止め', '酸化亜鉛', { timing: '朝' }), P('c5', 'アミノ酸 洗顔', '洗顔', 'ココイルグルタミン酸Na'),
      P('r1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', { brand: '処方薬', timing: '夜' }), P('r2', 'ヒルドイドソフト軟膏0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質', { brand: '処方薬' }), P('o1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸', { brand: '処方薬' }), P('o2', 'ビタミンCのサプリメント', ORAL_CAT, 'ビタミンC', { brand: 'サプリ', timing: '朝' })];
    state.skinLogs = Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, date: addDays(d, -i), condition: 2 + (i % 4), acneCount: i % 5, acneTypes: i % 3 ? [] : ['赤ニキビ'], redness: i % 4, dryness: (i + 1) % 5, oil: i % 3, usedProducts: ['c1', 'c2'], memo: i % 4 ? '' : 'メモ', photo: '' }));
    state.lifeLogs = Array.from({ length: 14 }, (_, i) => { const l = blankLife(addDays(d, -i)); l.bed = '23:30'; l.wake = '07:00'; l.exRecorded = true; l.exercise = i % 2 ? [{ type: 'ウォーキング', minutes: 30 }] : []; l.foods = [{ id: 'f' + i, meal: 'dinner', name: '鮭の塩焼き', kcal: 180, p: 20, f: 9, c: 0, veg: 0, qty: 1 }]; return l; });
    state = normalize(JSON.parse(JSON.stringify(state))); save(); try { closeModal(true); } catch (e) {} });

  p.setDefaultTimeout(3000);
  const DETAIL = ['#/my/c1', '#/my/r1', '#/combo', '#/ingredients', '#/visit', '#/home?care', '#/log?life', '#/my?rx', '#/account/s/data', '#/routine', '#/plan'];
  let rnd = 7; const R = (n) => { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd % n; };
  const bad = [];
  let lastStep = '';
  const ev2 = async (fn, arg) => { try { return await p.evaluate(fn, arg); } catch (e) { bad.push(`${lastStep} の直後 → ページが読み込み直された／外に出た（${location0()}）` + (process.env.WHY ? " " + String(e.message).slice(0, 160) : "")); await p.waitForTimeout(1500); if (!p.url().startsWith('http://localhost')) { await p.goto(URL0); await p.waitForTimeout(1500); } return null; } };
  const location0 = () => p.url().replace(URL0, '/');
  const tops = ['home', 'log', 'routine', 'my', 'account'];
  const check = async (step, what) => { lastStep = `${step} ${what}`;
    await p.waitForTimeout(450); if (!p.url().startsWith('http://localhost')) { bad.push(`${step} ${what} → アプリの外に出た`); await p.goBack().catch(() => {}); await p.waitForTimeout(800); return; }
    let s = null; try { s = await p.evaluate(() => { const r = location.hash, m = document.getElementById('main') || document.getElementById('page'); const act = document.querySelector('.bn-item.active');
      const top = (r.match(/^#\/([a-z]+)/) || [])[1] || 'home'; const stuck = [...document.querySelectorAll('.pg-in,.swp-anim,.nav-pop')].length;
      const modal = !!document.querySelector('#modal-root .modal, .sheet.on, .modal-ov.on'); const lock = getComputedStyle(document.body).overflow === 'hidden' && !modal;
      const wide = document.documentElement.scrollWidth > innerWidth + 2; const empty = !m || (m.innerText.trim().length < 15 && ![...m.querySelectorAll('button, input, select, textarea, a[href]')].some((e) => e.offsetParent)); /* 2026-12-19 性別の画面（男性・女性・回答しない）のように、文字は少なくても選ぶボタンがあれば空ではない */
      return { r, top, act: act ? act.dataset.r : '', stuck, lock, wide, empty, modal }; }); } catch (e) { bad.push(`${step} ${what} → ページが読み込み直された`); await p.waitForTimeout(1500); return; }
    const msgs = [];
    if (s.empty) msgs.push('画面が空'); if (s.wide) msgs.push('横にはみ出し'); if (s.lock) msgs.push('スクロールが止まったまま');
    if (['home','log','routine','my','account'].includes(s.top) && s.act && s.act !== s.top) msgs.push('下のタブの印が違う(' + s.act + ')');
    if (s.modal) msgs.push('窓が開いたまま');
    if (errs.length) { msgs.push('エラー:' + errs.join(' / ').slice(0, 160)); errs.length = 0; }
    if (msgs.length) bad.push(`${step} ${what} → ${s.r}：${msgs.join('・')}`);
  };
  await ev2(() => { location.hash = '#/home'; }); await check(0, 'start');
  for (let i = 1; i <= 120; i++) { if (i % 20 === 0) console.log('… ' + i);
    const k = R(7);
    if (k === 0) { const t = tops[R(5)]; await p.click(`.bn-item[data-r="${t}"]`).catch(() => {}); await check(i, 'タブ ' + t); }
    else if (k === 1) { const d = DETAIL[R(DETAIL.length)]; await ev2((d) => { location.hash = d; }, d); await check(i, '移動 ' + d); }
    else if (k === 2) { if (await ev2(() => NAV_D > 0)) { await ev2(() => history.back()); await check(i, '戻る'); } }
    else if (k === 3) { await ev2(() => history.forward()); await check(i, '進む'); }
    else if (k === 4) { const a = tops[R(5)], c = tops[R(5)]; await p.click(`.bn-item[data-r="${a}"]`).catch(() => {}); await p.waitForTimeout(40); await p.click(`.bn-item[data-r="${c}"]`).catch(() => {}); await check(i, '続けて押す ' + a + '→' + c); }
    else if (k === 5) { // 左端から右へなぞる（戻る）
      await ev2(async () => { const el = document.elementFromPoint(4, 400) || document.body; try { new Touch({ identifier: 0, target: el }); } catch (e) { return; } /* WebKit（パソコン用）は指の動きを作れないので、なぞる操作は飛ばす */ const T = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
        el.dispatchEvent(new TouchEvent('touchstart', { touches: [T(4)], changedTouches: [T(4)], bubbles: true, cancelable: true }));
        for (let x = 30; x <= 300; x += 30) { el.dispatchEvent(new TouchEvent('touchmove', { touches: [T(x)], changedTouches: [T(x)], bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 12)); }
        el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [T(300)], bubbles: true, cancelable: true })); });
      await p.waitForTimeout(400).catch(() => {}); await check(i, '左からなぞって戻る'); }
    else { await ev2(() => { const b = [...document.querySelectorAll('#main a[href^="#/"], #main [data-action="go"]')].filter((x) => x.offsetParent); if (b.length) b[Math.floor(Math.random() * b.length)].click(); }); await check(i, '画面の中のリンク'); }
  }
  console.log('NG ' + bad.length); bad.slice(0, 40).forEach((x) => console.log(x));
  await b.close(); srv.close(); process.exit(bad.length ? 1 : 0);
})();
