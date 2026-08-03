-- ============================================================
-- 弱勢群組可及性空間設施規範 — 資料庫 Schema + Seed Data
-- 來源文件：弱勢群組可及性空間全場域設施規範尺寸百科總彙整.docx
-- 用途：作為 taiwan-hotel-safety-check 專案的法規門檻值主資料表
--
-- ⚠️ 重要提醒（沿用企劃書第 11 節風險事項）：
-- 本文件所有數值目前視為「待查證假設值」，正式上線前仍需請法務
-- 或無障礙專業顧問核對台灣現行法規母法條文（可能因建築物年份、
-- 類型而有差異）。此 seed data 的用途是「先把結構撐起來」，
-- 不是「已核可可直接對外顯示的法規文字」。
-- ============================================================


-- ============================================================
-- 1. 新增資料表：regulation_standards（法規尺寸規範主表）
-- ============================================================
-- 設計理由：
-- 原企劃書 assessments.regulation_threshold 只能存單一數字，
-- 但這份規範文件顯示，實際的無障礙設施項目遠多於原本 5 種
-- feature_type，且很多項目是「範圍值」（如 70~80cm）、
-- 「複合尺寸」（如車位 寬350×長600cm）、或「附帶條件」
-- （如「地形特殊受限處不得小於90公分」），單一 NUMERIC 欄位
-- 無法承載。因此獨立建表，未來 assessments 可用 item_code
-- 關聯查詢，而不是把門檻值寫死在每一筆 assessment 裡。

CREATE TABLE regulation_standards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 分類（對應文件的壹/貳/參/肆/伍章節）
  category TEXT NOT NULL CHECK (category IN (
    'outdoor_facility',      -- 壹、室外設施與服務環境
    'lobby_public_space',    -- 貳、服務大廳、公共空間與走廊布景
    'dining',                -- 參、餐廳、宴會廳與休閒用餐區
    'guestroom',             -- 肆、旅宿飯店房間與無障礙客房
    'universal_facility'     -- 伍、全場域室內通用設施、衛浴與電梯
  )),
  subcategory TEXT NOT NULL,       -- 例如「室外無障礙通路與地坪」

  -- 項目識別
  item_code TEXT UNIQUE NOT NULL,  -- 短代碼，供程式與 API 查詢用，例如 'outdoor_path_width'
  item_name TEXT NOT NULL,         -- 中文項目名稱，例如「室外通路淨寬」

  -- 適用場域
  location_type TEXT NOT NULL CHECK (location_type IN ('indoor', 'outdoor', 'both')),

  -- 與現有 schema 的對應（可為 NULL，不是每個規範項目都對應到照片標註）
  related_space_type TEXT CHECK (related_space_type IN (
    'entrance', 'corridor', 'bedroom', 'bathroom', 'ramp', 'other'
  )),
  related_feature_type TEXT,       -- 對應擴充後的 feature_type（見下方第 2 節說明），先不設 CHECK 約束

  -- 數值規範
  measurement_type TEXT NOT NULL CHECK (measurement_type IN (
    'min',        -- 只有下限（≥）
    'max',        -- 只有上限（≤）
    'range',      -- 上下限都有（例如 70~80cm）
    'fixed',      -- 固定值
    'compound'    -- 複合尺寸（例如 寬350×長600cm），詳見 spec_detail
  )),
  min_value NUMERIC,
  max_value NUMERIC,
  unit TEXT CHECK (unit IN ('cm', 'mm', 'ratio', 'percent', 'degree', 'count')),
  spec_detail JSONB,               -- compound 類型的細節，例如 {"width_cm":350,"length_cm":600}

  -- 附帶條件（原文件括號內的但書文字，例如「地形特殊受限處不得小於90公分」）
  condition_note TEXT,

  is_mandatory BOOLEAN DEFAULT TRUE,  -- TRUE=強制法規門檻／FALSE=建議值（本次全部先設 TRUE，待法務複核後調整）
  source_document TEXT DEFAULT '弱勢群組可及性空間全場域設施規範尺寸百科總彙整',
  verified_by_legal BOOLEAN DEFAULT FALSE,  -- 是否已經法務/顧問核對，上線前必須全部改為 TRUE 才可對外顯示
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_regulation_standards_category ON regulation_standards(category);
CREATE INDEX idx_regulation_standards_space_type ON regulation_standards(related_space_type);


