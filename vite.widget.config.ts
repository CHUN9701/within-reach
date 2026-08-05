import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * 嵌入式 widget 的建置設定。
 *
 * 刻意是**獨立的設定檔**，不動 `vite.config.ts`。
 *
 * 兩個理由：
 * 1. 主站的建置與 widget 的建置目標完全不同（SPA vs 單檔函式庫），
 *    塞在同一個檔案裡會讓兩邊互相牽制
 * 2. `vite.config.ts` 屬 M 的路徑。widget 是新功能，不該為了它去改
 *    別條線的檔案——憲章：每個路徑 MUST 有且只有一個負責 agent
 *
 * 執行：
 *   npm run build:widget
 *
 * 產出：
 *   dist-widget/wr-widget.js   單一檔案，CSS 已內含，無外部相依
 *
 * 飯店端的用法：
 *   <div data-within-reach data-hotel="taipei-01"></div>
 *   <script src="./wr-widget.js"></script>
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],

  build: {
    outDir: 'dist-widget',
    emptyOutDir: true,

    lib: {
      entry: 'src/embed/mount.tsx',
      name: 'WithinReachWidget',
      /*
       * IIFE：一個 <script> 標籤就能用，不需要 type="module"，
       * 也不需要宿主網站支援 ES modules 的建置流程。
       *
       * sunny-booking-prototype2 是純前端 Vanilla JS 專案，沒有打包步驟——
       * 給它一個 ESM 檔等於要求對方先導入建置工具。
       */
      formats: ['iife'],
      fileName: () => 'wr-widget.js',
    },

    rollupOptions: {
      /*
       * React 刻意**不設為 external**——整包進去。
       *
       * 宿主網站沒有 React，也不該為了嵌入我們的元件而先裝一個。
       * 代價是 bundle 變大（React 約 45 kB gzip）。對「貼一個檔案就能用」
       * 來說，那個代價值得。
       */
      output: {
        /*
         * CSS 由 mount.tsx 以 `?inline` 取得字串後注入 Shadow DOM，
         * 因此不需要另外產出 .css 檔，飯店端也不必多貼一個 <link>。
         */
        assetFileNames: 'wr-widget.[ext]',
      },
    },

    // 嵌在別人網站上的程式碼，出問題時要查得動
    sourcemap: true,
  },

  define: {
    // 少了這個，React 會走 development 分支：多 30% 體積、輸出開發期警告到
    // 飯店網站的 console
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
})
