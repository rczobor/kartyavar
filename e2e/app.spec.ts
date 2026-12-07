import { expect, type Page, type Route, test } from '@playwright/test'
import places from '../src/data/places.json' with { type: 'json' }

// The places change every week, so read names and counts from the page or the data file
// instead of writing them here.

const rows = (page: Page) => page.getByRole('listitem')
const search = (page: Page) => page.getByRole('searchbox', { name: 'Keresés' })
const sort = (page: Page) => page.getByRole('combobox', { name: 'Rendezés' })
const count = (page: Page, number: number) =>
  page.getByRole('heading', { name: `${number} elfogadóhely`, exact: true })
const sheetHandle = (page: Page) => page.getByRole('button', { name: /^Lista (kisebbre|nagyobbra)$/ })

/** Drags the phone sheet by its title to the bottom of the screen, which leaves only a strip. */
async function collapseSheet(page: Page) {
  const box = await count(page, places.length).boundingBox()
  const viewport = page.viewportSize()
  if (!box || !viewport) throw new Error('The title is not on screen, or the page has no fixed size')
  const x = box.x + box.width / 2
  await page.mouse.move(x, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, viewport.height - 1, { steps: 5 })
  await page.mouse.up()
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'false')
}

test.beforeEach(async ({ page, isMobile }) => {
  await page.goto('/')
  await expect(count(page, places.length)).toBeVisible()
  await expect(rows(page)).toHaveCount(places.length)
  if (!isMobile) return
  // The phone sheet starts as a strip, and most tests need the list.
  await expect(sheetHandle(page)).toHaveAttribute('aria-expanded', 'false')
  await sheetHandle(page).click()
  await expect(rows(page).first()).toBeInViewport()
})

test('search and categories narrow the list, and an empty result can be cleared', async ({ page }) => {
  // The last place starts out of sight, so seeing it means the search brought it up.
  const name = (await rows(page).last().innerText()).split('\n')[0]
  await expect(rows(page).last()).not.toBeInViewport()
  await search(page).fill(name)
  await expect(rows(page).filter({ hasText: name }).first()).toBeInViewport()
  expect(await rows(page).count()).toBeLessThan(places.length)

  await search(page).fill('')
  const food = page.getByRole('button', { name: 'Étel és ital', exact: true })
  await food.click()
  await expect(food).toHaveAttribute('aria-pressed', 'true')
  await expect(count(page, places.length)).toBeHidden()
  const foodCount = await rows(page).count()
  expect(foodCount).toBeGreaterThan(0)
  await expect(count(page, foodCount)).toBeVisible()

  await search(page).fill('nincsilyenhely')
  await expect(page.getByText('Nincs ilyen elfogadóhely')).toBeVisible()
  await page.getByRole('button', { name: 'Szűrők törlése' }).click()
  await expect(count(page, places.length)).toBeVisible()
  await expect(search(page)).toHaveValue('')
  await expect(food).toHaveAttribute('aria-pressed', 'false')
})

test('a place opens to show its details and closes again', async ({ page }) => {
  const place = rows(page).first()
  // A heading, so a screen reader can jump from place to place.
  const toggle = place.getByRole('heading').getByRole('button')
  const details = place.getByRole('link', { name: 'Megnyitás a Google Térképen' })

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(details).toBeVisible()
  await expect(place.getByRole('button', { name: 'Megosztás' })).toBeVisible()

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(details).toBeHidden()
})

test('a place nobody has checked, or that may have closed, says so', async ({ page }) => {
  const notes = { new: 'új, még nem ellenőrzött', unsure: 'lehet, hogy bezárt' }
  for (const [status, note] of Object.entries(notes)) {
    const flagged = places.filter((place) => place.status === status)
    await expect(rows(page).filter({ hasText: note })).toHaveCount(flagged.length)
  }
})

test('the address follows the view, and opening it restores the view', async ({ page }) => {
  const food = page.getByRole('button', { name: 'Étel és ital', exact: true })
  await food.click()
  await sort(page).selectOption({ label: 'Kedvezmény' })
  // Far down the list, so the restored page has to scroll to it.
  const last = rows(page).last()
  const name = (await last.innerText()).split('\n')[0]
  await last.getByRole('button').first().click()
  // People have already shared links like this, so the parameters must keep working.
  await expect(page).toHaveURL(/\/\?kategoria=etel&rendezes=kedvezmeny&hely=[a-z0-9-]+$/)

  await page.reload()
  await expect(food).toHaveAttribute('aria-pressed', 'true')
  await expect(sort(page)).toHaveValue('discount')
  const opened = rows(page).filter({ has: page.getByRole('button', { expanded: true }) })
  await expect(opened).toContainText(name)
  await expect(opened.getByRole('button', { expanded: true })).toBeInViewport()
})

test('sorting by distance puts the nearest place first', async ({ page, context }) => {
  // Standing at a place makes it, or a neighbour at the same address, the nearest.
  const coords = places.findLast((place) => place.coords)?.coords
  if (!coords) throw new Error('No place has coordinates')
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: coords.lat, longitude: coords.lng })

  await sort(page).selectOption({ label: 'Távolság' })
  await expect(rows(page).first().getByText('0 m', { exact: true })).toBeVisible()
  await expect(sort(page)).toHaveValue('distance')
})

test('sorting by distance without location access explains itself and keeps the order', async ({ page }) => {
  await sort(page).selectOption({ label: 'Távolság' })
  await expect(page.getByRole('status')).toContainText('engedélyezd a helymeghatározást')
  await expect(sort(page)).toHaveValue('name')
})

