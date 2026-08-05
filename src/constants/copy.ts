/**
 * 全站文案與視覺常數集中管理。
 * 元件內不得硬編碼任何面向使用者的字串，一律由此匯入。
 */

/**
 * ⚠️ 產品定位：本系統**不對外宣稱提供無障礙認證**（企劃書 1.1 節）。
 * 顧客端呈現的是三層信任狀態（飯店已確認／初步偵測／尚無資訊），
 * 而非絕對合格／不合格（1.3 節）。
 *
 * 新增或修改面向顧客的文案時，不得使用「認證」、「認證通過」、
 * 「合格」等具有認證意涵的措辭。狀態文字一律取自
 * `constants/assessment.ts` 的 SOURCE_DISPLAY_STYLE 與 STATUS_DISPLAY。
 */

export const BRAND = {
  /**
   * 英文主標題。
   *
   * WITHIN REACH 的字面意義就是「可及」，對應中文的專業術語「可及性」
   * （accessibility）。相對於工程感較重的字眼，這個說法帶有「這個地方對你
   * 而言是可以到達的」這層溫度，符合包容所有人的定位。
   */
  name: 'WITHIN REACH',
  shortName: 'WITHIN REACH',
  /**
   * 中文副標題。
   *
   * 用「可及性」而非「無障礙」：
   * 「可及性」是你們 seed data 來源文件所用的術語（弱勢群組可及性空間
   * 全場域設施規範尺寸百科總彙整），在通用設計領域是正式用詞。語感上也更
   * 正面——「無障礙」是負面表述（消除障礙），「可及性」是正面的（人人可及）。
   * 註：台灣建築法規母法用的是「無障礙」（建築技術規則第十章），法規引述時
   * 仍應沿用該詞。
   *
   * ⚠️ 刻意不用「檢測」：
   * 「檢測」暗示系統具備量測權威。企劃書 1.2 節明確指出 AI 不產生精確數值
   * 判定，所有對外顯示的精確數值來源必須是飯店自填或現場實測；1.1 節也明訂
   * 系統不對外宣稱提供認證。用「檢測」會重新引入我們才剛從文案裡移除的
   * 過度宣稱。「資訊平台」如實反映系統實際做的事。
   */
  nameZh: '飯店可及性空間資訊平台',
  tagline: '可及性空間資訊參考平台',
  /** 頂部標題區的一句話功能說明 */
  headerNote: '彙整飯店可及性空間資訊，分層標示每筆資料的來源與可信度',
} as const

/** 左側 icon rail */
export const RAIL_ITEMS = [
  { id: 'home', label: '總覽' },
  { id: 'search', label: '搜尋房型' },
  { id: 'map', label: '合作飯店地圖' },
  { id: 'settings', label: '設定' },
] as const

export const NAV = {
  certifiedBadge: '飯店已確認資訊',
  /*
   * 已移除 `auditNote: '本月已更新 1,284 個空間資訊'`。
   *
   * 1,284 是憑空寫死的數字，沒有任何統計來源。它沒有被任何元件使用，所以
   * 目前還沒有騙到人——但它就擺在這裡等著被接線，接上的那一刻就是一句
   * 對顧客的不實陳述。與 price: 0 會渲染成「NT$ 0」是同一類問題：
   * **看起來像事實的假值**。
   *
   * 若日後真要顯示更新量，數字必須來自 API 的實際統計，不得回填預設值；
   * 取不到就整句不顯示（憲章原則 V：誠實表態優於推測填充）。
   */
  searchPlaceholder: '搜尋飯店、地區或房型',
  profileName: '訪客',
  profileInitial: 'G',
} as const

/** 三種疊加檢視模式 */
export const VIEW_MODES = [
  { id: 'route', label: '動線透視' },
  { id: 'hotspots', label: '關鍵熱點' },
  { id: 'threshold', label: '高低差' },
] as const

export type ViewModeId = (typeof VIEW_MODES)[number]['id']

