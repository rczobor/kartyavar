import { type PointerEvent, type ReactNode, useRef, useState } from 'react'

export type SheetState = 'peek' | 'half' | 'full'

/** Height of the sheet at 'peek': the handle plus the summary row. */
export const PEEK_HEIGHT = 88
/** The same in CSS, kept clear of the iPhone home indicator, which the installed app sits behind. */
export const PEEK_BASIS = `calc(${PEEK_HEIGHT}px + env(safe-area-inset-bottom, 0px))`

// 'full' asks for everything; the flex column shrinks it to what the search bar leaves.
const BASIS: Record<SheetState, string> = { peek: PEEK_BASIS, half: '50%', full: '100%' }

type Props = {
  state: SheetState
  onStateChange: (state: SheetState) => void
  /** False on desktop, where this is a plain side-panel section. */
  pullUp: boolean
  children: ReactNode
}

/**
 * The list container. On phones it is a pull-up sheet with three resting heights.
 * Only the handle drags it, so scrolling the list never moves the sheet.
 */
export function Sheet({ state, onStateChange, pullUp, children }: Props) {
  const sheetRef = useRef<HTMLElement>(null)
  const drag = useRef<{ startY: number; startHeight: number; moved: boolean } | null>(null)
  // The click that ends a drag is not a tap on the handle.
  const dragJustEnded = useRef(false)
  const [dragHeight, setDragHeight] = useState<number | null>(null)

  const heightAt = (event: PointerEvent, from: { startY: number; startHeight: number }) =>
    from.startHeight - (event.clientY - from.startY)

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!sheetRef.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragJustEnded.current = false
    drag.current = { startY: event.clientY, startHeight: sheetRef.current.offsetHeight, moved: false }
  }

  function onPointerMove(event: PointerEvent) {
    const current = drag.current
    if (!current) return
    if (Math.abs(event.clientY - current.startY) > 6) current.moved = true
    if (current.moved) setDragHeight(Math.max(PEEK_HEIGHT / 2, heightAt(event, current)))
  }

  function onPointerUp(event: PointerEvent) {
    const current = drag.current
    const available = sheetRef.current?.parentElement?.clientHeight
    drag.current = null
    setDragHeight(null)
    if (!current?.moved || !available) return
    dragJustEnded.current = true
    const share = heightAt(event, current) / available
    onStateChange(share < 0.3 ? 'peek' : share < 0.68 ? 'half' : 'full')
  }

  function onHandleClick() {
    if (dragJustEnded.current) dragJustEnded.current = false
    else onStateChange(state === 'half' ? 'full' : 'half')
  }

  if (!pullUp) return <section className="flex min-h-0 flex-1 flex-col">{children}</section>

  return (
    <section
      ref={sheetRef}
      style={{ flexBasis: dragHeight ?? BASIS[state] }}
      className={`pointer-events-auto mt-auto flex min-h-0 shrink flex-col rounded-t-3xl bg-surface shadow-[0_-1px_0_var(--line),0_-8px_24px_rgb(0_0_0/0.12)] ${
        dragHeight === null ? 'transition-[flex-basis] duration-300 ease-out motion-reduce:transition-none' : ''
      }`}
    >
      <button
        type="button"
        aria-label={state === 'full' ? 'Lista kisebbre' : 'Lista nagyobbra'}
        aria-expanded={state !== 'peek'}
        className="flex h-9 w-full shrink-0 touch-none items-center justify-center"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null
          setDragHeight(null)
        }}
        onClick={onHandleClick}
      >
        <span className="h-1.25 w-10 rounded-full bg-line" />
      </button>
      {children}
    </section>
  )
}
