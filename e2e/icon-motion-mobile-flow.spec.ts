import { expect, test } from './fixtures'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

const expectNoHorizontalOverflow = async (page: import('@playwright/test').Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('mobile stats expose compact growth icons with reduced motion and image fallback', async ({ page }) => {
  await page.goto('/#/learn')
  await page.evaluate(() => localStorage.clear())
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await page.goto('/#/stats')

  await expect(page.locator('.growth-status--compact')).toBeVisible()
  await expect(page.locator('.growth-status--compact [data-growth-kind]')).toHaveCount(4)
  await expect(page.locator('.stats-grid [data-growth-kind]')).toHaveCount(4)
  await expectNoHorizontalOverflow(page)

  const animationDuration = await page.locator('.growth-status--compact [data-growth-motion="idle"]').first().evaluate((element) => {
    const computed = getComputedStyle(element).animationDuration
    const milliseconds = computed.endsWith('ms') ? Number.parseFloat(computed) : Number.parseFloat(computed) * 1000
    return `${milliseconds}ms`
  })
  expect(animationDuration).toBe('0.01ms')

  await page.route('**/images/growth/freeze-buddy.png', (route) => route.abort())
  await page.reload()
  await expect(page.locator('.growth-buddy[data-growth-fallback="freeze"]').first()).toBeVisible()
  await expectNoHorizontalOverflow(page)
})
