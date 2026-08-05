/**
 * T010｜judge() 的回歸保護。
 *
 * 這些斷言原本跑在一個暫時腳本裡：證明了「當時可通過」，但沒有進版控，
 * 所以任何人改壞 judge.ts 都不會有東西叫。這個檔案的存在理由就是讓它會叫。
 *
 * 情境涵蓋 quickstart.md V3 的完整情境表，外加交界值與界線設定錯誤。
 *
 * 執行：`npm test`（api/ 目錄下），或 `node --test src/lib/judge.test.ts`。
 * 零相依 —— node:test + node:assert 是 Node 內建，Node 24 直接跑 .ts。
 *
 * ## 每一條都附對照組，理由不是形式主義
 *
 * 一條斷言可能**因為錯的理由而通過**。judge() 有五條路徑會回
 * `pending_review`（值為 NULL、measurement_type 不支援、兩側門檻皆空……），
 * 所以「斷言結果是 pending_review」本身完全不能證明走的是你以為的那條路。
 * 把 `measurement_type: 'compound'` 的測資寫成 `confirmed_value: null`，
 * 它會綠 —— 而且在 compound 的處理被整段刪掉之後，它**依然是綠的**。
 *
 * 對照組的作用是釘死機制：拿同一份輸入，只動被測的那一個變因，斷言結果
 * 確實改變。改不動就代表這條斷言驗的不是它宣稱要驗的東西。
 *
 * （這正是 W1 在 rls_test.sql 踩到的形狀：「anon 讀不到 audit_log」的斷言
 * 在 SELECT 權限被 GRANT 出去之後仍然是綠的，因為它驗的是「有某種權限
 * 不足」而不是「表權限已收回」，兩者拋同一個錯誤碼。）
 */

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import {
  judge,
  ATTENTION_BOUNDARY_INCLUSIVE,
  type JudgeInput,
} from './judge.ts'
import { ApiError } from './tiers.ts'

/**
 * 基準測資：門淨寬，`min` 型（越大越好），參考門檻 80cm。
 *
 * `attention_min` / `attention_max` 預設為 `null` —— 這是首階段 46 個項目的
 * **常態**，不是特例。專業依據取得前界線值全部是空的，所以基準測資就該長
 * 成那樣，讓「忘了處理 NULL」的寫法在最普通的測資上就爆掉。
 */
function input(over: Partial<JudgeInput> = {}): JudgeInput {
  return {
    confirmed_value: 85,
    min_value: 80,
    max_value: null,
    attention_min: null,
    attention_max: null,
    measurement_type: 'min',
    ...over,
  }
}

describe('1. 值在門檻內 → pass', () => {
  test('85 ≥ 門檻 80 → pass', () => {
    assert.equal(judge(input()), 'pass')
  })

  test('對照組：同一份輸入只把值降到門檻下，結果必須改變', () => {
    // 若這裡仍是 pass，代表上一條驗的不是比較邏輯，而是「總之回 pass」
    assert.notEqual(judge(input({ confirmed_value: 75 })), 'pass')
  })

  test('max 型（越小越好）：門檻高度 1.5 ≤ 上界 2 → pass', () => {
    const maxType = { measurement_type: 'max', min_value: null, max_value: 2 }
    assert.equal(judge(input({ ...maxType, confirmed_value: 1.5 })), 'pass')
    assert.notEqual(judge(input({ ...maxType, confirmed_value: 2.5 })), 'pass')
  })
})

describe('2. 值超出門檻、留意界線為 NULL → attention（退回三態）', () => {
  /*
   * ⚠️ 這一組是整個檔案最重要的部分。
   *
   * 界線為 NULL 是首階段的常態。這裡若誤判為 beyond_reference，會在資料
   * 根本還沒備妥的時候對顧客顯示「超出參考範圍」—— 用推測填充了一個我們
   * 沒有依據的嚴重程度，正是憲章原則 V 禁止的事。若改成拋錯，則是讓一批
   * 完全正常的資料整批消失。兩種錯法都比誠實的 attention 糟。
   */
  test('75 < 門檻 80、attention_min 為 NULL → attention', () => {
    assert.equal(judge(input({ confirmed_value: 75 })), 'attention')
  })

  test('MUST NOT 誤判為 beyond_reference', () => {
    assert.notEqual(judge(input({ confirmed_value: 75 })), 'beyond_reference')
  })

  test('MUST NOT 拋錯 —— 界線未填是常態，不是資料錯誤', () => {
    assert.doesNotThrow(() => judge(input({ confirmed_value: 75 })))
  })

  test('對照組：同一份輸入補上界線並讓值落到界線外，必須變成 beyond_reference', () => {
    /*
     * 這一條釘死的是「回 attention 的原因確實是 attention_min 為 NULL」。
     * 沒有它，上面三條在「第四態整段被刪掉、永遠回 attention」的實作下
     * 依然全綠 —— 那正是最該報警的情境。
     */
    assert.equal(
      judge(input({ confirmed_value: 65, attention_min: 70 })),
      'beyond_reference',
    )
  })

  test('max 型同樣退回三態：attention_max 為 NULL', () => {
    const over = { measurement_type: 'max', min_value: null, max_value: 2 }
    assert.equal(judge(input({ ...over, confirmed_value: 3 })), 'attention')
    // 對照組：補上界線並超出它
    assert.equal(
      judge(input({ ...over, confirmed_value: 5, attention_max: 4 })),
      'beyond_reference',
    )
  })

  test('只有被違反的那一側的界線適用：低於下界時 attention_max 無關', () => {
    /*
     * 值低於 min_value，適用的是 attention_min。此時 attention_max 有沒有填
     * 都不該影響結果 —— 若這條紅了，代表取錯了界線那一側。
     */
    assert.equal(
      judge(input({ confirmed_value: 75, attention_max: 999 })),
      'attention',
    )
  })
})

