/**
 * 全站文案與視覺常數集中管理。
 * 元件內不得硬編碼任何面向使用者的字串，一律由此匯入。
 */

export const BRAND = {
  name: 'Taiwan Hotel Safety Check',
  shortName: 'Safety Check',
  nameZh: '台灣飯店安全檢測',
  tagline: '無障礙空間第三方認證入口',
} as const

/** 左側 icon rail */
export const RAIL_ITEMS = [
  { id: 'home', label: '總覽' },
  { id: 'search', label: '搜尋房型' },
  { id: 'map', label: '合作飯店地圖' },
  { id: 'settings', label: '設定' },
] as const

export const NAV = {
  certifiedBadge: 'AI 認證通過',
  auditNote: '本月已完成 1,284 個空間實測',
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
  certifiedPill: 'AI 認證通過',
  routeStartLabel: '入口',
  routeEndLabel: '床側／浴室',
  crosshairCaption: '主動線淨寬',
  turningCardTitle: '迴轉半徑',
  turningCardHint: '輪椅 360° 迴轉最小需求 150cm',
  thresholdCardTitle: '高低差檢測',
  thresholdCardHint: '門檻高度低於 2cm 判定為安全',
  thresholdUnit: 'cm',
  spaceTypeLabel: '空間類型',
  hotspotHint: '點擊編號查看實測數據',
  passLabel: '通過',
  warnLabel: '注意',
  closeLabel: '關閉',
} as const

export const CONVERSION = {
  priceLabel: '官網直訂',
  currency: 'NT$',
  perNight: '／晚',
  perksLabel: '直訂限定',
  ctaLabel: '前往官網確認保留',
  ctaSubLabel: '將前往飯店官方訂房頁完成預約',
  toastMessage: '即將前往飯店官網',
  priceLoadingLabel: '正在向飯店訂房系統取得即時房價…',
  promoCode: 'AI-ACCESSIBLE',
} as const

export const SIDEBAR = {
  title: '合作認證飯店',
  mapCaption: '認證據點分布',
  filterLabel: '快速篩選',
  filterAllLabel: '全部',
  emptyLabel: '沒有符合條件的飯店',
  certifiedSpacesLabel: '已認證',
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
  certifiedSince: '認證起始',
  auditCountLabel: '實測項目',
  auditCountUnit: '項',
  certifiedSpacesShort: '認證空間',
} as const

export const CALENDAR = {
  title: '選擇入住日',
  contactLabel: '聯絡飯店',
  weekdays: ['日', '一', '二', '三', '四', '五', '六'],
  nightsUnit: '晚',
} as const

export const FILMSTRIP = {
  title: '空間照片',
  subtitle: '點擊切換實測畫面',
  certifiedTip: '已通過實測',
} as const

export const WIDGET = {
  triggerLabel: 'Safety Check 實測',
  hoverTip: '為長輩與寶貝尋找最安全的房型',
  panelTitle: 'Taiwan Hotel Safety Check',
  panelSubtitle: '本房型無障礙實測摘要',
  closeLabel: '關閉',
  embedNote: '此元件可嵌入飯店官網',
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
