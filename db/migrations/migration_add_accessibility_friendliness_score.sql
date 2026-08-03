-- ============================================================
-- Migration：新增「整體空間無障礙友善度評分」FEATURE
-- 銜接 migration_feature_type_to_fk.sql（feature_catalog 外鍵方案）
--
-- ⚠️ 這是架構變更，請先跟團隊（尤其負責資料庫/API 的成員）討論
-- 確認後再執行，不要直接套用到正式環境。
--
-- 需求摘要（來自討論）：
--   1. 適用範圍：室內＋室外，所有房客會使用到的空間（不綁定單一
--      space_type）。
--   2. 量測方式：0-100% 的分數，依級距對應不同判定程度
--      （例如 10-30% 不符合、60-80% 符合等），非單一 min/max。
--   3. 級距資料採「獨立對照表」存放，不塞進 spec_detail JSON，
--      方便日後查詢與維護。
--
-- ------------------------------------------------------------
-- 已確認事項（對照 regulation_standards_schema_and_seed.sql 得到答案，
-- 本檔案已依此修正；原本的寫法會在執行時失敗）：
--
--   a. measurement_type 的 CHECK 是匿名 inline 約束（seed 檔第 53-59
--      行），Postgres 自動命名為
--      regulation_standards_measurement_type_check。
--      既有允許值是 'min','max','range','fixed','compound' 五個，
--      不是原先猜測的 'fixed','max','range' 三個——擴充時必須把
--      'min' 與 'compound' 一起列回去（seed data 有 12 筆用 'min'、
--      7 筆用 'compound'，漏掉會讓 ALTER 因既有資料驗證失敗而報錯）。
--      已於第 2 節修正。
--
--   b. location_type 是 NOT NULL（seed 檔第 44 行），**不允許 NULL**。
--      但它的 CHECK 已經有 'both' 這個值，正好就是「室內外皆適用」的
--      語意。已於第 2 節改用 'both'。
--
--   c. category 的 CHECK 只允許 seed 檔定義的 5 個章節分類，'overall'
--      不在其中。已於第 2 節擴充該 CHECK（沒有歸到既有的
--      'universal_facility'，因為那個分類的語意是「全場域室內通用
--      設施」，室內限定，跟本項目「室內外皆適用」不符）。
--
--   d. unit 的 CHECK 只允許 'cm','mm','ratio','percent','degree','count'，
--      '%' 不在其中。已於第 2 節改用 'percent'。
--
--   e. 交界值歸屬：原本「級距 0-30/30-60/60-100 ＋ BETWEEN（兩端都含）
--      ＋ ORDER BY tier_order LIMIT 1（取最低組）」的組合會讓交界值
--      落在錯的一組——分數 60 會判成「部分符合」，與本檔案第 4 節
--      註解所述「60-80% 符合」的意圖相反。已於第 5、8 節改為
--      「取 min_percent 不超過分數的最高一組」，見該處說明。
--
-- ⚠️ 仍待確認（尚未處理，維持註解狀態）：
--   f. 級距數值（min_percent / max_percent / tier_label / 組數）
--      本檔案第 4 節僅放示範資料且維持註解，實際門檻值請團隊確認後
--      再填入執行。
--   g. score_percent 由誰產生（AI 推估 or 人工評分）尚未定義。這會
--      決定顧客端能不能顯示 tier_label——企劃書 1.1 節明訂系統不對外
--      宣稱提供無障礙認證、1.3 節明訂顧客端呈現三層信任狀態「而非
--      絕對合格/不合格」。若分數來自 AI，直接顯示「符合」會牴觸該
--      原則。此為產品層級決策，非本 migration 可解。
-- ============================================================


-- ============================================================
-- 1. feature_catalog：新增「整體空間無障礙友善度評分」
-- ============================================================

INSERT INTO feature_catalog (code, label, description) VALUES
  ('accessibility_friendliness_score', '整體空間無障礙友善度評分',
   '不綁定單一空間類型，用來評估整體空間（室內＋室外）的無障礙友善程度，' ||
   '以 0-100% 分數表示，實際判定程度依 regulation_standard_tiers 級距對照表換算');


-- ============================================================
-- 2. regulation_standards：新增對應的主表資料
-- ============================================================
-- 這一筆代表「這個評分項目本身」的定義；不設 related_space_type
-- （NULL 代表不限空間類型，室內外都適用）。
-- 實際的分數區間判定，不放在 min_value/max_value（因為需求是多組
-- 級距、不是單一範圍），改放到第 3 節的 regulation_standard_tiers。