describe('3. 值超出門檻但在界線內 → attention', () => {
  test('75 落在 [70, 80) → attention', () => {
    assert.equal(
      judge(input({ confirmed_value: 75, attention_min: 70 })),
      'attention',
    )
  })

  test('對照組：同一份輸入只把值推出界線，結果必須改變', () => {
    assert.equal(
      judge(input({ confirmed_value: 65, attention_min: 70 })),
      'beyond_reference',
    )
  })
})

describe('4. 值超出界線 → beyond_reference', () => {
  test('65 < 界線 70 → beyond_reference', () => {
    assert.equal(
      judge(input({ confirmed_value: 65, attention_min: 70 })),
      'beyond_reference',
    )
  })

  test('內部識別名稱 MUST 為 beyond_reference，不得帶「不符合」語意', () => {
    /*
     * 憲章原則 I 禁止平台做出合格與否的判定。內部命名遲早會洩漏到介面上，
     * 所以識別名稱本身就要守住。這條是防迴歸用的：有人把它改回 not_met
     * 之類的字眼時要立刻紅。
     */
    const result = judge(input({ confirmed_value: 65, attention_min: 70 }))
    assert.equal(result, 'beyond_reference')
    assert.doesNotMatch(result, /not_met|fail|不符合|不合格/)
  })
})

describe('5. 值為 NULL → pending_review', () => {
  test('confirmed_value 為 null → pending_review', () => {
    assert.equal(judge(input({ confirmed_value: null })), 'pending_review')
  })

  test('對照組：同一份輸入補上數值，結果必須改變', () => {
    // 釘死「回 pending_review 是因為值為 null」，而不是因為門檻或型別
    assert.equal(judge(input({ confirmed_value: 85 })), 'pass')
  })

  test('NaN 與 Infinity 同樣視為無值 → pending_review', () => {
    // 型別上它們都是 number，能通過型別檢查卻不是可比較的量測值。
    // 放行會讓 NaN 的所有比較都是 false，靜默落到 pass
    assert.equal(judge(input({ confirmed_value: NaN })), 'pending_review')
    assert.equal(judge(input({ confirmed_value: Infinity })), 'pending_review')
  })

  test('兩側門檻皆為 NULL → pending_review，不得謊稱 pass', () => {
    // 沒有門檻可比對時說「符合參考門檻」是憑空的宣稱
    assert.equal(judge(input({ min_value: null })), 'pending_review')
    // 對照組：補回門檻
    assert.equal(judge(input({ min_value: 80 })), 'pass')
  })
})

describe('6. 交界值：恰等於門檻 → pass（閉區間）', () => {
  test('值恰等於 min_value → pass', () => {
    assert.equal(judge(input({ confirmed_value: 80 })), 'pass')
  })

  test('對照組：低於門檻一點點就不是 pass', () => {
    // 證明交界值確實落在交界上，斷言不是恆真
    assert.notEqual(judge(input({ confirmed_value: 79.9 })), 'pass')
  })

  test('值恰等於 max_value → pass', () => {
    const over = { measurement_type: 'max', min_value: null, max_value: 2 }
    assert.equal(judge(input({ ...over, confirmed_value: 2 })), 'pass')
    assert.notEqual(judge(input({ ...over, confirmed_value: 2.1 })), 'pass')
  })
})

describe('7. measurement_type 不支援或未知 → pending_review', () => {
  /*
   * ⚠️ 這一組最容易寫成「因為錯的理由而通過」。
   *
   * pending_review 有多條來路，所以每一條都刻意給**完全合格的**測資
   * （值 85、門檻 80，單獨拿去 min 型會是 pass），再只動 measurement_type。
   * 這樣結果的差異只可能來自 measurement_type 本身。
   */
  for (const type of ['compound', 'tiered', 'unknown_type_xyz', '']) {
    test(`measurement_type 為 ${JSON.stringify(type)} → pending_review`, () => {
      assert.equal(
        judge(input({ measurement_type: type })),
        'pending_review',
      )
    })
  }

  test('對照組：同一份輸入改回 min，必須變成 pass', () => {
    // 這條是上面四條的機制證明。少了它，compound 的分支被整段刪掉
    // （落入 default 一樣回 null）也不會有人發現
    assert.equal(judge(input({ measurement_type: 'min' })), 'pass')
  })

  test('range 與 fixed 兩側都適用，不落入 pending_review', () => {
    const over = { measurement_type: 'range', min_value: 65, max_value: 75 }
    assert.equal(judge(input({ ...over, confirmed_value: 70 })), 'pass')
    assert.equal(judge(input({ ...over, confirmed_value: 60 })), 'attention')
    assert.equal(judge(input({ ...over, confirmed_value: 80 })), 'attention')
  })
})

