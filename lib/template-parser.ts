import { isBBCodeColor } from './colors';
export interface FieldConfig {
    // Structural record for a BLOCK with no direct fields. Never an input/value.
    is_block_definition?: boolean;
    id: string;
    variable_name: string;
    label: string;

    type: 'text' | 'bbcode' | 'color' | 'select' | 'slider' | 'checkbox' | 'gradient';
    
    block_name?: string;
    // Immediate parent name for legacy scopes, or its encoded path for deeper blocks.
    parent_block_name?: string;
    block_depth?: number;
    block_description?: string;
    block_default_count?: number;
    block_min_count?: number;
    block_max_count?: number | null;
    block_sortable?: boolean;
    block_group_name?: string;
    block_group_member_order?: number;
    block_group_initial_order?: [name: string, index: number][];
    block_default_values?: Record<string, any>;
    nested_block_default_values?: Record<string, any>;
    block_order: number;

    group_name: string;
    group_order: number;

    field_order: number;
    form_section_order?: number;
    block_form_section_order?: number;
    nested_group_section_order?: number;
    default_value: string;
    placeholder?: string;
    description?: string;
    options?: string;
    config?: {
        select_options?: {
            id?: string;
            is_default?: boolean;
            option: string;
            value: string;
            type?: '' | 'text' | 'bbcode' | 'color' | 'color-text' | 'slider' | 'gradient';
            default_value?: string;
            secondary_default_value?: string;
            has_format?: boolean;
            format?: string;
        }[];
        select_multiple?: boolean;
        select_multiple_separator?: string;
        select_multiple_format?: string;
        sliders?: {
            label: string;
            min: number;
            max: number;
            step: number;
            unit: string;
            default_value: number;
        }[];
        gradient?: GradientValue;
        true_label?: string; 
        false_label?: string;
        true_value?: string;
        false_value?: string;
        checkbox_source_id?: string;
        separate_placeholder?: boolean;
        show_word_count?: boolean;
        bbcode_height?: 'compact' | 'normal';
        [key: string]: any;
    };
    is_repeat?: boolean;
}

export type SelectOptionConfig = {
    id?: string;
    is_default?: boolean;
    option: string;
    value: string;
    type?: '' | 'text' | 'bbcode' | 'color' | 'color-text' | 'slider' | 'gradient';
    default_value?: string;
    secondary_default_value?: string;
    has_format?: boolean;
    format?: string;
};

export type GradientValue = {
    direction: string;
    colors: string[];
    type?: 'linear' | 'radial' | 'conic';
    repeating?: boolean;
    center?: string;
    radialShape?: 'circle' | 'ellipse';
    radialSize?: 'closest-side' | 'closest-corner' | 'farthest-side' | 'farthest-corner' | 'custom';
    radialCircleRadius?: string;
    radialEllipseRadii?: string;
    conicAngle?: string;
    positions?: GradientPosition[];
    conicPositions?: GradientPosition[];
};

export type GradientPosition = { start?: string; end?: string };

type BlockScope = {
    blockName?: string;
    parentBlockName?: string;
    depth: number;
};

export const defaultGradientValue: GradientValue = {
    direction: 'to right',
    colors: ['#FFFFFF', '#000000'],
};

export const formatGradientValue = (gradient?: Partial<GradientValue> | string) => {
    if (typeof gradient === 'string') return gradient;

    const direction = gradient?.direction || defaultGradientValue.direction;
    const colors = gradient?.colors?.length ? gradient.colors : defaultGradientValue.colors;

    const type = gradient?.type || 'linear';
    const center = gradient?.center?.trim() || 'center';
    const positions = type === 'conic' ? gradient?.conicPositions : gradient?.positions;
    const radialSize = gradient?.radialSize === 'custom'
        ? (gradient.radialShape === 'circle' ? gradient.radialCircleRadius : gradient.radialEllipseRadii)?.trim()
        : gradient?.radialSize;
    const radialShape = gradient?.radialShape || (gradient?.radialSize === 'custom' && radialSize ? 'ellipse' : undefined);
    const geometry = type === 'linear'
        ? direction
        : type === 'radial'
            ? [radialShape, radialSize, `at ${center}`].filter(Boolean).join(' ')
            : `from ${gradient?.conicAngle?.trim() || '0deg'} at ${center}`;
    const stops = colors.map((color, index) => {
        const position = positions?.[index];
        return [color, position?.start?.trim(), position?.end?.trim()].filter(Boolean).join(' ');
    });

    return `${gradient?.repeating ? 'repeating-' : ''}${type}-gradient(${geometry}, ${stops.join(', ')})`;
};

export const getSelectOptions = (field: FieldConfig): SelectOptionConfig[] => {
    if (field.config?.select_options?.length) {
        return field.config.select_options.map(opt => ({
            ...(opt.id ? { id: opt.id } : {}),
            ...(opt.is_default !== undefined ? { is_default: opt.is_default } : {}),
            option: opt.option || opt.value || '',
            value: opt.value || '',
            type: opt.type || '',
            default_value: opt.default_value || '',
            secondary_default_value: opt.secondary_default_value || '',
            has_format: opt.has_format || false,
            format: opt.format || ''
        }));
    }

    const separator = field.options?.includes('|') ? '|' : '/';

    return (field.options || '').split(separator)
        .map(opt => {
            const parts = opt.split(':').map(p => p.trim());
            return {
                option: parts[0] || '',
                value: parts[1] || parts[0] || '',
                type: (parts[2] || '') as SelectOptionConfig['type'],
                default_value: '',
                secondary_default_value: '',
                has_format: false,
                format: ''
            };
        })
        .filter(opt => opt.option || opt.value);
};

export const getSelectDefaultValue = (field: FieldConfig) => {
    const options = getSelectOptions(field);
    return options[getSelectDefaultIndex(field)]?.value || '';
};
export const getSelectDefaultIndex = (field: FieldConfig) => {
    const index = getSelectOptions(field).findIndex(option => option.is_default);
    return Math.max(0, index);
};

