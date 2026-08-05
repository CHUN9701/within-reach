-- ============================================================
-- RLS 與 view 欄位隔離的驗證腳本（本機用）
--
-- 目的：企劃書 7 節的權限要求若寫錯，失敗方式是**靜默的**——查詢不會
-- 報錯，只是多露出或少露出資料。所以必須實測，不能只讀 policy 推論。
--
-- 執行方式（需超級使用者，因為要插測試資料並 SET ROLE）：
--   psql -f db/local/rls_test.sql
--
-- 全部在一個交易內，最後 ROLLBACK，不留測試資料。
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 斷言輔助
--
-- 這個腳本原本把「預期」寫在 \echo 的註解裡，由人眼比對印出來的資料列。
-- 那種寫法有個致命問題：**預期本身寫錯時沒有任何東西會發現**。
-- 實際發生過一次——測試 4 的預期寫「只有 b/1.jpg」，但 permissive policy
-- 之間是 OR，正確答案是兩張。錯了三個月沒人察覺。
--
-- 現在預期一律用 expect_count() 表達，錯了會 RAISE EXCEPTION 中止腳本。
-- 人眼仍然看得到資料列（\echo 與 SELECT 都保留），但正確性不靠人眼。
--
-- 放在 pg_temp：session 結束即消失，且本腳本最後會 ROLLBACK。
-- ------------------------------------------------------------
CREATE FUNCTION pg_temp.expect_count(actual bigint, expected bigint, label text)
RETURNS void AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION '斷言失敗：% —— 預期 % 筆，實際 % 筆', label, expected, actual;
  END IF;
  RAISE NOTICE '✓ %（% 筆）', label, actual;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN RAISE NOTICE '===== 建立測試資料 ====='; END $$;

-- 兩間飯店：A 已同意公開，B 未同意
INSERT INTO hotels (id, name, address, pdpa_consent) VALUES
  ('11111111-1111-1111-1111-111111111111', '已同意飯店 A', '台北市', TRUE),
  ('22222222-2222-2222-2222-222222222222', '未同意飯店 B', '台中市', FALSE);

-- 三個帳號
INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin-a@example.com'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'admin-b@example.com'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'ops@example.com');

INSERT INTO users (id, hotel_id, role, email) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'hotel_admin', 'admin-a@example.com'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'hotel_admin', 'admin-b@example.com'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', NULL, 'internal_ops', 'ops@example.com');

