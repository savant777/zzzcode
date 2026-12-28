"use client";

import { getFormSections, setFormSectionOrder } from '@/lib/form-layout';
import type { FieldConfig } from '@/lib/template-parser';
import SortableOrderList from './SortableOrderList';

export default function FormOrderEditor({ fields, onChange }: { fields: FieldConfig[]; onChange: (fields: FieldConfig[]) => void }) {
    const sections = getFormSections(fields);
    const items = sections.map(section => ({
        id: section.id,
        label: `${section.kind} ${section.name}`,
        content: <div className="min-w-0">
            <span className="block text-[10px] uppercase leading-tight text-(--primary) opacity-60">{section.kind === 'group' ? 'FIELD GROUP' : section.kind}</span>
            <p className="break-words text-sm font-bold leading-snug">{section.name}</p>
        </div>,
    }));
    return <details className="mb-5 border border-(--primary)/30 p-3">
        <summary className="cursor-pointer text-sm text-(--primary)">Rearrange Form Order</summary>
        <p className="mt-2 mb-3 text-xs leading-relaxed opacity-60">ลาก FIELD GROUP, BLOCK หรือ GBLOCK เพื่อจัดลำดับการแสดงผลในหน้า Editor</p>
        <SortableOrderList label="ลำดับส่วนในฟอร์ม Editor" items={items}
            onReorder={ids => onChange(setFormSectionOrder(fields, ids, sections))} />
    </details>;
}
