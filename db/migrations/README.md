# 資料庫 Migration

對應開發企劃書第 3 節（資料庫設計）。目標平台為 Supabase PostgreSQL。

## 執行狀態

全部檔案已在 **PostgreSQL 17.10** 上依序完整跑過，全部零錯誤
（`psql -v ON_ERROR_STOP=1`）。2026-08-03 於 macOS 本機（Postgres.app 17.10，
埠 5433）重跑一次確認，筆數與下表一致。

> **⚠️ 這份紀錄原本只涵蓋四份 migration，且寫於 `d3ea536`（users 改為參照
> `auth.users`）之前。** 那個 commit 之後 `base_schema.sql` 會參照 `auth.users`，
> 於是在純 PostgreSQL 上**單獨跑第 0 份就會失敗**：
>
> ```
> ERROR: schema "auth" does not exist
> ```
>
> 所以本機必須先跑 `db/local/auth_stub.sql`。順序見下節，已更新。

驗證結果：

| 檢查項目 | 結果 |
| --- | --- |
| 六張基礎表 + 6 個索引 | 建立成功 |
| `regulation_standards` seed | 42 筆，加後續補的 3 筆與評分項目 1 筆，共 46 筆 |
| `feature_catalog` | 38 筆（37 + 整體評分項目 1 筆） |
| `measurement_type` CHECK 擴充後既有資料 | 完好（`min` 12 筆、`compound` 7 筆都保住） |
| `hotspots.feature_type` | CHECK 已移除，`hotspots_feature_type_fkey` 外鍵已建立 |
| `assessments` 新欄位 | `score_percent` / `regulation_tier_id` 已加入 |
| `assessment_results_with_tier` view | 建立成功，17 個欄位 |

級距交界值行為也以示範級距（0-30 / 30-60 / 60-100）實測確認：

| 分數 | 現行查詢（`min_percent <= score`，取最高組） | 原本的 `BETWEEN` 寫法 |
| --- | --- | --- |
| 30 | 部分符合 | 不符合 ❌ |
| 60 | 符合 | 部分符合 ❌ |

原本的寫法在分數 30 與 60 各會命中 2 組級距，`ORDER BY tier_order` 遞增
就取到較低那組。

**⚠️ 尚未在 Supabase 上跑過。** 本機驗證用的是純 PostgreSQL，沒有
`auth` schema，所以下列項目仍未驗證：
- `users` 表與 `auth.users` 的關聯（見待決事項 5）
- 任何 RLS policy 與 `auth.uid()` 的行為
- Supabase Storage 相關設定

## 執行順序

檔名沒有加數字前綴（因為幾份檔案的註解裡互相以原始檔名交叉引用，
改名會讓那些引用失效）。順序以本文件為準：

| # | 檔案 | 內容 |
| --- | --- | --- |
| 0 | `db/local/auth_stub.sql` | **本機才需要。**建 `auth` schema、`auth.users` 表與 `auth.uid()`。Supabase 上這些原生就有，跳過此份 |
| 1 | `base_schema.sql` | 企劃書 3.1 節的六張基礎表 + 外鍵索引 |
| 2 | `regulation_standards_schema_and_seed.sql` | 建 `regulation_standards` 法規門檻主表 + 42 筆 seed data。自我完備，不依賴基礎表 |
| 3 | `migration_feature_type_to_fk.sql` | 建 `feature_catalog`，補 3 筆規範列，`hotspots.feature_type` 由 CHECK 改為外鍵 |
| 4 | `migration_add_accessibility_friendliness_score.sql` | 建 `regulation_standard_tiers` 級距表，新增整體評分項目，`assessments` 加 `score_percent` / `regulation_tier_id`，建 `assessment_results_with_tier` view |
| 5 | `rls_and_public_views.sql` | 開啟 RLS、建立 policy 與 `public_*` 顧客端公開 view。**用到 `auth.uid()`，所以必須排在第 0 份之後** |
| 6 | `db/local/seed_dev.sql` | 開發用示範資料（3 間飯店 / 4 張照片 / 6 個熱點 / 6 筆評估）。非必要，但沒有它前端 API 模式會是空的 |

相依關係（這是順序的唯一理由，不是重要性排序）：

- 第 0 份最先：第 1 份的 `users.id` 參照 `auth.users(id)`，第 5 份的 policy 呼叫
  `auth.uid()`。純 PostgreSQL 沒有 `auth` schema，缺這份會直接報
  `schema "auth" does not exist`。
- 第 1 份在第 3、4 份之前：第 3 份要 `ALTER TABLE hotspots`、第 4 份要
  `ALTER TABLE assessments`，兩張表都由第 1 份建立。
- 第 2 份自我完備，放在第 1 份之後只是為了讓第 3 份能接著跑。