-- 每間飯店一張照片、一個熱點、一筆評估。熱點刻意帶 AI 內部數值。
INSERT INTO space_photos (id, hotel_id, space_type, storage_path, has_reference_object) VALUES
  ('a1a1a1a1-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'bathroom', 'a/1.jpg', TRUE),
  ('b1b1b1b1-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'bathroom', 'b/1.jpg', FALSE);

INSERT INTO hotspots (id, photo_id, feature_type, x_coord, y_coord, ai_detected, ai_confidence, ai_estimated_value) VALUES
  ('a2a2a2a2-0000-0000-0000-000000000001', 'a1a1a1a1-0000-0000-0000-000000000001', 'door_width', 30, 50, TRUE, 0.812, 78.5),
  ('b2b2b2b2-0000-0000-0000-000000000001', 'b1b1b1b1-0000-0000-0000-000000000001', 'door_width', 40, 60, TRUE, 0.640, 74.2);

INSERT INTO assessments (id, hotspot_id, source, confirmed_value, confirmed_by, status, regulation_threshold) VALUES
  ('a3a3a3a3-0000-0000-0000-000000000001', 'a2a2a2a2-0000-0000-0000-000000000001', 'hotel_confirmed', 82, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'pass', 80),
  ('b3b3b3b3-0000-0000-0000-000000000001', 'b2b2b2b2-0000-0000-0000-000000000001', 'ai_detected', NULL, NULL, 'pending_review', 80);


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 1：view 的欄位隔離（結構檢查，與身分無關）====='; END $$;
DO $$ BEGIN RAISE NOTICE '預期 public_hotspots 不含 ai_confidence 與 ai_estimated_value：'; END $$;
SELECT
  bool_or(column_name = 'ai_estimated_value') AS 有ai估算值,
  bool_or(column_name = 'ai_confidence')      AS 有ai信心值,
  bool_or(column_name = 'ai_detected')        AS 有ai偵測旗標
FROM information_schema.columns WHERE table_name = 'public_hotspots';

DO $$ BEGIN RAISE NOTICE '預期 public_assessments 不含 confirmed_by，但含 source：'; END $$;
SELECT
  bool_or(column_name = 'confirmed_by') AS 有確認人,
  bool_or(column_name = 'source')       AS 有資料來源
FROM information_schema.columns WHERE table_name = 'public_assessments';

DO $$ BEGIN RAISE NOTICE '預期 public_hotels 不含 contact_email 與 pdpa_consent：'; END $$;
SELECT
  bool_or(column_name = 'contact_email') AS 有聯絡信箱,
  bool_or(column_name = 'pdpa_consent')  AS 有pdpa狀態
FROM information_schema.columns WHERE table_name = 'public_hotels';

-- 欄位隔離是企劃書 7 節的硬要求，且 RLS 無法達成（RLS 是 row-level，不能隱藏
-- 欄位），完全靠 view 的欄位清單。而 Postgres 建立 view 時就把欄位清單凍結，
-- 日後底層表加欄位 view 不會自動帶出——反過來說，若有人重建 view 時不慎用了
-- SELECT *，內部欄位會在無聲無息中外洩。所以這一節必須是斷言不是目視。
DO $$
DECLARE leaked text;
BEGIN
  SELECT string_agg(format('%s.%s', table_name, column_name), '、')
    INTO leaked
    FROM information_schema.columns
   WHERE (table_name = 'public_hotspots'
          AND column_name IN ('ai_estimated_value', 'ai_confidence'))
      OR (table_name = 'public_assessments' AND column_name = 'confirmed_by')
      OR (table_name = 'public_hotels'
          AND column_name IN ('contact_email', 'pdpa_consent'));

  IF leaked IS NOT NULL THEN
    RAISE EXCEPTION '斷言失敗：顧客端 view 外洩內部欄位 —— %（企劃書 7 節、3.2.2 節）', leaked;
  END IF;
  RAISE NOTICE '✓ 顧客端 view 未外洩任何內部欄位';

  -- source 反過來是「必須存在」：少了它顧客會看到沒有信任標示的數值
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'public_assessments' AND column_name = 'source'
  ) THEN
    RAISE EXCEPTION '斷言失敗：public_assessments 缺少 source 欄位（企劃書 3.2.1 節）';
  END IF;
  RAISE NOTICE '✓ public_assessments 保有 source 欄位';
END $$;


-- ------------------------------------------------------------
-- 測試 1b：審核維度的欄位隔離（T007）
--
-- 以 pg_catalog 查詢，不用 information_schema。
--
-- 憲章技術約束明訂這一點，理由在這裡格外要緊：information_schema 會**依
-- 查詢者的權限過濾**。若這段在權限不足的角色下執行，它會回 0 列，於是
-- 「找不到外洩欄位」——測試通過，但通過的原因是它什麼都看不到。
--
-- 一個在最該報警時最容易靜默通過的檢查，正是本專案已經栽過的那種跟頭。
-- 上面既有的三段仍用 information_schema，執行時機在 SET ROLE 之前所以
-- 目前有效，但同樣該遷移——已記入 tasks.md 的後續項目。
-- ------------------------------------------------------------
DO $$
DECLARE
  missing text;
  leaked text;
BEGIN
  -- 必須帶出：顧客要能分辨已審核／未審核（FR-013），並得知審核涵蓋的
  -- 範圍（FR-021）。少了 review_scope_version，顧客只知道「審過了」而
  -- 不知道審了什麼——FR-021 明訂那視為違反 FR-017。
  SELECT string_agg(c.expected, '、')
    INTO missing
    FROM (VALUES ('review_status'), ('reviewed_at'), ('review_scope_version'))
         AS c(expected)
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_catalog.pg_attribute a
       JOIN pg_catalog.pg_class cl ON cl.oid = a.attrelid
       JOIN pg_catalog.pg_namespace n ON n.oid = cl.relnamespace
      WHERE n.nspname = 'public'
        AND cl.relname = 'public_assessments'
        AND a.attname = c.expected
        AND a.attnum > 0
        AND NOT a.attisdropped
   );

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION '斷言失敗：public_assessments 缺少審核維度欄位 —— %（FR-013、FR-021）', missing;
  END IF;
  RAISE NOTICE '✓ public_assessments 帶出 review_status / reviewed_at / review_scope_version';

  -- 必須不帶出：reviewed_by 是「哪一位員工審核的」，屬個資。
  -- 與 confirmed_by 同一個理由，顧客不需要也不該知道。
  SELECT string_agg(a.attname, '、')
    INTO leaked
    FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class cl ON cl.oid = a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = cl.relnamespace
   WHERE n.nspname = 'public'
     AND cl.relname = 'public_assessments'
     AND a.attname IN ('reviewed_by', 'confirmed_by')
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF leaked IS NOT NULL THEN
    RAISE EXCEPTION '斷言失敗：public_assessments 外洩個資欄位 —— %', leaked;
  END IF;
  RAISE NOTICE '✓ public_assessments 未帶出 reviewed_by 與 confirmed_by';
