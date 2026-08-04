/**
 * 連線與 schema 現況檢查。
 *
 * 刻意不印出任何連線字串內容——只回報主機、埠與查詢結果。密碼、專案 ref
 * 都不輸出，因為這支的輸出常常會被貼進 issue 或對話。
 *
 * 執行：node --env-file=.env scripts/check-db.mjs
 */
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL 未設定。請確認 api/.env 存在且該值非空。')
  process.exit(1)
}

// 只取主機與埠用於顯示，其餘一律不印
const { hostname, port } = new URL(url)
console.log(`連線目標：${hostname}:${port}`)
if (port === '6543') {
  console.warn('⚠️ 這是 Transaction pooler，跑 migration 會出問題，請改用 5432 的 Session pooler')
}

const pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false } })

try {
  const { rows: [v] } = await pool.query('SELECT version() AS v, current_user AS u')
  console.log(`PostgreSQL：${v.v.split(',')[0]}`)
  console.log(`連線身分：${v.u}`)

  const { rows: tables } = await pool.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
  )
  console.log(`\n基礎表（${tables.length}）：${tables.map((t) => t.table_name).join('、')}`)

  const { rows: views } = await pool.query(
    `SELECT table_name FROM information_schema.views
      WHERE table_schema = 'public' ORDER BY table_name`,
  )
  console.log(`View（${views.length}）：${views.map((t) => t.table_name).join('、')}`)

  // 這幾項直接決定我接下來能做什麼，一次查完
  const checks = [
    ['assessments 有 created_at',
     `SELECT EXISTS(SELECT 1 FROM information_schema.columns
       WHERE table_name='assessments' AND column_name='created_at') AS r`],
    ['assessments 有 updated_at trigger',
     `SELECT EXISTS(SELECT 1 FROM information_schema.triggers
       WHERE event_object_table='assessments') AS r`],
    ['級距數值已填',
     `SELECT EXISTS(SELECT 1 FROM regulation_standard_tiers) AS r`],
    ['auth schema 存在（Supabase Auth）',
     `SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name='auth') AS r`],
    ['users.id 參照 auth.users',
     `SELECT EXISTS(
        SELECT 1 FROM information_schema.table_constraints tc
        JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = tc.constraint_name
        WHERE tc.table_name='users' AND tc.constraint_type='FOREIGN KEY'
          AND ccu.table_schema='auth') AS r`],
  ]

  console.log('')
  for (const [label, sql] of checks) {
    try {
      const { rows: [{ r }] } = await pool.query(sql)
      console.log(`${r ? '✅' : '❌'} ${label}`)
    } catch (err) {
      console.log(`⚠️  ${label} —— 查詢失敗：${err.message}`)
    }
  }

  const { rows: [{ c }] } = await pool.query(
    `SELECT count(*) FILTER (WHERE verified_by_legal) AS c FROM regulation_standards`,
  )
  const { rows: [{ t }] } = await pool.query('SELECT count(*) AS t FROM regulation_standards')
  console.log(`\n法規標準：${t} 筆，其中 verified_by_legal = TRUE 有 ${c} 筆`)
} catch (err) {
  console.error(`\n連線或查詢失敗：${err.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
