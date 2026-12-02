# FGO 連線伺服器（Supabase 版）

> 這一版把帳號、雲端存檔、積分改存 **Supabase**（Postgres＋Auth），伺服器本身**不再需要硬碟**。
> Supabase 負責資料；這個 Node 程式（WebSocket 配對與對戰轉送）要放在能常駐執行的主機（Render／Fly.io／Railway／VPS）。
> 前端遊戲檔（gacha.html）不用改，API 與舊版相同。

## Supabase 版部署步驟
1. Supabase 建立專案 → **SQL Editor** 貼上 `supabase/schema.sql` 執行一次。
2. **Settings → API Keys** 取得 `Project URL`、`anon`（publishable）、`service_role`（secret）。
3. **Authentication → Sign In / Providers → Email**：關閉「Confirm email」不影響（伺服器用 admin API 建帳號，已自動確認）；建議關閉「Allow new users to sign up」，避免有人繞過遊戲伺服器直接向 Supabase 註冊。
4. 在主機設定環境變數：`SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`GM_USER`、`GM_PASS`（其餘見下表）。`service_role` 金鑰只能放這裡，**不可** commit 到 GitHub。
5. 啟動後 log 出現 `FGO server listening` 即完成；第一次啟動會自動建立 GM 帳號。


提供：帳號（註冊／登入）、雲端存檔、連線對戰（快速配對／房間代碼）、積分（Elo）與排行榜。
只依賴 Node.js 18+ 與 `ws`。遊戲檔 `gacha.html` 由同一個伺服器提供，所以玩家直接開伺服器網址就能玩。

## 快速啟動
```bash
cd server
npm install
# public/gacha.html 已附上最新版；用 game/遊戲原始碼/gen.py 重新產生遊戲時會自動同步到這裡
npm start            # 預設 http://localhost:3000
```
開兩個不同的瀏覽器（或一個一般視窗＋一個無痕視窗）開 `http://localhost:3000` →「對戰」→「連線對戰」→ 各註冊一個帳號 → 其中一人按「快速配對」、另一人也按，就會配對成功。
（同一個瀏覽器的兩個分頁會共用登入記錄，測試請用不同瀏覽器或無痕視窗。）

## 環境變數
| 變數 | 預設 | 說明 |
|---|---|---|
| `PORT` | 3000 | 監聽埠 |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | 必填 | Supabase 專案連線資訊 |
| `SECRET` | 由 service_role 金鑰衍生 | 登入憑證簽章金鑰（可自訂；更換後所有人需重新登入） |
| `GAME_FILE` | `./public/gacha.html` | 要提供給玩家的遊戲檔 |
| `PVP_MUL` | 10 | 連線對戰雙方生命倍率（由伺服器統一下發，兩端一致） |
| `HONOR_CAP` | 500 | 連線對戰每人每日榮譽上限（伺服器統計） |
| `TZ_OFFSET_HOURS` | 8 | 「每日」換日用的時區（8＝台灣，凌晨 0 點重置） |
| `DRAFT_SEC` / `TURN_SEC` | 15 / 30 | 選角每輪秒數／每次出招限時 |
| `CORS_ORIGIN` | `*` | 遊戲檔與伺服器不同網域時才需要設定 |
| `GM_USER` | `GM` | GM 測試帳號名稱（啟動時自動建立；2～16 字） |
| `GM_PASS` | 無 | GM 帳號密碼。有設定＝每次啟動都以它為準（改環境變數即可改密碼）；沒設定＝第一次啟動產生隨機密碼並印在 log（只印一次） |

## 正式上線
1. **一定要用 HTTPS／WSS**（密碼與登入憑證會經過網路）。常見做法是 Nginx 反向代理：
```nginx
server {
  listen 443 ssl http2;
  server_name game.example.com;
  # ssl_certificate ... （Let's Encrypt）
  client_max_body_size 4m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;      # WebSocket 必要
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 3600s;
  }
}
```
2. 讓程式常駐：`npm i -g pm2 && pm2 start server.js --name fgo`，或用附的 `Dockerfile`：
```bash
docker build -t fgo-server . && docker run -d -p 3000:3000 -v fgo-data:/data --restart=always fgo-server
```
3. **GM 測試帳號與測試發放**：原本寫在 `tpl.html` 的 `DEV_GRANT`（對每個存檔發放全角色）已移除，改成只有 GM 帳號（`role='gm'`）登入後才發放（`applyGM()`）。一般玩家只拿到新手角色與新手教學獎勵。上線前請確認 `GM_PASS` 用強密碼。
4. 更新遊戲：重新 `gen.py`（會自動更新 `public/gacha.html`）→ 重啟（玩家重新整理）。版本碼（`BUILD`）不同的玩家不能互相配對，避免兩端規則不一致。


