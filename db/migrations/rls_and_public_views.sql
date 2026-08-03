-- ============================================================
-- RLS policy 與顧客端公開 view
-- 對應企劃書第 7 節（權限與資料治理）
--
-- 執行順序：這是第 5 份，必須在前四份之後跑。
-- ============================================================
--
-- 核心觀念：**RLS 管 row，view 管 column。兩者都需要，缺一不可。**
--
-- 企劃書 7 節要求 viewer（一般顧客）「看不到內部 ai_estimated_value 原始
-- 數字」。RLS **做不到這件事**——RLS 是 row-level security，它能決定「哪些
-- 列可見」，但無法隱藏某個欄位。若顧客端以 anon key 直接 select hotspots，
-- ai_estimated_value 與 ai_confidence 會一併回傳，直接牴觸企劃書 3.2.2 節
-- 「AI 估算值絕不直接顯示為事實給顧客」。
--
-- 因此本檔的作法是：
--   1. 對所有表啟用 RLS，並 REVOKE anon/authenticated 對底層表的權限
--   2. 建立只含公開欄位的 view，只 GRANT view
--   3. RLS policy 負責 row 篩選（pdpa_consent、hotel_id 歸屬）
--
-- ⚠️ 前提：users.id 必須參照 auth.users(id)（見 base_schema.sql 第 2 節）。
-- 若 users.id 是自行產生的 UUID，auth.uid() 永遠對不上，本檔所有 policy
-- 都會失效且不會報錯——查詢只是一律回 0 筆。這是靜默失敗，務必實測。
-- ============================================================


-- ============================================================
-- 1. 啟用 RLS
-- ============================================================
-- Postgres 的 RLS 預設是「未啟用時完全不設限」，啟用後則是「沒有 policy
-- 就完全不可見」。所以啟用本身就是安全的預設，policy 是在放寬。
--
-- 注意：表的擁有者預設會繞過 RLS。FORCE ROW LEVEL SECURITY 讓擁有者也
-- 受policy 約束，避免以擁有者身分連線時誤以為 policy 有生效。

ALTER TABLE hotels        ENABLE ROW LEVEL SECURITY;
ALTER TABLE users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE space_photos  ENABLE ROW LEVEL SECURITY;
ALTER TABLE hotspots      ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log     ENABLE ROW LEVEL SECURITY;

ALTER TABLE hotels        FORCE ROW LEVEL SECURITY;
ALTER TABLE users         FORCE ROW LEVEL SECURITY;
ALTER TABLE space_photos  FORCE ROW LEVEL SECURITY;
ALTER TABLE hotspots      FORCE ROW LEVEL SECURITY;
ALTER TABLE assessments   FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_log     FORCE ROW LEVEL SECURITY;


-- ============================================================
-- 2. 輔助函式：取得當前使用者的角色與所屬飯店
-- ============================================================
-- 這兩個函式會被多條 policy 呼叫。標記 SECURITY DEFINER 是必要的——
-- 它們要讀 users 表，而 users 表本身也有 RLS。若不用 SECURITY DEFINER，
-- 讀 users 會再次觸發 policy 判斷，造成無限遞迴（Postgres 會報
-- "infinite recursion detected in policy"）。
--
-- SECURITY DEFINER 有提權風險，因此：
--   - search_path 固定寫死，避免被 search_path 劫持
--   - 函式只回傳當前使用者自己的資訊，不接受任何參數
--   - STABLE 讓同一查詢內只算一次

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role FROM users WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_hotel_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT hotel_id FROM users WHERE id = auth.uid();
$$;

COMMENT ON FUNCTION public.current_user_role() IS 'SECURITY DEFINER 以避免 users 表的 RLS policy 遞迴。只回傳呼叫者自己的角色';


-- ============================================================
-- 3. users：只能讀自己那一列，internal_ops 可讀全部
-- ============================================================

CREATE POLICY users_select_self ON users
  FOR SELECT
  USING (id = auth.uid() OR public.current_user_role() = 'internal_ops');


-- ============================================================
-- 4. hotels
-- ============================================================
-- 顧客只看得到已同意公開的飯店（企劃書 7 節的 PDPA 要求）。
-- 這一條同時涵蓋 anon 與 authenticated——未登入的顧客也走這條。

