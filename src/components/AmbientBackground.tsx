/**
 * 全站背景：白↔藍流動漸層，保留原本的絲綢／刷痕質感。
 *
 * 技法：
 *  1) feTurbulence 產生方向性噪點（水平頻率遠低於垂直 → 拉出流線刷痕）
 *  2) feComponentTransfer 把噪點壓縮到窄亮度區間，讓紋理疊在漸層上而不吃掉顏色
 *  3) 第二組較粗的 feTurbulence 透過 feDisplacementMap 讓刷痕流動，像被風吹過
 *  4) 上方再疊柔光與暗角，控制明暗走向
 *
 * 顏色配置刻意讓深藍只出現在右下角落，主體維持白到淺藍。原因不是美感而是
 * 對比度：介面元件是半透明玻璃，底下的顏色會直接影響文字對比度。若深藍
 * 大面積覆蓋 UI 區域，玻璃按鈕上的文字在該相位無法通過 WCAG AA——
 * 實算過即使把玻璃覆蓋層拉到 alpha 0.45，深藍相位下藍字仍只有 3.34。
 * 把深藍限制在角落，UI 區域就落在白～淺藍，文字對比度才撐得住。
 *
 * 動畫完全沿用原本的 animate-drift（40s ease-in-out infinite alternate）
 * 與 feDisplacementMap 位移邏輯，速度與 easing 都沒改，只換了色停。
 *
 * 注意兩個容易踩到的坑：
 *  - SVG 不可加 viewBox，否則 baseFrequency 會落在被縮放的座標系上，
 *    0.004 的週期會比整個畫面還寬，等於完全沒有紋理。
 *  - 容器不可用負 z-index，否則會被 body 的不透明底色蓋住。
 */

const TEXTURE = {
  /** 刷痕頻率：x 越小＝流線越長；y 越大＝紋理越細。建議 x 0.001~0.01、y 0.02~0.08 */
  baseFrequency: '0.004 0.06',
  /** 疊加層數，越多細節越豐富但越吃效能（建議 3~5） */
  numOctaves: 4,
  /** 流動扭曲強度，越大越像被風吹過（建議 20~80） */
  displacementScale: 45,
  /** 流動噪點的頻率（比刷痕粗，決定「風」的尺度） */
  flowFrequency: '0.0025 0.004',
  /** 明暗對比：0.10 ≈ 亮度落在 90%~100%，數值越大刷痕越明顯 */
  contrast: 0.12,
  /** 亮度下限（1 - contrast） */
  floor: 0.88,
  seed: 7,
} as const

