import { useCallback, useRef, useState } from 'react'
import { taskService } from '../app/services'
import { QUADRANTS, groupQuadrantTasks } from '../domain/task/quadrants'
import { getEisenhowerQuadrant } from '../domain/task/task.rules'
import type { EisenhowerQuadrant, Task } from '../domain/task/task.types'
import { AppError } from '../domain/shared/app-error'
import { useTaskCollection } from '../hooks/useTaskCollection'
import { useProjects, useTags } from '../hooks/useOrganization'
import { useTaskKeyboard } from '../hooks/useTaskKeyboard'
import { QuickAdd } from '../features/task-create/QuickAdd'
import { TaskItem } from '../features/task-list/TaskItem'
import { TaskDetailsPanel } from '../features/task-detail/TaskDetailsPanel'

type Feedback = {
  message: string
  taskId?: string
  undo?: 'complete' | 'delete'
}

export function QuadrantsPage() {
  const tasks = useTaskCollection('all', undefined, false, true, true)
  const projects = useProjects(true)
  const tags = useTags()
  const groups = groupQuadrantTasks(tasks ?? [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const lock = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const draggingId = useRef<string | null>(null)
  const [dropTarget, setDropTarget] = useState<EisenhowerQuadrant | null>(null)
  const selectedTask = tasks?.find((task) => task.id === selectedId) ?? null
  const closeDetails = useCallback(() => {
    setSelectedId(null)
    window.setTimeout(() => trigger.current?.focus(), 0)
  }, [])
  useTaskKeyboard({ onEscape: closeDetails })

  async function run(operation: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setError(null)
    try {
      await operation()
    } catch (cause) {
      setError(
        cause instanceof AppError && cause.code === 'CONFLICT'
          ? '云端记录已更新，请刷新后再操作。此次修改没有覆盖云端数据。'
          : cause instanceof AppError
            ? cause.message
            : '操作没有保存，原任务仍保留，请重试。'
      )
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  async function move(task: Task, target: EisenhowerQuadrant) {
    if (getEisenhowerQuadrant(task) === target) return
    const quadrant = QUADRANTS.find((item) => item.id === target)
    if (!quadrant) return
    await run(async () => {
      await taskService.updateClassification(task.id, {
        importance: quadrant.importance,
        urgency: quadrant.urgency
      })
      setFeedback({ message: `已移到${quadrant.label}` })
      requestAnimationFrame(() =>
        document.getElementById(`quadrant-${target}`)?.focus()
      )
    })
  }

  async function complete(task: Task) {
    await run(async () => {
      await taskService.complete(task.id)
      if (selectedId === task.id) closeDetails()
      setFeedback({
        message: `“${task.title}”已完成`,
        taskId: task.id,
        undo: 'complete'
      })
    })
  }

  async function remove(task: Task) {
    await run(async () => {
      await taskService.softDelete(task.id)
      closeDetails()
      setFeedback({
        message: `“${task.title}”已删除`,
        taskId: task.id,
        undo: 'delete'
      })
    })
  }

  function renderTasks(items: Task[]) {
    return items.length ? (
      <ul className="task-list quadrant-task-list">
        {items.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            selected={selectedId === task.id}
            disabled={pending}
            project={
              projects?.find((project) => project.id === task.projectId) ?? null
            }
            taskTags={tags?.filter((tag) => task.tagIds.includes(tag.id)) ?? []}
            onToggle={complete}
            onSelect={(item) => {
              trigger.current =
                document.activeElement instanceof HTMLElement
                  ? document.activeElement
                  : null
              setSelectedId(item.id)
            }}
            controls={
              <div
                className="quadrant-task-controls"
                title={selectedId === task.id ? '关闭详情后可移动' : undefined}
              >
                <button
                  type="button"
                  className="quadrant-drag-handle"
                  draggable={!pending && selectedId !== task.id}
                  disabled={pending || selectedId === task.id}
                  aria-label={`拖动任务：${task.title}`}
                  title="拖动到其他象限，也可使用移动菜单"
                  onDragStart={(event) => {
                    if (lock.current) {
                      event.preventDefault()
                      return
                    }
                    draggingId.current = task.id
                    event.dataTransfer.setData('text/plain', task.id)
                    event.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragEnd={() => {
                    draggingId.current = null
                    setDropTarget(null)
                  }}
                >
                  ⠿
                </button>
                <select
                  aria-label={`移动到象限：${task.title}`}
                  aria-describedby="quadrant-move-help"
                  value=""
                  disabled={pending || selectedId === task.id}
                  onChange={(event) =>
                    void move(task, event.target.value as EisenhowerQuadrant)
                  }
                >
                  <option value="" disabled>
                    移动到象限
                  </option>
                  {QUADRANTS.map((quadrant, index) => (
                    <option key={quadrant.id} value={quadrant.id}>
                      {index + 1} · {quadrant.label}
                    </option>
                  ))}
                </select>
              </div>
            }
          />
        ))}
      </ul>
    ) : (
      <p className="quadrant-empty">这里还没有任务</p>
    )
  }

  return (
    <div
      className={`task-page quadrant-page${selectedTask ? ' has-detail' : ''}`}
    >
      <section className="task-workspace quadrant-workspace">
        <p id="quadrant-move-help" className="sr-only">
          聚焦移动菜单后可按 1 至 4 选择对应象限。
        </p>
        <header className="page-header">
          <div>
            <span className="eyebrow">FOCUS</span>
            <h1>四象限</h1>
            <p>按重要性与紧急性安排注意力，在象限里直接记下一件事。</p>
          </div>
        </header>
        {error ? (
          <p className="inline-error" role="alert">
            {error}
          </p>
        ) : null}
        {tasks === undefined ? (
          <p role="status">正在读取云端任务…</p>
        ) : (
          <>
            <div className="quadrant-grid">
              {QUADRANTS.map((quadrant) => (
                <section
                  key={quadrant.id}
                  aria-labelledby={`quadrant-${quadrant.id}`}
                  className={`quadrant quadrant-${quadrant.id}${dropTarget === quadrant.id ? ' is-drop-target' : ''}`}
                  onDragOver={(event) => {
                    if (!draggingId.current || pending) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    setDropTarget(quadrant.id)
                  }}
                  onDragLeave={(event) => {
                    if (
                      !event.currentTarget.contains(
                        event.relatedTarget as Node | null
                      )
                    )
                      setDropTarget(null)
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    const id = draggingId.current
                    draggingId.current = null
                    setDropTarget(null)
                    if (!id || event.dataTransfer.getData('text/plain') !== id)
                      return
                    const task = tasks.find((item) => item.id === id)
                    if (task) void move(task, quadrant.id)
                  }}
                >
                  <header className="quadrant-header">
                    <h2 id={`quadrant-${quadrant.id}`} tabIndex={-1}>
                      {quadrant.label}
                    </h2>
                    <span aria-label={`${groups[quadrant.id].length} 项任务`}>
                      {groups[quadrant.id].length}
                    </span>
                  </header>
                  <QuickAdd
                    context={{
                      source: 'quadrant',
                      importance: quadrant.importance,
                      urgency: quadrant.urgency
                    }}
                    label={`${quadrant.label}的新任务标题`}
                    placeholder="记下一件事"
                  />
                  {renderTasks(groups[quadrant.id])}
                </section>
              ))}
            </div>
            <section
              className="quadrant quadrant-unclassified"
              aria-labelledby="quadrant-unclassified"
            >
              <header className="quadrant-header">
                <h2 id="quadrant-unclassified" tabIndex={-1}>
                  未分类
                </h2>
                <span>{groups.unclassified.length}</span>
              </header>
              <p>重要性或紧急性尚未设置，可拖入象限或使用移动菜单。</p>
              {renderTasks(groups.unclassified)}
            </section>
          </>
        )}
      </section>
      <TaskDetailsPanel
        key={selectedTask?.id ?? 'none'}
        task={selectedTask}
        onClose={closeDetails}
        onDelete={remove}
      />
      {feedback ? (
        <div className="feedback-toast" role="status">
          <span>{feedback.message}</span>
          {feedback.taskId ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  if (!feedback.taskId) return
                  if (feedback.undo === 'delete')
                    await taskService.restoreDeleted(feedback.taskId)
                  else await taskService.reopen(feedback.taskId)
                  setFeedback({ message: '已撤销' })
                })
              }
            >
              撤销
            </button>
          ) : null}
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setFeedback(null)}
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  )
}
