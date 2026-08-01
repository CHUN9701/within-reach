/**
 * 側掛玻璃卡內的迷你示意圖（純 SVG，無外部資源）。
 * 嚴格單色：pass 用深黑實線、warn 用中灰虛線，靠形態與線型區分而非顏色。
 */

interface TurningProps {
  radiusCm: number
  pass: boolean
}

/** 迴轉半徑俯視示意 */
export function TurningRadiusDiagram({ radiusCm, pass }: TurningProps) {
  const stroke = pass ? 'var(--color-signal-500)' : 'var(--color-caution-500)'
  const fill = pass ? 'rgb(0 0 0 / 0.08)' : 'rgb(0 0 0 / 0.035)'

  return (
    <svg viewBox="0 0 120 82" className="h-auto w-full" role="presentation">
      {/* 房間角落 */}
      <path
        d="M8 6 H112 M8 6 V60 H112"
        fill="none"
        stroke="rgb(0 0 0 / 0.18)"
        strokeWidth="1.5"
      />
      {/* 迴轉圓 */}
      <circle
        cx="60"
        cy="34"
        r="22"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.5"
        strokeDasharray={pass ? '4 3' : '2 3'}
      />
      {/* 直徑箭頭 */}
      <path
        d="M38 34 H82"
        stroke={stroke}
        strokeWidth="1.5"
        markerStart="url(#arrL)"
        markerEnd="url(#arrR)"
      />
      <defs>
        <marker id="arrL" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M6 0 L0 3 L6 6 Z" fill={stroke} />
        </marker>
        <marker id="arrR" markerWidth="6" markerHeight="6" refX="1" refY="3" orient="auto">
          <path d="M0 0 L6 3 L0 6 Z" fill={stroke} />
        </marker>
      </defs>
      {/* 使用者示意 */}
      <circle cx="60" cy="34" r="5.5" fill={stroke} opacity="0.9" />
      <circle cx="60" cy="34" r="9.5" fill="none" stroke={stroke} strokeWidth="1" opacity="0.5" />
      <text
        x="60"
        y="76"
        textAnchor="middle"
        fontSize="9"
        fill="rgb(38 38 38)"
        fontWeight="500"
      >
        Ø {radiusCm} cm
      </text>
    </svg>
  )
}

interface ThresholdProps {
  heightCm: number
  pass: boolean
}

/** 門檻高低差剖面示意 */
export function ThresholdProfile({ heightCm, pass }: ThresholdProps) {
  const stroke = pass ? 'var(--color-signal-500)' : 'var(--color-caution-500)'
  const fill = pass ? 'rgb(0 0 0 / 0.10)' : 'rgb(0 0 0 / 0.05)'
  // 以 2cm 為視覺上限做比例縮放
  const h = Math.max(2, Math.min(18, (heightCm / 2) * 12))

  return (
    <svg viewBox="0 0 120 60" className="h-auto w-full" role="presentation">
      {/* 地坪剖面 */}
      <path
        d={`M6 46 H52 L60 ${46 - h} H114 V54 H6 Z`}
        fill={fill}
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeDasharray={pass ? undefined : '3 2'}
      />
      {/* 高度標註 */}
      <path
        d={`M46 46 V${46 - h}`}
        stroke={stroke}
        strokeWidth="1.25"
        markerStart="url(#tArrD)"
        markerEnd="url(#tArrU)"
      />
      <defs>
        <marker id="tArrU" markerWidth="6" markerHeight="6" refX="3" refY="1" orient="auto">
          <path d="M0 6 L3 0 L6 6 Z" fill={stroke} />
        </marker>
        <marker id="tArrD" markerWidth="6" markerHeight="6" refX="3" refY="5" orient="auto">
          <path d="M0 0 L3 6 L6 0 Z" fill={stroke} />
        </marker>
      </defs>
      {/* 水平基準虛線 */}
      <path
        d="M6 46 H114"
        stroke="rgb(0 0 0 / 0.22)"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <text
        x="60"
        y="16"
        textAnchor="middle"
        fontSize="10"
        fill="rgb(38 38 38)"
        fontWeight="500"
      >
        {heightCm} cm
      </text>
    </svg>
  )
}
