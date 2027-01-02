// 2026-12-17 まとめて点検（Keiichiro「一回で全部見つけて」）：記録400日分・化粧品120個・長い名前の大量データで、全部の画面と窓を開き、入力欄に空・大きい値・長い文字・記号を入れて保存し、おかしな文字（NaN・undefined など）・横のはみ出し・消えない読み込み中・エラー・日付の変わり目を見る。毎晩の見回りで使う
// 2026-12-26 DEV=幅x高さ@上の帯/下の帯（例 DEV=320x568@20/0）で、いろいろなiPhoneの大きさで動かす
const DEVM = String(process.env.DEV || '').match(/^(\d+)x(\d+)(?:@(\d+)\/(\d+))?$/), DEVV = DEVM ? { width: +DEVM[1], height: +DEVM[2] } : { width: 390, height: 844 }, DEVI = DEVM && DEVM[3] != null ? { sat: DEVM[3] + 'px', sab: DEVM[4] + 'px' } : null;
// 画面写真をまとめて撮る（目で見て点検するため）：全部の画面と、そこで押せるボタンで開く窓
const chromium = require('playwright')[process.env.BR || 'chromium']; /* BR=webkit：iPhoneと同じ仕組み */ const http = require('http'), fs = require('fs'), path = require('path');
const FILE = path.resolve(process.argv[2] || '/home/claude/skinwise.html'), OUT = process.argv[3], DARK = process.env.DARK === '1';
const srv = http.createServer((q, r) => { if (/^\/vendor\//.test(q.url)) { r.writeHead(404); r.end(); return; } /* 2026-12-11 外の部品の写し（vendor）は、前のCDNと同じく読めない扱いにして、今までと同じ条件で確かめる */ if (/^\/fooddb\.json/.test(q.url)) { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(fs.readFileSync(require('path').join(__dirname, '..', 'fooddb.json'))); return; } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(FILE)); }).listen(0);
const URL0 = `http://localhost:${srv.address().port}/`;
const ROUTES = ['#/home', '#/home?care', '#/log', '#/log?life', '#/my', '#/my?rx', '#/my?oral', '#/my/c1', '#/my/r1', '#/my/o1', '#/combo', '#/combo/search', '#/ingredients', '#/routine', '#/routine?pm', '#/mycare', '#/account', '#/account/s/gender', '#/account/s/age', '#/account/s/height', '#/account/s/weight', '#/account/s/skintype', '#/account/s/concerns', '#/account/s/preg', '#/account/s/notify', '#/account/s/display', '#/account/s/install', '#/account/s/data', '#/account/s/about', '#/account/s/research', '#/account/s/privacy', '#/account/me', '#/scan', '#/care/diag', '#/care/guide', '#/terms', '#/privacy', '#/law', '#/visit', '#/trouble'];
const SKIP = /削除|消す|ログアウト|リセット|初期化|解約|申し込|支払|購入|退会|共有|ダウンロード|書き出|読み込む|復元|送信|ログイン|新規登録|印刷|通知を(オン|許可)/;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: DEVV, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: DARK ? 'dark' : 'light', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p = await ctx.newPage(); if (DEVI) await p.addInitScript((d) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--sat', d.sat); document.documentElement.style.setProperty('--sab', d.sab); }); }, DEVI); if (process.env.APP === '1') await p.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; }); /* APP=1：アプリ版として */ const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.dismiss());
  await p.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p.goto(URL0); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.isPremium = () => true; window.open = () => null; const d = todayStr(); state.settings.onboarded = true; state.settings.permAsked2 = true; state.settings.concernKeys = ['acne', 'dry', 'spot']; state.settings.ageBand = '20代'; state.settings.gender = '女性';
    const P = (id, name, cat, ing, x) => Object.assign({ id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null }, x || {});
    state.myProducts = [P('c1', 'アヌア ドクダミ77 スージングトナー', '化粧水・トナー', '水、ドクダミエキス、グリセリン、ナイアシンアミド'), P('c2', 'ナイアシンアミド 美容液', '美容液・アンプル', '水、ナイアシンアミド'), P('c3', 'セラミド クリーム', 'クリーム', 'セラミドNP、スクワラン'), P('c4', 'スキンアクア UV SPF50+ PA++++', '日焼け止め', '酸化亜鉛', { timing: '朝' }), P('c5', 'アミノ酸 洗顔', '洗顔', 'ココイルグルタミン酸Na'),
      P('r1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', { brand: '処方薬', timing: '夜' }), P('r2', 'ヒルドイドソフト軟膏0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質', { brand: '処方薬' }), P('o1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸', { brand: '処方薬' }), P('o2', 'ビタミンCのサプリメント', ORAL_CAT, 'ビタミンC', { brand: 'サプリ', timing: '朝' })];
    state.skinLogs = Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, date: addDays(d, -i), condition: 2 + (i % 4), acneCount: i % 5, acneTypes: i % 3 ? [] : ['赤ニキビ'], redness: i % 4, dryness: (i + 1) % 5, oil: i % 3, usedProducts: ['c1', 'c2'], memo: i % 4 ? '' : 'メモ', photo: '' }));
    state.lifeLogs = Array.from({ length: 14 }, (_, i) => { const l = blankLife(addDays(d, -i)); l.bed = '23:30'; l.wake = '07:00'; l.exRecorded = true; l.exercise = i % 2 ? [{ type: 'ウォーキング', minutes: 30 }] : []; l.foods = [{ id: 'f' + i, meal: 'dinner', name: '鮭の塩焼き', kcal: 180, p: 20, f: 9, c: 0, veg: 0, qty: 1 }]; return l; });
    state = normalize(JSON.parse(JSON.stringify(state))); save(); try { closeModal(true); } catch (e) {} });
  const go = async (h) => { await p.evaluate(() => 1).catch(() => {}); await p.evaluate((h) => { try { closeModal(true); } catch (e) {} document.querySelectorAll('.au-ov,.pm-ov,.cl-ov,#prem-sheet,#f3-full,#av-menu').forEach((x) => x.remove()); try { myMenuClose(); } catch (e) {} document.querySelectorAll('.my-pop').forEach((x) => x.remove()); try { clStop(); } catch (e) {} const [a, q] = h.split('?'); if (a === '#/home') ui.homeTab = q === 'care' ? 'care' : 'rec'; if (a === '#/routine') ui.rtTab = q === 'pm' ? 'pm' : 'am'; if (a === '#/my') ui.myKind = q || 'cos'; if (a === '#/log') { try { ui.logTab = q || ui.logTab; } catch (e) {} } location.hash = a; render(); window.scrollTo(0, 0); }, h); await p.waitForTimeout(/home|routine/.test(h) ? 900 : 500); await settle(); };
  // 2027-01-02 画面が横からすべり込む動きの途中で測ると「はみ出し」とまちがえる（パソコンが忙しいときだけ起きた）。動きが終わるまで待ってから点検する（点検の中身は同じ）
  const settle = () => p.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity && /transform|translate/.test(JSON.stringify(a.effect.getKeyframes ? a.effect.getKeyframes() : ''))), null, { timeout: 4000 }).catch(() => {});
  await p.evaluate(() => { const d = todayStr(); const L = state.skinLogs[0], F = state.lifeLogs[0], M = state.myProducts[0];
    for (let i = 20; i < 400; i++) state.skinLogs.push(Object.assign(JSON.parse(JSON.stringify(L)), { id: 'sx' + i, date: addDays(d, -i), condition: 1 + (i % 5), acneCount: i % 9 }));
    for (let i = 14; i < 380; i++) { const l = JSON.parse(JSON.stringify(F)); l.date = addDays(d, -i); state.lifeLogs.push(l); }
    for (let i = 0; i < 120; i++) state.myProducts.push(Object.assign(JSON.parse(JSON.stringify(M)), { id: 'px' + i, name: (i % 3 ? 'とても長い名前の化粧品 ' : 'VERYLONGBRANDNAMEWITHOUTSPACES') + 'スーパーモイスチャーリッチエッセンスローション ' + i + ' 本体 200mL', status: i % 4 ? '使用中' : '使い切り' }));
    state = normalize(JSON.parse(JSON.stringify(state))); save(); render(); });

  p.setDefaultTimeout(4000);
  const found = new Map(); const note = (where, what) => { const k = what.slice(0, 90); if (!found.has(k)) found.set(k, where); };
  const inspect = async (where) => {
    const r = await p.evaluate(() => { const out = []; const W = innerWidth;
      const roots = [document.getElementById('main'), document.getElementById('modal-root'), ...document.querySelectorAll('.au-ov,.pm-ov,.sp-ov,.cl-ov')].filter(Boolean);
      for (const root of roots) { const t = root.innerText || ''; const m = t.match(/(^|[^A-Za-z])(NaN|undefined|Infinity|\[object Object\]|null)([^A-Za-z]|$)/); if (m) out.push('おかしな文字「' + m[2] + '」：…' + t.slice(Math.max(0, m.index - 20), m.index + 25).replace(/\s+/g, ' ') + '…');
        root.querySelectorAll('*').forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width || r.right <= W + 2 || el.closest('[style*="overflow"],.hscroll,.chips,.ct-tabs,.tabs,.pop-row,.x-scroll,svg,canvas')) return; const cs = getComputedStyle(el); if (cs.position === 'fixed' || cs.visibility === 'hidden') return; let a = el.parentElement, sc = false; while (a && a !== root) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { sc = true; break; } a = a.parentElement; } if (!sc && el.children.length === 0 && (el.innerText || '').trim()) out.push('画面の横にはみ出し：' + el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + '「' + (el.innerText || '').trim().slice(0, 20) + '」'); }); }
      const sp = [...document.querySelectorAll('.busy, .spinner, .ptrSpin, [aria-busy="true"]')].filter((e) => e.offsetParent && !e.closest('.ptr')); if (sp.length) out.push('SPIN');
      return out.slice(0, 6); }).catch(() => []);
    if (r.includes('SPIN')) { await p.waitForTimeout(12000); const still = await p.evaluate(() => [...document.querySelectorAll('.busy, .spinner, .ptrSpin, [aria-busy="true"]')].filter((e) => e.offsetParent && !e.closest('.ptr')).map((e) => String(e.className).slice(0, 40))).catch(() => []); if (still.length) note(where, '読み込み中の表示が12秒たっても消えない：' + still[0]); }
    r.filter((x) => x !== 'SPIN').forEach((x) => note(where, x));
    if (errs.length) { errs.splice(0).forEach((e) => note(where, 'エラー：' + e.slice(0, 120))); }
  };
  const fuzz = async (where) => { // 開いた窓の入力欄に、空・とても大きい数・マイナス・長い文字・記号を入れて保存を押す
    for (const mode of ['big', 'empty']) {
      const did = await p.evaluate((mode) => { const root = document.getElementById('modal-root'); if (!root || !root.innerHTML) return 0; let n = 0;
        root.querySelectorAll('input, textarea').forEach((el) => { if (el.disabled || el.readOnly || el.type === 'file' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'hidden' || !el.offsetParent) return; n++;
          const v = mode === 'empty' ? '' : el.type === 'number' ? '99999999' : el.type === 'date' ? '2099-12-31' : el.type === 'time' ? '23:59' : el.type === 'email' ? 'a@b.c' : '😀<b>テスト</b>' + 'あ'.repeat(300);
          const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
        const SK = /削除|消す|ログアウト|リセット|解約|申し込|支払|購入|送信|ログイン|登録する.*メール/;
        const b = [...root.querySelectorAll('button')].filter((x) => x.offsetParent && !SK.test(x.innerText) && /保存|記録する|追加|決定|OK|完了|登録/.test(x.innerText)).pop(); if (b) { b.click(); n += 100; } return n; }, mode).catch(() => 0);
      if (!did) return; await p.waitForTimeout(700); await inspect(where + '（入力：' + (mode === 'big' ? '大きい値・長い文字' : '空') + '）');
      const html = await p.evaluate(() => document.body.innerText.includes('<b>テスト</b>') ? 0 : (document.querySelector('b') && [...document.querySelectorAll('b')].some((x) => x.textContent === 'テスト') ? 1 : 0)).catch(() => 0); if (html) note(where, '入力した <b> がそのまま太字になった（文字をそのまま表示していない）');
    }
  };
  for (const h of ROUTES) {
    await go(h); await inspect(h);
    const L = await p.evaluate(() => { const SK = /削除|消す|ログアウト|リセット|初期化|解約|申し込|支払|購入|退会|共有|ダウンロード|書き出|読み込む|復元|送信|ログイン|新規登録|印刷/; const out = []; document.querySelectorAll('#main [data-action], #main button, #main [role=button]').forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; const t = (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 24), a = el.dataset.action || ''; if (SK.test(t) || /delete|logout|reset|checkout|portal|export|import|login|signup|camera|print|notify|share|copy|swipe-del/.test(a)) return; out.push(t || a); }); return out; });
    for (let i = 0; i < Math.min(L.length, 12); i++) {
      await go(h);
      const ok = await p.evaluate((i) => { const SK = /削除|消す|ログアウト|リセット|初期化|解約|申し込|支払|購入|退会|共有|ダウンロード|書き出|読み込む|復元|送信|ログイン|新規登録|印刷/; let c = 0, hit = null; document.querySelectorAll('#main [data-action], #main button, #main [role=button]').forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; const t = (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 24), a = el.dataset.action || ''; if (SK.test(t) || /delete|logout|reset|checkout|portal|export|import|login|signup|camera|print|notify|share|copy|swipe-del/.test(a)) return; if (c++ === i) hit = el; }); if (!hit) return false; hit.click(); return true; }, i).catch(() => false);
      if (!ok) continue; await p.waitForTimeout(700); await settle(); const where = h + ' ›「' + L[i] + '」';
      await inspect(where); await fuzz(where);
      if (await p.evaluate(() => { const c = document.querySelector('.sp-ov [data-sp="close"]'); if (c) c.click(); return !!c; }).catch(() => false)) await p.waitForTimeout(400);
      if (!(await p.evaluate(() => typeof render === 'function').catch(() => false))) { await p.goto(URL0); await p.waitForTimeout(1200); await p.evaluate(() => { window.isPremium = () => true; window.open = () => null; }); }
    }
  }
  // 日付の変わり目：23:59:50 に開いて、0時をまたいだあとに記録画面が新しい日になるか
  await go('#/home'); const day = await p.evaluate(async () => { const real = Date.now(), t0 = new Date(); t0.setHours(23, 59, 55, 0); const off = t0.getTime() - real; const RD = Date; window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } }; const a = todayStr(); await new Promise((r) => setTimeout(r, 7000)); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); await new Promise((r) => setTimeout(r, 1500)); const b2 = todayStr(); const shown = document.getElementById('main').innerText; window.Date = RD; return [a, b2]; }).catch((e) => ['x', String(e).slice(0, 80)]);
  if (day[0] === day[1]) note('日付', '0時をまたいでも今日の日付が変わらない（' + day.join('→') + '）');
  console.log('見つかった問題 ' + found.size); [...found].slice(0, 60).forEach(([k, w]) => console.log('・' + k + '　［' + w + '］'));
  await b.close(); srv.close(); process.exit(found.size ? 1 : 0);
})();
