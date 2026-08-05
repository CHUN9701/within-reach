/**
 * 連線的 SSL 設定，供 api/scripts/ 下的所有腳本共用。
 *
 * Supabase 要求 TLS；本機的純 PostgreSQL 預設沒有編譯 SSL 支援，硬開會拿到
 * 「The server does not support SSL connections」而完全連不上。
 *
 * 抽成共用模組而不是各檔複製一行，是因為這條規則**分歧過一次**：
 * api/src/db.ts 早就有 localhost 判斷，但 scripts/ 下的七個檔案全部寫死
 * ssl: { rejectUnauthorized: false }。結果同一個 DATABASE_URL 在 API 通、
 * 在腳本不通，而錯誤訊息（伺服器不支援 SSL）看起來像資料庫壞了，
 * 不像腳本設定錯了。
 *
 * ⚠️ 判斷條件刻意與 api/src/db.ts 保持字面一致。改這裡就要改那裡。
 */

export function isLocalConnection(connectionString) {
  return /localhost|127\.0\.0\.1/.test(connectionString ?? '')
}

/**
 * 回傳可直接展開進 pg.Client / pg.Pool 設定的 ssl 值。
 *
 * 本機回 undefined（不啟用 SSL）；其餘回 { rejectUnauthorized: false }，
 * 維持 scripts/ 既有行為——這些是維運腳本，連的是自家 Supabase，
 * 憑證鏈驗證放寬換取在各種環境下都能跑。
 *
 * ⚠️ api/src/db.ts 用的是 rejectUnauthorized: true。那是正式服務路徑，
 * 標準較嚴是刻意的，不是不一致。
 */
export function sslFor(connectionString) {
  return isLocalConnection(connectionString)
    ? undefined
    : { rejectUnauthorized: false }
}
