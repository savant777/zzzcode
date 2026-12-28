"use client";

import { useId, type ReactNode } from 'react';
import { DndContext, closestCenter, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

function OrderRow({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, position: 'relative', zIndex: isDragging ? 2 : undefined }}
        className="flex min-w-0 items-center gap-2 border border-(--primary)/25 bg-(--background) p-2">
        <button type="button" {...attributes} {...listeners} aria-label={`ย้าย ${label}`}
            className="h-11 w-5 shrink-0 touch-none cursor-grab text-xl text-(--primary) active:cursor-grabbing">⋮</button>
        {children}
    </li>;
}

export default function SortableOrderList({ label, items, onReorder }: {
    label: string;
    items: { id: string; label: string; content: ReactNode }[];
    onReorder: (ids: string[]) => void;
}) {
    const contextId = useId();
    const ids = items.map(item => item.id);
    const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
    return <DndContext id={contextId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const from = ids.indexOf(String(active.id)), to = ids.indexOf(String(over.id));
        if (from >= 0 && to >= 0) onReorder(arrayMove(ids, from, to));
    }}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol aria-label={label} className="flex flex-col gap-2">
                {items.map(item => <OrderRow key={item.id} id={item.id} label={item.label}>{item.content}</OrderRow>)}
            </ol>
        </SortableContext>
    </DndContext>;
}
