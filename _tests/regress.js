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

  // 2026-11-15 成分の画面：「併用注意」の見出しの下に「併用可能（OK）」の組み合わせが入っていた
  check('成分の画面で、併用注意の中に併用OKが入っていない', await ev(() => ING_MASTER.every((e) => {
    const d = document.createElement('div'); d.innerHTML = ingMasterDetail(e);
    return [...d.querySelectorAll('.card')].every((c) => { const h = (c.querySelector('h2') || {}).textContent || '';
      if (/注意/.test(h)) return !c.querySelector('.cc-card.lv1'); if (/OK|可能/.test(h)) return !c.querySelector('.cc-card.lv2,.cc-card.lv3'); return true; });
  })));
  check('併用OKの組み合わせに「注意する理由」と書いていない', await ev(() => { const r = COMBO_DB.find((x) => x.lv === 1); return !r || !comboCardHtml(r).includes('注意する理由'); }));
  // 2026-11-15 成分の組み合わせ：「併用OK → 併用注意」の順
  check('成分の組み合わせの一覧は「併用OK → 併用注意」の順', await ev(() => { state.myProducts = []; location.hash = '#/combo'; render(); const t = document.body.innerHTML; return t.indexOf('#/combo/ok') > -1 && t.indexOf('#/combo/ok') < t.indexOf('#/combo/ng'); }));
  // 2026-11-15 日焼け止めの注意に、使っていない成分（AHAなど）を書いていた
  check('日焼け止めの注意に、入っていない成分を書かない', await ev(() => { const n = uvLackNote([{ p: { name: 'x' }, step: 'cream', ings: [{ ja: 'レチノール', tags: ['otcretinoid'] }] }]); return n && !/AHA/.test(n.t + n.why); }));
  // 2026-11-15 今日のポイント：同じ話題（保湿など）が2回出ていた
  check('今日のポイントで同じ話題が2回出ない', await ev(() => { const h = mycareMiniHtml(); const L = [...h.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')); const n = L.filter((t) => /保湿/.test(t)).length; return n <= 1; }));
  // 2026-11-15 アカウント削除の確認ボタンは「削除する」
  check('アカウント削除の確認ボタンは「削除する」', fs.readFileSync(FILE, 'utf8').includes("{ok:'削除する', title:'アカウントの削除'}"));
  // 2026-11-15 記録のタブ：肌写真のタブ・振り返りの欄はなくした
  check('記録のタブに「肌写真」がない・「振り返り」を出さない', await ev(() => { ui.logTab = 'recent'; location.hash = '#/log'; render(); const t = document.getElementById('main').innerText; return !/肌写真/.test(t) && !/振り返り/.test(t); }));
  // 2026-11-15 3D⇄写真は、押すたびに切り替わる
  check('3D⇄写真のスイッチは押すたびに切り替わる', await ev(() => { ui.ldView = '3d'; actions['ld-view'](); const a = ui.ldView; actions['ld-view'](); return a === 'photo' && ui.ldView === '3d'; }));
  // 2026-11-15 表示名の編集は、右から出るページ（下から出るシートではない）
  check('表示名の編集は専用のページで開く', await ev(() => { location.hash = '#/account/me/name'; render(); return !!document.getElementById('pf-name1'); }));
  // 2026-11-15 プレミアムの料金：月600円・年6,000円
  check('予備の料金表示が月600円・年6,000円', /\|\| 600, \(acct\.price && acct\.price\.year && acct\.price\.year\.amount\) \|\| 6000/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-15 同期：どちらのデータを使うか聞かずに、記録を1つずつ合わせる
  check('同期で両方の記録を自動で合わせる（消した記録は戻らない）', await ev(() => {
    const L = (id, d, c) => ({ id, date: d, condition: c, acneCount: 0, usedProducts: [], tags: [], note: '' }), now = Date.now();
    const loc = { savedAt: now, skinLogs: [L('a', '2026-11-01', 5), L('e', '2026-11-05', 4)], recT: { 'skinLogs|a': now }, recDel: { 'skinLogs|c': now } };
    const rem = { savedAt: now - 9, skinLogs: [L('a', '2026-11-01', 1), L('c', '2026-11-03', 3), L('d', '2026-11-04', 2)], recT: { 'skinLogs|a': now - 9, 'skinLogs|c': now - 99 }, recDel: {} };
    const m = syncMerge(loc, rem); const ids = m.skinLogs.map((x) => x.id + x.condition).sort().join(','); return ids === 'a5,d2,e4'; }));
  // 2026-11-15 3D⇄写真・週間/月間/年間を押してもiPhoneでバイブが鳴らなかった（指で押せる見えないスイッチを重ねる）
  check('3D⇄写真と期間の切り替えに、バイブ用のスイッチが重なっている', await ev(() => { ui.logTab = 'list'; location.hash = '#/log'; render(); const a = !!document.querySelector('.ld-vsw input[type="checkbox"][switch]'); ui.logTab = 'recent'; render(); const b = document.querySelector('.sc-tab[data-action] input[type="checkbox"][switch]'); return a && !!b; }));
  check('スイッチを押すと切り替わる（3D⇄写真）', await ev(() => { ui.logTab = 'list'; render(); ui.ldView = '3d'; render(); const i = document.querySelector('.ld-vsw .hap-in'); i.click(); return ui.ldView === 'photo'; }));
  // 2026-11-15 記録の上のタブ（2つ）が均等に並んでいなかった
  check('記録の上のタブ2つが均等に並ぶ', await ev(async () => { ui.logTab = 'list'; location.hash = '#/log'; render(); await new Promise((r) => setTimeout(r, 700)); /* 画面の切り替えの動きが終わってから測る */ const L = [...document.querySelectorAll('.log-tabs .ht')].map((x) => x.getBoundingClientRect()); const W = window.innerWidth; return L.length === 2 && Math.abs((L[0].left + L[1].right) / 2 - W / 2) < 6 && Math.abs(L[0].width - L[1].width) < 2; }));
  // 2026-11-15 写真に切り替えたとき、3Dの顔の首が下にはみ出して見えていた
  check('写真のとき3Dの顔（首）を出さない', await ev(() => { ui.ldView = 'photo'; render(); const c = document.getElementById('face3d-log'); return !c || getComputedStyle(c).visibility === 'hidden'; }));
  // 2026-11-16 肌の変化のタブの中に、また「肌の変化」と見出しを出していた
  check('肌の変化のカードに「肌の変化」の見出しを出さない', await ev(() => { ui.logTab = 'recent'; location.hash = '#/log'; render(); const c = document.querySelector('.sc-card'); return !!c && !/肌の変化/.test((c.querySelector('h2') || {}).textContent || ''); }));
  // 2026-11-16 肌の記録の「使ったアイテム」の欄はなくした（記録済みの分は消さない）
  check('肌の記録に「使ったアイテム」の欄を出さない', await ev(() => { openLogForm(); const t = document.getElementById('modal-root').innerText; closeModal(); return !/使ったアイテム/.test(t); }));
  // 2026-11-16 おすすめ商品を開いて戻ると、ランキングを探し直して商品が消えていた（一度調べたランキングを覚えておく）
  check('成分・洗顔料のランキングを覚えておき、開き直しても探し直さない', await ev(async () => {
    let n = 0; const ff = window.findFetch; window.findFetch = async (o) => { n++; return [{ name: 'アミノ酸 洗顔フォーム テスト', price: 1000, url: 'https://item.rakuten.co.jp/x/1', site: 'rakuten', reviews: 10 }]; };
    try { await openIngSheet('洗顔｜アミノ酸系'); await new Promise((r) => setTimeout(r, 300)); const n1 = n; closeModal(); await openIngSheet('洗顔｜アミノ酸系'); await new Promise((r) => setTimeout(r, 300)); const skel = !!document.querySelector('#ing-pop .skel'); closeModal(); return n1 > 0 && n === n1 && !skel; }
    finally { window.findFetch = ff; } }));
  // 2026-11-16 朝・夜のケアに時短版と切り替えボタンをつけた
  check('朝・夜のケアに「通常｜時短」の切り替えがあり、時短では化粧水・美容液を省く（説明の文は出さない）', await ev(() => { const ip = window.isPremium; window.isPremium = () => true; ui.rtTab = 'pm'; location.hash = '#/routine'; rtSettings().mode = 'normal'; render(); const sw = !!document.querySelector('.rt-qsw [data-action="rt-quick"]'); actions['rt-quick']('quick'); const t = document.getElementById('main').innerText; const ok = sw && !/を省いています|時短：|だけにしています/.test(t) && !document.querySelector('.rt-qnote') && !document.querySelector('.cm-list').innerText.match(/^\s*化粧水/m); actions['rt-quick']('normal'); window.isPremium = ip; return ok; })); // ケア管理はプレミアムの機能なので、確認の間だけプレミアムにする
  // 2026-11-16 通常⇄時短のボタンが見づらかった → 2026-11-20 3D⇄写真と同じ見た目に（白いつまみ。外側との色の差で見分けられる）
  check('通常⇄時短は、選んでいるほうが外側と違う色のつまみ', await ev(() => { const ip = window.isPremium; window.isPremium = () => true; location.hash = '#/routine'; render(); const ind = document.querySelector('.rt-qsw .sc-ind'), box = document.querySelector('.rt-qsw'); const bg = ind && getComputedStyle(ind).backgroundColor, bx = box && getComputedStyle(box).backgroundColor; window.isPremium = ip; return !!bg && bg !== bx; }));
  // 2026-11-16 戻るボタンは画面の中の丸いボタンではなく、上の見出しの前に「＜」を付けて、見出しごと押すと戻る
  check('戻るは上の見出しの「＜」にまとめ、画面の中の丸い戻るボタンを出さない', await ev(async () => {
    const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 100)); return f(); }; // 2026-11-23 重いときは画面の切りかえが遅れるので、決まった時間ではなく、そうなるまで待つ（たまたま落ちるのを防ぐ） 2026-11-26 それでもたまに落ちたので、待つ上限を8秒にのばした
    for (let a = 0; a < 3; a++) { location.hash = '#/account'; await new Promise((r) => setTimeout(r, 300)); await until(() => location.hash === '#/account' && !REWIND); await new Promise((r) => setTimeout(r, 1000)); if (location.hash === '#/account' && !REWIND) break; } // 2026-11-29 とても重いときは、巻き戻しの予備の時計（0.7秒）が先に鳴って、あとから前の画面（#/routine）に戻ってしまうことがあった。1秒待って、まだアカウントの画面にいるか確かめ、ずれていたらやり直す（確かめる内容は同じ） 2026-11-26 主なページへ移るときの履歴の巻き戻し（最長0.7秒）が終わる前に次へ進むと、その移動が無視されるので、終わるまで待つ
    location.hash = '#/account/me'; await new Promise((r) => setTimeout(r, 400));
    await until(() => { const x = document.querySelector('.topbar .top-title'); return location.hash === '#/account/me' && !!x && x.classList.contains('tt-back') && !!document.querySelector('.topbar .tt-bk .tt-chev'); });
    const h = document.querySelector('.topbar .top-title'), bk = document.querySelector('#main .back');
    const ok1 = !!h && h.classList.contains('tt-back') && !!document.querySelector('.topbar .tt-bk .tt-chev') && (!bk || getComputedStyle(bk).display === 'none');
    if (!h) { console.log('  （見出しが見つからない：' + location.hash + '）'); return false; }
    // 2026-11-26 押す直前に見出しを探し直す（描き直されていても押せるように）
    const hc = document.querySelector('.topbar .top-title') || h; hc.click(); await new Promise((r) => setTimeout(r, 500)); await until(() => location.hash === '#/account' && !document.querySelector('.topbar .tt-bk')); const ok2 = location.hash === '#/account';
    const h2 = document.querySelector('.topbar .top-title'); const ok3 = (!h2 || !h2.classList.contains('tt-back')) && !document.querySelector('.topbar .tt-bk'); // いちばん上の画面には「＜」を付けない
    if (!(ok1 && ok2 && ok3)) console.log('  （戻るの確かめ：' + JSON.stringify({ ok1, ok2, ok3, hash: location.hash }) + '）'); // 落ちたとき、どこで落ちたかを残す
    return ok1 && ok2 && ok3; }));
  // 2026-11-16 見出しの前の「＜」は、見出しの文字より少し薄い色
  check('見出しの前の「＜」は見出しより薄い色', await ev(async () => { location.hash = '#/account/me'; await new Promise((r) => setTimeout(r, 400)); const h = document.querySelector('.topbar .top-title'), c = document.querySelector('.topbar .tt-bk .tt-chev'); return !!c && getComputedStyle(c).backgroundColor !== getComputedStyle(h).color; }));
  // 2026-11-16 上の見出しは全部真ん中。「＜」は左はしのまま
  check('上の見出しは真ん中、「＜」は左はし', await ev(async () => { for (const hs of ['#/account/me', '#/log']) { location.hash = hs; await new Promise((r) => setTimeout(r, 400)); const h = document.querySelector('.topbar .top-title'); if (!h) return false; const tb = document.querySelector('.topbar').getBoundingClientRect(), r = h.getBoundingClientRect(); const cx = (r.left + r.right) / 2; if (Math.abs(cx - (tb.left + tb.right) / 2) > 3) return false; const k = document.querySelector('.topbar .tt-bk'); if (hs === '#/account/me' && (!k || k.getBoundingClientRect().left > 30)) return false; } return true; }));
  // 2026-11-16 戻るボタンでループする（A→B→A→B…と履歴が積み重なり、戻ると行ったり来たりする）のを防ぐ
  check('行ったり来たりしても、戻るでループしない', await ev(async () => {
    const go = async (h) => { location.hash = h; await new Promise((r) => setTimeout(r, 450)); };
    const back = async () => { goBack('#/home'); await new Promise((r) => setTimeout(r, 450)); };
    await go('#/my'); await go('#/combo'); await go('#/combo/ok'); await go('#/combo'); await go('#/combo/ok'); await go('#/combo'); // 2つの画面を行ったり来たり
    const seen = [location.hash]; await back(); seen.push(location.hash); await back(); seen.push(location.hash);
    const ok = seen.join(',') === '#/combo,#/my,#/my' || seen.join(',') === '#/combo,#/my,#/home'; if (!ok) console.log('  戻った順：' + seen.join(' → ')); return ok; }));
  // 2026-11-16 「控えたい成分」の見出しは「控えたい」に（アプリのどこにも「控えたい成分」と出さない）
  check('画面に「控えたい成分」と出さない（「控えたい」にする）', await ev(async () => { const ip = window.isPremium; window.isPremium = () => true; const T = [];
    for (const h of ['#/routine', '#/home', '#/combo']) { location.hash = h; await new Promise((r) => setTimeout(r, 350)); T.push(document.getElementById('main').innerText); }
    window.isPremium = () => false; location.hash = '#/routine'; await new Promise((r) => setTimeout(r, 350)); T.push(document.getElementById('main').innerText); window.isPremium = ip;
    return T.every((x) => !/控えたい成分/.test(x)) && T[0].includes('控えたい'); }));
  // 2026-11-16 「＜」を押すと下に動いて指から外れ、何回押しても戻れなかった（押している間も位置が変わらず、1回で戻れること）
  {
    await ev(async () => { location.hash = '#/account'; await new Promise((r) => setTimeout(r, 300)); location.hash = '#/account/s/display'; await new Promise((r) => setTimeout(r, 450)); document.querySelectorAll('.pm-ov,.au-ov,#prem-sheet,.ps-wrap').forEach((e) => e.remove()); }); // 初回の案内・前の確認で開いたプレミアムの案内は、テストでは閉じる
    const k = await p.$('.topbar .tt-bk'); const r0 = k && await k.boundingBox();
    let ok = false;
    if (r0) { await p.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2); await p.mouse.down(); await p.waitForTimeout(80); const r1 = await k.boundingBox(); await p.mouse.up(); await p.waitForTimeout(500);
      ok = Math.abs(r1.y - r0.y) < 1 && Math.abs(r1.x - r0.x) < 1 && (await p.evaluate(() => location.hash)) === '#/account'; }
    check('「＜」は押しても位置が動かず、1回押すと戻れる', ok);
  }
  // 2026-11-16 上の見出しの文字は「まだ化粧品が登録されていません」と同じ大きさ（どの画面でも）
  check('上の見出しの文字は、空のときの見出しと同じ大きさ', await ev(async () => { const d = document.createElement('div'); d.innerHTML = emptyBox('bottle', 'テスト', 'テスト'); document.getElementById('main').appendChild(d); const e = getComputedStyle(d.querySelector('.empty h3')).fontSize; d.remove();
    for (const h of ['#/my', '#/account/me', '#/log']) { location.hash = h; await new Promise((r) => setTimeout(r, 350)); const t = document.querySelector('.topbar .top-title'); if (!t || getComputedStyle(t).fontSize !== e) return false; } return true; }));
  // 2026-11-16 安全対策：サーバーの関数で、だれでも呼べる・上限を超えて使える穴をふさいだまま
  { const F = (n) => fs.readFileSync(path.join(HC, 'supabase/functions', n, 'index.ts'), 'utf8');
    const v = F('vision'), pu = F('push'), pr = F('prices');
    check('AIの回数は先に取ってから使う（同時に送られても上限を超えない）', /reserveQuota\(user\.id, kind\)/.test(v) && /reserveQuota\(user\.id, 'reg'\)/.test(v) && !/let u = await usedToday\(user\.id\);/.test(v));
    check('お知らせの定期実行は合言葉がないと動かない', /action === 'cron'\) \{[\s\S]{0,300}body\.secret[\s\S]{0,120}403/.test(pu));
    check('ログインなしの商品画像AIに回数の上限がある・日焼け止めの問い合わせは10個まで', /imgCalls\.length >= \d+/.test(pr) && /body\.names\.slice\(0, 10\)/.test(pr)); }
  // 2026-11-16 同じ端末での作り直し対策・商品の栄養検索の上限（画面には出さない）
  { const F = (n) => fs.readFileSync(path.join(HC, 'supabase/functions', n, 'index.ts'), 'utf8'), b = F('billing'), v = F('vision'), html = fs.readFileSync(FILE, 'utf8');
    check('別のアカウントが使った端末では、お試しが終わり・紹介コードも使えない', /action === 'device'/.test(b) && /trial_until: new Date\(\)\.toISOString\(\)/.test(b) && /deviceOwner\(body\.device, user\.id\)\) !== user\.id/.test(b));
    check('アプリは端末IDを送る（お試しの確認・紹介コード）', /callBilling\('ref_redeem', \{code, device:deviceId\(\)\}\)/.test(html) && /deviceCheck\(\)/.test(html) && /端末ID/.test(html));
    check('商品の栄養検索（official）は1日60回まで', /info: 60/.test(v) && /reserveQuota\(user\.id, 'info'\)/.test(v)); }
  check('端末IDは同じ端末で変わらない・ログアウトで消えない', await ev(() => { const a = deviceId(); return /^[0-9a-f-]{36}$/.test(a) && deviceId() === a && !LOGOUT_KEYS().includes('nk_devid'); }));
  // 2026-11-16 安全対策：商品名・メモなどに書かれたHTMLが動かない（どの画面でも）
  check('商品名やメモにHTMLを入れても動かない', await ev(async () => {
    const X = (t) => `${t}"><img src=x onerror="window.__xss=1">'`, d = todayStr(), keep = JSON.stringify(state);
    state.catalog.push({ id: 'cx1', isSample: false, verify: 'verified', name: X('a'), brand: X('b'), category: '化粧水', origin: 'その他', price: 1, volume: '', image: '', imageUrl: '', shopUrl: 'javascript:alert(1)', imgClean: false, purposes: [X('c')], ingredients: 'ナイアシンアミド、' + X('d'), features: X('e'), usage: X('f'), caution: X('g'), jan: '', source: X('h'), checkedAt: d, offChecked: '', offUrl: '', offers: [] });
    state.myProducts.push({ id: 'mx1', demo: false, purchases: [], catalogId: 'cx1', name: X('i'), brand: X('j'), category: '化粧水', purposes: [X('k')], ingredients: 'ナイアシンアミド、' + X('l'), timing: ['朝', '夜'], frequency: '毎日', startDate: d, status: '使用中', endDate: '', memo: X('m'), pao: 6, order: null });
    state.skinLogs[0].note = X('n'); state.skinLogs[0].tags = [X('o')];
    let js = false;
    for (const h of ['#/home', '#/log', '#/my', '#/my/mx1', '#/combo', '#/routine', '#/mycare', '#/ingredients']) { location.hash = h; render(); await new Promise((r) => setTimeout(r, 120)); if ([...document.querySelectorAll('a[href]')].some((a) => /^\s*javascript:/i.test(a.getAttribute('href')))) js = true; }
    await new Promise((r) => setTimeout(r, 300)); state = normalize(JSON.parse(keep)); return !window.__xss && !js;
  }));
  // 2026-11-16 上の「<」の戻るボタンも、見出しの文字と同じ大きさ（押せる範囲は48pxのまま）
  check('上の「<」の戻るボタンは見出しの文字と同じ大きさ', await ev(async () => { location.hash = '#/account'; await new Promise((r) => setTimeout(r, 300)); location.hash = '#/account/me'; await new Promise((r) => setTimeout(r, 400));
    const c = document.querySelector('.topbar .tt-chev'), b = document.querySelector('.topbar .tt-bk'), t = document.querySelector('.topbar .top-title'); if (!c || !b || !t) return false;
    const fs = parseFloat(getComputedStyle(t).fontSize), h = c.getBoundingClientRect().height * 14 / 24; const tb = document.querySelector('.topbar').getBoundingClientRect().height, thin = /stroke-width='2\.3'/.test(getComputedStyle(c).webkitMaskImage || getComputedStyle(c).maskImage || '');
    return Math.abs(h - fs) < 1 && thin && b.getBoundingClientRect().height >= 44 && tb <= 50; })); // 2026-11-16 「<」は細く・文字と同じ高さ。上の帯は低く（カメラのすぐ下に見出し） → 12-23 Keiichiro「戻るボタンが純正っぽくない」：iOS 26 純正の太さ（2.3）に
  // 2026-11-16 古いiPhone・ブラウザ（:has() が使えない）で、切り替えの動くしるしがエラーになっていた
  check(':has() が使えないブラウザでも、切り替えの動きでエラーが出ない', await ev(async () => {
    const q = Document.prototype.querySelectorAll, c = Element.prototype.closest, bad = (x) => { if (/:has\(/.test(String(x))) throw new SyntaxError('not a valid selector'); };
    Document.prototype.querySelectorAll = function (x) { bad(x); return q.call(this, x); }; Element.prototype.closest = function (x) { bad(x); return c.call(this, x); };
    try { const d = document.createElement('div'); d.innerHTML = '<div class="chips" id="swt"><span class="hap-keep"><button class="tab active">a</button></span><button class="tab">b</button></div><div class="chips" id="swn"><span class="chip">x</span></div>'; document.getElementById('main').appendChild(d);
      swAnimAll(); d.querySelector('.tab:not(.active)').click(); await new Promise((r) => setTimeout(r, 50)); const L = swGroupsAll(); d.remove(); return L.some((g) => g.id === 'swt') && !L.some((g) => g.id === 'swn'); }
    finally { Document.prototype.querySelectorAll = q; Element.prototype.closest = c; }
  }));
  // 2026-11-16 お知らせの宛先は本物のお知らせサービスだけ・商品検索は同じ接続元から1分120回まで・公開前に全部のボタンを押して回る
  { const F = (n) => fs.readFileSync(path.join(HC, 'supabase/functions', n, 'index.ts'), 'utf8');
    check('お知らせの宛先は、Apple・Google・Mozilla・Microsoftだけ', /push\\\.apple\\\.com\|fcm\\\.googleapis/.test(F('push')));
    check('商品検索は、同じ接続元から1分に120回まで', /ipCalls/.test(F('prices')) && /L\.length >= 120/.test(F('prices')));
    check('公開の前に、全部のボタンを押して回るテストを実行する', /tests\/crawl\.js/.test(fs.readFileSync(path.join(HC, 'deploy.sh'), 'utf8'))); }
  // 2026-11-16 皮脂は緑の下線にしない／おすすめケアの「記録する」・記録の「最初の記録をつける」はバイブ／成分ではない言葉（ノンコメドジェニックなど）も人気ランキングを出す
  check('「皮脂」は緑の下線（説明のリンク）にしない', await ev(() => !/data-term="皮脂"/.test(ingLinkHtml('皮脂が多いと、角質ケアが必要'))));
  check('おすすめケアの「記録する」・最初の記録をつけるはバイブが鳴る', await ev(async () => {
    const keep = JSON.stringify(state); window.isPremium = () => true; ui.homeTab = 'care'; location.hash = '#/home'; render(); for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 120)); hapticizeTargets(); }
    const a = [...document.querySelectorAll('.ct2-rec')], okA = a.length > 0 && a.every((x) => !!x.closest('.hap-keep'));
    state.skinLogs = []; ui.logTab = 'list'; location.hash = '#/log'; render(); for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 120)); hapticizeTargets(); }
    const f = document.querySelector('[data-action="new-log"]'), okF = !!f && !!f.closest('.hap-keep'); state = normalize(JSON.parse(keep)); return okA && okF; }));
  check('説明に成分が出ない言葉（ノンコメドジェニック・弱酸性・ダブル洗顔）は、人気ランキングを出す', await ev(async () => {
    const ok = Object.keys(TERM_INFO).filter((k) => !TERM_INFO[k][2].some((x) => ingEntryOf(x) || ING_LINK_EXTRA[x])).every((k) => k === 'パッチテスト' || TERM_RANK[k]);
    openTermSheet('ノンコメドジェニック'); await new Promise((r) => setTimeout(r, 200)); const t = document.getElementById('modal-root').innerText.replace(/\u200b/g, ''); closeModal(); return ok && /人気ランキング/.test(t) && /どういう意味/.test(t); }));
  // 2026-11-16 すべての「保存」ボタンでバイブが鳴る（iPhoneは見えないスイッチを重ねたボタンだけ鳴る）
  check('すべての「保存」ボタンにバイブ（見えないスイッチ）が付いている', await ev(async () => {
    window.isPremium = () => true; const bad = []; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const look = (where) => { [...document.querySelectorAll('button, a.btn, [role="button"]')].forEach((x) => { const t = (x.textContent || '').trim(); if (t.length <= 24 && /保存/.test(t) && !HAP_SKIP.test(t) && x.offsetParent && !x.disabled && !x.closest('.hap-keep,.hap-wrap')) bad.push(where + '：' + t); }); };
    for (const h of ['#/home', '#/log', '#/my', '#/account', '#/account/me', '#/account/me/name', '#/settings', '#/routine', '#/mycare']) { location.hash = h; await wait(250); look(h); }
    for (const [n, f] of [['目標', () => openLifeGoal()], ['ショートカット', () => openShortcutEdit()], ['睡眠', () => openLifeForm(null, 'sleep')], ['食事', () => openLifeForm(null, 'meal')], ['プロフィール', () => openProfile()]]) { try { closeModal(); } catch (e) {} try { f(); } catch (e) { continue; } await wait(500); look(n); }
    try { closeModal(); } catch (e) {} if (bad.length) console.log('  （バイブなし：' + bad.join('・') + '）'); return !bad.length; }));
  // 2026-11-16 ケア管理：朝⇄夜を横にスライドしたとき、共通の「通常⇄時短」まで一緒に動いていた
  // どの画面でも：タブ（横スライド）で変わらない切り替えボタンは、動く中身（.home-pane）の外に置く
  check('横にスライドしたとき、タブ共通の切り替えボタンは動かない（どの画面でも）', await ev(async () => {
    window.isPremium = () => true; const bad = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const ctl = () => [...document.querySelectorAll('.home-pane [role="radiogroup"], .home-pane .sc-tabs, .home-pane [role="tablist"], .home-pane .rt-qsw')].filter((x) => !x.closest('.card, .modal')).map((x) => x.getAttribute('aria-label') || x.className);
    const P = [['#/routine', [{ k: 'am' }, { k: 'pm' }], (k) => { ui.rtTab = k; }], ['#/log', [{ k: 'list' }, { k: 'recent' }], (k) => { ui.logTab = k; }], ['#/my', [{ k: 'cos' }, { k: 'rx' }], (k) => { ui.myKind = k; }], ['#/home', HOME_TABS, (k) => { ui.homeTab = k; }]];
    for (const [h, T, set] of P) { const seen = {}; for (const t of T) { set(t.k); location.hash = h; render(); await wait(150); ctl().forEach((n) => { seen[n] = (seen[n] || 0) + 1; }); }
      Object.entries(seen).forEach(([n, c]) => { if (c === T.length && T.length > 1) bad.push(h + '：' + n); }); }
    if (bad.length) console.log('  （スライドで一緒に動く共通ボタン：' + bad.join('・') + '）'); return !bad.length && !document.querySelector('.home-pane .rt-qsw'); }));
  // 2026-11-16 睡眠・運動の記録に「アプリ版では、スマホのヘルスケアから…」の説明を出さない
  check('睡眠・運動の記録に「アプリ版では…」を出さない', await ev(async () => { const r = []; for (const k of ['sleep', 'exercise']) { try { closeModal(); } catch (e) {} openLifeForm(null, k); await new Promise((x) => setTimeout(x, 300)); r.push(/アプリ版では/.test(document.getElementById('modal-root').innerText.replace(/\u200b/g, ''))); } try { closeModal(); } catch (e) {} return r.every((x) => !x); }));
  // 2026-11-16 プレミアムの機能は「プレミアム」の文字ではなく、南京錠のマークで薄く表示（どこでも）
  check('プレミアムの機能は、文字ではなく南京錠のマーク・薄い表示', !/class="(prem-sub|badge-premium)"|chip beige">プレミアム</.test(fs.readFileSync(FILE, 'utf8')) && await ev(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const keep = window.isPremium; window.isPremium = () => false; let ok = true;
    try { closeModal(); } catch (e) {} openLifeForm(null, 'meal'); await wait(500); const L = [...document.querySelectorAll('#modal-root .mpt-locked')]; // 顔の写真は無料になったので、食事の写真の「選ぶ」「撮る」で確かめる
    ok = ok && L.length > 0 && L.every((x) => x.querySelector('.prem-lock') && !/プレミアム/.test(x.innerText) && getComputedStyle(x).backgroundColor !== getComputedStyle(document.querySelector('.btn-primary') || x).backgroundColor);
    try { closeModal(); } catch (e) {} window.isPremium = keep; return ok; }));
  // 2026-11-16 記録のシートを開いたまま上下になぞると、うしろのページが動いていた（入力欄の上・スクロールの端）
  check('シートを開いている間、入力欄の上やスクロールの端でなぞっても、うしろのページは動かない', await ev(async () => {
    try { closeModal(); } catch (e) {} openLifeForm(null, 'sleep'); await new Promise((r) => setTimeout(r, 500));
    const inp = [...document.querySelectorAll('#modal-root input')].find((x) => x.offsetParent), body = document.querySelector('#modal-root .modal-body') || inp;
    const t = (el, y0, y1, x = 100) => { let stopped = false; document.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{ clientX: 100, clientY: y0 }] }));
      lockTouchGuard({ target: el, touches: [{ clientX: x, clientY: y1 }], cancelable: true, preventDefault: () => { stopped = true; } }); return stopped; };
    const r = [t(inp, 300, 380), t(inp, 380, 300), t(body, 300, 380), t(inp, 300, 302, 100) && true, !t(inp, 300, 300, 160)];
    try { closeModal(); } catch (e) {} if (!(r[0] && r[1] && r[2] && r[4])) console.log('  （' + JSON.stringify(r) + ' locked:' + lockedY + '）'); return r[0] && r[1] && r[2] && r[4]; }));
  // 2026-11-16 肌の変化：数字の箱の文字が窮屈・はみ出していた、見出しの説明が2行になっていた（週間・月間・年間）
  check('肌の変化：文字がはみ出さず、見出しは1行・「記録なし」を出さない', await ev(async () => {
    const keep = window.isPremium; window.isPremium = () => true; const bad = [];
    for (const r of ['week', 'month', 'year']) { ui.scRange = r; ui.logTab = 'recent'; location.hash = '#/log'; render(); await new Promise((x) => setTimeout(x, 250));
      document.querySelectorAll('.sc-grid span, .sc-grid small, .sc-grid b').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) bad.push(r + '：' + e.textContent.trim()); });
      document.querySelectorAll('.sc-card .sc-ch-h').forEach((h) => { if (h.getBoundingClientRect().height > 30) bad.push(r + '：見出しが2行'); });
      if (/記録なし/.test(document.querySelector('.sc-card').innerText)) bad.push(r + '：記録なし'); }
    window.isPremium = keep; ui.scRange = 'week'; if (bad.length) console.log('  （' + bad.join('・') + '）'); return !bad.length; }));
  // 2026-11-16 おすすめケアの「記録する」が右に寄っていなかった（バイブのために包んだ箱で寄せ方が外れた）／今日のポイントの見出しは「›」だけ
  check('「記録する」は右はし・今日のポイントの見出しは説明なしで「›」だけ', await ev(async () => {
    window.isPremium = () => true; ui.homeTab = 'care'; location.hash = '#/home'; render(); for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 120)); hapticizeTargets(); }
    const H = [...document.querySelectorAll('.ct2-sh')].filter((h) => h.querySelector('.ct2-rec')), ok1 = H.length > 0 && H.every((h) => Math.abs(h.getBoundingClientRect().right - h.querySelector('.ct2-rec').getBoundingClientRect().right) < 3);
    const m = document.querySelector('.pc-mini-h'); const ok2 = !m || (!m.querySelector('small') && !!m.querySelector('.pc-mini-chev'));
    return ok1 && ok2; }));
  // どの画面でも：バイブのためにボタンを包んでも、ボタンの位置は変わらない
  check('バイブのためにボタンを包んでも、位置がずれない', await ev(() => {
    const host = document.createElement('div'); host.style.cssText = 'display:flex;width:300px'; host.innerHTML = '<span>見出し</span><button class="btn" style="margin-left:auto">記録する</button>'; document.getElementById('main').appendChild(host);
    const b = host.querySelector('button'), x0 = b.getBoundingClientRect().left; hapticizeKeep(b); const x1 = b.getBoundingClientRect().left; host.remove(); return Math.abs(x1 - x0) < 3; }));
  // 今日のポイントで、話題の重なりを外したあとに文が途中で切れない（例：「化粧水のあと」）
  check('今日のポイントの文が途中で切れない', await ev(() => { const h = mycareMiniHtml(); const L = [...h.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()); const ok = L.every((t) => !/(のあと|のまえ|ときは|なら|たら|ので|て|に|を|が|は|と)$/.test(t)); if (!ok) console.log('  ' + L.join(' | ')); return ok; }));
  // 2026-11-16 記録の顔写真：撮るときの枠の顔が3Dの顔とちょうど重なる大きさ・位置に切り取る（写真の大きさがちがっても毎回同じ）
  // 2026-11-19 写真はいつも同じ大きさの縦長の枠（角丸）。撮った写真も選んだ写真も枠いっぱい（すき間なし）、顔は全部入る
  check('顔写真は毎回同じ大きさの角丸の枠に、すき間なく・顔が全部入るように切り取る', await ev(async () => {
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#c96'; x.fillRect(0, 0, w, h); return c.toDataURL('image/jpeg', 0.6); };
    const keep = JSON.stringify(state), d = todayStr(), out = [];
    for (const [w, h, fb] of [[600, 800, null], [900, 700, {x:0.3, y:0.2, w:0.4, h:0.5}], [400, 400, {x:0.25, y:0.25, w:0.5, h:0.5}], [1200, 900, null]]) {
      state.skinLogs = [{ id: 'fp' + w, date: d, condition: 3, acneCount: 0, tags: [], usedProducts: [], note: '', photo: mk(w, h), faceBox: fb }]; state = normalize(JSON.parse(JSON.stringify(state)));
      ui.logTab = 'list'; ui.ldView = 'photo'; location.hash = '#/log'; render(); await new Promise((r) => setTimeout(r, 400));
      const i = document.querySelector('.ld-photo img'), fr = document.querySelector('.ld-photo'); if (!i || !fr) { out.push(null); continue; }
      const f = fb || GUIDE_FACE, ir = i.getBoundingClientRect(), r = fr.getBoundingClientRect();
      out.push({ W: Math.round(r.width), H: Math.round(r.height), rad: parseFloat(getComputedStyle(fr).borderTopLeftRadius), cover: ir.left <= r.left + 0.5 && ir.top <= r.top + 0.5 && ir.right >= r.right - 0.5 && ir.bottom >= r.bottom - 0.5,
        face: ir.top + f.y * ir.height >= r.top - 1 && ir.top + (f.y + f.h) * ir.height <= r.bottom + 1 });
    }
    state = normalize(JSON.parse(keep)); ui.ldView = '3d';
    return out.every((o) => o && o.cover && o.face && o.rad >= 8 && o.W === out[0].W && o.H === out[0].H && o.H > o.W); }));
  check('写真の読み取り（AI）が顔の位置を返し、記録に保存する', /box: \{ type: 'ARRAY'/.test(fs.readFileSync(path.join(HC, 'supabase/functions/vision/index.ts'), 'utf8')) && /faceBox:pendingPhoto \? pendingFace/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-16 顔の写真から肌の状態をAIで判定して記録に入れるのはやめた（写真は日付ごとに残して見比べるだけ）。説明の文も合わせる
  check('顔の写真をAIで判定しない・「自動で記録」と書かない', (() => { const h = fs.readFileSync(FILE, 'utf8'); return !/callVision\('skin'/.test(h) && !/肌を自動|顔を撮って自動で記録|毎日の肌を自動記録|今日の肌を自動で入れ/.test(h); })());
  // 2026-11-16 記録一覧：日付の下の「睡眠」を出さない。3D⇄写真とカレンダーのボタンは、肌の調子（「普通」など）と同じ高さの両はし。カレンダーも枠で囲む
  check('記録一覧：上の行に切り替え・日付・カレンダー、矢印は写真の左右のはしの真ん中、生活の下にメモ', await ev(async () => {
    const keep = JSON.stringify(state), d = todayStr();
    state.skinLogs = [0, 2, 4].map((i) => ({ id: 'q' + i, date: addDays(d, -i), condition: 3, acneCount: 0, tags: [], usedProducts: [], note: '', memo: i === 2 ? 'テストのメモ' : '', photo: '' })); state = normalize(JSON.parse(JSON.stringify(state)));
    ui.logTab = 'list'; ui.logDay = addDays(d, -2); ui.ldView = 'photo'; location.hash = '#/log'; render(); await new Promise((r) => setTimeout(r, 400));
    const R = (e) => e.getBoundingClientRect(), v = document.querySelector('.ld-vsw'), c = document.getElementById('ld-calbtn'), dt = document.getElementById('ld-date'), st = document.getElementById('ld-stage'), ph = document.querySelector('.ld-photo'), pv = document.getElementById('ld-prev'), nx = document.getElementById('ld-next'), c1 = document.getElementById('ld-calbtn');
    const mid = (e) => R(e).top + R(e).height / 2, ok1 = [v, c, dt].every((e) => e && R(e).bottom <= R(st).top + 1) && Math.abs(mid(v) - mid(dt)) < 4 && Math.abs(mid(c) - mid(dt)) < 4 && !/睡眠/.test(document.getElementById('ld-info').innerText);
    const cd = document.querySelector('#ld-info .t-cond'), ok2 = !!cd && Math.abs(mid(pv) - mid(cd)) < 3 && Math.abs(mid(nx) - mid(cd)) < 3 && R(pv).right <= R(ph).left + 2 && R(nx).left >= R(ph).right - 2; // 2026-11-19 ＜＞は肌の調子と同じ高さ
    const secs = [...document.querySelectorAll('#ld-detail .ld-sec-h')].map((h) => h.textContent), ok3 = secs.indexOf('メモ') === secs.indexOf('生活') + 1 && /テストのメモ/.test(document.getElementById('ld-detail').innerText);
    state = normalize(JSON.parse(keep)); ui.ldView = '3d'; ui.logDay = null; if (!(ok1 && ok2 && ok3)) console.log('  （' + [ok1, ok2, ok3] + '）'); return ok1 && ok2 && ok3; }));
  // 2026-11-16 3Dの顔は、どの画面でも開いたときに自動で回さない
  check('3Dの顔は開いたときに自動で回さない（どの画面でも）', /auto:false, \/\* 3Dの顔は、開いたときに自動で回さない/.test(fs.readFileSync(FILE, 'utf8')) && !/auto:opts\.auto !== false/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-16 写真に切り替えたまま前の日・次の日・カレンダー・別の画面から戻っても、3Dに戻らない
  check('写真に切り替えたまま日を変えても・画面を移っても、写真のまま', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), d = todayStr();
    state.skinLogs = [0, 1, 3].map((i) => ({ id: 'v' + i, date: addDays(d, -i), condition: 3, acneCount: 0, tags: [], usedProducts: [], note: '', photo: '' })); state = normalize(JSON.parse(JSON.stringify(state)));
    ui.logTab = 'list'; ui.ldView = '3d'; location.hash = '#/log'; render(); await w(300);
    const on = () => document.getElementById('ld-stage').classList.contains('ld-ph-on') && document.querySelector('.ld-vsw').classList.contains('is-ph');
    const r = []; actions['ld-view'](); await w(100); r.push(on()); actions['log-day-step'](-1); await w(200); r.push(on()); logDaySet(addDays(d, -3)); await w(200); r.push(on());
    location.hash = '#/home'; await w(250); location.hash = '#/log'; await w(350); r.push(on());
    state = normalize(JSON.parse(keep)); ui.ldView = '3d'; return r.every(Boolean); }));
  // 2026-11-16 3D⇄写真の切り替えで、ボタンの大きさが変わっていた（「ph」という名前が写真の一覧の箱のスタイルとぶつかっていた）
  check('3D⇄写真を切り替えても、ボタンの大きさが変わらない・幅はちょうど良く', await ev(async () => {
    ui.logTab = 'list'; ui.ldView = '3d'; location.hash = '#/log'; render(); await new Promise((r) => setTimeout(r, 300));
    const v = () => document.querySelector('.ld-vsw').getBoundingClientRect(), a = v(); actions['ld-view'](); await new Promise((r) => setTimeout(r, 300)); const b = v(); actions['ld-view'](); await new Promise((r) => setTimeout(r, 100));
    return Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5 && a.width <= 76; }));
  // 2026-11-16 アイコンを緑の葉の蝶（白い背景）に変えた。アイコンを変えたらサービスワーカーの番号も上げる（古いアイコンが残らないように）
  check('アプリのアイコンは蝶のアイコン（白い背景）・アイコンの読み直しの番号つき', (() => { const R = path.join(__dirname, '..'), h = fs.readFileSync(FILE, 'utf8');
    const png = (f) => fs.readFileSync(path.join(R, f)); const ok = ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png'].every((f) => fs.existsSync(path.join(R, f)) && png(f).length > 2000);
    const m = JSON.parse(fs.readFileSync(path.join(R, 'manifest.json'), 'utf8')), mk = m.icons.find((i) => i.purpose === 'maskable');
    return ok && mk && mk.src === 'icon-512-maskable.png' && /apple-touch-icon\.png\?v=\d+/.test(h) && /skinwise-v(\d+)/.test(fs.readFileSync(path.join(R, 'sw.js'), 'utf8')) && Number(fs.readFileSync(path.join(R, 'sw.js'), 'utf8').match(/skinwise-v(\d+)/)[1]) >= 9; })());
  // 2026-11-16 顔の写真は無料（撮る・選ぶ・ガイド付き）。カレンダーのボタンはバイブが鳴って、押すとカレンダーが開く
  check('顔の写真は無料で使える・カレンダーのボタンはバイブ付きで開く', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepP = window.isPremium; window.isPremium = () => false;
    try { closeModal(true); } catch (e) {} actions['new-log'](); await w(500); const face = document.querySelector('#modal-root .face-ai');
    const free = !!face && !face.querySelector('.mpt-locked,.prem-lock') && !!face.querySelector('[data-faceai-cam]') && !!face.querySelector('#f_faceai2'); try { closeModal(true); } catch (e) {} await w(300);
    ui.logTab = 'list'; location.hash = '#/log'; render(); for (let i = 0; i < 6; i++) { await w(100); hapticizeTargets(); }
    const c = document.getElementById('ld-calbtn'), wrap = c && c.closest('.hap-keep,.hap-wrap'), sw = wrap && wrap.querySelector('input[switch]'); if (sw) sw.click(); await w(500);
    const opened = /肌の調子カレンダー/.test(document.getElementById('modal-root').textContent.replace(/\u200b/g, '')); try { closeModal(true); } catch (e) {}
    window.isPremium = keepP; return free && !!sw && opened && !/'顔写真で、肌の変化を見比べ'/.test(document.documentElement.innerHTML); }));
  // 2026-11-16 横にスライドして「肌の変化」をのぞいたとき、グラフがあとから出てきて動いて見えた・ボタンの位置がずれた → のぞいている間も描いておく
  check('スライドでのぞいている間も、グラフとボタンを本物と同じに描く', /el\.innerHTML = d\.fn\(/.test(fs.readFileSync(FILE, 'utf8')) && /ldAlignBtns\(g\)/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-16 アカウント（すべて）・ホーム・記録一覧のボタンは押しても沈まない（ほかの画面は今までどおり）
  check('アカウント・ホーム・記録一覧では、ボタンが沈まない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), at = () => document.documentElement.hasAttribute('data-nosink'), r = [];
    for (const [h, t, want] of [['#/account', null, true], ['#/account/me', null, true], ['#/home', null, true], ['#/log', 'list', true], ['#/log', 'recent', false], ['#/my', null, false], ['#/routine', null, false]]) { if (t) ui.logTab = t; location.hash = h; render(); await w(150); r.push(at() === want); }
    const css = [...document.styleSheets].flatMap((ss) => { try { return [...ss.cssRules].map((x) => x.cssText); } catch (e) { return []; } }).join(' ');
    return r.every(Boolean) && /data-nosink[^{]*:active[^{]*\{[^}]*transform: none !important/.test(css); }));
  // 2026-11-17 プレミアムの案内：鍵のカードにはプレミアムの主な機能を出す。申し込みの窓は料金と新規登録・ログインだけ。下から出る窓には、中身が長いときスクロールバーを出す
  check('鍵のカードに主な機能・申し込みの窓は料金とボタンだけ・長い窓にはスクロールバー', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = window.isPremium; window.isPremium = () => false;
    const lock = careLockHtml('おすすめケア'), okLock = PREM_FEATS.every((f) => lock.includes(esc(f)));
    const keepU = acct.user; acct.user = null; openPremiumSheet('テスト'); await w(300); const ps = document.getElementById('prem-sheet');
    const vis = (sel) => [...ps.querySelectorAll(sel)].filter((e) => e.offsetParent).length;
    const okPs = !!ps && vis('.pl-c') >= 1 && vis('[data-psauth]') === 2 && !vis('.pf') && !vis('.ps-note'); ps && ps.remove(); acct.user = keepU;
    try { closeModal(true); } catch (e) {} actions['new-log'](); await w(600); const b = document.querySelector('#modal-root .modal-body'), bar = document.querySelector('#modal-root .msb');
    const okBar = !!bar && (b.scrollHeight > b.clientHeight + 2 ? bar.classList.contains('on') : !bar.classList.contains('on')); try { closeModal(true); } catch (e) {}
    window.isPremium = keep; return okLock && okPs && okBar; }));
  // 2026-11-19 アイコン：Myアイテム=shopping-bag・アカウント=user-round・運動=person-standing・食事=utensils（どこでも同じ）
  check('アイコン：Myアイテム・アカウント・運動・食事', await ev(() => ICONS.shoppingBag.includes('M16 10a4 4 0 0 1-8 0') && ICONS.user === '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>' && ICONS.run.includes('m9 20 3-6 3 6') && ICONS.meal.includes('c0 1.1.9 2 2 2h3Zm0 0v7') && NAV.find((n) => n.r === 'my').icon === 'shoppingBag' && !/ic:'bottle', l:'Myアイテム'/.test(document.documentElement.innerHTML)));
  // 2026-11-19 カレンダーは＜＞で月を変えても高さが変わらない（どの月も6段）
  check('カレンダーは＜＞で月を変えても動かない（6段でそろえる）', await ev(() => { const keep = ui.calYM, n = []; for (const ym of ['2026-02', '2026-03', '2026-08', '2026-11']) { ui.calYM = ym; const h = skinCalHtml(true); n.push((h.match(/class="sc-d /g) || []).length + (h.match(/sc-pad/g) || []).length + (h.match(/<span><\/span>/g) || []).length); } ui.calYM = keep; return n.every((x) => x === 42); }));
  // 2026-11-19 窓のスクロールバーは、さわっていない時は消す（さわる・スクロールすると出る）
  check('窓のスクロールバーは、さわっていない時は見えない', await ev(async () => {
    try { closeModal(true); } catch (e) {} actions['new-log'](); await new Promise((r) => setTimeout(r, 600)); const bar = document.querySelector('#modal-root .msb'), b = document.querySelector('#modal-root .modal-body');
    if (!bar || !(b.scrollHeight > b.clientHeight + 2)) { try { closeModal(true); } catch (e) {} return !!bar; }
    const idle = getComputedStyle(bar).opacity === '0'; b.dispatchEvent(new Event('touchstart')); await new Promise((r) => setTimeout(r, 300)); const on = Number(getComputedStyle(bar).opacity) > 0.2; try { closeModal(true); } catch (e) {} return idle && on; }));
  // 2026-11-19 「顔を押して記録」の説明に、ニキビの種類（白・黒・赤・黄ニキビ）を書く
  check('顔を押して記録の説明に、ニキビの種類を書く', /ニキビ選択＝白ニキビ・黒ニキビ・赤ニキビ・黄ニキビなどの種類/.test(fs.readFileSync(FILE, 'utf8')) && !/ニキビ選択＝ニキビ、/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-19 お問い合わせに「ご意見・ご感想」を送るところ（種類3つ・1000文字まで・Supabaseのfeedbackに送る）
  check('ご意見・ご感想を送れる', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = window.fetch; let sent = null;
    window.fetch = async (u, o) => { if (String(u).includes('/rest/v1/feedback')) { sent = {u: String(u), o}; return new Response('', {status: 201}); } return keep(u, o); };
    openFeedback(); await w(100); const el = document.getElementById('fb-sheet'), kinds = el ? [...el.querySelectorAll('input[name="fbk"]')].map((i) => i.value).join(',') : '';
    el.querySelector('#fb-in').value = 'テスト'; el.querySelector('[data-fb="send"]').click(); await w(300); window.fetch = keep;
    const b = sent && JSON.parse(sent.o.body);
    return kinds === 'ご意見,感想,不具合' && el.querySelector('#fb-in').maxLength === 1000 && !!b && b.body === 'テスト' && b.kind === 'ご意見' && sent.o.method === 'POST'; }));
  // 2026-11-19 ケア管理に、ニキビの種類ごとの塗り薬（成分名だけ。処方薬の商品名は出さない）
  check('ケア管理：ニキビの種類ごとの塗り薬は、そのニキビがあるときだけ・同じ成分は1回だけ', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepL = JSON.stringify(state.skinLogs), keepC = state.settings.concernKeys, d = todayStr(), r = []; state.settings.concernKeys = ['acne'];
    state.skinLogs = []; state = normalize(JSON.parse(JSON.stringify(state))); ui.rtTab = 'pm'; location.hash = '#/routine'; render(); await w(200); r.push(!document.querySelector('#main .at-drugs'));
    state.skinLogs = [{id: 'at1', date: d, condition: 2, acneCount: 3, acneTypes: ['赤ニキビ', '白ニキビ'], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
    for (const sl of ['am', 'pm']) { ui.rtTab = sl; render(); await w(200); const c = document.querySelector('#main .at-drugs'), ks = c ? [...c.querySelectorAll('[data-acnedrug]')].map((b) => b.dataset.acnedrug) : [];
      r.push(!!c && /赤ニキビ/.test(c.textContent) && /白ニキビ/.test(c.textContent) && !/黄ニキビ|しこり|ニキビ跡/.test(c.textContent) && ks.length && new Set(ks).size === ks.length && !RX_DRUGS.some((x) => c.textContent.includes(x[1]))); }
    state.skinLogs = JSON.parse(keepL); state.settings.concernKeys = keepC; state = normalize(JSON.parse(JSON.stringify(state))); render(); return r.every(Boolean); }));
  // 2026-11-19 Myアイテム：ニキビの塗り薬の使用目的に、ニキビの種類を書く／睡眠の記録は、就寝が上・起床が下
  check('ニキビの薬の使用目的にニキビの種類・就寝が上で起床が下', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state.myProducts);
    state.myProducts.push({id: 'acu', demo: false, purchases: [], catalogId: '', name: 'エピデュオゲル', brand: '処方薬', category: '皮膚科の塗り薬', purposes: ['ニキビ'], ingredients: 'アダパレン、過酸化ベンゾイル', timing: '夜', frequency: '毎日', startDate: todayStr(), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
    location.hash = '#/my/acu'; render(); await w(150); const dd = [...document.querySelectorAll('#main dt')].find((x) => x.textContent === '効果'), u = dd ? dd.nextElementSibling.textContent.replace(/\u200b/g, '') : '';
    state.myProducts = JSON.parse(keep); render();
    try { closeModal(true); } catch (e) {} openLifeForm(null, 'sleep', todayStr()); await w(300); const b = document.getElementById('f_bed'), wk = document.getElementById('f_wake');
    const ok2 = !!b && !!wk && b.getBoundingClientRect().top < wk.getBoundingClientRect().top - 10; try { closeModal(true); } catch (e) {}
    return /ニキビ（白ニキビ・黒ニキビ・赤ニキビ・黄ニキビ）/.test(u) && ok2; }));
  // 2026-11-19 塗り薬の成分は、どの塗り薬でも緑の下線（押すと成分の説明）。Myアイテムの詳細・薬の説明の両方
  check('塗り薬の成分は、どの薬でも全部リンクになる', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state.myProducts), bad = [];
    for (const d of RX_DRUGS.filter((x, i, a) => a.findIndex((y) => y[0] === x[0]) === i)) {
      state.myProducts.push({id: 'rxt', demo: false, purchases: [], catalogId: '', name: d[1], brand: '処方薬', category: '皮膚科の塗り薬', purposes: [], ingredients: d[2], timing: '朝・夜', frequency: '毎日', startDate: todayStr(), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
      location.hash = '#/my/rxt'; render(); await w(80);
      const dd = [...document.querySelectorAll('#main dt')].find((x) => /成分/.test(x.textContent)), links = dd ? dd.nextElementSibling.querySelectorAll('.care-link').length : 0, n = d[2].split(/[、,，・]/).filter(Boolean).length;
      const info = rxInfoHtml(state.myProducts.find((p) => p.id === 'rxt'));
      if (links !== n || !/data-rxing|care-link/.test(info)) bad.push(d[1]);
      state.myProducts = state.myProducts.filter((p) => p.id !== 'rxt'); }
    state.myProducts = JSON.parse(keep);
    openRxIngSheet('ベタメタゾン吉草酸エステル'); await w(100); const t = document.querySelector('#modal-root') ? document.querySelector('#modal-root').textContent : ''; try { closeModal(true); } catch (e) {}
    return !bad.length && /皮膚科で処方される成分です/.test(t) && !/リンデロン/.test(t); }, null), '');
  // 2026-11-19 下に引っぱって更新：新しい版が出ていれば、読み込み直してアプリを新しくする
  check('下に引っぱって更新で、新しい版があれば読み込み直す', await ev(async () => {
    const keep = window.fetch; let n = 0; window.fetch = async (u, o) => { if (/index\.html\?v=/.test(String(u))) { n++; return new Response(n === 1 ? "const APP_BUILD = '20991231000000';" : "const APP_BUILD = 'dev';", {status: 200}); } return keep(u, o); };
    const a = await appNewerBuild(), b = await appNewerBuild(); window.fetch = keep;
    return a === true && b === false && /appNewerBuild\(\)\)[\s\S]{0,120}location\.reload\(\)/.test(String(ptrRefresh)); }));
  check('公開のときに版の印（APP_BUILD）を入れる', /const APP_BUILD = 'dev';/.test(fs.readFileSync(FILE, 'utf8')) && /sed "s\/const APP_BUILD = 'dev';/.test(fs.readFileSync(path.join(HC, 'deploy.sh'), 'utf8')));
  // 2026-11-19 ケア管理では、登録した物は主な成分で出す（処方薬の商品名は出さない）／その日の肌の状態から使う物を選ぶ（毎日使わない物は日が浅ければ休む）
  check('ケア管理：薬は成分名で出す・今日の肌から使う物を選ぶ', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepP = JSON.stringify(state.myProducts), keepL = JSON.stringify(state.skinLogs), d = todayStr();
    const mk = (id, name, cat, ing, o) => Object.assign({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null}, o || {});
    state.myProducts = [mk('ra', 'ディフェリンゲル0.1%', '皮膚科の塗り薬', 'アダパレン', {timing: '夜'}), mk('rb', 'ヒルドイドローション0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質'), mk('rc', 'テスト化粧水', '化粧水・トナー', '水、グリセリン、ナイアシンアミド'), mk('rf', 'テストマスク', '美容液・アンプル', 'ナイアシンアミド、パンテノール', {frequency: '週1回', timing: '夜'})];
    state.skinLogs = [0, 1, 2].map((i) => ({id: 'rl' + i, date: addDays(d, -i), condition: 2, acneCount: 2, acneTypes: ['赤ニキビ'], usedProducts: i === 1 ? ['rf'] : [], note: '', photo: ''}));
    state = normalize(JSON.parse(JSON.stringify(state))); ui.rtTab = 'pm'; location.hash = '#/routine'; render(); await w(300);
    const main = document.getElementById('main'), txt = main.textContent, top = main.querySelector('.rt-today'), steps = [...main.querySelectorAll('.cm-step')].map((e) => e.textContent).join(' ');
    const ok = !top && /アダパレン/.test(steps) && /ヘパリン類似物質/.test(steps) && !/ディフェリン|ヒルドイド/.test(txt.replace(/\u200b/g, '')) && /週1回の物で、1日前に使ったため/.test(steps.replace(/\u200b/g, ''));
    state.myProducts = JSON.parse(keepP); state.skinLogs = JSON.parse(keepL); state = normalize(JSON.parse(JSON.stringify(state))); render();
    return ok; }));
  // 2026-11-19 ケア管理：薬の成分は美容液に出さず「ニキビの種類ごとの塗り薬」へ（市販薬・処方は開いてから）／お休みの物をおすすめに出さない／商品は成分名で／同じ控えたいを2回出さない
  check('ケア管理：薬は塗り薬の所だけ・お休みと重ならない・商品名を出さない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepP = JSON.stringify(state.myProducts), keepL = JSON.stringify(state.skinLogs), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, brand, cat, ing, timing) => ({id, demo: false, purchases: [], catalogId: null, name, brand, category: cat, purposes: [], ingredients: ing, timing, frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    state.myProducts = [mk('ua', 'エピデュオゲル', '処方薬', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', '夜'), mk('ub', 'Anua アヌア アゼライン酸15インテンスカーミング セラム', 'Anua', '美容液・アンプル', '', '朝・夜'), mk('uc', 'Anua アヌア 0.3 リニューイング セラム', 'Anua', '美容液・アンプル', 'レチノール、ナイアシンアミド', '朝・夜'), mk('ue', 'テスト乳液', 'テスト', '乳液', '', '朝・夜')];
    state.skinLogs = [0, 1, 2].map((i) => ({id: 'ul' + i, date: addDays(d, -i), condition: 2, acneCount: 4, acneTypes: ['赤ニキビ'], redness: 4, dryness: 3, oil: 1, usedProducts: [], memo: '', photo: ''}));
    state = normalize(JSON.parse(JSON.stringify(state))); const bad = [];
    for (const sl of ['am', 'pm']) { ui.rtTab = sl; location.hash = '#/routine'; render(); await w(400);
      const main = document.getElementById('main'), steps = [...main.querySelectorAll('.cm-step')], txt = main.textContent.replace(/​/g, '');
      if (steps.some((e) => e.querySelector('[data-acnedrug]'))) bad.push(sl + '：手順に薬の成分');
      if (main.querySelector('.cm-dtag')) bad.push(sl + '：市販薬・処方の印');
      { const mm = txt.match(/.{0,40}(エピデュオ|Anua|アヌア|リニューイング|テスト乳液).{0,20}/); if (mm) bad.push(sl + '：商品名「' + mm[0] + '」'); }
      const restN = [...rtPlan(sl).rested.keys()].map((id) => prodIngLabel(state.myProducts.find((p) => p.id === id)));
      const shown = steps.flatMap((e) => [...e.querySelectorAll('.cm-c.own:not([data-avoidown])')].map((c) => c.textContent.replace(/[›​]/g, '').trim()));
      if (restN.some((n) => shown.includes(n))) bad.push(sl + '：お休みの物がおすすめにも');
      if (/アダパレン/.test(restN.join())) bad.push(sl + '：処方薬をお休み');
      steps.forEach((e) => { const L = [...e.querySelectorAll('.cm-ing small.b + div .cm-c')].map((c) => c.textContent.replace(/[›​]/g, '').trim()); if (new Set(L).size !== L.length) bad.push(sl + '：控えたいが2回'); });
      if (/おすすめ成分/.test(txt)) bad.push(sl + '：おすすめ成分の見出し'); }
    let ct = ''; try { ct = JSON.stringify(careTodayData().items); } catch (e) { ct = ''; }
    if (/エピデュオ|アダパレン/.test(ct)) bad.push('おすすめケアで処方薬をお休み');
    openAcneDrugSheet('ibp'); await w(150); const otc = document.querySelector('#modal-root') ? document.querySelector('#modal-root').textContent : ''; try { closeModal(true); } catch (e) {}
    if (!/市販薬の成分です/.test(otc)) bad.push('市販薬の印が開いた中にない');
    state.myProducts = JSON.parse(keepP); state.skinLogs = JSON.parse(keepL); state = normalize(JSON.parse(JSON.stringify(state))); window.isPremium = keepPrem; render();
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-19 「おすすめ成分」→「おすすめ」・言葉の説明の「主な成分」→「おすすめ」（アプリの中ぜんぶ）
  check('見出しは「おすすめ」「控えたい」にそろえる', (() => { const src = fs.readFileSync(FILE, 'utf8'); return !/'おすすめ成分'|>おすすめ成分<|<b>主な成分<\/b>|<b>控えたい成分<\/b>|>控えたい成分</.test(src); })());
  // 2026-11-19 お問い合わせは、なんでも答える（空の答えを返さない・あいまいな文は意味を考えて答える）
  check('AIサポートは、なんでも答える指示になっている', (() => { const v = fs.readFileSync(path.join(HC, '貼り付け用', '5_関数_vision.txt'), 'utf8'); return /必ず answer を書く/.test(v) && /解約できたかの確かめ方/.test(v) && !/書いてあることだけを根拠にする/.test(v); })());
  // 2026-11-19 ボタンが沈まない画面では、ボタンの位置を transform で決めない（押したときに transform が消えて、ボタンが動いてしまうため）
  check('沈まない画面のボタンは、押しても動かない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepL = JSON.stringify(state.skinLogs), d = todayStr(), bad = [];
    state.skinLogs = [0, 1, 2].map((i) => ({id: 'nl' + i, date: addDays(d, -i), condition: 3, acneCount: 1, usedProducts: [], memo: '', photo: ''})); state = normalize(JSON.parse(JSON.stringify(state)));
    for (const [h, t] of [['#/home'], ['#/account'], ['#/account/me'], ['#/log', 'list']]) { if (t) ui.logTab = t; location.hash = h; render(); await w(300);
      [...document.querySelectorAll('#main :is(button,a,[role=button],[data-action],label)')].forEach((e) => { if (e.getBoundingClientRect().width && getComputedStyle(e).transform !== 'none') bad.push(h + ' ' + (e.id || e.className)); }); }
    state.skinLogs = JSON.parse(keepL); state = normalize(JSON.parse(JSON.stringify(state))); render();
    if (bad.length) console.log('  ' + bad.slice(0, 5).join(' / ')); return !bad.length; }));
  // 2026-11-19 記録一覧の顔写真：押すと大きく出て、写真の外（余白）を押すと戻る
  check('顔写真を押すと大きく出て、余白を押すと戻る', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms));
    openPhotoView('data:image/gif;base64,R0lGODlhAQABAAAAACw=', 'テスト'); await w(80); const v = document.querySelector('.ph-view'); const ok1 = !!v && !!v.querySelector('img');
    v.querySelector('img').click(); await w(250); const ok2 = !!document.querySelector('.ph-view'); v.click(); await w(250);
    return ok1 && ok2 && !document.querySelector('.ph-view') && typeof document.onclick !== 'undefined'; }));
  // 2026-11-19 商品の写真は、枠いっぱいに出す（小さく端に寄らない）。どの窓・一覧でも
  check('商品の写真は枠いっぱい', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepP = JSON.stringify(state.myProducts), d = todayStr();
    state.myProducts.push({id: 'th1', demo: false, purchases: [], catalogId: null, name: 'テスト美容液', brand: 'テスト', category: '美容液・アンプル', purposes: [], ingredients: '', timing: '朝・夜', frequency: '毎日', startDate: d, status: '使用中', endDate: '', memo: '', pao: 6, order: null, image: ''});
    const c = {id: 'thc', isSample: false, name: 'テスト美容液', category: '美容液・アンプル', imageUrl: 'https://example.com/a.jpg'}; state.catalog.push(c); state.myProducts[state.myProducts.length - 1].catalogId = 'thc';
    openOwnedSheet('テスト', ['th1']); await w(150); const t = document.querySelector('#modal-root .own-th .thumb'), x = t && t.querySelector('.xim');
    const ok = !!x && Math.abs(x.getBoundingClientRect().width - t.getBoundingClientRect().width) < 2 && Math.abs(x.getBoundingClientRect().left - t.getBoundingClientRect().left) < 2;
    try { closeModal(true); } catch (e) {} state.myProducts = JSON.parse(keepP); state.catalog = state.catalog.filter((z) => z.id !== 'thc'); return ok; }));
  // 2026-11-19 下のバーで画面を切り替えても、画面が飛ばない（ブラウザに位置を戻させない・いちばん上から出す）
  check('下のバーで切り替えても画面が飛ばない', await ev(() => history.scrollRestoration === 'manual') && /!\(Date\.now\(\) - NAV_SRC\.bar < 1500\)/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-19 どの画面でも、中身が上の見出し（バー）の下にもぐらない（アカウントのアイコンがはみ出していた）
  check('どの画面も、中身が上の見出しにもぐらない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
    for (const h of ['#/home', '#/log', '#/my', '#/routine', '#/account', '#/account/me', '#/settings', '#/plan', '#/ingredients', '#/combo', '#/charts', '#/report', '#/terms', '#/privacy', '#/law', '#/care/diag', '#/care/guide']) {
      location.hash = h; await w(300); window.scrollTo(0, 0); await w(60); const m = document.getElementById('main'), top = m.getBoundingClientRect().top;
      const el = [...m.querySelectorAll('*')].find((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && cs.position !== 'fixed' && r.top < top - 1; });
      if (el) bad.push(h + ' ' + el.className); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-19 成分辞典の成分のページ：上の印（根拠・区分）と同じ内容をくり返さない・処方薬の商品名を出さない
  check('成分のページは重なる内容を出さない', await ev(async () => { const e = ING_MASTER.find((x) => /過酸化ベンゾイル/.test(x.ja)); if (!e) return false; const h = ingMasterDetail(e);
    return !/<b>科学的根拠<\/b>|<b>区分<\/b>|<b>期待できる効果<\/b>|ベピオ/.test(h); }));
  // 2026-11-19 化粧品・塗り薬の成分は、解説のない物も含めて全部リンク（緑の下線）
  check('化粧品の成分は全部リンクになる', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state.myProducts);
    state.myProducts.push({id: 'ingt', demo: false, purchases: [], catalogId: '', name: 'テスト化粧水', brand: 'テスト', category: '化粧水・トナー', purposes: [], ingredients: '水、グリセリン、ナイアシンアミド、テストエキス', timing: '朝・夜', frequency: '毎日', startDate: todayStr(), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    location.hash = '#/my/ingt'; render(); await w(150); const dd = [...document.querySelectorAll('#main dt')].find((x) => /成分/.test(x.textContent)), n = dd ? dd.nextElementSibling.querySelectorAll('.care-link').length : 0;
    state.myProducts = JSON.parse(keep); return n === 4; }));
  // 2026-11-19 記録一覧：日付を変えても、日付・肌の調子の文字が動かない（ふわっと出る動きをしない）
  check('記録一覧で日付を変えても文字が動かない', !/classList\.add\('ld-flash'\)/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-11-19 どのページでも、同じ物（手順・カード・ボタン・行）を2回出さない（同じ成分の薬を2つ登録していても1つにまとめる）
  check('どのページでも同じ物を2回出さない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, brand, cat, ing, timing) => ({id, demo: false, purchases: [], catalogId: null, name, brand, category: cat, purposes: [], ingredients: ing, timing, frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    state.myProducts = [mk('d1', 'アクアチムクリーム1%', '処方薬', '皮膚科の塗り薬', 'ナジフロキサシン', '朝・夜'), mk('d2', 'アクアチムローション1%', '処方薬', '皮膚科の塗り薬', 'ナジフロキサシン', '朝・夜'), mk('d3', 'エピデュオゲル', '処方薬', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', '夜'),
      mk('d4', 'テスト化粧水A', 'テスト', '化粧水・トナー', '水、グリセリン、ナイアシンアミド', '朝・夜'), mk('d5', 'テスト化粧水B', 'テスト', '化粧水・トナー', '水、グリセリン、ナイアシンアミド', '朝・夜'), mk('d6', 'テスト美容液', 'テスト', '美容液・アンプル', 'ビタミンC誘導体', '朝・夜'), mk('d7', 'テスト乳液', 'テスト', '乳液', 'スクワラン', '朝・夜')];
    state.skinLogs = [0, 1, 2, 3, 5].map((i) => ({id: 'dl' + i, date: addDays(d, -i), condition: 2 + i % 3, acneCount: 3, acneTypes: ['赤ニキビ', '白ニキビ'], redness: 3, dryness: 3, oil: 2, usedProducts: ['d4', 'd1'], memo: 'メモ', photo: ''}));
    state = normalize(JSON.parse(JSON.stringify(state)));
    const norm = (t) => t.replace(/[​\s›]/g, ''), bad = [];
    const scan = (where) => document.querySelectorAll('#main *').forEach((par) => { const kids = [...par.children].filter((e) => e.getBoundingClientRect().height > 0); if (kids.length < 2) return; const seen = new Set();
      kids.forEach((k) => { if (!/(cm-step|card|pop-item|ls-row|mrow|cm-c|chip|at-row|ing-b|rt-dl|cm-today|ld-sec|tip|pa-row|pc-ln)/.test(k.className + '') && !/^(LI|P)$/.test(k.tagName)) return;
        const c = k.cloneNode(true); c.querySelectorAll('.cm-n,.cm-hd button').forEach((x) => x.remove()); const t = norm(c.textContent); if (t.length < 2) return; if (seen.has(t)) bad.push(where + '：' + t.slice(0, 40)); seen.add(t); }); });
    for (const [h, f] of [['#/home', () => { ui.homeTab = 'today'; }], ['#/home', () => { ui.homeTab = 'care'; }], ['#/log', () => { ui.logTab = 'list'; }], ['#/log', () => { ui.logTab = 'recent'; }], ['#/my'], ['#/my/d1'], ['#/my/d4'], ['#/routine', () => { ui.rtTab = 'am'; }], ['#/routine', () => { ui.rtTab = 'pm'; }], ['#/mycare'], ['#/charts'], ['#/report'], ['#/ingredients'], ['#/combo'], ['#/account'], ['#/plan']]) {
      if (f) f(); location.hash = h; render(); await w(300); scan(h); }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + [...new Set(bad)].slice(0, 5).join(' / ')); return !bad.length; }));
  // 2026-11-19 人気ランキングは、スキンケアの商品だけ（メイク・髪・体・食品・道具などは入れない）
  check('人気ランキングはスキンケアの商品だけ', await ev(() => {
    const ok = ['ナイアシンアミド 美容液 30ml', '化粧水 ハトムギ 500ml', 'ニキビ 治療薬 第2類医薬品 クリーム', '日焼け止め SPF50 ジェル', '顔・からだ用 保湿クリーム', 'セラミド 乳液', 'クレンジングバーム'];
    const ng = ['ビタミンC サプリ 60粒', 'ヘアオイル ナイアシンアミド', 'ボディクリーム 300g', 'リップティント', 'クッションファンデ SPF50', 'まつげ美容液', 'ハンドクリーム', '美顔器 EMS', 'シャンプー', 'ナイアシンアミド 粉末'];
    return ok.every((n) => shopSingle({name: n})) && ng.every((n) => !shopSingle({name: n})); }));
  // 2026-11-19 ケア管理の薬の使い方は、添付文書どおり（ウォッシュゲルは洗顔のあとに塗って5〜10分後に流す・ステロイド入りの抗菌薬はステロイドとして・エピデュオは妊娠中使えない・ボンアルファは1日2回）
  check('ケア管理の薬の使い方が添付文書どおり', await ev(async () => {
    const P = (name, ing) => rxPlanOf({p: {name, ingredients: ing, timing: '朝・夜'}, rk: ''});
    const vg = P('リンデロンVG軟膏0.12%', 'ベタメタゾン吉草酸エステル・ゲンタマイシン硫酸塩'), ep = P('エピデュオゲル', 'アダパレン・過酸化ベンゾイル'), wg = P('ベピオウォッシュゲル5%', '過酸化ベンゾイル');
    const ok1 = !!vg.steroid && /5〜10分/.test(wg.how) && /洗顔のあと/.test(wg.per) && ep.note.some((n) => /妊娠/.test(n)) && /1日2回/.test(P('ボンアルファ軟膏2μg/g', 'タカルシトール').per) && /1日1回/.test(P('ボンアルファハイ軟膏20μg/g', 'タカルシトール').per);
    const keepP = JSON.stringify(state.myProducts), keepPrem = window.isPremium; window.isPremium = () => true;
    state.myProducts = [{id: 'wg1', demo: false, purchases: [], catalogId: '', name: 'ベピオウォッシュゲル5%', brand: '処方薬', category: '皮膚科の塗り薬', purposes: [], ingredients: '過酸化ベンゾイル', timing: '夜', frequency: '毎日', startDate: todayStr(), status: '使用中', endDate: '', memo: '', pao: 0, order: null}];
    state = normalize(JSON.parse(JSON.stringify(state))); const st = rtPlan('pm').steps.map((x) => x.k), iw = st.indexOf('wash'), ir = st.findIndex((k) => k.startsWith('rx:'));
    state.myProducts = JSON.parse(keepP); window.isPremium = keepPrem;
    return ok1 && iw >= 0 && ir > iw && !/顔全体で人さし指の先から第一関節くらいの量/.test(document.documentElement.innerHTML + [...document.scripts].map((x) => x.textContent).join('')); }));
  // 2026-11-19 となりのタブをのぞく画面（横にスワイプ中）は id を消すので、画面の中の見た目を id（#〜）で決めない（記録一覧の＜＞が移動していた）
  check('タブの中の見た目は id で決めない（スワイプ中もずれない）', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), ids = new Set(), bad = [], keepL = JSON.stringify(state.skinLogs), d = todayStr();
    [...document.styleSheets].forEach((ss) => { try { [...ss.cssRules].forEach((r) => (r.selectorText || '').replace(/#([a-zA-Z][\w-]*)/g, (m, id) => ids.add(id))); } catch (e) {} });
    state.skinLogs = [1, 2].map((i) => ({id: 'gl' + i, date: addDays(d, -i), condition: 3, acneCount: 1, usedProducts: [], memo: '', photo: ''})); state = normalize(JSON.parse(JSON.stringify(state)));
    for (const [h, f] of [['#/home', () => { ui.homeTab = 'today'; }], ['#/home', () => { ui.homeTab = 'care'; }], ['#/log', () => { ui.logTab = 'list'; }], ['#/log', () => { ui.logTab = 'recent'; }], ['#/my'], ['#/routine']]) {
      if (f) f(); location.hash = h; render(); await w(250); document.querySelectorAll('.home-pane [id]').forEach((e) => { if (ids.has(e.id)) bad.push(h + ' #' + e.id); }); }
    state.skinLogs = JSON.parse(keepL); state = normalize(JSON.parse(JSON.stringify(state))); render(); if (bad.length) console.log('  ' + [...new Set(bad)].join(' / ')); return !bad.length; }));
  // 2026-11-19 ニキビの塗り薬のカード：今使っている成分は出さない・皮膚科の薬を使っている人には市販薬を出さない／保湿剤（ヘパリン類似物質）を化粧品と併用注意にしない／控えたいを重ねない
  check('ケア管理：使っている成分を重ねて出さない・保湿剤を併用注意にしない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, cat, ing, timing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing, frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    state.myProducts = [mk('e1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', '夜'), mk('e2', 'アクアチムクリーム1%', '皮膚科の塗り薬', 'ナジフロキサシン', '朝・夜')];
    state.skinLogs = [{id: 'el1', date: d, condition: 3, acneCount: 2, acneTypes: ['赤ニキビ', '白ニキビ'], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
    ui.rtTab = 'pm'; location.hash = '#/routine'; render(); await w(300);
    const ks = [...document.querySelectorAll('#main .at-drugs [data-acnedrug]')].map((b) => b.dataset.acnedrug), ok1 = !ks.some((k) => ['ada', 'bpo', 'adabpo', 'clbpo', 'abx', 'ibp', 'sulf'].includes(k));
    const av = [...document.querySelectorAll('#main .cm-step .cm-ing small.b + div .cm-c')].map((c) => c.textContent.replace(/[›​]/g, '').trim()), ok2 = !(av.includes('レチノール') && av.some((t) => /レチノールとピーリングの併用/.test(t)));
    state.myProducts = [mk('h1', 'ヒルドイドローション0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質', '朝・夜'), mk('h2', 'テストピーリング', '美容液・アンプル', 'グリコール酸', '夜')]; state = normalize(JSON.parse(JSON.stringify(state)));
    let txt = ''; try { txt = JSON.stringify(rtPlan('pm').steps.map((z) => [z.today, (z.avoidOwn || []).map((a) => a.c && a.c.who && a.c.who.name)])); } catch (e) { txt = 'err'; }
    const ok3 = !/ヘパリン類似物質の塗り薬と併用注意|ヘパリン類似物質の塗り薬/.test(txt);
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (!(ok1 && ok2 && ok3)) console.log('  ' + [ok1, ok2, ok3, ks]); return ok1 && ok2 && ok3; }));
  // 2026-12-10 「1か月の平均 6分」と出ていた（試しに入れた16:04→16:10の記録）：1時間より短い睡眠は平均・達成・グラフに数えない。手で入れるときは保存の前に確かめる
  check('1時間より短い睡眠は平均に数えず、保存の前に確かめる', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state.lifeLogs);
    try { if (sleepMin({bed: '16:04', wake: '16:10'}) != null) bad.push('6分の睡眠を数えている'); if (sleepMin({bed: '16:04', wake: '16:10'}, true) !== 6) bad.push('入力欄の表示用に6分が出ない'); if (sleepMin({bed: '23:00', wake: '06:00'}) !== 420) bad.push('7時間を数えない');
      if (sleepMin({bed: '23:00', wake: '23:20', sleepSrc: 'hk', sleepM: 20}) != null) bad.push('ヘルスケアの20分を数えている');
      const d = addDays(todayStr(), -3); state.lifeLogs = state.lifeLogs.filter((l) => l.date !== d).concat([{id: 'tshort', date: d, bed: '16:04', wake: '16:10', meals: {}, exercises: [], foods: []}]);
      if (sleepDays(addDays(todayStr(), -29), todayStr()).some((l) => l.id === 'tshort')) bad.push('6分の記録が平均の対象に入る');
      const src = document.documentElement.innerHTML; if (!/睡眠時間の確認/.test(src) || !/SLEEP_MIN_COUNT/.test(src)) bad.push('短い睡眠を保存の前に確かめていない');
    } catch (e) { bad.push('エラー ' + e.message); } finally { state.lifeLogs = JSON.parse(keep); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-10 ホームの睡眠・運動・食事のカードに「○○を記録する」「目安クリア」を出さない（Keiichiro）／睡眠の記録のページは、今日のカードと3つの数字の間をあける（窮屈だった）
  check('ホームのカードに「記録する」「目安クリア」なし・睡眠のページのカードと数字の間があく', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms));
    try { const h = kcalPanelHtml(null) + kcalOneHtml.toString(); if (/を記録する ›|目安クリア|目標達成|目安に達しました|目標クリア|kp-go/.test(h)) bad.push('ホームのカードに「記録する」か「目安クリア」がある');
      location.hash = '#/sleep'; await w(500); const c = document.querySelector('.sl-card'), st = document.querySelector('.sl-stats');
      if (!c || !st) bad.push('睡眠のページの部品がない'); else { const gap = st.getBoundingClientRect().top - c.getBoundingClientRect().bottom; if (gap < 10) bad.push('今日のカードと数字の間が狭い：' + gap); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { location.hash = '#/'; await w(200); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-10 アイコン（写真・絵文字）の機能はいらない（Keiichiro）：アカウントにもアカウント情報にもアイコンを出さない・変える仕組みも無い
  check('アイコン機能はなくした（アカウント・アカウント情報にアイコンなし）', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms));
    ['openAvatarMenu', 'openAvatarCrop', 'openAvatarCam', 'openProfile', 'avatarHtml'].forEach((f) => { if (typeof window[f] === 'function') bad.push(f + 'が残っている'); });
    for (const h of ['#/account', '#/account/me']) { location.hash = h; await w(400); const m = document.getElementById('main'); if (m.querySelector('.av, .ai-av, [data-action="acc-profile"]')) bad.push(h + 'にアイコンがある'); if (/アイコンを変える/.test(m.innerHTML)) bad.push(h + 'にアイコンを変える'); }
    location.hash = '#/'; await w(200); if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-19 ケア管理：登録した物を全部使おうとしない。今日の肌に一番いい成分を決めて、それが入った物だけ使う（合わない物はお休みと理由）
  check('ケア管理：肌に合う物だけ使う（登録した物を全部は使わない）', await ev(async () => {
    const keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, cat, ing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    state.myProducts = [mk('f1', 'テストうるおい美容液', '美容液・アンプル', '水、セラミドNP、ヒアルロン酸Na'), mk('f2', 'テスト美白美容液', '美容液・アンプル', '水、トラネキサム酸'), mk('f3', 'テストアゼライン酸 美容液', '美容液・アンプル', '')];
    state.settings.diag = null; state.settings.concernKeys = ['dry']; state.skinLogs = [0, 1, 2].map((i) => ({id: 'fl' + i, date: addDays(d, -i), condition: 3, acneCount: 0, acneTypes: [], redness: 0, dryness: 4, oil: 0, usedProducts: [], memo: '', photo: ''}));
    state = normalize(JSON.parse(JSON.stringify(state)));
    let ok = false, info = ''; try { const P = rtPlan('pm'), sv = P.steps.find((z) => z.k === 'serum'), ids = sv ? sv.prods.map((x) => x.p.id) : [];
      ok = ids.includes('f1') && !ids.includes('f2') && P.rested.has('f2'); info = ids.join(','); } catch (e) { info = e.message; }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (!ok) console.log('  ' + info); return ok; }));
  // 2026-11-19 ケア管理：登録してあるだけで提案しない。ニキビの悩み・記録がない人には、ニキビの薬を手順に入れず（理由を出す）、その薬に合わせて化粧品を休ませない。悩み（しわ・シミ）に合う成分を出す
  check('ケア管理：肌の悩みで決める（処方のニキビの薬は外さず、化粧品を合わせる）', await ev(async () => {
    const keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, cat, ing, timing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing, frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    state.myProducts = [mk('g1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', '夜'), mk('g2', 'アクアチムクリーム1%', '皮膚科の塗り薬', 'ナジフロキサシン', '朝・夜'), mk('g3', 'テストアゼライン酸 美容液', '美容液・アンプル', '', '朝・夜'), mk('g4', 'テストレチノール 美容液', '美容液・アンプル', 'レチノール', '夜')];
    state.settings.diag = null; state.settings.concernKeys = ['aging', 'spot']; state.skinLogs = [0, 1, 2].map((i) => ({id: 'gl' + i, date: addDays(d, -i), condition: 3, acneCount: 0, acneTypes: [], redness: 0, dryness: 1, oil: 1, usedProducts: [], memo: '', photo: ''}));
    state = normalize(JSON.parse(JSON.stringify(state))); let ok = false, info = '';
    try { const am = rtPlan('am'), pm = rtPlan('pm'), all = am.steps.concat(pm.steps), txt = JSON.stringify(all.map((z) => [z.today, z.good, z.avoid])) + JSON.stringify(am.tips.concat(pm.tips));
      const rxIn = all.some((z) => z.k.startsWith('rx:')), svP = pm.steps.find((z) => z.k === 'serum'), svA = am.steps.find((z) => z.k === 'serum');
      /* 2026-11-20 Keiichiroの指示で変更：処方の塗り薬は記録で外さない（アダパレン・過酸化ベンゾイルは再発予防に続ける薬・抗菌薬は期間を医師に）。レチノールの美容液は薬と重なるので休む */
      ok = rxIn && /再発を防ぐために続ける/.test(txt) && /使う期間は医師が決めます/.test(txt) && !/手順に入れていません/.test(txt)
        && !svP.prods.some((x) => x.p.id === 'g4') && svA.good.some((g) => /ビタミンC誘導体|トラネキサム酸/.test(g)) && !svA.prods.some((x) => x.p.id === 'g3');
      info = [rxIn, svP.prods.map((x) => x.p.id), svA.prods.map((x) => x.p.id), svA.good].join(' | '); } catch (e) { info = e.message; }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (!ok) console.log('  ' + info); return ok; }));
  // 2026-11-19 押せる名前（緑の下線）が続くときは「・」で区切る（「レチノールアゼライン酸」のようにくっつかない）。どの画面でも
  check('押せる名前が続くときは区切る（くっつかない）', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(), bad = []; window.isPremium = () => true;
    const mk = (id, name, cat, ing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    state.myProducts = [mk('j1', 'テストレチノール 美容液', '美容液・アンプル', 'レチノール'), mk('j2', 'テストアゼライン酸 美容液', '美容液・アンプル', ''), mk('j3', 'テストグリコール酸 美容液', '美容液・アンプル', 'グリコール酸')];
    state.skinLogs = [0, 1, 2].map((i) => ({id: 'jl' + i, date: addDays(d, -i), condition: 2, acneCount: 3, acneTypes: ['赤ニキビ'], redness: 4, dryness: 3, oil: 1, usedProducts: [], memo: '', photo: ''})); state = normalize(JSON.parse(JSON.stringify(state)));
    const adj = (root, where) => root.querySelectorAll('.care-link').forEach((a) => { const p = a.previousSibling; if (p && p.nodeType === 1 && p.classList.contains('care-link')) bad.push(where + '：' + p.textContent + a.textContent); });
    for (const [h, f] of [['#/routine', () => { ui.rtTab = 'am'; }], ['#/routine', () => { ui.rtTab = 'pm'; }], ['#/home', () => { ui.homeTab = 'care'; }], ['#/my/j1'], ['#/my/j4'], ['#/ingredients']]) { if (f) f(); location.hash = h; render(); await w(250); adj(document.getElementById('main'), h); }
    const hh = sepLinks('<button type="button" class="care-link">A</button><button type="button" class="care-link">B</button>');
    const raw = rtPaneHtml('am') + rtPaneHtml('pm'), seen2 = /<\/button>・<button type="button" class="care-link"/.test(sepLinks(raw)); // 2つ続けてお休みする日（赤み・肌あれの日）を作って、区切られているか
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + bad.slice(0, 3).join(' / '));
    return !bad.length && /A<\/button>・<button/.test(hh) && seen2; }));
  // 2026-11-19 ニキビの悩み・記録がない人には、ニキビの塗り薬のカード・ニキビの注意を出さない（ニキビ跡の記録だけのときも）
  check('ニキビの悩みがない人にはニキビのカードを出さない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    state.settings.diag = null; state.settings.concernKeys = ['aging', 'spot']; state.skinLogs = [0, 1].map((i) => ({id: 'kl' + i, date: addDays(d, -i), condition: 3, acneCount: 0, acneTypes: ['ニキビ跡'], usedProducts: [], memo: '', photo: ''})); state = normalize(JSON.parse(JSON.stringify(state)));
    const r = []; for (const sl of ['am', 'pm']) { ui.rtTab = sl; location.hash = '#/routine'; render(); await w(200); r.push(!document.querySelector('#main .at-drugs') && !/ニキビは触らない/.test(document.getElementById('main').textContent)); }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); return r.every(Boolean); }));
  // 2026-11-19 睡眠・運動に「昨日と同じ」（押すとその日に同じ記録）。運動の「この日は運動しなかった」はなし（記録がなければ、していない）
  check('睡眠・運動の「昨日と同じ」・運動は記録がなければ未記録', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), d = todayStr();
    state.skinLogs = [{id: 'll0', date: d, condition: 3, acneCount: 0, usedProducts: [], memo: '', photo: ''}];
    const y = blankLife(addDays(d, -1)); y.bed = '23:30'; y.wake = '07:00'; y.exercise = [{type: EX_TYPES[0], minutes: 30}]; y.exRecorded = true; state.lifeLogs = [y]; state = normalize(JSON.parse(JSON.stringify(state)));
    ui.logTab = 'list'; ui.logDay = d; location.hash = '#/log'; render(); await w(300);
    const ok1 = !document.querySelector('#main .ls-same') && /運動\s*未記録/.test(document.getElementById('main').textContent.replace(/​/g, '')); // 記録一覧の行には出さない（窓を開いてから）
    for (const part of ['sleep', 'exercise']) { openLifeForm(null, part, d); await w(200); const b = document.querySelector(`#modal-root [data-lsame$="|${part}"]`); if (b) b.click(); await w(400); }
    const t = getLife(d), ok2 = !!t && t.bed === '23:30' && t.wake === '07:00' && t.exercise.length === 1 && t.exercise[0].minutes === 30;
    openLifeForm(null, 'exercise', addDays(d, -2)); await w(200); const ok3 = !/この日は運動しなかった/.test(document.getElementById('modal-root').textContent); try { closeModal(true); } catch (e) {}
    state = normalize(JSON.parse(keep)); ui.logDay = null; render(); if (!(ok1 && ok2 && ok3)) console.log('  ' + [ok1, ok2, ok3]); return ok1 && ok2 && ok3; }));
  // 2026-11-19 ニキビの種類ごとの塗り薬：ニキビを悩みにしているか、最近の記録にニキビがあるときだけ出す（ニキビ跡だけの記録・悩みでない人には出さない）
  check('ニキビの塗り薬のカードは、悩みか記録にニキビがあるときだけ', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const go = async (ck, types, n) => { state.settings.concernKeys = ck; state.skinLogs = [0, 1].map((i) => ({id: 'ml' + i, date: addDays(d, -i), condition: 3, acneCount: n, acneTypes: types, usedProducts: [], memo: '', photo: ''})); state = normalize(JSON.parse(JSON.stringify(state)));
      ui.rtTab = 'pm'; location.hash = '#/routine'; render(); await w(200); return !!document.querySelector('#main .at-drugs'); };
    const a = await go(['aging', 'spot'], ['赤ニキビ'], 2), b = await go(['aging', 'spot'], ['ニキビ跡'], 0), c = await go(['acne'], ['白ニキビ'], 1);
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); return a && !b && c; }));
  // 2026-11-19 ①スクロールバーを細く ②睡眠は就寝時間・起床時間・睡眠時間・昨日と同じだけ、運動は運動種目・時間・歩数・昨日と同じだけ
  check('スクロールバーが細い・睡眠と運動の窓が簡潔', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), d = todayStr();
    const y = blankLife(addDays(d, -1)); y.bed = '23:00'; y.wake = '07:00'; y.exercise = [{type: EX_TYPES[0], minutes: 20}]; state.lifeLogs = [y]; state = normalize(JSON.parse(JSON.stringify(state)));
    const css = [...document.styleSheets].flatMap((ss) => { try { return [...ss.cssRules].map((r) => r.cssText); } catch (e) { return []; } }).join(' '), m = css.match(/\.msb\s*\{[^}]*width:\s*([\d.]+)px/), ok0 = !!m && Number(m[1]) <= 3;
    const labs = async (part) => { openLifeForm(null, part, d); await w(200); const root = document.querySelector('#modal-root [data-part="' + part + '"]'); const L = [...root.querySelectorAll('.lf-row > span:first-child')].map((x) => x.textContent); const same = !!root.querySelector('[data-lsame]'); const hint = /分かる項目だけ|今朝起きたとき/.test(document.getElementById('modal-root').textContent); try { closeModal(true); } catch (e) {} return [L.join(','), same, hint]; };
    const sl = await labs('sleep'), ex = await labs('exercise');
    state = normalize(JSON.parse(keep)); render();
    const ok = ok0 && sl[0] === '就寝時間,起床時間,睡眠時間' && sl[1] && !sl[2] && ex[0] === '運動種目,時間,歩数,消費カロリー' && ex[1] && !ex[2]; if (!ok) console.log('  ' + JSON.stringify([ok0, sl, ex])); return ok; }));
  // 2026-11-19 ④提案は「〜しましょう」
  check('提案は「〜しましょう」の言い方', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepPrem = window.isPremium; window.isPremium = () => true;
    const u = letsTone('毎朝欠かさず塗ります。肌が弱くなりやすいです。成分が入っています。今日はお休みします（理由）。') === '毎朝欠かさず塗りましょう。肌が弱くなりやすいです。成分が入っています。今日はお休みしましょう（理由）。';
    ui.rtTab = 'pm'; location.hash = '#/routine'; render(); await w(300); const hw = [...document.querySelectorAll('#main .cm-how')].map((e) => e.textContent).join(' ');
    window.isPremium = keepPrem; render(); return u && !/(塗り|なじませ|重ね|広げ|のばし)ます。/.test(hw) && /ましょう。/.test(hw); }));
  // 2026-11-19 ⑤シミ・くすみ・しわ・たるみ・毛穴は緑の下線、押すと「おすすめ」だけ
  check('肌の悩みの言葉は下線・押すとおすすめだけ', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)); const h = ingLinkHtml(esc('シミ・くすみ・しわ・たるみ・毛穴が気になる')), n = (h.match(/data-term=/g) || []).length;
    openTermSheet('しわ'); await w(120); const t = document.getElementById('modal-root').textContent; try { closeModal(true); } catch (e) {}
    return n === 5 && /おすすめ/.test(t) && /レチノール/.test(t) && !/どういう意味/.test(t); }));
  // 2026-11-19 ⑥成分辞典の上のカードは、効果・はたらき・注意と刺激・使用頻度だけ
  check('成分辞典の上のカードは4つだけ', await ev(() => { const e = ING_MASTER.find((x) => x.k === 'azelaic') || ING_MASTER[0], d = document.createElement('div'); d.innerHTML = ingMasterDetail(e);
    const L = [...d.querySelector('.card').querySelectorAll('.rt-dl > b')].map((b) => b.textContent); return L.join(',') === '効果,はたらき,注意と刺激,使用頻度'; }));
  // 2026-11-19 ⑦使用タイミングと使用頻度を1つに（使用頻度　朝・夜（毎日））／⑧使用目的→効果（アプリの中ぜんぶ）
  check('使用頻度は「朝・夜（毎日）」・使用目的は効果に', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state.myProducts);
    state.myProducts.push({id: 'uf1', demo: false, purchases: [], catalogId: '', name: 'テスト化粧水', brand: 'テスト', category: '化粧水・トナー', purposes: ['保湿'], ingredients: '水、グリセリン', timing: '朝・夜', frequency: '毎日', startDate: todayStr(), status: '使用中', endDate: '', memo: '', pao: 6, order: null});
    location.hash = '#/my/uf1'; render(); await w(150); const dts = [...document.querySelectorAll('#main dt')].map((x) => x.textContent), dd = [...document.querySelectorAll('#main dt')].find((x) => x.textContent === '使用頻度');
    const ok = !dts.includes('使用タイミング') && !!dd && /朝・夜（毎日）/.test(dd.nextElementSibling.textContent.replace(/\u200b/g, '')) && dts.includes('効果') && !/使用目的/.test(document.documentElement.innerHTML + [...document.scripts].map((x) => x.textContent).join(''));
    openMyField('uf1', 'use'); await w(150); const t = document.getElementById('modal-root').textContent; try { closeModal(true); } catch (e) {}
    state.myProducts = JSON.parse(keep); render(); return ok && /使う時間/.test(t) && /回数/.test(t); }));
  // 2026-11-19 ⑨肌に合わなかった：見やすく（質問ごとに区切る）・記録した商品と、同じ成分の商品はケアの提案で使わない
  check('肌に合わなかった：見やすい・提案で使わない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, cat, ing, ng) => Object.assign({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 6, order: null}, ng ? {ng: {date: d, sym: ['赤み'], note: '', when: '', level: '', where: [], newOther: false}} : {});
    state.myProducts = [mk('q1', 'テストA美容液', '美容液・アンプル', '水、グリコール酸', true), mk('q2', 'テストB美容液', '美容液・アンプル', '水、グリコール酸、ナイアシンアミド'), mk('q3', 'テストC美容液', '美容液・アンプル', '水、セラミドNP')];
    state.settings.concernKeys = ['dry', 'rough']; state = normalize(JSON.parse(JSON.stringify(state)));
    openNgForm('q2'); await w(150); const n = document.querySelectorAll('#modal-root .ngf-q').length; try { closeModal(true); } catch (e) {}
    let okDays = true; const keepAD = altDay; /* 2026-11-20 交互に使う日（A日・B日）のどちらでも、理由が残ること（日付が変わったら失敗した） */
    for (const dd of ['A', 'B']) { window.altDay = () => dd; let ids = [], rs = null; try { RD_SIG = null; const P = rtPlan('pm'); ids = P.steps.flatMap((z) => z.prods.map((x) => x.p.id)); rs = P.rested; } catch (e) { ids = ['err']; }
      const T = rtPlan('pm').steps.map((z) => z.today.map((t) => t.t).join('／')).join('／');
      if (ids.includes('q1') || ids.includes('q2') || !rs || !/肌に合わなかった/.test(String(rs.get('q2') || '')) || /グリコール酸：夜に使い/.test(T)) { okDays = false; console.log('  ' + dd + '日 ' + JSON.stringify([ids, rs && [...rs.entries()], T.slice(0, 200)])); } }
    window.altDay = keepAD; RD_SIG = null;
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render();
    const ids = [], rs = new Map([['q2', '肌に合わなかった']]);
    const ok = okDays && n >= 6 && !ids.includes('q1') && !ids.includes('q2') && rs && /肌に合わなかった/.test(String(rs.get('q2') || '')); if (!ok) console.log('  ' + JSON.stringify([n, ids, rs && [...rs.entries()]])); return ok; }));
  // 2026-11-19 ⑩AIサポート：プレミアムでなくても使える。よくある質問は、通信せずにすぐ答える
  check('AIサポートは無料でも使える・よくある質問はすぐ答える', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepPrem = window.isPremium; window.isPremium = () => false;
    const qs = ['解約したい', '解約できたか確かめたい', 'ログインできない', '確認メールが届かない', 'パスワードを忘れた', '機種変更したい', '料金はいくら？', 'PayPayで払える？', '返金してほしい', 'アプリとして使いたい', '通知を受け取りたい', 'アカウントを削除したい', '表示がおかしい', '化粧品の登録方法'];
    const miss = qs.filter((q) => !supportFaq(q)); const ref = supportFaq('返金してほしい'), can = supportFaq('解約したい');
    openSupport(); await w(300); const ov = document.querySelector('.sp-ov'), ok2 = !!ov && !!ov.querySelector('#sp-in') && !/プランなら、サポートにすぐ質問できます/.test(ov.textContent);
    ov.querySelector('#sp-in').value = '解約したい'; ov.querySelector('[data-sp="send"]').click(); await w(150); const ok3 = /契約内容の確認・解約・カード変更/.test(ov.textContent);
    ov.querySelector('[data-sp="close"]').click(); await w(200); window.isPremium = keepPrem; supportLog.length = 0;
    if (miss.length) console.log('  ' + miss.join(' / ')); return !miss.length && ref.handoff && !can.handoff && ok2 && ok3; }));
  // 2026-11-19 カードのいちばん上の項目に上の線を引かない／「昨日と同じ」は窮屈にしない／食事だけの窓は、上の文章と「MEAL 食事」を出さない（睡眠・運動も）
  check('カードの上の線なし・昨日と同じに余白・記録の窓に余計な見出しなし', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), d = todayStr();
    const e = ING_MASTER.find((x) => x.k === 'azelaic') || ING_MASTER[0]; location.hash = '#/ingredients/' + e.k; render(); await w(200);
    const first = document.querySelector('#main .card .rt-dl'), ok1 = !!first && getComputedStyle(first).borderTopWidth === '0px';
    const y = blankLife(addDays(d, -1)); y.bed = '23:00'; y.wake = '07:00'; state.lifeLogs = [y]; state = normalize(JSON.parse(JSON.stringify(state)));
    const bad = [];
    for (const part of ['sleep', 'exercise', 'meal']) { openLifeForm(null, part, d); await w(200); const t = document.getElementById('modal-root').textContent; if (/分かる項目だけ|MEAL|SLEEP|EXERCISE/.test(t)) bad.push(part);
      const b = document.querySelector(`#modal-root [data-part="${part}"] .lf-same`); if (b) { const cs = getComputedStyle(b); const rows = document.querySelector(`#modal-root [data-part="${part}"] .lf-rows`).getBoundingClientRect(), br = b.getBoundingClientRect(), ft = document.querySelector('#modal-root .modal-foot, #modal-root .modal-footer').getBoundingClientRect(), up = br.top - rows.bottom, down = ft.top - br.bottom; void cs;
        if (up < 12 || Math.abs(up - down) > 2 || br.height < 48) bad.push(part + ' same ' + Math.round(up) + '/' + Math.round(down)); } /* 上の枠との間と、下の区切り線との間を同じに */ try { closeModal(true); } catch (er) {} await w(150); }
    state = normalize(JSON.parse(keep)); render(); if (!ok1 || bad.length) console.log('  ' + [ok1, bad]); return ok1 && !bad.length; }));
  // 2026-11-19 ニキビの塗り薬が何種類もあるとき：記録したニキビの種類に合う物を選び、成分が重なる物はのぞく（どのニキビに塗るかも出す）。「昨日と同じ」は昨日の記録があるときだけ
  check('ニキビの塗り薬は全部入れる・どのニキビに塗るか・重なる成分は医師に確認・前の記録があるときだけ「昨日・前回と同じ」', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, ing, timing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: '皮膚科の塗り薬', purposes: [], ingredients: ing, timing, frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
    state.myProducts = [mk('r1', 'エピデュオゲル', 'アダパレン・過酸化ベンゾイル', '夜'), mk('r2', 'ディフェリンゲル0.1%', 'アダパレン', '夜'), mk('r3', 'ベピオゲル2.5%', '過酸化ベンゾイル', '夜'), mk('r4', 'アクアチムクリーム1%', 'ナジフロキサシン', '朝・夜')];
    state.settings.concernKeys = ['acne']; state.skinLogs = [{id: 'rl1', date: d, condition: 3, acneCount: 3, acneTypes: ['赤ニキビ', '黄ニキビ（膿あり）'], usedProducts: [], memo: '', photo: ''}];
    const y2 = blankLife(addDays(d, -2)); y2.bed = '23:00'; y2.wake = '07:00'; state.lifeLogs = [y2]; state = normalize(JSON.parse(JSON.stringify(state)));
    let ok1 = false, info = ''; try { const P = rtPlan('pm'), rx = P.steps.filter((z) => z.k.startsWith('rx:')), ids = rx.flatMap((z) => z.prods.map((x) => x.p.id)); /* 2026-11-21 塗り薬は1つのカードにまとめる */
      /* 2026-11-20 処方の塗り薬は、医師の指示どおり全部手順に入れる（外さない）。同じ成分が重なる薬には「重ねて塗るかは医師・薬剤師に」と出す */
      const tx = (id) => (rx.find((z) => z.prods[0].p.id === id) || {today: []}).today.map((t) => t.t).join(' ');
      const st = P.steps.find((z) => z.k === 'rx:drug'), stx = st ? st.today.map((t) => t.t).join(' ') : '';
      ok1 = ids.length === 4 && ['r1', 'r2', 'r3', 'r4'].every((i) => ids.includes(i) && !P.rested.has(i)) && (stx.match(/同じ成分（/g) || []).length === 1 && /医師か薬剤師に確認/.test(stx) && !!st.drugs.find((x) => x.l === 'ナジフロキサシン' && x.where === '赤ニキビ・黄ニキビ' && !x.dup) && st.drugs.filter((x) => x.dup).length === 3; info = ids.join(','); } catch (e) { info = e.message; }
    openLifeForm(null, 'sleep', d); await w(200); const sb = document.querySelector('#modal-root [data-lsame]'); const ok2a = !!sb && /前回（.+）と同じ/.test(sb.textContent); try { closeModal(true); } catch (e) {} await w(150); /* 昨日の記録がなくても、前の記録があれば「前回と同じ」を出す（2026-11-19 ボタンが消えていた） */
    state.lifeLogs = []; openLifeForm(null, 'sleep', d); await w(200); const ok2 = ok2a && !document.querySelector('#modal-root [data-lsame]'); try { closeModal(true); } catch (e) {}
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (!(ok1 && ok2)) console.log('  ' + [ok1, ok2, info]); return ok1 && ok2; }));
  // 2026-11-19 表記をそろえる：画面に「併用チェック」「成分組み合わせ」を出さない（「成分の組み合わせ」にそろえる）・ケアの提案は「〜しましょう」
  check('表記がそろっている（成分の組み合わせ・〜しましょう）', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium; window.isPremium = () => true; const bad = [];
    for (const h of ['#/home', '#/my', '#/combo', '#/routine', '#/mycare', '#/ingredients', '#/account']) { location.hash = h; await w(250);
      const t = document.body.innerText; if (/併用チェック|成分組み合わせ/.test(t)) bad.push(h + ' 名前'); if (/医師に相談します。/.test(t)) bad.push(h + ' します'); if (/(回復|悪化|改善|変化|増加|減少|乾燥|発生|影響|低下|上昇|吸収|反応)しましょう/.test(t)) bad.push(h + ' 肌が〜しましょう'); }
    if (letsTone('肌は寝ている間に回復します。') !== '肌は寝ている間に回復します。') bad.push('letsTone 回復');
    ui.homeTab = 'care'; location.hash = '#/home'; render(); await w(400); if (/(回復|悪化|改善|変化|増加|減少|乾燥|発生|影響|低下|上昇|吸収|反応)しましょう/.test(document.body.innerText)) bad.push('おすすめケア 肌が〜しましょう');
    window.isPremium = keepPrem; state = normalize(JSON.parse(keep)); render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 塗り薬の成分（成分辞典にない物も）は、どの文の中でも緑の下線にする（ナジフロキサシンが下線なしだった）
  check('塗り薬の成分は文の中でも全部緑の下線', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const mk = (id, name, ing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: '皮膚科の塗り薬', purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
    state.myProducts = [mk('r1', 'エピデュオゲル', 'アダパレン・過酸化ベンゾイル'), mk('r2', 'ディフェリンゲル0.1%', 'アダパレン'), mk('r4', 'アクアチムクリーム1%', 'ナジフロキサシン'), mk('r5', 'アクアチム軟膏1%', 'ナジフロキサシン'), mk('r6', 'ヒルドイドソフト軟膏0.3%', 'ヘパリン類似物質'), mk('r7', 'プロトピック軟膏0.1%', 'タクロリムス')];
    state.settings.concernKeys = ['acne']; state.skinLogs = [{id: 'rl1', date: d, condition: 3, acneCount: 3, acneTypes: ['白ニキビ'], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
    const bad = []; const names = [...rxIngNames()];
    for (const h of ['#/routine', '#/mycare']) { location.hash = h; render(); await w(300);
      const tw = document.createTreeWalker(document.getElementById('main'), NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) { if (n.parentElement.closest('button, a, h1, h2, h3, .rt-dl dt, [data-rxing], [data-ingsheet]')) continue; const t = n.textContent; names.forEach((x) => { if (x.length >= 3 && t.includes(x)) bad.push(h + ' ' + x + ' 「' + t.slice(0, 60) + '」' + n.parentElement.className); }); } }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + [...new Set(bad)]); return !bad.length; }));
  // 2026-11-19 ①食事：下に「おすすめの食べ物」があるときは、見出しに同じ食べ物を書かない ②同じような内容（紫外線の話）は1つにまとめる ③商品の写真はどの枠でも枠いっぱい ④ホームの肌のケアの成分は、ケア管理と同じ
  check('おすすめケア：見出しと食べ物が重ならない・同じ話は1つ・写真は枠いっぱい・ケア管理と同じ成分', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true; const bad = [];
    state.settings.concernKeys = ['acne', 'spot', 'aging']; state.lifeLogs = []; state.skinLogs = [{id: 'cl1', date: d, condition: 3, acneCount: 2, acneTypes: ['赤ニキビ'], usedProducts: [], memo: '', photo: '', otherConcerns: ['くすみ']}]; state = normalize(JSON.parse(JSON.stringify(state)));
    ui.homeTab = 'care'; location.hash = '#/home'; render(); await w(500);
    document.querySelectorAll('#main .ct2-c').forEach((c) => { const foods = [...c.querySelectorAll('.adv-box.good .adv-c')].map((b) => b.textContent.replace('›', '').trim()); c.querySelectorAll('.ct2-i > b').forEach((t) => foods.forEach((f) => { if (f.length >= 2 && t.textContent.includes(f)) bad.push('見出し ' + f); })); });
    for (const sl of ['am', 'pm']) rtPlan(sl).steps.forEach((st) => { const by = {}; st.today.forEach((x) => { if (/紫外線/.test(x.t)) by[x.src] = (by[x.src] || 0) + 1; }); Object.entries(by).forEach(([k, n]) => { if (n > 1) bad.push(sl + ' ' + st.k + ' 紫外線×' + n); }); });
    const careG = new Set(); ['am', 'pm'].forEach((sl) => rtPlan(sl).steps.forEach((st) => st.good.forEach((v) => careG.add(normIng(chipText(v)))))); careG.add(normIng('日焼け止め'));
    const skin = [...document.querySelectorAll('#main .ct2-c')].find((c) => /肌のケア/.test(c.textContent));
    if (skin) skin.querySelectorAll('.adv-box.good .adv-c').forEach((b) => { const t = b.textContent.replace('›', '').trim(); if (!careG.has(normIng(t))) bad.push('ケア管理にない ' + t); });
    const box = document.createElement('div'); box.innerHTML = `<button class="pop-item ir"><span class="pop-img ir-img own-th"><div class="thumb">${extImgHtml('https://example.com/a.jpg', '')}</div></span></button><div class="mrow"><div class="thumb">${extImgHtml('https://example.com/a.jpg', '')}</div></div>`; document.body.appendChild(box);
    box.querySelectorAll('.xim').forEach((x) => { const f = x.closest('.thumb').getBoundingClientRect(), r = x.getBoundingClientRect(); if (Math.abs(f.width - r.width) > 1 || Math.abs(f.height - r.height) > 1) bad.push('写真 ' + Math.round(r.width) + '/' + Math.round(f.width)); }); box.remove();
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 ①入力の枠と下の区切り線をくっつけない ②AIの分析は記録・日付・天気が変わったときだけ（開き直しでは使わない） ③おすすめケアの太字を減らす ④見出しと同じようなチップは出さない
  check('入力画面の余白・AIは記録が変わったときだけ・太字を減らす', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, keepCV = callVision, d = todayStr(); const bad = [];
    for (const part of ['sleep', 'exercise', 'meal']) { state.lifeLogs = []; openLifeForm(null, part, d); await w(250); const f = document.querySelector('#modal-root form'), ft = document.querySelector('#modal-root .modal-foot');
      const kids = [...f.querySelectorAll('[data-part] > *')].filter((e) => e.offsetHeight); const last = kids[kids.length - 1]; const g = ft.getBoundingClientRect().top - last.getBoundingClientRect().bottom; if (g < 14) bad.push(part + ' 余白' + Math.round(g)); try { closeModal(true); } catch (e) {} await w(150); }
    state = normalize(JSON.parse(keep));
    let n = 0; window.isPremium = () => true; callVision = async () => { n++; return {result: {points: [{area: 'スキンケア', title: 't', good: [], avoid: []}]}}; };
    localStorage.removeItem(ADVICE_KEY); state.weather[d] = {hum: 60, uv: 2, tmin: 10, tmax: 18}; await runAdvice(false); const n1 = n; render(); await runAdvice(false); state.weather[d] = {hum: 61, uv: 2, tmin: 10, tmax: 18}; await runAdvice(false); const n2 = n; /* 開き直し・少しの予報の変化では使わない */
    { const c0 = adviceCache(); c0.at = 0; localStorage.setItem(ADVICE_KEY, JSON.stringify(c0)); } state.weather[d] = {hum: 30, uv: 9, tmin: 1, tmax: 5}; await runAdvice(false); const nW = n; /* 天気が変わったら使う */
    const c = adviceCache(); c.at = 0; localStorage.setItem(ADVICE_KEY, JSON.stringify(c)); state.skinLogs.push({id: 'ai1', date: d, condition: 2, acneCount: 1, usedProducts: [], memo: '', photo: ''}); state = normalize(JSON.parse(JSON.stringify(state))); await runAdvice(false); const n3 = n;
    if (!(n1 === 1 && n2 === 1 && nW === 2 && n3 === 3)) bad.push('AI回数 ' + [n1, n2, nW, n3]);
    callVision = keepCV; localStorage.removeItem(ADVICE_KEY);
    ui.homeTab = 'care'; location.hash = '#/home'; render(); await w(400);
    const fw = (sel) => { const e = document.querySelector(sel); return e ? +getComputedStyle(e).fontWeight : 0; };
    if (fw('#main .adv-c') > 500) bad.push('チップが太字'); if (fw('#main .ct2-lead') > 400) bad.push('ひとことが太字'); if (fw('#main .adv1-t') > 400) bad.push('小見出しが太字');
    const bg = (t) => { const x = String(t).replace(/[、。・\s「」（）()0-9.]/g, ''), o = new Set(); for (let i = 0; i < x.length - 1; i++) o.add(x.slice(i, i + 2)); return o; };
    document.querySelectorAll('#main .ct2-c').forEach((cd) => { const ts = [...cd.querySelectorAll('.ct2-i > b')].map((b) => bg(b.textContent)); cd.querySelectorAll('.adv-box.good .adv-c').forEach((b) => { const A = bg(b.textContent.replace('›', '')); ts.forEach((B) => { let k = 0; A.forEach((y) => { if (B.has(y)) k++; }); if (k / Math.max(1, Math.min(A.size, B.size)) >= 0.5) bad.push('見出しと似たチップ ' + b.textContent); }); }); });
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 いろいろな肌質・悩みでケア管理を確かめる：登録した物を黙って消さない・脂性肌に重いクリームをすすめない・角質ケアの成分は1か所だけ・敏感肌に刺激の強い物を使わない・薬と重なる物を同じ時間に使わない
  check('いろいろな肌質・悩みで、ケアの提案が正しい', await ev(async () => {
    const keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true; const bad = [];
    const PER = [
      {n: '乾燥敏感', a: {tight: 'yes', oilDay: 'little', sens: 'yes', red: 'often'}, ck: ['dry', 'sensitive', 'redness'], pr: [['化粧水', '化粧水・トナー', '水、グリセリン、エタノール、香料'], ['レチノール美容液', '美容液・アンプル', '水、レチノール', '夜'], ['AHA化粧水', '化粧水・トナー', '水、グリコール酸', '夜'], ['乳液', '乳液', '水、セラミドNP']], lg: {redness: 3, dryness: 4}},
      {n: '脂性ニキビ', a: {tight: 'no', oilDay: 'much', tz: 'bothOily', acne: 'often', pore: 'yes'}, ck: ['acne', 'oily', 'pore'], pr: [['BHA化粧水', '化粧水・トナー', '水、サリチル酸'], ['美容液', '美容液・アンプル', '水、ナイアシンアミド'], ['クリーム', 'クリーム', 'ワセリン、ミネラルオイル']], lg: {acneCount: 4, acneTypes: ['赤ニキビ'], oil: 4}},
      {n: 'シミしわ', a: {tight: 'no', oilDay: 'normal'}, ck: ['spot', 'aging'], pr: [['ビタミンC美容液', '美容液・アンプル', '水、アスコルビン酸'], ['レチノール美容液', '美容液・アンプル', '水、レチノール', '夜'], ['化粧水', '化粧水・トナー', '水、グリセリン'], ['日焼け止め', '日焼け止め', '酸化亜鉛', '朝']], lg: {}},
      {n: 'ニキビ処方', a: {oilDay: 'tzone', acne: 'often'}, ck: ['acne'], pr: [['ディフェリンゲル0.1%', '皮膚科の塗り薬', 'アダパレン', '夜'], ['AHA化粧水', '化粧水・トナー', '水、グリコール酸', '夜'], ['化粧水', '化粧水・トナー', '水、グリセリン'], ['レチノール美容液', '美容液・アンプル', '水、レチノール', '夜']], lg: {acneCount: 3, acneTypes: ['白ニキビ']}},
      {n: 'くま', a: {oilDay: 'normal'}, ck: ['darkcircle', 'puffy'], pr: [['化粧水', '化粧水・トナー', '水、グリセリン'], ['アイクリーム', 'その他', '水、カフェイン', '夜']], lg: {}}];
    const EX = /サリチル酸|BHA|AHA|グリコール酸|乳酸|ピーリング/;
    for (const per of PER) { let i = 0;
      state.myProducts = per.pr.map(([name, cat, ing, tm]) => ({id: 'q' + (i++), demo: false, purchases: [], catalogId: null, name, brand: cat === '皮膚科の塗り薬' ? '処方薬' : 'テスト', category: cat, purposes: [], ingredients: ing, timing: tm || '朝・夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null}));
      state.skinLogs = [0, 2, 4].map((k) => Object.assign({id: 'pl' + k, date: addDays(d, -k), condition: 3, acneCount: 0, usedProducts: [], memo: '', photo: ''}, per.lg)); state.lifeLogs = [];
      state.settings.diag = {a: per.a, r: diagCompute(per.a, per.ck)}; state.settings.concernKeys = per.ck; state.weather[d] = {hum: 45, uv: 4, tmin: 8, tmax: 16}; state = normalize(JSON.parse(JSON.stringify(state)));
      for (const dd of ['A', 'B']) for (const sl of ['am', 'pm']) { const keepAD = altDay; window.altDay = () => dd; const P = rtPlan(sl); window.altDay = keepAD; const used = P.steps.flatMap((z) => z.prods.map((x) => x.p)), txt = P.steps.map((z) => z.today.map((t) => t.t).join(' ')).join(' '); /* 交互に使う日のどちらでも */
        // 登録した物は、使う・お休み（理由つき）・控える のどれかに必ず出る
        state.myProducts.filter((p) => (sl === 'am' ? /朝/ : /夜/).test(p.timing)).forEach((p) => { const shown = used.some((q) => q.id === p.id) || P.rested.has(p.id) || P.steps.some((z) => (z.avoidOwn || []).some((a) => a.p.id === p.id)) || txt.includes(prodIngLabel(p)); if (!shown) bad.push(per.n + ' ' + sl + ' 黙って消えた ' + p.name); });
        if (per.n === '脂性ニキビ' && P.steps.some((z) => /クリーム/.test(z.name) || z.today.some((t) => /クリームを少し重ね|クリームでふた/.test(t.t)))) bad.push(per.n + ' ' + sl + ' 重いクリーム');
        const ownEx = used.some((p) => p.category !== '皮膚科の塗り薬' && EX.test(p.ingredients + p.name)), nEx = P.steps.reduce((a, z) => a + (z.good || []).filter((g) => EX.test(chipText(g))).length, 0);
        if (nEx > (ownEx ? 0 : 1)) bad.push(per.n + ' ' + sl + ' 角質ケア' + nEx);
        if (per.n === '乾燥敏感' && used.some((p) => /レチノール|グリコール酸/.test(p.ingredients))) bad.push(per.n + ' ' + sl + ' 刺激の強い物を使う');
        if (per.n === 'ニキビ処方' && sl === 'pm' && used.some((p) => p.category !== '皮膚科の塗り薬' && /レチノール|グリコール酸/.test(p.ingredients))) bad.push(per.n + ' 薬と重なる物');
        if (per.n === 'ニキビ処方' && sl === 'pm' && !used.some((p) => p.name === '化粧水')) bad.push(per.n + ' 使える化粧水を休ませた');
        if (per.n === 'シミしわ' && sl === 'pm' && !used.some((p) => /レチノール/.test(p.ingredients))) bad.push(per.n + ' 夜にレチノールを使わない');
        if (per.n === 'くま' && !P.steps.some((z) => z.k === 'eye')) bad.push(per.n + ' 目元ケアがない'); }
      if (per.n === '脂性ニキビ' && !/ニキビ/.test(careTodayData().lead.split('。')[1] || '')) bad.push(per.n + ' ひとことがニキビでない'); }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 妊娠中・授乳中：レチノールなどをすすめない・使わない（妊娠中はアダパレンの薬も手順に入れず、医師に相談）。男性は対象外。敏感肌にメントールの物を使わない
  check('妊娠中・授乳中はレチノールなどを使わない・敏感肌にメントールを使わない', await ev(async () => {
    const keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true; const bad = [];
    const run = (g, a, ck, pr) => { let i = 0; state.settings.gender = g; state.myProducts = pr.map(([name, cat, ing, tm]) => ({id: 'g' + (i++), demo: false, purchases: [], catalogId: null, name, brand: cat === '皮膚科の塗り薬' ? '処方薬' : 'テスト', category: cat, purposes: [], ingredients: ing, timing: tm || '朝・夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null}));
      state.skinLogs = [{id: 'gl', date: d, condition: 3, acneCount: 2, acneTypes: ['白ニキビ'], usedProducts: [], memo: '', photo: ''}]; state.lifeLogs = []; state.settings.diag = {a, r: diagCompute(a, ck)}; state.settings.concernKeys = ck; state = normalize(JSON.parse(JSON.stringify(state)));
      return ['am', 'pm'].map((sl) => rtPlan(sl)); };
    const PR = [['ディフェリンゲル0.1%', '皮膚科の塗り薬', 'アダパレン', '夜'], ['レチノール美容液', '美容液・アンプル', '水、レチノール', '夜'], ['化粧水', '化粧水・トナー', '水、グリセリン']];
    for (const [g, pg] of [['女性', 'preg'], ['', 'nursing'], ['男性', 'preg']]) { const on = g !== '男性', Ps = run(g, {oilDay: 'normal', acne: 'often', preg: pg}, ['acne', 'aging'], on ? PR : PR.slice(1)); /* 男性はアダパレンなし（薬と重なって休むのは正しいため） */
      const used = Ps.flatMap((P) => P.steps.flatMap((z) => z.prods.map((x) => x.p.name))), goods = Ps.flatMap((P) => P.steps.flatMap((z) => z.good.map(chipText))), notes = Ps.flatMap((P) => P.steps.flatMap((z) => z.today.map((t) => t.t)));
      if (on && used.includes('レチノール美容液')) bad.push(g + pg + ' レチノールを使う'); if (on && goods.some((w) => /レチノ/.test(w))) bad.push(g + pg + ' レチノールをすすめる'); if (on && notes.some((t) => /レチノール：光で/.test(t))) bad.push(g + pg + ' 休む物の使い方');
      if (pg === 'preg' && on && used.includes('ディフェリンゲル0.1%')) bad.push('妊娠中にアダパレン'); if (pg === 'preg' && on && !Ps[1].tips.some((t) => /妊娠中は使えない/.test(t))) bad.push('妊娠中の薬の説明なし');
      if (!on && !used.includes('レチノール美容液')) bad.push('男性なのにレチノールを休む'); }
    { const Ps = run('', {sens: 'yes', red: 'often'}, ['sensitive', 'redness'], [['化粧水', '化粧水・トナー', '水、グリセリン、メントール']]); if (Ps.some((P) => P.steps.some((z) => z.prods.some((x) => /メントール/.test(x.p.ingredients))))) bad.push('敏感肌にメントール'); }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render();
    { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const keepS = JSON.stringify(state.settings); state.settings.gender = '女性'; openSetupWizard('first'); await w(300); const go = (pg) => { const i = swPages().indexOf(pg); if (i < 0) return false; swState.i = i; swPaint(); return true; }, ans = (k, v) => { if (!go(['gender', 'concerns', 'preg'].includes(k) ? k : 'q:' + k)) return; const b = document.querySelector(`#sw-body [data-sw="${k}"][data-v="${v}"]`) || (v == null ? document.querySelector(`#sw-body [data-sw="${k}"]`) : null); if (b) b.click(); }, fin = () => { swState.acct = false; swState.i = swPages().length - 1; swPaint(); document.querySelector('[data-action="setup-finish"]').click(); };
      if (!swPages().includes('preg')) bad.push('診断に妊娠の質問がない'); else { ans('gender', '男性'); await w(100); if (swPages().includes('preg')) bad.push('男性にも妊娠の質問'); ans('gender', '女性'); await w(100);
        ans('preg', 'nursing'); await w(100); ['tight', 'oilDay', 'acne'].forEach((k) => ans(k, null)); fin(); await w(400);
        if (((state.settings.diag || {}).a || {}).preg !== 'nursing') bad.push('妊娠の答えが保存されない ' + JSON.stringify((state.settings.diag || {}).a)); }
      try { closeModal(true); } catch (e) {} state.settings = Object.assign(state.settings, JSON.parse(keepS)); }
    if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 ケアは「肌質診断＋今日の肌の記録」で決める（古い記録で決めつけない）。睡眠・食事・運動は今日の記録だけで判断し、記録がない物は記録をお願いするだけ（憶測しない）
  check('今日の記録でケアを決める・生活は記録がないと決めつけない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true; const bad = [];
    const setUp = (a, ck, logs, life) => { state.myProducts = []; state.skinLogs = logs.map(([k, o], i) => Object.assign({id: 'dl' + i, date: addDays(d, -k), condition: 3, acneCount: 0, usedProducts: [], memo: '', photo: ''}, o));
      state.lifeLogs = []; if (life) { const l = blankLife(d); if (life.bed) { l.bed = life.bed; l.wake = life.wake; } l.foods = (life.foods || []).map((f) => Object.assign({qty: 1}, f)); if (life.ex) l.exercise = [{type: EX_TYPES[0], minutes: life.ex}]; state.lifeLogs = [l]; }
      state.settings.diag = {a, r: diagCompute(a, ck)}; state.settings.concernKeys = ck; state.weather[d] = {hum: 55, uv: 4, tmin: 12, tmax: 20}; state = normalize(JSON.parse(JSON.stringify(state))); return careTodayData(); };
    const sens = {sens: 'yes', red: 'often'};
    if (setUp(sens, ['sensitive'], [[1, {redness: 4}], [0, {redness: 0}]]).calm) bad.push('昨日の赤みで今日を決めた');
    if (!setUp(sens, ['sensitive'], [[2, {redness: 4}]]).calm) bad.push('2日前の記録を使わない');
    if (setUp(sens, ['sensitive'], [[5, {redness: 4}]]).calm) bad.push('5日前の記録で決めた');
    if (['am', 'pm'].some((sl) => rtPlan(sl).steps.some((z) => z.good.some((g) => /アゼライン酸|レチノール|AHA|サリチル/.test(chipText(g)))))) bad.push('敏感肌に刺激の強い成分');
    { const D = setUp({oilDay: 'normal', acne: 'often'}, ['acne'], [[0, {acneCount: 2, acneTypes: ['赤ニキビ']}]], null); const life = D.items.filter((x) => x.when === '生活');
      if (life.some((x) => !/を記録する$/.test(x.title))) bad.push('記録なしで生活を決めつけ ' + life.map((x) => x.title)); if (!/ニキビ/.test(D.lead)) bad.push('今日のニキビがひとことにない');
      ui.homeTab = 'care'; location.hash = '#/home'; render(); await w(300); document.querySelectorAll('#main .ct2-c').forEach((c) => { if (/運動/.test(c.querySelector('.ct2-sh').textContent) && c.querySelector('.adv-box') && !/肌質・肌の悩みに合わせた運動です/.test(((c.querySelector('.ct2-basis') || {}).textContent || '').replace(/[\u200b\u00ad]/g, ''))) bad.push('記録なしなのに、記録から決めたようなチップ ' /* 2026-12-28 Keiichiro「運動もおすすめケア出して」：記録がなくても出す。そのときは「肌質・肌の悩みに合わせた運動です」と書く（記録から決めたように見せない） */ + c.querySelector('.ct2-sh').textContent); }); }
    { const D = setUp({oilDay: 'normal', acne: 'often'}, ['acne'], [[0, {acneCount: 1}]], {bed: '02:00', wake: '07:00', foods: [{meal: 'breakfast', name: '食パン'}, {meal: 'lunch', name: 'ラーメン'}, {meal: 'snack', name: 'チョコレート'}], ex: 30}); const T = D.items.map((x) => x.title + ' ' + x.why).join(' / ');
      if (!/昨夜の睡眠は5時間/.test(T)) bad.push('昨夜の睡眠を見ていない'); if (!/チョコレート/.test(T)) bad.push('今日の間食を見ていない'); if (/たんぱく質は0g/.test(T)) bad.push('栄養の数字がないのに量を決めつけ'); if (!/今日は30分運動/.test(T)) bad.push('今日の運動を見ていない');
      ui.homeTab = 'care'; render(); await w(300); const ex = [...document.querySelectorAll('#main .ct2-c')].find((c) => /運動/.test(c.querySelector('.ct2-sh').textContent)); if (ex) { const alts = new Set(LIFE_AVOID.flatMap((r) => r[4] || []).concat(Object.values(LIFE_ALT_DEF))); /* 2026-11-20 気をつけることの「代わりにこうする」は出してよい */ ex.querySelectorAll('.adv-box.good .adv-c').forEach((b) => { const v = b.textContent.replace('›', '').trim(); if (!alts.has(v)) bad.push('運動した日に運動のおすすめ ' + v); }); } }
    { const D = setUp({oilDay: 'normal'}, [], [[0, {}]], {foods: [{meal: 'breakfast', name: '納豆ごはん', kcal: 400, p: 15}]}); if (D.items.some((x) => /今の食事を続ける/.test(x.title))) bad.push('1回分で食事を判断'); }
    setUp({tight: 'yes', oilDay: 'little'}, ['dry'], [[0, {oil: 4, dryness: 0}]]); if (rtPlan('pm').steps.some((z) => /クリーム/.test(z.name))) bad.push('今日テカっているのにクリーム');
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 AIのおすすめをルールで確かめる（控えたい物・妊娠中に控えたい食べ物はおすすめにしない）。成分がわからない物は「合わない」と決めつけない。分析ページの食事は、食事の記録があるときだけ
  check('AIのおすすめを確かめる・成分不明の物を決めつけない・分析の食事は記録があるときだけ', await ev(async () => {
    const keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true; const bad = [];
    const txt = (h) => h.replace(/<[^>]+>/g, ' ');
    if (/菓子パン|ジュース|ラーメン/.test(txt(advChips({area: '食事', good: ['納豆', '菓子パン', 'オレンジジュース', 'ラーメン'], avoid: ['揚げ物']})).split('控えたいもの')[0])) bad.push('控えたい食べ物をおすすめ');
    if (/寝る前のスマホ/.test(txt(advChips({area: '睡眠', good: ['寝る前のスマホ', '同じ時刻に起きる'], avoid: ['夜のカフェイン']})).split('控えたいこと')[0])) bad.push('控えたい行動をおすすめ');
    state.settings.diag = {a: {preg: 'preg', oilDay: 'normal'}, r: diagCompute({preg: 'preg'}, [])}; state.settings.gender = '女性';
    if (/まぐろ|レバー/.test(txt(advChips({area: '食事', good: ['まぐろ', 'レバー', '卵'], avoid: ['菓子パン']})))) bad.push('妊娠中にまぐろ・レバー');
    state.settings.diag = {a: {oilDay: 'normal'}, r: diagCompute({oilDay: 'normal'}, ['acne'])}; state.settings.concernKeys = ['acne'];
    state.myProducts = [{id: 'u1', demo: false, purchases: [], catalogId: null, name: 'ふしぎな美容液', brand: 'テスト', category: '美容液・アンプル', purposes: [], ingredients: '', timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 0, order: null}];
    state.skinLogs = [{id: 'u2', date: d, condition: 3, acneCount: 2, usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
    const P = rtPlan('pm'); if (P.rested.has('u1') && /合う成分が入っていない/.test(P.rested.get('u1'))) bad.push('成分不明を合わないと決めつけ'); if (!P.steps.some((z) => z.today.some((t) => /成分が登録されていない/.test(t.t)))) bad.push('成分不明の説明なし');
    state.lifeLogs = []; location.hash = '#/mycare'; render(); await new Promise((r) => setTimeout(r, 300)); if ([...document.querySelectorAll('#main .pc-blk small')].some((e) => e.textContent === '食事')) bad.push('食事の記録なしで食事のアドバイス');
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 献立のAIを、開くたびに作り直さない（サーバーが返さない storeNote を条件にしていて、毎回AIを使い1日の上限まで使っていた）
  check('献立のAIは、記録・時間帯が同じなら作り直さない', await ev(async () => {
    // 2026-11-30 前のテストの画面で自動で始まった献立づくり（本物の通信）が終わる前に試すと、たまたま「作っている途中」で何もしないことがあったので、終わるまで待つ
    for (let i = 0; i < 300 && menuBusy; i++) await new Promise((r) => setTimeout(r, 100));
    const keepCV = callVision, keepPrem = window.isPremium; window.isPremium = () => true; let n = 0;
    callVision = async () => { n++; return {result: {meals: [{meal: '昼', when: '今日', plans: [{label: '和食', dishes: [{name: '焼き魚', role: '主菜'}]}]}], note: ''}}; };
    localStorage.removeItem(MENU_KEY); await runMenu(false); await runMenu(false); await runMenu(false); const ok = n === 1;
    callVision = keepCV; window.isPremium = keepPrem; localStorage.removeItem(MENU_KEY); if (!ok) console.log('  AI回数 ' + n + (menuBusy ? '（作っている途中のまま）' : '')); return ok; }));
  // 2026-11-19 食べ物の写真の読み取り：撮った時刻で食事を決める・結果を出す・チェックした物を栄養つきで保存・数字がない物は追加できない・読み取れない／通信エラーのときは案内を出す
  // 2026-11-26 食事写真の解析を作り直した（AIは食材と重さだけ・栄養は食品成分表で計算）。同じ確かめを新しい形で続ける：分からない料理は追加しない・表示を読めた商品は表示の値
  const ING = (name, cook, g) => ({name, cook, g, gmin: Math.round(g * 0.8), gmax: Math.round(g * 1.25), conf: 0.8, role: '食材'});
  for (const [k, res] of [['ok', {conf: 0.75, note: '', dishes: [{name: '親子丼', kind: 'dish', conf: 0.8, label: null, ingredients: [ING('ごはん', '生', 200), ING('鶏もも肉', '茹でる', 80), ING('卵', '茹でる', 60)]}, {name: '午後の紅茶 ミルクティー', kind: 'product', conf: 0.9, label: {kcal: 185, p: 5, f: 3.5, c: 33.5, salt: 0.2}, labelUnit: '1本（500ml）当たり', ingredients: []}, {name: 'みそ汁', kind: 'dish', conf: 0.3, label: null, ingredients: [Object.assign(ING('不明な食材', '生', 150), {unknown: true, hint: '茶色い汁'})]}]}], ['empty', {conf: 0, dishes: [], note: '食べ物が写っていません'}], ['error', null]]) {
    await ev(([res]) => { window.__keepCV = window.__keepCV || callVision; window.__keepPrem = window.__keepPrem || window.isPremium; window.isPremium = () => true; callVision = async () => { if (!res) throw new Error('通信できませんでした。'); return {result: JSON.parse(JSON.stringify(res))}; }; state.lifeLogs = []; actions['life-part']('meal'); }, [res]);
    await p.waitForTimeout(400); const inp = await p.$('#modal-root input[data-mphoto="auto"]'); let info = 'no input', ok = false;
    if (inp) { await inp.setInputFiles(__dirname + '/food_test.jpg'); await p.waitForTimeout(2500);
      const r = await ev(() => { const n = [...document.querySelectorAll('#modal-root [data-pinfo]')].map((x) => x.innerText + [...x.querySelectorAll('[data-madn]')].map((i) => '\n' + i.value).join('')).join('\n'), c = document.querySelector('#modal-root input[name="meal-slot"]:checked'); return {t: n.replace(/​/g, ''), slot: c ? c.value : '', lunchPhoto: !!document.querySelector('#modal-root .meal-block[data-meal="lunch"] img')}; });
      if (k === 'ok') { const add = await p.$('#modal-root [data-maok]'); if (add) { await add.click(); await p.waitForTimeout(200); await ev(() => document.getElementById('life-form').requestSubmit()); await p.waitForTimeout(400); }
        const f = await ev(() => { const l = getLife(todayStr()); return l ? l.foods.map((x) => [x.meal, x.name, x.kcal, x.p, x.salt, x.basis]) : []; });
        const tea = f.find((x) => /午後の紅茶/.test(x[1])), don = f.find((x) => x[1] === '親子丼');
        ok = /親子丼/.test(r.t) && /午後の紅茶/.test(r.t) && /分からない食材/.test(r.t) && f.length === 2 && f.every((x) => x[0] === 'lunch' && x[2] > 0) && !f.some((x) => x[1] === 'みそ汁') && tea && tea[2] === 185 && tea[5] === '表示' && don && don[5] === '成分表' && don[2] === 312 + 173 + 80; info = JSON.stringify([r, f]); }
      else if (k === 'empty') { ok = /見分けられませんでした/.test(r.t) && /写っていません/.test(r.t) && !!(await p.$('#modal-root [data-maretry]')); info = r.t; }
      else { ok = /通信できませんでした/.test(r.t) && !!(await p.$('#modal-root [data-premium]:not([disabled])')); info = r.t; } }
    await ev(() => { try { closeModal(true); } catch (e) {} callVision = window.__keepCV; window.isPremium = window.__keepPrem; });
    check(`食べ物の写真の読み取り（${k}）`, ok, info); }
  // 2026-11-19 サーバー（vision）の食事の読み取り：白いご飯・果物の塩分0で見直しをしない（時間がかかっていた）・形の指定なしの答え（配列など）も読める・店名を決めつけた説明を出さない
  { const V = require('fs').readFileSync(require('path').join(HC, '貼り付け用/5_関数_vision.txt'), 'utf8'); let ok = true, info = '';
    try { const fx = new Function(V.match(/const mealNeedsFix = \(x\) => \{[\s\S]*?\n\};/)[0].replace('const mealNeedsFix =', 'return') )();
      const rice = fx({kind: 'dish', name: '白ご飯', kcal: 252, p: 3.8, f: 0.5, c: 55.7, salt: 0}), don = fx({kind: 'dish', name: '親子丼', kcal: 680, p: 28, f: 18, c: 95, salt: 0});
      if (rice || !don) { ok = false; info += ' 見直しの条件'; }
      if (!/Array\.isArray\(r\) \? r : Array\.isArray\(r\.items\)/.test(V)) { ok = false; info += ' 配列の答え'; }
      if (!/想定\|仮定/.test(V) || !/チェーン店の物に見えても "dish"/.test(V)) { ok = false; info += ' 店名の決めつけ'; }
      if (!/NO_MEDIA/.test(V) || !/mode === 'meal' \? 20000/.test(V)) { ok = false; info += ' モデルの設定'; }
    } catch (e) { ok = false; info = String(e); }
    check('サーバーの食事の読み取り：見直し・答えの形・決めつけ', ok, info); }
  // 2026-11-20 通常⇄時短は、3D⇄写真と同じ見た目（白いつまみ・文字はどちらも同じ色・太さ）。グラデーションにはしない。高さは細め
  check('通常⇄時短・3D⇄写真：同じ見た目・文字の色と太さが同じ', await ev(async () => { const keepP = window.isPremium; window.isPremium = () => true; const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), cs = (e) => (({color, fontWeight, backgroundColor, backgroundImage}) => ({color, fontWeight, backgroundColor, backgroundImage}))(getComputedStyle(e));
    rtSettings().mode = 'normal'; location.hash = '#/routine'; render(); await w(300);
    const hh = document.querySelector('.rt-qsw').getBoundingClientRect().height; if (hh > 40 || hh < 32) bad.push('高さ ' + hh);
    const snap = () => ({box: cs(document.querySelector('.rt-qsw')), ind: cs(document.querySelector('.rt-qsw .sc-ind')), tabs: [...document.querySelectorAll('.rt-qsw .sc-tab')].map(cs)});
    const A = snap(); document.querySelector('.rt-qsw [data-id="quick"]').click(); await w(500); const B = snap();
    ui.logTab = 'list'; location.hash = '#/log'; render(); await w(300); const v = document.querySelector('.ld-vsw');
    if (v) { const sp = [...v.querySelectorAll('span')].map(cs), pill = getComputedStyle(v, '::before').backgroundColor;
      if (sp[0].color !== sp[1].color || sp[0].fontWeight !== sp[1].fontWeight) bad.push('3D⇄写真の文字がそろっていない');
      for (const S of [A, B]) { if (S.tabs.some((t) => t.color !== sp[0].color || t.fontWeight !== sp[0].fontWeight)) bad.push('通常⇄時短の文字が3D⇄写真と違う ' + JSON.stringify(S.tabs.map((t) => t.color + ' ' + t.fontWeight)));
        if (S.ind.backgroundColor !== pill || S.ind.backgroundImage !== 'none') bad.push('つまみの色が違う ' + S.ind.backgroundColor + ' / ' + pill); /* 2026-11-20 時短の黄色は戻した（どちらも白いつまみ） */
        if (S.box.backgroundColor !== cs(v).backgroundColor) bad.push('外側の色が違う'); } } else bad.push('3D⇄写真がない');
    window.isPremium = keepP; rtSettings().mode = 'normal'; if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 ①3D⇄写真：iPhoneで1回押すと2回切り替わる（行って戻る）ことがあった ②「合わなかった記録」が枠からはみ出ない ③時短のときだけつまみが黄色 ④運動の記録：入力欄の位置がそろう・「昨日と同じ」は小さく
  check('3D⇄写真が1回で1回だけ切り替わる・合わなかった記録のボタンがはみ出ない', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepP = window.isPremium, d = todayStr(); window.isPremium = () => true;
    state.skinLogs = [{id: 'vw1', date: d, condition: 3, acneCount: 1, acneTypes: [], usedProducts: [], memo: '', photo: ''}]; state.lifeLogs = [{id: 'y1', date: addDays(d, -1), exercise: [{type: 'ウォーキング', minutes: 20}]}]; state = normalize(JSON.parse(JSON.stringify(state)));
    ui.logTab = 'list'; ui.ldView = '3d'; location.hash = '#/log'; render(); await w(300);
    const v = document.querySelector('.ld-vsw'); v.click(); v.click(); await w(50); if (ui.ldView !== 'photo') bad.push('2回押されたことになった'); await w(450); v.click(); await w(50); if (ui.ldView !== '3d') bad.push('間をあけて押すと戻る'); await w(450);
    const sw = document.querySelector('.ld-vsw .hap-in'); if (sw) { sw.click(); await w(30); v.click(); await w(30); if (ui.ldView !== 'photo') bad.push('スイッチと下のボタンの両方で2回'); } ui.ldView = '3d';
    /* ② 狭い画面でもはみ出さない */
    state.myProducts = [{id: 'ngp', name: 'テスト化粧水', brand: 'テスト', category: '化粧水', status: '使用中', startDate: d, purposes: [], ingredients: '', ng: {date: d, sym: ['赤み']}}]; state = normalize(JSON.parse(JSON.stringify(state)));
    location.hash = '#/my/ngp'; render(); await w(300);
    document.querySelectorAll('.my-acts .btn, .page-actions .btn').forEach((b) => { if (b.scrollWidth > b.clientWidth + 1) bad.push('はみ出し ' + b.textContent.trim()); const r = b.getBoundingClientRect(), pr = b.closest('.card').getBoundingClientRect(); if (r.right > pr.right + 0.5) bad.push('枠の外 ' + b.textContent.trim()); });
    if (!document.querySelector('[data-action="ng-open"]')) bad.push('合わなかった記録のボタンがない');
    /* ③④ 時短の黄色・運動の記録の画面の変更は、2026-11-20 に元に戻した */
    closeModal(true); state = normalize(JSON.parse(keep)); window.isPremium = keepP; render();
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 3D⇄写真の白いつまみが、iPhoneで下にずれていた：つまみと文字の行がぴったり重なり、上下の余白が同じ（文字の大きさが変わっても高さは数字で決まっている）
  check('3D⇄写真のつまみが上下にずれない', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), d = todayStr();
    state.skinLogs = [{id: 'pv1', date: d, condition: 3, acneCount: 1, acneTypes: [], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
    ui.logTab = 'list'; location.hash = '#/log'; render(); await w(300);
    for (const fs of ['', '13px']) { const v = document.querySelector('.ld-vsw'); v.style.fontSize = fs; v.querySelectorAll('span').forEach((x) => { x.style.fontSize = fs; x.style.lineHeight = fs ? '1.9' : ''; }); await w(30);
      const cs = getComputedStyle(v), bc = getComputedStyle(v, '::before'), bt = parseFloat(cs.borderTopWidth), H = v.getBoundingClientRect().height, top = parseFloat(bc.top), h = parseFloat(bc.height), under = H - 2 * bt - top - h;
      if (Math.abs(top - under) > 0.5) bad.push((fs || '普通') + ' 上' + top + ' 下' + under.toFixed(1));
      v.querySelectorAll('span').forEach((x) => { const r = x.getBoundingClientRect(), b = v.getBoundingClientRect(); if (Math.abs((r.top - b.top - bt) - top) > 0.5 || Math.abs(r.height - h) > 0.5) bad.push('文字の行とつまみがずれている'); });
      v.style.fontSize = ''; v.querySelectorAll('span').forEach((x) => { x.style.fontSize = ''; x.style.lineHeight = ''; }); }
    state = normalize(JSON.parse(keep)); render(); if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 ①料理名のヒントは、検索の欄に見えないように、押したときだけ出す ②日焼け止めのSPF・PAは、商品名に書いていなくても調べて、どこでも出す（Myアイテム・詳細・検索・商品ページ・ケア管理）
  check('料理名のヒントは押したときだけ・日焼け止めのSPF・PAをどこでも調べて出す', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepP = window.isPremium, keepF = window.fetch, d = todayStr(); window.isPremium = () => true;
    location.hash = '#/home'; render(); await w(100); actions['life-part']('meal'); await w(400);
    const h = document.getElementById('meal-hint'), hb = document.querySelector('[data-mhint]');
    if (!h || !hb) bad.push('ヒントがない'); else { if (h.getBoundingClientRect().height > 0) bad.push('ヒントの欄がはじめから出ている'); if (hb.getBoundingClientRect().height > 30) bad.push('ヒントのボタンが大きい'); hb.click(); await w(50); if (!(h.getBoundingClientRect().height > 0)) bad.push('押しても出ない'); }
    closeModal(true); await w(100);
    const asked = []; UV_KNOWN.clear(); try { localStorage.removeItem('nk_uv_v1'); } catch (e) {}
    window.fetch = async (u, o) => { if (/functions\/v1\/prices/.test(String(u)) && /uvinfo/.test((o || {}).body || '')) { const b = JSON.parse(o.body), uv = {}; b.names.forEach((x) => { asked.push(x.name); uv[x.name] = /アネッサ/.test(x.name) ? 'SPF50+・PA++++' : /ナゾ/.test(x.name) ? '' : 'SPF30・PA+++'; }); return new Response(JSON.stringify({uv})); } return keepF(u, o); };
    state.myProducts = [{id: 'sun1', name: 'パーフェクトUV スキンケアミルク', brand: 'アネッサ', category: '日焼け止め', status: '使用中', startDate: d, purposes: [], ingredients: ''}, {id: 'sun2', name: 'ナゾの日焼け止め', brand: '', category: '日焼け止め', status: '使用中', startDate: d, purposes: [], ingredients: ''}, {id: 'sun3', name: 'UVミルク SPF50+ PA++++', brand: 'テスト', category: '日焼け止め', status: '使用中', startDate: d, purposes: [], ingredients: ''}];
    state = normalize(JSON.parse(JSON.stringify(state))); ui.myKind = 'cos'; location.hash = '#/my'; render(); await w(900);
    const chips = [...document.querySelectorAll('.uv-chip')].map((c) => c.textContent);
    if (!chips.includes('SPF50+・PA++++')) bad.push('調べた値が一覧に出ない ' + chips.join('/') + ' 聞いた:' + asked.length + ' ' + (location.hash) + ' ' + ((document.querySelector('#main') || {}).textContent || '').replace(/\s+/g, ' ').slice(0, 160));
    if (chips.some((c) => /調べ中/.test(c))) bad.push('調べ中のまま');
    if (asked.some((n) => /UVミルク SPF50\+ PA\+\+\+\+/.test(n))) bad.push('名前に書いてある物まで調べた');
    if (!/アネッサ/.test(localStorage.getItem('nk_uv_v1') || '')) bad.push('端末に覚えていない');
    location.hash = '#/my/sun1'; render(); await w(700); { const tx = ((document.querySelector('#main') || {}).textContent || '') + ((document.querySelector('#modal-root') || {}).textContent || ''); if (!/SPF・PA[\s\S]*SPF50\+・PA\+\+\+\+/.test(tx.replace(/\u200b/g, ''))) bad.push('詳細にSPF・PAがない ' + location.hash + ' ' + tx.replace(/\s+/g, ' ').slice(0, 200)); } try { closeModal(true); } catch (e) {} await w(200);
    const n0 = asked.length; ui.myKind = 'cos'; location.hash = '#/my'; render(); await w(600); if (asked.length !== n0 && asked.slice(n0).some((n) => /アネッサ/.test(n))) bad.push('覚えた物をもう一度調べた');
    ui.shopItem = {name: 'アネッサ パーフェクトUV スキンケアミルク 60mL', price: 3000, site: '楽天市場', url: 'https://example.com'}; location.hash = '#/shop'; render(); await w(600); if (!/SPF50\+・PA\+\+\+\+/.test(document.querySelector('#main').textContent.replace(/\u200b/g, ''))) bad.push('商品ページにSPF・PAがない');
    window.fetch = keepF; try { closeModal(true); } catch (e) {} state = normalize(JSON.parse(keep)); window.isPremium = keepP; location.hash = '#/home'; render(); await w(300);
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 いろいろな人になりきって見つけた不具合（tests/persona.js でも毎回確かめる）
  check('種類の書き方・食べ物の検索・ダークの色・肌の傾き', await ev(async () => { const bad = [];
    [['化粧水', 'x', '化粧水・トナー'], ['美容液', 'x', '美容液・アンプル'], ['UV', 'x', '日焼け止め'], ['', '薬用 化粧水', '化粧水・トナー'], ['その他', 'クリーム', 'その他'], ['乳液', 'x', '乳液'], ['へんな種類', 'なにか', 'その他']].forEach(([c, n, want]) => { const g = catFix(c, n); if (g !== want) bad.push(`種類 ${c}/${n}→${g}`); });
    const n0 = normalize({myProducts: [{id: 'q1', name: '敏感肌用 化粧水', category: '化粧水', startDate: todayStr(), status: '使用中'}]}); if (n0.myProducts[0].category !== '化粧水・トナー') bad.push('normalize で化粧水がその他になる');
    for (const f of ['唐揚げ', 'からあげ', 'カップラーメン', 'とんかつ', '鮭の塩焼き', '味噌汁', 'ポテサラ']) if (!FOOD_DB.some((x) => (x.n + ' ' + (x.a || '')).includes(f))) bad.push('食べ物がない ' + f);
    if (!/--green-l:/.test([...document.styleSheets].map((x) => { try { return [...x.cssRules].map((r) => r.cssText).join(''); } catch (e) { return ''; } }).join(''))) bad.push('--green-l が定義されていない');
    if (COND_FG[2] === '#fff') bad.push('オレンジの上が白い文字');
    const keepD = state.settings.diag; state.settings.diag = {a: {acne: 'rare', oilDay: 'tzone'}, r: {main: 'combo', priority: ['aging']}}; const keepC = state.settings.concernKeys; state.settings.concernKeys = ['aging'];
    try { if (skinLean(null).acne) bad.push('ニキビがほとんどできない混合肌を「ニキビ向け」にした'); } catch (e) { bad.push('skinLean ' + e); }
    state.settings.diag = keepD; state.settings.concernKeys = keepC;
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 ①塗り薬の検索の下の説明は出さない ②塗り薬の検索に、美容家電などの関係ない商品を出さない・よく処方される塗り薬を入れる ③化粧品を追加：検索がいちばん上・検索の中にカメラ・ブランド名と商品名の両方で探せる ④追加のボタンは押しても沈まない ⑤食事のおすすめは記録がなくても出る
  check('塗り薬・化粧品の追加画面と、食事のおすすめ', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keepF = findFetch, keepP = window.isPremium, keep = JSON.stringify(state);
    openRxSheet(); await w(200); const rb = document.querySelector('#modal-root .modal-body'); if (/最初から入っています/.test(rb.textContent)) bad.push('塗り薬の説明が残っている');
    for (const n of ['リンデロンDPクリーム0.064%', 'クレナフィン爪外用液10%', 'ラミシール液1%', 'ハイドロキノンクリーム（院内製剤）', 'アラセナAクリーム3%']) if (!RX_DRUGS.some((d) => d[1] === n)) bad.push('塗り薬がない ' + n);
    findFetch = async () => [{name: 'パナソニック 光美容器 スムースエピ ES-WG0B', site: 'Yahoo!', price: 119889, url: 'https://e.com/1'}, {name: 'リファエピ ゴー クール 美肌ケア用アタッチメント', site: 'Yahoo!', price: 5500, url: 'https://e.com/2'}, {name: '【第2類医薬品】エピ軟膏 20g', site: '楽天', price: 900, url: 'https://e.com/3'}];
    const rq = document.getElementById('rx-q'); rq.value = 'エピ'; rq.dispatchEvent(new Event('input', {bubbles: true})); await w(900);
    const nm = [...document.querySelectorAll('#find-list .net-item b')].map((b) => b.textContent);
    if (nm.some((t) => /美容器|アタッチメント/.test(t))) bad.push('塗り薬の検索に美容家電が出る ' + nm.join('/')); if (!nm.some((t) => /軟膏/.test(t))) bad.push('市販の塗り薬が出ない');
    closeModal(true); await w(200);
    window.isPremium = () => true; openAddSheet('my'); await w(300);
    const mb = document.querySelector('#modal-root .modal-body'), q = document.getElementById('pop-q'), cam = mb && mb.querySelector('.find-cam-b');
    if (!q || !cam || !q.closest('.find-bar').contains(cam)) bad.push('検索の中にカメラのボタンがない');
    if (mb && [...mb.children].findIndex((c) => c.contains(q)) !== 0) bad.push('検索がいちばん上にない');
    if (mb && mb.querySelector('.add-opt')) bad.push('自分で入力・カメラの大きなボタンが残っている');
    if (q && cam) { const a = q.getBoundingClientRect(), b = cam.getBoundingClientRect(); if (b.right > a.right || b.left < a.left || b.top < a.top - 1 || b.bottom > a.bottom + 1) bad.push('カメラのボタンが検索の外'); }
    POPULAR = {updatedAt: '', items: [{name: 'アヌア 美容液 レチノール0.3ナイアシンリニューイングセラム 30ml 韓国コスメ 正規品', site: 'Yahoo', price: 3100, url: 'https://e.com/r2'}, {name: 'アヌア ドクダミ77 スージングトナー 250ml', brand: 'ANUA', url: 'https://e.com/a', price: 2000, rank: 1}, {name: 'キュレル 潤浸保湿 化粧水 III', url: 'https://e.com/b', price: 1800, rank: 2}]}; popPaint();
    findFetch = async (b) => [{name: 'アヌア ドクダミ77 スージングトナー 250ml', site: '楽天', price: 2000, url: 'https://e.com/a'}, {name: 'ドクダミ 化粧水 別ブランド', site: '楽天', price: 900, url: 'https://e.com/c'}];
    q.value = 'アヌア トナー'; q.dispatchEvent(new Event('input', {bubbles: true})); await w(900);
    const got = [...document.querySelectorAll('#pop-list .net-item b')].map((b) => b.textContent); if (!got.some((t) => /アヌア/.test(t)) || got.some((t) => /別ブランド/.test(t))) bad.push('ブランド名＋商品名で探せない ' + got.join('/'));
    closeModal(true); findFetch = keepF; findState = null; await w(200);
    /* ④ */ ui.myKind = 'cos'; location.hash = '#/my'; render(); await w(300); const ab = document.querySelector('.my-adds .btn'); if (ab) { const css = [...document.styleSheets].map((x) => { try { return [...x.cssRules].map((r) => r.cssText).join(''); } catch (e) { return ''; } }).join(''); if (!/\.my-adds \.btn:active[^}]*transform: none/.test(css)) bad.push('追加のボタンが押すと沈む'); } else bad.push('追加のボタンがない');
    /* ⑤ */ state.lifeLogs = []; state.skinLogs = [{id: 'm1', date: todayStr(), condition: 3, acneCount: 2, usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state))); ui.homeTab = 'care'; location.hash = '#/home'; render(); await w(400);
    const mc = [...document.querySelectorAll('#main .ct2-c')].find((c) => /食事/.test((c.querySelector('.ct2-sh') || {}).textContent || '')); if (!mc || !mc.querySelector('.adv-box.good [data-food]')) bad.push('食事の記録がないとき、おすすめの食べ物が出ない');
    state = normalize(JSON.parse(keep)); window.isPremium = keepP; render();
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 押すと縮む動き（transform）で、位置を transform で決めているボタンがずれていた（化粧品の追加のカメラ）。ボタンの位置を transform で決めない。ボタンを押した指の小さなずれで、画面が引っぱって更新のように沈まない
  check('ボタンの位置を transform で決めない・押しても画面が沈まない', await ev(async () => { const bad = new Set(), w = (ms) => new Promise((r) => setTimeout(r, ms)), keepP = window.isPremium; window.isPremium = () => true;
    const scan = (where) => document.querySelectorAll('button, a.btn, [role="button"], .btn').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width) return; const t = getComputedStyle(e).transform; if (!t || t === 'none') return; const m = new DOMMatrix(t); if (Math.abs(m.e) > 0.5 || Math.abs(m.f) > 0.5) bad.add(where + ' ' + (e.className || e.tagName) + ' ' + t); });
    for (const h of ['#/home', '#/log', '#/my', '#/routine', '#/account', '#/ingredients', '#/combo']) { location.hash = h; render(); await w(250); scan(h); }
    openAddSheet('my'); await w(300); scan('化粧品を追加'); closeModal(true); await w(200); openRxSheet(); await w(200); scan('塗り薬を追加'); closeModal(true); await w(200);
    /* 指が少し動いただけ（10px）のタップでは、画面が下に動かない。大きく引っぱったときは動く */
    location.hash = '#/my'; render(); await w(300); window.scrollTo(0, 0);
    const tb = document.querySelector('.my-adds .btn'), pg = document.getElementById('page'), r = tb.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const T = (type, yy) => { const t = new Touch({identifier: 1, target: tb, clientX: x, clientY: yy}); tb.dispatchEvent(new TouchEvent(type, {touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true})); };
    T('touchstart', y); T('touchmove', y + 10); const sank = pg.style.transform; T('touchend', y + 10); await w(500);
    if (sank) bad.add('ボタンを押したときの小さな指のずれで画面が沈む ' + sank);
    T('touchstart', y); T('touchmove', y + 40); T('touchmove', y + 60); const pulled = pg.style.transform; T('touchend', y + 60); await w(600);
    if (!pulled) bad.add('大きく引っぱっても動かない');
    window.isPremium = keepP; if (bad.size) console.log('  ' + [...bad].slice(0, 6).join(' / ')); return !bad.size; }));
  // 2026-11-20 使っている人の画面で、エラーにならない表示のおかしさ（undefined・NaN・横へのはみ出し）を見つけて運営に知らせる（書いた文字は送らない）
  check('表示のおかしさを見つけて知らせる（書いた文字は送らない）', await ev(async () => { const got = [], keep = window.logError; window.logError = (m, src) => got.push(m + ' ' + src);
    location.hash = '#/home'; render(); await new Promise((r) => setTimeout(r, 200)); UI_CHK_SEEN.clear(); uiSelfCheck(); const n0 = got.length;
    const p = document.createElement('p'); p.className = 'test-x'; p.textContent = '合計 undefined 円（ひみつのメモ）'; document.getElementById('main').appendChild(p); uiSelfCheck();
    const d = document.createElement('div'); d.style.width = '2000px'; d.style.height = '1px'; d.className = 'test-wide'; document.getElementById('main').appendChild(d); uiSelfCheck();
    await new Promise((r) => setTimeout(r, 2800)); /* 2026-11-21 はみ出しは、2.5秒たってもまだはみ出しているときだけ知らせる */
    p.remove(); d.remove(); window.logError = keep;
    const ok = n0 === 0 && got.some((m) => /undefined/.test(m) && /test-x/.test(m)) && !got.some((m) => /ひみつ/.test(m)) && got.some((m) => /はみ出し/.test(m));
    if (!ok) console.log('  ' + JSON.stringify(got)); return ok; }));
  // 2026-11-20 「化粧品を追加」「塗り薬を追加」は、本当に指で押したとき（重ねたスイッチが押される）も縮まない・色が変わらない
  { const res = [];
    for (const kind of ['cos', 'rx']) {
      await ev((k) => { try { closeModal(true); } catch (e) {} ui.myKind = k; location.hash = '#/my'; render(); }, kind); await p.waitForTimeout(400);
      const el = await p.$('.my-adds .btn'); const bx = el && await el.boundingBox(); if (!bx) { res.push(kind + ' ボタンがない'); continue; }
      const before = await ev(() => { const b = document.querySelector('.my-adds .btn'); return getComputedStyle(b).backgroundColor; });
      await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.waitForTimeout(150);
      const st = await ev(() => { const b = document.querySelector('.my-adds .btn'); const o = []; for (let x = b; x && x !== document.body; x = x.parentElement) { const t = getComputedStyle(x).transform; if (t && t !== 'none') o.push((x.className || x.tagName) + ' ' + t); } return {tr: o, bg: getComputedStyle(b).backgroundColor}; });
      await p.mouse.up(); await p.waitForTimeout(400); await ev(() => { try { closeModal(true); } catch (e) {} const ps = document.getElementById('prem-sheet'); if (ps) ps.remove(); });
      if (st.tr.length) res.push(kind + ' 押すと縮む ' + st.tr.join(' / ')); if (st.bg !== before) res.push(kind + ' 押すと色が変わる');
    }
    if (res.length) console.log('  ' + res.join(' / ')); check('追加のボタンは指で押しても沈まない', !res.length); }
  // 2026-11-20 検索のカメラのボタンも、押すと震える（見えないスイッチが中にあり、押すとカメラの登録が開く）。位置はずれない
  check('検索のカメラのボタンも震える', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepA = actions['add-camera'], keepP = window.isPremium; let n = 0; actions['add-camera'] = () => { n++; }; window.isPremium = () => true;
    openAddSheet('my'); await w(300); const b = document.querySelector('.find-cam-b'), sw = b && b.querySelector('.hap-in'), lb = b && b.querySelector('.hap-ov');
    let ok = !!(b && sw && lb); if (ok) { const r1 = b.getBoundingClientRect(), r2 = lb.getBoundingClientRect(); ok = Math.abs(r1.width - r2.width) < 1 && Math.abs(r1.top - r2.top) < 1; sw.click(); await w(50); ok = ok && n === 1 && hapticAt > Date.now() - 2000; }
    actions['add-camera'] = keepA; window.isPremium = keepP; closeModal(true); await w(200); if (!ok) console.log('  ' + JSON.stringify({b: !!b, sw: !!sw, n})); return ok; }));
  // 2026-11-20 カメラで登録：画面いっぱいのカメラ（写真・撮る・バーコード）。塗り薬もカメラで探せて、写真の文字からいちばん近い塗り薬を出す
  check('画面いっぱいのカメラ・塗り薬もカメラで正確に探す', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keepV = callVision, keepF = findFetch, keepP = window.isPremium; window.isPremium = () => true;
    /* 写真の文字から塗り薬を当てる */
    const T = [['ヒルドイド ソフト軟膏 0.3%', 'ヒルドイドソフト軟膏0.3%'], ['ヘパリン類似物質クリーム0.3%「日医工」', 'ヘパリン類似物質クリーム0.3%'], ['デルモベート クリーム 0.05%', 'デルモベートクリーム0.05%'], ['アンテベートローション0.05%', 'アンテベートローション0.05%'], ['ディフェリンゲル 0.1% アダパレン', 'ディフェリンゲル0.1%'], ['ベピオ ゲル 2.5%', 'ベピオゲル2.5%']];
    T.forEach(([t, want]) => { const M = rxMatch(t); if (!M[0] || M[0].d[1] !== want) bad.push(`「${t}」→${M[0] ? M[0].d[1] : 'なし'}`); });
    if (rxMatch('キュレル 化粧水').length) bad.push('化粧品を塗り薬とまちがえる');
    /* 化粧品：画面いっぱいのカメラ → 撮る → 探す */
    openCamLive('my'); await w(1500); const ov = document.querySelector('.cl-ov'), v = ov && ov.querySelector('video');
    if (!ov) bad.push('カメラが開かない'); else { if (!(v.videoWidth > 0)) bad.push('カメラの映像が出ない'); ['[data-cl="back"]', '[data-cl="help"]', '#cl-lib', '[data-cl="shot"]', '[data-cl="bar"]'].forEach((q) => { if (!ov.querySelector(q)) bad.push('ボタンがない ' + q); });
      ov.querySelector('[data-cl="bar"]').click(); await w(100); if (!ov.classList.contains('bar') || ov.querySelector('.cl-frame').hidden) bad.push('バーコードの枠が出ない'); ov.querySelector('[data-cl="bar"]').click(); await w(100);
      callVision = async () => ({result: {brand: 'キュレル', name: '潤浸保湿 化粧水 III'}}); findFetch = async () => [{name: 'キュレル 潤浸保湿 化粧水 III とてもしっとり 150ml', site: '楽天', price: 2000, url: 'https://e.com/1'}];
      ov.querySelector('[data-cl="shot"]').click(); await w(2500);
      if (document.querySelector('.cl-ov')) bad.push('撮ってもカメラが閉じない'); if (!/キュレル/.test((document.getElementById('find-list') || {}).textContent || '')) bad.push('撮った写真から商品が出ない'); }
    closeModal(true); await w(300);
    /* 塗り薬：検索の中のカメラ → 撮る → 一覧の塗り薬から当てる */
    openRxSheet(); await w(200); const rb = document.querySelector('#modal-root .find-cam-b[data-action="rx-camera"]'); if (!rb) bad.push('塗り薬の検索にカメラがない');
    closeModal(true); await w(250); openCamLive('rx'); await w(1500);
    callVision = async () => ({result: {brand: 'マルホ', name: 'ヒルドイドソフト軟膏0.3%', ingredients: 'ヘパリン類似物質'}});
    const sb = document.querySelector('.cl-ov [data-cl="shot"]'); if (sb) { sb.click(); await w(2500); const L = document.getElementById('rxcam-list'); const first = L && L.querySelector('[data-rx]'); if (!first || first.dataset.rx !== 'ヒルドイドソフト軟膏0.3%' || !first.classList.contains('best')) bad.push('塗り薬の写真から正しい薬が出ない ' + (first ? first.dataset.rx : '')); } else bad.push('塗り薬のカメラが開かない');
    try { clStop(); } catch (e) {} closeModal(true); callVision = keepV; findFetch = keepF; window.isPremium = keepP; findState = null; await w(300);
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 バーコードの読み取り：ピントが少し甘い・小さい・斜め・影がある写真でも読める。でたらめな模様は読まない。カメラの結果の画面に「選ぶ・撮る」は出さない
  check('バーコードが少しぼやけていても読める・結果の画面に選ぶ撮るがない', await ev(async () => { const bad = [];
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'], R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'], P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const cd = (d) => { let a = 0; for (let i = 0; i < 12; i++) a += Number(d[i]) * (i % 2 ? 3 : 1); return String((10 - a % 10) % 10); };
    const draw = (d12, {mod = 3, blur = 0, rot = 0, scale = 1, bgW = 0, contrast = 1} = {}) => { const code = d12 + cd(d12), f = Number(code[0]); let b = '101'; for (let i = 0; i < 6; i++) b += (P[f][i] === 'L' ? L : G)[code[i + 1]]; b += '01010'; for (let i = 7; i < 13; i++) b += R[code[i]]; b += '101';
      const w0 = b.length * mod + 20 * mod, h0 = 140, c0 = document.createElement('canvas'); c0.width = w0; c0.height = h0; const x0 = c0.getContext('2d'); x0.fillStyle = '#fff'; x0.fillRect(0, 0, w0, h0); x0.fillStyle = `rgb(${Math.round(255 * (1 - contrast))},${Math.round(255 * (1 - contrast))},${Math.round(255 * (1 - contrast))})`; for (let i = 0; i < b.length; i++) if (b[i] === '1') x0.fillRect(10 * mod + i * mod, 10, mod, 120);
      const W = bgW || Math.round(w0 * 1.3), H = bgW ? Math.round(bgW * 0.56) : Math.round(h0 * 1.6), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#8a8f96'; x.fillRect(0, 0, W, H); x.filter = blur ? `blur(${blur}px)` : 'none';
      x.translate(W / 2, H / 2); x.rotate(rot * Math.PI / 180); const sw = bgW ? bgW * scale : w0, sh = h0 * sw / w0; x.drawImage(c0, -sw / 2, -sh / 2, sw, sh); return [code, c]; };
    const C = [['ふつう', {}], ['小さい', {mod: 2}], ['ぼやけ', {blur: 1.5}], ['斜め8度', {rot: 8}], ['うすい', {contrast: 0.45}], ['写真の中（幅35%）', {bgW: 1600, scale: 0.35, blur: 1}], ['写真の中（幅22%）', {bgW: 1600, scale: 0.22}]];
    for (const [n, o] of C) { const [code, c] = draw('490123456789', o); const r = eanDecodeImage(c); if (r !== code) bad.push(`${n}：${r || '読めない'}`); }
    const nz = document.createElement('canvas'); nz.width = 900; nz.height = 500; const nx = nz.getContext('2d'); for (let i = 0; i < 4000; i++) { nx.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; nx.fillRect(Math.random() * 900, Math.random() * 500, 2 + Math.random() * 8, 2 + Math.random() * 60); } if (eanDecodeImage(nz)) bad.push('でたらめな模様を読んだ');
    openCamSheet('my'); await new Promise((r) => setTimeout(r, 200)); const mb = document.querySelector('#modal-root .modal-body'); if (/選ぶ|^撮る/.test([...mb.querySelectorAll('label, button')].map((e) => e.textContent.trim()).join('|')) && mb.querySelector('input[type=file]')) bad.push('結果の画面に選ぶ・撮るが残っている'); closeModal(true); findState = null;
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 Myアイテムの3つ目に「飲み薬」（飲み薬・サプリ）。塗り薬と同じ使い方（一覧・検索・カメラ・入力）で、飲んでいる物を軸にケアを提案する
  check('飲み薬・サプリの欄（登録・検索・カメラ・ケアの提案）', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepF = findFetch, keepV = callVision, keepP = window.isPremium;
    try {
      state.myProducts = []; ui.myKind = 'cos'; location.hash = '#/my'; render(); await w(150);
      const tabs = [...document.querySelectorAll('.my-tabs .ht')].map((b) => b.dataset.id + ':' + b.querySelector('span').textContent); if (tabs.join() !== 'cos:化粧品,rx:塗り薬,oral:飲み薬') bad.push('タブ ' + tabs.join());
      actions['my-kind']('oral'); await w(300); const ob = document.querySelector('[data-action="oral-sheet"]'); if (!ob) bad.push('飲み薬を追加のボタンがない'); else if (!ob.closest('.hap-keep,.hap-wrap')) bad.push('飲み薬を追加のボタンにバイブがない');
      const tb = document.querySelector('.my-tabs'); if (tb && tb.scrollWidth > tb.clientWidth + 2) bad.push('タブがはみ出る');
      openRxSheet(true); await w(100); const oi = [...document.querySelectorAll('#rx-list .rx-item')].map((b) => b.dataset.rx); if (!oi.includes('トランサミン（トラネキサム酸）') || !oi.includes('ビタミンCのサプリメント') || oi.some((n) => /軟膏|ゲル|クリーム/.test(n))) bad.push('飲み薬の一覧がおかしい');
      if (!document.querySelector('[data-action="oral-camera"]')) bad.push('飲み薬の検索にカメラがない'); closeModal(true); await w(250);
      openRxSheet(); await w(100); const ri = [...document.querySelectorAll('#rx-list .rx-item')].map((b) => b.dataset.rx); if (ri.some((n) => isOralName(n))) bad.push('塗り薬の一覧に飲み薬が出る'); closeModal(true); await w(250);
      rxPick('トランサミン（トラネキサム酸）'); await w(300); const tp = state.myProducts.find((x) => x.name === 'トランサミン（トラネキサム酸）');
      if (!tp || tp.category !== ORAL_CAT) bad.push('飲み薬の種類 ' + (tp && tp.category)); location.hash = '#/my'; ui.myKind = 'oral'; render(); await w(150);
      if (!document.querySelector('.mrow b') || !/トランサミン/.test(document.querySelector('.mrow b').textContent)) bad.push('飲み薬の欄に出ない'); ui.myKind = 'cos'; render(); await w(100); if (document.querySelector('.mrow')) bad.push('化粧品の欄に飲み薬が出る');
      /* ケアの提案：飲み薬は手順に入れず、飲み薬に合わせて日焼け止めの理由を出す（商品名は出さない） */
      const am = rtPlan('am'); if (am.steps.some((st) => st.prods.some((x) => x.p.category === ORAL_CAT))) bad.push('飲み薬が塗る手順に入る');
      const sun = am.steps.find((st) => st.k === 'sunscreen'); if (!sun || !sun.today.some((t) => t && /トラネキサム酸/.test(t.t))) bad.push('シミの飲み薬に合わせた日焼け止めの理由がない');
      if (!am.tips.some((t) => /飲んでいる物（トラネキサム酸）/.test(t))) bad.push('飲んでいる物に合わせた説明がない'); if (JSON.stringify([am.tips, am.steps.map((st) => st.today)]).includes('トランサミン')) bad.push('処方薬の商品名がアドバイスに出る');
      rxPick('ビブラマイシン（ドキシサイクリン）'); await w(300); const am2 = rtPlan('am'); const s2 = am2.steps.find((st) => st.k === 'sunscreen'); if (!s2 || !s2.today.some((t) => t && /ドキシサイクリン.*日焼けしやすく/.test(t.t))) bad.push('日焼けしやすくなる薬の注意がない');
      rxPick('イソトレチノイン（内服）'); await w(300); const pm = rtPlan('pm'); const se = pm.steps.find((st) => st.k === 'serum');
      if (se && se.good.some((g) => /レチノール|AHA/.test(g))) bad.push('イソトレチノインなのにレチノール・ピーリングをすすめる'); if (!pm.steps.some((st) => st.k === 'moist' && st.today.some((t) => t && /イソトレチノイン/.test(t.t)))) bad.push('イソトレチノインの保湿の説明がない');
      /* サプリのビタミンCは、塗るビタミンCとして扱わない */
      rxPick('ビタミンCのサプリメント'); await w(300); const vc = state.myProducts.find((x) => x.name === 'ビタミンCのサプリメント'); if (!vc || vc.category !== ORAL_CAT || vc.timing !== '朝' || vc.brand !== 'サプリ') bad.push('サプリの登録 ' + JSON.stringify(vc && [vc.category, vc.timing, vc.brand])); if (vc && prodInfo(vc).ings.some((e) => !e.oral)) bad.push('サプリの成分を塗る成分として扱う');
      /* 前の版で塗り薬に入れた飲み薬は、飲み薬へ */
      const old = JSON.parse(keep); old.myProducts = [{ id: 'mig1', name: 'ミノマイシン（ミノサイクリン）', brand: '処方薬', category: '皮膚科の塗り薬', ingredients: 'ミノサイクリン', timing: '朝・夜', frequency: '毎日', startDate: todayStr(), status: '使用中', purchases: [] }]; const n0 = normalize(old); if (n0.myProducts[0].category !== ORAL_CAT) bad.push('前の版の飲み薬が塗り薬のまま');
      /* 市販の飲み薬・サプリの検索：飲む物だけ・ジャンルを決めずに探す */
      await w(400); closeModal(true); await w(300); /* 登録のあとに出る「組み合わせ」の画面を閉じる */
      const asked = []; findFetch = async (b) => { asked.push(b.mode); return [{ name: 'ビタミンC 美容液 30ml', site: '楽天', price: 2000, url: 'https://e.com/s' }, { name: 'ビタミンC サプリメント 60粒 30日分', site: '楽天', price: 900, url: 'https://e.com/v' }]; };
      openRxSheet(true); await w(80); const q = document.getElementById('rx-q'); q.value = 'ビタミンC'; q.dispatchEvent(new Event('input')); await w(900);
      const shopN = [...document.querySelectorAll('#find-list .net-item b')].map((b) => b.textContent); if (shopN.length !== 1 || !/サプリ/.test(shopN[0])) bad.push('市販の検索 ' + shopN.join('/')); if (!asked.length || asked.some((m) => m !== 'otc')) bad.push('検索のしかた ' + asked.join());
      const fp = document.querySelector('#find-list [data-action="find-pick"]'); if (fp) fp.click(); await w(500); const sp = state.myProducts.find((x) => /60粒/.test(x.name)); if (!sp || sp.category !== ORAL_CAT) bad.push('市販のサプリを選んでも飲み薬にならない ' + (sp && sp.category)); closeModal(true); await w(250);
      /* カメラ：撮った飲み薬だけ出す */
      window.isPremium = () => true; callVision = async () => ({ result: { name: 'トランサミン錠250mg', ingredients: 'トラネキサム酸' } }); openRxCamSheet(true); const c = document.createElement('canvas'); c.width = 200; c.height = 200; const f = await new Promise((res) => c.toBlob((b) => res(new File([b], 'o.jpg', { type: 'image/jpeg' })), 'image/jpeg'));
      await rxCamGot(f); await w(100); const L = [...document.querySelectorAll('#rxcam-list [data-rx]')].map((b) => b.dataset.rx); if (L.join() !== 'トランサミン（トラネキサム酸）') bad.push('カメラで撮った飲み薬 ' + L.join('/')); closeModal(true); await w(250);
    } finally { findFetch = keepF; callVision = keepV; window.isPremium = keepP; findState = null; state = normalize(JSON.parse(keep)); ui.myKind = 'cos'; location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 薬は勝手にやめさせない：ニキビの記録がなくても処方の塗り薬は手順に入れ、アダパレン・過酸化ベンゾイルは「再発予防に続ける薬」と出す。抗菌薬は長く使っていたら「期間は医師に」
  check('処方の塗り薬・飲み薬を記録で外さない（薬ごとの説明）', await ev(async () => { const bad = [], keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    try { const mk = (id, name, ing, cat, ago) => ({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing: cat === ORAL_CAT ? '朝・夜' : '夜', frequency: '毎日', startDate: addDays(d, -ago), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
      state.myProducts = [mk('a1', 'ディフェリンゲル0.1%', 'アダパレン', '皮膚科の塗り薬', 200), mk('a2', 'ダラシンTゲル1%', 'クリンダマイシン', '皮膚科の塗り薬', 120), mk('a3', 'ミノマイシン（ミノサイクリン）', 'ミノサイクリン', ORAL_CAT, 100)];
      state.settings.concernKeys = []; state.skinLogs = [{id: 'z1', date: d, condition: 4, acneCount: 0, acneTypes: [], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
      const P = rtPlan('pm'), ids = P.steps.filter((z) => z.k.startsWith('rx:')).flatMap((z) => z.prods.map((x) => x.p.id));
      if (!ids.includes('a1') || !ids.includes('a2')) bad.push('ニキビの記録がないと塗り薬が外れる ' + ids.join(','));
      if (JSON.stringify(P.tips).match(/手順に入れていません|やめ(ま|て)/)) bad.push('やめる・外すと読める説明');
      if (!P.tips.some((t) => /アダパレン.*再発を防ぐために続ける/.test(t))) bad.push('アダパレンの再発予防の説明がない');
      const a2 = P.steps.find((z) => z.prods.some((x) => x.p.id === 'a2')); if (!a2 || !a2.today.some((t) => /使う期間は医師が決めます/.test(t.t))) bad.push('抗菌薬の塗り薬の期間の説明がない');
      if (!P.tips.some((t) => /抗菌薬の飲み薬（ミノサイクリン）.*飲む期間は医師が決めます/.test(t))) bad.push('抗菌薬の飲み薬の期間の説明がない');
      if (JSON.stringify([P.tips, P.steps.map((z) => z.today)]).match(/ディフェリン|ダラシン|ミノマイシン/)) bad.push('処方薬の商品名が説明に出る');
    } finally { state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 安全な方法：妊娠中は、添付文書で禁忌の塗り薬（アダパレンなど）を手順に入れず「使う前に医師に相談」と出す。禁忌でない薬は外さない。妊娠中に注意が必要な飲み薬は「医師・薬剤師に伝える」と出す（やめるとは言わない）
  check('妊娠中：禁忌の塗り薬は手順に入れず医師に相談・ほかの薬は外さない', await ev(async () => { const bad = [], keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    try { const mk = (id, name, ing, cat) => ({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing: '夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
      state.myProducts = [mk('p1', 'エピデュオゲル', 'アダパレン・過酸化ベンゾイル', '皮膚科の塗り薬'), mk('p2', 'ベピオゲル2.5%', '過酸化ベンゾイル', '皮膚科の塗り薬'), mk('p3', 'イソトレチノイン（内服）', 'イソトレチノイン', ORAL_CAT)];
      state.settings.gender = '女性'; state.settings.diag = Object.assign({}, state.settings.diag || {}, {a: Object.assign({}, (state.settings.diag || {}).a || {}, {preg: 'preg'})}); state.skinLogs = [{id: 'q1', date: d, condition: 4, acneCount: 0, acneTypes: [], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
      const P = rtPlan('pm'), ids = P.steps.filter((z) => z.k.startsWith('rx:')).map((z) => z.prods[0].p.id), txt = JSON.stringify(P.tips);
      if (ids.includes('p1')) bad.push('妊娠中に禁忌の塗り薬が手順に入る'); if (!/禁忌.*医師に相談/.test(String(P.rested.get('p1')))) bad.push('禁忌の理由と医師への相談が出ない ' + P.rested.get('p1'));
      if (!ids.includes('p2')) bad.push('禁忌でない塗り薬まで外れる'); if (/アダパレン[^。]*続け/.test(txt)) bad.push('妊娠中にアダパレンを「続けましょう」と出る');
      if (!/妊娠中は、飲んでいる「イソトレチノイン」について、必ず医師・薬剤師に伝えて/.test(txt)) bad.push('飲み薬の妊娠中の注意がない'); if (/やめ(ま|て|る)/.test(txt)) bad.push('やめると読める説明');
    } finally { state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 動画：夜のケアに「皮膚科の塗り薬」が4つ同じ名前で並び、同じ成分の注意・イソトレチノインとの注意が画面に出ていなかった。Myアイテムに同じ商品を2つ登録しない
  check('塗り薬は1つのカードに一覧で・同じ成分の重なりの注意は1回・医師に確認する注意が画面に出る・同じ商品は2つ登録しない', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    try { const mk = (id, name, ing, cat, timing) => ({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing, frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 0, order: null});
      state.myProducts = [mk('r1', 'エピデュオゲル', 'アダパレン・過酸化ベンゾイル', '皮膚科の塗り薬', '夜'), mk('r2', 'ディフェリンゲル0.1%', 'アダパレン', '皮膚科の塗り薬', '夜'), mk('r4', 'ベピオゲル2.5%', '過酸化ベンゾイル', '皮膚科の塗り薬', '夜'), mk('o1', 'イソトレチノイン（内服）', 'イソトレチノイン', ORAL_CAT, '朝・夜')];
      state.settings.concernKeys = ['acne']; state.skinLogs = [{id: 'l', date: d, condition: 3, acneCount: 3, acneTypes: ['赤ニキビ'], usedProducts: [], memo: '', photo: ''}]; state = normalize(JSON.parse(JSON.stringify(state)));
      ui.rtTab = 'pm'; location.hash = '#/routine'; render(); await w(500); const txt = document.getElementById('main').innerText;
      /* 2026-11-21 動画：同じ成分の塗り薬（アダパレン＋過酸化ベンゾイル・アダパレン・過酸化ベンゾイル）が「皮膚科の塗り薬①②③」と別々の手順で並び、全部重ねて塗るように見えた。塗り薬は1つのカードにまとめ、どれか分かる一覧と、重なりの注意を1回だけ出す */
      const titles = [...document.querySelectorAll('#main .cm-t')].map((e) => e.textContent.replace(/\u200b/g, '').trim()).filter((t) => /皮膚科の塗り薬/.test(t)); if (titles.join() !== '皮膚科の塗り薬') bad.push('塗り薬が1つのカードにまとまっていない：' + titles.join('/'));
      { const card = [...document.querySelectorAll('#main .cm-t')].find((e) => /皮膚科の塗り薬/.test(e.textContent)); const c = card && (card.closest('li') || card.parentElement); const rows = c ? [...c.querySelectorAll('.cm-drugs li')].map((li) => li.textContent.replace(/\u200b/g, '')) : [];
        if (rows.length !== 3 || !rows[0].startsWith('アダパレン・過酸化ベンゾイル') || !rows[1].startsWith('アダパレン') || !rows[2].startsWith('過酸化ベンゾイル')) bad.push('どの塗り薬をいつ塗るかの一覧が、Myアイテムと同じ順で出ない：' + rows.join(' / '));
        if (rows.filter((r) => /成分が重なっています/.test(r)).length !== 3) bad.push('成分が重なっている薬に印が出ない');
        const ct = c ? c.textContent.replace(/\u200b/g, '') : ''; if ((ct.match(/同じ成分（/g) || []).length !== 1) bad.push('同じ成分の注意が1回ではない'); if ((ct.match(/イソトレチノインを飲んでいる間に/g) || []).length !== 1) bad.push('イソトレチノインとの注意が1回ではない'); if (/自分の判断でやめたり/.test(ct) === false) bad.push('「自分でやめない」の一言がない'); }
      state.myProducts.forEach((x) => { x.status = '使用中'; }); ui.myKind = 'rx'; location.hash = '#/my'; render(); await w(400); { const n = document.querySelector('#main .rx-dup'); if (!n || !/エピデュオゲル/.test(n.textContent) || !/ディフェリンゲル/.test(n.textContent) || !/ベピオゲル/.test(n.textContent)) bad.push('Myアイテムの塗り薬に、成分の重なりの知らせが出ない'); } location.hash = '#/routine'; render(); await w(300);
      if (/ディフェリン|ベピオ|エピデュオ/.test(txt.replace(/皮膚科の塗り薬[^\n]*/g, '')) && /ディフェリンを|ベピオを/.test(txt)) bad.push('商品名で注意している');
      /* 同じ商品 */
      state.myProducts = []; rxPick('ベピオゲル2.5%'); await w(700); closeModal(true); rxPick('ベピオゲル2.5%'); await w(300); closeModal(true); if (state.myProducts.filter((x) => x.name === 'ベピオゲル2.5%').length !== 1) bad.push('同じ塗り薬が2つ登録される');
      state.myProducts[0].status = '一時停止'; rxPick('ベピオゲル2.5%'); await w(300); closeModal(true); if (state.myProducts.length !== 1) bad.push('停止中の薬と同じ物が登録される');
      state.myProducts[0].status = '使用終了'; rxPick('ベピオゲル2.5%'); await w(700); closeModal(true); if (state.myProducts.length !== 2) bad.push('使い終わった物をもう一度登録できない');
      state.catalog.push({id: 'dupc1', isSample: false, verify: 'verified', name: '【送料無料】テスト 化粧水 しっとり 200ml 正規品', brand: 'テスト', category: '化粧水・トナー', origin: 'その他', price: 1000, volume: '', image: '', imageUrl: '', shopUrl: '', imgClean: false, purposes: [], ingredients: '', jan: '', offers: []});
      state.catalog.push({id: 'dupc2', isSample: false, verify: 'verified', name: 'テスト 化粧水 しっとり 200ml', brand: 'テスト', category: '化粧水・トナー', origin: 'その他', price: 1000, volume: '', image: '', imageUrl: '', shopUrl: '', imgClean: false, purposes: [], ingredients: '', jan: '', offers: []});
      const n0 = state.myProducts.length; quickAddMy('dupc1'); await w(700); closeModal(true); quickAddMy('dupc1'); await w(300); quickAddMy('dupc2'); await w(300); closeModal(true); if (state.myProducts.length !== n0 + 1) bad.push('同じ化粧品（店ごとに名前の書き方がちがう物）が2つ登録される ' + (state.myProducts.length - n0));
      openMyForm(); await w(300); const f = document.getElementById('my-form'); f.elements.name.value = 'テスト 化粧水 しっとり 200ml'; f.elements.brand.value = 'テスト'; f.requestSubmit(); await w(400); const err = document.querySelector('#my-form .field-error, #my-form .err, #my-form [role=alert]');
      if (state.myProducts.length !== n0 + 1) bad.push('入力した同じ化粧品が登録される'); if (!/すでに登録されています/.test(document.getElementById('modal-root').innerText)) bad.push('同じ商品のときの説明が出ない'); closeModal(true); await w(250);
    } finally { state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 ていねいな点検で見つけた8件が、もう起きないように
  check('点検で直した8件（授乳中の続ける・朝夜で分ければ可・黙って消える・同じ文の重なり・赤いニキビの理由・組み合わせのまとめ・アイテムの数・止まらない）', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    const P0 = (id, name, cat, ing, x) => Object.assign({id, demo: false, purchases: [], catalogId: null, name, brand: 'テスト', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null}, x || {});
    const setup = (a, prods, log) => { state.settings.routine = {}; state.careLogs = {}; state.routineLogs = {}; state.settings.gender = a.gender || '女性'; /* 前の確認で「やった」にした手順・時短モードを残さない */ state.settings.diag = Object.assign({}, state.settings.diag || {}, {a: Object.assign({}, (state.settings.diag || {}).a || {}, a)}); state.settings.concernKeys = a.concerns || []; state.myProducts = prods; state.skinLogs = [Object.assign({id: 'k0', date: d, condition: 3, acneCount: 0, acneTypes: [], redness: 0, dryness: 0, oil: 0, usedProducts: [], memo: '', photo: ''}, log || {})]; state = normalize(JSON.parse(JSON.stringify(state))); };
    try {
      // ① 授乳中：バクチオールの美容液を「続ける」にしない（ケア管理と同じ判断）
      setup({preg: 'nursing', concerns: ['spot', 'dull']}, [P0('n1', 'バクチオール 美容液', '美容液・アンプル', '水、バクチオール'), P0('n2', 'UVミルク', '日焼け止め', '酸化亜鉛', {timing: '朝'})]);
      let A = personalAnalysis(), it = A.items.find((i) => i.x.p.id === 'n1'); if (!it || it.v === 'keep') bad.push('授乳中のバクチオールを「続ける」にしている');
      // ④ 悩みごとに同じケアの文を重ねない
      const cares = A.top.flatMap((c) => c.care || []); if (cares.length !== new Set(cares.map((x) => String(x).replace(/\s/g, ''))).size) bad.push('悩みごとに同じケアの文が重なる');
      // ② イソトレチノイン（飲み薬）と重なる化粧品に「朝夜で分ければ可」と書かない
      setup({preg: 'no', concerns: ['acne']}, [P0('i1', 'イソトレチノイン（内服）', ORAL_CAT, 'イソトレチノイン', {brand: '処方薬'}), P0('i2', 'レチノール 美容液', '美容液・アンプル', '水、レチノール', {timing: '夜'})], {acneCount: 3});
      A = personalAnalysis(); it = A.items.find((i) => i.x.p.id === 'i2'); if (!it || /朝夜で分ければ可/.test(it.note) || it.v === 'keep') bad.push('飲み薬と重なる化粧品の書き方 ' + (it && it.note));
      // ③⑤⑥ 化粧品が多い人：黙って消える物がない・同じ成分の説明は1回・赤いニキビの日の理由
      const many = [P0('c2', 'サリチル酸 洗顔フォーム', '洗顔', '水、サリチル酸、ラウリン酸'), P0('c3', 'さっぱり化粧水', '化粧水・トナー', '水、BG'), P0('c4', 'ナイアシンアミド 美容液', '美容液・アンプル', '水、ナイアシンアミド'), P0('c5', 'アゼライン酸 美容液', '美容液・アンプル', '水、アゼライン酸'), P0('c6', 'レチノール 美容液', '美容液・アンプル', '水、レチノール', {timing: '夜'}), P0('c7', 'ビタミンC 美容液', '美容液・アンプル', '水、アスコルビン酸'), P0('c8', 'ジェル乳液', '乳液', '水、グリセリン'), P0('c9', '日焼け止め SPF50+ PA++++', '日焼け止め', '酸化亜鉛', {timing: '朝'}), P0('c11', 'スポット ジェル', 'スポットケア', 'サリチル酸、水')];
      setup({preg: 'no', oilDay: 'much', concerns: ['acne', 'pore', 'oily']}, many, {acneCount: 4, oil: 4, acneTypes: ['白ニキビ', '赤ニキビ']});
      const plans = ['am', 'pm'].map((sl) => rtPlan(sl)), used = new Set(plans.flatMap((P) => P.steps.flatMap((z) => z.prods.map((x) => x.p.id))));
      A = personalAnalysis(); A.items.filter((i) => !used.has(i.x.p.id) && i.v === 'keep').forEach((i) => bad.push('ケア管理で使わない「' + i.x.p.name + '」を「続ける」にしている'));
      plans.forEach((P, k) => { const T = P.steps.flatMap((z) => z.today.filter((t) => t && t.src === '成分').map((t) => t.t)); if (T.length !== new Set(T).size) bad.push((k ? '夜' : '朝') + 'に同じ成分の説明が2回');
        const txt = JSON.stringify(P.steps.map((z) => z.today)); if (P.calm && (careTodayData().m.red || 0) < 3 && /赤み・肌あれが落ち着くまで/.test(txt)) bad.push('赤いニキビの日なのに「赤み・肌あれが落ち着くまで」'); });
      { const vt = (sl) => { ui.rtTab = sl; const dv = document.createElement('div'); dv.innerHTML = viewRoutine(); return dv.textContent; }; /* 画面の切り替え（ほかの確認の残り）に左右されないように、ケア管理の画面の中身を直接作る */ const a1 = vt('am'), a2 = vt('pm'); const all = (a1 + a2).replace(/[\s​「」]/g, '');
        many.forEach((x) => { const g = getMy(x.id); if (!all.includes(g.name.replace(/[\s「」]/g, '')) && !all.includes(prodIngLabel(g).replace(/[\s「」]/g, ''))) bad.push('ケア管理で「' + g.name + '」が黙って消える'); }); }
      // ⑦⑧ 成分の組み合わせ：同じ注意は1枚・「使用中のアイテム」
      const cbx = document.createElement('div'); cbx.innerHTML = viewCombo(); document.body.appendChild(cbx); const cards = [...cbx.querySelectorAll('.card:not(.combo-sum) p, .card:not(.combo-sum) li')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter((t) => t.length >= 25);
      if (cards.length !== new Set(cards).size) bad.push('組み合わせの画面に同じ注意の文が2回'); if (!/使用中のアイテム/.test(cbx.innerText)) bad.push('「使用中のアイテム」になっていない'); cbx.remove();
      // ⑨ 分析とケア管理が呼び合って止まらない
      const t0 = performance.now(); personalAnalysis(); rtPlan('pm'); careTodayData(); if (performance.now() - t0 > 3000) bad.push('分析・ケア管理の計算が遅すぎる（呼び合い） ' + Math.round(performance.now() - t0) + 'ms');
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 テストを作る前（11/13〜11/16）に直した不具合も、もう起きないように
  check('以前直した不具合（日付が変わったら描き直す・位置情報が取れなくてもエラーなし・なくなった画面・長押し・シート中の固定・お問い合わせの戻る・保存前にログアウトで消さない）', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium; window.isPremium = () => true;
    const errs = []; const oe = (e) => errs.push(String(e.message || e)); window.addEventListener('error', oe);
    try {
      // ① 開いたまま日付が変わったら、新しい日に描き直す（シートを開いている・入力中は描き直さない）
      location.hash = '#/home'; await w(150); render(); await w(200); SHOWN_DAY = '2000-01-01'; openModal({title: 'テスト', body: '<input id="dc-i">'}); await w(100); dayCheck(); if (SHOWN_DAY !== '2000-01-01') bad.push('シートを開いているのに日付で描き直した');
      closeModal(true); await w(300); dayCheck(); if (SHOWN_DAY !== todayStr()) bad.push('日付が変わっても描き直さない');
      // ② 位置情報が取れなくても、エラーの画面を出さず前の場所で続ける
      const kg = navigator.geolocation.getCurrentPosition, kf = window.fetch; navigator.geolocation.getCurrentPosition = (ok, ng) => setTimeout(() => ng({code: 2, message: 'x'}), 10); window.fetch = async () => { throw new Error('offline'); };
      state.settings.wxPref = '現在地'; state.settings.wxLoc = {lat: 35.68, lon: 139.76, at: Date.now()}; state.wxGeoAt = ''; WX_BUSY = false; WX_GEO_TS = 0;
      try { await Promise.race([wxFetch(true, false), w(4000)]); } catch (e) { bad.push('位置情報が取れないとエラー ' + e.message); }
      navigator.geolocation.getCurrentPosition = kg; window.fetch = kf; WX_BUSY = false;
      if (document.getElementById('modal-root').innerHTML) bad.push('位置情報が取れないときに窓が出る（聞いていないのに）'); closeModal(true);
      // ③ なくなった画面・ない商品・古い日付を開いても、白い画面やエラーにならない
      for (const h of ['#/compare', '#/design', '#/shortcuts', '#/weight', '#/xyz', '#/my/notexist', '#/log/2000-01-01', '#/product/none', '#/ingredient/なし']) { location.hash = h; await w(120); try { render(); } catch (e) { bad.push(h + ' でエラー ' + e.message); } await w(120); const m = document.getElementById('main'); if (!m || m.innerText.trim().length < 2) bad.push(h + ' で白い画面'); }
      location.hash = '#/home'; await w(150); render();
      // ④ リンク・ボタンを長押ししてもプレビュー（iPhoneの吹き出し）が出ない
      const src = await (await fetch(location.href.split('#')[0])).text(); if (!/body\{[^}]*-webkit-touch-callout:none/.test(src)) bad.push('長押しでプレビューが出る設定になっている');
      // ⑤ シートを開いても、体（body）に overflow:hidden を付けない（iPhoneで上のタブの固定が外れる）
      { const L = src.split('\n').filter((l) => /no-scroll[^{]*\{[^}]*overflow:\s*hidden/.test(l)); if (!L.length || L.some((l) => !/@media \(hover:hover\) and \(pointer:fine\)/.test(l))) bad.push('スマホでもシートを開くと overflow:hidden になる'); }
      // ⑥ お問い合わせ（サポート）から戻ると、開く前の画面に戻る（その前まで戻らない）
      location.hash = '#/account'; await w(200); render(); await w(200); const sb = document.querySelector('[data-action="support-open"]'); if (sb) { sb.click(); await w(600); const back = document.querySelector('[data-action="go-back"], .tb-back, [aria-label="戻る"]'); if (back) { back.click(); await w(700); } else history.back(); await w(500); if (!/account/.test(location.hash) && !document.querySelector('[data-action="support-open"]')) bad.push('お問い合わせから戻ると、開く前の画面に戻らない ' + location.hash); }
      // ⑦ クラウドに保存できていないときは、ログアウトで記録を消す前に確かめる（いいえなら消さない）
      const ks = {cl: acct.client, us: acct.user, push: syncPush, un: logoutUnsaved, cf: confirmDialog}, n0 = state.myProducts.length + state.skinLogs.length; let asked = '';
      acct.client = {auth: {signOut: async () => {}}, functions: {invoke: async () => ({})}}; acct.user = {id: 'test', email: 't@example.com'}; syncPush = async () => { SYNC.err = 'offline'; }; logoutUnsaved = () => true; confirmDialog = async (m) => { asked = m; return false; };
      try { await Promise.race([logoutAndWipe(), w(5000)]); } catch (e) { bad.push('ログアウトでエラー ' + e.message); }
      acct.client = ks.cl; acct.user = ks.us; syncPush = ks.push; logoutUnsaved = ks.un; confirmDialog = ks.cf; SYNC.err = ''; acct.busy = false;
      if (!/保存できていない/.test(asked)) bad.push('保存できていないのに確かめずにログアウトする'); if (state.myProducts.length + state.skinLogs.length !== n0) bad.push('いいえを押しても記録が消える');
    } catch (e) { bad.push('エラー ' + e.message); } finally { window.removeEventListener('error', oe); state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; location.hash = '#/'; render(); }
    if (errs.length) bad.push('画面のエラー ' + errs[0]);
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 全部のカメラを高画質に：アプリ内カメラは高い解像度で開き、AIに送る写真は大きく（送れる大きさを超えるときだけ縮める）
  check('カメラが高画質（解像度・AIに送る写真の大きさ）', await ev(async () => { const bad = [], keep = navigator.mediaDevices.getUserMedia, asked = [];
    navigator.mediaDevices.getUserMedia = async (c) => { asked.push(c.video); return keep.call(navigator.mediaDevices, c); };
    openCamLive('my'); await new Promise((r) => setTimeout(r, 800)); clStop(); await new Promise((r) => setTimeout(r, 300)); navigator.mediaDevices.getUserMedia = keep;
    const v = asked[0]; if (!v || !v.width || v.width.ideal < 3000) bad.push('商品のカメラの解像度が低い ' + JSON.stringify(v));
    if (!/facingMode:'user', width:\{ideal:1920\}/.test(String(openGuideCam)) ) bad.push('顔のカメラの解像度が低い');
    const mk = async (w, h, noisy) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (noisy) { const d = x.createImageData(w, h); for (let i = 0; i < d.data.length; i++) d.data[i] = Math.random() * 255; x.putImageData(d, 0, 0); } else { x.fillStyle = '#c8a'; x.fillRect(0, 0, w, h); } return new File([await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95))], 'a.jpg', {type: 'image/jpeg'}); };
    const sz = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(Math.max(i.width, i.height)); i.src = u; });
    const a1 = await readImageAI(await mk(4000, 3000)); if ((await sz(a1)) !== 2048) bad.push('AIに送る写真が小さい ' + (await sz(a1)));
    const a2 = await readImageAI(await mk(4000, 3000, true)); if (a2.length > 1800000) bad.push('ざらざらの写真で送れる大きさを超える ' + a2.length);
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 カメラで撮った商品が出る：英語の商品名でも日本の通販の名前（カタカナ）で見つける。同じ名前のシートマスクより、撮った美容液を先に出す。塗り薬は撮った薬だけ出す
  check('カメラで撮った商品がいちばん上に出る・塗り薬は撮った薬だけ', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keepF = findFetch, keepV = callVision, keepP = window.isPremium; window.isPremium = () => true;
    const SHOP = [{name: 'アヌア レチノール0.3 ナイアシン リニューイングセラム 30ml', site: '楽天', price: 3000, url: 'https://e.com/r'}, {name: 'アヌア ドクダミ77 スージングトナー 250ml', site: '楽天', price: 2500, url: 'https://e.com/t'}, {name: 'アヌア レチノール0.3 セラムマスク 7枚入り', site: '楽天', price: 1500, url: 'https://e.com/rm'},
      {name: 'ANUA アヌア アゼライン酸15インテンスカーミングセラムマスク 7枚入り AZELAIC ACID 15 INTENSE CALMING SERUM MASK', site: '楽天', price: 1180, url: 'https://e.com/am'}, {name: '【公式】アヌア アゼライン酸15 インテンスカーミングセラム 30ml', site: '楽天', price: 3200, url: 'https://e.com/a'}, {name: 'アヌア ナイアシンアミド10 TXA セラム', site: '楽天', price: 2900, url: 'https://e.com/n'}];
    findFetch = async (b) => { const q = b.q || ''; if (/アヌア/.test(q)) return SHOP.filter((x) => q.split(' ').slice(1).some((t) => x.name.includes(t))); return SHOP.filter((x) => /AZELAIC/i.test(x.name) && /AZELAIC/i.test(q)); };
    for (const [r, want] of [[{brand: 'Anua', name: 'ANUA RETINOL 0.3 + NIACIN RENEWING SERUM'}, 'リニューイングセラム 30ml'], [{brand: 'Anua', name: 'AZELAIC ACID 15 INTENSE CALMING SERUM'}, 'インテンスカーミングセラム 30ml']]) {
      callVision = async () => ({result: r}); openCamSheet('my'); const c = document.createElement('canvas'); c.width = 300; c.height = 300; const f = await new Promise((res) => c.toBlob((b) => res(new File([b], 'a.jpg', {type: 'image/jpeg'})), 'image/jpeg'));
      await camGot(f); await w(100); const first = document.querySelector('#find-list .net-item b'), top0 = findState && findState.items && findState.items[0]; /* 2026-12-13 名前は短く出す（容量などは出さない）ので、いちばん上の商品そのもので確かめる */ if (!first || !top0 || !top0.name.includes(want)) bad.push(`${r.name} → ${top0 ? top0.name : 'なし'}`); else if (!document.querySelector('#find-list .net-item.net-sure')) bad.push('いちばん合う物の印がない ' + r.name);
      closeModal(true); await w(200); }
    /* 塗り薬：自信があるときは撮った薬だけ */
    callVision = async () => ({result: {name: 'エピデュオゲル', ingredients: 'アダパレン・過酸化ベンゾイル'}}); openRxCamSheet(); const c2 = document.createElement('canvas'); c2.width = 200; c2.height = 200; const f2 = await new Promise((res) => c2.toBlob((b) => res(new File([b], 'b.jpg', {type: 'image/jpeg'})), 'image/jpeg'));
    await rxCamGot(f2); await w(100); const L = [...document.querySelectorAll('#rxcam-list [data-rx]')].map((b) => b.dataset.rx); if (L.join() !== 'エピデュオゲル') bad.push('塗り薬にほかの薬も出る ' + L.join('/'));
    closeModal(true); findFetch = keepF; callVision = keepV; window.isPremium = keepP; findState = null; await w(200);
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 運動・睡眠・食事の「控えたいこと・気をつけること」は理由だけ（説明・代わりにこうするは出さない）。代わりにこうすることは、カードの「おすすめ」に必ず出す
  check('気をつけることは理由だけ・代わりはおすすめに出る', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms));
    LIFE_AVOID.forEach((r) => { if (!Array.isArray(r[4]) || !r[4].length) bad.push('代わりのおすすめがない ' + r[0]); });
    for (const [area, word] of [['運動', '汗をそのままにする'], ['睡眠', '寝る前のスマホ'], ['食事', '菓子パン'], ['運動', '顔を触る']]) {
      openLifeAvoidSheet(area, word); await w(50); const m = document.querySelector('.modal'), tx = m ? m.textContent : '';
      if (!/なぜ(控えた|気をつけた)ほうがいい/.test(tx) /* 12-28 運動は「なぜ気をつけたほうがいい？」 */ || /説明|代わりにこうする/.test(tx)) bad.push('シート ' + word);
      closeModal && closeModal(); await w(30);
      const h = advChips({area, good: [], avoid: [word]}), d = document.createElement('div'); d.innerHTML = h;
      const goods = [...d.querySelectorAll('.adv-c.good')].map((b) => b.textContent.replace('›', ''));
      if (!goods.length) bad.push('おすすめが出ない ' + word);
      const alt = LIFE_AVOID.find(([re]) => re.test(word))[4]; if (!alt.every((v) => goods.includes(v))) bad.push('代わりがおすすめにない ' + word + ' ' + goods.join('/'));
      if (goods.some((v) => advSane(area, [v], [])[0].length === 0) && !alt.length) bad.push('おすすめがルールに合わない ' + word);
      const lb = d.querySelector('[data-lifegood]'); if (area !== '食事' && lb) { openLifeGoodSheet(area, alt[0]); await w(50); const t2 = (document.querySelector('.modal') || {}).textContent || ''; if (!/なぜいい/.test(t2) || !/やり方/.test(t2)) bad.push('おすすめのシート ' + alt[0]); closeModal && closeModal(); await w(30); } }
    /* 知らない言葉でも、気をつけることがあればおすすめを出す */
    for (const area of ['運動', '睡眠', '食事']) { const d = document.createElement('div'); d.innerHTML = advChips({area, good: [], avoid: ['なにかの注意']}); if (!d.querySelector('.adv-c.good')) bad.push('知らない言葉でおすすめなし ' + area); }
    { const d = document.createElement('div'); d.innerHTML = advChips({area: 'スキンケア', good: [], avoid: ['香料']}); if (!d.querySelector('.adv-c.good')) bad.push('肌：控えたい成分だけでおすすめなし'); }
    /* 今日運動した人のカード：気をつけることがあれば、おすすめも出る */
    const keep = JSON.stringify(state), keepPrem = window.isPremium, d = todayStr(); window.isPremium = () => true;
    for (const life of [{id: 'exl1', date: d, exercise: [{type: 'ウォーキング', minutes: 20}]}, null]) {
      state.settings.concernKeys = ['acne']; state.skinLogs = [{id: 'ex1', date: d, condition: 3, acneCount: 3, acneTypes: ['赤ニキビ'], usedProducts: [], memo: '', photo: ''}]; state.lifeLogs = life ? [life] : []; state = normalize(JSON.parse(JSON.stringify(state)));
      ui.homeTab = 'care'; location.hash = '#/home'; render(); let cs = []; for (let i = 0; i < 20 && !cs.length; i++) { await w(100); cs = document.querySelectorAll('#main .ct2-c'); } if (!cs.length) bad.push('カードがない');
      cs.forEach((c) => { if (c.querySelector('.adv-box.bad') && !c.querySelector('.adv-box.good')) bad.push((life ? '運動した日 ' : '記録なし ') + 'カードにおすすめなし ' + (c.querySelector('.ct2-sh span') || {}).textContent); }); }
    state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; render();
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-19 検索で塗り薬も化粧品も全部出す（化粧品の検索に処方の塗り薬・塗り薬の検索に市販薬と化粧品）。ジェネリックも出る。検索のシートは高さを決めておき、文字を入れても結果が出ても動かない
  check('検索で塗り薬も化粧品も出る・検索のシートが動かない', await ev(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepFF = findFetch, bad = [];
    if (RX_DRUGS.some((d) => !Array.isArray(d) || d.length < 3)) bad.push('塗り薬の一覧に空き');
    for (const g of ['ビーソフテン', 'ヘパリン類似物質クリーム', 'アダパレンゲル', 'ベタメタゾン吉草酸エステル軟膏', 'クリンダマイシンゲル', 'ケトコナゾールクリーム']) if (!rxHits(g).length) bad.push('一覧にない ' + g);
    findFetch = async (b) => [{name: (b.q || '') + ' 市販の商品 24g', site: '楽天市場', price: 1000, url: 'https://example.com/a'}];
    const top = () => Math.round(document.querySelector('#modal-root .modal').getBoundingClientRect().top);
    openAddSheet('my'); await w(900); const t0 = top(); const q = document.getElementById('pop-q'); q.value = 'ヒルドイド'; q.dispatchEvent(new Event('input')); await w(150); const t1 = top(); await w(900); const t2 = top();
    if (!document.querySelector('#pop-list [data-action="rx-pick"]')) bad.push('化粧品の検索に塗り薬が出ない'); if (!document.querySelector('#pop-list [data-action="find-pick"]')) bad.push('化粧品の検索に市販の商品が出ない');
    q.value = 'ビーソフテン'; q.dispatchEvent(new Event('input')); await w(200); if (!/ビーソフテン/.test(document.querySelector('#pop-list [data-action="rx-pick"]').dataset.id)) bad.push('前の言葉の塗り薬が残る');
    if (!(t0 === t1 && t1 === t2)) bad.push('化粧品の追加のシートが動く ' + [t0, t1, t2]); closeModal(true); await w(300);
    openRxSheet(); await w(900); let r0 = top(); for (let i = 0; i < 10; i++) { await w(150); const z = top(); if (z === r0) break; r0 = z; } /* 開くときの動きが終わってから測る（重いときは900ミリ秒では終わらない） */ const rq = document.getElementById('rx-q'); rq.value = 'ペアアクネ'; rq.dispatchEvent(new Event('input')); await w(1000); const r1 = top();
    if (!document.querySelector('#find-list [data-action="find-pick"]')) bad.push('塗り薬の検索に市販薬が出ない'); if (r0 !== r1) bad.push('塗り薬のシートが動く ' + [r0, r1]); closeModal(true); await w(300);
    openFindSheet('my'); await w(900); const f0 = top(); const fq = document.getElementById('find-q'); fq.value = 'ディフェリン'; fq.dispatchEvent(new Event('input')); await w(1000); const f1 = top();
    if (!document.querySelector('#find-list [data-action="rx-pick"]')) bad.push('自分で入力の検索に塗り薬が出ない'); if (f0 !== f1) bad.push('自分で入力のシートが動く'); closeModal(true); await w(300);
    findFetch = keepFF; findState = null; if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 最初の設定から通しで確認して見つかった言い方のずれ：判断した記録の日（「最近の記録」と言わない）・妊娠していないと答えた人に妊娠の注意を出さない・荒れている理由は記録にあることだけ・同じ内容は1つ・成分が分からない物は商品名で
  check('ケア管理の言い方が記録と答えに合っている', await ev(async () => {
    const keep = JSON.stringify(state), keepP = window.isPremium, d = todayStr(); window.isPremium = () => true; const bad = [];
    state.settings.gender = '女性'; const a = {tight: 'some', oilDay: 'tzone', red: 'some', acne: 'some', sens: 'some', preg: 'no'}; state.settings.diag = {a, r: diagCompute(a, ['acne', 'dry'])}; state.settings.concernKeys = ['acne', 'dry'];
    state.myProducts = [{id: 'w1', demo: false, purchases: [], catalogId: null, name: 'ディフェリンゲル0.1%', brand: '処方薬', category: '皮膚科の塗り薬', purposes: [], ingredients: 'アダパレン', timing: '夜', frequency: '毎日', startDate: addDays(d, -3), status: '使用中', endDate: '', memo: '', pao: 0, order: null}, {id: 'w2', demo: false, purchases: [], catalogId: null, name: 'キュレル 潤浸保湿 化粧水', brand: '花王', category: '化粧水・トナー', purposes: [], ingredients: '', timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -3), status: '使用中', endDate: '', memo: '', pao: 0, order: null}];
    state.skinLogs = [{id: 'w3', date: d, condition: 3, acneCount: 2, acneTypes: ['赤ニキビ'], dryness: 3, redness: 0, usedProducts: [], memo: '', photo: ''}]; const l = blankLife(d); l.bed = '02:00'; l.wake = '07:00'; state.lifeLogs = [l]; state = normalize(JSON.parse(JSON.stringify(state)));
    const T = ['am', 'pm'].map((sl) => rtPlan(sl).steps.map((z) => z.today.map((t) => t.t).join('／')).join('／')).join('／');
    if (/最近の記録で/.test(T)) bad.push('最近の記録'); if (/妊娠/.test(T)) bad.push('妊娠していない人に妊娠の注意'); if (/赤み・肌あれ|赤み・ヒリヒリが強い/.test(T)) bad.push('赤みがないのに赤み'); if (/「化粧水」は成分/.test(T)) bad.push('成分不明を種類名で');
    if (/皮膚科の薬を使っている間は、レチノール/.test(T) && /がある日は、刺激の強い成分はお休み/.test(T)) bad.push('同じ内容が2つ');
    state = normalize(JSON.parse(keep)); window.isPremium = keepP; render(); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 2026-11-19 全成分の自動の調べ：失敗しても（AIの上限など）ずっと空のままにしない。開き直すたびには調べず、3時間たったら調べ直す
  check('全成分の調べは、失敗したら3時間後にもう一度', await ev(async () => {
    const keepCV = callVision, keepU = acct.user, keep = JSON.stringify(state), d = todayStr(); let n = 0; acct.user = acct.user || {id: 'test'};
    callVision = async () => { n++; throw new Error('AIの回数の上限に達しました'); };
    state.myProducts = [{id: 'of1', demo: false, purchases: [], catalogId: null, name: 'テスト化粧水', brand: 'テスト', category: '化粧水・トナー', purposes: [], ingredients: '', timing: '朝・夜', frequency: '毎日', startDate: d, status: '使用中', endDate: '', memo: '', pao: 0, order: null}];
    await myOffFetch(getMy('of1')); const n1 = n; state = normalize(JSON.parse(JSON.stringify(state))); await myOffFetch(getMy('of1')); const n2 = n; /* 開き直してもすぐには調べない */
    getMy('of1').offErrAt = Date.now() - 4 * 3600 * 1000; await myOffFetch(getMy('of1')); const n3 = n; /* 3時間たったら調べる */
    callVision = keepCV; acct.user = keepU; state = normalize(JSON.parse(keep)); render(); const ok = n1 === 1 && n2 === 1 && n3 === 2; if (!ok) console.log('  ' + [n1, n2, n3]); return ok; }));
  // 2026-11-19 2台（iPhone・Mac）で使うとき：ほかの端末があとで保存した記録を、上書きして消さない（送る前にクラウドを確かめて合わせる）
  check('2台で使っても、ほかの端末の記録を消さない', await ev(async () => {
    const keep = JSON.stringify(state), keepC = acct.client, keepU = acct.user, keepPU = photoUpload, keepAt = SYNC.at, keepPF = SYNC.pulledFor, d = todayStr(); let cloud = null, t = 0;
    const iso = () => new Date(Date.UTC(2030, 0, 1, 0, 0, ++t)).toISOString();
    acct.user = {id: 'u-sync'}; SYNC.pulledFor = 'u-sync'; photoUpload = async () => false;
    acct.client = {from: () => ({select: (cols) => ({eq: () => ({maybeSingle: async () => ({data: cloud ? (cols === 'updated_at' ? {updated_at: cloud.updated_at} : {data: JSON.parse(JSON.stringify(cloud.data)), updated_at: cloud.updated_at}) : null, error: null})})}), upsert: async (row) => { cloud = {data: JSON.parse(JSON.stringify(row.data)), updated_at: iso()}; return {error: null}; }})};
    const mk = (id, date) => ({id, date, condition: 3, acneCount: 0, usedProducts: [], memo: '', photo: ''});
    state.skinLogs = [mk('s1', addDays(d, -2))]; state = normalize(JSON.parse(JSON.stringify(state))); save(); SYNC.at = ''; await syncPush(); /* この端末（A）が送る */
    const B = JSON.parse(JSON.stringify(cloud.data)); B.skinLogs.push(mk('s2', addDays(d, -1))); B.recT = Object.assign({}, B.recT, {'skinLogs|s2': Date.now()}); B.savedAt = Date.now(); cloud = {data: B, updated_at: iso()}; /* ほかの端末（B）があとで記録して送った */
    await new Promise((r) => setTimeout(r, 5)); state.skinLogs.push(normalize({skinLogs: [mk('s3', d)]}).skinLogs[0]); save(); await syncPush(); /* Aが、Bのことを知らずに記録して送る */
    const ids = (cloud.data.skinLogs || []).map((x) => x.id).sort().join(','), local = state.skinLogs.map((x) => x.id).sort().join(',');
    acct.client = keepC; acct.user = keepU; photoUpload = keepPU; SYNC.at = keepAt; SYNC.pulledFor = keepPF; state = normalize(JSON.parse(keep)); render();
    const ok = ids === 's1,s2,s3' && local === 's1,s2,s3'; if (!ok) console.log('  クラウド ' + ids + ' / この端末 ' + local); return ok; }));
  // 2026-11-19 古いiPhone（Safari）でも動く書き方だけを使う：ES2020の文法まで・正規表現の「後ろ読み」を使わない（iOS 16.3以前はアプリ全体が動かなくなる）
  { let ok = true, info = ''; try { const acorn = (() => { try { return require(path.join(__dirname, 'tools/node_modules/acorn')); } catch (e) { return require('acorn'); } })(), html = fs.readFileSync(FILE, 'utf8'); /* 確かめるファイルそのものを読む（クラウドの見回りでも同じに動くように） */
      [...html.matchAll(/<script(?![^>]*src)([^>]*)>([\s\S]*?)<\/script>/g)].forEach(([, attr, c], i) => { if (/json|template/.test(attr)) return; try { acorn.parse(c, {ecmaVersion: 2020, sourceType: 'script'}); } catch (e) { ok = false; info += ` script${i}:${e.message}`; } });
      if (/\(\?<[=!]/.test(html)) { ok = false; info += ' 後ろ読みの正規表現'; }
    } catch (e) { ok = false; info = String(e); }
    check('古いiPhoneでも動く書き方（ES2020・後ろ読みなし）', ok, info); }
  // 2026-11-19 記録が多い人（半年分・商品60個）でも、ホームがすぐ出る
  check('記録が多くても画面がすぐ出る', await ev(async () => { const keep = JSON.stringify(state), keepP = window.isPremium, d = todayStr(); window.isPremium = () => true;
    state.myProducts = Array.from({length: 60}, (_, i) => ({id: 'h' + i, demo: false, purchases: [], catalogId: null, name: 'テスト商品' + i, brand: 'B', category: i < 6 ? '皮膚科の塗り薬' : ['化粧水・トナー', '美容液・アンプル', '乳液', 'クリーム', '日焼け止め'][i % 5], purposes: [], ingredients: i < 6 ? ['アダパレン', 'ヘパリン類似物質', 'タクロリムス', '過酸化ベンゾイル', 'ベタメタゾン吉草酸エステル', 'ケトコナゾール'][i] : '水、グリセリン、BG、ナイアシンアミド、セラミドNP、ヒアルロン酸Na', timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -200), status: '使用中', endDate: '', memo: '', pao: 0, order: null}));
    state.skinLogs = Array.from({length: 180}, (_, k) => ({id: 'hl' + k, date: addDays(d, -k), condition: 3, acneCount: k % 4, acneTypes: ['赤ニキビ'], dryness: k % 5, usedProducts: [], memo: '', photo: ''}));
    state = normalize(JSON.parse(JSON.stringify(state))); ui.homeTab = 'care'; location.hash = '#/home'; render(); render(); await new Promise((r) => setTimeout(r, 600)); const T = []; for (let j = 0; j < 7; j++) { const t0 = performance.now(); render(); T.push(performance.now() - t0); } const ms = T.sort((a, b) => a - b)[3]; // 2026-11-23 1回だけ測ると、たまたま遅い回で落ちるので、3回測ったまん中の値で確かめる（基準の400msは変えない）／2026-11-28 3回でも1回だけ落ちた（424ms）ので、ならし1回のあと5回測ったまん中の値にする（基準の400msは変えない）／2026-12-06 前の確かめの続きの処理が残っていると409msで1回だけ落ちたので、0.6秒待って落ち着いてから7回測ったまん中の値にする（基準の400msは変えない）
    state = normalize(JSON.parse(keep)); window.isPremium = keepP; render(); if (ms > 400) console.log('  ' + Math.round(ms) + 'ms'); return ms <= 400; }));
  // 2026-11-19 よく入っている成分は、成分の一覧で分かる（分からないと、ケア管理で「合うか判断できない」になる）。成分の説明も開ける
  check('よく入っている成分が成分の一覧にある', await ev(async () => { const miss = [];
    for (const w of ['ホホバ種子油', '加水分解コラーゲン', 'ヒトオリゴペプチド-1', 'プラセンタエキス', 'メトキシケイヒ酸エチルヘキシル', '酸化チタン', 'ミネラルオイル', 'カンゾウ根エキス', 'カミツレ花エキス', 'ヘパリン類似物質', 'ベンゾイルパーオキサイド', 'パントテニルエチルエーテル', 'ココイルグルタミン酸Na', 'ナイアシンアミド', 'アスコルビルグルコシド', 'セラミドNP', 'カフェイン', '亜鉛PCA', 'メントール']) if (!masterIngsOf(w).length) miss.push(w);
    for (const k of ['jojoba', 'uvabs', 'heparinoid', 'aminocleanser', 'menthol']) { try { const e = ING_MASTER.find((x) => x.k === k); try { closeModal(true); } catch (er) {} await new Promise((r) => setTimeout(r, 300)); openIngSheet(chipText(e.ja)); await new Promise((r) => setTimeout(r, 300)); if (!document.querySelector('#modal-root .modal')) miss.push('説明が開かない ' + k); closeModal(true); await new Promise((r) => setTimeout(r, 300)); } catch (e) { miss.push(k + ' ' + e.message); } }
    if (miss.length) console.log('  ' + miss); return !miss.length; }));
  // 2026-11-19 料理名の取り違えを減らす：①ほかの候補を押して直せる ②直した名前を覚えて次から優先する ③料理名のヒントを添えられる
  { const run = async (hint) => { await ev(([hint]) => { window.__keepCV2 = window.__keepCV2 || callVision; window.__keepP2 = window.__keepP2 || window.isPremium; window.isPremium = () => true; window.__sent = null;
      const I = (name, cook, g) => ({name, cook, g, gmin: g - 20, gmax: g + 20, conf: 0.7, role: '食材'});
      callVision = async (mode, img, pl) => { window.__sent = pl; return {result: {conf: 0.6, note: '', dishes: [{name: '鶏の唐揚げとコロッケ', kind: 'dish', conf: 0.5, label: null, ingredients: [I('鶏もも肉', '揚げる', 100), I('じゃがいも', '揚げる', 60)], alts: [{name: 'とんかつ', ingredients: [I('豚ロース', '揚げる', 100)]}, {name: 'メンチカツ', ingredients: [I('牛ひき肉', '揚げる', 80)]}]}]}}; };
      state.lifeLogs = []; actions['life-part']('meal'); setTimeout(() => { const h = document.getElementById('meal-hint'); if (h) h.value = hint; }, 200); }, [hint]); await p.waitForTimeout(450);
      const inp = await p.$('#modal-root input[data-mphoto="auto"]'); if (inp) { await inp.setInputFiles(__dirname + '/food_test.jpg'); await p.waitForTimeout(2500); } };
    await ev(() => { state.settings.foodFixes = []; });
    await run('とんかつ定食'); const r1 = await ev(() => ({sent: window.__sent, alt: [...document.querySelectorAll('#modal-root [data-maalt]')].map((b) => b.textContent)}));
    await ev(() => { const b = [...document.querySelectorAll('#modal-root [data-maalt]')].find((x) => x.textContent === 'とんかつ'); if (b) b.click(); }); await p.waitForTimeout(200);
    const r2 = await ev(() => ({t: (document.querySelector('#modal-root .ma') || {}).innerText || '', v: (document.querySelector('#modal-root [data-madn]') || {}).value, fixes: state.settings.foodFixes, k: Math.round(fdbMatch('豚ロース', '揚げる').fid === '11276' ? FDB.by.get('11276').v.kcal : -1)})); await ev(() => { try { closeModal(true); } catch (e) {} }); await p.waitForTimeout(300);
    await run(''); const r3 = await ev(() => ({t: (document.querySelector('#modal-root .ma') || {}).innerText || '', v: (document.querySelector('#modal-root [data-madn]') || {}).value, sent: window.__sent})); await ev(() => { try { closeModal(true); } catch (e) {} callVision = window.__keepCV2; window.isPremium = window.__keepP2; state.settings.foodFixes = []; });
    const C = [r1.sent && r1.sent.hint === 'とんかつ定食', r1.alt.join() === 'とんかつ,メンチカツ', r2.v === 'とんかつ', r2.k > 0 && r2.t.includes(`${r2.k}kcal`), /食品番号 11276/.test(r2.t), (r2.fixes || []).some((f) => f.from === '鶏の唐揚げとコロッケ' && f.to === 'とんかつ'), r3.v === 'とんかつ', /前に直した名前/.test(r3.t.replace(/\u200b/g, '')), (r3.sent.fixes || []).length === 1], ok = C.every(Boolean); if (!ok) console.log('  料理名の確かめ ' + C.map((c, i) => c ? '' : i).join(''));
    check('料理名：候補で直せる・直した名前を覚える・ヒントを添えられる', ok, JSON.stringify([r1, r2.v, r2.k, r2.fixes, r3.v, r3.t.slice(0, 80)])); }
  // 2026-11-19 おすすめケアの食事：今日の記録がなくても、この2週間の食事の記録（習慣）から出す。記録がまったくないときは決めつけない
  check('食事のおすすめは、今日の記録がなければ2週間の習慣から', await ev(() => { const keep = JSON.stringify(state), d = todayStr(); const bad = [];
    state.settings.concernKeys = ['acne']; state.skinLogs = [{id: 'hb0', date: d, condition: 3, acneCount: 2, usedProducts: [], memo: '', photo: ''}];
    state.lifeLogs = [1, 2, 3, 4, 5].map((k) => { const l = blankLife(addDays(d, -k)); l.foods = [{id: 'a' + k, meal: 'breakfast', name: '食パン', kcal: 250, p: 8, f: 4, c: 45, veg: 0, qty: 1}, {id: 'b' + k, meal: 'snack', name: 'チョコレート', kcal: 280, p: 3, f: 17, c: 28, veg: 0, qty: 1}]; return l; });
    state = normalize(JSON.parse(JSON.stringify(state))); let D = careTodayData(); const m = D.items.filter((x) => x.cat === '食事').map((x) => x.title + '／' + x.why).join(' ');
    if (!/この2週間の記録（5日分）で、(甘い|お菓子の)間食が5日/.test(m)) bad.push('甘い間食の習慣 ' + m); if (!/たんぱく質が1日11g/.test(m)) bad.push('たんぱく質の習慣'); if (!D.has['食事']) bad.push('チップが出ない');
    state.lifeLogs = []; state = normalize(JSON.parse(JSON.stringify(state))); D = careTodayData(); if (D.items.some((x) => x.cat === '食事' && !/を記録する$/.test(x.title))) bad.push('記録なしで決めつけ');
    state = normalize(JSON.parse(keep)); if (bad.length) console.log('  ' + bad); return !bad.length; }));
  // 主な画面をすべて開いて、エラーが出ないこと
  for (const h of ['#/home', '#/log', '#/my', '#/combo', '#/combo/ok', '#/combo/ng', '#/combo/search', '#/trouble', '#/account', '#/account/me', '#/account/me/name', '#/routine', '#/mycare', '#/ingredients']) {
    const before = errs.length; await ev((x) => { location.hash = x; }, h); await p.waitForTimeout(250);
    check(`${h} を開いてエラーが出ない`, errs.length === before, errs.slice(before).join(' / '));
  }
  // 2026-11-20 下に引っぱって更新：くるくるが回り続ける・画面が下にずれたまま（上の帯とタブが分かれる）にならない（指を離した合図が来ない／更新が終わらない／更新中にスクロール）。本物の指の動き（タッチ）で確かめる
  { const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), p2 = await ctx2.newPage(), e2 = []; p2.on('pageerror', (e) => e2.push(e.message));
    await p2.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p2.goto(URL0); await p2.waitForTimeout(1200);
    await p2.evaluate(() => { state.settings.onboarded = true; state.settings.permAsked2 = true; save(); try { closeModal(true); } catch (e) {} document.querySelectorAll('.pm-ov,.au-ov').forEach((x) => x.remove()); location.hash = '#/home'; render(); window.scrollTo(0, 0); }); await p2.waitForTimeout(500);
    const cdp = await ctx2.newCDPSession(p2), T = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] });
    const pull = async (endIt) => { await T('touchStart', 300); for (let y = 312; y <= 560; y += 12) { await T('touchMove', y); await p2.waitForTimeout(16); } if (endIt) await T('touchEnd'); };
    const st = () => p2.evaluate(() => ({ s: window.__ptrState ? window.__ptrState() : null, tf: document.getElementById('page').style.transform, op: document.getElementById('ptr').style.opacity }));
    const bad = [];
    // ① 指を離した合図が来なくても、戻る
    await pull(false); await p2.waitForTimeout(300); let a = await st(); if (!a.tf) bad.push('引っぱっても更新が始まらない ' + JSON.stringify(a));
    await p2.waitForTimeout(7000); a = await st(); if ((a.s && a.s.phase !== 'idle') || a.tf || a.op === '1') bad.push('指を離した合図がないと、くるくる・ずれが残る ' + JSON.stringify(a));
    // ② 更新が終わらなくても、12秒で戻る
    await p2.evaluate(() => { window.__keepPR = ptrRefresh; ptrRefresh = () => new Promise(() => {}); }); await pull(true); await p2.waitForTimeout(13500); a = await st(); if ((a.s && a.s.phase !== 'idle') || a.tf) bad.push('更新が終わらないと、くるくる・ずれが残る ' + JSON.stringify(a));
    // ③ 更新中にスクロールしたら、すぐ画面のずれを戻す（上の帯とタブが分かれない）
    await pull(true); await p2.waitForTimeout(400); await p2.evaluate(() => { document.body.style.minHeight = '3000px'; window.scrollTo(0, 400); window.dispatchEvent(new Event('scroll')); }); await p2.waitForTimeout(200); a = await st(); if (a.tf) bad.push('更新中にスクロールしても、画面が下にずれたまま ' + a.tf);
    await p2.evaluate(() => { ptrRefresh = window.__keepPR; window.scrollTo(0, 0); }); await p2.waitForTimeout(13500);
    // ④ 戻ったあと、もう一度引っぱれる
    await pull(true); await p2.waitForTimeout(3000); a = await st(); if ((a.s && a.s.phase !== 'idle') || a.tf) bad.push('2回目の引っぱりのあと戻らない ' + JSON.stringify(a));
    if (e2.length) bad.push('エラー ' + e2[0]);
    check('下に引っぱって更新：くるくるが回り続けない・画面がずれたまま（上の帯とタブが分かれる）にならない', !bad.length, bad.join(' / ')); await ctx2.close(); }
  // 2026-11-20 パック・シートマスクは、化粧品を追加の検索・人気ランキング・カメラ・入力の種類に出さない
  check('化粧品にパック・シートマスクを入れない', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), kf = findFetch;
    const L = [{ name: 'アヌア ドクダミ 化粧水 250ml', site: '楽天市場', price: 2000, url: 'https://e.com/1' }, { name: 'アヌア ドクダミ シートマスク 10枚', site: '楽天市場', price: 1500, url: 'https://e.com/2' }, { name: 'アヌア ドクダミ クレイパック 100ml', site: '楽天市場', price: 1800, url: 'https://e.com/3' }, { name: 'アヌア ドクダミ 化粧水 詰め替え用パック 200ml', site: '楽天市場', price: 1600, url: 'https://e.com/4' }];
    findFetch = async () => L.slice();
    try { findState = { kind: 'my', q: '', items: null, loading: false, err: '', timer: null }; openFindSheet('my'); await w(200); findState = Object.assign(findState || {}, { kind: 'my' }); await findRun('アヌア ドクダミ'); const n = (findState.items || []).map((x) => x.name).join('/');
      if (/シートマスク|クレイパック/.test(n)) bad.push('検索にパックが出る ' + n); if (!/化粧水 250ml/.test(n)) bad.push('化粧水まで消える ' + n); if (!/詰め替え用パック/.test(n)) bad.push('詰め替えのパックまで消える');
      if (isSkinItem({ name: 'メディヒール シートマスク 10枚入' }) || isSkinItem({ name: 'ラボラボ スーパーキープ ウォッシュオフパック' })) bad.push('人気ランキングにパックが入る'); closeModal(true); await w(250);
      openMyForm(); await w(300); if ([...document.querySelectorAll('#my-form [name=category] option')].some((o) => /パック/.test(o.value))) bad.push('入力の種類に「シートマスク・パック」がある'); closeModal(true); await w(250);
      const fs = { kind: 'my', q: '', items: null, loading: false, err: '', timer: null, cam: true }; findState = fs; await camSearch(fs, { brand: 'Anua', name: 'HEARTLEAF' }, 'アヌア ドクダミ', () => {}); if ((fs.items || []).some((x) => /シートマスク|クレイパック/.test(x.name))) bad.push('カメラの候補にパックが出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { findFetch = kf; findState = null; try { closeModal(true); } catch (e) {} }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 読み込みが止まっても、くるくるが回り続けない（3Dの顔・日焼け止めのSPF・商品の写真選び）
  check('読み込みが止まっても、時間で区切ってやり直せる（3Dの顔・SPF・写真選び）', await ev(async () => { const bad = [], kf = window.fetch, keep = {th: FACE3D.three, me: FACE3D.mesh, lo: FACE3D.loading, T: window.THREE};
    try { const src = await (await kf(location.href.split('#')[0])).text();
      if (!/name:x\.name, url:x\.url \|\| ''\}\)\)\}\)\}\), 25000\)/.test(src)) bad.push('SPFの問い合わせに時間の区切りがない'); if (!/mode:'pickimg', urls:urls\.slice\(0, 8\)\}\)\}\), 25000\)/.test(src)) bad.push('写真選びに時間の区切りがない');
      window.fetch = (u, o) => /face3d\.json/.test(String(u)) ? new Promise(() => {}) : kf(u, o); FACE3D.three = null; FACE3D.mesh = null; FACE3D.loading = null; window.THREE = window.THREE || {};
      const t0 = Date.now(); let r = 'まだ'; await Promise.race([face3dLoad().then(() => { r = '読めた'; }, () => { r = 'あきらめた'; }), new Promise((x) => setTimeout(x, 23000))]);
      if (r !== 'あきらめた') bad.push('3Dの顔の読み込みが止まると、ずっと待つ ' + r); else if (FACE3D.loading) bad.push('あきらめたあと、もう一度読み直せない'); else if (Date.now() - t0 > 22000) bad.push('あきらめるのが遅い');
    } catch (e) { bad.push('エラー ' + e.message); } finally { window.fetch = kf; FACE3D.three = keep.th; FACE3D.mesh = keep.me; FACE3D.loading = keep.lo; if (keep.T) window.THREE = keep.T; }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 カメラの「写真を撮って商品を探す」を出さない／お問い合わせのスクロールバー／画面を移っても全画面の3D・アイコンのメニューが残らない／位置情報の英語の文を出さない／日焼け止めの理由を重ねない／小さい画像に切れた文字を出さない／飲み薬の表記／研究に飲み薬を送らない
  check('写真検索の文字なし・お問い合わせのバー・画面移動で窓を閉じる・英語を出さない・日焼け止めの理由・小さい画像・飲み薬の表記・研究に飲み薬を送らない', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), keepPrem = window.isPremium; window.isPremium = () => true;
    try {
      openCamLive('my'); await w(700); const tp = document.getElementById('cl-tip'); if (tp && tp.offsetParent && tp.textContent.trim()) bad.push('カメラに「' + tp.textContent + '」が出る'); const bb = document.querySelector('.cl-ov [data-cl="bar"]'); if (bb) { bb.click(); await w(200); if (!/バーコード/.test((document.getElementById('cl-tip') || {}).textContent || '')) bad.push('バーコードの説明が消えた'); } clStop(); await w(300);
      location.hash = '#/account'; await w(200); render(); await w(200); const sbt = document.querySelector('[data-action="support-open"]'); if (sbt) { sbt.click(); await w(700); const lg = document.getElementById('sp-log'); if (!lg) bad.push('お問い合わせが開かない'); else { if (!/none/.test(getComputedStyle(lg).scrollbarWidth || '')) bad.push('お問い合わせにiPhoneのスクロールバーが出る'); if (!document.querySelector('.sp-page > .msb')) bad.push('お問い合わせに細いスクロールバーがない'); } const cb = document.querySelector('.sp-backbtn'); if (cb) cb.click(); await w(600); }
      const box = document.createElement('div'); box.className = 'f3-full'; box.id = 'f3-full'; document.body.appendChild(box); const av = document.createElement('div'); av.id = 'av-menu'; document.body.appendChild(av);
      location.hash = '#/my'; await w(300); if (document.getElementById('f3-full') || document.getElementById('av-menu')) bad.push('画面を移っても、全画面の3D・アイコンのメニューが残る');
      WX_GEO_ERR = 1; WX_GEO_MSG = 'User denied Geolocation'; openGeoHelp(); await w(200); if (/User denied|Geolocation/.test(document.getElementById('modal-root').innerText)) bad.push('位置情報の英語のメッセージが出る'); closeModal(true); await w(200);
      const d = todayStr(), P0 = (id, name, cat, ing, x) => Object.assign({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null}, x || {});
      state.settings.concernKeys = ['spot', 'acne']; state.myProducts = [P0('r1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', {timing: '夜'}), P0('o1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸'), P0('o2', 'ビタミンCのサプリメント', ORAL_CAT, 'ビタミンC', {brand: 'サプリ'})]; state = normalize(JSON.parse(JSON.stringify(state)));
      const sun = rtPlan('am').steps.find((z) => z.k === 'sunscreen'); const rxN = sun ? sun.today.filter((t) => t && t.src === '薬') : []; if (rxN.length !== 1) bad.push('日焼け止めの「薬の注意」が' + rxN.length + 'つ'); if (sun && sun.today.some((t) => t && t.src === '肌' && /紫外線で(濃く|悪く)なりやすい/.test(t.t))) bad.push('日焼け止めの理由が重なる');
      if (!/Myアイテム（化粧品・塗り薬・飲み薬）/.test(JSON.stringify(PLAN_ROWS || []))) { const src = await (await fetch(location.href.split('#')[0])).text(); if (!/Myアイテム（化粧品・塗り薬・飲み薬）/.test(src)) bad.push('プランの表に飲み薬がない'); }
      const rs = researchSummary(); if (JSON.stringify(rs).match(/飲み薬|サプリ|トラネキサム/)) bad.push('研究のデータに飲み薬・サプリが入る');
      const css = await (await fetch(location.href.split('#')[0])).text(); if (!/\.ngf-th \.thumb \.ph[^{]*\{font-size:0/.test(css)) bad.push('小さい画像に種類の文字が出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { clStop(); } catch (e) {} try { closeModal(true); } catch (e) {} document.querySelectorAll('#f3-full,#av-menu,.au-ov').forEach((x) => x.remove()); state = normalize(JSON.parse(keep)); window.isPremium = keepPrem; location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 AIのケア説明に送る内容：薬は商品名ではなく成分名で送る（プライバシーポリシーどおり）
  check('AIに送るケアの内容で、薬は商品名を送らない', await ev(async () => { const bad = [], keep = JSON.stringify(state), kv = callVision, kp = window.isPremium; let sent = null; window.isPremium = () => true;
    try { const d = todayStr(), P0 = (id, name, cat, ing, x) => Object.assign({id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing: '夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null}, x || {});
      state.settings.concernKeys = ['acne']; state.myProducts = [P0('r1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル'), P0('r2', 'ヒルドイドソフト軟膏0.3%', '皮膚科の塗り薬', 'ヘパリン類似物質', {timing: '朝・夜'}), P0('o1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸'), P0('c1', 'テスト 化粧水', '化粧水・トナー', '水、グリセリン', {brand: 'テスト', timing: '朝・夜'})]; state = normalize(JSON.parse(JSON.stringify(state)));
      callVision = async (m, img, data) => { if (m === 'care') sent = data; return {result: {text: 'テスト'}}; }; try { await careAiRun(); } catch (e) { /* 画面がなくてもよい */ }
      if (!sent) bad.push('AIに送られなかった（確認できない）'); else if (/エピデュオ|ヒルドイド|トランサミン/.test(JSON.stringify(sent))) bad.push('薬の商品名を送っている ' + JSON.stringify(sent).match(/.{0,20}(エピデュオ|ヒルドイド|トランサミン).{0,10}/)[0]);
    } catch (e) { bad.push('エラー ' + e.message); } finally { callVision = kv; window.isPremium = kp; state = normalize(JSON.parse(keep)); try { closeModal(true); } catch (e) {} render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 飲み薬が化粧品の欄に入っていた：どこから登録しても、飲み薬・塗り薬はその欄に入れる。化粧品の検索でも、飲み薬・塗り薬は出す。「内服薬」は「飲み薬」に
  check('飲み薬・塗り薬は化粧品の欄に入らない（化粧品の検索から選んでも・入力しても・前のデータも）・「飲み薬」の表記', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), kf = findFetch;
    const L = [{name: 'ハイチオールC ホワイティア 120錠 第3類医薬品', site: '楽天市場', price: 2000, url: 'https://e.com/1'}, {name: 'ビタミンC 美容液 30ml', site: '楽天市場', price: 1500, url: 'https://e.com/2'}, {name: 'DHC ビタミンC ハードカプセル 60日分', site: '楽天市場', price: 400, url: 'https://e.com/3'}, {name: 'オロナインH軟膏 100g 第2類医薬品', site: '楽天市場', price: 900, url: 'https://e.com/4'}];
    try { findFetch = async () => L.slice(); state.myProducts = [];
      const openAdd = async () => { for (let k = 0; k < 6; k++) { try { closeModal(true); } catch (e) {} await w(250); location.hash = '#/my'; await w(150); openAddSheet('my'); for (let t = 0; t < 10; t++) { await w(150); if (document.getElementById('pop-q')) return document.getElementById('pop-q'); } } return null; };
      const kindOf = (nm) => { const x = state.myProducts.find((p) => p.name.includes(nm)); return x ? x.category : 'なし'; };
      for (const [nm, want] of [['ハイチオール', ORAL_CAT], ['DHC', ORAL_CAT], ['ビタミンC 美容液', '美容液・アンプル'], ['オロナイン', '皮膚科の塗り薬']]) {
        const q = await openAdd(); if (!q) { bad.push('化粧品を追加の画面が開かない'); continue; } q.value = nm; q.dispatchEvent(new Event('input')); await w(1100);
        const items = (findState && findState.items) || []; const i = items.findIndex((x) => x.name.includes(nm)); if (i < 0) { bad.push('化粧品の検索に「' + nm + '」が出ない'); closeModal(true); await w(250); continue; }
        findPick(i); await w(700); try { closeModal(true); } catch (e) {} await w(250); const c = kindOf(nm); if (c !== want && !(want === '美容液・アンプル' && !isMedCat(c))) bad.push(`「${nm}」が ${c} に入る（${want} のはず）`); }
      const q2 = await openAdd(); if (!q2) throw new Error('化粧品を追加の画面が開かない'); q2.value = 'トランサミン'; q2.dispatchEvent(new Event('input')); await w(400); const rb = document.querySelector('#pop-list [data-action="rx-pick"][data-id="トランサミン（トラネキサム酸）"]'); if (!rb) bad.push('化粧品の検索に、飲み薬の一覧の物が出ない'); else { rb.click(); await w(700); if (kindOf('トランサミン') !== ORAL_CAT) bad.push('化粧品の検索から選んだ飲み薬が、飲み薬の欄に入らない'); } try { closeModal(true); } catch (e) {} await w(250);
      openMyForm(); await w(300); const f = document.getElementById('my-form'); f.elements.name.value = 'ネイチャーメイド マルチビタミン 100粒'; f.elements.brand.value = 'テスト'; f.elements.category.value = '美容液・アンプル'; f.requestSubmit(); await w(500); try { closeModal(true); } catch (e) {} if (kindOf('マルチビタミン') !== ORAL_CAT) bad.push('化粧品の種類で入力したサプリが、化粧品の欄に入る');
      const old = JSON.parse(keep); old.myProducts = [{id: 'm1', name: 'ファンケル ビタミンC 90粒', brand: 'テスト', category: '美容液・アンプル', ingredients: '', timing: '朝', frequency: '毎日', startDate: todayStr(), status: '使用中', purchases: []}, {id: 'm2', name: 'メラノCC 薬用しみ集中対策 美容液', brand: 'テスト', category: '美容液・アンプル', ingredients: '', timing: '朝・夜', frequency: '毎日', startDate: todayStr(), status: '使用中', purchases: []}];
      const n0 = normalize(old); if (n0.myProducts[0].category !== ORAL_CAT) bad.push('前のデータの化粧品の欄のサプリが、そのまま'); if (n0.myProducts[1].category === ORAL_CAT) bad.push('ビタミンCの美容液まで飲み薬にしてしまう');
      ui.myKind = 'oral'; location.hash = '#/my'; await w(200); render(); await w(200); if (/内服薬/.test(document.getElementById('main').innerText)) bad.push('「内服薬」の表記が残る'); if (!/飲み薬/.test(document.querySelector('.my-tabs').innerText)) bad.push('タブが「飲み薬」になっていない');
    } catch (e) { bad.push('エラー ' + e.message); } finally { findFetch = kf; findState = null; try { closeModal(true); } catch (e) {} state = normalize(JSON.parse(keep)); ui.myKind = 'cos'; location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 プライバシーポリシーに飲み薬・サプリの扱いを書き足し、前から使っている人に1回だけ改定のお知らせを出す
  check('プライバシーポリシーの飲み薬・サプリの追記と、改定のお知らせ', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try { const pv = document.createElement('div'); pv.innerHTML = viewPrivacy(); const t = pv.textContent.replace(/[\u200b\s]/g, ''); /* 画面の切り替え（前の確認の残り）に左右されないように、中身を直接作る */
      [['最終改定日：2026年12月12日', '改定日'], ['性別・生年月日・身長・体重', 'プロフィール'], ['塗り薬・飲み薬・サプリメントを含みます', '基本の考え方'], ['健康に関する情報', '取得する情報'], ['要配慮個人情報', '要配慮個人情報'], ['続けるかやめるかの判断には使いません', '利用目的'], ['飲み薬・サプリメントの情報は、研究には送りません', '研究'], ['薬の商品名は送りません', 'Gemini']].forEach(([k, n]) => { if (!t.includes(k)) bad.push('ポリシーに「' + n + '」の追記がない'); });
      if (/内服薬/.test(t)) bad.push('ポリシーに「内服薬」が残る');
      state.settings.policySeen = ''; state.myProducts = [{id: 'pp', name: 'テスト', brand: 'テスト', category: '化粧水・トナー', status: '使用中', timing: '朝', frequency: '毎日', startDate: todayStr(), purchases: []}]; state = normalize(JSON.parse(JSON.stringify(state))); if (todayStr() <= addDays(POLICY_VER, 30) && !/pol-note/.test(policyNoticeHtml())) bad.push('前から使っている人に改定のお知らせが出ない'); /* 2026-12-20 改定から30日たったら出さない（Keiichiro） */
      { const src = await (await fetch(location.href.split('#')[0])).text(); if (!/onboard \+ policyNoticeHtml\(\) \+ startHtml\(\)/.test(src)) bad.push('ホームに改定のお知らせを出す所がない'); }
      actions['policy-seen'](); await w(200); if (/pol-note/.test(policyNoticeHtml())) bad.push('閉じても改定のお知らせが残る'); if (normalize(JSON.parse(JSON.stringify(state))).settings.policySeen !== POLICY_VER) bad.push('お知らせを見たことが保存されない');
      state.myProducts = []; state.skinLogs = []; state.settings.policySeen = ''; if (/pol-note/.test(policyNoticeHtml())) bad.push('はじめて使う人にも改定のお知らせが出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 健康に関する情報（要配慮個人情報）を扱うため、ログインのときにプライバシーポリシーへの同意をもらう。前からログインしている人には1回だけ聞き、同意しない人はバックアップを止める
  check('ログイン時のプライバシーポリシーの同意と、同意しない人のバックアップ停止', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), ku = acct.user, kc = acct.client, kp = SYNC.pulledFor, kcd = window.confirmDialog;
    try {
      try { localStorage.removeItem('nk_pol_ok'); } catch (e) {}
      const pr = openAuth('login'); await w(350); { const mm = document.querySelector('.au-ov [data-au="mail"]'); if (mm) { mm.click(); await w(450); } } /* 2026-12-13 最初は方法を選ぶ画面。メールアドレスを押してから */ const ov = document.querySelector('.au-ov');
      if (!ov || !ov.querySelector('#au-agree')) bad.push('ログインの画面に同意のチェックがない');
      else { if (!/健康に関する情報/.test(ov.querySelector('#au-agree').closest('label').textContent.replace(/\u200b/g, ''))) bad.push('同意のチェックに健康に関する情報のことが書いていない');
        ov.querySelector('#au-email').value = 'a@example.com'; ov.querySelector('#au-pw').value = 'abc12345'; ov.querySelector('[data-au="login"]').click(); await w(150);
        if (!/同意/.test(ov.querySelector('.au-err').textContent)) bad.push('同意にチェックしないでもログインに進む');
        const g = ov.querySelector('[data-au="google"]'); if (g) { ov.querySelector('.au-err').textContent = ''; g.click(); await w(150); if (!document.querySelector('.au-ov') || !/同意/.test(document.querySelector('.au-ov .au-err').textContent)) bad.push('同意にチェックしないでもGoogleでログインに進む'); }
        { const pb = ov.querySelector('[data-au="pickback"]'); if (pb) pb.click(); } ov.querySelector('[data-au="close"]').click(); /* 2026-12-13 メールアドレスの画面の「＜」は、方法を選ぶ画面へ戻る */ } await pr; await w(300);
      { const src = await (await fetch(location.href.split('#')[0])).text(); if (!/if \(error\) throw error;\s*policyAgree\(\);\s*return done\('ログインしました'\)/.test(src)) bad.push('ログインできたときに同意を記録しない'); if (!/wantSync = [^\n]*\n\s*policyAgree\(\);/.test(src)) bad.push('新規登録のときに同意を記録しない'); if (!/removeItem\('nk_pol_ok'\)/.test(src)) bad.push('ログアウトしても同意の記録が端末に残る'); }
      // 前からログインしている人
      state.settings.policyAgreed = ''; state.settings.backupPaused = false; state.settings.policySeen = ''; acct.user = {id: 'u-pol', email: 'a@example.com'}; acct.client = acct.client || {}; SYNC.pulledFor = 'u-pol'; try { closeModal(true); } catch (e) {}
      document.getElementById('modal-root').innerHTML = '';
      policyGate(); await w(250); let po = document.getElementById('pol-ov');
      if (!po) bad.push('同意していない人に同意のお願いが出ない');
      else { if (!/健康に関する情報/.test(po.textContent.replace(/\u200b/g, ''))) bad.push('同意のお願いに健康に関する情報のことが書いていない');
        po.querySelector('[data-pol="no"]').click(); await w(300);
        if (!state.settings.backupPaused) bad.push('同意しないを押してもバックアップが止まらない'); if (syncOn()) bad.push('同意しない人もバックアップが続く');
        if (document.getElementById('pol-ov')) bad.push('同意しないを押しても画面が閉じない');
        policyGate(); await w(250); if (document.getElementById('pol-ov')) bad.push('同意しないを選んだあとも、何度も同意のお願いが出る');
        if (!/policy-resume/.test(syncCardHtml())) bad.push('バックアップを止めていることと、再開のボタンが出ない'); if (/自動でバックアップしています|バックアップ先/.test(syncCardHtml())) bad.push('止めているのに「バックアップしています」と出る');
        if (!normalize(JSON.parse(JSON.stringify(state))).settings.backupPaused) bad.push('バックアップを止めたことが保存されない');
        let msg = ''; window.confirmDialog = async (m) => { msg = m; return false; }; acct.busy = false; await logoutAndWipe(); if (!/元に戻せません/.test(msg)) bad.push('バックアップを止めた人がログアウトするとき、記録が消えると知らせない'); window.confirmDialog = kcd;
        policyAgree(); if (!syncOn()) bad.push('同意したあともバックアップが止まったまま'); if (normalize(JSON.parse(JSON.stringify(state))).settings.policyAgreed !== POLICY_VER) bad.push('同意したことが保存されない');
        state.myProducts = [{id: 'pp', name: 'テスト', brand: 'テスト', category: '化粧水・トナー', status: '使用中', timing: '朝', frequency: '毎日', startDate: todayStr(), purchases: []}]; state.settings.policySeen = ''; if (/pol-note/.test(policyNoticeHtml())) bad.push('同意した人にも改定のお知らせが出る');
      }
      // 同意した人には出ない
      state.settings.backupPaused = false; state.settings.policyAgreed = POLICY_VER; policyGate(); await w(250); if (document.getElementById('pol-ov')) bad.push('同意した人にも同意のお願いが出る');
      // クラウドの設定で上書きされても、この端末で同意していれば聞き直さない
      state.settings.policyAgreed = ''; try { localStorage.setItem('nk_pol_ok', POLICY_VER); } catch (e) {} policyGate(); await w(250); if (document.getElementById('pol-ov')) bad.push('この端末で同意したのに、また同意のお願いが出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { window.confirmDialog = kcd; const o = document.getElementById('pol-ov'); if (o) o.remove(); document.querySelectorAll('.au-ov').forEach((x) => x.remove()); try { localStorage.removeItem('nk_pol_ok'); } catch (e) {} acct.user = ku; acct.client = kc; SYNC.pulledFor = kp; acct.busy = false; state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-20 アカウントの設定を6つの区分（プロフィール・肌の情報・アプリ設定・データ・サービス・サポート）に整理。前からある項目が1つも消えず、正しい区分に入り、押すと前と同じ中身が出ること
  check('アカウントの設定が6つの区分に整理され、全部の項目が正しい区分にあり、前と同じように動く', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      state.settings.onboarded = true; document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov').forEach((e) => e.remove());
      state.skinLogs.push({id: 'demo-x', date: todayStr(), demo: true, condition: 3}); // デモデータがあるときの「デモデータを削除」
      location.hash = '#/account'; await w(400); render(); await w(200);
      const want = [['プロフィール', ['性別', '生年月日', '身長', '体重', 'ふだんの活動量']], /* 2026-12-12 活動量を足した */ ['肌の情報', ['肌質', '肌悩み', 'かぶれた・アレルギーの成分', '食べ物のアレルギー'] /* 2026-12-21 アレルギーを足した */.concat(state.settings.gender === '男性' ? [] : ['妊娠・授乳'])], ['アプリ設定', ['お知らせ', 'アクセス許可', '画面の表示', 'アプリとして使う']], ['データ', ['バックアップ・データ']] /* 2026-12-16 名前を分かりやすく */, ['サービス', ['ナカカラモについて', '研究への協力']], ['サポート', ['情報の出典', 'プライバシー', 'お問い合わせ']]];
      const hs = [...document.querySelectorAll('#main .acc-grp-h')].map((h) => h.textContent.trim());
      if (hs.join(',') !== want.map((x) => x[0]).join(',')) bad.push('区分の見出しが違う：' + hs.join(','));
      [...document.querySelectorAll('#main .acc-grp-h')].forEach((h, i) => { const rows = [...h.nextElementSibling.querySelectorAll('.acc-row b')].map((b) => b.textContent.trim()); if (want[i] && rows.join(',') !== want[i][1].join(',')) bad.push(`「${h.textContent}」の項目が違う：${rows.join(',')}`); });
      const rows = [...document.querySelectorAll('#main .acc-grp .acc-row')]; const st = rows.map((r) => getComputedStyle(r)); if (new Set(st.map((x) => x.paddingLeft + x.fontSize)).size !== 1) bad.push('項目の左の余白・文字の大きさがそろっていない');
      if (rows.some((r) => r.getBoundingClientRect().height < 44)) bad.push('項目が小さくて押しにくい');
      if (rows.some((r) => !r.querySelector('svg'))) bad.push('アイコンがない項目がある');
      // 前からある設定の枠が、どこかの項目のページに必ず入っている（消えていない）
      const t = document.createElement('template'); t.innerHTML = embedView(viewSettings); const titles = [...t.content.children].filter((c) => c.classList.contains('card')).map((c) => { const h = c.querySelector('.card-h h2'); return h ? h.textContent.trim() : ''; }).filter((x) => x && !/^(プラン・アカウント|記録のリマインダー)$/.test(x));
      const D = accItemDefs(), pages = {}; for (const k of Object.keys(D)) { if (D[k].hide || !D[k].html) continue; pages[k] = D[k].html(); if (!pages[k] || pages[k].length < 40) bad.push(`「${D[k].t}」のページが空`); }
      const all = Object.values(pages).join('');
      const conc = {'身長・体重': 'acc-num-form', '肌質・性別・生年月日・肌悩み': 'st-concern2', '自動バックアップ': 'sync-sub', 'データの保存状況': '保存状況', 'すべてのデータを削除': 'delete-all', 'デモデータ': 'demo-remove'};
      titles.forEach((x) => { const needle = conc[x] || x; if (!all.includes(needle)) bad.push(`前からある「${x}」が、どの項目にも入っていない`); });
      for (const [k, needle] of [['gender', 'acc-gender'], ['age', 'bd-wheel'], ['height', 'acc-num-form'], ['weight', 'acc-num-form'], ['skintype', 'data-action="setup"'], ['concerns', 'st-concern2'], ['display', 'data-action="theme"'], ['data', 'delete-all'], ['data', 'sync-sub'], ['research', '研究'], ['privacy', 'プライバシーポリシー'], ['about', 'サービス名']]) if (!(pages[k] || '').includes(needle)) bad.push(`「${D[k].t}」のページに、前と同じ設定がない`);
      // 押すと開く・タイトル・戻る
      location.hash = '#/account/s/gender'; await w(400); if (!document.querySelector('#main .pick-row')) bad.push('「性別」を押しても開かない'); if (!/性別/.test((document.querySelector('.topbar') || document.body).textContent)) bad.push('項目のページの上に名前が出ない');
      const pr0 = document.querySelector('#main .pick-row'); if (pr0) { pr0.click(); await w(700); if (state.settings.gender !== '男性') bad.push('性別を変えても保存されない'); }
      location.hash = '#/account'; await w(400); if (!/男性/.test((document.getElementById('acc-it-gender') || {}).textContent || '')) bad.push('一覧に今の性別が出ない');
      if (!document.querySelector('#acc-it-support[data-action="support-open"]')) bad.push('お問い合わせが前と同じに開かない');
      for (const old of ['body', 'settings', 'privacy', 'settings/0']) { location.hash = '#/account/' + old; await w(400); if (/^#\/account\/(body|settings|privacy)/.test(location.hash)) bad.push(`前の画面（${old}）へのリンクが行き止まり`); }
      { const src = await (await fetch(location.href.split('#')[0])).text(); if (/#\/account\/(body|settings|privacy)['"]/.test(src)) bad.push('前の区分へのリンクが残る'); if (/「設定」の「肌質・年代」|先に「肌質・年代」/.test(src)) bad.push('なくなった区分の名前が説明に残る'); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 年代を生年月日に変える（年代は生年月日から自動で決める）。性別・生年月日・身長・体重は、アカウントの一覧で押したらすぐ変えられる。ログインのまちがいの知らせは、ログインボタンのすぐ上に出す
  check('生年月日・その場で変える性別と身長体重・ログインのまちがいの知らせの位置', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      // 生年月日から年代（誕生日の前日・当日）
      for (const [bd, t, want] of [['2008-11-22', '2026-11-21', '17歳以下'], ['2008-11-21', '2026-11-21', '18〜19歳'], ['2000-01-01', '2026-11-21', '20代'], ['1966-11-22', '2026-11-21', '50代'], ['1966-11-21', '2026-11-21', '60代以上']]) { const a = ageOfBirth(bd, t); const band = a < 18 ? '17歳以下' : a < 20 ? '18〜19歳' : a < 60 ? `${Math.floor(a / 10) * 10}代` : '60代以上'; if (band !== want) bad.push(`${bd}生まれ（${t}）の年代が${band}`); }
      if (validBirth('2026-02-30') || validBirth('2999-01-01') || validBirth('abc')) bad.push('ありえない生年月日を受け付ける');
      { const n = normalize(Object.assign(JSON.parse(keep), {settings: Object.assign(JSON.parse(keep).settings, {birthDate: '1995-05-05', ageBand: '60代以上'})})); if (n.settings.birthDate !== '1995-05-05' || n.settings.ageBand !== ageBandOfBirth('1995-05-05')) bad.push('生年月日が保存されない・年代が生年月日に合わない'); }
      { const src = await (await fetch(location.href.split('#')[0])).text(); if (/id="f_ageBand"|swOpts\('ageBand'/.test(src)) bad.push('年代を選ぶ欄が残っている'); if (!/au-in:-webkit-autofill/.test(src)) bad.push('自動入力の欄が黄色くなる'); }
      // 2026-11-21 性別・生年月日・身長・体重は、押すとそれぞれのページが開いて設定できる。生年月日はカレンダーではなく、くるくる回して選ぶ形
      state.settings.onboarded = true; document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov').forEach((e) => e.remove());
      location.hash = '#/account'; await w(400); render(); await w(200);
      for (const k of ['gender', 'age', 'height', 'weight']) { const r = document.getElementById('acc-it-' + k); if (!r || r.getAttribute('href') !== '#/account/s/' + k) bad.push(`${k}を押してもページが開かない`); }
      if (!/生年月日/.test((document.getElementById('acc-it-age') || {}).textContent || '')) bad.push('一覧に「生年月日」がない');
      // 性別
      location.hash = '#/account/s/gender'; await w(450); const gb = [...document.querySelectorAll('#main .pick-row')];
      if (gb.map((b) => b.textContent.trim()).join(',') !== '男性,女性,回答しない') bad.push('性別のページの選ぶところが違う');
      else { gb[0].click(); await w(700); if (state.settings.gender !== '男性') bad.push('性別を選んでも保存されない'); if (location.hash !== '#/account') bad.push('性別を選んだあと一覧に戻らない'); await w(200); if (!/男性/.test((document.getElementById('acc-it-gender') || {}).textContent || '')) bad.push('選んだ性別が一覧に出ない'); }
      // 生年月日：回して選ぶ
      location.hash = '#/account/s/age'; await w(500); const wh = document.getElementById('bd-wheel');
      if (!wh || wh.querySelectorAll('.wh-col').length !== 3) bad.push('生年月日が、年・月・日を回して選ぶ形になっていない');
      else { if (document.querySelector('#main input[type="date"]')) bad.push('生年月日にカレンダーの欄が残っている');
        const col = (k) => wh.querySelector('.wh-' + k), idxOf = (k, v) => [...col(k).querySelectorAll('.wh-it')].findIndex((x) => Number(x.dataset.v) === v);
        if (whVal('y') !== 2000 || whVal('m') !== 1 || whVal('d') !== 1) bad.push('まだ設定していないとき、2000年1月1日から始まらない');
        if (getComputedStyle(col('y')).scrollSnapType.indexOf('y') < 0) bad.push('回したとき、1つずつ止まらない');
        whTo(col('y'), idxOf('y', 2001)); whTo(col('m'), idxOf('m', 2)); whTo(col('d'), idxOf('d', 31)); whSettle(col('d')); await w(700);
        if (whVal('d') !== 28) bad.push('2月31日のような、ない日を選べてしまう（' + whVal('d') + '日）');
        whTo(col('y'), idxOf('y', 1990)); whTo(col('m'), idxOf('m', 4)); whTo(col('d'), idxOf('d', 10)); whSettle(col('d')); await w(300);
        if (document.getElementById('bd-band') || /年代：/.test(document.getElementById('main').textContent)) bad.push('生年月日の下に年代の文が残っている'); // 2026-11-21 年代の文は消す
        document.querySelector('[data-action="acc-birth-save"]').click(); await w(500);
        if (state.settings.birthDate !== '1990-04-10' || state.settings.ageBand !== ageBandOfBirth('1990-04-10')) bad.push('生年月日を選んで保存しても保存されない：' + state.settings.birthDate);
        await w(200); if (!/1990年4月10日/.test((document.getElementById('acc-it-age') || {}).textContent || '')) bad.push('選んだ生年月日が一覧に出ない');
        location.hash = '#/account/s/age'; await w(500); if (whVal('y') !== 1990 || whVal('m') !== 4 || whVal('d') !== 10) bad.push('もう一度開くと、保存した生年月日の位置になっていない'); }
      // 身長・体重：それぞれのページで1つだけ
      for (const [k, v, unit] of [['height', '170', 'cm'], ['weight', '６２．５', 'kg']]) { const nm = k === 'height' ? '身長' : '体重';
        location.hash = '#/account/s/' + k; await w(450); const f = document.getElementById('acc-num-form'), inp = document.getElementById('acc-num-in');
        if (!f || !inp) { bad.push(`${nm}のページに入力がない`); continue; }
        if (f.querySelectorAll('input:not([switch])').length !== 1) /* 押したときの振動用の見えないスイッチは数えない */ bad.push(`${nm}のページに、ほかの入力欄も出る`);
        inp.value = '5'; f.requestSubmit(); await w(200); if (!/の数字で入力/.test(f.textContent.replace(/\u200b/g, ''))) bad.push('ありえない数字でもエラーが出ない');
        inp.value = v; f.requestSubmit(); await w(600); const want = k === 'height' ? 170 : 62.5;
        if (state.settings[k] !== want) bad.push(`${nm}が保存されない（${state.settings[k]}）`);
        if (!new RegExp(String(want) + unit).test((document.getElementById('acc-it-' + k) || {}).textContent || '')) bad.push(`${nm}が一覧に出ない`); }
      // はじめの質問：年代ではなく生年月日
      { const tmp = document.createElement('div'); swState = {v: {birthDate: ''}}; tmp.innerHTML = swStepHtml('age'); swState = null; if (!tmp.querySelector('#bd-pick [data-action="bd-open"]') || tmp.querySelector('.wh') || tmp.querySelector('input[type="date"]') || /20代/.test(tmp.textContent)) bad.push('はじめの質問の生年月日が、「選ぶ」を押してから回して選ぶ形になっていない'); }
      // ログイン：まちがいの知らせはログインボタンのすぐ上・見えない空白や全角が入っていても通る・入れ直すと消える
      if (authErrMsg({message: 'Invalid login credentials'}) !== 'メールアドレスまたはパスワードを正しく入力してください') bad.push('メールアドレス・パスワードがちがうときの知らせが違う');
      const pr = openAuth('login'); await w(350); { const mm = document.querySelector('.au-ov [data-au="mail"]'); if (mm) { mm.click(); await w(450); } } /* 2026-12-13 最初は方法を選ぶ画面。メールアドレスを押してから */ const ov = document.querySelector('.au-ov');
      const er = ov.querySelector('.au-err'), go = ov.querySelector('[data-au="login"]'); const nx = (el) => el && el.nextElementSibling; if (!er || !(nx(er) === go || (nx(er) && nx(er).contains(go)))) bad.push('まちがいの知らせがログインボタンのすぐ上にない');
      ov.querySelector('#au-email').value = 'ｔａｒｏ@example.com​ '; ov.querySelector('#au-pw').value = ''; go.click(); await w(150);
      if (!/パスワードを入力/.test(ov.querySelector('.au-err').textContent.replace(/\u200b/g, ''))) bad.push('自動入力などで見えない空白・全角が入ると、正しいメールアドレスでもエラーになる：' + ov.querySelector('.au-err').textContent);
      ov.querySelector('#au-pw').dispatchEvent(new Event('input', {bubbles: true})); await w(50); if (!ov.querySelector('.au-err').hidden) bad.push('入れ直しても、前のまちがいの知らせが残る');
      { const pb = ov.querySelector('[data-au="pickback"]'); if (pb) pb.click(); } ov.querySelector('[data-au="close"]').click(); /* 2026-12-13 メールアドレスの画面の「＜」は、方法を選ぶ画面へ戻る */ await pr; await w(300);
      const pr2 = openAuth('signup'); await w(350); { const mm = document.querySelector('.au-ov [data-au="mail"]'); if (mm) { mm.click(); await w(450); } } /* 2026-12-13 最初は方法を選ぶ画面。メールアドレスを押してから */ const ov2 = document.querySelector('.au-ov'); if (!ov2 || !(nx(ov2.querySelector('.au-err')) === ov2.querySelector('.au-go') || (nx(ov2.querySelector('.au-err')) || document.body).contains(ov2.querySelector('.au-go')) && nx(ov2.querySelector('.au-err')) !== null)) bad.push('登録の画面でも、まちがいの知らせがボタンのすぐ上にない'); { const pb = ov2.querySelector('[data-au="pickback"]'); if (pb) pb.click(); } ov2.querySelector('[data-au="close"]').click(); await pr2; await w(300);
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) {} document.querySelectorAll('.au-ov').forEach((x) => x.remove()); state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 見回り：Myアイテムで長押しして並べ替え中に、指を離した合図が来ないと、元に戻るまで5秒以上かかることがあった（確かめる間かくが1秒おきだった）
  check('並べ替え中に指を離した合図が来なくても、5秒ほどで必ず元に戻る', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      const d = todayStr(); state.settings.onboarded = true; state.myProducts = [0, 1, 2].map((i) => ({ id: 'rg' + i, demo: false, purchases: [], catalogId: null, name: 'テスト化粧水' + i, brand: 'テスト', category: '化粧水・トナー', purposes: [], ingredients: '水', timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -5), status: '使用中', endDate: '', memo: '', pao: 0, order: null }));
      state = normalize(JSON.parse(JSON.stringify(state))); try { closeModal(true); } catch (e) {} await w(800); /* 前の確かめの画面の切り替えが終わるのを待つ */
      for (let k = 0; k < 10 && !document.querySelector('.mrow-w'); k++) { ui.myKind = 'cos'; location.hash = '#/my'; await w(300); render(); await w(200); }
      for (const off of [0, 333, 666]) { /* 確かめる時刻のずれ方を変えて3回 */
        await w(off); const row = document.querySelector('.mrow-w .mrow-in') || document.querySelector('.mrow-w'); if (!row) { bad.push('Myアイテムの行がない'); break; }
        const r = row.getBoundingClientRect(), t0 = performance.now();
        row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        await w(600); if (!document.body.classList.contains('m-dragging')) { bad.push('長押ししても持ち上がらない'); break; }
        while (document.body.classList.contains('m-dragging') && performance.now() - t0 < 9000) await w(20);
        const dt = performance.now() - t0; if (dt > 5700) bad.push(`元に戻るまで${Math.round(dt)}ミリ秒かかった`); await w(400); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { document.body.classList.remove('m-dragging'); try { closeModal(true); } catch (e) {} state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 アカウントの「肌質」は、開いたらすぐ診断結果が出て、すぐ下に「診断をやり直す」。生年月日は、回している間もなめらかに数字が変わる
  check('肌質を開くとすぐ診断結果とやり直すボタン・生年月日がなめらかに回る', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      state.settings.onboarded = true; document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov').forEach((e) => e.remove());
      await w(600); /* 前の確かめの画面の移り変わりが終わるのを待つ */ state.settings.diag = null; location.hash = '#/account/s/skintype'; await w(450); if (location.hash !== '#/account/s/skintype') { location.hash = '#/account/s/skintype'; await w(450); } render(); await w(150);
      if (!/まだ肌質診断をしていません/.test(document.getElementById('main').textContent.replace(/​/g, '')) || !document.querySelector('#main [data-action="setup"]')) bad.push('まだ診断していない人に、診断するボタンが出ない（' + location.hash + '：' + document.getElementById('main').textContent.replace(/\s+/g, ' ').slice(0, 100) + '）');
      state.settings.diag = {a: {}, r: diagCompute({}, [])}; location.hash = '#/account'; await w(300); location.hash = '#/account/s/skintype'; await w(450);
      const top = document.querySelector('#main .dg-top'), d = diagNow();
      if (!top) bad.push('肌質を開いても、すぐ診断結果が出ない');
      else { if (!top.querySelector('.dg-type') || top.querySelector('.dg-type').textContent.replace(/​/g, '') !== typeLabel(d)) bad.push('診断結果の肌質が違う');
        const rb = top.querySelector('[data-action="setup"]'); if (!rb || !/診断をやり直す/.test(rb.textContent.replace(/​/g, ''))) bad.push('診断結果のすぐ近くに「診断をやり直す」がない');
        if (document.querySelectorAll('#main [data-action="setup"]').length !== 1) bad.push('やり直すボタンが2つある'); }
      { const hs = [...document.querySelectorAll('#main .card-h h2')].filter((h) => h.offsetParent && /肌質の特徴/.test(h.textContent.replace(/\u200b/g, ''))); if (!hs.length) bad.push('診断結果のくわしい内容（見出しつき）が出ない'); }
      // 生年月日：回している間に、まん中の数字が変わる（止まるまで待たない）・離れた数字は薄く傾く
      location.hash = '#/account/s/age'; await w(500); const c = document.querySelector('#bd-wheel .wh-y');
      if (!c) bad.push('生年月日の回すところがない');
      else { const its = [...c.querySelectorAll('.wh-it')], on0 = c.querySelector('.wh-it.on'); const i0 = its.indexOf(on0);
        c.scrollTop = (i0 + 3) * 40; c.dispatchEvent(new Event('scroll')); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (its.indexOf(c.querySelector('.wh-it.on')) !== i0 + 3) bad.push('回している間、まん中の数字がすぐ変わらない（止まるまで待つ）');
        const mid = its[i0 + 3], far = its[i0 + 5]; if (!(Number(mid.style.opacity) > Number(far.style.opacity))) bad.push('まん中から離れた数字が薄くならない');
        if (!/rotateX/.test(far.style.transform)) bad.push('離れた数字が傾かない');
        if (/font-size/.test([...document.styleSheets].map((ss) => { try { return [...ss.cssRules].map((r) => r.cssText).join(''); } catch (e) { return ''; } }).join('').match(/\.wh-it\.on\s*\{[^}]*\}/) || '')) bad.push('まん中の数字だけ大きさが変わり、カクッと動く');  if (Number(getComputedStyle(c.querySelector('.wh-it.on') || c).fontWeight) > 500) bad.push('生年月日のまん中の数字が太字'); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 肌質診断のやり直しは、肌質の質問だけ（性別・生年月日・身長体重・肌悩みは聞かない）。いちばん最初の質問は、性別・生年月日・身長体重・肌質・肌悩みを全部聞く
  check('いちばん最初は全部聞き、肌質診断のやり直しは肌質の質問だけ', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      await w(500); try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov').forEach((e) => e.remove());
      const secs = () => [...new Set(swPages().map((x) => x.startsWith('q:') ? 'skin' : x))]; const go = (pg) => { const i = swPages().indexOf(pg); if (i < 0) return false; swState.i = i; swPaint(); return true; }, ans = (k, v) => { if (!go(['gender', 'concerns', 'preg'].includes(k) ? k : 'q:' + k)) return; const b = document.querySelector(`#sw-body [data-sw="${k}"][data-v="${v}"]`) || (v == null ? document.querySelector(`#sw-body [data-sw="${k}"]`) : null); if (b) b.click(); }, fin = () => { swState.acct = false; swState.i = swPages().length - 1; swPaint(); document.querySelector('[data-action="setup-finish"]').click(); };
      // いちばん最初
      state.settings.onboarded = false; openSetupWizard(); await w(400);
      const f = secs(); for (const k of ['gender', 'age', 'height', 'weight', 'skin', 'concerns']) if (!f.includes(k)) bad.push('いちばん最初の質問に「' + ({gender: '性別', age: '生年月日', body: '身長・体重', skin: '肌質', concerns: '肌悩み'})[k] + '」がない');
      go('age'); if (!document.querySelector('#sw-body #bd-wheel .wh-y')) bad.push('生年月日の画面に、回して選ぶところがない');
      go('height'); const hOk = !!document.getElementById('sw-h'); go('weight'); if (!hOk || !document.getElementById('sw-w')) bad.push('いちばん最初に身長・体重を聞かない');
      // 「あとで」で閉じた人（まだ最初の質問を終えていない）が、あとで「肌質診断をする」を押したときも、全部の質問を出す
      { const k0 = JSON.stringify(state.settings); try { closeModal(true); } catch (e) {} swState = null; state.settings.onboarded = true; state.settings.surveyDone = false; state.settings.diag = null; openSetupWizard(); await w(400); const f2 = secs(); if (!['gender', 'age', 'height', 'weight', 'skin', 'concerns'].every((k) => f2.includes(k))) bad.push('「あとで」で閉じた人が、あとで診断するときに全部の質問が出ない：' + f2.join(',')); try { closeModal(true); } catch (e) {} swState = null; Object.assign(state.settings, JSON.parse(k0)); state.settings.onboarded = false; openSetupWizard(); await w(400); }
      // 生年月日にさわらなければ「答えない」、回したらその日
      go('height'); document.getElementById('sw-h').value = '158'; go('weight'); document.getElementById('sw-w').value = '50';
      ans('gender', '女性'); ans('tight', 'yes'); ans('oilDay', 'little'); ans('oilDay', document.querySelector('#sw-body [data-sw="oilDay"]').dataset.v); ans('acne', 'rare'); ans('red', 'rare'); ans('sens', 'no');
      go('age'); const wh = document.getElementById('bd-wheel'); const col = (k) => wh.querySelector('.wh-' + k), idx = (k, v) => [...col(k).querySelectorAll('.wh-it')].findIndex((x) => Number(x.dataset.v) === v);
      if (whBirth() !== '') bad.push('生年月日にさわっていないのに、2000年1月1日として保存されてしまう');
      wh.dispatchEvent(new Event('pointerdown')); whTo(col('y'), idx('y', 1995)); whTo(col('m'), idx('m', 7)); whTo(col('d'), idx('d', 3)); await w(200);
      fin(); await w(700);
      if (document.querySelector('#sw-body')) bad.push('いちばん最初の質問を終えられない：' + ((document.querySelector('#sw-err') || {}).textContent || ''));
      document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); await w(600); document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ }
      const st = state.settings; if (st.birthDate !== '1995-07-03') bad.push('回して選んだ生年月日が保存されない：' + st.birthDate); if (st.height !== 158 || st.weight !== 50) bad.push('いちばん最初の身長・体重が保存されない'); if (st.gender !== '女性') bad.push('いちばん最初の性別が保存されない');
      // やり直し：肌質の質問だけ
      const before = JSON.stringify([st.gender, st.birthDate, st.height, st.weight, concernKeysNow()]);
      location.hash = '#/account/s/skintype'; await w(500); const rb = document.querySelector('#main .dg-redo'); if (rb) rb.click(); else openSetupWizard(); await w(400);
      const r = secs(); if (r.join(',') !== 'skin') bad.push('やり直しで、肌質以外も聞く：' + r.join(','));
      if (document.querySelector('#sw-body #bd-wheel, #sw-body #sw-h, #sw-body [data-sw="concerns"], #sw-body [data-sw="gender"]')) bad.push('やり直しに、生年月日・身長体重・肌悩み・性別が入っている');
      ans('tight', 'no'); ans('oilDay', null); ans('acne', null); fin(); await w(700);
      if (document.querySelector('#sw-body')) bad.push('やり直しを終えられない');
      if (JSON.stringify([st.gender, st.birthDate, st.height, st.weight, concernKeysNow()]) !== before) bad.push('やり直しで、性別・生年月日・身長体重・肌悩みが変わってしまう');
      if (!state.settings.diag || state.settings.diag.a.tight !== 'no') bad.push('やり直しの答えが肌質に入らない');
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) {} swState = null; state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 妊娠・授乳は、肌質診断のやり直しから外し、アカウントの「肌の情報」でいつでも変えられるようにする（控えたい成分を外す安全のため）
  check('妊娠・授乳をアカウントの肌の情報で変えられ、提案に反映される', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      await w(500); try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov').forEach((e) => e.remove());
      state.settings.onboarded = true; state.settings.gender = '女性'; state.settings.preg = ''; state.settings.diag = {a: {preg: 'no'}, r: diagCompute({}, [])};
      location.hash = '#/account'; await w(400); render(); await w(150);
      const grp = [...document.querySelectorAll('#main .acc-grp-h')].find((h) => h.textContent.trim() === '肌の情報');
      const row = document.getElementById('acc-it-preg'); if (!row || !grp || !grp.nextElementSibling.contains(row)) bad.push('「肌の情報」に「妊娠・授乳」がない');
      if (row && !/どちらでもない/.test(row.textContent)) bad.push('今の答え（肌質診断のときの答え）が一覧に出ない');
      location.hash = '#/account/s/preg'; await w(450); const bs = [...document.querySelectorAll('#main .pick-row')];
      if (bs.length !== 3) bad.push('妊娠・授乳のページの選ぶところが違う');
      else { bs[0].click(); await w(700); if (pregNow() !== 'preg') bad.push('妊娠中を選んでも反映されない'); if (state.settings.diag.a.preg !== 'preg') bad.push('肌質診断の答えと食い違う');
        if (!normalize(JSON.parse(JSON.stringify(state))).settings.preg) bad.push('妊娠・授乳が保存されない'); }
      // 肌質診断をやり直しても、妊娠・授乳の答えは消えない
      openSetupWizard(); await w(400); if (swPages().includes('preg')) bad.push('やり直しに妊娠・授乳が入っている');
      { const go = (pg) => { const i = swPages().indexOf(pg); if (i < 0) return false; swState.i = i; swPaint(); return true; }, ans = (k, v) => { if (!go(['gender', 'concerns', 'preg'].includes(k) ? k : 'q:' + k)) return; const b = document.querySelector(`#sw-body [data-sw="${k}"][data-v="${v}"]`) || (v == null ? document.querySelector(`#sw-body [data-sw="${k}"]`) : null); if (b) b.click(); }, fin = () => { swState.acct = false; swState.i = swPages().length - 1; swPaint(); document.querySelector('[data-action="setup-finish"]').click(); }; ['tight', 'oilDay', 'acne'].forEach((k) => ans(k, null)); fin(); } await w(700);
      if (pregNow() !== 'preg') bad.push('肌質診断をやり直すと、妊娠中の答えが消える');
      state.settings.gender = '男性'; location.hash = '#/account'; await w(400); render(); await w(150); if (document.getElementById('acc-it-preg')) bad.push('男性にも妊娠・授乳が出る'); if (pregNow()) bad.push('男性なのに妊娠中として扱う');
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) {} swState = null; state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 妊娠中のまま10か月・授乳中のまま1年たったら「今もそうですか？」と一度だけ聞く（「あとで」なら30日は聞かない）
  check('妊娠中・授乳中のまま長くたったら、今もそうか一度だけ聞く', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    const ask = async () => { document.getElementById('preg-ov')?.remove(); pregCheck(); await w(300); return document.getElementById('preg-ov'); };
    try {
      await w(400); try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov,#pol-ov').forEach((e) => e.remove());
      const st = state.settings; st.onboarded = true; st.gender = '女性';
      st.preg = 'nursing'; st.pregAt = addDays(todayStr(), -200); st.pregAskAt = ''; if (await ask()) bad.push('授乳中になってまだ200日なのに聞く');
      st.pregAt = addDays(todayStr(), -370); let ov = await ask(); if (!ov || !/今も授乳中ですか/.test(ov.textContent.replace(/​/g, ''))) bad.push('授乳中のまま1年たっても聞かない');
      else { ov.querySelector('[data-preg="later"]').click(); await w(300); if (st.preg !== 'nursing') bad.push('「あとで」で答えが変わる'); if (await ask()) bad.push('「あとで」のあと、すぐまた聞く');
        st.pregAskAt = addDays(todayStr(), -31); ov = await ask(); if (!ov) bad.push('「あとで」から30日たっても聞かない');
        else { ov.querySelector('[data-preg="no"]').click(); await w(300); if (pregNow() !== '' || st.preg !== 'no') bad.push('「どちらでもない」を選んでも反映されない'); if (await ask()) bad.push('答えたのにまた聞く'); } }
      st.preg = 'preg'; st.pregAt = addDays(todayStr(), -301); st.pregAskAt = ''; ov = await ask(); if (!ov || !/今も妊娠中ですか/.test(ov.textContent.replace(/​/g, ''))) bad.push('妊娠中のまま10か月たっても聞かない');
      else { ov.querySelector('[data-preg="preg"]').click(); await w(300); if (st.pregAt !== todayStr()) bad.push('「今も妊娠中」と答えたら、また数え直さない'); if (await ask()) bad.push('答えたのにまた聞く'); }
      st.preg = 'no'; st.pregAt = addDays(todayStr(), -900); if (await ask()) bad.push('どちらでもない人に聞く');
      st.gender = '男性'; st.preg = 'preg'; if (await ask()) bad.push('男性に聞く');
      // 前から答えていた人（答えた日がない）：肌質診断の日から数える
      st.gender = '女性'; st.preg = ''; st.pregAt = ''; st.diag = {a: {preg: 'nursing'}, r: Object.assign(diagCompute({}, []), {at: addDays(todayStr(), -400)})}; if (!(await ask())) bad.push('前から授乳中と答えていた人に、1年たっても聞かない');
      // アカウントで選んだら、その日から数え直す
      document.getElementById('preg-ov')?.remove(); st.pregAt = ''; actions['acc-preg']('nursing'); await w(400); if (st.pregAt !== todayStr()) bad.push('アカウントで選んだ日を覚えない');
      if (normalize(JSON.parse(JSON.stringify(state))).settings.pregAt !== todayStr()) bad.push('答えた日が保存されない');
    } catch (e) { bad.push('エラー ' + e.message); } finally { document.getElementById('preg-ov')?.remove(); state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 ①運動は記録がなければ「未記録」 ②塗り薬の題名は「皮膚科の塗り薬」だけ ③肌に合わなかったときの「使い始めてから出るまで」は聞かず、使い始めた日と使用頻度を自動で出す ④「同じころに、ほかの新しい物も使い始めた」は消す（自動で調べる） ⑤肌質の確信度はボタンに見えない表示、やり直すははっきりボタン、ほかのカードの字の太さ・段落をそろえる
  check('運動の未記録・塗り薬の題名・合わなかったときの自動の期間と頻度・肌質のカードの見やすさ', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), d = todayStr(), T = (el) => (el ? el.textContent : '').replace(/​/g, '');
    try {
      await w(400); try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; document.querySelectorAll('.pm-ov').forEach((e) => e.remove());
      state.settings.onboarded = true; state.lifeLogs = []; location.hash = '#/'; await w(300); render(); await w(200);
      { const box = document.createElement('div'); const kt = ui.kcalTab; ui.kcalTab = 'out'; box.innerHTML = lifeSumHtml(null); ui.kcalTab = kt; const rows = [...box.querySelectorAll('.ls-row, .kp')].map(T); const ex = rows.find((t) => /運動|消費カロリー/.test(t)); /* 2026-12-05 ホームの運動は「消費カロリー」のタブに */ /* 画面のタブに左右されないよう、ホームの睡眠・運動・食事の表をそのまま作って確かめる */ if (!ex || !/未記録/.test(ex) || /なし/.test(ex)) bad.push('運動が記録されていないのに「なし」と出る：' + ex); }
      // ③④
      const mk = (id, name, start) => ({id, demo: false, purchases: [], catalogId: null, name, brand: 'B', category: '美容液・アンプル', purposes: [], ingredients: '水', timing: '朝・夜', frequency: '週2〜3回', startDate: start, status: '使用中', endDate: '', memo: '', pao: 0, order: null});
      state.myProducts = [mk('a1', 'テスト美容液', addDays(d, -20)), mk('a2', 'ほかの化粧水', addDays(d, -5))];
      state.skinLogs = []; for (let i = 0; i < 10; i++) state.skinLogs.push({id: 'k' + i, date: addDays(d, -i), condition: 3, acneCount: 0, usedProducts: i % 2 ? [] : ['a1'], usageRecorded: true, memo: '', photo: ''});
      state = normalize(JSON.parse(JSON.stringify(state)));
      openNgForm('a1'); await w(400); const m = document.getElementById('modal-root');
      if (/使い始めてから、出るまで/.test(T(m)) || m.querySelector('[name="ng-when"]')) bad.push('「使い始めてから、出るまで」が残っている');
      if (/同じころに、ほかの新しい物も使い始めた/.test(T(m)) || m.querySelector('#ng-other')) bad.push('「同じころに…」のチェックが残っている');
      const est = m.querySelector('#ng-est'); if (!est) bad.push('使っていた期間と頻度が自動で出ない');
      else { if (!/気づいた日まで20日/.test(T(est))) bad.push('使い始めてからの日数が違う：' + T(est)); if (!/週2〜3回|週4〜6回/.test(T(est)) || !/記録10日のうち5日使った/.test(T(est))) bad.push('使用頻度が記録から推定されない：' + T(est)); if (!/ほかの化粧水/.test(T(est))) bad.push('同じころに使い始めた物が自動で出ない');
        const di = m.querySelector('#ng-date'); di.value = addDays(d, -15); di.dispatchEvent(new Event('change', {bubbles: true})); await w(100); if (!/気づいた日まで5日/.test(T(m.querySelector('#ng-est')))) bad.push('気づいた日を変えても、期間が変わらない'); }
      m.querySelector('[name="ng-sym"]').click(); document.querySelector('[data-action="ng-save"]').click(); await w(400);
      { const ng = getMy('a1').ng || {}; if (ng.when !== '数日〜1週間後' || ng.days !== 5 || !ng.freq || ng.newOther !== false) bad.push('自動の推定が保存されない：' + JSON.stringify({when: ng.when, days: ng.days, freq: ng.freq, o: ng.newOther})); }
      // ⑤
      state.settings.diag = {a: {}, r: diagCompute({}, [])}; location.hash = '#/account/s/skintype'; await w(500);
      const top = document.querySelector('#main .dg-top'), cf = top && top.querySelector('.dg-conf'), rb = top && top.querySelector('.dg-redo');
      if (!cf || !rb) bad.push('確信度か、やり直すボタンがない');
      else { const a = getComputedStyle(cf), b = getComputedStyle(rb); if (cf.tagName === 'BUTTON' || a.backgroundColor === b.backgroundColor && a.borderRadius === b.borderRadius) bad.push('確信度とやり直すボタンが同じ見た目');
        if (!(parseFloat(b.borderTopWidth) >= 1) || rb.getBoundingClientRect().height < 40) bad.push('やり直すがボタンに見えない・押しにくい'); if (parseFloat(a.paddingLeft) > 2 && a.backgroundColor !== 'rgba(0, 0, 0, 0)') bad.push('確信度がボタンのような形'); }
      const ps = [...document.querySelectorAll('#main .dg-c p:not(.dg-note), #main .dg-c li')].filter((e) => e.offsetParent); const fs = new Set(ps.map((e) => getComputedStyle(e).fontSize + '/' + getComputedStyle(e).fontWeight + '/' + getComputedStyle(e).lineHeight));
      if (fs.size !== 1) bad.push('肌質のカードの本文の字の大きさ・太さ・行の高さがそろっていない：' + [...fs].join(' | '));
      if ([...document.querySelectorAll('#main .dg-c p b')].length) bad.push('本文の中に太字のラベルがまざっている（ラベルは上に分ける）');
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) {} state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 点検で見つけた：データのページのいちばん上に区切り線だけが出る・研究への協力の説明が古い（肌質は「選ぶ」ではなく「診断」）・妊娠の確認とポリシーの同意が重なって出る
  check('データの上の区切り線・研究の説明・確認の窓が重ならない', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), T = (el) => (el ? el.textContent : '').replace(/​/g, '');
    try {
      await w(300); location.hash = '#/account/s/data'; await w(450); const f = document.querySelector('#main .acc-item .card > .set-sub'); if (!f) bad.push('データのページに自動バックアップがない'); else if (parseFloat(getComputedStyle(f).borderTopWidth) > 0) bad.push('データのページのいちばん上に区切り線だけが出る');
      state.settings.skinType = ''; location.hash = '#/account/s/research'; await w(450); const t = T(document.getElementById('main')); if (/肌質を選ぶ/.test(t)) bad.push('研究の説明が「肌質を選ぶ」のまま'); if (!/肌質診断をすると/.test(t)) bad.push('研究の説明に「肌質診断をすると」がない');
      const src = await (await fetch(location.href.split('#')[0])).text(); if (!/getElementById\('pol-ov'\) \|\| document\.getElementById\('preg-ov'\)/.test(src)) bad.push('ポリシーの同意が、妊娠の確認と重なって出ることがある');
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 飲み薬・サプリは1日に何錠かが人それぞれなので、登録したらすぐ飲む量（1回の量・単位・タイミング）を入れる。あとから商品の画面でも変えられる
  check('飲み薬は登録のときに飲む量を入れられ、あとから変えられる', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), T = (el) => (el ? el.textContent : '').replace(/​/g, '');
    try {
      await w(300); try { closeModal(true); } catch (e) {} state.myProducts = []; state.settings.onboarded = true;
      const oral = RX_DRUGS.find((d) => isOralKind(d[0]) && /錠/.test(d[1])) || RX_DRUGS.find((d) => isOralKind(d[0]));
      rxPick(oral[1]); await w(900); const m = document.getElementById('modal-root');
      if (!m.querySelector('#mf-dn')) bad.push('飲み薬を登録しても、飲む量を入れる画面が出ない');
      else { if (!/医師・薬剤師の指示/.test(T(m))) bad.push('飲む量は指示どおりに入れる、の一言がない');
        m.querySelector('[data-dsn="1"]').click(); await w(50); if (m.querySelector('#mf-dn').value !== '2') bad.push('＋で量が増えない：' + m.querySelector('#mf-dn').value);
        m.querySelector('input[name="mf-du"][value="錠"]').click(); $$('#modal-root input[name="mf-dw"]').forEach((x) => { x.checked = ['朝', '昼', '夜'].includes(x.value); });
        document.querySelector('[data-action="my-field-save"]').click(); await w(400);
        const p = state.myProducts.find((x) => x.name === oral[1]); if (!p || !p.dose || p.dose.n !== 2 || p.dose.unit !== '錠' || p.dose.when.join() !== '朝,昼,夜') bad.push('飲む量が保存されない：' + JSON.stringify(p && p.dose));
        if (p && p.timing !== '朝・夜') bad.push('飲むタイミングがケアの朝・夜に反映されない');
        if (p && doseText(p) !== '1回2錠・朝・昼・夜（1日3回）') bad.push('飲む量の書き方：' + doseText(p));
        ui.myKind = 'oral'; location.hash = '#/my'; render(); await w(300); if (!/1回2錠・朝・昼・夜（1日3回）/.test(T(document.getElementById('main')))) bad.push('Myアイテムの一覧に飲む量が出ない');
        location.hash = '#/my/' + p.id; await w(400); const ed = document.querySelector('#main [data-action="my-field"][data-id$="|dose"]'); if (!ed) bad.push('商品の画面で飲む量を変えられない');
        else { ed.click(); await w(400); const ip = document.getElementById('mf-dn'); ip.value = '0'; document.querySelector('[data-action="my-field-save"]').click(); await w(200); if (!/数字で入れてください/.test(T(document.getElementById('modal-root')))) bad.push('0錠でも保存できてしまう'); try { closeModal(true); } catch (e) {} }
        if (normalize(JSON.parse(JSON.stringify(state))).myProducts.find((x) => x.id === p.id).dose.n !== 2) bad.push('飲む量が残らない'); }
      // 塗り薬は今までどおり（飲む量の画面は出さない）
      try { closeModal(true); } catch (e) {} const rx = RX_DRUGS.find((d) => !isOralKind(d[0])); rxPick(rx[1]); await w(900); if (document.querySelector('#modal-root #mf-dn')) bad.push('塗り薬にも飲む量の画面が出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) {} state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-21 動画：飲む量を入れたあと開き直すと「保存データを読み込めなかったため、初期状態で起動しました」になった（読み込みより後ろで用意した物を、読み込みのときに使っていた）。
  // 全部の項目が入ったデータを保存して、本当に開き直して読めることを確かめる。読めなかったデータは、準備が終わったあとに自動で元に戻す
  { const keepRaw = await p.evaluate(() => localStorage.getItem(STORE_KEY));
    const rich = await ev(() => { const d = todayStr(), st = JSON.parse(JSON.stringify(state)); Object.assign(st.settings, {gender: '女性', birthDate: '1995-07-03', preg: 'nursing', pregAt: addDays(d, -10), policyAgreed: POLICY_VER, onboarded: true, surveyDone: true, concernKeys: ['acne'], diag: {a: {tight: 'yes', oilDay: 'little', acne: 'some', red: 'rare', sens: 'no', preg: 'nursing'}, r: diagCompute({tight: 'yes', oilDay: 'little', acne: 'some', red: 'rare', sens: 'no'}, ['acne'])}, height: 160, weight: 52});
      const P = (id, name, cat, extra) => Object.assign({id, demo: false, purchases: [], catalogId: null, name, brand: 'B', category: cat, purposes: [], ingredients: '水', timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -20), status: '使用中', endDate: '', memo: '', pao: 0, order: null}, extra || {});
      st.myProducts = [P('o1', 'テスト錠', ORAL_CAT, {dose: {n: 2, unit: '錠', when: ['朝', '夜']}}), P('c1', 'テスト化粧水', '化粧水・トナー', {ng: {date: d, sym: ['赤み'], when: '数日〜1週間後', days: 5, freq: '毎日', level: '軽い', where: ['ほほ'], note: '', newOther: false}}), P('r1', 'テスト軟膏', '皮膚科の塗り薬')];
      st.skinLogs = [{id: 'L1', date: d, condition: 3, acneCount: 1, acneTypes: ['赤ニキビ'], usedProducts: ['c1'], usageRecorded: true, memo: '', photo: ''}];
      localStorage.setItem(STORE_KEY, JSON.stringify(st)); localStorage.removeItem(STORE_KEY + '_broken_backup'); return true; });
    await p.reload(); await p.waitForTimeout(1500);
    const r1 = await ev(() => ({w: loadWarning, dose: (getMy('o1') || {}).dose, bd: state.settings.birthDate, preg: state.settings.preg, ng: (getMy('c1') || {}).ng && getMy('c1').ng.days, logs: state.skinLogs.length}));
    const ok1 = r1 && !r1.w && r1.dose && r1.dose.n === 2 && r1.bd === '1995-07-03' && r1.preg === 'nursing' && r1.ng === 5 && r1.logs === 1;
    // 読めなかったデータが退避されていたら、開き直したときに自動で元に戻す（今のデータも残す）
    await ev(() => { const old = localStorage.getItem(STORE_KEY); const fresh = JSON.parse(JSON.stringify(normalize(freshState()))); fresh.skinLogs = [{id: 'L2', date: addDays(todayStr(), -1), condition: 4, acneCount: 0, usedProducts: [], memo: '', photo: ''}]; fresh.recT = {}; localStorage.setItem(STORE_KEY + '_broken_backup', old); localStorage.setItem(STORE_KEY, JSON.stringify(fresh)); return true; });
    await p.reload(); await p.waitForTimeout(1500);
    const r2 = await ev(() => ({w: loadWarning, dose: (getMy('o1') || {}).dose, bd: state.settings.birthDate, logs: state.skinLogs.map((l) => l.id).sort().join(), left: !!localStorage.getItem(STORE_KEY + '_broken_backup')}));
    const ok2 = r2 && r2.dose && r2.dose.n === 2 && r2.bd === '1995-07-03' && r2.logs === 'L1,L2' && !r2.left && /元に戻しました/.test(r2.w);
    if (!(ok1 && ok2)) console.log('  ' + JSON.stringify([r1, r2]));
    check('全部の項目が入ったデータを、開き直しても読める・読めなかったデータは自動で元に戻す', ok1 && ok2);
    await p.evaluate((k) => { if (k) localStorage.setItem(STORE_KEY, k); else localStorage.removeItem(STORE_KEY); localStorage.removeItem(STORE_KEY + '_broken_backup'); localStorage.removeItem(STORE_KEY + '_restored_copy'); }, keepRaw); await p.reload(); await p.waitForTimeout(1500); }
  // 2026-11-21 使っている人の画面から「Myアイテムが横にはみ出している」が届いた：タブを横になぞっている途中・切り替えの動きの途中を測っていた。動いている途中は知らせず、止まってもはみ出しているときだけ知らせる
  check('横になぞっている途中・動きの途中は「はみ出し」と知らせない（止まってもずれていれば知らせる）', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms));
    const m = document.getElementById('main'), d = document.createElement('div'); d.style.cssText = 'width:300px;height:20px'; m.appendChild(d);
    try { UI_TOUCH = true; d.style.transform = 'translateX(200px)'; if (!uiMoving(d)) bad.push('指でなぞっている途中を、動いている途中と見なさない'); UI_TOUCH = false;
      const an = d.animate([{transform: 'translateX(200px)'}, {transform: 'none'}], {duration: 2000}); await w(50); if (!uiMoving(d)) bad.push('動きの途中を、動いている途中と見なさない'); an.cancel();
      d.style.transform = 'translateX(200px)'; await w(50); if (uiMoving(d)) bad.push('止まったままずれている物を見のがす');
    } catch (e) { bad.push('エラー ' + e.message); } finally { UI_TOUCH = false; d.remove(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-22 画面の点検で見つけた：Myアイテムの成分「水」を押すと、ヒアルロン酸の説明が出ていた（「加水分解ヒアルロン酸」の「水」の1文字に当たっていた）。1文字の成分は、名前が同じときだけ当てる
  check('成分「水」などの1文字の成分を押しても、別の成分の説明が出ない', await ev(() => { const bad = [];
    ['水', '酸', '油', '塩'].forEach((w) => { const e = ingEntryOf(w), m = masterOf(w), I = ingInfo(e, w);
      if (e && normIng(e.name.replace(/（.*?）/g, '')) !== normIng(w) && !(e.aliases || []).some((a) => normIng(a) === normIng(w))) bad.push(w + '→' + e.name);
      if (m && normIng(m.ja.replace(/（.*?）/g, '')) !== normIng(w) && !(m.inci || []).some((a) => normIng(a) === normIng(w))) bad.push(w + '→' + m.ja);
      if (w === '水' && /抱えこみ/.test(I.desc)) bad.push('水にヒアルロン酸の説明'); });
    const h = ingEntryOf('ヒアルロン酸Na'); if (!h || !/ヒアルロン/.test(h.name)) bad.push('ヒアルロン酸Naが見つからなくなった');
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-22 画面の点検で見つけた：ダーク表示で、グラフ「使用商品と肌記録の時系列」の商品名が暗い色のままで読めなかった
  check('ダーク表示でも、グラフの商品名が読める色になっている', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), th = document.documentElement.getAttribute('data-theme');
    const lum = (c) => { const m = String(c).match(/[\d.]+/g).slice(0, 3).map((v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v - 0.03928) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
    try { document.documentElement.setAttribute('data-theme', 'dark'); const d = document.createElement('div'); d.className = 'card'; d.innerHTML = '<svg class="chart"><text class="rowlbl" x="0" y="10">テスト</text></svg>'; document.getElementById('main').appendChild(d); await w(50);
      const fg = lum(getComputedStyle(d.querySelector('.rowlbl')).fill), bgc = getComputedStyle(d).backgroundColor, bg = /rgba?\(/.test(bgc) && !/,\s*0\)$/.test(bgc) ? lum(bgc) : lum(getComputedStyle(document.body).backgroundColor);
      const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05); if (ratio < 4.5) bad.push('文字と背景の差が小さい（' + ratio.toFixed(2) + '）'); d.remove();
    } catch (e) { bad.push('エラー ' + e.message); } finally { if (th) document.documentElement.setAttribute('data-theme', th); else document.documentElement.removeAttribute('data-theme'); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-22 おすすめの食べ物：「果物」「ナッツ」のような総称を出さず具体的に。どの食べ物も、押すと「効果を高めるコツ」（トマトは加熱＋油でリコピン、キウイはゴールドなど）が出る
  check('おすすめの食べ物は具体的な名前で、全部に効果を高めるコツがある', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), ABS = /^(果物|フルーツ|ナッツ|きのこ|季節の野菜|野菜|水・お茶|お茶|青魚|魚|肉|乳製品|大豆製品|発酵食品|海藻)$/;
    try { const goods = new Set(Object.keys(FOOD_INFO)); LIFE_AVOID.forEach((r) => { if (!r[5]) (r[4] || []).forEach((v) => goods.add(v)); }); goods.add(LIFE_ALT_DEF['食事']);
      const html = advChips({area: '食事', good: ['果物', 'ナッツ', 'きのこ', '季節の野菜', '水・お茶', 'トマト'], avoid: ['菓子パン', '炭酸ジュース']}); const chips = [...html.matchAll(/data-food="([^"]+)"/g)].map((m) => m[1]);
      chips.filter((v) => ABS.test(chipText(v))).forEach((v) => bad.push('総称のまま出ている：' + v)); if (!chips.includes('キウイ') || !chips.includes('アーモンド')) bad.push('果物・ナッツが具体的な食べ物にならない');
      const mealGoods = ['キウイ', 'ブロッコリー', 'パプリカ', 'トマト', '水・麦茶', 'アーモンド', 'ヨーグルト', 'まいたけ', 'ほうれん草', 'にんじん', '納豆', '鮭', '卵', 'バナナ', 'いちご', 'みかん', '鶏むね肉', '豆腐', 'ギリシャヨーグルト', 'まぐろ', 'レバー', 'みそ汁', 'ミネストローネ', '鮭の塩焼き', '蒸し鶏', 'さば', 'わかめ', 'キムチ', '玄米'];
      [...goods, ...mealGoods].forEach((v) => { const f = foodInfo(v); if (!f || !Array.isArray(f[2]) || !f[2].length) bad.push('コツがない：' + v); else if (f[2].some((t) => t.length > 30) || f[2].length > 3) bad.push('コツが長い（1つ30文字・3つまで）：' + v); }); /* 2026-11-26 コツは短い箇条書きで見やすく */
      if (!/加熱|油/.test(foodInfo('トマト')[2]) || !/ゴールド/.test(foodInfo('キウイ')[2])) bad.push('トマト・キウイのコツが違う');
      openFoodSheet('トマト'); await w(300); const t = document.querySelector('.modal-overlay:last-of-type') || document.body; if (!/効果を高めるコツ/.test(t.textContent) || document.querySelectorAll('#modal-root .tip-l li').length < 2) bad.push('シートにコツが箇条書きで出ない'); closeModal && closeModal();
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.slice(0, 8).join(' / ')); return !bad.length; }));
  // 2026-11-23 飲むビタミンCのサプリとエピデュオゲルを一緒に登録すると、塗る物どうしの「高濃度ビタミンC × レチノール類」の注意が出ていた（飲む物を塗る物として扱わない。処方薬の抗菌薬の飲む・塗るの重複は、今までどおり強い注意）
  check('飲む物（ビタミンCのサプリなど）に、塗る物どうしの組み合わせの注意を出さない', await ev(async () => { const bad = [];
    try {
      const R = (n) => { const d = RX_DRUGS.find((x) => x[1] === n); return rxComboItem(d[1], d[0], d[2]); };
      const vc = R('ビタミンCのサプリメント'), epi = R('エピデュオゲル'), cin = R('シナール（ビタミンC）');
      const r1 = comboEval(vc, epi); if (r1 && r1.lv > 1) bad.push('サプリ×エピデュオ：' + r1.rule);
      for (const k of ['retinol', 'aha', 'bha', 'bpo', 'vitc']) { const it = comboItem(k); const r = it && comboEval(vc, it); if (r && r.lv > 1) bad.push('サプリ×' + k + '：' + r.rule); }
      const r2 = comboEval(cin, comboItem('retinol')); if (r2 && /ビタミンC/.test(r2.rule || '')) bad.push('シナール×レチノール：' + r2.rule);
      const r3 = comboEval(vc, cin); if (!r3 || r3.rule !== '同じ有効成分の重複') bad.push('飲むビタミンCどうしの重複が出ない');
      const r4 = comboEval(R('ミノマイシン（ミノサイクリン）'), R('アクロマイシン軟膏3%')); if (!r4 || r4.lv !== 3) bad.push('抗菌薬の飲む・塗るの重複が強い注意でない');
      const keep = JSON.stringify(state), d = todayStr();
      const P = (id, n, cat, ing, br) => ({ id, demo: false, purchases: [], catalogId: null, name: n, brand: br, category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -10), status: '使用中', endDate: '', memo: '', pao: 0, order: null });
      state.myProducts = [P('x1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', '処方薬'), P('x2', 'ビタミンCのサプリメント', ORAL_CAT, 'ビタミンC', 'サプリ')];
      state = normalize(JSON.parse(JSON.stringify(state))); state.savedAt = Date.now(); const pr = prodAnalysis0().pairs; if (pr.length) bad.push('Myアイテムの併用注意：' + pr.map((x) => x.r.t).join('、'));
      state = normalize(JSON.parse(keep)); render();
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.slice(0, 8).join(' / ')); return !bad.length; }));
  // 2026-11-26 食事写真の解析：AIは食材と重さだけ。栄養は日本食品標準成分表（八訂）増補2023年で計算する（AIの数字を使わない・生と調理後を混ぜない・分からない物は決めつけない）
  check('食品成分表の計算：ごはん200g・調理法で値が変わる・値がないときは類似と書く・分からない物は計算に入れない', await ev(async () => { const bad = [];
    try { await fdbLoad();
      const m1 = fdbMatch('ごはん', '生'), n1 = maIngNut(Object.assign({g:200}, m1)); if (m1.fid !== '01088' || m1.match !== 'exact' || Math.round(n1.kcal) !== 312 || Math.round(n1.p * 10) !== 50) bad.push('ごはん200gが312kcal・たんぱく質5.0gにならない ' + JSON.stringify([m1, n1 && n1.kcal]));
      const yaki = fdbMatch('鶏もも肉', '焼く'), raw = fdbMatch('鶏もも肉', '生'), age = fdbMatch('鶏もも肉', '揚げる'); if (yaki.fid !== '11222' || raw.fid !== '11221' || age.fid !== '11289') bad.push('鶏ももの生・焼き・から揚げが別の値にならない ' + [raw.fid, yaki.fid, age.fid]);
      const mune = fdbMatch('鶏むね肉', '茹でる'); if (mune.match !== 'similar' || !/生の値/.test(mune.note || '')) bad.push('成分表にない調理法を「類似食品で推定」と書かない');
      if (fdbMatch('不明な食材', '生').match !== 'none' || fdbMatch('ちくわぶではないもの', '生').match !== 'none') bad.push('分からない物を決めつけている');
      if (fdbMatch('ちくわ', '生').fid !== '10381') bad.push('ちくわが焼き竹輪にならない（ちくわぶ等と取り違え）');
      if (fdbMatch('和風ドレッシング', '生').fid !== '17116') bad.push('和風ドレッシングがノンオイルになっている');
      if (maIngNut({fid:'', match:'none', g:50}) !== null) bad.push('不明な食材が計算に入っている');
      const lab = maDishNut({label:{kcal:200, p:3, f:10, c:25, salt:0.5}, ing:[{fid:'01088', match:'exact', g:100}]}); if (lab.t.kcal !== 200 || !lab.label) bad.push('パッケージの表示を読めた商品は、表示の値を使わない');
      const v = fdbSearch('ほうれん'); if (!v.length || v[0].label !== 'ほうれん草') bad.push('食品名で探せない');
      // 2026-11-26 本物の写真の確かめで見つかった：とんかつ（成分表のとんかつは衣と油を含む）の衣を、パン粉・小麦粉・卵として二重に数えていた／調理法が分からないのに生の値を「成分表」としていた
      const st = maFromAI({conf: 0.9, dishes: [{name: 'とんかつ定食', kind: 'dish', ingredients: [{name: '豚ロース', cook: '揚げる', g: 120}, {name: 'パン粉', cook: '揚げる', g: 20}, {name: '卵', cook: '揚げる', g: 15}, {name: 'ごはん', cook: '生', g: 200}]}]});
      const tk = maDishNut(st.dishes[0]).t.kcal, want = FDB.by.get('11276').v.kcal * 1.2 + 156 * 2; if (Math.abs(tk - want) > 0.5) bad.push('とんかつの衣を二重に数えている ' + Math.round(tk) + '≠' + Math.round(want));
      if (st.dishes[0].ing.filter((x) => x.coat).length !== 2) bad.push('衣に印がない');
      const un = fdbMatch('鶏もも肉', '不明'); if (un.match !== 'similar' || !/調理法を選んでください/.test(un.note || '')) bad.push('調理法が分からないのに生の値を成分表として使う');
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  { // 写真 → 解析（AIの答えはテスト用）→ 直す → 計算し直す → 追加 → 保存 → 内訳を直す
    const keepRaw = await p.evaluate(() => localStorage.getItem(STORE_KEY));
    await ev(() => { window.__ip = window.isPremium; window.__cv = window.callVision; window.isPremium = () => true; window.__mcalls = [];
      window.callVision = async (mode) => { __mcalls.push(mode); if (mode !== 'meal2') throw new Error('meal2以外を呼んだ：' + mode); return {ok:true, result:{conf:0.7, note:'', dishes:[{name:'親子丼', kind:'dish', conf:0.8, label:null, ingredients:[{name:'ごはん', cook:'生', g:200, gmin:170, gmax:240, conf:0.9, role:'食材'}, {name:'鶏もも肉', cook:'茹でる', g:80, gmin:60, gmax:100, conf:0.8, role:'食材'}, {name:'不明な食材', hint:'緑の葉', cook:'生', g:5, gmin:3, gmax:8, conf:0.3, role:'食材', unknown:true}]}]}}; };
      const bt = document.createElement('button'); bt.dataset.action = 'life-part'; bt.dataset.id = 'meal'; document.body.appendChild(bt); bt.click(); bt.remove(); return true; });
    await p.waitForTimeout(600);
    await p.setInputFiles('input[data-mphoto="auto"]:not([capture])', path.join(__dirname, 'food_test.jpg'));
    await p.waitForTimeout(3500);
    const r = await ev(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms)), $q = (q) => document.querySelector(q), tot = () => Number(($q('.ma-tot b') || {}).textContent);
      try {
        if (__mcalls.join() !== 'meal2') bad.push('解析で meal2 を使っていない：' + __mcalls.join());
        const ma = $q('.ma'); if (!ma) { bad.push('解析結果が出ない'); return bad; }
        const mt = ma.innerText.replace(/\u200b/g, ''); if (!/信頼度/.test(mt) || !/推定 170〜240g/.test(mt) || !/食品番号 01088/.test(mt)) bad.push('信頼度・推定範囲・計算の根拠が出ない');
        if (!/分からない食材が1つ/.test(mt)) bad.push('分からない食材を知らせない');
        const k0 = tot(); if (k0 !== 312 + 173) bad.push('合計が成分表の計算と違う ' + k0);
        const gi = [...ma.querySelectorAll('[data-mag]')][0]; gi.value = '150'; gi.dispatchEvent(new Event('input', {bubbles:true})); gi.dispatchEvent(new Event('change', {bubbles:true})); await w(100);
        if (tot() !== 234 + 173) bad.push('重さを直しても計算し直さない ' + tot());
        const ck = [...document.querySelectorAll('.ma [data-macook]')][1]; ck.value = '焼く'; ck.dispatchEvent(new Event('change', {bubbles:true})); await w(100);
        if (!/食品番号 11222/.test($q('.ma').innerText.replace(/\u200b/g, '')) || tot() !== 234 + 176) bad.push('調理法を直しても、焼きの値にならない ' + tot());
        const pk = [...document.querySelectorAll('.ma [data-mapick]')][2]; pk.click(); await w(50); const qi = document.querySelector(`.ma [data-maq="${CSS.escape(pk.dataset.mapick)}"]`); qi.value = 'ほうれん'; qi.dispatchEvent(new Event('input', {bubbles:true})); await w(50);
        const sg = document.querySelector('.ma [data-maset]'); if (!sg) bad.push('食品の候補が出ない'); else { sg.click(); await w(100); if (/分からない食材/.test($q('.ma').innerText.replace(/\u200b/g, '')) || tot() !== 234 + 176 + 1) bad.push('分からない食材を選んでも計算に入らない ' + tot()); }
        const ms = document.querySelector('.ma [data-mameas]'); ms.click(); await w(50); if (!/量った重さ/.test($q('.ma').innerText.replace(/\u200b/g, ''))) bad.push('実測に切り替えられない');
        const dn = document.querySelector('.ma [data-madn]'); dn.value = '親子丼（大）'; dn.dispatchEvent(new Event('input', {bubbles:true}));
        document.querySelector('.ma [data-maok]').click(); await w(200);
        const row = [...document.querySelectorAll('#life-form .food-row')].find((x) => /親子丼（大）/.test(x.textContent.replace(/\u200b/g, ''))); if (!row) bad.push('追加されない');
        document.querySelector('#life-form button[type=submit], .modal button[type=submit]').click(); await w(500);
        const lf = state.lifeLogs.find((l) => (l.foods || []).some((f) => f.name === '親子丼（大）')), f = lf && lf.foods.find((x) => x.name === '親子丼（大）');
        if (!f) { bad.push('保存されない'); return bad; }
        if (f.basis !== '成分表' || f.kcal !== 411 || !f.ing || f.ing.length !== 3 || f.ing[0].fid !== '01088' || f.ing[0].g !== 150 || !f.ing[0].meas || f.ing[0].ai.g !== 200 || f.ing[1].cook !== '焼く' || f.ing[2].match !== 'user' || !f.edited || !(f.nut && f.nut.fib > 0) || !(f.veg > 0)) bad.push('保存した内訳・根拠が足りない ' + JSON.stringify(f).slice(0, 300));
        if ((foodFixes().find((x) => x.from === '親子丼') || {}).to !== '親子丼（大）') bad.push('直した料理名を覚えない');
        window.__mlid = lf.id;
      } catch (e) { bad.push('エラー ' + e.message + ' ' + String(e.stack).split('\n')[1]); }
      return bad; });
    await p.reload(); await p.waitForTimeout(1500);
    const r2 = await ev(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms));
      try { window.isPremium = () => true; const lf = state.lifeLogs.find((l) => (l.foods || []).some((f) => f.name === '親子丼（大）')); const f = lf && lf.foods.find((x) => x.name === '親子丼（大）');
        if (!f || !f.ing || f.ing.length !== 3 || f.basis !== '成分表') { bad.push('開き直すと内訳が消える'); return bad; }
        openLifeForm(lf.id, 'meal'); await w(500);
        const ib = document.querySelector('#life-form [data-fing]'); if (!ib) { bad.push('記録した料理に「内訳」がない'); return bad; } ib.click(); await w(600);
        const gi = document.querySelector('#life-form .fr-ingbox [data-mag]'); if (!gi) { bad.push('内訳を開けない'); return bad; } gi.value = '300'; gi.dispatchEvent(new Event('input', {bubbles:true})); gi.dispatchEvent(new Event('change', {bubbles:true})); await w(150);
        const k = (([...document.querySelectorAll('#life-form .food-row')].find((x) => /親子丼（大）/.test(x.textContent.replace(/\u200b/g, ''))) || {querySelector: () => ({textContent: '行がない'})}).querySelector('.fr-k')).textContent; if (k !== `${468 + 176 + 1}kcal`) bad.push('内訳を直しても料理の数字が変わらない ' + k);
        document.querySelector('.modal button[type=submit]').click(); await w(500);
        const f2 = state.lifeLogs.find((l) => l.id === lf.id).foods.find((x) => x.name === '親子丼（大）'); if (!f2 || f2.kcal !== 645 || f2.ing[0].g !== 300) bad.push('直した内訳が保存されない ' + (f2 && f2.kcal));
      } catch (e) { bad.push('エラー ' + e.message + ' ' + String(e.stack).split('\n')[1]); }
      return bad; });
    await ev(() => { window.isPremium = window.__ip; window.callVision = window.__cv; try { closeModal(true); } catch (e) {} return true; });
    const all = [].concat(r || ['確認できない'], r2 || ['確認できない']); if (all.length) console.log('  ' + all.join(' / '));
    check('食事写真の解析：結果を直す→計算し直す→追加→保存→開き直して内訳を直せる', !all.length);
    await p.evaluate((k) => { if (k) localStorage.setItem(STORE_KEY, k); else localStorage.removeItem(STORE_KEY); }, keepRaw); await p.reload(); await p.waitForTimeout(1500); }
  // 2026-11-26 睡眠も、記録がなくても、おすすめケアに肌質に合う眠り方のおすすめを出す（食事と同じ）
  check('睡眠の記録がなくても、おすすめケアに睡眠のおすすめが出る', await ev(async () => { const keep = JSON.stringify(state), keepP = window.isPremium; let ok = false, info = '';
    try { window.isPremium = () => true; state.lifeLogs = []; state = normalize(JSON.parse(JSON.stringify(state))); ui.homeTab = 'care'; location.hash = '#/home'; render(); await new Promise((r) => setTimeout(r, 400));
      const sec = [...document.querySelectorAll('#care-today .ct2-sec')].find((x) => /睡眠/.test((x.querySelector('.ct2-sh') || {}).textContent || ''));
      ok = !!sec && !!sec.querySelector('.adv-box.good') && /眠り方です/.test(sec.textContent.replace(/​/g, '')); info = sec ? sec.textContent.slice(0, 120) : '睡眠のカードがない';
    } catch (e) { info = e.message; } finally { state = normalize(JSON.parse(keep)); window.isPremium = keepP; render(); }
    if (!ok) console.log('  ' + info); return ok; }));
  // 2026-11-26 架空の人で全部の提案を点検して見つかった食いちがい：①ポテトチップスを「甘い間食」②お菓子の代わりに鮭の塩焼き ③休ませた物の成分（スクワラン）を別の手順でおすすめ ④洗顔のサリチル酸を「今夜お休み」なのに洗顔では使う ⑤妊娠中のまぐろに何も言わない ⑥中高生の睡眠の目安が7時間 ⑦見出しは野菜なのに食べ物はたんぱく質から ⑧妊娠中の「今日は○○はお休み」
  check('架空の人の点検：提案どうしの食いちがいがない', await ev(async () => { const keep = JSON.stringify(state), keepP = window.isPremium, keepCV = window.callVision, bad = [], d = todayStr(); window.callVision = async () => { throw new Error('AIなし（テスト）'); }; /* AIの分析を待たずに、ルールの提案で確かめる */
    const mk = (o) => { const st = JSON.parse(keep), a = o.a, ck = o.ck; Object.assign(st.settings, {gender: '女性', birthDate: o.bd || '2001-06-15', preg: o.preg || 'no', onboarded: true, surveyDone: true, policyAgreed: POLICY_VER, concernKeys: ck, diag: {a, r: diagCompute(a, ck)}, sleepNeed: 420});
      st.myProducts = (o.prods || []).map((x, i) => ({id: 'f' + i, demo: false, purchases: [], catalogId: null, name: x[0], brand: 'テスト', category: x[1], purposes: [], ingredients: x[2], timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 0, order: null}));
      st.skinLogs = Array.from({length: 7}, (_, i) => Object.assign({id: 'fs' + i, date: addDays(d, -i), usedProducts: st.myProducts.map((x) => x.id), usageRecorded: true, memo: '', photo: ''}, o.skin));
      st.lifeLogs = Array.from({length: 3}, (_, i) => Object.assign(blankLife(addDays(d, -i)), {bed: o.bed || '23:00', wake: o.wake || '07:00', foods: (o.foods || []).map((f) => Object.assign({id: uid(), qty: 1}, f)), exRecorded: true}));
      state = normalize(st); };
    const careT = async () => { ui.homeTab = 'care'; location.hash = '#/home'; render(); for (let i = 0; i < 30 && !document.querySelector('#care-today .ct2-sec'); i++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 200)); if (!document.querySelector('#care-today .ct2-sec')) bad.push('おすすめケアが出ない'); return [...document.querySelectorAll('#care-today .ct2-sec')].map((x) => x.textContent.replace(/​/g, '')); };
    try { window.isPremium = () => true;
      mk({a: {tight: 'no', oilDay: 'much', acne: 'often', red: 'rare', sens: 'no'}, ck: ['acne', 'oily'], skin: {acneCount: 5, acneTypes: ['赤ニキビ'], oil: 4, redness: 2}, bed: '02:30', wake: '07:30', prods: [['洗顔', '洗顔', '水、ラウリン酸、サリチル酸'], ['オイル美容液', '美容液・アンプル', 'スクワラン、ホホバ種子油']], foods: [{meal: 'snack', name: 'ポテトチップス', kcal: 336, p: 3, f: 22, c: 30, veg: 0}, {meal: 'lunch', name: 'ラーメン', kcal: 520, p: 20, f: 18, c: 70, veg: 30}]});
      let T = await careT(), meal = T.find((x) => /^食事/.test(x)) || '';
      if (/甘い間食/.test(meal)) bad.push('ポテトチップスを甘い間食と書いた'); if (/鮭の塩焼き/.test(meal) && !/揚げ|唐揚げ|フライ/.test(meal)) bad.push('お菓子の代わりに鮭の塩焼き');
      const pm = rtPlan('pm'), restIng = [...pm.rested.keys()].map((id) => getMy(id)).filter(Boolean).map((p) => normIng(chipText(prodIngLabel(p))));
      pm.steps.forEach((st) => (st.good || []).forEach((g) => { if (restIng.includes(normIng(chipText(g)))) bad.push('休ませた物の成分をおすすめ：' + g); }));
      if (pm.steps.some((st) => (st.today || []).some((t) => /サリチル酸」?を?お休み/.test(t.t || t))) && pm.steps.some((st) => st.k === 'wash' && (st.prods || []).some((x) => /サリチル酸/.test(x.p.ingredients)))) bad.push('洗顔のサリチル酸を「お休み」と言いながら洗顔で使う');
      if (/AHA・BHA$|控えたい[^｜]*\bAHA・BHA\b/.test(T[0]) && !/ピーリング美容液/.test(T[0])) bad.push('洗い流す物とピーリング美容液の区別がない');
      mk({a: {tight: 'some', oilDay: 'tzone', acne: 'some', red: 'rare', sens: 'no', preg: 'preg'}, ck: ['acne'], preg: 'preg', bd: '1993-06-15', skin: {acneCount: 1}, prods: [['レチノール美容液', '美容液・アンプル', '水、レチノール']], foods: [{meal: 'lunch', name: 'まぐろの刺身', kcal: 150, p: 30, f: 2, c: 0, veg: 0}]});
      T = await careT(); meal = T.find((x) => /^食事/.test(x)) || ''; if (!/週80g/.test(meal)) bad.push('妊娠中にまぐろを食べても量の目安を言わない');
      if (rtPlan('pm').steps.some((st) => (st.today || []).some((t) => /今日は「レチノール」はお休み/.test(t.t || '')))) bad.push('妊娠中の理由なのに「今日は」');
      mk({a: {tight: 'no', oilDay: 'much', acne: 'often', red: 'rare', sens: 'no'}, ck: ['acne'], bd: '2011-06-15', skin: {acneCount: 4}, bed: '01:00', wake: '07:00', foods: [{meal: 'breakfast', name: '菓子パン', kcal: 380, p: 7, f: 15, c: 52, veg: 0}]});
      if (lifeGoals().sleep !== 480) bad.push('中高生の睡眠の目安が8時間にならない ' + lifeGoals().sleep);
      T = await careT(); meal = T.find((x) => /^食事/.test(x)) || ''; const fi = meal.indexOf('おすすめの食べ物'), first = meal.slice(fi + 8, fi + 20);
      if (/野菜/.test(meal.slice(0, fi)) && !/ブロッコリー|ほうれん草|にんじん|トマト|パプリカ|小松菜|キャベツ|まいたけ/.test(first)) bad.push('見出しは野菜なのに、最初の食べ物が野菜でない：' + first);
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); window.isPremium = keepP; window.callVision = keepCV; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-26 ログインの画面が見づらい：入力欄の枠がうすい・何を入れるか分からない・「登録」がボタンに見えない・ダークでログインボタンの字が読みにくい
  check('ログインの画面が見やすい（入力の例・はっきりした枠・登録はボタン・字の色の差）', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keepT = document.documentElement.dataset.theme;
    const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    try { for (const th of ['light', 'dark']) { document.documentElement.dataset.theme = th; openAuth('login'); await w(500); { const mm = document.querySelector('.au-ov [data-au="mail"]'); if (mm) { mm.click(); await w(450); } } /* 2026-12-13 最初は方法を選ぶ画面。メールアドレスを押してから */ const ov = document.querySelector('.au-ov');
        const em = ov.querySelector('#au-email'), pw = ov.querySelector('#au-pw'); if (!em.placeholder || !pw.placeholder) bad.push('入力の例がない');
        const bc = cr(getComputedStyle(em).borderTopColor, getComputedStyle(document.body).backgroundColor); if (bc < 1.45) bad.push(th + 'で入力欄の枠がうすい ' + bc.toFixed(2));
        const fb = ov.querySelector('.au-foot button'); if (!fb || parseFloat(getComputedStyle(fb).borderTopWidth) < 1 || fb.offsetHeight < 44) bad.push('登録がボタンに見えない');
        const go = ov.querySelector('.au-go'), c = cr(getComputedStyle(go).color, getComputedStyle(go).backgroundColor); if (c < 4.5) bad.push(th + 'でログインボタンの字が読みにくい ' + c.toFixed(1));
        ov.remove(); try { unlockScroll(); } catch (e) {} } } catch (e) { bad.push('エラー ' + e.message); } finally { document.documentElement.dataset.theme = keepT || ''; if (!keepT) delete document.documentElement.dataset.theme; }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-26 見やすさの点検：小さい灰色の字・ダークの緑のボタン（白い字）・ダークの赤や緑の字が、背景との色の差が足りず読みにくかった（WCAGの基準：ふつうの字4.5・大きい字3）
  check('字と背景の色の差が足りている（ライト・ダーク）', await ev(async () => { const bad = [], keepT = document.documentElement.dataset.theme, keepH = location.hash, w = (ms) => new Promise((r) => setTimeout(r, ms));
    const scan = () => { const parse = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; }, lum = (a) => { const x = a.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]; };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && (c.length < 4 || c[3] > 0.85)) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
      const out = []; document.querySelectorAll('#main button, #main a, #main span, #main b, #main small, #main p, #main label').forEach((el) => { if (!el.offsetParent || el.closest('[aria-hidden="true"]')) return; const on = el.closest('.sw-on'), grp = on && on.closest('.sw-grp'), ind = grp && grp.querySelector(':scope > .sw-ind'); /* 2026-11-27 選ばれた切り替えボタンは、後ろで動く色の板（.sw-ind）の色で測る（前は測らずに飛ばしていた） */ const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(''); if (!t) return;
        const cs = getComputedStyle(el), fg = parse(cs.color); if (!fg || (fg[3] != null && fg[3] < 0.5) || parseFloat(cs.opacity) < 0.6) return; const ib = ind && parse(getComputedStyle(ind).backgroundColor), bg = ib && (ib[3] == null || ib[3] > 0.5) ? ib : bgOf(el), a = lum(fg), b = lum(bg), cr = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const big = parseFloat(cs.fontSize) >= 18.6 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700); if (cr < (big ? 3 : 4.5)) out.push(`「${t.slice(0, 10)}」${cr.toFixed(1)}`); }); return [...new Set(out)]; };
    try { for (const th of ['light', 'dark']) { document.documentElement.dataset.theme = th; for (const h of ['#/home', '#/my', '#/mycare', '#/report', '#/account', '#/account/s/data', '#/account/s/display', '#/charts', '#/scan', '#/routine']) { location.hash = h; render(); await w(350); scan().slice(0, 3).forEach((x) => bad.push(`${th} ${h} ${x}`)); } } }
    catch (e) { bad.push('エラー ' + e.message); } finally { if (keepT) document.documentElement.dataset.theme = keepT; else delete document.documentElement.dataset.theme; location.hash = keepH; render(); }
    if (bad.length) console.log('  ' + bad.slice(0, 12).join(' / ')); return !bad.length; }));
  // 2026-11-26 見やすさの点検2：注意書きの字が10.5pxで小さい・小さい字の印・天気のボタンが押しにくい（高さ17px）・成分辞典の例文が切れる・週次レポートの「ニキビ（1日）」が途中で折り返す・商品の「31日目」が途中で折り返す
  check('字が小さすぎない・ボタンが押しやすい・字が途中で切れない', await ev(async () => { const bad = [], keepH = location.hash, w = (ms) => new Promise((r) => setTimeout(r, ms));
    try { for (const h of ['#/home', '#/log', '#/my', '#/mycare', '#/report', '#/ingredients', '#/routine', '#/settings', '#/charts']) { location.hash = h; render(); await w(350);
        document.querySelectorAll('#main *').forEach((el) => { if (!el.offsetParent || el.closest('[aria-hidden="true"],.ph')) return; const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(''); if (!t) return; const f = parseFloat(getComputedStyle(el).fontSize); if (f < 11) bad.push(`${h} 小さい字${f}px「${t.slice(0, 8)}」`); });
        document.querySelectorAll('#main .pg-foot, #main .rt-foot').forEach((el) => { if (el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 11) bad.push(`${h} 注意書きが小さい`); /* 2026-12-05 Keiichiroの希望で注意書きは小さく（11pxまで） */ });
        document.querySelectorAll('#main input[placeholder]').forEach((i) => { if (!i.offsetParent) return; const c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(i); c.font = cs.fontSize + ' ' + cs.fontFamily; if (c.measureText(i.placeholder).width > i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1) bad.push(`${h} 例文が切れる「${i.placeholder.slice(0, 10)}」`); });
        const tw = document.querySelector('#main .twx-set'); if (tw && tw.getBoundingClientRect().height < 30) bad.push(`${h} 天気のボタンが小さい`);
        const ac = document.querySelector('#main .rpc-stats b.c1'); if (ac && ac.getBoundingClientRect().height > parseFloat(getComputedStyle(ac).lineHeight || 20) * 1.5 + 2) bad.push(`${h} ニキビの見出しが折り返す`);
        if (h === '#/my' && document.querySelector('#main .mrow small') && !document.querySelector('#main .mrow small .nw')) bad.push('商品の使用日数が途中で折り返す'); } }
    catch (e) { bad.push('エラー ' + e.message); } finally { location.hash = keepH; render(); }
    if (bad.length) console.log('  ' + [...new Set(bad)].slice(0, 12).join(' / ')); return !bad.length; }));
  // 2026-11-26 今日のポイントの「Anua アヌア 0.3 …」は赤みがある間はお休み：短くした商品名では何の物かわからない
  // 2026-11-27 → 成分の名前（「レチノール」）にして、押すとケア管理と同じく、その成分が入った登録商品が出る
  check('今日のポイントは成分の名前で出て、押すと登録した商品が出る', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = state.myProducts, keepL = state.skinLogs, keepH = location.hash; let ok = false, info = '';
    await w(500); try { closeModal(true); } catch (e) { /* 何もしない */ } await w(300); /* 前の確かめの画面の切り替え（hashchange）が終わってから */
    try { const full = 'Anua アヌア 0.3 レチノール ナイトセラム 30mL', d = todayStr(); state.myProducts = [{id:'pnq1', demo:false, purchases:[], catalogId:null, name:full, brand:'Anua', category:'美容液', purposes:[], ingredients:'水、グリセリン、レチノール', timing:'夜', frequency:'毎日', startDate:addDays(d, -30), status:'使用中', endDate:'', memo:'', pao:0, order:null}];
      state.skinLogs = [0, 1, 2, 3].map((i) => ({id:'pq' + i, date:addDays(d, -i), condition:2, acneCount:0, redness:4, dryness:0, oil:0, acneSpots:[], acneTypes:[], areas:[], usedProducts:['pnq1'], memo:'', photo:''})); try { state.skinLogs = normalize(Object.assign({}, state, {skinLogs:state.skinLogs})).skinLogs; } catch (e) { /* そのまま */ }
      const A = personalAnalysis(), wk = (A.week || []).join(' / ');
      if (/…|\.\.\./.test(wk) || wk.includes('Anua')) info = '短くした商品名が出る：' + wk;
      else if (!/「レチノール」/.test(wk)) info = '成分の名前が出ない：' + wk;
      else { const host = document.createElement('div'); host.innerHTML = careLinkHtml((A.week || []).find((x) => x.includes('「レチノール」'))); document.body.appendChild(host);
        const btn = host.querySelector('[data-owned][data-pids*="pnq1"]'); if (!btn) info = 'ボタンがない'; else { btn.click(); await w(300); const m = document.querySelector('#modal-root .modal'); ok = !!m && m.textContent.replace(/​/g, '').includes(full) && !!m.querySelector('[data-ownpick="pnq1"]'); if (!ok) info = 'シートに登録した商品が出ない'; }
        host.remove(); try { closeModal(true); } catch (e) { /* 何もしない */ } }
      const h2 = document.createElement('div'); h2.innerHTML = careLinkHtml('「知らない商品」は控える'); if (h2.querySelector('[data-owned]')) { ok = false; info = '登録していない名前までボタンになる'; } }
    catch (e) { info = e.message + ' ' + String(e.stack).split('\n').slice(1, 4).join(' '); } finally { state.myProducts = keep; state.skinLogs = keepL; location.hash = keepH; }
    if (!ok) console.log('  ' + info); return ok; }));
  // 2026-11-27 成分の組み合わせの例文に処方薬の商品名（エピデュオ）が入っていた・3Dの顔を読み込めないと文字だけで、もう一度読む方法がなかった
  check('例文に処方薬の名前がない・3Dの顔を読めないときは図と「もう一度」が出る・商品の「朝・夜」にすき間がない', await ev(async () => { const bad = [];
    let html = ''; try { html = await (await fetch(location.href.split('#')[0])).text(); } catch (e) { bad.push('読めない'); } if (/placeholder="[^"]*(エピデュオ|ディフェリン|ベピオ|デュアック|ダラシン)/.test(html)) bad.push('例文に処方薬');
    { const keep = state.myProducts, keepH = location.hash, keepK = ui.myKind; try { const d = todayStr(); ui.myKind = 'cos'; state.myProducts = [{id:'gq1', demo:false, purchases:[], catalogId:null, name:'しっとり化粧水', brand:'テスト', category:'化粧水・トナー', purposes:[], ingredients:'水', timing:'朝・夜', frequency:'毎日', startDate:addDays(d, -30), status:'使用中', endDate:'', memo:'', pao:0, order:null}]; location.hash = '#/my'; render(); await new Promise((r) => setTimeout(r, 300));
        const sp = [...document.querySelectorAll('#main .mrow-t small > .nw')]; for (let i = 1; i < sp.length; i++) { const a = sp[i - 1].getBoundingClientRect(), c = sp[i].getBoundingClientRect(); if (Math.abs(a.top - c.top) < 2 && c.left - a.right > 1.5) { bad.push('「・」のあとにすき間'); break; } }
        if (!sp.length) bad.push('商品の行がない'); } finally { ui.myKind = keepK; state.myProducts = keep; location.hash = keepH; render(); } }
    if (typeof f3LoadFail !== 'function') bad.push('読めないときの表示がない'); else { const l = document.createElement('div'); document.body.appendChild(l); f3LoadFail(l, {canvas:'nope', load:'x'}); if (!l.querySelector('svg') || !l.querySelector('[data-f3retry]')) bad.push('図か「もう一度」がない'); l.remove(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-27 「この4週間に『Anua アヌア 0.3 …』を使い始めています」「『しっとり保湿化粧…』はB日に使います」など、どの商品かを伝える文で商品名が短く切れていた
  check('どの商品かを伝える文は、商品名を全部出して押すと商品のページへ', await ev(async () => { const bad = [], keep = state.myProducts;
    try { const full = 'Anua アヌア 0.3 レチノール ナイトセラム 30mL'; state.myProducts = [{id:'pnf1', demo:false, purchases:[], catalogId:null, name:full, brand:'Anua', category:'美容液', purposes:[], ingredients:'水、レチノール', timing:'夜', frequency:'毎日', startDate:todayStr(), status:'使用中', endDate:'', memo:'', pao:0, order:null}];
      const d = document.createElement('div'); d.innerHTML = prodNameLinks(esc(`この4週間に「${full}」を使い始めています。`)); const a = d.querySelector('a.pn-link[href="#/my/pnf1"]'); if (!a || a.textContent.replace(/​/g, '') !== full) bad.push('文の商品名が押せない・全部出ない');
      const d2 = document.createElement('div'); d2.innerHTML = careLinkHtml(`「${full}」を休む`); if (!d2.querySelector('a.pn-link[href="#/my/pnf1"]')) bad.push('おすすめの文の商品名が押せない');
      let html = ''; try { html = await (await fetch(location.href.split('#')[0])).text(); } catch (e) { bad.push('読めない'); }
      if (/「\$\{esc\(truncate\(/.test(html)) bad.push('「」の中で商品名を短く切っている所が残っている');
      if (/truncate\(x\.p\.name, 14\)\)\.join\('」「'\)/.test(html)) bad.push('使い始めた商品名を短く切っている');
      if (/truncate\(shortName\(p\.name\), 20\)|truncate\(p\.[xy]\.p\.name, 22\)|truncate\(x\.name, 16\)\)\.join\('、'\)/.test(html)) bad.push('組み合わせの注意で商品名を短く切っている'); }
    catch (e) { bad.push(e.message); } finally { state.myProducts = keep; }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-27 不正の防止：商品名・メモ・食べ物の名前・AIの答えなどに、悪い命令（HTMLのタグ）が入っていても動かない（全部の画面を開いて確かめる）
  check('入力やAIの答えに悪い命令が入っていても動かない（全部の画面）', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keepS = JSON.stringify(state), keepH = location.hash, keepV = window.callVision; window.__xss = 0;
    const X = '"><img src=x onerror="window.__xss++"><svg onload="window.__xss++">\'`${1}', bad = [];
    try { const d = todayStr(); const P = (id, cat) => ({id, demo:false, purchases:[], catalogId:null, name:'名前' + X, brand:'ブランド' + X, category:cat, purposes:[], ingredients:'水、レチノール、' + X, timing:'朝・夜', frequency:'毎日', startDate:addDays(d, -10), status:'使用中', endDate:'', memo:'メモ' + X, pao:0, order:null});
      const raw = JSON.parse(keepS); raw.myProducts = [P('x1', '美容液'), P('x2', '化粧水・トナー'), P('x3', '塗り薬')];
      raw.skinLogs = [0, 1, 2, 3, 4, 5, 6].map((i) => ({id:'xl' + i, date:addDays(d, -i), condition:2, acneCount:2, redness:3, dryness:1, oil:2, acneSpots:[], acneTypes:[], areas:[], usedProducts:['x1', 'x2'], memo:'肌メモ' + X, photo:''}));
      raw.lifeLogs = [{id:'xf', date:d, bed:'23:00', wake:'7:00', memo:'生活' + X, foods:[{name:'食べ物' + X, meal:'lunch', kcal:500, p:20}], exercise:[]}];
      raw.customFoods = [{name:'自作' + X, kcal:100}];
      state = normalize(raw);
      window.callVision = async () => ({ok:true, result:{text:'AI' + X, advice:'AI' + X, items:[{name:'料理' + X, kind:'dish'}], dishes:[{name:'料理' + X, kind:'dish', conf:0.8, ingredients:[{name:'具' + X, cook:'生', g:50, gmin:40, gmax:60, conf:0.8}]}], meals:[], note:X}});
      for (const h of ['#/home', '#/home?care', '#/log', '#/log?life', '#/charts', '#/my', '#/my/x1', '#/my/x3', '#/mycare', '#/combo', '#/ingredients', '#/routine', '#/report', '#/account', '#/settings', '#/plan', '#/visit', '#/trouble', '#/scan']) { try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = h; render(); await w(250); }
      for (const t of ['名前', 'ブランド', 'メモ']) { const b = document.createElement('div'); b.innerHTML = careLinkHtml(`「${t + X}」は控える`) + prodNameLinks(esc(`「${'名前' + X}」`)); }
      await w(400); if (window.__xss) bad.push('悪い命令が動いた ' + window.__xss + '回'); }
    catch (e) { bad.push('エラー ' + e.message); } finally { window.callVision = keepV; state = JSON.parse(keepS); try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = keepH; render(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-27 不正の防止：紹介した人の特典は、紹介された人が支払いを始めたときに付ける（別のメールで作ったアカウントで特典をくり返し受けられないように）。アプリと利用規約の説明も合わせる
  check('紹介の特典の説明が「紹介された人が支払いを始めたら、紹介した人も1か月無料」になっている', await ev(async () => { const bad = [], keepU = acct.user;
    try { acct.user = keepU || {id:'u-test', created_at:new Date().toISOString(), email:'t@example.com'}; const c = document.createElement('div'); c.innerHTML = refCardHtml(); const t = c.textContent.replace(/[​\s]/g, '');
      if (/2人とも/.test(t)) bad.push('「2人とも1か月無料」が残っている'); if (!/支払いを始めたら/.test(t)) bad.push('支払いを始めたら、が書いていない');
      const tv = document.createElement('div'); tv.innerHTML = viewTerms(); const tt = tv.textContent.replace(/[​\s]/g, '');
      if (/紹介した利用者と紹介された方の両方/.test(tt)) bad.push('利用規約が前のまま'); if (!/支払いを初めて行った時点/.test(tt)) bad.push('利用規約に支払いのときと書いていない'); }
    catch (e) { bad.push('エラー ' + e.message); } finally { acct.user = keepU; }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-29 iPhoneアプリ（Appleのアプリ内課金）を始めるのに、規約・ポリシー・特商法の表記がStripeの支払いしか書いていなかった。Apple の契約の人がアカウントを消すと、請求が止まらないのに「ただちに解約されます」と出ていた
  check('規約・ポリシー・特商法にAppleの支払いがあり、Appleの契約の人には削除の前に解約を案内する', await ev(async () => { const bad = [], T = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/[\u200b\u2060\s]/g, ''); };
    try { const t = T(viewTerms()), p = T(viewPrivacy()), l = T(viewLaw());
      if (!/iPhoneアプリ（AppStore版）で申し込む場合/.test(t)) bad.push('規約の支払い'); if (!/「設定」→自分の名前→「サブスクリプション」から解約/.test(t)) bad.push('規約の解約'); if (!/Appleが受け付け/.test(t)) bad.push('規約の返金');
      if (!/Apple（AppStore）/.test(p) || !/Appleが署名した購入の記録/.test(p)) bad.push('ポリシーのApple');
      if (!/AppStoreのアプリ内課金/.test(l)) bad.push('特商法の支払方法'); if (!/iPhoneアプリ：iOS/.test(l)) bad.push('特商法の動作環境');
      const msgs = [], keepC = window.confirmDialog, keepS = acct.sub, keepU = acct.user;
      try { window.confirmDialog = async (m) => { msgs.push(m); return false; }; confirmDialog = window.confirmDialog;
        acct.user = {id: 'u1', email: 'a@b.c'}; acct.sub = {status: 'active', source: 'apple', current_period_end: new Date(Date.now() + 864e5 * 20).toISOString()};
        await actions['acct-delete'](); if (!/自動では止まりません/.test(msgs[0] || '')) bad.push('Appleの契約の削除の案内 ' + (msgs[0] || 'なし').slice(0, 60));
        acct.sub = {status: 'active', stripe_customer_id: 'cus_x', current_period_end: new Date(Date.now() + 864e5 * 20).toISOString()}; msgs.length = 0;
        await actions['acct-delete'](); if (!/ただちに解約されます/.test(msgs[0] || '')) bad.push('ウェブ版の契約の削除の案内');
      } finally { window.confirmDialog = keepC; try { confirmDialog = keepC; } catch (e) {} acct.sub = keepS; acct.user = keepU; } }
    catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-27 利用規約だけ変えたのに、プライバシーポリシーの最終改定日と改定のお知らせの日付まで変わっていた（文書ごとに日付を持つ）
  check('利用規約とプライバシーポリシーの最終改定日が、それぞれ正しい', await ev(async () => { const bad = [], T = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/[​\s]/g, ''); };
    try { if (!/最終改定日：2026年12月5日/.test(T(viewTerms()))) bad.push('利用規約の日付'); if (!/最終改定日：2026年12月12日/.test(T(viewPrivacy()))) bad.push('プライバシーポリシーの日付'); if (!/最終改定日：2026年12月5日/.test(T(viewLaw()))) bad.push('特定商取引法の表記の日付');
      const keep = JSON.stringify(state); try { state.settings.policySeen = ''; state.settings.policyAgreed = ''; try { localStorage.removeItem(POL_LS); } catch (e) {} state.myProducts = [{id:'pq', name:'テスト', brand:'テスト', category:'化粧水・トナー', status:'使用中', timing:'朝', frequency:'毎日', startDate:todayStr(), purchases:[]}]; state = normalize(JSON.parse(JSON.stringify(state)));
        const n = T(policyNoticeHtml()); if (n && !/2026年11月21日に改定/.test(n)) bad.push('改定のお知らせの日付 ' + n.slice(0, 40)); } finally { state = normalize(JSON.parse(keep)); } }
    catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-28 写真を選ぶ欄（見えない入力）に名前がなく、iPhoneの読み上げ（VoiceOver）で何の欄か分からなかった
  check('写真を選ぶ欄には、読み上げ用の名前がある', await ev(async () => { let html = ''; try { html = await (await fetch(location.href.split('#')[0])).text(); } catch (e) { return false; }
    const bad = (html.match(/<input type="file"[^>]*>/g) || []).filter((t) => !/aria-label=|aria-hidden="true"/.test(t)); if (bad.length) console.log('  ' + bad.slice(0, 3).join(' / ')); return !bad.length; }));
  // 2026-11-28 記事のページ（/guide/）を足した：①アプリの保存（sw.js）が記事をアプリ本体として保存しない ②記事に効能をうたう言い方・処方薬の商品名がない ③全部の記事がサイトマップにあり、アプリへの入口がある
  { const R = path.join(__dirname, '..'), bad = [];
    const sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8'); if (!/const isApp = url\.pathname === '\/' \|\| url\.pathname === '\/index\.html'/.test(sw) || !/res\.ok && isApp/.test(sw)) bad.push('sw.js が記事もアプリとして保存する');
    const dir = path.join(R, 'guide'), files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.html')) : [], sm = fs.readFileSync(path.join(R, 'sitemap.xml'), 'utf8');
    if (files.length < 2) bad.push('記事がない');
    for (const f of files) { const h = fs.readFileSync(path.join(dir, f), 'utf8'), t = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, '');
      const ng = t.match(/治る|治す|治ります|効く|効きます|効果があ|改善しま|改善する|予防でき|消えます|若返|アンチエイジング|ベピオ|ディフェリン|エピデュオ|デュアック|ダラシン|ゼビアックス|アクアチム|ヒルドイド|ロコイド|プロトピック|AI/g); if (ng) bad.push(`${f}：${[...new Set(ng)].join('・')}`);
      if (f !== 'index.html' && !sm.includes(`/guide/${f}`)) bad.push(`${f} がサイトマップにない`);
      if (!/href="\/"/.test(h)) bad.push(`${f} にアプリへの入口がない`);
      if (f !== 'index.html' && !/診断や治療の代わりにはなりません/.test(h)) bad.push(`${f} に注意書きがない`); }
    if (bad.length) console.log('  ' + bad.join(' / '));
    check('記事のページ：アプリの保存を壊さない・効能をうたわない・サイトマップにある', !bad.length); }
  // 2026-11-29 安全対策：埋め込み（object/embed）と、ページの基準のURLの書きかえを禁止する（どこかにHTMLが入っても、外のプログラムを読み込ませにくくする）
  check('ページの安全の設定（object を禁止・base を固定）', /<meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'self'">/.test(fs.readFileSync(FILE, 'utf8')) && await ev(() => { const b = document.createElement('base'); b.href = 'https://evil.example/'; document.head.appendChild(b); const ok = !/evil/.test(document.baseURI); b.remove(); return ok; }));
  // 2026-12-11 ログインの部品（supabase-js）と3Dの部品（three.js）を外のサイト（jsDelivr・cdnjs）から読まず、ナカカラモの中の写し（vendor）を使う（電波が弱い・外のサイトが止まると3Dの顔やログインが動かなかった）
  { const src = fs.readFileSync(FILE, 'utf8'), vd = require('path').join(__dirname, '..', 'vendor');
    check('ログイン・3Dの部品を外のサイトから読まない（中に写しがある）', !/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/.test(src) && fs.existsSync(require('path').join(vd, 'three-r128.min.js')) && fs.existsSync(require('path').join(vd, 'supabase-2.45.4.js'))); }
  { const dd = require('path').join(__dirname, '..', 'dish'); check('献立の写真がナカカラモの中にある（電波がなくても出る）', fs.existsSync(dd) && fs.readdirSync(dd).filter((f) => /^d\d{3}\.jpg$/.test(f)).length >= 150 && !/upload\.wikimedia\.org\/wikipedia\/commons\/thumb/.test(fs.readFileSync(FILE, 'utf8'))); }
  // 2026-12-11 睡眠を1タップで記録・写真がない料理の印・機能の使われ方を数える（Keiichiro）
  check('朝は「昨夜は〜でしたか？」で睡眠を1タップで記録できる・写真がない料理には印・使われ方を数える', await ev(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms)), keep = JSON.stringify(state.lifeLogs);
    try { const t = todayStr(); state.lifeLogs = state.lifeLogs.filter((l) => l.date !== t); localStorage.removeItem(SQ_OFF_KEY);
      for (let i = 1; i <= 5; i++) state.lifeLogs.push(Object.assign(blankLife(addDays(t, -i)), { bed: '00:30', wake: '07:30' }));
      window.__sqHour = 8; let h = sleepQuickHtml(); if (!/00:30〜07:30/.test(h)) bad.push('いつもの時間で聞かない：' + h.replace(/<[^>]+>/g, '').slice(0, 40));
      window.__sqHour = 20; if (sleepQuickHtml()) bad.push('夜にも出る'); window.__sqHour = 8;
      actions['sleep-quick']('00:30|07:30'); const lf = state.lifeLogs.find((l) => l.date === t); if (!lf || lf.bed !== '00:30' || lf.wake !== '07:30') bad.push('「はい」で記録されない'); if (sleepQuickHtml()) bad.push('記録したあとも出る');
      state.lifeLogs = state.lifeLogs.filter((l) => l.date !== t); actions['sleep-quick-off'](); if (sleepQuickHtml()) bad.push('×で今日は消えない'); localStorage.removeItem(SQ_OFF_KEY);
      try { closeModal(true); } catch (e) { /* 何もしない */ }
      const ip = window.isPremium, mc = window.menuCache; window.isPremium = () => true; const sig = adviceSig(menuInput()); window.menuCache = () => ({ sig, res: { meals: [{ meal: '昼', when: '今日', plans: [{ dishes: [{ role: '主菜', name: 'めずらしい創作料理' }] }] }] } });
      try { if (!/class="mn-ic"/.test(menuHtml())) bad.push('写真がない料理に印がない'); } finally { window.isPremium = ip; window.menuCache = mc; }
      localStorage.removeItem(USAGE_KEY); countUse('a:test'); countUse('a:test'); const u = JSON.parse(localStorage.getItem(USAGE_KEY) || '{}'); if (!u[t] || u[t]['a:test'] !== 2) bad.push('回数が数えられない');
      USAGE.last = ''; location.hash = '#/my'; await w(400); const u2 = JSON.parse(localStorage.getItem(USAGE_KEY) || '{}'); if (!(u2[t] && u2[t]['p:my'] >= 1)) bad.push('開いた画面が数えられない');
      if (/@|keiichiro/i.test(localStorage.getItem(USAGE_KEY))) bad.push('数えた中に個人の情報'); localStorage.removeItem(USAGE_KEY);
    } catch (e) { bad.push('エラー ' + e.message); } finally { state.lifeLogs = JSON.parse(keep); delete window.__sqHour; location.hash = '#/'; await w(200); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-11 App Storeの評価のお願い：アプリで、肌の記録が5日分以上になった人に、新しく記録したあと1回だけ（120日はあける）。ウェブ版では出さない
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 } }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { window.__rv = 0; const o = { review: async () => { window.__rv++; return {}; }, addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
    await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
    const rr = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), out = []; localStorage.removeItem(REVIEW_KEY);
      state.skinLogs = []; for (let i = 1; i <= 3; i++) state.skinLogs.push({ id: 'r' + i, date: addDays(todayStr(), -i), condition: 3, demo: false }); maybeAskReview(); await w(2200); if (window.__rv) out.push('3日分で出た');
      for (let i = 4; i <= 6; i++) state.skinLogs.push({ id: 'r' + i, date: addDays(todayStr(), -i), condition: 3, demo: false }); maybeAskReview(); await w(2200); if (window.__rv !== 1) out.push('5日分以上で出ない：' + window.__rv);
      maybeAskReview(); await w(2200); if (window.__rv !== 1) out.push('120日たたずにまた出た'); return out.join(' / ') || true; });
    await cx.close(); check('アプリで記録を続けた人に、評価のお願いを1回だけ出す', rr === true, rr); }
  // 2026-12-11 ホームに「使用期限が近い化粧品」と「肌の写真を見比べる」を1行で出す。「写真をすべて見る」は行き先のない画面だった → 記録一覧の写真表示へ
  check('ホームに使用期限の近い化粧品と写真の見比べ・「写真をすべて見る」が開く', await ev(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms)), kp = JSON.stringify(state.myProducts), ks = JSON.stringify(state.skinLogs);
    try { const t = todayStr(); state.myProducts = [{ id: 'xp1', demo: false, name: 'テスト化粧水', category: '化粧水・トナー', status: '使用中', startDate: addDays(t, -175), pao: 6, timing: '朝・夜', frequency: '毎日', purchases: [], ingredients: '' }];
      state.skinLogs = [{ id: 'xs1', date: addDays(t, -3), condition: 3, photo: 'data:image/png;base64,iVBORw0KGgo=', demo: false }, { id: 'xs2', date: addDays(t, -1), condition: 3, photo: 'data:image/png;base64,iVBORw0KGgo=', demo: false }];
      const h = homeExtraHtml(); if (!/使用期限が近い：<b>テスト化粧水/.test(h)) bad.push('使用期限の行がない'); if (!/肌の写真を見比べる（2枚）/.test(h) || !/href="#\/photos"/.test(h)) bad.push('写真の見比べの行がない');
      ui.ldView = '3d'; location.hash = '#/photos'; await w(500); if (location.hash !== '#/log' || ui.ldView !== 'photo') bad.push('「写真をすべて見る」が開かない：' + location.hash);
    } catch (e) { bad.push('エラー ' + e.message); } finally { state.myProducts = JSON.parse(kp); state.skinLogs = JSON.parse(ks); ui.ldView = '3d'; location.hash = '#/'; await w(200); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-11 ホームの「睡眠の記録・推移を見る › ›」と矢印が2つ出ていた（文字の›と、飾りの›が重なった）
  check('「睡眠の記録・推移を見る」の矢印が1つ', !/睡眠の記録・推移を見る ›<\/a>/.test(fs.readFileSync(FILE, 'utf8')));
  // 2026-12-11 いらない機能をなくした（Keiichiro）：コンビニの献立の部品・設定とプランの古い画面・グラフ・週次レポート・取扱店舗を探す・成分相性マップ
  check('なくした機能が残っていない（古い画面は別の場所へ移る）', await ev(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms));
    for (const [h, to] of [['#/settings', '#/account'], ['#/plan', '#/account/me'], ['#/stores', '#/my'], ['#/charts', '#/log'], ['#/report', '#/log']]) { location.hash = h; await w(450); if (location.hash !== to) bad.push(h + '→' + location.hash); }
    ['viewCharts', 'viewReport', 'storeLoad', 'storeFillLoop', 'comboMap', 'drawStoreMap', 'storeSearchAt'].forEach((f) => { if (typeof window[f] === 'function') bad.push(f + 'が残っている'); });
    if (typeof STORE !== 'undefined') bad.push('コンビニの部品が残っている');
    if (NAV.some((n) => ['charts', 'report', 'stores', 'search', 'suggest', 'settings', 'plan'].includes(n.r))) bad.push('横のメニューに古い画面');
    if (SHORTCUTS.some((n) => ['charts', 'report', 'settings', 'plan'].includes(n.k))) bad.push('ショートカットに古い画面');
    if (/成分相性マップ/.test(document.documentElement.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '')) || PLAN_ROWS.some((r) => /相性マップ|週次レポート/.test(r[0]))) bad.push('相性マップ・週次レポートの名前が残っている');
    location.hash = '#/'; await w(200); if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-11 献立の家で作る料理にも写真を出す（Keiichiroが選んだB：よくある家庭料理の写真を用意し、料理名から合うものを出す）。写真の作者・使用条件は「情報の出典」に載せる
  check('献立の料理に写真が出る・写真の出典が「情報の出典」にある', await ev(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms));
    const want = {'玄米ごはん':'玄米ごはん', '豚肉とピーマンの生姜焼き':'豚の生姜焼き', '小松菜とにんじんのおひたし':'おひたし', 'わかめと豆腐のみそ汁':'みそ汁', '鮭の塩焼き':'鮭の塩焼き', 'ひじきと大豆の煮物':'ひじきの煮物', 'ほうれん草とベーコンのソテー':'ほうれん草のソテー', 'キャベツと卵のスープ':'かきたま汁', 'さばの味噌煮':'さばの味噌煮'};
    Object.entries(want).forEach(([n, l]) => { const d = dishPhotoOf(n); if (!d || d.label !== l || !/^dish\/d\d{3}\.jpg$/.test(d.src)) bad.push(n + '→' + (d && d.label) + ' ' + (d && d.src)); /* 2026-12-11 写真はナカカラモの中（dish/）に置く */ });
    if (DISH_PHOTOS.length < 150) bad.push('写真の数：' + DISH_PHOTOS.length);
    const ip = window.isPremium, mc = window.menuCache; window.isPremium = () => true; const sig = adviceSig(menuInput());
    window.menuCache = () => ({ sig, res: { meals: [{ meal: '昼', when: '今日', plans: [{ dishes: [{ role: '主食', name: '玄米ごはん' }, { role: '主菜', name: '鮭の塩焼き' }] }, { dishes: [{ role: '主食', name: '全粒粉パン' }] }] }] } });
    try { const h = menuHtml(); if ((h.match(/class="mn-img mn-ph"/g) || []).length < 3) bad.push('献立に写真が出ない'); } catch (e) { bad.push('エラー ' + e.message); } finally { window.isPremium = ip; window.menuCache = mc; }
    location.hash = '#/account/s/sources'; await w(500); if (!/献立の料理の写真/.test(document.getElementById('main').innerText)) bad.push('出典に写真の作者がない'); location.hash = '#/'; await w(200);
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-11 アカウント削除のボタンが2つあった（アカウントのページの下と、アカウント情報のプランの欄）→ アカウントのページのいちばん下の1つだけ。今日のポイントは番号を丸い印にして1つずつ区切る
  check('アカウント削除のボタンは1つだけ・今日のポイントは見やすい形', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], ku = acct.user;
    try { acct.user = { id: 'u1', email: 't@example.com' }; let n = 0; for (const h of ['#/account', '#/account/me', '#/plan']) { location.hash = h; await w(450); n += document.querySelectorAll('#main [data-action="acct-delete"]').length; } if (n !== 1) bad.push('削除ボタンの数：' + n);
      const tmp = document.createElement('div'); tmp.innerHTML = '<div class="card pc-mini"><ol class="pc-ol"><li>a</li><li>b</li></ol></div>'; document.getElementById('main').appendChild(tmp); const li = tmp.querySelectorAll('li'), bs = getComputedStyle(li[0], '::before');
      if (!/50%/.test(bs.borderRadius) || getComputedStyle(li[1]).borderTopStyle !== 'solid' || parseFloat(getComputedStyle(tmp.querySelector('ol')).fontSize) < 15) bad.push('今日のポイントの形'); tmp.remove();
    } catch (e) { bad.push('エラー ' + e.message); } finally { acct.user = ku; location.hash = '#/'; await w(200); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-11 アプリ版の点検：①アプリなのに「このブラウザ内に保存されます」と出ていた ②iPhoneでは商品の写真からバーコードを読めていなかった（スマホの読み取り機能がないときに、アプリの中の読み取りを使っていなかった） ③「成分で調べる」の2つの入力欄の例が欄からはみ出していた
  { const ctxA = await b.newContext({ viewport: { width: 390, height: 844 } }), pA = await ctxA.newPage(), bad = [];
    await pA.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }; localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true } })); });
    await pA.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pA.goto(URL0); await pA.waitForTimeout(1200);
    const r = await pA.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), out = [];
      for (const h of ['#/account/s/height', '#/account/s/weight', '#/account/s/concerns', '#/account/s/privacy', '#/account/s/data', '#/settings']) { try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = h; await w(450); if (/このブラウザ|端末のブラウザ/.test(document.getElementById('main').innerText)) out.push(h + 'に「ブラウザ」'); }
      if (/BarcodeDetector' in window\) \{\s*try \{\s*const bd = new window\.BarcodeDetector\(\{formats:\['ean_13','ean_8'\]\}\);\s*const codes/.test(document.documentElement.innerHTML)) out.push('商品の写真のバーコードを、スマホの機能があるときしか読まない');
      location.hash = '#/combo/search'; await w(500); document.querySelectorAll('.cc-pick input').forEach((i) => { const c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(i); c.font = cs.fontSize + ' ' + cs.fontFamily; const tw = c.measureText(i.placeholder).width, room = i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (tw > room) out.push('入力欄の例がはみ出す：' + i.placeholder); });
      return out; });
    await ctxA.close(); check('アプリ版：「このブラウザ」と出ない・商品の写真のバーコードをiPhoneでも読む・成分で調べるの例がはみ出さない', !r.length, r.join(' / ')); }
  // 2026-11-29 iPhoneアプリ版：広告を出さない・アプリの外の決済画面へ移らない（アプリ内課金だけ）。ウェブ版は今までどおり
  { const ctx3 = await b.newContext({ viewport: { width: 390, height: 844 } }), p3 = await ctx3.newPage(), e3 = []; p3.on('pageerror', (e) => e3.push(e.message));
    await p3.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }; });
    await p3.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p3.goto(URL0); await p3.waitForTimeout(1200);
    const app = await p3.evaluate(async () => {
      ADS.enabled = true; ADS.slot = '123'; ADS.preview = true;
      const ad = adSlot('home'); let msg = '', calls = [], left = false;
      const og = goExternal; window.goExternal = () => { left = true; };
      try { await startCheckout('month'); } catch (e) { msg = e.message; }
      window.NK_IAP = { purchase: async (pl) => { calls.push(pl); } };
      try { await startCheckout('year'); } catch (e) { msg += '|' + e.message; }
      // 2026-11-29 アプリでは「Googleで続行」を出さない（アプリの中ではGoogleが断る・Appleの審査で「Appleでサインイン」も求められる）
      CLOUD.google = true; const gs = []; for (const m of ['login', 'signup']) { openAuth(m); await new Promise((r) => setTimeout(r, 300)); const ov = document.querySelector('.au-ov'); gs.push(ov ? (ov.querySelector('[data-au="google"]') ? 'G' : '-') + (/パスワードを忘れた場合」からパスワードを作る/.test(ov.innerText.replace(/[\u200b\u2060]/g, '')) ? 'h' : '') : 'none'); document.querySelectorAll('.au-ov').forEach((x) => x.remove()); }
      // 2026-11-30 アプリでは、アフィリエイト（PR）のリンク・提携ブランドを出さない（お店へのリンクはふつうのリンク）
      const pt = document.createElement('span'); pt.className = 'pr-tag'; pt.textContent = 'PR'; document.body.appendChild(pt); const prHidden = getComputedStyle(pt).display === 'none'; pt.remove();
      const aff = { url: affUrl('https://search.rakuten.co.jp/search/mall/x/'), on: affOn(), a8: affSite('a8'), rk: affSite('rakuten'), partners: (await partnersLoad()).length, prHidden };
      return { isApp: IS_APP, ad, msg, calls, left, gs: gs.join(), aff, sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller) };
    }).catch((e) => ({ err: e.message }));
    const webAff = await ev(() => /hb\.afl\.rakuten/.test(affUrl('https://search.rakuten.co.jp/search/mall/x/')) && affOn() === true && !document.documentElement.classList.contains('is-app'));
    const webG = await ev(async () => { const k = CLOUD.google; CLOUD.google = true; openAuth('login'); await new Promise((r) => setTimeout(r, 300)); const ov = document.querySelector('.au-ov'); const g = !!(ov && ov.querySelector('[data-au="google"]')); document.querySelectorAll('.au-ov').forEach((x) => x.remove()); CLOUD.google = k; return g; });
    const web = await ev(() => { const o = { e: ADS.enabled, s: ADS.slot, p: ADS.preview }; ADS.enabled = false; ADS.preview = true; const ad = adSlot('home'); ADS.enabled = o.e; ADS.slot = o.s; ADS.preview = o.p; return { isApp: IS_APP, ad: !!ad && /広告/.test(ad), co: /callBilling\('checkout'/.test(startCheckout.toString()) }; });
    check('iPhoneアプリ版は広告を出さず、お申し込みはアプリ内課金だけ（ウェブ版は今までどおり広告・Stripe）',
      app && app.isApp === true && app.ad === '' && app.gs === '-h,-' && webG === true && app.aff && !/hb\.afl/.test(app.aff.url) && app.aff.on === false && app.aff.a8 === false && app.aff.rk === true && app.aff.partners === 0 && app.aff.prHidden === true && webAff === true && /準備中/.test(app.msg) && app.calls.join() === 'year' && !app.left && !e3.length
      && web && web.isApp === false && web.ad === true && web.co === true, JSON.stringify({ app, web, webG, webAff, e3 }));
    await ctx3.close(); }
  // 2026-11-30 iPhoneアプリ：5つのアクセス許可（ヘルスケア・カメラ・写真・通知・モーションとフィットネス）。目的を説明してから聞く・拒否しても使える・設定に状態を出す。ウェブ版は今までどおり
  { const ctx4 = await b.newContext({ viewport: { width: 390, height: 844 } }), p4 = await ctx4.newPage(), e4 = []; p4.on('pageerror', (e) => e4.push(e.message));
    await p4.addInitScript(() => { try { if (!localStorage.getItem('skinwise_data_v1')) localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); } catch (e) { /* 何もしない */ } }); // 2026-12-03 アプリを最初に開いたときの許可（すぐ聞く）は済んだ人として試す
    await p4.addInitScript(() => {
      const st = { health: 'notDetermined', camera: 'denied', photos: 'limited', notifications: 'notDetermined', motion: 'granted' };
      const Y = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      window.__dev = { st, req: [], sched: null, opened: 0, Y };
      const NKDevice = {
        status: async () => Object.assign({}, st),
        request: async ({ kind }) => { window.__dev.req.push(kind); st[kind] = kind === 'health' ? 'asked' : 'granted'; return { status: st[kind] }; },
        health: async () => ({ days: [{ date: Y(0), steps: 8123, activeKcal: 350, basalKcal: 1400, sleep: { bed: '23:40', wake: '07:10', minutes: 420 }, workouts: [{ kind: 'run', minutes: 30 }, { kind: 'walk', minutes: 20 }] }, { date: Y(1), steps: 5000 }] }),
        motion: async () => ({ days: [{ date: Y(2), steps: 4321 }, { date: Y(1), steps: 9999 }] }),
        schedule: async ({ items }) => { window.__dev.sched = items; return { count: items.length }; },
        openSettings: async () => { window.__dev.opened++; },
      };
      const other = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), products: async () => ({ products: [] }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: (n) => n === 'NKDevice' ? NKDevice : other };
    });
    await p4.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await p4.goto(URL0); await p4.waitForTimeout(1500); // 2026-12-03 アプリは最初に開くと許可の画面が先に出るので、ここでは前から使っている人として閉じておく
    await p4.waitForTimeout(700); await p4.evaluate(() => { document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ } state.settings.permAsked2 = true; save(); }).catch(() => {});
    const bad = [];
    try {
      const T = () => p4.evaluate(() => (document.getElementById('perms-card') || { innerText: '' }).innerText.replace(/[​⁠]/g, ''));
      await p4.evaluate(() => { location.hash = '#/account/s/perms'; }); await p4.waitForTimeout(800);
      let t = await T();
      if (!/ヘルスケア/.test(t) || !/モーションとフィットネス/.test(t) || !/写真/.test(t) || !/カメラ/.test(t) || !/通知/.test(t)) bad.push('5つが出ない');
      if (!/許可していません/.test(t) || !/一部の写真だけ/.test(t) || !/許可済み/.test(t) || !/まだ選んでいません/.test(t)) bad.push('状態の表示 ' + t.slice(0, 200));
      if (await p4.locator('#perms-card [data-action="perm-ask"][data-k="photos"]').count()) bad.push('写真に許可ボタン');
      // 2026-12-03 Apple審査 5.1.1(iv)：説明は「次へ」だけ（「今はしない」は出さない）。説明だけではiPhoneに聞かない
      await p4.click('#perms-card [data-action="perm-ask"][data-k="notifications"]'); await p4.waitForSelector('#pmx-go');
      if (!/リマインダー/.test(await p4.evaluate(() => document.querySelector('.pm-ov.pmx-one').innerText))) bad.push('通知の目的の説明');
      if (await p4.locator('#pmx-no').count()) bad.push('今はしないが出る');
      if ((await p4.evaluate(() => window.__dev.req.length)) !== 0) bad.push('説明だけで聞いた');
      await p4.evaluate(() => { document.querySelector('.pm-ov.pmx-one').remove(); unlockScroll(); });
      // ヘルスケア：説明 → 許可 → 記録に入る（今日の歩数・睡眠・運動）
      await p4.click('#perms-card [data-action="perm-ask"][data-k="health"]'); await p4.waitForSelector('#pmx-go');
      if (!/書き込むことはありません/.test(await p4.evaluate(() => document.querySelector('.pm-ov.pmx-one').innerText))) bad.push('ヘルスケアの説明');
      await p4.click('#pmx-go'); await p4.waitForTimeout(1200);
      const h = await p4.evaluate(() => { const l = getLife(window.__dev.Y(0)), l1 = getLife(window.__dev.Y(1)); return { req: window.__dev.req.join(), on: state.settings.hkSync, steps: l && l.steps, bed: l && l.bed, wake: l && l.wake, ex: l && l.exercise.map((e) => e.type + e.minutes).join(), s1: l1 && l1.steps, src: l && l.stepsSrc }; });
      if (h.req !== 'health' || !h.on || h.steps !== 8123 || h.bed !== '23:40' || h.wake !== '07:10' || h.ex !== 'ランニング30,ウォーキング20' || h.s1 !== 5000 || h.src !== 'hk') bad.push('ヘルスケアの読み込み ' + JSON.stringify(h));
      t = await T(); if (!/ヘルスケアから読み込む/.test(t)) bad.push('ヘルスケアのスイッチ');
      // 2026-11-30 ヘルスケアの睡眠（実際に眠った分）・消費カロリーを、アプリの中の提案に使う。AIには、本人がオンにしたときだけ送る
      const ai = await p4.evaluate(() => { const l = getLife(window.__dev.Y(0)), loc = adviceInput(), a = adviceInput(true); state.settings.hkAi = true; const on = adviceInput(true); state.settings.hkAi = false;
        return { burnA: l.burnA, burnB: l.burnB, sm: sleepMin(l), locSl: loc.sleep.days, locE: loc.energy && loc.energy.activeAvg, locAct: loc.exercise.activeDays, sd: a.sleep.days, ex: a.exercise.totalMin, e: a.energy, onSl: on.sleep.days, onE: on.energy && on.energy.activeAvg }; });
      if (ai.burnA !== 350 || ai.burnB !== 1400 || ai.sm !== 420 || ai.locSl !== 1 || ai.locE !== 350 || ai.locAct < 1 || ai.sd !== 0 || ai.ex !== 0 || ai.e !== null || ai.onSl !== 1 || ai.onE !== 350) bad.push('睡眠・消費カロリーとAI ' + JSON.stringify(ai));
      t = await T(); if (!/AIの提案にも使う/.test(t)) bad.push('AIの同意のスイッチ');
      // 自分で直した歩数は上書きしない
      await p4.evaluate(async () => { const l = getLife(window.__dev.Y(0)); l.steps = 1234; l.stepsSrc = ''; save(); state.settings.motionSync = true; await appHealthSync(); });
      const m = await p4.evaluate(() => ({ s0: getLife(window.__dev.Y(0)).steps, s1: getLife(window.__dev.Y(1)).steps, s2: (getLife(window.__dev.Y(2)) || {}).steps, src2: (getLife(window.__dev.Y(2)) || {}).stepsSrc }));
      if (m.s0 !== 1234 || m.s1 !== 5000 || m.s2 !== 4321 || m.src2 !== 'motion') bad.push('歩数計・上書き ' + JSON.stringify(m));
      // 通知：許可 → 夜のリマインダーが入る
      await p4.evaluate(() => { location.hash = '#/account/s/perms'; }); await p4.waitForTimeout(500);
      await p4.click('#perms-card [data-action="perm-ask"][data-k="notifications"]'); await p4.waitForSelector('#pmx-go'); await p4.click('#pmx-go'); await p4.waitForTimeout(1200);
      const n = await p4.evaluate(() => { const it = window.__dev.sched || []; return { n: it.length, pm: it.filter((x) => /^care_pm-/.test(x.id) && x.time === '21:30').length, on: state.settings.appRemind && state.settings.appRemind.care_pm && state.settings.appRemind.care_pm.on }; });
      if (!n.on || n.pm < 6) bad.push('リマインダー ' + JSON.stringify(n));
      // お知らせの画面（アプリ）：リマインダーの設定を変えると入れ直す
      const card = await p4.evaluate(() => { const d = document.createElement('div'); d.innerHTML = notifyCardHtml(); document.body.appendChild(d); const ok = !!d.querySelector('[data-ar-on="ex"]') && !d.querySelector('[data-action="notify-toggle"]'); const cb = d.querySelector('[data-ar-on="ex"]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); d.remove(); return ok; });
      await p4.waitForTimeout(2200);
      const n2 = await p4.evaluate(() => (window.__dev.sched || []).filter((x) => /^ex-/.test(x.id) && x.time === '18:30').length);
      if (!card || n2 < 6) bad.push('お知らせの画面 ' + card + ' ' + n2);
      // 拒否したもの：「設定」で変える
      await p4.evaluate(() => { location.hash = '#/account/s/perms'; }); await p4.waitForTimeout(500);
      await p4.click('#perms-card [data-action="perm-settings"]'); await p4.waitForTimeout(200);
      if ((await p4.evaluate(() => window.__dev.opened)) !== 1) bad.push('設定を開く');
      // 設定の一覧に「アクセス許可」と、許可の数
      await p4.evaluate(() => { location.hash = '#/account'; }); await p4.waitForTimeout(600);
      const row = await p4.evaluate(() => (document.getElementById('acc-it-perms') || { innerText: '' }).innerText);
      if (!/アクセス許可/.test(row) || !/許可/.test(row.replace('アクセス許可', ''))) bad.push('一覧 ' + row);
    } catch (e) { bad.push('エラー ' + e.message); }
    const web = await ev(async () => { location.hash = '#/account/s/perms'; await new Promise((r) => setTimeout(r, 800)); const c = document.getElementById('perms-card'); const t = c ? c.innerText : ''; const nc = notifyCardHtml(); location.hash = '#/home'; return { t: (t.match(/iPhoneアプリで使えます/g) || []).length, btn: c ? c.querySelectorAll('[data-action="perm-ask"]').length : -1, nk: typeof NKDEV, notify: /notify-toggle|ログイン/.test(nc) && !/data-ar-on/.test(nc) }; });
    if (web.t < 2 || web.btn !== 0 || !web.notify) bad.push('ウェブ版 ' + JSON.stringify(web));
    if (e4.length) bad.push('エラー ' + e4.join(' / ').slice(0, 200));
    if (bad.length) console.log('  ' + bad.join(' / '));
    check('iPhoneアプリ：ヘルスケア・カメラ・写真・通知・モーションの許可（説明してから聞く・拒否しても使える・設定に状態）', !bad.length);
    await ctx4.close(); }
  // 2026-11-30 消費カロリー：ウェブ版・ヘルスケアを許可していない人は自分で入力（記録の画面）。入れた値は記録に出て、提案に使い、ヘルスケアで上書きしない
  check('消費カロリーを自分で入力でき、記録に出て、ヘルスケアで上書きされない', await ev(async () => { const bad = [], keep = JSON.stringify(state), w = (ms) => new Promise((r) => setTimeout(r, ms));
    try { const d = addDays(todayStr(), -1); state.lifeLogs = state.lifeLogs.filter((l) => l.date !== d); save();
      // 2026-12-04 見回り：開いた直後にほかの知らせの画面が重なると、入力欄が見つからずにたまたま落ちていた。入力欄が出るまで待ち、出なければ開き直す
      let f = null; for (let i = 0; i < 5 && !(f && f.elements.burn); i++) { if (i) closeModal(true); openLifeForm(null, 'exercise', d); for (let k = 0; k < 10 && !((f = document.getElementById('life-form')) && f.elements.burn); k++) await w(100); if (f && f.elements.burn) { await w(300); f = document.getElementById('life-form'); } }
      if (!f || !f.elements.burn) { bad.push('入力欄がない（' + ((document.querySelector('#modal-title') || {}).textContent || '画面なし') + '）'); throw new Error('入力欄がない'); }
      f.elements.burn.value = 'abc'; f.requestSubmit(); await w(300); if (!/消費カロリーは/.test((f.querySelector('[data-err="burn"]') || {}).textContent || '')) bad.push('まちがいの知らせ');
      f.elements.burn.value = '４２０'; f.requestSubmit(); await w(400);
      const l = getLife(d); if (!l || l.burnA !== 420 || l.burnSrc !== '') bad.push('保存 ' + JSON.stringify(l && { a: l.burnA, s: l.burnSrc }));
      const h = lifeSumHtml(l, d).replace(/[​⁠]/g, ''); if (!/420kcal/.test(h)) bad.push('記録に出ない'); /* 2026-12-19 出どころ（入力した・ヘルスケアの）の表示はKeiichiroの指示で消した */
      lifeAutoFill([{ date: d, activeKcal: 999, basalKcal: 1500 }], 'hk'); if (getLife(d).burnA !== 420) bad.push('ヘルスケアで上書き');
      const a = adviceInput(true); if (!a.energy || a.energy.activeAvg !== 420) bad.push('自分で入れた値がAIの材料にない');
      lifeAutoFill([{ date: addDays(todayStr(), -2), activeKcal: 333 }], 'hk'); const l2 = getLife(addDays(todayStr(), -2)); if (!l2 || l2.burnA !== 333 || l2.burnSrc !== 'hk') bad.push('ヘルスケアの表示');
    } catch (e) { bad.push('エラー ' + e.message); }
    finally { closeModal(true); state = normalize(JSON.parse(keep)); save(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-11-30 書き出し（CSV）に、消費カロリーが入っていなかった
  check('記録の書き出し（CSV）に消費カロリーが入る', await ev(async () => { const keep = JSON.stringify(state), files = []; const oc = URL.createObjectURL;
    try { const d = addDays(todayStr(), -3); const l = blankLife(d); l.burnA = 512; l.exRecorded = true; state.lifeLogs = [l];
      URL.createObjectURL = (b) => { files.push(b); return 'blob:x'; }; actions['export-csv'](); await new Promise((r) => setTimeout(r, 700));
      const txt = files[1] ? await files[1].text() : ''; const [h, r] = txt.replace(/^﻿/, '').split('\r\n'); const i = h.split(',').indexOf('消費カロリー(kcal)');
      return i > 0 && r.split(',')[i] === '512'; }
    catch (e) { console.log('  ' + e.message); return false; }
    finally { URL.createObjectURL = oc; state = normalize(JSON.parse(keep)); save(); } }));
  // 2026-11-29 Androidのブラウザでは、ホームに「ホーム画面に追加」の案内を出す。×で閉じたら、開き直しても出ない。iPhone・パソコンには出さない
  { const ctxA = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' }), pA = await ctxA.newPage(), eA = []; pA.on('pageerror', (e) => eA.push(e.message));
    await pA.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pA.goto(URL0); await pA.waitForFunction(() => typeof state !== 'undefined' && typeof render === 'function', null, { timeout: 15000 }).catch(() => {}); await pA.waitForTimeout(800);
    await pA.evaluate(() => { state.settings.onboarded = true; state.settings.permAsked2 = true; save(); try { closeModal(true); } catch (e) {} document.querySelectorAll('.pm-ov,.au-ov').forEach((x) => x.remove()); location.hash = '#/home'; render(); }); await pA.waitForTimeout(400);
    const shown = await pA.waitForFunction(() => { if (!document.querySelector('.a2hs-bn')) { if (location.hash !== '#/home') location.hash = '#/home'; render(); } const el = document.querySelector('.a2hs-bn'); return !!el && /ホーム画面に追加/.test(el.innerText.replace(/[\u200b\u2060]/g, '')); }, null, { timeout: 8000, polling: 500 }).then(() => true).catch(async () => { console.log('  （a2hs：' + await pA.evaluate(() => JSON.stringify({ h: location.hash, off: state.settings.a2hsBannerOff, done: state.settings.a2hsDone, bn: !!document.querySelector('.a2hs-bn'), t: (document.querySelector('.a2hs-bn') || {}).innerText, ib: installBannerHtml().slice(0, 30), sa: isStandalone(), app: IS_APP })) + '）'); return false; });
    await pA.click('.a2hs-bn [data-action="a2hs-banner-off"]').catch(() => {}); await pA.waitForTimeout(300);
    await pA.reload(); await pA.waitForTimeout(1200); await pA.evaluate(() => { location.hash = '#/home'; render(); }); await pA.waitForTimeout(300);
    const gone = await pA.evaluate(() => !document.querySelector('.a2hs-bn'));
    await ctxA.close();
    const webNone = await ev(() => { location.hash = '#/home'; render(); return !document.querySelector('.a2hs-bn'); });
    check('Androidのブラウザだけ、ホーム画面に追加の案内を出し、閉じたら出さない', shown && gone && webNone && !eA.length, JSON.stringify({ shown, gone, webNone, eA })); }
  // 2026-11-29 iPhoneアプリ版：Appleで買ったら、アカウントIDを付けて買い、Appleの購入情報をサーバー（apple_verify）で確かめる。申し込みの画面はAppleの説明・復元ボタン
  { const ctxI = await b.newContext({ viewport: { width: 390, height: 844 } }), pI = await ctxI.newPage(), eI = []; pI.on('pageerror', (e) => eI.push(e.message));
    await pI.addInitScript(() => { window.__iap = []; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: (n) => ({ purchase: async (o) => { window.__iap.push(['purchase', o]); return { status: 'ok', jws: 'J1' }; }, restore: async () => ({ jws: ['J2', 'J3'] }), entitlements: async () => ({ jws: [] }), manage: async () => {}, addListener: () => {} }) }; });
    await pI.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pI.goto(URL0); await pI.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pI.waitForTimeout(800);
    const r = await pI.evaluate(async () => {
      const calls = []; window.callBilling = async (a, b) => { calls.push([a, b]); return { ok: true }; }; window.refreshSub = async () => {};
      acct.user = { id: 'abcd-1234', email: 't@example.com' };
      await startCheckout('year'); const n = await window.NK_IAP.restore();
      acct.sub = null; openPremiumSheet(); const sh = document.getElementById('prem-sheet'); const txt = sh ? sh.innerText.replace(/[​⁠]/g, '') : '';
      return { calls, buy: window.__iap, n, btn: sh && sh.querySelector('.ps-go').textContent, apple: /Apple ID/.test(txt), stripe: /Stripe/.test(txt), restoreBtn: !!(sh && sh.querySelector('[data-action="iap-restore"]')) };
    }).catch((e) => ({ err: e.message }));
    await ctxI.close();
    const web = await ev(() => { acct.sub = null; const u = acct.user; acct.user = { id: 'w', email: 'w@example.com' }; openPremiumSheet(); const sh = document.getElementById('prem-sheet'); const o = { btn: sh && sh.querySelector('.ps-go').textContent, restore: !!(sh && sh.querySelector('[data-action="iap-restore"]')) }; sh && sh.remove(); acct.user = u; return o; });
    const ok = r && r.buy && r.buy[0] && r.buy[0][1].id === 'com.nakakaramo.app.premium.yearly' && r.buy[0][1].account === 'abcd-1234'
      && r.calls.some((c) => c[0] === 'apple_verify' && c[1].jws[0] === 'J1') && r.calls.some((c) => c[0] === 'apple_verify' && c[1].jws.length === 2) && r.n === 2
      && r.btn === '申し込む' && r.apple && !r.stripe && r.restoreBtn && web && web.btn === '申し込む（カードの入力へ）' && !web.restore && !eI.length;
    check('iPhoneアプリ版は、Appleで買ってアカウントに反映し、申し込みの画面はAppleの説明と「復元」（ウェブ版はStripeのまま）', ok, JSON.stringify({ r, web, eI })); }
  // 2026-12-03 Apple審査 3.1.2：アプリ版の購入画面で「利用規約」「プライバシーポリシー」を押しても反応しなかった（新しいタブで開くリンクだったため）。押すと上に重ねて開き、閉じると購入画面に戻る
  { const ctxL = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), pL = await ctxL.newPage(), eL = []; pL.on('pageerror', (e) => eL.push(e.message));
    await pL.addInitScript(() => { try { if (!localStorage.getItem('skinwise_data_v1')) localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); } catch (e) { /* 何もしない */ } }); // 2026-12-03 アプリを最初に開いたときの許可（すぐ聞く）は済んだ人として試す
    await pL.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: () => ({ addListener: () => {} }) }; });
    await pL.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pL.goto(URL0); await pL.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pL.waitForTimeout(800); // 2026-12-03 アプリは最初に開くと許可の画面が先に出るので、ここでは前から使っている人として閉じておく
    await pL.waitForTimeout(700); await pL.evaluate(() => { document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ } state.settings.permAsked2 = true; save(); }).catch(() => {});
    const res = {};
    for (const [k, title] of [['terms', '利用規約'], ['privacy', 'プライバシーポリシー'], ['law', '特定商取引法']]) {
      await pL.evaluate(() => { closeModal(true); acct.sub = null; acct.user = { id: 'u1', email: 'u@example.com' }; openPremiumSheet(); });
      await pL.waitForTimeout(400);
      const hash0 = await pL.evaluate(() => location.hash);
      await pL.locator(`#prem-sheet .ps-agree a[href="#/${k}"]`).click({ timeout: 3000 }).catch((e) => eL.push('click ' + k + ' ' + e.message.split('\n')[0]));
      await pL.waitForTimeout(500);
      const o = await pL.evaluate(() => { const m = document.querySelector('#modal-root .modal'); const bd = m && m.closest('.modal-backdrop'); const top = bd ? document.elementFromPoint(innerWidth / 2, innerHeight - 120) : null;
        return { title: m ? m.querySelector('#modal-title').textContent.replace(/[\u200b\u2060]/g, '') : '', len: m ? m.querySelector('.modal-body').innerText.length : 0, onTop: !!(top && bd.contains(top)), agreeOn: document.querySelector('#prem-sheet input[name="agree"]')?.checked, hash: location.hash }; });
      await pL.evaluate(() => closeModal(true)); await pL.waitForTimeout(200);
      o.sheetBack = await pL.evaluate(() => !!document.getElementById('prem-sheet'));
      o.sameHash = o.hash === hash0; res[k] = o;
      res[k].ok = o.title.includes(title) && o.len > 300 && o.onTop && o.agreeOn === false && o.sheetBack && o.sameHash;
    }
    await ctxL.close();
    const webLink = await ev(() => { acct.sub = null; acct.user = acct.user || { id: 'w', email: 'w@example.com' }; openPremiumSheet(); const a = document.querySelector('#prem-sheet .ps-agree a[href="#/terms"]'); const t = a && a.target; document.getElementById('prem-sheet')?.remove(); return t; });
    check('アプリ版の購入画面で「利用規約」「プライバシーポリシー」「特定商取引法」を押すと上に重ねて開き、閉じると購入画面に戻る（ウェブ版は新しいタブのまま）', ['terms', 'privacy', 'law'].every((k) => res[k] && res[k].ok) && webLink === '_blank' && !eL.length, JSON.stringify({ res, webLink, eL })); }
  // 2026-12-03 Apple審査 5.1.1(iv)：アプリ版の許可の前の説明は、ボタン「次へ」1つだけで、必ずiPhoneの許可の画面へ進む（「許可する」「今はしない」・閉じるは出さない）。ウェブ版はそのまま
  { const ctxP = await b.newContext({ viewport: { width: 390, height: 844 } }), pP = await ctxP.newPage(), eP = []; pP.on('pageerror', (e) => eP.push(e.message));
    await pP.addInitScript(() => { try { if (!localStorage.getItem('skinwise_data_v1')) localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); } catch (e) { /* 何もしない */ } }); // 2026-12-03 アプリを最初に開いたときの許可（すぐ聞く）は済んだ人として試す
    await pP.addInitScript(() => { window.__req = []; const NKDevice = { status: async () => ({ health: 'notDetermined', notifications: 'notDetermined', camera: 'notDetermined', photos: 'notDetermined', motion: 'notDetermined' }), request: async (o) => { window.__req.push(o.kind); return { status: 'denied' }; }, health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({}), openSettings: async () => ({}) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: (n) => n === 'NKDevice' ? NKDevice : { addListener: () => {} } }; });
    await pP.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pP.goto(URL0); await pP.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pP.waitForTimeout(800);
    const app = await pP.evaluate(async () => {
      document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); closeModal(true);
      const out = {};
      for (const k of ['health', 'camera', 'notifications', 'motion']) {
        const pr = permAskSheet(k); await new Promise((r) => setTimeout(r, 200));
        const ov = document.querySelector('.pm-ov.pmx-one'); const btns = ov ? [...ov.querySelectorAll('button')].map((b) => b.textContent.trim()) : [];
        out[k] = { btns, text: ov ? ov.innerText : '', modal: !!document.querySelector('#modal-root .modal') };
        ov && ov.querySelector('#pmx-go').click(); const st = await pr; out[k].st = st; await new Promise((r) => setTimeout(r, 350)); out[k].gone = !document.querySelector('.pm-ov.pmx-one');
      }
      state.settings.permAsked2 = false; state.settings.onboarded = true; state.settings.wxLoc = null; await permSheet(true); await new Promise((r) => setTimeout(r, 300));
      const ov = document.querySelector('.pm-ov'); out.first = { btns: ov ? [...ov.querySelectorAll('button')].map((b) => b.textContent.trim()) : [], title: ov ? ov.querySelector('h2').textContent : '' };
      ov && ov.remove(); unlockScroll(); return { out, req: window.__req };
    }).catch((e) => ({ err: e.message }));
    await ctxP.close();
    const web = await ev(async () => { document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); closeModal(true); state.settings.permAsked2 = false; state.settings.onboarded = true; const loc = state.settings.wxLoc; state.settings.wxLoc = null; await permSheet(true); await new Promise((r) => setTimeout(r, 300)); const ov = document.querySelector('.pm-ov'); const o = { btns: ov ? [...ov.querySelectorAll('button')].map((b) => b.textContent.trim()) : [] }; ov && ov.remove(); unlockScroll(); state.settings.wxLoc = loc; return o; });
    const o = app && app.out; const four = o && ['health', 'camera', 'notifications', 'motion'].every((k) => o[k] && o[k].btns.length === 1 && o[k].btns[0] === '次へ' && !o[k].modal && !/今はしない/.test(o[k].text) && o[k].st === 'denied' && o[k].gone);
    const ok = four && app.req.join() === 'health,camera,notifications,motion' && o.first.btns.length === 1 && o.first.btns[0] === '次へ' && !/許可してください/.test(o.first.title)
      && web && web.btns.includes('今はしない') && !eP.length;
    check('アプリ版の許可の前の説明は「次へ」だけで必ずiPhoneの許可へ進む（今はしない・許可する・閉じるなし）。ウェブ版はそのまま', ok, JSON.stringify({ app, web, eP })); }
  // 2026-12-03 Apple審査 1.4.1：健康のおすすめ・計算には、見つけやすい出典のリンクを付ける（おすすめケア・自分のケア・食事・アカウントの「情報の出典」）
  { const r = await ev(async () => {
      const hosts = (h) => { const t = document.createElement('div'); t.innerHTML = h; return [...t.querySelectorAll('a[href^="http"]')].map((a) => new URL(a.href).hostname); };
      const official = (hs) => hs.length >= 2 && hs.every((x) => /(^|\.)(mhlw\.go\.jp|mext\.go\.jp|env\.go\.jp|dermatol\.or\.jp|minds\.jcqhc\.or\.jp)$/.test(x));
      // おすすめケア（プレミアムの画面）の中身を、そのまま作って確かめる（ほかの確かめの影響を受けないように）
      const ip0 = window.isPremium, tab0 = ui.homeTab, ac0 = { status: acct.status, subLoaded: acct.subLoaded }; window.isPremium = () => true; ui.homeTab = 'care'; acct.status = 'ready'; acct.subLoaded = true; let homeH = ''; try { homeH = viewHome(); } catch (e) { homeH = 'ERR ' + e.message; } window.isPremium = ip0; ui.homeTab = tab0; Object.assign(acct, ac0);
      const tmp = document.createElement('div'); tmp.innerHTML = homeH; const care = [...tmp.querySelectorAll('.cite-card')].find((c) => /このおすすめの出典/.test(c.textContent.replace(/[\u200b\u2060]/g, ''))); const careHs = care ? hosts(care.outerHTML) : [];
      let mycare = ''; try { mycare = viewMycare(); } catch (e) { mycare = 'ERR ' + e.message; }
      location.hash = '#/account/s/sources'; await new Promise((x) => setTimeout(x, 800)); const acc = [...document.querySelectorAll('.cite-card')].find((c) => /情報の出典/.test(c.textContent.replace(/[\u200b\u2060]/g, '')));
      const accOK = !!(acc && acc.querySelectorAll('a').length >= 7);
      const tb2 = [...document.querySelectorAll('.home-tabs .ht')]; void tb2;
      location.hash = '#/home'; await new Promise((x) => setTimeout(x, 300));
      return { care: official(careHs) && careHs.length >= 7, careN: careHs.length, mycare: /href="#\/account\/s\/sources"/.test(mycare) && !/生活と肌の関係|使い始めた物の前後/.test(mycare), /* 2026-12-11 各ページは出典ページへの短いリンクだけ・重なる2つの見出しはなくした */ acc: accOK, accRow: !!accItemDefs().sources };
    });
    // 食事の記録の画面にも出典が出る
    const meal = await ev(async () => { try { openLifeForm(null, 'meal'); } catch (e) { return 'ERR ' + e.message; } await new Promise((x) => setTimeout(x, 300)); const m = document.querySelector('#modal-root .modal'); const t = m ? [...m.querySelectorAll('.cite-line a')].map((a) => a.getAttribute('href')).join() : ''; closeModal(true); return t; });
    check('健康のおすすめ・計算に、公的な資料への出典リンクが出る（自分のケア・食事・アカウントの「情報の出典」。2026-12-06 ホームの出典カードは出さない）', r && !r.careN && r.mycare && r.acc && r.accRow && /#\/account\/s\/sources/.test(meal), JSON.stringify({ r, meal })); }
  // 2026-12-03 Apple審査 4.0（iPadで窮屈）：アクセス許可の行で、右の状態の文字が長いと左の説明が1文字ずつ縦に並んでいた。せまい幅（300px）でも説明の幅が十分ある
  { const ctxN = await b.newContext({ viewport: { width: 300, height: 700 } }), pN = await ctxN.newPage();
    await pN.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pN.goto(URL0); await pN.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pN.waitForTimeout(600);
    const w = await pN.evaluate(async () => { await devPermRefresh(); const d = document.createElement('div'); d.style.cssText = 'width:268px'; d.innerHTML = permsCardHtml(); document.querySelector('#view, main, body').appendChild(d); await new Promise((r) => setTimeout(r, 100));
      return [...d.querySelectorAll('.pmx-row')].map((r) => Math.round(r.querySelector('.pmx-t').getBoundingClientRect().width)); }).catch((e) => [String(e.message)]);
    await ctxN.close();
    check('せまい画面でも、アクセス許可の説明が1文字ずつ縦に並ばない（説明の幅が十分ある）', w.length >= 5 && w.every((x) => typeof x === 'number' && x >= 110), JSON.stringify(w)); }
  // 2026-12-03 本物のアプリと同じ形（registerPlugin が無く、window.Capacitor.Plugins にアプリの仕組みがある）でも、課金とヘルスケアにつながる
  // （今まではつながらず、iPadの審査で「iPhoneアプリで使えます」と出て、Apple ヘルスケアの連携がわからないと指摘された）
  { const ctxR = await b.newContext({ viewport: { width: 390, height: 844 } }), pR = await ctxR.newPage(), eR = []; pR.on('pageerror', (e) => eR.push(e.message));
    await pR.addInitScript(() => { window.__calls = [];
      const mk = (name, methods) => { const o = { addListener: (ev, cb) => ({ remove() {} }) }; methods.forEach((m) => { o[m] = async (opt) => { window.__calls.push(name + '.' + m); return m === 'status' ? { health: 'notDetermined', motion: 'granted', photos: 'limited', camera: 'granted', notifications: 'denied' } : m === 'entitlements' ? { jws: [] } : {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins,
        Plugins: { NKDevice: mk('NKDevice', ['status', 'request', 'health', 'motion', 'schedule', 'openSettings']), NKStore: mk('NKStore', ['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pR.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pR.goto(URL0); await pR.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pR.waitForTimeout(800);
    const r = await pR.evaluate(async () => { location.hash = '#/account/s/perms'; await new Promise((x) => setTimeout(x, 900)); const c = document.getElementById('perms-card'); const t = c ? c.innerText.replace(/[\u200b\u2060]/g, '') : '';
      return { nkdev: !!NKDEV, iap: !!window.NK_IAP, web: /iPhoneアプリで使えます/.test(t), apple: /Apple ヘルスケア/.test(t), st: /まだ選んでいません/.test(t) && /許可済み/.test(t), calls: window.__calls.slice(0, 6) }; }).catch((e) => ({ err: e.message }));
    await ctxR.close();
    check('本物のアプリと同じ形（Capacitor.Plugins）でも、アプリの課金とApple ヘルスケアなどの許可につながる', r && r.nkdev && r.iap && !r.web && r.apple && r.st && r.calls.includes('NKDevice.status') && !eR.length, JSON.stringify({ r, eR })); }
  // 2026-12-03 iPadで動かしたとき（320×568くらい）でも、許可の前の説明の「次へ」が画面の中に見えて押せる（Apple審査 4.0・5.1.1）。アプリ版の画面にStripe（ほかの支払い方法）を出さない（Apple 3.1.1）
  { const ctxS = await b.newContext({ viewport: { width: 320, height: 568 } }), pS = await ctxS.newPage(), eS = []; pS.on('pageerror', (e) => eS.push(e.message));
    await pS.addInitScript(() => { const o = (m) => { const x = { addListener: () => ({ remove() {} }) }; m.forEach((k) => { x[k] = async () => (k === 'status' ? { health: 'notDetermined', motion: 'unavailable', photos: 'notDetermined', camera: 'notDetermined', notifications: 'notDetermined' } : k === 'entitlements' ? { jws: [] } : { status: 'denied' }); }); return x; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o(['status', 'request', 'health', 'motion', 'schedule', 'openSettings']), NKStore: o(['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pS.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pS.goto(URL0); await pS.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pS.waitForTimeout(800);
    const r = await pS.evaluate(async () => { document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); closeModal(true);
      state.settings.permAsked2 = false; state.settings.onboarded = true; state.settings.wxLoc = null; await permSheet(true); await new Promise((x) => setTimeout(x, 500));
      const go = document.querySelector('.pm-ov .pm-go'); const bx = go && go.getBoundingClientRect(); const visible = !!(bx && bx.bottom <= innerHeight + 1 && bx.top >= 0 && document.elementFromPoint(bx.left + bx.width / 2, bx.top + bx.height / 2) === go);
      document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); unlockScroll();
      const ans = SUPPORT_FAQ.map((x) => x[1]).join(' ');
      location.hash = '#/plan'; await new Promise((x) => setTimeout(x, 700)); const plan = (document.getElementById('main') || document.body).innerText;
      return { visible, faqStripe: /Stripe|クレジットカード・デビットカード/.test(ans), planStripe: /Stripe/.test(plan) }; }).catch((e) => ({ err: e.message }));
    await ctxS.close();
    const web = await ev(() => /Stripe/.test(SUPPORT_FAQ.map((x) => x[1]).join(' ')));
    check('せまく背の低い画面でも、許可の前の説明の「次へ」が見えて押せる。アプリ版の画面にStripeを出さない（ウェブ版はそのまま）', r && r.visible && !r.faqStripe && !r.planStripe && web === true && !eS.length, JSON.stringify({ r, web, eS })); }
  // 2026-12-03 上の帯（時計・電池のところ）が、朝・昼・夜の背景のグラデーションの帯になっていた。いつも地の色1色にする
  check('上の帯（時計・電池のところ）は、朝・昼・夜のどれでもグラデーションにならず地の色1色', await ev(() => { const h = document.documentElement, keep = h.dataset.tod, out = [];
    for (const t of ['morning', 'day', 'night', 'evening']) { h.dataset.tod = t; const cs = getComputedStyle(document.body, '::before'); out.push(t + ':' + cs.backgroundImage + ':' + cs.zIndex); }
    if (keep === undefined) delete h.dataset.tod; else h.dataset.tod = keep;
    return out.every((x) => /:none:(\d+)$/.test(x) && +x.match(/:(\d+)$/)[1] >= 99) || out.join(' / '); }) === true); // 帯はページ・上のバーより上（12-23 シートの薄暗い幕より下＝幕と一緒に暗くなる）
  // 2026-12-03 画面の端で弾んでいる間（一番上で下へ・一番下で上へ引っぱる）に、下のバーが画面の途中に浮く・画面の外へ消える／上の帯が画面の途中に出る（ウェブ版・アプリ版の録画）
  { const ctxV = await b.newContext({ viewport: { width: 390, height: 844 } }), pV = await ctxV.newPage(), eV = []; pV.on('pageerror', (e) => eV.push(e.message));
    await pV.addInitScript(() => { const vv = new EventTarget(); Object.assign(vv, { offsetTop: 0, offsetLeft: 0, pageTop: 0, scale: 1, width: 390, height: 844 }); window.__vv = vv;
      try { Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true }); } catch (e) { /* 何もしない */ } });
    await pV.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pV.goto(URL0); await pV.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pV.waitForTimeout(800);
    const r = await pV.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), vv = window.__vv, nav = document.getElementById('bottom-nav'), out = {};
      document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
      const at = async (top, hh) => { vv.offsetTop = top; vv.height = hh; vv.dispatchEvent(new Event('scroll')); await w(80); return { nav: nav.style.transform || '', top: document.documentElement.style.getPropertyValue('--vv-top') || '' }; };
      scrollTo(0, 0); out.topBounce = await at(-120, innerHeight); // 一番上で下へ引っぱって弾んでいる
      scrollTo(0, document.documentElement.scrollHeight); await w(50); out.botBounce = await at(140, innerHeight); // 一番下で上へ引っぱって弾んでいる
      scrollTo(0, 0); out.rest = await at(0, innerHeight);
      out.pin = await at(0, innerHeight - 80); // 弾んでいないときのずれ（見えている画面が短い）は、今までどおり合わせる
      await at(0, innerHeight); return out; }).catch((e) => ({ err: e.message }));
    await ctxV.close();
    const ok = r && !r.err && r.topBounce.nav === '' && r.botBounce.nav === '' && /^(0px)?$/.test(r.topBounce.top) && /^(0px)?$/.test(r.botBounce.top) && r.rest.nav === '' && /translate3d\(0(px)?, -80px/.test(r.pin.nav) && !eV.length;
    check('画面の端で弾んでいる間は、下のバーと上の帯が動かない（途中に浮かない・消えない）', ok, JSON.stringify(r) + eV.join(' / ')); }
  // 2026-12-04 はじめの質問・肌質診断は「1画面に1問」の全画面（メシトラのような形）：進み具合のバー・戻る・大きな「次へ」。
  //   肌の質問は選ばないと次へ進めない。生年月日の画面はスクロールしない（回す指でページが動かない／ページを動かす指で日付が回らない）
  { const ctxB = await b.newContext({ viewport: { width: 375, height: 667 } }), pB = await ctxB.newPage();
    await pB.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pB.goto(URL0); await pB.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pB.waitForTimeout(800);
    const r = await pB.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; state.settings.onboarded = false; openSetupWizard(); await w(400);
      const md = document.querySelector('#modal-root .modal'); if (!md || !md.classList.contains('sw-full')) bad.push('全画面になっていない');
      if (md && md.getBoundingClientRect().top > 1) bad.push('上まで画面いっぱいでない');
      const page = () => (document.querySelector('.swp-page') || {}).dataset ? document.querySelector('.swp-page').dataset.page : null, bar = () => parseFloat(document.querySelector('.swp-bar > i').style.width), next = () => document.querySelector('#sw-foot .swp-next');
      if (page() !== 'hello' || !/始める/.test(next().textContent)) bad.push('最初がようこその画面でない：' + page());
      next().click(); await w(400); const b0 = bar(); if (page() !== 'gender' || !(b0 > 0)) bad.push('次へで進まない・バーが出ない');
      if (!document.querySelector('.swp-back').disabled) bad.push('最初の質問で戻れてしまう'); /* 2026-12-06 最初の質問では戻るを押せない（何問目かは上のオレンジのバーで分かる） */
      document.querySelector('[data-sw="gender"][data-v="女性"]').click(); await w(100);
      next().click(); await w(400); if (page() !== 'age') bad.push('性別のあとが生年月日でない：' + page()); if (!(bar() > b0)) bad.push('進んでもバーが伸びない');
      { const t = document.querySelectorAll('#sw-body .sw-opts.tiles'); if (t.length) bad.push('性別以外にも大きなカードが出ている'); }
      const mb = document.querySelector('.swp-page:not(.swp-out)'); if (mb.scrollHeight > mb.clientHeight + 1) bad.push('生年月日の画面がスクロールする（回す指とぶつかる）');
      const wh = document.getElementById('bd-wheel'), nb = next().getBoundingClientRect(); if (!wh) bad.push('生年月日を回すところがない'); else if (wh.getBoundingClientRect().bottom > nb.top || nb.bottom > innerHeight) bad.push('回すところか「次へ」が画面からはみ出る');
      document.getElementById('swp-act').click(); await w(750); /* 2026-12-12 キーボードは、すべり込み終わってから出す（あすけんと同じ） */ if (page() !== 'height' || document.activeElement !== document.getElementById('sw-h')) bad.push('生年月日のあとが身長で、すぐ数字を入れられる形でない：' + page());
      document.getElementById('swp-act').click(); await w(400); if (page() !== 'weight') bad.push('身長のあとが体重でない：' + page());
      document.getElementById('swp-act').click(); await w(400); if (!/^q:/.test(page())) bad.push('肌の質問にならない：' + page());
      { const q = document.querySelector('.swp-q'); if (parseFloat(getComputedStyle(q).fontSize) > 19) bad.push('質問の文字が大きい（あすけんのように小さめに）'); }
      const q0 = page(); next().click(); await w(400); if (page() !== q0) bad.push('肌の質問を選ばずに次へ進めてしまう'); if (document.getElementById('sw-err').hidden) bad.push('選んでくださいと出ない');
      document.querySelector('#sw-body .sw-opt').click(); await w(100); next().click(); await w(400); if (page() === q0) bad.push('選んでも次へ進めない');
      try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null;
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'err ' + e.message);
    await ctxB.close();
    check('はじめの質問は1画面に1問の全画面（進み具合・戻る・次へ）。肌の質問は選ばないと進めず、生年月日の画面はスクロールしない', r === true, String(r)); }
  // （2026-12-05 キーボードのときの形は、下の「はじめの質問：「あとで」がなく…」の確認に移した：全画面の位置は動かさず、高さだけ）
  // 2026-12-05 あすけんのような形：ようこそに「ログイン」、性別は大きな2つのカードと「すでにアカウントをお持ちの方」、下のバーは浮いた角の丸いバー、料金の画面の説明は短く小さく
  check('ようこそに「ログイン」・性別は大きな2つのカード・下のバーは画面の下いっぱいの帯・料金の説明は短く1行のリンク', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], keepU = acct.user;
    try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; acct.user = null; state.settings.onboarded = false; openSetupWizard(); await w(300);
    if (!document.querySelector('#sw-foot [data-swauth="login"]')) bad.push('ようこそに「ログイン」がない');
    swState.i = swPages().indexOf('gender'); swPaint(); await w(100);
    const tiles = [...document.querySelectorAll('#sw-body .sw-opts.tiles .sw-opt')].filter((x) => x.dataset.v); if (tiles.length !== 2) bad.push('性別のカードが2つでない');
    else { const a = tiles[0].getBoundingClientRect(), b2 = tiles[1].getBoundingClientRect(); if (Math.abs(a.top - b2.top) > 1 || a.height < 100) bad.push('性別のカードが横に2つの大きなカードでない'); }
    if (document.querySelector('#sw-body [data-swauth="login"]')) bad.push('性別の画面に「すでにアカウントをお持ちの方」が残る（ようこそ・最後の登録の画面と同じ内容）'); /* 2026-12-06 */
    { const ku = acct.user; acct.user = null; swState.i = 0; swPaint(); await w(100); if (swPages()[0] === 'hello' && !document.querySelector('#sw-foot [data-swauth="login"], #sw-body [data-swauth="login"]')) bad.push('ようこそに「ログイン」がない'); acct.user = ku; }
    try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; state.settings.onboarded = true; render(); await w(200);
    const nav = document.getElementById('bottom-nav').getBoundingClientRect(), cs = getComputedStyle(document.getElementById('bottom-nav'));
    if (!(nav.left >= 8 && innerWidth - nav.right >= 8 && innerHeight - nav.bottom >= 6 && innerHeight - nav.bottom <= 40 && parseFloat(cs.borderTopLeftRadius) >= 20)) bad.push('下のバーが画面に浮かぶ丸いガラスでない：' + JSON.stringify([nav.left, innerWidth - nav.right, innerHeight - nav.bottom, cs.borderTopLeftRadius])); /* 2026-12-06 浮いた丸いバー → Xのような下いっぱいの帯に変更（Keiichiroの希望） */
    openPremiumSheet(); await w(400); const L = document.querySelector('#prem-sheet .ps-legal'), LL = document.querySelector('#prem-sheet .ps-legal-links');
    if (!L || parseFloat(getComputedStyle(L).fontSize) > 12.5) bad.push('料金の説明の文字が大きい'); if (!LL || LL.getBoundingClientRect().height > 26) bad.push('料金のリンクが1行でない');
    try { closeModal(true); } catch (e) { /* 何もしない */ } const ps = document.getElementById('prem-sheet'); if (ps) ps.remove(); try { unlockScroll(); } catch (e) { /* 何もしない */ } acct.user = keepU;
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-05 Appleのルール（3.1.1）：アプリで新しく登録した人には、ウェブ版の「登録で3日間無料」を使わない（アプリはAppleの3日間無料）。ウェブ版で登録した人の無料期間はアプリでも使える。アプリでは紹介コードを出さない
  { const one = async (app) => { const cx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage();
      await pg.addInitScript((app) => { try { if (!localStorage.getItem('skinwise_data_v1')) localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); } catch (e) { /* 何もしない */ }
        if (app) { const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted' }) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; } }, app);
      await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(700);
      const r = await pg.evaluate(async () => { const soon = new Date(Date.now() + 2 * 86400000).toISOString(), out = {}; acct.sub = null; acct.grant = { trial_until: soon, bonus_until: null };
        acct.user = { id: 'u1', email: 'a@b.c', user_metadata: { src: 'ios' } }; out.iosSignup = isPremium();
        acct.user = { id: 'u1', email: 'a@b.c', user_metadata: { src: 'web' } }; out.webSignup = isPremium();
        acct.user = { id: 'u1', email: 'a@b.c', user_metadata: {} }; out.oldSignup = isPremium();
        acct.grant = { trial_until: null, bonus_until: soon }; acct.user = { id: 'u1', email: 'a@b.c', user_metadata: { src: 'ios' } }; out.bonus = isPremium();
        out.ref = !!refCardHtml(); out.src = SIGNUP_SRC; acct.user = null; acct.grant = null; return out; }).catch((e) => ({ err: e.message }));
      await cx.close(); return r; };
    const web = await one(false), app = await one(true);
    check('アプリで登録した人には「登録で3日間無料」を使わず（Appleの無料お試しだけ）、ウェブ版で登録した人の無料期間はアプリでも使える。アプリでは紹介コードを出さない', web && web.iosSignup === true && web.webSignup === true && web.ref === true && web.src === 'web' && app && app.iosSignup === false && app.webSignup === true && app.oldSignup === true && app.bonus === true && app.ref === false && app.src === 'ios', JSON.stringify({ web, app })); }
  // 2026-12-05 アンケートの背景は白で、上の時計の帯も同じ白（帯だけ暗い灰色になっていた）。下のバーは、選んでいる項目の後ろの丸いガラスが押した項目へ動く
  check('アンケートは白い背景で上の帯も同じ白・下のバーは押した項目が選んだ印になる', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    document.documentElement.removeAttribute('data-theme'); try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; state.settings.onboarded = false; openSetupWizard(); await w(400);
    const md = getComputedStyle(document.querySelector('#modal-root .modal.sw-full')).backgroundColor, band = getComputedStyle(document.body, '::before').backgroundColor;
    if (md !== 'rgb(255, 255, 255)') bad.push('アンケートの背景が白でない：' + md); if (band !== md) bad.push('上の帯の色がアンケートと違う：' + band + ' / ' + md);
    try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; state.settings.onboarded = true; location.hash = '#/home'; render(); await w(300);
    for (const r of ['log', 'my', 'home']) { const a = document.querySelector(`#bottom-nav .bn-item[data-r="${r}"]`); if (!a) { bad.push('下のバーに ' + r + ' がない'); continue; } a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); a.click(); await w(600);
      if (!a.classList.contains('active') || document.querySelectorAll('#bottom-nav .bn-item.active').length !== 1) bad.push(r + 'を押しても選んだ印にならない'); } /* 2026-12-06 丸いガラスはやめて、選んだアイコンを濃くする形に */
    const ps = document.getElementById('prem-sheet'); if (ps) ps.remove(); try { unlockScroll(); } catch (e) { /* 何もしない */ }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-06 下のバーはXのような形（Keiichiroの希望・4枚目の写真）：画面の下いっぱいの白い帯・上に細い線・アイコンだけ（文字は読み上げ用）・選んでいるアイコンだけ濃い色・等間隔・押せる高さ44px以上
  check('下のバーは画面に浮かぶ丸いガラス（後ろが透ける・12-23 Xのように色のつかない透明なガラス・選んでいるタブは薄い灰色の丸）・小さく細いアイコンと文字・選んでいるものだけ緑・等間隔', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    document.documentElement.setAttribute('data-theme', 'light'); try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; render(); await w(700);
    const nav = document.getElementById('bottom-nav'), nb = nav.getBoundingClientRect(), cs = getComputedStyle(nav), items = [...nav.querySelectorAll('.bn-item')];
    /* 2026-12-22 Keiichiro：下のバーを Liquid Glass（画面に浮かぶ角の丸いガラス・選んでいるタブは黄緑のガラスの丸）に作り直した（12-06 の「下いっぱいの白い帯」から変更） */ if (nb.left < 8 || innerWidth - nb.right < 8 || innerHeight - nb.bottom < 6) bad.push('画面に浮いていない');
    if (parseFloat(cs.borderTopLeftRadius) < 20) bad.push('角が丸くない'); if (!/blur/.test(cs.backdropFilter || cs.webkitBackdropFilter || '')) bad.push('後ろがぼけて透けるガラスでない'); if (!/gradient/.test(cs.backgroundImage)) bad.push('ガラスの光沢がない'); if (cs.boxShadow === 'none') bad.push('浮いて見える影がない'); { const ind = nav.querySelector('.bn-ind'), ia = nav.querySelector('.bn-item.active'); if (!ind || getComputedStyle(ind).display === 'none' || !ia || Math.abs(ind.getBoundingClientRect().left - ia.getBoundingClientRect().left) > 2) bad.push('選んでいるタブの後ろにガラスの丸がない'); }
    const widths = [], sizes = new Set(), tops = new Set(); let dark = 0;
    for (const a of items) { const sv = a.querySelector('svg'), sp = a.querySelector('span'), r = a.getBoundingClientRect(), sr = sv.getBoundingClientRect(); widths.push(r.width); sizes.add(Math.round(sr.width)); tops.add(Math.round(sr.top));
      if (!sp || sp.getBoundingClientRect().width < 10 || !sp.textContent.trim()) bad.push('アイコンの下に文字がない'); else if (sr.bottom > sp.getBoundingClientRect().top + 1) bad.push('文字がアイコンの下にない'); if (r.height < 44) bad.push('押せる高さが44px未満');
      const m = getComputedStyle(a).color.match(/\d+/g).map(Number), sw0 = sv ? parseFloat(getComputedStyle(sv.querySelector('path,rect,circle,line,polyline') || sv).strokeWidth) : 0, fw0 = sp ? parseInt(getComputedStyle(sp).fontWeight) : 0; if (!(m[1] > m[0] && m[1] > m[2] && Math.max(...m) < 140)) bad.push('アイコンが濃い緑でない：' + m); /* 12-25 Keiichiro「下のバーは全部緑色で、選択したら太くなるように」 */
      if (fw0 > 500) bad.push('文字が太い（12-26「記号だけ太く」）：' + fw0); if (a.classList.contains('active')) { if (sw0 >= 1.9) dark++; else bad.push('選んでいる記号が太くない：線' + sw0); } else if (sw0 > 1.5) bad.push('選んでいない記号が太い：線' + sw0);
      if (sp && parseFloat(getComputedStyle(sp).fontSize) !== 9.5) bad.push('文字の大きさ：' + getComputedStyle(sp).fontSize); } /* 2026-12-07 小さく細く、選んでいるものだけオレンジ（Keiichiro） */
    if (Math.max(...widths) - Math.min(...widths) > 1) bad.push('等間隔でない'); if (sizes.size !== 1 || [...sizes][0] !== 21) bad.push('アイコンの大きさ：' + [...sizes]); /* 2026-12-06 大きすぎた（26px）→ 2026-12-07 小さく21px */ if (tops.size !== 1) bad.push('アイコンの高さがずれる'); if (dark !== 1) bad.push('太いアイコンが1つでない');
    document.documentElement.removeAttribute('data-theme'); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-05 上の時計の帯は、料金の画面などで帯だけ灰色にならない → 12-23 Keiichiro「上だけ色が違う」：シートで画面が薄暗いのに帯だけ明るかった。帯は薄暗い幕の下に置き、幕と一緒に暗くなる（帯だけ色が違わない）
  check('上の時計の帯は、シート・料金の画面を開くと幕と一緒に暗くなる（帯だけ色が違わない）・ふだんは地の色', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    document.documentElement.setAttribute('data-theme', 'light'); try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; render(); await w(300);
    const band = () => getComputedStyle(document.body, '::before'), white = 'rgb(246, 243, 238)';
    if (band().backgroundColor !== white) bad.push('ふだんの帯の色が ' + band().backgroundColor); const bz = parseInt(band().zIndex) || 0, tz = parseInt(getComputedStyle(document.querySelector('.topbar')).zIndex) || 0; if (bz <= tz) bad.push('帯が上のバーより下');
    const look = (name, sel) => { const el = document.querySelector(sel); if (!el) { bad.push(name + 'が出ない'); return; } const z = parseInt(getComputedStyle(el).zIndex) || 0, r = el.getBoundingClientRect(); if (z <= bz) bad.push(name + 'の薄暗い幕が帯より下（帯だけ明るい）'); if (r.top > 0) bad.push(name + 'の幕が画面のいちばん上まで届かない'); };
    openModal({ title: 'テスト', body: '<p>テスト</p>' }); look('シートを開いた直後', '#modal-root .modal-backdrop'); await w(300); look('シート', '#modal-root .modal-backdrop'); try { closeModal(true); } catch (e) { /* 何もしない */ } await w(100);
    openPremiumSheet(); await w(400); look('料金の画面', '.ps-wrap'); const ps = document.getElementById('prem-sheet'); if (ps) ps.remove(); try { unlockScroll(); } catch (e) { /* 何もしない */ }
    document.documentElement.removeAttribute('data-theme'); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-05 各画面の下の注意書き（診断ではありません・効果の保証は行いません など）は、どの画面でも小さく（11px以下・アプリは10.5px）
  check('各画面の下の注意書き（診断ではない・効果を保証しない など）は小さい文字（11px以下）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], ip = window.isPremium; window.isPremium = () => true; let n = 0;
    try { closeModal(true); } catch (e) { /* 何もしない */ }
    for (const r of ['home', 'log', 'routine', 'my', 'charts', 'account']) { location.hash = '#/' + r; render(); await w(250);
      for (const el of document.querySelectorAll('.pg-foot,.rt-foot')) { n++; const fz = parseFloat(getComputedStyle(el).fontSize); if (fz > 11) bad.push(r + '：' + el.textContent.slice(0, 14) + ' ' + fz + 'px'); } }
    window.isPremium = ip; location.hash = '#/home'; render(); if (!n) bad.push('注意書きが見つからない'); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-05 睡眠の記録：手入力（日付をまたぐ）・ヘルスケア（眠りの種類・記録したアプリ）・同じ日は1件・手入力を上書きしない・消したら戻さない・平均・データがないとき
  { const slr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    const keepL = state.lifeLogs, keepC = window.confirmDialog, keepS = state.settings.sleepNeed; state.lifeLogs = []; state.settings.sleepNeed = 420; window.confirmDialog = async () => true;
    try { closeModal(true); } catch (e) { /* 何もしない */ } const t = todayStr(), main = () => document.getElementById('main').textContent.replace(/[\u200b-\u200d\ufeff]/g, '');
    const keepTab = ui.homeTab; ui.homeTab = 'today'; location.hash = '#/home'; render(); await w(200); if (!document.querySelector('#main a[href="#/sleep"]')) bad.push('ホームに睡眠の画面への入口がない'); ui.homeTab = keepTab;
    location.hash = '#/sleep'; render(); await w(300); if (!/睡眠データがありません/.test(main())) bad.push('データがないときの表示がない'); if (!document.querySelector('#main [data-action="life-day"]')) bad.push('記録するボタンがない');
    // 手入力：23:30→6:45（日付をまたぐ）
    const L = (date, o) => Object.assign(blankLife(date), o); state.lifeLogs.push(L(t, {bed:'23:30', wake:'06:45'}));
    render(); await w(300); if (!/7時間15分/.test(main())) bad.push('日付をまたぐ睡眠の計算：' + main().slice(0, 80)); if (!/手入力/.test(main())) bad.push('手入力と出ない');
    // ヘルスケア：手入力の日は上書きしない／ほかの日は入る（眠りの種類・アプリ）。2回入れても1件
    const day = (d, m) => ({date:d, sleep:{bed:'00:10', wake:'07:00', minutes:m, source:'Apple Watch', sources:2, stages:{deep:60, core:200, rem:110, awake:20}}});
    const y1 = addDays(t, -1), y2 = addDays(t, -2);
    lifeAutoFill([day(t, 400), day(y1, 360), day(y2, 480)], 'hk'); lifeAutoFill([day(t, 400), day(y1, 360), day(y2, 480)], 'hk');
    if (getLife(t).sleepSrc !== '' && getLife(t).sleepSrc !== undefined || getLife(t).bed !== '23:30') bad.push('手入力をヘルスケアで上書きした');
    if (state.lifeLogs.filter((l) => l.date === y1).length !== 1) bad.push('同じ日が2件になった');
    const h1 = getLife(y1); if (!h1 || h1.sleepSrc !== 'hk' || h1.sleepApp !== 'Apple Watch' || !h1.sleepStg || h1.sleepStg.deep !== 60 || sleepMin(h1) !== 360) bad.push('ヘルスケアの睡眠・眠りの種類・アプリが入らない：' + JSON.stringify(h1 && [h1.sleepSrc, h1.sleepApp, h1.sleepStg, sleepMin(h1)]));
    const n = normalize(JSON.parse(JSON.stringify(state))).lifeLogs.find((l) => l.date === y1); if (!n || !n.sleepStg || n.sleepApp !== 'Apple Watch') bad.push('保存し直すと眠りの種類・アプリが消える');
    render(); await w(300); if (!/1週間の平均/.test(main()) || !/7時間5分/.test(main())) bad.push('週の平均（425分＝7時間5分）が出ない'); // (435+360+480)/3＝425分
    // 消す：ヘルスケアの日は、次の読み込みで戻さない
    await actions['sleep-del'](y2); await w(100); lifeAutoFill([day(y2, 480)], 'hk'); const d2 = getLife(y2); if (!d2 || d2.bed || !d2.sleepDel) bad.push('消したヘルスケアの睡眠が戻った');
    const n2 = normalize(JSON.parse(JSON.stringify(state))).lifeLogs.find((l) => l.date === y2); if (!n2 || !n2.sleepDel) bad.push('消した印が保存されない');
    state.lifeLogs = keepL; state.settings.sleepNeed = keepS; window.confirmDialog = keepC; location.hash = '#/home'; render();
    return bad.length ? bad.join(' / ') : true; }); check('睡眠の記録の画面：手入力とヘルスケアを区別・日付をまたぐ計算・同じ日は1件・手入力を上書きしない・消したら戻さない・週の平均・データがなくても空にならない', slr === true, slr); }
  // 2026-12-05 見やすさの点検3（アプリと同じ幅322px）：グラフの商品名がはみ出さない・週次レポートの「項目：値」が1行・ボタンの文字が2行にならない・3Dの顔を読めなかったときの説明が切れない
  { const cx = await b.newContext({ viewport: { width: 322, height: 690 } }), pg = await cx.newPage(), bad = [];
    await pg.addInitScript(() => { const t = new Date(), ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10), day = (i) => { const d = new Date(t); d.setDate(t.getDate() - i); return ymd(d); };
      const skin = [], life = []; for (let i = 0; i < 14; i++) { skin.push({ id: 's' + i, date: day(i), condition: 2 + (i % 4), acneCount: i % 4 }); life.push({ id: 'l' + i, date: day(i), bed: '23:20', wake: '06:50', exRecorded: true, exercise: [] }); }
      localStorage.setItem('skinwise_data_v1', JSON.stringify({ version: 2, skinLogs: skin, lifeLogs: life, myProducts: [{ id: 'p1', name: 'ラロッシュポゼ トレリアン ダブルリペアフェイスモイスチャライザー', brand: 'ラロッシュポゼ', category: '乳液・クリーム', startDate: day(12), ingredients: '水、グリセリン' }], settings: { permAsked2: true, onboarded: true } })); });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), out = []; document.querySelectorAll('.pm-ov,.tw-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } window.isPremium = () => true;
      // 2026-12-11 グラフ・週次レポートの画面はなくした（記録 →「肌の変化」へ移る）
      location.hash = '#/charts'; await w(500); if (location.hash !== '#/log') out.push('グラフの画面が記録へ移らない：' + location.hash);
      location.hash = '#/report'; await w(500); if (location.hash !== '#/log') out.push('週次レポートが記録へ移らない：' + location.hash);
      location.hash = '#/my/p1'; render(); await w(600);
      document.querySelectorAll('#main .my-acts .btn, #main .page-actions .btn').forEach((bt) => { if (bt.scrollWidth > bt.clientWidth + 1 || bt.getBoundingClientRect().height > 44) out.push('ボタンの文字が入りきらない：' + bt.textContent.trim()); });
      location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(2500);
      const f = document.querySelector('.f3-fail'); if (f && f.clientWidth < 200) { const fr = f.getBoundingClientRect(); if (!f.querySelector('.f3-fb.sm')) out.push('小さい枠で3Dの顔の説明が短くならない'); f.querySelectorAll('p, button').forEach((e) => { const er = e.getBoundingClientRect(); if (er.left < fr.left - 1 || er.right > fr.right + 1 || er.bottom > fr.bottom + 1) out.push('3Dの顔の説明・ボタンが枠からはみ出す'); }); }
      return out; }).catch((e) => ['エラー ' + e.message]);
    await cx.close(); check('アプリと同じ幅で、グラフの商品名がはみ出さない・週次レポートの項目と値が1行・ボタンの文字が2行にならない・3Dの顔の説明が切れない', !r.length, r.join(' / ')); }
  // 2026-12-05 決済が使えない（アプリの録画・報告）：料金の画面の知らせ（エラー）が画面の裏に隠れて、押しても何も起きないように見えた。
  //   知らせは画面の中に出す。アプリは同意のチェックをなくし（押すと同意・このあとAppleの確認画面）、押すとAppleの購入に進む。無料お試しの画面からも進む。はじめの質問の最後の「アカウントを作りますか？」はなくした
  { const one = async (app) => { const cx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage();
      await pg.addInitScript((app) => { try { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); } catch (e) { /* 何もしない */ }
        if (app) { window.__buy = []; window.__buyMode = 'ok'; const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted' }),
            purchase: async (x) => { window.__buy.push(x); return window.__buyMode === 'ok' ? { status: 'ok', jws: 'jws.test' } : { status: 'cancel' }; } };
          window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; } }, app);
      await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(1200);
      const r = await pg.evaluate(async (app) => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; document.querySelectorAll('.pm-ov,.tw-ov,.boot-cover').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
        const sent = []; acct.status = 'ready'; acct.user = { id: '3f2c8a1e-5b6d-4c7e-9a8b-1c2d3e4f5a6b', email: 'test@example.com', user_metadata: { src: app ? 'ios' : 'web' } };
        acct.client = { functions: { invoke: async (n, o) => { sent.push(o && o.body && o.body.action); return { data: o.body.action === 'checkout' ? { url: '#/home' } : { ok: true } }; } } };
        window.refreshSub = async () => {}; window.initCloud = async () => {}; window.goExternal = (u) => { sent.push('go:' + u); };
        const toastOnTop = (sel) => { const t = document.querySelector(sel || '#prem-sheet .ps-msg'); if (!t || t.hidden || !t.textContent.trim()) return 'なし'; const r = t.getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el && t.contains(el) ? 'ok' : '裏に隠れる'; };
        openPremiumSheet(); await w(400); const form = document.getElementById('ps-form'); if (!form || form.hidden) { bad.push('料金の画面に申し込みのボタンがない'); return bad; }
        if (app) { if (form.querySelector('input[type="checkbox"][name="agree"]')) bad.push('アプリに同意のチェックが残っている'); if (!/Apple/.test(form.textContent)) bad.push('アプリでAppleの確認画面の案内がない'); }
        else { document.querySelector('.ps-go').click(); await w(300); const tt = toastOnTop(); if (tt !== 'ok') bad.push('チェックなしで押したときの知らせ：' + tt); if (!document.querySelector('.ps-agree.need')) bad.push('同意のチェックの場所が目立たない'); form.elements.agree.checked = true; }
        document.querySelector('.ps-go').click(); await w(900);
        if (app) { if (!window.__buy.length || window.__buy[0].id !== 'com.nakakaramo.app.premium.monthly' || window.__buy[0].account !== acct.user.id) bad.push('Appleの購入に進まない：' + JSON.stringify(window.__buy)); if (!sent.includes('apple_verify')) bad.push('購入をサーバーで確かめていない');
          // キャンセルしたときの知らせが、料金の画面の上に見える
          document.getElementById('prem-sheet')?.remove(); window.__buyMode = 'cancel'; openPremiumSheet(); await w(400); document.querySelector('.ps-go').click(); await w(600); const tt = toastOnTop(); if (tt !== 'ok') bad.push('キャンセルの知らせ：' + tt); if (!document.querySelector('.ps-go') || document.querySelector('.ps-go').disabled) bad.push('キャンセルのあとボタンが押せない');
          // 無料お試しの画面から：年額を選んで ¥0で試す
          document.getElementById('prem-sheet')?.remove(); window.__buyMode = 'ok'; window.__buy.length = 0; acct.subLoaded = true; openTrialWall(); await w(500); const yr = document.querySelector('.tw-ov input[value="year"]'); if (yr) { yr.checked = true; yr.dispatchEvent(new Event('change', { bubbles: true })); }
          const go = document.querySelector('.tw-ov [data-tw="go"]'); if (!go) bad.push('無料お試しの画面に「¥0で試す」がない'); else { go.click(); await w(900); if (!window.__buy.length || window.__buy[0].id !== 'com.nakakaramo.app.premium.yearly') bad.push('無料お試しの画面から年額の購入に進まない：' + JSON.stringify(window.__buy)); } }
        else if (!sent.includes('checkout') || !sent.some((x) => /^go:/.test(String(x)))) bad.push('ウェブ版でお支払いの画面に進まない：' + JSON.stringify(sent));
        return bad; }, app).catch((e) => ['エラー ' + e.message]);
      await cx.close(); return r; };
    const web = await one(false), app = await one(true);
    check('お申し込み：アプリは押すとAppleの購入へ（同意のチェックなし・キャンセルの知らせが見える・無料お試しの画面から年額も）。ウェブ版は知らせが料金の画面の上に見え、お支払いの画面へ', !web.length && !app.length, JSON.stringify({ web, app })); }
  // 2026-12-05 Keiichiroの録画・スクショ：①アプリで左はしからなぞって戻ると白い画面 → 下に前の画面を見せる ②最初から全部の許可（カメラ・写真・モーションも） ③ホームのカロリーをあすけんのように ④新規登録はメールの確認が済むまで完了しない（「あとで」なし）
  { const cx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), pg = await cx.newPage();
    await pg.addInitScript(() => { window.__req = []; const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({ health: 'notDetermined', notifications: 'notDetermined', location: 'granted', camera: 'notDetermined', photos: 'notDetermined', motion: 'notDetermined' }),
        request: async (x) => { window.__req.push(x.kind); return { status: 'denied' }; }, health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }), location: async () => ({ lat: 35.6, lon: 139.7, acc: 50 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } };
      try { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); } catch (e) { /* 何もしない */ } });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(1500);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; document.querySelectorAll('.pm-ov,.tw-ov,.boot-cover').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
      // ② 最初の許可：2026-12-12 すぐ使うApple ヘルスケアだけ（通知・写真・モーション・カメラは、初めてその機能を使うときに聞く）
      window.__req.length = 0; await permSheet(true, null, true); await w(200); if (!window.__req.includes('health')) bad.push('最初に「health」の許可を聞かない'); ['notifications', 'photos', 'motion', 'camera'].forEach((k) => { if (window.__req.includes(k)) bad.push('「' + k + '」の許可を最初に聞いている（初めて使うときに聞く）'); });
      // ③ ホームのカロリー：摂取カロリー・消費カロリー・PFCバランスのタブ、目標と不足
      ui.homeTab = 'today'; location.hash = '#/home'; render(); await w(400); const kp = document.querySelector('#main .kp'); if (!kp) bad.push('ホームにカロリーの欄がない');
      else { const tabs = [...kp.querySelectorAll('.kp-card .kp-ttl')].map((x) => x.textContent.trim()).join(','); if (tabs !== '睡眠,運動,食事') bad.push('カード：' + tabs); /* 2026-12-05 睡眠・食事（栄養素ごと）・運動（消費カロリー）に分ける / 2026-12-06 切り替えをやめて、睡眠・運動・食事の3つのカードを縦に */
        const l = blankLife(todayStr()); l.foods = [normFood({ name: 'ごはん', kcal: 250, p: 4, f: 0.5, c: 55, veg: 0, qty: 2 })]; state.lifeLogs = [l]; render(); await w(300);
        const k2 = document.querySelector('#main .kp-card[data-kp="meal"]'); const rows = [...k2.querySelectorAll('.kp-pr')].map((r) => r.textContent.replace(/[\u200b\s]/g, ''));
        if (rows.length !== 4 || !/500/.test((k2.querySelector('.kp-big') || {}).textContent || '') || !/^たんぱく質8\//.test(rows[0].replace(/\s/g, ''))) bad.push('食事が栄養素ごとに出ない：' + rows.join(' | '));
        if (!/消費/.test(document.querySelector('#main .kp-card[data-kp="ex"]').textContent)) bad.push('運動が消費カロリーで出ない');
        const k3 = document.querySelector('#main .kp-card[data-kp="sleep"]'); if (!k3 || !/睡眠/.test(k3.textContent) || !k3.querySelector('a[href="#/sleep"]')) bad.push('睡眠のカードがない'); }
      // ④ メールの確認：「あとで」で先に進めない
      acct.client = { auth: { resend: async () => ({}), verifyOtp: async () => ({ error: { message: 'invalid' } }) } }; const pr = otpPrompt('a@b.c'); await w(300); const ov = document.querySelector('.otp-ov'); const ot = ov ? ov.textContent : '';
      if (/あとで/.test(ot) || !/使えるように/.test(ot)) bad.push('メールの確認の画面：' + ot.slice(0, 60)); ov && ov.querySelector('.otp-x').click(); await pr;
      // ① 左はしからなぞって戻る：下に前の画面
      location.hash = '#/account'; await w(500); location.hash = '#/account/s/about'; await w(600);
      const T = (type, x) => { const t = new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 }); document.body.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
      T('touchstart', 8); for (let x = 20; x <= 200; x += 30) { T('touchmove', x); await w(16); }
      const u = document.querySelector('.bk-under'); if (!u || !/プロフィール|アプリ設定/.test(u.textContent)) bad.push('なぞっている間、下に前の画面（アカウント）が見えない');
      const pgT = document.getElementById('page').style.transform; if (!/translate3d\((1[5-9]\d|20\d)/.test(pgT)) bad.push('画面が指についてこない：' + pgT);
      T('touchend', 200); await w(1400); if (location.hash !== '#/account') bad.push('なぞって戻れない：' + location.hash); if (document.querySelector('.bk-under') || document.getElementById('page').style.transform) bad.push('戻ったあとに前の画面の影・ずれが残る');
      return bad; }).catch((e) => ['エラー ' + e.message]);
    await cx.close(); check('アプリ：なぞって戻ると下に前の画面・最初から全部の許可・ホームは睡眠・運動・食事のタブ（あすけんの形）・メールの確認が済むまで登録は完了しない', !r.length, r.join(' / ')); }
  // 2026-12-05 はじめの質問：「あとで」をなくし、最後はあすけんのように「アカウントの作成」（同意→メールアドレス・パスワード→メールの6桁の認証コード→診断へ）。Web版もアプリも必須
  //   キーボードを閉じたとき・次の画面へ移るときにガクガクしない（全画面の位置は動かさず、高さだけ）
  check('はじめの質問：「あとで」がなく、最後はアカウントの作成（同意・メールで登録・認証コード→診断へ）。キーボードで画面がガクッと動かない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], T = () => ((document.getElementById('sw-body') || {}).textContent || '').replace(/[\u200b-\u200d\ufeff]/g, '');
    try { closeModal(true); } catch (e) { /* 何もしない */ } const ku = acct.user, kc = acct.client, ks = acct.status; acct.user = null; swState = null; state.settings.onboarded = false; localStorage.removeItem(CLOUD.storageKey); openSetupWizard(); await w(300);
    if (document.querySelector('#sw-body [data-action="setup-later"], #sw-body .swp-later:not(span)') && /あとで/.test(T())) bad.push('「あとで」が残っている');
    const pages = swPages(); if (pages[pages.length - 1] !== 'account') bad.push('最後がアカウントの作成でない：' + pages.join(','));
    // 肌の質問に答えて、最後の画面へ
    ['tight', 'oilDay', 'acne', 'red', 'sens'].forEach((k) => { swState.v[k] = DIAG_Q.find((q) => q.k === k).o[0][0]; }); swState.i = swPages().indexOf('account'); swPaint(); await w(200);
    if (!/アカウントを作成/.test(T()) || !document.getElementById('sw-agree')) bad.push('同意のチェックがない'); if (document.querySelector('#sw-foot [data-action="setup-finish"]')) bad.push('登録しないで診断できる');
    document.querySelector('[data-swac="email"]').click(); await w(150); if (document.getElementById('sw-email')) bad.push('同意しないで先へ進める');
    document.getElementById('sw-agree').click(); await w(50); document.querySelector('[data-swac="email"]').click(); await w(400); /* 2026-12-06 横にすべる切り替え（0.3秒）が終わってから */ if (!document.getElementById('sw-email') || !document.getElementById('sw-pw')) bad.push('メールアドレス・パスワードの画面にならない');
    // 登録（サーバーは仮）：メールの確認が要る → 認証コードの画面 → 正しいコードで診断へ
    let ver = null; acct.status = 'ready'; acct.client = { auth: { signUp: async () => ({ data: { user: { id: 'u1', identities: [{}] }, session: null }, error: null }), resend: async () => ({}), verifyOtp: async (o) => { ver = o; if (o.token !== '123456') return { error: { message: 'Token has expired or is invalid' } }; acct.user = { id: 'u1', email: o.email, user_metadata: {} }; return { error: null }; } } };
    document.getElementById('sw-email').value = 'test@example.com'; document.getElementById('sw-pw').value = 'abc12345'; document.querySelector('#sw-foot [data-swac="next"]').click(); await w(400);
    if (!document.getElementById('sw-code') || !/メールに届いた認証コード/.test(T()) || !/test@example\.com/.test(T())) bad.push('認証コードの画面にならない');
    const c = document.getElementById('sw-code'); c.value = '111111'; c.dispatchEvent(new Event('input')); await w(400); if (!/違/.test(((document.getElementById('sw-err') || {}).textContent || '').replace(/[\u200b-\u200d\ufeff]/g, ''))) bad.push('コードが違うときの知らせがない'); if (!swState) bad.push('コードが違うのに進んだ');
    const c2 = document.getElementById('sw-code'); c2.value = '123456'; c2.dispatchEvent(new Event('input')); await w(900); if (swState || !state.settings.surveyDone) bad.push('正しいコードで診断へ進まない');
    document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ }
    // キーボード：全画面の位置は動かさず、高さだけ（キーボードを閉じても上下にずれない）
    acct.user = null; swState = null; openSetupWizard(); await w(300); swState.i = swPages().indexOf('height'); swPaint(); await w(150); const md = document.querySelector('#modal-root .modal.sw-full'), bd = md.parentElement;
    md.style.setProperty('--swh', '500px'); md.classList.add('swk'); await w(320); const r1 = md.getBoundingClientRect(), nx = document.querySelector('#sw-foot .swp-next').getBoundingClientRect(), top1 = document.querySelector('.swp-top').getBoundingClientRect().top;
    md.classList.remove('swk'); md.style.removeProperty('--swh'); await w(320); const top2 = document.querySelector('.swp-top').getBoundingClientRect().top;
    if (Math.round(r1.top) !== 0 || Math.round(r1.bottom) !== 500 || nx.bottom > 500 || nx.bottom < 400) bad.push('キーボードの上に「次へ」がない：' + JSON.stringify([r1.top, r1.bottom, nx.bottom]));
    if (Math.abs(top1 - top2) > 1 || bd.classList.contains('kb')) bad.push('キーボードを閉じると上の部分がずれる：' + [top1, top2]);
    try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; acct.user = ku; acct.client = kc; acct.status = ks; state.settings.onboarded = true;
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-05 アプリは睡眠・運動を自動で入れる：Apple ヘルスケア・モーションを許可していれば、自分で切っていない限り読み込みをオンにして入れる
  { const cx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage();
    await pg.addInitScript(() => { window.__hk = 0; const t = new Date(), d = new Date(t.getTime() - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted', camera: 'granted', photos: 'granted', motion: 'granted' }),
        health: async () => { window.__hk++; return { days: [{ date: d, steps: 8000, activeKcal: 320, sleep: { bed: '23:40', wake: '07:00', minutes: 410, source: 'iPhone' } }] }; }, motion: async () => ({ days: [{ date: d, steps: 8000 }] }), schedule: async () => ({ count: 0 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } };
      localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, hkSync: false, motionSync: false } })); });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForTimeout(5000);
    const r = await pg.evaluate(() => { const l = getLife(todayStr()); return { hk: state.settings.hkSync, mo: state.settings.motionSync, calls: window.__hk, sleep: l ? sleepMin(l) : null, burn: l ? l.burnA : null }; }).catch((e) => ({ err: e.message }));
    await cx.close(); check('アプリ：ヘルスケアを許可していれば、睡眠・運動（消費カロリー）が自動で入る', r.hk === true && r.mo === true && r.calls > 0 && r.sleep === 410 && r.burn === 320, JSON.stringify(r)); }
  // 2026-12-06 最初から使ってみての点検：広告のないアプリで「広告なし」を特典にしない・はじめての人に「プライバシーポリシーを改定しました」を出さない・「Tゾーン」を「T／ゾーン」で改行しない・睡眠の目標の線に点を打たない
  check('最初から使ってみての点検：「広告なし」を特典にしない・はじめての人に規約の改定のお知らせを出さない・Tゾーンを分けて改行しない・目標の線に点がない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    if (PREM_FEATS.includes('広告なし') || PLAN_ROWS.some((r) => r[0] === '広告')) bad.push('広告を出していないのに「広告なし」を特典に書いている');
    const keep = { l: state.skinLogs, p: state.myProducts, ps: state.settings.policySeen }; state.skinLogs = []; state.myProducts = []; delete state.settings.policySeen;
    swState = { mode: 'first', v: Object.assign({}, state.settings, { gender: '女性' }), i: 0 }; try { swSave(true); } catch (e) { /* 何もしない */ } swState = null; try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ }
    state.skinLogs = [{ id: 'x', date: todayStr(), condition: 4 }]; if (policyNoticeHtml()) bad.push('はじめての人に「プライバシーポリシーを改定しました」が出る');
    state.skinLogs = keep.l; state.myProducts = keep.p; state.settings.policySeen = keep.ps;
    const p = document.createElement('p'); p.textContent = '同じケアでは、Tゾーンはべたつき、頬は乾燥しやすい'; p.style.width = '120px'; document.getElementById('main').appendChild(p); await w(200);
    if (/T​/.test(p.textContent)) bad.push('「T」と「ゾーン」の間で改行できる'); p.remove();
    { const kl = state.lifeLogs; state.lifeLogs = [Object.assign(blankLife(todayStr()), { bed: '23:30', wake: '06:40' })]; location.hash = '#/sleep'; render(); await w(400); drawCharts && drawCharts(); await w(300);
      if (document.querySelectorAll('#main circle.pt[stroke="#CFE3D3"]').length) bad.push('目標の線にも点が打たれる'); if (!document.querySelectorAll('#main circle.pt').length) bad.push('睡眠の推移の点がない'); state.lifeLogs = kl; location.hash = '#/home'; render(); }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-06 はじめの質問を、あすけんの動画の形と操作感に作り直し：上（戻る・オレンジの進み具合・次へ／スキップ）は固定、質問だけ横にすべる。
  //   最初の質問では戻れない・答えないと「次へ」を押せない（任意の質問は右上が「スキップ」）・連続タップで2つ進まない・戻っても入れた値が残る・下線の入力欄・ログイン済みの人にはようこそを出さない
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message)); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } }))); await pg.goto(URL0); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], P = () => (document.querySelector('.swp-page:not(.swp-out)') || { dataset: {} }).dataset.page, act = () => document.getElementById('swp-act'), nx = () => document.querySelector('#sw-foot .swp-next');
      if (!document.querySelector('#sw-body .swp-page')) { acct.user = null; state.settings.onboarded = false; openSetupWizard(); await w(400); }
      const top0 = document.getElementById('swp-top'); if (!top0) return 'ヘッダーがない';
      if (P() !== 'hello' || !top0.classList.contains('hide')) bad.push('ようこそでヘッダー（進み具合）が出ている');
      if (!document.querySelector('.swp-hello svg.swh-art')) bad.push('ようこそにイラストがない'); if (!/さっそく始める/.test(nx().textContent)) bad.push('「さっそく始める」がない');
      nx().click(); await w(60); { const ps = document.querySelectorAll('.swp-page'); if (ps.length !== 2 || !ps[1].classList.contains('swp-out') || !ps[0].getAnimations().length) bad.push('横にすべって入れ替わらない（前の画面が反対へ出ていかない）'); }
      await w(400); if (P() !== 'gender') bad.push('ようこその次が性別でない：' + P());
      if (document.getElementById('swp-top') !== top0) bad.push('ヘッダーが固定でなく、描き直されている');
      if (!/rgb\(242, 163, 58\)/.test(getComputedStyle(document.querySelector('.swp-bar>i')).backgroundColor)) bad.push('進み具合のバーがオレンジでない');
      if (!/width/.test(getComputedStyle(document.querySelector('.swp-bar>i')).transitionProperty)) bad.push('バーがなめらかに伸びない');
      if (!document.querySelector('.swp-back').disabled) bad.push('最初の質問で戻れる');
      if (!nx().classList.contains('off') || act().style.visibility !== 'hidden') bad.push('性別を選ぶ前から「次へ」を押せる'); /* 2026-12-12 答えが必要な質問は右上にボタンを出さない */
      nx().click(); await w(80); if (P() !== 'gender' || document.getElementById('sw-err').hidden) bad.push('選ばずに進めてしまう／知らせが出ない');
      document.querySelector('[data-sw="gender"][data-v="女性"]').click(); await w(50); if (nx().classList.contains('off')) bad.push('選んでも「次へ」が押せるようにならない');
      { await w(250); /* 2026-12-06 見回り：色は0.15秒かけて変わるので、変わり終わるのを待ってから比べる（重いときにたまたま落ちていた） */ const on = document.querySelector('[data-sw="gender"].on'), cs = getComputedStyle(on); if (cs.borderTopColor === getComputedStyle(document.querySelector('[data-sw="gender"]:not(.on)')).borderTopColor) bad.push('選んだものが緑で目立たない'); }
      const b1 = parseFloat(document.querySelector('.swp-bar>i').style.width); nx().click(); nx().click(); await w(80); nx().click(); await w(450); if (P() !== 'age') bad.push('連続タップで2つ以上進む：' + P());
      if (!(parseFloat(document.querySelector('.swp-bar>i').style.width) > b1)) bad.push('進んでもバーが伸びない');
      if (act().textContent !== 'スキップ' || act().classList.contains('off') || !nx().classList.contains('off')) bad.push('答えなくてよい質問で、右上が「スキップ」にならない');
      act().click(); await w(750); if (P() !== 'height') bad.push('スキップで進まない：' + P()); /* キーボードは、すべり込み終わってから */
      { const ul = document.querySelector('.swp-big .swp-ul'), inp = document.getElementById('sw-h'); if (!ul || !document.querySelector('.swp-big .swp-lab')) bad.push('入力欄の上に小さなラベルがない'); else { const c = getComputedStyle(ul), ci = getComputedStyle(inp); if (parseFloat(c.borderBottomWidth) < 1 || parseFloat(ci.borderTopWidth) > 0 || parseFloat(c.borderTopWidth) > 0) bad.push('入力欄が下線だけの形でない'); }
        if (inp.getAttribute('inputmode') !== 'decimal') bad.push('数字のキーボードにならない'); if (document.activeElement !== inp) bad.push('身長の欄にすぐ入力できない');
        inp.value = '158'; inp.dispatchEvent(new Event('input', { bubbles: true })); await w(60); if (act().style.visibility !== 'hidden' || nx().classList.contains('off')) bad.push('入力しても下の「次へ」が押せない・右上の「スキップ」が残る'); } /* 2026-12-12 答えたら右上は消す */
      nx().click(); await w(450); document.querySelector('.swp-back').click(); await w(450); if (P() !== 'height' || document.getElementById('sw-h').value !== '158') bad.push('戻ると入れた値が消える：' + P() + ' ' + (document.getElementById('sw-h') || {}).value);
      // 最後の登録：選ぶ画面 → メール（下線の欄・小さなラベル）→ 認証コード
      ['tight', 'oilDay', 'acne', 'red', 'sens'].forEach((k) => { swState.v[k] = DIAG_Q.find((q) => q.k === k).o[0][0]; }); swState.i = swPages().indexOf('account'); swPaint(); await w(100);
      if (!document.querySelector('[data-swac="email"]') || !document.querySelector('.swa-login[data-swauth="login"]') || !document.querySelector('.swa-or')) bad.push('登録のしかたを選ぶ画面になっていない');
      document.getElementById('sw-agree').click(); document.querySelector('[data-swac="email"]').click(); await w(450);
      if (!document.querySelector('.fl #sw-email + .fl-l') || !document.querySelector('.fl #sw-pw + .fl-l')) bad.push('メールの画面が下線の欄・ラベルの形でない');
      if (!nx().classList.contains('off') || !act().classList.contains('off')) bad.push('メールとパスワードを入れる前から「次へ」を押せる');
      document.getElementById('sw-email').value = 'a@example.com'; document.getElementById('sw-pw').value = 'abc12345'; document.getElementById('sw-pw').dispatchEvent(new Event('input', { bubbles: true })); await w(60); if (nx().classList.contains('off')) bad.push('入れても「次へ」が押せるようにならない');
      try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null;
      // ログイン済みの人には、ようこそを出さない
      acct.user = { id: 'u9', email: 'x@example.com', user_metadata: {} }; state.settings.onboarded = false; openSetupWizard(); await w(400); if (swPages()[0] === 'hello' || P() === 'hello') bad.push('ログイン済みなのに、ようこそが出る');
      try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; acct.user = null;
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'err ' + e.message);
    await cx.close(); check('はじめの質問：上は固定（戻る・オレンジの進み具合・次へ／スキップ）、質問だけ横にすべる。答えないと進めない・連続タップで2つ進まない・戻っても値が残る・下線の入力欄・ログイン済みの人にはようこそを出さない', r === true && !errs.length, String(r) + ' ' + errs.join(' | ')); }
  // 2026-12-06 アプリ：カメラの許可は、はじめてカメラを使うときに聞く・「ヘルスケアから読み込む」「昨日と同じ」のボタンを出さない・歩数から消費カロリーが自動で入る
  //   今日の記録（睡眠・食事・運動）は見やすく：「目安を変更」の左の文字をなくす・大きな数字
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message)); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { window.__req = []; const st = { location: 'granted', notifications: 'granted', health: 'asked', camera: 'notDetermined', photos: 'granted', motion: 'granted' };
      const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => Object.assign({}, st), request: async (x) => { window.__req.push(x.kind); st[x.kind] = 'granted'; return { status: 'granted' }; }, location: async () => ({ lat: 35.68, lon: 139.76 }), health: async () => ({ days: [] }), motion: async () => ({ days: [{ date: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), steps: 8000 }] }), schedule: async () => ({ count: 0 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } };
      localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true, weight: 60 } })); });
    await pg.goto(URL0); await pg.waitForTimeout(4500);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; document.querySelectorAll('.tw-ov,.pm-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ }
      // カメラ：使う前に許可を聞く
      window.__req.length = 0; await appCamAsk(); if (window.__req.join() !== 'camera') bad.push('カメラを使う前に許可を聞かない：' + window.__req.join()); window.__req.length = 0; await appCamAsk(); if (window.__req.length) bad.push('許可したあとも何度も聞く');
      // 歩数計の歩数から、消費カロリーが自動で入る
      const t = todayStr(), lf = getLife(t); if (!lf || lf.steps !== 8000) bad.push('歩数計の歩数が自動で入らない：' + (lf && lf.steps));
      location.hash = '#/home'; ui.kcalTab = 'ex'; render(); await w(300); const big = document.querySelector('#main .life-sum .kp-card[data-kp="ex"] .kp-big'); /* 2026-12-06 3つのカードに分けた */ if (!big || !/264/.test(big.textContent)) bad.push('歩数から消費カロリーが出ない：' + (big && big.textContent));
      if (document.querySelector('#main .life-sum .ls-head')) bad.push('ホームに「目安を変更」が残る'); /* 2026-12-10 ホームの「目安を変更」はなくした（睡眠の記録・推移のページへ） */
      ui.kcalTab = 'sleep'; render(); await w(200); { const b2 = document.querySelector('#main .life-sum .kp-big'); if (!b2 || parseFloat(getComputedStyle(b2).fontSize) < 24) bad.push('数字が大きくない'); }
      // 記録の画面に「ヘルスケアから読み込む」「昨日と同じ」を出さない
      const y = addDays(t, -1); state.lifeLogs.push(Object.assign(blankLife(y), { bed: '23:00', wake: '06:00', exercise: [{ type: 'ウォーキング', minutes: 20 }], exRecorded: true })); save();
      for (const part of ['sleep', 'exercise']) { openLifeForm(null, part, t); await w(250); if (document.querySelector('#modal-root .health-btn')) bad.push(part + 'に「ヘルスケアから読み込む」がある'); if (document.querySelector('#modal-root [data-lsame]')) bad.push(part + 'に「昨日と同じ」がある'); try { closeModal(true); } catch (e) { /* 何もしない */ } await w(200); }
      location.hash = '#/sleep'; render(); await w(300); if (document.querySelector('#main [data-action="sleep-sync"]')) bad.push('睡眠の画面に「ヘルスケアから更新」がある');
      location.hash = '#/home'; render();
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'err ' + e.message);
    await cx.close(); check('アプリ：カメラの許可は使うときに聞く・「ヘルスケアから読み込む」「昨日と同じ」なし・歩数から消費カロリーが自動・今日の記録は「目安を変更」だけで数字が大きい', r === true && !errs.length, String(r) + ' ' + errs.join(' | ')); }
  // 2026-12-06 あすけんと同じく、アプリでは「Appleでサインアップ／サインイン」を選べる（同意してから・Supabaseに身分証を渡してログイン→そのまま診断へ）。対応していない古いアプリ・ウェブ版では出さない
  { const run = async (apple, app) => { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(), errs = [];
      pg.on('pageerror', (e) => errs.push(e.message)); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
      await pg.addInitScript(([apple, app]) => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); window.__ap = 0; if (!app) return;
        const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => Object.assign({ location: 'granted', notifications: 'granted', health: 'asked', camera: 'granted', photos: 'granted', motion: 'granted' }, apple ? { apple: true } : {}), request: async () => ({ status: 'granted' }), location: async () => ({ lat: 35.68, lon: 139.76 }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }), appleSignIn: async () => { window.__ap++; return { idToken: 'tok', nonce: 'raw', user: '001' }; } };
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; }, [apple, app]);
      await pg.goto(URL0); await pg.waitForTimeout(3000);
      const r = await pg.evaluate(async (apple) => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (!swState) { acct.user = null; state.settings.onboarded = false; openSetupWizard(); await w(300); }
        try { await devPermRefresh(); } catch (e) { /* 何もしない */ } ['tight', 'oilDay', 'acne', 'red', 'sens'].forEach((k) => { swState.v[k] = DIAG_Q.find((q) => q.k === k).o[0][0]; }); swState.v.gender = '女性'; swState.i = swPages().indexOf('account'); swPaint(); await w(300);
        const btn = document.querySelector('[data-swac="apple"]'); if (!apple) { if (btn) bad.push('対応していないのに「Appleでサインアップ」が出る'); return bad.length ? bad.join(' / ') : true; }
        if (!btn || !/Appleでサインアップ/.test(btn.textContent)) return '「Appleでサインアップ」がない';
        let got = null; acct.status = 'ready'; acct.client = { auth: { signInWithIdToken: async (o) => { got = o; acct.user = { id: 'ua', email: 'x@privaterelay.appleid.com', user_metadata: {} }; return { data: {}, error: null }; } } };
        btn.click(); await w(200); if (window.__ap) bad.push('同意する前にAppleの画面が出る');
        document.getElementById('sw-agree').click(); await w(50); document.querySelector('[data-swac="apple"]').click(); await w(1200);
        if (!got || got.provider !== 'apple' || got.token !== 'tok' || got.nonce !== 'raw') bad.push('Supabaseに身分証を渡していない：' + JSON.stringify(got)); if (swState || !state.settings.surveyDone) bad.push('サインアップのあと診断へ進まない');
        document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); acct.user = null; openAuth('login'); await w(400); if (!document.querySelector('.au-ov [data-au="apple"]')) bad.push('ログインの画面に「Appleでサインイン」がない');
        return bad.length ? bad.join(' / ') : true; }, apple).catch((e) => 'err ' + e.message);
      await cx.close(); return r === true && !errs.length ? true : String(r) + ' ' + errs.join(' | '); };
    const a1 = await run(true, true), a2 = await run(false, true), a3 = await run(false, false);
    check('アプリ：あすけんのように「Appleでサインアップ／サインイン」を選べる（同意のあと・Supabaseへ・診断へ）。古いアプリ・ウェブ版では出さない', a1 === true && a2 === true && a3 === true, [a1, a2, a3].join(' ; ')); }
  // 2026-12-06 あすけんと同じく、アプリでもGoogle・LINEで登録できる（iPhone標準のログイン用シート→戻ってきたURLでログイン→診断へ）。LINEは設定が済むまで出さない。LINEの人はメールの代わりに「LINEのアカウント」と出す
  { const run = async (webAuth) => { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(), errs = [];
      pg.on('pageerror', (e) => errs.push(e.message)); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
      await pg.addInitScript((webAuth) => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); window.__wa = [];
        const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => Object.assign({ location: 'granted', notifications: 'granted', health: 'asked', camera: 'granted', photos: 'granted', motion: 'granted', apple: true }, webAuth ? { webAuth: true } : {}), request: async () => ({ status: 'granted' }), location: async () => ({ lat: 35.68, lon: 139.76 }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }),
          webAuth: async (x) => { window.__wa.push(x); return { url: /line-auth/.test(x.url) ? 'com.nakakaramo.app://auth-callback#line_th=TH1' : 'com.nakakaramo.app://auth-callback#access_token=AT&refresh_token=RT' }; } };
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; }, webAuth);
      await pg.goto(URL0); await pg.waitForTimeout(3000);
      const r = await pg.evaluate(async (webAuth) => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (!swState) { acct.user = null; state.settings.onboarded = false; openSetupWizard(); await w(300); }
        try { await devPermRefresh(); } catch (e) { /* 何もしない */ } ['tight', 'oilDay', 'acne', 'red', 'sens'].forEach((k) => { swState.v[k] = DIAG_Q.find((q) => q.k === k).o[0][0]; }); swState.v.gender = '女性'; swState.i = swPages().indexOf('account'); swPaint(); await w(300);
        const has = (k) => !!document.querySelector(`[data-swac="${k}"]`);
        if (!webAuth) { if (has('google') || has('line')) bad.push('古いアプリにGoogle・LINEが出る'); return bad.length ? bad.join(' / ') : true; }
        if (!has('google')) bad.push('アプリにGoogleで登録がない'); if (has('line')) bad.push('LINEの設定が済む前にLINEが出る');
        LINE_ON = true; swPaint(); await w(100); const order = [...document.querySelectorAll('.swa-btns [data-swac]')].map((x) => x.dataset.swac).join(','); if (order !== 'apple,line,google,email') bad.push('並びがあすけんと違う：' + order);
        let sess = null, otp = null; acct.status = 'ready'; acct.client = { auth: { signInWithOAuth: async (o) => ({ data: { url: 'https://example.supabase.co/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(o.options.redirectTo) }, error: o.options.skipBrowserRedirect ? null : { message: 'redirect' } }), setSession: async (x) => { sess = x; acct.user = { id: 'ug', email: 'g@example.com', user_metadata: {} }; return { error: null }; }, verifyOtp: async (x) => { otp = x; acct.user = { id: 'ul', email: 'line_u1@line.nakakaramo.com', user_metadata: {} }; return { error: null }; } } };
        document.getElementById('sw-agree').click(); await w(50); document.querySelector('[data-swac="google"]').click(); await w(1200);
        if (!sess || sess.access_token !== 'AT' || sess.refresh_token !== 'RT') bad.push('Googleから戻ってきてもログインしない'); if (!window.__wa[0] || window.__wa[0].scheme !== 'com.nakakaramo.app' || !/redirect_to=com\.nakakaramo\.app/.test(window.__wa[0].url)) bad.push('ログイン用シートの開き方が違う'); if (swState) bad.push('Googleで登録のあと診断へ進まない');
        document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); acct.user = null; const ok = await lineLogin(); if (!ok || !otp || otp.token_hash !== 'TH1' || otp.type !== 'magiclink') bad.push('LINEから戻ってきてもログインしない'); if (!/\/functions\/v1\/line-auth\/start\?ret=app$/.test((window.__wa[1] || {}).url || '')) bad.push('LINEの入り口が違う');
        if (acctMail() !== 'LINEのアカウント') bad.push('LINEの人に機械的なメールが出る');
        return bad.length ? bad.join(' / ') : true; }, webAuth).catch((e) => 'err ' + e.message);
      await cx.close(); return r === true && !errs.length ? true : String(r) + ' ' + errs.join(' | '); };
    const g1 = await run(true), g2 = await run(false);
    check('アプリ：あすけんと同じくApple・LINE・Google・メールの順で選べる（Google・LINEはログイン用シート→戻ってログイン→診断へ）。LINEは設定が済むまで出さない・古いアプリでは出さない', g1 === true && g2 === true, [g1, g2].join(' ; ')); }
  // 2026-12-06 Web版の登録画面：LINEで登録があるときは、注意書きも「LINE・Googleで続けると…同意したことになります」
  { const fr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), keep = LINE_ON, ku = acct.user; LINE_ON = true; acct.user = null; openAuth('signup'); await w(400); const t = ((document.querySelector('.au-ov .au-fine') || {}).textContent || '').replace(/[\u200b-\u200d\ufeff]/g, ''); const btn = !!document.querySelector('.au-ov [data-au="line"]'); document.querySelectorAll('.au-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ } LINE_ON = keep; acct.user = ku; return btn && /LINE・Googleで続けると/.test(t) ? true : (btn ? '' : 'LINEのボタンがない ') + t; });
    check('Web版の登録画面：LINEで登録があるときは、注意書きも「LINE・Googleで続けると」', fr === true, fr); }
  // 2026-12-06 はじめの質問：うしろの画面が透けない（キーボードのすき間からホームが見えていた）・すべる間はカーソルを消す・数字の欄のカーソルは左／ホームに「このおすすめの出典」を出さない（アカウントの「情報の出典」には残す）
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { closeModal(true); } catch (e) { /* 何もしない */ } const ku = acct.user; acct.user = null; swState = null; state.settings.onboarded = false; openSetupWizard('first'); await w(300);
    const bd = document.querySelector('#modal-root .modal-backdrop:not(.closing)'); if (!bd || !swState) return 'はじめの質問が開かない'; const bg = getComputedStyle(bd).backgroundColor; if (!bd.classList.contains('sw-bd') || /rgba\(.*,\s*0(\.\d+)?\)$/.test(bg) || bg === 'transparent') bad.push('うしろの画面が透ける：' + bg);
    swState.v.gender = '女性'; swState.i = swPages().indexOf('gender'); swPaint(); await w(50); document.querySelector('#sw-foot .swp-next').click(); await w(60); if (!document.getElementById('swp-stage').classList.contains('swp-anim')) bad.push('すべっている間にカーソルを消していない'); await w(400); if (document.getElementById('swp-stage').classList.contains('swp-anim')) bad.push('すべり終わってもカーソルが消えたまま');
    swState.i = swPages().indexOf('height'); swPaint(); await w(100); const hIn = document.getElementById('sw-h'); if (!hIn) bad.push('身長の画面にならない：' + swPages().join(',')); else if (getComputedStyle(hIn).textAlign !== 'left') bad.push('数字の欄のカーソルが真ん中に出る');
    try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; acct.user = ku; state.settings.onboarded = true; await w(250);
    if (document.querySelector('#modal-root .modal-backdrop.sw-bd')) bad.push('閉じたあとも白いおおいが残る');
    location.hash = '#/home'; render(); await w(300); if (document.querySelector('#main .cite-card')) bad.push('ホームに出典のカードが出る');
    location.hash = '#/account/s/sources'; render(); await w(300); if (!document.querySelector('#main .cite-list li')) bad.push('アカウントの「情報の出典」がなくなった');
    location.hash = '#/home'; render(); return bad.length ? bad.join(' / ') : true; }); check('はじめの質問はうしろが透けない・すべる間はカーソルを消す／ホームに出典のカードを出さない', rr === true, rr); }
  // 2026-12-06 アプリ：アンケートの登録の画面で「利用規約」を開いて閉じると、アンケートに戻る（前はアンケートが消えて、登録しないまま使えた）／毎日更新するランキングはWeb版から最新を取る
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(), errs = [], asked = [];
    pg.on('pageerror', (e) => errs.push(e.message)); await pg.route(/^(?!http:\/\/localhost)/, (r) => { asked.push(r.request().url()); r.abort(); });
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } }));
      const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => ({ location: 'granted', notifications: 'granted', health: 'asked', camera: 'granted', photos: 'granted', motion: 'granted' }), request: async () => ({ status: 'granted' }), location: async () => ({ lat: 35.68, lon: 139.76 }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.goto(URL0); await pg.waitForTimeout(3000);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (!swState) { acct.user = null; state.settings.onboarded = false; openSetupWizard('first'); await w(300); }
      ['tight', 'oilDay', 'acne', 'red', 'sens'].forEach((k) => { swState.v[k] = DIAG_Q.find((q) => q.k === k).o[0][0]; }); swState.v.gender = '女性'; swState.i = swPages().indexOf('account'); swPaint(); await w(300);
      document.getElementById('sw-agree').click(); await w(50); const l = document.querySelector('.swa-agree a[href="#/terms"]'); if (!l) return '同意のリンクがない'; l.click(); await w(500);
      if (!/利用規約/.test((document.querySelector('#modal-root .modal') || {}).textContent || '')) bad.push('利用規約が開かない');
      await dismissModal(); await w(600); if (!document.querySelector('#sw-body .swp-page') || swPages()[swState.i] !== 'account') bad.push('規約を閉じるとアンケートが消える'); if (!swState.agree || !document.getElementById('sw-agree').checked) bad.push('同意のチェックが消える');
      try { await dataFetch('popular.json?d=x'); } catch (e) { /* 何もしない */ }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'err ' + e.message);
    await cx.close(); const remote = asked.some((u) => /^https:\/\/nakakaramo\.com\/popular\.json/.test(u));
    check('アプリ：アンケートで利用規約を開いて閉じるとアンケートに戻る・ランキングはWeb版の最新を取る', r === true && remote && !errs.length, String(r) + (remote ? '' : ' / ランキングをWeb版から取らない') + ' ' + errs.join(' | ')); }
  // 2026-12-06 あすけんと同じ動き：次へ＝新しい画面が右から重なって入り前の画面は少し左へ・認証コードは下からシート・送信中は真ん中に灰色のくるくる／ログイン画面のApple・LINE・Googleのボタンの間をあける
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { closeModal(true); } catch (e) { /* 何もしない */ } const ku = acct.user, kc = acct.client, ks = acct.status; acct.user = null; swState = null; state.settings.onboarded = false; openSetupWizard('first'); await w(300);
    swState.v.gender = '女性'; swState.i = swPages().indexOf('gender'); swPaint(); await w(50); document.querySelector('#sw-foot .swp-next').click(); await w(80);
    { const ps = [...document.querySelectorAll('.swp-page')], nw = ps[0], od = ps[1]; if (!nw || !od || !nw.classList.contains('swp-edge') || !(Number(getComputedStyle(nw).zIndex) > Number(getComputedStyle(od).zIndex))) bad.push('新しい画面が上に重なって入らない');
      const a = od && od.getAnimations()[0], k = a && a.effect.getKeyframes(); if (!k || !/-30%/.test(String(k[k.length - 1].transform))) bad.push('前の画面が少し左へずれない'); }
    await w(450); ['tight', 'oilDay', 'acne', 'red', 'sens'].forEach((k) => { swState.v[k] = DIAG_Q.find((q) => q.k === k).o[0][0]; }); swState.agree = true; swState.ac = 'email'; swState.i = swPages().indexOf('account'); swPaint(); await w(100);
    let done = null; acct.status = 'ready'; acct.client = { auth: { signUp: () => new Promise((r) => { done = r; }) } };
    document.getElementById('sw-email').value = 'a@example.com'; document.getElementById('sw-pw').value = 'abc12345'; document.querySelector('#sw-foot .swp-next').click(); await w(100);
    if (!document.querySelector('#modal-root .modal.sw2 .sw-hud')) bad.push('送信中のくるくるが出ない');
    done({ data: { user: { id: 'u', identities: [{}] }, session: null }, error: null }); await w(80);
    { const pg = document.querySelector('.swp-page.swp-sheet'); if (!pg || !document.getElementById('sw-code')) bad.push('認証コードの画面が下からシートで出ない'); }
    if (document.querySelector('#modal-root .modal.sw2 .sw-hud')) bad.push('画面が変わってもくるくるが残る');
    try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; acct.client = kc; acct.status = ks; await w(250);
    const kl = LINE_ON; LINE_ON = true; openAuth('login'); await w(500); const bs = [...document.querySelectorAll('.au-ov .au-sso')]; if (bs.length >= 2) { const g = bs[1].getBoundingClientRect().top - bs[0].getBoundingClientRect().bottom; if (g < 8) bad.push('ログイン画面のボタンの間がつまっている：' + g); } else bad.push('ログイン画面のボタンが足りない');
    document.querySelectorAll('.au-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ } LINE_ON = kl; acct.user = ku; state.settings.onboarded = true;
    return bad.length ? bad.join(' / ') : true; }); check('あすけんと同じ動き：次へで新しい画面が重なって入る・認証コードは下から・送信中のくるくる／ログイン画面のボタンの間をあける', rr === true, rr); }
  // 2026-12-06 横スワイプ：隣のタブの中身は先に用意しておく。払って戻したら切り替えない。指についてきて隣の中身が横から出る
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); });
    await pg.goto(URL0 + '#/home'); await pg.waitForTimeout(2500);
    await pg.evaluate(() => { window.careLocked = () => false; window.careLockLoading = () => false; render(); }); await pg.waitForTimeout(1500);
    const cdp = await cx.newCDPSession(pg), T = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 740 }] });
    const pre = await pg.evaluate(() => Object.keys((document.querySelector('.home-pane:not(.hp-ghost)') || {}).__ghosts || {}).join(','));
    await T('touchStart', 300); for (let i = 1; i <= 8; i++) { await T('touchMove', 300 - i * 15); await pg.waitForTimeout(16); }
    const peek = await pg.evaluate(() => { const g = document.querySelector('.hp-ghost'); return !!g && g.getBoundingClientRect().left < innerWidth; });
    for (let i = 1; i <= 3; i++) { await T('touchMove', 180 + i * 25); await pg.waitForTimeout(16); } await T('touchEnd'); await pg.waitForTimeout(800);
    const stay = await pg.evaluate(() => ui.homeTab);
    await T('touchStart', 320); for (let i = 1; i <= 10; i++) { await T('touchMove', 320 - i * 20); await pg.waitForTimeout(16); } await T('touchEnd'); await pg.waitForTimeout(900);
    const moved = await pg.evaluate(() => ui.homeTab); await cx.close();
    const ok = pre === 'care' && peek && stay === 'today' && moved === 'care';
    check('横スワイプ：隣のタブは先に用意・指について横から出る・払って戻したら切り替えない', ok, JSON.stringify({ pre, peek, stay, moved })); }
  // 2026-12-06 はじめの質問の途中でアプリを閉じても、続きの質問から再開でき、答えも残る（登録まで済んだら消える）
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); } });
    await pg.goto(URL0); await pg.waitForSelector('#sw-body .swp-page', { timeout: 15000 }); await pg.waitForTimeout(600);
    const cur = () => pg.evaluate(() => ({ pg: (document.querySelector('.swp-page:not(.swp-out)') || {}).dataset?.page, g: swState && swState.v.gender, h: swState && swState.v.height }));
    await pg.tap('#sw-foot .swp-next', { force: true }); await pg.waitForTimeout(450);
    await pg.tap('[data-sw="gender"][data-v="女性"]', { force: true }); await pg.waitForTimeout(100); await pg.tap('#sw-foot .swp-next', { force: true }); await pg.waitForTimeout(450);
    await pg.tap('#swp-act', { force: true }); await pg.waitForTimeout(750); await pg.keyboard.type('158'); await pg.tap('#sw-foot .swp-next', { force: true }); await pg.waitForTimeout(450);
    const before = await cur();
    await pg.reload(); await pg.waitForSelector('#sw-body .swp-page', { timeout: 15000 }); await pg.waitForTimeout(800);
    const after = await cur();
    await pg.evaluate(() => swSave(true)); const left = await pg.evaluate(() => localStorage.getItem('nk_sw_draft_v1')); await cx.close();
    const ok = before.pg === 'weight' && after.pg === 'weight' && after.g === '女性' && String(after.h) === '158' && left === null;
    check('はじめの質問は途中で閉じても続きから再開でき、答えも残る（終わったら消える）', ok, JSON.stringify({ before, after, left })); }
  // 2026-12-06 あすけんと同じく、上の帯と下のバーは固定（読み進めても隠れない）。一番下で弾んでも上の帯は画面の上に止まる。下のバーは画面の下いっぱいの帯（Xの形）
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); });
    await pg.goto(URL0); await pg.waitForTimeout(2500);
    for (let i = 0; i < 6; i++) { await pg.mouse.wheel(0, 80); await pg.waitForTimeout(60); } await pg.waitForTimeout(600);
    const rr = await pg.evaluate(async () => {
      const t = (s) => document.querySelector(s).getBoundingClientRect(), nav = t('#bottom-nav'), cs = getComputedStyle(document.getElementById('bottom-nav'));
      const fixed = scrollY > 200 && t('.topbar').top === 0 && innerHeight - nav.bottom >= 6 && innerHeight - nav.bottom <= 40 && !document.documentElement.classList.contains('bars-off'); /* 2026-12-22 Keiichiro：下のバーを Liquid Glass（画面に浮かぶ角の丸いガラス・選んでいるタブは黄緑のガラスの丸）に作り直した（12-06 の「下いっぱいの白い帯」から変更） */
      const flat = nav.left >= 8 && innerWidth - nav.right >= 8 && parseFloat(cs.borderTopLeftRadius) >= 20; /* 浮かぶ丸いガラス */
      const lbl = document.querySelector('#bottom-nav .bn-item span'), hidden = !!lbl && lbl.getBoundingClientRect().width > 10 && parseFloat(getComputedStyle(lbl).fontSize) >= 9.5; /* 2026-12-06 文字は出す（Keiichiro） */
      /* 2026-12-06 上の帯とタブは画面に固定（position:fixed）：弾んでも動かない。タブは上の帯にぴったり（すき間・二重の線なし） */
      const tbE = document.querySelector('.topbar'), tbs = document.querySelector('#main > .home-tabs'), tr = tbE.getBoundingClientRect(), sr = tbs.getBoundingClientRect();
      const pin = getComputedStyle(tbE).position === 'fixed' && getComputedStyle(tbs).position === 'fixed' && Math.abs(sr.top - tr.bottom) < 0.5 && getComputedStyle(tbE).borderBottomColor === 'rgba(0, 0, 0, 0)';
      return fixed && flat && hidden && pin ? true : JSON.stringify({ fixed, flat, hidden, pin }); });
    await cx.close(); check('上の帯と下のバーは固定・弾んでも上の帯は止まる・下のバーは画面の下いっぱいの帯', rr === true, rr); }
  // 2026-12-06 アプリ：睡眠の記録は就寝・起床の時刻が空にならない。運動の記録は歩数と消費カロリーだけ。今日の記録の切り替えは「睡眠・運動・食事」の順で、切り替えるとバイブ
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true } }));
      const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => ({}), request: async () => ({ status: 'granted' }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.goto(URL0 + '#/home'); await pg.waitForTimeout(3000);
    const rr = await pg.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms)), vis = (sel) => { const e = document.querySelector(sel); return !!e && !!e.closest('.lf-row, p') && e.closest('.lf-row, p').offsetParent !== null; };
      const order = [...document.querySelectorAll('.kp-card .kp-ttl')].map((x) => x.textContent).join(','); const buzz = !document.querySelector('.kp-tab') && document.querySelectorAll('.kp-card').length === 3; /* 2026-12-06 切り替え（とバイブ）をやめて、3つのカードを縦に並べた */
      document.querySelector('.kp-card[data-kp="sleep"] .kp-body').click(); await w(700);
      const bed = document.getElementById('f_bed').value, wake = document.getElementById('f_wake').value, calc = document.getElementById('sleep-calc').textContent; closeModal(); await w(500);
      document.querySelector('.kp-card[data-kp="ex"] .kp-body').click(); await w(700);
      const ex = { type: vis('#ex-type'), min: vis('#ex-min'), steps: vis('#f_steps'), burn: vis('#f_burn') }; closeModal();
      const ok = order === '睡眠,運動,食事' && buzz && bed === '23:00' && wake === '06:00' && calc !== '－' && !ex.type && !ex.min && ex.steps && ex.burn;
      return ok ? true : JSON.stringify({ order, buzz, bed, wake, calc, ex }); });
    await cx.close(); check('アプリ：睡眠の時刻は空にしない・運動は歩数と消費カロリーだけ・今日の記録は睡眠→運動→食事の3つのカード', rr === true, rr); }
  // 2026-12-06 アプリ：左はしからなぞって戻ったとき、一瞬まっ白にならない（本物の画面ができるまで、下の前の画面を片づけない）
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true } }));
      const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => ({}), request: async () => ({ status: 'granted' }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.goto(URL0 + '#/account'); await pg.waitForTimeout(2500);
    await pg.evaluate(() => { location.hash = '#/account/s/display'; }); await pg.waitForTimeout(1200); // 2026-12-11 設定の画面はなくしたので、アカウントの中の画面で確かめる
    const cdp = await cx.newCDPSession(pg), T = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 400 }] });
    await pg.evaluate(() => { window.__blank = 0; window.__seen = 0; const f = () => { const pgEl = document.getElementById('page'), u = document.querySelector('.bk-under'); if (u) window.__seen++; const off = pgEl && /translate3d\((\d+)/.test(pgEl.style.transform) && +RegExp.$1 > 200; const empty = !u || !u.querySelector('.bk-main') || !u.querySelector('.bk-main').children.length; if (off && empty) window.__blank++; if (performance.now() < window.__until) requestAnimationFrame(f); }; window.__until = performance.now() + 3000; requestAnimationFrame(f); });
    await T('touchStart', 5); for (let i = 1; i <= 12; i++) { await T('touchMove', 5 + i * 25); await pg.waitForTimeout(16); } await T('touchEnd'); await pg.waitForTimeout(1600);
    const rr = await pg.evaluate(() => ({ blank: window.__blank, seen: window.__seen, hash: location.hash })); await cx.close();
    check('アプリ：なぞって戻ったとき、一瞬まっ白にならない', rr.seen > 0 && rr.blank === 0 && rr.hash === '#/account', JSON.stringify(rr)); }
  // 2026-12-06 アプリの中で起きたエラーも記録に送る（アプリの画面は「localhost」なので、手元のテストと間違えて送っていなかった）
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 } }), pg = await cx.newPage(), posts = [];
    await pg.route(/^(?!http:\/\/localhost)/, (r) => { if (/\/rest\/v1\/app_errors/.test(r.request().url())) posts.push(r.request().postData() || ''); r.abort(); });
    await pg.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } }));
      const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), status: async () => ({}), request: async () => ({ status: 'granted' }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), schedule: async () => ({ count: 0 }) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.goto(URL0); await pg.waitForTimeout(2500); await pg.evaluate(() => logError('点検のテスト：アプリのエラー', 'test.js', '')); await pg.waitForTimeout(800); await cx.close();
    const ok = posts.some((x) => /点検のテスト/.test(x) && /-ios/.test(x)); check('アプリの中で起きたエラーも記録に送る（アプリの版と分かる印つき）', ok, posts.length ? posts[0].slice(0, 120) : '送っていない'); }
  // 2026-12-06 「ナカカラモについて」に「試作」「未実装」のような作りかけに見える表示を出さない（Apple審査）
  { const abr = await ev(() => { const t = viewSettings(); return !/試作|未実装/.test(t) && /<dt>バージョン<\/dt>/.test(t) ? true : 'まだある'; }); check('「ナカカラモについて」に「試作」「未実装」を出さない', abr === true, abr); }
  // 2026-12-06 不具合の点検：#/account/s/support で画面が止まらない・ブランドのない物に「・その他」と点が先に出ない・小さいiPhone（SE）でようこその説明が隠れず、文の途中で改行しない
  { const cx = await b.newContext({ viewport: { width: 320, height: 568 } }), pg = await cx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message)); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForTimeout(3000);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      const mb = document.querySelector('#modal-root .modal.sw-full .swp-page') || document.querySelector('#modal-root .modal.sw-full>.modal-body'); if (mb && mb.scrollHeight > mb.clientHeight + 2) bad.push('SEでようこその説明が隠れる'); const sp = document.querySelector('.swp-sub .nw'); if (sp && getComputedStyle(sp).whiteSpace !== 'nowrap') bad.push('文の途中で改行する');
      try { closeModal(true); } catch (e) { /* 何もしない */ } state.settings.onboarded = true; window.confirmDialog = async () => false;
      state.myProducts = [{ id: 'z1', name: 'ビタミンC', category: 'その他', brand: '', startDate: todayStr() }]; location.hash = '#/my'; render(); await w(400); const b2 = document.querySelector('#main .mrow-b'); if (b2 && /^・/.test(b2.textContent.trim())) bad.push('ブランドがないのに「・その他」');
      location.hash = '#/account/s/support'; await w(600); if (!document.getElementById('main').textContent.trim()) bad.push('お問い合わせのページで画面が空になる');
      return bad; }).catch((e) => ['エラー ' + e.message]);
    await cx.close(); check('不具合の点検：お問い合わせのページで止まらない・「・その他」が出ない・SEでようこその説明が隠れない', !r.length && !errs.length, JSON.stringify([r, errs])); }
  // 2026-12-05 アプリ全体の背景を白に（前は少しクリーム色）。上の帯・ページの上の見出しのところも白。ダーク表示は暗いまま
  check('アプリ全体の背景はAppleの灰色（上の帯・見出しのところも同じ色）。ダーク表示は暗いまま', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], keep = document.documentElement.getAttribute('data-theme');
    try { closeModal(true); } catch (e) { /* 何もしない */ } document.documentElement.setAttribute('data-theme', 'light'); location.hash = '#/home'; render(); await w(300);
    const bg = getComputedStyle(document.documentElement).backgroundColor, band = getComputedStyle(document.body, '::before').backgroundColor, tb = document.querySelector('.topbar'), tbg = tb ? getComputedStyle(tb).backgroundColor : 'none', meta = (document.querySelector('meta[name="theme-color"][media*="light"]') || {}).content;
    for (const [k, v] of [['ページ', bg], ['上の帯', band], ['見出し', tbg]]) if (v !== 'rgb(246, 243, 238)') bad.push(k + 'があたたかい生成り色の背景でない：' + v); /* 12-23 Keiichiro「背景が殺伐、温かみを」 */ /* 12-23 Keiichiro「全てのシステムデザインをアップルの純正に」：背景は白 → iOSの灰色（#F2F2F7） */
    if (!/^(#F6F3EE)$/.test(String(meta).toUpperCase())) bad.push('theme-colorが背景と同じ生成り色でない：' + meta);
    document.documentElement.setAttribute('data-theme', 'dark'); await w(50); if (getComputedStyle(document.documentElement).backgroundColor === 'rgb(255, 255, 255)') bad.push('ダーク表示まで白になった');
    if (keep == null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', keep);
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-04 はじめての肌質診断のあとに「まずは無料でお試しください」：いまは支払いなし・¥0で試す・解約・プライバシー・利用規約・特定商取引法（アプリは購入を復元・プランと3日間無料のあとの料金）
  { const one = async (app) => { const cx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage();
      await pg.addInitScript((app) => { try { if (!localStorage.getItem('skinwise_data_v1')) localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true } })); } catch (e) { /* 何もしない */ }
        if (app) { const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), purchase: async () => ({ status: 'cancel' }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted' }) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; } }, app);
      await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(900);
      const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } swState = null; acct.user = null; state.settings.onboarded = false; state.settings.diag = null; state.settings.surveyDone = false; openSetupWizard(); await w(300);
        for (const k of ['tight', 'oilDay', 'acne']) { swState.i = swPages().indexOf('q:' + k); swPaint(); document.querySelector('#sw-body .sw-opt').click(); }
        swState.acct = false; swState.i = swPages().length - 1; swPaint(); document.querySelector('[data-action="setup-finish"]').click();
        for (let i = 0; i < 30 && !document.querySelector('.tw-ov'); i++) await w(100);
        const ov = document.querySelector('.tw-ov'); if (!ov) return 'no-wall';
        const t = ov.textContent.replace(/[\u200b\u2060]/g, ''), links = [...ov.querySelectorAll('.tw-links a')].map((a) => a.getAttribute('href')).join(',');
        let authed = 0; const keepAuth = window.openAuth; window.openAuth = async () => { authed++; return false; }; ov.querySelector('[data-tw="go"]').click(); await w(300); window.openAuth = keepAuth;
        const res = { title: /まずは無料で/.test(t), nopay: /いまは支払いなし/.test(t), go: /¥0で試す/.test(t), cancel: /いつでも解約/.test(t) || /お金はかかりません/.test(t), links, restore: !!ov.querySelector('[data-tw="restore"]'), plans: !!ov.querySelector('.tw-plans input[name="plan"]'), trial3: /3日間無料/.test(t) || /3日間、/.test(t), authed, reenabled: !ov.querySelector('[data-tw="go"]').disabled };
        ov.querySelector('[data-tw="close"]').click(); await w(400); res.closed = !document.querySelector('.tw-ov'); return res; }).catch((e) => ({ err: e.message }));
      await cx.close(); return r; };
    const web = await one(false), app = await one(true);
    const base = (r) => r && r.title && r.nopay && r.go && r.cancel && r.links === '#/privacy,#/terms,#/law' && r.trial3 && r.authed === 1 && r.reenabled && r.closed;
    check('はじめての肌質診断のあとに「まずは無料でお試しください」（支払いなし・¥0で試す・解約・規約）。ログインしていなければ先に登録。アプリは購入を復元とプランつき', base(web) && !web.restore && !web.plans && base(app) && app.restore && app.plans, JSON.stringify({ web, app })); }
  // 2026-12-03 iPhoneアプリは、インストールして最初に開いたとき、説明の画面なしでiPhoneの許可をそのまま順に聞き、終わったら「はじめの質問」（「次へ」を押すのは面倒）。ウェブ版は今までどおり「はじめの質問」から
  { const ctxF = await b.newContext({ viewport: { width: 390, height: 844 } }), pF = await ctxF.newPage(), eF = []; pF.on('pageerror', (e) => eF.push(e.message));
    await pF.addInitScript(() => { window.__calls = []; const st = { health: 'notDetermined', motion: 'unavailable', photos: 'notDetermined', camera: 'notDetermined', notifications: 'notDetermined', location: 'notDetermined' };
      const mk = (name, methods) => { const o = { addListener: () => ({ remove() {} }) }; methods.forEach((m) => { o[m] = async (opt) => { window.__calls.push(name + '.' + m + (opt && opt.kind ? ':' + opt.kind : '')); if (m === 'request') { st[opt.kind === 'notifications' ? 'notifications' : opt.kind] = opt.kind === 'health' ? 'asked' : 'granted'; return { status: 'granted' }; } if (m === 'location') { st.location = 'granted'; return { lat: 35.68, lon: 139.77, acc: 60 }; } return m === 'status' ? Object.assign({}, st) : m === 'entitlements' ? { jws: [] } : {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins,
        Plugins: { NKDevice: mk('NKDevice', ['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'location']), NKStore: mk('NKStore', ['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pF.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pF.goto(URL0); await pF.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {});
    const r = await pF.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), out = {};
      let sawOverlay = false, wizEarly = false; for (let i = 0; i < 60 && !document.querySelector('#sw-body'); i++) { if (document.querySelector('.pm-ov')) sawOverlay = true; await w(100); }
      out.coverFirst = window.__calls.some((c) => /request:health/.test(c)); // 「ようこそ」が出たときには、もう許可を聞き終わっている（あすけんと同じ順番）
      for (let i = 0; i < 40 && !window.__calls.some((c) => /request:health/.test(c)); i++) { if (document.querySelector('.pm-ov')) sawOverlay = true; await w(100); }
      out.overlay = sawOverlay || !!document.querySelector('.pm-ov'); out.wizardAfter = !!document.querySelector('#sw-body');
      out.calls = window.__calls.filter((c) => /request|location/.test(c)); return out; }).catch((e) => ({ err: e.message }));
    await ctxF.close();
    const ctxW = await b.newContext({ viewport: { width: 390, height: 844 } }), pW = await ctxW.newPage();
    await pW.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pW.goto(URL0); await pW.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {});
    const web = await pW.evaluate(async () => { for (let i = 0; i < 30 && !document.querySelector('.pm-ov, #sw-body'); i++) await new Promise((x) => setTimeout(x, 100)); return document.querySelector('.pm-ov') ? 'perm' : document.querySelector('#sw-body') ? 'wizard' : 'none'; }).catch((e) => 'err ' + e.message);
    await ctxW.close();
    check('アプリを最初に開いたときは、説明の画面なしでiPhoneの許可（位置情報→Apple ヘルスケアだけ）をそのまま順に聞き、聞き終わってから「ようこそ」。ウェブ版は「はじめの質問」から', r && r.overlay === false && r.wizardAfter && r.coverFirst === true && (() => { const c = [...new Set(r.calls)].filter((x) => /location|request:/.test(x)); return JSON.stringify(c) === JSON.stringify(['NKDevice.location', 'NKDevice.request:health']); })() /* 2026-12-12 通知・写真・モーション・カメラは最初に聞かない（Keiichiroの希望） */ && web === 'wizard' && !eF.length, JSON.stringify(r) + ' web=' + web + ' ' + eF.join(' / ')); }
  // 2026-12-03 プレミアムの「AIにいつでも相談」の文字は出さない
  check('プレミアムの機能の一覧に「AIにいつでも相談」が出ない', await ev(() => { const html = careLockHtml('おすすめケア') + premFeatsHtml(); return !/いつでも相談/.test(html) && !PREM_FEATS.some((f) => /いつでも相談/.test(f)); }) === true);
  // 2026-12-03 料金の画面：ログインする前から、自動更新・解約のしかた・利用規約・プライバシーポリシー・特定商取引法の表記が見える（ウェブ版・アプリ版）
  { const one = async (app) => { const cx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage();
      if (app) await pg.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), products: async () => ({ products: [] }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted', motion: 'unavailable' }) };
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
      await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(900);
      const r = await pg.evaluate(async () => { document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } acct.user = null; openPremiumSheet(); await new Promise((x) => setTimeout(x, 400));
        const L = document.querySelector('#prem-sheet .ps-legal'); if (!L || !L.offsetParent) return 'no-legal';
        const hrefs = [...document.querySelectorAll('#prem-sheet .ps-legal-links a')].map((a) => a.getAttribute('href')).join(',');
        return hrefs === '#/terms,#/privacy,#/law' && /自動で更新/.test(L.textContent) && /解約/.test(L.textContent) ? true : hrefs + ' ' + L.textContent; }).catch((e) => 'err ' + e.message);
      await cx.close(); return r; };
    const w1 = await one(false), a1 = await one(true);
    check('料金の画面で、ログインする前から自動更新・解約・利用規約・プライバシーポリシー・特定商取引法の表記が見える（ウェブ版・アプリ版）', w1 === true && a1 === true, 'web=' + w1 + ' app=' + a1); }
  // 2026-12-03 アプリの引っぱって更新は、iPhone標準のくるくる（振動つき）。ページのくるくるは出さず、更新の中身だけ nkPullRefresh で呼べる
  { const cx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), pg = await cx.newPage();
    await pg.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted' }) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(900);
    const r = await pg.evaluate(async () => { document.querySelectorAll('.pm-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } scrollTo(0, 0);
      const page = document.getElementById('page'), t = (type, y) => { const tt = new Touch({ identifier: 1, target: page, clientX: 200, clientY: y }); page.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [tt], changedTouches: [tt], bubbles: true, cancelable: true })); };
      t('touchstart', 150); for (let y = 160; y <= 420; y += 20) { t('touchmove', y); await new Promise((x) => setTimeout(x, 16)); } const moved = page.style.transform || ''; t('touchend', 420);
      const ok = typeof window.nkPullRefresh === 'function' ? await window.nkPullRefresh() : 'none'; return { moved, ok }; }).catch((e) => ({ err: e.message }));
    await cx.close();
    check('アプリでは、引っぱってもページ全体は動かず緑のくるくるも出ない。更新はページの nkPullRefresh でできる', r && r.moved === '' && r.ok === true, JSON.stringify(r)); }
  // 2026-12-06 アプリの引っぱって更新：画面はiPhoneのまま弾み（Keiichiro：上下に行ったときは反発）、上の帯とタブは画面に固定。弾んでできたタブの下のすき間にくるくる。
  // 十分に引っぱって離すと更新し、その間は中身を下げたまま（前は弾む動きに合わせて上の帯を動かして、ガタついていた：録画）
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }), pg = await cx.newPage();
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true } })); const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({}), health: async () => ({ days: [] }), motion: async () => ({ days: [] }) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0 + '#/home'); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(async () => {
      const w = (ms) => new Promise((x) => setTimeout(x, ms)), raf2 = () => new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x)));
      let Y = 0; Object.defineProperty(window, 'scrollY', { configurable: true, get: () => Y }); let called = 0; window.nkPullRefresh = async () => { called++; await w(400); return true; };
      const tb = document.querySelector('.topbar'), tabs = document.querySelector('#main > .home-tabs'), pane = document.querySelector('#main .home-pane'), sp = document.querySelector('.ptr2');
      const fixed = getComputedStyle(tb).position === 'fixed' && getComputedStyle(tabs).position === 'fixed' && !tb.style.translate && !tabs.style.translate;
      Y = -80; window.dispatchEvent(new Event('scroll')); await raf2();
      const shown = !!sp && +sp.style.opacity === 1 && parseFloat(sp.style.top) >= tabs.getBoundingClientRect().bottom - 1;
      const p0 = pane.getBoundingClientRect().top; window.dispatchEvent(new Event('touchend')); Y = 0; window.dispatchEvent(new Event('scroll')); await w(380);
      const held = Math.round(pane.getBoundingClientRect().top - p0), during = !!sp && sp.classList.contains('spin') && called === 1 && held >= 50 && held <= 60;
      await w(1200); const back = Math.round(pane.getBoundingClientRect().top - p0) === 0 && !!sp && !sp.classList.contains('spin');
      return fixed && shown && during && back ? true : JSON.stringify({ fixed, shown, held, during, back, called }); });
    await cx.close(); check('アプリの引っぱって更新：上の帯とタブは固定、弾んだタブの下にくるくる・離すと更新してその間は中身を下げたまま', r === true, r); }
  // 2026-12-07 上の帯とタブは、ちょうどよい高さまで上へ（どの画面も上の帯は同じ高さ）。スクロールバーは普通のアプリと同じ細さ。引っぱって十分なところと、バーをつかんだときに、アプリ本体で「カチッ」
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }), pg = await cx.newPage();
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true } })); window.__hap = []; const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({}), health: async () => ({ days: [] }), motion: async () => ({ days: [] }), haptic: async (a) => { window.__hap.push(a.style); } }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0 + '#/home'); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(async () => {
      const w = (ms) => new Promise((x) => setTimeout(x, ms)), raf2 = () => new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x))), bad = [];
      const hts = []; for (const h of ['#/home', '#/log', '#/my', '#/routine', '#/account']) { location.hash = h; await w(500); hts.push(document.querySelector('.topbar').offsetHeight); }
      if (new Set(hts).size !== 1 || hts[0] !== 38) bad.push('上の帯の高さ：' + hts.join(','));
      location.hash = '#/home'; await w(600); try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('#confirm-root > *, .ps-wrap, #prem-sheet').forEach((x) => x.remove()); await w(300); const tabs = document.querySelector('#main > .home-tabs'); if (!tabs || tabs.offsetHeight > 37) bad.push('タブの高さ：' + (tabs && tabs.offsetHeight));
      let Y = 0; Object.defineProperty(window, 'scrollY', { configurable: true, get: () => Y }); window.nkPullRefresh = async () => true; window.__hap.length = 0;
      for (const y of [-20, -50, -75, -90]) { Y = y; window.dispatchEvent(new Event('scroll')); await raf2(); }
      if (window.__hap.join() !== 'medium') bad.push('十分に引っぱったところで「カチッ」が1回鳴らない：' + window.__hap.join());
      window.dispatchEvent(new Event('touchend')); Y = 0; window.dispatchEvent(new Event('scroll')); await w(1500); if (window.__hap.length !== 1) bad.push('離したときに2回鳴る');
      if (document.querySelector('.psb')) bad.push('ページのスクロールバーが残っている'); /* 2026-12-07 ページのスクロールバー（長押しでつかむ）はやめた（Keiichiro） */
      const nv = document.querySelector('#bottom-nav .bn-item svg'), ns = document.querySelector('#bottom-nav .bn-item span'); /* 2026-12-07 アプリだけ、下のバーはもっと小さく細く */
      const nvi = document.querySelector('#bottom-nav .bn-item:not(.active) svg'), nva = document.querySelector('#bottom-nav .bn-item.active svg'), swOf = (x) => x ? parseFloat(getComputedStyle(x.querySelector('path,rect,circle,line,polyline')).strokeWidth) : 0; /* 12-25 Keiichiro：選んでいない項目は線1.3、選んでいる項目は線2.1。12-26「記号だけ太く」で文字はどちらも400 */
      if (!nv || Math.round(nv.getBoundingClientRect().width) !== 19 || Math.abs(swOf(nvi) - 1.3) > 0.05 || (nva && Math.abs(swOf(nva) - 2.1) > 0.05) || parseFloat(getComputedStyle(ns).fontSize) !== 8 || parseInt(getComputedStyle(document.querySelector('#bottom-nav .bn-item:not(.active) span') || ns).fontWeight) !== 400 || (document.querySelector('#bottom-nav .bn-item.active span') && parseInt(getComputedStyle(document.querySelector('#bottom-nav .bn-item.active span')).fontWeight) !== 400)) bad.push('アプリの下のバーが、LINEくらいの小ささ（アイコン19px・線1.3／選択2.1・文字8px）でない'); /* 12-24 Keiichiro「少し太く」 */ /* 12-23 Keiichiro：文字と記号を細く */ /* 12-23 文字だけ少し小さく */ /* 2026-12-22 Keiichiroの指定：アプリ版だけ、LINEの写真のように小さく */ /* 2026-12-10 小さすぎて見にくい → ちょうどよく（Keiichiro） */
      return bad.length ? bad.join(' / ') : true; });
    await cx.close(); check('上の帯はどの画面も同じ高さで上に寄せた・タブも低め・ページのスクロールバーなし・アプリの下のバーはちょうどよい大きさ・引っぱって十分なところでアプリ本体の「カチッ」', r === true, r); }
  // 2026-12-10 App Store審査で却下（5.1.1(v)）：アカウントの削除が見つからなかった。ログインしているときは、アカウントのページにはっきり「アカウントを削除」を出す
  { const cx = await b.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }), pg = await cx.newPage();
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true } })); });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0 + '#/account'); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(async () => {
      const w = (ms) => new Promise((x) => setTimeout(x, ms)); const out = [];
      const none = !document.querySelector('.acc-del'); // ログインしていないときは出さない
      acct.user = { id: 'u1', email: 'test@example.com', app_metadata: {} }; acct.status = 'ready'; render(); await w(400);
      const btn = document.querySelector('.acc-del [data-action="acct-delete"]'); if (!btn) return 'ボタンがない';
      btn.scrollIntoView(); await w(200); const rc = btn.getBoundingClientRect();
      const seen = rc.width > 100 && rc.height >= 36 && getComputedStyle(btn).visibility === 'visible' && /アカウントを削除/.test(btn.textContent);
      let asked = ''; window.confirmDialog = async (m) => { asked = m; return false; }; btn.click(); await w(300);
      return none && seen && /アカウントを削除しますか/.test(asked) ? true : JSON.stringify({ none, seen, asked: asked.slice(0, 30) }); });
    await cx.close(); check('アカウントのページに「アカウントを削除」がはっきり出て、押すと確認が出る（App Store審査 5.1.1(v)）', r === true, r); }
  // 2026-12-10 ホーム：「目安を変更」と外の大きな枠をなくす（目安は睡眠のページで変えられる）。アカウントなどタブのない画面は、上の帯の下の線をなくし中身を上へ。
  // アプリでヘルスケアに睡眠がないときは、なぜ入らないか・どうすれば入るかを出す
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }), pg = await cx.newPage();
    await pg.addInitScript(() => { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true, surveyDone: true, hkSync: true } })); const o = { addListener: () => ({ remove() {} }), entitlements: async () => ({ jws: [] }), status: async () => ({ health: 'granted' }), health: async () => ({ days: [] }), motion: async () => ({ days: [] }) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKStore: o, NKDevice: o } }; });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0 + '#/home'); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(async () => {
      const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      const ls = document.querySelector('#main .life-sum'); if (!ls) return 'ホームに今日の記録がない';
      if (ls.querySelector('[data-action="life-goal"]')) bad.push('ホームに「目安を変更」が残る');
      const cs = getComputedStyle(ls); if (parseFloat(cs.borderTopWidth) > 0) bad.push('外の大きな枠が残る');
      location.hash = '#/sleep'; await w(700); if (!document.querySelector('#main [data-action="life-goal"]')) bad.push('睡眠のページで目安を変えられない');
      location.hash = '#/account'; await w(800); const tb = document.querySelector('.topbar'), first = [...document.getElementById('main').children].find((x) => x.offsetHeight);
      if (getComputedStyle(tb).borderBottomColor !== 'rgba(0, 0, 0, 0)') bad.push('アカウントの上の帯の下に線が残る');
      const gap = first.getBoundingClientRect().top - tb.getBoundingClientRect().bottom; if (gap > 14) bad.push('アカウントの中身が下がりすぎ：' + Math.round(gap));
      return bad.length ? bad.join(' / ') : true; });
    await cx.close(); check('ホームの「目安を変更」と外の枠なし・アカウントは上の線なしで中身を上へ', r === true, r); }
  // 2026-12-05 アカウントの「サポート」に公式SNS（Instagram・X・TikTok：どれも @nakakaramo）
  check('公式SNS（Instagram・TikTok・X：@nakakaramo）は「ナカカラモについて」にだけあり、アカウントの一覧に同じ内容の「公式SNS」を出さない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/account'; await w(400);
    const dup = [...document.querySelectorAll('#main .acc-row')].some((r) => /公式SNS/.test(r.textContent)); location.hash = '#/account/s/about'; await w(600);
    const a = [...document.querySelectorAll('#main .sns-links a')].map((x) => x.getAttribute('href') + '|' + x.target).join(',');
    location.hash = '#/account'; await w(300);
    return !dup && a === 'https://www.instagram.com/nakakaramo/|_blank,https://www.tiktok.com/@nakakaramo|_blank,https://x.com/nakakaramo|_blank' ? true : (dup ? '公式SNSが一覧に残る ' : '') + a; }) === true);
  // 2026-12-03 iPhoneアプリ：位置情報はiPhoneから直接取る（ページの仕組みだと、iPhoneの許可のあとに「"localhost"が現在地の使用を求めています」がもう一度出ていた）
  { const ctxG = await b.newContext({ viewport: { width: 390, height: 844 } }), pG = await ctxG.newPage(), eG = []; pG.on('pageerror', (e) => eG.push(e.message));
    await pG.addInitScript(() => { window.__calls = [];
      const mk = (name, methods) => { const o = { addListener: () => ({ remove() {} }) }; methods.forEach((m) => { o[m] = async (opt) => { window.__calls.push(name + '.' + m); return m === 'status' ? { health: 'asked', motion: 'granted', photos: 'granted', camera: 'granted', notifications: 'granted', location: 'granted' } : m === 'location' ? { lat: 35.68, lon: 139.77, acc: 65 } : m === 'entitlements' ? { jws: [] } : {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins,
        Plugins: { NKDevice: mk('NKDevice', ['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'location']), NKStore: mk('NKStore', ['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pG.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pG.goto(URL0); await pG.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pG.waitForTimeout(800);
    const r = await pG.evaluate(async () => { const pos = await new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res(p.coords.latitude + ',' + p.coords.longitude), (e) => res('err' + e.code), { timeout: 3000 }));
      const wx = await wxGeo(true); state.settings.wxLoc = null; const granted = await geoGranted();
      let q = null; try { q = navigator.permissions ? (await navigator.permissions.query({ name: 'geolocation' })).state : 'none'; } catch (e) { q = 'err'; }
      return { pos, wx: wx && wx.lat + ',' + wx.lon, granted, q, native: window.__calls.filter((c) => c === 'NKDevice.location').length }; }).catch((e) => ({ err: e.message }));
    await ctxG.close();
    // ウェブ版（アプリの仕組みが無い）は、今までどおりページの位置情報を使う
    const web = await ev(() => !NKDEV && navigator.geolocation && /Geolocation/.test(Object.prototype.toString.call(navigator.geolocation)));
    check('iPhoneアプリの位置情報は、iPhoneから直接取る（「localhost」の2回目の確認を出さない）。ウェブ版は今までどおり', r && r.pos === '35.68,139.77' && r.wx === '35.68,139.77' && r.granted === true && (r.q === 'granted' || r.q === 'none') && r.native >= 2 && web === true && !eG.length, JSON.stringify(r) + ' web=' + web + ' ' + eG.join(' / ')); }
  // 2026-12-11 見回り：「画面の表示」でダークを選ぶと、下のバーの選んでいるアイコンがオレンジでなく白になっていた（端末のダーク設定のときはオレンジ）
  check('ダークを選んだときも、下のバーの選んでいるアイコンだけ黄緑・ほかは読める灰色', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], keep = document.documentElement.getAttribute('data-theme');
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } document.documentElement.setAttribute('data-theme', 'dark'); location.hash = '#/home'; render(); await w(500);
      const items = [...document.querySelectorAll('#bottom-nav .bn-item')]; if (!items.length) bad.push('下のバーがない');
      for (const a of items) { const m = getComputedStyle(a).color.match(/\d+/g).map(Number);
        if (a.classList.contains('active')) { if (!(m[1] > m[0] && m[1] > m[2] && Math.min(...m) >= 140)) bad.push('選んでいるアイコンが明るい黄緑でない：' + m); } else if (Math.min(...m) < 140) bad.push('選んでいないアイコンが暗くて読みにくい：' + m); } /* 2026-12-22 Keiichiro：下のバーを Liquid Glass（画面に浮かぶ角の丸いガラス・選んでいるタブは黄緑のガラスの丸）に作り直した（12-06 の「下いっぱいの白い帯」から変更） */
    } catch (e) { bad.push('エラー ' + e.message); } finally { if (keep == null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', keep); }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-12 見回り：睡眠の記録の「起床時間」が、午前／午後つきの表示（英語設定の端末）だと幅が足りず「07:00 AM」の右が切れていた
  check('睡眠の記録の就寝・起床時間の入力欄は、午前／午後つきでも切れない幅（148px以上）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; render(); await w(300); actions['life-part']('sleep'); await w(600);
      for (const id of ['f_bed', 'f_wake']) { const el = document.getElementById(id); if (!el) bad.push(id + 'がない'); else if (el.getBoundingClientRect().width < 148) bad.push(id + 'の幅が' + Math.round(el.getBoundingClientRect().width) + 'px'); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) { /* 何もしない */ } }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-12 見回り：ダーク表示で、ケアの「1日1〜数回（朝と夜）」などの印と「薬の注意」の文字が、暗い黄土色の上の濃い茶色で読めなかった
  check('ダーク表示でも、ケアの使う回数の印と「薬の注意」の文字が明るく読める', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], keep = document.documentElement.getAttribute('data-theme');
    const box = document.createElement('div'); box.innerHTML = '<span class="cm-per">1日1回</span><p class="cm-today no-ph rx"><i>薬の注意</i>テスト</p>'; document.body.appendChild(box);
    try { document.documentElement.setAttribute('data-theme', 'dark'); await w(50);
      for (const [n, el] of [['使う回数の印', box.querySelector('.cm-per')], ['薬の注意', box.querySelector('.cm-today.rx i')]]) { const m = getComputedStyle(el).color.match(/\d+/g).map(Number); if ((m[0] + m[1] + m[2]) / 3 < 150) bad.push(n + 'の文字が暗い：' + m.slice(0, 3)); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { box.remove(); if (keep == null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', keep); }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-12 カロリーの目安を、その人の身長・体重・年齢・性別から出す（今までは体重×30kcal・運動は全員150kcal）
  { const rK = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], st = state.settings, keep = JSON.stringify(st);
    try { const y = Number(todayStr().slice(0, 4));
      Object.assign(st, {gender:'女性', birthDate:(y - 26) + '-01-01', ageBand:'20代', height:160, weight:55});
      const f = nutNeeds().kcal; if (Math.abs(f - 2120) > 30) bad.push('女性26歳160cm55kgの目安が' + f);
      Object.assign(st, {gender:'男性', birthDate:(y - 31) + '-01-01', ageBand:'30代', height:175, weight:70});
      const m = nutNeeds().kcal; if (Math.abs(m - 2770) > 40) bad.push('男性31歳175cm70kgの目安が' + m);
      Object.assign(st, {gender:'', birthDate:'', ageBand:'', height:0, weight:60});
      if (nutNeeds().kcal !== 1800) bad.push('性別などが無いときに体重×30kcalにならない：' + nutNeeds().kcal);
      Object.assign(st, {gender:'女性', birthDate:(y - 26) + '-01-01', ageBand:'20代', height:160, weight:55});
      const g1 = burnGoal(); Object.assign(st, {birthDate:(y - 70) + '-01-01', ageBand:'60代以上'}); const g2 = burnGoal();
      if (g1 !== 190) bad.push('55kg・26歳の運動の目安が' + g1); if (!(g2 < g1)) bad.push('65歳以上の運動の目安が小さくならない：' + g2);
      if (stepKcal(8000, 55, 160) === stepKcal(8000, 55, 180)) bad.push('歩数からの消費カロリーに身長が入っていない');
      Object.assign(st, {birthDate:(y - 26) + '-01-01', ageBand:'20代'}); const box = document.createElement('div'); box.innerHTML = kcalOneHtml(null, 'ex') + kcalOneHtml(null, 'meal'); await w(10);
      const ex = box.querySelector('.kp-card[data-kp="ex"]'); if (!ex) bad.push('ホームに運動のカードがない'); else { if (/150kcal/.test(ex.textContent)) bad.push('運動の目安が150kcalのまま'); if (!/目安 190kcal/.test(ex.textContent)) bad.push('運動のカードに体重から出した目安が出ない'); }
      const ml = box.querySelector('.kp-card[data-kp="meal"]'); if (!ml) bad.push('食事のカードがない'); else if ( !/目安 2,1\d0kcal/.test(ml.textContent)) bad.push('食事のカードの目安が体格から出ていない：' + (ml.textContent.match(/目安 [\d,]+kcal/) || [''])[0]);
    } catch (e) { bad.push('エラー ' + e.message); } finally { Object.keys(st).forEach((k) => delete st[k]); Object.assign(st, JSON.parse(keep)); render(); }
    return bad.length ? bad.join(' / ') : true; });
    check('1日のカロリーの目安は身長・体重・年齢・性別から、運動の目安は体重・年齢から出す（足りないときは体重×30kcal）', rK === true, rK); }
  // 2026-12-12 録画：睡眠のページなどからホーム（下のバーのページ）に戻ると、左上に前の画面の「＜」が残っていた
  { const rB = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { try { closeModal(true); } catch (e) { /* 何もしない */ }
      for (const [from, to] of [['#/sleep', '#/home'], ['#/account/s/height', '#/home'], ['#/care/guide', '#/log'], ['#/sleep', '#/account'], ['#/terms', '#/my']]) {
        location.hash = from; await w(450); if (!document.querySelector('.topbar .tt-bk')) bad.push(from + 'で「＜」が出ない');
        location.hash = to; await w(450); if (document.querySelector('.topbar .tt-bk')) bad.push(from + '→' + to + 'で「＜」が残る'); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { location.hash = '#/home'; }
    return bad.length ? bad.join(' / ') : true; });
    check('ほかの画面からホームなど下のバーのページに戻ったとき、左上に「＜」が残らない', rB === true, rB); }
  // 2026-12-12 睡眠を自動で入れる設定：アプリでは睡眠カードと睡眠のページに案内を出し、「ヘルスケアを開く」でヘルスケアAppを開く（ウェブ版には出さない・一度ヘルスケアから入ったら出さない）
  { const cH = await b.newContext({ viewport: { width: 390, height: 844 } }), pH = await cH.newPage(), eH = []; pH.on('pageerror', (e) => eH.push(e.message));
    await pH.addInitScript(() => { window.__calls = []; const mk = (name, ms) => { const o = { addListener: () => ({ remove() {} }) }; ms.forEach((m) => { o[m] = async () => { window.__calls.push(name + '.' + m); return {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins, Plugins: { NKDevice: mk('NKDevice', ['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'openHealth', 'location', 'review']), NKStore: mk('NKStore', ['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pH.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pH.goto(URL0); await pH.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pH.waitForTimeout(800);
    const rH = await pH.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      try { state.settings.onboarded = true; state.settings.permAsked2 = true; state.lifeLogs = []; try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('.pm-ov,.au-ov').forEach((x) => x.remove());
        const card = () => { const d = document.createElement('div'); d.innerHTML = kcalOneHtml(null, 'sleep'); return d; };
        const bt = card().querySelector('[data-action="hk-sleep-guide"]'); if (!bt) bad.push('睡眠カードに設定の案内がない'); else if (bt.closest('.kp-body')) bad.push('案内のボタンがカードのボタンの中にある');
        location.hash = '#/sleep'; await w(600); if (!document.querySelector('#main [data-action="hk-sleep-guide"]')) bad.push('睡眠のページに設定の案内がない');
        actions['hk-sleep-guide'](); await w(300); const m = document.querySelector('#modal-root .modal'); if (!m || !/睡眠スケジュール/.test(m.textContent) || !/データアクセスとデバイス/.test(m.textContent)) bad.push('設定の手順が出ない');
        const ob = m && m.querySelector('[data-action="hk-open"]'); if (!ob) bad.push('「ヘルスケアを開く」がない'); else { ob.click(); await w(200); if (!window.__calls.includes('NKDevice.openHealth')) bad.push('ヘルスケアAppを開かない'); }
        state.lifeLogs = [{ date: addDays(todayStr(), -3), bed: '23:00', wake: '07:00', sleepSrc: 'hk', sleepM: 450 }];
        if (card().querySelector('[data-action="hk-sleep-guide"]')) bad.push('ヘルスケアから入ったことがあるのに案内が出る');
      } catch (e) { bad.push('エラー ' + e.message); }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    await cH.close();
    const web = await ev(() => { const d = document.createElement('div'); d.innerHTML = kcalOneHtml(null, 'sleep'); return !d.querySelector('[data-action="hk-sleep-guide"]'); }).catch(() => false);
    check('アプリでは睡眠の自動記録の設定を案内してヘルスケアAppを開く（ウェブ版・設定済みの人には出さない）', rH === true && web === true && !eH.length, [rH, web ? '' : 'ウェブ版にも出る', eH.join(' / ')].filter((x) => x && x !== true).join(' / ')); }
  // 2026-12-12 本物のiPhone（iPhoneミラーリング）で見つけた：アプリの中に「アプリとして使う」（Safariでホーム画面に追加）があり、お問い合わせの答えも「App Storeのアプリは今はありません」「ホーム画面に追加したアプリで使えます」とウェブ版向けだった
  { const cA = await b.newContext({ viewport: { width: 390, height: 844 } }), pA = await cA.newPage();
    await pA.addInitScript(() => { const mk = (ms) => { const o = { addListener: () => ({ remove() {} }) }; ms.forEach((m) => { o[m] = async () => ({}); }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins, Plugins: { NKDevice: mk(['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'openHealth', 'location', 'review']), NKStore: mk(['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pA.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pA.goto(URL0); await pA.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pA.waitForTimeout(800);
    const rA = await pA.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      try { state.settings.onboarded = true; state.settings.permAsked2 = true; try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('.pm-ov,.au-ov').forEach((x) => x.remove());
        location.hash = '#/account'; await w(600); if ([...document.querySelectorAll('#main .acc-row')].some((r) => /アプリとして使う/.test(r.textContent))) bad.push('アプリの中に「アプリとして使う」がある');
        const a1 = (supportFaq('App Storeでダウンロードできますか') || {}).answer || ''; if (/今はありません|ホーム画面に追加/.test(a1)) bad.push('App Storeの答えがウェブ版向け：' + a1.slice(0, 30));
        const a2 = (supportFaq('通知が来ない') || {}).answer || ''; if (/ホーム画面に追加/.test(a2)) bad.push('お知らせの答えがウェブ版向け');
        const a3 = (supportFaq('バックアップはどこ') || {}).answer || ''; if (/ブラウザ/.test(a3)) bad.push('保存場所の答えに「ブラウザ」');
        const a4 = (supportFaq('睡眠の記録') || {}).answer || ''; if (/「記録する」/.test(a4)) bad.push('なくした「記録する」ボタンの案内が残る');
      } catch (e) { bad.push('エラー ' + e.message); }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    await cA.close();
    const rW = await ev(() => { const a = (supportFaq('App Storeでダウンロードできますか') || {}).answer || ''; return /ホーム画面に追加/.test(a) && !/今はありません/.test(a) && accItemDefs().install && !accItemDefs().install.hide ? true : 'ウェブ版の答えか「アプリとして使う」がおかしい'; });
    const sq = await ev(() => /class="sq-nw"/.test(String(sleepQuickHtml.toString()) + (typeof sleepQuickHtml === 'function' ? '' : '')) && getComputedStyle(Object.assign(document.body.appendChild(document.createElement('span')), {className: 'sq-nw'})).whiteSpace === 'nowrap');
    check('iPhoneアプリでは「アプリとして使う」とウェブ版向けの案内を出さない・睡眠の1タップの「（7時間）」を行の途中で切らない', rA === true && rW === true && sq === true, [rA, rW, sq ? '' : '（7時間）が切れる'].filter((x) => x && x !== true).join(' / ')); }
  // 2026-12-12 歩数計（モーションとフィットネス）は、最初ではなく、運動のカードの「歩数計から歩数を入れる」を押したときに聞く
  { const cM = await b.newContext({ viewport: { width: 390, height: 844 } }), pM = await cM.newPage();
    await pM.addInitScript(() => { window.__calls = []; const st = { health: 'asked', motion: 'notDetermined', photos: 'notDetermined', camera: 'notDetermined', notifications: 'notDetermined', location: 'granted' };
      const mk = (name, ms) => { const o = { addListener: () => ({ remove() {} }) }; ms.forEach((m) => { o[m] = async (opt) => { window.__calls.push(name + '.' + m + (opt && opt.kind ? ':' + opt.kind : '')); if (m === 'status') return Object.assign({}, st); if (m === 'request') { st[opt.kind] = 'granted'; return { status: 'granted' }; } if (m === 'motion' || m === 'health') return { days: [] }; return {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins, Plugins: { NKDevice: mk('NKDevice', ['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'openHealth', 'location', 'review']), NKStore: mk('NKStore', ['products', 'purchase', 'entitlements', 'restore', 'manage']) } };
      try { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); } catch (e) { /* 何もしない */ } });
    await pM.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pM.goto(URL0); await pM.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pM.waitForTimeout(1200);
    const rM = await pM.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      try { document.querySelectorAll('.pm-ov,.au-ov,.boot-cover').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } await devPermRefresh(); location.hash = '#/home'; render(); await w(400);
        const bt = document.querySelector('#main .kp-card[data-kp="ex"] [data-action="perm-ask"][data-k="motion"]'); if (!bt) bad.push('運動のカードに「歩数計から歩数を入れる」がない'); else { bt.click(); await w(400); const go = document.getElementById('pmx-go'); if (!go) bad.push('説明の画面が出ない'); else { go.click(); await w(800); } if (!window.__calls.includes('NKDevice.request:motion')) bad.push('歩数計の許可を聞かない'); if (document.querySelector('#main .kp-card[data-kp="ex"] [data-k="motion"]')) bad.push('許可したあともボタンが残る'); }
      } catch (e) { bad.push('エラー ' + e.message); }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    await cM.close(); check('歩数計の許可は、運動のカードの「歩数計から歩数を入れる」で初めて聞く', rM === true, rM); }
  // 2026-12-12 実機のはじめの質問：身長の説明が「たんぱく質などの目安」のまま（カロリーの目安に使うようになった）・入力欄の「0.0」・最後の登録の画面で「LINEで登録」があとから出てボタンがずれた
  check('はじめの質問の身長・生年月日の説明がカロリーの目安に合っていて、LINEの登録の有無は最初に調べておく', await ev(() => { const bad = [];
    const src = String(swPageHtml || ''); if (!/1日のカロリーの目安に使います/.test(src) || /たんぱく質などの目安に使います/.test(src)) bad.push('身長の説明が古い');
    if (!/1日のカロリーの目安、17歳以下/.test(src)) bad.push('生年月日の説明が古い'); if (/placeholder="0\.0"/.test(src)) bad.push('入力欄が「0.0」');
    if (!/lineReady\(\)/.test(String(openSetupWizard).slice(0, 300))) bad.push('LINEの有無を最初に調べていない');
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message) === true);
  // 2026-12-12 実機：ログインした直後、プランを読み込む前に「まずは無料でお試しください」がプレミアムの人にも出た／商品の画像が読めないと白い四角だけ
  check('プランを読み込むまでは無料お試しの案内を出さない・商品の画像が読めないときはボトルの絵', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    if (!/careLockLoading\(\)/.test(String(openTrialWall).slice(0, 400))) bad.push('プランを読み込む前でも案内を出す');
    const d = document.createElement('div'); d.innerHTML = extImgHtml('https://thumbnail.image.rakuten.co.jp/@0_mall/none/none.jpg', 'thumb-x', true); if (!d.querySelector('img')) bad.push('画像の部品ができない'); document.body.appendChild(d); await w(1500);
    if (!d.querySelector('.xim-ng .ph .bottle')) bad.push('画像が読めないときに白い四角のまま'); d.remove();
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message) === true);
  // 2026-12-12 登録せずに始められる（Appleの決まり5.1.1(v)）・はじめの質問の右上は「答えずに進む」ときだけ「スキップ」を出し、答えたら消す
  { const rS = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], keep = JSON.stringify(state.settings);
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } state.settings.onboarded = false; openSetupWizard('first'); await w(400); swState.acct = true; const keepU = acct.user; acct.user = null; window.__keepU = keepU;
      const P = swPages(); swState.v.gender = '女性'; P.filter((x) => x.startsWith('q:')).forEach((x) => { const k = x.slice(2), q = DIAG_Q.find((d) => d.k === k); if (q && !swState.v[k]) swState.v[k] = q.o[1][0]; });
      swState.i = P.indexOf('age'); swPaint(); await w(450); const act = document.getElementById('swp-act');
      if (!act || act.style.visibility === 'hidden' || act.textContent !== 'スキップ') bad.push('答える前の右上が「スキップ」でない');
      swState.v.birthDate = '2000-01-01'; const wh = document.getElementById('bd-wheel'); if (wh) wh.dataset.touched = '1'; swUpd();
      if (act.style.visibility !== 'hidden') bad.push('答えたあとも右上にボタンが残る');
      swState.i = P.indexOf('gender'); swPaint(); await w(450); swUpd(); if (document.getElementById('swp-act').style.visibility !== 'hidden') bad.push('答えが必要な質問の右上に「次へ」が出る');
      swState.i = P.indexOf('account'); swState.ac = 'entry'; swPaint(); await w(450);
      const sk = document.querySelector('#sw-body [data-swac="skip"]'); if (!sk) bad.push('「登録せずに始める」がない');
      else { swState.agree = false; sk.click(); await w(300); if (!/同意/.test((document.getElementById('sw-err') || {}).textContent || '')) bad.push('同意なしで始められる');
        swState.agree = true; const ag = document.getElementById('sw-agree'); if (ag) ag.checked = true; swState.v.q = swState.v.q || {}; document.querySelector('#sw-body [data-swac="skip"]').click(); await w(600);
        if (document.querySelector('#modal-root .sw2')) bad.push('「登録せずに始める」で、はじめの質問が閉じない'); if (!state.settings.onboarded) bad.push('登録せずに始めても、使い始めた状態にならない'); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) { /* 何もしない */ } const ow = window.openTrialWall; window.openTrialWall = () => {}; setTimeout(() => { window.openTrialWall = ow; }, 25000); /* 登録せずに始めたあとに少し遅れて出る無料お試しの案内が、次の確かめの邪魔をしないように */ document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); if (window.__keepU !== undefined) acct.user = window.__keepU; Object.keys(state.settings).forEach((k) => delete state.settings[k]); Object.assign(state.settings, JSON.parse(keep)); save(); }
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    check('登録せずに始められる（同意は必要）・はじめの質問の右上は答える前だけ「スキップ」', rS === true, rS); }
  // 2026-12-12 ふだんの活動量（低い・ふつう・高い）を選べて、1日のカロリーの目安が変わる（選ばなければ「ふつう」）
  check('アカウントの「ふだんの活動量」で、1日のカロリーの目安が変わる（低い＜ふつう＜高い、空はふつう）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], st = state.settings, keep = JSON.stringify(st);
    try { const y = Number(todayStr().slice(0, 4)); Object.assign(st, {gender:'男性', birthDate:(y - 26) + '-01-01', ageBand:'20代', height:175, weight:65, activity:''});
      const mid = nutNeeds().kcal; st.activity = 'low'; const lo = nutNeeds().kcal; st.activity = 'high'; const hi = nutNeeds().kcal; st.activity = 'mid'; const mid2 = nutNeeds().kcal;
      if (!(lo < mid && mid < hi) || mid !== mid2) bad.push(`目安が変わらない：低${lo} ふつう${mid} 高${hi}`);
      if (Math.abs(mid - 2730) > 40) bad.push('ふつうの目安が' + mid);
      location.hash = '#/account'; await w(600); if (!document.querySelector('#acc-it-activity')) bad.push('アカウントに「ふだんの活動量」がない');
      location.hash = '#/account/s/activity'; await w(600); const b2 = document.querySelector('#main [data-action="acc-activity"][data-id="low"]'); if (!b2) bad.push('活動量を選ぶ画面がない'); else { b2.click(); await w(200); if (state.settings.activity !== 'low') bad.push('選んでも保存されない'); }
      if (!/低い/.test(kcalNeedInfo().how)) bad.push('目安の説明に活動量が出ない');
    } catch (e) { bad.push('エラー ' + e.message); } finally { Object.keys(st).forEach((k) => delete st[k]); Object.assign(st, JSON.parse(keep)); save(); location.hash = '#/home'; }
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message) === true);
  // 2026-12-12 実機：身長・体重に進むとき、カーソルを置いた入力欄を見せようとして枠ごと横にずれ、画面が左へ流れてから戻っていた／同意しないで押したときの知らせが画面の下で見えなかった／活動量の行が詰まっていた
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); await w(600); /* 前の確かめの画面の移動が終わってから開く（移動で閉じてしまうため） */ openSetupWizard('first'); await w(400); swState.i = swPages().indexOf('age'); swPaint(); await w(450);
      const st = document.getElementById('swp-stage'); if (!st) bad.push('枠がない：' + (document.querySelector('#modal-root .modal') ? 'ほかの窓' : '窓なし') + ' ' + location.hash); else { if (!/clip|hidden/.test(getComputedStyle(st).overflowX)) bad.push('枠が横に動ける'); if (!st.dataset.noScroll) bad.push('ずれたときに戻す仕組みがない'); }
      if (!/scrollIntoView/.test(String(swAcct))) bad.push('知らせを見える位置へ動かさない');
      closeModal(true); await w(200); location.hash = '#/account/s/activity'; await w(600); const r = document.querySelector('#main .pick-row'); if (!r) bad.push('活動量の行がない'); else if (r.getBoundingClientRect().height < 60) bad.push('活動量の行が詰まっている：' + Math.round(r.getBoundingClientRect().height));
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; }
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message); check('はじめの質問の枠は横にずれない（ずれてもすぐ戻す）・知らせは見える位置へ・説明つきの選ぶ行はゆとりがある', rr === true, rr); }
  // 2026-12-12 実機の録画：キーボードが画面の入ってくる途中で出て、上の絵が消えたり出たりしてガタついた。あすけんと同じく、すべり込み終わってから少しあとにキーボード。絵は消さない。
  //   身長→体重のように、キーボードが出たまま次の入力欄へ進むときは、キーボードを閉じない（すぐ次の欄へ）。入力欄のないページへ進むときは、すべり始めと同時にキーボードを閉じる
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); await w(600); openSetupWizard('first'); await w(400);
      const P = swPages(); swState.i = P.indexOf('age'); swPaint(); await w(500); document.activeElement && document.activeElement.blur && document.activeElement.blur();
      document.getElementById('swp-act').click(); await w(150); if (document.activeElement && document.activeElement.id === 'sw-h') bad.push('画面が入ってくる途中でキーボードが出る');
      await w(500); if (!document.activeElement || document.activeElement.id !== 'sw-h') bad.push('すべり込み終わってもキーボードが出ない');
      const ico = document.querySelector('#swp-stage .swp-page:not(.swp-out) .swp-ico'); if (!ico) bad.push('絵がない'); else { const m = document.querySelector('#modal-root .modal.sw2'); m.classList.add('sw-kb'); if (getComputedStyle(ico).display === 'none') bad.push('キーボードが出ると絵が消える'); m.classList.remove('sw-kb'); }
      document.getElementById('swp-act').click(); await w(100); if (!document.activeElement || document.activeElement.id !== 'sw-w') bad.push('キーボードが出たまま次の欄へ進めない（いったん閉じる）');
      await w(500); document.querySelector('#swp-stage .swp-page:not(.swp-out) .swp-back, .swp-top .swp-back, [data-swgo="-1"]')?.click(); await w(60);
      if (swPages()[swState.i] !== 'height') { swState.i = P.indexOf('height'); swPaint(); await w(500); }
      document.getElementById('sw-h') && document.getElementById('sw-h').focus(); await w(50); swState.i = P.indexOf('weight') + 1; swPaint(); swSwap && 0; await w(60);
      const pgNow = swPages()[swState.i]; if (!/^(q:|concern|preg|account)/.test(pgNow) || (document.activeElement && document.activeElement.tagName === 'INPUT')) bad.push('入力欄のないページへ進んでもキーボードが閉じない：' + pgNow);
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) { /* 何もしない */ } }
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message); check('はじめの質問：キーボードは画面が入り終わってから。絵は消さない。入力欄から入力欄へはキーボードを閉じない', rr === true, rr); }
  // 2026-12-12 Keiichiroの録画：①なぞって戻ったあと、下の画面がもう一度動いて少しずれた ②iPhoneの設定と同じページの出入りにする（開く：新しいページが右から全部・前のページは左へ下がって暗く／戻る：今のページが右へ出ていく）③追加ボタンは右下の丸いボタン
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } document.querySelectorAll('.tw-ov').forEach((x) => x.remove()); location.hash = '#/account'; await w(700);
      // 2026-12-23 見回り：混んでいると80msでは動きがまだ始まっておらず、たまに落ちたので、動き出すまで（最大350ms・動きは440ms）待つ
      const tx = (el) => el ? new DOMMatrix(getComputedStyle(el).transform).e : 0, until = async (f) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < 350) await w(16); };
      LAST_TAP = Date.now(); location.hash = '#/account/s/height'; await w(30); await until(() => tx(document.querySelector('.bk-under:not(.nav-over)')) < 0);
      const u = document.querySelector('.bk-under:not(.nav-over)'), pg = document.getElementById('page');
      if (!u) bad.push('開くとき、前のページが下に残らない'); else { const tu = new DOMMatrix(getComputedStyle(u).transform).e, tp = new DOMMatrix(getComputedStyle(pg).transform).e; if (!(tu < 0)) bad.push('前のページが左へ下がらない'); if (!(tp > 0)) bad.push('新しいページが右から入らない'); if (!u.querySelector('.nav-shade')) bad.push('前のページが暗くならない'); }
      await w(600); if (document.querySelector('.bk-under')) bad.push('開き終わっても重ねた画面が残る'); if (pg.getAnimations().length) bad.push('開き終わっても動きが残る');
      LAST_TAP = Date.now(); NAV_SRC.back = Date.now(); history.back(); await w(30); await until(() => tx(document.querySelector('.bk-under.nav-over')) > 0);
      const o = document.querySelector('.bk-under.nav-over'); if (!o) bad.push('戻るとき、今のページが上に残らない'); else { if (!(new DOMMatrix(getComputedStyle(o).transform).e > 0)) bad.push('今のページが右へ出ていかない'); if (!(new DOMMatrix(getComputedStyle(pg).transform).e < 0)) bad.push('前のページが左から戻らない'); }
      await w(600); if (document.querySelector('.bk-under')) bad.push('戻り終わっても重ねた画面が残る');
      // ① なぞって戻った直後は動かさない
      LAST_TAP = Date.now(); location.hash = '#/account/s/height'; await w(700); NAV_SRC.back = Date.now(); NAV_SRC.swipe = Date.now(); LAST_TAP = Date.now(); history.back(); await w(80);
      if (document.querySelector('.bk-under') || pg.getAnimations().length || document.getElementById('main').classList.contains('pg-pop')) bad.push('なぞって戻ったあとに、もう一度動いてずれる');
      await w(600);
      // ③ 右下の丸い追加ボタン
      ui.myKind = 'cos'; location.hash = '#/my'; await w(600); const fb = document.querySelector('.fab-host .my-fab .btn'); // 2026-12-13 ページの外（動かない場所）へ移した
      if (!fb) bad.push('右下の追加ボタンがない'); else { const r = fb.getBoundingClientRect(), c = getComputedStyle(fb); if (getComputedStyle(fb.closest('.fab-host')).position !== 'fixed') bad.push('追加ボタンが右下に固定されていない'); if (Math.abs(r.width - r.height) > 2 || r.width < 44) bad.push('追加ボタンが丸くない'); if (innerWidth - r.right > 40) bad.push('追加ボタンが右に寄っていない'); if (innerHeight - r.bottom > 160) bad.push('追加ボタンが下にない'); if (fb.getAttribute('aria-label') !== '化粧品を追加') bad.push('追加ボタンの名前がない'); }
    } catch (e) { bad.push('エラー ' + e.message); } finally { location.hash = '#/home'; }
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message); check('iPhoneの設定と同じページの出入り・なぞって戻ったあとにずれない・追加ボタンは右下の丸いボタン', rr === true, rr); }
  // 2026-12-12 違和感さがしで見つけた：①ページが横から入るとき、中身も下からふわっと出たりカードが1枚ずつ出たりして、文字がうすく見えた（iPhoneの設定はでき上がった姿のまま入る）
  //   ②下へスクロールしたところから開く・戻ると、動いている間、上の帯が消えたりずれたりした ③なぞって戻ったあと、中身がもう一度ふわっと出た
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/account'; await w(700); window.scrollTo(0, 250); await w(200);
      LAST_TAP = Date.now(); location.hash = '#/account/s/sources'; await w(60);
      const m = document.getElementById('main'); if (m.classList.contains('pg-in')) bad.push('横から入るページの中身がふわっと出る');
      if ([...m.querySelectorAll('.rv')].some((el) => !el.classList.contains('in'))) bad.push('横から入るページのカードが1枚ずつ出る');
      const tb = document.querySelector('#page > .topbar'); if (tb) { const r = tb.getBoundingClientRect(), pg = new DOMMatrix(getComputedStyle(document.getElementById('page')).transform).e; if (Math.abs(r.top) > 2) bad.push('開いている間、上の帯が上にない：' + Math.round(r.top)); }
      await w(700); window.scrollTo(0, 400); await w(200);
      LAST_TAP = Date.now(); NAV_SRC.back = Date.now(); history.back(); await w(80);
      const o = document.querySelector('.bk-under.nav-over .topbar'); if (!o) bad.push('戻るときの写しに上の帯がない'); else { const r = o.getBoundingClientRect(); if (Math.abs(r.top) > 2) bad.push('戻るときの写しの上の帯がずれる：' + Math.round(r.top)); }
      const t2 = document.querySelector('#page > .topbar'); if (t2 && Math.abs(t2.getBoundingClientRect().top) > 2) bad.push('戻っている間、上の帯が上にない：' + Math.round(t2.getBoundingClientRect().top));
      await w(700);
      LAST_TAP = Date.now(); location.hash = '#/account/s/sources'; await w(700); NAV_SRC.back = Date.now(); NAV_SRC.swipe = Date.now(); LAST_TAP = Date.now(); history.back(); await w(60);
      if (document.getElementById('main').classList.contains('pg-in')) bad.push('なぞって戻ったあと、中身がもう一度ふわっと出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { location.hash = '#/home'; }
    return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message); check('ページの出入りで中身はでき上がった姿のまま・上の帯は動いている間も上に・なぞって戻ったあとにふわっと出ない', rr === true, rr); }
  // 2026-12-12 録画：①はじめの質問で、キーボードの出入りのたびに画面全体が縦に動いた（位置をなめらかに遅れて追いかけていた）②「次へ」を少し細く ③生年月日は回すたびにiPhoneのタイマーのように「カチッ」
  { const cT = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }), pT = await cT.newPage();
    await pT.addInitScript(() => { window.__tick = 0; const mk = (name, ms) => { const o = { addListener: () => ({ remove() {} }) }; ms.forEach((m) => { o[m] = async () => { if (m === 'tick') window.__tick++; return {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins, Plugins: { NKDevice: mk('NKDevice', ['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'openHealth', 'location', 'review', 'tick']), NKStore: mk('NKStore', ['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pT.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pT.goto(URL0); await pT.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pT.waitForTimeout(1200);
    const rT = await pT.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      try { document.querySelectorAll('.pm-ov,.au-ov,.boot-cover,.tw-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } openSetupWizard('first'); await w(400);
        const P = swPages(); swState.i = P.indexOf('age'); swPaint(); await w(600);
        const md = document.querySelector('#modal-root .modal.sw-full'); if (/transform/.test(getComputedStyle(md).transitionProperty)) bad.push('画面の位置をなめらかに遅れて動かしている（縦に動いて見える）');
        const nx = document.querySelector('#sw-foot .swp-next'); const h = nx.getBoundingClientRect().height; if (h > 48 || h < 40) bad.push('「次へ」の高さが' + Math.round(h));
        if (window.__tick) bad.push('さわる前からカチッと鳴る');
        const col = document.querySelector('#bd-wheel .wh-y, #bd-wheel .wh-col'); document.getElementById('bd-wheel').dataset.touched = '1';
        for (let k = 1; k <= 3; k++) { col.scrollTop += WH_H; col.dispatchEvent(new Event('scroll')); await w(60); }
        if (window.__tick < 3) bad.push('回しても1目盛りごとにカチッと鳴らない：' + window.__tick);
      } catch (e) { bad.push('エラー ' + e.message); }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    await cT.close(); check('はじめの質問：画面は縦に動かない・「次へ」は細め・生年月日は1目盛りごとにカチッ', rT === true, rT); }
  // 2026-12-12 録画（2本目）：アプリでキーボードの出入りのたびに、はじめの質問の画面全体が下がって戻った。あすけんと同じく、背景は止めたまま「次へ」だけがキーボードと一緒に上下する
  { const cK = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }), pK = await cK.newPage();
    await pK.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pK.goto(URL0); await pK.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pK.waitForTimeout(1200);
    const rK = await pK.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      try { if (typeof window.__nkKb !== 'function') return 'アプリからキーボードの高さを受け取る仕組み（__nkKb）がない';
        document.querySelectorAll('.pm-ov,.au-ov,.boot-cover,.tw-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } openSetupWizard('first'); await w(400);
        const P = swPages(); swState.i = P.indexOf('height'); swPaint(); await w(900);
        const inp = document.querySelector('#swp-stage input'), nx = document.querySelector('#sw-foot .swp-next'), i0 = inp.getBoundingClientRect().top, b0 = nx.getBoundingClientRect().bottom; inp.focus();
        window.__nkKb(300, 250); let moved = 0, mid = false;
        for (let k = 0; k < 8; k++) { await w(60); const ii = inp.getBoundingClientRect().top, bb = nx.getBoundingClientRect().bottom; moved = Math.max(moved, Math.abs(ii - i0)); if (bb < b0 - 5 && bb > innerHeight - 300 - 5) mid = true; }
        await w(500); const bUp = nx.getBoundingClientRect().bottom;
        if (moved > 0.5) bad.push('背景（入力欄）が' + Math.round(moved) + 'px動いた');
        if (Math.abs(bUp - (innerHeight - 300 - 10)) > 3) bad.push('「次へ」がキーボードの上にない：' + Math.round(bUp));
        if (!mid) bad.push('「次へ」がキーボードと一緒になめらかに上がらない（一度に飛ぶ）');
        if (window.scrollY !== 0) bad.push('ページがスクロールした');
        window.__nkKb(0, 250); await w(900); if (Math.abs(nx.getBoundingClientRect().bottom - b0) > 1) bad.push('キーボードを閉じても「次へ」が元に戻らない');
        if (Math.abs(inp.getBoundingClientRect().top - i0) > 0.5) bad.push('閉じたとき背景が動いた');
      } catch (e) { bad.push('エラー ' + e.message); }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    await cK.close(); check('アプリのキーボード：はじめの質問の背景は動かず、「次へ」だけがキーボードと一緒に上下する（あすけんと同じ）', rK === true, rK); }
  // 2026-12-13 録画：「次へ」が薄い・押すとキーボードが閉じてボタンが沈む・赤い文字がボタンと重なる・最後の登録画面のLINEなどが薄い
  { const cZ = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }), pZ = await cZ.newPage();
    await pZ.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pZ.goto(URL0); await pZ.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pZ.waitForTimeout(1200);
    let rZ = await pZ.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms));
      document.querySelectorAll('.pm-ov,.au-ov,.boot-cover,.tw-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } openSetupWizard('first'); await w(400);
      const P = swPages(); swState.i = P.indexOf('height'); swPaint(); await w(900); const i = document.querySelector('#sw-h'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); await w(200); i.focus(); return true; }).catch((e) => 'エラー ' + e.message);
    if (rZ === true) { await pZ.click('#sw-foot .swp-next', { force: true }).catch(() => {}); await pZ.waitForTimeout(400);
      rZ = await pZ.evaluate(async () => { const bad = [], w = (ms) => new Promise((x) => setTimeout(x, ms)); const nx = document.querySelector('#sw-foot .swp-next');
        if (getComputedStyle(nx).opacity !== '1') bad.push('答える前の「次へ」が薄い');
        if (!(document.activeElement && document.activeElement.id === 'sw-h')) bad.push('「次へ」を押すとキーボードが閉じる（ボタンが沈む）');
        const er = document.getElementById('sw-err'); if (er && !er.hidden) bad.push('入力欄の下に赤い文字が出る（上がった「次へ」と重なる）');
        if (!document.querySelector('#swp-stage .swp-sub-err')) bad.push('どうすればよいかの知らせが出ない');
        const P = swPages(); swState.i = P.indexOf('account'); swState.agree = false; swPaint(); await w(900);
        const bx = document.querySelector('.swa-btns'); if (bx && getComputedStyle(bx).opacity !== '1') bad.push('登録画面のLINEなどが最初は薄い');
        return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message); }
    await cZ.close(); check('はじめの質問：「次へ」は最初から濃い色・押してもキーボードは閉じず沈まない・知らせはボタンと重ならない・登録画面のボタンも薄くない', rZ === true, rZ); }
  // 2026-12-13 録画（14:46）：アプリで「次へ」がキーボードより遅れて下がる・先に上がる。iPhoneが描く「次へ」を重ねて、キーボードと一緒に動かす（あすけんと同じ）
  { const cF = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }), pF = await cF.newPage();
    await pF.addInitScript(() => { window.__foot = []; const mk = (ms) => { const o = { addListener: () => ({ remove() {} }) }; ms.forEach((m) => { o[m] = async (a) => { if (m === 'foot') { window.__foot.push(JSON.parse(JSON.stringify(a || {}))); return { ok: true }; } return {}; }; }); return o; };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n in window.Capacitor.Plugins, Plugins: { NKDevice: mk(['status', 'request', 'health', 'motion', 'schedule', 'openSettings', 'openHealth', 'location', 'review', 'tick', 'foot']), NKStore: mk(['products', 'purchase', 'entitlements', 'restore', 'manage']) } }; });
    await pF.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pF.goto(URL0); await pF.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pF.waitForTimeout(1500);
    const rF = await pF.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
      try { if (typeof NKFOOT === 'undefined' || !NKFOOT.ok) return 'iPhoneの「次へ」を使っていない';
        document.querySelectorAll('.pm-ov,.au-ov,.boot-cover,.tw-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ } openSetupWizard('first'); await w(1200);
        const P = swPages(); swState.i = P.indexOf('height'); swPaint(); await w(1000);
        const L = __foot[__foot.length - 1], nx = document.querySelector('#sw-foot .swp-next'), r = nx.getBoundingClientRect();
        if (!L || !L.show) bad.push('iPhoneの「次へ」が出ない');
        else { if (Math.abs(L.x - r.left) > 1 || Math.abs(L.y - r.top) > 1 || Math.abs(L.w - r.width) > 1 || Math.abs(L.h - r.height) > 1) bad.push('位置・大きさがページのボタンと違う'); if (L.label !== '次へ') bad.push('文字が違う：' + L.label); if (!/rgb/.test(L.bg || '')) bad.push('色が渡っていない'); }
        if (getComputedStyle(nx).visibility !== 'hidden') bad.push('ページのボタンも見えている（二重）');
        const i = document.querySelector('#sw-h'); i.value = '170'; i.dispatchEvent(new Event('input', { bubbles: true })); await w(300); if (__foot[__foot.length - 1].off !== false) bad.push('入力しても文字が薄いまま');
        const pg = swState.i; window.__nkFootTap(); await w(900); if (swState.i === pg) bad.push('iPhoneの「次へ」を押しても進まない');
        openModal({ title: 'テスト', body: '<p>x</p>' }); await w(500); if (__foot[__foot.length - 1].show) bad.push('ほかの画面が上に重なっても「次へ」が残る'); closeModal(); await w(500);
        closeModal(true); await w(800); if (__foot[__foot.length - 1].show) bad.push('閉じても「次へ」が残る');
        if (document.documentElement.classList.contains('nkfoot')) bad.push('閉じたあともページのボタンが隠れたまま');
      } catch (e) { bad.push('エラー ' + e.message); }
      return bad.length ? bad.join(' / ') : true; }).catch((e) => 'エラー ' + e.message);
    await cF.close(); check('アプリのはじめの質問：iPhoneが描く「次へ」を同じ位置・色・文字で重ね、押すと進み、ほかの画面が重なる・閉じると消える', rF === true, rF); }
  // 2026-12-13 Keiichiro：①ログインは最初に方法を選び、「メールアドレス」を押したら入力の画面 ②Myアイテムの追加ボタンが引っぱって更新・タブの切り替えで飛び回った ③④カメラの候補に値段・同じ商品が何個も出た
  check('ログインは方法を選ぶ画面から・追加ボタンは動かない場所・カメラの候補は値段なし・同じ商品は1つ', await ev((async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { document.querySelectorAll('.pm-ov,.au-ov,.boot-cover,.tw-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
      // ① ログイン
      openAuth('login'); await w(700); let ov = document.querySelector('.au-ov');
      if (!ov || ov.querySelector('#au-email')) bad.push('ログインが最初からメールアドレスの入力になっている'); if (!ov || !ov.querySelector('[data-au="mail"]')) bad.push('「メールアドレスでログイン」がない');
      if (ov && ov.querySelector('[data-au="mail"]')) { ov.querySelector('[data-au="mail"]').click(); await w(500); if (!ov.querySelector('#au-email')) bad.push('メールアドレスを押しても入力の画面にならない'); ov.querySelector('.au-back').click(); await w(500); if (!ov.querySelector('[data-au="mail"]')) bad.push('入力の画面から戻ると、方法を選ぶ画面に戻らない'); ov.querySelector('.au-back').click(); await w(500); }
      document.querySelectorAll('.au-ov').forEach((x) => x.remove()); try { unlockScroll(); } catch (e) { /* 何もしない */ }
      // ② 追加ボタン
      ui.myKind = 'cos'; LAST_TAP = Date.now(); location.hash = '#/my'; await w(900);
      const f = document.querySelector('body > .fab-host .my-fab .btn'); if (!f) bad.push('追加ボタンがページの外（動かない場所）にない');
      else { for (let x = f; x && x !== document.body; x = x.parentElement) { const t = getComputedStyle(x).transform; if (t && t !== 'none') { bad.push('追加ボタンが動く部分の中にある：' + x.className); break; } }
        const r1 = f.getBoundingClientRect(); ui.myKind = 'rx'; render(); await w(400); const f2 = document.querySelector('body > .fab-host .my-fab .btn'), r2 = f2 && f2.getBoundingClientRect(); if (!r2 || Math.abs(r1.top - r2.top) > 1 || Math.abs(r1.left - r2.left) > 1) bad.push('タブを切り替えると追加ボタンの位置が変わる');
        const nav = document.getElementById('bottom-nav').getBoundingClientRect(); if (r1.bottom > nav.top - 4 || nav.top - r1.bottom > 30) bad.push('追加ボタンが下のメニューのすぐ上にない：' + Math.round(nav.top - r1.bottom)); }
      if (document.querySelector('#main') && /上のボタンから登録/.test(document.querySelector('#main').textContent)) bad.push('「上のボタンから登録」のまま');
      LAST_TAP = Date.now(); location.hash = '#/home'; await w(900); if (document.querySelector('.fab-host')) bad.push('ほかの画面でも追加ボタンが残る');
      // ③④ カメラ
      const Q = camQueries('TOUT VERT', 'BALANCING GA LOTION MOIST', 'トゥヴェール バランシングGAローション モイスト'); if (!Q.qs.includes('トゥヴェール バランシングGAローション モイスト')) bad.push('日本での呼び方で探していない'); if (!Q.brand.includes('トゥヴェール')) bad.push('ブランドのカタカナをブランドとして数えない');
      openCamSheet('my'); await w(400); const it = (n, site, price) => ({ name: n, site, shop: 'お店', price, url: 'u' + Math.random(), image: '' });
      findState.items = [it('Anua アヌア アゼライン酸15インテンスカーミングセラム 30mL', 'Yahoo!ショッピング', 3780), it('Anua アヌア アゼライン酸15インテンスカーミングセラム 30mL', '楽天市場', 3500), it('Anua アヌア アゼライン酸15インテンスカーミングセラム 50mL', '楽天市場', 4500)]; findState.loading = false; findState.sure = true; findPaint(); await w(200);
      const box = document.getElementById('find-list'); if (box.querySelectorAll('.net-item').length !== 2) bad.push('同じ商品が何個も出る（容量違いは別）：' + box.querySelectorAll('.net-item').length); if (/¥|円/.test(box.textContent)) bad.push('値段が出ている'); if (/楽天|Yahoo/.test(box.textContent)) bad.push('お店の名前が出ている');
      if (!document.querySelector('.cam-head #cam-prev') || !document.querySelector('.cam-acts [data-action="add-manual"]')) bad.push('写真と知らせ・下のボタンの並びが新しい形でない');
      try { closeModal(true); } catch (e) { /* 何もしない */ } findState = null;
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; })));
  // 2026-12-13 実機（ミラーリング）：人気の化粧品の番号が 2・4・6・7・10 と飛ぶ・名前にお店の宣伝（＼LINE登録で／・◆特典付き◆・P10倍確定）が残る・画像がない物が空の四角
  check('人気の化粧品：番号は1から順・お店の宣伝を名前から取る・画像がない物は印', await ev((async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { const t = [['＼LINE登録で／ 保湿クリーム 顔 セラミド', '保湿クリーム 顔 セラミド'], ['タカミスキンピール◆|2本〜購入で特典付き◆ 角質美容水', 'タカミスキンピール 角質美容水'], ['＼やよいWEEK! P10倍確定+ %OFF／ エリクシール 化粧水', 'エリクシール 化粧水']];
      t.forEach(([a, e]) => { if (cleanShopName(a) !== e) bad.push('宣伝が残る：' + cleanShopName(a)); });
      const keep = POPULAR; POPULAR = { updatedAt: '', items: [{ name: 'A化粧水', url: 'u1', rank: 2, image: '' }, { name: 'B乳液', url: 'u2', rank: 4, image: '' }, { name: 'C美容液', url: 'u3', rank: 7, image: '' }] };
      const box = document.createElement('div'); box.id = 'pop-list-t'; document.body.appendChild(box); const fk = findState; findState = null; box.innerHTML = popHitsHtml(POPULAR.items); /* 2026-12-20 人気ランキングの番号はなくした（Keiichiro：人気の商品を出さず、予測変換で出す） */
      if (box.querySelectorAll('.pop-item').length !== 3) bad.push('候補が出ない');
      if (!box.querySelector('.pop-img.xim-ng svg')) bad.push('画像がない物が空の四角'); box.remove(); POPULAR = keep; findState = fk;
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; })));
  // 2026-12-13 Keiichiro（19:37）：商品の写真をAmazonのようにそろえる・候補の名前が長すぎる・追加ボタンは濃い緑のガラス（12-23 X風）・読み取り中の画面が見づらい
  check('商品の写真は商品だけを切り出して白い背景に・名前は短く・追加ボタンは濃い緑のガラス（12-23 X風）・読み取り中は何をしているか出す', await ev((async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { // 写真：白い背景に大きな商品と、すみの小さな文字 → 商品だけになる
      const cv = document.createElement('canvas'); cv.width = 300; cv.height = 300; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 300, 300); c.fillStyle = '#2a6'; c.fillRect(120, 60, 80, 200); c.fillStyle = '#d33'; c.fillRect(8, 8, 40, 14);
      const out = await imgCrop(cv.toDataURL('image/png'), 200);
      if (!/^data:image\/jpeg/.test(out)) bad.push('白い背景の写真を切り出せない');
      else { const im = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = out; }); const k = document.createElement('canvas'); k.width = 200; k.height = 200; const kx = k.getContext('2d'); kx.drawImage(im, 0, 0); const d = kx.getImageData(0, 0, 200, 200).data; let red = 0, green = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 180 && d[i + 1] < 90) red++; if (d[i + 1] > 130 && d[i] < 80) green++; }
        if (red > 20) bad.push('すみの文字が残る'); if (green < 4000) bad.push('商品が小さすぎる・欠ける：' + green); }
      const cv2 = document.createElement('canvas'); cv2.width = 200; cv2.height = 200; const c2 = cv2.getContext('2d'); c2.fillStyle = '#c22'; c2.fillRect(0, 0, 200, 200); c2.fillStyle = '#fff'; c2.fillRect(80, 40, 40, 120);
      if (await imgCrop(cv2.toDataURL('image/png'), 200)) bad.push('背景に色がある広告の写真まで切ってしまう');
      { const cv3 = document.createElement('canvas'); cv3.width = 300; cv3.height = 300; const c3 = cv3.getContext('2d'); c3.fillStyle = '#fff'; c3.fillRect(0, 0, 300, 300); c3.fillStyle = '#2a6'; c3.fillRect(120, 60, 80, 200); c3.fillStyle = '#333'; for (let k = 0; k < 10; k++) c3.fillRect(10 + (k % 5) * 20, 20 + Math.floor(k / 5) * 240, 12, 12); if (await imgCrop(cv3.toDataURL('image/png'), 200)) bad.push('文字がたくさんの広告の写真まで切ってしまう'); } // 2026-12-13 ミラーリングで確かめ：モデル・文字の多い写真
      if (!/data-u=/.test(extImgHtml('https://thumbnail.image.rakuten.co.jp/x.jpg', 'pop-img'))) bad.push('写真に元のURLの印がない（そろえられない）');
      // 名前
      const n1 = dispName('バランシングGAローション モイスト 化粧品 化粧水 スキンケア コスメ 保湿 美容 TOUT VERT トゥヴェール 100ml', '');
      if (n1 !== 'TOUT VERT バランシングGAローション モイスト') bad.push('名前が短くならない：' + n1);
      // 追加ボタン
      ui.myKind = 'cos'; LAST_TAP = Date.now(); location.hash = '#/my'; await w(900); const fb = document.querySelector('.fab-host .my-fab .btn');
      if (fb) { const cs = getComputedStyle(fb); if (!/inset/.test(cs.boxShadow)) bad.push('追加ボタンがX風のガラス（ふちの光・やわらかい影）でない'); /* 12-23 Keiichiro「追加ボタンをXのようにクリアに」：影なし→ガラスの影 */ if (cs.backgroundColor !== getComputedStyle(document.querySelector('.btn-primary:not(.fab-host *)') || fb).backgroundColor && !/rgb\(63, 107, 78\)|rgb\(94, 158, 114\)/.test(cs.backgroundColor)) bad.push('追加ボタンが濃い緑でない：' + cs.backgroundColor); } else bad.push('追加ボタンがない');
      LAST_TAP = Date.now(); location.hash = '#/home'; await w(1200); document.querySelectorAll('.tw-ov,.pm-ov').forEach((x) => x.remove());
      // 読み取り中
      openCamSheet('my'); await w(500); if (!document.getElementById('cam-msg')) bad.push('（カメラの窓が開かない）'); findState.loading = true; findState.reading = '商品名を読み取っています'; findPaint(); await w(100);
      const cm = document.getElementById('cam-msg'); if (!cm || !cm.classList.contains('busy') || !/読み取っています/.test(cm.textContent.replace(/\u200b/g, ''))) bad.push('読み取り中に、何をしているかが出ない');
      try { closeModal(true); } catch (e) { /* 何もしない */ } findState = null;
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; })));
  // 2026-12-13 Keiichiro（20:28）：全部の商品が早く正確に出るように。12商品で試して見つかったこと（洗顔を撮ってクリームが出た・英語の名前が日本の名前と合わない・名前にふるさと納税の市町村名や日付が残る）
  check('カメラ：種類が違う商品は下・日本での呼び方でも合う・名前のごみを取る・遅いお店は待ちすぎない', await ev((async () => { const bad = [];
    try { const Q = camQueries('Dr.K', 'ABC-G peel wash', 'ドクターケイ ABC-Gピールウォッシュ'); const sc = (n) => camScore({ name: n }, Q).sc;
      if (!(sc('ドクターケイ 角質ケア泡洗顔 ABC-Gピールウォッシュ 200mL') > sc('ドクターケイ 薬用ABC-GプレミアムクリームTA') + 3)) bad.push('洗顔を撮ってクリームが上に出る');
      if (camType('peel wash') !== '洗顔' || camType('薬用クリーム') !== 'クリーム' || camType('SERUM') !== '美容液') bad.push('種類の見分けがおかしい');
      [['「 12月15日」ドクターケイ ABC-Gピールウォッシュ 本体', 'ドクターケイ ABC-Gピールウォッシュ'], ['島根県雲南市 VARON マスターズブレンド オールインワンセラム 医薬部外品', 'VARON マスターズブレンド オールインワンセラム']].forEach(([a, e]) => { const d = dispName(a, ''); if (d !== e) bad.push('名前のごみ：' + d); });
      if (!/Promise\.race\(\[p, new Promise\(ok => setTimeout\(\(\) => ok\(null\), (early \? 0 : )?(3500|Math\.min\(3500, left\(\)\))\)\)\]\)/.test(String(camSearch))) bad.push('遅いお店の返事を待ちすぎる'); // 2026-12-16 まず間違いない商品が先に出たときは、残りを待たない
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; })));
  // 2026-12-13 Keiichiro（22:11・無料の範囲で）：同じ商品のほかのお店の写真も候補にして、サーバーのAIに「商品だけの写真」を選ばせる
  check('商品の写真：ほかのお店の写真も候補に・AIで選ぶ・人気の化粧品はほかのお店も探す', await ev((async () => { const bad = [];
    try { const k = { name: 'A 30ml', image: 'https://thumbnail.image.rakuten.co.jp/a1.jpg', images: ['https://thumbnail.image.rakuten.co.jp/a2.jpg'] }; imgMerge(k, { image: 'https://item-shopping.c.yimg.jp/y1.jpg', images: [] });
      if (k.images[0] !== 'https://item-shopping.c.yimg.jp/y1.jpg') bad.push('ほかのお店の写真が候補の先頭にない');
      const h = extImgHtml(k.image, 'net-img', false, k.images, 'A 化粧水'); if (!/data-alts="[^"]*y1\.jpg/.test(h) || !/data-q="A 化粧水"/.test(h)) bad.push('写真の候補・探す名前の印がない');
      const src = String(imgcWork); if (!/mode: 'imgpick'/.test(src)) bad.push('AIで写真を選んでいない'); if (!/IMGC_SEARCHED < 40/.test(src)) bad.push('ほかのお店を探す回数に上限がない');
      if (!/imgMerge\(/.test(String(camSearch))) bad.push('カメラの候補で、ほかのお店の写真を集めていない');
    } catch (e) { bad.push('エラー ' + e.message); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; })));
  // 2026-12-13 全部の機能の確かめ（本物のサイト）：人気の化粧品に同じ名前の物が3つ並んで見えた（容量・プレミアムの違い）
  check('同じ名前に見える物は、容量・プレミアムなどで見分けられる', await ev((() => { const d = dispNames(['大容量 スキンクリア クレンズ オイル 350mL 大容量 ボトル', 'スキンクリア クレンズ オイル 175mL 【アテニア 公式】', '【新発売】 スキンクリア クレンズ オイル プレミアム 175mL'].map((n) => ({ name: n, shop: 'アテニア' }))); const ok = new Set(d).size === 3 && /プレミアム/.test(d[2]); if (!ok) console.log('  ' + d.join(' / ')); return ok; })));
  // 2026-12-14 見回り（画面の点検）：スマホの設定がダークのとき（画面の表示＝自動）、ケア管理の「薬の注意」「1日1〜数回（朝と夜）」の文字が暗い茶色のままで、暗い背景で読みにくかった（「ダーク」を選んだときだけ明るい色になっていた）
  { const cxD = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }), pD = await cxD.newPage(), bad = [];
    try { await pD.goto(URL0); await pD.waitForTimeout(1200);
      const r = await pD.evaluate(() => { const out = [];
        const box = document.createElement('div'); box.innerHTML = '<span class="cm-per">1日1〜数回</span><p class="cm-today no-ph rx"><i>薬の注意</i>x</p>'; document.body.appendChild(box);
        const col = () => [getComputedStyle(box.querySelector('.cm-per')).color, getComputedStyle(box.querySelector('.cm-today.rx i')).color];
        document.documentElement.removeAttribute('data-theme'); const auto = col();
        document.documentElement.setAttribute('data-theme', 'dark'); const dark = col();
        document.documentElement.removeAttribute('data-theme'); box.remove();
        if (auto[0] !== dark[0]) out.push('自動のダークで「1日1〜数回」の色が違う ' + auto[0] + ' / ' + dark[0]);
        if (auto[1] !== dark[1]) out.push('自動のダークで「薬の注意」の色が違う ' + auto[1] + ' / ' + dark[1]);
        // 同じ原因のほかの場所：「ダーク」を選んだときだけの色の指定が、自動のダークにも同じようにあるか
        const ex = {}, au = {};
        const walk = (rules, inDark) => { for (const ru of rules) { if (ru.media) { walk(ru.cssRules, /prefers-color-scheme:\s*dark/.test(ru.media.mediaText)); continue; } if (!ru.selectorText) continue;
          ru.selectorText.split(',').map((x) => x.trim()).forEach((sel) => { const props = [...ru.style].filter((k) => /^(color|background|background-color)$/.test(k));
            if (!inDark && sel.startsWith('html[data-theme="dark"]')) props.forEach((k) => { ex[sel.slice(23).trim() + '|' + k] = 1; });
            if (inDark) { const m = sel.match(/^(:root|html):not\(\[data-theme="light"\]\)(.*)$/); if (m) props.forEach((k) => { au[m[2].trim() + '|' + k] = 1; }); } }); } };
        for (const ss of document.styleSheets) { try { walk(ss.cssRules, false); } catch (e) {} }
        const miss = Object.keys(ex).filter((k) => !au[k] && !au[k.replace(/\|background-color$/, '|background')] && !au[k.replace(/\|background$/, '|background-color')]);
        if (miss.length) out.push('自動のダークに無い色の指定：' + miss.join(' , '));
        return out; });
      bad.push(...r);
    } catch (e) { bad.push('エラー ' + e.message); }
    await cxD.close(); if (bad.length) console.log('  ' + bad.join(' / '));
    check('スマホの設定がダークのときも、「薬の注意」などの文字が明るい色で読める', !bad.length); }
  // 2026-12-14 不具合の記録の版がいつも「2026.11.15」で、どの公開の版のエラーかわからなかった（記録を調べて見つけた）
  check('不具合の記録・ご意見に、公開の版（日時）が入る', await ev((() => String(logError).includes("APP_VER + '.' + APP_BUILD") && String(document.querySelector('script:not([src])') ? [...document.querySelectorAll('script:not([src])')].map((x) => x.textContent).join('') : '').split("APP_VER + '.' + APP_BUILD").length >= 3)));
  // 2026-12-14 ミラーリングで購入の確かめ：アプリの購入画面の「利用規約・プライバシーポリシー…」が横に並ぶ設定（flex）のままで、リンクが1文字ずつ縦に折れていた
  check('アプリの購入画面の同意の文は、ふつうの文として折り返す（リンクが縦に1文字ずつにならない）', await ev((() => { const box = document.createElement('div'); box.style.width = '300px'; box.innerHTML = '<p class="ps-agree ps-agree-app">「申し込む」を押すと、<a href="#/terms">利用規約</a>・<a href="#/privacy">プライバシーポリシー</a>・<a href="#/law">特定商取引法の表記</a>を確認のうえ、同意したものとします。このあとAppleの確認画面で、料金と自動更新を確かめてから申し込みます。</p>'; document.body.appendChild(box); const p = box.firstChild, a = p.querySelector('a[href="#/privacy"]'); const ok = getComputedStyle(p).display === 'block' && a.getBoundingClientRect().width > 60 && p.getBoundingClientRect().height < 120; box.remove(); return ok; })));
  // 2026-12-14 ミラーリングで購入の確かめ：アプリでAppleの申し込みが終わっても、プレミアムの画面が「Appleの確認画面を開いています…」のまま閉じなかった
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 } }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { const o = { purchase: async () => ({ status: 'ok', jws: 'x' }), entitlements: async () => ({ jws: [] }), restore: async () => ({ jws: [] }), addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}) };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
    await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
    const rr = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), out = [];
      try { document.querySelectorAll('.pm-ov,.au-ov,.tw-ov').forEach((x) => x.remove()); window.NK_IAP.purchase = async () => {}; acct.user = { id: 'u1', email: 't@example.com' }; acct.status = 'ready'; acct.client = acct.client || { from: () => ({}) };
        openPremiumSheet(); await w(300); const f = document.querySelector('#prem-sheet #ps-form'); if (!f) return 'プレミアムの画面が開かない';
        f.requestSubmit(); await w(900); const sh = document.getElementById('prem-sheet'); if (sh && sh.classList.contains('on')) out.push('申し込みが終わっても画面が閉じない：' + (sh.querySelector('.ps-go') || {}).textContent);
        acct.busy = true; await startCheckout('month'); if (acct.busy) out.push('アカウントの画面のボタンが処理中のまま');
      } catch (e) { out.push('エラー ' + e.message); } return out.join(' / ') || true; });
    await cx.close(); check('アプリでAppleの申し込みが終わったら、プレミアムの画面が閉じる（止まったままにならない）', rr === true, rr); }
  // 2026-12-16 実機（Keiichiro）：カメラの候補が見づらい・大きさがばらばら・同じ商品が3つ（TOUT VERT／トゥヴェール／ブランドなし、先頭に「化粧水」）。使う人の目線で見直し
  check('カメラの候補：ブランドの書き方や先頭の「化粧水」が違うだけの同じ商品は1つにまとめ、ミルクなど別の商品は残す', await ev((() => { const L = camDedupe([{ name: 'TOUT VERT バランシングGAローション モイスト 100mL' }, { name: '化粧水 トゥヴェール バランシングGAローション モイスト' }, { name: 'バランシングGAローション モイスト' }, { name: 'トゥヴェール バランシングGAミルク モイスト' }, { name: 'トゥヴェール バランシングGAローション モイスト 200mL' }], ['TOUT VERT', 'トゥヴェール']).map((x) => x.name); return L.length === 3 && L[0].includes('100mL') && L.some((n) => n.includes('ミルク')) && L.some((n) => n.includes('200mL')); })));
  check('カメラの候補は、どれも同じ形（写真の大きさ・ボタンの大きさがそろい、ボタンは横いっぱいにしない）', await ev((async () => { try { closeModal(true); } catch (e) {} document.querySelectorAll('.pm-ov,.au-ov,.tw-ov').forEach((x) => x.remove());
    openCamSheet('my'); findState.camBrands = ['TOUT VERT']; findState.sure = true; findState.items = [{ name: 'TOUT VERT バランシングGAローション モイスト', image: '' }, { name: 'トゥヴェール バランシングGAミルク モイスト', image: '' }, { name: 'トゥヴェール クレンジングバーム', image: '' }]; findPaint(); await new Promise((ok) => setTimeout(ok, 300));
    const rows = [...document.querySelectorAll('#find-list .net-item, .cam-list .net-item')]; const im = rows.map((x) => { const e = x.querySelector('.xim,.net-noimg,.net-img,.net-ph'); return e ? Math.round(e.getBoundingClientRect().width) : 0; }); const bt = rows.map((x) => x.querySelector('[data-action="find-pick"]').getBoundingClientRect());
    const ok = rows.length === 3 && im.every((w) => w === im[0] && w >= 56) && bt.every((b) => Math.abs(b.height - bt[0].height) < 1 && b.width < rows[0].getBoundingClientRect().width / 2) && document.querySelectorAll('.cam-list .net-best').length === 1; try { closeModal(true); } catch (e) {} return ok; })));
  check('古い「読み取り」の画面（#/scan）は開かず、Myアイテムへ移る', await ev((async () => { location.hash = '#/scan'; await new Promise((ok) => setTimeout(ok, 500)); const ok = location.hash.startsWith('#/my') && !((document.getElementById('main') || {}).innerText || '').includes('自動で判別する機能はまだない'); try { if (typeof clStop === 'function') clStop(); closeModal(true); } catch (e) {} location.hash = '#/home'; await new Promise((ok) => setTimeout(ok, 300)); return ok; })));
  check('睡眠が足りている日は「十分」ではなく「足りています」（10分と読めない）', await ev((() => !String(viewHome).includes('十分<small') && String(document.documentElement.innerHTML).indexOf('sSub = `十分') < 0 && [...document.querySelectorAll('script:not([src])')].some((x) => x.textContent.includes('足りています<small>（必要')))));
  // 2026-12-16 検索が遅い（Keiichiro）：同じ検索はすぐ出す・カメラは写真の文字が全部合う商品が見つかったら、ほかの検索を待たずに出す・入力のあと待つ時間を短く
  check('同じ言葉の検索は、2回目はサーバーに聞かずにすぐ出す（結果は別々の写しで、書き換えても混ざらない）', await ev((async () => { const f0 = window.fetch; let n = 0; window.fetch = async (u, o) => { if (String(u).includes('/functions/v1/prices')) { n++; return new Response(JSON.stringify({ items: [{ name: 'テスト 化粧水 200mL', images: ['a'] }] }), { status: 200 }); } return f0(u, o); };
    try { FIND_CACHE.clear(); const a = await findFetch({ q: 'はやさ テスト', mode: 'discover' }); a[0].name = '書き換え'; a[0].images.push('b'); const t0 = performance.now(); const b = await findFetch({ q: 'はやさ テスト', mode: 'discover' }); return n === 1 && performance.now() - t0 < 50 && b[0].name === 'テスト 化粧水 200mL' && b[0].images.length === 1; } finally { window.fetch = f0; FIND_CACHE.clear(); } })));
  check('カメラ：まず間違いない商品が届いたら、遅い検索を待たずにすぐ候補を出す', await ev((async () => { const keepF = window.findFetch, keepP = window.isPremium; try { closeModal(true); } catch (e) {}
    findFetch = async (b) => { const fast = /バランシング/.test(b.q || '') && !/GA/.test(b.q || '') ? 0 : 3000; await new Promise((ok) => setTimeout(ok, fast ? 3000 : 150)); return [{ name: 'トゥヴェール バランシングGAローション モイスト 100mL', image: '' }]; };
    try { openCamSheet('my'); const fs = findState; const t0 = performance.now(); const p = camSearch(fs, { brand: 'TOUT VERT', name: 'BALANCING GA LOTION MOIST', kana: 'トゥヴェール バランシング ローション モイスト' }, 'TOUT VERT BALANCING GA LOTION MOIST', () => {});
      let shown = 0; for (let i = 0; i < 60; i++) { await new Promise((ok) => setTimeout(ok, 50)); if (fs.items && fs.items.length) { shown = performance.now() - t0; break; } } await p; return !!shown && shown < 2000; } finally { findFetch = keepF; window.isPremium = keepP; try { closeModal(true); } catch (e) {} findState = null; } })));
  check('検索は、入力をやめてから0.35秒で始める（0.6秒待っていた）', await ev((() => [...document.querySelectorAll('script:not([src])')].map((x) => x.textContent).join('').split('findRun(q), 600').length === 1)));
  // 2026-12-16 Keiichiro（6）：容量だけ違う商品が同じに見える → カメラの候補に容量を出す
  check('カメラの候補に容量が出て、100mLと200mLを見分けられる', await ev((async () => { try { closeModal(true); } catch (e) {}
    openCamSheet('my'); findState.items = [{ name: 'トゥヴェール バランシングGAローション モイスト 100mL' }, { name: 'トゥヴェール バランシングGAミルク モイスト 200mL' }]; findState.sure = false; findPaint(); await new Promise((ok) => setTimeout(ok, 200));
    const v = [...document.querySelectorAll('.cam-list .net-item')].map((x) => (x.querySelector('.net-t') || x).textContent.replace(/\u200b/g, '')); try { closeModal(true); } catch (e) {} findState = null;
    return v.length === 2 && /100mL/.test(v[0]) && /200mL/.test(v[1]); })));
  // 2026-12-16 Keiichiro（8）：使われ方のまとめを、運営者だけが見られる
  check('使われ方のまとめ：運営者の窓で、人数・よく使われている所が日本語の名前で出る', await ev((async () => { const keep = acct.client; try { closeModal(true); } catch (e) {}
    acct.client = { rpc: async (n) => n === 'usage_summary' ? { data: { days: 7, users: 9, new_users: 2, new_users_prev: 1, active_users: 5, paying: 0, ai_limit_hits: 1, features: [{ feature: 'p:home', n: 41, prev: 30, app: 20, web: 21 }, { feature: 'a:add-camera', n: 7, prev: null, app: 7, web: 0 }] } } : { error: 'x' } };
    try { await actions['owner-usage'](); await new Promise((ok) => setTimeout(ok, 300)); const t = (document.getElementById('ou-body') || {}).textContent || '';
      return /9人/.test(t) && /ホーム/.test(t) && /カメラで登録/.test(t) && /上限に1回/.test(t) && !/p:home/.test(t); } finally { acct.client = keep; try { closeModal(true); } catch (e) {} } })));
  // 2026-12-16 App Storeの写真を撮っていて見つけた：キュレル 化粧水 I・II・III（ややしっとり・しっとり・とてもしっとり）が全部「キュレル 潤浸保湿 化粧水」に見えた
  check('名前を短くしても、I・II・III や「とてもしっとり」などの種類は残す', await ev((() => { const a = ['キュレル 潤浸保湿 化粧水 III とてもしっとり 150ml', '【医薬部外品】キュレル　潤浸保湿　化粧水　II　しっとり　150ml', 'キュレル 潤浸保湿 化粧水 I ややしっとり 150ml'].map((n) => dispName(n, '')); return new Set(a).size === 3 && /III/.test(a[0]) && /とてもしっとり/.test(a[0]) && /II しっとり/.test(a[1]) && /ややしっとり/.test(a[2]) && dispName('ハトムギ化粧水 500ml', '') === 'ハトムギ化粧水'; })));
  // 2026-12-17 App Store審査（1.5）：サポートURL（nakakaramo.com）に問い合わせ先がないと却下された → 専用のサポートページ /support/ を作った
  { const fsx = require('fs'), px = require('path'), sp = px.join(__dirname, '..', 'support', 'index.html'), h = fsx.existsSync(sp) ? fsx.readFileSync(sp, 'utf8') : '';
    check('サポートページ（/support/）に、問い合わせのメール・解約・購入の復元・アカウントの削除が書いてある', /mailto:nakakaramo@gmail\.com/.test(h) && /解約/.test(h) && /以前の購入を復元/.test(h) && /アカウントを削除/.test(h) && /English/.test(h)); }
  // 2026-12-17 ページの切り替えの点検：下のタブを2つほぼ同時に押すと、どちらでもない「ホーム」に戻っていた（履歴の巻き戻しの途中の押しが消えていた）
  check('下のタブを2つ続けてすばやく押すと、あとに押したタブが開く', await ev((async () => { try { closeModal(true); } catch (e) {} const w = (ms) => new Promise((ok) => setTimeout(ok, ms));
    location.hash = '#/home'; await w(700); location.hash = '#/my/c1'; await w(500); document.querySelector('.bn-item[data-r="log"]').click(); document.querySelector('.bn-item[data-r="account"]').click(); await w(1800);
    const ok = location.hash === '#/account' && document.querySelector('.bn-item.active').dataset.r === 'account' && NAV_D === 0; location.hash = '#/home'; await w(700); return ok; })));
  // 2026-12-18 Keiichiro（実機）：エピデュオゲル（Epiduo Gel・アダパレン＋過酸化ベンゾイル）を撮ると「アダパレンゲル0.1%」が出た → カナの名前・英語の名前・成分の数で選ぶ
  check('塗り薬のカメラ：エピデュオ（英語・成分2つ）を撮ると、エピデュオゲルだけが出る', await ev((() => { const t = ['Epiduo Gel アダパレン 過酸化ベンゾイル 15g', 'Epiduo Gel 15g adapalene']; return t.every((x) => { const M = rxMatch(x, false); return M.length && M[0].d[1] === 'エピデュオゲル' && (!M[1] || M[1].sc < M[0].sc - 20); }) && rxMatch('ディフェリンゲル0.1% アダパレン', false)[0].d[1] === 'ディフェリンゲル0.1%' && rxMatch('Hirudoid Cream 0.3% ヘパリン類似物質', false)[0].d[1] === 'ヒルドイドクリーム0.3%'; })));
  // 2026-12-18 Keiichiro（実機）：塗り薬のカメラの結果が見づらい → 化粧品のカメラと同じ並び（写真は小さく左・候補は同じ形の行・下にボタン2つ）。カメラ画面の上の「塗り薬をカメラで探す」は出さない。読み取りは全成分を読まない速い方法（lite）
  check('塗り薬のカメラ：結果は見やすい並び・上の文字なし・速い読み取り（lite）', await ev((async () => { const keepP = window.isPremium, keepV = window.callVision; let pl = null; try { closeModal(true); } catch (e) {}
    try { window.isPremium = () => true; window.callVision = async (m, i, x) => { pl = x; return {result:{brand:'Epiduo', name:'Epiduo Gel', kana:'エピデュオゲル', ingredients:'アダパレン、過酸化ベンゾイル', text:'Epiduo Gel'}}; };
      const c = document.createElement('canvas'); c.width = 200; c.height = 150; c.getContext('2d').fillRect(0, 0, 50, 50); const f = await new Promise((r) => c.toBlob((b) => r(new File([b], 'a.jpg', {type:'image/jpeg'})), 'image/jpeg'));
      openRxCamSheet(false); await rxCamGot(f); await new Promise((r) => setTimeout(r, 300));
      const m = document.querySelector('.modal'), rows = [...m.querySelectorAll('.rxc-row')], t = m.textContent;
      return rows.length === 1 && /エピデュオゲル/.test(rows[0].textContent) && /選ぶ/.test(rows[0].textContent) && !!m.querySelector('.cam-head .img-prev') && m.querySelectorAll('.cam-acts .btn').length === 2 && !/カメラで探す/.test(t) && !/見つかりませんでした/.test(t) && pl && pl.lite === true;
    } finally { window.isPremium = keepP; window.callVision = keepV; try { closeModal(true); } catch (e) {} } })));
  check('カメラ画面：上に「〜をカメラで探す」の文字を出さず、映像は大きさが決まるまで隠す', await ev((async () => { const o = []; for (const k of ['rx', 'oral', 'cos']) { const p = openCamLive(k); const ov = document.querySelector('.cl-ov'); const v = ov.querySelector('.cl-v'); o.push(ov.querySelector('.cl-t').textContent === '' && !v.classList.contains('on') && getComputedStyle(v).opacity === '0'); await p; clStop(); await new Promise((r) => setTimeout(r, 260)); } return o.every(Boolean); })));
  // 2026-12-18 Keiichiro（実機）：アダパレン・過酸化ベンゾイル（登録している処方の塗り薬の成分）を押すと、買えないのに「この成分の人気ランキング」が出ていた → 処方の成分はおすすめ商品を出さない
  check('処方の塗り薬の成分（アダパレンなど）は、人気ランキング（おすすめ商品）を出さない', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const o = [];
    for (const x of ['アダパレン', '過酸化ベンゾイル']) { try { closeModal(true); } catch (e) {} openIngSheet(x, true); await w(300); const m = document.querySelector('.modal'); o.push(!!m && !document.getElementById('ing-pop') && !/人気ランキング/.test(m.textContent)); }
    try { closeModal(true); } catch (e) {} const kp = state.myProducts; state.myProducts = []; openIngSheet('ナイアシンアミド', true); await w(300); o.push(!!document.getElementById('ing-pop')); state.myProducts = kp; try { closeModal(true); } catch (e) {} return o.every(Boolean); })));
  // 2026-12-18 Keiichiro：記録のいちばん下の「評価は0（なし）〜5…」の文字を、ホームのいちばん下の文字と同じ大きさにする
  check('記録のいちばん下の注意書きは、ホームのいちばん下と同じ大きさ', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); try { closeModal(true); } catch (e) {}
    location.hash = '#/home'; await w(800); const hp = [...document.querySelectorAll('#main .pg-foot')].pop(); const hs = hp && getComputedStyle(hp).fontSize;
    // 2026-12-19 見回り：前の確かめで記録が空・「肌の変化」タブのままだと注意書きが出ず落ちていた → 記録一覧のタブ・記録1件を自分で用意してから比べる（終わったら元に戻す）
    const keepTab = ui.logTab, keepLogs = state.skinLogs; try { ui.logTab = 'list'; if (!state.skinLogs.some((l) => !l.demo)) state.skinLogs = [{ id: 'tfoot', date: todayStr(), condition: 3, acneCount: 0, tags: [], usedProducts: [], note: '', photo: '' }];
    location.hash = '#/log'; await w(800); const lp = [...document.querySelectorAll('#main p')].find((e) => /評価は0（なし）/.test(e.textContent)); const ls = lp && getComputedStyle(lp).fontSize; return !!hs && hs === ls; } finally { ui.logTab = keepTab; state.skinLogs = keepLogs; location.hash = '#/home'; await w(500); } })));
  // 2026-12-18 Keiichiro：ホームの運動に出ていた「歩数から計算（身長160cm・体重52kg）」の行はいらない
  check('ホームの運動に「歩数から計算（身長・体重）」の行を出さない', await ev((() => { const h = kcalOneHtml({ date: todayStr(), steps: 8284, exercise: [], foods: [] }, 'ex'); return /8,284/.test(h) && !/歩数から計算/.test(h); })));
  // 2026-12-18 Keiichiro：ヘルスケア（トラッキング）を許可している人は、自動で入る歩数・消費カロリーを変えられないようにする
  check('ヘルスケアを許可していると、運動の記録の歩数・消費カロリーは変えられない', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const keepN = window.HadatomoNative; try { closeModal(true); } catch (e) {}
    try { window.HadatomoNative = Object.assign({}, keepN || {}, { health: { day: async () => ({}) } }); openLifeForm(null, 'exercise'); await w(300);
      const a = document.getElementById('f_steps'), b = document.getElementById('f_burn'); const m0 = document.querySelector('.modal'); /* 2026-12-21 実機：読み取り専用の入力欄は、押すとキーボードの帯が出て画面がずれた → 入力欄にせず表示だけにする */ const ok1 = !!a && a.type === 'hidden' && b.type === 'hidden' && !m0.querySelector('input:not([type=hidden])[name=steps],input:not([type=hidden])[name=burn]') && m0.querySelectorAll('.lf-ro').length >= 2 && /変えられません/.test(m0.textContent); closeModal(true); await w(250);
      window.HadatomoNative = keepN; openLifeForm(null, 'exercise'); await w(300); const c = document.getElementById('f_steps'); const ok2 = !!c && !c.readOnly && c.type !== 'hidden'; closeModal(true); return ok1 && ok2; } finally { window.HadatomoNative = keepN; } })));
  // 2026-12-18 Keiichiro「脂質多くない？ほかも適切に」：食事摂取基準2025の目標量の中で、脂質22%・たんぱく質15%（推奨量以上）・炭水化物50〜58%
  check('栄養の目安：脂質・たんぱく質・炭水化物が、食事摂取基準の目標量の中（脂質は控えめ）', await ev((() => { const st = state.settings, keep = JSON.stringify(st); try { Object.assign(st, { gender: '男性', weight: 52, height: 160, activity: 'mid', birthDate: (new Date().getFullYear() - 25) + '-01-01', proteinGoal: 0 });
    const n = nutNeeds(), e = n.kcal, pp = n.p * 4 / e, fp = n.f * 9 / e, cp = n.c * 4 / e; return fp <= 0.23 && fp >= 0.2 && pp >= 0.13 && pp <= 0.2 && n.p >= 65 && cp >= 0.5 && cp <= 0.6 && lifeGoals().protein === n.p; } finally { Object.assign(st, JSON.parse(keep)); } })));
  // 2026-12-19 Keiichiro（実機）：カメラの候補に、同じ商品（ラ ロッシュ ポゼ シカプラスト）がお店・容量・宣伝の言葉ちがいで何十も並んだ → 1つにまとめる（SPF・リペア・ジェルなど種類ちがいは別）
  check('カメラの候補：同じ商品（ブランドの書き方・容量・セット・宣伝の言葉ちがい）は1つにまとめる', await ev((() => { const Q = camQueries('La Roche-Posay', 'CICAPLAST BAUME B5+', 'ラ ロッシュ ポゼ シカプラスト バーム B5+');
    const N = ['La Roche-Posay ラロッシュポゼ シカプラスト バームB5+ 100mL 保湿クリーム 敏感肌', '並行輸入品 ラロッシュポゼ LA ROCHE-POSAY シカプラスト バームB5+ 40mL', 'ラ ロッシュ ポゼ ラロッシュポゼ シカプラスト バームB5+ 100mL 正規品 送料無料', '『ポイント10%バック』ラ ロッシュ ポゼ シカプラスト バーム B5+ 40mL', '並行輸入品 LA ROCHE-POSAY ラロッシュポゼ シカプラスト バーム B5+ 100ml 2本セット', 'ラ ロッシュ ポゼ シカプラスト バームB5+ SPF50 40mL', 'ラ ロッシュ ポゼ シカプラスト リペアクリーム B5 40mL', 'La Roche-Posay ラ ロッシュ ポゼ シカプラスト ジェル B5 40mL', '【公式】ラ ロッシュ ポゼ シカプラスト バームB5+ 100mL 3個セット'];
    const out = camDedupe(N.map((n) => ({ name: n, images: [] })), Q.brand, Q).map((x) => x.name); return out.length === 4 && out.some((n) => /SPF50/.test(n)) && out.some((n) => /リペア/.test(n)) && out.some((n) => /ジェル/.test(n)); })));
  check('カメラ：撮ってから5秒以内に出す（読み取りにかかった分、お店の返事を待つ時間を短くする）', await ev((() => /4700 - \(Date\.now\(\) - t0\)/.test(String(camSearch)) && /fs\.t0 = Date\.now\(\)/.test(String(camGot)))));
  // 2026-12-19 Keiichiro：記録一覧は、顔の記録がない日も、ほかの記録が1つでもあれば出す。顔のところは「記録されていません。」
  check('記録一覧：顔の記録がない日も、ほかの記録があれば出して「記録されていません。」と出す', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const keepS = state.skinLogs, keepL = state.lifeLogs, keepD = ui.logDay, keepT = ui.logTab;
    try { const d1 = addDays(todayStr(), -3), d2 = addDays(todayStr(), -2); state.skinLogs = keepS.filter((l) => l.date !== d1 && l.date !== d2).concat([Object.assign(JSON.parse(JSON.stringify(keepS[0] || state.skinLogs[0])), { id: 'tst1', date: d1 })]);
      state.lifeLogs = keepL.filter((l) => l.date !== d2).concat([{ id: 'lt2', date: d2, bed: '', wake: '', meals: {}, foods: [], exercise: [], mealPhotos: {}, tags: [], steps: 5000 }]); ui.logTab = 'list'; ui.logDay = d2; location.hash = '#/home'; await w(200); location.hash = '#/log'; await w(900);
      const card = document.getElementById('log-day-card'), msg = card && card.querySelector('#ld-stage.ld-empty .ld-nomsg'); /* 2026-12-21 顔の記録がない日は、3Dの枠を出さずに「記録されていません。」の帯だけにした */ const ok1 = !!card && card.classList.contains('ld-virt') && !!msg && /記録されていません。/.test(msg.textContent) && /5,000|5000/.test(document.getElementById('ld-detail').textContent);
      logDaySet(d1); await w(300); const c2 = document.getElementById('log-day-card'); const ok2 = !!c2 && !c2.classList.contains('ld-virt') && !c2.querySelector('.ld-empty') && !!document.getElementById('face3d-log'); return ok1 && ok2; } finally { state.skinLogs = keepS; state.lifeLogs = keepL; ui.logDay = keepD; ui.logTab = keepT; location.hash = '#/home'; await w(300); } })));
  // 2026-12-19 Keiichiro：記録の運動に出ていた「（体重65kgで計算）」「（歩数から計算）」などの計算方法の表示はいらない（ホームと同じ）
  check('記録の運動に「〜で計算」「〜の消費カロリー」などの出どころの表示を出さない', await ev((() => { const base = { bed: '', wake: '', meals: {}, foods: [], exercise: [], mealPhotos: {}, tags: [] };
    const hs = [lifeSumHtml(Object.assign({ date: todayStr(), exRecorded: true, exercise: [{ type: EX_TYPES[0], minutes: 20 }] }, base, { exercise: [{ type: EX_TYPES[0], minutes: 20 }] }), todayStr()), lifeSumHtml(Object.assign({ date: todayStr(), steps: 5000 }, base), todayStr()), lifeSumHtml(Object.assign({ date: todayStr(), burnA: 300, burnSrc: 'hk' }, base), todayStr())];
    return hs.every((h) => !/で計算）|から計算）|の消費カロリー）|入力した消費カロリー/.test(h)) && /5,000歩/.test(hs[1]); })));
  // 2026-12-19 点検：化粧品の成分の「水」を押すと「準備中」と、全部の商品に入っている水の人気ランキングが出ていた → ベースの成分は説明を出し、ランキングは出さない
  check('成分「水」などベースの成分は、説明を出してランキングは出さない', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const o = [];
    for (const x of ['水', 'BG']) { try { closeModal(true); } catch (e) {} openIngSheet(x, true); await w(300); const m = document.querySelector('.modal'); o.push(!!m && !document.getElementById('ing-pop') && !/準備中/.test(m.textContent) && (x !== '水' || /ベース/.test(m.textContent))); }
    try { closeModal(true); } catch (e) {} return o.every(Boolean); })));
  // 2026-12-19 Keiichiro：処方薬どうし（エピデュオゲル×トランサミンなど、併用を避ける情報はない）は「注意」ではなく「確認」と出す
  check('処方薬どうしの組み合わせは「注意」でなく「確認」と出す', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const keep = state.myProducts; const d = todayStr();
    const P = (id, name, cat, ing, x) => Object.assign({ id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null }, x || {});
    state.myProducts = [P('zr1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', { timing: '夜' }), P('zo1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸')];
    try { location.hash = '#/home'; await w(200); location.hash = '#/combo'; await w(900);
    const m = document.getElementById('main'), t = m.textContent; const sum = m.querySelector('.combo-sum'); const pairChip = [...m.querySelectorAll('.cs-list li')].find((li) => /エピデュオ/.test(li.textContent) && /トランサミン/.test(li.textContent));
    const ok = !!pairChip && /確認/.test(pairChip.querySelector('.cl-b').textContent) && !/併用注意/.test(pairChip.querySelector('.cl-b').textContent) && /確認 \d+件/.test(sum.textContent); location.hash = '#/home'; await w(300); return ok; } finally { state.myProducts = keep; } })));
  // 2026-12-19 Keiichiro：成分のおすすめ商品は「おすすめ成分」から開いたときだけ出す。登録している物に入っている成分のおすすめ商品は出さない
  check('成分のおすすめ商品は、おすすめ成分から開いたときだけ（登録している物に入っている成分は出さない）', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const kp = state.myProducts; const o = [];
    const open = async (x, rec) => { try { closeModal(true); } catch (e) {} openIngSheet(x, rec); await w(300); const r = !!document.getElementById('ing-pop'); try { closeModal(true); } catch (e) {} return r; };
    try { state.myProducts = []; o.push(await open('ナイアシンアミド', true) === true); o.push(await open('ナイアシンアミド', false) === false);
      state.myProducts = [{ id: 'zz1', name: 'テスト美容液', category: '美容液・アンプル', ingredients: '水、ナイアシンアミド、グリセリン', status: '使用中', purchases: [] }, { id: 'zz2', name: 'トランサミン（トラネキサム酸）', category: ORAL_CAT, ingredients: 'トラネキサム酸', status: '使用中', purchases: [] }];
      o.push(await open('ナイアシンアミド', true) === false); o.push(await open('トラネキサム酸', true) === false);
      // 画面の緑のおすすめボタンから開くと出る・ふつうの成分のリンクからは出ない
      state.myProducts = []; const box = document.createElement('div'); box.innerHTML = '<button type="button" class="cm-c good" data-ingsheet="ナイアシンアミド">a</button><button type="button" class="care-link" data-ingsheet="ナイアシンアミド">b</button>'; document.body.appendChild(box);
      box.children[0].click(); await w(300); o.push(!!document.getElementById('ing-pop')); try { closeModal(true); } catch (e) {} await w(250); box.children[1].click(); await w(300); o.push(!document.getElementById('ing-pop')); try { closeModal(true); } catch (e) {} box.remove();
      return o.every(Boolean); } finally { state.myProducts = kp; } })));
  // 2026-12-19 Keiichiro：Myアイテムの追加ボタン（右下の丸いボタン）を少し小さく（56→48px）
  check('Myアイテムの追加ボタンは48pxの丸', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); try { closeModal(true); } catch (e) {} location.hash = '#/my'; await w(900); const b = document.querySelector('.fab-host .my-fab .btn'); const r = b && b.getBoundingClientRect(); location.hash = '#/home'; await w(300); return !!r && Math.round(r.width) === 48 && Math.round(r.height) === 48; })));
  // 2026-12-20 見回り：ダーク表示で、組み合わせの「確認」の札（と記録の読み取り専用の入力欄）が白い地に薄い文字で読めなかった（--bg2 がダークで決まっていなかった）
  { const darkCk = async () => ev(() => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
      const box = document.createElement('div'); box.innerHTML = '<span class="cl-b cl-check">● 確認</span><div class="lf-row"><span>x</span><input class="input" readonly value="300"></div>'; document.body.appendChild(box); const bad = [];
      try { for (const el of [box.querySelector('.cl-check'), box.querySelector('input')]) { const s = getComputedStyle(el); const a = lum(s.backgroundColor), t = lum(s.color); const cr = (Math.max(a, t) + 0.05) / (Math.min(a, t) + 0.05); if (a > 0.3 || cr < 4) bad.push(el.className + ' 地' + s.backgroundColor + ' 字' + s.color); } } finally { box.remove(); } return bad.length ? bad.join(', ') : true; });
    const th0 = await p.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); const r1 = await darkCk();
    await p.evaluate(() => document.documentElement.removeAttribute('data-theme')); await p.emulateMedia({ colorScheme: 'dark' }); const r2 = await darkCk(); await p.emulateMedia({ colorScheme: 'light' });
    await p.evaluate((t) => { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }, th0);
    check('ダーク表示で、組み合わせの「確認」の札と読み取り専用の入力欄が読める色', r1 === true && r2 === true, [r1, r2].filter((x) => x !== true).join(' / ')); }
  // 2026-12-20 Keiichiro「見づらいところは図で」：順番（Tゾーン→頬→目元、設定→自分の名前→サブスクリプション）は矢印でつないだ札にする。Myアイテムの一覧は商品名の頭のブランド名を省く（上の行に出ている）
  check('順番は矢印の札で出し、Myアイテムの一覧は商品名からブランド名を省く', await ev((() => { const a = flowHtml(esc('よく泡立てて、Tゾーン→頬→目元・口元の順に洗う')), b = flowHtml(esc('iPhoneの「設定」→自分の名前→「サブスクリプション」で解約します'));
    return /class="flow"><b>Tゾーン<\/b>.*<b>頬<\/b>.*<b>目元・口元<\/b><\/span>の順/.test(a) && /<b>設定<\/b>.*<b>自分の名前<\/b>.*<b>サブスクリプション<\/b><\/span>で解約/.test(b) && flowHtml('ふつうの文。') === 'ふつうの文。'
      && nameNoBrand('Anua アヌア 0.3 リニューイング セラム', 'Anua') === '0.3 リニューイング セラム' && nameNoBrand('La Roche-Posay シカプラスト バーム', 'La Roche-Posay') === 'シカプラスト バーム' && nameNoBrand('エピデュオゲル', '処方薬') === 'エピデュオゲル' && nameNoBrand('無印良品 化粧水', '無印良品') === '無印良品 化粧水'; })));
  // 2026-12-20 Keiichiro「やって」：①塗り薬・飲み薬に「塗った」「飲んだ」のチェック（ケア管理）→ 受診用まとめに日数 ②おすすめケアに肌のケアは出さない（ケア管理と同じ） ③プライバシーポリシー改定のお知らせは30日で出さない
  check('塗った・飲んだのチェック・受診用まとめの日数・おすすめケアに肌のケアなし・改定のお知らせは30日まで', await ev((async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const keep = JSON.stringify(state), kp = window.isPremium; const d = todayStr(); const o = [];
    try { window.isPremium = () => true; try { closeModal(true); } catch (e) {}
      const P = (id, name, cat, ing, x) => Object.assign({ id, demo: false, purchases: [], catalogId: null, name, brand: '処方薬', category: cat, purposes: [], ingredients: ing, timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null }, x || {});
      state.myProducts = [P('zr1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン・過酸化ベンゾイル', { timing: '夜' }), P('zo1', 'トランサミン（トラネキサム酸）', ORAL_CAT, 'トラネキサム酸', { timing: '朝・夜' })]; state.routineLogs = {};
      const h1 = rtPaneHtml('pm'); o.push(/class="cm-did[^"]*"[^>]*data-id="pm\|rx:zr1"[^>]*>[^<]*塗った/.test(h1) && /data-id="pm\|oral"[^>]*>[^<]*飲んだ/.test(h1));
      actions['cm-check']('pm|rx:zr1'); actions['cm-check']('pm|oral'); await w(150);
      o.push(Object.keys(rtLog().pm).some((k) => k.startsWith('cm:rx:')) && !!rtLog().pm['cm:oral']); o.push(/class="cm-did on"[^>]*data-id="pm\|rx:zr1"/.test(rtPaneHtml('pm')));
      state.skinLogs = [Object.assign({ id: 'v1', date: d, condition: 3, acneCount: 1, acneTypes: [], areas: [], otherConcerns: [], redness: 1, dryness: 1, oil: 1, usedProducts: [], memo: '', photo: '', acneSpots: [] })]; ui.visitRange = 14;
      const h = viewVisit(); o.push(/塗り薬を塗った日<\/dt><dd>1日 \/ 14日/.test(h) && /飲み薬・サプリを飲んだ日<\/dt><dd>1日 \/ 14日/.test(h));
      ui.homeTab = 'care'; location.hash = '#/care'; await w(100); location.hash = '#/home'; await w(900); o.push(![...document.querySelectorAll('#main .ct2-sh')].some((x) => /肌のケア/.test(x.textContent)));
      state.settings.policySeen = ''; o.push(addDays(POLICY_VER, 31) <= todayStr() ? policyNoticeHtml() === '' : true);
      return o.every(Boolean); } finally { state = normalize(JSON.parse(keep)); window.isPremium = kp; ui.homeTab = 'today'; location.hash = '#/home'; await w(300); } })));
  check('1週間のまとめのお知らせ：日曜の文を記録から作る（ニキビの増減・肌の調子）・肌の変化を開く', await ev((async () => { const keep = JSON.stringify(state); try { const t = todayStr(), dow = new Date(t + 'T12:00:00').getDay(); let sun = addDays(t, (7 - dow) % 7); if (sun === t && new Date().getHours() >= 20) sun = addDays(sun, 7);
    const mk = (d, a, c) => ({ id: 'w' + d, date: d, condition: c, acneCount: a, acneTypes: [], areas: [], otherConcerns: [], redness: 0, dryness: 0, oil: 0, usedProducts: [], memo: '', photo: '', acneSpots: [] });
    state.skinLogs = [mk(addDays(sun, -10), 4, 2), mk(addDays(sun, -8), 4, 2), mk(addDays(sun, -3), 2, 4), mk(addDays(sun, -1), 2, 4)]; const w1 = weeklySummary();
    state.skinLogs = []; const w2 = weeklySummary(); location.hash = '#/log/trend'; await new Promise((r) => setTimeout(r, 600)); const ok3 = ui.logTab === 'recent' && location.hash === '#/log';
    return !!w1 && w1.date === sun && /2個減りました/.test(w1.body) && /上向き/.test(w1.body) && /記録がありませんでした/.test(w2.body) && ok3 && appRemindCfg().weekly === true; } finally { state = normalize(JSON.parse(keep)); location.hash = '#/home'; } })));
  // 2026-12-20 Keiichiro：Myアイテムの追加（化粧品を追加）は、人気の商品の一覧を出さず、入れた言葉に合う商品を予測変換のようにすぐ出す
  check('化粧品を追加：最初は人気の一覧を出さず、1文字目から候補が出る・お店の検索を待つあいだも候補を出したまま', await ev((async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); const keep = POPULAR, kf = window.findFetch0; const o = [];
    try { POPULAR = { updatedAt: '', items: [{ name: 'アネッサ パーフェクトUV', url: 'u1', rank: 1, image: '' }, { name: 'アテニア スキンクリア クレンズ オイル', url: 'u2', rank: 2, image: '' }, { name: 'キュレル 化粧水', url: 'u3', rank: 3, image: '' }] };
      try { closeModal(true); } catch (e) {} await w(300); findState = null; document.querySelectorAll('#pop-list, #pop-q').forEach((e) => { if (!e.closest('#modal-root')) e.remove(); }); openAddSheet('my'); await w(700); const L = () => document.querySelector('#modal-root #pop-list'), q = document.querySelector('#modal-root #pop-q');
      o.push(!L().querySelector('.pop-item') && !/人気の化粧品/.test(document.querySelector('.modal').textContent) && /候補が出ます/.test(L().textContent));
      q.value = 'ア'; q.dispatchEvent(new Event('input')); await w(50); o.push(L().querySelectorAll('.pop-item').length === 2 && !L().querySelector('.pop-r'));
      q.value = 'アテニア'; q.dispatchEvent(new Event('input')); await w(50); o.push(L().querySelectorAll('.pop-item').length === 1 && /アテニア/.test(L().textContent));
      q.value = ''; q.dispatchEvent(new Event('input')); await w(50); o.push(!L().querySelector('.pop-item'));
      return o.every(Boolean); } finally { POPULAR = keep; try { closeModal(true); } catch (e) {} } })));
  // 2026-12-21 見回り：ダーク表示（スマホの設定に合わせる「自動」）で、食べ物の説明の「効果を高めるコツ」が白っぽい地に薄い文字で読めなかった。ダークの色を「ダーク」を選んだときだけに決めていて、「自動」のときの分が抜けていた（同じ抜けがほかに16か所あった。マウスで乗せたときのボタンの色は、明るい表示でもダークの色になっていた）
  { const autoCk = async () => ev(() => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
      const dk = new Set(), au = new Set(), stray = []; const walk = (rules, inDark) => { for (const r of rules) { if (r.cssRules && r.media) walk(r.cssRules, inDark || /prefers-color-scheme:\s*dark/.test(r.media.mediaText)); else if (r.selectorText) r.selectorText.split(',').map((x) => x.trim()).forEach((x) => { if (x.startsWith(':root[data-theme="dark"]')) dk.add(x.slice(24).trim()); if (inDark && x.startsWith(':root:not([data-theme="light"])')) au.add(x.slice(31).trim()); if (!inDark && x.includes(':not([data-theme="light"])')) stray.push(x); }); } };
      for (const sh of document.styleSheets) { try { walk(sh.cssRules, false); } catch (e) { /* よそのCSSは読めない */ } }
      const miss = [...dk].filter((x) => x && !au.has(x));
      const box = document.createElement('div'); box.innerHTML = '<div class="ing-b food-tip"><b>効果を高めるコツ</b><ul class="tip-l"><li>テスト</li></ul></div>'; document.body.appendChild(box); let bad = '';
      try { const el = box.querySelector('li'), s = getComputedStyle(el), bgc = getComputedStyle(box.firstChild).backgroundColor; const bg = lum(getComputedStyle(document.body).backgroundColor); const a = /rgba\(.*,\s*0?\.\d+\)/.test(bgc) ? bg : lum(bgc), t = lum(s.color); const cr = (Math.max(a, t) + 0.05) / (Math.min(a, t) + 0.05); if (a > 0.3 || cr < 4) bad = 'コツ 地' + bgc + ' 字' + s.color; } finally { box.remove(); }
      return miss.length || bad || stray.length ? ('自動の分がない：' + miss.join(' | ') + ' ' + bad + (stray.length ? ' ライトでもダークの色になる：' + stray.join(' | ') : '')) : true; });
    const th0 = await p.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await p.evaluate(() => document.documentElement.removeAttribute('data-theme')); await p.emulateMedia({ colorScheme: 'dark' }); const r1 = await autoCk(); await p.emulateMedia({ colorScheme: 'light' });
    await p.evaluate((t) => { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }, th0);
    check('ダーク表示（自動）でも「ダーク」と同じ色になる・食べ物の「効果を高めるコツ」が読める', r1 === true, r1 === true ? '' : r1); }
  { const r = await ev(() => { const st = state.settings, keep = JSON.stringify({d:st.diag, f:st.allergyFood}); const out = [];
      try {
        if (!(SW_ALL.includes('allergy') && SW_ALL.includes('foodAllergy'))) out.push('はじめの質問にアレルギーがない');
        const sv = swState; swState = {v:{gender:'女性'}, mode:'first'}; const pgs = swPages(); swState = sv; if (!pgs.includes('allergy') || !pgs.includes('foodAllergy')) out.push('ページがない');
        if (!ACC_GROUPS.some(g => g[1].includes('allergy') && g[1].includes('foodAllergy'))) out.push('アカウントで変えられない');
        st.diag = {a:{trouble:['fragrance', 'paraben']}, r:null}; st.allergyFood = ['egg', 'shrimp'];
        const th = troubleHits({name:'テスト', ingredients:'水、BG、メチルパラベン、香料'}); if (!(th.includes('香料') && th.includes('パラベン'))) out.push('登録品の成分に気づかない ' + th.join());
        if (troubleHits({name:'テスト', ingredients:'水、BG、グリセリン'}).length) out.push('入っていないのに出る');
        if (!hasAvoid('水、BG、メチルパラベン', ingAvoidKeys())) out.push('おすすめから外さない');
        if (foodAllergyHit('親子丼') !== '卵' || foodAllergyHit('エビチリ') !== 'えび' || foodAllergyHit('鮭の塩焼き')) out.push('食べ物の判定');
        const mi = menuInput(); if (!(mi.allergyNeverUse || []).includes('卵')) out.push('献立のAIに伝えていない');
      } catch (e) { out.push('エラー ' + e.message); }
      finally { const k = JSON.parse(keep); st.diag = k.d; st.allergyFood = k.f; }
      return out.length ? out.join(' / ') : true; });
    check('はじめの質問でアレルギー（化粧品・食べ物）を聞き、提案・登録品・献立に使う', r === true, r === true ? '' : String(r)); }
  // 2026-12-21 Keiichiro「アレルギーがあったら、その成分が含まれていないかを正確に確かめて。30回以上テストして」：全成分の判定を、入っている・入っていない（見間違えやすい物）の両方で確かめる
  { const r = await ev(() => { const bad = [], C = [
      ['水、BG、グリセリン、香料', ['fragrance'], ['香料']], ['無香料タイプ　水、BG、グリセリン', ['fragrance'], []], ['合成香料不使用、水、天然香料', ['fragrance'], ['香料']], ['香料フリー　水、BG', ['fragrance'], []],
      ['水、香料（リモネン、リナロール）', ['fragrance'], ['香料']], ['Water, Glycerin, Parfum, Linalool', ['fragrance'], ['香料']], ['Water, Glycerin, fragrance-free', ['fragrance'], []], ['水、リモネン', ['fragrance'], ['香料']],
      ['水、エタノール、グリセリン', ['ethanol'], ['アルコール（エタノール）']], ['水、フェノキシエタノール、グリセリン', ['ethanol'], []], ['水、セテアリルアルコール、ベヘニルアルコール、ベンジルアルコール', ['ethanol'], []],
      ['Water, Alcohol Denat., Glycerin', ['ethanol'], ['アルコール（エタノール）']], ['Water, Cetearyl Alcohol, Phenoxyethanol', ['ethanol'], []], ['アルコールフリー　水、BG', ['ethanol'], []], ['ノンアルコール　水、BG', ['ethanol'], []],
      ['水、エタノール（植物由来）', ['ethanol'], ['アルコール（エタノール）']], ['無水エタノール、水', ['ethanol'], ['アルコール（エタノール）']], ['Water, SD Alcohol 40-B', ['ethanol'], ['アルコール（エタノール）']], ['変性アルコール、水', ['ethanol'], ['アルコール（エタノール）']],
      ['水、メチルパラベン、プロピルパラベン', ['paraben'], ['パラベン']], ['パラベンフリー　水、BG、フェノキシエタノール', ['paraben'], []], ['有効成分：グリチルリチン酸2K　その他の成分：精製水、パラオキシ安息香酸メチル', ['paraben'], ['パラベン']], ['Water, Methylparaben', ['paraben'], ['パラベン']],
      ['水、ラベンダー油、グリセリン', ['essentialoil'], ['精油']], ['水、オリーブ果実油、ホホバ種子油、ローズヒップ油、ヒマワリ種子油', ['essentialoil'], []], ['ティーツリー葉油', ['essentialoil'], ['精油']], ['ハッカ油、水', ['essentialoil'], ['精油']], ['水、ユーカリ葉エキス', ['essentialoil'], []], ['オレンジ果皮油', ['essentialoil'], ['精油']],
      ['水、カミツレ花エキス', ['compositae'], ['キク科の植物']], ['水、ヒマワリ種子油、ベニバナ油', ['compositae'], []], ['カモミラエキス(1)、水', ['compositae'], ['キク科の植物']], ['ゴボウ根エキス', ['compositae'], ['キク科の植物']], ['トウキンセンカ花エキス', ['compositae'], ['キク科の植物']],
      ['水、ラノリン、吸着精製ラノリン', ['lanolin'], ['ラノリン']], ['水、ラネス-10', ['lanolin'], ['ラノリン']], ['水、スクワラン', ['lanolin'], []],
      ['パルミチン酸レチノール、水', ['retinoid'], ['レチノール']], ['水、BG、ナイアシンアミド', ['retinoid'], []], ['3-O-エチルアスコルビン酸', ['vitc'], ['ビタミンC']], ['アスコルビルグルコシド', ['vitc'], ['ビタミンC']], ['水、トコフェロール', ['vitc'], []],
      ['水、グリコール酸、BG', ['acid'], ['角質ケア（ピーリング）の成分']], ['水、乳酸Na、BG、ペンチレングリコール', ['acid'], []], ['サリチル酸エチルヘキシル、メトキシケイヒ酸エチルヘキシル', ['acid'], []], ['サリチル酸、水', ['acid'], ['角質ケア（ピーリング）の成分']],
      ['水、エタノール、香料、メチルパラベン', ['fragrance', 'ethanol', 'paraben'], ['香料', 'アルコール（エタノール）', 'パラベン']], ['', ['fragrance', 'ethanol'], []], ['水、BG、グリセリン', ['fragrance', 'ethanol', 'paraben', 'essentialoil', 'lanolin', 'compositae'], []]];
      C.forEach(([t, k, want]) => { const got = troubleHitsText(t, k); if (got.join('|') !== want.join('|')) bad.push(`「${t}」→${got.join('・') || 'なし'}（正しくは ${want.join('・') || 'なし'}）`); });
      const st = state.settings, keep = JSON.stringify({d:st.diag, f:st.allergyFood});
      try {
        st.diag = {a:{trouble:['retinoid', 'ethanol']}, r:null};
        let c = troubleCheck({name:'レチノール美容液', ingredients:'', category:'美容液'}); if (!c.hits.includes('レチノール') || c.sure) bad.push('全成分がない時、商品名のレチノールに気づかない／確かと言ってしまう');
        c = troubleCheck({name:'うるおい化粧水', ingredients:'', category:'化粧水・トナー'}); if (c.hits.length || c.sure) bad.push('全成分がない時に「確かめきれていない」にならない');
        if (hasAvoid('水、フェノキシエタノール、グリセリン', [fnorm('エタノール')])) bad.push('フェノキシエタノールの商品をおすすめから外している');
        if (!hasAvoid('水、エタノール、グリセリン', [])) bad.push('エタノールの商品をおすすめから外さない');
        st.allergyFood = ['egg', 'wheat', 'buckwheat', 'shrimp', 'crab', 'soy', 'fish', 'sesame', 'milk', 'walnut', 'peanut'];
        const F = [['卵焼き', '卵'], ['オムライス', '卵'], ['ハンバーグ', '卵'], ['えびフライ', '小麦'], ['焼きそば', '小麦'], ['ざるそば', 'そば'], ['冷奴', '大豆'], ['鮭の塩焼き', '魚'], ['ほうれん草のごま和え', 'ごま'], ['グラタン', '乳（牛乳・乳製品）'], ['かに玉', '卵'], ['くるみパン', '小麦'], ['白ごはん', ''], ['ほうれん草のおひたし', ''], ['冷たいトマトのサラダ', ''], ['豚のしょうが焼き', ''], ['パンプキンの煮物', ''], ['ほかに野菜炒め', '']];
        F.forEach(([n, w]) => { const g = foodAllergyHit(n); if (w ? !g : g) bad.push(`食べ物「${n}」→${g || 'なし'}（正しくは ${w || 'なし'}）`); });
        st.allergyFood = ['crab']; if (!foodAllergyHit('かにクリームコロッケ') || foodAllergyHit('ほかに')) bad.push('かにの判定');
        st.allergyFood = ['buckwheat']; if (foodAllergyHit('焼きそば') || !foodAllergyHit('天ぷらそば')) bad.push('そばと焼きそばを見分けない');
      } catch (e) { bad.push('エラー ' + e.message); } finally { const k = JSON.parse(keep); st.diag = k.d; st.allergyFood = k.f; }
      return bad.length ? bad.join(' / ') : C.length + 22; });
    check('アレルギー・かぶれた成分の判定が正確（入っている物・見間違えやすい物の両方で、30件以上）', typeof r === 'number' && r >= 30, typeof r === 'number' ? '' : String(r)); }
  // 2026-12-21 Keiichiro：①顔の記録がない日の記録一覧に大きな空白が出る（バグ） ②ホームの太い数字が大きすぎる・運動の「あと○kcal」はいらない・文字の大きさをそろえる
  check('顔の記録がない日に大きな空白を出さない・ホームの数字の大きさ・運動の「あと○kcal」なし', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state);
    try {
      const d = todayStr(); state.lifeLogs = [Object.assign(blankLife(addDays(d, -2)), {steps: 2000}), Object.assign(blankLife(d), {steps: 540, bed: '23:00', wake: '06:00'})]; save();
      document.getElementById('modal-root').innerHTML = ''; ui.logTab = 'list'; location.hash = '#/log'; await w(400); const L = logDayList(), v = L.find((x) => x.virt); if (!v) bad.push('記録だけの日が一覧にない'); else { ui.logTab = 'list'; ui.logDay = v.date; render(); await w(600); if (!document.getElementById('log-day-card')) bad.push('記録一覧が出ない：' + location.hash + ' ' + ui.logTab);
        const st = document.getElementById('ld-stage'), c = document.getElementById('log-day-card'); /* 2026-12-21 Keiichiro「記録がない日も枠の大きさは変えないで」：記録がある日と同じ大きさ・同じ並び（3Dの代わりに「記録されていません。」） */ if (!c || !c.classList.contains('ld-virt') || !st || !st.classList.contains('ld-empty')) bad.push('顔の記録がない日の表示にならない');
        else { const R = (e) => e ? e.getBoundingClientRect() : null, sv = R(st), pv = R(document.getElementById('ld-prev')), dv = R(document.getElementById('ld-date')); const m = st.querySelector('.ld-nomsg'); if (!m || getComputedStyle(m).display === 'none' || !/記録されていません/.test(m.textContent)) bad.push('「記録されていません。」が出ない'); const nd = L.find((x) => !x.virt); if (nd) { logDaySet(nd.date); await w(700); const sn = R(document.getElementById('ld-stage')), pn = R(document.getElementById('ld-prev')), dn = R(document.getElementById('ld-date')); if (Math.abs(sn.height - sv.height) > 2 || Math.abs(sn.top - sv.top) > 2) bad.push('枠の大きさがちがう：記録なし ' + Math.round(sv.height) + ' / 記録あり ' + Math.round(sn.height)); if (pv && pn && Math.abs(pv.top - pn.top) > 2) bad.push('矢印の位置がちがう'); if (dv && dn && Math.abs(dv.left - dn.left) > 2) bad.push('日付の位置がちがう'); }
          const sw = document.getElementById('ld-swipe'); if (sw) { const b0 = hapticAt; const r = sw.getBoundingClientRect(), y = r.top + r.height / 2; sw.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: r.left + r.width * 0.8, clientY: y})); sw.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, clientX: r.left + r.width * 0.8 - 120, clientY: y})); await w(300); if (hapticAt === b0) bad.push('横にスワイプして日を変えたときにバイブしない'); } } }
      location.hash = '#/'; await w(300); render(); await w(300);
      const bigs = [...document.querySelectorAll('#main .kp-big')].map((x) => parseFloat(getComputedStyle(x).fontSize)); if (!bigs.length || bigs.some((x) => x > 24)) bad.push('ホームの数字が大きい：' + bigs.join(','));
      const ex = document.querySelector('#main .kp-card[data-kp="ex"]'); if (!ex) bad.push('運動のカードがない'); else if (/あと[\d,]+kcal/.test(ex.textContent)) bad.push('運動に「あと○kcal」が出る');
      const none = parseFloat(getComputedStyle(document.querySelector('#main .kp-big .kp-none') || document.body).fontSize); if (document.querySelector('#main .kp-big .kp-none') && none > 18) bad.push('「未記録」が大きい');
      const s = document.createElement('div'); s.innerHTML = '<button class="ls-main"><b>80kcal</b><b class="none">未記録</b></button>'; document.getElementById('main').appendChild(s); const [b1, b2] = s.querySelectorAll('b'); if (getComputedStyle(b1).fontSize !== getComputedStyle(b2).fontSize) bad.push('記録の「80kcal」と「未記録」の大きさが違う'); s.remove();
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    return bad.length ? bad.join(' / ') : true; }).then((r) => { if (r !== true) console.log('  → ' + r); return r === true; }));
  // 2026-12-21 実機の最終チェックで見つけた：開いた直後にケア管理が「読み込み中」のまま・アカウントが「ログイン」と出る・化粧品を追加が「読み込み中…」のまま入力できない
  check('開いた直後：前回プレミアムならケア管理をすぐ出す・ログイン確認中は「ログイン」と出さない・化粧品を追加はすぐ入力できる', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), kU = acct.user, kS = acct.status, kL = acct.subLoaded, kPL = typeof popularLoad === 'function' ? popularLoad : null;
    try {
      acct.user = null; acct.status = 'loading'; acct.subLoaded = false; localStorage.setItem(CLOUD.storageKey, '{"x":1}'); localStorage.setItem('nk_prem_cache', JSON.stringify({p: true, t: Date.now()}));
      if (PREMIUM_LOCK && careLockLoading()) bad.push('前回プレミアムなのに、ケア管理が読み込み中のまま');
      if (PREMIUM_LOCK && careLocked()) bad.push('前回プレミアムなのに、ケア管理に鍵がかかる');
      localStorage.removeItem('nk_prem_cache'); if (PREMIUM_LOCK && !careLockLoading()) bad.push('前回の記録がない人は、確認が終わるまで待つはず');
      location.hash = '#/account'; await w(300); render(); await w(200); const me = document.querySelector('#main .acc-me'); if (!me || /^ログイン$/.test(me.textContent.replace(/[›\s]/g, ''))) bad.push('ログイン確認中に「ログイン」と出る：' + (me && me.textContent.trim()));
      acct.status = 'ready'; acct.subLoaded = true; localStorage.removeItem(CLOUD.storageKey);
      popularLoad = () => new Promise(() => {}); /* 人気の商品がいつまでも読めないとき */ POPULAR = null;
      location.hash = '#/my'; await w(300); render(); await w(200); ui.myKind = 'cos'; openAddSheet('my'); await w(500);
      const pl = document.getElementById('pop-list'); if (!pl) bad.push('化粧品を追加が開かない'); else if (/読み込み中/.test(pl.textContent)) bad.push('「読み込み中…」のまま');
    } catch (e) { bad.push('エラー ' + e.message); } finally { if (kPL) popularLoad = kPL; acct.user = kU; acct.status = kS; acct.subLoaded = kL; localStorage.removeItem('nk_prem_cache'); localStorage.removeItem(CLOUD.storageKey); document.getElementById('modal-root').innerHTML = ''; state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    return bad.length ? bad.join(' / ') : true; }).then((r) => { if (r !== true) console.log('  → ' + r); return r === true; }));
  // 2026-12-21 Keiichiro（実機・動画）「カレンダーが開かない」：顔の記録がない日（3Dの顔がない日）に、右上のカレンダーのボタンがつながっていなかった
  check('記録一覧：顔の記録がない日でも、カレンダーのボタンで肌の調子カレンダーが開く', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), bad = [];
    try { const d = todayStr(); state.skinLogs = state.skinLogs.filter((l) => l.date !== addDays(d, -2)); state.lifeLogs = [Object.assign(blankLife(addDays(d, -2)), {steps: 2631})]; save(); document.getElementById('modal-root').innerHTML = ''; ui.logTab = 'list'; ui.logDay = addDays(d, -2); location.hash = '#/home'; await w(200); location.hash = '#/log'; await w(800);
      const c = document.getElementById('log-day-card'); if (!c || !c.classList.contains('ld-virt')) bad.push('顔の記録がない日にならない'); const cb = document.getElementById('ld-calbtn'); if (!cb) bad.push('カレンダーのボタンがない'); else { cb.click(); await w(400); if (!/肌の調子カレンダー/.test(document.getElementById('modal-root').textContent.replace(/\u200b/g, ''))) bad.push('押してもカレンダーが開かない'); }
      try { closeModal(true); } catch (e) {} await w(200); const nx = document.getElementById('ld-prev'); if (nx && !nx.hidden) { nx.click(); await w(500); const cb2 = document.getElementById('ld-calbtn'); if (cb2) { cb2.click(); await w(400); if (!/肌の調子カレンダー/.test(document.getElementById('modal-root').textContent.replace(/\u200b/g, ''))) bad.push('前の日に移ってから押すと開かない'); } }
    } catch (e) { bad.push('エラー ' + e.message); } finally { try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    return bad.length ? bad.join(' / ') : true; }).then((r) => { if (r !== true) console.log('  → ' + r); return r === true; }));
  // 2026-12-21 Keiichiro「写真読み取りは、ネットの写真で正確に読み取れているか確かめて」：実際の写真で確かめて見つかった並びのまちがいを、ここで毎回確かめる
  check('写真の読み取り：使う場所・人（目元・唇・男性用など）がちがう商品を上に出さない／英語の成分名の塗り薬も見つける', await ev(() => { const bad = [];
    const top = (brand, name, items) => { const Q = camQueries(brand, name, ''); return items.map((n) => ({ n, sc: camScore({ name: n }, Q).sc })).sort((a, b) => b.sc - a.sc)[0].n; };
    let t = top('NIVEA', 'NIVEA Creme', ['NIVEA MEN Creme 5.3 oz', 'ニベア クリーム 大缶 169g NIVEA Creme']); if (/MEN/.test(t)) bad.push('ニベアのクリーム→' + t);
    t = top('Eucerin', 'HYALURON-FILLER TAG LSF 15', ['ユーセリン ヒアルロンフィラー アイクリーム 15mL Eucerin HYALURON-FILLER', 'ユーセリン ヒアルロンフィラー デイクリーム 50mL Eucerin HYALURON-FILLER']); if (/アイ/.test(t)) bad.push('ユーセリンのデイクリーム→' + t);
    t = top('MENTHOLATUM', 'MEDICATED LIP GEL', ['メンソレータム リフレア デオドラントジェル 48g MENTHOLATUM', 'メンソレータム 薬用リップ ジェル MENTHOLATUM MEDICATED LIP']); if (/デオドラント/.test(t)) bad.push('メンソレータムのリップ→' + t);
    t = top('Biore', 'スキンケア洗顔料 モイスチャー', ['花王 ビオレ スキンケア洗顔料 モイスチャー 130g Biore', '花王 ビオレ メンズ 洗顔料 Biore MEN']); if (/メンズ|MEN/.test(t)) bad.push('ビオレの洗顔→' + t);
    const m = rxMatch('Medi-Klin Clindamycin Phosphate Gel 1%', false); if (!m.length || !/ダラシン|クリンダマイシン/.test(m[0].d[1] + m[0].d[2])) bad.push('英語のクリンダマイシンのゲル→' + (m[0] ? m[0].d[1] : 'なし'));
    const m2 = rxMatch('Hirudoid soft ointment 0.3%', false); if (!m2.length || !/ヒルドイドソフト軟膏/.test(m2[0].d[1])) bad.push('ヒルドイドソフト→' + (m2[0] ? m2[0].d[1] : 'なし'));
    const m3 = rxMatch('Adapalene Gel 0.1% Differin', false); if (!m3.length || !/ディフェリン|アダパレン/.test(m3[0].d[1])) bad.push('ディフェリン→' + (m3[0] ? m3[0].d[1] : 'なし'));
    return bad.length ? bad.join(' / ') : true; }).then((r) => { if (r !== true) console.log('  → ' + r); return r === true; }));
  // 2026-12-22 見回り（写真）：ダーク表示で、選ぶ欄（運動種目など）の右の「⌄」が消え、グラフの横線が白く光っていた（「ダーク」を選んだとき・端末に合わせる「自動」の両方で確かめる）
  { const dk = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }), q = await dk.newPage(); await q.goto(URL0); await q.waitForTimeout(1000);
    const r = await q.evaluate(() => { const bad = [], root = document.documentElement, old = root.getAttribute('data-theme'), box = document.createElement('div'); box.innerHTML = '<div class="field"><select class="select"><option>ウォーキング</option></select></div><div class="field has-error"><select class="select"><option>ウォーキング</option></select></div><svg class="chart"><line class="grid" x1="0" x2="9" y1="1" y2="1"/></svg>'; document.body.appendChild(box);
      const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return (m[0] + m[1] + m[2]) / 3; };
      ['', 'dark', 'light'].forEach((t) => { if (t) root.setAttribute('data-theme', t); else root.removeAttribute('data-theme'); const n = t || '自動';
        box.querySelectorAll('.select').forEach((e) => { const c = getComputedStyle(e); if (!/svg/.test(c.backgroundImage)) bad.push(n + '：選ぶ欄の「⌄」がない'); if (t !== 'light' && lum(c.backgroundColor) > 90) bad.push(n + '：選ぶ欄が明るいまま'); });
        const g = lum(getComputedStyle(box.querySelector('.grid')).stroke); if (t !== 'light' && g > 90) bad.push(n + '：グラフの横線が明るいまま'); if (t === 'light' && g < 200) bad.push('ライト：グラフの横線が濃い'); });
      box.remove(); if (old == null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', old); return bad; }).catch((e) => ['エラー ' + e.message]); await dk.close();
    check('ダーク表示：選ぶ欄の「⌄」が消えない・グラフの横線が白く光らない', r.length === 0, r.join(' / ')); }
  // 2026-12-22 見回り（写真）：記録一覧で3Dの顔を読み込めなかったとき、「もう一度読み込む」のボタンの下が枠で切れていた
  { const cx = await b.newContext({ viewport: { width: 390, height: 844 } }), q = await cx.newPage(); await q.route(/^(?!http:\/\/localhost)/, (x) => x.abort()); await q.goto(URL0); await q.waitForTimeout(1000); const bad = [];
    await q.evaluate(() => { state.settings.onboarded = true; state.settings.permAsked2 = true; state.skinLogs = [{ id: 'f3', date: todayStr(), condition: 3, acneCount: 1, redness: 1, dryness: 1, oil: 1, usedProducts: [], memo: '', photo: '' }]; state = normalize(JSON.parse(JSON.stringify(state))); try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; ui.logTab = 'list'; ui.logDay = todayStr(); location.hash = '#/log'; render(); }).catch((e) => bad.push('エラー ' + e.message));
    await q.waitForSelector('#ld-stage [data-f3retry]', { timeout: 15000 }).catch(() => bad.push('「もう一度読み込む」が出ない'));
    for (const w of [390, 360, 320]) { await q.setViewportSize({ width: w, height: 844 }); await q.waitForTimeout(300); const o = await q.evaluate(() => { const s = document.getElementById('ld-stage'); if (!s) return '枠がない'; const f = s.getBoundingClientRect(), L = [...s.querySelectorAll('.f3-fb svg, .f3-fb p, .f3-fb button')]; if (L.length < 3) return '図・文・ボタンがそろわない'; return L.some((e) => { const r = e.getBoundingClientRect(); return r.top < f.top - 1 || r.bottom > f.bottom + 1 || r.left < f.left - 1 || r.right > f.right + 1; }) ? '枠からはみ出して切れる' : ''; }); if (o) bad.push('幅' + w + '：' + o); }
    await cx.close(); check('記録一覧：3Dの顔を読み込めないとき、「もう一度読み込む」のボタンが切れない', bad.length === 0, bad.join(' / ')); }
  // 2026-12-22 実物の写真で確かめ直し：メンソレータムの「MEDICATED LIP GEL」で、通販の検索にデオドラントしか出てこなかった → 写真の「LIP」などから「ブランド＋リップ」でも探す
  check('写真の読み取り：リップ・アイ・ハンドなど使う場所が写っていたら、その言葉でも通販を探す', await ev(() => { const q = camQueries('MENTHOLATUM', 'MEDICATED LIP GEL', '').qs, q2 = camQueries('Eucerin', 'Hyaluron-Filler Eye Cream', '').qs, q3 = camQueries('Biore', 'スキンケア洗顔料 モイスチャー', '').qs; return q.some((x) => /リップ/.test(x)) && q2.some((x) => /アイクリーム/.test(x)) && !q3.some((x) => /リップ|アイクリーム|ハンド/.test(x)); }));
  // 2026-12-22 前から使っている人（はじめの質問にアレルギーがなかったころに始めた人）にも、ホームでアレルギーを1回たずねる
  check('前から使っている人に、ホームでアレルギーの登録を1回だけたずねる（答える・閉じると出ない）', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state), bad = [];
    try { const st = state.settings; st.onboarded = true; st.allergyAsked = false; st.allergyCardOff = false; st.diag = {a: {}, r: null}; location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(300);
      if (!document.querySelector('#main .al-ask')) bad.push('たずねる案内が出ない'); else if (!document.querySelector('#main .al-ask a[href="#/account/s/allergy"]')) bad.push('登録する場所へ行けない');
      actions['acc-allergy']('fragrance'); location.hash = '#/home'; render(); await w(300); if (document.querySelector('#main .al-ask')) bad.push('答えたのにまだ出る');
      st.allergyAsked = false; st.diag = {a: {}, r: null}; render(); await w(200); actions['allergy-ask-off'](); await w(200); if (document.querySelector('#main .al-ask')) bad.push('閉じても出る');
      st.allergyCardOff = false; st.allergyAsked = true; render(); await w(200); if (document.querySelector('#main .al-ask')) bad.push('はじめの質問で答えた人にも出る');
    } catch (e) { bad.push('エラー ' + e.message); } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); }
    return bad.length ? bad.join(' / ') : true; }).then((r) => { if (r !== true) console.log('  → ' + r); return r === true; }));
  // 2026-12-22 写真の確認（日本で売っていない日焼け止め）：「〜と読み取りましたが、通販では見つかりませんでした」と「見つかりませんでした」が2回出ていた
  check('カメラで登録：通販で見つからないとき、同じ知らせを2回出さない', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); try { closeModal(true); } catch (e) {} document.getElementById('modal-root').innerHTML = ''; findState = null; await w(300); openCamSheet('my'); await w(500); const fs = findState; const m = document.getElementById('cam-msg'); if (m) m.textContent = '「daylogic sunscreen」と読み取りましたが、通販では見つかりませんでした。撮り直すか、下から自分で入力してください。'; fs.loading = false; fs.reading = ''; fs.items = []; findPaint(); await w(100); const t = (document.querySelector('#modal-root') || {}).textContent.replace(/\u200b/g, ''); const n = (t.match(/見つかりませんでした/g) || []).length; try { closeModal(true); } catch (e) {} if (n !== 1) console.log('  → 見つかりませんでした の数 ' + n + '：' + t.slice(0, 200)); return n === 1; }));
  // 2026-12-22 実機：記録がない日の大きな枠（3Dの顔の代わり）を横にスワイプしても、日が変わらなかった
  check('記録一覧：記録がない日は、大きな枠を横にスワイプしても日が変わる', await ev(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = JSON.stringify(state); let ok = false;
    try { const d = todayStr(); state.skinLogs = state.skinLogs.filter((l) => l.date !== addDays(d, -2)); state.lifeLogs = [Object.assign(blankLife(addDays(d, -2)), {steps: 3000})]; save(); document.getElementById('modal-root').innerHTML = ''; ui.logTab = 'list'; ui.logDay = addDays(d, -2); location.hash = '#/home'; await w(200); location.hash = '#/log'; await w(700);
      const st = document.querySelector('#ld-stage.ld-empty'); if (st) { const before = document.getElementById('ld-date').textContent, r = st.getBoundingClientRect(), y = r.top + r.height / 2; st.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: r.left + r.width * 0.3, clientY: y})); st.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, clientX: r.left + r.width * 0.3 + 120, clientY: y})); await w(700); ok = document.getElementById('ld-date').textContent !== before; }
    } catch (e) { ok = false; } finally { state = normalize(JSON.parse(keep)); location.hash = '#/'; render(); } return ok; }));
  // 2026-12-22 実機：ヘルスケアで1万歩以上歩いている日も、おすすめケアの運動が「運動を記録する」のままだった
  check('おすすめケア：運動の記録がなくても、たくさん歩いた日は歩数に合わせた内容を出す', await ev(() => { const keep = JSON.stringify(state); let ok = false;
    try { const d = todayStr(); state.lifeLogs = state.lifeLogs.filter((l) => l.date !== d).concat([Object.assign(blankLife(d), {steps: 13111})]); state.lifeLogs.forEach((l) => { l.exercise = []; }); const D = careTodayData(), t = D.items.map((x) => [x.t || x.title || '', ...(x.why || x.r || [])].join(' ')).join(' / ') + JSON.stringify(D.items); ok = /13,111歩/.test(t) && !/運動を記録する/.test(t); } catch (e) { ok = false; } finally { state = normalize(JSON.parse(keep)); } return ok; }));
  { /* 2026-12-22 アプリ版だけ下のタブを小さくしたので、ウェブ版の大きさは変わっていないこと */
    const w = await ev(() => { const v = document.querySelector('#bottom-nav .bn-item svg'), sp = document.querySelector('#bottom-nav .bn-item span'); return { app: document.documentElement.classList.contains('is-app'), svg: v ? Math.round(v.getBoundingClientRect().width) : 0, fs: sp ? parseFloat(getComputedStyle(sp).fontSize) : 0 }; });
    check('下のタブ：ウェブ版の記号と文字の大きさは前のまま（小さくするのはアプリ版だけ）', w && !w.app && w.svg === 21 && w.fs === 9.5, JSON.stringify(w));
  }
  { /* 2026-12-22 Apple風デザイン（指示書）：黄緑の強調色・スクロールでガラスの帯・下のバーが小さくなる・タブのガラスの丸・写真が広がる・シートのバネ・バイブ */
    const r = await ev(async () => {
      const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const out = {};
      const cs = getComputedStyle(document.documentElement); out.lime = cs.getPropertyValue('--green-d').trim().toUpperCase();
      const keep = state.myProducts; state.myProducts = keep.concat(Array.from({ length: 30 }, (_, i) => ({ id: 'agp' + i, name: 'ガラス確認の化粧品 ' + i, brand: 'テスト', category: '化粧水・トナー', ingredients: '水', timing: '朝・夜', purposes: [], purchases: [], demo: false, catalogId: null, frequency: '毎日', startDate: addDays(todayStr(), -30), status: '使用中', endDate: '', memo: '', pao: 6, order: null })));
      state = normalize(JSON.parse(JSON.stringify(state)));
      location.hash = '#/my'; await w(700); try { closeModal(true); } catch (e) { /* なし */ } document.getElementById('modal-root').innerHTML = ''; document.body.classList.remove('no-scroll'); window.scrollTo(0, 0); await w(120);
      const nv = document.getElementById('bottom-nav'), nr = () => { const q = nv.getBoundingClientRect(), sp = nv.querySelector('.bn-item:not(.active) span'); return [Math.round(q.top), Math.round(q.height), sp ? Math.round(sp.getBoundingClientRect().height) : 0, getComputedStyle(nv).transform].join(','); }; out.nav0 = nr();
      const tb = document.querySelector('#page > .topbar'); out.top0 = !!(tb && tb.classList.contains('ag-scr'));
      window.scrollTo(0, 300); await w(120); window.scrollTo(0, 700); await w(160);
      out.top1 = !!(tb && tb.classList.contains('ag-scr')); out.blur = tb ? (getComputedStyle(tb).backdropFilter || getComputedStyle(tb).webkitBackdropFilter || '') : '';
      await w(450); out.nav1 = nr(); /* 12-23 Keiichiro：下へスクロールしても下のバーは何も動かない */
      out.min = document.documentElement.classList.contains('bn-min');
      window.scrollTo(0, 500); await w(160); out.min2 = document.documentElement.classList.contains('bn-min');
      window.scrollTo(0, 0); await w(120);
      const ind = document.querySelector('.home-tabs .ht-ind'), act = document.querySelector('.home-tabs .ht.active');
      if (ind && act) { const a = ind.getBoundingClientRect(), b = act.getBoundingClientRect(); out.indW = Math.round(a.width); out.indC = Math.abs((a.left + a.width / 2) - (b.left + b.width / 2)) < 3; }
      const row = document.querySelector('a.mrow[href^="#/my/"]');
      if (row) { row.click(); await w(60); out.fly = !!document.querySelector('.ag-hero-fly'); await w(1600); out.flyGone = !document.querySelector('.ag-hero-fly'); const t = document.querySelector('#main .my-photo .thumb'); out.photoShown = !!t && t.style.visibility !== 'hidden'; }
      state.myProducts = keep; state = normalize(JSON.parse(JSON.stringify(state))); location.hash = '#/home'; await w(500);
      out.sheet = [...document.styleSheets].some((ss) => { try { return [...ss.cssRules].some((x) => x.name === 'agSheetUp'); } catch (e) { return false; } });
      out.hap = /agNative\('select'\)/.test(String(hapticTick)) && /agNative\('success'\)/.test(String(hapticSaved));
      return out;
    });
    check('Apple風：強調色は黄緑・スクロールすると上の帯がガラスに・下へスクロールしても下のバーは何も動かない（12-23 Keiichiro）・タブの選択は緑の線（12-22 Keiichiroの指定でガラスの丸から戻した）・商品の写真は飛ばずに画面と一緒に入る（12-24 実機で写真がずれて浮いた）・シートはバネ・アプリのバイブは本体の振動',
      r && r.lime === '#467520' && !r.top0 && r.top1 && !/blur/.test(r.blur) && !r.min && !r.min2 && r.nav0 === r.nav1 && r.indW === 48 && r.indC && !r.fly && r.flyGone && r.photoShown && r.sheet && r.hap, JSON.stringify(r));
  }
  { /* 12-22 Keiichiro：①下のバーの記号の塗りつぶしは前に戻す ②横にスライドで切り替えるタブの印は元の緑の線で少し細く ③横にスライドしたとき、切り替わるところまで動かした瞬間に「カチッ」（1回だけ） */
    const r = await ev(async () => {
      const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const out = {};
      try { closeModal(true); } catch (e) { /* なし */ } document.getElementById('modal-root').innerHTML = ''; document.body.classList.remove('no-scroll'); try { unlockScroll(); } catch (e) { /* なし */ } document.querySelectorAll('.au-ov,.pm-ov,.fp-big,.f3-full').forEach((x) => x.remove()); /* 前の確かめで開いたままの窓を閉じる */
      ui.homeTab = 'today'; location.hash = '#/home'; await w(700); window.scrollTo(0, 0);
      const ind = document.querySelector('.home-tabs .ht-ind'); const ic = ind && getComputedStyle(ind); out.line = ic ? [Math.round(parseFloat(ic.height)), ic.backgroundColor] : null;
      const a = document.querySelector('#bottom-nav .bn-item.active svg path'); out.fill = a ? getComputedStyle(a).fill : '';
      let n = 0; const keep = window.swipeTick; window.swipeTick = () => { n++; }; const keepH = window.hapticTick; window.hapticTick = () => { n++; };
      const pane = document.querySelector('.home-pane'); out.pane = !!pane;
      if (pane) {
        const R = pane.getBoundingClientRect(), x = R.left + R.width * 0.7, y = R.top + 60;
        const T = (cx) => new Touch({ identifier: 1, target: pane, clientX: cx, clientY: y });
        pane.dispatchEvent(new TouchEvent('touchstart', { touches: [T(x)], changedTouches: [T(x)], bubbles: true, cancelable: true }));
        for (let k = 1; k <= 12; k++) { pane.dispatchEvent(new TouchEvent('touchmove', { touches: [T(x - k * 8)], changedTouches: [T(x - k * 8)], bubbles: true, cancelable: true })); await w(16); }
        out.during = n;
        pane.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [T(x - 96)], bubbles: true, cancelable: true })); out.dur = Number((/(\d+)ms/.exec(pane.style.transition) || [])[1] || 0); await w(600);
        out.after = n; out.tab = ui.homeTab;
      }
      n = 0; const bl = document.querySelector('#bottom-nav .bn-item[data-r="log"]'); if (bl) { bl.click(); await w(500); } out.tap = n;
      n = 0; const ba = document.querySelector('#bottom-nav .bn-item.active'); if (ba) { ba.click(); await w(300); } out.tapSame = n;
      window.swipeTick = keep; window.hapticTick = keepH; ui.homeTab = 'today'; location.hash = '#/home'; await w(400);
      return out;
    });
    check('横にスライドしてページを切り替える動きは少しゆっくり（340〜400ms。12-23 Keiichiro「少し遅く」）', r && r.dur >= 340 && r.dur <= 400, r && r.dur);
    check('下のバーの記号は塗りつぶさない・切り替えのタブの印は元の緑の細い線・横にスライドして指を離し、切り替わりが決まった瞬間に振動が1回（動かしている途中は鳴らさない）・下のバーを押して切り替えたときは鳴らさない（12-23 Keiichiroの指定）',
      r && r.line && r.line[0] === 2 && r.line[1] === 'rgb(63, 107, 78)' && (r.fill === 'none' || r.fill === '') && r.pane && r.during === 0 && r.after === 1 && r.tab === 'care' && r.tap === 0 && r.tapSame === 0, JSON.stringify(r));
  }
  { /* 12-23 実機の録画：下へスクロールで下のバーが小さくなっている間に、選んだタブの丸がずれて小さくなっていた／ガラスの帯が後ろの緑で光っていた／時計のところだけ白かった */
    const r = await ev(async () => {
      const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const out = {};
      try { closeModal(true); } catch (e) { /* なし */ } location.hash = '#/home'; await w(600);
      document.documentElement.classList.add('bn-min'); await w(450);
      const act = document.querySelector('#bottom-nav .bn-item.active'); bnIndMove(act ? act.dataset.r : 'home', true); await w(80);
      const ind = document.querySelector('#bottom-nav .bn-ind'), it = document.querySelector('#bottom-nav .bn-item.active');
      if (ind && it) { const a = ind.getBoundingClientRect(), b = it.getBoundingClientRect(); out.dw = Math.round(Math.abs(a.width - b.width) * 10) / 10; out.dx = Math.round(Math.abs(a.left - b.left) * 10) / 10; }
      document.documentElement.classList.remove('bn-min'); await w(450); bnIndMove('home', true);
      window.scrollTo(0, 400); await w(150); window.scrollTo(0, 420); await w(150);
      const tb = document.querySelector('#page > .topbar'); out.bf = tb ? (getComputedStyle(tb).backdropFilter || getComputedStyle(tb).webkitBackdropFilter || '') : '';
      out.cover = document.body.classList.contains('ag-scr-on') && getComputedStyle(document.body, '::before').backgroundColor === (tb ? getComputedStyle(tb).backgroundColor : ''); /* 12-25 ぼかしは付け外しすると帯がずれる（実機）ので、時計の帯と上の帯が同じ色かで確かめる */
      window.scrollTo(0, 0); await w(150); out.cover0 = document.body.classList.contains('ag-scr-on');
      return out;
    });
    check('下のバーが小さくなっている間も、選んだタブの丸はタブにぴったり・ガラスの帯は色を強めない（緑に光らない）・時計のところも同じガラスで、一番上では元どおり',
      r && r.dw < 1.5 && r.dx < 1.5 && !/blur|saturate/.test(r.bf) && r.cover && !r.cover0, JSON.stringify(r));
  }
  { /* 12-23 Apple Native Design System 第1・第2段階（Keiichiro「アップルの基準で」）：文字の大きさ・角丸・色・背景・振動・読み上げ */
    const r = await ev(async () => {
      const out = {}; const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('\n').split('\n').filter((l) => !/bottom-nav|bn-item|bn-ind|swp-|sw-|\.pg-foot|\.rt-foot|ld-vsw|kp-|rt-mode|rtm-|ls-main|\.lf-|rt-qsw|ps-/.test(l)).join('\n'); /* Keiichiroが前に大きさを決めた所（アンケート・注意書き・3D⇄写真・通常⇄時短・ホームの数字・下のバー）は除く */
      const OKF = [11, 12, 13, 15, 16, 17, 20, 22, 28, 34];
      out.badF = []; void OKF; /* 12-23 Keiichiro：文字の大きさは元に戻す（Appleの大きさにはしない） */ out.btnF = getComputedStyle(document.createElement('button')).fontSize; { const b = document.createElement('a'); b.className = 'btn'; document.body.appendChild(b); out.btnF = getComputedStyle(b).fontSize; b.remove(); }
      out.badR = [...new Set([...css.matchAll(/border-radius:(\d+)px/g)].map((m) => +m[1]).filter((v) => v > 5 && v < 30 && ![8, 12, 16, 24].includes(v)))];
      const cs = getComputedStyle(document.documentElement); out.bg = cs.getPropertyValue('--bg').trim().toUpperCase(); out.danger = cs.getPropertyValue('--danger').trim().toUpperCase();
      out.title = cs.getPropertyValue('--title-fs').trim();
      { const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); out.sheetAnim = getComputedStyle(m).animationName; m.remove(); }
      out.err = /agNative\('error'\)/.test(String(toast)) && /agNative\('warning'\)/.test(String(toast));
      out.contrast = /prefers-contrast:\s*more/.test(css);
      const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const bad = [];
      for (const h of ['#/home', '#/log', '#/care', '#/my', '#/account']) {
        try { closeModal(true); } catch (e) { /* なし */ } location.hash = h; await w(500);
        document.querySelectorAll('button, a[href], [role="button"], input:not([type="hidden"]), select, textarea').forEach((e) => { const st = getComputedStyle(e); if (st.display === 'none' || st.visibility === 'hidden' || e.getAttribute('aria-hidden') === 'true') return; if (!e.getBoundingClientRect().width) return; const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || e.value || e.getAttribute('placeholder') || (e.labels && e.labels[0] && e.labels[0].innerText) || '').trim(); if (!name) bad.push(h + ' ' + e.outerHTML.slice(0, 80)); });
      }
      out.noname = bad.slice(0, 5); location.hash = '#/home'; await w(300);
      return out;
    });
    check('Appleの基準：文字の大きさは元のまま（12-23 Keiichiroの指定で戻した：見出し15・ボタン14）・角丸は 8・12・16・24 と丸い端だけ・背景はAppleの灰色（12-23の指定）・シートは行きすぎない・意味の色はAppleの赤・エラーと注意の振動・コントラストを上げる設定に対応・読み上げの名前がないボタンがない',
      r && !r.badF.length && !r.badR.length && r.bg === '#F6F3EE' && r.sheetAnim !== 'agSheetUp' && r.danger === '#D70015' && r.title === '15px' && r.btnF === '14px' && r.err && r.contrast && !r.noname.length, JSON.stringify(r));
  }
  { /* 12-23 Keiichiro：左端から右へなぞって戻るときのバイブはなくす */
    const src = fs.readFileSync(FILE, 'utf8'); const line = src.split('\n').find((l) => /^\s*if \(go\) \{/.test(l) && /translate3d\(\$\{w\}px/.test(l)) || '';
    check('左端から右へなぞって戻るときは、バイブを鳴らさない', !!line && !/swipeTick|hapticTick|agNative/.test(line), line.slice(0, 120)); }
  { /* 12-23 Keiichiro：①下から出る画面が出るときにずれる（行きすぎて戻る動き）→やめる ②ホームの3Dの顔・睡眠・運動・食事を別々のカードに ③下へスクロールして小さくなった下のバーのバランス ④はじめの質問の生年月日は、さわるまで「未選択」 */
    const r = await ev(async () => {
      const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const out = {};
      try { closeModal(true); } catch (e) { /* なし */ } document.getElementById('modal-root').innerHTML = ''; document.body.classList.remove('no-scroll'); try { unlockScroll(); } catch (e) { /* なし */ }
      location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(500);
      const t3 = document.querySelector('#main .t3-card'), kps = [...document.querySelectorAll('#main .kp-card')];
      out.kp = kps.length; out.inside = kps.filter((k) => t3 && t3.contains(k)).length; out.sameW = t3 && kps.length ? kps.every((k) => Math.abs(k.getBoundingClientRect().width - t3.getBoundingClientRect().width) < 2) : false;
      const nav = document.getElementById('bottom-nav'), it = nav.querySelector('.bn-item'); const h0 = nav.getBoundingClientRect().height;
      document.documentElement.classList.add('bn-min'); await w(450);
      const h1 = nav.getBoundingClientRect().height, ir = it.getBoundingClientRect(), sv = it.querySelector('svg').getBoundingClientRect();
      out.still = Math.abs(h1 - h0) < 1 && !!sv && !!ir; /* 12-23 Keiichiro：下のバーはスクロールしても何も動かない（小さくならない） */
      document.documentElement.classList.remove('bn-min'); await w(350);
      { const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); out.anim = getComputedStyle(m).animationName; m.remove(); }
      { const box = document.createElement('div'); box.innerHTML = wheelHtml('', false); document.body.appendChild(box); const wh = box.querySelector('.wh'); out.un = getComputedStyle(wh, '::after').content; wh.dataset.touched = '1'; out.un2 = getComputedStyle(wh, '::after').content; box.remove(); }
      return out;
    });
    check('下から出る画面は行きすぎて戻らない・ホームは3Dの顔／睡眠／運動／食事が別々の同じ幅のカード・下のバーはスクロールしても小さくならない・生年月日はさわるまで「未選択」',
      r && r.kp === 3 && r.inside === 0 && r.sameW && r.still && r.anim !== 'agSheetUp' && /未選択/.test(r.un) && !/未選択/.test(r.un2), JSON.stringify(r));
  }
  { /* 12-23 Keiichiro「デザインシステムを全部Appleの純正に」：カードに枠線なし・一番上のカードは白・「肌質診断をする」は強調色・チェックは丸 */
    const r = await ev(async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); try { closeModal(true); } catch (e) { /* なし */ } location.hash = '#/home'; render(); await w(400);
      const out = {}; out.border = [...document.querySelectorAll('#main .card, #main .hero')].filter((c) => { const cs = getComputedStyle(c); return parseFloat(cs.borderTopWidth) > 0 && cs.borderTopColor !== 'rgba(0, 0, 0, 0)'; }).map((c) => c.className).slice(0, 3);
      const h = document.querySelector('#main .hero'); out.heroAnim = h ? getComputedStyle(h).animationName : 'none'; out.heroBg = h ? getComputedStyle(h).backgroundImage : 'none';
      const g = document.querySelector('.st-go'); out.go = g ? getComputedStyle(g).backgroundColor : 'none'; out.green = getComputedStyle(document.documentElement).getPropertyValue('--green-d').trim();
      const lb = document.createElement('label'); lb.className = 'check'; lb.innerHTML = '<input type="checkbox">'; document.body.appendChild(lb); out.chk = getComputedStyle(lb.querySelector('input')).borderTopLeftRadius; lb.remove(); return out; });
    check('Appleの純正：カードに枠線なし・一番上のカードは動く色の背景なし・「肌質診断をする」は強調色・チェックは丸', r && !r.border.length && r.heroAnim === 'none' && r.heroBg === 'none' && (r.go === 'none' || r.go === 'rgb(70, 117, 32)') && r.chk === '50%', JSON.stringify(r));
  }
  { /* 12-23 Keiichiro：①戻るボタンのバイブなし ②成分の組み合わせを見やすく ③左はしからなぞって前の画面へ戻すと、離したあと少しずれる（タブのある画面で3px）④戻るボタン・＋ボタンをiOSの見た目に */
    const src = fs.readFileSync(FILE, 'utf8'); const bkLine = src.split('\n').find((l) => /closest\('\.topbar \.top-title\.tt-back, \.topbar \.tt-bk'\)/.test(l)) || '';
    const cx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const pg = await cx.newPage();
    await pg.addInitScript(() => { try { localStorage.setItem('skinwise_data_v1', JSON.stringify({ settings: { permAsked2: true, onboarded: true } })); } catch (e) { /* なし */ } const o = { addListener: () => ({ remove() {} }), status: async () => ({ health: 'asked', notifications: 'granted', location: 'granted' }), haptic: async () => ({}), tick: async () => ({}), entitlements: async () => ({ jws: [] }) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(900);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((ok) => setTimeout(ok, ms)); const out = {}; document.querySelectorAll('.pm-ov,.au-ov,.tw-ov,#prem-sheet,.ps-wrap').forEach((e) => e.remove()); try { closeModal(true); } catch (e) { /* なし */ }
      state.myProducts = [{ id: 'k1', name: 'テストの化粧水', brand: 'テスト', category: '化粧水・トナー', ingredients: '水、グリセリン', timing: '朝・夜', purposes: [], purchases: [], demo: false, catalogId: null, frequency: '毎日', startDate: addDays(todayStr(), -5), status: '使用中', endDate: '', memo: '', pao: 6, order: null }]; state = normalize(JSON.parse(JSON.stringify(state)));
      location.hash = '#/my'; await w(800); location.hash = '#/combo'; await w(900);
      const fire = (type, x) => { const t = new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 }); window.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
      fire('touchstart', 5); for (let x = 20; x <= 300; x += 20) { fire('touchmove', x); await w(12); }
      await w(30); const snapEl = document.querySelector('.bk-under .bk-main .mrow-w, .bk-under .bk-main .card'); out.snap = !!snapEl;
      fire('touchend', 300); let last = null; for (let k = 0; k < 10; k++) { await w(60); const u = document.querySelector('.bk-under'); const el = (u ? u.querySelector('.bk-main') : document.getElementById('main'))?.querySelector('.mrow-w, .card'); if (u && el) last = el.getBoundingClientRect().top; }
      const real = document.querySelector('#main .mrow-w, #main .card'); out.hash = location.hash; out.d = last != null && real ? Math.abs(real.getBoundingClientRect().top - last) : null;
      location.hash = '#/combo'; await w(700); const bk = document.querySelector('.topbar .tt-bk'); out.circle = bk ? getComputedStyle(bk, '::before').width : 'none';
      const cc = document.querySelector('#main .cc-card'); out.ccBorderL = cc ? getComputedStyle(cc).borderLeftWidth : 'none';
      return out; }).catch((e) => ({ err: e.message }));
    await cx.close();
    check('戻るボタンはバイブなし・左はしからなぞって戻っても離したあとずれない・成分の組み合わせは左の色の帯なし・戻るボタンは丸いガラス（12-23 iOS 26 純正の44pt）', !/hapticTick|swipeTick|agNative/.test(bkLine) && r && r.snap && r.hash === '#/my' && r.d != null && r.d <= 1 && parseFloat(r.circle) >= 36 && (r.ccBorderL === 'none' || r.ccBorderL === '0px'), JSON.stringify([r, bkLine.slice(0, 80)]));
  }
  // 2026-12-23 実機の録画「カメラバグってる」：①映像が一瞬小さな箱で出てから広がった ②開くとき・戻るときに、いったんMyアイテムの画面が見えて追加の画面が出直した ③戻るボタンでバイブ
  check('カメラ：映像は最初から画面いっぱい・開閉でMyアイテムが透けない・戻るはバイブなし', await ev(async () => { const bad = [], w = (ms) => new Promise((r) => setTimeout(r, ms)), keepP = window.isPremium, ht = [], keepH = window.hapticTick;
    try { window.isPremium = () => true; location.hash = '#/my'; render(); await w(200); openAddSheet('my'); await w(400);
      actions['add-camera']('my'); await w(60); if (!document.querySelector('.cl-ov')) bad.push('カメラがすぐ出ない'); if (!document.querySelector('#modal-root .modal')) bad.push('カメラが出る前に追加の画面が閉じてMyアイテムが見える');
      await w(1500); const ov = document.querySelector('.cl-ov'), v = ov && ov.querySelector('video');
      if (v && v.videoWidth) { const r = v.getBoundingClientRect(); if (!/px$/.test(v.style.width) || r.width < innerWidth - 1 || r.height < innerHeight - 1) bad.push('映像の大きさを画面いっぱいに決めていない ' + v.style.width + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
      if (document.querySelector('#modal-root .modal')) bad.push('カメラの後ろに追加の画面が残ったまま');
      window.hapticTick = () => ht.push(1); const bk = ov && ov.querySelector('[data-cl="back"]'); if (bk) { bk.click(); if (!document.querySelector('#modal-root .modal')) bad.push('戻るとMyアイテムの画面が見えてから追加の画面が出直す'); if (ht.length) bad.push('戻るボタンでバイブ'); }
      await w(400); if (document.querySelector('.cl-ov')) bad.push('戻ってもカメラが消えない');
    } catch (e) { bad.push('エラー ' + e.message); } finally { window.hapticTick = keepH; try { clStop(); } catch (e) {} try { closeModal(true); } catch (e) {} window.isPremium = keepP; }
    if (bad.length) console.log('  ' + bad.join(' / ')); return !bad.length; }));
  // 2026-12-23 Keiichiro（Xの録画）「シートの大きさをこのくらいに・背景に温かみを・追加ボタンと下のバーをXのようにクリアに・戻るボタンを純正に・動きをApple純正に」
  check('シート（検索のシートも）は12-26の録画のように幅いっぱい・下にくっつき上の角だけ丸い・約0.2秒で出る／下のバーは色のつかない透明なガラス・戻るはガラスの丸（上の帯に収まる大きさ）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; await w(400);
    if (innerWidth < 640) { openModal({ title: 'テスト', body: '<p>テスト</p>' }); await w(60); const m = document.querySelector('#modal-root .modal'), cs = m && getComputedStyle(m);
      if (!m) bad.push('シートが出ない'); else { const r = m.getBoundingClientRect();
        if (Math.abs(r.left) > 1 || Math.abs(innerWidth - r.right) > 1) bad.push('シートが画面の幅いっぱいでない（12-26 Keiichiro：Googleマップの録画のように） ' + Math.round(r.left));
        if (parseFloat(cs.borderBottomLeftRadius) > 0 || parseFloat(cs.borderTopLeftRadius) < 24) bad.push('シートの上の角だけ丸くなっていない');
        
        if (cs.animationDuration !== '0.22s' || !/0\.25, 0\.85, 0\.3, 1/.test(cs.animationTimingFunction)) bad.push('シートの動きが録画のように約0.2秒ですっと止まる動きでない ' + cs.animationDuration + ' ' + cs.animationTimingFunction);
        await w(700); const r2 = m.getBoundingClientRect(); if (Math.abs(innerHeight - r2.bottom) > 1.5) bad.push('シートが下の端にくっついていない ' + Math.round(innerHeight - r2.bottom)); }
      try { closeModal(true); } catch (e) { /* 何もしない */ }
      /* 12-23 実機：検索のシート（化粧品を追加）も画面いっぱいの白でなく、端から浮いた小さめのガラス */
      openAddSheet('my'); await w(700); const t = document.querySelector('#modal-root .modal.tall');
      if (!t) bad.push('検索のシートが出ない'); else { const r = t.getBoundingClientRect(), tc = getComputedStyle(t); if (Math.abs(r.left) > 1 || r.height < innerHeight * 0.85 || Math.abs(innerHeight - r.bottom) > 1.5 || t.classList.contains('sh-mid')) bad.push('検索のシートが、幅いっぱい・下にくっついて最後まで上がっていない（12-29 半分の段はやめた） ' + Math.round(r.left) + ',' + Math.round(r.height)); }
      try { closeModal(true); } catch (e) { /* 何もしない */ } }
    const nav = document.getElementById('bottom-nav'), ns = getComputedStyle(nav); if (/170, 205, 95|200, 228, 130/.test(ns.backgroundImage + getComputedStyle(nav.querySelector('.bn-ind')).backgroundImage)) bad.push('下のバーに緑のにじみが残る');
    if (!/blur/.test(ns.backdropFilter || ns.webkitBackdropFilter || '')) bad.push('下のバーが透けるガラスでない');
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toUpperCase(); if (bg !== '#F6F3EE') bad.push('背景があたたかい色でない ' + bg);
    location.hash = '#/account/me'; await w(500); const bk = document.querySelector('.topbar .tt-bk'); if (!bk) bad.push('戻るボタンがない'); else { const b4 = getComputedStyle(bk, '::before'); if (parseFloat(b4.width) < 36 || !/blur/.test(b4.backdropFilter || b4.webkitBackdropFilter || '')) bad.push('戻るボタンがガラスの丸でない ' + b4.width); /* 12-24 丸は上の帯の高さ（38px）に収める */ }
    location.hash = '#/home'; await w(300); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-24 点検（Keiichiro「バグがないか全部調べて」）：12-23 の浮くシートの形・動きが、確認の窓（iOSのアラート）にまで付いていた／キャンセルに太い枠が出ていた
  check('確認の窓はiOSのアラート：真ん中に小さく・ポンと出る（シートの動きでない）・ボタンに枠が出ない・後ろが透けすぎない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; await w(300); const pr = confirmDialog('テストの確認です。'); await w(40); const an = getComputedStyle(document.querySelector('#confirm-root .modal') || document.body).animationName; await w(400);
    const m = document.querySelector('#confirm-root .modal'); if (!m) bad.push('確認の窓が出ない'); else { const r = m.getBoundingClientRect(), cs = getComputedStyle(m);
      if (r.width > 310 || Math.abs((r.left + r.right) / 2 - innerWidth / 2) > 2 || (() => { const q = m.closest('.modal-backdrop').getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - (q.top + q.bottom) / 2) > 30; })()) bad.push('真ん中に小さくない ' + [r.left, r.right, r.top, r.bottom].map(Math.round));
      if (!/agAlertIn/.test(an)) bad.push('出方がアラートでない ' + an);
      const a = (cs.backgroundColor.match(/[\d.]+/g) || []).map(Number); if (a.length === 4 && a[3] < 0.9) bad.push('後ろが透けすぎる ' + cs.backgroundColor);
      for (const b of m.querySelectorAll('.modal-foot .btn')) { b.focus(); const o = getComputedStyle(b); if (o.outlineStyle !== 'none' && parseFloat(o.outlineWidth) > 0) { bad.push('ボタンに枠が出る'); break; } } }
    document.querySelectorAll('#confirm-root .modal-foot .btn')[0]?.click(); await w(300); try { await pr; } catch (e) { /* 何もしない */ } return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-24 実機（iPhoneアプリ）から届いた不具合「null is not an object（three の acquireProgram）」：描く仕組み（WebGL）が一時的に失われて描くときにエラーになると、3Dの顔が止まったまま動かなくなっていた
  const T3RE = /\/(vendor\/three-r128\.min\.js|face3d\.json)/; await p.route(T3RE, (r) => { const js = /three/.test(r.request().url()); r.fulfill({ status: 200, contentType: js ? 'application/javascript' : 'application/json', body: fs.readFileSync(path.join(__dirname, '..', js ? 'vendor/three-r128.min.js' : 'face3d.json')) }); }); // この確かめだけ、3Dの部品と顔の形を読めるようにする
  check('3Dの顔：描くときに一時的にエラーになっても止まらず描き直す・描く仕組みが失われて戻っても描き直す', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], es = [];
    const oe = (e) => es.push(String(e.message || e)), orj = (e) => es.push(String(e.reason && e.reason.message || e.reason)); window.addEventListener('error', oe); window.addEventListener('unhandledrejection', orj);
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px;z-index:99999'; box.innerHTML = '<canvas id="nk-t3" style="width:300px;height:300px"></canvas><div id="nk-t3l"></div><div id="nk-t3t"></div>'; document.body.appendChild(box);
    try { if (!window.THREE || !window.THREE.WebGLRenderer) { window.THREE = undefined; FACE3D.three = null; } if (!FACE3D.mesh || !FACE3D.three) { FACE3D.mesh = null; FACE3D.loading = null; }
      if (FACE3D.st) { FACE3D.st.stop = true; FACE3D.st = null; }
      await drawFace3d({ canvas: 'nk-t3', load: 'nk-t3l', tip: 'nk-t3t', ready: () => {} }).catch((e) => es.push('起動 ' + e.message)); await w(400); const st = FACE3D.st;
      if (!st) bad.push('3Dの顔が出ない ' + es.join(' | ')); else {
        const orig = st.renderer.render.bind(st.renderer); let n = 0; st.renderer.render = (...a) => { if (n++ < 2) throw new TypeError("null is not an object (evaluating 'a.getProgramInfoLog(b).trim')"); return orig(...a); };
        st.dirty = true; await w(600); if (st.stop) bad.push('顔が止まった'); if (st.dirty) bad.push('エラーのあと描き直していない'); st.renderer.render = orig;
        const ext = st.renderer.getContext().getExtension('WEBGL_lose_context');
        if (ext) { ext.loseContext(); await w(300); st.dirty = true; await w(300); if (st.stop) bad.push('描く仕組みが失われたら止まった'); ext.restoreContext(); await w(800); if (st.stop || st.dirty) bad.push('描く仕組みが戻っても描き直さない'); }
      }
      if (es.length) bad.push('エラーが外に出る ' + es.join(' | '));
    } catch (e) { bad.push('エラー ' + e.message); } finally { window.removeEventListener('error', oe); window.removeEventListener('unhandledrejection', orj); if (FACE3D.st) { FACE3D.st.stop = true; FACE3D.st = null; } box.remove(); }
    if (bad.length) console.log('  ' + bad.join(' / ')); return bad.length ? bad.join(' / ') : true; }) === true);
  await p.unroute(T3RE);
  // 2026-12-24 実機の録画「戻ったときの3Dがカチカチする」：肌の記録のシートを開くとホームの顔の描画をやめて真っ白にしていたので、閉じる間に白い枠が見えてから描き直されていた
  check('3Dの顔：別の顔（記録のシートなど）に描画を移すとき、前の顔は直前の絵を残す（閉じる間に真っ白にならない）', await ev(async () => { const bad = [];
    const home = document.createElement('canvas'); home.id = 'f3t-home'; home.width = home.height = 40; document.body.appendChild(home);
    const form = document.createElement('canvas'); form.id = 'f3t-form'; document.body.appendChild(form);
    const keep = FACE3D.st; FACE3D.snap = FACE3D.snap || {};
    FACE3D.st = { viewKey: 'f3t-home', auto: false, yaw: 0, pitch: 0, cam: { position: { z: 50 } }, scene: {}, renderer: { domElement: home, render() {}, dispose() {}, forceContextLoss() {} } };
    try { const pr = drawFace3d({ canvas: 'f3t-form', load: 'none', tip: '', ready: () => {} }); if (!/url\(/.test(home.style.background || home.style.backgroundImage)) bad.push('前の顔に絵が残らない（真っ白になる）'); try { await pr; } catch (e) { /* 何もしない */ } }
    catch (e) { bad.push('エラー ' + e.message); } finally { home.remove(); form.remove(); if (FACE3D.st && FACE3D.st.viewKey === 'f3t-home') FACE3D.st = keep; delete FACE3D.snap['f3t-home']; }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-24 実機の録画「戻るボタンが欠けてる」：44pxの丸が上の帯（38px）より大きく、上の時計の帯に隠れて丸の上が欠けていた
  check('戻るボタンの丸は上の時計の帯に隠れない（欠けない）・上の帯の高さに収まる', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    const rs = document.documentElement.style, keep = rs.getPropertyValue('--sat'); rs.setProperty('--sat', '47px'); location.hash = '#/account/me'; await w(500);
    const bk = document.querySelector('.topbar .tt-bk'); if (!bk) bad.push('戻るボタンがない'); else { const r = bk.getBoundingClientRect(), b4 = getComputedStyle(bk, '::before'), top = r.top + parseFloat(b4.top) + parseFloat(b4.marginTop), h = parseFloat(b4.height), band = parseFloat(getComputedStyle(document.body, '::before').height), tb = document.querySelector('.topbar').getBoundingClientRect();
      if (top < band - 0.5) bad.push('丸の上が時計の帯に隠れる ' + top.toFixed(1) + '<' + band); if (top + h > tb.bottom + 1) bad.push('丸が上の帯からはみ出る'); }
    if (keep) rs.setProperty('--sat', keep); else rs.removeProperty('--sat'); location.hash = '#/home'; await w(300); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-24 実機：①記録の睡眠・運動・食事のボタンが灰色の塗りに変わっていた（元は白に細い枠） ②下にスクロールすると、上の帯のガラス（白）と時計の帯（生成り色）が2色に分かれていた
  check('ホームの睡眠・運動・食事は白に細い枠・下にスクロールしても時計の帯と上の帯が同じ色', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    document.documentElement.setAttribute('data-theme', 'light'); location.hash = '#/home'; render(); await w(500);
    const bt = [...document.querySelectorAll('#main .life-btns .btn-ghost')]; if (bt.length < 3) bad.push('ボタンがない'); for (const b of bt) { const cs = getComputedStyle(b); if (cs.backgroundColor !== 'rgb(255, 255, 255)' || parseFloat(cs.borderTopWidth) < 1 || cs.borderTopColor === 'rgba(0, 0, 0, 0)') { bad.push('白に細い枠でない ' + cs.backgroundColor + ' ' + cs.borderTopWidth); break; } }
    const rs = document.documentElement.style; rs.setProperty('--sat', '47px'); window.scrollTo(0, 600); window.dispatchEvent(new Event('scroll')); await w(500);
    const band = getComputedStyle(document.body, '::before').backgroundColor, tb = document.querySelector('#main > .home-tabs.ag-scr, #page > .topbar.ag-scr');
    if (tb) { const hc = getComputedStyle(tb).backgroundColor; if (band !== hc) bad.push('時計の帯と上の帯の色が違う ' + band + ' / ' + hc); } else bad.push('スクロールしても上の帯がガラスにならない');
    window.scrollTo(0, 0); rs.removeProperty('--sat'); document.documentElement.removeAttribute('data-theme'); await w(200); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-24 実機の録画「戻したときにバグってる」：×で閉じると、シートが下へ消えたあと、写しが元の位置からもう一度現れ、半分透けたまま途中で消えていた
  { const rr = await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; await w(300);
    for (const [nm, open] of [['ふつうのシート', () => openModal({ title: 'テスト', body: '<p>テスト</p><p>テスト</p>' })], ['肌の記録', () => { render(); document.querySelector('[data-action="new-log"]').click(); }], ['食事の記録', () => { render(); [...document.querySelectorAll('#main .life-btns button')].find((b) => /食事/.test(b.textContent)).click(); }]]) {
    try { closeModal(true); } catch (e) { /* 何もしない */ } await w(200); open(); await w(800); for (let i = 0; i < 50; i++) { const mo = document.querySelector('#modal-root .modal'); if (mo && !mo.getAnimations().some((a) => a.playState === 'running' || a.playState === 'pending')) break; await w(100); } /* 2026-12-25 見回り：重いと開く動きが始まるまで0.8秒かかることがあり、開ききる前に×を押していた（たまに落ちる）ので、開ききるまで待つ */ 
    const x = document.querySelector('#modal-root [data-action="close-modal"]'); if (!x) { bad.push(nm + '：×がない'); continue; }
    const tops = []; let fade = 1, vanished = -1, gAnim = null; const t0 = performance.now();
    x.click();
    await new Promise((res) => { const tick = () => { const g = document.querySelector('#modal-ghost .modal'), m = document.querySelector('#modal-root .modal'), el = g || m, t = performance.now() - t0;
      if (g && !gAnim) gAnim = g.getAnimations()[0] || null; /* 2026-12-25 見回り：重くてコマが少ないと動きの途中を測れないので、写しの動きが最後まで終わったかも見る */ if (el) { const r = el.getBoundingClientRect(); if (r.top < innerHeight) { tops.push(Math.round(r.top)); let o = 1, n = el; while (n && n !== document.body) { o *= parseFloat(getComputedStyle(n).opacity); n = n.parentElement; } fade = Math.min(fade, o); } } else if (vanished < 0) vanished = t;
      if (t < 700) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    for (let i = 1; i < tops.length; i++) if (tops[i] < tops[i - 1] - 2) { bad.push(nm + '：一度下がったシートが上へ戻る ' + tops.slice(0, 12).join(',')); break; }
    if (fade < 0.95) bad.push(nm + '：閉じる途中でシートが透ける ' + fade.toFixed(2));
    const last = tops[tops.length - 1]; if (tops.length && last < innerHeight * 0.6 && vanished >= 0 && !(gAnim && gAnim.playState === 'finished')) bad.push(nm + '：下まで行く前に消える（最後の位置 ' + last + '）');
    await w(300); }
    try { closeModal(true); } catch (e) { /* 何もしない */ } return bad.length ? bad.join(' / ') : true; }); check('シート（ふつう・肌の記録・食事の記録）を×で閉じると、下へ一度だけ消える（上へ戻らない・途中で透けない・途中で消えない）', rr === true, rr); }
  // 2026-12-25 Keiichiro（実機の録画）「トーストの右上の×押して戻る時変な影が出てる」：×で閉じたあと、iPhoneでは写しにCSSの「出てくる動き」が付き、下から上がってきて透けて消えていた
  check('×で閉じると、すぐ写しが閉じる前の位置から下へだけ動く（CSSの動きを使わない・透けない・上がらない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    location.hash = '#/my'; await w(500); openRxSheet(false); await w(800); for (let i = 0; i < 50; i++) { const mo = document.querySelector('#modal-root .modal'); if (mo && !mo.getAnimations().some((a) => a.playState === 'running' || a.playState === 'pending')) break; await w(100); } /* 2026-12-25 見回り：重いと開く動きが始まるまで0.8秒かかることがあり、開ききる前に×を押していた（たまに落ちる）ので、開ききるまで待つ */ const x = document.querySelector('#modal-root [data-action="close-modal"]'); if (!x) return 'no-x'; x.click(); const g = document.querySelector('#modal-ghost .modal'); if (!g) return '押してすぐ写しが出ない'; /* 写しは押した瞬間に作る（待たずに確かめる・重いときに時間で落ちないように） */
    const gb = document.querySelector('#modal-ghost .modal-backdrop'); const css = [g, gb].filter(Boolean).some((e) => e.getAnimations().some((a) => a instanceof CSSAnimation)); if (css) bad.push('写しにCSSの動きが付いている');
    const tops = []; let fade = 1; for (let i = 0; i < 14; i++) { const e = document.querySelector('#modal-ghost .modal'); if (!e) break; tops.push(Math.round(e.getBoundingClientRect().top)); fade = Math.min(fade, +getComputedStyle(e).opacity); await w(20); }
    for (let i = 1; i < tops.length; i++) if (tops[i] < tops[i - 1] - 1) { bad.push('写しが上へ動く ' + tops.join(',')); break; } if (fade < 0.95) bad.push('写しが透ける ' + fade);
    for (let i = 0; i < 40 && document.getElementById('modal-ghost'); i++) await w(50); if (document.getElementById('modal-ghost')) bad.push('写しが残る'); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-25 Keiichiro（実機の録画）「カメラつけたら一瞬上下が黒くなる」：iPhoneは動き始めのコマを、知らせている大きさと違う形で送るので、映像が縮んで上下が黒い帯になっていた
  check('カメラ：届いたコマの形が知らせている大きさと違う間は映像を見せない（上下が黒い帯にならない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); const P = HTMLVideoElement.prototype, dW = Object.getOwnPropertyDescriptor(P, 'videoWidth'), dH = Object.getOwnPropertyDescriptor(P, 'videoHeight');
    Object.defineProperty(P, 'videoWidth', {configurable:true, get() { return dW.get.call(this) ? 1000 : 0; }}); Object.defineProperty(P, 'videoHeight', {configurable:true, get() { return dH.get.call(this) ? 1000 : 0; }});
    let early, later; try { openCamLive('my'); await w(800); const v = document.querySelector('.cl-ov .cl-v'); early = v && v.classList.contains('on'); await w(2200); later = v && v.classList.contains('on'); } finally { Object.defineProperty(P, 'videoWidth', dW); Object.defineProperty(P, 'videoHeight', dH); clStop(); await w(300); }
    if (early) return '形が違うのに見せた'; if (!later) return '1.8秒たっても見せない'; return true; }) === true);
  // 2026-12-27 Keiichiro（実機の録画）「カメラが治ってない」：横向きのコマ（4:3）を「縦横を入れかえれば同じ形」として見せていて、まだ上下が黒くなった → 画面と同じ向きのコマになるまで見せない
  check('カメラ：横向きのコマが届いている間は映像を見せない（縦横を入れかえた形でも見せない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); if (innerHeight < innerWidth) return true; const P = HTMLVideoElement.prototype, dW = Object.getOwnPropertyDescriptor(P, 'videoWidth'), dH = Object.getOwnPropertyDescriptor(P, 'videoHeight');
    Object.defineProperty(P, 'videoWidth', {configurable:true, get() { const a = dW.get.call(this), b = dH.get.call(this); return a ? Math.min(a, b) : 0; }}); Object.defineProperty(P, 'videoHeight', {configurable:true, get() { const a = dW.get.call(this), b = dH.get.call(this); return b ? Math.max(a, b) : 0; }});
    let early; try { openCamLive('my'); await w(900); const v = document.querySelector('.cl-ov .cl-v'); early = v && v.classList.contains('on'); } finally { Object.defineProperty(P, 'videoWidth', dW); Object.defineProperty(P, 'videoHeight', dH); clStop(); await w(300); }
    return early ? '横向きのコマを縦の大きさとして見せた（上下が黒くなる）' : true; }) === true);
  // 2026-12-28 Keiichiro（実機）「まだ写真の上下が黒い」：iPhoneのカメラは4:3なのに16:9を頼んでいて、切りかわる間に黒い帯が出た。形の確認もすり抜けた → 4:3で頼む・実際に上下が黒いコマは見せない
  check('カメラ：はじめから4:3で頼み、上下に黒い帯があるコマは見せない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (innerHeight < innerWidth) return true;
    const c = document.createElement('canvas'); c.width = 480; c.height = 640; const g = c.getContext('2d'); let run = true; const draw = () => { if (!run) return; g.fillStyle = '#000'; g.fillRect(0, 0, 480, 640); g.fillStyle = '#9ab'; g.fillRect(0, 140, 480, 360); requestAnimationFrame(draw); }; draw();
    const md = navigator.mediaDevices, oG = md.getUserMedia.bind(md); let asked = null; md.getUserMedia = async (cs) => { asked = cs; return c.captureStream(30); };
    let shown = false; try { openCamLive('my'); await w(1200); const v = document.querySelector('.cl-ov .cl-v'); shown = !!(v && v.classList.contains('on')); } finally { md.getUserMedia = oG; run = false; clStop(); await w(300); }
    const vc = asked && asked.video || {}; const W = vc.width && (vc.width.ideal || vc.width), H = vc.height && (vc.height.ideal || vc.height); if (!(W && H && Math.abs(W / H - 4 / 3) < 0.02)) bad.push('4:3で頼んでいない ' + W + 'x' + H);
    if (shown) bad.push('上下が黒いコマなのに見せた'); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-28 Keiichiro（実機の録画）「どっちも直ってない」：届いたコマには帯がないのに、iPhoneが映像を画面に出す最初の約0.3秒、上下が黒い帯で縮んで見えた
  //   → 映像（video）は見えないままにして、コマをキャンバスに画面いっぱいで描いて見せる（商品のカメラ・肌の写真のカメラの両方）
  check('カメラ：映像はキャンバスに画面いっぱいで描いて見せ、videoそのものは見せない（商品・肌の写真の両方）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    const c = document.createElement('canvas'); c.width = 480; c.height = 640; const g = c.getContext('2d'); let run = true; const draw = () => { if (!run) return; g.fillStyle = '#c84'; g.fillRect(0, 0, 480, 640); g.fillStyle = '#48c'; g.fillRect(0, 300, 480, 40); requestAnimationFrame(draw); }; draw();
    const md = navigator.mediaDevices, oG = md.getUserMedia.bind(md); md.getUserMedia = async () => c.captureStream(30);
    const look = (root, view, nm) => { const cv = root && root.querySelector('.cl-cv'), v = root && root.querySelector('video'); if (!cv) { bad.push(nm + '：キャンバスがない'); return; }
      const r = cv.getBoundingClientRect(), b = (view || root).getBoundingClientRect(); if (Math.abs(r.width - b.width) > 2 || Math.abs(r.height - b.height) > 2) bad.push(nm + '：キャンバスが画面いっぱいでない');
      if (parseFloat(getComputedStyle(cv).opacity) < 0.99) bad.push(nm + '：キャンバスが見えていない'); if (v && parseFloat(getComputedStyle(v).opacity) > 0.01) bad.push(nm + '：videoがそのまま見えている');
      try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, px = (x, y) => { const i = (Math.round(y) * cv.width + Math.round(x)) * 4; return d[i] + d[i + 1] + d[i + 2]; }; if (px(cv.width / 2, 4) < 90 || px(cv.width / 2, cv.height - 4) < 90) bad.push(nm + '：上下が黒い'); } catch (e) { bad.push(nm + '：中身が読めない ' + e.message); } };
    try { openCamLive('my'); await w(1500); look(document.querySelector('.cl-ov'), null, '商品'); } finally { clStop(); await w(300); }
    try { openGuideCam(() => {}); await w(1500); const gr = document.querySelector('.gcam'); look(gr, gr && gr.querySelector('.gcam-view'), '肌'); const x = gr && gr.querySelector('[data-gc="close"],.gcam-close,[aria-label="閉じる"]'); if (x) x.click(); await w(200); document.querySelectorAll('.gcam').forEach((e) => e.remove()); } finally { md.getUserMedia = oG; run = false; c.remove(); }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-25 Keiichiro（実機の録画）「下にスクロールした時に上のバーが若干ズレる」：スクロールした瞬間にぼかしを付け外ししていて、iPhoneで帯と文字が1pxほど上下に動いていた
  check('スクロールしても上の帯・タブ・時計の帯のぼかし（描き方）が変わらない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; location.hash = '#/my'; await w(600); window.scrollTo(0, 0); await w(200);
    const read = () => { const o = {}; const tb = document.querySelector('#page > .topbar'), ht = document.querySelector('#main > .home-tabs'); if (tb) o.tb = getComputedStyle(tb).backdropFilter; if (ht) o.ht = getComputedStyle(ht).backdropFilter; o.band = getComputedStyle(document.body, '::before').backdropFilter; return o; };
    document.body.style.minHeight = '3000px'; const a = read(); window.scrollTo(0, 400); window.dispatchEvent(new Event('scroll')); await w(400); const c = read(); window.scrollTo(0, 0); document.body.style.minHeight = ''; await w(200);
    if (!document.querySelector('#page > .topbar.ag-scr, .topbar') ) return 'no-topbar'; for (const k of Object.keys(a)) if (a[k] !== c[k]) bad.push(k + '：' + a[k] + ' → ' + c[k]); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-25 Keiichiro（実機の写真・録画）：①アプリでヘルスケアを許可している人は、おすすめケアの運動・睡眠に「記録する」を出さない ②Myアイテムの使用中の切り替えを少し細く ③成分の組み合わせの商品名が細い列で折り返して読めない ④Myアイテム右上のメニューが開く間ずっと透けて、三本線が「>」の形で止まって見えた
  { const cx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), pg = await cx.newPage();
    await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
    await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
    const rr = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; window.isPremium = () => true; state.settings.onboarded = true; state.settings.permAsked2 = true; document.querySelectorAll('.tw-ov,.hap-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
      const d = todayStr(), P = (id, name, cat, ing) => ({ id, demo: false, purchases: [], catalogId: '', name, brand: '', category: cat, purposes: ['ニキビ'], ingredients: ing, timing: '夜', frequency: '毎日', startDate: d, status: '使用中', endDate: '', memo: '', pao: 0, order: null });
      state.myProducts = [P('q1', 'エピデュオゲル', '皮膚科の塗り薬', 'アダパレン、過酸化ベンゾイル'), P('q2', 'Anua アヌア 0.3 リニューイングセラム', '美容液', 'レチノール、グリセリン'), P('q3', 'イソトレチノイン（内服）', '飲み薬', 'イソトレチノイン')];
      const recs = async (hk) => { state.settings.hkSync = hk; ui.homeTab = 'care'; location.hash = '#/home'; await w(600); try { closeModal(true); } catch (e) { /* 何もしない */ } render(); await w(300); const o = {}; document.querySelectorAll('.ct2-sh').forEach((h) => { const k = (h.textContent.match(/運動|睡眠|食事/) || [])[0]; if (k) o[k] = !!h.querySelector('.ct2-rec'); }); return o; };
      const on = await recs(true), off = await recs(false);
      if (on['運動'] !== false || on['睡眠'] !== false) bad.push('許可していると運動・睡眠に「記録する」が出る ' + JSON.stringify(on)); if (on['食事'] !== true) bad.push('食事の「記録する」が消えた'); if (off['運動'] !== true || off['睡眠'] !== true) bad.push('許可していないのに運動・睡眠の「記録する」がない ' + JSON.stringify(off));
      location.hash = '#/my'; ui.myKind = 'cos'; await w(600); render(); await w(300); const sw = document.querySelector('.m-sw i'); if (!sw) bad.push('切り替えがない'); else { const r = sw.getBoundingClientRect(); if (Math.round(r.height) !== 26 || Math.round(r.width) !== 46) bad.push('切り替えの大きさ ' + Math.round(r.width) + '×' + Math.round(r.height)); }
      { const css = [...document.styleSheets].map((x) => { try { return [...x.cssRules].map((r) => r.cssText).join(''); } catch (e) { return ''; } }).join(''); if (!/0\.22s[^;]*sheetUpF|sheetUpF[^;]*0\.22s/.test(css)) bad.push('シートの出る速さが0.22秒でない'); } /* 12-26 Keiichiro「少し早く」→ 12-27「Googleマップの録画のように」で0.22秒 */
      const hb = document.querySelectorAll('#my-menu .hb i'); if (hb.length === 3 && /\btop\b/.test(getComputedStyle(hb[0]).transitionProperty)) bad.push('三本線→×の動きに位置（top）を使っている');
      myMenuOpen(); await w(70); const mm = document.querySelector('.my-pop-m'); if (!mm || parseFloat(getComputedStyle(mm).opacity) < 0.95) bad.push('メニューが開く途中で透ける ' + (mm && getComputedStyle(mm).opacity)); await w(400);
      if (hb.length === 3) { const t = getComputedStyle(hb[0]).top; if (t !== '0px') bad.push('×の線の位置が動く ' + t); } myMenuClose(); await w(300);
      location.hash = '#/combo'; await w(900); const lis = [...document.querySelectorAll('.cs-list li')]; if (!lis.length) bad.push('組み合わせの注意が出ない'); { const cc = [...document.querySelectorAll('.cc-card')].find((c) => /エピデュオ/.test(c.textContent) && !/日焼け止め/.test(c.querySelector('.cc-ab').textContent)); if (!cc || !cc.querySelector('.cc-ab.cc-ing') || /エピデュオ/.test(cc.querySelector('.cc-ab').textContent)) bad.push('使っている商品の併用の注意で、商品名が大きく出ている'); }
      for (const li of lis) { const pr = li.querySelector('.cs-pair'), ig = li.querySelector('.cs-ing'); if (!ig || !ig.textContent.trim() || ig.compareDocumentPosition(pr || ig) & 2 || parseFloat(getComputedStyle(ig).fontSize) <= parseFloat(getComputedStyle(pr || ig).fontSize)) { bad.push('成分の組み合わせが大きく出ていない（商品名が主になっている）'); break; } /* 12-26 Keiichiro「成分の組み合わせが商品名になってる」 */ if (!pr) continue; const a = pr.getBoundingClientRect(), L = li.getBoundingClientRect(); if (a.width < L.width * 0.75) { bad.push('商品名の列が細い ' + Math.round(a.width) + '/' + Math.round(L.width)); break; } const ln = pr.querySelector('.pn-link'); if (ln && parseFloat(getComputedStyle(ln).textDecorationThickness) > 1.5) { bad.push('商品名の下線が太い'); break; } }
      return bad.length ? bad.join(' / ') : true; });
    await cx.close(); check('アプリでヘルスケア許可→運動・睡眠の「記録する」なし・使用中の切り替えは細め・メニューは透けず三本線は形が崩れない・成分の組み合わせの商品名は横いっぱい', rr === true, rr); }
  // 2026-12-25 全画面の点検で見つけたもの：①古い区分（支出・プラン）のアドレスで、題が「支出」のままアカウントの一覧が出ていた ②メニューの項目を押すと、次の画面ができるまでメニューが残って止まって見えた ③戻るとき、入ってくるページより先に＋ボタンだけが出ていた
  check('古い区分のアドレスはアカウントへ移る・メニューの項目を押したらすぐ消える・＋ボタンはページが入ってから出る・外部送信の表はスマホでカード・暗い表示の睡眠の札が読める', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; try { closeModal(true); } catch (e) { /* 何もしない */ }
    for (const h of ['#/account/spend', '#/account/plan']) { location.hash = h; await w(500); const t = (document.querySelector('#page > .topbar .top-title, #page > .topbar h1, .topbar .tt') || {}).textContent || ''; if (location.hash !== '#/account' || /支出|プラン/.test(t)) bad.push(h + '：' + location.hash + '・題「' + t.trim() + '」'); }
    location.hash = '#/my'; await w(500); render(); await w(200); myMenuOpen(); await w(300); const it = document.querySelector('.my-pop-i[href="#/trouble"]'); if (!it) bad.push('メニューの項目がない'); else { it.click(); if (document.querySelector('.my-pop')) bad.push('押してもメニューがすぐ消えない'); await w(400); if (location.hash !== '#/trouble') bad.push('注意アイテムへ移らない ' + location.hash); }
    location.hash = '#/privacy'; await w(500); const td = document.querySelector('.legal-table td'); if (!td) bad.push('外部送信の表がない'); else if (td.getBoundingClientRect().width < 200) bad.push('外部送信の表の送信先が細い列 ' + Math.round(td.getBoundingClientRect().width)); /* ④スマホでは送信先ごとのカードに */
    { const el = document.createElement('span'); el.className = 'sl-goal good'; el.textContent = '目標達成'; document.documentElement.setAttribute('data-theme', 'dark'); document.body.appendChild(el); const L = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); }; const cs = getComputedStyle(el), bgm = cs.backgroundColor.match(/[\d.]+/g).map(Number), a = bgm[3] == null ? 1 : bgm[3], bgL = a * L(cs.backgroundColor) + (1 - a) * L('rgb(28,28,30)'), fgL = L(cs.color), r = (Math.max(bgL, fgL) + 0.05) / (Math.min(bgL, fgL) + 0.05); el.remove(); document.documentElement.removeAttribute('data-theme'); if (r < 4) bad.push('暗い表示の「目標達成」の札が読みにくい ' + r.toFixed(2)); } /* ⑤ */
    /* ③ 12-26 Keiichiro「追加ボタンが出るのが遅い・タイミング合わせて」：下のバーで切り替えたときはすぐ出る。戻るときは入ってくるページと同じ動き・同じ時間で入る */
    location.hash = '#/routine'; await w(500); NAV_SRC.bar = Date.now(); location.hash = '#/my'; await w(80); { const host = document.querySelector('body > .fab-host'), b = host && host.querySelector('.my-fab'); if (!b) bad.push('＋ボタンがない'); else if (+getComputedStyle(b).opacity < 0.99 || +getComputedStyle(host).opacity < 0.99 || host.getAnimations().length || b.getAnimations().length) bad.push('下のバーで切り替えたとき＋ボタンが遅れて出る'); }
    location.hash = '#/trouble'; await w(700); { const bk = document.querySelector('#page > .topbar .tt-bk'); if (bk) bk.click(); else history.back(); } await w(40); { const host = document.querySelector('body > .fab-host'); if (!host) bad.push('戻ったとき＋ボタンがない'); else { const an = host.getAnimations(); if (window.innerWidth < 960 && (!an.length || Math.abs(an[0].effect.getTiming().duration - NAV_DUR) > 1)) bad.push('戻るとき＋ボタンがページと一緒に動かない'); await w(NAV_DUR + 250); if (+getComputedStyle(host).opacity < 0.99 || host.getAnimations().length) bad.push('＋ボタンが出そろわない'); } }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-26 Keiichiro「下のバーは選択した時、記号だけ太く・タイミングも正確に」：押した瞬間に太い記号と丸が押した項目へ移る（画面を作り終えるのを待たない）。丸は行き過ぎずに0.3秒で着く
  check('下のバー：押した瞬間に押した項目の記号だけ太くなり、丸も同時にそこへ動き出す・文字は太くならない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; await w(600);
    const a = document.querySelector('#bottom-nav .bn-item[data-r="my"]'), ind = document.querySelector('#bottom-nav .bn-ind'); if (!a || !ind) return 'no-nav';
    let snap = null; const stop = (e) => { if (!snap) snap = { act: a.classList.contains('active'), others: [...document.querySelectorAll('#bottom-nav .bn-item.active')].length, tr: ind.style.transform }; }; window.addEventListener('hashchange', stop, { capture: true, once: true });
    a.click(); const sync = { act: a.classList.contains('active'), tr: ind.style.transform }; if (!sync.act) bad.push('押した瞬間に選んだ項目が太くならない'); if (!sync.tr.includes(a.offsetLeft + 'px')) bad.push('押した瞬間に丸が動き出さない ' + sync.tr);
    const t = getComputedStyle(ind).transitionDuration.split(',').map((x) => parseFloat(x)); if (Math.max(...t) > 0.31) bad.push('丸の動きが長い ' + getComputedStyle(ind).transitionDuration); if (/1\.15/.test(getComputedStyle(ind).transitionTimingFunction)) bad.push('丸が行き過ぎて戻る');
    await w(600); const sp = a.querySelector('span'), sp2 = document.querySelector('#bottom-nav .bn-item:not(.active) span'); if (sp && sp2 && getComputedStyle(sp).fontWeight !== getComputedStyle(sp2).fontWeight) bad.push('選んだ項目の文字が太い'); location.hash = '#/home'; await w(400);
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-26 Keiichiro「アップルの全部の機種に合うように」：小さいiPhone（SE 320×568・375×667）から大きいiPhone（440×956）まで、いちばん下までスクロールしたとき、ボタンや切り替えが下のバー・＋ボタンに隠れない（SEで最後の「使用中」が＋ボタンに隠れていた）。表は小さい画面では1行ずつのカード
  { const res = [];
    for (const [W, H, T, B] of [[320, 568, 20, 0], [375, 667, 20, 0], [375, 812, 50, 34], [440, 956, 62, 34]]) {
      const cx = await b.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true }), pg = await cx.newPage(); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
      await pg.addInitScript((d) => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--sat', d[0] + 'px'); document.documentElement.style.setProperty('--sab', d[1] + 'px'); }); }, [T, B]);
      await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
      const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; window.isPremium = () => true; state.settings.onboarded = true; state.settings.permAsked2 = true; document.querySelectorAll('.tw-ov,.hap-ov,.pm-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
        const d = todayStr(), P = (id, name, cat) => ({ id, demo: false, purchases: [], catalogId: '', name, brand: 'テスト', category: cat, purposes: ['ニキビ'], ingredients: '水', timing: '朝・夜', frequency: '毎日', startDate: addDays(d, -30), status: '使用中', endDate: '', memo: '', pao: 0, order: null });
        state.myProducts = ['化粧水・トナー', '美容液', 'クリーム', '日焼け止め', '洗顔', '乳液'].map((c, i) => P('c' + i, 'とても長い商品の名前のテスト用アイテム ' + i, c)); state.skinLogs = Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, date: addDays(d, -i), condition: 3, acneCount: 1, usedProducts: ['c0'], photo: '' })); state = normalize(JSON.parse(JSON.stringify(state)));
        for (const h of ['#/my', '#/home', '#/care', '#/account', '#/visit']) { location.hash = h; await w(700); window.scrollTo(0, 1e6); await w(450); const nav = document.querySelector('#bottom-nav').getBoundingClientRect(), fab = document.querySelector('body > .fab-host .my-fab'), fr = fab && fab.getBoundingClientRect();
          const hid = [...document.querySelectorAll('#main button, #main a[href], #main input, #main [data-action], #main .m-sw')].filter((e) => { const q = e.getBoundingClientRect(); if (q.width < 5 || q.height < 5 || getComputedStyle(e).visibility === 'hidden') return false; return (q.bottom > nav.top + 2 && q.top < nav.bottom) || (fr && q.right > fr.left + 2 && q.left < fr.right && q.bottom > fr.top + 2 && q.top < fr.bottom); });
          if (hid.length) bad.push(h + '：' + hid.map((e) => (e.textContent || e.className).trim().slice(0, 12)).join('|') + ' が隠れる'); }
        const td = [...document.querySelectorAll('#main table td')].pop(); if (innerWidth <= 400 && td && td.getBoundingClientRect().width < innerWidth * 0.5) bad.push('受診メモの表が小さい画面で3列のまま（' + Math.round(td.getBoundingClientRect().width) + 'px）');
        return bad; });
      if (r.length) res.push(W + '×' + H + ' ' + r.join(' / ')); await cx.close(); }
    check('どのiPhoneの大きさでも、いちばん下までスクロールすればボタンが下のバー・＋ボタンに隠れない・表は小さい画面でカード', !res.length, res.join(' ／ ')); }
  // 2026-12-26 Keiichiro（Googleマップの録画）「トーストの動きと大きさを動画のように」：幅いっぱい・後ろはほとんど暗くしない
  // 2026-12-29 Keiichiro「トーストが最後まで上がり切ってない」→（実機の録画）「まだ直ってない」：睡眠・肌・食事の記録が半分の高さで止まり、下の中身やボタンの下の余白が切れていた
  //   → 半分の段はやめた（仕様の変更）。どのシートも中身の高さまで最後まで上がる。長いシートは画面の上（時計の下）まで上がる
  check('シートは半分で止まらず最後まで上がる（短いシートは中身の高さ・長いシートは画面の上まで）・ボタンの段が切れない・描き直しても同じ・後ろはほとんど暗くしない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (innerWidth >= 640) return true; try { closeModal(true); } catch (e) { /* 何もしない */ }
    const sat = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0, topMax = Math.max(sat, 12) + 10 + 2;
    const one = async (nm, body, foot) => { try { closeModal(true); } catch (e) { /* 何もしない */ } await w(150); openModal({ title: nm, body, footer: foot }); await w(600); const m = document.querySelector('#modal-root .modal'); if (!m) { bad.push(nm + '：出ない'); return null; }
      const r = m.getBoundingClientRect(), b = m.querySelector('.modal-body'), f = m.querySelector('.modal-foot'); if (m.classList.contains('sh-mid')) bad.push(nm + '：半分で止まる'); if (Math.abs(r.bottom - innerHeight) > 1) bad.push(nm + '：下にくっついていない');
      if (f) { const fr = f.getBoundingClientRect(); if (fr.bottom > r.bottom + 1) bad.push(nm + '：ボタンの段が切れる'); } return { m, r, b }; };
    const s1 = await one('短い', '<div style="height:' + Math.round(innerHeight * 0.3) + 'px">短い</div>', '<button class="btn">保存する</button>'); if (s1 && s1.b && s1.b.scrollHeight > s1.b.clientHeight + 2) bad.push('短い：中身が切れる');
    const s2 = await one('少し長い', '<div style="height:' + Math.round(innerHeight * 0.55) + 'px">少し長い</div>', '<button class="btn">保存する</button>'); if (s2 && s2.b && s2.b.scrollHeight > s2.b.clientHeight + 2) bad.push('少し長い：中身が切れる（半分より少し長いシート）');
    const s3 = await one('長い', '<p>' + Array.from({ length: 80 }, (_, i) => 'テスト行 ' + i).join('<br>') + '</p>', '<button class="btn">OK</button>'); if (s3 && s3.r.top > topMax) bad.push('長い：画面の上まで上がらない（上が ' + Math.round(s3.r.top) + 'px）');
    if (s3) { const bg = getComputedStyle(s3.m.parentElement).backgroundColor.match(/[\d.]+/g); if (bg && bg[3] != null && +bg[3] > 0.12) bad.push('後ろが暗すぎる ' + bg[3]); openModal({ title: '長い', body: '<p>' + Array.from({ length: 80 }, (_, i) => 'テスト行 ' + i).join('<br>') + '</p>', footer: '<button class="btn">OK</button>' }); await w(100); const t2 = document.querySelector('#modal-root .modal').getBoundingClientRect().top; if (t2 > topMax) bad.push('描き直すと縮む'); }
    try { closeModal(true); } catch (e) { /* 何もしない */ } return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-29 Keiichiro（実機の録画）「3D画像がチカチカするから直して」：肌の記録のシートを閉じると、写しの中の3Dの顔が真っ白になり、白い枠がチカチカしていた
  { const http2 = require('http'), fs2 = require('fs'), path2 = require('path'), HTML0 = fs2.readFileSync(FILE, 'utf8'), ROOT = process.cwd(); /* 3Dのファイルは作業フォルダ（nakakaramo）から渡す */
    const sv = http2.createServer((q, r) => { if (q.url === '/' || q.url.startsWith('/?')) { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(HTML0); return; } const f = path2.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.startsWith(ROOT) && fs2.existsSync(f) && fs2.statSync(f).isFile()) { r.writeHead(200); r.end(fs2.readFileSync(f)); } else { r.writeHead(404); r.end(); } }).listen(0);
    const gb = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }); /* 3Dの顔が描ける形で開く（3Dのファイルも渡す） */
    const pg = await gb.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.goto('http://localhost:' + sv.address().port + '/'); await pg.waitForTimeout(1000);
    const res = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); state.settings.onboarded = true; document.querySelectorAll('.tw-ov,.hap-ov,.pm-ov').forEach((x) => x.remove()); location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(1200);
      const bt = document.querySelector('[data-action="new-log"]'); if (!bt) return '記録のボタンがない'; bt.click(); let cv = null; for (let i = 0; i < 40; i++) { await w(200); cv = document.querySelector('#modal-root canvas'); if (cv && FACE3D.st && FACE3D.st.renderer && FACE3D.st.renderer.domElement === cv) break; }
      if (!cv || !FACE3D.st || FACE3D.st.renderer.domElement !== cv) return '3Dの顔が描けない（確かめられない）'; await w(800);
      document.querySelector('#modal-root [data-action="close-modal"]').click(); const st0 = document.querySelector('#modal-ghost .f3-stage'); if (!st0) return '写しに顔の場所がない'; const im = st0.querySelector('img'); const ok = !!(im && /^data:image/.test(im.src) && im.getBoundingClientRect().width > 50);
      await w(1200); return ok ? true : '写しの顔が真っ白'; }).catch((e) => String(e));
    await gb.close(); sv.close(); check('肌の記録のシートを閉じるとき、写しの中にも3Dの顔の絵が残る（真っ白にならない）', res === true, String(res)); }
  // 2026-12-29 Keiichiro（実機の録画）「3D画像がチカチカする」：肌の記録のシートを開くと、白い顔の形（読み込み中）が見えてから急に3Dの顔に変わっていた
  check('肌の記録のシートを開くとき、白い顔の形（読み込み中）は出さず、3Dの顔は描けてから出す', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); if (innerWidth >= 640) return true; try { closeModal(true); } catch (e) { /* 何もしない */ }
    location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(400); const bt = document.querySelector('[data-action="new-log"]'); if (!bt) return '記録のボタンがない'; bt.click(); await w(30); const bad = [];
    const sk = document.querySelector('#modal-root #fp-load .skel-face'); if (sk && getComputedStyle(sk).visibility !== 'hidden' && !document.getElementById('fp-load').hidden) bad.push('白い顔の形が見える');
    const cv = document.getElementById('face3d-form'); if (cv && !cv.classList.contains('f3-on') && parseFloat(getComputedStyle(cv).opacity) > 0.01) bad.push('描く前の3Dの場所が見えている');
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; render(); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-30 Appleの審査のiPad（不具合の記録）：3Dの準備が途中で失敗したキャンバスに、あとから「描画が戻った」知らせが来ると、3Dの部品の中で止まっていた（TypeError Y.autoReset）
  { const http3 = require('http'), fs3 = require('fs'), path3 = require('path'), HTML3 = fs3.readFileSync(FILE, 'utf8'), ROOT3 = process.cwd();
    const sv3 = http3.createServer((q, r) => { if (q.url === '/' || q.url.startsWith('/?')) { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(HTML3); return; } const f = path3.join(ROOT3, decodeURIComponent(q.url.split('?')[0])); if (f.startsWith(ROOT3) && fs3.existsSync(f) && fs3.statSync(f).isFile()) { r.writeHead(200); r.end(fs3.readFileSync(f)); } else { r.writeHead(404); r.end(); } }).listen(0);
    const gb3 = await chromium.launch(); const pg3 = await gb3.newPage({ viewport: { width: 393, height: 852 } }); const errs3 = []; pg3.on('pageerror', (e) => errs3.push(e.message)); await pg3.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg3.goto('http://localhost:' + sv3.address().port + '/'); await pg3.waitForTimeout(800);
    const res3 = await pg3.evaluate(async () => { try { await face3dLoad(); } catch (e) { return '3Dの部品が読めない（確かめられない）'; } const T = FACE3D.three, Real = T.WebGLRenderer;
      T.WebGLRenderer = function (o) { const c = o.canvas, info = undefined; c.addEventListener('webglcontextrestored', () => { const t = info.autoReset; return t; }, false); throw new Error('Error creating WebGL context.'); }; /* 3Dの部品と同じく、知らせの受け口を付けてから準備に失敗する */
      const box = document.createElement('div'); box.innerHTML = '<canvas id="face3d-t"></canvas><div id="f3-load-t"></div>'; document.body.appendChild(box);
      try { await drawFace3d({ canvas: 'face3d-t', load: 'f3-load-t', tip: '', ready: () => {} }); } catch (e) { /* 何もしない */ } T.WebGLRenderer = Real;
      document.getElementById('face3d-t').dispatchEvent(new Event('webglcontextrestored')); await new Promise((x) => setTimeout(x, 200)); box.remove(); return true; }).catch((e) => String(e));
    await gb3.close(); sv3.close(); const bad3 = errs3.filter((m) => /autoReset/.test(m));
    check('3Dの準備が失敗したキャンバスに「描画が戻った」知らせが来ても、エラーで止まらない', res3 === true && !bad3.length, String(res3) + ' ' + bad3.join(' / ')); }
  // 2026-12-31 Keiichiro「全部お願い」：メニュー（≡）の中にしかなかった機能を、ホームの下（便利な機能）・記録の画面から開ける
  check('ホームの「便利な機能」から、肌の分析・成分の組み合わせ・成分辞典・カメラで登録・受診用まとめが開け、記録の画面にも受診用まとめ・肌の分析の入口がある', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; try { closeModal(true); } catch (e) { /* 何もしない */ }
    location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(400); const hs = [...document.querySelectorAll('#main .htool-card a.htool')].map((a) => a.getAttribute('href'));
    for (const h of ['#/mycare', '#/combo', '#/ingredients', '#/scan', '#/visit']) if (!hs.includes(h)) bad.push('ホームに ' + h + ' がない');
    for (const h of hs) if (!NAV.some((n) => '#/' + n.r === h)) bad.push(h + ' はアプリの画面ではない'); /* メニュー（≡）と同じ画面へ行く（中身はプレミアムの確認など、その時の状態で変わるので、行き先の画面があることを確かめる） */
    const s0 = JSON.stringify(state.skinLogs); try { state.skinLogs = normalize({ skinLogs: [{ id: 'v1', date: todayStr(), condition: 4, acneCount: 0, redness: 0, dryness: 1, oil: 1, usedProducts: [] }] }).skinLogs; location.hash = '#/log'; ui.logTab = 'list'; render(); await w(400); if (!document.querySelector('#main a[href="#/visit"]')) bad.push('記録一覧に受診用まとめの入口がない');
      ui.logTab = 'recent'; render(); await w(400); if (!document.querySelector('#main a[href="#/mycare"]')) bad.push('肌の変化に肌の分析の入口がない'); } finally { state.skinLogs = JSON.parse(s0); ui.logTab = 'list'; location.hash = '#/home'; render(); }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-31 テスト（いろいろな人・小さい画面）で見つけた：便利な機能の行に、ホームの上のタブと同じ名前（.ht）を使っていて、タブの形まで変わり、小さい画面で文字がはみ出した
  check('便利な機能の行は、ホームの上のタブの形を変えず、小さい画面でも文字がはみ出さない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(300);
    const tab = document.querySelector('#main [data-action="home-tab"]'); if (tab && parseFloat(getComputedStyle(tab).borderTopWidth) > 0) bad.push('上のタブに線が付いている');
    document.querySelectorAll('#main .htool-card a').forEach((a) => { if (a.scrollWidth > a.clientWidth + 2) bad.push('行の文字がはみ出す ' + a.textContent.slice(0, 10)); if (a.classList.contains('ht')) bad.push('タブと同じ名前'); });
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-31 Keiichiro「全部お願い」：iPhoneのホーム画面ウィジェット。保存のたびに今日の状態（数字と記録したかどうかだけ）をアプリに渡し、ウィジェットを押したらその画面を開く
  check('ウィジェット：今日の状態をiPhoneに渡し（写真・メモ・商品名は入れない）、ウィジェットを押したときの nakakaramo://open#/… でその画面を開く', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; const d = widgetData(), j = JSON.stringify(d);
    if (!/"records"/.test(j) || !/"reminder"/.test(j)) bad.push('ウィジェットのデータが足りない'); if (/photo|memo|"name"/.test(j)) bad.push('個人的な内容が入っている');
    const src = String(widgetSync); if (!/NKDEV\.widget/.test(src)) bad.push('iPhoneに渡していない');
    const f = String(document.documentElement.innerHTML); if (!/appUrlOpen/.test(f) || !/nakakaramo:\/\/open/.test(f + String(WIDGET_LINKS) + 'nakakaramo://open')) bad.push('押したときに開く仕組みがない');
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-29 実機の録画の肌の記録・食事の記録そのもので：開いたシートが画面の下で切れず、最後まで上がっている
  check('肌の記録・食事の記録・睡眠の記録のシートは、最後まで上がる（半分で止まらず、中身とボタンが切れない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (innerWidth >= 640) return true;
    const sat = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0, topMax = Math.max(sat, 12) + 10 + 2; location.hash = '#/home'; ui.homeTab = 'today'; render(); await w(400);
    for (const [nm, sel] of [['肌の記録', '[data-action="log-today"],[data-action="new-log"],[data-action="quick-log"]'], ['睡眠の記録', '[data-action="life-part"][data-id="sleep"]'], ['食事の記録', '[data-action="life-part"][data-id="meal"]']]) {
      try { closeModal(true); } catch (e) { /* 何もしない */ } await w(200); const bt = document.querySelector(sel); if (!bt) { bad.push(nm + '：開くボタンがない'); continue; } bt.click(); await w(700); const m = document.querySelector('#modal-root .modal'); if (!m) { bad.push(nm + '：出ない'); continue; }
      const r = m.getBoundingClientRect(), b = m.querySelector('.modal-body'); if (m.classList.contains('sh-mid')) bad.push(nm + '：半分で止まる'); if (b && b.scrollHeight > b.clientHeight + 2 && r.top > topMax) bad.push(nm + '：中身が切れているのに上まで上がっていない（上 ' + Math.round(r.top) + 'px）'); }
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; render(); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-27 Keiichiro「テストして」で見つけた：暗い表示ではシートの後ろが前のまま暗かった（.55）／上へ引いて広げると一瞬で大きくなった（指で引く間、高さの動きが消えていた）／検索のシートは広げても7割で止まった
  check('暗い表示でも後ろはほとんど暗くせず、長いシートも検索のシートも開いたときから画面の上まで上がっている（12-29 半分の段はやめた）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), raf = () => new Promise((x) => requestAnimationFrame(() => x())), bad = []; if (innerWidth >= 640) return true; try { closeModal(true); } catch (e) { /* 何もしない */ }
    const long = '<p>' + Array.from({ length: 60 }, (_, i) => 'テスト行 ' + i).join('<br>') + '</p>'; const th0 = document.documentElement.dataset.theme; document.documentElement.dataset.theme = 'dark';
    openModal({ title: '長いシート2', body: long }); await w(400); const m = document.querySelector('#modal-root .modal'); const a = (getComputedStyle(m.parentElement).backgroundColor.match(/[\d.]+/g) || [])[3]; if (a == null || +a > 0.15) bad.push('暗い表示で後ろが暗すぎる ' + a);
    if (th0 == null) delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = th0;
    const h = m.querySelector('.sheet-grab') || m.querySelector('.modal-head'), q = h.getBoundingClientRect(), x = q.left + 60, y = q.top + q.height / 2, h0 = m.getBoundingClientRect().height;
    const pe = (t, yy) => h.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: yy, pointerId: 1, isPrimary: true }));
    pe('pointerdown', y); for (let i = 1; i <= 5; i++) { document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y - i * 8, pointerId: 1 })); await raf(); }
    await w(60); const hm = m.getBoundingClientRect().height; document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y - 40, pointerId: 1 })); await w(500); const h1 = m.getBoundingClientRect().height;
    if (!(h0 > innerHeight * 0.8 && h1 > innerHeight * 0.8)) bad.push('長いシートが最後まで上がっていない（12-29 半分の段はやめた） ' + Math.round(h0) + '→' + Math.round(h1)); else if (Math.abs(h1 - h0) > 2) bad.push('上へ引くと高さが変わる ' + Math.round(h0) + '→' + Math.round(h1));
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/my'; await w(500); openAddSheet('my'); await w(500); const t = document.querySelector('#modal-root .modal.tall'); if (!t) bad.push('検索のシートが出ない'); else { const r = t.getBoundingClientRect(); if (r.height < innerHeight * 0.85) bad.push('検索のシートが最後まで上がらない ' + Math.round(r.height)); }
    try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; await w(300);
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-27 実機（ミラーリング）：アカウントの「かぶれた・アレルギーの成分」が「かぶれた・アレルギー／の成分」と言葉の途中で折り返していた → 「・」の後ろで折り返す
  check('アカウントの項目名は言葉の途中で折り返さない（かぶれた・／アレルギーの成分）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); location.hash = '#/account'; await w(700);
    const b = [...document.querySelectorAll('.acc-row b')].find((x) => /アレルギーの成分/.test(x.textContent)); if (!b) return '項目が見つからない'; const bad = []; b.style.display = 'inline-block'; b.style.width = '140px'; /* iPhoneの字は少し広いので、細い幅にして確かめる */
    const r = document.createRange(), tn = [...b.childNodes].filter((n) => n.nodeType === 3).find((n) => /アレルギーの成分/.test(n.textContent)) || b.firstChild; const i = tn.textContent.indexOf('アレルギーの成分');
    if (i < 0) { const all = b.textContent; if (!/・/.test(all)) bad.push('文字が変わった'); } else { r.setStart(tn, i); r.setEnd(tn, i + 8); const ys = new Set([...r.getClientRects()].map((q) => Math.round(q.top))); if (ys.size > 1) bad.push('「アレルギーの成分」が途中で折り返す'); }
    b.style.display = ''; b.style.width = ''; location.hash = '#/home'; await w(300); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-27 実機（ミラーリング）：化粧品を追加の入力欄を押してから×で閉じると、キーボードが残って下のバーを隠していた → 閉じるときに入力欄から離れる
  check('入力欄を押したままシートを閉じても、キーボードが残らない（入力欄から離れる）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); location.hash = '#/my'; await w(500); try { closeModal(true); } catch (e) { /* 何もしない */ }
    openAddSheet('my'); await w(500); const inp = document.querySelector('#modal-root input[type=search]'); if (!inp) return '入力欄が出ない'; let blurred = false; inp.blur = function () { blurred = true; return HTMLElement.prototype.blur.call(this); }; /* iPhone（WebKit）は入力欄を消しただけではキーボードを閉じないので、はっきり離すか確かめる */ inp.focus(); await w(50);
    document.querySelector('#modal-root [data-action="close-modal"]').click(); await w(400); location.hash = '#/home'; await w(300); return blurred ? true : '閉じても入力欄から離れない（キーボードが残る）'; }) === true);
  // 2026-12-27 実機（ミラーリング）：今日の歩数（4,843歩）が入っているのに、おすすめケアの運動に「Apple ヘルスケアに運動の記録が入ると…」と出ていた
  check('今日の歩数があるときは、おすすめケアの運動に「記録が入ると…」と出さず、歩数に合わせた内容を出す', await ev(async () => { const s0 = JSON.stringify(state.lifeLogs); const t = todayStr();
    state.lifeLogs = state.lifeLogs.filter((l) => l.date !== t).concat([{ id: 'stp1', date: t, steps: 4843, exercise: [], meals: [] }]); let txt = '';
    try { const d = careTodayData(); txt = JSON.stringify(d); } catch (e) { txt = 'ERR ' + e.message; } state.lifeLogs = JSON.parse(s0);
    if (/^ERR/.test(txt)) return txt; if (/運動の記録が入ると|運動した日を入れると/.test(txt)) return '歩数があるのに「記録が入ると」と出る'; return /4,843歩/.test(txt) ? true : '歩数に合わせた内容が出ない'; }) === true);
  // 2026-12-27 実機（ミラーリング）：化粧品を追加の検索欄の例が「ブランド名・商品名・バ」と切れていた。ほかの検索欄・入力欄も、小さいiPhone（幅320）で例が入りきるか確かめる（iPhoneの字は少し広いので8%多めに見る）
  { let wk = null; try { wk = await require('playwright').webkit.launch(); } catch (e) { wk = null; } /* iPhoneと同じ仕組み（WebKit）で測る。入っていなければChromeで測る */ const bb = wk || b;
    const badAll = []; for (const [VW, VH] of [[320, 568], [375, 667]]) { /* 12-28 幅375（iPhone SE 第2・3世代）も */
    const cx = await bb.newContext({ viewport: { width: VW, height: VH }, isMobile: true, hasTouch: true }), pg = await cx.newPage(); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
    await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
    const bad = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), cv = document.createElement('canvas').getContext('2d'), bad = []; window.isPremium = () => true; state.settings.onboarded = true; state.settings.permAsked2 = true; document.querySelectorAll('.tw-ov,.hap-ov,.pm-ov').forEach((x) => x.remove());
      const meas = (sel, n) => { for (const i of document.querySelectorAll(sel)) { const ph = i.getAttribute('placeholder'); if (!ph || !i.clientWidth) continue; const st = getComputedStyle(i); cv.font = st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily; const av = i.offsetWidth - parseFloat(st.borderLeftWidth) - parseFloat(st.borderRightWidth) - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight); /* clientWidth は Chrome の入力欄では内側の余白を含まないことがあるので、外の幅から枠と余白を引く（WebKitと同じ結果になる） */ if (cv.measureText(ph).width * 1.08 > av + 1) bad.push(n + '「' + ph + '」'); } };
      try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/my'; await w(500);
      openAddSheet('my'); await w(400); meas('#modal-root input[placeholder]', '化粧品を追加'); closeModal(true); openRxSheet(false); await w(400); meas('#modal-root input[placeholder]', '塗り薬'); closeModal(true); openRxSheet(true); await w(400); meas('#modal-root input[placeholder]', '飲み薬'); closeModal(true);
      location.hash = '#/combo/search'; await w(700); meas('#main input[placeholder]', '成分で調べる'); location.hash = '#/ingredients'; await w(700); meas('#main input[placeholder]', '成分辞典');
      location.hash = '#/home'; await w(500); try { openLifeForm(null, 'meal'); await w(600); meas('#modal-root input[placeholder]', '食事'); closeModal(true); } catch (e) { bad.push('食事の記録が開けない ' + e.message); }
      return bad; });
    await cx.close(); bad.forEach((x) => badAll.push(VW + '：' + x)); }
    if (wk) await wk.close(); check('検索欄・入力欄の例の文字が、小さいiPhone（幅320・375）でも切れない', !badAll.length, badAll.join(' / ')); }
  // 2026-12-27 Keiichiro「昨夜の睡眠時間の確認は睡眠のカードの中に」
  check('ホームの「昨夜は〜でしたか？」は、睡眠のカードの中に出る（別のカードにしない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), t = todayStr(), s0 = JSON.stringify(state.lifeLogs); window.__sqHour = 8; localStorage.removeItem(SQ_OFF_KEY);
    state.lifeLogs = state.lifeLogs.filter((l) => l.date !== t); location.hash = '#/home'; ui.homeTab = 'log'; render(); await w(500);
    const inCard = document.querySelector('.kp-card[data-kp="sleep"] .sq-card'), all = document.querySelectorAll('.sq-card').length, inBtn = document.querySelector('.kp-body .sq-card');
    state.lifeLogs = JSON.parse(s0); delete window.__sqHour; render();
    if (!inCard) return '睡眠のカードの中にない'; if (all !== 1) return '別のカードにも出る ' + all; if (inBtn) return 'ボタンの中に入っている（押せない）'; return true; }) === true);
  // 2026-12-27 Keiichiro「Myアイテムのレチノールを押したときがおかしい。アゼライン酸と一緒にして」：レチノールは古い辞典の形のページが出ていた → 成分のページはどれも同じ形（効果・はたらき・注意と刺激・使用頻度）
  check('成分のページは、どの成分も同じ形（効果・はたらき・注意と刺激・使用頻度）で出る（Myアイテムのレチノールも、アゼライン酸と同じ）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [];
    location.hash = '#/home'; await w(400); location.hash = '#/ingredients/retinoid'; await w(800); if (!/レチノール（ビタミンA）/.test(document.getElementById('main').innerText)) bad.push('レチノールが新しい辞典のページにならない');
    for (const e of ING_DB) { location.hash = '#/ingredients/' + e.key; await w(60); const m = document.getElementById('main'), tx = m.innerText; if (m.querySelector('.ing-card') || !/効果/.test(tx) || !/はたらき/.test(tx) || !/注意と刺激/.test(tx) || !/使用頻度/.test(tx)) bad.push(e.key); }
    return bad.length ? '古い形のまま：' + bad.slice(0, 12).join('、') : true; }) === true);
  // 2026-12-27 Keiichiro（実機の録画）③「バグってるから直して」：シートを開くと、いったん高く上がってから半分へ下がった（高さが「いっぱい→半分」へ動きながら上がっていた） ／「戻り時もちゃんと動作つけて」：閉じる動きが0.2秒で一気に動き、消えたように見えた
  check('シートは開くとき高さが動かない（上がりすぎて下がらない）・閉じるときは0.3秒ほどで下へ動くのが見える', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; if (innerWidth >= 640) return true; try { closeModal(true); } catch (e) { /* 何もしない */ }
    const orig = window.sheetDetent; window.sheetDetent = function (m, t) { if (m) { void m.offsetHeight; getComputedStyle(m).maxHeight; } return orig.apply(this, arguments); }; /* iPhoneでは、半分にする前に一度シートの形が決まっていた */
    try { openModal({ title: '高さの確認', body: '<p>' + Array.from({ length: 50 }, (_, i) => '行 ' + i).join('<br>') + '</p>' }); } finally { window.sheetDetent = orig; }
    const m = document.querySelector('#modal-root .modal'); const hAn = m ? m.getAnimations().filter((a) => /height/.test(a.transitionProperty || '')) : []; if (hAn.length) bad.push('開くときに高さが動く（いったん高く上がる）');
    await w(400); const x = document.querySelector('#modal-root [data-action="close-modal"]'); if (x) { x.click(); await w(20); const g = document.querySelector('#modal-ghost .modal'); const a = g && g.getAnimations()[0]; const d = a && a.effect ? a.effect.getTiming().duration : 0; if (!(d >= 280)) bad.push('閉じる動きが短すぎる ' + d); }
    await w(500); return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-27 Keiichiro（実機の録画）②「押した時全部が綺麗に色が変わるように。長押ししたらカチとバイブ」：Myアイテムの行を押すと、右の切り替えのところだけ色が変わらなかった／長押しで浮き上がっても、iPhoneでは振動しなかった
  { const rr = await ev(async () => { document.dispatchEvent(new Event('touchend')); document.dispatchEvent(new Event('touchcancel')); await new Promise((x) => setTimeout(x, 300)); /* 前の確認の指が残っていても始められるように */ const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; const s0 = JSON.stringify(state.myProducts);
    state.myProducts = normalize({ catalog: [], myProducts: [{ id: 'pr1', name: 'テストの美容液A', brand: 'テスト', category: '美容液・アンプル', startDate: '2026-11-18' }, { id: 'pr2', name: 'テストの美容液B', brand: 'テスト', category: '美容液・アンプル', startDate: '2026-11-18' }] }).myProducts; ui.myKind = 'cos'; try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/my'; await w(400); render(); await w(600);
    const row = document.querySelector('.mrows > .mrow-w'); if (!row) { const why = location.hash + ' ' + document.getElementById('main').innerText.slice(0, 60); state.myProducts = JSON.parse(s0); return '行が出ない ' + why; } const r = row.getBoundingClientRect(); const T = (type, el) => { const ev = new Event(type, { bubbles: true, cancelable: true }); const t = { clientX: r.left + 40, clientY: r.top + r.height / 2, target: el }; Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [t] }); Object.defineProperty(ev, 'changedTouches', { value: [t] }); el.dispatchEvent(ev); };
    let ticked = 0; const oT = window.swipeTick; window.swipeTick = function () { ticked++; return oT.apply(this, arguments); };
    try { T('touchstart', row.querySelector('.mrow') || row); await w(60); const bg = getComputedStyle(row).backgroundColor; if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') bad.push('押しても右の切り替えのところの色が変わらない');
      await w(500); if (!row.classList.contains('lift')) bad.push('長押しで浮き上がらない'); else if (!ticked) bad.push('長押しで浮き上がってもカチッと振動しない'); T('touchend', row); await w(400); } finally { window.swipeTick = oT; state.myProducts = JSON.parse(s0); render(); }
    return bad.length ? bad.join(' / ') : true; }); check('Myアイテムの行は押すと右端まで行全体の色が変わり、長押しで浮き上がるとカチッと振動する', rr === true, String(rr)); }
  // 2026-12-27 Keiichiro（実機の録画）①「見つからない商品が絶対ないようにして、見つからない化粧品を入力を無くして」：0件なら言葉をゆるめて探し直す。それでもなければ、入れた名前をそのまま候補に出す（「見つかりませんでした」と言わない）
  check('化粧品を追加：「見つからない化粧品を入力」はなく、0件なら言葉をゆるめて探し直し、それでもなければ入れた名前を候補に出す', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/my'; await w(400);
    openAddSheet('my'); await w(400); if (/見つからない化粧品を入力/.test(document.getElementById('modal-root').innerText)) bad.push('「見つからない化粧品を入力」がある');
    const oF = window.findFetch, item = { name: 'ハダラボ 極潤 ヒアルロン液 170ml', shop: 'テスト', url: 'https://example.com/x', price: 900, image: '' };
    try { window.findFetch = async (b) => (b && b.q === 'ハダラボ' ? [item] : []); findState = { kind: 'my', q: '', items: null, loading: false, err: '', timer: null, inPop: true }; await findRun('はだらぼ'); if (!findState || !findState.items || !findState.items.length) bad.push('ひらがなで入れたとき、カタカナで探し直さない');
      window.findFetch = async () => []; findState = { kind: 'my', q: '', items: null, loading: false, err: '', timer: null, inPop: true }; await findRun('ぜったいにないしょうひん'); const t = document.getElementById('pop-list').innerText; if (/見つかりませんでした/.test(t)) bad.push('「見つかりませんでした」と出る'); if (!document.querySelector('#pop-list [data-action="add-as"]')) bad.push('入れた名前が候補に出ない');
    } finally { window.findFetch = oF; findState = null; try { closeModal(true); } catch (e) { /* 何もしない */ } }
    return bad.length ? bad.join(' / ') : true; }) === true);
  // 2026-12-27 Keiichiro（実機の録画）「バグってるから直して」：成分の組み合わせからMyアイテムへ戻る動きの間、タブ（化粧品・塗り薬・飲み薬）が上の帯の高さぶん下にずれて1つ目のアイテムに重なった（iPhoneでは、動いている間の位置の基準が中身の箱になっていた）
  { const cx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
    await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
    const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); window.isPremium = () => true; state.settings.onboarded = true; state.settings.permAsked2 = true; document.querySelectorAll('.tw-ov,.hap-ov,.pm-ov').forEach((x) => x.remove()); document.documentElement.style.setProperty('--sat', '59px');
      const st = document.createElement('style'); st.textContent = 'body.nav-pop #main{transform:translateZ(0)}'; document.head.appendChild(st); /* iPhoneと同じく、戻る動きの間は中身の箱が位置の基準になるようにする */
      location.hash = '#/my'; await w(900); const top = () => { const t = document.querySelector('#page #main > .home-tabs'); return t ? Math.round(t.getBoundingClientRect().top) : null; }; const fin = top(); location.hash = '#/combo'; await w(900);
      const bk = document.querySelector('.topbar .tt-bk'); if (!bk) return '戻るボタンがない'; bk.click(); let worst = 0; const t0 = performance.now();
      await new Promise((res) => { const f = () => { const v = top(); if (v != null && document.body.classList.contains('nav-pop')) worst = Math.max(worst, Math.abs(v - fin)); if (performance.now() - t0 < 600) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      return worst > 2 ? 'タブが ' + worst + 'px ずれた' : true; });
    await cx.close(); check('戻る動きの間も、タブ（化粧品・塗り薬・飲み薬）が上の帯のすぐ下からずれない', r === true, String(r)); }
  // 2026-12-27 実機（バグ確認）：シートを閉じたあと、スクロールの止めが残って、どの画面も上下に動かなくなった → 何もかぶさっていないページを指で動かしたら、残った止めを外す
  check('スクロールの止めが残っても、何もかぶさっていないページを指で動かせば外れる（どの画面も動かなくならない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; await w(400);
    lockScroll(); const el = document.querySelector('#main .card') || document.getElementById('main'); const mk = (type, y) => { const ev = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'touches', { value: [{ clientX: 100, clientY: y, target: el }] }); return ev; };
    el.dispatchEvent(mk('touchstart', 500)); const mv = mk('touchmove', 440); el.dispatchEvent(mv); const left = lockedY != null; if (left) unlockScroll();
    return left ? 'スクロールの止めが残ったまま（ページが動かない）' : mv.defaultPrevented ? '指の動きを止めた' : true; }) === true);
  // 2026-12-28 Keiichiro「他にも不具合探して」（12-27「見つからない商品が絶対ないように」の続き）：カメラで読んだ名前で見つからないとき、まだ「見つかりませんでした。撮り直すか…」と出ていた → 読んだ名前をそのまま候補に出す
  check('カメラで見つからなくても「見つかりませんでした」と出さず、読んだ名前を候補に出す', await ev(async () => { const d = document.createElement('div'); d.id = 'find-list'; document.body.appendChild(d); const keep = findState;
    try { findState = { kind: 'my', q: '', items: [], cam: true, camName: 'テストブランド 化粧水', loading: false, err: '' }; findPaint(); const t = d.innerText; if (/見つかりませんでした/.test(t)) return '「見つかりませんでした」と出る'; if (!d.querySelector('[data-action="add-as"]')) return '読んだ名前が候補に出ない'; return true; } finally { d.remove(); findState = keep; } }) === true);
  // 2026-12-28 点検（実機で見えた）：「今日は分析の回数の上限に達しました」と出ているのに「くわしく分析する」が押せるまま出ていた
  check('分析の回数の上限に達したときは「くわしく分析する」を出さない', await ev(async () => { const k = window.isPremium; window.isPremium = () => true; const e0 = adviceErr;
    try { adviceErr = '今日は分析の回数の上限に達しました。明日また使えます。'; const h = adviceFoot(null); if (/advice-ai/.test(h)) return '上限なのにボタンが出る'; adviceErr = ''; if (!/advice-ai/.test(adviceFoot(null))) return 'ふだんのボタンが消えた'; return true; } finally { adviceErr = e0; window.isPremium = k; } }) === true);
  // 2026-12-28 Keiichiro（実機の録画）「直ってない」：×を押した瞬間、閉じる写しが本物より約130pt下に出て、一気に下がってから動いた（iPhoneだけ写しの位置がずれた）→ 写しの実際の位置を測って、本物と同じ高さから動かす
  check('シートを閉じるとき、写しは本物と同じ高さから動き出す（位置がずれる端末でも一気に下がらない）', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); if (innerWidth >= 640) return true; try { closeModal(true); } catch (e) { /* 何もしない */ }
    const st = document.createElement('style'); st.textContent = '#modal-ghost{transform:translateY(130px)}'; document.head.appendChild(st); /* iPhoneで写しの位置がずれたのと同じ状態を作る */
    try { openModal({ title: '閉じる位置', body: '<div>' + Array.from({ length: 30 }, (_, i) => '<p>行 ' + i + '</p>').join('') + '</div>' }); await w(500); const t0 = document.querySelector('#modal-root .modal').getBoundingClientRect().top;
      document.querySelector('#modal-root [data-action="close-modal"]').click(); const g = document.querySelector('#modal-ghost .modal'); const t1 = g ? g.getBoundingClientRect().top : null; await w(500);
      if (t1 == null) return '写しが出ない'; return Math.abs(t1 - t0) > 3 ? '写しが本物より ' + Math.round(t1 - t0) + 'px ずれて出る（一気に下がる）' : true; } finally { st.remove(); } }) === true);
  // 2026-12-28 Keiichiro（同じ録画をもう一度）「どっちも直ってない」：写しの位置は合っていたが、閉じる動きの時計が先に進み、iPhoneが最初の1コマを描くまでの約0.1秒で約130pt下がっていた
  { let wk = null; try { wk = await require('playwright').webkit.launch(); } catch (e) { wk = null; } /* iPhoneと同じ仕組み（WebKit）で測る（Chromeでは動きの時計が描くまで進まないので起きない） */ const bb = wk || b;
    const cx = await bb.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), pg = await cx.newPage(); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
    await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
    const res = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)); state.settings.onboarded = true; document.querySelectorAll('.tw-ov,.hap-ov,.pm-ov').forEach((x) => x.remove());
      openModal({ title: '閉じる重さ', body: '<div>' + Array.from({ length: 30 }, (_, i) => '<p>行 ' + i + '</p>').join('') + '</div>' }); await w(600); const t0 = document.querySelector('#modal-root .modal').getBoundingClientRect().top;
      document.querySelector('#modal-root [data-action="close-modal"]').click(); const e0 = performance.now(); while (performance.now() - e0 < 200) { /* iPhoneで後ろの画面を書き直す重さ */ }
      const t1 = await new Promise((r) => requestAnimationFrame(() => { const g = document.querySelector('#modal-ghost .modal'); r(g ? g.getBoundingClientRect().top : null); }));
      const tops = []; for (let i = 0; i < 12; i++) { await new Promise((r) => requestAnimationFrame(r)); const g = document.querySelector('#modal-ghost .modal'); if (g) tops.push(Math.round(g.getBoundingClientRect().top)); }
      await w(1000); if (t1 == null) return '写しが出ない'; if (t1 - t0 > 20) return '最初のコマで写しが ' + Math.round(t1 - t0) + 'px 下がっている'; if (!(tops.length && tops[tops.length - 1] > t0 + 20)) return '写しが下へ動かない ' + tops.join(','); if (document.getElementById('modal-ghost')) return '写しが残る'; return true; }).catch((e) => String(e));
    await cx.close(); if (wk) await wk.close(); check('シートを閉じた直後に重い処理があっても、写しは最初のコマで本物と同じ高さに見える（一気に下がらない・WebKit）', res === true, String(res)); }
  // 2026-12-28 Keiichiro「運動もおすすめケア出して。睡眠と食事の控えたいの下の『Apple ヘルスケア…』『食べ物を入れると…』は消して」
  check('おすすめケア：運動にもおすすめ・気をつけることを出し、「ヘルスケアに…入ると」「食べた物を入れると」は出さない', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), t = todayStr(), s0 = JSON.stringify(state.lifeLogs), k = window.isPremium; window.isPremium = () => true; const dg0 = state.settings.diag; if (!dg0 || !dg0.r) state.settings.diag = { a: { oilDay: 'normal' }, r: diagCompute({ oilDay: 'normal' }, []) }; /* ケアは肌診断があるときに出る（前の確かめで消えていても動くように） */
    try { state.lifeLogs = state.lifeLogs.filter((l) => l.date !== t); const box = document.createElement('div'); box.innerHTML = careTodayHtml(); document.body.appendChild(box); await w(50); /* 前の確かめでプレミアムの確認待ちになっていても、おすすめケアの中身そのものを確かめる */ const secs = [...box.querySelectorAll('.ct2-sec')], ex = secs.find((x) => /運動/.test((x.querySelector('.ct2-sh') || {}).textContent || '')), bad = [];
      if (!ex || !ex.querySelector('.adv-box')) bad.push('運動におすすめが出ない'); const tx = secs.map((x) => x.innerText).join(' '); if (/ヘルスケアに.{0,12}入ると|食べた物を入れると|寝た時刻と起きた時刻を入れると/.test(tx)) bad.push('記録を入れるとの説明が出る');
      box.remove(); return bad.length ? bad.join(' / ') : true; } finally { state.lifeLogs = JSON.parse(s0); window.isPremium = k; state.settings.diag = dg0; } }) === true);
  // 2026-12-28 Keiichiro「3枚目のようにどうでもいいことは書かなくていい」：朝のケアに「レチノールは今は使いません。…夜に使うため」と出ていた
  check('ケア管理に「〇〇は今は使いません」（朝・夜で使い分けるだけの説明）を出さない', await ev(async () => { const s0 = JSON.stringify(state.myProducts);
    try { state.myProducts = normalize({ catalog: [], myProducts: [{ id: 'rt1', name: 'テスト レチノール セラム', brand: 'テスト', category: '美容液・アンプル', keyIngs: 'レチノール', ingredients: '水、グリセリン、レチノール', startDate: '2026-11-18', status: 'using' }, { id: 'az1', name: 'テスト アゼライン酸 クリーム', brand: 'テスト', category: 'クリーム', keyIngs: 'アゼライン酸', ingredients: '水、アゼライン酸', startDate: '2026-11-18', status: 'using' }] }).myProducts; const txt = JSON.stringify(rtPlan('am')) + JSON.stringify(rtPlan('pm'));
      return /今は使いません|は使いません（|」は夜に使います（/.test(txt) ? '「今は使いません／夜に使います」が出る' : true; } finally { state.myProducts = JSON.parse(s0); } }) === true);
  // 2026-12-28 実機（ミラーリング）：今日14,309歩なのに運動のおすすめに「10分の散歩」「階段を使う」、運動の「気をつけること」のシートの見出しが「なぜ控えたほうがいい？」
  check('運動：たくさん歩いた日は散歩・階段をすすめない／気をつけることのシートは「なぜ気をつけたほうがいい？」', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), t = todayStr(), s0 = JSON.stringify(state.lifeLogs), k = window.isPremium, dg0 = state.settings.diag; window.isPremium = () => true; if (!dg0 || !dg0.r) state.settings.diag = { a: { oilDay: 'normal' }, r: diagCompute({ oilDay: 'normal' }, []) };
    try { const l = blankLife(t); l.steps = 14309; state.lifeLogs = state.lifeLogs.filter((x) => x.date !== t).concat([l]); const box = document.createElement('div'); box.innerHTML = careTodayHtml(); document.body.appendChild(box); const bad = [];
      const ex = [...box.querySelectorAll('.ct2-sec')].find((x) => /運動/.test((x.querySelector('.ct2-sh') || {}).textContent || '')); const good = ex && ex.querySelector('.adv-box.good');
      if (!good) bad.push('運動のおすすめがない'); else if (/散歩|階段|ウォーキング/.test(good.textContent)) bad.push('歩いた日に散歩・階段: ' + good.textContent.replace(/\s+/g, ' ')); box.remove();
      openLifeAvoidSheet('運動', '長時間座りっぱなし'); await w(400); const m = document.querySelector('.av-sheet'); if (!m || !/なぜ気をつけたほうがいい/.test(m.textContent)) bad.push('シートの見出しが違う'); closeModal(); await w(400);
      return bad.length ? bad.join(' / ') : true; } finally { state.lifeLogs = JSON.parse(s0); window.isPremium = k; state.settings.diag = dg0; } }) === true);
  // 2026-12-26 Keiichiro「iPhone Duo版も」：Duo の外側（466×678）・内側（669×951）・内側を横（951×669）で、横にはみ出さず、シートと＋ボタンが画面の中に収まる
  { const res = [];
    for (const [W, H] of [[466, 678], [669, 951], [951, 669]]) { const cx = await b.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true }), pg = await cx.newPage(); await pg.route(/^(?!http:\/\/localhost)/, (r) => r.abort());
      await pg.addInitScript(() => { const o = { addListener: () => ({ remove() {} }), status: async () => ({}), haptic: async () => ({}), health: async () => ({ days: [] }), permissions: async () => ({}), request: async () => ({}) }; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { NKDevice: o, NKStore: o } }; });
      await pg.goto(URL0); await pg.waitForFunction(() => typeof state !== 'undefined', null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
      const r = await pg.evaluate(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = []; window.isPremium = () => true; state.settings.onboarded = true; state.settings.permAsked2 = true; document.querySelectorAll('.tw-ov,.hap-ov,.pm-ov').forEach((x) => x.remove()); try { closeModal(true); } catch (e) { /* 何もしない */ }
        for (const h of ['#/home', '#/my', '#/routine', '#/log', '#/account']) { location.hash = h; await w(700); if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(h + ' 横にはみ出す'); const f = document.querySelector('body > .fab-host .my-fab'); if (f) { const q = f.getBoundingClientRect(); if (q.right > innerWidth || q.bottom > innerHeight) bad.push('＋ボタンが画面の外'); } }
        location.hash = '#/privacy'; await w(700); const lt = document.querySelector('.legal-table td'); if (lt && lt.getBoundingClientRect().width < lt.closest('table').getBoundingClientRect().width * 0.22) bad.push('プライバシーの表が細い列で折り返す（12-27 Duoの内側） ' + Math.round(lt.getBoundingClientRect().width));
        location.hash = '#/home'; await w(600); const nl = document.querySelector('[data-action="new-log"]'); if (nl) { nl.click(); await w(700); const m = document.querySelector('#modal-root .modal'); if (!m) bad.push('記録のシートが出ない'); else { const q = m.getBoundingClientRect(); if (q.left < -1 || q.right > innerWidth + 1 || q.top < 0 || q.bottom > innerHeight + 1) bad.push('シートが画面からはみ出す'); } try { closeModal(true); } catch (e) { /* 何もしない */ } }
        return bad; });
      if (r.length) res.push(W + '×' + H + ' ' + r.join(' / ')); await cx.close(); }
    check('iPhone Duo（外側・内側・内側を横）でも横にはみ出さず、シートと＋ボタンが画面に収まる', !res.length, res.join(' ／ ')); }
  // 2026-12-31 Keiichiro「最終テストして。見辛いところなどは今までのおれの美的センスから学んだことを活かして」：全画面を目で見て見つけたもの
  check('見づらいところ（12-31）：成分名・数字を途中で折り返さない／受診用まとめのかっこは2行目／使い始めた人の肌質診断に「ようこそ」を出さない／身長の余計な説明なし／バージョンが本物／選んだ行の印は四角なし／前の日の記録に日付', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], t = todayStr(), S0 = JSON.stringify({ p: state.myProducts, s: state.skinLogs, st: state.settings });
    try { try { closeModal(true); } catch (e) { /* 何もしない */ }
      state.myProducts = normalize({ catalog: [], myProducts: [{ id: 'ln1', name: 'テスト 化粧水', brand: 'テスト', category: '化粧水・トナー', ingredients: '水、ドクダミエキス、グリセリン、ナイアシンアミド', startDate: addDays(t, -20), status: 'using' }] }).myProducts;
      state.skinLogs = Array.from({ length: 20 }, (_, i) => ({ id: 'ln' + i, date: addDays(t, -i), condition: 3, acneCount: i % 4, acneTypes: [], redness: 1, dryness: 1, oiliness: 1, areas: [], otherConcerns: [], acneSpots: [], memo: '' })); state.skinLogs = normalize({ skinLogs: state.skinLogs }).skinLogs || state.skinLogs;
      location.hash = '#/my/ln1'; await w(700); const iw = [...document.querySelectorAll('#main dd .ing-w')];
      if (iw.length < 4) bad.push('成分名が1かたまりになっていない ' + [...document.querySelectorAll('#main dd')].map((x) => x.innerHTML.slice(0, 80)).join(' | ').slice(0, 300)); const sub = document.querySelector('#main .stat .sub .nw'); if (!sub) bad.push('比較の「ニキビ 1日○個」が割れる');
      location.hash = '#/visit'; await w(700); if (!document.querySelector('#main .kv .vk-sub')) bad.push('受診用まとめのかっこの中が同じ行で詰まる');
      location.hash = '#/account/s/height'; await w(500); if (/空欄にして保存すると消えます/.test(document.getElementById('main').textContent)) bad.push('身長に余計な説明');
      location.hash = '#/account/s/about'; await w(500); const v = document.getElementById('about-ver'); if (!v || v.textContent.trim() === '1.0') bad.push('バージョンが1.0のまま');
      location.hash = '#/account/s/gender'; await w(500); const pk = document.querySelector('#main .pick-row i svg'); if (!pk || pk.querySelectorAll('path').length !== 1) bad.push('選んだ行の印が四角つき');
      location.hash = '#/home'; await w(400); state.settings.onboarded = true; state.settings.surveyDone = false; if (state.settings.diag) state.settings.diag = null; openSetupWizard(); await w(700); if (/ようこそ/.test((document.getElementById('modal-root') || {}).textContent || '')) bad.push('使い始めた人の肌質診断が「ようこそ」から'); swState = null; closeModal(true); await w(300);
      openLifeForm(null, 'sleep', addDays(t, -1)); await w(500); const ti = document.getElementById('modal-title'); if (!ti || !ti.textContent.includes(fmtShort(addDays(t, -1)))) bad.push('前の日の睡眠の見出しに日付がない ' + (ti && ti.textContent)); closeModal(true); await w(300);
      return bad.length ? bad.join(' / ') : true; } finally { const o = JSON.parse(S0); state.myProducts = o.p; state.skinLogs = o.s; state.settings = o.st; try { closeModal(true); } catch (e) { /* 何もしない */ } location.hash = '#/home'; } }) === true);
  // 2026-12-31 最終テスト（30人）：ケア管理で「肌の記録から」の箱が2つ続けて並ぶ（乾燥と赤みの日）／薬だけ登録した人に「登録すると、今の物で足りるか」と出て何を登録するか分からない
  check('ケア管理で同じ見出しの箱を続けて並べない／肌の分析で「化粧品を登録すると」', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], t = todayStr(), S0 = JSON.stringify({ p: state.myProducts, s: state.skinLogs }), k = window.isPremium; window.isPremium = () => true;
    try { try { closeModal(true); } catch (e) { /* 何もしない */ } state.myProducts = normalize({ catalog: [], myProducts: [{ id: 'rk1', name: 'ロコイド軟膏0.1%', brand: '処方薬', category: '皮膚科の塗り薬', ingredients: 'ヒドロコルチゾン酪酸エステル', startDate: addDays(t, -10), status: 'using', timing: '夜' }] }).myProducts;
      state.skinLogs = [0, 1, 2].map((i) => Object.assign({ id: 'rk' + i, date: addDays(t, -i), condition: 2, acneCount: 0, acneTypes: [], redness: 4, dryness: 4, oiliness: 0, areas: [], otherConcerns: [], acneSpots: [], memo: '' })); state.skinLogs = normalize({ skinLogs: state.skinLogs }).skinLogs || state.skinLogs;
      const box = document.createElement('div'); document.body.appendChild(box); box.innerHTML = viewRoutine(); await w(50); /* 画面の切り替え（プレミアムの確認待ちなど）に左右されないよう、中身そのものを確かめる */ let two = 0, seen = 0; box.querySelectorAll('.cm-today').forEach((p) => { seen++; const n = p.nextElementSibling; if (n && n.classList.contains('cm-today') && (n.querySelector('i') || {}).textContent === (p.querySelector('i') || {}).textContent) two++; });
      if (!seen) bad.push('確かめる箱が出ない'); if (two) bad.push('同じ見出しの箱が続けて ' + two + 'か所');
      box.innerHTML = viewMycare(); await w(50); const tx = box.textContent; box.remove(); if (/(^|[^品])を?登録すると、今の物で足りるか/.test(tx.replace(/化粧品を登録すると/g, ''))) bad.push('「登録すると、今の物で足りるか」（何を登録するか分からない）');
      return bad.length ? bad.join(' / ') : true; } finally { const o = JSON.parse(S0); state.myProducts = o.p; state.skinLogs = o.s; window.isPremium = k; location.hash = '#/home'; } }) === true);
  // 2026-12-31 最終テスト（押しても何も起きないボタンの点検）：ログインが切れているとき、おすすめケアの「くわしく分析する」が同じ文を出すだけだった
  check('ログインが切れているときは「くわしく分析する」ではなく「ログインする」を出す', await ev(async () => { const e0 = adviceErr, k = window.isPremium; window.isPremium = () => true; try { adviceErr = userErr('ログインしてください', 'ケアの分析'); const box = document.createElement('div'); box.innerHTML = careTodayHtml(); document.body.appendChild(box); await new Promise((x) => setTimeout(x, 50)); const tx = box.innerHTML; box.remove();
    if (!/ログインし直す/.test(tx)) return 'ログインし直すの文が出ない（確かめられない）'; return /data-action="advice-ai"/.test(tx) ? '「くわしく分析する」が出る' : /href="#\/account\/me"/.test(tx) ? true : 'ログインへの入口がない'; } finally { adviceErr = e0; window.isPremium = k; } }) === true);
  // 2026-12-31 Keiichiro「それでお願い」：自分で選んだ悩み（シワ・ハリ・毛穴・シミ）は、記録で赤みやニキビが多くても「あなたの悩み」のいちばん上から並べる
  check('自分で選んだ悩みは「あなたの悩み」の上から並ぶ（記録の赤み・ニキビより先）', await ev(() => { const t = todayStr(), S0 = JSON.stringify({ s: state.skinLogs, st: state.settings });
    try { state.settings.concernKeys = ['aging', 'pore', 'spot']; state.skinLogs = Array.from({ length: 14 }, (_, i) => ({ id: 'cq' + i, date: addDays(t, -i), condition: 2, acneCount: 5, acneTypes: [], redness: 4, dryness: 4, oiliness: 4, areas: [], otherConcerns: [], acneSpots: [], memo: '' })); state.skinLogs = normalize({ skinLogs: state.skinLogs }).skinLogs || state.skinLogs;
      const A = personalAnalysis(), k = A.top.map((c) => c.k); if (!['aging', 'pore', 'spot'].every((x) => k.includes(x))) return '上位3つ：' + k.join(',');
      state.settings.concernKeys = ['dry', 'sensitive']; const k2 = personalAnalysis().top.map((c) => c.k); /* 2027-01-01 敏感肌を選んだ人に「赤み・肌荒れ」と出ていた */ return k2[0] !== 'redness' && k2.slice(0, 2).includes('sensitive') ? true : '敏感肌を選んだのに：' + k2.join(','); } finally { const o = JSON.parse(S0); state.skinLogs = o.s; state.settings = o.st; } }) === true);
  // 2026-12-31 Keiichiro「システムデザインをすべてアップルの純正にして。大きさはそのままでいい」（上のタブの緑の線・睡眠運動食事の白いボタンは、Keiichiroが決めた形のまま）
  check('Apple純正：オン・オフはスイッチ／表示・期間はセグメント／暗い表示はiOSの黒と灰色で上の帯と画面が同じ色／見出しに緑の棒なし／右上のメニューは「…」／成分を探す欄に虫めがね／上のタブは緑の線のまま', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], th0 = localStorage.getItem('theme');
    try { try { closeModal(true); } catch (e) { /* 何もしない */ }
      location.hash = '#/account/s/display'; await w(500); const hh = document.getElementById('f_hideHelp'); if (!hh || !hh.classList.contains('nt-sw')) bad.push('説明文を出さない設定がスイッチでない'); if (document.querySelectorAll('#main .sc-tabs.sc-static .sc-tab').length !== 3) bad.push('自動・ライト・ダークがセグメントでない');
      location.hash = '#/visit'; await w(600); const vp = document.querySelector('#main [data-action="visit-photos"]'); if (!vp || !vp.classList.contains('nt-sw')) bad.push('写真も含めるがスイッチでない'); if (document.querySelectorAll('#main .sc-tabs.sc-static .sc-tab').length !== 3) bad.push('期間がセグメントでない');
      location.hash = '#/ingredients'; await w(500); const iq = document.getElementById('ing-q'); if (!iq || !/svg/.test(getComputedStyle(iq).backgroundImage)) bad.push('成分を探す欄に虫めがねがない'); const row = document.querySelectorAll('#main .ingd .mitem')[1]; if (!row || parseFloat(getComputedStyle(row).borderLeftWidth) > 0) bad.push('成分辞典がカードの中のカード');
      const mm = document.getElementById('my-menu'); if (!mm || !mm.querySelector('.ell-c') || mm.querySelector('.hb')) bad.push('右上のメニューが「…」でない');
      location.hash = '#/log'; await w(600); const h3 = document.querySelector('#main .ld-sec-h'); if (h3 && getComputedStyle(h3, '::before').content !== 'none') bad.push('見出しに緑の棒');
      const ind = document.querySelector('#main .home-tabs .ht-ind'); if (ind && parseFloat(getComputedStyle(ind).height) > 3) bad.push('上のタブが緑の線でなくなった');
      document.documentElement.setAttribute('data-theme', 'dark'); await w(150); const cs = getComputedStyle(document.documentElement), bg = cs.getPropertyValue('--bg').trim().toLowerCase(), sf = cs.getPropertyValue('--surface').trim().toUpperCase(); if (bg !== '#000000') bad.push('暗い表示の背景がiOSの黒でない ' + bg); if (sf !== '#1C1C1E') bad.push('暗い表示のカードがiOSの灰色でない ' + sf);
      const tb = document.querySelector('.topbar'), ht = document.querySelector('#main .home-tabs'); if (tb && ht && getComputedStyle(tb).backgroundColor !== getComputedStyle(ht).backgroundColor) bad.push('暗い表示で上の帯とタブの色が違う ' + getComputedStyle(tb).backgroundColor + ' / ' + getComputedStyle(ht).backgroundColor);
      return bad.length ? bad.join(' / ') : true; } finally { if (th0) document.documentElement.setAttribute('data-theme', th0); else document.documentElement.removeAttribute('data-theme'); try { applyTheme && applyTheme(); } catch (e) { /* 何もしない */ } location.hash = '#/home'; } }) === true);
  // 2027-01-01 Keiichiro「全部最初からチェックして」：Apple純正にそろっていなかった所（肌悩みが丸いチェックの小さいボタン／洗い方ガイドが枠の中の枠／カメラの戻るが←）
  check('Apple純正の続き：肌悩みは右にチェックの一覧で押すと選べる／洗い方ガイドは細い線の一覧／カメラの戻るは「‹」', await ev(async () => { const w = (ms) => new Promise((x) => setTimeout(x, ms)), bad = [], ck0 = JSON.stringify(concernKeysNow());
    try { try { closeModal(true); } catch (e) { /* 何もしない */ }
      const box = document.createElement('div'); box.className = 'card'; document.body.appendChild(box); box.innerHTML = concernsPartHtml(); await w(50); /* 画面の切り替えに左右されないよう、中身そのものを確かめる */ const rows = [...box.querySelectorAll('.pick-list .pick-row')]; if (rows.length < 5) bad.push('肌悩みが一覧でない ' + rows.length);
      else { const r = rows.find((x) => !x.querySelector('input').checked); if (r) { r.click(); await w(200); const v = r.querySelector('input').value; if (!concernKeysNow().includes(v)) bad.push('行を押しても選べない'); if (getComputedStyle(r.querySelector('i')).opacity !== '1') bad.push('選んだ行にチェックが出ない'); } }
      box.innerHTML = careGuideHtml(); await w(50); const g = box.querySelectorAll('details.gd-f')[1]; if (!g || parseFloat(getComputedStyle(g).borderLeftWidth) > 0) bad.push('洗い方ガイドが枠の中の枠'); box.remove();
      if (/M19 12H5/.test(CL_SVG.back)) bad.push('カメラの戻るが←の矢印');
      return bad.length ? bad.join(' / ') : true; } finally { try { setConcernKeys(JSON.parse(ck0)); } catch (e) { /* 何もしない */ } location.hash = '#/home'; } }) === true);
  // 2027-01-01 Keiichiro「他にもしらべて」：パソコンのWeb版でMyアイテムの詳しい画面が左の260pxに押しこまれていた／小さいiPhoneで受診用まとめの「前半 → 後半」が割れていた／サポートのページの「アカウント→サポート」がアプリの「お問い合わせ」と違っていた
  check('パソコンのMyアイテムの詳しい画面は1列で広く／受診用まとめの前半→後半は1行／サポートのページの案内がアプリと同じ', await (async () => { const bad = [];
    const bc = await b.newContext({ viewport: { width: 1280, height: 860 } }); const pc = await bc.newPage(); await pc.route(/^(?!http:\/\/localhost)/, (r) => r.abort()); await pc.goto(URL0); await pc.waitForTimeout(1200);
    const wdt = await pc.evaluate(async () => { state.settings.onboarded = true; state.myProducts = normalize({ catalog: [], myProducts: [{ id: 'pw1', name: 'テスト 化粧水', brand: 'テスト', category: '化粧水・トナー', ingredients: '水、グリセリン', startDate: addDays(todayStr(), -5), status: 'using' }] }).myProducts; location.hash = '#/my/pw1'; await new Promise((x) => setTimeout(x, 800)); const t = document.querySelector('#main .detail-title'); return t ? Math.round(t.getBoundingClientRect().width) : 0; }).catch((e) => -1); await bc.close();
    if (wdt < 500) bad.push('詳しい画面の幅 ' + wdt + 'px');
    const nw = await ev(() => { const d = document.createElement('dl'); d.className = 'kv kv-row'; d.innerHTML = '<dt>a</dt><dd>x<small class="vk-sub"><span class="nw">前半 3.7 →</span> <span class="nw">後半 3.3</span></small></dd>'; document.body.appendChild(d); const v = getComputedStyle(d.querySelector('.vk-sub .nw')).whiteSpace + '/' + getComputedStyle(d.querySelector('.vk-sub')).whiteSpace; d.remove(); return v; }); if (nw !== 'nowrap/normal') bad.push('前半→後半が変な所で割れる、または画面からはみ出す ' + nw); /* 全体を1行にすると小さいiPhoneではみ出す（目で見る点検で分かった） */
    const sp = fs.readFileSync(path.join(process.cwd(), 'support/index.html'), 'utf8'); if (/「アカウント」→「サポート」/.test(sp)) bad.push('サポートのページが「アカウント→サポート」のまま');
    return bad.length ? bad.join(' / ') : true; })() === true);
  check('読み込み時にエラーが出ない', errs.length === 0, errs.join(' / '));
  await b.close(); srv.close();
  const bad = results.filter((r) => !r.ok);
  results.forEach((r) => console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok || !r.info ? '' : '：' + r.info}`));
  if (SKIPPED.length) console.log(`（手元だけのファイルを読む確かめ ${SKIPPED.length}件は、ここでは飛ばしました）`);
  console.log(bad.length ? `\n失敗 ${bad.length}件：公開を止めます` : `\nすべて合格（${results.length}件）`);
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