describe('8. 界線設定錯誤 → 拋 500', () => {
  /*
   * attention_min >= min_value 時留意區間是空的或反向的，結果是每一筆未達
   * 門檻的值都被判成 beyond_reference —— 嚴重程度被靜默灌水。這是資料設定
   * 錯誤，必須明確報錯，不是算出一個看起來正常的答案。
   */
  test('attention_min 等於 min_value → ApiError 500', () => {
    assert.throws(
      () => judge(input({ confirmed_value: 75, attention_min: 80 })),
      (e: unknown) => e instanceof ApiError && e.status === 500,
    )
  })

  test('attention_min 大於 min_value → ApiError 500', () => {
    assert.throws(
      () => judge(input({ confirmed_value: 75, attention_min: 90 })),
      (e: unknown) => e instanceof ApiError && e.status === 500,
    )
  })

  test('對照組：只把 attention_min 降到門檻之下就不該拋', () => {
    // 釘死「拋錯的原因是 attention_min 與 min_value 的相對位置」，
    // 而不是「只要有 attention_min 就拋」
    assert.doesNotThrow(() =>
      judge(input({ confirmed_value: 75, attention_min: 79.9 })),
    )
  })

  test('值在門檻內時同樣要拋 —— 設定錯誤與當筆數值無關', () => {
    /*
     * 判定前先驗設定。若改成只在走到第四態時才驗，設定錯誤會潛伏到
     * 第一筆未達門檻的資料出現才爆，而那時已經對顧客顯示過錯誤的判定。
     */
    assert.throws(
      () => judge(input({ confirmed_value: 85, attention_min: 80 })),
      ApiError,
    )
  })

  test('max 型：attention_max 小於等於 max_value → ApiError 500', () => {
    const over = { measurement_type: 'max', min_value: null, max_value: 2 }
    assert.throws(
      () => judge(input({ ...over, confirmed_value: 3, attention_max: 2 })),
      (e: unknown) => e instanceof ApiError && e.status === 500,
    )
    // 對照組
    assert.doesNotThrow(() =>
      judge(input({ ...over, confirmed_value: 3, attention_max: 2.1 })),
    )
  })
})

describe('D3：值恰等於留意界線（裁決未定）', () => {
  /*
   * 🔴 這一組**刻意不寫死答案**。
   *
   * 界線值歸 attention 還是 beyond_reference 卡在 owner 的裁決 D3，
   * judge.ts 以 ATTENTION_BOUNDARY_INCLUSIVE 暫定為 false。
   *
   * 斷言的內容是「實際行為與該常數一致」，所以裁決回來時只要改那一個常數，
   * 這個檔案不必動。把答案寫死會讓測試變成第二個需要同步的真相來源 ——
   * 屆時改了常數、測試變紅，很容易反手把常數改回去。
   */
  const expected = ATTENTION_BOUNDARY_INCLUSIVE ? 'attention' : 'beyond_reference'

  test(`值恰等於 attention_min → 與常數一致（目前 ${expected}）`, () => {
    assert.equal(
      judge(input({ confirmed_value: 70, attention_min: 70 })),
      expected,
    )
  })

  test(`值恰等於 attention_max → 與常數一致（目前 ${expected}）`, () => {
    const over = { measurement_type: 'max', min_value: null, max_value: 2 }
    assert.equal(
      judge(input({ ...over, confirmed_value: 4, attention_max: 4 })),
      expected,
    )
  })

  test('對照組：界線兩側的結果必須不同，證明交界值真的在交界上', () => {
    /*
     * 沒有這一條，上面兩條在「兩側都回同一個值」的壞實作下也會綠 ——
     * 那時 ATTENTION_BOUNDARY_INCLUSIVE 已經失去意義，卻沒有東西會叫。
     */
    assert.equal(
      judge(input({ confirmed_value: 70.5, attention_min: 70 })),
      'attention',
    )
    assert.equal(
      judge(input({ confirmed_value: 69.5, attention_min: 70 })),
      'beyond_reference',
    )
  })

  test('對照組：交界值的結果必為兩側其中之一，不得是第三種', () => {
    const atBoundary = judge(input({ confirmed_value: 70, attention_min: 70 }))
    assert.ok(
      atBoundary === 'attention' || atBoundary === 'beyond_reference',
      `交界值落到了 ${atBoundary}，兩側分別是 attention 與 beyond_reference`,
    )
  })
})