-- ------------------------------------------------------------
-- 2a. 先擴充兩個 CHECK 約束，否則下面的 INSERT 會被擋下來
-- ------------------------------------------------------------
-- 這兩個約束在 seed 檔裡都是匿名 inline CHECK，Postgres 依
-- <table>_<column>_check 規則自動命名。套用前建議先跑這條確認名稱：
--
--   SELECT conname, pg_get_constraintdef(oid)
--   FROM pg_constraint
--   WHERE conrelid = 'regulation_standards'::regclass AND contype = 'c';

-- measurement_type：既有 5 個值 + 'tiered'。
-- ⚠️ 'min' 與 'compound' 必須保留——seed data 有 12 筆 'min'、7 筆
-- 'compound'，少列任何一個都會讓 ADD CONSTRAINT 驗證既有資料時失敗。
ALTER TABLE regulation_standards
  DROP CONSTRAINT IF EXISTS regulation_standards_measurement_type_check;
ALTER TABLE regulation_standards
  ADD CONSTRAINT regulation_standards_measurement_type_check
  CHECK (measurement_type IN ('min', 'max', 'range', 'fixed', 'compound', 'tiered'));

-- category：既有 5 個章節分類 + 'overall'（跨章節的綜合評估項目）。
ALTER TABLE regulation_standards
  DROP CONSTRAINT IF EXISTS regulation_standards_category_check;
ALTER TABLE regulation_standards
  ADD CONSTRAINT regulation_standards_category_check
  CHECK (category IN (
    'outdoor_facility',
    'lobby_public_space',
    'dining',
    'guestroom',
    'universal_facility',
    'overall'                -- 本次新增：不屬於單一章節的綜合評估項目
  ));

-- ------------------------------------------------------------
-- 2b. 寫入評分項目主表資料
-- ------------------------------------------------------------
-- location_type 用 'both'（不是 NULL——該欄位是 NOT NULL，且 CHECK
-- 已定義 'both' 表示室內外皆適用）。
-- related_space_type 維持 NULL，代表不綁定單一空間類型（該欄位可為 NULL）。
-- unit 用 'percent'（不是 '%'——CHECK 只收 cm/mm/ratio/percent/degree/count）。
INSERT INTO regulation_standards
  (category, subcategory, item_code, item_name, location_type, related_space_type, related_feature_type, measurement_type, min_value, max_value, unit, spec_detail, condition_note)
VALUES
  ('overall', '空間綜合評估', 'overall_accessibility_score', '整體空間無障礙友善度評分標準',
   'both', NULL, 'accessibility_friendliness_score', 'tiered', 0, 100, 'percent', NULL,
   '室內外皆適用，不綁定單一 space_type；實際判定程度依 regulation_standard_tiers 級距對照表換算，' ||
   '不使用 min_value/max_value 做單一範圍判定（此處僅標示分數上下界 0-100 供參考）');


-- ============================================================
-- 3. 新增 regulation_standard_tiers：級距對照表
-- ============================================================
-- 設計理由：同一個 regulation_standards 項目（用 item_code 對應）
-- 可以有多組百分比區間，各自對應不同的判定結果（例如 不符合／
-- 部分符合／符合），彼此獨立成列，方便查詢與日後調整級距。

CREATE TABLE regulation_standard_tiers (
  id BIGSERIAL PRIMARY KEY,
  regulation_item_code TEXT NOT NULL REFERENCES regulation_standards(item_code),
  tier_order INT NOT NULL,           -- 由低到高排序；查詢時的權威依據（見第 5、8 節）
  min_percent NUMERIC NOT NULL,      -- 區間下界（含）——查詢時唯一比對的欄位
  max_percent NUMERIC NOT NULL,      -- 區間上界，僅供前端顯示級距說明用，不參與查詢
                                     -- （語意為「不含」，最高組除外；理由見第 5 節）
  tier_label TEXT NOT NULL,          -- 例如 '不符合' / '部分符合' / '符合'
  tier_description TEXT,             -- 選填，補充說明這個級距代表的意義
  created_at TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT chk_tier_range_valid CHECK (min_percent <= max_percent),
  CONSTRAINT uq_tier_order UNIQUE (regulation_item_code, tier_order)
);

CREATE INDEX idx_tiers_lookup
  ON regulation_standard_tiers (regulation_item_code, min_percent, max_percent);

