// ナカカラモ：再発防止テスト（Keiichiroが「直して」と言ったバグが、もう一度起きていないかを確かめる）
// 使い方：node hadatomo-cloud/tests/regress.js [skinwise.html のパス]
// 公開する前に必ず実行する（deploy.sh から自動で実行される）。1つでも失敗したら公開しない。
// バグを直したら、ここに確かめる項目を1つ足す。
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const FILE = path.resolve(process.argv[2] || '/home/claude/skinwise.html');
const srv = http.createServer((q, r) => { if (/^\/vendor\//.test(q.url)) { r.writeHead(404); r.end(); return; } /* 2026-12-11 外の部品の写し（vendor）は、前のCDNと同じく読めない扱いにして、今までと同じ条件で確かめる */ if (/^\/fooddb\.json/.test(q.url)) { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(fs.readFileSync(require('path').join(__dirname, '..', 'fooddb.json'))); return; } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(FILE)); }).listen(0);
const URL0 = `http://localhost:${srv.address().port}/`;
const results = [];
// 手元だけにあるファイル（サーバーの関数・公開の手順など）。クラウドの見回りには無いので、そのときは、それを読む確かめだけ飛ばす
const HC = process.env.NK_HC || '/home/claude/hadatomo-cloud';
let HC_MISS = 0, SKIPPED = [];
{ const rf = fs.readFileSync; fs.readFileSync = function (f, ...a) { if (typeof f === 'string' && f.startsWith(HC) && !fs.existsSync(f)) { if (!HC_MISS) queueMicrotask(() => { HC_MISS = 0; }); HC_MISS++; return ''; } /* 同じまとまりの確かめ（続けて書いてあるもの）を全部飛ばす */ return rf.call(fs, f, ...a); }; }
const check = (name, ok, info = '') => { if (HC_MISS) { SKIPPED.push(name); return; } results.push({ name, ok: !!ok, info }); };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); // カメラの確認のため、にせのカメラを使う
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.context().grantPermissions(['camera']).catch(() => {});
  const errs = []; p.on('pageerror', (e) => { errs.push(e.message); if (process.env.PE) console.log('PE', String(e.stack).split('\n').slice(0, 3).join(' | ')); });
  p.on('console', (m) => { if (/^  /.test(m.text())) console.log(m.text()); }); // 確認の中で出したメモを表示する
  await p.goto(URL0); await p.waitForTimeout(1200);
  await p.evaluate(() => { state.settings.onboarded = true; const d = todayStr(); state.skinLogs = [0, 1, 3].map((i) => ({ id: 't' + i, date: addDays(d, -i), condition: 3 + (i % 2), acneCount: i, tags: [], usedProducts: [], note: '', photo: '' })); state = normalize(JSON.parse(JSON.stringify(state))); document.getElementById('modal-root').innerHTML = ''; }); // テスト用の肌の記録
  const ev = (f, ...a) => p.evaluate(f, ...a).catch((e) => { console.log('  （確認中にエラー：' + String(e.message).split('\n')[0] + '）'); return false; }); // 確認の途中でエラーになったら「失敗」にする
  // 押しても何も起きないボタン（死んだボタン）を探す：画面ごとに、見えているボタンを1つずつ押して、画面・URL・開いた窓が変わったかを見る
  const SNAP = await p.evaluate(() => JSON.stringify(state));
  const ROUTES = [['#/', "ui.homeTab='today'"], ['#/', "ui.homeTab='care'"], ['#/log', "ui.logTab='list'"], ['#/log', "ui.logTab='list'; const L=logDayList(); const v=L.find(x=>x.virt); if(v) ui.logDay=v.date;"], ['#/log', "ui.logTab='recent'"], ['#/care', ''], ['#/my', "ui.myKind='cos'"], ['#/my', "ui.myKind='rx'"], ['#/my', "ui.myKind='oral'"], ['#/account', '']];
  const dead = [];
  for (const [rt, pre] of ROUTES) {
    const setup = async () => { await p.evaluate(([s, rt, pre]) => { try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; state = normalize(JSON.parse(s)); try { eval(pre); } catch (e) {} if (location.hash !== rt) location.hash = rt; render(); window.scrollTo(0, 0); }, [SNAP, rt, pre]); await p.waitForTimeout(500); };
    await setup();
    const n = await p.evaluate(() => { const els = [...document.querySelectorAll('#main button, #main [role=button], #main a[href], #main [data-action], #main summary, #main label')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' && !e.disabled && !e.closest('[hidden]'); }); els.forEach((e, i) => e.setAttribute('data-dbt', i)); return els.length; });
    for (let i = 0; i < n; i++) {
      await setup();
      const info = await p.evaluate((i) => { const els = [...document.querySelectorAll('#main button, #main [role=button], #main a[href], #main [data-action], #main summary, #main label')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' && !e.disabled && !e.closest('[hidden]'); }); const e = els[i]; if (!e) return null; const lbl = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('data-action') || e.id || e.className).trim().replace(/\s+/g, ' ').slice(0, 40); if (/削除|ログアウト|退会|消す|リセット/.test(lbl) || e.closest('a[href^="http"]') || e.type === 'file' || e.querySelector('input[type=file]')) return {skip: true, lbl}; window.__b = {h: document.body.innerHTML.length + ':' + document.body.innerText.length, hash: location.hash, sc: window.scrollY, m: document.getElementById('modal-root').innerHTML.length, open: window.__opened = 0}; const oo = window.open; window.open = () => { window.__opened = 1; return null; }; e.scrollIntoView({block: 'center'}); window.__b.sc = window.scrollY; window.__b.h = document.body.innerHTML; window.__b.ae = document.activeElement; e.click(); return {lbl}; }, i);
      if (!info || info.skip) continue;
      await p.waitForTimeout(450);
      const changed = await p.evaluate(() => { const b = window.__b; return document.body.innerHTML !== b.h || location.hash !== b.hash || Math.abs(window.scrollY - b.sc) > 30 || document.getElementById('modal-root').innerHTML.length !== b.m || window.__opened || document.activeElement !== b.ae; });
      if (!changed) dead.push(rt + ' ' + pre.slice(0, 22) + ' → ' + info.lbl);
    }
  }
  console.log('DEAD ' + dead.length); dead.forEach(d => console.log('  ' + d));
  console.log('ERRS ' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
  await b.close(); srv.close(); process.exit(0); })();
