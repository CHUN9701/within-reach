/**
 * 用 pg_catalog 查外鍵，不用 information_schema。
 *
 * information_schema.constraint_column_usage 會受目前角色的權限影響，被參照的
 * 表若在使用者無權限的 schema（例如 Supabase 的 auth），該列就不會出現——
 * 查詢因此回傳「沒有外鍵」，但外鍵其實存在。這是 false negative，比查不到更糟，
 * 因為它會讓人以為要去建一個已經有的東西。
 *
 * pg_constraint 是目錄表，不做這層過濾，結果才是真的。
 */
import pg from 'pg'
import { sslFor } from './lib/pg-ssl.mjs'

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslFor(process.env.DATABASE_URL),
})

try {
  const { rows } = await pool.query(`
    SELECT c.conname                                   AS name,
           src_ns.nspname || '.' || src.relname        AS from_table,
           tgt_ns.nspname || '.' || tgt.relname        AS to_table,
           pg_get_constraintdef(c.oid)                 AS definition
      FROM pg_constraint c
      JOIN pg_class     src    ON src.oid    = c.conrelid
      JOIN pg_namespace src_ns ON src_ns.oid = src.relnamespace
      JOIN pg_class     tgt    ON tgt.oid    = c.confrelid
      JOIN pg_namespace tgt_ns ON tgt_ns.oid = tgt.relnamespace
     WHERE c.contype = 'f'
       AND src_ns.nspname = 'public'
     ORDER BY src.relname, c.conname`)

  console.log(`public schema 的外鍵共 ${rows.length} 條：\n`)
  for (const r of rows) {
    const crossSchema = !r.to_table.startsWith('public.')
    console.log(`${crossSchema ? '★' : ' '} ${r.from_table} → ${r.to_table}`)
    console.log(`    ${r.name}: ${r.definition}`)
  }

  const authFk = rows.filter((r) => r.to_table.startsWith('auth.'))
  console.log(`\n指向 auth schema 的外鍵：${authFk.length} 條`)
  console.log(
    authFk.length > 0
      ? '✅ users 與 Supabase Auth 已連結，auth.uid() 可以對得上 public.users.id'
      : '❌ 沒有任何外鍵指向 auth，依身分的 RLS 會靜默失效',
  )
} catch (err) {
  console.error(`查詢失敗：${err.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