export const MAIN_STAGE = {
  certifiedPill: '飯店已確認資訊',
  /** 尚無資訊時顯示的佔位符 —— 不以推測值填充（企劃書 1.3 節） */
  noDataValue: '—',
  routeStartLabel: '入口',
  routeEndLabel: '床側／浴室',
  crosshairCaption: '主動線淨寬',
  turningCardTitle: '迴轉半徑',
  /**
   * ⚠️⚠️ **這兩張卡片的 hint 不得出現任何法規門檻數值。**
   *
   * 原為「輪椅 360° 迴轉最小需求 150cm」，中途一度改成「參考值 150cm」——
   * 那只軟化了語氣，數字還在，違規沒有解除。憲章「未解決的治理風險」與
   * FR-007 禁的是**顯示具體法規門檻數值**本身，不是禁某種措辭：
   * `regulation_standards.verified_by_legal` 46 筆全為 FALSE，平台目前
   * 沒有任何一個門檻值是經法務核對過的。
   *
   * ⚠️ 也**不可以改成從 API 拿 `regulation_threshold`**。那只是把同一個
   * 數字換一個來源，違規完全一樣（W1 實測 API 確實回傳 "150"）。
   *
   * 所以改寫成完全不含數值、也不含門檻概念的句子：只說明這項尺寸為什麼
   * 重要、以及該向誰確認。150cm 本來也不是普世值——不同輪椅型號與使用者
   * 所需空間本就不同，拿掉單一數字反而更誠實。
   *
   * 卡片上方顯示的 `photo.turningRadiusCm` 是**飯店回報的實測值**，不是
   * 法規門檻，不在此限，維持顯示。
   */
  turningCardHint: '所需迴轉空間因輪椅型號與使用者而異，請依實際需求對照',
  /** 與 VIEW_MODES 的 threshold 標籤一致，不用「檢測」（見 BRAND.nameZh 註解） */
  thresholdCardTitle: '高低差',
  /**
   * ⚠️ 同 turningCardHint：不得出現法規門檻數值。
   *
   * 這一句改過兩次。最早是「門檻高度低於 2cm 判定為安全」——「安全」是比
   * 「合格」更強的宣稱，通行安全取決於使用者的輔具與體況，不是單一數值能
   * 斷定的。後來改成「無障礙通行參考門檻 2cm 以下」，拿掉了判定語氣，
   * 但**門檻數值仍在**，仍然違反 FR-007。這次一併移除數值。
   *
   * 卡片上方的 `photo.thresholdCm` 是飯店回報的實測值，維持顯示。
   */
  thresholdCardHint: '高低差會影響輪椅與推車通行，實際狀況請向飯店確認',
  thresholdUnit: 'cm',
  /**
   * 照片下方的總覽按鈕。
   *
   * 原為「一鍵檢測」。Phase 1 沒有 AI（企劃書 5.1 節），這個按鈕實際做的是把
   * 已有資訊一次攤開並統計來源分佈，不執行任何量測，「檢測」會讓使用者以為
   * 系統剛做了分析。已依本檔案先前記錄的建議改為「一鍵總覽」。
   */
  quickScanLabel: '一鍵總覽',

  /* ---------- 照片初判 ---------- */

  /** 選擇本機照片。刻意不叫「上傳」——照片留在瀏覽器，沒有送到任何地方保存 */
  pickPhotoLabel: '選擇照片',

  /** 本機照片的說明文字。空間類型要等模型初判才知道，在那之前不預設任何分類 */
  pickedPhotoCaption: '待初判',

  /** 初判完成後照片的說明文字。膠囊顯示為「浴室｜初判結果」，不重複空間類型 */
  scannedCaption: '初判結果',

  photoReadFailed: '這個檔案讀不出來，請換一張圖片',

  /**
   * 初判失敗的通用訊息。
   *
   * 具體原因（未設金鑰、圖片過大、上游錯誤）由 aiScan 的 ScanError 帶出，
   * 這一句只在拿不到具體原因時使用。
   */
  scanFailed: '初判沒有完成，請稍後再試',

  /**
   * 初判結果的措辭。
   *
   * ⚠️ 用「找到 N 個可留意的位置」而不是「檢測到 N 個項目」：這一層的輸出是
   * 系統的初步判斷，尚未經飯店確認，措辭不能讓人以為那是量測結果。
   */
  scanFoundPrefix: '初步找到 ',
  scanFoundSuffix: ' 個可留意的位置，每一項都需由飯店確認',
  scanFoundNothing:
    '這張照片沒有找到可留意的位置。換一張角度更完整的照片可能有幫助',
  spaceTypeLabel: '空間類型',
  hotspotHint: '點擊編號查看空間資訊',
  closeLabel: '關閉',
} as const
// 原本的 passLabel / warnLabel 已移除：判定狀態的文字現在由
// constants/assessment.ts 的 STATUS_DISPLAY 單一來源提供，且已擴為三態。
// 這兩個常數原本也沒有任何元件使用。