END $$;


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 2：anon（未登入顧客）====='; END $$;
SET ROLE anon;
RESET request.jwt.claim.sub;

DO $$ BEGIN RAISE NOTICE '可見的飯店（預期只有「已同意飯店 A」1 筆）：'; END $$;
SELECT name FROM public_hotels ORDER BY name;
SELECT pg_temp.expect_count(count(*), 1, 'anon 可見飯店') FROM public_hotels WHERE id IN ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');

DO $$ BEGIN RAISE NOTICE '可見的照片（預期只有 A 的 1 筆）：'; END $$;
SELECT storage_path FROM public_space_photos ORDER BY storage_path;
SELECT pg_temp.expect_count(count(*), 1, 'anon 可見照片') FROM public_space_photos WHERE id IN ('a1a1a1a1-0000-0000-0000-000000000001','b1b1b1b1-0000-0000-0000-000000000001');

DO $$ BEGIN RAISE NOTICE '可見的評估（預期只有 A 的 1 筆）：'; END $$;
SELECT source, status FROM public_assessments WHERE id IN ('a3a3a3a3-0000-0000-0000-000000000001','b3b3b3b3-0000-0000-0000-000000000001');
SELECT pg_temp.expect_count(count(*), 1, 'anon 可見評估') FROM public_assessments WHERE id IN ('a3a3a3a3-0000-0000-0000-000000000001','b3b3b3b3-0000-0000-0000-000000000001');

-- 審核維度的實際讀取（T007）。
--
-- 上面測試 1b 驗的是 view 的欄位清單，這裡驗的是 anon 這個角色真的讀得到
-- 值。兩者不能互相取代：欄位存在於 view 但 GRANT 沒給，一樣拿不到。
DO $$ BEGIN RAISE NOTICE 'anon 讀取審核維度（預期 review_status 有值，且為 unreviewed）：'; END $$;
SELECT review_status, review_scope_version FROM public_assessments WHERE id IN ('a3a3a3a3-0000-0000-0000-000000000001','b3b3b3b3-0000-0000-0000-000000000001');
SELECT pg_temp.expect_count(count(*), 1, 'anon 讀得到 review_status')
  FROM public_assessments WHERE review_status IS NOT NULL AND id IN ('a3a3a3a3-0000-0000-0000-000000000001','b3b3b3b3-0000-0000-0000-000000000001');