CREATE POLICY hotels_select_public ON hotels
  FOR SELECT
  USING (pdpa_consent = TRUE);

-- 飯店管理員看得到自己的飯店，不論是否已同意公開
-- （否則還沒勾同意的飯店連自己的後台都進不去）
CREATE POLICY hotels_select_own ON hotels
  FOR SELECT
  USING (id = public.current_user_hotel_id());

CREATE POLICY hotels_select_ops ON hotels
  FOR SELECT
  USING (public.current_user_role() = 'internal_ops');

-- 飯店管理員可以更新自己飯店的資料（含勾選 pdpa_consent）
CREATE POLICY hotels_update_own ON hotels
  FOR UPDATE
  USING (id = public.current_user_hotel_id())
  WITH CHECK (id = public.current_user_hotel_id());


-- ============================================================
-- 5. space_photos
-- ============================================================

CREATE POLICY space_photos_select_public ON space_photos
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM hotels h
      WHERE h.id = space_photos.hotel_id AND h.pdpa_consent = TRUE
    )
  );

CREATE POLICY space_photos_select_own ON space_photos
  FOR SELECT
  USING (hotel_id = public.current_user_hotel_id());

CREATE POLICY space_photos_select_ops ON space_photos
  FOR SELECT
  USING (public.current_user_role() = 'internal_ops');

-- 飯店管理員可以上傳／刪除自己飯店的照片
CREATE POLICY space_photos_insert_own ON space_photos
  FOR INSERT
  WITH CHECK (hotel_id = public.current_user_hotel_id());

CREATE POLICY space_photos_delete_own ON space_photos
  FOR DELETE
  USING (hotel_id = public.current_user_hotel_id());


-- ============================================================
-- 6. hotspots
-- ============================================================
-- 注意：即使這裡允許顧客讀取列，顧客端也**不會**直接查這張表——
-- ai_estimated_value 與 ai_confidence 只能靠第 9 節的 view 隔離。

CREATE POLICY hotspots_select_public ON hotspots
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM space_photos sp
      JOIN hotels h ON h.id = sp.hotel_id
      WHERE sp.id = hotspots.photo_id AND h.pdpa_consent = TRUE
    )
  );

CREATE POLICY hotspots_select_own ON hotspots
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM space_photos sp
      WHERE sp.id = hotspots.photo_id
        AND sp.hotel_id = public.current_user_hotel_id()
    )
  );

CREATE POLICY hotspots_select_ops ON hotspots
  FOR SELECT
  USING (public.current_user_role() = 'internal_ops');


-- ============================================================
-- 7. assessments
-- ============================================================

CREATE POLICY assessments_select_public ON assessments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM hotspots hs
      JOIN space_photos sp ON sp.id = hs.photo_id
      JOIN hotels h ON h.id = sp.hotel_id
      WHERE hs.id = assessments.hotspot_id AND h.pdpa_consent = TRUE
    )
  );

CREATE POLICY assessments_select_own ON assessments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM hotspots hs
      JOIN space_photos sp ON sp.id = hs.photo_id
      WHERE hs.id = assessments.hotspot_id
        AND sp.hotel_id = public.current_user_hotel_id()
    )
  );

CREATE POLICY assessments_select_ops ON assessments
  FOR SELECT
  USING (public.current_user_role() = 'internal_ops');

-- 飯店管理員填值／確認自己飯店的評估項目（企劃書 1.3 節第二層）
CREATE POLICY assessments_update_own ON assessments
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM hotspots hs
      JOIN space_photos sp ON sp.id = hs.photo_id
      WHERE hs.id = assessments.hotspot_id
        AND sp.hotel_id = public.current_user_hotel_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM hotspots hs
      JOIN space_photos sp ON sp.id = hs.photo_id
      WHERE hs.id = assessments.hotspot_id
        AND sp.hotel_id = public.current_user_hotel_id()
    )
  );


-- ============================================================
-- 8. audit_log：飯店讀自己的，任何人都不得改
-- ============================================================
-- 稽核紀錄的價值在於不可篡改（企劃書 3.2.3 節）。這裡刻意只給 SELECT，
-- 不建立 INSERT/UPDATE/DELETE policy——寫入一律由後端以 service_role
-- 進行（service_role 有 BYPASSRLS）。

