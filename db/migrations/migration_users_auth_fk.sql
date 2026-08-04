-- ---------------------------------------------------------------------------
-- users.id 參照 auth.users(id)
--
-- 對應 Stage 0 決策 #1（docs/PHASE1_開發順序.md）與 base_schema.sql 第 2 節
-- 註解裡已寫好但未執行的 DDL。
--
-- ## 為什麼一定要加
--
-- 企劃書 2.1 節決定使用 Supabase Auth，而 Auth 自己管一張 auth.users。
-- 若 public.users.id 與 auth.users.id 是兩組不相干的 UUID，RLS policy 裡的
-- auth.uid() 永遠不會等於 public.users.id ——
--
--   **所有依使用者身分的 RLS 都會靜默失效：查詢一律回 0 筆，而且不報錯。**
--
-- 失敗方式是靜默的，這是最危險的一種：畫面上看起來只是「沒有資料」，
-- 不會有任何錯誤指向權限設定。
--
-- ## 為什麼現有的 RLS 測試證明不了這件事
--
-- db/local/rls_test.sql 是**手動把相同的 UUID 同時插進 auth.users 與
-- public.users**，所以 auth.uid() = public.users.id 必然成立，無論外鍵存不存在。
-- 那份測試從結構上就偵測不到這個問題——它通過，不代表正式流程會通。
--
-- 正式流程不同：Supabase Auth 註冊時在 auth.users 產生 UUID，寫入
-- public.users 時必須把**同一個** UUID 帶進來。沒有外鍵時，帶錯或帶漏都不會
-- 被擋下。
--
-- ## 執行時機
--
-- 本次執行前實測：auth.users 3 筆、public.users **0 筆**、
-- users.id 已無 DEFAULT gen_random_uuid()。沒有既有資料需要遷移，
-- 這是加外鍵成本最低的時刻。
--
-- ## ON DELETE CASCADE 的取捨
--
-- 採 CASCADE（Supabase 慣例）：auth 帳號刪除時一併移除 public.users 那一列。
--
-- ⚠️ 但實際上這個 CASCADE 常常會失敗，因為 space_photos.uploaded_by 與
-- assessments.confirmed_by 都參照 users(id) 且未指定 ON DELETE（等同 NO ACTION）。
-- 也就是說「曾經上傳過照片或確認過數值的使用者無法被刪除」。
--
-- 對稽核而言那是正確的（企劃書 3.2.3 節要能追溯是誰確認的），但它與 PDPA 的
-- 刪除權會衝突。**PDPA 的刪除流程需要另外設計**（例如匿名化而非刪除列），
-- 不在本 migration 範圍內。這裡先讓資料完整性成立，不預先做那個決定。
-- ---------------------------------------------------------------------------

-- 可重複執行：已存在就跳過，不會因為重跑而失敗
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'users_id_fkey'
       AND conrelid = 'public.users'::regclass
  ) THEN
    RAISE NOTICE '外鍵 users_id_fkey 已存在，跳過';
    RETURN;
  END IF;

  -- 加之前先確認沒有對不上的列。直接 ALTER 也會擋下來，但錯誤訊息不會說明
  -- 是哪幾筆、更不會說明後果，這裡先講清楚
  IF EXISTS (
    SELECT 1 FROM public.users pu
     WHERE NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id = pu.id)
  ) THEN
    RAISE EXCEPTION
      'public.users 有對不上 auth.users 的列，無法建立外鍵。'
      '那些列的使用者其 RLS 目前已經是失效狀態（查詢一律回 0 筆）。'
      '請先決定要刪除或改成正確的 auth UUID。';
  END IF;

  ALTER TABLE public.users
    ADD CONSTRAINT users_id_fkey
    FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

  RAISE NOTICE '✓ 已建立 users_id_fkey → auth.users(id) ON DELETE CASCADE';
END $$;

-- 同時移除 DEFAULT，強制寫入者明確帶入 auth 的 UUID。
-- 本次執行前已無 DEFAULT，這行是為了讓這份 migration 在乾淨的資料庫上重跑時
-- 也能達到相同結果（base_schema.sql 原本有 DEFAULT gen_random_uuid()）。
ALTER TABLE public.users ALTER COLUMN id DROP DEFAULT;

COMMENT ON COLUMN public.users.id IS
  '必須等於 auth.users.id。RLS policy 以 auth.uid() 比對此欄，兩者不一致時該使用者的所有查詢會靜默回 0 筆。刻意不設 DEFAULT，強制寫入者帶入 Auth 產生的 UUID。';
