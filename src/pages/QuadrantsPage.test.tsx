import {
  cleanup,
  render,
  screen,
  within,
  fireEvent
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as collection from '../hooks/useTaskCollection'
import * as organization from '../hooks/useOrganization'
import { taskService } from '../app/services'
import { createTask } from '../domain/task/task.rules'
import { AppError } from '../domain/shared/app-error'
import { QuadrantsPage } from './QuadrantsPage'

const task = createTask(
  { title: '待整理' },
  { source: 'inbox' },
  { id: 'task', now: '2026-11-16T00:00:00.000Z', sortOrder: 1 }
)
beforeEach(() => {
  vi.spyOn(collection, 'useTaskCollection').mockReturnValue([task])
  vi.spyOn(organization, 'useProjects').mockReturnValue([])
  vi.spyOn(organization, 'useTags').mockReturnValue([])
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('quadrants homepage', () => {
  it('keeps four independent drafts with unique labels and focuses first input on n', async () => {
    const create = vi.spyOn(taskService, 'create').mockResolvedValue(task)
    render(<QuadrantsPage />)
    const user = userEvent.setup()
    const first = screen.getByLabelText('重要且紧急的新任务标题')
    const second = screen.getByLabelText('重要但不紧急的新任务标题')
    await user.type(second, '保留草稿')
    await user.type(first, '新任务{Enter}')
    expect(create).toHaveBeenCalledWith(
      { title: '新任务' },
      { source: 'quadrant', importance: 'important', urgency: 'urgent' }
    )
    expect(second).toHaveValue('保留草稿')
    const ids = screen.getAllByRole('textbox').map((input) => input.id)
    expect(new Set(ids).size).toBe(4)
    await user.click(screen.getByRole('heading', { name: '四象限' }))
    await user.keyboard('n')
    expect(first).toHaveFocus()
  })

  it('keeps a task in its original group until save resolves and prevents duplicate moves', async () => {
    let resolve: (() => void) | undefined
    const move = vi
      .spyOn(taskService, 'updateClassification')
      .mockImplementation(
        () =>
          new Promise((resolvePromise) => {
            resolve = () => resolvePromise(task)
          })
      )
    render(<QuadrantsPage />)
    const select = screen.getByRole('combobox', { name: '移动到象限：待整理' })
    fireEvent.change(select, { target: { value: 'important-urgent' } })
    fireEvent.change(select, { target: { value: 'not-important-urgent' } })
    expect(move).toHaveBeenCalledTimes(1)
    expect(select).toBeDisabled()
    expect(
      within(screen.getByRole('region', { name: '未分类' })).getByText('待整理')
    ).toBeVisible()
    resolve?.()
    await screen.findByText('已移到重要且紧急')
  })

  it('reports a conflict without moving or silently retrying', async () => {
    const move = vi
      .spyOn(taskService, 'updateClassification')
      .mockRejectedValue(new AppError('CONFLICT', 'stale'))
    render(<QuadrantsPage />)
    await userEvent
      .setup()
      .selectOptions(
        screen.getByRole('combobox', { name: '移动到象限：待整理' }),
        'important-urgent'
      )
    expect(await screen.findByRole('alert')).toHaveTextContent('请刷新')
    expect(
      within(screen.getByRole('region', { name: '未分类' })).getByText('待整理')
    ).toBeVisible()
    expect(move).toHaveBeenCalledTimes(1)
  })

  it('ignores moving to the existing quadrant', async () => {
    vi.mocked(collection.useTaskCollection).mockReturnValue([
      { ...task, importance: 'important', urgency: 'urgent' }
    ])
    const move = vi.spyOn(taskService, 'updateClassification')
    render(<QuadrantsPage />)
    await userEvent
      .setup()
      .selectOptions(
        screen.getByRole('combobox', { name: '移动到象限：待整理' }),
        'important-urgent'
      )
    expect(move).not.toHaveBeenCalled()
  })
})