-- ============================================================
-- 2. feature_type 擴充建議（不直接改 hotspots 表，先列出對照）
-- ============================================================
-- 原企劃書 hotspots.feature_type 只有 5 種：
--   door_width, threshold_height, turning_radius, handrail_height, ramp_slope
--
-- 這份規範文件顯示實際會用到的特徵遠多於 5 種。建議做法二選一：
--
-- 方案 A（保守）：擴充 CHECK 約束的列舉值，繼續用 hotspots.feature_type。
--   優點：改動小。缺點：未來每加一種設施又要改 schema。
--
-- 方案 B（建議）：hotspots.feature_type 改參照 regulation_standards.item_code，
--   拿掉 CHECK 約束改用 FOREIGN KEY，之後新增設施項目只需要在
--   regulation_standards insert 新資料，不用動 hotspots 的 schema。
--
-- 這是架構層級的決策，需要你們團隊（尤其負責第 3、5 節的 A）
-- 確認後再動，這裡先不擅自修改 hotspots 表結構。
--
-- 若採方案 B，對應的 ALTER 語法（先列出，待確認後再執行）：
--
-- ALTER TABLE hotspots DROP CONSTRAINT hotspots_feature_type_check;
-- ALTER TABLE hotspots ADD CONSTRAINT hotspots_feature_type_fkey
--   FOREIGN KEY (feature_type) REFERENCES regulation_standards(item_code);


-- ============================================================
-- 3. Seed Data：42 項規範，依文件章節順序整理
-- ============================================================

INSERT INTO regulation_standards
  (category, subcategory, item_code, item_name, location_type, related_space_type, related_feature_type, measurement_type, min_value, max_value, unit, spec_detail, condition_note)
VALUES

-- 壹之一、室外無障礙通路與地坪
('outdoor_facility', '室外無障礙通路與地坪', 'outdoor_path_width', '室外通路淨寬', 'outdoor', 'other', 'path_width', 'min', 130, NULL, 'cm', NULL, '地形特殊受限處不得小於90公分；雙向會車建議150公分以上'),
('outdoor_facility', '室外無障礙通路與地坪', 'outdoor_longitudinal_slope', '縱向坡度', 'outdoor', 'other', 'ramp_slope', 'max', NULL, 1.0/15, 'ratio', NULL, '高低差>20公分者應設坡道；地形極度受限時不得大於1/12'),
('outdoor_facility', '室外無障礙通路與地坪', 'outdoor_cross_slope', '橫向排水坡度', 'outdoor', 'other', 'drainage_slope', 'max', NULL, 1.0/50, 'ratio', NULL, '防止輪椅或拐杖側滑（約2%）'),
('outdoor_facility', '室外無障礙通路與地坪', 'outdoor_drain_grate_gap', '水溝格柵縫隙', 'outdoor', 'other', 'drain_grate_gap', 'max', NULL, 1.3, 'cm', NULL, '孔縫需與通行方向垂直，防止輪椅細輪或拐杖卡入'),
('outdoor_facility', '室外無障礙通路與地坪', 'outdoor_floor_slip_resistance', '地坪材質防滑度', 'outdoor', 'other', 'floor_slip_resistance', 'min', 0.55, NULL, 'ratio', NULL, 'C.S.R防滑係數；室外需特別注意雨水積水環境之防滑'),

-- 壹之二、室外坡道與中間休息平台
('outdoor_facility', '室外坡道與中間休息平台', 'outdoor_ramp_slope', '室外坡道坡度', 'outdoor', 'ramp', 'ramp_slope', 'max', NULL, 1.0/12, 'ratio', NULL, '高低差≤20公分時坡度得放寬至1/10'),
('outdoor_facility', '室外坡道與中間休息平台', 'outdoor_ramp_rest_platform', '中間休息平台', 'outdoor', 'ramp', 'ramp_rest_platform_length', 'min', 150, NULL, 'cm', NULL, '高低差每達75公分須設水平休息平台'),
('outdoor_facility', '室外坡道與中間休息平台', 'outdoor_ramp_end_platform', '起點與終點端點平台', 'outdoor', 'ramp', 'ramp_end_platform_size', 'compound', NULL, NULL, 'cm', '{"width_cm":150,"depth_cm":150}', '提供轉向與煞車停等之水平淨空間'),
('outdoor_facility', '室外坡道與中間休息平台', 'outdoor_ramp_edge_guard', '兩側防護緣高度', 'outdoor', 'ramp', 'ramp_edge_guard_height', 'min', 5, NULL, 'cm', NULL, '防脫落邊條，避免車輪或拐杖滑出'),

