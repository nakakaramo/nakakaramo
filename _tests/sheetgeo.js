// 2026-12-24 シートの形の点検（Keiichiro「バグがないか全部調べて」）：アプリ版で、全部の画面の全部のボタンから開くシートが、画面からはみ出ない・横にずれない・中身が切れない・下のボタンが見えるかを確かめる（deadbtn.js から作った）
// 2026-12-26 DEV=幅x高さ@上の帯/下の帯（例 DEV=320x568@20/0）で、いろいろなiPhoneの大きさで動かす
const DEVM = String(process.env.DEV || '').match(/^(\d+)x(\d+)(?:@(\d+)\/(\d+))?$/), DEVV = DEVM ? { width: +DEVM[1], height: +DEVM[2] } : { width: 390, height: 844 }, DEVI = DEVM && DEVM[3] != null ? { sat: DEVM[3] + 'px', sab: DEVM[4] + 'px' } : null;
// 元：2026-12-17 まとめて点検（Keiichiro「一回で全部見つけて」）：記録400日分・化粧品120個・長い名前の大量データで、全部の画面と窓を開き、入力欄に空・大きい値・長い文字・記号を入れて保存し、おかしな文字（NaN・undefined など）・横のはみ出し・消えない読み込み中・エラー・日付の変わり目を見る。毎晩の見回りで使う
// 画面写真をまとめて撮る（目で見て点検するため）：全部の画面と、そこで押せるボタンで開く窓
const chromium = require('playwright')[process.env.BR || 'chromium']; /* BR=webkit：iPhoneと同じ仕組み（WebKit）で動かす */ const http = require('http'), fs = require('fs'), path = require('path');
const FILE = path.resolve(process.argv[2] || '/home/claude/skinwise.html'), OUT = process.argv[3], DARK = process.env.DARK === '1';
const srv = http.createServer((q, r) => { if (/^\/vendor\//.test(q.url)) { r.writeHead(404); r.end(); return; } /* 2026-12-11 外の部品の写し（vendor）は、前のCDNと同じく読めない扱いにして、今までと同じ条件で確かめる */ if (/^\/fooddb\.json/.test(q.url)) { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(fs.readFileSync(require('path').join(__dirname, '..', 'fooddb.json'))); return; } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(FILE)); }).listen(0);
const URL0 = `http://localhost:${srv.address().port}/`;
const ROUTES = ['#/home', '#/home?care', '#/log', '#/log?life', '#/my', '#/my?rx', '#/my?oral', '#/my/c1', '#/my/r1', '#/my/o1', '#/combo', '#/combo/search', '#/ingredients', '#/routine', '#/routine?pm', '#/mycare', '#/account', '#/account/s/gender', '#/account/s/age', '#/account/s/height', '#/account/s/weight', '#/account/s/skintype', '#/account/s/concerns', '#/account/s/preg', '#/account/s/notify', '#/account/s/display', '#/account/s/install', '#/account/s/data', '#/account/s/about', '#/account/s/research', '#/account/s/privacy', '#/account/me', '#/scan', '#/care/diag', '#/care/guide', '#/terms', '#/privacy', '#/law', '#/visit', '#/trouble'];
const SKIP = /削除|消す|ログアウト|リセット|初期化|解約|申し込|支払|購入|退会|共有|ダウンロード|書き出|読み込む|復元|送信|ログイン|新規登録|印刷|通知を(オン|許可)/;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: DEVV, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: DARK ? 'dark' : 'light', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  await ctx.addInitScript(() => { const o = { addListener() { return { remove() {} }; } }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
  const p = await ctx.newPage(); if (DEVI) await p.addInitScript((d) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--sat', d.sat); document.documentElement.style.setProperty('--sab', d.sab); }); }, DEVI); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.dismiss());
  await p.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p.goto(URL0); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.isPremium = () => true; window.open = () => null; const d = todayStr(); state.settings.onboarded = true; state.settings.permAsked2 = true; state.settings.concernKeys = ['acne', 'dry', 'spot']; state.settings.ageBand = '20代'; state.settings.gender = '女性';
    const P = (id, name, cat, ing, x) => Object.assign({ id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null }, x || {});
    state.myProducts = [P('c1', 'アヌア ドクダミ77 スージングトナー', '化粧水・トナー', '水、ドクダミエキス、グリセリン、ナイアシンアミド'), P('c2', 'ナイアシンアミド 美容液', '美容液・アンプル', '水、ナイアシンアミド'), P('c3', 'セラミド クリーム', 'クリーム', 'セラミドNP、スクワラン'), P('c4', 'スキンアクア UV SPF50+ PA++++', '日焼け止め', '酸化亜鉛', { timing: '朝' }), P('c5', 'アミノ酸 洗顔', '洗顔', 'ココイルグルタミン酸Na'),
      P('r1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', { brand: '処方薬', timing: '夜' }), P('r2', 'ヒルドイドソフト軟膏0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質', { brand: '処方薬' }), P('o1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸', { brand: '処方薬' }), P('o2', 'ビタミンCのサプリメント', ORAL_CAT, 'ビタミンC', { brand: 'サプリ', timing: '朝' })];
    state.skinLogs = Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, date: addDays(d, -i), condition: 2 + (i % 4), acneCount: i % 5, acneTypes: i % 3 ? [] : ['赤ニキビ'], redness: i % 4, dryness: (i + 1) % 5, oil: i % 3, usedProducts: ['c1', 'c2'], memo: i % 4 ? '' : 'メモ', photo: '' }));
    state.lifeLogs = Array.from({ length: 14 }, (_, i) => { const l = blankLife(addDays(d, -i)); l.bed = '23:30'; l.wake = '07:00'; l.exRecorded = true; l.exercise = i % 2 ? [{ type: 'ウォーキング', minutes: 30 }] : []; l.foods = [{ id: 'f' + i, meal: 'dinner', name: '鮭の塩焼き', kcal: 180, p: 20, f: 9, c: 0, veg: 0, qty: 1 }]; return l; });
    state = normalize(JSON.parse(JSON.stringify(state))); save(); try { closeModal(true); } catch (e) {} });
  await p.evaluate(() => { const d = todayStr(); state.skinLogs = state.skinLogs.filter(l => l.date !== addDays(d, -3) && l.date !== addDays(d, -5)); state = normalize(JSON.parse(JSON.stringify(state))); save(); });
  const SNAP = await p.evaluate(() => JSON.stringify(state));
  const ROUTES = [['#/home', "ui.homeTab='today'"], ['#/home', "ui.homeTab='care'"], ['#/log', "ui.logTab='list'"], ['#/log', "ui.logTab='list'; ui.logDay=addDays(todayStr(),-3);"], ['#/log', "ui.logTab='recent'"], ['#/care', ''], ['#/care', "ui.rtTab='pm'"], ['#/my', "ui.myKind='cos'"], ['#/my', "ui.myKind='rx'"], ['#/my', "ui.myKind='oral'"], ['#/my/c1', ''], ['#/my/r1', ''], ['#/my/o1', ''], ['#/account', ''], ['#/account/me', '']];
  const SEL = '#main button, #main [role=button], #main a[href], #main [data-action], #main summary, #main label';
  const vis = () => [...document.querySelectorAll('#main button, #main [role=button], #main a[href], #main [data-action], #main summary, #main label')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' && !e.disabled && !e.closest('[hidden]'); });
  const dead = [];
  for (const [rt, pre] of ROUTES) {
    const setup = async () => { await p.evaluate(([s, rt, pre]) => { try { closeModal(true); } catch (e) {} document.querySelectorAll('.cl-ov,.prem-sheet').forEach(e => e.remove()); document.getElementById('modal-root').innerHTML = ''; state = normalize(JSON.parse(s)); try { eval(pre); } catch (e) {} if (location.hash !== rt) location.hash = rt; render(); window.scrollTo(0, 0); }, [SNAP, rt, pre]); await p.waitForTimeout(450); };
    await setup();
    const n = await p.evaluate(`(${vis.toString()})().length`);
    for (let i = 0; i < n; i++) {
      await setup();
      const info = await p.evaluate(([i, vs, SK]) => { const els = eval(vs)(); const e = els[i]; if (!e) return null; const lbl = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('data-action') || e.id || e.className || '').trim().replace(/\s+/g, ' ').slice(0, 40); if (new RegExp(SK).test(lbl) || e.type === 'file' || e.querySelector('input[type=file]') || (e.tagName === 'A' && /^http/.test(e.getAttribute('href') || ''))) return {skip: true, lbl}; e.scrollIntoView({block: 'center'}); window.__opened = 0; window.open = () => { window.__opened = 1; return null; }; window.__b = {h: document.body.innerHTML, hash: location.hash, sc: window.scrollY, ae: document.activeElement}; e.click(); return {lbl}; }, [i, vis.toString(), SKIP.source]);
      if (!info || info.skip) continue;
      await p.waitForTimeout(450);
      await p.waitForTimeout(400);
      const g = await p.evaluate(() => { const m = document.querySelector('#modal-root .modal'); if (!m || m.classList.contains('sw-full')) return null; /* 全画面の質問（肌質診断）は端まで */ const W = innerWidth, H = innerHeight, r = m.getBoundingClientRect(), bad = [], t = (m.querySelector('.modal-head h2,.modal-head h3,.modal-title') || {}).textContent || '';
        if (W < 640 ? (Math.abs(r.left) > 1 || Math.abs(W - r.right) > 1) : (r.left < 7 || W - r.right < 7)) bad.push((W < 640 ? '幅いっぱいでない/はみ出る（12-27 Googleマップの録画のように） ' : '左右が端に付く/はみ出る ') + Math.round(r.left) + '/' + Math.round(W - r.right));
        if (r.top < 0 || r.bottom > H + 0.5) bad.push('上下がはみ出る ' + Math.round(r.top) + '/' + Math.round(r.bottom));
        if (r.height < 120) bad.push('低すぎる ' + Math.round(r.height));
        const body = m.querySelector('.modal-body') || m; if (body.scrollWidth > body.clientWidth + 2) bad.push('横にはみ出る中身 ' + body.scrollWidth + '>' + body.clientWidth);
        for (const e of m.querySelectorAll('button,input,select,textarea,img,.btn')) { const q = e.getBoundingClientRect(); if (q.width && q.height && getComputedStyle(e).opacity !== '0' && (q.right > r.right + 1 || q.left < r.left - 1)) { bad.push('はみ出る部品 ' + (e.textContent || e.tagName).trim().slice(0, 12)); break; } }
        const f = [...m.querySelectorAll('.modal-foot')].find((x) => !x.closest('.modal-body')); if (f) { /* 中身の中で一緒に流れる下のボタンは除く */ const q = f.getBoundingClientRect(); if (q.bottom > r.bottom + 1 || q.bottom > H) bad.push('下のボタンが切れる'); for (const bt of f.querySelectorAll('button')) { const z = bt.getBoundingClientRect(); if (z.width && (z.bottom > r.bottom - 6)) { bad.push('下のボタンが丸い角にかかる'); break; } } }
        return { t: t.trim().slice(0, 20), bad }; });
      if (g && g.bad.length) dead.push(rt + ' ' + pre.slice(0, 20) + ' → ' + info.lbl + ' ［' + g.t + '］ ' + g.bad.join(' / '));
      if (g) { /* 12-24 ×で閉じたときの動き：上へ戻らない・透けない */
        const z = await p.evaluate(() => new Promise((res) => { const x = document.querySelector('#modal-root [data-action="close-modal"]'); if (!x) return res(null); const tops = []; let fade = 1; const t0 = performance.now(); x.click();
          const tick = () => { const el = document.querySelector('#modal-ghost .modal') || document.querySelector('#modal-root .modal'); if (el) { const r = el.getBoundingClientRect(); if (r.top < innerHeight) { tops.push(Math.round(r.top)); let o = 1, n = el; while (n && n !== document.body) { o *= parseFloat(getComputedStyle(n).opacity); n = n.parentElement; } fade = Math.min(fade, o); } }
            if (performance.now() - t0 < 600) requestAnimationFrame(tick); else res({ up: tops.some((v, i) => i && v < tops[i - 1] - 2), fade }); }; requestAnimationFrame(tick); }));
        if (z && (z.up || z.fade < 0.95)) dead.push(rt + ' ' + pre.slice(0, 20) + ' → ' + info.lbl + ' ［' + g.t + '］ ×で閉じる動きがおかしい' + (z.up ? '（上へ戻る）' : '') + (z.fade < 0.95 ? '（透ける ' + z.fade.toFixed(2) + '）' : ''));
      }
    }
  }
  console.log('SHEET ' + dead.length); dead.forEach(d => console.log('  ' + d));
  console.log('ERRS ' + errs.length + ' ' + [...new Set(errs)].slice(0, 6).join(' | '));
  await b.close(); srv.close(); process.exit(0); })();
