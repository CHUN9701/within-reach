# 嵌入協定：`<script>` 載入器 + iframe

**版本**：`embed-1`　**建立**：2026-08-05　**維護**：W1

供飯店網站以**一行 `<script>`** 嵌入 WITHIN REACH 的可及性資訊。

---

## 為什麼是「載入器 + iframe」而不是直接渲染進宿主 DOM

對飯店而言兩者一樣——都是貼一行。差別在**我們還握不握得住免責聲明**。

FR-006 要求任何顯示數值的畫面 MUST 可見免責聲明。若元件直接渲染進宿主頁面的
DOM，飯店（或任何能改那頁 CSS 的人）用一行 `display:none` 就能把它拿掉，
而畫面看起來完全正常。那時平台的資訊出現在飯店官網上、沒有免責聲明、
顧客會理解成飯店自己的認證——**憲章原則 I 的失守，而且我們不會知道**。

iframe 是跨 origin 邊界，宿主的 CSS 與 JS 都進不去。這條界線由瀏覽器強制，
不依賴任何人的善意或注意力。

代價：高度要用 `postMessage` 同步、無法與宿主版面無縫融合。值得。

⚠️ 這也是本協定**不提供**「純 JS 渲染模式」的原因。不是還沒做，是不會做。

---

## 1. 飯店端的嵌入方式

### 內嵌區塊（`inline`，預設）

```html
<script
  src="https://<WR_ORIGIN>/embed.js"
  data-hotel="<hotel-id>"
  data-mode="inline"
  async
></script>
```

script 標籤所在的位置就是元件出現的位置——載入器在自己的 `<script>` 節點
後面插入 iframe。飯店不需要另外準備容器。

### 浮動入口（`floating`）

```html
<script
  src="https://<WR_ORIGIN>/embed.js"
  data-hotel="<hotel-id>"
  data-mode="floating"
  async
></script>
```

固定在右下角，點擊展開。

⚠️ **`floating` 會覆蓋宿主頁面的內容**，多數飯店不會接受，且行動裝置上
容易蓋住訂房按鈕。預設為 `inline` 是刻意的。

### 參數

| 屬性 | 必要 | 說明 |
| --- | --- | --- |
| `data-hotel` | ✅ | 飯店識別碼 |
| `data-mode` | | `inline`（預設）／`floating` |
| `data-photo` | | 指定單一照片，省略則呈現該飯店全部空間 |
| `data-max-width` | | 內容最大寬度（px）。省略則填滿容器 |

---

## 2. postMessage 協定

### iframe → 宿主

| `type` | 載荷 | 時機 |
| --- | --- | --- |
| `wr:ready` | `{ protocol: 'embed-1' }` | 內容就緒。載入器收到才顯示 iframe |
| `wr:height` | `{ value: number }` | 內容高度改變 |
| `wr:open` / `wr:close` | — | `floating` 模式展開／收合 |

### 宿主 → iframe

| `type` | 載荷 | 時機 |
| --- | --- | --- |
| `wr:host` | `{ width: number }` | 初次與宿主容器寬度改變時 |

### ⚠️ 兩側都 MUST 驗證來源

**載入器端**：`event.origin` 必須等於 `WR_ORIGIN`，且
`event.source` 必須是自己建立的那個 `iframe.contentWindow`。

只檢查 `origin` 不夠——同一個頁面上若有第二個我們的 iframe（飯店同時嵌了
兩個房型），兩者 origin 相同，高度訊息會互相竄改。

**iframe 端**：`event.origin` 必須在放行清單內。

```js
// ❌ 這樣寫等於沒驗
window.addEventListener('message', (e) => { setHeight(e.data.value) })

// ✅
window.addEventListener('message', (e) => {
  if (e.origin !== WR_ORIGIN) return
  if (e.source !== iframe.contentWindow) return
  ...
})
```

### 高度必須夾限

