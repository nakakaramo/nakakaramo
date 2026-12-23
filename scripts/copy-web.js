// ナカカラモ iPhoneアプリ：ウェブ版（nakakaramo リポジトリ）のファイルを www/ に写す
// 使い方：WEB_SRC=../nakakaramo npm run copy
// ・アプリ版は広告を読み込まない（<head> の広告の読み込みを外す）
// ・サービスワーカー（sw.js）はアプリでは使わないので写さない
const fs = require('fs'), path = require('path');
const SRC = path.resolve(process.env.WEB_SRC || path.join(__dirname, '..', '..', 'nakakaramo'));
const OUT = path.join(__dirname, '..', 'www');
const FILES = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-512-maskable.png', 'fooddb.json', 'popular.json', 'partners.json', 'face3d.json'];
const DIRS = ['pharmacy', 'vendor', 'dish']; // dish：献立の料理の写真（2026-12-11） // 2026-12-11 vendor：ログイン・3Dの部品（外のサイトから読まない）
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
for (const f of FILES) { const p = path.join(SRC, f); if (fs.existsSync(p)) fs.copyFileSync(p, path.join(OUT, f)); else console.warn('見つからない：' + f); }
for (const d of DIRS) { const p = path.join(SRC, d); if (fs.existsSync(p)) fs.cpSync(p, path.join(OUT, d), { recursive: true }); }
let html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const before = html.length;
html = html.replace(/<script[^>]*pagead2\.googlesyndication\.com[^>]*><\/script>\s*/g, '');
if (html.length === before) console.warn('広告の読み込みが見つかりませんでした（すでに外れている？）');
// 2026-12-03 画面の大きさ（Safari 125%）は、アプリ側（MainViewController の pageZoom）で行う。
// ページの表示幅（meta viewport）を書き換えるやり方は、スクロール中に固定の帯やタブがずれるので使わない（ページはウェブ版のまま）

if (!/const IS_APP = /.test(html)) throw new Error('index.html が古い：アプリ版の判定（IS_APP）がありません');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('www/ に写しました：' + SRC);
// 2026-12-23 自動で送る仕組み（.github/workflows/ios-upload.yml）が、同じウェブ版を使えるように、写した版の番号を残す
try { const c = require('child_process').execSync('git rev-parse HEAD', { cwd: SRC }).toString().trim(); if (/^[0-9a-f]{40}$/.test(c) && !process.env.GITHUB_ACTIONS) fs.writeFileSync(path.join(__dirname, '..', 'web-commit.txt'), c + '\n'); } catch (e) { /* git がないときは何もしない */ }
