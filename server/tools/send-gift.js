#!/usr/bin/env node
/* 官方派發禮物的命令列工具（呼叫伺服器的管理 API，需要 ADMIN_TOKEN）
   範例：
     export GIFT_URL=https://你的網址.onrender.com   export ADMIN_TOKEN=你的管理金鑰
     node tools/send-gift.js send --to all --title "維護補償" --body "造成不便，敬請見諒" --item cur:stone:30 --item coffee:3
     node tools/send-gift.js send --to 玩家甲,玩家乙 --title "活動獎勵" --item char:羅晟原[常駐池] --item seal:孤印:2 --expire 14
     node tools/send-gift.js send --to-file 得獎名單.txt --title "比賽獎勵" --item cur:honor:300
     node tools/send-gift.js list
     node tools/send-gift.js revoke --batch b1abc23
   --item 格式：cur:貨幣:數量（stone diamond green gold white honor ticket letter）／coffee:數量／stam:數量／char:名稱[卡池][:次數]／seal:刻印名[:數量]
   --expire 天數（預設 30；0＝不過期）　--include-new（全體禮物：之後才註冊的玩家也領得到）　--from 寄件者（預設「官方」）　--yes（不再詢問確認）*/
const fs = require('fs'), readline = require('readline');
const argv = process.argv.slice(2), cmd = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'help';
const opt = {}, items = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]; if (!a.startsWith('--')) continue; const k = a.slice(2);
  if (k === 'include-new' || k === 'yes') opt[k] = true; else if (k === 'item') items.push(argv[++i]); else opt[k] = argv[++i];
}
const URL_ = (opt.url || process.env.GIFT_URL || 'http://localhost:3000').replace(/\/+$/, ''), TOKEN = opt.token || process.env.ADMIN_TOKEN || '';
const die = m => { console.error('✗ ' + m); process.exit(1); };
async function api(method, path, body) {
  if (!TOKEN) die('請設定管理金鑰：export ADMIN_TOKEN=…（或加 --token）');
  let r; try { r = await fetch(URL_ + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN }, body: body ? JSON.stringify(body) : undefined }); } catch (e) { die('連不到 ' + URL_ + '（' + e.message + '）'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) die(`${r.status} ${j.error || ''}`); return j;
}
function parseItem(s) {
  const [t, ...r] = String(s).split(':');
  if (t === 'cur') return { t, k: r[0], n: +r[1] || 1 };
  if (t === 'coffee' || t === 'stam') return { t, n: +r[0] || 1 };
  if (t === 'char') { const last = r[r.length - 1]; const hasN = r.length > 1 && /^\d+$/.test(last); return { t, k: (hasN ? r.slice(0, -1) : r).join(':'), n: hasN ? +last : 1 }; }
  if (t === 'seal') return { t, k: r[0], n: +r[1] || 1 };
  die('看不懂的獎勵：' + s);
}
const sumItems = it => it.map(x => x.t === 'cur' ? `${x.k}×${x.n}` : x.t === 'coffee' ? `咖啡×${x.n}` : x.t === 'stam' ? `體力×${x.n}` : `${x.k}×${x.n}`).join('、');
const ask = q => new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(a); }); });
(async () => {
  if (cmd === 'send') {
    let to = opt.to; if (opt['to-file']) to = fs.readFileSync(opt['to-file'], 'utf8').split(/[\r\n,]+/).map(x => x.trim()).filter(Boolean);
    else if (to && to !== 'all') to = to.split(',').map(x => x.trim()).filter(Boolean);
    if (!to) die('需要 --to all 或 --to 帳號1,帳號2 或 --to-file 檔案'); if (!opt.title) die('需要 --title'); if (!items.length) die('需要至少一個 --item');
    const body = { to, title: opt.title, body: opt.body || '', items: items.map(parseItem), expireDays: opt.expire != null ? +opt.expire : undefined, includeNew: !!opt['include-new'], from: opt.from };
    console.log(`即將派發：${to === 'all' ? '全體玩家' : (Array.isArray(to) ? to.length + ' 位玩家' : to)}\n  標題：${body.title}\n  獎勵：${sumItems(body.items)}\n  有效：${body.expireDays === 0 ? '不過期' : (body.expireDays || 30) + ' 天'}`);
    if (!opt.yes && !/^y/i.test(await ask('確定送出？(y/N) '))) die('已取消');
    const j = await api('POST', '/api/admin/gift', body);
    console.log(`✓ 已派發：${j.created} 份　批次 ${j.batch}` + (j.missing && j.missing.length ? `\n⚠ 找不到這些帳號：${j.missing.join('、')}` : '') + `\n  （要撤回請執行：node tools/send-gift.js revoke --batch ${j.batch}）`);
  } else if (cmd === 'list') {
    const j = await api('GET', '/api/admin/gifts?limit=' + (+opt.limit || 30));
    for (const g of j.gifts) console.log(`${new Date(g.created).toLocaleString()}  [${g.batch}]  → ${g.to}　「${g.title}」${sumItems(g.items)}　已領 ${g.claimed}／入帳 ${g.applied}${g.expires ? '　到期 ' + new Date(g.expires).toLocaleDateString() : ''}`);
    if (!j.gifts.length) console.log('（還沒有派發紀錄）');
  } else if (cmd === 'revoke') {
    if (!opt.batch && !opt.id) die('需要 --batch 批次代號 或 --id 禮物 id');
    console.log((await api('POST', '/api/admin/gift/revoke', { batch: opt.batch, id: opt.id })).note);
  } else if (cmd === 'catalog') { const j = await api('GET', '/api/admin/catalog'); console.log('貨幣：', j.cur.join(' '), '\n刻印：', j.seals.join(' '), '\n角色（名稱[卡池]）：\n' + j.chars.join('\n')); }
  else console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace('#!/usr/bin/env node\n', ''));
})();
