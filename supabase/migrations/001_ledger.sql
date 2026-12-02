-- 已經建立過資料表的專案：只要執行這一段（體力／咖啡／親密度的帳本欄位）
-- 全新專案請直接執行 ../schema.sql，不需要這個檔案。
alter table public.player_state add column if not exists ledger jsonb;
