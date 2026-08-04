-- ---------------------------------------------------------------------------
-- 標準的依據與適用範圍
--
-- ## 為什麼要改
--
-- 這張表現在的狀態會讓平台**高估自己的法律立場**：
--
--   1. 46 項全部 `is_mandatory = true`。但床鋪面高度 45–50cm、衣櫃掛衣桿
--      100–120cm、沙發座椅 40–45cm、寫字檯 70–80cm 是**通用設計建議**，
--      不是建築法規強制項。把它們標成法規強制，等於說「床高 52cm 不符合
--      法規」—— 那個說法不成立，而且對飯店不公平。
--
--   2. 46 項全部 `verified_by_legal = false`，而 `source_document` 是團隊
--      自行彙整的百科，不是法規原文。所以整張表目前的定位是「內部參考值」。
--
--   3. 沒有欄位記錄「依據哪一條」。只有一個布林值的話，`verified_by_legal`
--      改成 true 就只是某個人的說法，無法回溯、無法複查。
--
-- ## 定位決定：參照法規來決定「量什麼」，不用它宣告「合格與否」
--
-- `建築物無障礙設施設計規範` 的符合性由主管建築機關在建照／使照階段認定。
-- 平台若對外說「符合法規」或「不符合法規」，是在扮演主管機關的角色，而且與
-- 企劃書 1.1 節「不對外宣稱提供認證」直接矛盾。
--
-- 更實際的理由是**法規符合 ≠ 使用者用得到**：
--   · 符合規範的 80cm 門，對較寬的電動輪椅仍然過不去
--   · 不符合規範但已作斜角處理的 3cm 門檻，多數使用者其實進得去
--
-- 所以平台的產出是「實測數值 + 與參考值的對照 + 使用情境提示」，不是合格標章。
-- 這同時解掉兩個相反方向的風險：飯店不會被公開打成不合格，使用者也不會拿到
-- 一個把「合規」誤讀成「我能用」的標籤。
--
-- 冪等：可重複執行。
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. standard_kind：取代被填成全 true 的 is_mandatory
--
-- 三類的意義完全不同，壓成一個布林值必然失真：
--
--   legal_mandatory     法規強制項。顧客端可對照，但仍以「參考值」語氣呈現，
--                       直到 legal_citation 與 verified_by_legal 齊備
--   design_guideline    通用設計建議。未達不代表違法，只代表使用上較不友善
--   platform_reference  平台自訂的參考值，法規與通用設計都沒有明文
-- ---------------------------------------------------------------------------
ALTER TABLE regulation_standards
  ADD COLUMN IF NOT EXISTS standard_kind TEXT NOT NULL DEFAULT 'platform_reference',
  -- 條文出處。例：建築物無障礙設施設計規範 §205。
  -- 沒有這一欄的話，verified_by_legal = true 只是某個人的說法。
  ADD COLUMN IF NOT EXISTS legal_citation TEXT,
  -- 適用範圍。法規依建照日期與建物類型而異 —— 2005 年取得建照的飯店不該
  -- 用現行條文判定。這是最容易被忽略、卻最容易造成錯誤指控的一項。
  ADD COLUMN IF NOT EXISTS applicable_scope TEXT,
  ADD COLUMN IF NOT EXISTS verified_by TEXT,
  ADD COLUMN IF NOT EXISTS verified_at DATE,
  -- 是否為影響顧客決策的關鍵項目。核對法規要分批，這一欄決定先查哪些。
  ADD COLUMN IF NOT EXISTS is_customer_facing BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE regulation_standards DROP CONSTRAINT IF EXISTS regulation_standards_kind_check;
ALTER TABLE regulation_standards
  ADD CONSTRAINT regulation_standards_kind_check
  CHECK (standard_kind IN ('legal_mandatory', 'design_guideline', 'platform_reference'));

