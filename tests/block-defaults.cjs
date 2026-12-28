const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function compile(source, dependencies = {}) {
    const exports = {};
    new Function('exports', 'require', ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText)(exports, name => dependencies[name]);
    return exports;
}
const load = path => compile(fs.readFileSync(path, 'utf8'));
const { defaultBlockCount, canAddBlock, canRemoveBlock, blockLimits } = load('lib/block-defaults.ts');
const defaults = load('lib/block-defaults.ts');
const blockState = compile(fs.readFileSync('lib/block-state.ts', 'utf8'), { './block-defaults': defaults });
const { BLOCK_ENTRY_ID, BLOCK_GROUPS, renewBlockIds, reconcileBlockGroups } = blockState;
const heights = load('lib/bbcode-height.ts');
const colors = load('lib/colors.ts');
const parser = compile(fs.readFileSync('lib/template-parser.ts', 'utf8'), { './colors': colors });
const { getDefaultValue } = compile(fs.readFileSync('lib/field-defaults.ts', 'utf8'), { './template-parser': parser });
const source = fs.readFileSync('app/editor/[id]/page.tsx', 'utf8');
const helpers = source.slice(source.indexOf('const createBlockEntry ='), source.indexOf('export default function EditorPage'));
const exported = {};
new Function('exports', 'BBCODE_HEIGHTS', 'getBBCodeHeights', 'getDefaultValue', 'defaultBlockCount', 'BLOCK_ENTRY_ID', 'BLOCK_GROUPS', 'reconcileBlockGroups', 'blockScopeName', ts.transpileModule(
    helpers + '\nexport { createBlockEntry, buildInitialValues };',
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
).outputText)(exported, heights.BBCODE_HEIGHTS, heights.getBBCodeHeights, getDefaultValue, defaultBlockCount, BLOCK_ENTRY_ID, BLOCK_GROUPS, reconcileBlockGroups, parser.blockScopeName);
const field = { id: 'a', variable_name: 'text', block_name: 'items', type: 'text', default_value: 'Hello' };
for (let count = 0; count <= 10; count++) {
    const fields = [{ ...field, block_default_count: count }];
    const values = exported.buildInitialValues(fields);
    assert.equal(values.items.length, count);
    assert.equal(parser.generateFinalHTML('[BLOCK:items]{{text}}[/BLOCK:items]', values, fields), 'Hello'.repeat(count));
}
assert.equal(defaultBlockCount([field]), 1);
assert.equal(defaultBlockCount([{ ...field, block_default_count: -2 }]), 0);
assert.equal(defaultBlockCount([{ ...field, block_default_count: 40 }]), 40);
const fields = [{ ...field, block_default_count: 2 },
    { ...field, block_name: 'nested', parent_block_name: 'items', block_default_count: 3, default_value: { color: 'red' } }];
