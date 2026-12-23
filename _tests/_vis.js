// 2026-12-24 目で見る点検：アプリ版（明るい・暗い）で、主なシートと画面を撮る
const {chromium}=require('playwright');const http=require('http'),fs=require('fs');
(async()=>{const srv=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(fs.readFileSync(process.argv[2]));}).listen(0);
const b=await chromium.launch();
for(const dark of [0,1]){const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,colorScheme:dark?'dark':'light'});const p=await c.newPage();
await p.addInitScript(()=>{const o={addListener(){return{remove(){}}}};window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',Plugins:{NKDevice:o,NKStore:o}};});
await p.route(/^(?!http:\/\/localhost)/,r=>r.abort());await p.goto('http://localhost:'+srv.address().port+'/');await p.waitForTimeout(1200);
const shots=[['home',"location.hash='#/home'"],['sleep',"location.hash='#/home';render();setTimeout(()=>{[...document.querySelectorAll('#main button')].find(b=>b.textContent.trim()==='睡眠').click()},300)"],['meal',"location.hash='#/home';render();setTimeout(()=>{[...document.querySelectorAll('#main button')].find(b=>b.textContent.trim()==='食事').click()},300)"],['add',"location.hash='#/my';render();setTimeout(()=>openAddSheet('my'),300)"],['gender',"location.hash='#/account';render();setTimeout(()=>{[...document.querySelectorAll('#main button,#main [role=button],#main a')].find(b=>/性別/.test(b.textContent)).click()},400)"],['confirm',"location.hash='#/home';render();setTimeout(()=>{confirmDialog&&confirmDialog('テストの確認です。よろしいですか？')},300)"]];
for(const [n,js] of shots){await p.evaluate(()=>{try{closeModal(true)}catch(e){};window.isPremium=()=>true;state.settings.onboarded=true;state.settings.permAsked2=true;document.querySelectorAll('.tw-ov,.hap-ov').forEach(x=>x.remove());document.getElementById('confirm-root')&&(document.getElementById('confirm-root').innerHTML='')});await p.waitForTimeout(300);
 await p.evaluate(js).catch(e=>console.log(n,e.message));await p.waitForTimeout(1300);await p.screenshot({path:`${process.argv[3]}/${dark?'d':'l'}_${n}.png`});}
await c.close();}
await b.close();srv.close();})();