-- 宣告已核對就必須留下出處與核對人。缺任一項時 verified_by_legal 不得為 true。
ALTER TABLE regulation_standards DROP CONSTRAINT IF EXISTS regulation_standards_verified_complete_check;
ALTER TABLE regulation_standards
  ADD CONSTRAINT regulation_standards_verified_complete_check
  CHECK (
    verified_by_legal = false
    OR (legal_citation IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
  );


-- ---------------------------------------------------------------------------
-- 2. 重新歸類：家具與設備高度屬於通用設計建議
--
-- 判斷標準是「未達此值是否構成違法」。床高 52cm 不會讓建築物違反建築技術
-- 規則，但會讓輪椅移位困難 —— 那是設計建議，不是法規強制。
-- ---------------------------------------------------------------------------
UPDATE regulation_standards
   SET standard_kind = 'design_guideline'
 WHERE item_code IN (
   'guestroom_bed_height',          -- 床鋪面高度 45–50
   'guestroom_closet_rod_height',   -- 衣櫃掛衣桿 100–120
   'guestroom_desk_height',         -- 寫字檯／梳妝台 70–80
   'guestroom_bathtub',             -- 浴缸與移位轉接檯 40–45
   'lobby_sofa_seating',            -- 大廳沙發 40–45
   'dining_seating_height',         -- 餐廳座椅 40–45
   'dining_table_height',           -- 餐桌桌面 70–80
   'dining_buffet_counter',         -- 自助餐台 ≤85
   'outdoor_bench_height',          -- 戶外座椅 40–45
   'corridor_display_screen',       -- 展覽櫃與互動螢幕 100–120
   'corridor_floor_decor_height'    -- 地面擺設高度 ≤60
 );

-- 建築法規明文規範的無障礙設施項目
UPDATE regulation_standards
   SET standard_kind = 'legal_mandatory'
 WHERE item_code IN (
   'guestroom_door_width',
   'guestroom_bathroom_door',
   'guestroom_door_threshold',
   'guestroom_bathroom_threshold',
   'guestroom_shower_space',
   'guestroom_emergency_button',
   'universal_corridor_width',
   'universal_restroom_turning',
   'universal_restroom_handrail',
   'universal_sink_and_alarm',
   'universal_elevator',
   'outdoor_path_width',
   'outdoor_ramp_slope',
   'outdoor_longitudinal_slope',
   'outdoor_cross_slope',
   'outdoor_ramp_rest_platform',
   'outdoor_ramp_end_platform',
   'outdoor_ramp_edge_guard',
   'outdoor_car_parking',
   'outdoor_motorcycle_parking',
   'outdoor_dropoff_marking',
   'outdoor_floor_slip_resistance',
   'braille_signage',
   'signage_text_height'
 );

-- ⚠️ 上面兩份清單是依「未達是否構成違法」推的，**尚未經法務核對**。
-- verified_by_legal 一律維持 false，直到有人填上 legal_citation 與核對人。
-- 這份 migration 不改動任何 verified_by_legal。


-- ---------------------------------------------------------------------------
-- 3. 標記影響顧客決策的關鍵項目
--
-- 核對法規要分批：先把這些查到條文出處，其餘維持參考值且顧客端不顯示具體
-- 數字。這樣上線風險可控，也不必一開始就付全表核對的成本。
-- ---------------------------------------------------------------------------
UPDATE regulation_standards
   SET is_customer_facing = true
 WHERE item_code IN (
   'guestroom_door_width',           -- 進不進得去
   'guestroom_bathroom_door',
   'guestroom_door_threshold',       -- 過不過得去
   'guestroom_bathroom_threshold',
   'universal_restroom_turning',     -- 轉不轉得開
   'universal_corridor_width',
   'universal_restroom_handrail',    -- 移位安全
   'guestroom_shower_space',
   'guestroom_bed_clearance',
   'guestroom_emergency_button',     -- 出事找不找得到人
   'outdoor_ramp_slope',             -- 到不到得了門口
   'outdoor_floor_slip_resistance'   -- 會不會滑倒
 );


-- ---------------------------------------------------------------------------
-- 4. 顧客端公開 view 帶上標準性質
--
-- 前端必須能區分「法規強制項未達」與「設計建議未達」—— 兩者的文案語氣不同，
-- 混為一談就是把設計建議說成違法。
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS public_regulation_standards;
CREATE VIEW public_regulation_standards
WITH (security_invoker = false) AS
SELECT item_code,
       item_name,
       measurement_type,
       min_value,
       max_value,
       attention_min,
       attention_max,
       attention_note,
       unit,
       standard_kind,
       -- 已核對者才對外顯示條文出處。未核對就顯示 NULL，
       -- 而不是顯示一個沒人查過的條號。
       CASE WHEN verified_by_legal THEN legal_citation END AS legal_citation,
       verified_by_legal,
       is_customer_facing,
       min_evidence_level,
       measurable_by_photo,
       condition_note
  FROM regulation_standards;

GRANT SELECT ON public_regulation_standards TO anon, authenticated;


-- ---------------------------------------------------------------------------
-- 驗證
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n_legal INT;
  n_guideline INT;
  n_platform INT;
  n_customer INT;
  n_verified INT;
BEGIN
  SELECT count(*) INTO n_legal     FROM regulation_standards WHERE standard_kind = 'legal_mandatory';
  SELECT count(*) INTO n_guideline FROM regulation_standards WHERE standard_kind = 'design_guideline';
  SELECT count(*) INTO n_platform  FROM regulation_standards WHERE standard_kind = 'platform_reference';
  SELECT count(*) INTO n_customer  FROM regulation_standards WHERE is_customer_facing;
  SELECT count(*) INTO n_verified  FROM regulation_standards WHERE verified_by_legal;

  RAISE NOTICE '法規強制=% 設計建議=% 平台參考=% ／ 顧客關鍵項=% ／ 已法務核對=%',
    n_legal, n_guideline, n_platform, n_customer, n_verified;

  IF n_legal + n_guideline + n_platform <> (SELECT count(*) FROM regulation_standards) THEN
    RAISE EXCEPTION '分類未涵蓋全部項目';
  END IF;

  IF n_verified > 0 THEN
    RAISE WARNING '有項目已標記法務核對，請確認 legal_citation 與核對人齊備';
  END IF;
END $$;
