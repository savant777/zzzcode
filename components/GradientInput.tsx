"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { defaultGradientValue, formatGradientValue, type GradientPosition, type GradientValue } from '@/lib/template-parser';
import ColorPicker from './ColorPicker';

const directions = ['to right', 'to left', 'to bottom', 'to top', 'to bottom right', 'to bottom left', 'to top right', 'to top left'];
const inputClass = 'h-8 min-w-0 border border-(--primary)/50 bg-(--background) px-1.5 text-xs outline-none focus:border-(--primary)';
const labelClass = 'font-Google-Sans text-xs opacity-70';
const radialSizes = ['farthest-corner', 'farthest-side', 'closest-corner', 'closest-side', 'custom'] as const;
const lengthUnits = ['%', 'px', 'em', 'rem', 'ch', 'rch', 'ex', 'rex', 'cap', 'rcap', 'ic', 'ric', 'lh', 'rlh',
    'vw', 'vh', 'vi', 'vb', 'vmin', 'vmax', 'svw', 'svh', 'svi', 'svb', 'svmin', 'svmax',
    'lvw', 'lvh', 'lvi', 'lvb', 'lvmin', 'lvmax', 'dvw', 'dvh', 'dvi', 'dvb', 'dvmin', 'dvmax',
    'cqw', 'cqh', 'cqi', 'cqb', 'cqmin', 'cqmax', 'cm', 'mm', 'Q', 'in', 'pt', 'pc'];
const angleUnits = ['%', 'deg', 'grad', 'rad', 'turn'];
const positionPattern = /^([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?$/i;

function CenterSliders({ center, onChange }: { center: string; onChange: (center: string) => void }) {
    const [x = '50%', y = '50%'] = center.trim().match(/^[+-]?(?:\d*\.\d+|\d+)%\s+[+-]?(?:\d*\.\d+|\d+)%$/)
        ? center.trim().split(/\s+/)
        : [];

    return (
        <div className="grid grid-cols-2 gap-2">
            {(['X', 'Y'] as const).map(axis => {
                const value = axis === 'X' ? x : y;
                const percentage = Math.max(0, Math.min(100, Number.parseFloat(value)));
                return (
                    <label key={axis} className="group flex min-w-0 flex-col gap-1">
                        <span className="flex justify-between text-[9px] uppercase opacity-50 group-focus-within:opacity-100">
                            <span>{axis} axis ({axis === 'X' ? 'ซ้าย-ขวา' : 'บน-ล่าง'})</span>
                            <span>{value}</span>
                        </span>
                        <input type="range" min="0" max="100" step="any" aria-label={`ศูนย์กลาง ${axis}`}
                            aria-valuetext={value} value={percentage}
                            className="h-[4px] w-full cursor-pointer appearance-none border border-(--primary)/50 outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-(--primary)"
                            style={{ background: `linear-gradient(to right, rgba(from var(--primary) r g b/0.75) 0 ${percentage}%, var(--background) ${percentage}% 100%)` }}
                            onChange={e => onChange(axis === 'X' ? `${e.target.value}% ${y}` : `${x} ${e.target.value}%`)} />
                    </label>
                );
            })}
        </div>
    );
}

function GradientSelect({ className, ...props }: ComponentProps<'select'>) {
    return (
        <div className={`relative min-w-0 ${className ?? ''}`}>
            <select {...props} className={`${inputClass} w-full cursor-pointer appearance-none pr-7`} />
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2" />
        </div>
    );
}

function UnitSelect({ label, value, units, disabled, onChange }: {
    label: string;
    value: string;
    units: string[];
    disabled: boolean;
    onChange: (unit: string) => void;
}) {
    const id = useId();
    const trigger = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const menu = list.current;
        if (!open || !menu) return;

        const closeOnOutsideScroll = (event: Event) => {
            if (event.target instanceof Node && menu.contains(event.target)) return;
            menu.hidePopover();
        };
        window.addEventListener('scroll', closeOnOutsideScroll, { capture: true, passive: true });
        return () => window.removeEventListener('scroll', closeOnOutsideScroll, true);
    }, [open]);

    return (
        <div className="w-11 shrink-0 border-l border-(--primary)/30">
            <button ref={trigger} type="button" aria-label={`${label} (${value})`} aria-haspopup="listbox"
                popoverTarget={id} disabled={disabled}
                onKeyDown={e => {
                    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
                    e.preventDefault();
                    list.current?.showPopover();
                }}
                className="relative block h-full w-full cursor-pointer pl-1 pr-3 text-left text-[10px] focus-visible:outline-1 focus-visible:outline-(--primary) disabled:cursor-default">
                {value}
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-0.5 top-1/2 size-2.5 -translate-y-1/2" />
            </button>
            <div ref={list} id={id} popover="auto" role="listbox" aria-label={label}
                className="theme-scrollbar fixed inset-auto m-0 min-w-16 overflow-y-auto overscroll-contain border border-(--primary)/50 bg-(--background) p-0.5 text-xs text-(--foreground) shadow-lg"
                onToggle={e => {
                    setOpen(e.newState === 'open');
                    const anchor = trigger.current?.getBoundingClientRect();
                    if (e.newState !== 'open' || !anchor) return;
                    const menu = e.currentTarget;
                    const below = window.innerHeight - anchor.bottom - 6;
                    const above = anchor.top - 6;
                    const openAbove = below < 240 && above > below;
                    menu.style.left = `${Math.max(4, Math.min(anchor.left, window.innerWidth - menu.offsetWidth - 4))}px`;
                    menu.style.top = openAbove ? 'auto' : `${anchor.bottom + 2}px`;
                    menu.style.bottom = openAbove ? `${window.innerHeight - anchor.top + 2}px` : 'auto';
                    menu.style.maxHeight = `${Math.min(240, openAbove ? above : below)}px`;
                    const selected = menu.querySelector<HTMLElement>('[aria-selected="true"]');
                    if (selected) {
                        selected.focus({ preventScroll: true });
                        menu.scrollTop = Math.max(0, selected.offsetTop - (menu.clientHeight - selected.offsetHeight) / 2);
                    }
                }}
                onKeyDown={e => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        e.currentTarget.hidePopover();
                        trigger.current?.focus();
                        return;
                    }
                    const options = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
                    const index = options.findIndex(option => option === document.activeElement);
                    const next = e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1
                        : e.key === 'ArrowUp' ? Math.max(0, index - 1)
                            : e.key === 'ArrowDown' ? Math.min(options.length - 1, index + 1) : undefined;
                    if (next === undefined) return;
                    e.preventDefault();
                    options[next]?.focus();
                }}>
                {units.map(unit => (
                    <button key={unit} type="button" role="option" aria-selected={unit === value} tabIndex={-1}
                        onClick={() => {
                            onChange(unit);
                            list.current?.hidePopover();
                            trigger.current?.focus();
                        }}
                        className="block w-full cursor-pointer px-1.5 py-1 text-left outline-none hover:bg-(--primary)/30 focus:bg-(--primary) focus:text-black aria-selected:bg-(--primary)/30 aria-selected:text-(--primary) aria-selected:focus:bg-(--primary) aria-selected:focus:text-black">
                        {unit}
                    </button>
                ))}
            </div>
        </div>
    );
}