const formatSelectOutput = (format: string, value: string, rawValue?: any, field?: FieldConfig): string => {
    let output = format.replace(/\{\{value\}\}/g, value);

    if (rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)) {
        output = output
            .replace(/\{\{color\}\}/g, String(rawValue.color || ''))
            .replace(/\{\{text\}\}/g, String(rawValue.text || ''));
    }

    if (Array.isArray(rawValue)) {
        rawValue.forEach((item, index) => {
            const unit = field?.config?.sliders?.[index]?.unit || '';
            const itemValue = `${item}${unit}`;
            output = output
                .replace(new RegExp(`\\{\\{${index}\\}\\}`, 'g'), itemValue)
                .replace(new RegExp(`\\{\\{value_${index + 1}\\}\\}`, 'g'), itemValue);
        });
    }

    if (rawValue && typeof rawValue === 'object' && Array.isArray(rawValue.colors)) {
        rawValue.colors.forEach((color: string, index: number) => {
            output = output.replace(new RegExp(`\\{\\{color_${index + 1}\\}\\}`, 'g'), color);
        });

        output = output.replace(/\{\{gradient_direction\}\}/g, rawValue.direction || defaultGradientValue.direction);
    }

    return output;
};

const resolveSelectValue = (field: FieldConfig, val: any): string => {
    const selectOptions = getSelectOptions(field);
    const selectedOption = typeof val?.option_index === 'number'
        ? selectOptions[val.option_index]
        : selectOptions.find(opt => opt.value === val?.value);
    const rawCustomValue = val?.custom_value;
    const customValue = selectedOption?.type === 'gradient'
        ? formatGradientValue(rawCustomValue)
        : Array.isArray(rawCustomValue)
        ? rawCustomValue.map((v: string | number, idx: number) => `${v}${field.config?.sliders?.[idx]?.unit || ""}`).join(' ')
        : rawCustomValue;

    if (selectedOption?.type) {
        return selectedOption.has_format && selectedOption.format
            ? formatSelectOutput(selectedOption.format, customValue ?? '', rawCustomValue, field)
            : String(customValue ?? '');
    }

    const optionValue = selectedOption?.value ?? val?.value ?? '';
    return selectedOption?.has_format && selectedOption.format
        ? formatSelectOutput(selectedOption.format, optionValue, optionValue, field)
        : optionValue;
};

export const normalizeFieldConfig = (field: FieldConfig): FieldConfig => {
    if (!field.config) return field;

    const nextConfig = { ...field.config };
    delete nextConfig[`has_${'custom_slider'}`];
    delete nextConfig[`custom_${'trigger'}`];
    if (field.type === 'select' || field.type === 'slider' || field.type === 'checkbox') {
        delete nextConfig.separate_placeholder;
    }

    const nextField = { ...field, config: nextConfig };
    if (field.type === 'select' || field.type === 'slider' || field.type === 'checkbox') {
        delete nextField.placeholder;
    }

    return nextField;
};

