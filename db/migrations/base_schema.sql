-- ============================================================
-- Base Schema：企劃書第 3.1 節的六張核心資料表
-- 專案：taiwan-hotel-safety-check
--
-- 這是所有 migration 的第 0 步，必須最先執行。後續兩份 migration
-- 會 ALTER 這裡建立的表：
--   migration_feature_type_to_fk.sql              → ALTER TABLE hotspots
--   migration_add_accessibility_friendliness_score.sql → ALTER TABLE assessments
--
-- 需求：PostgreSQL 13+（gen_random_uuid() 已內建於核心，不需另外
-- CREATE EXTENSION pgcrypto。Supabase 預設版本皆滿足）。
--
-- ⚠️ 建表順序與企劃書 3.1 節不同（企劃書是照概念重要性排的，不是
-- 照相依性排的）：space_photos.uploaded_by 參照 users(id)，但 users
-- 在企劃書裡寫在 space_photos 後面，照抄會因為 users 還不存在而報錯。
-- 本檔案已改為相依性順序：
--   hotels → users → space_photos → hotspots → assessments → audit_log
-- 除此之外，欄位定義刻意與企劃書 3.1 節保持一致，未擅自增減。
-- ============================================================


-- ============================================================
-- 1. hotels：飯店基本資料
-- ============================================================

CREATE TABLE hotels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  contact_email TEXT,
  pdpa_consent BOOLEAN DEFAULT FALSE,      -- 飯店同意資料公開揭露
  created_at TIMESTAMPTZ DEFAULT now()
);

COMMENT ON COLUMN hotels.pdpa_consent IS '企劃書 7 節：需在飯店註冊時強制勾選同意，為 FALSE 時該飯店資料不得對顧客端公開';


-- ============================================================
-- 2. users：使用者（飯店管理員 / 內部營運人員 / 顧客）
-- ============================================================
--
-- ⚠️⚠️ 這張表的設計需要成員 A 確認，可能與 Supabase Auth 衝突 ⚠️⚠️
--
-- 企劃書 2.1 節決定使用 Supabase 內建 Auth，而 Supabase Auth 自己管
-- 一張 auth.users 表。本表若如下方用 DEFAULT gen_random_uuid() 自行
-- 產生 id，那麼 public.users.id 與 auth.users.id 是兩組不相干的 UUID。
--
-- 後果：RLS policy 裡的 auth.uid() 回傳的是 auth.users.id，永遠不會
-- 等於 public.users.id，**所有依使用者身分做的 RLS policy 都會失效**
-- （條件永遠不成立，查詢一律回傳 0 筆）。同理，JWT 的 sub 也對不上。
--
-- Supabase 的標準做法是讓自家的使用者表以 auth.users 為主鍵來源：
--
--   CREATE TABLE users (
--     id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
--     hotel_id UUID REFERENCES hotels(id),
--     role TEXT CHECK (role IN ('hotel_admin','internal_ops','viewer')) NOT NULL,
--     email TEXT UNIQUE NOT NULL,
--     created_at TIMESTAMPTZ DEFAULT now()
--   );
--
-- （email 也可以不存，直接讀 auth.users.email，避免兩邊不同步。）
--
-- 這裡先照企劃書 3.1 節原樣建表，不擅自改動架構決策。等成員 A 確認
-- 走哪一種後再補 migration。詳見 README「已知待決事項」。

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id),
  role TEXT CHECK (role IN ('hotel_admin','internal_ops','viewer')) NOT NULL,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);


-- ============================================================
-- 3. space_photos：空間照片
-- ============================================================

CREATE TABLE space_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  space_type TEXT CHECK (space_type IN ('entrance','corridor','bedroom','bathroom','ramp','other')),
  storage_path TEXT NOT NULL,
  uploaded_by UUID REFERENCES users(id),
  captured_at TIMESTAMPTZ,
  has_reference_object BOOLEAN DEFAULT FALSE, -- 拍攝時是否有已知尺寸參考物入鏡
  created_at TIMESTAMPTZ DEFAULT now()
);

COMMENT ON COLUMN space_photos.has_reference_object IS '企劃書 3.2.4 節：有參考物入鏡時 AI 估算誤差可從 15-25% 降到 5-10%，此欄位供後續篩選「較可信」的 AI 初判樣本';
COMMENT ON COLUMN space_photos.space_type IS '查法規門檻值時需與 hotspots.feature_type 一起使用，見 migration_feature_type_to_fk.sql 第 4 節';


-- ============================================================
-- 4. hotspots：熱點（照片上的標註點，對應無障礙特徵）
-- ============================================================
--
-- 注意：下面的 feature_type CHECK 約束會被
-- migration_feature_type_to_fk.sql 第 3 節移除並改為外鍵。該檔案用
-- 的是 DROP CONSTRAINT IF EXISTS hotspots_feature_type_check，
-- 對應 Postgres 對單欄位匿名 inline CHECK 的自動命名規則
-- （<table>_<column>_check），因此這裡不需要顯式命名。

CREATE TABLE hotspots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id UUID REFERENCES space_photos(id) ON DELETE CASCADE,
  feature_type TEXT CHECK (feature_type IN (
    'door_width','threshold_height','turning_radius','handrail_height','ramp_slope'
  )),
  x_coord DOUBLE PRECISION,   -- 照片上的相對座標 (0~1)
  y_coord DOUBLE PRECISION,
  ai_detected BOOLEAN DEFAULT FALSE,
  ai_confidence NUMERIC(4,3),          -- AI 偵測信心值 0.000~1.000
  ai_estimated_value NUMERIC,          -- AI 估算數值（僅供內部參考，不直接對外顯示）
  created_at TIMESTAMPTZ DEFAULT now()
);