即使兩端都是我們的程式碼，高度仍 MUST 夾在合理範圍（下例為 120–4000px）。
一個算錯的高度會讓宿主頁面出現一個四萬像素高的空白區塊，而飯店只會看到
「你們的東西把我的網站弄壞了」。防的是自己的 bug，不是攻擊者。

---

## 3. iframe 的屬性（全部必要）

```html
<iframe
  src="https://<WR_ORIGIN>/embed?hotel=<id>&mode=inline"
  title="可及性空間資訊"
  loading="lazy"
  referrerpolicy="strict-origin-when-cross-origin"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
  style="width:100%;border:0;display:block"
></iframe>
```

| 屬性 | 為什麼 |
| --- | --- |
| `title` | 螢幕閱讀器唯一能辨識這塊區域的線索。**這是無障礙產品，缺它是自打嘴巴** |
| `loading="lazy"` | 嵌在飯店官網下半部時不拖慢對方的載入 |
| `referrerpolicy` | 不把飯店頁面的完整網址送給我們 |
| `sandbox` | `allow-same-origin` 是必要的（內容要打自己的 API）。**不給 `allow-top-navigation`**——嵌入的元件不該有能力把飯店的訪客導走 |
| `allow-popups-to-escape-sandbox` | 「前往官網確認」之類的連結要能正常開新分頁 |

---

## 4. 伺服器端必要設定

### `frame-ancestors`（`vercel.json`）

```
Content-Security-Policy: frame-ancestors 'self' https://<飯店網域>;
```

⚠️ **目前 `vercel.json` 完全沒有 `frame-ancestors` 也沒有 `X-Frame-Options`
——意思是現在任何網站都能把本站嵌進 iframe。** 這一項不只是嵌入功能的前置，
它同時補上目前不存在的點擊劫持防護。

放行清單 MUST 逐一列出，MUST NOT 使用 `*`。

⚠️ Vercel 的 preview 部署每次是不同子網域。若要讓預覽環境可嵌，需要決定
是否用萬用字元——那會放寬安全邊界，屬需要拍板的事項。

### `/embed` 路由

- 與主站同 origin，因此 **API 的 CORS 不需要任何改動**（這是 iframe 相對於
  純 JS 注入的一個實質好處）
- `X-Robots-Tag: noindex` 沿用現有設定
- 未同意公開的飯店 MUST 回與「飯店不存在」**完全相同**的畫面與狀態碼
  （FR-012／SC-007）。嵌入端若能靠回應差異推論某飯店在不在資料庫裡，
  那就是一個對外的存在性探測管道

### `embed.js` 的快取

MUST 短快取（建議 `max-age=300`）。協定改變時，飯店頁面上的舊載入器
會與新的 iframe 內容不相容，而我們無法要求飯店重新貼一次 script。

---

## 5. 內容的硬約束

嵌入畫面在別人的網站上，這幾條比在自家網站更要緊：

1. **品牌 MUST 可見。** 顧客要能看出這塊資訊來自 WITHIN REACH 而非飯店自己。
   少了它，平台的資訊會被讀成飯店的自我宣稱——那正是原則 I 要防的事。
2. **免責聲明 MUST 在 iframe 內，且不可收合至完全隱藏。** 選擇 iframe 的
   全部理由就是這一條。
3. **MUST NOT 顯示未經法務核對的具體法規門檻數值**（FR-007）。
   `regulation_standards.verified_by_legal` 目前 46 筆全為 `FALSE`。
   顧客端已於 2026-08-05 自 API 回應移除 `regulation_threshold`，嵌入端同源，
   自動繼承。
4. **來源分級與判定狀態 MUST 不依賴色相**（原則 III）。宿主頁面可能是
   深色底、可能是高對比模式，三重編碼在嵌入情境下的重要性只增不減。

---

## 6. 載入器參考實作

以下為 `public/embed.js` 的參考實作。刻意是**零相依的原生 JS**，不打包、
不經建置——它會被貼在別人的網站上執行，可稽核性優先於工程便利。

