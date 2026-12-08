import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'

/** Keeps a local copy of a server list so drag results show instantly, and resyncs when the server data changes. */
export function useOrderedList<T extends { id: string }>(source: T[] | undefined) {
  const [list, setList] = useState<T[]>(source ?? [])
  useEffect(() => setList(source ?? []), [source])
  return [list, setList] as const
}

export function SortableList<T extends { id: string }>({
  items,
  layout,
  onReorder,
  children,
}: {
  items: T[]
  layout: 'grid' | 'list'
  onReorder: (next: T[]) => void
  children: ReactNode
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const from = items.findIndex((i) => i.id === active.id)
    const to = items.findIndex((i) => i.id === over.id)
    if (from < 0 || to < 0) return
    onReorder(arrayMove(items, from, to))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext
        items={items.map((i) => i.id)}
        strategy={layout === 'grid' ? rectSortingStrategy : verticalListSortingStrategy}
      >
        {children}
      </SortableContext>
    </DndContext>
  )
}

/**
 * Wraps one sortable entry. Dragging starts only from the grip handle,
 * so taps and page scrolling on touch screens keep working normally.
 */
export function SortableItem({
  id,
  as: Tag = 'div',
  className = '',
  children,
}: {
  id: string
  as?: 'div' | 'li'
  className?: string
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
    position: 'relative',
  }
  return (
    <Tag ref={setNodeRef} style={style} className={`sortable ${isDragging ? 'dragging' : ''} ${className}`}>
      {children}
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="drag-handle"
        aria-label="Sürükleyerek sırala"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>
    </Tag>
  )
}
