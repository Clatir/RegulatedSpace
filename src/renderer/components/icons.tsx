/** The icons of the side menu: 16 px, one stroke, the colour of the text. */
import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const TodoIcon = () => (
  <Icon>
    <path d="M2 4l1.2 1.2L5.5 3M2 11l1.2 1.2L5.5 10M8 4h6M8 11h6" />
  </Icon>
)

export const DiskIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="6" />
    <circle cx="8" cy="8" r="1.5" />
    <path d="M8 2a6 6 0 0 1 6 6" strokeWidth="3" />
  </Icon>
)

export const SlowIcon = () => (
  <Icon>
    <path d="M2.5 12a5.5 5.5 0 1 1 11 0M8 12l3-3.5" />
  </Icon>
)

export const ProgramsIcon = () => (
  <Icon>
    <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" />
  </Icon>
)

export const CleanIcon = () => (
  <Icon>
    <path d="M10.5 1.5 8.5 6M5 6h6.5l1.5 8.5H3zM6 14.5V11M9.5 14.5V11" />
  </Icon>
)

export const OldIcon = () => (
  <Icon>
    <path d="M3 1.5h6.5L13 5v9.5H3zM8 6.5v3l2 1.2" />
  </Icon>
)

export const QuarantineIcon = () => (
  <Icon>
    <path d="M1.5 3h13v3h-13zM2.5 6v7.5h11V6M6 9h4" />
  </Icon>
)

export const SettingsIcon = () => (
  <Icon>
    <path d="M2 4.5h5M11 4.5h3M2 11.5h3M9 11.5h5" />
    <circle cx="9" cy="4.5" r="2" />
    <circle cx="7" cy="11.5" r="2" />
  </Icon>
)

export const FolderIcon = () => (
  <Icon>
    <path d="M1.5 4.5v8h13V6H8L6.5 4.5z" />
  </Icon>
)

export const FileIcon = () => (
  <Icon>
    <path d="M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3" />
  </Icon>
)
