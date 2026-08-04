-- ---------------------------------------------------------------------------
-- Stage 5 前置：assessments 的時間欄位與稽核紀錄自動化
--
-- 對應 base_schema.sql 第 5 節註解裡已寫好但未執行的 DDL，加上一項那裡沒提到
-- 的：audit_log 的寫入。
--
-- 三件事：
--   (a) 補 created_at —— 只有 updated_at 時無法穩定取得「最新一筆」
--   (b) updated_at 加 trigger —— 原本只有 DEFAULT now()，UPDATE 不會更新它，
--       所以「上次更新時間」永遠顯示建立時間（企劃書 4.4 節的儀表板要用）
--   (c) 每次 UPDATE 自動寫 audit_log
--
-- 為什麼 (c) 用 SECURITY DEFINER trigger 而不是在 API 裡 INSERT：
--   audit_log 目前只有 SELECT policy，沒有 INSERT policy，在 forced RLS 下
--   飯店端根本插不進去。而這不是遺漏 —— 稽核紀錄不該由寫入者自己決定要不要
--   留下。改由 trigger 以 definer 權限寫入之後：
--     · 任何 UPDATE 路徑都會被記錄，包含手動 SQL 與日後新增的端點
--     · 寫入者無法跳過、也無法偽造 changed_by（取自 auth.uid()）
--   企劃書 3.2.3 節把 audit_log 列為法律風險控管的必要設計，這是讓它真的
--   成立的條件。
--
-- 冪等：可重複執行。
-- ---------------------------------------------------------------------------

-- (a) created_at ------------------------------------------------------------
ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- 既有列回填成 updated_at（在 (b) 的 trigger 存在之前，updated_at 一直是
-- DEFAULT now()，也就是建立時間）。
--
-- ⚠️ 條件是 `created_at > updated_at`，不是 `created_at IS NULL`：
-- `ADD COLUMN ... DEFAULT now()` 會把既有列一併填上 now()，所以 IS NULL
-- 永遠配不到任何一列。第一版用了 IS NULL，結果既有資料的 created_at 變成
-- migration 執行時間，比自己的 updated_at 還晚 —— 一筆「更新於建立之前」的
-- 資料不會報錯，只會在日後查稽核時間軸時把人誤導。
UPDATE assessments SET created_at = updated_at WHERE created_at > updated_at;


-- (b) updated_at 自動更新 ---------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assessments_updated_at ON assessments;
CREATE TRIGGER trg_assessments_updated_at
  BEFORE UPDATE ON assessments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- (c) 自動寫稽核紀錄 --------------------------------------------------------
--
-- old_value / new_value 只記真正會被爭議的欄位，不整列 dump：整列包含
-- ai_estimated_value 這類不該外流到稽核查詢的內部欄位（企劃書 7 節：顧客端
-- 與飯店端都看不到 AI 原始估算）。
--
-- 值沒有變就不記，否則一次無意義的 UPDATE 會在紀錄裡製造雜訊，真正的變更
-- 反而被埋掉。
CREATE OR REPLACE FUNCTION log_assessment_change() RETURNS trigger AS $$
BEGIN
  IF OLD.confirmed_value IS NOT DISTINCT FROM NEW.confirmed_value
     AND OLD.source IS NOT DISTINCT FROM NEW.source
     AND OLD.status IS NOT DISTINCT FROM NEW.status
     AND OLD.notes IS NOT DISTINCT FROM NEW.notes
     AND OLD.score_percent IS NOT DISTINCT FROM NEW.score_percent THEN
    RETURN NEW;
  END IF;

  INSERT INTO audit_log (assessment_id, changed_by, old_value, new_value)
  VALUES (
    NEW.id,
    auth.uid(),
    jsonb_build_object(
      'confirmed_value', OLD.confirmed_value,
      'source', OLD.source,
      'status', OLD.status,
      'notes', OLD.notes,
      'score_percent', OLD.score_percent
    ),
    jsonb_build_object(
      'confirmed_value', NEW.confirmed_value,
      'source', NEW.source,
      'status', NEW.status,
      'notes', NEW.notes,
      'score_percent', NEW.score_percent
    )
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_assessments_audit ON assessments;
CREATE TRIGGER trg_assessments_audit
  AFTER UPDATE ON assessments
  FOR EACH ROW EXECUTE FUNCTION log_assessment_change();


-- ---------------------------------------------------------------------------
-- 驗證（執行後應為 t / t / t）
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  has_created_at boolean;
  has_updated_trg boolean;
  has_audit_trg boolean;
BEGIN
  SELECT count(*) = 1 INTO has_created_at
    FROM information_schema.columns
   WHERE table_name = 'assessments' AND column_name = 'created_at';

  SELECT count(*) = 1 INTO has_updated_trg
    FROM pg_trigger WHERE tgname = 'trg_assessments_updated_at';

  SELECT count(*) = 1 INTO has_audit_trg
    FROM pg_trigger WHERE tgname = 'trg_assessments_audit';

  RAISE NOTICE 'created_at=% updated_at trigger=% audit trigger=%',
    has_created_at, has_updated_trg, has_audit_trg;

  IF NOT (has_created_at AND has_updated_trg AND has_audit_trg) THEN
    RAISE EXCEPTION 'migration 未完整套用';
  END IF;
END $$;
