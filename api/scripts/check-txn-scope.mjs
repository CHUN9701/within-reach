/**
 * T009 —— 驗證身分設定是交易作用域，不會殘留在連線上。
 *
 * 守的是 api/src/db.ts 裡這一行的**第三個參數**：
 *
 *     SELECT set_config('request.jwt.claim.sub', $1, true)
 *                                                    ^^^^
 *
 * `true` = 交易作用域，交易結束自動還原。
 * `false` = session 作用域，**身分會殘留在該連線上**。
 *
 * 為什麼這值得一支專門的腳本：
 *
 * 這兩個值在單元測試、在本機手動點、在低流量環境下**行為完全相同**。
 * 差異只在連線池把同一條連線交給下一個請求時才出現——上一個使用者的身分
 * 還在，下一個請求就以那個身分查詢，RLS 放行的是別人的資料。
 *
 * 失敗方式是靜默的：不報錯、不當機，只是偶爾回傳不該回傳的資料，
 * 而且複現條件取決於連線池的排程。這是最難從線上事故回推的一類 bug。
 *
 * 憲章原則 IV：預期必須寫成會失敗的斷言。改對了看不出差別，
 * 所以只能靠這種「跨兩次呼叫」的檢查把它釘住。
 *
 * 執行：
 *   cd api && node --env-file=.env scripts/check-txn-scope.mjs
 *
 * 反向驗證：把 db.ts 的第三個參數改為 false，本腳本 MUST 中止並回 exit 1。
 * 改回 true 後 MUST 通過。**兩個方向都要跑過才算驗證。**
 */
import assert from 'node:assert/strict'
import { withRole, pool } from '../src/db.ts'

const CLAIM = 'request.jwt.claim.sub'
const FAKE_USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

const readClaim = (query) =>
  query(`SELECT current_setting('${CLAIM}', true) AS v`).then(
    (r) => r.rows[0].v,
  )

let failed = false
const check = (label, fn) => {
  try {
    fn()
    console.log(`  ✓ ${label}`)
  } catch (err) {
    console.log(`  ❌ ${label}\n     ${err.message}`)
    failed = true
  }
}

try {
  // 第一次呼叫：帶 userId，claim 應在交易內生效。
  const inside = await withRole('authenticated', readClaim, FAKE_USER)
  check('交易內讀得到設定的身分', () => assert.equal(inside, FAKE_USER))

  /*
   * 第二次呼叫：**不帶** userId。
   *
   * 連線池在沒有併發時會把同一條實體連線交回來，所以這一次借到的極可能
   * 就是上一次那條。若第三個參數是 false，上一次的身分仍在連線上，
   * 這裡就會讀到 FAKE_USER——那正是連線池環境下的隨機越權。
   */
  const after = await withRole('authenticated', readClaim)
  check('身分未殘留到下一次呼叫（交易作用域）', () =>
    assert.ok(
      after === null || after === '',
      `身分殘留在連線上：讀到 ${JSON.stringify(after)}。` +
        `請確認 api/src/db.ts 的 set_config 第三個參數為 true`,
    ),
  )

  // 角色本身也必須還原。SET LOCAL ROLE 同理，殘留的後果一樣嚴重。
  const role = await withRole('anon', (query) =>
    query('SELECT current_user AS v').then((r) => r.rows[0].v),
  )
  check('SET LOCAL ROLE 在交易內生效', () => assert.equal(role, 'anon'))

  const { rows } = await pool.query('SELECT current_user AS v')
  check('角色未殘留到連線（交易外回到連線的擁有者）', () =>
    assert.notEqual(rows[0].v, 'anon'),
  )
} finally {
  await pool.end()
}

if (failed) {
  console.error('\n❌ 交易作用域檢查失敗')
  process.exit(1)
}
console.log('\n✅ 身分與角色皆為交易作用域，未殘留於連線')
