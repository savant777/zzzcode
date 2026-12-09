"use client";
import { useId } from 'react';
import type { FieldConfig } from '@/lib/template-parser';
import { useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { DndContext, closestCenter } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import TemplateFieldItem from './TemplateFieldItem';

export default function TemplateGroupContainer({ id, groupName, gIdx, groupFields, onFieldDragEnd, sensors, onEdit, blockName, parentBlockName }: any) {
    groupFields = groupFields.filter((field: FieldConfig) => !field.is_block_definition);
    const contextId = useId();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 40 : 'auto',
        opacity: isDragging ? 0.5 : 1,
    };

    if (!groupFields.length) return null;

    return (
        <div ref={setNodeRef} style={style} className="flex flex-col gap-2 mb-4">
            {/* Group Header (Drag Handle) */}
            <div 
                {...attributes} 
                {...listeners} 
                className={`
                    flex items-center gap-2 px-2 py-1 bg-(--primary)/5 border-l-2 border-(--primary) touch-none cursor-grab active:cursor-grabbing hover:bg-(--primary)/10 transition-colors
                    ${isDragging ? 'bg-(--primary)/20' : ''}
                `}
            >
                <span className="text-[10px] font-black opacity-30">#{gIdx + 1}</span>
                <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-(--primary)">
                    {groupName}
                </h4>
            </div>

            {/* SortableContext for Field in each Group */}
            <DndContext id={contextId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => onFieldDragEnd(e, groupName, blockName, parentBlockName)}>
                <SortableContext items={groupFields.map((f: any) => f.id)} strategy={verticalListSortingStrategy}>
                    <div className="flex flex-col gap-2 pl-3 border-l border-white/5 ml-1">
                        {groupFields.map((field: any) => (
                            <TemplateFieldItem key={field.id} field={field} onEdit={onEdit} />
                        ))}
                    </div>
                </SortableContext>
            </DndContext>
        </div>
    );
}
