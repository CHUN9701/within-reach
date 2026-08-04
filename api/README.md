# API

Express 5 + TypeScript。對應開發企劃書第 5 節。

## 執行

```bash
cd api
npm install
cp .env.example .env    # 本機預設值已可直接用
npm run dev             # http://localhost:3001（--watch 自動重啟）
npm start               # 不重啟
npm run typecheck
```

前端（5173）與 API（3001）是獨立行程，可同時執行。

**不需要 build 步驟** —— Node 24 原生執行 TypeScript（type stripping）。
但那個模式**不支援** constructor parameter property、`enum`、`namespace`，
用了會拋 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`。`tsc --noEmit` 抓不到這類問題，
它只檢查型別，所以改完仍要實際啟動一次。

## 資料庫

本機接 PostgreSQL 17.10（埠 5433），正式環境接 Supabase。兩者都是真正的
PostgreSQL，**只需要換 `DATABASE_URL`**，程式碼不必改動。

前置：資料庫要先依序跑過七份 SQL —— **`db/local/auth_stub.sql` 必須最先**
（純 PostgreSQL 沒有 `auth` schema，而 `base_schema.sql` 會參照 `auth.users`），
接著 `db/migrations/` 的五份，最後 `db/local/seed_dev.sql`。
完整順序與相依理由見 `db/migrations/README.md`。

本機用 Postgres.app（macOS 13 上 Homebrew 已無 bottle，會從原始碼編譯）：

```bash
PGBIN=/Applications/Postgres.app/Contents/Versions/17/bin
"$PGBIN/pg_ctl" -D "$HOME/Library/Application Support/Postgres/var-17" start
```

資料目錄的 `postgresql.conf` 已把 `port` 改為 5433，對上 `.env.example`。

## 端點

| 方法 | 路徑 | 角色 |
| --- | --- | --- |
| `GET` | `/health` | — |
| `GET` | `/api/hotels` | anon |
| `GET` | `/api/hotels/:id` | anon |
| `GET` | `/api/hotels/:id/assessments` | anon |
| `GET` | `/api/assessments/:id` | anon |
| `GET` | `/api/regulation-standards/:itemCode/tiers` | anon |
| `POST` | `/api/assessments/:id/score` | authenticated |

## 三個不可違反的規則

**1. 顧客端一律查 `public_*` view，絕不查底層表。**
那些 view 排除了 `ai_estimated_value` 與 `ai_confidence`（企劃書 3.2.2 節：
AI 估算值絕不直接顯示為事實給顧客；7 節：viewer 看不到內部原始數字）。
RLS 是 row-level，**無法**隱藏欄位 —— 欄位隔離完全靠 view。

**2. 一律用 `withRole()` 切換角色。**
API 以資料庫擁有者連線，而**擁有者會繞過 RLS**。若不切換角色，所有 policy
與 `REVOKE` 都不會生效，且不會報錯，只是資料多露出來。

`withRole` 用 `SET LOCAL ROLE`（作用域為交易），不是 `SET` —— 後者會讓角色
殘留在連線上，下一個借到同一條連線的請求會沿用錯誤身分。

**3. `source` 必須回傳。**
企劃書 3.2.1 節：前端要依此決定視覺樣式，不可省略。少了它顧客會看到沒有
信任標示的數值。

## tier 判定

級距查詢**只比對 `min_percent`** 並取 `tier_order` 最高組，不用 `BETWEEN`：

```sql
WHERE regulation_item_code = $1 AND min_percent <= $2
ORDER BY tier_order DESC LIMIT 1
```

`BETWEEN` 兩端都含，級距連續時交界值會同時命中兩組，取到較低那組 ——
60 分會判成「部分符合」而非「符合」。實測對照見
`db/migrations/migration_add_accessibility_friendliness_score.sql` 第 5 節。

查不到級距時回 500 並中止交易，**不讓 `regulation_tier_id` 靜默寫成 NULL** ——
前端把 NULL 解讀為「尚未評分」，混進系統錯誤就分不出誠實表態與程式壞了。

## ⚠️ 正式環境前必須處理

**目前 `user_id` 由呼叫端傳入**，這只適用本機開發 —— 等於任何人都能宣稱
自己是任何使用者。上 Supabase 時要改成從 `Authorization` header 取 JWT、
驗證簽章、由 claims 取 `sub`。詳見 `src/db.ts` 結尾的 TODO。