const values = exported.buildInitialValues(fields);
assert.equal(values.items.length, 2);
assert.equal(values.items[0].nested.length, 3);
values.items[0].nested[0].text.color = 'blue';
assert.equal(values.items[1].nested[0].text.color, 'red');
assert.equal(values.items[0].nested[1].text.color, 'red');
assert.equal(exported.buildInitialValues(fields, { items: [] }).items.length, 0);
const saved = { items: [{ text: 'Saved', nested: [] }] };
const restored = exported.buildInitialValues(fields, saved);
assert.equal(restored.items.length, 1);
assert.equal(restored.items[0].nested.length, 0);
assert.equal(restored.items[0].text, 'Saved');
const resynced = parser.syncFieldsFromHTML('[BLOCK:items]{{text}}{{new_field}}[/BLOCK:items]', [{ ...field, block_default_count: 0 }]);
assert.ok(resynced.length >= 2);
assert.ok(resynced.every(item => item.block_default_count === 0));
const zeroFields = [{ ...field, block_default_count: 0 }];
let emptyDraft = exported.buildInitialValues(zeroFields);
const operations = source.slice(source.indexOf('    const updateBlockEntries ='), source.indexOf('    const requireConfirmationAfterClear ='));
const { updateBlockContainer } = compile(fs.readFileSync('lib/block-editor.ts', 'utf8'), {
    './block-state': blockState, './template-parser': parser,
});
function editorHandlers(fields, setFieldValues) {
    const handlers = {};
    const deps = { fields, setFieldValues, updateBlockContainer, reconcileBlockGroups, BLOCK_ENTRY_ID,
        canAddBlock, canRemoveBlock, removedBlockEntryCacheRef: { current: {} },
        createBlockEntry: exported.createBlockEntry, cloneFieldValues: structuredClone, renewBlockIds };
    new Function('exports', ...Object.keys(deps), ts.transpileModule(operations +
        '\nexport { handleAddBlockEntry, handleRemoveBlockEntry, handleDuplicateBlockEntry };', {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText)(handlers, ...Object.values(deps));
    return handlers;
}
editorHandlers(zeroFields, update => { emptyDraft = update(emptyDraft); }).handleAddBlockEntry('items', {});
assert.equal(emptyDraft.items.length, 1, 'Add creates exactly one entry even when the default is zero');
assert.equal(emptyDraft.items[0].text, 'Hello');
assert.equal(exported.createBlockEntry([field], undefined, [{ ...field, block_name: 'nested', parent_block_name: 'items', block_default_count: 0 }]).nested.length, 0);
const customFields = [{ ...field, block_default_count: 3, block_default_values: { 0: 'First', 1: '' } }];
const customValues = exported.buildInitialValues(customFields);
assert.deepEqual(customValues.items.map(item => item.text), ['First', '', 'Hello']);
assert.equal(exported.createBlockEntry(customFields, undefined, customFields).text, 'Hello', 'Add uses shared defaults');
assert.equal(exported.createBlockEntry(customFields, { text: 'User edit' }, customFields).text, 'User edit', 'Duplicate retains user content');
assert.equal(exported.buildInitialValues(customFields, { items: [{ text: 'Saved' }] }).items[0].text, 'Saved');
const nestedCustom = exported.buildInitialValues([
    { ...field, block_default_count: 2 },
    { ...field, block_name: 'nested', parent_block_name: 'items', block_default_count: 2,
        block_default_values: { 0: { color: 'red' }, 1: 'Second child' } },
]);
assert.equal(nestedCustom.items[0].nested[1].text, 'Second child');
nestedCustom.items[0].nested[0].text.color = 'blue';
assert.equal(nestedCustom.items[1].nested[0].text.color, 'red');
const syncedCustom = parser.syncFieldsFromHTML('[BLOCK:items]{{text}}{{new_field}}[/BLOCK:items]', customFields);
assert.deepEqual(syncedCustom.find(item => item.variable_name === 'text').block_default_values, { 0: 'First', 1: '' });
assert.equal(syncedCustom.find(item => item.variable_name === 'new_field').block_default_values, undefined);
const typed = exported.buildInitialValues([
    { ...field, variable_name: 'size', type: 'slider', block_default_count: 2,
        config: { sliders: [{ default_value: 5 }] }, block_default_values: { 0: [0] } },
    { ...field, variable_name: 'enabled', type: 'checkbox', config: { true_value: 'yes', false_value: 'no' },
        block_default_values: { 0: 'yes' } },
]);
assert.deepEqual(typed.items.map(item => item.size), [[0], [5]]);
assert.deepEqual(typed.items.map(item => item.enabled), ['yes', 'no']);
console.log('Initial block counts 0–10, rendering, nested independence, saved drafts and blueprint sync passed.');

// Phase 1: limits, stable identity, grouped rendering and old draft migration.
assert.equal(defaultBlockCount([{ ...field, block_default_count: 25 }]), 25);
assert.equal(defaultBlockCount([{ ...field, block_min_count: 3, block_max_count: 5, block_default_count: 1 }]), 3);
assert.equal(defaultBlockCount([{ ...field, block_max_count: 2, block_default_count: 25 }]), 2);
assert.equal(canAddBlock([{ ...field, block_max_count: 0 }], 0), false);
assert.equal(canAddBlock([field], 500), true);
assert.equal(canRemoveBlock([{ ...field, block_min_count: 1 }], 1), false);
assert.deepEqual(blockLimits([{ ...field, block_min_count: 3, block_max_count: 1 }]), { min: 3, max: 3 });
const migrated = exported.buildInitialValues(fields, saved);
assert.ok(migrated.items[0][BLOCK_ENTRY_ID]);
assert.deepEqual(exported.buildInitialValues(fields, JSON.parse(JSON.stringify(migrated))), migrated);
const cloned = renewBlockIds(values.items[0]);
assert.notEqual(cloned[BLOCK_ENTRY_ID], values.items[0][BLOCK_ENTRY_ID]);
assert.notEqual(cloned.nested[0][BLOCK_ENTRY_ID], values.items[0].nested[0][BLOCK_ENTRY_ID]);
assert.equal(cloned.text, values.items[0].text);
const overLimit = exported.buildInitialValues([{ ...field, block_max_count: 1 }], { items: [{ text: 'A' }, { text: 'B' }] });
assert.equal(overLimit.items.length, 2, 'New limits never discard saved content');
const blueprint = '<main>[BLOCK:header]<h1>{{title}}</h1>[/BLOCK:header]<section>[GBLOCK:conversation][BLOCK:chat]<p>{{text}}[BLOCK:bubble]<b>{{body}}</b>[/BLOCK:bubble]</p>[/BLOCK:chat]\n[BLOCK:noti]<aside>{{message}}</aside>[/BLOCK:noti][/GBLOCK:conversation]</section></main>';
const groupedFields = parser.syncFieldsFromHTML(blueprint);
assert.equal(groupedFields.find(f => f.block_name === 'chat').block_group_name, 'conversation');
assert.equal(groupedFields.find(f => f.block_name === 'bubble').block_group_name, undefined);
let grouped = exported.buildInitialValues([...groupedFields].reverse(), {
    header: [{ title: 'Room' }], chat: [{ text: 'A', bubble: [{ body: 'one' }] }, { text: 'B', bubble: [] }], noti: [{ message: 'Joined' }],
});
const a = grouped.chat[0][BLOCK_ENTRY_ID], b = grouped.chat[1][BLOCK_ENTRY_ID], n = grouped.noti[0][BLOCK_ENTRY_ID];
assert.deepEqual(grouped[BLOCK_GROUPS].conversation, [a, b, n], 'Default order follows blueprint, not creator form order');
grouped[BLOCK_GROUPS].conversation = [a, n, b];
assert.equal(parser.generateFinalHTML(blueprint, grouped, groupedFields), '<main><h1>Room</h1><section><p>A<b>one</b></p><aside>Joined</aside><p>B</p></section></main>');
assert.deepEqual(exported.buildInitialValues(groupedFields, JSON.parse(JSON.stringify(grouped))), grouped);
const dup = renewBlockIds(grouped.chat[0]);
grouped = reconcileBlockGroups({ ...grouped, chat: [...grouped.chat, dup] }, groupedFields, a, dup[BLOCK_ENTRY_ID]);
assert.deepEqual(grouped[BLOCK_GROUPS].conversation, [a, dup[BLOCK_ENTRY_ID], n, b]);
const added = exported.createBlockEntry(groupedFields.filter(f => f.block_name === 'chat'), undefined, groupedFields);
grouped = reconcileBlockGroups({ ...grouped, chat: [...grouped.chat, added] }, groupedFields);
assert.equal(grouped[BLOCK_GROUPS].conversation.at(-1), added[BLOCK_ENTRY_ID]);
grouped = reconcileBlockGroups({ ...grouped, noti: [] }, groupedFields);
assert.ok(!grouped[BLOCK_GROUPS].conversation.includes(n));
assert.ok(!parser.generateFinalHTML(blueprint, grouped, groupedFields).includes('GBLOCK'));
for (const invalid of [
    '[GBLOCK:g]<div>[BLOCK:a]x[/BLOCK:a]</div>[/GBLOCK:g]',
    '[GBLOCK:g][BLOCK:a]x[/BLOCK:a][/GBLOCK:wrong]',
    '[GBLOCK:g][BLOCK:a]x[/BLOCK:a]',
    '[BLOCK:parent][GBLOCK:g][BLOCK:a]x[/BLOCK:a][/GBLOCK:g][/BLOCK:parent]',
    '[GBLOCK:g][BLOCK:a]x[/BLOCK:a][BLOCK:a]y[/BLOCK:a][/GBLOCK:g]',
]) assert.throws(() => parser.syncFieldsFromHTML(invalid));
// Exercise the actual editor mutation handlers rather than only the limit helpers.
let state = exported.buildInitialValues([{ ...field, block_min_count: 1, block_max_count: 1 }]);
const limitedFields = [{ ...field, block_min_count: 1, block_max_count: 1 }];
const handlers = editorHandlers(limitedFields, update => { state = update(state); });
handlers.handleAddBlockEntry('items', {});
handlers.handleDuplicateBlockEntry('items', 0, {});
handlers.handleRemoveBlockEntry('items', 0, {});
assert.equal(state.items.length, 1);
console.log('Phase 1 limits, identity, GBLOCK ordering, migration and editor guards passed.');

const childLimit = { ...field, block_name: 'nested', parent_block_name: 'items', block_min_count: 1, block_max_count: 1 };
const nestedFields = [field, childLimit];
state = exported.buildInitialValues(nestedFields);
const nestedHandlers = editorHandlers(nestedFields, update => { state = update(state); });
const nestedScope = { parentBlockName: 'items', parentId: state.items[0][BLOCK_ENTRY_ID], parentPath: [['items', 0]] };
nestedHandlers.handleAddBlockEntry('nested', nestedScope);
nestedHandlers.handleDuplicateBlockEntry('nested', 0, nestedScope);
nestedHandlers.handleRemoveBlockEntry('nested', 0, nestedScope);
assert.equal(state.items[0].nested.length, 1);
const changedConfig = parser.syncFieldsFromHTML('[BLOCK:items]{{text}}{{another}}[/BLOCK:items]', [{ ...field, block_min_count: 0, block_max_count: 1, block_sortable: false }]);
assert.ok(changedConfig.every(f => f.block_max_count === 1 && f.block_sortable === false));
console.log('Nested editor guards and config inheritance passed.');

const collapsedDraft = exported.buildInitialValues(fields, {
    items: [{ text: 'Parent', __zzzcode_collapsed: true, nested: [{ text: 'Child', __zzzcode_collapsed: true }] }],
});
const restoredCollapsed = exported.buildInitialValues(fields, JSON.parse(JSON.stringify(collapsedDraft)));
assert.equal(restoredCollapsed.items[0].__zzzcode_collapsed, true);
assert.equal(restoredCollapsed.items[0].nested[0].__zzzcode_collapsed, true);
assert.equal(restoredCollapsed.items[0][BLOCK_ENTRY_ID], collapsedDraft.items[0][BLOCK_ENTRY_ID]);
console.log('Collapsed parent/child states and IDs survive draft restoration.');

// Fieldless BLOCK definitions must participate in every existing block operation.
const emptyParentBlueprint = '<main>[BLOCK:body]<article>[BLOCK:section]<h1>{{หัวข้อ}}</h1>{{เนื้อหา}}[/BLOCK:section]</article>[/BLOCK:body]</main>';
const legacyChildFields = parser.syncFieldsFromHTML(emptyParentBlueprint).filter(f => !f.is_block_definition);
const upgraded = parser.ensureBlockDefinitions(emptyParentBlueprint, legacyChildFields);
assert.deepEqual(upgraded.filter(f => !f.is_block_definition), legacyChildFields, 'Opening a legacy template preserves every configured field');
assert.equal(upgraded.filter(f => f.is_block_definition).length, 1);
const parentDefinition = upgraded.find(f => f.is_block_definition);
assert.equal(parentDefinition.block_name, 'body');
const nestedSaved = { body: [{ section: [{ หัวข้อ: 'One', เนื้อหา: 'First' }, { หัวข้อ: 'Two', เนื้อหา: 'Second' }] }, { section: [] }] };
const fieldlessRestored = exported.buildInitialValues(upgraded, nestedSaved);
assert.equal(fieldlessRestored.body.length, 2);
assert.equal(fieldlessRestored.body[0].section.length, 2);
assert.equal(fieldlessRestored.body[1].section.length, 0);
assert.ok(!Object.hasOwn(fieldlessRestored.body[0], ''), 'Structural definitions never create input values');
assert.equal(parser.generateFinalHTML(emptyParentBlueprint, fieldlessRestored, upgraded), '<main><article><h1>One</h1>First<h1>Two</h1>Second</article><article></article></main>');
const configuredDefinitions = upgraded.map(f => f.is_block_definition ? { ...f, block_min_count: 0, block_max_count: 3, block_default_count: 0, block_sortable: false, block_description: 'Body helper', form_section_order: 4 } : f);
const roundTripDefinitions = parser.syncFieldsFromHTML(emptyParentBlueprint, JSON.parse(JSON.stringify(configuredDefinitions)));
assert.deepEqual(roundTripDefinitions, configuredDefinitions, 'JSON and blueprint sync preserve structural configuration and IDs');
assert.equal(exported.buildInitialValues(roundTripDefinitions).body.length, 0);
const populatedBlueprint = emptyParentBlueprint.replace('<article>', '<article>{{caption}}');
const populatedFields = parser.syncFieldsFromHTML(populatedBlueprint, configuredDefinitions);
const caption = populatedFields.find(f => f.variable_name === 'caption');
assert.ok(!populatedFields.some(f => f.is_block_definition));
assert.equal(caption.block_default_count, 0);
assert.equal(caption.block_sortable, false);
assert.equal(caption.form_section_order, 4);
const emptiedAgain = parser.syncFieldsFromHTML(emptyParentBlueprint, populatedFields);
assert.equal(emptiedAgain.find(f => f.is_block_definition).block_description, 'Body helper');
const staticBlueprint = '[GBLOCK:feed][BLOCK:card]<hr>[/BLOCK:card][BLOCK:notice]{{message}}[/BLOCK:notice][/GBLOCK:feed]';
const staticFields = parser.syncFieldsFromHTML(staticBlueprint);
assert.equal(staticFields.find(f => f.block_name === 'card').block_group_name, 'feed');
assert.equal(parser.generateFinalHTML(staticBlueprint, exported.buildInitialValues(staticFields), staticFields), '<hr>message');
const emptyChild = parser.syncFieldsFromHTML('[BLOCK:parent]{{title}}[BLOCK:child]<hr>[/BLOCK:child][/BLOCK:parent]');
assert.equal(exported.buildInitialValues(emptyChild).parent[0].child.length, 1);
assert.ok(!parser.syncFieldsFromHTML('{{global}}', configuredDefinitions).some(f => f.is_block_definition), 'Deleted blocks remove their structural definitions');
console.log('PASS: fieldless parent/child/static GBLOCK, legacy upgrade, saved nested entries, zero counts, configuration transitions and JSON persistence');

const awards = '[GBLOCK:content][BLOCK:card_set]{{title}}[BLOCK:card]{{name}}[/BLOCK:card][/BLOCK:card_set][BLOCK:list_set]{{list}}[/BLOCK:list_set][BLOCK:artist_set]{{artist}}[/BLOCK:artist_set][/GBLOCK:content]';
const initialOrder = [['card_set', 0], ['list_set', 0], ['artist_set', 0], ['card_set', 1]];
const awardFields = parser.syncFieldsFromHTML(awards).map(f => {
    if (f.block_name === 'card') return { ...f, block_default_values: { 0: 'Shared' }, nested_block_default_values: { '0.0': 'Winner', '1.0': '' } };
    return { ...f, block_group_initial_order: initialOrder, ...(f.block_name === 'card_set' && {
        block_default_count: 2, block_default_values: { 0: 'Daesang', 1: 'Special Awards' },
    }) };
});
const syncedAwards = parser.syncFieldsFromHTML(awards, JSON.parse(JSON.stringify(awardFields)));
const newAwards = exported.buildInitialValues(syncedAwards);
const idFor = ([name, index]) => newAwards[name][index][BLOCK_ENTRY_ID];
assert.deepEqual(newAwards[BLOCK_GROUPS].content, initialOrder.map(idFor));
assert.equal(parser.generateFinalHTML(awards, newAwards, syncedAwards), 'DaesangWinnerlistartistSpecial Awards');
assert.equal(exported.createBlockEntry(syncedAwards.filter(f => f.block_name === 'card_set'), undefined, syncedAwards).card[0].name, 'Shared');
newAwards[BLOCK_GROUPS].content.reverse();
newAwards.card_set[0].card[0].name = 'Edited';
const restoredAwards = exported.buildInitialValues(syncedAwards, newAwards);
assert.deepEqual(restoredAwards[BLOCK_GROUPS].content, newAwards[BLOCK_GROUPS].content);
assert.equal(restoredAwards.card_set[0].card[0].name, 'Edited');
const changedAwards = exported.buildInitialValues(syncedAwards.map(f => ({ ...f,
    block_default_count: f.block_name === 'card_set' ? 3 : f.block_name === 'list_set' ? 0 : undefined,
})));
assert.deepEqual(changedAwards[BLOCK_GROUPS].content, [
    changedAwards.card_set[0][BLOCK_ENTRY_ID], changedAwards.artist_set[0][BLOCK_ENTRY_ID],
    changedAwards.card_set[1][BLOCK_ENTRY_ID], changedAwards.card_set[2][BLOCK_ENTRY_ID],
]);
assert.equal(changedAwards.card_set[2].card[0].name, 'Shared');
console.log('GBLOCK initial order, per-parent nested defaults, changed counts and saved draft preservation passed.');
