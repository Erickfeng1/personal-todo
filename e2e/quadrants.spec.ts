import { test, expect } from '@playwright/test'
import { QUADRANTS } from '../src/domain/task/quadrants'
import type { CloudDataSnapshot } from '../src/cloud/cloud.types'

test('MVP-015: quadrant capture, movement, lifecycle and failures', async ({
  page,
  isMobile
}, testInfo) => {
  test.setTimeout(300_000)
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 1100 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.getByLabel('访问密码').fill('e2e-only-password1')
  await page.getByRole('button', { name: '解锁并加载云端数据' }).click()
  await expect(page).toHaveURL(/\/quadrants$/)
  const secondInput = page.getByLabel('重要但不紧急的新任务标题')
  await secondInput.fill('保留跨区域草稿')
  const titles = QUADRANTS.map((q) => `${q.label}-${crypto.randomUUID()}`)
  let writes = 0
  page.on('request', (request) => {
    if (
      request.url().endsWith('/api/data/entity') &&
      request.method() === 'PUT'
    )
      writes++
  })
  for (const [index, quadrant] of QUADRANTS.entries()) {
    const region = page.getByRole('region', {
      name: quadrant.label,
      exact: true
    })
    await region.getByRole('textbox').fill(titles[index]!)
    await region.getByRole('button', { name: '添加', exact: true }).click()
    await expect(
      region.getByText(titles[index]!, { exact: true })
    ).toBeVisible()
    if (index === 0) await expect(secondInput).toHaveValue('保留跨区域草稿')
  }
  expect(writes).toBe(4)
  await page.reload()
  for (const [index, quadrant] of QUADRANTS.entries()) {
    await expect(
      page
        .getByRole('region', { name: quadrant.label, exact: true })
        .getByText(titles[index]!, { exact: true })
    ).toBeVisible()
  }
  await page.screenshot({
    path: testInfo.outputPath('quadrants-ready.png'),
    fullPage: true
  })
  const snapshot = (await (
    await page.request.get('/api/data/state')
  ).json()) as CloudDataSnapshot
  for (const [index, quadrant] of QUADRANTS.entries()) {
    expect(
      snapshot.data.tasks.find((task) => task.title === titles[index])
    ).toMatchObject({
      importance: quadrant.importance,
      urgency: quadrant.urgency,
      inbox: false,
      plannedDate: null,
      deadline: null
    })
  }
  const title = titles[0]!
  const region = (label: string) =>
    page.getByRole('region', { name: label, exact: true })
  async function dragToQuadrant(label: string) {
    const handle = page.getByRole('button', {
      name: `拖动任务：${title}`,
      exact: true
    })
    await handle.scrollIntoViewIfNeeded()
    const box = await handle.boundingBox()
    if (!box) throw new Error('Missing drag handle')
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 12, y + 6, { steps: 5 })
    const heading = region(label).getByRole('heading')
    await heading.scrollIntoViewIfNeeded()
    await heading.hover()
    await heading.hover()
    await page.mouse.up()
  }
  if (!isMobile) {
    await dragToQuadrant('不重要且不紧急')
    await expect(
      region('不重要且不紧急').getByText(title, { exact: true })
    ).toBeVisible()
  }
  await page
    .getByRole('combobox', { name: `移动到象限：${title}`, exact: true })
    .selectOption('important-not-urgent')
  await expect(
    region('重要但不紧急').getByText(title, { exact: true })
  ).toBeVisible()
  await page.reload()
  await expect(
    region('重要但不紧急').getByText(title, { exact: true })
  ).toBeVisible()
  const beforeSame = writes
  await page
    .getByRole('combobox', { name: `移动到象限：${title}`, exact: true })
    .selectOption('important-not-urgent')
  expect(writes).toBe(beforeSame)
  if (!isMobile) {
    const menu = page.getByRole('combobox', {
      name: `移动到象限：${title}`,
      exact: true
    })
    await menu.focus()
    await menu.press('1')
    await expect(
      region('重要且紧急').getByText(title, { exact: true })
    ).toBeVisible()
  }

  await page.getByRole('button').filter({ hasText: title }).click()
  const detail = page.getByRole('complementary', {
    name: `任务详情：${title}`,
    exact: true
  })
  await detail.getByLabel('备注', { exact: true }).fill('移动时保留备注')
  await detail.getByLabel('计划日期', { exact: true }).fill('2026-11-20')
  await detail.getByLabel('截止日期', { exact: true }).fill('2026-11-22')
  await detail
    .getByRole('group', { name: '重要性', exact: true })
    .getByRole('button', { name: '未设置', exact: true })
    .click()
  await detail.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(detail.getByText('已保存到云端', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '关闭详情', exact: true }).click()
  await expect(region('未分类').getByText(title, { exact: true })).toBeVisible()
  if (!isMobile) {
    await dragToQuadrant('重要且紧急')
  } else {
    await page
      .getByRole('combobox', { name: `移动到象限：${title}`, exact: true })
      .selectOption('important-urgent')
  }
  await expect(
    region('重要且紧急').getByText(title, { exact: true })
  ).toBeVisible()
  const moved = (await (
    await page.request.get('/api/data/state')
  ).json()) as CloudDataSnapshot
  expect(moved.data.tasks.find((task) => task.title === title)).toMatchObject({
    notes: '移动时保留备注',
    plannedDate: '2026-11-20',
    deadline: '2026-11-22',
    inbox: false
  })

  await page
    .getByRole('button', { name: `完成任务：${title}`, exact: true })
    .click()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(
    region('重要且紧急').getByText(title, { exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', { name: `完成任务：${title}`, exact: true })
    .click()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: '已完成', exact: true }).click()
  await page
    .getByRole('button', { name: `恢复任务：${title}`, exact: true })
    .click()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: '四象限', exact: true }).click()
  await expect(
    region('重要且紧急').getByText(title, { exact: true })
  ).toBeVisible()
  await page.getByRole('button').filter({ hasText: title }).click()
  await page.getByRole('button', { name: '删除任务', exact: true }).click()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(
    region('重要且紧急').getByText(title, { exact: true })
  ).toBeVisible()

  await page.route('**/api/data/entity', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'CLOUD_WRITE_FAILED' } }
    })
  )
  await page
    .getByRole('combobox', { name: `移动到象限：${title}`, exact: true })
    .selectOption('not-important-urgent')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(
    region('重要且紧急').getByText(title, { exact: true })
  ).toBeVisible()
  await page.unroute('**/api/data/entity')
  await page.context().setOffline(true)
  await region('重要且紧急').getByRole('textbox').fill('离线保留草稿')
  await region('重要且紧急')
    .getByRole('button', { name: '添加', exact: true })
    .click()
  await expect(region('重要且紧急').getByRole('alert')).toBeVisible()
  await expect(region('重要且紧急').getByRole('textbox')).toHaveValue(
    '离线保留草稿'
  )
  await page.context().setOffline(false)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: testInfo.outputPath('quadrants.png'),
    fullPage: true
  })
  expect(errors).toEqual([])
})
