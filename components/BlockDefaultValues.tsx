"use client";

import { useState } from 'react';
import { blockScopeName, type FieldConfig } from '@/lib/template-parser';
import { defaultBlockCount } from '@/lib/block-defaults';
import { getDefaultValue } from '@/lib/field-defaults';
import FieldRenderer from './FieldRenderer';

export default function BlockDefaultValues({ fields, onChange, allFields, parentPath, onNestedChange }: {
    fields: FieldConfig[];
    onChange: (fieldId: string, index: number, value: any, inherit?: boolean) => void;
    allFields?: FieldConfig[];
    parentPath?: number[];
    onNestedChange?: (fieldId: string, path: string, value: any, inherit?: boolean) => void;
}) {
    const [selected, setSelected] = useState(0);
    const count = defaultBlockCount(fields);
    const index = Math.min(selected, Math.max(0, count - 1));
    const scope = blockScopeName(fields[0]?.block_name, fields[0]?.parent_block_name);
    const children = new Map<string, FieldConfig[]>();
    if (scope) for (const field of allFields ?? []) {
        if (field.parent_block_name !== scope || !field.block_name) continue;
        const childFields = children.get(field.block_name) ?? [];
        childFields.push(field);
        children.set(field.block_name, childFields);
    }
    const editableFields = fields.filter(field => !field.is_block_definition);
    if (!editableFields.length && !children.size) return null;
    const path = [...(parentPath ?? []), index];
    const overrideKey = parentPath ? path.join('.') : index;
    return <details className="mb-3 border border-(--primary)/20 p-2">
        <summary className="cursor-pointer text-xs text-(--primary)">{parentPath ? `Nested Default Values · ${fields[0]?.block_name}` : 'Block Default Values'}</summary>
        <p className="my-2 text-xs text-(--foreground)/50">ตั้งค่า Default Value เฉพาะฟิลด์ที่ต้องการให้ต่างจาก Default Value กลาง มีผลกับดราฟต์ใหม่เท่านั้น</p>
        {count === 0 ? <p className="text-xs text-(--foreground)/40">ตั้ง Initial อย่างน้อย 1 เพื่อกำหนดค่าเริ่มต้นแยกบล็อก</p> : <>
            <label className="flex items-center gap-2 text-xs text-(--primary)">
                Block
                <input type="number" min={1} max={count} step={1} value={index + 1}
                    onChange={event => {
                        const value = Number(event.target.value);
                        if (Number.isSafeInteger(value)) setSelected(Math.max(0, Math.min(count - 1, value - 1)));
                    }} className="w-16 shrink-0 bg-black border border-(--primary)/30 p-1" />
                <span>/ {count}</span>
            </label>
            <div className="mt-3 flex flex-col gap-3">
                {editableFields.map(field => {
                    const overrides = parentPath ? field.nested_block_default_values : field.block_default_values;
                    const custom = Object.prototype.hasOwnProperty.call(overrides ?? {}, overrideKey);
                    const setValue = (value: any, inherit?: boolean) => parentPath
                        ? onNestedChange?.(field.id, String(overrideKey), value, inherit)
                        : onChange(field.id, index, value, inherit);
                    const inherited = parentPath && Object.prototype.hasOwnProperty.call(field.block_default_values ?? {}, index)
                        ? field.block_default_values![index] : getDefaultValue(field);
                    return <div key={`${field.id}-${index}`} className="min-w-0 space-y-2 border border-(--primary)/25 bg-(--background) p-2">
                        <p className="font-Google-Sans break-words text-sm font-bold">{field.label || field.variable_name}</p>
                        <label className="flex items-center gap-2 text-xs text-(--foreground)/70 cursor-pointer">
                            <input type="checkbox" checked={custom} className="peer sr-only" onChange={event => setValue(structuredClone(inherited), !event.target.checked)} />
                            <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center border border-(--primary)/30 bg-black/30 peer-checked:[&>span]:bg-(--primary) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--primary)">
                                <span className="h-2 w-2" />
                            </span>
                            custom default value
                        </label>
                        {custom && <div className="min-w-0">
                            <FieldRenderer field={field.type === 'bbcode' ? { ...field, config: { ...field.config, bbcode_height: 'compact' } } : field}
                                hideLabel value={overrides![overrideKey]}
                                onChange={(_name, value) => setValue(value)} />
                        </div>}
                    </div>;
                })}
                {[...children].map(([name, childFields]) => <BlockDefaultValues key={name} fields={childFields}
                    allFields={allFields} parentPath={path} onNestedChange={onNestedChange} onChange={onChange} />)}
            </div>
        </>}
    </details>;
}