function PositionInput({ label, placeholder, value = '', units, onChange }: {
    label: string;
    placeholder: string;
    value?: string;
    units: string[];
    onChange: (value: string) => void;
}) {
    const [preferredUnit, setPreferredUnit] = useState('%');
    const [draft, setDraft] = useState<string>();
    const parsed = value.trim().match(positionPattern);
    const custom = !!value.trim() && !parsed;
    const unit = parsed?.[2] || preferredUnit;
    const unitOptions = units.some(option => option.toLowerCase() === unit.toLowerCase()) ? units : [...units, unit];
    const selectedUnit = unitOptions.find(option => option.toLowerCase() === unit.toLowerCase());

    return (
        <div className="flex h-8 min-w-0 border border-(--primary)/50 bg-(--background) focus-within:border-(--primary)">
            <input aria-label={label} placeholder={placeholder} title={value || label}
                className="min-w-0 flex-1 bg-transparent pl-1 text-xs outline-none"
                value={draft ?? parsed?.[1] ?? value}
                onBlur={() => setDraft(undefined)}
                onChange={e => {
                    const next = e.target.value;
                    const nextPosition = next.trim().match(positionPattern);
                    const editingUnit = draft === undefined ? unit : preferredUnit;
                    setDraft(next);
                    setPreferredUnit(editingUnit);
                    onChange(nextPosition && !nextPosition[2] ? `${nextPosition[1]}${editingUnit}` : next);
                }} />
            <UnitSelect label={`หน่วย${label}`} value={custom ? 'CSS' : selectedUnit ?? unit} units={unitOptions} disabled={custom}
                onChange={next => {
                    setPreferredUnit(next);
                    if (parsed) onChange(`${parsed[1]}${next}`);
                }} />
        </div>
    );
}

