import { createRoot } from 'react-dom/client'
import styles from './widget.css?inline'
import hotels from '../data/hotels'
import Widget from './Widget'

/**
 * 嵌入式 widget 的啟動器。
 *
 * 飯店端只需要兩行：
 *
 *   <div data-within-reach data-hotel="taipei-01"></div>
 *   <script src="./wr-widget.js"></script>
 *
 * ## 為什麼掛在 Shadow DOM 而不是直接渲染進宿主的 DOM
 *
 * 兩個方向的隔離，兩個都不是可有可無的：
 *
 * **往外**：Tailwind 的 preflight 會重設 `*`、清掉預設 margin、改
 * box-sizing。那些規則若進了飯店官網的全域樣式，會把對方整個網站的排版
 * 弄壞，而且是我們造成的。嵌入元件把宿主網站弄壞一次，就不會有第二次機會。
 *
 * **往內**：宿主的 CSS 進不來，所以飯店（或任何能改那頁樣式的人）無法用
 * 一行 `display:none` 把免責聲明藏掉。FR-006 要求任何顯示數值的畫面 MUST
 * 可見免責聲明——資訊放在別人的網站上時，這條只能靠技術邊界保證。
 *
 * ⚠️ Shadow DOM 不是萬能：宿主仍可隱藏整個容器元素。但那會讓整塊消失，
 * 不是選擇性地拿掉免責聲明後保留數值——後者才是真正的風險。
 */

const CONTAINER_SELECTOR = '[data-within-reach]'

function mountInto(host: HTMLElement) {
  if (host.shadowRoot) return // 重複執行時不重掛

  const hotelId = host.dataset.hotel
  const photoId = host.dataset.photo

  const hotel = hotelId
    ? hotels.find((h) => h.id === hotelId)
    : hotels[0]

  if (!hotel) {
    /*
     * 靜默失敗。
     *
     * 這段程式跑在飯店的網站上，我們的錯誤訊息不該出現在對方的頁面——
     * 那看起來像是飯店自己的網站壞了。診斷資訊只進 console。
     */
    console.error('[within-reach] 找不到飯店：', hotelId)
    return
  }

  const photo = photoId
    ? hotel.photos.find((p) => p.id === photoId)
    : hotel.photos[0]

  if (!photo) {
    console.error('[within-reach] 找不到照片：', photoId)
    return
  }

  const shadow = host.attachShadow({ mode: 'open' })

  const style = document.createElement('style')
  style.textContent = styles
  shadow.appendChild(style)

  const mountPoint = document.createElement('div')
  shadow.appendChild(mountPoint)

  createRoot(mountPoint).render(
    <Widget
      photo={photo}
      hotelName={hotel.name}
      /*
       * 目前資料一律來自打包進來的 mock。
       *
       * 之後改接 API 時，這個旗標要跟著資料來源走，不能寫死成 false——
       * 「示範資料」的標示錯誤地消失，比它多出現一次嚴重得多。
       */
      demoData
    />,
  )
}

function boot() {
  document
    .querySelectorAll<HTMLElement>(CONTAINER_SELECTOR)
    .forEach(mountInto)
}

// script 可能在容器之前載入（宿主把 <script> 放在 <head>），兩種時機都要接
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot)
} else {
  boot()
}
