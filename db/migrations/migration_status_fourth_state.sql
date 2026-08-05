-- ============================================================
-- 判定狀態擴充為四態：新增「超出參考範圍」
--
-- 對應 specs/001-trust-model-accountability/
--   data-model.md 第 2（status 擴充）、3 節；tasks.md T004
--
-- 第四態的意義是區分「不便」與「無法通行」。門檻參考值 80cm、實際 78cm
-- 與實際 60cm，在三態下都只是「建議留意」，但對輪椅使用者而言前者是不便、
-- 後者是過不去。
--
-- ⚠️ 本檔不需要資料回填：beyond_reference 是新增值，既有列的三態全部維持
-- 有效；attention_min / attention_max 預設 NULL 等同不啟用第四態，
-- 行為與現況完全相同。
-- ============================================================


-- ============================================================
-- 1. assessments.status 擴充第四態
-- ============================================================
--
-- ⚠️⚠️ 識別名稱為 beyond_reference。
-- MUST NOT 使用 not_met，或任何帶「不符合／不合格」語意的字。
--
-- 這不是命名潔癖。憲章原則 I 禁止平台做出合格與否的判定，而 not_met
-- 正是那種判定的名字。內部命名會塑造思考方式，也遲早會洩漏到介面上——
-- 錯誤訊息、API 回應、log、前端的 class 名稱都是出口。
-- T019 的部署後驗收會實測 bundle 裡搜不到 not_met。
--
-- 顯示措辭「超出參考範圍」由前端的 STATUS_DISPLAY 決定（M 的領域），
-- 資料庫只存識別名稱。

-- base_schema.sql 的 CHECK 是匿名 inline 約束，Postgres 依
-- <表>_<欄>_check 自動命名。先 DROP 再以具名約束重建，作法與
-- migration_add_accessibility_friendliness_score.sql 第 1 節擴充
-- measurement_type 時相同。

ALTER TABLE assessments
  DROP CONSTRAINT IF EXISTS assessments_status_check;

ALTER TABLE assessments
  ADD CONSTRAINT assessments_status_check
  CHECK (status IN ('pass', 'attention', 'beyond_reference', 'pending_review'));

COMMENT ON COLUMN assessments.status IS
  '四態判定。pass 符合參考門檻／attention 建議留意／beyond_reference 超出參考範圍／pending_review 尚未判定。判定邏輯只存在後端一處（api/src/lib/judge.ts），前端使用 API 回傳值';


-- ============================================================
-- 2. regulation_standards 新增留意區間的界線
-- ============================================================
--
-- 為什麼界線由每個項目各自定義，而非統一的偏離百分比：
--
-- 偏離百分比與實際影響不成比例。門檻參考值 0.5cm、實際 2cm 是 300% 超出；
-- 門寬參考值 80cm、實際 78cm 僅 2.5% 不足。但對輪椅使用者而言，後者同樣
-- 可能無法通行。統一百分比會同時過度標示前者、忽略後者——兩個方向都錯。

ALTER TABLE regulation_standards
  ADD COLUMN IF NOT EXISTS attention_min NUMERIC DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS attention_max NUMERIC DEFAULT NULL;

COMMENT ON COLUMN regulation_standards.attention_min IS
  '留意區間下界（適用 measurement_type = min 的項目）。NULL 表示該項目不啟用第四態，判定退回三態行為';

COMMENT ON COLUMN regulation_standards.attention_max IS
  '留意區間上界（適用 measurement_type = max 的項目）。NULL 表示該項目不啟用第四態，判定退回三態行為';


-- ============================================================
-- 3. 界線值本身刻意不在此填入
-- ============================================================
--
-- ⚠️⚠️ MUST NOT 自行編造界線值。
--
-- 「多少算超出參考範圍」是對可及性的專業判斷，與法規門檻值屬同一類外部
-- 工作，需要法務或無障礙專業顧問提供依據。規格明訂不得自行編造，憲章
-- 開發流程也明訂 agent MUST NOT 自行決定法規數值。
--
-- 首階段取得依據後，只需對「影響能否通行」的四個項目填值：
--   門淨寬、門檻高度、迴轉半徑、坡道坡度
--
-- 其餘 46 項維持 NULL。床鋪面高度、衣桿高度、寫字檯高度超出參考值屬於
-- 不便而非無法使用，在那些項目上加第四態只會製造雜訊，保護不到任何人。
--
-- 在填入之前，系統的正確行為是「退回三態」——不是報錯、不是停擺，也不是
-- 猜一個值。api/src/lib/judge.ts 已實作此行為並有斷言覆蓋。
--
-- 建議與法規門檻值的核對合併為同一次委外，兩者是同一批人做的同一類工作。


-- ============================================================
-- 4. 一致性約束刻意不在資料庫層施加
-- ============================================================
--
-- 「attention_min 必須小於 min_value」這條規則沒有寫成 CHECK。
--
-- 理由：min_value 與 attention_min 同表同列，CHECK 寫得出來，但一旦寫死，
-- 日後填入界線值時若順序上先填了界線、後改門檻，會被約束擋住而必須拆成
-- 多步驟——而這類資料是人工分批填入的。
--
-- 改由 api/src/lib/judge.ts 的 assertConsistentBounds() 在判定時檢查，
-- 不一致時拋 500 並指明哪一個項目。那是「明確報錯而非靜默算出錯誤結果」，
-- 與級距查不到時的處理一致（憲章原則 V）。
