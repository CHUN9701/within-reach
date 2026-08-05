/**
 * 列出資料庫實際欄位，供比對前端型別與 API 回應的落差。
 *
 * 目的不是產生文件，是回答一個具體問題：
 *   「資料庫有、但前端拿不到或沒在用的欄位是哪些？」
 *
 * 同時標出顧客端 view 有沒有帶出該欄位——底層表有而 view 沒有的欄位，
 * 前端在任何情況下都拿不到（那通常是刻意的，例如 AI 估算值）。
 */
import pg from 'pg'
import { sslFor } from './lib/pg-ssl.mjs'

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslFor(process.env.DATABASE_URL),
})

const VIEW_OF = {
  hotels: 'public_hotels',
  space_photos: 'public_space_photos',
  hotspots: 'public_hotspots',
  assessments: 'public_assessments',
}

try {
  const { rows } = await pool.query(`
    SELECT table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
     WHERE table_schema = 'public'
     ORDER BY table_name, ordinal_position`)

  const byTable = new Map()
  for (const r of rows) {
    if (!byTable.has(r.table_name)) byTable.set(r.table_name, [])
    byTable.get(r.table_name).push(r)
  }

  for (const [table, cols] of byTable) {
    if (table.startsWith('public_')) continue // view 另外對照
    const view = VIEW_OF[table]
    const viewCols = view ? new Set((byTable.get(view) ?? []).map((c) => c.column_name)) : null

    console.log(`\n## ${table}${view ? `  →  ${view}` : ''}`)
    for (const c of cols) {
      const t = c.data_type.replace('timestamp with time zone', 'timestamptz')
      const nul = c.is_nullable === 'YES' ? '' : ' NOT NULL'
      let mark = '   '
      if (viewCols) mark = viewCols.has(c.column_name) ? ' ✓ ' : ' ✗ '
      console.log(`${mark}${c.column_name.padEnd(26)} ${t}${nul}`)
    }
  }

  console.log('\n✓ = 顧客端 view 有帶出　✗ = view 未帶出，前端拿不到')
} catch (err) {
  console.error(`查詢失敗：${err.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
