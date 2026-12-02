/* =====================================================================
   玩家「帳本」(ledger)：所有會隨時間或次數限制改變、而且需要防竄改的狀態
     ・體力（隨時間回復、開戰扣除）
     ・咖啡（持有數、每週兌換次數、每日自動使用次數）
     ・親密度（每個角色的等級；升級所需白方塊由設定表決定）
   純函式、沒有任何 I/O：
     ・伺服器（Node）：登入帳號的帳本存在 Supabase player_state.ledger，由 server.js 呼叫這裡的函式
     ・遊戲端（瀏覽器）：gen.py 會把這份檔案內嵌進 gacha.html，訪客／離線模式用同一份規則在本機執行
   設定（設定表）來自 Excel → gen.py 產生的 game-config.json（伺服器）與 DATA.cfg（遊戲端），兩邊相同。
   ===================================================================== */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.LEDGER = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 864e5;
  const DEFAULT = {
    tz: 8,                                    // 「每日／每週」換日的時區（UTC+8＝台灣）
    stam: { max: 150, init: 150, sec: 60, coffee: 150, hard: 999, cost: { mat: [3, 5, 7], story: 10, boss: 20, ext: 10, seal: 15 } },
    coffee: [{ cur: 'green', cost: 200, limit: 10 }, { cur: 'honor', cost: 500, limit: 2 }],   // 商店兌換：貨幣／價格／每週上限
    coffeeHold: 999,                          // 咖啡持有上限
    autoCoffee: 5,                            // 每天最多自動使用幾杯（自動連打體力不足時）
    aff: {},                                  // { 角色名: { title, costs:[每級所需白方塊…] } }
    login: {                                  // 每日登入獎勵
      week: ['色慾', '憤怒', '暴食', '忌妒', '怠惰', '傲慢', '貪婪'].map(a => ({ attr: a, n: 5 })),   // 週一～週日：當天主題屬性的銅・銀・金素材各 n 顆
      streak: [{ t: 'cur', k: 'green', n: 100 }, { t: 'cur', k: 'white', n: 100 }, { t: 'cur', k: 'green', n: 200 }, { t: 'cur', k: 'letter', n: 1 },
               { t: 'cur', k: 'ticket', n: 10 }, { t: 'cur', k: 'gold', n: 20 }, { t: 'cur', k: 'stone', n: 10 }]   // 連續登入第 1～7 天（第 7 天之後從第 1 天重新循環）
    }
  };
  const num = (v, d) => { v = Math.floor(+v); return Number.isFinite(v) ? v : d; };

  function make(cfgIn) {
    const cfg = Object.assign({}, DEFAULT, cfgIn || {});
    cfg.stam = Object.assign({}, DEFAULT.stam, (cfgIn && cfgIn.stam) || {});
    cfg.stam.cost = Object.assign({}, DEFAULT.stam.cost, ((cfgIn && cfgIn.stam) || {}).cost || {});
    cfg.login = Object.assign({}, DEFAULT.login, (cfgIn && cfgIn.login) || {});
    const S = cfg.stam, TZ = num(cfg.tz, 8) * 36e5;
    const dayKey = now => new Date(now + TZ).toISOString().slice(0, 10);
    const weekKey = now => { const d = new Date(now + TZ), dow = (d.getUTCDay() + 6) % 7;   // 週一 00:00 起算
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dow * DAY).toISOString().slice(0, 10); };

    const fresh = (now, opt) => {
      const l = { v: 1, stam: { v: S.init, t: now }, coffee: 0, wk: { k: weekKey(now), c: {} }, ac: { k: dayKey(now), n: 0 }, aff: {}, dl: { k: '', s: 0, p: null } };
      if (opt && opt.gm) { l.stam.v = S.hard; l.coffee = 99; }       // GM 測試帳號：體力存滿、咖啡 99
      return l;
    };
    /* 讀取後先整理：清掉壞資料、換週／換日歸零、套用時間回復體力（會修改 l） */
    function roll(l, now) {
      if (!l.stam || typeof l.stam !== 'object') l.stam = { v: S.init, t: now };
      l.stam.v = Math.min(S.hard, Math.max(0, num(l.stam.v, S.init)));
      l.stam.t = num(l.stam.t, now);
      l.coffee = Math.min(cfg.coffeeHold, Math.max(0, num(l.coffee, 0)));
      if (!l.wk || typeof l.wk !== 'object') l.wk = { k: '', c: {} };
      if (l.wk.k !== weekKey(now)) l.wk = { k: weekKey(now), c: {} };
      if (!l.wk.c || typeof l.wk.c !== 'object') l.wk.c = {};
      if (!l.ac || typeof l.ac !== 'object') l.ac = { k: '', n: 0 };
      if (l.ac.k !== dayKey(now)) l.ac = { k: dayKey(now), n: 0 };
      l.ac.n = Math.max(0, num(l.ac.n, 0));
      if (!l.aff || typeof l.aff !== 'object' || Array.isArray(l.aff)) l.aff = {};
      if (!l.dl || typeof l.dl !== 'object') l.dl = { k: '', s: 0, p: null };
      l.dl.k = typeof l.dl.k === 'string' ? l.dl.k : ''; l.dl.s = Math.max(0, num(l.dl.s, 0)); if (!Array.isArray(l.dl.p) || !l.dl.p.length) l.dl.p = null;
      const ms = S.sec * 1000;
      if (l.stam.t > now) l.stam.t = now;                              // 時鐘被往回調：把起點拉回現在
      if (l.stam.v >= S.max) l.stam.t = now;                           // 滿格不累積
      else {
        const n = Math.floor((now - l.stam.t) / ms);
        if (n > 0) { l.stam.v = Math.min(S.max, l.stam.v + n); l.stam.t = l.stam.v >= S.max ? now : l.stam.t + n * ms; }
      }
      return l;
    }
    const clone = l => JSON.parse(JSON.stringify(l));
    /* 畫面用的快照（不修改 l） */
    function snap(l, now) {
      const c = roll(clone(l), now), ms = S.sec * 1000;
      const next = c.stam.v >= S.max ? 0 : Math.max(0, Math.ceil((c.stam.t + ms - now) / 1000));
      const full = c.stam.v >= S.max ? 0 : (S.max - c.stam.v - 1) * S.sec + next;
      return { login: loginPreview(l, now), v: c.stam.v, max: S.max, next, full, coffee: c.coffee, wk: c.wk.c, acUsed: c.ac.n, acLeft: Math.max(0, cfg.autoCoffee - c.ac.n), aff: c.aff };
    }
    /* ---- 每日登入 ----
       每天第一次領取：週間素材（依星期，當天主題屬性的銅・銀・金各 n 顆）＋連續登入獎勵（第 1～7 天，之後循環）。
       「連續」＝昨天也有領；中斷一天就從第 1 天重新開始。以 cfg.tz 的 00:00 換日。
       領取後先把獎勵放在 dl.p（待確認），遊戲端入帳後呼叫 loginAck 清除；中途斷線時下次登入可補發。 */
    const weekday = now => (new Date(now + TZ).getUTCDay() + 6) % 7;                // 週一＝0 … 週日＝6
    const loginItems = (now, day) => {
      const w = cfg.login.week[weekday(now)] || {}, out = [];
      if (w.attr) for (let g = 0; g < 3; g++) out.push({ t: 'mat', k: w.attr, g, n: w.n || 5 });   // g：0 銅／1 銀／2 金
      const st = cfg.login.streak[day - 1]; if (st) out.push(Object.assign({}, st));
      return out;
    };
    function loginPreview(l, now) {
      const c = roll(JSON.parse(JSON.stringify(l)), now), today = dayKey(now), done = c.dl.k === today, len = cfg.login.streak.length || 1;
      const streak = done ? c.dl.s : (c.dl.k === dayKey(now - DAY) ? c.dl.s + 1 : 1), day = ((streak - 1) % len) + 1;
      return { claimed: done, streak, day, len, weekday: weekday(now), attr: (cfg.login.week[weekday(now)] || {}).attr || '', items: loginItems(now, day), pending: !!c.dl.p };
    }
    function loginClaim(l, now) {
      roll(l, now);
      const today = dayKey(now); if (l.dl.k === today) return { ok: false, err: 'done' };
      const len = cfg.login.streak.length || 1, streak = l.dl.k === dayKey(now - DAY) ? l.dl.s + 1 : 1, day = ((streak - 1) % len) + 1, items = loginItems(now, day);
      l.dl = { k: today, s: streak, p: items };
      return { ok: true, streak, day, len, weekday: weekday(now), attr: (cfg.login.week[weekday(now)] || {}).attr || '', items };
    }
    const loginAck = l => { if (l.dl) l.dl.p = null; return { ok: true }; };
    const cost = (kind, tier) => {
      const c = S.cost;
      if (kind === 'mat') return (c.mat || [])[Math.max(0, num(tier, 0))] || 0;
      if (kind === 'tut') return 0;
      return Math.max(0, num(c[kind], 0));
    };
    const KINDS = ['mat', 'story', 'boss', 'ext', 'seal', 'tut'];
    const takeStam = (l, n, now) => { const was = l.stam.v; l.stam.v = Math.max(0, l.stam.v - n); if (was >= S.max && l.stam.v < S.max) l.stam.t = now; };

    /* 開戰扣體力。opt.auto＝自動連打：體力不足時自動喝咖啡（每日有次數上限） */
    function spend(l, kind, tier, now, opt) {
      roll(l, now);
      if (!KINDS.includes(kind)) return { ok: false, err: 'kind' };
      const c = cost(kind, tier); let auto = false;
      if (c <= 0) return { ok: true, cost: 0 };
      if (l.stam.v < c && opt && opt.auto && l.coffee > 0 && l.ac.n < cfg.autoCoffee && l.stam.v < S.hard) {
        l.coffee--; l.ac.n++; l.stam.v = Math.min(S.hard, l.stam.v + S.coffee); if (l.stam.v >= S.max) l.stam.t = now; auto = true;
      }
      if (l.stam.v < c) return { ok: false, err: 'stam', need: c, have: l.stam.v };
      takeStam(l, c, now);
      return { ok: true, cost: c, auto };
    }
    function coffeeUse(l, now) {
      roll(l, now);
      if (l.coffee <= 0) return { ok: false, err: 'none' };
      if (l.stam.v >= S.hard) return { ok: false, err: 'full' };
      const was = l.stam.v; l.coffee--; l.stam.v = Math.min(S.hard, l.stam.v + S.coffee); if (l.stam.v >= S.max) l.stam.t = now;
      return { ok: true, from: was, to: l.stam.v };
    }
    /* 商店兌換咖啡：這裡只檢查「每週次數」與「持有上限」並記帳；貨幣由客戶端扣除（貨幣目前仍是客戶端存檔） */
    function coffeeBuy(l, cur, now) {
      roll(l, now);
      const row = cfg.coffee.find(x => x.cur === cur);
      if (!row) return { ok: false, err: 'cur' };
      const used = num(l.wk.c[cur], 0);
      if (used >= row.limit) return { ok: false, err: 'limit', limit: row.limit };
      if (l.coffee >= cfg.coffeeHold) return { ok: false, err: 'hold' };
      l.wk.c[cur] = used + 1; l.coffee++;
      return { ok: true, cur, cost: row.cost, used: used + 1, limit: row.limit };
    }
    /* 親密度升 1 級：只能一級一級升；白方塊由客戶端扣除 */
    function affUp(l, name, now) {
      roll(l, now);
      const a = cfg.aff[name];
      if (!a || !Array.isArray(a.costs) || !a.costs.length) return { ok: false, err: 'noaff' };
      const lv = num(l.aff[name], 0);
      if (lv >= a.costs.length) return { ok: false, err: 'max' };
      l.aff[name] = lv + 1;
      return { ok: true, name, cost: a.costs[lv], level: lv + 1, max: a.costs.length };
    }
    /* 官方禮物中「帳本類」物品直接入帳（咖啡、體力）；超過上限的部分捨棄並回報 lost */
    function grant(l, t, n, now) {
      roll(l, now); n = Math.floor(n);
      if (!(n > 0)) return { ok: false, err: 'n' };
      if (t === 'coffee') { const a = Math.min(Math.max(0, cfg.coffeeHold - l.coffee), n); l.coffee += a; return { ok: true, applied: a, lost: n - a }; }
      if (t === 'stam') { const a = Math.min(Math.max(0, S.hard - l.stam.v), n); l.stam.v += a; if (l.stam.v >= S.max) l.stam.t = now; return { ok: true, applied: a, lost: n - a }; }
      return { ok: false, err: 't' };
    }
    const affLevel = (l, name) => num((l.aff || {})[name], 0);
    const affMax = (l, name) => { const a = cfg.aff[name]; return !!(a && a.costs && a.costs.length && affLevel(l, name) >= a.costs.length); };
    return { cfg, fresh, roll, snap, cost, spend, coffeeUse, coffeeBuy, affUp, grant, loginPreview, loginClaim, loginAck, weekday, affLevel, affMax, dayKey, weekKey, KINDS };
  }
  return { make, DEFAULT };
});
