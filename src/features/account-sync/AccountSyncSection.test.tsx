import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CloudAuthContext,
  unavailableCloudAuth
} from '../../auth/cloud-auth-context'
import { legacyLocalDataReader } from '../../data/migration/legacy-local-data'
import { cloudStore } from '../../cloud/cloud-store'
import { db } from '../../data/db'
import { createTask } from '../../domain/task/task.rules'
import { AccountSyncSection } from './AccountSyncSection'

const statistics = {
  activeTaskCount: 2,
  completedTaskCount: 3,
  deletedTaskCount: 1,
  projectCount: 1,
  tagCount: 2
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('cloud access settings', () => {
  it('shows Neon as the source and locks the session explicitly', async () => {
    vi.spyOn(legacyLocalDataReader, 'getSummary').mockResolvedValue({
      taskCount: 0,
      projectCount: 0,
      tagCount: 0
    })
    const signOut = vi.fn().mockResolvedValue(undefined)
    render(
      <CloudAuthContext.Provider
        value={{
          ...unavailableCloudAuth,
          status: 'signed-in',
          userId: 'single-user',
          userLabel: '私人云端',
          signOut
        }}
      >
        <AccountSyncSection statistics={statistics} />
      </CloudAuthContext.Provider>
    )

    expect(screen.getByText(/Neon 是任务/)).toBeInTheDocument()
    expect(screen.getByText('6')).toBeInTheDocument()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: '锁定并退出' }))
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('offers legacy import only when the cloud is empty', async () => {
    vi.spyOn(legacyLocalDataReader, 'getSummary').mockResolvedValue({
      taskCount: 4,
      projectCount: 1,
      tagCount: 2
    })
    render(
      <CloudAuthContext.Provider
        value={{ ...unavailableCloudAuth, status: 'signed-in' }}
      >
        <AccountSyncSection
          statistics={{
            activeTaskCount: 0,
            completedTaskCount: 0,
            deletedTaskCount: 0,
            projectCount: 0,
            tagCount: 0
          }}
        />
      </CloudAuthContext.Provider>
    )

    expect(
      await screen.findByRole('button', { name: '导入旧数据到云端' })
    ).toBeInTheDocument()
  })
  it('keeps legacy data on cancel and failure, then permits retry', async () => {
    const task = createTask(
      { title: 'Legacy migration fixture' },
      { source: 'inbox' },
      {
        id: crypto.randomUUID(),
        now: '2026-11-16T00:00:00.000Z',
        sortOrder: 1
      }
    )
    await db.tasks.put(task)
    try {
      const restore = vi
        .spyOn(cloudStore, 'restore')
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce({ taskCount: 1, projectCount: 0, tagCount: 0 })
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
      render(
        <AccountSyncSection
          statistics={{
            activeTaskCount: 0,
            completedTaskCount: 0,
            deletedTaskCount: 0,
            projectCount: 0,
            tagCount: 0
          }}
        />
      )
      const button = await screen.findByRole('button', {
        name: '导入旧数据到云端'
      })
      const user = userEvent.setup()
      await user.click(button)
      expect(restore).not.toHaveBeenCalled()
      expect(await db.tasks.get(task.id)).toEqual(task)
      confirm.mockReturnValue(true)
      await user.click(button)
      expect(await screen.findByText(/迁移失败/)).toBeInTheDocument()
      expect(await db.tasks.get(task.id)).toEqual(task)
      await user.click(button)
      expect(restore).toHaveBeenCalledTimes(2)
      expect(await db.tasks.get(task.id)).toEqual(task)
    } finally {
      await db.tasks.delete(task.id)
    }
  })
})
