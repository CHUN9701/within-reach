-- ============================================================
-- Migration：hotspots.feature_type 從 CHECK enum 改為外鍵參照
-- 方案 B（見 regulation_standards_schema_and_seed.sql 第 2 節）
--
-- ⚠️ 這是架構變更，請先跟團隊（尤其負責第 3、5 節資料庫/API 的成員）
-- 討論確認後再執行，不要直接套用到正式環境。
-- 建議順序：先在開發分支跑一次、確認既有測試資料不受影響，再上正式庫。
-- ============================================================


-- ============================================================
-- 1. 新增 feature_catalog：所有可標註特徵的主清單
-- ============================================================
-- 設計理由：
-- hotspots.feature_type 代表「這個標註點是什麼類型的特徵」，
-- 這是獨立於「在哪個空間」的分類維度（哪個空間由 space_photos.space_type
-- 決定）。所以不能直接把 hotspots.feature_type 外鍵指向
-- regulation_standards.item_code——因為同一種 feature_type（例如
-- door_width）在不同空間會對應到不同的 regulation_standards 列
-- （客房門 vs 浴室門的門檻高差門檻不同）。
--
-- 正確做法：feature_catalog 存「特徵類型」本身，hotspots.feature_type
-- 外鍵指向這裡；實際查門檻值時，用 hotspots.feature_type +
-- space_photos.space_type 兩個條件一起去 regulation_standards 查
-- （見本檔案第 4 節的查詢範例）。

