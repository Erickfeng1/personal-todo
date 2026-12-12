import { expect as baseExpect, test } from '@playwright/test'

const expect = baseExpect.configure({ timeout: 90_000 })

test('设置页改密并撤销另一浏览器的会话', async ({ page, browser }) => {
  test.setTimeout(360_000)
  const current = 'e2e-only-password1'
  const next = 'Testpass12'
  const other = await browser.newContext()
  let changed = false
  try {
    const second = await other.newPage()
    for (const target of [page, second]) {
      await target.goto('/settings')
      await target.getByLabel('访问密码', { exact: true }).fill(current)
      await target.getByRole('button', { name: '解锁并加载云端数据' }).click()
      await expect(
        target.getByRole('heading', { name: '设置', exact: true })
      ).toBeVisible()
    }
    await page.getByLabel('当前密码').fill('incorrect-password')
    await page.getByLabel('新密码', { exact: true }).fill(next)
    await page.getByLabel('确认新密码').fill(current)
    await page.getByRole('button', { name: '修改密码', exact: true }).click()
    await expect(page.getByText('两次输入的新密码不一致。')).toBeVisible()
    await page.getByLabel('确认新密码').fill(next)
    await page.getByRole('button', { name: '修改密码', exact: true }).click()
    await expect(page.getByText('当前密码不正确。')).toBeVisible()
    await page.getByLabel('当前密码').fill(current)
    await page.getByRole('button', { name: '修改密码', exact: true }).click()
    await expect(page.getByText('访问密码已修改。')).toBeVisible()
    changed = true
    await page.reload()
    await expect(
      page.getByRole('heading', { name: '设置', exact: true })
    ).toBeVisible()
    await second.reload()
    await second.getByLabel('访问密码', { exact: true }).fill(current)
    await second.getByRole('button', { name: '解锁并加载云端数据' }).click()
    await expect(second.getByText('访问密码不正确。')).toBeVisible()
    await second.getByLabel('访问密码', { exact: true }).fill(next)
    await second.getByRole('button', { name: '解锁并加载云端数据' }).click()
    await expect(
      second.getByRole('heading', { name: '设置', exact: true })
    ).toBeVisible()
  } finally {
    await other.close()
    // Restore the test-only password for subsequent browser projects.
    if (changed) {
      const restored = await page.request.patch('/api/auth/session', {
        headers: { origin: 'http://127.0.0.1:4173' },
        data: { password: next, newPassword: current },
        timeout: 90_000
      })
      expect(restored.ok()).toBe(true)
    }
  }
})