**跑到一半失敗就重建資料庫，不要接著補。** psql 是逐句 commit（這些檔案沒有包在
單一交易裡），失敗時前面的物件已經留在庫裡，再跑一次只會得到
`relation "hotels" already exists` 這種掩蓋原始錯誤的訊息：

```bash
dropdb  -h localhost -p 5433 -U postgres hotel_safety_dev
createdb -h localhost -p 5433 -U postgres hotel_safety_dev
```

`base_schema.sql` 的建表順序與企劃書 3.1 節不同：企劃書是照概念重要性
排的，`space_photos.uploaded_by` 參照 `users(id)` 但 `users` 寫在後面，
照抄會報錯。已改為相依性順序 `hotels → users → space_photos → hotspots
→ assessments → audit_log`，欄位定義則刻意與企劃書保持一致。

日後若導入 Supabase CLI（`supabase/migrations/<timestamp>_name.sql`），
再一併改名並更新檔案內的交叉引用。

## 已知待決事項

以下都尚未定案，動 API 之前需要團隊確認：

1. **級距實際數值** — 第 3 份的第 4 節只有示範資料且維持註解狀態。
   填值時必須滿足：最低組 `min_percent` 為 0、各組連續不留空隙
   （查詢只比對 `min_percent`，見該檔第 5 節）。
2. **`score_percent` 由誰產生** — AI 推估或人工評分？這決定顧客端能不能
   顯示 `tier_label`。企劃書 1.1 節明訂系統不對外宣稱提供無障礙認證、
   1.3 節明訂顧客端呈現三層信任狀態「而非絕對合格／不合格」，若分數
   來自 AI，直接顯示「符合」會牴觸該原則。
3. **法規門檻值尚未經法務核對** — `regulation_standards.verified_by_legal`
   預設為 `FALSE`，企劃書 11.2 節列為上線前必須處理的風險事項。對外顯示
   任何門檻值之前，該欄位應全部為 `TRUE`。
4. **整館級分數的歸屬** — `accessibility_friendliness_score` 目前寫在
   `feature_catalog`，而 `hotspots.feature_type` 外鍵指向那裡，意味著這個
   分數會以「某張照片上的某個座標點」的形式存在。但它本質上是整館級指標
   （該 feature 自己標註為不綁定 `space_type`），要存這筆分數得先造一個
   假 hotspot。可能該獨立成 `hotel_scores` 表。
5. **`users` 表與 Supabase Auth 的關係** — 這是最優先要決定的一項。
   `base_schema.sql` 目前照企劃書原樣讓 `users.id` 用
   `DEFAULT gen_random_uuid()` 自行產生，但企劃書 2.1 節決定使用
   Supabase Auth，而 Auth 自己管一張 `auth.users`。兩組 UUID 不相干的
   後果是 **RLS policy 裡的 `auth.uid()` 永遠不會等於 `public.users.id`，
   所有依使用者身分做的 RLS 都會失效**（條件永遠不成立，查詢一律回 0 筆）。
   Supabase 標準做法是 `id UUID PRIMARY KEY REFERENCES auth.users(id)`，
   對應的 DDL 已寫在 `base_schema.sql` 第 2 節的註解裡。
6. **`assessments` 缺 `created_at`、`updated_at` 不會自動更新** — 兩者都
   維持企劃書原樣未實作，建議的 DDL 與 trigger 寫在 `base_schema.sql`
   第 5 節註解。沒有 `created_at` 會讓「取某 hotspot 最新評估」的查詢
   不可靠。
7. **`audit_log` 會擋住刪除** — `assessment_id` 的外鍵沒指定 `ON DELETE`，
   等同 `NO ACTION`。這對稽核用途是對的，但會讓 `space_photos` /
   `hotspots` 的 `ON DELETE CASCADE` 在有稽核紀錄時整串失敗。詳見
   `base_schema.sql` 第 6 節註解。

## 欄位權限注意事項

企劃書 7 節要求 `viewer`（一般顧客）看不到 `hotspots.ai_estimated_value`
與 `ai_confidence`。**RLS 無法達成這件事**——RLS 是 row-level，不能隱藏
欄位。若顧客端直接以 anon key 查表，這兩個欄位會一併回傳，牴觸企劃書
3.2.2 節「AI 估算值絕不直接顯示為事實給顧客」。

作法：顧客端只讀 column 受限的 view，並 `REVOKE` `anon` / `authenticated`
對底層表的權限；RLS 負責 row 篩選（飯店範圍、`pdpa_consent`），view 負責
column 篩選。

## View 的維護陷阱

`assessment_results_with_tier` 使用 `a.*`，但 Postgres 在建立 view 時就把
`*` 展開成固定欄位清單並凍結。**日後 `assessments` 加欄位，這個 view 不會
自動帶出新欄位**，必須重跑 `CREATE OR REPLACE VIEW`。
