const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function load(path, dependencies = {}) {
    const exports = {};
    new Function('exports', 'require', ts.transpileModule(fs.readFileSync(path, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText)(exports, name => dependencies[name] || require(name));
    return exports;
}
const colors = load('lib/colors.ts');
assert.equal(colors.normalizeColorWhileTyping('ff8c00'), '#FF8C00');
assert.equal(colors.normalizeColorWhileTyping('dee'), 'dee');
assert.equal(colors.normalizeColorWhileTyping('deeppink'), 'deeppink');
assert.equal(colors.normalizeColorWhileTyping('#ff8c00'), '#FF8C00');
assert.equal(colors.normalizeColorWhileTyping(''), '');
let typedColor = '';
for (const char of 'ff8c00') typedColor = colors.normalizeColorWhileTyping(typedColor + char);
assert.equal(typedColor, '#FF8C00');
const parser = load('lib/template-parser.ts', { './colors': colors });
const defaults = load('lib/field-defaults.ts', { './template-parser': parser });
for (const [input, expected] of [
    ['abc', '#ABC'], ['a1b2c3', '#A1B2C3'], ['a1b2c3d4', '#A1B2C3D4'],
    ['#abcd', '#ABCD'], ['red', 'red'], ['beige', 'beige'], ['transparent', 'transparent'],
    ['rgba(1, 2, 3, 0.5)', 'rgba(1, 2, 3, 0.5)'], ['not-a-color', 'not-a-color'], ['', ''],
]) assert.equal(colors.normalizeColorInput(input), expected);
const makeField = options => ({ type: 'select', default_value: '', config: { select_options: options } });
const options = [{ id: 'first', option: 'A', value: 'A' }, { id: 'chosen', option: 'B', value: 'B', is_default: true }];
assert.equal(defaults.getDefaultValue(makeField(options)), 'B');
assert.equal(defaults.getDefaultValue(makeField([...options].reverse())), 'B');
assert.equal(defaults.getDefaultValue(makeField([options[0]])), 'A');
assert.equal(defaults.getDefaultValue(makeField(options.map(({ is_default, ...option }) => option))), 'A');
for (const type of ['text', 'bbcode', 'color', 'color-text', 'slider', 'gradient']) {
    const field = makeField([{ option: 'A', value: 'same' }, { option: 'B', value: 'same', type, default_value: 'custom', is_default: true }]);
    const value = defaults.getDefaultValue(field);
    assert.equal(value.option_index, 1, type);
    assert.equal(value.value, 'same', type);
    field.config.select_multiple = true;
    assert.equal(defaults.getDefaultValue(field).selected[0].option_index, 1, type);
}
const multiple = makeField(options);
multiple.config.select_multiple = true;
assert.deepEqual(defaults.getDefaultValue(multiple), { multiple: true, selected: [{ option_index: 1, value: 'B' }] });

const legacyGradient = { colors: ['white', 'black'], direction: 'to right' };
assert.equal(parser.formatGradientValue(legacyGradient), 'linear-gradient(to right, white, black)');
const gradient = {
    ...legacyGradient,
    type: 'conic',
    repeating: true,
    center: '25% 50%',
    conicAngle: '0.25turn',
    positions: [{ start: '0', end: '2rem' }, { end: '4rem' }],
    conicPositions: [{ start: '0deg', end: '45deg' }, { end: '25%' }],
};
const conicCss = 'repeating-conic-gradient(from 0.25turn at 25% 50%, white 0deg 45deg, black 25%)';
assert.equal(parser.formatGradientValue(gradient), conicCss);
assert.equal(parser.formatGradientValue({ ...gradient, type: 'radial', repeating: false }), 'radial-gradient(at 25% 50%, white 0 2rem, black 4rem)');
assert.equal(parser.formatGradientValue({ ...gradient, type: 'radial', radialShape: 'circle' }), 'repeating-radial-gradient(circle at 25% 50%, white 0 2rem, black 4rem)');
const radial = { ...legacyGradient, type: 'radial', center: '20% 75%' };
assert.equal(parser.formatGradientValue({ ...radial, radialSize: 'closest-side' }), 'radial-gradient(closest-side at 20% 75%, white, black)');
const customRadial = { ...radial, radialSize: 'custom', radialCircleRadius: '80px', radialEllipseRadii: '60% 40%' };
assert.equal(parser.formatGradientValue(customRadial), 'radial-gradient(ellipse 60% 40% at 20% 75%, white, black)');
assert.equal(parser.formatGradientValue({ ...customRadial, radialShape: 'circle' }), 'radial-gradient(circle 80px at 20% 75%, white, black)');
assert.equal(parser.formatGradientValue({ ...gradient, type: 'linear' }), 'repeating-linear-gradient(to right, white 0 2rem, black 4rem)');
const blueprint = '<div style="background:{{paint}}"></div>';
const expected = `<div style="background:${conicCss}"></div>`;
const gradientField = { type: 'gradient', variable_name: 'paint', config: { gradient } };
assert.equal(parser.generateFinalHTML(blueprint, { paint: gradient }, [gradientField], true), expected);
const gradientSelect = {
    ...makeField([{ option: 'Gradient', value: 'gradient', type: 'gradient' }]),
    variable_name: 'paint',
};
gradientSelect.config.gradient = gradient;
assert.equal(parser.generateFinalHTML(blueprint, { paint: defaults.getDefaultValue(gradientSelect) }, [gradientSelect], true), expected);
gradientSelect.config.select_multiple = true;
assert.equal(parser.generateFinalHTML(blueprint, { paint: defaults.getDefaultValue(gradientSelect) }, [gradientSelect], true), expected);
console.log('Color normalization and select default tests passed');
