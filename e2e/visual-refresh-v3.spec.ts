import { expect, test } from './fixtures'

test('Chinese lesson titles use readable body typography and the selected palette', async ({ page }) => {
  await page.goto('/#/practice')
  const lesson = page.getByRole('link', { name: '找出高薪员工', exact: true })
  await expect.soft(lesson).not.toHaveClass(/font-mono/)
  await expect.soft(lesson).toHaveCSS('font-family', /Plus Jakarta Sans Variable/)
  await expect.soft(lesson).toHaveCSS('color', 'rgb(63, 65, 71)')
  await expect.soft(page.locator('body')).toHaveCSS('font-size', '16px')
  await expect.soft(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})

test('SQL stays monospace while the main action uses a tactile cobalt surface', async ({ page }) => {
  await page.goto('/#/exercise/filtering/filter-1')
  const select = page.getByRole('button', { name: '添加 SELECT', exact: true })
  await expect.soft(select).toHaveCSS('font-family', /monospace/)
  await select.click()
  const check = page.getByRole('button', { name: '检查答案', exact: true })
  await page.waitForLoadState('networkidle')
  await expect.soft(check).toHaveCSS('background-color', 'rgb(24, 104, 219)')
  await expect.soft(check).not.toHaveCSS('box-shadow', 'none')
  const paragraph = page.getByText('人事想先联系月薪超过 8000 的员工。请从 employees 取出他们的姓名。', { exact: true })
  const typography = await paragraph.evaluate((element) => {
    const style = getComputedStyle(element)
    return { size: parseFloat(style.fontSize), line: parseFloat(style.lineHeight) }
  })
  expect.soft(typography.size).toBeGreaterThanOrEqual(16)
  expect.soft(typography.line).toBeGreaterThanOrEqual(27)
  const height = (await check.boundingBox())!.height
  await check.hover()
  await expect(check).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)')
  await page.mouse.down()
  await expect(check).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 3)')
  expect((await check.boundingBox())!.height).toBeCloseTo(height, 1)
  await page.mouse.up()
})

test('focus mode keeps the token bank separate from the collapsible sample table', async ({ page }, testInfo) => {
  await page.goto('/#/exercise/filtering/filter-1')
  const bank = page.getByRole('region', { name: 'SQL 令牌库' })
  const schema = page.locator('.question-panel__schema')
  const table = schema.getByRole('table', { name: 'employees' })
  const check = page.getByRole('button', { name: '检查答案', exact: true })
  await expect(bank.getByRole('heading', { name: '令牌库' })).toBeInViewport()
  await expect(check).toBeInViewport()
  if (testInfo.project.name.startsWith('mobile')) {
    await expect(table).toBeHidden()
    const finalToken = bank.getByRole('button', { name: '添加 8000', exact: true })
    await expect(finalToken).toBeInViewport()
    expect(await finalToken.evaluate((token) => {
      const box = token.getBoundingClientRect()
      const visibleTarget = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return token.contains(visibleTarget)
    })).toBe(true)
    await schema.locator('summary').click()
    await expect(table).toBeVisible()
    await schema.locator('summary').click()
  } else {
    await expect(table).toBeVisible()
    await schema.locator('summary').click()
    await expect(table).toBeHidden()
  }
  await bank.getByRole('button', { name: '添加 WHERE', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'WHERE 子句', exact: true })).toBeVisible()
  await expect(check).toBeEnabled()
  const token = page.getByRole('button', { name: /^WHERE，WHERE 子句/ })
  const remove = page.getByRole('button', { name: /^删除 WHERE，/ })
  await expect(remove).toHaveCount(0)
  if (testInfo.project.name.startsWith('mobile')) {
    const bounds = (await token.boundingBox())!
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }],
    })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await token.click()
  }
  await expect(token).toHaveAttribute('aria-pressed', 'true')
  await remove.click()
  await expect(check).toBeDisabled()
})

