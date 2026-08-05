/**
 * SQL 檔案執行器 —— 取代 psql -v ON_ERROR_STOP=1。
 *
 * 這台開發機沒有 psql（沒有 PostgreSQL client、沒有 Docker、沒有 pgAdmin），
 * 而 repo 已經有 pg 相依，用它就不必再裝一套 PostgreSQL。Mac 那台也能共用。
 *
 * 執行：
 *   node --env-file=.env scripts/run-sql.mjs ../db/migrations/xxx.sql
 *   node --env-file=.env scripts/run-sql.mjs --dry-run ../db/xxx.sql   只印不跑
 *
 * 行為：
 *   - 整份檔案在**一個交易**內執行，任何錯誤即 ROLLBACK，等同 ON_ERROR_STOP
 *   - 印出 RAISE NOTICE 的內容（斷言腳本靠它回報 ✓）
 *   - 檔案自己有 BEGIN/COMMIT/ROLLBACK 時不再外包交易，交由檔案控制
 *
 * ⚠️ 不支援 psql 的反斜線指令（\echo、\set…）。rls_test.sql 用了 \echo，
 *    那份請用 run-psql-script.mjs 或直接在 Supabase SQL Editor 執行。
 */
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const file = args.find((a) => !a.startsWith('--'))

if (!file) {
  console.error('用法：node --env-file=.env scripts/run-sql.mjs [--dry-run] <檔案.sql>')
  process.exit(1)
}

const path = resolve(process.cwd(), file)
const sql = readFileSync(path, 'utf8')

// psql 專用的反斜線指令這支跑不了，先擋下來而不是讓它拋出難懂的語法錯誤
const backslash = sql.split(/\r?\n/).filter((l) => /^\s*\\[a-z]/i.test(l))
if (backslash.length > 0) {
  console.error(`❌ 這份檔案含 ${backslash.length} 行 psql 反斜線指令（例：${backslash[0].trim()}）`)
  console.error('   本執行器只送純 SQL。請改用 Supabase SQL Editor，或把 \\echo 換成 RAISE NOTICE。')
  process.exit(1)
}

console.log(`檔案：${path}`)
console.log(`大小：${sql.length} 字元、${sql.split(/\r?\n/).length} 行`)

if (dryRun) {
  console.log('\n--dry-run，不執行。前 20 行：\n')
  console.log(sql.split(/\r?\n/).slice(0, 20).join('\n'))
  process.exit(0)
}

// 檔案自己管交易時不要再包一層——巢狀 BEGIN 會被 Postgres 警告並忽略，
// 而那份檔案結尾的 ROLLBACK 會把我們的外層交易也一起回捲，造成誤判
const selfManaged = /^\s*BEGIN\s*;/im.test(sql)
console.log(`交易：${selfManaged ? '由檔案自行控制' : '由本執行器包一層，失敗即 ROLLBACK'}`)

// Supabase 要求 TLS；本機的純 PostgreSQL 預設沒有編譯 SSL 支援，硬開會拿到
// 「The server does not support SSL connections」而連不上。判斷方式與
// api/src/db.ts 一致（以連線字串是否指向 localhost 為準），兩處刻意保持同樣
// 的規則——不一致的話，同一個 DATABASE_URL 會在 API 通、在腳本不通。
const connectionString = process.env.DATABASE_URL
const isLocal = /localhost|127\.0\.0\.1/.test(connectionString ?? '')

const client = new pg.Client({
  connectionString,
  ssl: isLocal ? undefined : { rejectUnauthorized: false },
})

// RAISE NOTICE 要接起來印，否則斷言腳本的 ✓ 全部看不到
client.on('notice', (msg) => console.log(`  ${msg.message}`))

const started = Date.now()
try {
  await client.connect()
  if (!selfManaged) await client.query('BEGIN')
  await client.query(sql)
  if (!selfManaged) await client.query('COMMIT')
  console.log(`\n✅ 執行成功（${Date.now() - started} ms）`)
} catch (err) {
  if (!selfManaged) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('\n已 ROLLBACK，資料庫未變更。')
  }
  console.error(`❌ ${err.message}`)
  if (err.position) {
    // 把字元位置換算成行號，否則只給 position 很難找
    const upto = sql.slice(0, Number(err.position))
    const line = upto.split(/\r?\n/).length
    console.error(`   位置：第 ${line} 行`)
  }
  if (err.hint) console.error(`   提示：${err.hint}`)
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