// Match HTML tokens without treating quoted attributes or raw-text content as prose.
const preserveTextNewlines = (html: string): string => {
    // Require a tag name and never swallow a second '<' outside quotes.
    // Otherwise prose such as '><' consumes all newlines up to the next tag.
    const tokenPattern = /<!--[^]*?-->|<(style|script|textarea)\b[^>]*>[^]*?<\/\1\s*>|<\/?[a-z][a-z0-9:-]*(?=[\s/>])[^<>"']*(?:"[^"]*"[^<>"']*|'[^']*'[^<>"']*)*>/gi;
    let result = '';
    let cursor = 0;
    let previousTag = '';
    const convert = (text: string) => {
        const consumesNewline = /^<\/?(?:div|p|ul|ol|li|table|thead|tbody|tfoot|tr|td|th)\b[^>]*>$|^<(?:hr|link)\b[^>]*>$/i.test(previousTag);
        if (consumesNewline) text = text.replace(/^([ \t]*)\r?\n/, '$1');
        return text.replace(/\r?\n/g, '<br>');
    };
    for (const match of html.matchAll(tokenPattern)) {
        result += convert(html.slice(cursor, match.index));
        result += match[0];
        previousTag = match[0];
        cursor = match.index! + match[0].length;
    }
    return result + convert(html.slice(cursor));
};

const escapeRegExp = (value: string): string => {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const sameFieldScope = (field: FieldConfig, varName: string, blockName?: string, parentBlockName?: string) => {
    return field.variable_name === varName &&
        field.block_name === blockName &&
        field.parent_block_name === parentBlockName;
};

const extractYouTubeId = (input: string): string => {
    const trimmed = input.trim();
    if (!trimmed) return '';

    try {
        const url = new URL(trimmed);
        const videoId = url.searchParams.get('v');
        if (videoId) return videoId;

        const pathMatch = url.pathname.match(/\/(?:embed|shorts|live)\/([^/?#]+)/) || url.pathname.match(/^\/([^/?#]+)/);
        if (pathMatch?.[1]) return pathMatch[1];
    } catch {
        const urlMatch = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]+)/);
        if (urlMatch?.[1]) return urlMatch[1];
    }

    return trimmed.replace(/^[^A-Za-z0-9_-]+|[^A-Za-z0-9_-]+$/g, '').split(/[?&#]/)[0];
};

export const parseBBCode = (text: string, convertNewlines: boolean = true): string => {
    if (!text) return "";

    // Protect literal code before any BBCode replacements, including list parsing.
    const codeBlocks: string[] = [];
    let codePrefix = '\u0000BBCODE_CODE_';
    while (text.includes(codePrefix)) codePrefix += '_';
    text = text.replace(/(<script(?=[\s/>])[^>]*>)([\s\S]*?)(<\/script\s*>)|\[code\]([\s\S]*?)\[\/code\]/gi,
        (_match, scriptOpen: string, scriptBody: string, scriptClose: string, content: string) => {
        if (scriptOpen) return `${scriptOpen}${codePrefix}${codeBlocks.push(scriptBody) - 1}\u0000${scriptClose}`;
        const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const index = codeBlocks.push(`<div class="codeblock"><div class="title">โค้ด:</div><div class="body" dir="ltr"><code>${escaped.replace(/\r?\n/g, '<br>')}</code></div></div>`) - 1;
        return `${codePrefix}${index}\u0000`;
    });

    const parseList = (input: string): string => {
        const findMatchingClose = (str: string, startIdx: number): number => {
            let depth = 1;
            let i = startIdx;
            while (i < str.length && depth > 0) {
                if (str.startsWith('[list', i) && (str[i + 5] === ']' || str[i + 5] === '=')) {
                    depth++;
                    i += 6;
                } else if (str.startsWith('[/list]', i)) {
                    depth--;
                    if (depth === 0) return i;
                    i += 7;
                } else {
                    i++;
                }
            }
            return -1;
        };

        let result = '';
        let i = 0;
        while (i < input.length) {
            const listMatch = input.slice(i).match(/^\[list(=1)?\]/);
            if (listMatch) {
                const openTag = listMatch[0];
                const isOrdered = listMatch[1] === '=1';
                const contentStart = i + openTag.length;
                const closeIdx = findMatchingClose(input, contentStart);

                if (closeIdx !== -1) {
                    const content = input.slice(contentStart, closeIdx);
                    const parsedContent = parseList(content);
                    const items = parsedContent.split('[*]')
                        .slice(1)
                        .map((item: string) => `<li>${item}</li>`)
                        .join('');

                    const tag = isOrdered ? 'ol type="1"' : 'ul';
                    // The destination consumes one preceding newline for bullets;
                    // numbered lists retain it and insert one when written inline.
                    if (isOrdered) {
                        if (!/\n[ \t]*$/.test(result)) result += '\n';
                    } else {
                        result = result.replace(/\r?\n[ \t]*$/, '');
                    }
                    result += `<${tag} class="mycode_list">${items}</${isOrdered ? 'ol' : 'ul'}>`;
                    i = closeIdx + '[/list]'.length;
                } else {
                    result += input[i];
                    i++;
                }
            } else {
                result += input[i];
                i++;
            }
        }
        return result;
    };

    let html = text
        .replace(/\[font=([^\]\r\n]+)\]/gi, (_, family: string) => {
            const escaped = family.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return `<span style="font-family: ${escaped};" class="mycode_font">`;
        })
        .replace(/\[\/font\]/gi, '</span>')
        .replace(/\[paper\]([\s\S]*?)\[\/paper\]/gi, '<div class="paper">$1</div>')
        .replace(/\[bpaper\]([\s\S]*?)\[\/bpaper\]/gi, '<div class="bpaper">$1</div>')
        .replace(/\[size=(xx-small|x-small|small|medium|large|x-large|xx-large)\]([\s\S]*?)\[\/size\]/gi, '<span style="font-size: $1;" class="mycode_size">$2</span>')
        .replace(/\[b\]([\s\S]*?)\[\/b\]/g, '<span style="font-weight: bold;" class="mycode_b">$1</span>')
        .replace(/\[i\]([\s\S]*?)\[\/i\]/g, '<span style="font-style: italic;" class="mycode_i">$1</span>')
        .replace(/\[u\]([\s\S]*?)\[\/u\]/g, '<span style="text-decoration: underline;" class="mycode_u">$1</span>')
        .replace(/\[s\]([\s\S]*?)\[\/s\]/g, '<span style="text-decoration: line-through;" class="mycode_s">$1</span>')
        .replace(/\[align=(left|center|right|justify)\]([\s\S]*?)\[\/align\]/g, '<div style="text-align: $1;" class="mycode_align">$2</div>')
        .replace(/\[color=([^\]\r\n]+)\]([\s\S]*?)\[\/color\]/gi, (match, color, content) => isBBCodeColor(color) ? `<span style="color: ${color};" class="mycode_color">${content}</span>` : match)
        .replace(/\[yt=([^\]]+)\]\[\/yt\]/gi, (_match, input) => {
            const videoId = extractYouTubeId(input);
            return videoId ? `<iframe src="https://www.youtube.com/embed/${videoId}" frameborder="0" allowfullscreen="" style="aspect-ratio: 16 / 9;width: 100%;"></iframe>` : '';
        })
        .replace(/\[ytauto=([^\]]+)\]\[\/ytauto\]/gi, (_match, input) => {
            const videoId = extractYouTubeId(input);
            return videoId ? `<iframe src="https://www.youtube.com/embed/${videoId}?rel=0&controls=0&showinfo=0&autoplay=1" frameborder="0" allow="autoplay; encrypted-media" allowfullscreen="" style="aspect-ratio: 16 / 9;width: 100%;"></iframe>` : '';
        })
        .replace(/\[hideyt=([^\]]+)\]\[\/hideyt\]/gi, (_match, input) => {
            const videoId = extractYouTubeId(input);
            return videoId ? `<iframe style="display:none;" width="0" height="0" src="https://www.youtube.com/embed/${videoId}?autoplay=1&loop=1&playlist=${videoId}" frameborder="0" allow="autoplay"></iframe>` : '';
        })
        .replace(/\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi, (_match, content) => `<div style="margin-top:5px"><div class="quotetitle"><input class="button2 btnlite" type="button" value="View Spoiler" style="text-align:center;width:115px;margin:0px;padding: 5px;background-color: #e7e7e7;color: black;border: 0;" onclick="if (this.parentNode.parentNode.getElementsByTagName('div')[1].getElementsByTagName('div')[0].style.display != '') { this.parentNode.parentNode.getElementsByTagName('div')[1].getElementsByTagName('div')[0].style.display = '';      this.innerText = ''; this.value = 'Hide Spoiler'; } else { this.parentNode.parentNode.getElementsByTagName('div')[1].getElementsByTagName('div')[0].style.display = 'none'; this.innerText = ''; this.value = 'View Spoiler'; }"></div><div class="quotecontent" style="margin: 5px 0px;padding: 15px;background: #202020;font-size: 13px;color: #fff;"><div style="display: none;">${content}</div></div></div>`)
        .replace(/\[hide\]([\s\S]*?)\[\/hide\]/gi, '<div class="hidden-content"><div class="hidden-content-title"><strong>เนื้อหาที่ถูกซ่อน</strong><br></div><div class="hidden-content-body">\n$1\n</div></div>')
        .replace(/\[hr\]/gi, '<hr class="mycode_hr">')
        .replace(/\[img=(\d+)x(\d+)\]([\s\S]*?)\[\/img\]/gi, (match, w, h, url) => {
            const fileName = url.split('/').pop() || "image";
            return `<img src="${url.trim()}" loading="lazy" width="${w}" height="${h}" alt="[Image: ${fileName}]" class="mycode_img">`;
        })
        .replace(/\[img\]([\s\S]*?)\[\/img\]/gi, (match, url) => {
            const fileName = url.split('/').pop() || "image";
            return `<img src="${url.trim()}" loading="lazy" alt="[Image: ${fileName}]" class="mycode_img">`;
        })
        .replace(/\[url=(.*?)\]([\s\S]*?)\[\/url\]/gi, (match, url, linkText) => {
            const safeUrl = url.startsWith('http') ? url : `http://${url}`;
            return `<a href="${safeUrl}" target="_blank" rel="noopener" class="mycode_url">${linkText}</a>`;
        });
    
    html = parseList(html);

    codeBlocks.forEach((block, index) => {
        html = html.replace(`${codePrefix}${index}\u0000`, () => block);
    });
    if (convertNewlines) html = preserveTextNewlines(html);

    return html;
};

export type BlockGroup = { name: string; start: number; end: number; members: { name: string; content: string }[] };

// GBLOCK is deliberately limited to root-level sibling BLOCKs. Reject ambiguous
// wrappers instead of silently moving HTML out of its original container.
export function parseBlockGroups(html: string): BlockGroup[] {
    const groups: BlockGroup[] = [];
    const rootBlockNames: string[] = [];
    const stack: { kind: string; name: string; contentStart: number }[] = [];
    let group: BlockGroup | undefined;
    let gapStart = 0;
    const tokens = /\[(\/)?(GBLOCK|BLOCK):([^\]]+)\]/g;
    for (const token of html.matchAll(tokens)) {
        const [, close, kind, name] = token;
        const pos = token.index!;
        if (!close) {
            if (kind === 'BLOCK' && (stack.length === 0 || stack[stack.length - 1]?.kind === 'GBLOCK')) rootBlockNames.push(name);
            if (kind === 'GBLOCK') {
                if (stack.length || group || groups.some(g => g.name === name)) throw new Error('GBLOCK must have a unique name and be outside BLOCKs');
                group = { name, start: pos, end: 0, members: [] };
                gapStart = pos + token[0].length;
            } else if (group && stack.length === 1) {
                if (html.slice(gapStart, pos).trim()) throw new Error('GBLOCK may contain only BLOCKs and whitespace');
                if (group.members.some(m => m.name === name)) throw new Error('Duplicate BLOCK name inside GBLOCK');
            }
            stack.push({ kind, name, contentStart: pos + token[0].length });
        } else {
            const open = stack.pop();
            if (!open || open.kind !== kind || open.name !== name) {
                if (/\[\/?GBLOCK:/.test(html)) throw new Error('Mismatched BLOCK/GBLOCK closing marker');
                continue; // Preserve legacy blueprint behavior outside GBLOCK.
            }
            if (group && kind === 'BLOCK' && stack.length === 1) {
                group.members.push({ name, content: html.slice(open.contentStart, pos) });
                gapStart = pos + token[0].length;
            }
            if (group && kind === 'GBLOCK') {
                if (html.slice(gapStart, pos).trim() || !group.members.length) throw new Error('GBLOCK requires BLOCK members only');
                group.end = pos + token[0].length;
                groups.push(group);
                group = undefined;
            }
        }
    }
    if (group || (groups.length && stack.length)) throw new Error('Unclosed BLOCK/GBLOCK marker');
    const names = groups.flatMap(g => g.members.map(m => m.name));
    if (new Set(names).size !== names.length) throw new Error('A BLOCK cannot belong to multiple GBLOCKs');
    if (names.some(name => rootBlockNames.filter(root => root === name).length !== 1)) throw new Error('GBLOCK member names must be unique among root BLOCKs');
    return groups;
}

export function blockScopeName(name?: string, parent?: string): string | undefined {
    return name && parent ? JSON.stringify([parent, name]) : name;
}

export const syncFieldsFromHTML = (html: string, existingFields: FieldConfig[] = []): FieldConfig[] => {
    const fields: FieldConfig[] = [];
    const newFields = new Map<FieldConfig, string | undefined>();
    const blockGroups = parseBlockGroups(html);
    
    // find BLOCK scope
    const blockTags: { type: 'open' | 'close', name: string, pos: number }[] = [];
    const bOpenRegex = /\[BLOCK:([^\]]+)\]/g;
    const bCloseRegex = /\[\/BLOCK:([^\]]+)\]/g;
    
    let bMatch;
    while ((bMatch = bOpenRegex.exec(html)) !== null) blockTags.push({ type: 'open', name: bMatch[1], pos: bMatch.index });
    while ((bMatch = bCloseRegex.exec(html)) !== null) blockTags.push({ type: 'close', name: bMatch[1], pos: bMatch.index });
    blockTags.sort((a, b) => a.pos - b.pos);

    const getBlockScopeAtPos = (pos: number): BlockScope => {
        const stack: string[] = [];
        for (const tag of blockTags) {
            if (tag.pos > pos) break;
            if (tag.type === 'open') stack.push(tag.name);
            else stack.pop();
        }
        return {
            blockName: stack.at(-1),
            parentBlockName: stack.slice(0, -1).reduce<string | undefined>((parent, name) => blockScopeName(name, parent), undefined),
            depth: Math.max(0, stack.length - 1),
        };
    };

    // 2. find REPEAT varName
    const repeatRegex = /\[REPEAT:([^\]]+)\]/g;
    let rMatch;
    while ((rMatch = repeatRegex.exec(html)) !== null) {
        const varName = rMatch[1].trim();
        const blockScope = getBlockScopeAtPos(rMatch.index);
        const blockName = blockScope.blockName;
        const parentBlockName = blockScope.parentBlockName;
        
        if (!fields.some(f => sameFieldScope(f, varName, blockName, parentBlockName))) {
            const oldField = existingFields.find(f => sameFieldScope(f, varName, blockName, parentBlockName));
            const oldBlockField = existingFields.find(f => f.block_name === blockName && f.parent_block_name === parentBlockName);

            let initialVal = oldField?.default_value || "5";
            if (oldField?.config?.sliders?.[0]?.default_value !== undefined) {
                initialVal = String(oldField.config.sliders[0].default_value);
            }

            const field: FieldConfig = {
                ...(oldField || {}),
                id: oldField?.id || crypto.randomUUID(),
                variable_name: varName,
                label: oldField?.label || varName,
                type: oldField?.type || 'slider',
                block_name: blockName,
                parent_block_name: parentBlockName,
                block_depth: blockScope.depth,
                block_description: oldField?.block_description ?? oldBlockField?.block_description,
                block_default_count: oldField?.block_default_count ?? oldBlockField?.block_default_count,
                block_min_count: oldField?.block_min_count ?? oldBlockField?.block_min_count,
                block_max_count: oldField?.block_max_count ?? oldBlockField?.block_max_count,
                block_sortable: oldField?.block_sortable ?? oldBlockField?.block_sortable,
                block_group_member_order: blockGroups.find(g => g.members.some(m => m.name === blockName))?.members.findIndex(m => m.name === blockName),
                block_group_name: blockName && !parentBlockName ? blockGroups.find(g => g.members.some(m => m.name === blockName))?.name : undefined,
                block_order: oldField?.block_order ?? 0,
                group_name: oldField?.group_name || "Repeat_Element",
                group_order: oldField?.group_order ?? 90,
                field_order: oldField?.field_order ?? 0,
                default_value: initialVal,
                is_repeat: true,
                config: oldField?.config || { 
                    sliders: [{ label: 'Amount', min: 0, max: 10, step: 1, unit: '', default_value: parseInt(initialVal) }] 
                }
            };
            fields.push(field);
            if (!oldField) newFields.set(field, undefined);
        }
    }

    // 3. find {{variable}}
    const variableRegex = /\{\{([^}:[\]]+)(?::([^|[\]]+))?(?:\[GROUP:([^\]]+)\])?\}\}/g;
    const markerGroupRegex = /\[GROUP:([^\]]+)\]/i;
    let match;
    let lastBlockOrder = 0;
    let lastGroupOrder = 0;
    const blockMap: Record<string, number> = { "GLOBAL": 0 };
    const groupMap: Record<string, number> = {}; 

    while ((match = variableRegex.exec(html)) !== null) {
        const varName = match[1].trim();
        const defaultValue = match[2]?.trim() || varName;
        const inlineGroup = match[3]?.trim();
        const blockScope = getBlockScopeAtPos(match.index);
        const blockName = blockScope.blockName;
        const parentBlockName = blockScope.parentBlockName;
        const blockId = blockName ? `${parentBlockName || "ROOT"}>${blockName}` : "GLOBAL";

        if (blockMap[blockId] === undefined) blockMap[blockId] = ++lastBlockOrder;

        // find GROUP name
        let currentGroupName = "General";
        if (inlineGroup) {
            currentGroupName = inlineGroup;
        } else {
            const nearbyText = html.substring(Math.max(0, match.index - 500), match.index);
            const gMatch = nearbyText.match(markerGroupRegex);
            if (gMatch) currentGroupName = gMatch[1].trim();
        }

        const groupKey = `${blockId}-${currentGroupName}`;
        if (groupMap[groupKey] === undefined) groupMap[groupKey] = lastGroupOrder++;

        if (!fields.some(f => sameFieldScope(f, varName, blockName, parentBlockName))) {
            const oldField = existingFields.find(f => sameFieldScope(f, varName, blockName, parentBlockName));
            const oldBlockField = existingFields.find(f => f.block_name === blockName && f.parent_block_name === parentBlockName);
            const field: FieldConfig = {
                ...(oldField || {}),
                id: oldField?.id || crypto.randomUUID(),
                variable_name: varName,
                label: oldField?.label || varName,
                type: oldField?.type || (varName.startsWith('is_') ? 'checkbox' : 'text'),
                block_name: blockName,
                parent_block_name: parentBlockName,
                block_depth: blockScope.depth,
                block_description: oldField?.block_description ?? oldBlockField?.block_description,
                block_default_count: oldField?.block_default_count ?? oldBlockField?.block_default_count,
                block_min_count: oldField?.block_min_count ?? oldBlockField?.block_min_count,
                block_max_count: oldField?.block_max_count ?? oldBlockField?.block_max_count,
                block_sortable: oldField?.block_sortable ?? oldBlockField?.block_sortable,
                block_group_member_order: blockGroups.find(g => g.members.some(m => m.name === blockName))?.members.findIndex(m => m.name === blockName),
                block_group_name: blockName && !parentBlockName ? blockGroups.find(g => g.members.some(m => m.name === blockName))?.name : undefined,
                block_order: oldField?.block_order ?? oldBlockField?.block_order ?? blockMap[blockId],
                form_section_order: oldField?.form_section_order ?? oldBlockField?.form_section_order,
                group_name: currentGroupName,
                group_order: oldField?.group_order ?? groupMap[groupKey],
                field_order: oldField?.field_order ?? 0,
                default_value: match[2]?.trim() || oldField?.default_value || defaultValue,
                is_repeat: false
            };
            fields.push(field);
            if (!oldField) newFields.set(field, match[2]?.trim());
        }
    }

    // Match fields whose scope changed after adding or removing a BLOCK.
    const sources = new Map<FieldConfig, FieldConfig>();
    for (const field of newFields.keys()) {
        let candidates = existingFields.filter(old =>
            !old.is_block_definition && old.variable_name === field.variable_name &&
            Boolean(old.is_repeat) === Boolean(field.is_repeat) &&
            (old.block_name === field.block_name ||
                blockScopeName(old.block_name, old.parent_block_name) === field.parent_block_name ||
                blockScopeName(field.block_name, field.parent_block_name) === old.parent_block_name));
        const sameBlock = candidates.filter(old => old.block_name === field.block_name);
        if (sameBlock.length) candidates = sameBlock;
        const sameGroup = candidates.filter(old => old.group_name === field.group_name);
        if (sameGroup.length) candidates = sameGroup;
        if (candidates.length === 1) sources.set(field, candidates[0]);
    }

    const retainedIds = new Set(fields.filter(field => !newFields.has(field)).map(field => field.id));
    const sourceCounts = new Map<string, number>();
    for (const source of sources.values()) {
        sourceCounts.set(source.id, (sourceCounts.get(source.id) ?? 0) + 1);
    }
    for (const [field, source] of sources) {
        Object.assign(field, {
            id: !retainedIds.has(source.id) && sourceCounts.get(source.id) === 1 ? source.id : field.id,
            label: source.label,
            type: source.type,
            default_value: newFields.get(field) || source.default_value,
            placeholder: source.placeholder,
            description: source.description,
            options: source.options,
            config: source.config,
            field_order: source.field_order,
            group_order: source.group_order,
            block_default_values: source.block_name === field.block_name ? source.block_default_values : undefined,
            ...(source.nested_block_default_values && source.block_name === field.block_name && source.parent_block_name === field.parent_block_name
                ? { nested_block_default_values: source.nested_block_default_values } : {}),
        });
    }
    for (const field of fields) {
        const sourceId = field.config?.checkbox_source_id;
        if (!sourceId) continue;
        const scopedSource = fields.find(candidate => candidate.type === 'checkbox' &&
            candidate.block_name === field.block_name && candidate.parent_block_name === field.parent_block_name &&
            (candidate.id === sourceId || sources.get(candidate)?.id === sourceId));
        if (scopedSource && scopedSource.id !== sourceId) {
            field.config = { ...field.config, checkbox_source_id: scopedSource.id };
        }
    }

    return ensureBlockDefinitions(html, fields, existingFields);
};