-- 既有列的預設值必須是 unreviewed。
-- 這一條看似瑣碎，但它守的是 migration 的相容性承諾：既有資料確實未經
-- 平台審核，預設值寫錯（例如寫成 reviewed）就是憑空宣稱平台審過了。
SELECT pg_temp.expect_count(count(*), 1, 'anon 看到的既有評估為 unreviewed')
  FROM public_assessments WHERE review_status = 'unreviewed' AND id IN ('a3a3a3a3-0000-0000-0000-000000000001','b3b3b3b3-0000-0000-0000-000000000001');

-- audit_log 的隔離（T007）。
--
-- ⚠️ 這裡刻意**不用**「PERFORM 一下、接 insufficient_privilege」的寫法。
--
-- 反向驗證時發現那種寫法會因為錯的理由通過：即使把 audit_log 的 SELECT
-- 權限 GRANT 給 anon，斷言仍然「通過」——因為 RLS policy 求值時要呼叫
-- public.current_user_role()，而 anon 對該函式沒有 EXECUTE，於是照樣拋
-- insufficient_privilege。錯誤碼一樣，來源完全不同。
--
-- 也就是說那個斷言驗的是「有某種權限不足」，不是「表權限已被收回」。
-- 它在最該報警的情境下（表權限被誤放開）依然是綠的。
--
-- 本專案的三次事故有兩次是同一個病：一份無論如何都會通過的測試。
-- 改為直接斷言權限本身，那是可證偽的。
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.audit_log', 'SELECT') THEN
    RAISE EXCEPTION '斷言失敗：anon 具有 audit_log 的 SELECT 權限 —— 變更歷程含每一次變更的變更者身分，屬個資，且 FR-010 要求歷程不可被顧客端觸及';
  END IF;
  RAISE NOTICE '✓ anon 無 audit_log 的 SELECT 權限';

  -- authenticated **有** SELECT，這是刻意的：audit_log_select_own policy
  -- 讓飯店管理員讀自己飯店的稽核紀錄，audit_log_select_ops 讓營運端讀全部。
  -- 後端以 withRole('authenticated') 查詢，由 RLS 逐列篩選，而不是用
  -- service_role 繞過 RLS——後者一旦端點的過濾條件寫錯就是全洩。
  --
  -- ⚠️ 因此 authenticated 的隔離**完全依賴 RLS 有開且 FORCE**。
  -- 少了任何一個，這個角色就讀得到全部稽核紀錄。以下斷言守的就是這件事。
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'audit_log'
       AND c.relrowsecurity AND c.relforcerowsecurity
  ) THEN
    RAISE EXCEPTION '斷言失敗：audit_log 未同時啟用 ROW LEVEL SECURITY 與 FORCE —— authenticated 有本表的 SELECT 權限，隔離完全依賴 RLS';
  END IF;
  RAISE NOTICE '✓ audit_log 的 RLS 已啟用且 FORCE（authenticated 的隔離依賴於此）';
END $$;

-- 行為面另外驗一次：即使權限設定正確，也要確認實際讀取確實被擋。
-- 兩者互補——上面驗的是宣告，這裡驗的是執行。
DO $$ BEGIN RAISE NOTICE '直接讀 audit_log（預期被拒）：'; END $$;
DO $$
BEGIN
  PERFORM 1 FROM audit_log LIMIT 1;
  RAISE EXCEPTION '斷言失敗：anon 竟然讀得到 audit_log';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE '✓ anon 實際讀取 audit_log 被拒';
END $$;

