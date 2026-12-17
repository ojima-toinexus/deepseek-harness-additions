export interface IconProps {
  readonly glyph: string
  readonly size: number
  readonly className?: string
}

export function Icon({ glyph, size, className }: IconProps): React.JSX.Element {
  const id = `dsw-icon-${glyph}-regular`
  return (
    <svg width={size} height={size} className={className} data-icon={id} aria-hidden="true">
      <use href={`#${id}`} />
    </svg>
  )
}