// Keep the existing JSON storage and field identities. Only fieldless scopes need
// an explicit structural record; populated scopes retain their legacy records.
export function ensureBlockDefinitions(html: string, fields: FieldConfig[], previous = fields): FieldConfig[] {
    const result = fields.filter(f => !f.is_block_definition);
    const groups = parseBlockGroups(html);
    const stack: string[] = [];
    let order = 0;
    for (const token of html.matchAll(/\[(\/?)BLOCK:([^\]]+)\]/g)) {
        if (token[1]) { stack.pop(); continue; }
        const name = token[2];
        const parent = stack.reduce<string | undefined>((scope, segment) => blockScopeName(segment, scope), undefined);
        const depth = stack.length;
        stack.push(name);
        order++;
        if (result.some(f => f.block_name === name && f.parent_block_name === parent)) continue;
        const old = previous.find(f => f.block_name === name && f.parent_block_name === parent);
        const group = !parent ? groups.find(g => g.members.some(m => m.name === name)) : undefined;
        result.push({
            id: old?.is_block_definition ? old.id : crypto.randomUUID(),
            is_block_definition: true, variable_name: '', label: name, type: 'text',
            default_value: '', group_name: '', group_order: 0, field_order: 0,
            block_name: name, parent_block_name: parent, block_depth: depth,
            block_order: old?.block_order ?? order,
            form_section_order: old?.form_section_order,
            block_form_section_order: old?.block_form_section_order,
            block_description: old?.block_description,
            block_default_count: old?.block_default_count,
            block_min_count: old?.block_min_count, block_max_count: old?.block_max_count,
            block_sortable: old?.block_sortable,
            block_group_name: group?.name,
            block_group_member_order: group?.members.findIndex(m => m.name === name),
        });
    }
    const initialOrders = new Map(groups.map(group => {
        const order = previous.find(field => field.block_group_name === group.name && field.block_group_initial_order)?.block_group_initial_order;
        return [group.name, Array.isArray(order) ? order.filter(slot => group.members.some(member => member.name === slot?.[0])) : undefined] as const;
    }));
    return result.map(field => {
        const order = field.block_group_name && initialOrders.get(field.block_group_name);
        return order ? { ...field, block_group_initial_order: order } : field;
    });
}

