import type { Hotel } from '../data/hotels'
import { CONVERSION, STAY_NIGHTS, STAY_OFFSET_DAYS } from '../constants/copy'

function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export interface StayDates {
  checkin: string
  checkout: string
}

/** 由「距今天數」換算入住／退房日；預設為今日 +14 天、住 1 晚 */
export function getStayDates(offsetDays: number = STAY_OFFSET_DAYS): StayDates {
  const checkin = addDays(new Date(), offsetDays)
  return {
    checkin: toISODate(checkin),
    checkout: toISODate(addDays(checkin, STAY_NIGHTS)),
  }
}

/** 組裝飯店官網 deep link（帶回認證來源與直訂優惠代碼） */
export function buildBookingDeepLink(
  hotel: Hotel,
  offsetDays: number = STAY_OFFSET_DAYS,
): string {
  const { checkin, checkout } = getStayDates(offsetDays)
  const params = new URLSearchParams({
    hotelId: hotel.id,
    checkin,
    checkout,
    promoCode: CONVERSION.promoCode,
  })
  // 房型只存在於 mock 資料。缺值時不要放一個字面上的 "undefined" 進 query
  // string —— 那會被飯店的訂房系統當成一個真的房型代碼。
  if (hotel.roomName) params.set('roomType', hotel.roomName)
  return `${hotel.bookingBaseUrl}?${params.toString()}`
}
