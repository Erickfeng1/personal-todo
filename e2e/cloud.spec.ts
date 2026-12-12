import { test, expect } from '@playwright/test'

test('CLOUD-001/002: unlock, persist, second session, complete, offline and expire', async ({
  page,
  browser
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/inbox')
  await page.getByLabel('访问密码').fill('e2e-only-password1')
  await page.getByRole('button', { name: '解锁并加载云端数据' }).click()
  const title = `验收-${crypto.randomUUID()}`
  await page.getByLabel('新任务标题').fill(title)
  await page.getByRole('button', { name: '添加', exact: true }).click()
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  const second = await browser.newContext()
  const other = await second.newPage()
  await other.goto('/inbox')
  await other.getByLabel('访问密码').fill('e2e-only-password1')
  await other.getByRole('button', { name: '解锁并加载云端数据' }).click()
  await expect(other.getByText(title, { exact: true })).toBeVisible()
  const completeResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/data/entity') && r.request().method() === 'PUT'
  )
  await page
    .getByRole('button', { name: `完成任务：${title}`, exact: true })
    .click()
  expect((await completeResponse).status()).toBe(200)
  await page.goto('/completed')
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  const restoreResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/data/entity') && r.request().method() === 'PUT'
  )
  await page
    .getByRole('button', { name: `恢复任务：${title}`, exact: true })
    .click()
  expect((await restoreResponse).status()).toBe(200)
  await page.goto('/inbox')
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  const snapshot = await (await page.request.get('/api/data/state')).json()
  const task = snapshot.data.tasks.find(
    (item: { title: string }) => item.title === title
  )
  const revision = snapshot.revisions.tasks[task.id]
  const mutation = {
    entityType: 'task',
    entityId: task.id,
    baseRevision: revision,
    payload: task
  }
  expect(
    (
      await page.request.put('/api/data/entity', {
        data: mutation,
        headers: { origin: 'http://127.0.0.1:4173' }
      })
    ).status()
  ).toBe(200)
  expect(
    (
      await other.request.put('/api/data/entity', {
        data: mutation,
        headers: { origin: 'http://127.0.0.1:4173' }
      })
    ).status()
  ).toBe(409)
  await page.goto('/settings')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON', exact: true }).click()
  const download = await downloadPromise
  const backupPath = await download.path()
  expect(backupPath).toBeTruthy()
  await page.locator('input[type=file]').setInputFiles(backupPath)
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: '确认替换恢复', exact: true }).click()
  await expect(page.getByText(/恢复完成：/)).toBeVisible()
  await page.goto('/inbox')
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  await page.context().setOffline(true)
  await page.getByLabel('新任务标题').fill('离线不得保存')
  await page.getByRole('button', { name: '添加', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('新任务标题')).toHaveValue('离线不得保存')
  await page.context().setOffline(false)
  await page.context().clearCookies()
  await page.reload()
  await expect(page.getByLabel('访问密码')).toBeVisible()
  expect(errors).toEqual([])
  await second.close()
})
