/**
 * 動畫時長常數。
 *
 * 存在的理由：掃描效果的時長同時被三個地方需要 —— MainStage 用它決定何時把
 * `sweeping` 收回 false、AnnotationLayer 用它換算每個標註點的彈出延遲、
 * index.css 的 `--animate-sweep` 是動畫本身。散成三份數字的話，改一個就會有
 * 兩個地方悄悄不同步，而症狀是「光帶被砍在畫面中央」或「標註點在動畫結束後才
 * 冒出來」這種只有人眼看得出、測試抓不到的問題。
 *
 * ⚠️ CSS 那一份沒辦法 import 這裡的值（Tailwind 4 的 theme token 是 CSS 變數，
 * 不吃 JS）。**改動時三處都要一起改**，index.css 的 `--animate-sweep` 註解也
 * 指回這裡。
 */

/** 一鍵總覽掃描光帶掠過整張照片的時長（毫秒） */
export const SWEEP_MS = 1150
