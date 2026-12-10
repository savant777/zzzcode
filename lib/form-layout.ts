import { blockScopeName, syncFieldsFromHTML, type FieldConfig } from './template-parser';

export type FormSection = { id: string; kind: 'group' | 'block' | 'gblock'; name: string; fields: FieldConfig[] };
const sectionKey = (kind: FormSection['kind'], name: string) => JSON.stringify([kind, name]);
const sortSections = (sections: Iterable<FormSection>, nested = false) => {
    const rank = (section: FormSection) => Math.min(...section.fields.map(field => {
        const order = !nested ? field.form_section_order : section.kind === 'group' && field.parent_block_name
            ? field.nested_group_section_order : field.block_form_section_order;
        return Number.isFinite(order) ? order! : Infinity;
    }));
    return [...sections].sort((a, b) => rank(a) - rank(b));
};

export function getFormSections(fields: FieldConfig[]): FormSection[] {
    const sections = new Map<string, FormSection>();
    // Legacy templates keep their existing groups-first Editor layout.
    const roots = [...fields.filter(f => !f.block_name).sort((a, b) => (a.group_order ?? 0) - (b.group_order ?? 0)),
        ...fields.filter(f => f.block_name && !f.parent_block_name).sort((a, b) => (a.block_order ?? 0) - (b.block_order ?? 0))];
    roots.forEach(field => {
        const kind = !field.block_name ? 'group' : field.block_group_name ? 'gblock' : 'block';
        const name = kind === 'group' ? field.group_name : kind === 'gblock' ? field.block_group_name! : field.block_name!;
        const id = sectionKey(kind, name);
        if (!sections.has(id)) sections.set(id, { id, kind, name, fields: [] });
        sections.get(id)!.fields.push(field);
    });
    return sortSections(sections.values());
}

export function getBlockFormSections(blockFields: FieldConfig[], childFields: FieldConfig[]): FormSection[] {
    const sections = new Map<string, FormSection>();
    const add = (field: FieldConfig, kind: 'group' | 'block', name: string) => {
        const id = sectionKey(kind, name);
        if (!sections.has(id)) sections.set(id, { id, kind, name, fields: [] });
        sections.get(id)!.fields.push(field);
    };
    [...blockFields].filter(f => !f.is_block_definition)
        .sort((a, b) => (a.group_order ?? 0) - (b.group_order ?? 0))
        .forEach(f => add(f, 'group', f.group_name));
    [...childFields].sort((a, b) => (a.block_order ?? 0) - (b.block_order ?? 0))
        .forEach(f => add(f, 'block', f.block_name!));
    return sortSections(sections.values(), true);
}

export function setFormSectionOrder(fields: FieldConfig[], ids: string[], sections = getFormSections(fields), nested = false): FieldConfig[] {
    if (ids.length !== sections.length || new Set(ids).size !== ids.length || ids.some(id => !sections.some(s => s.id === id))) return fields;
    const orders = new Map<string, Partial<FieldConfig>>();
    sections.forEach(section => section.fields.forEach(field => {
        const key = !nested ? 'form_section_order' : section.kind === 'group' && field.parent_block_name
            ? 'nested_group_section_order' : 'block_form_section_order';
        orders.set(field.id, { [key]: ids.indexOf(section.id) });
    }));
    return fields.map(field => orders.has(field.id) ? { ...field, ...orders.get(field.id) } : field);
}

// Field sync must preserve layout even when the last original field of a section
// is replaced. Deleted sections disappear; new sections append to a saved layout.
export function syncFormFields(blueprint: string, previous: FieldConfig[], initializeNew = false): FieldConfig[] {
    let fields = syncFieldsFromHTML(blueprint, previous);
    const parents = new Set<string>();
    for (const field of previous) {
        const scope = blockScopeName(field.block_name, field.parent_block_name);
        if (!scope) continue;
        if (field.block_form_section_order !== undefined) parents.add(field.parent_block_name ?? scope);
        if (field.nested_group_section_order !== undefined) parents.add(scope);
    }
    for (const parent of parents) {
        const sectionsIn = (input: FieldConfig[]) => getBlockFormSections(
            input.filter(f => blockScopeName(f.block_name, f.parent_block_name) === parent),
            input.filter(f => f.parent_block_name === parent),
        );
        const currentSections = sectionsIn(fields);
        const currentIds = currentSections.map(s => s.id);
        const oldIds = sectionsIn(previous).map(s => s.id);
        fields = setFormSectionOrder(fields, [
            ...oldIds.filter(id => currentIds.includes(id)),
            ...currentIds.filter(id => !oldIds.includes(id)),
        ], currentSections, true);
    }
    const sections = getFormSections(fields);
    const previousSections = getFormSections(previous);
    if (previous.some(field => field.form_section_order !== undefined)) {
        const retained = previousSections.map(s => s.id).filter(id => sections.some(s => s.id === id));
        return setFormSectionOrder(fields, [...retained, ...sections.map(s => s.id).filter(id => !retained.includes(id))]);
    }
    if (!initializeNew) return fields;
    // Scope-aware token scan: identical variable/group names inside a BLOCK must
    // never determine the position of a global field group.
    const positions = new Map<string, number>();
    const stack: string[] = [];
    const tokens = /\[(\/)?(GBLOCK|BLOCK):([^\]]+)\]|\{\{([^}:[\]]+)(?::[^}]*?)?(?:\[GROUP:[^\]]+\])?\}\}|\[REPEAT:([^\]]+)\]/g;
    for (const token of blueprint.matchAll(tokens)) {
        if (token[2]) {
            if (token[1]) stack.pop();
            else {
                if (!stack.length) {
                    const id = sectionKey(token[2] === 'GBLOCK' ? 'gblock' : 'block', token[3]);
                    if (!positions.has(id)) positions.set(id, token.index!);
                }
                stack.push(token[3]);
            }
        } else if (!stack.length) {
            const name = (token[4] || token[5])?.trim();
            const field = fields.find(f => !f.block_name && f.variable_name === name);
            if (field) {
                const id = sectionKey('group', field.group_name);
                if (!positions.has(id)) positions.set(id, token.index!);
            }
        }
    }
    sections.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity));
    return setFormSectionOrder(fields, sections.map(s => s.id));
}

export const groupsFor = (fields: FieldConfig[]) => {
    const groups: Record<string, FieldConfig[]> = {};
    [...fields].sort((a, b) => (a.group_order ?? 0) - (b.group_order ?? 0) || (a.field_order ?? 0) - (b.field_order ?? 0)).forEach(field => {
        const name = field.group_name || 'General';
        if (!groups[name]) groups[name] = [];
        groups[name].push(field);
    });
    // Legacy fields in one group may retain different group_order values.
    // Group ranks choose the group position, never the order of its fields.
    Object.values(groups).forEach(group => group.sort((a, b) => (a.field_order ?? 0) - (b.field_order ?? 0)));
    return groups;
};
