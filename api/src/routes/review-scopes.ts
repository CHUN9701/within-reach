import { Router } from 'express'
import { getReviewScope, listReviewScopeVersions } from '../lib/review-scope.ts'

export const reviewScopesRouter = Router()

/**
 * GET /api/review-scopes/:version — 平台審核涵蓋與排除的事項（T012）。
 *
 * 無需認證：這是顧客端要顯示的內容。顧客看到某筆資料標示「已審核」時，
 * 必須能展開得知平台究竟查了什麼、不查什麼。
 *
 * ⚠️ 回應 MUST 同時含 items 與 excludes。
 *
 * 只給 items 會讓顧客自行把範圍推論得更廣——FR-021 明訂僅告知「已審核」
 * 而不說明範圍即視為違反 FR-017（平台就其審核範圍負責，範圍須明確界定）。
 * 「不查證是否符合建築或無障礙法規」這一句，是平台與認證機構之間的界線，
 * 少了它整個審核層就會被讀成認證。
 *
 * 資料來自 lib/review-scope.ts 的顯式常數，不查資料庫——範圍是程式碼層級的
 * 治理決策，不是可被資料異動改變的東西。
 */
reviewScopesRouter.get('/review-scopes/:version', (req, res) => {
  const scope = getReviewScope(req.params.version)

  if (scope === null) {
    /*
     * 查無版本回 404，且**不列出有哪些版本存在**。
     *
     * 這與 lib 內 getCurrentReviewScope() 查不到時直接拋錯是刻意的不對稱：
     * 這裡是客戶端問了一個不存在的東西（客戶端錯誤）；那裡是系統即將寫下
     * 一筆說不出自己責任範圍的審核紀錄（系統錯誤，必須 500）。
     */
    res.status(404).json({ error: `找不到審核範圍版本 ${req.params.version}` })
    return
  }

  res.json(scope)
})

/**
 * GET /api/review-scopes — 列出所有版本。
 *
 * 供營運端檢視歷史範圍。範圍變動時，既有審核紀錄仍指向舊版本，
 * 爭議發生時要能回答「那筆當時是依哪一版審的」。
 */
reviewScopesRouter.get('/review-scopes', (_req, res) => {
  res.json({ versions: listReviewScopeVersions() })
})