```js
;(function () {
  'use strict'

  var WR_ORIGIN = new URL(document.currentScript.src).origin
  var script = document.currentScript
  var hotel = script.getAttribute('data-hotel')
  var mode = script.getAttribute('data-mode') === 'floating' ? 'floating' : 'inline'
  var photo = script.getAttribute('data-photo')
  var maxWidth = script.getAttribute('data-max-width')

  if (!hotel) {
    // 靜默失敗：飯店頁面上不該出現我們的錯誤訊息。
    // 診斷資訊只進 console，不進畫面。
    console.error('[within-reach] 缺少 data-hotel')
    return
  }

  var src =
    WR_ORIGIN + '/embed?hotel=' + encodeURIComponent(hotel) + '&mode=' + mode +
    (photo ? '&photo=' + encodeURIComponent(photo) : '')

  var iframe = document.createElement('iframe')
  iframe.src = src
  iframe.title = '可及性空間資訊'
  iframe.loading = 'lazy'
  iframe.referrerPolicy = 'strict-origin-when-cross-origin'
  iframe.setAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox',
  )
  iframe.style.cssText =
    'width:100%;border:0;display:block;' +
    // ready 之前先隱藏，避免飯店頁面上先閃一塊空白
    'visibility:hidden;height:0;' +
    (maxWidth ? 'max-width:' + parseInt(maxWidth, 10) + 'px;' : '')

  if (mode === 'floating') {
    iframe.style.cssText +=
      'position:fixed;right:16px;bottom:16px;z-index:2147483000;width:auto;'
  }

  script.parentNode.insertBefore(iframe, script.nextSibling)

  var MIN_H = 120
  var MAX_H = 4000

  window.addEventListener('message', function (e) {
    // 兩層都要驗。只驗 origin 的話，同頁面上第二個我們的 iframe
    // 會竄改這一個的高度。
    if (e.origin !== WR_ORIGIN) return
    if (e.source !== iframe.contentWindow) return

    var msg = e.data
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'wr:ready') {
      iframe.style.visibility = 'visible'
      postHostInfo()
      return
    }
    if (msg.type === 'wr:height') {
      var h = Number(msg.value)
      if (!isFinite(h)) return
      // 夾限防的是自己的 bug：一個算錯的高度會在飯店頁面上
      // 撐出一大塊空白，而對方只會覺得是我們把網站弄壞了。
      iframe.style.height = Math.min(Math.max(h, MIN_H), MAX_H) + 'px'
    }
  })

  function postHostInfo() {
    var w = (iframe.parentNode && iframe.parentNode.clientWidth) || 0
    iframe.contentWindow.postMessage(
      { type: 'wr:host', width: w },
      WR_ORIGIN, // 絕不用 '*'
    )
  }

  if (typeof ResizeObserver === 'function' && iframe.parentNode) {
    new ResizeObserver(postHostInfo).observe(iframe.parentNode)
  } else {
    window.addEventListener('resize', postHostInfo)
  }
})()
```

### 三個容易寫錯的地方

- `postMessage` 的第二個參數**絕不用 `'*'`**。用了等於把訊息廣播給任何
  能取得該 window 參考的頁面。
- `document.currentScript` 只在 script 同步執行期間有值。若日後改成
  動態載入，要改用 `data-` 屬性或 `import.meta.url` 取得自身位置。
- 錯誤**不進畫面**。這段程式跑在飯店的網站上，我們的診斷訊息不該出現在
  對方的頁面。

---

## 7. 尚未定案

| # | 事項 | 需要誰 |
| --- | --- | --- |
| E1 | 放行的宿主 origin 清單（含是否放行 Vercel preview 的萬用子網域） | 專案負責人 |
| E2 | `floating` 模式是否對外提供，或只留 `inline` | 專案負責人 |
| E3 | 嵌入端是否顯示「前往 WITHIN REACH 查看完整資訊」的外連 | 專案負責人（涉及導流與措辭） |
| E4 | 嵌入畫面的最小可用寬度（現有側掛卡需 1760px，飯店側欄常僅 320–400px） | 版面實作時決定 |