-- 壹之三、室外車位與下車專用區
('outdoor_facility', '室外車位與下車專用區', 'outdoor_car_parking', '無障礙汽車車位', 'outdoor', 'other', 'parking_space_size', 'compound', NULL, NULL, 'cm', '{"total_width_cm":350,"length_cm":600,"parking_width_cm":200,"loading_zone_width_cm":150}', NULL),
('outdoor_facility', '室外車位與下車專用區', 'outdoor_dropoff_marking', '下車區劃設標線', 'outdoor', 'other', 'dropoff_marking', 'fixed', NULL, NULL, 'cm', '{"line_width_cm":15,"line_gap_cm":30,"label":"無障礙下車區"}', '15公分寬黃色斜線，線條間隔30公分'),
('outdoor_facility', '室外車位與下車專用區', 'outdoor_motorcycle_parking', '無障礙機車車位', 'outdoor', 'other', 'parking_space_size', 'compound', NULL, NULL, 'cm', '{"total_width_cm":220,"length_cm":200,"parking_width_cm":100,"side_transfer_width_cm":120}', NULL),

-- 壹之四、室外服務設施與公共傢俱
('outdoor_facility', '室外服務設施與公共傢俱', 'outdoor_bench_height', '戶外休息座椅/導盲犬寄放區', 'outdoor', 'other', 'seating_height', 'range', 40, 45, 'cm', '{"side_space_cm":"80x120"}', '設扶手與靠背，側邊留≥80×120公分輪椅停靠或導盲犬休息區'),
('outdoor_facility', '室外服務設施與公共傢俱', 'outdoor_kiosk_height', '戶外自動售票機/求助對講機', 'outdoor', 'other', 'operation_panel_height', 'range', 85, 120, 'cm', '{"front_space_cm":"120x120"}', '前方留≥120×120公分平整平臺，附語音提示與點字板'),
('outdoor_facility', '室外服務設施與公共傢俱', 'outdoor_gazebo_entrance', '戶外景觀涼亭/乘涼區出入口', 'outdoor', 'other', 'entrance_width', 'min', 90, NULL, 'cm', '{"turning_space_cm":150}', '入口需平整無門檻或設坡度≤1/12之斜坡，內部留≥150公分迴轉空間'),

-- 貳之一、服務大廳與接待櫃檯
('lobby_public_space', '服務大廳與接待櫃檯', 'lobby_counter_height', '無障礙服務櫃檯高度', 'indoor', 'entrance', 'counter_height', 'range', 70, 80, 'cm', '{"knee_clearance_height_cm":65,"knee_clearance_depth_cm":45,"counter_width_cm":90}', NULL),
('lobby_public_space', '服務大廳與接待櫃檯', 'lobby_sofa_seating', '大廳休憩等候沙發區', 'indoor', 'entrance', 'seating_height', 'range', 40, 45, 'cm', '{"wheelchair_space_cm":"80x120"}', '硬度適中易起立，每組沙發旁需保留≥80×120公分輪椅專用席位'),
('lobby_public_space', '服務大廳與接待櫃檯', 'lobby_kiosk_desk', '取號機與填單檯', 'indoor', 'entrance', 'counter_height', 'range', 75, 85, 'cm', '{"knee_clearance_height_cm":65,"knee_clearance_depth_cm":45}', NULL),