-- 這兩個 DO 區塊原本在洩漏發生時只 RAISE NOTICE，腳本照樣跑完、照樣算通過。
-- 與註解式預期同一個病：失敗不會讓任何東西變紅。改為 RAISE EXCEPTION。
--
-- 注意：預期失敗的查詢一定要包在有 EXCEPTION 處理的 plpgsql 區塊內。
-- plpgsql 的 EXCEPTION 子句會開一個隱含 subtransaction，錯誤只回捲到區塊起點；
-- 若直接在交易中執行預期會失敗的裸 SQL，交易會進入 aborted 狀態，之後每一句
-- 都回 25P02，真正的錯誤碼就驗不到了。
DO $$ BEGIN RAISE NOTICE '直接讀底層 hotspots 表（預期 permission denied）：'; END $$;
DO $$
BEGIN
  PERFORM 1 FROM hotspots LIMIT 1;
  RAISE EXCEPTION '斷言失敗：anon 竟然讀得到 hotspots 底層表（企劃書 7 節的欄位隔離已破）';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE '✓ anon 讀不到 hotspots 底層表（permission denied）';
END $$;

DO $$ BEGIN RAISE NOTICE '直接讀 assessment_results_with_tier（後端用 view，預期 denied）：'; END $$;
DO $$
BEGIN
  PERFORM 1 FROM assessment_results_with_tier LIMIT 1;
  RAISE EXCEPTION '斷言失敗：anon 竟然讀得到 assessment_results_with_tier';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE '✓ anon 讀不到 assessment_results_with_tier';
END $$;

RESET ROLE;


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 3：hotel_admin A（自己飯店已同意公開）====='; END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

DO $$ BEGIN RAISE NOTICE 'auth.uid() 與角色解析：'; END $$;
SELECT auth.uid() AS uid, public.current_user_role() AS 角色, public.current_user_hotel_id() AS 所屬飯店;

-- A 的飯店 pdpa_consent = TRUE，所以 select_public 與 select_own 命中的都是
-- 同一張 a/1.jpg；B 的照片既非公開也非自己的，看不到。合計 1 張。
DO $$ BEGIN RAISE NOTICE '可見的照片（預期只有自己飯店 A 的 a/1.jpg，1 筆）：'; END $$;
SELECT storage_path FROM space_photos ORDER BY storage_path;
SELECT pg_temp.expect_count(count(*), 1, 'admin A 可見照片') FROM space_photos WHERE id IN ('a1a1a1a1-0000-0000-0000-000000000001','b1b1b1b1-0000-0000-0000-000000000001');

DO $$ BEGIN RAISE NOTICE 'users 表可見列數（預期 1，只有自己）：'; END $$;
SELECT count(*) AS 可見使用者數 FROM users WHERE id IN ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-cccc-cccc-cccccccccccc');
SELECT pg_temp.expect_count(count(*), 1, 'admin A 可見使用者') FROM users WHERE id IN ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-cccc-cccc-cccccccccccc');

RESET ROLE;


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 4：hotel_admin B（自己飯店未同意公開）====='; END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

-- ⚠️ 這兩個預期原本都寫錯，2026-08 修正。
--
-- 同一個 command 上的多個 permissive policy 是以 **OR** 合併的，不是 AND，
-- 而 hotels_select_public / space_photos_select_public 都**沒有 TO 子句**，
-- 等同 TO PUBLIC，對 authenticated 一樣生效。所以飯店 B 的管理員會同時
-- 命中「自己的」與「已公開的」兩條 policy：
--
--   hotels        ← 自己的 B（select_own）＋ 已公開的 A（select_public）＝ 2
--   space_photos  ← 自己的 b/1.jpg ＋ A 的 a/1.jpg（A 已同意公開）＝ 2
--
-- 這是**正確行為**，不是漏洞：A 的資料本來就對所有人公開，B 的管理員身分
-- 不會讓他看得更少。要限制成「只看自己的」得加 RESTRICTIVE policy 或 TO 子句，
-- 但那會讓飯店端看不到公開資料，並非需求。
DO $$ BEGIN RAISE NOTICE '可見的飯店（預期 2 筆：自己的 B ＋ 已公開的 A）：'; END $$;
SELECT name FROM hotels ORDER BY name;
SELECT pg_temp.expect_count(count(*), 2, 'admin B 可見飯店') FROM hotels WHERE id IN ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');