-- 注意：資料庫層級目前沒有防止「同一 item_code 底下區間互相重疊」
-- 的約束（例如 10-30 又跟 25-40 重疊）。如果要在資料庫層強制不重疊，
-- 需要開 btree_gist extension 並用 EXCLUDE constraint，例如：
--
-- CREATE EXTENSION IF NOT EXISTS btree_gist;
-- ALTER TABLE regulation_standard_tiers
--   ADD CONSTRAINT excl_tier_no_overlap
--   EXCLUDE USING gist (
--     regulation_item_code WITH =,
--     numrange(min_percent, max_percent, '[]') WITH &&
--   );
--
-- 這條先不直接下，等你們確認要不要用 gist extension 再加。
-- 在那之前，建議 API 層在新增/修改級距時先做重疊檢查。


-- ============================================================
-- 4. 級距示範資料（TODO：請替換成實際門檻值後再執行）
-- ============================================================
-- 下面數字純屬示範，對應到你提到的「10-30% 不符合、60-80% 符合」
-- 這種概念，實際級距數量、範圍、標籤請依你們的評分標準調整。
--
-- ⚠️ 填實際數值時必須滿足兩個條件，否則第 5、8 節的查詢會查不到結果：
--   1. 最低一組的 min_percent 必須是 0（否則低分會查不到任何級距）。
--   2. 各組必須連續且不留空隙——前一組的 max_percent 等於下一組的
--      min_percent（例如 0-30 / 30-60 / 60-100）。查詢只比對
--      min_percent，交界值會歸給較高的那一組（0-30 這組實際涵蓋
--      0 ≤ 分數 < 30，60-100 這組涵蓋 60 ≤ 分數 ≤ 100）。

-- INSERT INTO regulation_standard_tiers
--   (regulation_item_code, tier_order, min_percent, max_percent, tier_label, tier_description)
-- VALUES
--   ('overall_accessibility_score', 1, 0,  30, '不符合',   '整體無障礙友善度偏低，需優先改善'),
--   ('overall_accessibility_score', 2, 30, 60, '部分符合', '具備基本無障礙條件，但仍有明顯待改善項目'),
--   ('overall_accessibility_score', 3, 60, 100, '符合',    '整體無障礙友善度良好');


-- ============================================================
-- 5. 查詢範例（供後端 API 參考，不是 schema 變更）
-- ============================================================
-- 給定一個分數（0-100），找出對應的級距判定。
--
-- 查詢策略：只比對 min_percent，取「min_percent 不超過分數的最高一組」。
-- 這樣寫的理由——原本的 BETWEEN 寫法（兩端都含）在級距連續時（0-30 /
-- 30-60 / 60-100）會讓交界值同時命中兩組，再配上 ORDER BY tier_order
-- 遞增取第一筆，交界值會被歸到較低的那一組：分數 60 會判成「部分符合」，
-- 與第 4 節註解所述「60-80% 符合」的意圖相反。
-- 改成下面的寫法後，交界值歸給較高組（60 → 符合），且不需要把級距寫成
-- 0-29.99 這種醜數字，分數 100 也自然落在最高組。

-- SELECT t.*
-- FROM regulation_standard_tiers t
-- WHERE t.regulation_item_code = 'overall_accessibility_score'
--   AND t.min_percent <= :score_percent
-- ORDER BY t.tier_order DESC
-- LIMIT 1;

-- 若某個 hotspot 的 feature_type = 'accessibility_friendliness_score'，
-- 完整串接查詢（分數本身假設存在 hotspots 或 assessments 的某個欄位，
-- 這裡用 :score_percent 代表，實際欄位名稱請依你們既有設計調整）：

-- SELECT rs.item_code, rs.item_name, t.tier_label, t.tier_description
-- FROM hotspots h
-- JOIN regulation_standards rs
--   ON rs.related_feature_type = h.feature_type
-- JOIN regulation_standard_tiers t
--   ON t.regulation_item_code = rs.item_code
--   AND t.min_percent <= :score_percent
-- WHERE h.id = :hotspot_id
-- ORDER BY t.tier_order DESC
-- LIMIT 1;


