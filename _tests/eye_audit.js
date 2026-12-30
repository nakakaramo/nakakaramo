// 2026-12-25 目で見る点検を機械で手伝う：細い列での折り返し・文字の切れ・画面の外へのはみ出し・文字の重なり・文字と背景の色の差が小さい、を探す
// shots.js から EYE=1 のとき、写真を撮る代わりに呼ばれる（ページの中で動く関数の文字列）
module.exports = `(() => {
  const out = [], lum = (c) => { const m = c.match(/[\\d.]+/g); if (!m) return null; const [r, g, b] = m.slice(0, 3).map((v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] == null ? 1 : +m[3] }; };
  const bgOf = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { if (n.classList && n.classList.contains('sw-on') && n.dataset.swBg) { const l0 = lum(n.dataset.swBg); if (l0) return l0; } /* 2026-12-30 選んだボタンの後ろは、動く丸い板（data-sw-bg の色）。ボタン自身は透明なので、板の色で見る */ const cs = getComputedStyle(n); if (cs.backgroundImage && cs.backgroundImage !== 'none') return null; const l = lum(cs.backgroundColor); if (l && l.a > 0.85) return l; } return lum(getComputedStyle(document.body).backgroundColor) || { L: 1 }; };
  const fixedIn = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return n; } return null; };
  const hidden = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.1) return true; } return false; };
  const W = innerWidth, runs = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (t) => t.textContent.trim().length && !t.parentElement.closest('svg,script,style,noscript,#modal-ghost,.sr-only,[aria-hidden="true"],textarea,select,option,.ptr,.ptr2') ? 1 : 2 });
  for (let t; (t = tw.nextNode());) { const e = t.parentElement; const rg = document.createRange(); rg.selectNodeContents(t); const rs = [...rg.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5); if (!rs.length || hidden(e)) continue;
    let clip = false; for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (/(hidden|clip|auto|scroll)/.test(s.overflowY + s.overflowX)) { const nr = n.getBoundingClientRect(); if (!rs.some((r) => r.bottom > nr.top + 1 && r.top < nr.bottom - 1 && r.right > nr.left + 1 && r.left < nr.right - 1)) { clip = true; break; } } if (n.tagName === 'DETAILS' && !n.open && !(e.closest('summary') && e.closest('summary').parentElement === n)) { clip = true; break; } }
    if (clip) continue; runs.push({ t, e, rs, txt: t.textContent.trim().slice(0, 30) }); }
  const add = (k, txt, info) => out.push(k + '｜' + txt + (info ? '｜' + info : ''));
  for (const R of runs) {
    const cs = getComputedStyle(R.e), fs = parseFloat(cs.fontSize);
    // 1 細い列で何行にも折り返す（1行に2〜3文字しか入らない）
    const lines = new Set(R.rs.map((r) => Math.round(r.top))).size, maxW = Math.max(...R.rs.map((r) => r.width));
    if (lines >= 3 && R.t.textContent.trim().length >= 6 && maxW < fs * 4.2) add('細い列で折り返し', R.txt, lines + '行・幅' + Math.round(maxW));
    // 2 画面の横へはみ出す（横にスクロールする所は除く）
    const sc = (() => { for (let n = R.e; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1) return true; } return false; })();
    if (!sc && !fixedIn(R.e) && R.rs.some((r) => r.right > W + 1 || r.left < -1)) add('画面の横へはみ出す', R.txt);
    // 3 文字が箱で切れている（…にもなっていない）
    for (let n = R.e; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (/(hidden|clip)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 2 && s.textOverflow !== 'ellipsis' && s.webkitLineClamp === 'none' && !/(auto|scroll)/.test(s.overflowY) && n.clientWidth > 20) { const nr = n.getBoundingClientRect(); if (R.rs.some((r) => r.right > nr.right + 1 || r.left < nr.left - 1)) { add('文字が切れている', R.txt, (n.className || n.tagName).toString().slice(0, 30)); break; } } }
    // 4 色の差が小さくて読みにくい
    const fg = lum(cs.color), bg = bgOf(R.e); if (fg && bg && fg.a > 0.5) { const hi = Math.max(fg.L, bg.L), lo = Math.min(fg.L, bg.L), ratio = (hi + 0.05) / (lo + 0.05), big = fs >= 18.5 || (fs >= 14 && +cs.fontWeight >= 700); if (ratio < (big ? 2.2 : 2.8) && !R.e.closest('button:disabled,[disabled],.is-locked,input')) add('色の差が小さい', R.txt, ratio.toFixed(2)); }
  }
  // 6 入力欄の例（placeholder）が欄の幅に入りきらず切れている（12-27 実機：「ブランド名・商品名・バ」。iPhoneの字はテストの字より少し広いので8%多めに見る）
  { const cv = document.createElement('canvas').getContext('2d');
    for (const i of document.querySelectorAll('input[placeholder]:not([type=hidden]),textarea[placeholder]')) { const ph = i.getAttribute('placeholder'); if (!ph || i.value) continue; const r = i.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || getComputedStyle(i).visibility === 'hidden') continue;
      const s = getComputedStyle(i); cv.font = s.fontStyle + ' ' + s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; const avail = i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      if (i.tagName === 'INPUT' && cv.measureText(ph).width * 1.08 > avail + 1) add('文字が切れている', ph.slice(0, 30), '入力欄の例・幅' + Math.round(avail)); } }
  // 5 文字どうしが重なる（固定の帯・バーと流れる中身の重なりは除く）
  const vis = runs.filter((R) => R.rs[0].bottom > 0 && R.rs[0].top < innerHeight * 4).slice(0, 600);
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { const A = vis[i], B = vis[j]; if (A.e === B.e || A.e.contains(B.e) || B.e.contains(A.e)) continue; if (fixedIn(A.e) !== fixedIn(B.e)) continue;
    let hit = false; for (const a of A.rs) { for (const b of B.rs) { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 2 && y > Math.min(a.height, b.height) * 0.45) { hit = true; break; } } if (hit) break; }
    if (hit) add('文字が重なる', A.txt + ' ／ ' + B.txt); }
  return out;
})()`;
