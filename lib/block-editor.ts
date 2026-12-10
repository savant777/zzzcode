import { blockScopeName, generateFinalHTML, type FieldConfig } from './template-parser';
import { BLOCK_ENTRY_ID, BLOCK_GROUPS, reconcileBlockGroups } from './block-state';

export const BLOCK_COLLAPSED = '__zzzcode_collapsed';
export type BlockPath = [name: string, index: number][];
export type BlockScope = { blockName?: string; groupName?: string; parentBlockName?: string; parentId?: string; parentPath?: BlockPath };
export type BlockItem = { id: string; blockName: string; entry: Record<string, any>; index: number; fields: FieldConfig[] };

export function blockContainer(values: Record<string, any>, path: BlockPath = []) {
    return path.reduce<Record<string, any> | undefined>((entry, [name, index]) => entry?.[name]?.[index], values);
}

export function updateBlockContainer(values: Record<string, any>, path: BlockPath, update: (entry: Record<string, any>) => Record<string, any>): Record<string, any> {
    const [step, ...rest] = path;
    if (!step) return update(values);
    const [name, index] = step;
    const entries = values[name];
    if (!Array.isArray(entries) || !entries[index]) return values;
    const next = updateBlockContainer(entries[index], rest, update);
    if (next === entries[index]) return values;
    return { ...values, [name]: entries.map((entry, position) => position === index ? next : entry) };
}

export function blockItems(values: Record<string, any>, fields: FieldConfig[], scope: BlockScope): BlockItem[] {
    const container = blockContainer(values, scope.parentPath);
    if (!container || (scope.parentId && container[BLOCK_ENTRY_ID] !== scope.parentId)) return [];
    const matching = fields.filter(f => f.parent_block_name === scope.parentBlockName && f.block_name &&
        (scope.groupName ? f.block_group_name === scope.groupName : f.block_name === scope.blockName));
    const names = [...new Set(matching.sort((a, b) => (a.block_group_member_order ?? 0) - (b.block_group_member_order ?? 0)).map(f => f.block_name!))];
    const items = names.flatMap(blockName => (Array.isArray(container[blockName]) ? container[blockName] : [])
        .map((entry: Record<string, any>, index: number) => ({ id: entry[BLOCK_ENTRY_ID], blockName, entry, index, fields: matching.filter(f => f.block_name === blockName) })));
    if (scope.groupName) {
        const order = values[BLOCK_GROUPS]?.[scope.groupName] || [];
        const rank = (id: string) => { const index = order.indexOf(id); return index < 0 ? Infinity : index; };
        items.sort((a: BlockItem, b: BlockItem) => rank(a.id) - rank(b.id));
    }
    return items;
}

export function reorderBlockItems(values: Record<string, any>, fields: FieldConfig[], scope: BlockScope, ids: string[]) {
    const items = blockItems(values, fields, scope);
    if (ids.length !== items.length || new Set(ids).size !== ids.length || ids.some(id => !items.some(item => item.id === id))) return values;
    // Locked items keep their exact slots, even when other items move across them.
    if (items.some((item, index) => item.fields.some(f => f.block_sortable === false) && ids[index] !== item.id)) return values;
    const ordered = ids.map(id => items.find(item => item.id === id)!);
    const arrays = Object.fromEntries([...new Set(items.map(item => item.blockName))]
        .map(name => [name, ordered.filter(item => item.blockName === name).map(item => item.entry)]));
    if (scope.parentPath?.length) return updateBlockContainer(values, scope.parentPath, entry => ({ ...entry, ...arrays }));
    const next = reconcileBlockGroups({ ...values, ...arrays }, fields);
    if (scope.groupName) next[BLOCK_GROUPS] = { ...next[BLOCK_GROUPS], [scope.groupName]: ids };
    return next;
}

export function collapseBlockItems(values: Record<string, any>, ids: string[], collapsed: boolean) {
    const selected = new Set(ids);
    const visit = (entry: Record<string, any>): Record<string, any> => Object.fromEntries(Object.entries(entry).map(([key, value]) =>
        [key, Array.isArray(value) ? value.map(child => child && typeof child === 'object' && child[BLOCK_ENTRY_ID]
            ? { ...visit(child), ...(selected.has(child[BLOCK_ENTRY_ID]) ? { [BLOCK_COLLAPSED]: collapsed } : {}) } : child) : value]));
    return visit(values);
}

export function blockSummary(item: BlockItem): string {
    return item.fields.filter(f => !f.is_block_definition && (f.type === 'text' || f.type === 'bbcode')).map(f => item.entry[f.variable_name])
        .filter(value => typeof value === 'string' && value.trim()).join(' · ').replace(/<[^>]*>|\[[^\]]*\]/g, '').replace(/\s+/g, ' ').slice(0, 100);
}

export function copyBlockHTML(blueprint: string, values: Record<string, any>, fields: FieldConfig[], scope: BlockScope, id: string): string {
    const item = blockItems(values, fields, scope).find(item => item.id === id);
    if (!item) throw new Error('ไม่พบรายการที่ต้องการคัดลอก');
    const stack: { name: string; start: number }[] = [];
    for (const token of blueprint.matchAll(/\[(\/?)BLOCK:([^\]]+)\]/g)) {
        if (!token[1]) stack.push({ name: token[2], start: token.index! + token[0].length });
        else {
            const open = stack.pop();
            if (!open || open.name !== token[2]) continue;
            const parent = stack.reduce<string | undefined>((key, entry) => blockScopeName(entry.name, key), undefined);
            if (open.name !== item.blockName || parent !== scope.parentBlockName) continue;
            let fragment = `[BLOCK:${item.blockName}]${blueprint.slice(open.start, token.index)}[/BLOCK:${item.blockName}]`;
            const path = scope.parentPath ?? [];
            let name = item.blockName;
            let entry = item.entry;
            for (let depth = path.length - 1; depth >= 0; depth--) {
                const [parentName] = path[depth];
                entry = { ...blockContainer(values, path.slice(0, depth + 1)), [name]: [entry] };
                name = parentName;
                fragment = `[BLOCK:${name}]${fragment}[/BLOCK:${name}]`;
            }
            return generateFinalHTML(fragment, { ...values, [name]: [entry] }, fields, false);
        }
    }
    throw new Error('ไม่พบ BLOCK ใน Blueprint');
}