## 部署到 Render
（Supabase 版：不需要 Persistent Disk，下列第 4 點已不適用。）
repo 根目錄已附 `render.yaml`（Blueprint）。步驟：
1. 把整個 repo 推到 GitHub（`server/public/gacha.html` 要一起 commit；步驟見根目錄 README.md）。
2. Render → New → Blueprint → 選這個 repo → 套用。它會建立一個 Web Service（Root Directory 為 `server`、Build `npm install`、Start `node server.js`），並自動產生 `SECRET`。
3. 部署完成後直接開 Render 給的 `https://xxx.onrender.com`，Render 預設就是 HTTPS／WSS，不用另外設 Nginx。
4. **務必掛 Persistent Disk**（`render.yaml` 已設好：掛載在 `/var/data`、`DATA_DIR=/var/data`）。帳號、雲端存檔、積分都存在這顆硬碟；沒有硬碟的話，Render 每次重新部署或重啟都會清空，所有帳號與雲端存檔會消失。
   - Persistent Disk 需要付費方案（Starter 以上）。免費方案沒有硬碟，也會在閒置約 15 分鐘後休眠（休眠會斷開所有 WebSocket，喚醒要等數十秒），只適合試玩，不適合正式開放。
5. 更新遊戲：重新跑 `gen.py`（會自動更新 `server/public/gacha.html`）→ commit & push → Render 自動重新部署（對戰中的玩家會斷線，建議挑沒人的時段）。
6. 想改倍率／榮譽上限：Render → Environment 改 `PVP_MUL`、`HONOR_CAP`，重新部署即可。
7. 單一實例即可（配對與對戰狀態存在記憶體，不要開多個實例）。

## GM 帳號、貨幣上限、新手教學
- **GM 帳號**：啟動時自動建立（`GM_USER`／`GM_PASS`），帳號資料帶 `role:'gm'`，登入與 `/api/me` 回傳 `role`。GM 登入後遊戲端會補齊全角色（寶具 Lv5、之後新增的角色／造型自動補發）、素材 999、魔王道具、全造型，貨幣一次補到 999999（`GM_VER` 加 1 可重新補發）。GM 不會出現在排行榜，一般玩家也不能註冊同名帳號。
- **貨幣上限 999999**：遊戲端（`capWallet()`）與伺服器（收存檔時夾住 `wallet` 內每個欄位，負數／非數字歸 0）雙重鎖定。
- **換帳號保護**：瀏覽器裡的本機存檔記錄所屬帳號（`fgo_owner`）。換登入別的帳號（或從未登入的單機存檔註冊新帳號）時，本機存檔會先備份成 `gacha_save_v2_bak:<帳號>` 並清掉，避免 GM 的滿存檔被上傳成新帳號的存檔。
- **新手教學**：新註冊帳號第一次登入（沒有通關紀錄、只有新手角色）自動開始：主頁導覽 → 實戰教學 → 首次通關發 **魔法石 ×30**（`TUT_REWARD`）。存檔欄位 `tut`：0＝未玩、1＝已完成（已領獎）、2＝略過／舊帳號。之後可從主頁橫幅或「其他 › 新手教學」重玩（已領過不重複發獎）。
- 抽卡已正式扣款（`tpl.html` 的 `FREE=false`）：單抽 3 魔法石、10 連 30 魔法石；10 連必定至少 1 隻 ★4 以上。新手池「常駐池(新手版)」10 連必定 1 隻 ★5，每帳號一次。
- **入口管制**：玩家必須先完成新手教學、再註冊／登入，才能使用其餘功能（遊戲端 `gate()`；伺服器沒有改動）。

## 連線對戰榮譽
- 每場：獲勝且擊倒對方角色才有，每擊倒 1 體 +8、每場最多 24；**認輸、斷線、結果不一致不發**（避免兩個帳號互刷）。
- **每人每日上限 500**，由伺服器統計（換日時區見 `TZ_OFFSET_HOURS`），客戶端無法繞過；達上限後仍可對戰與計積分，只是不再獲得榮譽。

