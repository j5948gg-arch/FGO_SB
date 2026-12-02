/* 測試用的 Supabase 假模組：只實作 server.js 用到的查詢（記憶體資料庫；設定 MOCK_DB=檔案路徑 可跨重啟保存）。
   不是正式程式的一部分，也不能取代對真實 Supabase 的測試。 */
const fs=require('fs'),crypto=require('crypto');
const FILE=process.env.MOCK_DB||'';
let DB={profiles:[],player_state:[],saves:[],gifts:[],gift_claims:[],auth:[]};
if(FILE){try{DB=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){}}
const persist=()=>{if(FILE)fs.writeFileSync(FILE,JSON.stringify(DB))};
const KEY={profiles:['id'],player_state:['user_id'],saves:['user_id'],gifts:['id'],gift_claims:['gift_id','user_id']};
const DEF={gifts:()=>({audience:'user',user_id:null,body:'',from_name:'官方',batch:null,include_new:false,expires_at:null,created_at:new Date().toISOString()}),gift_claims:()=>({claimed_at:new Date().toISOString(),applied_at:null}),profiles:()=>({role:'player',rating:1000,w:0,l:0,d:0,created_at:new Date().toISOString()}),player_state:()=>({owned:null,honor_day:null,honor_n:0,ledger:null}),saves:()=>({rev:0})};
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
class Q{
  constructor(t){this.t=t;this.op='select';this.f=[];this.cols='*';this.o=null;this.l=null;this.row=null;this.single=null}
  in(c,a){this.f.push(r=>a.includes(r[c]));return this} insert(r){this.op='insert';this.row=r;return this} delete(){this.op='delete';return this}
  select(c){this.cols=c||'*';return this} update(r){this.op='update';this.row=r;return this} upsert(r){this.op='upsert';this.row=r;return this}
  eq(c,v){this.f.push(r=>r[c]===v);return this} neq(c,v){this.f.push(r=>r[c]!==v);return this}
  ilike(c,v){this.f.push(r=>String(r[c]).toLowerCase()===String(v).toLowerCase());return this}
  or(s){const ps=s.split(',').map(x=>x.split('.'));this.f.push(r=>ps.some(([c,op,v])=>op==='gt'?r[c]>+v:false));return this}
  order(c,o){this.o=[c,!(o&&o.ascending===false)];return this} limit(n){this.l=n;return this}
  maybeSingle(){this.single='maybe';return this.run()} 
  then(res,rej){return this.run().then(res,rej)}
  async run(){
    const T=DB[this.t];if(!T)return{data:null,error:{message:'no table '+this.t}};
    const proj=r=>{if(this.cols==='*')return clone(r);const o={};for(const c of this.cols.split(',').map(x=>x.trim())){o[c]=clone(r[c])}return o};
    if(this.op==='select'){let rows=T.filter(r=>this.f.every(f=>f(r)));
      if(this.o)rows=rows.slice().sort((a,b)=>(a[this.o[0]]-b[this.o[0]])*(this.o[1]?1:-1));if(this.l)rows=rows.slice(0,this.l);
      return this.single?{data:rows[0]?proj(rows[0]):null,error:null}:{data:rows.map(proj),error:null}}
    if(this.op==='update'){for(const r of T.filter(r=>this.f.every(f=>f(r))))Object.assign(r,clone(this.row));persist();return{data:null,error:null}}
    if(this.op==='upsert'){const ks=KEY[this.t],ex=T.find(r=>ks.every(k=>r[k]===this.row[k]));if(ex)Object.assign(ex,clone(this.row));else T.push(Object.assign(DEF[this.t](),clone(this.row)));persist();return{data:null,error:null}}
    if(this.op==='insert'){const ks=KEY[this.t],rows=Array.isArray(this.row)?this.row:[this.row];
      for(const r of rows){if(T.some(x=>ks.every(k=>x[k]===r[k])))return{data:null,error:{code:'23505',message:'duplicate key value violates unique constraint'}}}
      for(const r of rows)T.push(Object.assign(DEF[this.t]?DEF[this.t]():{},clone(r)));persist();return{data:null,error:null}}
    if(this.op==='delete'){const keep=T.filter(r=>!this.f.every(f=>f(r)));const gone=T.length-keep.length;T.length=0;keep.forEach(x=>T.push(x));
      if(this.t==='gifts'){const ids=new Set(DB.gifts.map(g=>g.id));DB.gift_claims=DB.gift_claims.filter(c=>ids.has(c.gift_id))}   // on delete cascade
      persist();return{data:null,error:null,count:gone}}
  }
}
function createClient(url,key){
  return{from:t=>new Q(t),auth:{
    admin:{
      async createUser({email,password,user_metadata}){
        if(DB.auth.find(u=>u.email===email))return{data:null,error:{message:'A user with this email address has already been registered',status:422}};
        const u={id:crypto.randomUUID(),email,password};DB.auth.push(u);
        DB.profiles.push(Object.assign(DEF.profiles(),{id:u.id,username:(user_metadata&&user_metadata.username)||email.split('@')[0]}));persist();   // 對應資料庫的 on_auth_user_created trigger
        return{data:{user:{id:u.id}},error:null}},
      async updateUserById(id,o){const u=DB.auth.find(x=>x.id===id);if(u&&o.password)u.password=o.password;persist();return{data:null,error:null}}},
    async signInWithPassword({email,password}){const u=DB.auth.find(x=>x.email===email&&x.password===password);return u?{data:{user:{id:u.id}},error:null}:{data:{},error:{message:'Invalid login credentials',status:400}}}}};
}
module.exports={createClient};