-- ============================================================
-- 6. assessments 表：補上分數與級距外鍵欄位
-- ============================================================
-- 需求：分析成果要「存起來」＋「API 也能查」，且級距判定要存
-- regulation_standard_tiers 的 id（外鍵關聯，而不是存文字）。
--
-- 設計理由（呼應原檔案第 5 節「選項一：保守，複製當下門檻值」的
-- 精神）：這裡存的是「這筆 assessment 做出判定當下」對應到的那一
-- 筆級距，屬於快照式記錄。之後如果團隊調整級距範圍或標籤文字，
-- 舊的 assessment 紀錄仍然指向當時判定用的那一筆，不會因為級距表
-- 被修改而「改變意義」——這點對稽核追溯（企劃書 3.2 節提到的
-- audit_log 用途）很重要。
--
-- 欄位是 nullable：因為不是所有 assessment 都對應到「級距型」的
-- feature（例如既有的 door_width 走的是 fixed/max/range，沒有
-- tier 概念），只有 feature_type = 'accessibility_friendliness_score'
-- 這類 tiered 評分才會用到。
--
-- ⚠️ TODO：以下假設 assessments 表已存在且有 id 為主鍵。如果實際
-- 欄位名稱不同（例如主鍵不叫 id），請對照既有 schema 調整。

ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS score_percent NUMERIC,          -- 0-100 的原始評分
  ADD COLUMN IF NOT EXISTS regulation_tier_id BIGINT        -- 判定當下對應的級距
    REFERENCES regulation_standard_tiers(id);

COMMENT ON COLUMN assessments.score_percent IS '0-100 分的原始評分（目前僅 accessibility_friendliness_score 這類 tiered 特徵會使用）';
COMMENT ON COLUMN assessments.regulation_tier_id IS '判定當下對應的級距（快照式記錄，級距表日後異動不影響此筆歷史紀錄的意義）';


-- ============================================================
-- 7. 方便 API 查詢的 view：分析成果＋級距判定一起撈
-- ============================================================
-- 這樣 API 只要查一個 view，就能同時拿到 assessment 本身的分數，
-- 以及對應的級距標籤（例如「符合」/「部分符合」/「不符合」），
-- 不用每次都手動 JOIN 三張表。

CREATE OR REPLACE VIEW assessment_results_with_tier AS
SELECT
  a.*,                          -- assessments 表原有欄位（含新增的 score_percent）
  t.tier_label,                 -- 例如 '符合' / '部分符合' / '不符合'
  t.tier_description,
  t.min_percent AS tier_min_percent,
  t.max_percent AS tier_max_percent,
  rs.item_code   AS regulation_item_code,
  rs.item_name   AS regulation_item_name
FROM assessments a
LEFT JOIN regulation_standard_tiers t ON t.id = a.regulation_tier_id
LEFT JOIN regulation_standards rs ON rs.item_code = t.regulation_item_code;

-- API 查詢範例：給某個 hotspot 的分析成果，一起帶出級距判定
--
-- SELECT *
-- FROM assessment_results_with_tier
-- WHERE hotspot_id = :hotspot_id
-- ORDER BY updated_at DESC
-- LIMIT 1;
--
-- ⚠️ 排序欄位用 updated_at，不是 created_at——企劃書 3.1 節的
-- assessments 表只有 updated_at 沒有 created_at。若團隊希望能穩定地
-- 取「最新一筆」，建議另外補 created_at 欄位；只靠 updated_at 的話，
-- 舊紀錄被修改後會跳到最前面。
--
-- 前端顯示時可以直接用 tier_label 當作「是否合格」的顯示文字，
-- 例如：分析成果 78% —— <tier_label>符合</tier_label>


-- ============================================================
-- 8. 寫入 assessment 時，如何算出 regulation_tier_id（後端邏輯參考）
-- ============================================================
-- 後端在建立/更新 assessment、算出 score_percent 之後，用這個
-- 查詢找出對應的級距 id，寫回 assessments.regulation_tier_id：
--
-- SELECT id
-- FROM regulation_standard_tiers
-- WHERE regulation_item_code = 'overall_accessibility_score'
--   AND min_percent <= :score_percent
-- ORDER BY tier_order DESC
-- LIMIT 1;
--
-- 交界值歸屬（原本的 BETWEEN 寫法會歸錯，理由見第 5 節）：
-- 這個寫法等同「左閉右開」語意，交界值歸給較高的那一組——級距
-- 0-30 / 30-60 / 60-100 時，分數 30 → 部分符合，分數 60 → 符合，
-- 分數 100 → 符合。因為只比對 min_percent，即使級距區間有重疊也
-- 不會查到兩筆，但級距仍必須連續且從 0 起算（見第 4 節的兩個條件）。
--
-- API 層仍需處理兩件事：
--   1. 先驗證 :score_percent 落在 0-100，超出範圍直接回錯誤。
--   2. 若這個查詢回傳 0 筆（例如最低組的 min_percent 不是 0），
--      回傳明確錯誤，不要讓 regulation_tier_id 靜默寫成 NULL——
--      NULL 在前端代表「尚未評分」，會跟真正的錯誤混在一起。