-- 貳之二、走廊布景、展品與懸掛物安全規範
('lobby_public_space', '走廊布景與懸掛物安全', 'corridor_hanging_object_clearance', '走廊牆面懸掛物淨高', 'indoor', 'corridor', 'hanging_object_clearance', 'min', 200, NULL, 'cm', NULL, '若懸掛高度在60~200公分間，突出牆面不得超過10公分'),
('lobby_public_space', '走廊布景與懸掛物安全', 'corridor_floor_decor_height', '地面擺設布景/植栽/告示牌', 'indoor', 'corridor', 'floor_decor_base_height', 'max', NULL, 60, 'cm', NULL, '或設置高度≥60公分之防護基座，以利視障者以白手杖察覺探測'),
('lobby_public_space', '走廊布景與懸掛物安全', 'corridor_display_screen', '走廊展覽櫃與互動螢幕', 'indoor', 'corridor', 'display_center_height', 'range', 100, 120, 'cm', '{"tilt_angle_degree":"15-30","front_space_cm":"120x120"}', NULL),

-- 貳之三、公共訊息系統與標示
('lobby_public_space', '公共訊息系統與標示', 'signage_text_height', '標誌圖示與文字高度', 'indoor', 'other', 'signage_height', 'range', 130, 150, 'cm', NULL, '位於牆面時，應設於開門側手邊距門框15公分處'),
('lobby_public_space', '公共訊息系統與標示', 'braille_signage', '立體點字與凸字標示', 'indoor', 'other', 'braille_height', 'range', 120, 150, 'cm', '{"raised_height_mm":"0.8-1.0"}', '觸點圓潤無銳角'),

-- 參之一、餐廳餐桌與座椅
('dining', '餐廳餐桌與座椅', 'dining_table_height', '無障礙餐桌桌面高度', 'indoor', 'other', 'table_height', 'range', 70, 80, 'cm', '{"knee_clearance_height_cm":65,"knee_clearance_depth_cm":45,"width_cm":75}', NULL),
('dining', '餐廳餐桌與座椅', 'dining_aisle_width', '無障礙餐桌間距與動線', 'indoor', 'other', 'aisle_width', 'min', 120, NULL, 'cm', '{"table_gap_cm":90}', '主通行通道淨寬≥120公分；餐桌與餐桌之間避讓通道淨寬≥90公分'),
('dining', '餐廳餐桌與座椅', 'dining_seating_height', '餐廳座椅', 'indoor', 'other', 'seating_height', 'range', 40, 45, 'cm', NULL, '應提供具備扶手與靠背之穩定座椅，並保留適量可移動式座椅以利輪椅替換'),

-- 參之二、自助餐台與點餐取餐區
('dining', '自助餐台與點餐取餐區', 'dining_buffet_counter', '自助餐台菜餚檯面高度', 'indoor', 'other', 'buffet_counter_height', 'max', NULL, 85, 'cm', '{"tray_rail_height_cm":"75-80","condiment_counter_max_cm":90}', NULL),
('dining', '自助餐台與點餐取餐區', 'dining_order_counter', '點餐取餐櫃檯與結帳口', 'indoor', 'other', 'counter_height', 'range', 70, 80, 'cm', '{"aisle_width_cm":90}', '提供語音菜單或點字/大字體菜單'),

-- 肆之一、客房玄關、通道與床邊空間
('guestroom', '客房玄關、通道與床邊空間', 'guestroom_door_width', '無障礙客房門戶淨寬', 'indoor', 'bedroom', 'door_width', 'min', 80, NULL, 'cm', '{"entryway_width_cm":120}', '門開啟90度後淨寬；房門門檻平整或高差≤0.5公分'),
('guestroom', '客房玄關、通道與床邊空間', 'guestroom_bed_clearance', '床邊輪椅移位空間', 'indoor', 'bedroom', 'bed_clearance', 'min', 90, NULL, 'cm', '{"recommended_cm":120,"foot_turning_space_cm":150}', '床鋪單側或雙側淨寬，建議淨寬120公分以上'),
('guestroom', '客房玄關、通道與床邊空間', 'guestroom_bed_height', '床鋪面高度', 'indoor', 'bedroom', 'bed_height', 'range', 45, 50, 'cm', NULL, '與輪椅座面高度相當，方便使用者自行轉移登床'),