COMMENT ON COLUMN hotspots.ai_estimated_value IS '⚠️ 企劃書 3.2.2 節：僅供內部比對與訓練資料累積，絕不直接顯示為「事實」給顧客。顧客端不得讀取此欄位';
COMMENT ON COLUMN hotspots.ai_confidence IS '⚠️ 同 ai_estimated_value，屬內部欄位，顧客端不得讀取（企劃書 7 節）';


-- ============================================================
-- 5. assessments：評估結果（資料來源分級的關鍵表）
-- ============================================================

CREATE TABLE assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotspot_id UUID REFERENCES hotspots(id) ON DELETE CASCADE,
  source TEXT CHECK (source IN ('ai_detected','hotel_confirmed','unverified')) NOT NULL,
  confirmed_value NUMERIC,             -- 飯店確認後的實際數值
  confirmed_by UUID REFERENCES users(id),
  status TEXT CHECK (status IN ('pass','attention','pending_review')) NOT NULL,
  regulation_threshold NUMERIC,        -- 對應法規門檻值
  notes TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);

COMMENT ON COLUMN assessments.source IS '⚠️ 企劃書 3.2.1 節：整個系統誠信度的關鍵欄位。任何顯示給顧客的數值，前端都必須依此欄位選擇對應的視覺樣式（實心/虛線/灰階），不可省略';

-- 兩個已知缺口，維持與企劃書一致故未實作，需成員 A 決定：
--
-- (a) 沒有 created_at。只有 updated_at 的話無法穩定取得「最新一筆」
--     ——舊紀錄被修改後會跳到最前面。若 API 需要「某 hotspot 的最新
--     評估」（migration_add_accessibility_friendliness_score.sql
--     第 7 節的查詢範例正是如此），建議補上：
--
--     ALTER TABLE assessments ADD COLUMN created_at TIMESTAMPTZ DEFAULT now();
--
-- (b) updated_at 只有 DEFAULT now()，不會在 UPDATE 時自動更新。
--     目前需由應用層每次寫入時明確帶入，否則這個欄位會永遠停在建立
--     時間。若要在資料庫層保證，需要 trigger：
--
--     CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
--     BEGIN NEW.updated_at = now(); RETURN NEW; END;
--     $$ LANGUAGE plpgsql;
--
--     CREATE TRIGGER trg_assessments_updated_at BEFORE UPDATE ON assessments
--       FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--
--     （regulation_standards.updated_at 也有同樣問題。）


-- ============================================================
-- 6. audit_log：稽核紀錄（誰在何時修改了什麼判定，供爭議追溯）
-- ============================================================

CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID REFERENCES assessments(id),
  changed_by UUID REFERENCES users(id),
  old_value JSONB,
  new_value JSONB,
  changed_at TIMESTAMPTZ DEFAULT now()
);

COMMENT ON TABLE audit_log IS '企劃書 3.2.3 節：法律風險控管的必要設計。飯店或顧客對某筆資料有爭議時，需能回溯是誰、何時、依據什麼改的';

-- 注意 assessment_id 的 FK 沒有指定 ON DELETE，等同 NO ACTION：
-- 只要某筆 assessment 還有稽核紀錄，就無法被刪除。對稽核用途來說
-- 這個行為是對的（紀錄不該隨著被稽核對象消失），但要注意 hotspots
-- 與 space_photos 的 ON DELETE CASCADE 會因此被擋下來——刪照片時若
-- 其下的 assessment 有稽核紀錄，整個 CASCADE 會失敗。
-- 若需要允許刪除，可改為 ON DELETE SET NULL 並在 old_value 保留
-- 足夠的還原資訊。此為待決事項，先維持企劃書原樣。


-- ============================================================
-- 7. 外鍵索引
-- ============================================================
-- Postgres 不會自動為外鍵欄位建索引。企劃書 5 節的
-- GET /api/hotels/:id/assessments 需要走
-- hotel → space_photos → hotspots → assessments 四層 join，
-- 沒有這些索引每一層都會是 seq scan。

CREATE INDEX idx_space_photos_hotel   ON space_photos (hotel_id);
CREATE INDEX idx_hotspots_photo       ON hotspots (photo_id);
CREATE INDEX idx_assessments_hotspot  ON assessments (hotspot_id);
CREATE INDEX idx_users_hotel          ON users (hotel_id);
CREATE INDEX idx_audit_log_assessment ON audit_log (assessment_id);

-- 顧客端列表只會撈到已同意公開的飯店（企劃書 7 節），故加部分索引
CREATE INDEX idx_hotels_pdpa_consent ON hotels (id) WHERE pdpa_consent = TRUE;


-- ============================================================
-- 8. 建表後的檢查
-- ============================================================
-- 確認六張表都建起來了（預期回傳 6 筆）：
--
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN ('hotels','users','space_photos','hotspots','assessments','audit_log')
-- ORDER BY table_name;
--
-- 確認 hotspots 的 CHECK 約束名稱符合下一份 migration 的預期
-- （預期看到 hotspots_feature_type_check）：
--
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
-- WHERE conrelid = 'hotspots'::regclass AND contype = 'c';
