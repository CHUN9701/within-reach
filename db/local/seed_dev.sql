-- ============================================================
-- 開發用測試資料（本機）
--
-- ⚠️ 不要在 Supabase 正式環境執行。這裡的 auth.users 列是替身資料，
-- 正式環境的使用者由 Supabase Auth 建立。
--
-- 目的：讓 API 開發有東西可回。刻意涵蓋所有分支情況，而不是只放
-- 「一切正常」的樣本 —— 只有 happy path 的測試資料會讓錯誤處理永遠測不到。
--
-- 涵蓋的情況：
--   飯店 A  pdpa_consent = TRUE   已同意公開，顧客端看得到
--   飯店 B  pdpa_consent = FALSE  未同意，顧客端一律看不到
--   飯店 C  pdpa_consent = TRUE   有整體評分（tiered），測級距判定
--
--   三種 source 都有：hotel_confirmed / ai_detected / unverified
--   三種 status 都有：pass / attention / pending_review
--   有 AI 內部數值的熱點（測 view 是否成功隔離欄位）
--   unverified 的評估：confirmed_value 為 NULL（測前端「尚無資訊」路徑）
--
-- 執行：psql -f db/local/seed_dev.sql
-- 可重複執行：開頭會清空業務資料，但保留 42 筆法規 seed
-- ============================================================

-- 清空業務資料。順序照相依性反向，audit_log 先刪否則會擋住 assessments
TRUNCATE audit_log, assessments, hotspots, space_photos, users CASCADE;
DELETE FROM hotels;
DELETE FROM auth.users;


-- ------------------------------------------------------------
-- 帳號
-- ------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'admin-a@hotel-a.example.com'),
  ('a0000000-0000-4000-8000-000000000002', 'admin-b@hotel-b.example.com'),
  ('a0000000-0000-4000-8000-000000000003', 'admin-c@hotel-c.example.com'),
  ('a0000000-0000-4000-8000-000000000009', 'ops@taiwan-hotel-safety.example.com');


-- ------------------------------------------------------------
-- 飯店
-- ------------------------------------------------------------
INSERT INTO hotels (id, name, address, lat, lng, contact_email, pdpa_consent) VALUES
  ('11111111-1111-4111-8111-111111111111', '晴海行旅 台北中山', '台北市中山區南京東路一段 12 號',
   25.0522, 121.5326, 'contact@hotel-a.example.com', TRUE),
  ('22222222-2222-4222-8222-222222222222', '蘭陽礁溪溫泉會館', '宜蘭縣礁溪鄉溫泉路 88 號',
   24.8266, 121.7734, 'contact@hotel-b.example.com', FALSE),
  ('33333333-3333-4333-8333-333333333333', '日月潭涵光行館', '南投縣魚池鄉水社村中山路 55 號',
   23.8571, 120.9153, 'contact@hotel-c.example.com', TRUE);


