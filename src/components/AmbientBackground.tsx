/**
 * 全站背景：柔和的白色絲綢／羽毛／刷痕流動質感。
 *
 * 技法：
 *  1) feTurbulence 產生方向性噪點（水平頻率遠低於垂直 → 拉出流線刷痕）
 *  2) feComponentTransfer 把噪點壓縮到「接近純白」的窄亮度區間，避免變成灰底
 *  3) 第二組較粗的 feTurbulence 透過 feDisplacementMap 讓刷痕流動，像被風吹過
 *  4) 上方再疊柔光與暗角，控制明暗走向、避免整片死白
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
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-white">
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

          {/* 底層明暗走向：左上亮、右下略沉 */}
          <linearGradient id="brushBase" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#f3f3f3" />
            <stop offset="65%" stopColor="#fafafa" />
            <stop offset="100%" stopColor="#ededed" />
          </linearGradient>
        </defs>

        <rect width="100%" height="100%" fill="url(#brushBase)" />
        <rect
          width="100%"
          height="100%"
          filter="url(#brushTexture)"
          opacity="0.85"
          style={{ mixBlendMode: 'multiply' }}
        />
      </svg>

      {/* 第 2 層：柔光，提亮左上、壓低對角 */}
      <div
        aria-hidden="true"
        className="absolute inset-0 mix-blend-soft-light"
        style={{
          background:
            'radial-gradient(120% 90% at 30% 20%, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 55%), linear-gradient(135deg, rgba(0,0,0,0.03) 0%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.02) 100%)',
        }}
      />

      {/* 第 3 層：極淡暗角，讓視線聚焦中央 */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(140% 100% at 50% 40%, transparent 60%, rgba(0,0,0,0.04) 100%)',
        }}
      />
    </div>
  )
}
