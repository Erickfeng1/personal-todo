import { getEisenhowerQuadrant } from './task.rules'
import type {
  EisenhowerQuadrant,
  Task,
  TaskImportance,
  TaskUrgency
} from './task.types'

export const QUADRANTS: ReadonlyArray<{
  id: EisenhowerQuadrant
  label: string
  importance: TaskImportance
  urgency: TaskUrgency
}> = [
  {
    id: 'important-urgent',
    label: '重要且紧急',
    importance: 'important',
    urgency: 'urgent'
  },
  {
    id: 'important-not-urgent',
    label: '重要但不紧急',
    importance: 'important',
    urgency: 'not-urgent'
  },
  {
    id: 'not-important-urgent',
    label: '不重要但紧急',
    importance: 'not-important',
    urgency: 'urgent'
  },
  {
    id: 'not-important-not-urgent',
    label: '不重要且不紧急',
    importance: 'not-important',
    urgency: 'not-urgent'
  }
]

export function groupQuadrantTasks(tasks: Task[]) {
  const groups: Record<EisenhowerQuadrant | 'unclassified', Task[]> = {
    'important-urgent': [],
    'important-not-urgent': [],
    'not-important-urgent': [],
    'not-important-not-urgent': [],
    unclassified: []
  }
  for (const task of [...tasks].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  )) {
    if (task.status === 'todo' && task.deletedAt === null) {
      groups[getEisenhowerQuadrant(task) ?? 'unclassified'].push(task)
    }
  }
  return groups
}