function GradientStop({ index, color, position, units, onColor, onPosition, onRemove }: {
    index: number;
    color: string;
    position?: GradientPosition;
    units: string[];
    onColor: (color: string) => void;
    onPosition: (position: GradientPosition) => void;
    onRemove?: () => void;
}) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: index });
    return (
        <div
            ref={setNodeRef}
            className="relative grid grid-cols-[1.5rem_minmax(8.25rem,1fr)_2rem] items-end gap-x-1 gap-y-2 @min-[380px]:grid-cols-[1.5rem_minmax(8.25rem,1fr)_minmax(10rem,1fr)_2rem]"
            style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 60 : undefined }}
        >
            <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
                aria-label={`สลับสีที่ ${index + 1}`} className="col-start-1 row-start-1 h-8 w-6 touch-none cursor-grab active:cursor-grabbing">⠿</button>
            <ColorPicker compact color={color} onChange={onColor} />
            <div className="col-span-2 col-start-2 row-start-2 grid min-w-0 grid-cols-2 gap-1 @min-[380px]:col-span-1 @min-[380px]:col-start-3 @min-[380px]:row-start-1">
                <div className="flex min-w-0 flex-col gap-1">
                    <span className={labelClass} aria-hidden="true">เริ่ม</span>
                    <PositionInput key={`start-${units[1]}`} label={`จุดเริ่มสีที่ ${index + 1}`} placeholder="เริ่ม" value={position?.start}
                        units={units} onChange={start => onPosition({ ...position, start })} />
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                    <span className={labelClass} aria-hidden="true">สิ้นสุด</span>
                    <PositionInput key={`end-${units[1]}`} label={`จุดสิ้นสุดสีที่ ${index + 1}`} placeholder="สิ้นสุด" value={position?.end}
                        units={units} onChange={end => onPosition({ ...position, end })} />
                </div>
            </div>
            <button type="button" aria-label={`ลบสีที่ ${index + 1}`} title="ลบสี" disabled={!onRemove} onClick={onRemove}
                className="col-start-3 row-start-1 grid size-8 cursor-pointer place-items-center border border-red-500/30 text-red-300 hover:border-red-500 disabled:cursor-not-allowed disabled:opacity-30 @min-[380px]:col-start-4">
                <Trash2 aria-hidden="true" className="size-3.5" />
            </button>
        </div>
    );
}

