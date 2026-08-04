-- ---------------------------------------------------------------------------
-- status 改為寫入時自動導出
--
-- ## 現在的漏洞
--
-- `status` 由寫入者自己填。也就是飯店可以送出：
--
--   confirmed_value = 1.8,  status = 'pass'
--
-- 資料庫不會反對，顧客端就會看到「1.8cm ✓ 符合」。判定函式
-- （judge_against_standard，見 migration_status_not_met.sql）已經存在，
-- 但沒有東西強制大家用它。
--
-- ## 改法
--
-- BEFORE INSERT/UPDATE 時由函式覆寫 status。客戶端傳什麼都不影響結果 ——
-- 這讓判定與「從哪個介面寫入」無關：飯店提交端、平台審核端、日後的匯入
-- 腳本、手動 SQL，全部得到同一個判定。
--
-- 這也是前後端分工的基礎：資料庫是記錄的真相，前端那份判定只用於 mock
-- 模式與表單即時預覽，兩者用同一組邊界案例比對（scripts/check-judgement-parity）。
--
-- ## 例外：無法用單一數值判定的項目
--
-- compound（組合條件，例：電梯尺寸＋按鈕高度＋語音）與 tiered（分級評分）
-- 靠一個 NUMERIC 判不出來，函式回傳 pending_review。這類項目的 status 仍
-- 需要人工設定，所以只在函式給出非 pending_review 的結果時才覆寫 ——
-- 否則人工填好的判定會被自動清成 pending_review。
--
-- 冪等：可重複執行。
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION derive_assessment_status() RETURNS trigger AS $$
DECLARE
  derived TEXT;
BEGIN
  -- 沒有數值就是資料缺席，一律 pending_review（企劃書 1.3 節：誠實表態，不硬猜）
  IF NEW.confirmed_value IS NULL THEN
    NEW.status := 'pending_review';
    RETURN NEW;
  END IF;

  derived := judge_against_standard(NEW.confirmed_value, NEW.regulation_item_code);

  -- 只在函式判得出來時覆寫。compound / tiered 或找不到標準時保留人工填的值。
  IF derived IS NOT NULL AND derived <> 'pending_review' THEN
    NEW.status := derived;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assessments_derive_status ON assessments;
CREATE TRIGGER trg_assessments_derive_status
  BEFORE INSERT OR UPDATE ON assessments
  FOR EACH ROW EXECUTE FUNCTION derive_assessment_status();


-- ---------------------------------------------------------------------------
-- 既有資料重算一次
--
-- 重算前先記錄有多少筆會改變 —— 如果 seed 或先前的測試寫了與標準不符的
-- status，這裡會看到數字。沉默地改掉才是問題。
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n_changed INT;
BEGIN
  SELECT count(*) INTO n_changed
    FROM assessments a
   WHERE a.confirmed_value IS NOT NULL
     AND a.regulation_item_code IS NOT NULL
     AND judge_against_standard(a.confirmed_value, a.regulation_item_code)
         NOT IN ('pending_review', a.status);

  RAISE NOTICE '既有資料中 status 與標準不一致的筆數：%', n_changed;
END $$;

-- 觸發重算（UPDATE 自身即可，trigger 會覆寫 status）
UPDATE assessments SET confirmed_value = confirmed_value
 WHERE confirmed_value IS NOT NULL;


-- ---------------------------------------------------------------------------
-- 驗證：客戶端硬塞的 status 應被忽略
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  target UUID;
  got TEXT;
BEGIN
  SELECT id INTO target FROM assessments
   WHERE regulation_item_code = 'universal_corridor_width' LIMIT 1;

  IF target IS NULL THEN
    -- seed 裡沒有走廊項目時，改用任何一筆 min 型項目
    SELECT a.id INTO target
      FROM assessments a
      JOIN regulation_standards rs ON rs.item_code = a.regulation_item_code
     WHERE rs.measurement_type = 'min' LIMIT 1;
  END IF;

  IF target IS NULL THEN
    RAISE NOTICE '（找不到可測的項目，略過此驗證）';
    RETURN;
  END IF;

  -- 故意送一個明顯不符的數值配 status = 'pass'
  UPDATE assessments SET confirmed_value = 1, status = 'pass' WHERE id = target;
  SELECT status INTO got FROM assessments WHERE id = target;

  IF got = 'pass' THEN
    RAISE EXCEPTION '客戶端硬塞的 status 沒有被覆寫（實得 %）', got;
  END IF;
  RAISE NOTICE 'OK：客戶端送 pass、數值 1 → 實際判定為 %', got;

  -- 復原（trigger 會重新導出正確的 status）
  UPDATE assessments SET confirmed_value = NULL WHERE id = target;
END $$;
