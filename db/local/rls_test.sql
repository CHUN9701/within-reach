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

\echo '===== 建立測試資料 ====='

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


\echo ''
\echo '===== 測試 1：view 的欄位隔離（結構檢查，與身分無關）====='
\echo '預期 public_hotspots 不含 ai_confidence 與 ai_estimated_value：'
SELECT
  bool_or(column_name = 'ai_estimated_value') AS 有ai估算值,
  bool_or(column_name = 'ai_confidence')      AS 有ai信心值,
  bool_or(column_name = 'ai_detected')        AS 有ai偵測旗標
FROM information_schema.columns WHERE table_name = 'public_hotspots';

\echo '預期 public_assessments 不含 confirmed_by，但含 source：'
SELECT
  bool_or(column_name = 'confirmed_by') AS 有確認人,
  bool_or(column_name = 'source')       AS 有資料來源
FROM information_schema.columns WHERE table_name = 'public_assessments';

\echo '預期 public_hotels 不含 contact_email 與 pdpa_consent：'
SELECT
  bool_or(column_name = 'contact_email') AS 有聯絡信箱,
  bool_or(column_name = 'pdpa_consent')  AS 有pdpa狀態
FROM information_schema.columns WHERE table_name = 'public_hotels';


\echo ''
\echo '===== 測試 2：anon（未登入顧客）====='
SET ROLE anon;
RESET request.jwt.claim.sub;

\echo '可見的飯店（預期只有「已同意飯店 A」1 筆）：'
SELECT name FROM public_hotels ORDER BY name;

\echo '可見的照片（預期只有 A 的 1 筆）：'
SELECT storage_path FROM public_space_photos ORDER BY storage_path;

\echo '可見的評估（預期只有 A 的 1 筆）：'
SELECT source, status FROM public_assessments;

\echo '直接讀底層 hotspots 表（預期 permission denied）：'
DO $$
BEGIN
  PERFORM 1 FROM hotspots LIMIT 1;
  RAISE NOTICE '!!! 失敗：anon 竟然讀得到 hotspots 底層表';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK：anon 讀不到 hotspots 底層表（permission denied）';
END $$;

\echo '直接讀 assessment_results_with_tier（後端用 view，預期 denied）：'
DO $$
BEGIN
  PERFORM 1 FROM assessment_results_with_tier LIMIT 1;
  RAISE NOTICE '!!! 失敗：anon 竟然讀得到 assessment_results_with_tier';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK：anon 讀不到 assessment_results_with_tier';
END $$;

RESET ROLE;


\echo ''
\echo '===== 測試 3：hotel_admin A（自己飯店已同意公開）====='
SET ROLE authenticated;
SET request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

\echo 'auth.uid() 與角色解析：'
SELECT auth.uid() AS uid, public.current_user_role() AS 角色, public.current_user_hotel_id() AS 所屬飯店;

\echo '可見的照片（預期只有自己飯店 A 的 a/1.jpg）：'
SELECT storage_path FROM space_photos ORDER BY storage_path;

\echo 'users 表可見列數（預期 1，只有自己）：'
SELECT count(*) AS 可見使用者數 FROM users;

RESET ROLE;


\echo ''
\echo '===== 測試 4：hotel_admin B（自己飯店未同意公開）====='
SET ROLE authenticated;
SET request.jwt.claim.sub = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

-- 同上：自己的 B（未同意公開仍看得到）加上公開的 A，共 2 筆。
\echo '可見的飯店（預期 2 筆：公開的 A + 自己的 B，未同意公開也看得到）：'
SELECT name FROM hotels ORDER BY name;

-- 預期 a/1.jpg + b/1.jpg 兩筆，**這不是外洩**：
-- PostgreSQL 的多條 permissive policy 是 OR 關係，所以 hotel_admin 同時保有
-- anon 級的公開讀取權。a/1.jpg 屬於已同意公開的飯店 A，測試 2 已證實連未登入
-- 的 anon 都看得到它。反向才是真正的邊界，且成立：測試 3 的 admin A 看不到
-- b/1.jpg（飯店 B 未同意公開）。
--
-- 這行原本寫「預期只有 b/1.jpg」，那是把 policy 當成互斥來想。實跑會得到兩筆，
-- 於是每次跑都像測試失敗 —— 錯的是預期，不是 policy。
\echo '可見的照片（預期 a/1.jpg + b/1.jpg：自己的 b，加上公開的 a）：'
SELECT storage_path FROM space_photos ORDER BY storage_path;

RESET ROLE;


\echo ''
\echo '===== 測試 5：internal_ops（全域讀取）====='
SET ROLE authenticated;
SET request.jwt.claim.sub = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

\echo '可見的飯店（預期 2 筆，含未同意公開的）：'
SELECT name FROM hotels ORDER BY name;

\echo '可見的照片（預期 2 筆）：'
SELECT count(*) AS 可見照片數 FROM space_photos;

\echo '可見的熱點（預期 2 筆）：'
SELECT count(*) AS 可見熱點數 FROM hotspots;

RESET ROLE;


\echo ''
\echo '===== 測試 6：跨飯店寫入應被拒 ====='
SET ROLE authenticated;
SET request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

\echo 'A 的管理員嘗試修改 B 飯店的評估值（預期影響 0 列）：'
WITH upd AS (
  UPDATE assessments SET confirmed_value = 999
  WHERE id = 'b3b3b3b3-0000-0000-0000-000000000001'
  RETURNING 1
)
SELECT count(*) AS 被改動的列數 FROM upd;

\echo 'A 的管理員嘗試上傳照片到 B 飯店（預期 policy violation）：'
DO $$
BEGIN
  INSERT INTO space_photos (hotel_id, space_type, storage_path)
  VALUES ('22222222-2222-2222-2222-222222222222', 'bedroom', 'hack/1.jpg');
  RAISE NOTICE '!!! 失敗：竟然可以寫入別家飯店';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK：跨飯店寫入被 RLS policy 拒絕';
END $$;

RESET ROLE;

ROLLBACK;
\echo ''
\echo '（已 rollback，測試資料未留存）'