export default function GradientInput({ value, fallback, onChange }: {
    value?: Partial<GradientValue> | string;
    fallback?: GradientValue;
    onChange: (gradient: GradientValue) => void;
}) {
    const id = useId();
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const current = typeof value === 'object' ? value : undefined;
    const gradient = { ...defaultGradientValue, ...fallback, ...current };
    const colors = current?.colors?.length ? current.colors : fallback?.colors?.length ? fallback.colors : defaultGradientValue.colors;
    const type = gradient.type ?? 'linear';
    const positionKey = type === 'conic' ? 'conicPositions' : 'positions';
    const positions = gradient[positionKey];
    const rows = colors.map((_, index) => index);
    const isPreset = directions.includes(gradient.direction);
    const angle = isPreset ? '90' : gradient.direction.replace(/deg$/, '');
    const circle = gradient.radialShape === 'circle';
    const radiusKey = circle ? 'radialCircleRadius' : 'radialEllipseRadii';
    const update = (patch: Partial<GradientValue>) => onChange({ ...gradient, colors, ...patch });

    return (
        <div className="@container flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
                <GradientSelect aria-label="ประเภท Gradient" value={type}
                    onChange={e => update({ type: e.target.value as GradientValue['type'] })}>
                    <option value="linear">Linear</option>
                    <option value="radial">Radial</option>
                    <option value="conic">Conic</option>
                </GradientSelect>
                <button type="button" aria-pressed={!!gradient.repeating} onClick={() => update({ repeating: !gradient.repeating })}
                    className={`${inputClass} cursor-pointer aria-pressed:bg-(--primary) aria-pressed:text-black`}>Repeat</button>
                <div role="img" aria-label="พรีวิว Gradient" className="h-8 min-w-0 flex-1 border border-(--primary)/30"
                    style={{ backgroundImage: formatGradientValue({ ...gradient, colors }) }} />
            </div>
            <div className="flex items-end gap-2">
                {type === 'linear' ? (
                    <>
                        <GradientSelect aria-label="ทิศทาง Gradient" className="flex-1" value={isPreset ? gradient.direction : 'custom'}
                            onChange={e => update({ direction: e.target.value === 'custom' ? `${angle}deg` : e.target.value })}>
                            {directions.map(direction => <option key={direction}>{direction}</option>)}
                            <option value="custom">Custom Angle</option>
                        </GradientSelect>
                        <label className="flex w-20 flex-col gap-1">
                            <span className={labelClass}>มุม (°)</span>
                            <input type="number" step="any" className={`${inputClass} disabled:opacity-40`}
                                disabled={isPreset} value={angle}
                                onChange={e => update({ direction: `${e.target.value}deg` })}
                                onBlur={() => { if (!angle) update({ direction: '90deg' }); }} />
                        </label>
                    </>
                ) : (
                    <>
                        {type === 'radial' && (
                            <>
                                <div className="flex min-w-0 flex-col gap-1">
                                    <span className={labelClass}>รูปร่าง</span>
                                    <GradientSelect aria-label="รูปร่าง Radial Gradient" value={gradient.radialShape ?? 'ellipse'}
                                        onChange={e => update({ radialShape: e.target.value === 'circle' ? 'circle' : 'ellipse' })}>
                                        <option value="ellipse">Ellipse</option>
                                        <option value="circle">Circle</option>
                                    </GradientSelect>
                                </div>
                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className={labelClass}>ขนาด</span>
                                    <GradientSelect aria-label="ขนาด Radial Gradient" value={gradient.radialSize ?? 'farthest-corner'}
                                        onChange={e => update({ radialSize: e.target.value as GradientValue['radialSize'] })}>
                                        {radialSizes.map(size => <option key={size} value={size}>{size === 'custom' ? 'กำหนดเอง' : size}</option>)}
                                    </GradientSelect>
                                </div>
                            </>
                        )}
                        {type === 'conic' && <label className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className={labelClass}>มุมเริ่มต้น</span>
                            <input className={inputClass} placeholder="0deg" value={gradient.conicAngle ?? ''}
                                onChange={e => update({ conicAngle: e.target.value })} />
                        </label>}
                    </>
                )}
            </div>
            {type === 'radial' && gradient.radialSize === 'custom' && <label className="flex flex-col gap-1">
                <span className={labelClass}>{circle ? 'รัศมี' : 'รัศมีแนวนอน / แนวตั้ง'}</span>
                <input className={inputClass} placeholder={circle ? '80px' : '60% 40%'} value={gradient[radiusKey] ?? ''}
                    onChange={e => update({ [radiusKey]: e.target.value })} />
            </label>}
            {type !== 'linear' && (
                <>
                    <CenterSliders center={gradient.center ?? ''} onChange={center => update({ center })} />
                    <label className="flex flex-col gap-1">
                        <span className={labelClass}>จุดศูนย์กลาง (CSS)</span>
                        <input className={inputClass} placeholder="50% 50%" value={gradient.center ?? ''}
                            onChange={e => update({ center: e.target.value })} />
                    </label>
                </>
            )}
            <DndContext id={id} sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
                if (over && active.id !== over.id) update({ colors: arrayMove(colors, Number(active.id), Number(over.id)) });
            }}>
                <SortableContext items={rows} strategy={verticalListSortingStrategy}>
                    {colors.map((color, index) => (
                        <GradientStop key={index} index={index} color={color} position={positions?.[index]} units={type === 'conic' ? angleUnits : lengthUnits}
                            onColor={nextColor => update({ colors: colors.map((item, row) => row === index ? nextColor : item) })}
                            onPosition={position => update({ [positionKey]: rows.map(row => row === index ? position : positions?.[row] ?? {}) })}
                            onRemove={colors.length <= 2 ? undefined : () => update({
                                colors: colors.filter((_, row) => row !== index),
                                positions: gradient.positions?.filter((_, row) => row !== index),
                                conicPositions: gradient.conicPositions?.filter((_, row) => row !== index),
                            })} />
                    ))}
                </SortableContext>
            </DndContext>
            <button type="button" onClick={() => update({ colors: [...colors, '#FFFFFF'] })}
                className="w-full cursor-pointer border border-dashed border-(--primary)/30 py-1 text-[9px] uppercase opacity-50 hover:bg-(--primary)/5 hover:opacity-100">
                + Add_Color
            </button>
        </div>
    );
}