test('adds fields to the explicitly selected clause and shows the destination', async ({ page }) => {
  await page.goto('/#/exercise/filtering/filter-2')
  for (const label of ['SELECT', 'WHERE', 'ORDER BY', 'created_at']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  const where = page.locator('[data-clause="where"]')
  const whereButton = where.getByRole('button', { name: 'WHERE 子句', exact: true })
  await whereButton.click()
  await expect(whereButton).toHaveAttribute('aria-pressed', 'true')
  await expect(where.getByText('添加到这里')).toBeInViewport()
  await expect(page.getByRole('region', { name: 'SQL 令牌库' }).getByText('字段将加入 WHERE')).toBeVisible()
  await page.getByRole('button', { name: '添加 status', exact: true }).click()
  await expect(where.getByTestId('sql-token')).toHaveText(['WHERE', 'status'])
  await expect(page.locator('[data-clause="orderBy"]').getByTestId('sql-token')).toHaveText(['ORDER BY', 'created_at'])
})

test('pointer drag reorders a token across clause groups', async ({ page }, testInfo) => {
  await page.goto('/#/exercise/filtering/filter-1')
  for (const label of ['SELECT', 'FROM', 'employees', 'employee_name']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  const placedLabels = () => page.getByTestId('placed-token').evaluateAll((elements) =>
    elements.map((element) => element.querySelector('[data-testid="sql-token"]')?.textContent))
  expect(await placedLabels()).toEqual(['SELECT', 'FROM', 'employees', 'employee_name'])

  const source = page.getByTestId('placed-token').nth(3)
  const target = page.getByTestId('placed-token').nth(1)
  const dragSurface = source.getByTestId('sql-token')
  const sourceBox = (await dragSurface.boundingBox())!
  const targetBox = (await target.boundingBox())!
  const start = { x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 }
  const end = { x: targetBox.x + 4, y: targetBox.y + targetBox.height / 2 }

  if (testInfo.project.name.startsWith('mobile')) {
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    await expect(page.getByTestId('clause-drag-preview')).toBeVisible()
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }] })
    await page.waitForTimeout(50)
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] })
    await page.waitForTimeout(50)
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 })
    await page.mouse.move(end.x, end.y, { steps: 4 })
    await page.mouse.up()
  }

  await expect.poll(placedLabels).toEqual(['SELECT', 'employee_name', 'FROM', 'employees'])
  await expect(page.getByRole('button', { name: /^删除 / })).toHaveCount(0)
})

test('keeps the drag preview under the pointer and scrolls while held at the edge', async ({ page }) => {
  await page.goto('/#/exercise/filtering/filter-2')
  const bank = page.getByRole('region', { name: 'SQL 令牌库' })
  for (const label of ['SELECT', 'order_id', 'FROM', 'orders', 'WHERE', 'status', 'ORDER BY', 'created_at', 'WHERE', 'status', 'WHERE', 'status']) {
    await bank.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  const board = page.getByRole('region', { name: '答案编辑区' })
  await board.evaluate((element) => {
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
    element.scrollTop = 0
  })
  const bounds = (await board.boundingBox())!
  const source = (await board.getByTestId('sql-token').first().boundingBox())!
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
  await page.mouse.move(source.x + source.width, source.y + source.height / 2, { steps: 4 })
  const preview = page.getByTestId('clause-drag-preview')
  await expect(preview).toBeVisible()
  const initial = (await preview.boundingBox())!
  const edgeX = bounds.x + bounds.width - 14
  const edgeY = bounds.y + bounds.height - 7
  await page.mouse.move(edgeX, edgeY, { steps: 5 })
  expect((await preview.boundingBox())!.x).toBeGreaterThan(initial.x + 20)
  const scrollAfterMove = await board.evaluate((element) => element.scrollTop)
  await expect.poll(() => board.evaluate((element) => element.scrollTop)).toBeGreaterThan(scrollAfterMove)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(preview).toHaveCount(0)
  await expect(board.getByTestId('sql-token').first()).toHaveText('SELECT')
})

test('scrolls the mobile pipeline on a swipe that starts over a token', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'), 'Touch scrolling is covered in the mobile project.')
  await page.goto('/#/exercise/filtering/filter-2')
  for (const label of ['SELECT', 'order_id', 'FROM', 'orders', 'WHERE', 'status', 'ORDER BY', 'created_at']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  const board = page.getByRole('region', { name: '答案编辑区' })
  await board.evaluate((element) => {
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
    element.scrollTop = 0
  })
  const source = (await board.getByTestId('sql-token').first().boundingBox())!
  const x = source.x + source.width / 2
  const y = source.y + source.height / 2
  const client = await page.context().newCDPSession(page)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 22 }] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 53 }] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => board.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await expect(page.getByTestId('clause-drag-preview')).toHaveCount(0)
  await expect(board.getByTestId('sql-token').first()).toHaveText('SELECT')
})