DO $$ BEGIN RAISE NOTICE '可見的照片（預期 2 筆：自己的 b/1.jpg ＋ 已公開的 a/1.jpg）：'; END $$;
SELECT storage_path FROM space_photos ORDER BY storage_path;
SELECT pg_temp.expect_count(count(*), 2, 'admin B 可見照片') FROM space_photos WHERE id IN ('a1a1a1a1-0000-0000-0000-000000000001','b1b1b1b1-0000-0000-0000-000000000001');

RESET ROLE;


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 5：internal_ops（全域讀取）====='; END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

DO $$ BEGIN RAISE NOTICE '可見的飯店（預期 2 筆，含未同意公開的）：'; END $$;
SELECT name FROM hotels ORDER BY name;
SELECT pg_temp.expect_count(count(*), 2, 'internal_ops 可見飯店') FROM hotels WHERE id IN ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');

DO $$ BEGIN RAISE NOTICE '可見的照片（預期 2 筆）：'; END $$;
SELECT count(*) AS 可見照片數 FROM space_photos WHERE id IN ('a1a1a1a1-0000-0000-0000-000000000001','b1b1b1b1-0000-0000-0000-000000000001');
SELECT pg_temp.expect_count(count(*), 2, 'internal_ops 可見照片') FROM space_photos WHERE id IN ('a1a1a1a1-0000-0000-0000-000000000001','b1b1b1b1-0000-0000-0000-000000000001');

DO $$ BEGIN RAISE NOTICE '可見的熱點（預期 2 筆）：'; END $$;
SELECT count(*) AS 可見熱點數 FROM hotspots WHERE id IN ('a2a2a2a2-0000-0000-0000-000000000001','b2b2b2b2-0000-0000-0000-000000000001');
SELECT pg_temp.expect_count(count(*), 2, 'internal_ops 可見熱點') FROM hotspots WHERE id IN ('a2a2a2a2-0000-0000-0000-000000000001','b2b2b2b2-0000-0000-0000-000000000001');

RESET ROLE;


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 6：跨飯店寫入應被拒 ====='; END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- 這一組是整份腳本裡後果最嚴重的兩項：跨飯店寫入若真的成功，等於任何一家
-- 飯店都能竄改同業的無障礙資料。原本兩項都不會讓腳本失敗——UPDATE 只是印出
-- 列數由人眼看，INSERT 成功時只 RAISE NOTICE。改為斷言。
DO $$ BEGIN RAISE NOTICE 'A 的管理員嘗試修改 B 飯店的評估值（預期影響 0 列）：'; END $$;
WITH upd AS (
  UPDATE assessments SET confirmed_value = 999
  WHERE id = 'b3b3b3b3-0000-0000-0000-000000000001'
  RETURNING 1
)
SELECT pg_temp.expect_count(count(*), 0, '跨飯店 UPDATE 被擋下（影響列數）') FROM upd;

-- 注意這裡失敗的形式與 UPDATE 不同：
-- UPDATE 被 RLS 擋下時不會報錯，只是符合 USING 的列數為 0，靜默影響 0 列；
-- INSERT 被 WITH CHECK 擋下時會拋 42501（insufficient_privilege）。
-- 兩種都要驗，只驗其中一種會漏掉另一半。
DO $$ BEGIN RAISE NOTICE 'A 的管理員嘗試上傳照片到 B 飯店（預期 policy violation）：'; END $$;
DO $$
BEGIN
  INSERT INTO space_photos (hotel_id, space_type, storage_path)
  VALUES ('22222222-2222-2222-2222-222222222222', 'bedroom', 'hack/1.jpg');
  RAISE EXCEPTION '斷言失敗：A 的管理員竟然可以寫入 B 飯店——跨飯店寫入未被 RLS 擋下';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE '✓ 跨飯店寫入被 RLS policy 拒絕';
END $$;

RESET ROLE;

ROLLBACK;
DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '（已 rollback，測試資料未留存）'; END $$;