## 運作方式
- **帳號**：密碼以 scrypt 加鹽雜湊；登入憑證是 30 天的簽章 token；登入嘗試每 IP 每分鐘最多 12 次。
- **雲端存檔**：玩家照常存在瀏覽器；登入後每次存檔約 3 秒後自動上傳。用版本號偵測衝突（另一台裝置較新時，會詢問要用雲端或本機，覆蓋前自動備份到 `gacha_save_v2_bak`）。
- **對戰同步（lockstep）**：伺服器發同一個亂數種子給雙方；兩個瀏覽器各自跑一模一樣的戰鬥，網路上只傳「選角」與「出招」。每次出招附帶戰況雜湊，兩端不一致就中止、不計分。出招限時，逾時由系統代選。撤退／斷線視為認輸。
- **積分**：兩端回報的結果一致才計分（Elo，K=32）；只有一端回報時 8 秒後採用單方回報；不一致則不計分。

## 目前的安全邊界（請知悉）
這是「伺服器轉送＋客戶端模擬」架構，**不是伺服器權威**：
- 伺服器會核對：登入、角色是否擁有（以雲端存檔為準）、等級上限、出招是否合法（對手端會檢查 NP／冷卻／卡種，不合法會回報並判對方違規）、兩端結果是否一致。
- 但改裝過的客戶端仍可能：竄改自己這端的畫面數值（會造成兩端雜湊不一致而被中止，不會讓對手吃虧）、在雲端存檔裡塞資源（存檔由客戶端上傳）、自行領取榮譽獎勵。
- 若之後要做排名賽獎勵等有實質價值的內容，建議下一步把戰鬥與資源結算搬到伺服器（需要把戰鬥引擎抽出成可在 Node 執行的模組）。


## 帳本（體力／咖啡／親密度）— 伺服器權威
- 規則在 `ledger.js`（純函式，遊戲端與伺服器共用）；設定在 `game-config.json`（由 `game/遊戲原始碼/gen.py` 依 Excel 產生，**要 commit**）。
- 資料存在 `player_state.ledger`（jsonb）。已建立過資料表的專案請在 Supabase SQL Editor 執行 `supabase/migrations/001_ledger.sql`；全新專案直接執行 `supabase/schema.sql` 即可。
- API（需登入）：`GET /api/ledger`（取得帳本）、`POST /api/ledger` `{a:'spend'|'coffeeUse'|'coffeeBuy'|'affUp', …}`。每個玩家的請求會排隊執行（不會因同時送出多個請求而少扣）；有變動就立即寫入 Supabase。
- GM 帳號的帳本初始為：體力 999、咖啡 99。
- **邊界**：貨幣仍存在客戶端的存檔裡，伺服器只管「次數、時間、等級」這類規則。詳見根目錄 README 的「安全邊界」。

## 測試
```bash
npm install
npm test        # 帳本單元測試＋伺服器 API 測試（假 Supabase，不連網路）
```


## 禮物箱與官方派發獎勵
玩家在遊戲右上角有 🎁 **禮物箱**（登入後才有）。官方派發的獎勵會出現在裡面，玩家按「領取」入帳；有新禮物時會即時推播，不用重新整理。

### 1. 先設定管理金鑰
在 Render（或你的主機）的 Environment 新增 `ADMIN_TOKEN`，值填一串很長的亂碼（例如 40 個以上隨機字元）。**沒設定＝管理功能整個關閉。** 金鑰錯誤連續 10 次會鎖定該 IP 1 分鐘。
已建立過資料庫的專案，請先在 Supabase SQL Editor 執行 `supabase/migrations/002_gifts.sql`（全新專案的 `schema.sql` 已包含）。

### 2. 派發的三種方法（任選）
**A. 管理網頁（最簡單）**　開 `https://你的網址/admin` → 貼上 `ADMIN_TOKEN` → 填對象、標題、內文、獎勵 → 送出。下方有最近的派發紀錄（已領取／已入帳人數）與「撤回」按鈕；有「維護補償」「新手禮包」「咖啡慰勞」快速範本。

