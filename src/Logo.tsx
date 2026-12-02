/** Ícone da balança: as cores vêm dos tokens --logo-* e seguem o tema. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect className="logo-tile" x="1" y="1" width="98" height="98" rx="24" />
      <g transform="translate(50 52) scale(.82) translate(-50 -52)">
        <path className="logo-ink" d="M50 34V74M36 78H64M20 34H80" strokeWidth="6" />
        <path className="logo-ink" d="M20 34L10 54M20 34L30 54M80 34L70 54M80 34L90 54" strokeWidth="3" />
        <path className="logo-pan-left" d="M8 54H32A12 12 0 0 1 8 54Z" />
        <path className="logo-pan-right" d="M68 54H92A12 12 0 0 1 68 54Z" />
        <circle className="logo-pivot" cx="50" cy="34" r="6" />
      </g>
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="wordmark">
      Our<span>Costs</span>
    </span>
  )
}
