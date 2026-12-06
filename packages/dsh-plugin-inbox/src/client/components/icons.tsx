import type { ReactElement, SVGProps } from "react"

type IconProps = { readonly size?: number }

function Svg(props: IconProps & { readonly children: ReactElement | ReactElement[] }) {
  const size = props.size ?? 16
  const attributes: SVGProps<SVGSVGElement> = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    focusable: false,
  }
  return (
    <svg aria-hidden="true" {...attributes}>
      {props.children}
    </svg>
  )
}

export function InboxIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2.5 9.5h3l1 1.5h3l1-1.5h3" />
      <path d="M4.2 3.5h7.6l1.7 6v3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-3z" />
    </Svg>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3.5 8.5l3 3 6-7" />
    </Svg>
  )
}

export function UndoIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5.5 4.5L3 7l2.5 2.5" />
      <path d="M3.5 7h6a3 3 0 0 1 0 6H7" />
    </Svg>
  )
}

export function AlarmIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8.5" r="5" />
      <path d="M8 6v2.7l1.7 1" />
      <path d="M2.5 3.5l2-1.5M13.5 3.5l-2-1.5" />
    </Svg>
  )
}

export function SunIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1" />
    </Svg>
  )
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2L13.5 13.5" />
    </Svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    </Svg>
  )
}

export function ChevronIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 4l4 4-4 4" />
    </Svg>
  )
}

export function PinIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9.5 2.5l4 4-2 .8-2.6 2.6.3 2.6-1.2 1.2-2.4-2.4L3 13l-.1-.1 2.7-2.6L3.2 7.9l1.2-1.2 2.6.3 2.6-2.6z" />
    </Svg>
  )
}
