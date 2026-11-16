import { describe, expect, it, vi } from 'vitest'
import { QUADRANTS, groupQuadrantTasks } from './quadrants'
import { createTask, updateTaskClassification } from './task.rules'
import { TaskService } from './task.service'
import type { Task } from './task.types'
import type { TaskRepository } from './task.repository'

const options = { id: 'one', now: '2026-11-16T00:00:00.000Z', sortOrder: 1 }

describe('MVP-015 quadrants', () => {
  it.each(QUADRANTS)(
    'creates $label atomically without inbox or dates',
    async (quadrant) => {
      const save = vi.fn().mockResolvedValue(undefined)
      const service = new TaskService({
        repository: { save } as unknown as TaskRepository
      })
      const task = await service.create(
        { title: '新任务' },
        {
          source: 'quadrant',
          importance: quadrant.importance,
          urgency: quadrant.urgency
        }
      )
      expect(task).toMatchObject({
        importance: quadrant.importance,
        urgency: quadrant.urgency,
        inbox: false,
        plannedDate: null,
        deadline: null
      })
      expect(save).toHaveBeenCalledExactlyOnceWith(task)
    }
  )

  it('groups partial classifications once, excludes completed/deleted and sorts newest first', () => {
    const base = createTask({ title: '旧任务' }, { source: 'inbox' }, options)
    const partial = { ...base, id: 'partial', importance: 'important' as const }
    const newer = {
      ...base,
      id: 'newer',
      createdAt: '2026-11-17T00:00:00.000Z'
    }
    const classified = QUADRANTS.map((q) => ({
      ...base,
      id: q.id,
      importance: q.importance,
      urgency: q.urgency
    }))
    const grouped = groupQuadrantTasks([
      base,
      partial,
      newer,
      ...classified,
      { ...base, id: 'done', status: 'completed' },
      { ...base, id: 'deleted', deletedAt: options.now }
    ])
    expect(grouped.unclassified.map((t) => t.id)).toEqual([
      'newer',
      'one',
      'partial'
    ])
    expect(Object.values(grouped).flat()).toHaveLength(7)
    for (const quadrant of QUADRANTS)
      expect(grouped[quadrant.id].map((t) => t.id)).toEqual([quadrant.id])
  })

  it('moving changes only the two dimensions and timestamp', () => {
    const task: Task = {
      ...createTask({ title: '保留信息' }, { source: 'inbox' }, options),
      notes: '备注',
      plannedDate: '2026-11-16',
      deadline: '2026-11-18',
      projectId: 'project',
      tagIds: ['tag']
    }
    expect(
      updateTaskClassification(
        task,
        { importance: 'important', urgency: 'urgent' },
        '2026-11-17T00:00:00.000Z'
      )
    ).toEqual({
      ...task,
      importance: 'important',
      urgency: 'urgent',
      updatedAt: '2026-11-17T00:00:00.000Z'
    })
  })
})
