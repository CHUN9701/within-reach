/**
 * 單色城市道路網（純程序繪製，無外部資源）。
 * 作為右欄面板的透明底圖，飯店卡疊在其上。
 */

interface Props {
  /** 標記點（百分比座標） */
  points: { id: string; x: number; y: number; active: boolean }[]
}

const ROADS_MAJOR = [
  'M0 26 H100',
  'M0 58 H100',
  'M0 82 H100',
  'M22 0 V100',
  'M58 0 V100',
  'M84 0 V100',
]

const ROADS_MINOR = [
  'M0 14 H100',
  'M0 40 H100',
  'M0 70 H100',
  'M0 92 H100',
  'M10 0 V100',
  'M36 0 V100',
  'M46 0 V100',
  'M70 0 V100',
  'M94 0 V100',
]

/** 斜向幹道與水岸，避免格線太機械 */
const DIAGONALS = ['M0 96 L44 58 L72 44 L100 30', 'M0 8 L30 26 L58 34 L100 20']

const BLOCKS = [
  { x: 24, y: 28, w: 11, h: 10 },
  { x: 60, y: 60, w: 9, h: 9 },
  { x: 47, y: 84, w: 10, h: 7 },
  { x: 86, y: 41, w: 7, h: 8 },
]

export default function CityMap({ points }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
    >
      {/* 街廓 */}
      {BLOCKS.map((b) => (
        <rect
          key={`${b.x}-${b.y}`}
          x={b.x}
          y={b.y}
          width={b.w}
          height={b.h}
          rx="1.5"
          fill="rgb(0 0 0 / 0.045)"
        />
      ))}

      {/* 次要道路 */}
      {ROADS_MINOR.map((d) => (
        <path
          key={d}
          d={d}
          stroke="rgb(0 0 0 / 0.07)"
          strokeWidth="0.4"
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      ))}

      {/* 主要道路 */}
      {ROADS_MAJOR.map((d) => (
        <path
          key={d}
          d={d}
          stroke="rgb(0 0 0 / 0.13)"
          strokeWidth="1.1"
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      ))}

      {/* 斜向幹道 */}
      {DIAGONALS.map((d) => (
        <path
          key={d}
          d={d}
          stroke="rgb(0 0 0 / 0.16)"
          strokeWidth="1.4"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      ))}

      {/* 飯店標記 */}
      {points.map((p) => (
        <g key={p.id}>
          {p.active && (
            <circle
              cx={p.x}
              cy={p.y}
              r="3.4"
              fill="none"
              stroke="rgb(0 0 0 / 0.35)"
              strokeWidth="0.8"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <circle
            cx={p.x}
            cy={p.y}
            r={p.active ? 1.6 : 1.1}
            fill={p.active ? '#1c1c1e' : 'rgb(0 0 0 / 0.32)'}
          />
        </g>
      ))}
    </svg>
  )
}