test('all learning surfaces fit their viewport', async ({ page }, testInfo) => {
  const routes = ['learn', 'practice', 'mistakes', 'stats', 'exercise/filtering/filter-1']
  for (const route of routes) {
    await page.goto(`/#/${route}`)
    await expect(page.locator('main')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    const undersizedTargets = await page.locator('a, button').evaluateAll((elements) => elements.flatMap((element) => {
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && (rect.width < 43.9 || rect.height < 43.9)
        ? [{ label: element.textContent?.trim(), width: rect.width, height: rect.height }]
        : []
    }))
    expect(undersizedTargets, route).toEqual([])
    if (route.startsWith('exercise/')) {
      for (const label of ['SELECT', 'employee_name', 'FROM']) {
        await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
      }
    }
    await page.screenshot({ path: testInfo.outputPath(`${route.replaceAll('/', '-')}.png`), fullPage: true, animations: 'disabled' })
  }
})

test('review and completed states retain readable titles and stable disabled actions', async ({ page }, testInfo) => {
  await page.goto('/#/exercise/filtering/filter-1')
  await page.getByRole('button', { name: '添加 SELECT', exact: true }).click()
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('incorrect-feedback.png'), fullPage: true, animations: 'disabled' })
  await page.goto('/#/mistakes')
  const lesson = page.getByRole('link', { name: '找出高薪员工', exact: true })
  await expect(lesson).toHaveCSS('font-family', /Plus Jakarta Sans Variable/)
  await expect(lesson).toHaveCSS('color', 'rgb(63, 65, 71)')
  await page.screenshot({ path: testInfo.outputPath('pending-review.png'), fullPage: true, animations: 'disabled' })
  await lesson.click()
  await expect(page.getByTestId('placed-token')).toHaveCount(1)
  for (const label of ['employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  const check = page.getByRole('button', { name: '检查答案', exact: true })
  await check.click()
  await expect(page.getByText('完成！本次获得 10 XP。')).toBeVisible()
  await expect(check).toBeDisabled()
  await check.hover()
  await page.mouse.down()
  await expect(check).toHaveCSS('transform', 'none')
  await page.mouse.up()
  await page.screenshot({ path: testInfo.outputPath('completed-exercise.png'), fullPage: true, animations: 'disabled' })
})

test('small text on mint and muted surfaces meets AA contrast', async ({ page }) => {
  const surfaces = [
    { route: 'learn', selector: '[data-chapter-state="locked"] p, [data-chapter-state="locked"] .progress-bar__label' },
    { route: 'mistakes', selector: '.empty-state .pressable-button' },
    { route: 'exercise/filtering/filter-1', selector: '.sql-token[data-token-kind="field"]' },
  ]
  for (const { route, selector } of surfaces) {
    await page.goto(`/#/${route}`)
    const contrasts = await page.locator(selector).evaluateAll((elements) => elements.map((element) => {
      const rgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number)
      const luminance = (color: number[]) => color.map((channel) => channel / 255)
        .map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
        .reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0)
      let ancestor: Element | null = element
      let background = 'rgb(255, 255, 255)'
      while (ancestor) {
        const candidate = getComputedStyle(ancestor).backgroundColor
        if (candidate !== 'rgba(0, 0, 0, 0)') { background = candidate; break }
        ancestor = ancestor.parentElement
      }
      const foreground = getComputedStyle(element).color
      const [light, dark] = [luminance(rgb(foreground)), luminance(rgb(background))].sort((a, b) => b - a)
      return { text: element.textContent, ratio: (light + .05) / (dark + .05) }
    }))
    expect(contrasts.length, selector).toBeGreaterThan(0)
    for (const { text, ratio } of contrasts) expect.soft(ratio, `${route}: ${text}`).toBeGreaterThanOrEqual(4.5)
  }
})