export type PreviewProfile = 'roleplayth' | 'hogthai';

// Hogthai keeps line breaks inside dohtml, unlike RoleplayTH block HTML.
export const parseHogthaiBBCode = (text: string): string => {
    const attribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const literal: string[] = [];
    let prefix = '\u0000HOG_CODE_';
    while (text.includes(prefix)) prefix += '_';
    let html = text.replace(/(<script(?=[\s/>])[^>]*>)([\s\S]*?)(<\/script\s*>)|\[code\]([\s\S]*?)\[\/code\]/gi,
        (_, scriptOpen: string, scriptBody: string, scriptClose: string, value: string) => {
        if (scriptOpen) return `${scriptOpen}${prefix}${literal.push(scriptBody) - 1}\u0000${scriptClose}`;
        const escaped = value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
        return `${prefix}${literal.push(`<pre>${escaped}</pre>`) - 1}\u0000`;
    });
    html = html
        .replace(/\[googlefonts\]([^\[]*)\[\/googlefonts\]/gi, (_, family: string) => `<link href="https://fonts.googleapis.com/css?family=${attribute(encodeURIComponent(family.trim()))}&amp;display=swap" rel="stylesheet">`)
        .replace(/\[dohtml=([^\]]*)\]/gi, (_, css: string) => `<span id="dohtml_span" style="${attribute(css)}">`)
        .replace(/\[\/dohtml\]/gi, '</span>')
        .replace(/\[(center|left|right)\]/gi, (_, align: string) => `<div align="${align.toLowerCase()}">`)
        .replace(/\[\/(center|left|right)\]/gi, '</div>')
        .replace(/\[indent\]/gi, '<blockquote>').replace(/\[\/indent\]/gi, '</blockquote>')
        .replace(/\[color=([^\]\r\n]+)\]/gi, (match, value: string) => {
            const color = value.trim().replace(/^(["'])(.*)\1$/, '$2');
            return isBBCodeColor(color) ? `<span style="color:${attribute(color)}">` : match;
        }).replace(/\[\/color\]/gi, '</span>')
        .replace(/\[(b|i|u|s)\]/gi, (_, tag: string) => `<${tag.toLowerCase()}>`)
        .replace(/\[\/(b|i|u|s)\]/gi, (_, tag: string) => `</${tag.toLowerCase()}>`)
        .replace(/\[size=(\d+)\]/gi, '<span style="font-size:$1pt">').replace(/\[\/size\]/gi, '</span>')
        .replace(/\[font=([^\]]+)\]/gi, (_, font: string) => `<span style="font-family:${attribute(font)}">`).replace(/\[\/font\]/gi, '</span>')
        .replace(/\[img\]([\s\S]*?)\[\/img\]/gi, (_, url: string) => `<img src="${attribute(url.trim())}" alt="">`)
        .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, url: string, content: string) => `<a href="${attribute(url)}" target="_blank" rel="noopener">${content}</a>`);
    // Only text nodes get <br>; do not corrupt multiline HTML attributes.
    html = html.split(/(<[^>]*>)/g).map(part => part.startsWith('<') ? part : part.replace(/\r?\n/g, '<br>')).join('');
    return html.replace(new RegExp(`${prefix}(\\d+)\\u0000`, 'g'), (_, index: string) => literal[Number(index)]);
};

