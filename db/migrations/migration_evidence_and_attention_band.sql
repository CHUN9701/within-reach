-- ---------------------------------------------------------------------------
-- 審核依據：證據等級 + 留意區間
--
-- 這份 migration 解決兩個互相牽連的問題。
--
-- ## 問題一：二元判定同時傷害兩邊
--
-- 現況是 pass / fail 的二元判定，而資料庫標準與前端判定值互相矛盾：
--
--   門檻高低差   資料庫 客房門 ≤0.5cm、浴室門 必須為 0
--                前端   `STEP = max 2`，文案「門檻高度低於 2cm 判定為安全」
--   扶手高度     資料庫 65–70cm ／ 前端 65–75cm
--
-- 於是 mock 裡 1.8cm 的門檻顯示成「安全 ✓」。二元判定下只有兩條路，兩條都錯：
--
--   照前端 2cm 判 pass  → 輪椅使用者看到「安全」而現場過不去。這正是本產品
--                         存在要防止的傷害。
--   照資料庫 0.5cm 判 fail → 既有飯店幾乎全部不合格（浴室要做到 0 門檻等於
--                         重做地面排水），業者不會願意加入平台。而一個沒有
--                         飯店的平台保護不到任何人。
--
-- 解法不是選一邊，而是**承認中間地帶存在**：符合 / 建議留意 / 不符合。
-- 1.8cm 的門檻不是「安全」，也不是「不合格」，它是「建議留意，數值 1.8cm」——
-- 使用者拿到真實數字自己判斷（電動輪椅過不去、手動輪椅可能可以），飯店也
-- 不會因為 1.3cm 的落差被打成不合格。
--
-- `status` 的三個值（pass / attention / pending_review）本來就能表達這件事，
-- 缺的是「留意區間的邊界存在資料庫裡」，否則邊界只能寫死在前端。
--
-- ## 問題二：審核者沒有東西可以審
--
-- `assessments` 只有 confirmed_value 與自由文字 notes。審核者打開畫面看到一個
-- 數字和一段文字，沒有結構化證據可判斷該不該核准 —— 按鈕一按就過，等於平台
-- 替沒查過的數字背書。
--
-- 而「要什麼證據」**每個項目不同**，所以要求必須存在標準表裡：
--   防滑係數 C.S.R 0.55        照片原則上量不到，只能收試驗報告
--   門檻 ≤0.5cm、格柵縫 ≤1.3cm 公分以下，房間照片達不到這個精度
--   坡度 1/12 vs 1/15          兩者只差 25%，落在單照片誤差帶內，分不出來
--   門淨寬 80cm、迴轉 150cm     帶參考物照片 5–10% 誤差 = ±4~8cm，可用但須標示
--   有無扶手／求助鈴            存在性偵測，照片可行
--
-- 冪等：可重複執行。
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. 證據等級對照表
--
-- 做成表而不是 CHECK 清單，因為審核介面要列出可選項目與說明，而且日後新增
-- 證據型態（例如「第三方認證機構報告」）不該需要改 schema。
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evidence_types (
  code        TEXT PRIMARY KEY,
  level       SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 3),
  label       TEXT NOT NULL,
  description TEXT,
  created_at  TIMESTAMPTZ DEFAULT now()
);

INSERT INTO evidence_types (code, level, label, description) VALUES
  ('ai_photo',        1, 'AI 照片初判',
   '系統自照片偵測。單照片無參考物誤差 15–25%，僅供存在性判斷，永不足以核准'),
  ('plain_photo',     1, '一般照片',
   '無參考物、無刻度的照片。可看出有無，看不出尺寸'),
  ('reference_photo', 2, '帶參考物照片',
   '照片中有已知尺寸物件（門扇、標準磚、A4 紙等）。誤差降至 5–10%'),
  ('drawing',         2, '施工圖／竣工圖',
   '標註尺寸的圖面。圖面與現場可能有落差，但可驗證設計意圖'),
  ('product_spec',    2, '產品規格書',
   '衛浴、扶手、電梯等產品的原廠規格。適用於規格即尺寸的項目'),
  ('tape_measure',    3, '現場捲尺實測',
   '現場量測並附含刻度照片。適用於公分級尺寸'),
  ('instrument',      3, '儀器實測',
   '雷射測距儀、數位水平儀等。坡度與公分以下落差必須用此級'),
  ('lab_report',      3, '試驗報告',
   '防滑係數等需要實驗室或現場試驗的項目，由第三方出具')