test('the phone sheet expands for a search, resizes by its title and never closes', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'On desktop the list is a side panel.')
  const handle = sheetHandle(page)
  const title = count(page, places.length)
  const top = async () => (await title.boundingBox())?.y ?? NaN
  const half = await top()

  await search(page).click()
  await expect(handle).toHaveAccessibleName('Lista kisebbre')
  await expect.poll(top).toBeLessThan(half)

  // A close request, which Android's back gesture also makes, is not the sheet's to take:
  // back must leave the site. Escape makes one here, and this phone is an Android one.
  await search(page).press('Escape')
  await expect(handle).toHaveAccessibleName('Lista kisebbre')

  await title.tap()
  await expect(handle).toHaveAccessibleName('Lista nagyobbra')
  await expect.poll(top).toBe(half)

  // Dragging to the bottom leaves only a strip, and from there the sheet must not close. The
  // click that ends a drag must not count as a tap, which would open the sheet again.
  for (let drag = 0; drag < 2; drag++) {
    await collapseSheet(page)
    await expect.poll(top).toBeGreaterThan(half)
    await expect(title).toBeInViewport()
  }

  await handle.click()
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(top).toBe(half)

  await handle.press('Enter')
  await expect(handle).toHaveAccessibleName('Lista kisebbre')

  // The arrow keys step through the three heights and stop at the ends; Home and End jump there.
  await handle.press('ArrowDown')
  await expect(handle).toHaveAccessibleName('Lista nagyobbra')
  await expect.poll(top).toBe(half)
  await handle.press('ArrowDown')
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await handle.press('ArrowDown')
  await handle.press('ArrowUp')
  await expect.poll(top).toBe(half)
  await handle.press('Home')
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await handle.press('End')
  await expect(handle).toHaveAccessibleName('Lista kisebbre')
})

test('the phone sheet stays closed after a refresh, but opens for a shared place', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'On desktop the list is a side panel.')
  const handle = sheetHandle(page)
  const toggle = rows(page).getByRole('button', { expanded: true })
  // Far down the list, so showing it again takes scrolling.
  await rows(page).last().getByRole('button').first().click()
  await expect(page).toHaveURL(/\?hely=/)
  const link = page.url()
  await collapseSheet(page)

  await page.reload()
  await expect(rows(page)).toHaveCount(places.length)
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await expect(count(page, places.length)).toBeInViewport()
  // The list is out of sight, so the keyboard must skip it.
  await sort(page).press('Tab')
  await expect(rows(page).locator(':focus')).toHaveCount(0)
  await handle.click()
  await expect(toggle).toBeInViewport()

  // In the same tab, after a page that was left closed.
  await page.goto('/')
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await page.goto(link)
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  await expect(toggle).toBeInViewport()
})

test('the desktop side panel hides, comes back as it was and stays hidden after a refresh', async ({ page, isMobile }) => {
  test.skip(isMobile, 'On phones the list is a pull-up sheet.')
  const hide = page.getByRole('button', { name: 'Oldalsáv elrejtése' })
  const show = page.getByRole('button', { name: 'Oldalsáv megjelenítése' })
  await search(page).fill('a')
  // The address follows the search after a short delay, and the refresh below reads it.
  await expect(page).toHaveURL('/?q=a')
  const last = rows(page).last()
  await last.scrollIntoViewIfNeeded()

  await hide.click()
  await expect(search(page)).toBeHidden()
  await expect(last).toBeHidden()
  await expect(show).toBeFocused()

  await show.click()
  await expect(hide).toBeVisible()
  await expect(search(page)).toHaveValue('a')
  await expect(last).toBeInViewport()

  await hide.click()
  await page.reload()
  await expect(show).toBeVisible()
  await expect(search(page)).toBeHidden()
  await show.click()
  await expect(search(page)).toHaveValue('a')

  // A newly opened page doesn't take over the hidden panel.
  await hide.click()
  await page.goto('/')
  await expect(hide).toBeVisible()
  await expect(search(page)).toBeVisible()
})

test('coming back after a while loads a new version, but not under someone using the page', async ({ page }) => {
  await search(page).fill('a')
  await expect(page).toHaveURL('/?q=a')
  // Stopped, so a check's time limit never runs out and only using the page can cancel it.
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 60_000)

  // Hold the app's checks, so each can be answered by hand. The page itself loads as usual.
  const checks: Route[] = []
  await page.route('/', async (route) => {
    if (route.request().resourceType() === 'fetch') checks.push(route)
    else await route.continue()
  })
  let loads = 0
  page.on('load', () => (loads += 1))

  // As text, because these files are type-checked without the browser's types.
  const setHidden = (hidden: boolean) =>
    page.evaluate(`
      Object.defineProperty(document, 'hidden', { value: ${hidden}, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    `)
  const leaveFor = async (time: string) => {
    await setHidden(true)
    await page.clock.fastForward(time)
    await setHidden(false)
  }

  // Too short to check. Only the longer absence after it does.
  await leaveFor('01:00')
  await leaveFor('06:00')
  await expect.poll(() => checks.length).toBe(1)
  const cancelled = page.waitForEvent('requestfailed')
  // Like dictation, this changes the text without a key press or a tap.
  await search(page).fill('b')
  await cancelled

  await leaveFor('06:00')
  await expect.poll(() => checks.length).toBe(2)
  expect(loads).toBe(0)
  await checks[1].fulfill({
    contentType: 'text/html',
    body: '<script type="module" src="/assets/index-new.js"></script>',
  })
  await expect.poll(() => loads).toBe(1)
  await expect(search(page)).toHaveValue('b')
})
