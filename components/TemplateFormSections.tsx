"use client";

import { useState, type ComponentProps } from 'react';
import { blockScopeName, type FieldConfig } from '@/lib/template-parser';
import { defaultBlockCount, orderInitialBlockSlots, type InitialBlockSlot } from '@/lib/block-defaults';
import { groupsFor, getBlockFormSections, getFormSections, setFormSectionOrder, type FormSection } from '@/lib/form-layout';
import TemplateBlockContainer from './TemplateBlockContainer';
import FormOrderEditor from './FormOrderEditor';
import SortableOrderList from './SortableOrderList';

export default function TemplateFormSections({ fields, onFieldsChange, ...callbacks }: {
    fields: FieldConfig[]; onFieldsChange: (fields: FieldConfig[]) => void;
} & Omit<ComponentProps<typeof TemplateBlockContainer>, 'fields' | 'onFieldsChange'>) {
    const sections = getFormSections(fields);
    const renderBlock = (name: string, rootFields: FieldConfig[], parent?: string, sortableId?: string): React.ReactNode => {
        const scope = blockScopeName(name, parent);
        const childFields = fields.filter((field: FieldConfig) => field.parent_block_name === scope);
        const blockSections = getBlockFormSections(rootFields, childFields);
        return <TemplateBlockContainer key={name} {...callbacks} blockName={name} groups={groupsFor(rootFields)}
            disableSort={!parent} isNested={!!parent} parentBlockName={parent} sortableId={sortableId}
            allDefaultFields={fields}
            onNestedDefaultValueChange={(fieldId: string, path: string, value: unknown, inherit?: boolean) => {
                onFieldsChange(fields.map(field => {
                    if (field.id !== fieldId) return field;
                    const overrides = { ...field.nested_block_default_values };
                    if (inherit) delete overrides[path];
                    else overrides[path] = value;
                    return { ...field, nested_block_default_values: overrides };
                }));
            }}
            renderChild={(row: FormSection) => renderBlock(row.name, row.fields, scope, row.id)}
            sections={blockSections}
            onSectionOrderChange={(ids: string[]) => onFieldsChange(setFormSectionOrder(fields, ids, blockSections, true))} />;
    };
    return <><FormOrderEditor fields={fields} onChange={onFieldsChange} />
        {sections.map(section => <div key={section.id} className="min-w-0" aria-label={`ตั้งค่า ${section.kind} ${section.name}`}>
            {section.kind === 'group'
                ? <TemplateBlockContainer {...callbacks} blockName="GLOBAL" groups={groupsFor(section.fields)} disableSort />
                : section.kind === 'block' ? renderBlock(section.name, section.fields)
                : <div className="relative mt-3 mb-6 min-w-0 border-2 border-solid border-(--primary)/70 p-3 pt-8 sm:p-4 sm:pt-8">
                    <h4 className="absolute -top-3 left-3 right-3 w-fit max-w-[calc(100%-1.5rem)] border border-(--primary)/70 bg-(--background) px-3 py-1 text-[10px] font-black uppercase tracking-wider text-(--primary) break-words sm:left-4">
                        GROUP BLOCK SCOPE: {section.name}
                    </h4>
                    <InitialBlockOrder fields={section.fields} onChange={order => onFieldsChange(fields.map(field =>
                        !field.parent_block_name && field.block_group_name === section.name
                            ? { ...field, block_group_initial_order: order } : field))} />
                    <div className="flex flex-col gap-8 [&>div]:mb-0">
                        {[...new Set([...section.fields].sort((a, b) => (a.block_group_member_order ?? 0) - (b.block_group_member_order ?? 0)).map(f => f.block_name!))]
                            .map(name => renderBlock(name, section.fields.filter(f => f.block_name === name)))}
                    </div>
                </div>}
        </div>)}
    </>;
}

function InitialBlockOrder({ fields, onChange }: {
    fields: FieldConfig[];
    onChange: (order: InitialBlockSlot[]) => void;
}) {
    const members = [...new Set([...fields].sort((a, b) =>
        (a.block_group_member_order ?? 0) - (b.block_group_member_order ?? 0)).map(field => field.block_name!))];
    const [open, setOpen] = useState(false);
    const counts = members.map(name => defaultBlockCount(fields.filter(field => field.block_name === name)));
    const slots = open ? members.flatMap((name, memberIndex) => Array.from(
        { length: counts[memberIndex] },
        (_, index): InitialBlockSlot => [name, index],
    )) : [];
    const stored = fields.find(field => field.block_group_initial_order)?.block_group_initial_order;
    const order = orderInitialBlockSlots(slots, stored);
    const slotsById = new Map(order.map(slot => [JSON.stringify(slot), slot]));
    const items = [...slotsById].map(([id, [name, index]]) => {
        const label = `${name} #${index + 1}`;
        return { id, label, content: <span className="min-w-0 break-words text-sm font-bold leading-snug">{label}</span> };
    });
    return <details className="mb-4 border border-(--primary)/20 p-2 text-xs" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer text-(--primary)">Initial Block Order ({counts.reduce((total, count) => total + count, 0)})</summary>
        <p className="my-2 text-(--foreground)/60">ลากบล็อกเพื่อจัดลำดับเริ่มต้นสำหรับดราฟต์ใหม่ จำนวนรายการมาจากค่า Initial ของแต่ละชนิด</p>
        {open && <SortableOrderList label="ลำดับบล็อกเริ่มต้น" items={items}
            onReorder={ids => onChange(ids.map(id => slotsById.get(id)!))} />}
    </details>;
}