-- ------------------------------------------------------------
-- 使用者（id 必須與 auth.users 一致）
-- ------------------------------------------------------------
INSERT INTO users (id, hotel_id, role, email) VALUES
  ('a0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'hotel_admin', 'admin-a@hotel-a.example.com'),
  ('a0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'hotel_admin', 'admin-b@hotel-b.example.com'),
  ('a0000000-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333', 'hotel_admin', 'admin-c@hotel-c.example.com'),
  ('a0000000-0000-4000-8000-000000000009', NULL,                                   'internal_ops', 'ops@taiwan-hotel-safety.example.com');


-- ------------------------------------------------------------
-- 照片
-- ------------------------------------------------------------
-- has_reference_object 刻意有 TRUE 與 FALSE 兩種（企劃書 3.2.4 節：
-- 有參考物入鏡的照片，AI 估算誤差可從 15–25% 降到 5–10%）
INSERT INTO space_photos (id, hotel_id, space_type, storage_path, captured_at, has_reference_object, uploaded_by) VALUES
  ('b1000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'entrance', 'hotel-a/entrance-01.jpg', '2026-06-01 10:00+08', TRUE,  'a0000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'bathroom', 'hotel-a/bathroom-01.jpg', '2026-06-01 10:20+08', FALSE, 'a0000000-0000-4000-8000-000000000001'),
  ('b2000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'bedroom',  'hotel-b/bedroom-01.jpg',  '2026-06-02 14:00+08', FALSE, 'a0000000-0000-4000-8000-000000000002'),
  ('b3000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'ramp',     'hotel-c/ramp-01.jpg',     '2026-06-03 09:00+08', TRUE,  'a0000000-0000-4000-8000-000000000003');


-- ------------------------------------------------------------
-- 熱點
-- ------------------------------------------------------------
-- x_coord / y_coord 用 0–100（Stage 0 決策 #3：以前端既有的百分比為準）
-- ai_estimated_value 與 ai_confidence 是內部欄位，顧客端的 view 必須排除
INSERT INTO hotspots (id, photo_id, feature_type, x_coord, y_coord, ai_detected, ai_confidence, ai_estimated_value) VALUES
  -- 飯店 A 玄關：門淨寬（飯店已確認）＋ 門檻高差（AI 初判）
  ('c1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'door_width',       24, 58, TRUE,  0.874, 81.2),
  ('c1000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001', 'threshold_height', 33, 87, TRUE,  0.712,  2.4),
  -- 飯店 A 浴室：迴轉半徑（尚無資訊，AI 沒偵測到）
  ('c1000000-0000-4000-8000-000000000003', 'b1000000-0000-4000-8000-000000000002', 'turning_radius',   50, 45, FALSE, NULL,  NULL),
  -- 飯店 B 臥室（未同意公開，顧客端不該看到）
  ('c2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'door_width',       40, 60, TRUE,  0.640, 74.2),
  -- 飯店 C 坡道：坡度 + 整體無障礙友善度評分（tiered）
  ('c3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'ramp_slope',       30, 70, TRUE,  0.803, 0.0714),
  ('c3000000-0000-4000-8000-000000000002', 'b3000000-0000-4000-8000-000000000001', 'accessibility_friendliness_score', 50, 50, FALSE, NULL, NULL);


-- ------------------------------------------------------------
-- 評估結果
-- ------------------------------------------------------------
-- source 與 status 的組合刻意涵蓋所有情況：
--   hotel_confirmed + pass            已確認且符合
--   ai_detected     + attention       初判且未達門檻
--   unverified      + pending_review  尚無資訊（confirmed_value 為 NULL）
--
-- 注意 unverified 這筆：confirmed_value 是 NULL，而 status 是
-- pending_review 而非 attention。企劃書 1.3 節「誠實表態，不硬猜」——
-- 沒有資料不等於不合格。
INSERT INTO assessments (id, hotspot_id, source, confirmed_value, confirmed_by, status, regulation_threshold, notes) VALUES
  ('d1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001',
   'hotel_confirmed', 82, 'a0000000-0000-4000-8000-000000000001', 'pass', 80, '2026-06 現場捲尺實測'),
  ('d1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000002',
   'ai_detected', NULL, NULL, 'attention', 2, '系統初判高於門檻，待飯店確認'),
  ('d1000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000003',
   'unverified', NULL, NULL, 'pending_review', 150, NULL),
  ('d2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001',
   'ai_detected', NULL, NULL, 'attention', 80, NULL),
  ('d3000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000001',
   'hotel_confirmed', 0.0625, 'a0000000-0000-4000-8000-000000000003', 'pass', 0.0833, '1/16 坡度，優於 1/12 門檻');


-- ------------------------------------------------------------
-- 稽核紀錄
-- ------------------------------------------------------------
-- 企劃書 3.2.3 節：爭議時要能回溯是誰、何時、依據什麼改的
INSERT INTO audit_log (assessment_id, changed_by, old_value, new_value) VALUES
  ('d1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
   '{"source":"ai_detected","confirmed_value":null,"status":"pending_review"}'::jsonb,
   '{"source":"hotel_confirmed","confirmed_value":82,"status":"pass"}'::jsonb);


-- ------------------------------------------------------------
-- 級距數值
-- ------------------------------------------------------------
-- ⚠️ 這是**本機開發用的暫定值**，不是團隊定案的級距（見
-- db/migrations/README.md 待決事項第 1 項）。實際數值需另行決定。
--
-- 滿足兩個硬條件：最低組 min_percent 為 0、各組連續不留空隙。
-- 查詢只比對 min_percent 並取 tier_order 最高組，所以交界值歸給較高組：
-- 30 → 部分符合、60 → 符合。
INSERT INTO regulation_standard_tiers
  (regulation_item_code, tier_order, min_percent, max_percent, tier_label, tier_description)
VALUES
  ('overall_accessibility_score', 1,  0,  30, '不符合',   '整體無障礙友善度偏低，需優先改善'),
  ('overall_accessibility_score', 2, 30,  60, '部分符合', '具備基本無障礙條件，但仍有明顯待改善項目'),
  ('overall_accessibility_score', 3, 60, 100, '符合',     '整體無障礙友善度良好')
ON CONFLICT (regulation_item_code, tier_order) DO NOTHING;


-- 飯店 C 的整體評分：78 分，依上面級距應落在「符合」
INSERT INTO assessments (id, hotspot_id, source, status, score_percent, regulation_tier_id, notes)
SELECT
  'd3000000-0000-4000-8000-000000000002',
  'c3000000-0000-4000-8000-000000000002',
  'hotel_confirmed',
  'pass',
  78,
  t.id,
  '本機測試用評分'
FROM regulation_standard_tiers t
WHERE t.regulation_item_code = 'overall_accessibility_score'
  AND t.min_percent <= 78
ORDER BY t.tier_order DESC
LIMIT 1;


-- ------------------------------------------------------------
-- 檢查
-- ------------------------------------------------------------
\echo ''
\echo '===== seed 結果 ====='
SELECT 'hotels' AS 表, count(*) FROM hotels
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'space_photos', count(*) FROM space_photos
UNION ALL SELECT 'hotspots', count(*) FROM hotspots
UNION ALL SELECT 'assessments', count(*) FROM assessments
UNION ALL SELECT 'audit_log', count(*) FROM audit_log
UNION ALL SELECT 'regulation_standard_tiers', count(*) FROM regulation_standard_tiers
ORDER BY 1;

\echo ''
\echo '整體評分的級距判定（78 分應為「符合」）：'
SELECT score_percent, tier_label, tier_min_percent, tier_max_percent
FROM assessment_results_with_tier
WHERE score_percent IS NOT NULL;

\echo ''
\echo 'source 與 status 的組合覆蓋：'
SELECT source, status, count(*) FROM assessments GROUP BY source, status ORDER BY source, status;