export function getCheckboxLinkSource(field: FieldConfig, fields: FieldConfig[]): FieldConfig | undefined {
    const seen = new Set([field.id]);
    let current = field;
    let first: FieldConfig | undefined;
    while (current.type === 'checkbox' && current.config?.checkbox_source_id) {
        const source = fields.find(f => f.id === current.config!.checkbox_source_id && f.type === 'checkbox');
        if (!source || seen.has(source.id)) return undefined;
        const sameScope = source.block_name === current.block_name && source.parent_block_name === current.parent_block_name;
        let parent = current.parent_block_name;
        const sourceScope = blockScopeName(source.block_name, source.parent_block_name);
        while (parent?.startsWith('["') && parent.endsWith(']') && parent !== sourceScope) parent = JSON.parse(parent)[0];
        const ancestor = !source.block_name || (parent !== undefined && parent === sourceScope);
        if (!sameScope && !ancestor) return undefined;
        first ??= source;
        seen.add(source.id);
        current = source;
    }
    return first;
}

export function resolveCheckboxValue(field: FieldConfig, fields: FieldConfig[], read: (field: FieldConfig) => any): string {
    const source = getCheckboxLinkSource(field, fields);
    if (!source) return read(field) ?? field.default_value;
    const checked = resolveCheckboxValue(source, fields, read) === (source.config?.true_value ?? 'true');
    return checked ? (field.config?.true_value ?? 'true') : (field.config?.false_value ?? 'false');
}

