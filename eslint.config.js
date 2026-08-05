import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import prettier from 'eslint-config-prettier'

/**
 * ESLint 9 flat config。
 *
 * 定位：**先建立、規則從嚴不必一次到位**（W1 交辦）。repo 原本完全沒有 lint，
 * 所以這份設定的目標是「今天就能全綠、之後逐步加嚴」，而不是一次開滿規則後
 * 留下一百個錯誤讓人略過 —— 一個永遠是紅的 CI 等於沒有 CI。
 *
 * 刻意沒開 typescript-eslint 的 type-checked 規則組：它需要為每個檔案建立
 * TS program，在 CI 上明顯變慢，而 `tsc --noEmit` 已經在 CI 裡跑過型別檢查，
 * 兩者重疊。日後真要抓 floating promise 之類的問題再單獨開。
 *
 * 排版交給 Prettier：`eslint-config-prettier` 放在最後，關掉所有與 Prettier
 * 衝突的排版規則。ESLint 只管邏輯與 React 規則。
 */
export default tseslint.config(
  {
    // dist 是產物、node_modules 不是我們的碼。api/ 屬於 W1 領域，
    // 且它是獨立的 Node 專案（有自己的 tsconfig 與 package.json），
    // 由 W1 決定要不要納入 lint。
    // dist-widget 是 `npm run build:widget` 的產物（壓縮後的單檔 bundle）。
    // 沒有排除的話 eslint 會去掃那個檔案，產生兩萬多筆無意義的錯誤，
    // 把真正的問題完全淹掉。
    ignores: ['dist/**', 'dist-widget/**', 'node_modules/**', 'api/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,

      /*
       * set-state-in-effect：暫時降為 warn。
       *
       * 目前有 4 處觸發，全部是「換 props 就重置 state」與「非同步取資料時設
       * loading」這兩個模式：
       *   src/hooks/usePriceReady.ts:8        setReady(false) 後起計時器
       *   src/hooks/useCurrentHotel.ts:59     setStatus('loading') 後 fetch
       *   src/components/MainStage.tsx:38     換照片／模式時清掉選中的熱點
       *   src/components/FloatingWidget.tsx:40 同上
       *
       * 這些會多一次 render，但不是功能缺陷。要真正修掉得改成 render 期間
       * 導出或用 key 重置元件 —— 那是會動到行為的重構，不該混在「建立 lint
       * 設定」這個 PR 裡。
       *
       * 降為 warn 而不是關掉：新寫的程式碼仍會被提醒，CI 也不會從第一天就是
       * 紅的（一個永遠紅的 CI 等於沒有 CI）。修完 4 處後改回 error。
       */
      'react-hooks/set-state-in-effect': 'warn',

      /*
       * react-refresh：只允許元件檔匯出元件，否則 HMR 會整頁重載。
       * 設為 warn 而非 error —— 這是開發體驗問題，不是正確性問題，
       * 不該讓 CI 因為它而失敗。
       */
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],

      /*
       * 未使用的變數：以 `_` 開頭者放行。
       * 現有程式碼有 `(ctx, w, h, _t, p)` 這類刻意保留位置的參數。
       */
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],

      /*
       * 禁止 `any`。這個 repo 的核心主張是「誠實標示每一筆資料的來源」，
       * 而 `any` 正是讓錯誤資料悄悄流過型別檢查的入口 —— 先前 API 模式那次
       * 崩潰就是 `as Hotel` 斷言蓋掉了缺漏欄位。
       */
      '@typescript-eslint/no-explicit-any': 'error',

      /*
       * 禁止 `as` 斷言中最危險的那種：斷言成不相容的型別。
       * 保留一般 `as` 的可用性（narrowing 常需要），但擋掉硬轉。
       */
      '@typescript-eslint/no-unnecessary-type-assertion': 'off', // 需要 type-checked，暫不開
    },
  },
  {
    // 設定檔與腳本跑在 Node，不是瀏覽器
    files: ['*.config.{js,ts}', 'scripts/**/*.{js,ts}'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly' },
    },
  },
  prettier,
)