**B. 命令列工具**（適合批次、排程）
```bash
export GIFT_URL=https://你的網址.onrender.com
export ADMIN_TOKEN=你的管理金鑰
# 全體玩家
node tools/send-gift.js send --to all --title "維護補償" --body "造成不便，敬請見諒" --item cur:stone:30 --item coffee:3
# 指定玩家（逗號分開，或 --to-file 名單.txt 每行一個帳號）
node tools/send-gift.js send --to 玩家甲,玩家乙 --title "活動獎勵" --item char:羅晟原[常駐池] --item seal:孤印:2 --expire 14
node tools/send-gift.js list                       # 最近派發紀錄
node tools/send-gift.js revoke --batch b1abc23     # 撤回（只能收回尚未被領走的）
node tools/send-gift.js catalog                    # 列出可用的貨幣／刻印／角色名稱
```
**C. 直接呼叫 API**（給你自己的後台或腳本用）
```bash
curl -X POST https://你的網址/api/admin/gift -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"to":"all","title":"維護補償","body":"感謝耐心","expireDays":30,"items":[{"t":"cur","k":"stone","n":30},{"t":"coffee","n":3}]}'
```
欄位：`to`＝`"all"` 或帳號陣列；`title`（≤40 字）、`body`（≤500 字）、`from`（寄件者，預設「官方」）、`expireDays`（預設 30；0＝不過期）、`includeNew`（全體禮物：之後才註冊的玩家也領得到，預設否）、`items`（1～10 項）。其他端點：`GET /api/admin/gifts`（紀錄）、`POST /api/admin/gift/revoke {id|batch}`、`GET /api/admin/catalog`。

### 3. 獎勵項目格式
| 類型 | 寫法 | 說明 |
|---|---|---|
| 貨幣 | `{"t":"cur","k":"stone","n":30}` | `k`：stone 魔法石、diamond 鑽石、green 綠方塊、gold 金方塊、white 白方塊、honor 榮譽、ticket 皮膚券、letter 情書；數量 1～999999（玩家錢包上限 999999，超過的部分捨棄） |
| 咖啡 | `{"t":"coffee","n":3}` | 伺服器直接入帳；超過持有上限 999 的部分捨棄 |
| 體力 | `{"t":"stam","n":50}` | 伺服器直接入帳；最多存到 999 |
| 角色 | `{"t":"char","k":"羅晟原[常駐池]","n":1}` | `k`＝「名稱[卡池]」（常駐池要寫 `[常駐池]`）；已滿 5 重時自動轉成方塊（和抽卡相同） |
| 刻印 | `{"t":"seal","k":"孤印","n":2}` | 刻印背包滿 100 時轉成熔爐經驗 |
名稱打錯字會在送出時被伺服器拒絕（清單來自 `game-config.json`，由 `gen.py` 依 Excel 產生）。

### 4. 派發給誰、什麼時候看得到
- **指定玩家**：每位收件人各一份，帳號要完全相同；找不到的帳號會在回應的 `missing` 列出，其他人照常派發。
- **全體玩家**：只建立 1 筆，每位玩家各自領一次。預設只有「派發當下已存在的帳號」看得到；勾選 `includeNew` 則之後註冊的新玩家（在有效期內）也領得到。
- **有效期**：預設 30 天，過期沒領就消失；已領取的紀錄會在禮物箱保留 14 天。
- **玩家在線上**：會立刻收到通知；不在線上則下次登入時看到。

### 5. 安全與限制
- 每份禮物每位玩家只能領 **一次**（資料庫主鍵 `gift_claims(gift_id,user_id)` 把關，同時送出多個領取請求也只會成功一次）。
- 領取時帳本類物品（咖啡、體力）由伺服器入帳；貨幣／角色／刻印由遊戲端入帳，入帳並存檔後才回報確認。若在中途斷線，下次登入會自動補發，並用本機的 `giftDone` 紀錄避免重複入帳。
- 撤回只能收回「還沒被領走」的禮物，已經領走的獎勵不會被收回。
- 管理金鑰不要寫進網頁或 commit；懷疑外洩就直接換掉 `ADMIN_TOKEN` 並重新部署。
- 想直接用 SQL 派發也可以（Supabase SQL Editor）：
  ```sql
  -- 全體玩家（只有現有帳號領得到）
  insert into public.gifts (audience, title, body, items, expires_at)
  values ('all', '維護補償', '感謝耐心', '[{"t":"cur","k":"stone","n":30},{"t":"coffee","n":3}]', now() + interval '30 days');
  -- 單一玩家（user_id 到 profiles 表查）
  insert into public.gifts (audience, user_id, title, items)
  values ('user', '玩家的 uuid', '活動獎勵', '[{"t":"cur","k":"honor","n":300}]');
  ```
  SQL 不會經過名稱檢查，請自行確認項目格式正確；也不會即時推播（玩家下次整理禮物箱或 60 秒內輪詢時才會看到）。
