import pg from 'pg'

/**
 * 資料庫連線。
 *
 * 本機開發連 PostgreSQL 17.10（埠 5433），正式環境連 Supabase ——
 * 兩者都是真正的 PostgreSQL，只需要換 DATABASE_URL。
 */
const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error(
    'DATABASE_URL 未設定。複製 api/.env.example 為 api/.env 後填入連線字串。',
  )
}

export const pool = new pg.Pool({
  connectionString,
  // Supabase 要求 TLS；本機不需要。以連線字串是否指向 localhost 判斷。
  ssl: /localhost|127\.0\.0\.1/.test(connectionString)
    ? undefined
    : { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: 30_000,
})

/**
 * Supabase 的三個內建角色。
 * 本機由 db/local/auth_stub.sql 建立同名角色，行為對齊。
 */
/**
 * 連線池的 error 事件必須處理。
 *
 * 閒置連線被資料庫端切斷時（Supabase 的連線池、網路中斷、資料庫重啟）
 * pg 會在 pool 上發出 error。Node 對未處理的 'error' 事件的預設行為是
 * 直接讓行程崩潰——線上就是無預警重啟。
 */
pool.on('error', (err) => {
  console.error('[api] 連線池錯誤（閒置連線可能被切斷）:', err.message)
})

export type DbRole = 'anon' | 'authenticated' | 'service_role'

/** 允許的角色白名單。withRole 會把角色名組進 SQL，必須在執行期也擋一次 */
const ALLOWED_ROLES: readonly DbRole[] = ['anon', 'authenticated', 'service_role']

/**
 * 以指定角色執行查詢。
 *
 * 為什麼需要這個：API 是以資料庫擁有者身分連線的，而**擁有者會繞過 RLS**。
 * 若不切換角色，顧客端端點就等於以最高權限查詢——第 10 節的 REVOKE 與
 * 所有 RLS policy 全都不會生效，而且不會報錯，只是資料多露出來。
 *
 * SET LOCAL 的作用域是當前交易，交易結束自動還原，不會污染連線池裡的
 * 其他請求。這一點很重要：若用 SET（非 LOCAL），角色會殘留在該連線上，
 * 下一個借到同一條連線的請求會沿用錯誤的身分。
 *
 * 額外的好處是這讓 API 真的受到與瀏覽器直連相同的限制，所以
 * db/local/rls_test.sql 驗證過的行為在 API 層同樣成立。
 */
export async function withRole<T>(
  role: DbRole,
  fn: (query: QueryFn) => Promise<T>,
  /** authenticated 時要模擬的使用者 id，供 auth.uid() 取用 */
  userId?: string,
): Promise<T> {
  /*
   * 角色名會被組進 SQL 字串（SET LOCAL ROLE 不接受參數化），所以必須在
   * 執行期也驗證一次。只靠 TypeScript 的 union type 不夠——那只在編譯期
   * 生效，若日後有 JS 呼叫端或型別被放寬，就成了注入點。
   */
  if (!ALLOWED_ROLES.includes(role)) {
    throw new Error(`不允許的資料庫角色: ${role}`)
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SET LOCAL ROLE ${role}`)

    if (userId) {
      // 本機：auth.uid() 讀這個 session 變數（見 db/local/auth_stub.sql）。
      // 正式環境：Supabase 由 JWT 提供，這一行應改為不需要——見下方 TODO。
      await client.query('SELECT set_config($1, $2, true)', [
        'request.jwt.claim.sub',
        userId,
      ])
    }

    const result = await fn((sql, params) => client.query(sql, params))
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export type QueryFn = (
  sql: string,
  params?: unknown[],
) => Promise<pg.QueryResult>

/**
 * TODO 正式環境的身分來源
 *
 * 目前 userId 是由呼叫端傳入的，這在本機開發沒問題，但**正式環境絕對不能
 * 這樣**——那等於任何人都能宣稱自己是任何使用者。
 *
 * 上 Supabase 時要改成：從 Authorization header 取 JWT、驗證簽章、從
 * claims 取 sub。驗證必須在後端做，不可信任前端傳來的 id。
 * 這一步等 Supabase 專案建立、拿到 JWT secret 之後才能做。
 */