export const CONVERSION = {
  priceLabel: '官網直訂',
  currency: 'NT$',
  perNight: '／晚',
  perksLabel: '直訂限定',
  ctaLabel: '前往官網確認保留',
  ctaSubLabel: '將前往飯店官方訂房頁完成預約',
  toastMessage: '即將前往飯店官網',
  /**
   * ⚠️ 原為「正在向飯店訂房系統取得即時房價…」。**那句話是假的。**
   *
   * `usePriceReady` 是一個純 `setTimeout(1500)`，它自己的註解就寫著「模擬向
   * 飯店 PMS 取得即時房價的延遲」。專案裡沒有任何房價端點，價格來自 mock
   * 資料（API 模式下 `Hotel.price` 甚至是 undefined）。沒有任何連線發生。
   *
   * 而這串是 `SkeletonPrice` 上 `role="status"` 的 `aria-label` ——
   * **只有螢幕閱讀器使用者聽得到它。** 視覺使用者看到的只是骨架動畫，
   * 不會被告知任何事；唯一被明確告知的那群人，被告知的是一件沒發生的事。
   * 在一個無障礙產品裡，這是最不能放假話的位置。
   *
   * 改為只陳述介面狀態，不宣稱任何資料來源或連線行為。
   */
  priceLoadingLabel: '房價載入中',
  /**
   * ⚠️ 原為 `AI-ACCESSIBLE`。憲章原則 I 的適用範圍明文包含**促銷代碼**。
   *
   * 那一串讀起來是「AI 判定為可及」，同時踩兩條不可協商的原則：
   *   原則 I  —— 平台不對外宣稱可及性的判定
   *   原則 II —— AI 估算值絕不當作事實顯示
   * 而 Phase 1 根本沒有 AI（企劃書 5.1 節），連估算都不存在。
   *
   * ⚠️ 促銷代碼是**最難收回**的一種文案。它會進到 `buildBookingDeepLink`
   * 組出的網址、飯店的行銷素材、以及使用者互相轉貼的訊息裡——文案改一次
   * 全站就更新了，但已經散出去的網址不會跟著改。
   *
   * 命名原則：**講這個代碼是什麼，不要講它證明了什麼。**
   * `WR-DIRECT` = WITHIN REACH 的官網直訂活動代號，與 perksLabel「直訂限定」
   * 對應。不含 accessible / certified / verified / safe / AI 任何一個字，
   * 因此不可能被讀成判定結果。
   */
  promoCode: 'WR-DIRECT',
} as const

export const SIDEBAR = {
  title: '合作飯店',
  mapCaption: '合作飯店分布',
  filterLabel: '快速篩選',
  filterAllLabel: '全部',
  /** 有標籤資料、但沒有飯店同時符合所選標籤時使用 */
  emptyLabel: '沒有符合條件的飯店',
  /**
   * 沒有任何標籤資料可供篩選時使用（與 emptyLabel 是**兩種不同的空狀態**）。
   *
   * 背景：`hotels` 表沒有標籤欄位，所以 API 模式下每一間飯店的 `tags` 都是
   * undefined。M 在篩選時把 undefined 判為不命中，那是對的——把「未知」當成
   * 「符合」等於替飯店做出我們無法佐證的宣稱（憲章原則 V）。但代價是使用者
   * 一選標籤就得到 0 筆，而畫面不解釋為什麼。
   *
   * ⚠️ 措辭的關鍵：**「沒有資料」不等於「這些飯店沒有這些特性」。**
   * 若沿用 emptyLabel 的「沒有符合條件的飯店」，顧客會讀成「這幾間都不孝親
   * 友善、不推車友善」——那是一句我們毫無根據的負面斷言，比不解釋更糟。
   * 所以主詞必須是平台的資料狀態，不是飯店的性質。這與 REVIEW.unreviewed
   * 的處理是同一個原則：陳述平台有沒有這筆資料，不替資料本身打分。
   *
   * ⚠️ 尚未接線。消費端是 HotelSidebar 的兩處空狀態（桌機與行動版各一），
   * 而 HotelSidebar 正在 PR #44 的改動範圍內，等 #44 合併後才接，避免衝突。
   */
  noTagDataLabel: '目前沒有可篩選的標籤資料',
  noTagDataHint:
    '平台尚未取得這些飯店的標籤資訊，這不代表它們不具備這些特性。' +
    '清除標籤即可查看全部飯店。',
  certifiedSpacesLabel: '已確認',
  spacesUnit: '個空間',
  countUnit: '間',
  ratingLabel: '評分',
  priceLevelLabel: '價位',
} as const