export const generateFinalHTML = (blueprint: string, values: any, fields: FieldConfig[], isExport: boolean = false, profile: PreviewProfile = 'roleplayth'): string => {
    type Context = { blockName?: string; parentBlockName?: string; values: any };
    const processTemplate = (content: string, currentValues: any, currentBlockName?: string, parentBlockName?: string, ancestors: Context[] = []): string => {
        const contexts = [...ancestors, { blockName: currentBlockName, parentBlockName, values: currentValues }];
        let result = content;

        const renderBlocks = (input: string) => {
            const openRegex = /\[(GBLOCK|BLOCK):([^\]]+)\]/g;
            let output = '';
            let cursor = 0;
            let openMatch: RegExpExecArray | null;

            const findMatchingClose = (blockName: string, searchStart: number) => {
                const tagRegex = /\[(\/?)BLOCK:([^\]]+)\]/g;
                tagRegex.lastIndex = searchStart;
                let depth = 1;
                let tagMatch: RegExpExecArray | null;

                while ((tagMatch = tagRegex.exec(input)) !== null) {
                    const isClose = tagMatch[1] === '/';
                    const tagBlockName = tagMatch[2];
                    if (tagBlockName !== blockName) continue;

                    if (isClose) {
                        depth -= 1;
                        if (depth === 0) {
                            return {
                                contentStart: searchStart,
                                contentEnd: tagMatch.index,
                                closeEnd: tagRegex.lastIndex,
                            };
                        }
                    } else depth += 1;
                }

                return null;
            };

            while ((openMatch = openRegex.exec(input)) !== null) {
                const blockName = openMatch[2];
                if (openMatch[1] === 'GBLOCK') {
                    const group = parseBlockGroups(input).find(g => g.start === openMatch!.index)!;
                    output += input.slice(cursor, group.start);
                    const entries = group.members.flatMap(member => {
                        const items = Array.isArray(values[member.name]) ? values[member.name] : [];
                        return items.map((entry: any) => ({ member, entry }));
                    });
                    const savedOrder = values.__zzzcode_groups?.[group.name];
                    const ranks = new Map<string, number>();
                    if (Array.isArray(savedOrder)) savedOrder.forEach((id: string, index: number) => {
                        if (!ranks.has(id)) ranks.set(id, index);
                    });
                    entries.sort((a, b) => (ranks.get(a.entry.__zzzcode_entry_id) ?? Infinity) - (ranks.get(b.entry.__zzzcode_entry_id) ?? Infinity));
                    output += entries.map(({ member, entry }) => processTemplate(member.content, { ...currentValues, ...entry }, member.name, undefined, contexts)).join('');
                    cursor = group.end;
                    openRegex.lastIndex = group.end;
                    continue;
                }
                const openStart = openMatch.index;
                const openEnd = openRegex.lastIndex;
                const closeMatch = findMatchingClose(blockName, openEnd);

                if (!closeMatch) continue;

                output += input.slice(cursor, openStart);

                const blockContent = input.slice(closeMatch.contentStart, closeMatch.contentEnd);
                const blockEntries = Array.isArray(currentValues[blockName])
                    ? currentValues[blockName]
                    : values[blockName] || [];

                if (Array.isArray(blockEntries)) {
                    output += blockEntries.map((entryValues: any) => {
                        return processTemplate(
                            blockContent,
                            { ...currentValues, ...entryValues },
                            blockName,
                            blockScopeName(currentBlockName, parentBlockName),
                            contexts
                        );
                    }).join('');
                }

                cursor = closeMatch.closeEnd;
                openRegex.lastIndex = closeMatch.closeEnd;
            }

            return output + input.slice(cursor);
        };

        result = renderBlocks(result);

        // 1. [REPEAT:varName]...[/REPEAT]
        const repeatRegex = /\[REPEAT:([^\]]+)\]([\s\S]*?)\[\/REPEAT\]/g;
        result = result.replace(repeatRegex, (_, varName, repeatContent) => {
            const count = parseInt(currentValues[varName] ?? values[varName]) || 0;
            return Array(count).fill(repeatContent).join('');
        });

        // 2. replace {{variable}} for the current block scope only.
        const scopedFields = fields.filter(field => !field.is_block_definition && field.block_name === currentBlockName && field.parent_block_name === parentBlockName);
        scopedFields.forEach(field => {
            const varName = field.variable_name;
            const safeVarName = escapeRegExp(varName);
            let val = currentValues[varName] ?? values[varName] ?? field.default_value;
            if (field.type === 'checkbox' && getCheckboxLinkSource(field, fields)) {
                val = resolveCheckboxValue(field, fields, source => {
                    const context = contexts.find(c => c.blockName === source.block_name && c.parentBlockName === source.parent_block_name);
                    const sourceValues = source.block_name ? context?.values : values;
                    return sourceValues?.[source.variable_name] ?? source.default_value;
                });
            }

            if (field.type === 'select' && val && typeof val === 'object' && !Array.isArray(val)) {
                if (val.multiple && Array.isArray(val.selected)) {
                    const separator = field.config?.select_multiple_separator ?? ' ';
                    const joinedValue = val.selected.map((entry: any) => resolveSelectValue(field, entry)).filter(Boolean).join(separator);
                    val = field.config?.select_multiple_format
                        ? field.config.select_multiple_format.replace(/\{\{value\}\}/g, joinedValue)
                        : joinedValue;
                } else {
                    val = resolveSelectValue(field, val);
                }
            }

            if (field.type === 'select' && Array.isArray(val)) {
                const sliderOption = getSelectOptions(field).find(opt => opt.type === 'slider');
                if (sliderOption) {
                    const sliderValue = val.map((v, idx) => `${v}${field.config?.sliders?.[idx]?.unit || ""}`).join(' ');
                    val = sliderOption.has_format && sliderOption.format
                        ? formatSelectOutput(sliderOption.format, sliderValue, val, field)
                        : sliderValue;
                }
            }

            if (field.type === 'select' && typeof val === 'string') {
                const selectedOption = getSelectOptions(field).find(opt => opt.value === val);
                if (selectedOption?.has_format && selectedOption.format) {
                    val = formatSelectOutput(selectedOption.format, val, val, field);
                }
            }

            if (field.type === 'slider' && Array.isArray(val)) {
                val = val.map((v, idx) => `${v}${field.config?.sliders?.[idx]?.unit || ""}`).join(' ');
            }

            if (field.type === 'gradient') {
                val = formatGradientValue(val || field.config?.gradient);
            }


            const variablePattern = new RegExp(`\\{\\{${safeVarName}(?::[^}]+)?(?:\\[GROUP:[^\\]]+\\])?\\}\\}`, 'g');
            
            if (!val || String(val).trim() === "") {
                const emptyLinePattern = new RegExp(`^\\s*\\{\\{${safeVarName}(?::[^}]+)?(?:\\[GROUP:[^\\]]+\\])?\\}\\}\\s*\\n?`, 'gm');
                result = result.replace(emptyLinePattern, "").replace(variablePattern, "");
            } else {
                // A callback keeps user text such as $& and $$ literal.
                result = result.replace(variablePattern, () => String(val));
            }
        });

        return result;
    };

    let output = processTemplate(blueprint, {});

    // Clean up
    output = output.replace(/\[GROUP:[^\]]+\]/gi, '')
                   .replace(/\[BLOCK:[^\]]+\]|\[\/BLOCK:[^\]]+\]/gi, '')
                   .replace(/\[REPEAT:[^\]]+\]|\[\/REPEAT\]/gi, '');

    if (isExport) {
        if (profile === 'hogthai') output = parseHogthaiBBCode(output);
        else {
            output = parseBBCode(output, false);
            output = preserveTextNewlines(output);
        }
    }

    return output;
};