ON CONFLICT (code) DO UPDATE
  SET level = EXCLUDED.level,
      label = EXCLUDED.label,
      description = EXCLUDED.description;

GRANT SELECT ON evidence_types TO anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2. 標準表：留意區間 + 最低證據要求
-- ---------------------------------------------------------------------------
ALTER TABLE regulation_standards
  -- 留意區間的外緣。min 型項目填 attention_min（低於它才算不符合），
  -- max 型項目填 attention_max（高於它才算不符合）。
  -- NULL 表示這個項目沒有中間地帶（例如「有沒有求助鈴」）。
  ADD COLUMN IF NOT EXISTS attention_min NUMERIC,
  ADD COLUMN IF NOT EXISTS attention_max NUMERIC,
  ADD COLUMN IF NOT EXISTS attention_note TEXT,
  -- 核准所需的最低證據等級（對照 evidence_types.level）
  ADD COLUMN IF NOT EXISTS min_evidence_level SMALLINT NOT NULL DEFAULT 2,
  -- 照片是否原則上量不到此項目。true 的項目 AI 不該對它產生數值
  ADD COLUMN IF NOT EXISTS measurable_by_photo BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE regulation_standards DROP CONSTRAINT IF EXISTS regulation_standards_evidence_level_check;
ALTER TABLE regulation_standards
  ADD CONSTRAINT regulation_standards_evidence_level_check
  CHECK (min_evidence_level BETWEEN 1 AND 3);


-- ---------------------------------------------------------------------------
-- 3. 逐項填入最低證據要求
--
-- 分級依據是企劃書 1.2 節的誤差表對照各項目的量級，不是主觀寬嚴。
-- ---------------------------------------------------------------------------

-- (a) 照片原則上量不到 → 必須 Level 3，且標記 measurable_by_photo = false
UPDATE regulation_standards
   SET min_evidence_level = 3,
       measurable_by_photo = false
 WHERE item_code IN (
   'outdoor_floor_slip_resistance',   -- C.S.R 0.55，需試驗報告
   'guestroom_bathroom_threshold',    -- 必須為 0
   'guestroom_door_threshold',        -- ≤0.5cm
   'outdoor_drain_grate_gap'          -- ≤1.3cm
 );

-- (b) 坡度：1/12 與 1/15 只差 25%，落在單照片誤差帶內 → 需儀器或圖面
UPDATE regulation_standards
   SET min_evidence_level = 3,
       measurable_by_photo = false
 WHERE unit = 'ratio'
   AND item_code <> 'outdoor_floor_slip_resistance';

-- (c) 60cm 以上的尺寸：帶參考物照片可用（誤差 ±4~8cm），但要標示
UPDATE regulation_standards
   SET min_evidence_level = 2
 WHERE unit = 'cm'
   AND min_evidence_level <> 3
   AND (COALESCE(min_value, max_value) >= 60);

-- (d) compound / fixed 型多為存在性或組合條件 → Level 2
UPDATE regulation_standards
   SET min_evidence_level = 2
 WHERE measurement_type IN ('compound', 'fixed')
   AND min_evidence_level <> 3;


-- ---------------------------------------------------------------------------
-- 4. 填入留意區間
--
-- 只填「中間地帶確實存在且對使用者有意義」的項目。其餘留 NULL —— 不為了
-- 一致性硬造區間，那會變成偷偷放寬標準。
-- ---------------------------------------------------------------------------

-- 門檻高低差：0.5cm 以內符合；0.5–2cm 建議留意（手動輪椅通常可越過，
-- 電動輪椅與行動輔具使用者風險較高）；超過 2cm 不符合。
-- 2cm 這個外緣正是前端原本寫死的數字 —— 它作為「不符合的界線」是合理的，
-- 錯的是把它當成「安全的界線」。
UPDATE regulation_standards
   SET attention_max = 2,
       attention_note = '0.5–2cm 之間：手動輪椅通常可越過，電動輪椅與行動輔具使用者風險較高。若已作斜角處理請於備註說明'
 WHERE item_code = 'guestroom_door_threshold';

UPDATE regulation_standards
   SET attention_max = 2,
       attention_note = '規範要求門檻高差為 0（採橫拉門並於門外設截水溝）。0–2cm 之間列為建議留意，超過 2cm 不符合'
 WHERE item_code = 'guestroom_bathroom_threshold';

