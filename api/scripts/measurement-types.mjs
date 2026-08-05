/**
 * 列出 measurement_type 的實際值、分佈與各型別的 min/max 使用方式。
 *
 * W2 回報契約沒說明六種型別的語意，只能用猜的。與其憑印象寫文件，
 * 直接從資料歸納：每種型別實際上有沒有填 min_value / max_value、
 * 典型的項目長什麼樣。
 */
import pg from 'pg'
import { sslFor } from './lib/pg-ssl.mjs'

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslFor(process.env.DATABASE_URL),
})

try {
  const { rows: dist } = await pool.query(`
    SELECT measurement_type                                        AS type,
           count(*)::int                                           AS n,
           count(min_value)::int                                   AS has_min,
           count(max_value)::int                                   AS has_max,
           count(*) FILTER (WHERE min_value IS NOT NULL
                              AND max_value IS NOT NULL)::int      AS has_both,
           count(DISTINCT unit)::int                               AS units
      FROM regulation_standards
     GROUP BY measurement_type
     ORDER BY n DESC`)

  console.log('type        筆數  有min  有max  兩者皆有  單位種類')
  console.log('─'.repeat(56))
  for (const r of dist) {
    console.log(
      `${r.type.padEnd(11)} ${String(r.n).padStart(4)} ${String(r.has_min).padStart(6)} ` +
      `${String(r.has_max).padStart(6)} ${String(r.has_both).padStart(9)} ${String(r.units).padStart(9)}`,
    )
  }

  console.log('\n每種型別的代表項目：\n')
  for (const { type } of dist) {
    const { rows } = await pool.query(
      `SELECT item_name, min_value, max_value, unit, related_feature_type
         FROM regulation_standards
        WHERE measurement_type = $1
        ORDER BY item_code
        LIMIT 3`,
      [type],
    )
    console.log(`## ${type}`)
    for (const r of rows) {
      const range = [
        r.min_value === null ? null : `min=${r.min_value}`,
        r.max_value === null ? null : `max=${r.max_value}`,
      ].filter(Boolean).join(' ') || '（無數值）'
      console.log(`   ${r.item_name}　${range} ${r.unit ?? ''}　feature=${r.related_feature_type ?? '—'}`)
    }
    console.log('')
  }

  // 前端寫死的門檻 vs 資料庫——W2 指出的結構性風險，這裡取出可比對的項目
  console.log('前端寫死的四項對應到資料庫的值：\n')
  const { rows: cmp } = await pool.query(`
    SELECT related_feature_type AS feature, item_name, measurement_type AS type,
           min_value, max_value, unit, verified_by_legal
      FROM regulation_standards
     WHERE related_feature_type IN
           ('door_width','threshold_height','turning_radius','handrail_height')
     ORDER BY related_feature_type, item_code`)
  for (const r of cmp) {
    console.log(
      `${(r.feature ?? '').padEnd(18)} ${r.type.padEnd(9)} ` +
      `min=${String(r.min_value ?? '—').padStart(6)} max=${String(r.max_value ?? '—').padStart(6)} ` +
      `${(r.unit ?? '').padEnd(3)} legal=${r.verified_by_legal}　${r.item_name}`,
    )
  }
} catch (err) {
  console.error(`查詢失敗：${err.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
