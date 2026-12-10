"use client";

import type { ComponentProps } from 'react';
import { blockScopeName, type FieldConfig } from '@/lib/template-parser';
import { groupsFor, getBlockFormSections, getFormSections, setFormSectionOrder, type FormSection } from '@/lib/form-layout';
import TemplateBlockContainer from './TemplateBlockContainer';
import FormOrderEditor from './FormOrderEditor';

export default function TemplateFormSections({ fields, onFieldsChange, ...callbacks }: {
    fields: FieldConfig[]; onFieldsChange: (fields: FieldConfig[]) => void;
} & ComponentProps<typeof TemplateBlockContainer>) {
    const sections = getFormSections(fields);
    const renderBlock = (name: string, rootFields: FieldConfig[], parent?: string, sortableId?: string): React.ReactNode => {
        const scope = blockScopeName(name, parent);
        const childFields = fields.filter((field: FieldConfig) => field.parent_block_name === scope);
        const blockSections = getBlockFormSections(rootFields, childFields);
        return <TemplateBlockContainer key={name} {...callbacks} blockName={name} groups={groupsFor(rootFields)}
            disableSort={!parent} isNested={!!parent} parentBlockName={parent} sortableId={sortableId}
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
                    <div className="flex flex-col gap-8 [&>div]:mb-0">
                        {[...new Set(section.fields.sort((a, b) => (a.block_group_member_order ?? 0) - (b.block_group_member_order ?? 0)).map(f => f.block_name!))]
                            .map(name => renderBlock(name, section.fields.filter(f => f.block_name === name)))}
                    </div>
                </div>}
        </div>)}
    </>;
}
