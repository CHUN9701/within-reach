/**
 * 進一步鑑別連線失敗的成因。
 *
 * 已知：pooler（postgres.<ref>@aws-1-...pooler.supabase.com:5432）回
 * password authentication failed，換過兩組密碼都一樣。
 *
 * 這支檢查三件事：
 *   1. DATABASE_URL 裡有沒有肉眼看不見的雜訊（空白、CR、引號、佔位符殘留）
 *   2. 直連（db.<ref>.supabase.co:5432，使用者 postgres）能不能過
 *   3. Transaction pooler 埠 6543 能不能過
 *
 * 直連通而 pooler 不通 → 租戶／使用者名稱問題，不是密碼。
 * 三者皆不通且都回 auth failed → 密碼確實不符。
 * 直連回 ENOTFOUND/ETIMEDOUT → 該專案沒有 IPv4 直連（要付費附加元件），
 *   這種情況無法用直連鑑別，但那本身不是錯誤。
 *
 * 不輸出密碼。
 */
import pg from 'pg'
import { readFileSync } from 'node:fs'

const line = readFileSync(new URL('../.env', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .find((l) => /^\s*DATABASE_URL\s*=/.test(l))

const rawValue = line.replace(/^\s*DATABASE_URL\s*=/, '')

/* ---------- 1. 雜訊檢查 ---------- */
console.log('=== DATABASE_URL 值的雜訊檢查 ===')
const checks = [
  ['開頭有空白', /^\s/.test(rawValue)],
  ['結尾有空白或 CR', /\s$/.test(rawValue)],
  ['被引號包住', /^\s*["']/.test(rawValue)],
  ['殘留 [YOUR-PASSWORD] 佔位符', /\[YOUR-PASSWORD\]/i.test(rawValue)],
  ['殘留角括號', /[<>]/.test(rawValue)],
  ['含非 ASCII 字元', /[^\x20-\x7e]/.test(rawValue.trim())],
]
for (const [label, hit] of checks) console.log(`${hit ? '⚠️ ' : '✅ 無'} ${label}`)

const raw = rawValue.trim().replace(/^["']|["']$/g, '')
const m = raw.match(/^postgres(?:ql)?:\/\/([^:]+):(.+)@([^:/]+):(\d+)\/(.+?)(?:\?.*)?$/)
if (!m) {
  console.error('\n格式無法解析，停止。')
  process.exit(1)
}
const [, user, password, host, port, database] = m
const ref = user.includes('.') ? user.split('.')[1] : null
console.log(`\n使用者 ${user}　密碼 ${password.length} 字元　主機 ${host}:${port}`)
if (ref) console.log(`從使用者名稱推得的 project ref：${ref}`)

/* ---------- 2 & 3. 三種路徑各試一次 ---------- */
async function attempt(label, config) {
  const pool = new pg.Pool({
    ...config,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 12000,
  })
  try {
    const { rows: [r] } = await pool.query('SELECT current_user AS u')
    console.log(`✅ ${label} → 成功，身分 ${r.u}`)
    return 'ok'
  } catch (err) {
    const code = err.code ? ` [${err.code}]` : ''
    console.log(`❌ ${label} → ${err.message}${code}`)
    return err.code === '28P01' ? 'auth' : 'other'
  } finally {
    await pool.end().catch(() => {})
  }
}

console.log('\n=== 三種連線路徑 ===')
const r1 = await attempt(`Session pooler ${host}:5432`, {
  user, password, host, port: 5432, database,
})
const r2 = await attempt(`Transaction pooler ${host}:6543`, {
  user, password, host, port: 6543, database,
})
const r3 = ref
  ? await attempt(`直連 db.${ref}.supabase.co:5432（使用者 postgres）`, {
      user: 'postgres', password, host: `db.${ref}.supabase.co`, port: 5432, database,
    })
  : 'skip'

console.log('\n=== 結論 ===')
if (r1 === 'ok' || r2 === 'ok' || r3 === 'ok') {
  console.log('至少一條路徑可用，用可用的那條即可。')
} else if (r3 === 'other') {
  console.log('直連無法測（多半是沒有 IPv4 附加元件，屬正常），pooler 兩個埠都回認證失敗。')
  console.log('→ 最可能：Dashboard 的密碼重設沒有實際套用，或套用的與 .env 裡的不是同一組。')
  console.log('  重設後請確認畫面有出現成功提示，且新密碼是當下複製的那一組。')
} else {
  console.log('三條路徑都回認證失敗 → 密碼確實與 Supabase 端不符。')
}
