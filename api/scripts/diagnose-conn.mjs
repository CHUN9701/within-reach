/**
 * 連線失敗診斷：區分「密碼錯」與「密碼被 URI 解析吃掉」。
 *
 * pg 解析 connectionString 時會對使用者名稱與密碼做 percent-decoding。
 * 密碼裡若有字面的 % 而未寫成 %25，解碼後就不是原本的密碼了——症狀是
 * password authentication failed，看起來像密碼打錯，實際上密碼是對的。
 *
 * 這支用兩種方式各連一次：
 *   A. 傳 connectionString（會 percent-decode）
 *   B. 傳拆好的欄位（完全不解碼，密碼原樣送出）
 *
 * B 成功而 A 失敗 → 確定是編碼問題，不是密碼錯。
 *
 * 全程不輸出密碼。
 */
import pg from 'pg'
import { readFileSync } from 'node:fs'

const line = readFileSync(new URL('../.env', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .find((l) => /^\s*DATABASE_URL\s*=/.test(l))

if (!line) {
  console.error('api/.env 找不到 DATABASE_URL')
  process.exit(1)
}

const raw = line.replace(/^\s*DATABASE_URL\s*=\s*/, '').trim().replace(/^["']|["']$/g, '')

// 手動拆解，不用 URL 物件，避免任何自動解碼
const m = raw.match(/^postgres(?:ql)?:\/\/([^:]+):(.+)@([^:/]+):(\d+)\/(.+?)(?:\?.*)?$/)
if (!m) {
  console.error('DATABASE_URL 格式無法解析')
  process.exit(1)
}
const [, user, password, host, port, database] = m

console.log(`主機 ${host}:${port}  資料庫 ${database}  使用者 ${user}`)
console.log(`密碼 ${password.length} 字元，含 %：${password.includes('%')}\n`)

async function attempt(label, config) {
  const pool = new pg.Pool({ ...config, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 })
  try {
    const { rows: [r] } = await pool.query('SELECT current_user AS u')
    console.log(`✅ ${label} —— 連線成功，身分 ${r.u}`)
    return true
  } catch (err) {
    console.log(`❌ ${label} —— ${err.message}`)
    return false
  } finally {
    await pool.end().catch(() => {})
  }
}

const a = await attempt('A: connectionString（會 percent-decode）', { connectionString: raw })
const b = await attempt('B: 拆好的欄位（不解碼）', {
  user, password, host, port: Number(port), database,
})

console.log('')
if (b && !a) {
  console.log('結論：密碼正確，是 URI percent-decoding 吃掉了它。')
  console.log('兩個修法（擇一）：')
  console.log('  1. 在 DATABASE_URL 裡把密碼的 % 寫成 %25（其他特殊字元也要編碼）')
  console.log('  2. 改用純英數密碼，從此不必處理編碼')
  console.log('建議 2——編碼問題會在每個讀這條字串的地方重複發生。')
} else if (a && b) {
  console.log('結論：兩種都通，連線正常。')
} else if (!a && !b) {
  console.log('結論：兩種都失敗，密碼本身不對，或 Supabase 端尚未套用新密碼。')
  console.log('請確認 Dashboard 重設後有把新密碼寫進 api/.env。')
}
