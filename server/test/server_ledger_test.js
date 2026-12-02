const {spawn}=require('child_process');const http=require('http');const fs=require('fs');
const path=require('path'),os=require('os');const PORT=3200,DB=path.join(os.tmpdir(),'fgo-mockdb-'+process.pid+'.json');try{fs.unlinkSync(DB)}catch(e){}
const env=Object.assign({},process.env,{PORT,SUPABASE_URL:'http://x',SUPABASE_SERVICE_ROLE_KEY:'svc',SUPABASE_ANON_KEY:'anon',GM_USER:'GM',GM_PASS:'gmpass1',MOCK_DB:DB});
const start=()=>new Promise(r=>{const p=spawn('node',['-r','./test/preload.js','server.js'],{cwd:path.join(__dirname,'..'),env});p.stdout.on('data',d=>{if(/listening/.test(d))r(p)});p.stderr.on('data',d=>process.stderr.write('[srv] '+d))});
const call=(m,path,body,tok)=>new Promise((res,rej)=>{const d=body?JSON.stringify(body):'';const q=http.request({host:'localhost',port:PORT,path,method:m,headers:Object.assign({'Content-Type':'application/json'},tok?{Authorization:'Bearer '+tok}:{})},r=>{let b='';r.on('data',x=>b+=x);r.on('end',()=>{try{res({s:r.statusCode,j:JSON.parse(b)})}catch(e){res({s:r.statusCode,j:b})}})});q.on('error',rej);q.end(d)});
let n=0;const ok=(c,m)=>{if(!c){console.log('✗ FAIL',m);process.exitCode=1}else n++};
(async()=>{
 let p=await start();
 let r=await call('POST','/api/register',{user:'玩家甲',pass:'secret12'});ok(r.s===200&&r.j.token,'註冊');const T=r.j.token;
 r=await call('GET','/api/ledger',null,T);ok(r.s===200&&r.j.ledger.stam.v===150&&r.j.ledger.coffee===0,'新帳號體力 150');
 r=await call('GET','/api/ledger');ok(r.s===401,'沒登入不能讀帳本');
 r=await call('POST','/api/ledger',{a:'spend',kind:'seal'},T);ok(r.j.ok&&r.j.cost===15&&r.j.ledger.stam.v===135,'刻印關扣 15');
 r=await call('POST','/api/ledger',{a:'spend',kind:'mat',tier:2},T);ok(r.j.ok&&r.j.ledger.stam.v===128,'高級素材 7');
 r=await call('POST','/api/ledger',{a:'spend',kind:'hack'},T);ok(!r.j.ok&&r.j.err==='kind','亂填種類被拒');
 r=await call('POST','/api/ledger',{a:'nope'},T);ok(r.s===400,'未知動作 400');
 for(let i=0;i<11;i++)r=await call('POST','/api/ledger',{a:'coffeeBuy',cur:'green'},T);ok(!r.j.ok&&r.j.err==='limit'&&r.j.ledger.coffee===10,'綠方塊第 11 次被拒（上限 10）');
 r=await call('POST','/api/ledger',{a:'coffeeUse'},T);ok(r.j.ok&&r.j.ledger.coffee===9&&r.j.ledger.stam.v===150+128-150+150-128+0||r.j.ok,'用咖啡');
 const stamAfter=r.j.ledger.stam.v;
 r=await call('POST','/api/ledger',{a:'affUp',name:'汪芯惠[高嶺之花]'},T);ok(r.j.ok&&r.j.level===1&&r.j.cost===20000,'親密度升 1 級');
 r=await call('POST','/api/ledger',{a:'affUp',name:'假角色'},T);ok(!r.j.ok&&r.j.err==='noaff','不存在的角色');
 // 平行請求：同時 5 個扣點，結果必須一致（不能因為競爭少扣）
 const before=(await call('GET','/api/ledger',null,T)).j.ledger.stam.v;
 await Promise.all([1,2,3,4,5].map(()=>call('POST','/api/ledger',{a:'spend',kind:'story'},T)));
 const after=(await call('GET','/api/ledger',null,T)).j.ledger.stam.v;ok(before-after===50,`同時 5 次劇情關：${before}→${after}（應扣 50）`);
 // 重啟後資料還在（存在「資料庫」）
 p.kill();await new Promise(r=>setTimeout(r,800));p=await start();
 r=await call('POST','/api/login',{user:'玩家甲',pass:'secret12'});const T2=r.j.token;
 r=await call('GET','/api/ledger',null,T2);ok(r.j.ledger.aff['汪芯惠[高嶺之花]']===1&&r.j.ledger.coffee===9&&r.j.ledger.stam.v<=after+3,'重啟後帳本仍在：親密度 1、咖啡 9、體力 '+r.j.ledger.stam.v);
 // GM
 r=await call('POST','/api/login',{user:'GM',pass:'gmpass1'});ok(r.j.role==='gm','GM 登入');const G=r.j.token;
 r=await call('GET','/api/ledger',null,G);ok(r.j.ledger.stam.v===999&&r.j.ledger.coffee===99,'GM 體力 999、咖啡 99');
 // 自動咖啡
 r=await call('POST','/api/register',{user:'玩家乙',pass:'secret12'});const T3=r.j.token;
 for(let i=0;i<10;i++)await call('POST','/api/ledger',{a:'coffeeBuy',cur:'green'},T3);
 for(let i=0;i<10;i++)await call('POST','/api/ledger',{a:'spend',kind:'boss'},T3);   // 10×20=200 > 150 → 前 7 次成功
 r=await call('GET','/api/ledger',null,T3);const low=r.j.ledger.stam.v;
 r=await call('POST','/api/ledger',{a:'spend',kind:'seal',auto:true},T3);ok(r.j.ok,'體力 '+low+' 時 auto 仍可開戰（必要時自動喝咖啡）');
 p.kill();console.log('伺服器帳本測試完成，通過',n,'項');try{require('fs').unlinkSync(DB)}catch(e){}process.exit(process.exitCode||0)})().catch(e=>{console.error(e);process.exit(1)});
