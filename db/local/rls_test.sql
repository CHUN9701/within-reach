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


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 2：anon（未登入顧客）====='; END $$;
SET ROLE anon;
RESET request.jwt.claim.sub;

DO $$ BEGIN RAISE NOTICE '可見的飯店（預期只有「已同意飯店 A」1 筆）：'; END $$;
SELECT name FROM public_hotels ORDER BY name;
SELECT pg_temp.expect_count(count(*), 1, 'anon 可見飯店') FROM public_hotels;

DO $$ BEGIN RAISE NOTICE '可見的照片（預期只有 A 的 1 筆）：'; END $$;
SELECT storage_path FROM public_space_photos ORDER BY storage_path;
SELECT pg_temp.expect_count(count(*), 1, 'anon 可見照片') FROM public_space_photos;

DO $$ BEGIN RAISE NOTICE '可見的評估（預期只有 A 的 1 筆）：'; END $$;
SELECT source, status FROM public_assessments;
SELECT pg_temp.expect_count(count(*), 1, 'anon 可見評估') FROM public_assessments;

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
SELECT pg_temp.expect_count(count(*), 1, 'admin A 可見照片') FROM space_photos;

DO $$ BEGIN RAISE NOTICE 'users 表可見列數（預期 1，只有自己）：'; END $$;
SELECT count(*) AS 可見使用者數 FROM users;
SELECT pg_temp.expect_count(count(*), 1, 'admin A 可見使用者') FROM users;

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
SELECT pg_temp.expect_count(count(*), 2, 'admin B 可見飯店') FROM hotels;

DO $$ BEGIN RAISE NOTICE '可見的照片（預期 2 筆：自己的 b/1.jpg ＋ 已公開的 a/1.jpg）：'; END $$;
SELECT storage_path FROM space_photos ORDER BY storage_path;
SELECT pg_temp.expect_count(count(*), 2, 'admin B 可見照片') FROM space_photos;

RESET ROLE;


DO $$ BEGIN RAISE NOTICE ''; END $$;
DO $$ BEGIN RAISE NOTICE '===== 測試 5：internal_ops（全域讀取）====='; END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

DO $$ BEGIN RAISE NOTICE '可見的飯店（預期 2 筆，含未同意公開的）：'; END $$;
SELECT name FROM hotels ORDER BY name;
SELECT pg_temp.expect_count(count(*), 2, 'internal_ops 可見飯店') FROM hotels;

DO $$ BEGIN RAISE NOTICE '可見的照片（預期 2 筆）：'; END $$;
SELECT count(*) AS 可見照片數 FROM space_photos;
SELECT pg_temp.expect_count(count(*), 2, 'internal_ops 可見照片') FROM space_photos;

DO $$ BEGIN RAISE NOTICE '可見的熱點（預期 2 筆）：'; END $$;
SELECT count(*) AS 可見熱點數 FROM hotspots;
SELECT pg_temp.expect_count(count(*), 2, 'internal_ops 可見熱點') FROM hotspots;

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
