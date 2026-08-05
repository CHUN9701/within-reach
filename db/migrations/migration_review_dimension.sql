-- ============================================================
-- 審核維度：與資料來源正交的第二個維度
--
-- 對應 specs/001-trust-model-accountability/
--   data-model.md 第 2、7 節；tasks.md T003 與 T005
--
-- 執行順序：在 rls_and_public_views.sql 之後。本檔會重建
-- public_assessments，而該 view 由那份建立。
--
-- ⚠️ 本檔不需要資料回填。所有新欄位的預設值都對應「現況」的正確語意：
-- 既有列確實未經平台審核，review_status 預設 unreviewed 就是事實。
-- ============================================================


-- ============================================================
-- 1. assessments 新增審核欄位
-- ============================================================
--
-- 為什麼審核狀態不與 source 合併為單一欄位：
--
-- 兩者正交。飯店已確認的資料可能未審核，系統偵測的資料也可能經審核。
-- 合併成一個列舉（hotel_confirmed_reviewed 之類）在狀態增加時呈組合爆炸，
-- 而且無法分別查詢「所有未審核的」。規格明訂 MUST NOT 混為單一欄位。

ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'unreviewed',
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS review_scope_version TEXT;


-- CHECK 刻意具名。
--
-- migration_add_accessibility_friendliness_score.sql 第 1 節記錄過一次教訓：
-- 匿名 inline 約束由 Postgres 自動命名，日後要 DROP CONSTRAINT 時得先去
-- pg_constraint 反查，而那個名字在不同版本／不同建表路徑下不保證一致。
-- 這個欄位日後若要擴充值域（例如加入送審中的狀態），具名可以直接改。

ALTER TABLE assessments
  DROP CONSTRAINT IF EXISTS assessments_review_status_check;

ALTER TABLE assessments
  ADD CONSTRAINT assessments_review_status_check
  CHECK (review_status IN ('unreviewed', 'reviewed'));


-- 為什麼沒有 rejected：
--
-- 退回不是一種留存的狀態，而是一次還原動作。被退回的值會移出 assessments
-- （還原至上一個已審核值，或清空），退回紀錄與理由存在 audit_log。
--
-- 若把 rejected 存在 assessments 上，等於在顧客可見的表上保留一筆已知有
-- 瑕疵的資料，只靠查詢條件避免它被讀到——那是遲早會出事的設計。
-- FR-023 也明訂審核未通過的資料 MUST NOT 以未通過的狀態呈現給顧客。


COMMENT ON COLUMN assessments.review_status IS
  '平台審核狀態，與 source（資料來源）正交。unreviewed 不表示資料有問題，只表示平台尚未查核（FR-022）';

COMMENT ON COLUMN assessments.reviewed_by IS
  '審核者。屬個資，MUST NOT 進入任何 public_* view';

COMMENT ON COLUMN assessments.review_scope_version IS
  '審核當時適用的範圍版本，對應 api/src/lib/review-scope.ts。這是責任邊界的依據：範圍日後變動時，既有審核紀錄的責任範圍必須維持為當時的範圍';


-- ⚠️ reviewed_by 的外鍵刻意不指定 ON DELETE，與同表的 confirmed_by 一致
-- （等同 NO ACTION：有審核紀錄的使用者無法被刪除）。
--
-- 這在 PDPA 的刪除權與稽核保留之間有張力，且 users.id 對 auth.users 是
-- ON DELETE CASCADE，意味著刪除 Auth 帳號的串連會被這裡擋下。
--
-- 本檔不自行決定該張力如何解，理由是它屬責任歸屬與法遵，憲章明訂 agent
-- MUST NOT 自行決定。此處先與既有的 confirmed_by 保持一致，不引入第二種
-- 政策。待 T032 的 audit_log trigger 落地後，審核者身分會同時存在於不可
-- 刪除的稽核紀錄中，屆時本欄改為 ON DELETE SET NULL 才不會真的失去追溯。


-- ============================================================
-- 2. 重建 public_assessments（T005）
-- ============================================================
--
-- ⚠️ MUST 逐欄列出，MUST NOT 使用 SELECT *。
--
-- 兩個理由，都不是風格問題：
--
-- (a) SELECT * 會把 confirmed_by 一併外洩。RLS 是 row-level，擋不了欄位；
--     欄位隔離完全依靠這個 view（憲章原則 II）。
--
-- (b) Postgres 在建立 view 時就把 * 展開成固定欄位清單並凍結。之後
--     assessments 加欄位，view 不會自動帶出——看起來像沒事，實際上是
--     新欄位永遠到不了顧客端。這正是 assessment_results_with_tier 已經
--     踩到的坑（見 db/migrations/README.md「View 的維護陷阱」）。
--
-- CREATE OR REPLACE VIEW 只允許在既有欄位清單「之後」追加欄位，既有欄位的
-- 名稱與型別不得變動。以下三個新欄位都排在最後，因此可以 REPLACE 而不必
-- DROP——後者會連帶失去既有的 GRANT。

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
  a.regulation_tier_id,
  -- 審核維度（FR-013、FR-021）
  a.review_status,
  a.reviewed_at,
  a.review_scope_version
  -- 刻意排除：
  --   confirmed_by  是哪一位員工確認的，屬個資
  --   reviewed_by   是哪一位員工審核的，同屬個資
FROM assessments a
JOIN hotspots hs ON hs.id = a.hotspot_id
JOIN space_photos sp ON sp.id = hs.photo_id
JOIN hotels h ON h.id = sp.hotel_id
WHERE h.pdpa_consent = TRUE;

COMMENT ON VIEW public_assessments IS
  '顧客端專用。排除 confirmed_by 與 reviewed_by（皆為個資）。source 必須保留（企劃書 3.2.1 節）。帶出 review_status / reviewed_at / review_scope_version 以滿足 FR-013 與 FR-021';
