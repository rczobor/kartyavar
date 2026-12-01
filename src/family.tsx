import forkKnife from '@phosphor-icons/core/fill/fork-knife-fill.svg?raw'
import heartbeat from '@phosphor-icons/core/fill/heartbeat-fill.svg?raw'
import shoppingBag from '@phosphor-icons/core/fill/shopping-bag-fill.svg?raw'
import ticket from '@phosphor-icons/core/fill/ticket-fill.svg?raw'
import wrench from '@phosphor-icons/core/fill/wrench-fill.svg?raw'
import { ForkKnife, Heartbeat, type Icon, ShoppingBag, Ticket, Wrench } from '@phosphor-icons/react'
import type { Family } from './places.ts'

type FamilyStyle = {
  label: string
  Icon: Icon
  /** The same icon as an SVG file, for map pins, which are drawn on a canvas. */
  svg: string
  text: string
  tint: string
}

/** How each category family looks. Class names are written out so Tailwind finds them. */
export const FAMILY_STYLE: Record<Family, FamilyStyle> = {
  food: { label: 'Étel és ital', Icon: ForkKnife, svg: forkKnife, text: 'text-food', tint: 'bg-food/15' },
  shop: { label: 'Boltok', Icon: ShoppingBag, svg: shoppingBag, text: 'text-shop', tint: 'bg-shop/15' },
  health: { label: 'Egészség', Icon: Heartbeat, svg: heartbeat, text: 'text-health', tint: 'bg-health/15' },
  culture: { label: 'Kultúra', Icon: Ticket, svg: ticket, text: 'text-culture', tint: 'bg-culture/15' },
  service: { label: 'Szolgáltatás', Icon: Wrench, svg: wrench, text: 'text-service', tint: 'bg-service/15' },
}