-- 肆之二、客房家具與收納空間
('guestroom', '客房家具與收納空間', 'guestroom_closet_rod_height', '衣櫃掛衣桿與吊架高度', 'indoor', 'bedroom', 'closet_rod_height', 'range', 100, 120, 'cm', NULL, '或設置可拉式升降掛衣桿；衣櫃門採用推拉門'),
('guestroom', '客房家具與收納空間', 'guestroom_desk_height', '寫字檯/梳妝台', 'indoor', 'bedroom', 'desk_height', 'range', 70, 80, 'cm', '{"knee_clearance_height_cm":65,"knee_clearance_depth_cm":45}', NULL),
('guestroom', '客房家具與收納空間', 'guestroom_emergency_button', '客房緊急求助鈴/求救鈕', 'indoor', 'bedroom', 'emergency_button_height', 'compound', NULL, NULL, 'cm', '{"bedside_height_cm":45,"bathroom_height_cm":90}', '床頭求救鈕需連線至飯店前台，並具備閃光與警報音波'),

-- 肆之三、客房衛浴
('guestroom', '客房衛浴', 'guestroom_bathroom_door', '無障礙浴室門口與門檻', 'indoor', 'bathroom', 'door_width', 'min', 80, NULL, 'cm', '{"threshold_height_cm":0}', '採用橫拉門，門外設截水溝防止積水溢出'),
('guestroom', '客房衛浴', 'guestroom_shower_space', '輪椅進入式淋浴間', 'indoor', 'bathroom', 'shower_space_size', 'compound', NULL, NULL, 'cm', '{"width_cm":120,"depth_cm":120,"floor_slope_ratio":"1/50-1/100","shower_seat_height_cm":"40-45"}', 'Drop-in Shower'),
('guestroom', '客房衛浴', 'guestroom_bathtub', '浴缸與移位轉接檯', 'indoor', 'bathroom', 'bathtub_edge_height', 'range', 40, 45, 'cm', '{"transfer_deck_width_cm":40}', '浴缸頭端設寬40公分之平移轉位檯，牆面設L型及橫向扶手'),

-- 伍之一、通道、門戶與電梯
('universal_facility', '通道、門戶與電梯', 'universal_corridor_width', '室內走廊通行淨寬', 'indoor', 'corridor', 'corridor_width', 'min', 90, NULL, 'cm', '{"main_corridor_recommended_cm":"120-150","door_open_width_cm":80}', NULL),
('universal_facility', '通道、門戶與電梯', 'universal_elevator', '無障礙電梯', 'indoor', 'other', 'elevator_size', 'compound', NULL, NULL, 'cm', '{"door_width_cm":80,"car_depth_cm":135,"car_width_cm":110,"control_panel_height_cm":"85-120","mirror_height_cm":85}', NULL),

-- 伍之二、公共無障礙廁所與開關
('universal_facility', '公共無障礙廁所與開關', 'universal_restroom_turning', '無障礙廁所迴轉與馬桶', 'indoor', 'bathroom', 'turning_radius', 'min', 150, NULL, 'cm', '{"toilet_seat_height_cm":"40-45","side_transfer_width_cm":75,"handrail_height_cm":"65-70"}', NULL),
('universal_facility', '公共無障礙廁所與開關', 'universal_sink_and_alarm', '洗手台與雙高度求助鈴', 'indoor', 'bathroom', 'sink_height', 'compound', NULL, NULL, 'cm', '{"sink_top_height_cm":"75-85","knee_clearance_height_cm":65,"alarm_low_cm":45,"alarm_high_cm":"90-100"}', NULL),
('universal_facility', '公共無障礙廁所與開關', 'universal_switch_outlet', '牆面開關/插座/飲水機', 'indoor', 'other', 'switch_height', 'range', 85, 120, 'cm', '{"water_dispenser_outlet_max_cm":85}', '飲水機出水口高度，下方留膝部空間')

;

-- ============================================================
-- 4. 快速檢查用查詢（seed 完成後可跑這條確認筆數）
-- ============================================================
-- SELECT category, COUNT(*) FROM regulation_standards GROUP BY category ORDER BY category;
-- 預期結果：outdoor_facility=13, lobby_public_space=8, dining=5,
--           guestroom=8, universal_facility=6，總計 42 筆
