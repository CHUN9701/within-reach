/**
 * public.users 與 auth.users 的對齊檢查。
 *
 * 為什麼需要這支：`users.id` 沒有 REFERENCES auth.users(id) 外鍵時，RLS 仍然
 * 「看起來」會動——只要兩張表的 UUID 剛好相同，auth.uid() = public.users.id
 * 就成立。rls_test.sql 正是手動把相同的 UUID 同時插進兩張表，所以它一定會通過，
 * 無論外鍵存不存在。
 *
 * 但正式流程不是那樣：Supabase Auth 註冊時在 auth.users 產生一個 UUID，而
 * public.users.id 的預設是 DEFAULT gen_random_uuid()。若寫入 public.users 時
 * 沒有明確帶入 auth 的那個 UUID，就會拿到**另一個**隨機值，於是
 * auth.uid() 永遠對不上——所有依身分的 RLS 靜默回 0 筆，不報錯。
 *
 * 這支查的是實際資料的對齊狀況，不是 schema 宣告。
 */
import pg from 'pg'
import { sslFor } from './lib/pg-ssl.mjs'

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslFor(process.env.DATABASE_URL),
})

try {
  const q = async (sql) => (await pool.query(sql)).rows

  const [{ n: authCount }] = await q('SELECT count(*)::int AS n FROM auth.users')
  const [{ n: pubCount }] = await q('SELECT count(*)::int AS n FROM public.users')
  console.log(`auth.users   ：${authCount} 筆`)
  console.log(`public.users ：${pubCount} 筆`)

  const [{ n: matched }] = await q(`
    SELECT count(*)::int AS n
      FROM public.users pu
      JOIN auth.users au ON au.id = pu.id`)
  const [{ n: orphan }] = await q(`
    SELECT count(*)::int AS n
      FROM public.users pu
     WHERE NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id = pu.id)`)

  console.log(`\n對得上 auth.users 的 public.users：${matched} 筆`)
  console.log(`對不上的（孤兒）                ：${orphan} 筆`)

  // users.id 的預設值——這決定未來寫入會不會自己生一個不相干的 UUID
  const [def] = await q(`
    SELECT column_default AS d
      FROM information_schema.columns
     WHERE table_schema='public' AND table_name='users' AND column_name='id'`)
  console.log(`\npublic.users.id 的 DEFAULT：${def?.d ?? '（無）'}`)

  console.log('\n=== 判讀 ===')
  if (pubCount === 0) {
    console.log('public.users 目前是空的。')
    console.log('→ 這是加外鍵成本最低的時刻：沒有既有資料需要遷移，加了立刻生效。')
  } else if (orphan === 0) {
    console.log('所有既有列都對得上，加外鍵不會失敗。')
  } else {
    console.log(`有 ${orphan} 筆對不上，直接加外鍵會失敗，需先處理那些列。`)
  }

  if (def?.d && /gen_random_uuid/.test(def.d)) {
    console.log('\n⚠️ id 仍是 DEFAULT gen_random_uuid()：')
    console.log('   未來若寫入 public.users 時沒有明確帶入 auth 的 UUID，會自己生一個')
    console.log('   不相干的值，該使用者的 RLS 從此永遠回 0 筆，且不會報錯。')
  }
} catch (err) {
  console.error(`查詢失敗：${err.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
