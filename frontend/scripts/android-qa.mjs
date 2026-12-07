import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.BASE_URL || 'http://localhost:5180'
const PREVIEWS = resolve('..', 'docs', 'previews')
const CUSTOMER = { email: 'customer@budgets.ng', password: 'BudgetS!Demo2026' }
const ADMIN = { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' }
const failures = []
const observations = []

mkdirSync(PREVIEWS, { recursive: true })

function pass(name, detail = '') {
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
}

function fail(name, detail) {
  failures.push({ name, detail })
  console.log(`FAIL  ${name} — ${detail}`)
}

async function overflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement
    return {
      document: doc.scrollWidth - doc.clientWidth,
      layout: window.innerWidth - doc.clientWidth,
    }
  })
}

async function a11y(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight
    }
    const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 48)
    const controls = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')].filter(visible)
    const small = controls.filter((el) => {
      const rect = el.getBoundingClientRect()
      const labelledCheckbox = el.matches('input[type="checkbox"], input[type="radio"]') && el.closest('label')
      return !labelledCheckbox && (rect.width < 44 || rect.height < 44)
    })
    const unlabeled = [...document.querySelectorAll('input, select, textarea')].filter(visible).filter((el) => {
      if (el.type === 'hidden') return false
      return !(el.getAttribute('aria-label')
        || el.getAttribute('aria-labelledby')
        || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`))
        || el.closest('label')
        || el.getAttribute('title'))
    })
    const images = [...document.images].filter((img) => visible(img) && !img.hasAttribute('alt'))
    return {
      controls: controls.length,
      smallTargets: small.length,
      smallExamples: small.slice(0, 8).map(label),
      unlabeledFields: unlabeled.map(label),
      imagesWithoutAlt: images.map((img) => img.getAttribute('src')).slice(0, 6),
    }
  })
}

async function open(browser, viewport = { width: 390, height: 844 }) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  return { context, page, errors }
}

async function goto(page, path) {
  const separator = path.includes('?') ? '&' : '?'
  await page.goto(`${BASE}${path}${separator}nointro=1`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(900)
}

async function submitLogin(page, account) {
  await page.getByPlaceholder('you@example.com').fill(account.email)
  await page.getByPlaceholder('Your password').fill(account.password)
  await page.getByRole('button', { name: /Sign in/ }).click()
}

async function login(page, account, destination) {
  await page.goto(`${BASE}/login?nointro=1`, { waitUntil: 'domcontentloaded' })
  await page.getByPlaceholder('you@example.com').waitFor({ timeout: 15_000 })
  await submitLogin(page, account)
  try {
    await page.waitForFunction((expected) => new URL(location.href).pathname === expected, destination, { timeout: 15_000 })
  } catch {
    // A dev-server compile or a first-click-before-hydration can delay the SPA
    // transition. Retry once and report the actual page if it still fails.
    await submitLogin(page, account).catch(() => undefined)
    try {
      await page.waitForFunction((expected) => new URL(location.href).pathname === expected, destination, { timeout: 15_000 })
    } catch {
      const body = (await page.locator('body').innerText()).slice(-400).split('\n').join(' | ')
      throw new Error(`Login did not reach ${destination} (${page.url()}): ${body}`)
    }
  }
  await page.waitForTimeout(1_200)
}

async function checkPages(page, paths, label) {
  for (const path of paths) {
    await goto(page, path)
    const gap = await overflow(page)
    if (gap.document > 1 || gap.layout > 1) {
      fail(`${label} overflow ${path}`, `document +${gap.document}px, layout +${gap.layout}px`)
    } else {
      pass(`${label} overflow ${path}`)
    }
  }
}

const browser = await chromium.launch()

try {
  // Public pages across the smallest common Android widths.
  const publicPaths = ['/', '/loans/personal', '/loans/business', '/savings-goals', '/calculator', '/how-it-works', '/eligibility', '/faq', '/contact', '/login', '/register']
  for (const viewport of [{ width: 320, height: 568 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 412, height: 915 }, { width: 768, height: 1024 }]) {
    const { context, page, errors } = await open(browser, viewport)
    await checkPages(page, publicPaths, `public ${viewport.width}x${viewport.height}`)
    if (errors.length) fail(`public page errors ${viewport.width}x${viewport.height}`, errors.slice(0, 3).join(' | '))
    else pass(`public page errors ${viewport.width}x${viewport.height}`)
    await context.close()
  }

  // Customer session, cookie attributes, refresh persistence and expiry.
  {
    const { context, page, errors } = await open(browser)
    await login(page, CUSTOMER, '/portal')

    const cookies = await context.cookies(BASE)
    const session = cookies.find((cookie) => cookie.httpOnly)
    if (session) {
      pass('customer session cookie', `${session.name}; domain=${session.domain}; path=${session.path}; sameSite=${session.sameSite}; secure=${session.secure}; httpOnly=${session.httpOnly}`)
      if (!session.httpOnly) fail('session cookie HttpOnly', 'session cookie is not HttpOnly')
      if (session.sameSite !== 'Lax') observations.push(`Session SameSite is ${session.sameSite}; expected Lax for same-origin SPA sessions.`)
      if (session.secure) observations.push('Local session cookie is Secure; Android release must use HTTPS.')
    } else {
      fail('customer session cookie', 'no HttpOnly session cookie found')
    }

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1_200)
    if (new URL(page.url()).pathname === '/portal') pass('auth persistence after reload')
    else fail('auth persistence after reload', `ended at ${page.url()}`)

    await checkPages(page, ['/portal', '/portal/applications', '/portal/loans', '/portal/repayments', '/portal/savings', '/portal/kyc', '/portal/profile', '/portal/notifications', '/portal/support'], 'customer')

    const summary = await a11y(page)
    observations.push({ page: '/portal', accessibility: summary })
    if (summary.unlabeledFields.length) observations.push(`Portal unlabeled fields: ${summary.unlabeledFields.join(', ')}`)
    if (summary.imagesWithoutAlt.length) fail('portal images without alt', summary.imagesWithoutAlt.join(', '))
    if (summary.smallTargets > 0) observations.push(`Portal has ${summary.smallTargets} visible controls below 44px: ${summary.smallExamples.join(', ')}`)
    await page.screenshot({ path: resolve(PREVIEWS, 'qa-customer-portal.png'), fullPage: false })

    // Expire the session by removing browser cookies, then reload a protected route.
    await context.clearCookies()
    await goto(page, '/portal')
    await page.waitForTimeout(1_800)
    const expiredUrl = new URL(page.url())
    if (expiredUrl.pathname === '/login' && expiredUrl.searchParams.get('next') === '/portal') {
      pass('expired session redirect', page.url())
    } else {
      fail('expired session redirect', `expected /login?next=/portal, ended at ${page.url()}`)
    }
    if (errors.length) fail('customer page errors', errors.slice(0, 3).join(' | '))
    else pass('customer page errors')
    await context.close()
  }

  // A stale initial /auth/me 401 must not undo a login that completed first.
  {
    const { context, page } = await open(browser)
    let delayed = false
    await page.route('**/api/auth/me', async (route) => {
      if (!delayed) {
        delayed = true
        await new Promise((resolve) => setTimeout(resolve, 1_500))
      }
      await route.continue()
    })
    await login(page, CUSTOMER, '/portal')
    await page.waitForTimeout(2_000)
    if (new URL(page.url()).pathname === '/portal') pass('login race with delayed session check')
    else fail('login race with delayed session check', `ended at ${page.url()}`)
    await context.close()
  }

  // Admin mobile session and queues.
  {
    const { context, page, errors } = await open(browser)
    await login(page, ADMIN, '/admin')
    await checkPages(page, ['/admin', '/admin/applications', '/admin/kyc', '/admin/loans', '/admin/customers', '/admin/leads', '/admin/payments', '/admin/collections', '/admin/reports', '/admin/settings'], 'admin')
    const summary = await a11y(page)
    observations.push({ page: '/admin/settings', accessibility: summary })
    if (summary.unlabeledFields.length) observations.push(`Admin unlabeled fields: ${summary.unlabeledFields.join(', ')}`)
    if (summary.smallTargets > 0) observations.push(`Admin has ${summary.smallTargets} visible controls below 44px: ${summary.smallExamples.join(', ')}`)
    await page.screenshot({ path: resolve(PREVIEWS, 'qa-admin-mobile.png'), fullPage: false })
    if (errors.length) fail('admin page errors', errors.slice(0, 3).join(' | '))
    else pass('admin page errors')
    await context.close()
  }

  // Calculator renders a real backend quote without mutating any records.
  {
    const { context, page } = await open(browser)
    const quote = page.waitForResponse((response) => response.url().includes('/api/public/quote') && response.status() === 200, { timeout: 20_000 })
    await goto(page, '/calculator')
    await quote
    await page.waitForTimeout(400)
    const text = await page.locator('body').innerText()
    if (text.toLowerCase().includes('monthly repayment') && text.includes('₦')) pass('calculator backend quote')
    else fail('calculator backend quote', 'monthly repayment output was not visible')
    const gap = await overflow(page)
    if (gap.document > 1) fail('calculator overflow', `+${gap.document}px`)
    else pass('calculator overflow')
    await context.close()
  }

  // First-launch onboarding at the smallest and standard phone sizes.
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    const { context, page, errors } = await open(browser, viewport)
    await page.goto(`${BASE}/?nointro=1&native-preview=onboarding`, { waitUntil: 'domcontentloaded' })
    await page.locator('#native-onboarding-title').waitFor({ timeout: 10_000 })
    const titles = []
    for (let i = 0; i < 3; i += 1) {
      titles.push(await page.locator('#native-onboarding-title').innerText())
      if (i < 2) {
        await page.getByRole('button', { name: /Next/ }).click()
        await page.waitForTimeout(220)
      }
    }
    const unique = new Set(titles.map((title) => title.trim())).size
    if (unique === 3) pass(`onboarding slides ${viewport.width}x${viewport.height}`, titles.join(' / '))
    else fail(`onboarding slides ${viewport.width}x${viewport.height}`, titles.join(' / '))
    const gap = await overflow(page)
    if (gap.document > 1) fail(`onboarding overflow ${viewport.width}x${viewport.height}`, `+${gap.document}px`)
    else pass(`onboarding overflow ${viewport.width}x${viewport.height}`)
    if (viewport.width === 320) await page.screenshot({ path: resolve(PREVIEWS, 'qa-onboarding-320.png'), fullPage: false })
    if (errors.length) fail(`onboarding page errors ${viewport.width}`, errors.slice(0, 2).join(' | '))
    else pass(`onboarding page errors ${viewport.width}`)
    await context.close()
  }

  // Bundled first-load recovery page.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error)))
    await page.goto(`file://${resolve('dist', 'offline.html')}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(600)
    const heading = await page.locator('h1').innerText()
    if (heading.includes("offline")) pass('offline recovery page', heading)
    else fail('offline recovery page', heading)
    const gap = await overflow(page)
    if (gap.document > 1) fail('offline recovery overflow', `+${gap.document}px`)
    else pass('offline recovery overflow')
    if (errors.length) fail('offline recovery page errors', errors.join(' | '))
    else pass('offline recovery page errors')
    await page.screenshot({ path: resolve(PREVIEWS, 'qa-offline.png'), fullPage: false })
    await context.close()
  }

  // Login accessibility baseline.
  {
    const { context, page } = await open(browser)
    await goto(page, '/login')
    const summary = await a11y(page)
    observations.push({ page: '/login', accessibility: summary })
    if (summary.unlabeledFields.length) fail('login unlabeled fields', summary.unlabeledFields.join(', '))
    else pass('login field labels')
    if (summary.imagesWithoutAlt.length) fail('login images without alt', summary.imagesWithoutAlt.join(', '))
    if (summary.smallTargets > 0) observations.push(`Login has ${summary.smallTargets} visible controls below 44px: ${summary.smallExamples.join(', ')}`)
    await context.close()
  }
} finally {
  await browser.close()
}

console.log('\nObservations:')
for (const observation of observations) console.log('-', JSON.stringify(observation))
console.log(`\nResult: ${failures.length === 0 ? 'PASS' : 'FAIL'} (${failures.length} failures)`)
if (failures.length) {
  for (const failure of failures) console.log(`  ${failure.name}: ${failure.detail}`)
  process.exitCode = 1
}