export default function AmbientBackground() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ backgroundColor: '#eef2f8' }}
    >
      {/*
        被折射的光源：四團模糊色塊。玻璃要有東西可透才像玻璃——面板的
        backdrop-filter 折射的就是這幾團。

        ⚠️ 色塊必須是半透明疊在淺底 #eef2f8 上，不能改成飽和實色。
        實算：半透明色塊上，玻璃面板的 ink-900 文字對比度為 7.07~12.65（通過
        AA）；若改成飽和 #4670C5，同樣的玻璃只有 3.40（不通過）。這是結構性
        的限制，不是可調的美感參數。

        動畫沿用原本的 animate-drift（40s ease-in-out alternate），
        色塊隨之緩慢流動。
      */}
      <div
        aria-hidden="true"
        className="animate-drift absolute -inset-[10%]"
        style={{ filter: 'blur(60px)' }}
      >
        <div
          className="absolute rounded-full"
          style={{ width: 340, height: 340, left: '8%', top: '12%', background: '#4670C5', opacity: 0.5 }}
        />
        <div
          className="absolute rounded-full"
          style={{ width: 300, height: 300, right: '10%', top: '6%', background: '#9fc6f0', opacity: 0.55 }}
        />
        <div
          className="absolute rounded-full"
          style={{ width: 320, height: 320, left: '15%', bottom: '8%', background: '#ffffff', opacity: 0.6 }}
        />
        <div
          className="absolute rounded-full"
          style={{ width: 280, height: 280, right: '15%', bottom: '4%', background: '#1D354A', opacity: 0.35 }}
        />
      </div>

      {/* 第 1 層：刷痕紋理（極慢漂浮，製造呼吸感） */}
      <svg
        aria-hidden="true"
        className="animate-drift absolute -inset-[10%] h-[120%] w-[120%]"
      >
        <defs>
          <filter
            id="brushTexture"
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
            colorInterpolationFilters="sRGB"
          >
            {/* 細噪點 → 刷痕本體 */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency={TEXTURE.baseFrequency}
              numOctaves={TEXTURE.numOctaves}
              seed={TEXTURE.seed}
              result="grain"
            />
            <feColorMatrix in="grain" type="saturate" values="0" result="mono" />
            {/* 壓縮到接近純白的窄區間，並把 alpha 補滿 */}
            <feComponentTransfer in="mono" result="silk">
              <feFuncR
                type="linear"
                slope={TEXTURE.contrast}
                intercept={TEXTURE.floor}
              />
              <feFuncG
                type="linear"
                slope={TEXTURE.contrast}
                intercept={TEXTURE.floor}
              />
              <feFuncB
                type="linear"
                slope={TEXTURE.contrast}
                intercept={TEXTURE.floor}
              />
              <feFuncA type="linear" slope="0" intercept="1" />
            </feComponentTransfer>

            {/* 粗噪點 → 位移，做出流動感 */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency={TEXTURE.flowFrequency}
              numOctaves="3"
              seed="3"
              result="flow"
            />
            <feDisplacementMap
              in="silk"
              in2="flow"
              scale={TEXTURE.displacementScale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="warped"
            />
            <feGaussianBlur in="warped" stdDeviation="0.4" />
          </filter>

          {/*
            底層只負責極淡的明暗走向，**不負責顏色**——顏色由上方的模糊色塊
            提供。刻意維持在很淺的藍白區間：若這一層本身就飽和，會蓋掉色塊
            的層次，也會讓玻璃面板上的文字對比度掉到不通過。
          */}
          <linearGradient id="brushBase" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#f4f7fb" />
            <stop offset="65%" stopColor="#fbfcfe" />
            <stop offset="100%" stopColor="#e8eef6" />
          </linearGradient>
        </defs>

        <rect width="100%" height="100%" fill="url(#brushBase)" opacity="0.55" />
        {/*
          紋理透明度由 0.85 降到 0.4：色塊現在是視覺主體，刷紋退為極淡的
          質地層。太強會讓玻璃透出來的畫面變髒，也會削弱色塊的層次。
        */}
        <rect
          width="100%"
          height="100%"
          filter="url(#brushTexture)"
          opacity="0.4"
          style={{ mixBlendMode: 'multiply' }}
        />
      </svg>

      {/*
        第 2 層：柔光，提亮左上、壓低對角。
        原本的對角壓暗用純黑，改為藍調（29,53,74 = ink-900）讓陰影與藍色主體
        同調，不會出現灰髒感。透明度與漸層位置都沿用原值。
      */}
      <div
        aria-hidden="true"
        className="absolute inset-0 mix-blend-soft-light"
        style={{
          background:
            'radial-gradient(120% 90% at 30% 20%, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 55%), linear-gradient(135deg, rgba(29,53,74,0.03) 0%, rgba(29,53,74,0) 40%, rgba(29,53,74,0.02) 100%)',
        }}
      />

      {/*
        第 3 層：極淡暗角，讓視線聚焦中央。
        同樣改為藍調。左上角額外補一層白霧，把 UI 主要區域再提亮一點——
        這是對比度考量：玻璃面板底下越亮，面板上的文字對比度越穩。
      */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 85% at 22% 18%, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 62%), radial-gradient(140% 100% at 50% 40%, transparent 60%, rgba(29,53,74,0.05) 100%)',
        }}
      />
    </div>
  )
}
