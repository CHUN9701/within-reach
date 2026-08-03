-- ============================================================
-- 本機開發用的 Supabase auth schema 替身
--
-- ⚠️⚠️ 絕對不要在 Supabase 上執行這個檔案 ⚠️⚠️
--
-- Supabase 已經有真正的 auth schema、auth.users 表、auth.uid() 函式，
-- 以及 anon / authenticated / service_role 三個角色。在 Supabase 上跑這個
-- 檔案會嘗試覆蓋 Auth 的核心物件。
--
-- 用途：本機的純 PostgreSQL 沒有 auth schema，而 base_schema.sql 的
-- users.id 參照 auth.users(id)。這份替身讓四份 migration 與 RLS policy
-- 能在本機完整跑過並驗證，不必等雲端專案建好。
--
-- 執行順序（本機）：
--   db/local/auth_stub.sql   ← 只有本機需要
--   db/migrations/base_schema.sql
--   db/migrations/regulation_standards_schema_and_seed.sql
--   db/migrations/migration_feature_type_to_fk.sql
--   db/migrations/migration_add_accessibility_friendliness_score.sql
--   db/migrations/rls_and_public_views.sql
--
-- 本機測得到的：RLS policy 邏輯、GRANT/REVOKE、view 的欄位隔離。
-- 本機測不到的：真實 JWT 簽發、Auth 註冊流程、Storage。
-- ============================================================


CREATE SCHEMA IF NOT EXISTS auth;


-- ------------------------------------------------------------
-- auth.users：只放 base_schema.sql 外鍵會用到的欄位
-- ------------------------------------------------------------
-- 真正的 auth.users 欄位遠多於此（encrypted_password、confirmed_at、
-- raw_app_meta_data 等），但本專案只依賴 id 與 email。

CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT now()
);


-- ------------------------------------------------------------
-- auth.uid()：回傳當前請求的使用者 id
-- ------------------------------------------------------------
-- Supabase 的真實實作是從 JWT claims 取 sub：
--   nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
--
-- 本機沒有 JWT，改用一個可以手動設定的 session 變數，方便測試時切換身分：
--   SET request.jwt.claim.sub = '<uuid>';   -- 模擬某使用者登入
--   RESET request.jwt.claim.sub;            -- 模擬未登入（回傳 NULL）
--
-- 行為與真實版本一致的關鍵：未設定時回傳 NULL，而不是報錯。RLS policy
-- 依賴這一點——未登入時條件應為 NULL（視為不成立），而非讓查詢炸掉。

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;


-- ------------------------------------------------------------
-- Supabase 的三個內建角色
-- ------------------------------------------------------------
-- anon           未登入的匿名請求
-- authenticated  已登入的請求
-- service_role   繞過 RLS 的後端角色（BYPASSRLS）
--
-- 本機建成 NOLOGIN 角色，只用於測試 GRANT/REVOKE 與 RLS 是否正確套用。
-- 測試時以 SET ROLE 切換。

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END
$$;

-- Supabase 預設給這些角色 usage on public，這裡比照
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- RLS policy 會直接呼叫 auth.uid()，而 policy 是以查詢者的身分求值，
-- 所以 anon / authenticated 必須有 auth schema 的 usage 與該函式的 execute。
-- 真實 Supabase 預設就有這些授權；替身若漏掉，policy 求值會因權限不足而
-- 報錯，看起來像 migration 寫錯。
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
