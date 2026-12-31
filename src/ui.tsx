import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14.5 6l-6 6 6 6',
  forward: 'M9.5 6l6 6-6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  calendar: 'M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM4 10h16M8 3v4M16 3v4',
  book: 'M12 7c-2-1.6-4.5-2-8-2v13c3.5 0 6 .4 8 2 2-1.6 4.5-2 8-2V5c-3.5 0-6 .4-8 2zM12 7v13',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
  journal: 'M6 4h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 9h5M9 13h5',
  tracker: 'M4 6.5l1.5 1.5L8 5M4 16.5l1.5 1.5L8 15M12 7h8M12 17h8',
  settings: 'M4 7h9M18 7h2M4 17h2M11 17h9M15.500 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8.500 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01',
  quote: 'M5 5v14M10 8h10M10 12h10M10 16h6',
  photo: 'M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5v.01',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.500 4.500',
  info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11.500v4.500M12 8.200v.010',
  up: 'M12 15V4M7.5 8.500L12 4l4.500 4.500M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
  down: 'M12 4v11M7.500 10.500L12 15l4.500-4.500M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
}

export function Icon({ name, size = 20 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

export function RoundButton({ icon, label, ...rest }: { icon: keyof typeof ICONS; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="round" aria-label={label} {...rest}><Icon name={icon} /></button>
}

export function Segments({ names, value, onChange }: { names: string[]; value: number; onChange: (i: number) => void }) {
  return (
    <div className="segments">
      {names.map((name, i) => (
        <button key={name} type="button" aria-pressed={i === value} onClick={() => onChange(i)}>{name}</button>
      ))}
    </div>
  )
}

/** A bottom sheet. As a native dialog it traps focus and closes with Escape or Android's back gesture. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={label} onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}

export const go = (path: string) => { location.hash = path }
/** Leaves a form without letting Back return to it. */
export const leaveTo = (path: string) => location.replace(`#${path}`)
