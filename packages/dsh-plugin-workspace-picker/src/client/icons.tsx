import type { ReactNode } from "react"

interface IconProps {
  size?: number
  className?: string
}

function Glyph({ size = 14, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      strokeWidth={1}
    >
      {children}
    </svg>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <Glyph {...props}>
      <path
        d="M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4"
        stroke="currentColor"
      />
    </Glyph>
  )
}

export function IconClose(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M3.5 3.5L12.5 12.5" stroke="currentColor" />
      <path d="M12.5 3.5L3.5 12.5" stroke="currentColor" />
    </Glyph>
  )
}

export function IconFolder(props: IconProps) {
  return (
    <Glyph {...props}>
      <path
        d="M1.5 4C1.5 3.17157 2.17157 2.5 3 2.5H6.08579C6.351 2.5 6.60536 2.60536 6.79289 2.79289L8.20711 4.20711C8.39464 4.39464 8.649 4.5 8.91421 4.5H13C13.8284 4.5 14.5 5.17157 14.5 6V12C14.5 12.8284 13.8284 13.5 13 13.5H3C2.17157 13.5 1.5 12.8284 1.5 12V4Z"
        stroke="currentColor"
      />
    </Glyph>
  )
}

export function IconFolderAdd(props: IconProps) {
  return (
    <Glyph {...props}>
      <path
        d="M7.5 13.5H3C2.17157 13.5 1.5 12.8284 1.5 12V4C1.5 3.17157 2.17157 2.5 3 2.5H6.08579C6.351 2.5 6.60536 2.60536 6.79289 2.79289L8.20711 4.20711C8.39464 4.39464 8.649 4.5 8.91421 4.5H13C13.8284 4.5 14.5 5.17157 14.5 6V8"
        stroke="currentColor"
      />
      <path d="M12 10V15" stroke="currentColor" />
      <path d="M9.5 12.5H14.5" stroke="currentColor" />
    </Glyph>
  )
}

const STAR =
  "M8 1.9L9.79 5.53L13.8 6.11L10.9 8.94L11.58 12.93L8 11.05L4.42 12.93L5.1 8.94L2.2 6.11L6.21 5.53Z"

export function IconStar({ filled, ...props }: IconProps & { filled: boolean }) {
  return (
    <Glyph {...props}>
      <path
        d={STAR}
        stroke="currentColor"
        strokeLinejoin="round"
        fill={filled ? "currentColor" : "none"}
      />
    </Glyph>
  )
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg
      className="dsh-wp-spinner"
      data-state="ongoing"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <g className="dsh-wp-spinner-motion">
        <circle className="dsh-wp-spinner-track" cx="12" cy="12" r="9.5" />
        <circle className="dsh-wp-spinner-arc" cx="12" cy="12" r="9.5" />
      </g>
    </svg>
  )
}