-- 扶手高度：65–70cm 符合；70–75cm 建議留意。
-- 前端原本寫 65–75，資料庫寫 65–70 —— 差的 5cm 就是這個留意區間。
UPDATE regulation_standards
   SET attention_max = 75,
       attention_note = '70–75cm 之間：多數使用者仍可使用，但對身高較矮或兒童輪椅使用者偏高'
 WHERE item_code = 'universal_restroom_handrail';

-- 室內走廊淨寬：90cm 為規範下限，但 120cm 才夠兩台輪椅錯身或原地調整方向。
-- 前端寫死的 120 其實是「建議值」而不是法規值 —— 放進 attention_min 之後
-- 這個區別才在資料裡說得清楚。
UPDATE regulation_standards
   SET attention_min = 120,
       attention_note = '90cm 為規範下限；未達 120cm 時輪椅難以錯身或原地轉向，建議留意'
 WHERE item_code = 'universal_corridor_width';


-- ---------------------------------------------------------------------------
-- 5. assessments：證據欄位
-- ---------------------------------------------------------------------------
ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS evidence_type TEXT REFERENCES evidence_types(code),
  ADD COLUMN IF NOT EXISTS measured_at DATE,
  ADD COLUMN IF NOT EXISTS measured_by TEXT,          -- 量測人員／單位（非系統使用者）
  ADD COLUMN IF NOT EXISTS instrument TEXT,           -- 使用的工具或儀器
  ADD COLUMN IF NOT EXISTS evidence_photo_id UUID REFERENCES space_photos(id),
  ADD COLUMN IF NOT EXISTS evidence_note TEXT;


-- ---------------------------------------------------------------------------
-- 5b. 每筆評估要記下「適用哪一條標準」
--
-- `regulation_standards.related_feature_type` 是**一對多**：
--
--   threshold_height → 客房門檻 ≤0.5cm ／ 浴室門檻 必須為 0
--   ramp_slope       → 縱向坡度 1/15  ／ 室外坡道 1/12
--   counter_height   → 大廳櫃檯 70–80 ／ 取號機 75–85 ／ 餐廳點餐檯 70–80
--
-- 所以光靠熱點的 feature_type 決定不了該用哪個門檻值。加上照片的 space_type
-- 可以消除大部分歧義（浴室 vs 客房、坡道 vs 一般路徑），但仍有 3 組無法區分
-- （大廳櫃檯 vs 取號機、兩種座椅、汽車 vs 機車車位）—— 那些只有提交者知道
-- 「這張照片拍的是哪一個」。
--
-- ⚠️ 不能靠查詢時再推導。plpgsql 的 `SELECT ... INTO` 遇到多列**不會報錯，
-- 會靜默取第一列** —— 那等於隨機挑一條標準來審核，而且沒有任何跡象。
-- 明確存下來，缺值時擋住，是唯一不會悄悄給錯答案的做法。
-- ---------------------------------------------------------------------------
ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS regulation_item_code TEXT
    REFERENCES regulation_standards(item_code);

CREATE INDEX IF NOT EXISTS idx_assessments_regulation_item
  ON assessments (regulation_item_code);

-- 回填：只在 (feature_type, space_type) 唯一對應一條標準時才填。
-- 歧義的組合留 NULL，由提交流程指定 —— 猜錯的成本是拿錯的門檻值判定合格。
UPDATE assessments a
   SET regulation_item_code = m.item_code
  FROM (
    SELECT hs.id AS hotspot_id, rs.item_code
      FROM hotspots hs
      JOIN space_photos sp ON sp.id = hs.photo_id
      JOIN regulation_standards rs
        ON rs.related_feature_type = hs.feature_type
       AND (rs.related_space_type = sp.space_type OR rs.related_space_type IS NULL)
     GROUP BY hs.id, rs.item_code
     HAVING count(*) = 1
  ) m
 WHERE a.hotspot_id = m.hotspot_id
   AND a.regulation_item_code IS NULL
   AND (SELECT count(DISTINCT rs2.item_code)
          FROM hotspots hs2
          JOIN space_photos sp2 ON sp2.id = hs2.photo_id
          JOIN regulation_standards rs2
            ON rs2.related_feature_type = hs2.feature_type
           AND (rs2.related_space_type = sp2.space_type OR rs2.related_space_type IS NULL)
         WHERE hs2.id = a.hotspot_id) = 1;


