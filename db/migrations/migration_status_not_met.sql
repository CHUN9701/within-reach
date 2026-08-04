-- ---------------------------------------------------------------------------
-- status 補上第四個值：not_met
--
-- `attention_min/max`（留意區間）加進來之後，判定實際上有三段：
--
--   符合        在門檻值以內
--   建議留意    超出門檻但仍在留意區間內   ← 例：門檻 1.8cm（門檻值 0.5、外緣 2）
--   不符合      超出留意區間               ← 例：門檻 5cm
--
-- 但 status 只有 pass / attention / pending_review，於是 1.8cm 與 5cm 會被
-- 標成同一件事。那讓留意區間失去意義，也保護不到使用者 —— 「建議留意」讀起來
-- 是「多數人可以，少數要注意」，用在 5cm 的門檻上是誤導。
--
-- 命名用 `not_met`（未達參考值）而不是 `fail`：平台不做法規合格判定
-- （見 migration_standard_provenance.sql 的檔頭），用 fail 會讀成「不合法」。
-- 對 design_guideline 類的項目更是如此 —— 床高 52cm 未達建議值，不是違法。
--
-- 冪等：可重複執行。
-- ---------------------------------------------------------------------------

ALTER TABLE assessments DROP CONSTRAINT IF EXISTS assessments_status_check;
ALTER TABLE assessments
  ADD CONSTRAINT assessments_status_check
  CHECK (status IN ('pass', 'attention', 'not_met', 'pending_review'));


-- ---------------------------------------------------------------------------
-- 依留意區間重算判定的輔助函式
--
-- 放在資料庫而不是只寫在前端：飯店提交端、平台審核端、顧客端都要用同一套
-- 判定，三處各寫一份必然分岔（這次的 2cm vs 0.5cm 就是這樣來的）。
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION judge_against_standard(
  p_value NUMERIC,
  p_item_code TEXT
) RETURNS TEXT AS $$
DECLARE
  rs regulation_standards;
  strict_bound NUMERIC;   -- 較嚴的界線：達到它才算「符合」
  lenient_bound NUMERIC;  -- 較寬的界線：低於／超過它就算「不符合」
BEGIN
  IF p_value IS NULL OR p_item_code IS NULL THEN
    RETURN 'pending_review';
  END IF;

  SELECT * INTO rs FROM regulation_standards WHERE item_code = p_item_code;
  IF NOT FOUND THEN
    RETURN 'pending_review';
  END IF;

  /*
   * ⚠️ 留意區間的邊界**可能落在門檻值的任一側**，取決於它是哪一種：
   *
   *   門檻高低差（max 型）  門檻 0.5、外緣 2      → 外緣比門檻**寬鬆**
   *   室內走廊（min 型）    法規下限 90、建議 120 → 建議值比下限**嚴格**
   *
   * 所以不能假設兩者同向。第一版就是假設同向，結果 100cm 的走廊被判成
   * 「符合」——它確實符合法規下限，但兩台輪椅無法錯身，對使用者不是「符合」。
   * 改成先取兩個界線的嚴／寬，再比較，就與方向無關。
   */
  IF rs.measurement_type = 'min' THEN
    strict_bound  := GREATEST(rs.min_value, COALESCE(rs.attention_min, rs.min_value));
    lenient_bound := LEAST(rs.min_value, COALESCE(rs.attention_min, rs.min_value));
    IF p_value >= strict_bound THEN RETURN 'pass'; END IF;
    IF p_value >= lenient_bound THEN RETURN 'attention'; END IF;
    RETURN 'not_met';

  ELSIF rs.measurement_type = 'max' THEN
    strict_bound  := LEAST(rs.max_value, COALESCE(rs.attention_max, rs.max_value));
    lenient_bound := GREATEST(rs.max_value, COALESCE(rs.attention_max, rs.max_value));
    IF p_value <= strict_bound THEN RETURN 'pass'; END IF;
    IF p_value <= lenient_bound THEN RETURN 'attention'; END IF;
    RETURN 'not_met';

  -- fixed 型：必須等於指定值（例：浴室門檻高差必須為 0）
  ELSIF rs.measurement_type = 'fixed' THEN
    IF rs.min_value IS NOT NULL AND p_value = rs.min_value THEN RETURN 'pass'; END IF;
    IF rs.attention_max IS NOT NULL AND p_value <= rs.attention_max THEN
      RETURN 'attention';
    END IF;
    RETURN 'not_met';

  -- range 型：落在區間內為符合；落在留意外緣內為建議留意
  ELSIF rs.measurement_type = 'range' THEN
    IF p_value >= rs.min_value AND p_value <= rs.max_value THEN RETURN 'pass'; END IF;
    IF (rs.attention_max IS NOT NULL AND p_value > rs.max_value AND p_value <= rs.attention_max)
       OR (rs.attention_min IS NOT NULL AND p_value < rs.min_value AND p_value >= rs.attention_min) THEN
      RETURN 'attention';
    END IF;
    RETURN 'not_met';
  END IF;

  -- compound / tiered 型無法用單一數值判定（組合條件或分級），交由人工
  RETURN 'pending_review';
