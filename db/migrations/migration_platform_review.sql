-- ---------------------------------------------------------------------------
-- 平台審核層：飯店提交 → 平台審核 → 顧客端呈現
--
-- 這份 migration 改的是產品定位，不只是欄位。
--
-- 原本的三層信任（企劃書 1.3 節）是「AI 初判 → **飯店確認** → 顧客端呈現」，
-- 資料由飯店提供、也由飯店確認。問題是那樣一來，資料的可信度等於飯店自己
-- 官網的可信度 —— 顧客沒有理由繞過平台。而轉換流程是把顧客導回飯店官網
-- 直訂，平台在這條路徑上唯一的附加價值就是「有獨立第三方查過」。
--
-- 新模型：
--
--   飯店提交(hotel_admin) ──→ 平台審核(reviewer) ──→ 顧客端呈現
--     誰提供這個數字            平台是否背書           顯示可信度層級
--
-- 關鍵設計：`source` 與 `review_status` 是**兩個正交的事實**，不是一個 enum
-- 的四個值。
--
--   source        這個數字**誰提供**的（ai_detected / hotel_submitted / unverified）
--   review_status 平台**是否查過**（pending / approved / rejected）
--
-- 硬塞成第四個 source 值（`platform_verified`）會遺失出處：平台審核通過的
-- 92cm，原始來源仍然是飯店。而且單一 enum 表達不出最常見的狀態 ——
-- 「飯店已填、平台還沒審」。
--
-- 冪等：可重複執行。
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. source 改名：hotel_confirmed → hotel_submitted
--
-- 「confirmed」在新模型裡是平台的動作，不是飯店的。留著舊名會讓下一個人
-- 以為飯店確認就是最終確認 —— 那正是這次要改掉的認知。
-- ---------------------------------------------------------------------------
ALTER TABLE assessments DROP CONSTRAINT IF EXISTS assessments_source_check;

UPDATE assessments SET source = 'hotel_submitted' WHERE source = 'hotel_confirmed';

ALTER TABLE assessments
  ADD CONSTRAINT assessments_source_check
  CHECK (source IN ('ai_detected', 'hotel_submitted', 'unverified'));


-- ---------------------------------------------------------------------------
-- 2. 審核欄位
--
-- 預設 pending：任何新資料都是「未經審核」，要有人主動核准才會變。預設
-- approved 會讓漏審的資料自動獲得平台背書，那是最不該發生的失效方向。
-- ---------------------------------------------------------------------------
ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  -- 審核未通過時必須說明理由。這是給飯店看的（要補什麼才能過），
  -- 也是爭議時的紀錄。
  ADD COLUMN IF NOT EXISTS review_note TEXT;

ALTER TABLE assessments DROP CONSTRAINT IF EXISTS assessments_review_status_check;
ALTER TABLE assessments
  ADD CONSTRAINT assessments_review_status_check
  CHECK (review_status IN ('pending', 'approved', 'rejected'));

-- 已審核就必須留下是誰、何時。缺這個約束的話，approved 但 reviewed_by 為
-- NULL 的資料在稽核時無法追溯責任 —— audit_log 存在的理由同一個。
ALTER TABLE assessments DROP CONSTRAINT IF EXISTS assessments_reviewed_complete_check;
ALTER TABLE assessments
  ADD CONSTRAINT assessments_reviewed_complete_check
  CHECK (
    review_status = 'pending'
    OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS idx_assessments_review_status
  ON assessments (review_status);


-- ---------------------------------------------------------------------------
-- 3. reviewer 角色
--
-- 不重用 internal_ops：它的定義是「維運與資料品質監控」（企劃書 7 節）。
-- 維運與審核分開才有稽核意義 —— 同一個人不該既能改資料又能核准自己的改動。
-- ---------------------------------------------------------------------------
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('hotel_admin', 'reviewer', 'internal_ops', 'viewer'));


-- ---------------------------------------------------------------------------
-- 4. 欄位權限守門
--
-- RLS 只能決定「能不能改這一列」，不能決定「能改哪幾欄」；而 Supabase 的
-- 欄位權限是綁在資料庫角色上，所有登入者共用同一個 `authenticated` 角色，
-- 也分不出應用層角色。所以守門寫在 trigger 裡。
--
-- 兩個方向都要擋：
--   · 飯店不能自己蓋審核章（否則審核形同虛設）
--   · 審核者不能改數值（他的職責是核可或退回，不是代填。代填會讓「誰提供
--     這個數字」失去意義，也讓責任歸屬無法追溯）
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_assessment_write_scope() RETURNS trigger AS $$
DECLARE
  actor_role TEXT := public.current_user_role();
  review_changed BOOLEAN := (
    OLD.review_status IS DISTINCT FROM NEW.review_status
    OR OLD.reviewed_by IS DISTINCT FROM NEW.reviewed_by
    OR OLD.reviewed_at IS DISTINCT FROM NEW.reviewed_at
    OR OLD.review_note IS DISTINCT FROM NEW.review_note
  );
  data_changed BOOLEAN := (
    OLD.confirmed_value IS DISTINCT FROM NEW.confirmed_value
    OR OLD.source IS DISTINCT FROM NEW.source
    OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.notes IS DISTINCT FROM NEW.notes
  );