CREATE POLICY audit_log_select_own ON audit_log
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM assessments a
      JOIN hotspots hs ON hs.id = a.hotspot_id
      JOIN space_photos sp ON sp.id = hs.photo_id
      WHERE a.id = audit_log.assessment_id
        AND sp.hotel_id = public.current_user_hotel_id()
    )
  );

CREATE POLICY audit_log_select_ops ON audit_log
  FOR SELECT
  USING (public.current_user_role() = 'internal_ops');


-- ============================================================
-- 9. 顧客端公開 view：column 層級的隔離
-- ============================================================
-- 這是本檔最關鍵的部分。RLS 無法隱藏欄位，所以顧客端能讀到什麼欄位
-- 完全取決於這幾個 view 的定義。
--
-- ⚠️ 維護規則：**新增欄位到底層表時，不要動這些 view，除非那個欄位
-- 確定可以對顧客公開。** 反過來說，view 用的是明確欄位列表而不是 a.*，
-- 就是為了讓「新增欄位預設不公開」。
--
-- （對照：assessment_results_with_tier view 用了 a.*，那是給後端用的，
-- 不可 GRANT 給 anon。）
--
-- ⚠️⚠️ 這些 view **刻意不設 security_invoker**（維持預設的 definer 行為），
-- 而且 row 篩選條件寫在 view 定義裡，不依賴底層表的 RLS policy。原因：
--
-- security_invoker = true 會讓 view 以呼叫者身分存取底層表，因此呼叫者
-- **也需要底層表的 SELECT 權限**。但第 10 節正是要 REVOKE 掉 anon 對底層表
-- 的所有權限（否則顧客能繞過 view 直接讀 ai_estimated_value）。兩者不能
-- 並存——實測結果是 view 直接報 permission denied for table hotels。
--
-- 所以改成：view 以 definer 身分讀底層表（繞過 RLS 與權限檢查），而 row
-- 的可見範圍由 view 內的 WHERE 決定。這讓每個 public_* view 同時是欄位閘門
-- 與列閘門，anon 對底層表則是零權限。
--
-- 代價：新增 public_* view 時若忘記寫 pdpa_consent 條件，就會露出未同意
-- 公開的飯店資料。db/local/rls_test.sql 針對這點有測試。

CREATE OR REPLACE VIEW public_hotspots AS
SELECT
  hs.id,
  hs.photo_id,
  hs.feature_type,
  hs.x_coord,
  hs.y_coord,
  -- ai_detected 保留：顧客需要知道這是不是系統偵測的（三層信任）
  hs.ai_detected
  -- 刻意排除：ai_confidence、ai_estimated_value
  --   企劃書 3.2.2 節：AI 估算值僅供內部比對與訓練資料累積，
  --   絕不直接顯示為「事實」給顧客。
  --   企劃書 7 節：viewer 看不到內部 ai_estimated_value 原始數字。
FROM hotspots hs
JOIN space_photos sp ON sp.id = hs.photo_id
JOIN hotels h ON h.id = sp.hotel_id
WHERE h.pdpa_consent = TRUE;

COMMENT ON VIEW public_hotspots IS '顧客端專用。排除 ai_confidence 與 ai_estimated_value（企劃書 3.2.2、7 節），並只露出 pdpa_consent 為真的飯店';


CREATE OR REPLACE VIEW public_assessments AS
SELECT
  a.id,
  a.hotspot_id,
  -- source 必須公開：企劃書 3.2.1 節說前端必須依此決定視覺樣式，不可省略
  a.source,
  a.confirmed_value,
  a.status,
  a.regulation_threshold,
  a.notes,
  a.updated_at,
  a.score_percent,
  a.regulation_tier_id
  -- 刻意排除：confirmed_by（是哪一位員工確認的，屬個資，顧客無需知道）
FROM assessments a
JOIN hotspots hs ON hs.id = a.hotspot_id
JOIN space_photos sp ON sp.id = hs.photo_id
JOIN hotels h ON h.id = sp.hotel_id
WHERE h.pdpa_consent = TRUE;

COMMENT ON VIEW public_assessments IS '顧客端專用。排除 confirmed_by（個資）。source 必須保留（企劃書 3.2.1 節）';