CREATE TABLE feature_catalog (
  code TEXT PRIMARY KEY,           -- 例如 'door_width'
  label TEXT NOT NULL,             -- 例如 '門淨寬'
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO feature_catalog (code, label) VALUES
  -- 原本 5 種既有值（維持相容）
  ('door_width', '門淨寬'),
  ('threshold_height', '門檻高差'),
  ('turning_radius', '迴轉半徑'),
  ('handrail_height', '扶手高度'),
  ('ramp_slope', '坡道坡度'),
  -- 依 regulation_standards seed data 新增的特徵類型
  ('path_width', '通路淨寬'),
  ('drainage_slope', '排水坡度'),
  ('drain_grate_gap', '水溝格柵縫隙'),
  ('floor_slip_resistance', '地坪防滑係數'),
  ('ramp_rest_platform_length', '坡道中間休息平台長度'),
  ('ramp_end_platform_size', '坡道端點平台尺寸'),
  ('ramp_edge_guard_height', '坡道防護緣高度'),
  ('parking_space_size', '停車位尺寸'),
  ('dropoff_marking', '下車區標線'),
  ('seating_height', '座椅高度'),
  ('operation_panel_height', '操作面板高度'),
  ('entrance_width', '出入口淨寬'),
  ('counter_height', '櫃檯/檯面高度'),
  ('hanging_object_clearance', '懸掛物淨高'),
  ('floor_decor_base_height', '地面擺設基座高度'),
  ('display_center_height', '展示/螢幕中心高度'),
  ('signage_height', '標示高度'),
  ('braille_height', '點字標示高度'),
  ('table_height', '餐桌高度'),
  ('aisle_width', '通道淨寬'),
  ('buffet_counter_height', '自助餐檯面高度'),
  ('bed_clearance', '床邊淨寬'),
  ('bed_height', '床鋪高度'),
  ('closet_rod_height', '衣櫃桿高度'),
  ('desk_height', '書桌/梳妝台高度'),
  ('emergency_button_height', '緊急求助鈕高度'),
  ('shower_space_size', '淋浴間尺寸'),
  ('bathtub_edge_height', '浴缸邊緣高度'),
  ('corridor_width', '走廊淨寬'),
  ('elevator_size', '電梯尺寸'),
  ('sink_height', '洗手台高度'),
  ('switch_height', '開關/插座高度');


-- ============================================================
-- 2. 補齊資料缺口：threshold_height 與 handrail_height
-- ============================================================
-- 原本 seed data 裡，門檻高差與扶手高度只是「附帶在其他項目的
-- spec_detail JSON 裡」（例如浴室門那筆的 threshold_height_cm），
-- 沒有獨立成一筆 regulation_standards。但既有 5 個 feature_type
-- 裡包含這兩項，為了不讓既有標註資料失去對應的門檻值，這裡補上
-- 獨立的規範列。

INSERT INTO regulation_standards
  (category, subcategory, item_code, item_name, location_type, related_space_type, related_feature_type, measurement_type, min_value, max_value, unit, spec_detail, condition_note)
VALUES
  ('guestroom', '客房衛浴', 'guestroom_bathroom_threshold', '無障礙浴室門檻高差', 'indoor', 'bathroom', 'threshold_height', 'fixed', 0, 0, 'cm', NULL, '門檻高差需為0，採用橫拉門並於門外設截水溝'),
  ('guestroom', '客房玄關、通道與床邊空間', 'guestroom_door_threshold', '無障礙客房房門門檻高差', 'indoor', 'bedroom', 'threshold_height', 'max', NULL, 0.5, 'cm', NULL, NULL),
  ('universal_facility', '公共無障礙廁所與開關', 'universal_restroom_handrail', '無障礙廁所扶手高度', 'indoor', 'bathroom', 'handrail_height', 'range', 65, 70, 'cm', NULL, NULL);


-- ============================================================
-- 3. hotspots 表：CHECK 約束改為外鍵
-- ============================================================

-- 先確認既有資料都在 feature_catalog 涵蓋範圍內（應該回傳 0 筆）
-- SELECT DISTINCT feature_type FROM hotspots
-- WHERE feature_type NOT IN (SELECT code FROM feature_catalog);

ALTER TABLE hotspots DROP CONSTRAINT IF EXISTS hotspots_feature_type_check;

ALTER TABLE hotspots
  ADD CONSTRAINT hotspots_feature_type_fkey
  FOREIGN KEY (feature_type) REFERENCES feature_catalog(code);


-- ============================================================
-- 4. 查門檻值的查詢方式（供後端 API 參考，不是 schema 變更）
-- ============================================================
-- 因為 hotspots.feature_type 只代表「特徵類型」，實際門檻值要
-- 搭配該張照片的 space_type 一起查：

-- SELECT rs.*
-- FROM hotspots h
-- JOIN space_photos sp ON sp.id = h.photo_id
-- JOIN regulation_standards rs
--   ON rs.related_feature_type = h.feature_type
--   AND (rs.related_space_type = sp.space_type OR rs.related_space_type IS NULL)
-- WHERE h.id = :hotspot_id
-- ORDER BY rs.related_space_type NULLS LAST  -- 優先取有明確 space_type 對應的那筆
-- LIMIT 1;

-- 注意：目前 seed data 裡，同一個 feature_type 在同一個
-- space_type 底下應該只會對到一筆 regulation_standards，但這點
-- 沒有資料庫層級的約束保證。建議之後幫 (related_feature_type,
-- related_space_type) 加唯一索引，避免未來 seed 資料重複造成查詢
-- 結果不穩定：
--
-- CREATE UNIQUE INDEX idx_regulation_unique_feature_space
--   ON regulation_standards (related_feature_type, related_space_type)
--   WHERE related_feature_type IS NOT NULL AND related_space_type IS NOT NULL;
--
-- 這條先不直接下，因為要先確認 seed data 沒有違反這個唯一性
-- （例如同一空間同一特徵被拆成兩筆的情況），建議實作 API 前先跑
-- 一次驗證查詢確認乾淨。


-- ============================================================
-- 5. assessments 表的後續銜接（選項，需團隊討論後再執行）
-- ============================================================
-- 目前 assessments.regulation_threshold 是寫死的 NUMERIC，
-- 改用 regulation_standards 後，可以考慮兩種做法之一：
--
-- 選項一（保守）：維持 regulation_threshold 欄位，由後端在建立
--   assessment 時，查詢 regulation_standards 把對應的門檻值複製
--   進來。優點：歷史資料不受影響，即使日後法規修改，舊 assessment
--   仍保留當時判定用的門檻值（稽核追溯更清楚）。
--
-- 選項二（動態）：新增 regulation_standard_id 外鍵，即時關聯到
--   regulation_standards，永遠反映最新門檻值。缺點：法規更新後，
--   舊的 assessment 判定結果可能跟著「改變意義」，需要額外機制
--   標記「判定當下適用的版本」。
--
-- 建議採選項一，理由是企劃書第 3.2 節已經強調 audit_log 的稽核
-- 用途——選項二會讓稽核追溯變複雜。這裡先不動 assessments 表，
-- 等你們團隊確認方向後再補 migration。
