import { type ReactNode, useState } from 'react'
import { Drawer, DrawerContent } from '@/components/ui/drawer.tsx'

/** Height of the sheet at 'peek', above any home indicator: the handle plus the summary row. */
export const PEEK_HEIGHT = 88

// Base UI reads numbers up to 1 as a share of the screen and larger ones as pixels. 'full'
// asks for everything; the sheet's own height stops it below the search bar.
const SNAP_POINTS = { peek: PEEK_HEIGHT, half: 0.5, full: 1 }
export type SheetState = keyof typeof SNAP_POINTS
const STATES: SheetState[] = ['peek', 'half', 'full']
const SNAP_POINT_LIST = STATES.map((state) => SNAP_POINTS[state])

// On Android, Base UI gives an open drawer a CloseWatcher, so the back gesture closes it
// instead of leaving the page. This drawer opens with the page and never closes, so it would
// swallow the first back press, even as a strip, and then leave nothing to watch the next
// ones. Base UI has no option for that, and this is the app's only drawer, so the browser
// feature is hidden from it.
Reflect.deleteProperty(window, 'CloseWatcher')

/** Where a key on the handle takes the sheet: the arrows step and stop at the ends, Home and End jump there. */
function stateForKey(key: string, state: SheetState): SheetState | undefined {
  const index = STATES.indexOf(state)
  if (key === 'ArrowUp') return STATES[index + 1]
  if (key === 'ArrowDown') return STATES[index - 1]
  if (key === 'Home') return STATES[0]
  if (key === 'End') return STATES.at(-1)
}

type Props = {
  state: SheetState
  onStateChange: (state: SheetState) => void
  /** False on desktop, where this is a plain side-panel section. */
  pullUp: boolean
  /** The summary row. On phones all of it drags the sheet, and a tap resizes it. */
  header: ReactNode
  children: ReactNode
}

/**
 * The list container. On phones it is a drawer that never closes, with three resting heights.
 * The header always drags it; the list does only when pulled down from its top.
 */
export function Sheet({ state, onStateChange, pullUp, header, children }: Props) {
  // The drawer first renders at full height, to measure itself. Until it is in place it must
  // not animate, or it would slide down when the page loads, and has no list, which would
  // scroll to a shared place as if all of the sheet were in view.
  const [placed, setPlaced] = useState(false)
  // Turning a phone sideways can switch to the side panel, and turning it back makes a new drawer.
  if (!pullUp && placed) setPlaced(false)

  if (!pullUp) {
    return (
      <section className="flex min-h-0 flex-1 flex-col">
        {header}
        {children}
      </section>
    )
  }

  return (
    <Drawer
      open
      modal={false}
      disablePointerDismissal
      // Escape belongs to the search field and the sort menu.
      onOpenChange={(_open, details) => {
        if (details.reason === 'escape-key') details.cancel()
      }}
      onOpenChangeComplete={() => setPlaced(true)}
      snapPoints={SNAP_POINT_LIST}
      // A short flick moves one step, however fast, so flicking down from 'full' doesn't hide
      // the list. A longer drag still rests at the height nearest to where it ends.
      snapToSequentialPoints
      snapPoint={SNAP_POINTS[state]}
      onSnapPointChange={(snapPoint, details) => {
        // null means the swipe would close the drawer; cancelling keeps it open.
        if (snapPoint === null) details.cancel()
        onStateChange(STATES.find((each) => SNAP_POINTS[each] === snapPoint) ?? 'peek')
      }}
    >
      <DrawerContent
        // It is always there, so it is part of the page rather than a dialog, and must not
        // take the focus when the page loads.
        role="region"
        aria-label="Elfogadóhelyek"
        initialFocus={false}
        // The drawer slides instead of shrinking, so padding as tall as its hidden part keeps
        // the end of the list reachable. A drag drops it, or the part pulled into view would
        // be empty. 7.5rem is the search bar and the categories.
        className={`pb-(--drawer-snap-point-offset) text-base shadow-[0_-1px_0_var(--line),0_-8px_24px_rgb(0_0_0/0.12)] select-auto data-swiping:pb-0 data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-7.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] data-[swipe-direction=down]:bottom-[env(safe-area-inset-bottom,0px)] data-[swipe-direction=down]:rounded-t-3xl data-[swipe-direction=down]:border-t-0 ${
          placed ? 'transition-[transform,padding] duration-300 motion-reduce:transition-none' : 'transition-none'
        }`}
        header={
          <div
            className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
            onClick={({ target }) => {
              // The sort menu shares the row.
              if (target instanceof Element && target.closest('label')) return
              onStateChange(state === 'half' ? 'full' : 'half')
            }}
          >
            {/* Its click reaches the row. Base UI never starts a mouse drag on a button, and
                swallows mouse clicks everywhere else in the row, so a mouse clicks this and
                drags the rest. Touch does both anywhere. */}
            <button
              type="button"
              aria-label={state === 'full' ? 'Lista kisebbre' : 'Lista nagyobbra'}
              aria-expanded={state !== 'peek'}
              className="mx-auto flex h-9 w-16 items-center justify-center"
              onKeyDown={(event) => {
                const next = stateForKey(event.key, state)
                if (!next) return
                // Or the arrows would also scroll whatever is behind.
                event.preventDefault()
                onStateChange(next)
              }}
            >
              <span className="h-1.25 w-10 rounded-full bg-line" />
            </button>
            {header}
          </div>
        }
      >
        {/* At 'peek' the list is out of sight, so the keyboard and screen readers skip it. It
            stays mounted to keep its scroll position. */}
        <div inert={state === 'peek'} className="contents">
          {placed && children}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
