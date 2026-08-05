# 資料庫 Migration

對應開發企劃書第 3 節（資料庫設計）。目標平台為 Supabase PostgreSQL。

## 執行狀態

五份檔案已在 **PostgreSQL 17.10** 上依序完整跑過，全部零錯誤
（`psql -v ON_ERROR_STOP=1`）。驗證結果：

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

## Supabase 上的執行狀態

五份已在 Supabase 專案上實際執行，`db/local/rls_test.sql` 跑過並全數通過。
所以下列原本「從未驗證」的項目，現在都已在真實的 `auth` schema 下跑過：

- `users` 表與 `auth.users` 的關聯
- RLS policy 與 `auth.uid()` 的行為

**⚠️ 但「通過」的強度有限，別把它當成已充分驗證。** 當時那份
`rls_test.sql` 的預期寫在 `\echo` 註解裡由人眼比對，且失敗分支只
`RAISE NOTICE`——**它在多數失敗情況下不會讓腳本失敗**。事後確實在裡面找到
一個寫錯三個月沒被發現的預期（測試 4：以為飯店 B 的管理員只看得到自己的
照片，實際是兩張，因為 permissive policy 之間是 OR 而 `select_public`
沒有 `TO` 子句）。

腳本已改為 `expect_count()` 斷言、失敗即中止，並已對這個 Supabase 專案
（PostgreSQL 17.6）實際執行，**12 個斷言全數通過**：

```bash
cd api && node --env-file=.env scripts/run-sql.mjs ../db/local/rls_test.sql
```

`\echo` 已全部改為 `RAISE NOTICE`，所以不需要 psql —— 這台開發機沒有
PostgreSQL client，`run-sql.mjs` 用 repo 既有的 `pg` 相依執行，Mac 也能共用。
腳本全程在單一交易內並以 `ROLLBACK` 結束，不留測試資料，**可以放進 CI**。

### 為什麼還做了一次反向驗證

只確認「通過」不足以說明什麼——這整件事的起因就是一份無論如何都會通過的測試。
所以另外把 `admin B 可見照片` 的預期故意改成 1（正確答案是 2），腳本立即中止
並回 exit 1，訊息為「預期 1 筆，實際 2 筆」。

**斷言機制確實會失敗，這份測試才算數。** 日後修改這個腳本時請比照辦理。

仍未驗證：**Supabase Storage 相關設定**（`storage_path` 尚未接上簽章網址）。

## 執行順序

檔名沒有加數字前綴（因為幾份檔案的註解裡互相以原始檔名交叉引用，
改名會讓那些引用失效）。順序以本文件為準：

| # | 檔案 | 內容 |
| --- | --- | --- |
| 0 | `base_schema.sql` | 企劃書 3.1 節的六張基礎表 + 外鍵索引 |
| 1 | `regulation_standards_schema_and_seed.sql` | 建 `regulation_standards` 法規門檻主表 + 42 筆 seed data。自我完備，不依賴基礎表 |
| 2 | `migration_feature_type_to_fk.sql` | 建 `feature_catalog`，補 3 筆規範列，`hotspots.feature_type` 由 CHECK 改為外鍵 |
| 3 | `migration_add_accessibility_friendliness_score.sql` | 建 `regulation_standard_tiers` 級距表，新增整體評分項目，`assessments` 加 `score_percent` / `regulation_tier_id`，建 `assessment_results_with_tier` view |
| 4 | `rls_and_public_views.sql` | 六張表啟用 RLS、`REVOKE` anon/authenticated 對底層表的權限、建立 `public_hotels` / `public_space_photos` / `public_hotspots` / `public_assessments` 四個欄位受限 view |

本機開發另需執行 `db/local/` 的兩份（不屬於正式環境）：

| 順序 | 檔案 | 內容 |
| --- | --- | --- |
| **第 0 份之前** | `local/auth_stub.sql` | `auth.users` 與 `auth.uid()` 的替代實作。純 PostgreSQL 沒有 Supabase 的 `auth` schema |
| 第 4 份之後 | `local/seed_dev.sql` | 開發用資料 |

⚠️ **`auth_stub.sql` 必須在 `base_schema.sql` 之前跑，不是第 4 份之前。**
本文件原本寫「少了這份第 4 份會失敗」，那是 `users.id` 改為
`REFERENCES auth.users(id)` 之前的舊狀況。現在 `base_schema.sql` 第 68 行
就參照 `auth.users`，少了替身會在**第 0 份**就中止：

```
psql:db/migrations/base_schema.sql:68: ERROR:  schema "auth" does not exist
```

`auth_stub.sql` 檔頭自己列的順序才是對的。已於 2026-08-05 在 Windows +
PostgreSQL 17.10 上實測確認。

第 0 份必須在其餘四份之前：第 2 份要 `ALTER TABLE hotspots`、第 3 份要
`ALTER TABLE assessments`，兩張表都由第 0 份建立。第 1 份自我完備，
順序上放第 0 份之後只是為了讓第 2 份能接著跑。

### `rls_test.sql` 的隔離性（2026-08-05 已修正）

**原本的問題**：斷言是**絕對筆數**（「anon 可見飯店預期 1 筆」），而不是只數
自己建的測試資料。庫裡若已有 `seed_dev.sql` 的飯店，第一條斷言就必然失敗：

```
❌ 斷言失敗：anon 可見飯店 —— 預期 1 筆，實際 3 筆
```

那是測試的隔離性不足，不是 RLS 有問題——但從錯誤訊息完全看不出來。

**修法**：每條計數斷言都限定在測試自建的固定 UUID 上
（`WHERE id IN (...)`）。腳本仍在單一交易內並以 `ROLLBACK` 結束。

已在**含 `seed_dev.sql` 資料**的庫上實測，23 條斷言全數通過。
執行順序不再有限制，CI 的資料庫也不需要是乾淨的。

⚠️ 日後新增斷言時**務必比照加上 id 範圍**。一條沒加的絕對筆數斷言，
會讓整份腳本在有資料的環境下永遠失敗——而一個永遠失敗的測試，
和一個永遠通過的測試一樣，很快就會被忽略。

第 4 份必須**最後**跑：它 `REVOKE` 掉底層表的權限並建立 view，而 view 的
欄位清單依賴前面三份把欄位都加齊。先跑會少掉 `score_percent` 等欄位，
而且 Postgres 建立 view 時就把欄位清單凍結，之後不會自動補上。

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
