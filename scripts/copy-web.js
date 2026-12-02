// ナカカラモ iPhoneアプリ：ウェブ版（nakakaramo リポジトリ）のファイルを www/ に写す
// 使い方：WEB_SRC=../nakakaramo npm run copy
// ・アプリ版は広告を読み込まない（<head> の広告の読み込みを外す）
// ・サービスワーカー（sw.js）はアプリでは使わないので写さない
const fs = require('fs'), path = require('path');
const SRC = path.resolve(process.env.WEB_SRC || path.join(__dirname, '..', '..', 'nakakaramo'));
const OUT = path.join(__dirname, '..', 'www');
const FILES = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-512-maskable.png', 'fooddb.json', 'popular.json', 'partners.json', 'face3d.json'];
const DIRS = ['pharmacy'];
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
for (const f of FILES) { const p = path.join(SRC, f); if (fs.existsSync(p)) fs.copyFileSync(p, path.join(OUT, f)); else console.warn('見つからない：' + f); }
for (const d of DIRS) { const p = path.join(SRC, d); if (fs.existsSync(p)) fs.cpSync(p, path.join(OUT, d), { recursive: true }); }
let html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const before = html.length;
html = html.replace(/<script[^>]*pagead2\.googlesyndication\.com[^>]*><\/script>\s*/g, '');
if (html.length === before) console.warn('広告の読み込みが見つかりませんでした（すでに外れている？）');
// 2026-12-03 画面の大きさ（Safariの「ぁあ 125%」と同じ。ただしページの幅は320pxより狭くしない＝小さいiPhone・iPadで窮屈にしない）：表示幅の設定の直後に、それを書き換える小さな処理を入れる。
// アプリ側（MainViewController）からも同じ処理を入れているが、インストール直後の初回起動でページの読み込みが先に始まると
// 間に合わずに100%で表示されることがあったため、ページ自身の先頭で必ず動くようにする（ウェブ版のファイルは変えない）
const ZOOM = 1.25;
const zoomTag = `<script>(function(){var Z=${ZOOM},m=document.querySelector('meta[name=viewport]');if(!m||m.dataset.nkZoom)return;Z=Math.min(Z,screen.width/320);if(Z<=1.001){m.dataset.nkZoom='1';return;}var w=Math.round(screen.width/Z),s=screen.width/w;var r=(m.getAttribute('content')||'').split(',').map(function(x){return x.trim();}).filter(function(x){return x&&!/^(width|initial-scale|minimum-scale|maximum-scale)\s*=/.test(x);});m.setAttribute('content',['width='+w,'initial-scale='+s,'minimum-scale='+s,'maximum-scale='+s].concat(r).join(', '));m.dataset.nkZoom='1';})();</script>`;
const vp = /(<meta name="viewport"[^>]*>)/;
if (!vp.test(html)) throw new Error('index.html に表示幅の設定（meta viewport）が見つかりません');
html = html.replace(vp, '$1\n' + zoomTag);
if (!/const IS_APP = /.test(html)) throw new Error('index.html が古い：アプリ版の判定（IS_APP）がありません');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('www/ に写しました：' + SRC);
