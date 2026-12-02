/* 禮物箱＋官方派發的 API 測試（假 Supabase，不連網路）：node test/server_gift_test.js */
const {spawn}=require('child_process');const http=require('http');const path=require('path'),os=require('os'),fs=require('fs');
const PORT=3210,DB=path.join(os.tmpdir(),'fgo-gift-'+process.pid+'.json'),AT='admin-secret-123';
const env=Object.assign({},process.env,{PORT,SUPABASE_URL:'http://x',SUPABASE_SERVICE_ROLE_KEY:'svc',SUPABASE_ANON_KEY:'anon',GM_USER:'GM',GM_PASS:'gmpass1',MOCK_DB:DB,ADMIN_TOKEN:AT});
const start=e=>new Promise(r=>{const p=spawn('node',['-r','./test/preload.js','server.js'],{cwd:path.join(__dirname,'..'),env:Object.assign({},env,e||{})});p.stdout.on('data',d=>{if(/listening/.test(d))r(p)});p.stderr.on('data',d=>process.stderr.write('[srv] '+d))});
const call=(m,p,body,tok)=>new Promise((res,rej)=>{const d=body?JSON.stringify(body):'';const q=http.request({host:'localhost',port:PORT,path:p,method:m,headers:Object.assign({'Content-Type':'application/json'},tok?{Authorization:'Bearer '+tok}:{})},r=>{let b='';r.on('data',x=>b+=x);r.on('end',()=>{try{res({s:r.statusCode,j:JSON.parse(b)})}catch(e){res({s:r.statusCode,j:b})}})});q.on('error',rej);q.end(d)});
const adm=(m,p,b)=>call(m,p,b,AT);const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let n=0,fails=0;const ok=(c,m)=>{if(!c){console.log('✗ FAIL',m);fails++}else n++};
(async()=>{
 let srv=await start();
 const reg=async u=>(await call('POST','/api/register',{user:u,pass:'secret12'})).j.token;
 const A=await reg('甲玩家'),B=await reg('乙玩家');
 // 1. 管理金鑰
 let r=await call('POST','/api/admin/gift',{to:'all',title:'x',items:[{t:'coffee',n:1}]});ok(r.s===401,'沒帶金鑰 → 401');
 r=await call('POST','/api/admin/gift',{to:'all',title:'x',items:[{t:'coffee',n:1}]},'wrong');ok(r.s===401,'金鑰錯誤 → 401');
 r=await call('POST','/api/admin/gift',{to:'all',title:'x',items:[{t:'coffee',n:1}]},A);ok(r.s===401,'玩家的登入憑證不能當管理金鑰');
 // 2. 驗證打錯字
 for(const [bad,why] of [[[{t:'cur',k:'bitcoin',n:5}],'不認識的貨幣'],[[{t:'char',k:'不存在[常駐池]'}],'不存在的角色'],[[{t:'seal',k:'神印'}],'不認識的刻印'],[[{t:'cur',k:'stone',n:0}],'數量 0'],[[{t:'cur',k:'stone',n:1000000}],'超過 999999'],[[{t:'coffee',n:100}],'咖啡 100'],[[],'空'],[[{t:'hack'}],'未知類型']]){
   r=await adm('POST','/api/admin/gift',{to:'all',title:'測試',items:bad});ok(r.s===400,'拒絕：'+why+'（'+(r.j.error||'')+'）')}
 r=await adm('POST','/api/admin/gift',{to:'all',title:'',items:[{t:'coffee',n:1}]});ok(r.s===400,'拒絕：沒有標題');
 // 3. 派發給指定玩家（含不存在的帳號）
 r=await adm('POST','/api/admin/gift',{to:['甲玩家','路人不存在'],title:'補償：魔法石 30',body:'謝謝你的耐心！',items:[{t:'cur',k:'stone',n:30},{t:'coffee',n:3},{t:'stam',n:50},{t:'char',k:'羅晟原[常駐池]'},{t:'seal',k:'孤印',n:2}]});
 ok(r.s===200&&r.j.created===1&&r.j.missing[0]==='路人不存在','派發給指定玩家：成功 1、找不到 '+JSON.stringify(r.j.missing));const batch1=r.j.batch;
 let ga=(await call('GET','/api/gifts',null,A)).j,gb=(await call('GET','/api/gifts',null,B)).j;
 ok(ga.gifts.length===1&&ga.unread===1&&ga.gifts[0].state==='new','甲收到 1 份，狀態 new');ok(gb.gifts.length===0,'乙沒有收到別人的禮物');
 ok(ga.gifts[0].client.length===3&&ga.gifts[0].items.length===5,'client 類物品 3 項（貨幣、角色、刻印），帳本類 2 項由伺服器入帳');
 // 4. 領取：帳本類直接入帳
 const led0=(await call('GET','/api/ledger',null,A)).j.ledger;
 const gid=ga.gifts[0].id;r=await call('POST','/api/gifts/claim',{id:gid},A);
 ok(r.j.ok&&r.j.claims.length===1&&r.j.claims[0].client.length===3,'領取成功，回傳要由遊戲端入帳的 3 項');
 ok(r.j.ledger.coffee===led0.coffee+3&&r.j.ledger.stam.v===Math.min(999,led0.stam.v+50),'咖啡 +3、體力 +50 已由伺服器入帳（體力 '+led0.stam.v+'→'+r.j.ledger.stam.v+'）');
 r=await call('POST','/api/gifts/claim',{id:gid},A);ok(!r.j.ok&&r.j.failed[0].err==='claimed','重複領取被擋（claimed）');
 r=await call('POST','/api/gifts/claim',{id:gid},B);ok(!r.j.ok&&r.j.failed[0].err==='notfound','別人的禮物領不到（notfound）');
 // 5. pending → ack → done
 ga=(await call('GET','/api/gifts',null,A)).j;ok(ga.gifts[0].state==='pending'&&ga.gifts[0].client.length===3,'領取後尚未確認入帳：state=pending（斷線可補發）');
 await call('POST','/api/gifts/ack',{ids:[gid]},A);ga=(await call('GET','/api/gifts',null,A)).j;ok(ga.gifts[0].state==='done'&&ga.unread===0,'ack 後：state=done，未讀 0');
 // 6. 重複領取：同時 6 個請求，只能成功 1 次
 r=await adm('POST','/api/admin/gift',{to:'乙玩家',title:'搶領測試',items:[{t:'coffee',n:5}]});const gid2=(await call('GET','/api/gifts',null,B)).j.gifts[0].id;
 const par=await Promise.all([1,2,3,4,5,6].map(()=>call('POST','/api/gifts/claim',{id:gid2},B)));
 ok(par.filter(x=>x.j.ok).length===1,'同時 6 次領取只成功 1 次');ok((await call('GET','/api/ledger',null,B)).j.ledger.coffee===5,'咖啡只入帳 5 杯（沒有重複）');
 // 7. 全體廣播：現有玩家看得到；之後註冊的看不到（includeNew=false）
 r=await adm('POST','/api/admin/gift',{to:'all',title:'維護補償',body:'全體',items:[{t:'cur',k:'stone',n:10}]});ok(r.j.ok&&r.j.created===1,'廣播 1 筆');
 const C=await reg('丙新人');ga=(await call('GET','/api/gifts',null,A)).j;const gc=(await call('GET','/api/gifts',null,C)).j;
 ok(ga.gifts.some(g=>g.title==='維護補償'),'既有玩家收到全體禮物');ok(!gc.gifts.some(g=>g.title==='維護補償'),'之後才註冊的玩家收不到（includeNew=false）');
 r=await adm('POST','/api/admin/gift',{to:'all',title:'歡迎禮',items:[{t:'cur',k:'stone',n:5}],includeNew:true});
 const D=await reg('丁更新人');ok((await call('GET','/api/gifts',null,D)).j.gifts.some(g=>g.title==='歡迎禮'),'includeNew=true：之後註冊的也收得到');
 // 8. 全部領取
 const all=(await call('GET','/api/gifts',null,A)).j.gifts.filter(g=>g.state==='new').length;r=await call('POST','/api/gifts/claim',{all:true},A);ok(r.j.claims.length===all&&all>=2,'全部領取：一次領了 '+r.j.claims.length+' 份');
 r=await call('POST','/api/gifts/claim',{all:true},A);ok(r.j.claims.length===0,'再按一次：沒有可領的');
 // 9. 過期
 r=await adm('POST','/api/admin/gift',{to:'乙玩家',title:'限時',items:[{t:'coffee',n:1}],expireDays:0.00001});const gid3=(await call('GET','/api/gifts',null,B)).j.gifts.find(g=>g.title==='限時').id;
 await sleep(1300);r=await call('POST','/api/gifts/claim',{id:gid3},B);ok(!r.j.ok&&r.j.failed[0].err==='expired','過期的禮物領不到');ok(!(await call('GET','/api/gifts',null,B)).j.gifts.some(g=>g.title==='限時'),'過期未領的禮物從禮物箱消失');
 // 10. 咖啡超過持有上限 → 溢出的部分回報 lost
 await adm('POST','/api/admin/gift',{to:'丙新人',title:'咖啡雨',items:[{t:'coffee',n:99}]});
 for(let i=0;i<11;i++)await adm('POST','/api/admin/gift',{to:'丙新人',title:'咖啡雨'+i,items:[{t:'coffee',n:99}]});
 r=await call('POST','/api/gifts/claim',{all:true},C);const lostSum=r.j.claims.reduce((s,c)=>s+c.lost.reduce((a,b)=>a+b.n,0),0);ok(r.j.ledger.coffee===999&&lostSum===12*99-999,'咖啡 12×99 超過持有上限 999：持有 '+r.j.ledger.coffee+'，捨棄 '+lostSum);
 // 11. 管理端：列表與撤回
 r=await adm('GET','/api/admin/gifts?limit=50');ok(r.s===200&&r.j.gifts.length>5,'管理列表');const g1=r.j.gifts.find(g=>g.batch===batch1);ok(g1&&g1.to==='甲玩家'&&g1.claimed===1&&g1.applied===1,'管理列表：甲玩家的補償已領取 1／入帳 1');
 r=await adm('POST','/api/admin/gift',{to:['乙玩家'],title:'要撤回',items:[{t:'coffee',n:1}]});const b2=r.j.batch;
 r=await adm('POST','/api/admin/gift/revoke',{batch:b2});ok(r.j.ok,'撤回');ok(!(await call('GET','/api/gifts',null,B)).j.gifts.some(g=>g.title==='要撤回'),'撤回後玩家的禮物箱看不到');
 // 12. 重啟後禮物與領取紀錄仍在（資料庫）；沒設金鑰時管理功能關閉
 srv.kill();await sleep(700);srv=await start({ADMIN_TOKEN:''});
 const A2=(await call('POST','/api/login',{user:'甲玩家',pass:'secret12'})).j.token;const gg=(await call('GET','/api/gifts',null,A2)).j;ok(gg.gifts.some(g=>g.id===gid&&g.state==='done'),'重啟後領取紀錄仍在');
 r=await call('POST','/api/admin/gift',{to:'all',title:'x',items:[{t:'coffee',n:1}]},'anything');ok(r.s===503,'沒設定 ADMIN_TOKEN：管理功能關閉（503）');
 srv.kill();try{fs.unlinkSync(DB)}catch(e){}console.log(`禮物箱伺服器測試：通過 ${n} 項，失敗 ${fails} 項`);process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