BEGIN
  IF review_changed AND actor_role NOT IN ('reviewer', 'internal_ops') THEN
    RAISE EXCEPTION '只有審核者可以變更審核狀態（目前角色：%）', COALESCE(actor_role, '未登入')
      USING ERRCODE = '42501';
  END IF;

  IF data_changed AND actor_role = 'reviewer' THEN
    RAISE EXCEPTION '審核者不得代改數值，請退回並由飯店重新提交'
      USING ERRCODE = '42501';
  END IF;

  -- 飯店改了數值 → 先前的審核作廢，退回待審。
  -- 不作廢的話，飯店可以在通過審核後偷偷改數字，而畫面上仍顯示「平台已審核」。
  IF data_changed AND actor_role = 'hotel_admin' AND NEW.review_status = 'approved'
     AND NOT review_changed THEN
    NEW.review_status := 'pending';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.review_note := NULL;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assessments_write_scope ON assessments;
CREATE TRIGGER trg_assessments_write_scope
  BEFORE UPDATE ON assessments
  FOR EACH ROW EXECUTE FUNCTION enforce_assessment_write_scope();


-- ---------------------------------------------------------------------------
-- 5. RLS：審核者需要跨飯店讀寫
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS assessments_select_reviewer ON assessments;
CREATE POLICY assessments_select_reviewer ON assessments
  FOR SELECT USING (public.current_user_role() = 'reviewer');

DROP POLICY IF EXISTS assessments_update_reviewer ON assessments;
CREATE POLICY assessments_update_reviewer ON assessments
  FOR UPDATE USING (public.current_user_role() = 'reviewer')
  WITH CHECK (public.current_user_role() = 'reviewer');

-- 審核者要看得到照片與熱點才能判斷，也要看得到飯店基本資料
DROP POLICY IF EXISTS space_photos_select_reviewer ON space_photos;
CREATE POLICY space_photos_select_reviewer ON space_photos
  FOR SELECT USING (public.current_user_role() = 'reviewer');

DROP POLICY IF EXISTS hotspots_select_reviewer ON hotspots;
CREATE POLICY hotspots_select_reviewer ON hotspots
  FOR SELECT USING (public.current_user_role() = 'reviewer');

DROP POLICY IF EXISTS hotels_select_reviewer ON hotels;
CREATE POLICY hotels_select_reviewer ON hotels
  FOR SELECT USING (public.current_user_role() = 'reviewer');

DROP POLICY IF EXISTS audit_log_select_reviewer ON audit_log;
CREATE POLICY audit_log_select_reviewer ON audit_log
  FOR SELECT USING (public.current_user_role() = 'reviewer');


-- ---------------------------------------------------------------------------
-- 6. 稽核紀錄一併記審核動作
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION log_assessment_change() RETURNS trigger AS $$
BEGIN
  IF OLD.confirmed_value IS NOT DISTINCT FROM NEW.confirmed_value
     AND OLD.source IS NOT DISTINCT FROM NEW.source
     AND OLD.status IS NOT DISTINCT FROM NEW.status
     AND OLD.notes IS NOT DISTINCT FROM NEW.notes
     AND OLD.score_percent IS NOT DISTINCT FROM NEW.score_percent
     AND OLD.review_status IS NOT DISTINCT FROM NEW.review_status
     AND OLD.review_note IS NOT DISTINCT FROM NEW.review_note THEN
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
      'score_percent', OLD.score_percent,
      'review_status', OLD.review_status,
      'review_note', OLD.review_note
    ),
    jsonb_build_object(
      'confirmed_value', NEW.confirmed_value,
      'source', NEW.source,
      'status', NEW.status,
      'notes', NEW.notes,
      'score_percent', NEW.score_percent,
      'review_status', NEW.review_status,
      'review_note', NEW.review_note
    )
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;


-- ---------------------------------------------------------------------------
-- 7. 顧客端公開 view：加上 review_status，不加 reviewed_by
--
-- 顧客需要知道「平台審核過了嗎」，不需要知道「是哪一位審的」——
-- 後者是內部人員身分，屬於企劃書 7 節不對外開放的範圍。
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
       a.updated_at
  FROM assessments a;

GRANT SELECT ON public_assessments TO anon, authenticated;


-- ---------------------------------------------------------------------------
-- 驗證
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n_legacy_source INT;
  has_review_cols BOOLEAN;
  has_scope_trg BOOLEAN;
  has_reviewer_role BOOLEAN;
  view_has_review BOOLEAN;
BEGIN
  SELECT count(*) INTO n_legacy_source
    FROM assessments WHERE source = 'hotel_confirmed';

  SELECT count(*) = 4 INTO has_review_cols
    FROM information_schema.columns
   WHERE table_name = 'assessments'
     AND column_name IN ('review_status', 'reviewed_by', 'reviewed_at', 'review_note');

  SELECT count(*) = 1 INTO has_scope_trg
    FROM pg_trigger WHERE tgname = 'trg_assessments_write_scope';

  SELECT pg_get_constraintdef(oid) LIKE '%reviewer%' INTO has_reviewer_role
    FROM pg_constraint WHERE conname = 'users_role_check';

  SELECT count(*) = 1 INTO view_has_review
    FROM information_schema.columns
   WHERE table_name = 'public_assessments' AND column_name = 'review_status';

  RAISE NOTICE '舊 source 殘留=% 審核欄位=% 守門 trigger=% reviewer 角色=% view 含 review_status=%',
    n_legacy_source, has_review_cols, has_scope_trg, has_reviewer_role, view_has_review;

  IF n_legacy_source > 0 OR NOT (has_review_cols AND has_scope_trg AND has_reviewer_role AND view_has_review) THEN
    RAISE EXCEPTION 'migration 未完整套用';
  END IF;
END $$;