/** 飯店資訊頁：設施圖示 */
export const FACILITIES = [
  { id: 'bed', label: '無障礙床型' },
  { id: 'bath', label: '無門檻淋浴' },
  { id: 'wifi', label: '全區網路' },
  { id: 'parking', label: '無障礙車位' },
  { id: 'elevator', label: '直達電梯' },
  { id: 'breakfast', label: '客房早餐' },
] as const

export type FacilityId = (typeof FACILITIES)[number]['id']

export const DETAIL = {
  addressLabel: '地址',
  facilityLabel: '房型設施',
  descriptionLabel: '空間說明',
  pricingLabel: '房價明細',
  baseRateLabel: '房價',
  taxLabel: '稅金與服務費',
  totalLabel: '合計',
  nightsLabel: '晚',
  certifiedSince: '資訊提供起始',
  auditCountLabel: '空間資訊項目',
  auditCountUnit: '項',
  certifiedSpacesShort: '已確認空間',
} as const

/**
 * 免責聲明。企劃書 11.4 節：正式上線前需請法律顧問確認措辭，明確表達
 * 「本平台資訊僅供參考，非官方認證」。
 *
 * TODO 以下為暫定文字，**尚未經法務確認**。上線前必須確認措辭。
 *
 * ⚠️ 本檔開頭的禁令不適用於這一段，不要「順手修掉」。
 * 「認證」「合格」在這裡是**否定式**用法——免責聲明的作用正是明講本平台
 * 不提供什麼。改成模糊說法反而使聲明失去效力。禁令針對的是對外宣稱，
 * 不是對外否認。
 *
 * ⚠️ 這個常數在此之前沒有任何元件 import，因此被 tree-shake 掉：
 * production bundle 裡搜不到任何一句免責文字，全隊卻都以為畫面上已經有了。
 * **定義好了不等於顯示得出來。** 日後新增文案常數時，同一個 PR 內若沒有
 * 接線，就在這裡留下未接線的註記，別讓下一個人再誤判一次。
 */
export const DISCLAIMER = {
  short: '本平台資訊僅供參考，非官方無障礙認證',
  long:
    '本平台呈現的無障礙空間資訊，來源為飯店自行提供確認或系統自照片初步偵測，' +
    '並非官方無障礙認證，亦不構成任何合格與否的判定。實際空間條件請於入住前' +
    '直接向飯店確認。',
  /** 以下三個供元件端的展開／收合使用（元件接線由 M 負責） */
  expandLabel: '查看完整聲明',
  collapseLabel: '收合',
  ariaLabel: '免責聲明',
} as const