END;
$$ LANGUAGE plpgsql STABLE;


-- ---------------------------------------------------------------------------
-- 驗證：用實際會出現的邊界值檢查三段式是否成立
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r TEXT;
BEGIN
  -- 客房門檻：門檻值 0.5、留意外緣 2
  r := judge_against_standard(0.3, 'guestroom_door_threshold');
  IF r <> 'pass' THEN RAISE EXCEPTION '0.3cm 門檻應為 pass，實得 %', r; END IF;

  r := judge_against_standard(1.8, 'guestroom_door_threshold');
  IF r <> 'attention' THEN RAISE EXCEPTION '1.8cm 門檻應為 attention，實得 %', r; END IF;

  r := judge_against_standard(5, 'guestroom_door_threshold');
  IF r <> 'not_met' THEN RAISE EXCEPTION '5cm 門檻應為 not_met，實得 %', r; END IF;

  -- 室內走廊淨寬：門檻 90、留意下緣 120（min 型的留意區間在下方）
  r := judge_against_standard(130, 'universal_corridor_width');
  IF r <> 'pass' THEN RAISE EXCEPTION '130cm 走廊應為 pass，實得 %', r; END IF;

  r := judge_against_standard(100, 'universal_corridor_width');
  IF r <> 'attention' THEN RAISE EXCEPTION '100cm 走廊應為 attention，實得 %', r; END IF;

  r := judge_against_standard(80, 'universal_corridor_width');
  IF r <> 'not_met' THEN RAISE EXCEPTION '80cm 走廊應為 not_met，實得 %', r; END IF;

  -- 扶手高度：range 65–70、留意外緣 75
  r := judge_against_standard(68, 'universal_restroom_handrail');
  IF r <> 'pass' THEN RAISE EXCEPTION '68cm 扶手應為 pass，實得 %', r; END IF;

  r := judge_against_standard(73, 'universal_restroom_handrail');
  IF r <> 'attention' THEN RAISE EXCEPTION '73cm 扶手應為 attention，實得 %', r; END IF;

  r := judge_against_standard(85, 'universal_restroom_handrail');
  IF r <> 'not_met' THEN RAISE EXCEPTION '85cm 扶手應為 not_met，實得 %', r; END IF;

  -- 門淨寬：min 90? 實際 80，且沒有留意區間 → 79 應直接 not_met
  r := judge_against_standard(79, 'guestroom_door_width');
  IF r <> 'not_met' THEN RAISE EXCEPTION '79cm 門淨寬應為 not_met，實得 %', r; END IF;

  RAISE NOTICE '三段式判定全部通過（含 min / max / range / 無留意區間 四種情形）';
END $$;
