# 英靈召喚（FGO 風格）— 連線版

單機抽卡／PVE／練習 PVP，加上帳號、雲端存檔與即時連線對戰（Node.js 伺服器）。

## 資料夾結構
```
.
├─ README.md                 ← 本檔
├─ render.yaml               ← Render 一鍵部署設定（Blueprint）
├─ .gitignore
├─ game/                     ← 遊戲原始碼與素材（只有開發者需要）
│  ├─ FGO/                   ← 資料與素材：FGO.xlsx（角色、卡池、技能、關卡）、劇情/、各卡池圖片
│  └─ 遊戲原始碼/
│     ├─ tpl.html            ← 遊戲本體模板（畫面、戰鬥、連線模組都在這裡）
│     ├─ gen.py              ← 讀 FGO.xlsx＋素材，產生 gacha.html
│     ├─ requirements.txt    ← gen.py 需要的 Python 套件
│     └─ 說明.txt            ← 每一批更新的詳細備註
├─ supabase/
│  └─ schema.sql             ← Supabase 資料表（SQL Editor 貼上執行一次）
└─ server/                   ← 連線伺服器（部署的就是這個資料夾）
   ├─ server.js              ← 帳號、雲端存檔、配對、對戰轉送、積分／榮譽
   ├─ package.json
   ├─ Dockerfile
   ├─ .env.example           ← 本機測試用的環境變數範本（複製成 .env）
   ├─ README.md              ← 伺服器環境變數、Supabase／Render 部署、安全邊界
   └─ public/gacha.html      ← 提供給玩家的遊戲檔（gen.py 自動產生；要 commit）
```

## 日常流程
1. 改資料：編輯 `game/FGO/FGO.xlsx`（角色、技能、關卡…）或換圖；改畫面／玩法：編輯 `game/遊戲原始碼/tpl.html`。
2. 重新產生遊戲：
   ```bash
   cd game/遊戲原始碼
   pip install -r requirements.txt   # 第一次需要（openpyxl、pillow、numpy、scipy、opencv）
   python gen.py
   ```
   會產生兩份：`game/gacha.html`（本機直接雙擊試玩單機功能，不進 git）和 `server/public/gacha.html`（伺服器版，要 commit）。
3. 本機測試連線版：
   ```bash
   cd server && npm install && npm start     # 開 http://localhost:3000
   ```
   用兩個不同的瀏覽器（或一般＋無痕視窗）各註冊一個帳號，兩邊都按「快速配對」。
4. 上線：commit & push，Render 會自動重新部署（見下）。

> 每次重新 `gen.py` 都會產生新的版本碼；版本不同的玩家不能互相配對。更新上線的瞬間，對戰中的玩家會斷線，建議挑沒人的時段。

## 上傳到 GitHub
```bash
git init
git add .
git commit -m "FGO 連線版"
git branch -M main
git remote add origin https://github.com/<你的帳號>/<repo 名稱>.git
git push -u origin main
```
- 整個 repo 約 100 MB（主要是圖片）。GitHub 單檔上限 100 MB、建議整個 repo 在 1 GB 以內，目前沒有問題；之後圖片變多可考慮 Git LFS。
- 圖片、角色立繪等素材的授權請自行確認後再把 repo 設為公開；**建議先用 Private repo**。
- **上線前務必處理 `tpl.html` 內的 `DEV_GRANT` 測試發放區塊**（會替每個存檔發放全角色與大量貨幣）。目前依你的指示保留，平衡性調整完成後再刪。

## 部署（Supabase ＋ Render）
資料（帳號、存檔、積分）放在 **Supabase**，Node 伺服器放在 **Render**（不再需要 Persistent Disk）。
1. Supabase：建立專案 → SQL Editor 貼上 `supabase/schema.sql` 執行一次 → Settings › API 取得 URL、anon key、service_role key。
2. Render：New → **Blueprint** 選這個 repo（讀根目錄 `render.yaml`），在 Environment 填入 `SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`；`GM_USER`／`GM_PASS` 是 GM 測試帳號（伺服器第一次啟動自動建立）。
3. 部署完成後開 `https://<名稱>.onrender.com`。免費方案閒置約 15 分鐘會休眠（WebSocket 會斷、喚醒要等數十秒），正式開放建議改 Starter。只能開單一實例（配對與對戰狀態在記憶體）。
4. 詳細步驟與環境變數見 `server/README.md`。

連線對戰規則：生命倍率 ×10（`PVP_MUL`）；榮譽每場最多 24、每人每日上限 500（`HONOR_CAP`，伺服器統計）；詳見 `server/README.md`。

## 玩法系統（簡述）
- **體力**：上限 150、每 60 秒回 1 點；素材關 3／5／7、劇情 10、外傳 10、魔王 20、刻印 15。**咖啡**：回復 150（可溢出，最多存 999），商店 200 綠方塊（每週限 10）／500 榮譽（每週限 2）。每天可自動補咖啡 5 次。數值都在 Excel「通用設定」「商店」。
- **自動戰鬥**：刻印關可自動接關；玩家整場親自選牌通關一次後，自動戰鬥會照那次的選牌打。
- **親密度**：汪芯惠〔高嶺之花〕、黎子瑄〔大眾情人〕、俞祥璿〔白色戀人〕、徐明娟〔城市獵人〕各 10 級（合計 100 萬白方塊），滿級獲得特殊卡面（素材放 `game/FGO/親密度/`，檔名「角色名稱[卡池].png」）。

- **每日登入**：每天一次，週間素材（週一色慾、週二憤怒…各屬性銅銀金各 5 顆）＋連續登入 7 天獎勵（綠方塊 100／白方塊 100／綠方塊 200／情書 1／皮膚券 10／金方塊 20／魔法石 10），設定在 Excel「每日登入」工作表，由伺服器記帳。
- **禮物箱**：官方可用管理網頁 `/admin`、`server/tools/send-gift.js` 或 API 派發獎勵給全體／指定玩家（需設定環境變數 `ADMIN_TOKEN`）。詳見 `server/README.md`。

## 安全邊界（簡述）
體力、咖啡次數、每日自動咖啡、親密度等級由伺服器帳本管理（Supabase），竄改本機數字無效；但**貨幣、抽卡、關卡掉落仍在客戶端**，所以「用貨幣換東西」的扣款可能被改裝客戶端略過。連線對戰採「伺服器轉送＋雙方各自模擬」，伺服器會核對登入、角色擁有／等級、出招合法性與雙方結果是否一致；榮譽有伺服器端每日上限。但不是完全由伺服器判定戰鬥，雲端存檔內容仍由客戶端上傳。若要做有實質價值的排名獎勵，建議之後把戰鬥搬到伺服器端。詳見 `server/README.md`。