CREATE OR REPLACE VIEW public_hotels AS
SELECT
  h.id,
  h.name,
  h.address,
  h.lat,
  h.lng,
  h.created_at
  -- 刻意排除：contact_email（個資／營業資訊）、pdpa_consent（內部狀態）
FROM hotels h
WHERE h.pdpa_consent = TRUE;

COMMENT ON VIEW public_hotels IS '顧客端專用。排除 contact_email 與 pdpa_consent，並只露出已同意公開的飯店';


CREATE OR REPLACE VIEW public_space_photos AS
SELECT
  sp.id,
  sp.hotel_id,
  sp.space_type,
  sp.storage_path,
  sp.captured_at,
  sp.created_at
  -- 刻意排除：uploaded_by（個資）、has_reference_object（內部品質標記）
FROM space_photos sp
JOIN hotels h ON h.id = sp.hotel_id
WHERE h.pdpa_consent = TRUE;

COMMENT ON VIEW public_space_photos IS '顧客端專用。排除 uploaded_by 與 has_reference_object';


-- ============================================================
-- 10. 權限：撤銷底層表，只開放 view
-- ============================================================
-- 這一步是第 9 節能生效的前提。若不 REVOKE，顧客端仍可繞過 view 直接
-- select hotspots，那些 view 就只是裝飾。

REVOKE ALL ON hotels        FROM anon, authenticated;
REVOKE ALL ON users         FROM anon, authenticated;
REVOKE ALL ON space_photos  FROM anon, authenticated;
REVOKE ALL ON hotspots      FROM anon, authenticated;
REVOKE ALL ON assessments   FROM anon, authenticated;
REVOKE ALL ON audit_log     FROM anon, authenticated;

-- assessment_results_with_tier 含 a.*，是後端用的，同樣不開放
REVOKE ALL ON assessment_results_with_tier FROM anon, authenticated;

-- 法規門檻值是公開資訊，可直接讀
-- ⚠️ 但企劃書 11.2 節：這些數值尚未經法務核對（verified_by_legal 全為
-- FALSE）。對外顯示具體門檻值之前應先完成核對。
GRANT SELECT ON regulation_standards       TO anon, authenticated;
GRANT SELECT ON regulation_standard_tiers  TO anon, authenticated;
GRANT SELECT ON feature_catalog            TO anon, authenticated;

-- 顧客端只能透過 view 讀取
GRANT SELECT ON public_hotels        TO anon, authenticated;
GRANT SELECT ON public_space_photos  TO anon, authenticated;
GRANT SELECT ON public_hotspots      TO anon, authenticated;
GRANT SELECT ON public_assessments   TO anon, authenticated;

-- 飯店後台的寫入走 authenticated + RLS policy
GRANT SELECT, INSERT, DELETE ON space_photos TO authenticated;
GRANT SELECT, UPDATE          ON assessments  TO authenticated;
GRANT SELECT, UPDATE          ON hotels       TO authenticated;
GRANT SELECT                  ON users        TO authenticated;
GRANT SELECT                  ON hotspots     TO authenticated;
GRANT SELECT                  ON audit_log    TO authenticated;


-- ============================================================
-- 11. 為什麼這裡沒有 security_invoker
-- ============================================================
-- 一般建議在 Supabase 上把 view 設成 security_invoker = true，讓底層表的
-- RLS policy 能套用到 view。但那個建議的前提是「呼叫者對底層表有 SELECT
-- 權限，靠 RLS 限制列」。
--
-- 本專案的需求不同：企劃書 7 節要求隱藏**欄位**，而 RLS 做不到欄位層級。
-- 唯一可靠的做法是撤銷 anon 對底層表的權限（第 10 節），只留 view。而一旦
-- 撤銷，security_invoker = true 的 view 就會因呼叫者無底層表權限而報
-- permission denied——實測確認過。
--
-- 因此這裡採 definer 行為（預設），列篩選寫在第 9 節每個 view 的 WHERE。
-- 兩種模式的差別：
--
--   security_invoker = true   欄位靠 view、列靠 RLS，但需開放底層表權限
--   definer（本專案）          欄位與列都靠 view，底層表對 anon 零權限
--
-- authenticated（飯店後台）走的是另一條路：他們對底層表有 GRANT，列的
-- 可見範圍由第 4–8 節的 RLS policy 決定。RLS 在那條路上是有效的。