/**
 * 平台審核標示（T015）。
 *
 * ⚠️ 這一段的措辭是「選擇性審核」這個決策能否成立的關鍵。寫壞了不是文案
 * 瑕疵，是整個決策失效 —— 見 FR-022 與 contracts/customer-api.md 的三條硬規則。
 *
 * 三件必須守住的事：
 *
 * 1. **審核狀態與資料來源是兩個獨立維度，MUST NOT 合併為單一標示。**
 *    「飯店已確認＋尚未查核」與「飯店已確認＋已查核」都是正常狀態。
 *    措辭不得讓兩者看起來像同一條軸上的高低，否則顧客會把兩個維度讀成
 *    一個四級評等。
 *
 * 2. **「尚未查核」MUST NOT 暗示該筆資料有問題或不可信（FR-022）。**
 *    做法：主詞一律是「平台」，不是「這筆資料」。寫「平台尚未查核」，
 *    不寫「此資料未經查核」—— 前者陳述平台做了什麼，後者聽起來像在替
 *    資料本身打折。未審核只表示平台還沒查，來源分級與可信度完全不變。
 *
 * 3. **不用「未驗證」。** `source` 的 `unverified`（尚無資訊）已經佔住這個
 *    語感，兩個維度共用同一個詞會直接混淆，正好違反第 1 點。
 *
 * 同樣適用本檔開頭的禁令：不得出現「認證」「合格」「通過／未通過」。
 * 「查核」是中性動作詞，不帶合格與否的判定意涵，刻意選它。
 *
 * ⚠️ **尚未接線**（沿用 DISCLAIMER 那段的教訓：定義好了不等於顯示得出來）。
 * 消費端是 T016 的 `HotspotPopover`，屬於 M 的領域。在 M 接線之前，
 * production bundle 裡搜不到這些字串。
 *
 * ⚠️ 給 T014 的 `REVIEW_DISPLAY`（`src/constants/assessment.ts`，M 的領域）：
 * 請 **import 這裡的字串**，不要另外寫一份。措辭由 W1 審過，複製一份出去
 * 就會各自漂移，FR-022 的把關等於失效。那邊只放圖示與樣式即可。
 */
export const REVIEW = {
  reviewed: {
    label: '平台已查核',
    hint: '平台已依下方查核範圍檢視過這筆資料',
  },
  unreviewed: {
    label: '平台尚未查核',
    /*
     * 這一句是 FR-022 的全部重量所在，兩個半句都不能少：
     * 前半說明平台還沒做這件事，後半明講這不改變資料本身。
     * 只留前半，顧客就會自行把「尚未查核」補完成「大概有問題」。
     */
    hint: '平台尚未查核這筆資料。這不影響它的可信度 —— 資料來源請見該項目的標示',
  },
  /** 審核標示可展開為查核範圍說明（T016 由 M 接線，需 aria-expanded 與鍵盤操作） */
  scope: {
    expandLabel: '平台查核了哪些項目',
    collapseLabel: '收合查核範圍',
    ariaLabel: '平台查核範圍',
    itemsTitle: '查核範圍包含',
    /*
     * ⚠️ `excludes` MUST 與 `items` 一併顯示。只顯示查核了什麼，顧客會自行
     * 推論範圍比實際更廣 —— FR-021 明訂僅告知「已審核」而不說明範圍即違反
     * FR-017。這個標題不是裝飾，是規格要求的一部分。
     */
    excludesTitle: '查核範圍不包含',
  },
} as const

export const CALENDAR = {
  title: '選擇入住日',
  contactLabel: '聯絡飯店',
  weekdays: ['日', '一', '二', '三', '四', '五', '六'],
  nightsUnit: '晚',
} as const

export const FILMSTRIP = {
  title: '空間照片',
  subtitle: '點擊切換空間畫面',
  certifiedTip: '飯店已確認',
} as const

/**
 * 可嵌入飯店官網的浮動入口。
 *
 * ⚠️ 這裡的三處措辭原本是全站宣稱最過度的地方，已一併修正：
 * - 「AI 空間安全實測」是舊產品名，且「實測」宣稱系統具備量測權威
 *   （企劃書 1.2 節：AI 不產生精確數值判定）。
 * - 「最安全」是最高級宣稱，比「認證」更難成立——系統連合格與否都不判定，
 *   更不可能排序出「最」安全的房型。
 * 這個元件會出現在飯店自己的官網上，措辭的宣稱責任比站內更重。
 */
export const WIDGET = {
  /** 浮動按鈕只有圖示，這串是 aria-label，因此用動作描述而非品牌名 */
  triggerLabel: '查看本房型可及性空間資訊',
  hoverTip: '為長輩與孩子查看房型可及性資訊',
  panelTitle: 'WITHIN REACH 可及性資訊',
  panelSubtitle: '本房型無障礙資訊摘要',
  closeLabel: '關閉',
  embedNote: '此元件可嵌入飯店官網',
} as const

/**
 * 飯店管理後台。
 *
 * 後台是給飯店員工用的，不是顧客介面，因此語氣是操作導向而非行銷導向。
 * 但**判定狀態的措辭仍受同一套限制**——後台顯示的「符合參考門檻」最終會
 * 變成顧客端看到的東西，不可在這裡改口為「合格」「通過」。
 */
