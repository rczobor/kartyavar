export type Coords = { lat: number; lng: number }

/** One acceptance place, as written to src/data/places.json by scripts/scrape.ts. */
export type Place = {
  /** Slug of the name. Stable only while the source site keeps the name. */
  id: string
  name: string
  /**
   * How far the listing can be trusted, when not simply "checked and fine":
   * "new" was added by the source and nobody has checked it yet; "unsure" was checked and
   * may no longer exist or honour the card.
   */
  status?: 'new' | 'unsure'
  categories: string[]
  address?: string
  service?: string
  /** Free text from the source: usually "10%", but also "5-24%" or a sentence. */
  discount?: string
  /** The discount covers only some of what the place sells; `discount` says what. */
  partialDiscount?: boolean
  phone?: string
  email?: string
  /** As printed on the source site, usually without a protocol. */
  web?: string
  description?: string
  /** Missing when the place has no address or geocoding found nothing. */
  coords?: Coords
}