-- ---------------------------------------------------------------------------
-- 6. 核准的前提：證據等級必須達到該項目要求
--
-- 寫成 trigger 而不是靠審核者自律。審核介面可以（也應該）先擋，但介面是可以
-- 繞過的，資料庫不行 —— 而「平台已審核」這個標示的可信度就是整個產品的價值。
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_review_evidence() RETURNS trigger AS $$
DECLARE
  required_level SMALLINT;
  actual_level SMALLINT;
BEGIN
  IF NEW.review_status <> 'approved' THEN
    RETURN NEW;
  END IF;
  IF OLD.review_status = 'approved' THEN
    RETURN NEW;   -- 已核准狀態下的其他欄位變動不重複檢查
  END IF;

  IF NEW.regulation_item_code IS NULL THEN
    RAISE EXCEPTION '核准前必須指定適用的法規項目（regulation_item_code）'
      USING ERRCODE = '23514';
  END IF;

  SELECT rs.min_evidence_level INTO required_level
    FROM regulation_standards rs
   WHERE rs.item_code = NEW.regulation_item_code;

  -- 找不到對應標準時不放行：寧可擋住讓人來查，也不要默默核准一筆
  -- 沒有依據的資料。
  IF required_level IS NULL THEN
    RAISE EXCEPTION '法規項目 % 不存在，無法判定所需證據等級', NEW.regulation_item_code
      USING ERRCODE = '23514';
  END IF;

  SELECT et.level INTO actual_level
    FROM evidence_types et WHERE et.code = NEW.evidence_type;

  IF actual_level IS NULL THEN
    RAISE EXCEPTION '核准前必須指定證據型態（項目 % 要求等級 %）',
      NEW.regulation_item_code, required_level
      USING ERRCODE = '23514';
  END IF;

  IF actual_level < required_level THEN
    RAISE EXCEPTION '證據等級不足：項目 % 要求 Level %，提供的是 Level %（%）',
      NEW.regulation_item_code, required_level, actual_level, NEW.evidence_type
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assessments_review_evidence ON assessments;
CREATE TRIGGER trg_assessments_review_evidence
  BEFORE UPDATE ON assessments
  FOR EACH ROW EXECUTE FUNCTION enforce_review_evidence();


-- ---------------------------------------------------------------------------
-- 7. 公開 view 補上證據資訊
--
-- 顧客該看到「憑什麼」：證據型態與量測日期是這個平台可信度的來源。
-- 但 measured_by（量測人員姓名）不對外 —— 那是個資。
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS public_assessments;
CREATE VIEW public_assessments
WITH (security_invoker = true) AS
SELECT a.id,
       a.hotspot_id,
       a.source,
       a.review_status,
       a.confirmed_value,
       a.status,
       a.regulation_threshold,
       a.notes,
       a.score_percent,
       a.regulation_tier_id,
       a.evidence_type,
       a.measured_at,
       a.updated_at
  FROM assessments a;

GRANT SELECT ON public_assessments TO anon, authenticated;


-- ---------------------------------------------------------------------------
-- 驗證
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n_level3 INT;
  n_unmeasurable INT;
  n_attention INT;
  has_trg BOOLEAN;
  n_evidence_types INT;
BEGIN
  SELECT count(*) INTO n_level3 FROM regulation_standards WHERE min_evidence_level = 3;
  SELECT count(*) INTO n_unmeasurable FROM regulation_standards WHERE NOT measurable_by_photo;
  SELECT count(*) INTO n_attention FROM regulation_standards
   WHERE attention_min IS NOT NULL OR attention_max IS NOT NULL;
  SELECT count(*) = 1 INTO has_trg FROM pg_trigger WHERE tgname = 'trg_assessments_review_evidence';
  SELECT count(*) INTO n_evidence_types FROM evidence_types;

  RAISE NOTICE 'Level 3 項目=% 照片量不到=% 有留意區間=% 證據型態=% 守門 trigger=%',
    n_level3, n_unmeasurable, n_attention, n_evidence_types, has_trg;
  RAISE NOTICE 'assessments 已對應法規項目=% / 共 % 筆（未對應者需由提交流程指定）',
    (SELECT count(*) FROM assessments WHERE regulation_item_code IS NOT NULL),
    (SELECT count(*) FROM assessments);

  IF NOT has_trg OR n_evidence_types <> 8 OR n_level3 = 0 THEN
    RAISE EXCEPTION 'migration 未完整套用';
  END IF;
END $$;
