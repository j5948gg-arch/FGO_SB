const assert=require('assert');const {make}=require('../ledger.js');
const T0=Date.UTC(2026,10,25,16,0,0);   // 2026-11-26 00:00 (UTC+8) 週四
const cfg={aff:{'汪芯惠':{title:'高嶺之花',costs:[20000,30000,40000,60000,80000,100000,120000,150000,180000,220000]}}};
const L=make(cfg);let n=0;const ok=(c,m)=>{assert(c,m);n++};
let l=L.fresh(T0);ok(l.stam.v===150,'初始 150');
// 扣點
let r=L.spend(l,'mat',0,T0);ok(r.ok&&r.cost===3&&l.stam.v===147,'初級 3');
r=L.spend(l,'mat',1,T0);ok(r.cost===5&&l.stam.v===142,'中級 5');r=L.spend(l,'mat',2,T0);ok(r.cost===7&&l.stam.v===135,'高級 7');
for(const [k,c] of [['story',10],['ext',10],['boss',20],['seal',15]]){const b=l.stam.v;r=L.spend(l,k,0,T0);ok(r.cost===c&&l.stam.v===b-c,k)}
r=L.spend(l,'tut',0,T0);ok(r.ok&&r.cost===0,'教學 0');r=L.spend(l,'hack',0,T0);ok(!r.ok&&r.err==='kind','未知種類被拒');
// 回復
l=L.fresh(T0);l.stam={v:100,t:T0};L.roll(l,T0+65e3);ok(l.stam.v===101,'65 秒+1');ok(l.stam.t===T0+60e3,'餘數保留');
l.stam={v:100,t:T0};L.roll(l,T0+10*60e3);ok(l.stam.v===110,'10 分鐘+10');
l.stam={v:140,t:T0};L.roll(l,T0+3600e3);ok(l.stam.v===150,'回滿');
l=L.fresh(T0);L.spend(l,'mat',0,T0);ok(l.stam.t===T0,'從滿格扣：從此刻計時');
l.stam={v:10,t:T0+1e9};L.roll(l,T0);ok(l.stam.v===10&&l.stam.t===T0,'時鐘回調不暴增');
// 不足
l=L.fresh(T0);l.stam.v=2;r=L.spend(l,'mat',0,T0);ok(!r.ok&&r.err==='stam'&&r.need===3&&l.stam.v===2,'不足不扣');
// 咖啡兌換：每週上限
l=L.fresh(T0);let g=0;for(let i=0;i<12;i++){r=L.coffeeBuy(l,'green',T0);if(r.ok)g++;else{ok(r.err==='limit','limit');break}}ok(g===10&&l.coffee===10,'綠 10 次');
g=0;for(let i=0;i<4;i++){r=L.coffeeBuy(l,'honor',T0);if(r.ok)g++}ok(g===2&&l.coffee===12,'榮譽 2 次');
r=L.coffeeBuy(l,'gold',T0);ok(!r.ok&&r.err==='cur','不認識的貨幣');
// 下週一重置：T0 是週四；下週一 00:00(+8)=T0+4天
L.roll(l,T0+4*864e5-1);ok(l.wk.c.green===10,'週日 23:59 還沒重置');L.roll(l,T0+4*864e5);ok((l.wk.c.green||0)===0,'週一 00:00 重置');
// 持有上限
l=L.fresh(T0);l.coffee=999;r=L.coffeeBuy(l,'green',T0);ok(!r.ok&&r.err==='hold','持有 999 不可再買');
// 用咖啡
l=L.fresh(T0);l.stam.v=10;l.coffee=3;r=L.coffeeUse(l,T0);ok(r.ok&&l.stam.v===160&&l.coffee===2,'溢出到 160');
l.stam.v=900;r=L.coffeeUse(l,T0);ok(l.stam.v===999,'上限 999');r=L.coffeeUse(l,T0);ok(!r.ok&&r.err==='full'&&l.coffee===1,'滿 999 不消耗');
l.coffee=0;l.stam.v=1;r=L.coffeeUse(l,T0);ok(!r.ok&&r.err==='none','沒咖啡');
// 自動咖啡：每日 5 次
l=L.fresh(T0);l.coffee=10;l.stam.v=0;let used=0;
for(let i=0;i<8;i++){l.stam.v=0;r=L.spend(l,'seal',0,T0,{auto:true});if(r.ok&&r.auto)used++;else{ok(r.err==='stam','第 6 次起失敗');break}}
ok(used===5&&l.coffee===5&&l.ac.n===5,'一天自動 5 次，咖啡剩 5');
r=L.spend(l,'seal',0,T0,{auto:false});ok(!r.ok,'沒開自動不會用咖啡');
L.roll(l,T0+864e5);ok(l.ac.n===0,'隔天自動次數歸零');l.stam.v=0;r=L.spend(l,'seal',0,T0+864e5,{auto:true});ok(r.ok&&r.auto&&l.ac.n===1,'隔天又能自動');
l=L.fresh(T0);l.coffee=0;l.stam.v=0;r=L.spend(l,'seal',0,T0,{auto:true});ok(!r.ok,'沒咖啡就不能自動');
// 親密度
l=L.fresh(T0);let tot=0;for(let i=0;i<10;i++){r=L.affUp(l,'汪芯惠',T0);ok(r.ok&&r.level===i+1,'升 '+(i+1));tot+=r.cost}ok(tot===1000000,'總計 1,000,000 白方塊');
ok(L.affMax(l,'汪芯惠'),'滿級');r=L.affUp(l,'汪芯惠',T0);ok(!r.ok&&r.err==='max','不能超過滿級');r=L.affUp(l,'路人',T0);ok(!r.ok&&r.err==='noaff','沒有親密度的角色');
// 壞資料不崩潰
l={stam:{v:'abc'},coffee:-5,wk:5,ac:null,aff:[]};L.roll(l,T0);ok(l.stam.v>=0&&l.coffee===0&&l.aff&&!Array.isArray(l.aff),'壞資料被整理');
// 快照不改原物件
l=L.fresh(T0);l.stam={v:100,t:T0};const s=L.snap(l,T0+130e3);ok(s.v===102&&l.stam.v===100,'snap 不修改');ok(s.next>0&&s.full>0,'倒數');
console.log('ledger 單元測試通過：',n,'項斷言');
/* ===== 每日登入 ===== */
{const L2=make({});let ok2=(c,m)=>{assert(c,m);n++};
 // 2026-11-23 週一 00:00（UTC+8）＝ 2026-11-22 16:00 UTC
 const MON=Date.UTC(2026,10,22,16,0,0),D=864e5;
 let l=L2.fresh(MON);
 const names=['色慾','憤怒','暴食','忌妒','怠惰','傲慢','貪婪'];
 for(let i=0;i<7;i++){const p=L2.loginPreview(L2.fresh(MON+i*D),MON+i*D);ok2(p.attr===names[i]&&p.weekday===i,`星期${i+1}（${i}）主題屬性＝${names[i]}`)}
 let r=L2.loginClaim(l,MON);ok2(r.ok&&r.streak===1&&r.day===1&&r.attr==='色慾','週一第 1 天：色慾');
 ok2(r.items.length===4&&r.items.slice(0,3).every((x,g)=>x.t==='mat'&&x.k==='色慾'&&x.g===g&&x.n===5),'週間素材：色慾 銅・銀・金各 5');
 ok2(r.items[3].t==='cur'&&r.items[3].k==='green'&&r.items[3].n===100,'第 1 天連續獎勵：綠方塊 100');
 r=L2.loginClaim(l,MON+3600e3);ok2(!r.ok&&r.err==='done','同一天不能重複領');ok2(L2.loginPreview(l,MON+7200e3).claimed,'預覽顯示已領取');
 const expect=[['green',100],['white',100],['green',200],['letter',1],['ticket',10],['gold',20],['stone',10]];
 const seen=[];for(let d=1;d<=14;d++){const t=MON+d*D;r=L2.loginClaim(l,t);ok2(r.ok&&r.streak===d+1,`連續第 ${d+1} 天`);const st=r.items.find(x=>x.t==='cur');seen.push([st.k,st.n]);if(d<7)ok2(r.attr===names[d%7],'主題屬性隨星期變化：'+r.attr)}
 for(let d=0;d<14;d++)ok2(seen[d][0]===expect[(d+1)%7][0]&&seen[d][1]===expect[(d+1)%7][1],`第 ${d+2} 天獎勵循環：${seen[d].join(' ')}`);
 // 中斷一天 → 重新從第 1 天
 l=L2.fresh(MON);L2.loginClaim(l,MON);L2.loginClaim(l,MON+D);r=L2.loginClaim(l,MON+3*D);ok2(r.ok&&r.streak===1&&r.day===1,'中斷一天後，連續天數重設為第 1 天');
 // 換日邊界（UTC+8 的 00:00）
 l=L2.fresh(MON);L2.loginClaim(l,MON);ok2(!L2.loginClaim(l,MON+D-1).ok,'23:59:59 還是同一天');ok2(L2.loginClaim(l,MON+D).ok,'00:00 換日可再領');
 // 待確認／ack
 l=L2.fresh(MON);L2.loginClaim(l,MON);ok2(l.dl.p&&l.dl.p.length===4&&L2.loginPreview(l,MON).pending,'領取後待確認（dl.p）');L2.loginAck(l);ok2(l.dl.p===null,'ack 後清除');
 // 壞資料
 l={dl:'亂碼'};L2.roll(l,MON);ok2(l.dl.k===''&&l.dl.s===0&&l.dl.p===null,'壞資料被整理');
 // snap 帶 login
 l=L2.fresh(MON);const sp=L2.snap(l,MON);ok2(sp.login&&!sp.login.claimed&&sp.login.day===1,'snap 內含 login 預覽（未領）');
 // 自訂設定（Excel）
 const L3=make({login:{week:[{attr:'傲慢',n:2}],streak:[{t:'cur',k:'stone',n:1},{t:'cur',k:'stone',n:2}]}});l=L3.fresh(MON);r=L3.loginClaim(l,MON);r=L3.loginClaim(l,MON+D);ok2(r.day===2,'自訂 2 天一輪');r=L3.loginClaim(l,MON+2*D);ok2(r.day===1,'2 天一輪：第 3 天回到第 1 天');
}
console.log('每日登入單元測試通過；累計斷言',n);