export const ADMIN = {
  title: '飯店管理後台',
  /** 未接真實 API 時的明示標示，避免把示範資料當成真實資料 */
  mockBadge: '示範資料',
  mockNote: '後台端點尚未上線，目前顯示的是示範資料，填寫不會真的寫入。',

  nav: {
    dashboard: '總覽',
    pending: '待填資料',
    upload: '上傳照片',
    consent: '公開設定',
  },

  dashboard: {
    totalLabel: '空間資訊項目',
    confirmedLabel: '已確認',
    pendingLabel: '待填',
    lastUpdatedLabel: '上次更新',
    /** last_updated_at 為 null 時顯示這個，不可顯示 Invalid Date */
    lastUpdatedUnknown: '尚無紀錄',
    lastUpdatedNote: '更新時間欄位尚未啟用，暫時無法顯示。',
  },

  pending: {
    title: '待填資料',
    subtitle: '這些項目尚無可信來源，填入實際量測值後會標示為「飯店已確認」。',
    emptyLabel: '目前沒有待填項目',
    valueLabel: '實際量測值',
    /*
     * 已移除 `referenceLabel: '參考門檻'`。
     *
     * 它唯一的用途是替 regulation_threshold 的數值加標題，而該欄位已依
     * owner 裁決自 API 移除（未經法務核對的法規門檻不得對外，飯店端也是
     * 對外）。標題留著只會誘使下一個人再把數字接回來。
     *
     * 要在後台表達判定，用 status；要表達級距，用 tier_label。
     */
    saveLabel: '儲存',
    savingLabel: '儲存中…',
    clearLabel: '撤回此值',
    /** 撤回會讓該項退回「尚無資訊」，要讓使用者知道後果 */
    clearHint: '撤回後這個項目會回到待填狀態，顧客端不再顯示數值。',
  },

  upload: {
    title: '上傳空間照片',
    fileLabel: '選擇照片',
    spaceTypeLabel: '空間類型',
    /**
     * ⚠️ 企劃書 3.2.4 節：不趁上傳時問就永遠補不回來。
     * 必須是明確的二選一，不可有預設值。
     */
    referenceObjectLabel: '照片中是否有已知尺寸的參考物？',
    referenceObjectHint:
      '例如信用卡、A4 紙、捲尺。日後要從照片推算尺寸時需要它校正比例，事後無法補問。',
    referenceObjectYes: '有',
    referenceObjectNo: '沒有',
    referenceObjectRequired: '請選擇是否有參考物，這一項不能略過。',
    submitLabel: '上傳',
  },

  consent: {
    title: '公開設定',
    /**
     * ⚠️ 不可預設勾選。這個開關直接決定資料會不會對顧客公開，
     * 預設勾選等同於代替飯店做了同意的意思表示。
     */
    checkboxLabel: '同意將本飯店的可及性空間資訊公開於顧客端',
    description:
      '未同意前，本飯店不會出現在任何顧客端頁面。同意後可隨時取消，取消後立即停止顯示。',
    onLabel: '已同意公開',
    offLabel: '未同意公開',
    saveLabel: '儲存設定',
  },

  /** 契約 0.1：404 不代表資料不存在，UI 只能說無法取得 */
  errorUnavailable: '無法取得資料',
  errorAuth: '沒有存取權限',
  errorGeneric: '發生錯誤，請稍後再試',
  retryLabel: '重新載入',
  loadingLabel: '載入中…',
} as const

export const A11Y_TAGS = ['孝親友善', '推車友善', '樂齡防滑'] as const
export type A11yTag = (typeof A11Y_TAGS)[number]

export const SPACE_TYPES = ['玄關', '浴室', '臥室', '走道'] as const
export type SpaceType = (typeof SPACE_TYPES)[number]

/** 依需求改寫 Unsplash 的寬度參數，避免縮圖載入原尺寸 */
export function withWidth(url: string, width: number): string {
  return url.replace(/([?&])w=\d+/, `$1w=${width}`)
}

/** Deep link 的模擬入住日（Prototype 固定為今日 +14 天，共 1 晚） */
export const STAY_OFFSET_DAYS = 14
export const STAY_NIGHTS = 1