export const getBlocksConfig = (fields: FieldConfig[]) => {
    const blocks: Record<string, FieldConfig[]> = {};
    fields.forEach(f => {
        if (f.block_name) {
            if (!blocks[f.block_name]) blocks[f.block_name] = [];
            blocks[f.block_name].push(f);
        }
    });
    return blocks;
};

export const reorderFields = (fields: FieldConfig[], groupName: string, activeId: string, overId: string, blockName?: string, parentBlockName?: string): FieldConfig[] => {
    const isInScope = (field: FieldConfig) =>
        field.group_name === groupName &&
        (field.block_name || "GLOBAL") === (blockName || "GLOBAL") &&
        field.parent_block_name === parentBlockName;
    const inGroup = fields.filter(isInScope).sort((a, b) => a.field_order - b.field_order);
    const otherGroups = fields.filter(f => !isInScope(f));
    const oldIndex = inGroup.findIndex(f => f.id === activeId);
    const newIndex = inGroup.findIndex(f => f.id === overId);
    if (oldIndex === -1 || newIndex === -1) return fields;
    const reordered = [...inGroup];
    const [movedItem] = reordered.splice(oldIndex, 1);
    reordered.splice(newIndex, 0, movedItem);
    const updatedInGroup = reordered.map((f, idx) => ({ ...f, field_order: idx }));
    return [...otherGroups, ...updatedInGroup];
};

export const reorderGroups = (fields: FieldConfig[], blockName: string, activeGroupName: string, overGroupName: string, parentBlockName?: string): FieldConfig[] => {
    const isInBlock = (field: FieldConfig) =>
        (field.block_name || "GLOBAL") === blockName &&
        field.parent_block_name === parentBlockName;
    const fieldsInBlock = fields.filter(isInBlock);
    const otherFields = fields.filter(f => !isInBlock(f));

    const groupNames = Array.from(new Set(fieldsInBlock.map(f => f.group_name)))
        .sort((a, b) => {
            const fA = fieldsInBlock.find(f => f.group_name === a);
            const fB = fieldsInBlock.find(f => f.group_name === b);
            return (fA?.group_order ?? 0) - (fB?.group_order ?? 0);
        });

    const oldIndex = groupNames.indexOf(activeGroupName);
    const newIndex = groupNames.indexOf(overGroupName);

    if (oldIndex === -1 || newIndex === -1) return fields;

    const reorderedGroupNames = [...groupNames];
    const [movedGroup] = reorderedGroupNames.splice(oldIndex, 1);
    reorderedGroupNames.splice(newIndex, 0, movedGroup);

    const updatedInBlock = fieldsInBlock.map(field => ({
        ...field,
        group_order: reorderedGroupNames.indexOf(field.group_name)
    }));

    return [...otherFields, ...updatedInBlock];
};

export const reorderBlocks = (fields: FieldConfig[], activeBlockId: string, overBlockId: string, parentBlockName?: string): FieldConfig[] => {
    const isInBlockScope = (field: FieldConfig) => field.parent_block_name === parentBlockName;
    const blockNames = Array.from(new Set(fields.filter(isInBlockScope).map(f => f.block_name || "GLOBAL")))
        .sort((a, b) => {
            const fA = fields.find(f => isInBlockScope(f) && (f.block_name || "GLOBAL") === a);
            const fB = fields.find(f => isInBlockScope(f) && (f.block_name || "GLOBAL") === b);
            return (fA?.block_order ?? 0) - (fB?.block_order ?? 0);
        });

    const oldIndex = blockNames.indexOf(activeBlockId);
    const newIndex = blockNames.indexOf(overBlockId);

    if (oldIndex === -1 || newIndex === -1) return fields;

    const reorderedBlockNames = [...blockNames];
    const [movedBlock] = reorderedBlockNames.splice(oldIndex, 1);
    reorderedBlockNames.splice(newIndex, 0, movedBlock);

    return fields.map(field => isInBlockScope(field)
        ? {
            ...field,
            block_order: reorderedBlockNames.indexOf(field.block_name || "GLOBAL")
        }
        : field
    );
};
