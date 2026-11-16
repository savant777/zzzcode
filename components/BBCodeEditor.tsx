"use client";
import { useRef, useState, useEffect, useId } from 'react';
import { BBCodeHistory } from '@/lib/bbcode-history';
import { bbcodeShortcutKey } from '@/lib/bbcode-shortcut';
import ColorNameInput from './ColorNameInput';
import { isBBCodeColor, parseColor, formatColor, normalizeColorInput } from '@/lib/colors';
import { HexColorPicker } from "react-colorful";
import Modal from './Modal';
import { createPortal } from 'react-dom';

interface Props {
    height?: number;
    compact?: boolean;
    onHeightChange?: (height: number) => void;
    toolbarToggleTarget?: HTMLElement | null;
    value: string;
    onChange: (val: string) => void;
}

type YouTubeTag = 'yt' | 'ytauto' | 'hideyt';
const FONT_SIZES = ['xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large'] as const;

const TEXT_COLOR_STORAGE_KEY = 'zzzcode.bbcode.textColor';
const BOLD_COLOR_STORAGE_KEY = 'zzzcode.bbcode.boldColor';

const getStoredColor = (key: string, fallback: string) => {
    if (typeof window === 'undefined') return fallback;
    return window.localStorage.getItem(key) || fallback;
};

const extractYouTubeId = (input: string) => {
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

export default function BBCodeEditor({ value, onChange, toolbarToggleTarget, height, compact, onHeightChange }: Props) {
    const [toolbarExpanded, setToolbarExpanded] = useState(true);
    const toolbarId = useId();
    const [toolbarHeight, setToolbarHeight] = useState<number>();
    const toolbarRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const toolbar = toolbarRef.current;
        if (!toolbar) return;
        const updateRows = () => {
            const groups = Array.from(toolbar.children) as HTMLElement[];
            const first = groups[0];
            if (!first) return;
            const firstTop = first.offsetTop;
            groups.forEach(group => {
                const hidden = !toolbarExpanded && group.offsetTop > firstTop;
                group.style.transition = 'opacity 300ms ease, visibility 300ms ease';
                group.style.opacity = hidden ? '0' : '1';
                group.style.visibility = hidden ? 'hidden' : '';
                group.style.pointerEvents = hidden ? 'none' : '';
                group.inert = hidden;
            });
            const lastBottom = Math.max(...groups.map(group => group.offsetTop + group.offsetHeight));
            setToolbarHeight(toolbarExpanded ? lastBottom + 8 : first.offsetHeight + 16);
        };
        updateRows();
        const observer = new ResizeObserver(updateRows);
        observer.observe(toolbar);
        return () => observer.disconnect();
    }, [toolbarExpanded]);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const historyRef = useRef(new BBCodeHistory(value));
    useEffect(() => { historyRef.current.sync(value); }, [value]);
    const commitText = (next: string, start: number, end = start) => {
        historyRef.current.record({ value: next, start, end });
        onChange(next);
    };
    const rememberSelection = () => {
        const el = textareaRef.current;
        if (el) historyRef.current.select(el.selectionStart, el.selectionEnd);
    };
    const heightCallback = useRef(onHeightChange);
    heightCallback.current = onHeightChange;
    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        let previous = el.offsetHeight;
        const observer = new ResizeObserver(() => {
            const next = el.offsetHeight;
            if (next > 0 && next !== previous) {
                previous = next;
                heightCallback.current?.(next);
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    const colorPickerRef = useRef<HTMLDivElement>(null);
    const sizePickerRef = useRef<HTMLDivElement>(null);
    const [showSizePicker, setShowSizePicker] = useState(false);

    useEffect(() => {
        if (!showSizePicker) return;
        const closeOutside = (event: PointerEvent) => {
            if (!sizePickerRef.current?.contains(event.target as Node)) setShowSizePicker(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setShowSizePicker(false);
                sizePickerRef.current?.querySelector('button')?.focus();
            }
        };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [showSizePicker]);
    const boldColorPickerRef = useRef<HTMLDivElement>(null);

    const insertTag = (open: string, close: string, forcedContent?: string) => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        
        const fullText = value;
        const selectedText = fullText.substring(start, end);
        const beforeText = fullText.substring(0, start);
        const afterText = fullText.substring(end);

        let replacement = "";

        if (open.includes('[list')) {
            const lines = (forcedContent ?? selectedText).split('\n')
                .map(l => l.trim())
                .filter(l => l.length > 0);

            if (lines.length > 0) {
                const listBody = lines.map(l => `[*]${l}`).join('\n');
                replacement = `${open}\n${listBody}\n${close}`;
            } else {
                replacement = `${open}\n[*]\n${close}`;
            }
        } 

        else if (forcedContent !== undefined) {
            replacement = `${open}${forcedContent}${close}`;
        }

        else {
            replacement = `${open}${selectedText}${close}`;
        }

        const newValue = beforeText + replacement + afterText;
        rememberSelection();
        commitText(newValue, start + replacement.length);

        setTimeout(() => {
            textarea.focus();
            const newCursorPos = start + replacement.length;
            textarea.setSelectionRange(newCursorPos, newCursorPos);
        }, 10);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.nativeEvent.isComposing) return;
        const key = bbcodeShortcutKey(event.key, event.code);
        if (!key) return;
        event.preventDefault();
        event.stopPropagation();
        if (key === 'z' || key === 'y') {
            rememberSelection();
            const snapshot = key === 'y' || event.shiftKey ? historyRef.current.redo() : historyRef.current.undo();
            if (!snapshot) return;
            onChange(snapshot.value);
            requestAnimationFrame(() => textareaRef.current?.setSelectionRange(snapshot.start, snapshot.end));
        } else {
            insertTag('[' + key + ']', '[/' + key + ']');
        }
    };

    // Color Picker
    const [currentColor, setCurrentColor] = useState(() => getStoredColor(TEXT_COLOR_STORAGE_KEY, "#000000"));
    const [showColorPicker, setShowColorPicker] = useState(false);
    const [boldColor, setBoldColor] = useState(() => getStoredColor(BOLD_COLOR_STORAGE_KEY, "#ff8c00"));
    const [showBoldColorPicker, setShowBoldColorPicker] = useState(false);

    useEffect(() => {
        window.localStorage.setItem(TEXT_COLOR_STORAGE_KEY, currentColor);
    }, [currentColor]);

    useEffect(() => {
        window.localStorage.setItem(BOLD_COLOR_STORAGE_KEY, boldColor);
    }, [boldColor]);

    useEffect(() => {
        const handlePointerDown = (event: MouseEvent) => {
            const target = event.target as Node;

            if (showColorPicker && colorPickerRef.current && !colorPickerRef.current.contains(target)) {
                setShowColorPicker(false);
            }

            if (showBoldColorPicker && boldColorPickerRef.current && !boldColorPickerRef.current.contains(target)) {
                setShowBoldColorPicker(false);
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        return () => document.removeEventListener('mousedown', handlePointerDown);
    }, [showColorPicker, showBoldColorPicker]);

    const applyColor = () => {
        if (!isBBCodeColor(currentColor)) return;
        insertTag(`[color=${currentColor}]`, "[/color]");
        setShowColorPicker(false);
    };

    const applyBoldColor = () => {
        if (!isBBCodeColor(boldColor)) return;
        insertTag(`[b][color=${boldColor}]`, "[/color][/b]");
    };

    const applyAbbr = () => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const selectedText = value.substring(textarea.selectionStart, textarea.selectionEnd) || 'เนื้อหา';
        insertRaw(`<abbr title="">${selectedText}</abbr>`);
    };

    // Insert Image
    const [imgData, setImgData] = useState({ url: '', w: '', h: '' });
    const [showImgOption, setShowImgOption] = useState(false);

    const applyImage = () => {
        if (!imgData.url) return;
        let tag = '[img]';
        if (imgData.w && imgData.h) {
            tag = `[img=${imgData.w}x${imgData.h}]`;
        }
        insertTag(tag + imgData.url, '[/img]');
        setShowImgOption(false);
        setImgData({ url: '', w: '', h: '' });
    };

    // Insert YouTube
    const [showYoutubeOption, setShowYoutubeOption] = useState(false);
    const [youtubeData, setYoutubeData] = useState({ url: '' });
    const [youtubeTag, setYoutubeTag] = useState<YouTubeTag>('yt');

    const openYoutubeOption = (tag: YouTubeTag) => {
        setYoutubeTag(tag);
        setShowYoutubeOption(true);
    };

    const applyYoutube = () => {
        const videoId = extractYouTubeId(youtubeData.url);
        if (!videoId) return;

        insertRaw(`[${youtubeTag}=${videoId}][/${youtubeTag}]`);
        setShowYoutubeOption(false);
        setYoutubeData({ url: '' });
    };

    // Insert Url
    const [showUrlOption, setShowUrlOption] = useState(false);
    const [urlData, setUrlData] = useState({ url: '', text: '' });
    
    const applyUrl = () => {
        if (!urlData.url) return;

        const textarea = textareaRef.current;
        const start = textarea?.selectionStart || 0;
        const end = textarea?.selectionEnd || 0;
        
        const selectedText = value.substring(start, end);

        const link = urlData.url.startsWith('http') || urlData.url.startsWith('#') 
            ? urlData.url 
            : `http://${urlData.url}`;

        const displayTagText = urlData.text.trim() || selectedText;
        
        insertTag(`[url=${link}]`, `[/url]`, displayTagText);

        setShowUrlOption(false);
        setUrlData({ url: '', text: '' });
    };

    // Insert Details/Summary
    const [showDetailsOption, setShowDetailsOption] = useState(false);
    const [detailsData, setDetailsData] = useState({ summary: '', details: '' });

    const insertRaw = (content: string) => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const beforeText = value.substring(0, start);
        const afterText = value.substring(end);
        const newValue = beforeText + content + afterText;

        rememberSelection();
        commitText(newValue, start + content.length);

        setTimeout(() => {
            textarea.focus();
            const newCursorPos = start + content.length;
            textarea.setSelectionRange(newCursorPos, newCursorPos);
        }, 10);
    };

    const applyDetails = () => {
        const summary = detailsData.summary.trim() || 'หัวข้อ';
        const details = detailsData.details.trim() || 'เนื้อหา';

        insertRaw(`<details><summary>${summary}</summary>${details}</details>`);
        setShowDetailsOption(false);
        setDetailsData({ summary: '', details: '' });
    };

    const clearSelectedFormatting = () => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        if (start === end) return;

        const selected = value.slice(start, end);
        const plain = selected.replace(/\[\/?.*?\]/g, '');
        if (plain === selected) return;
        rememberSelection();
        commitText(value.slice(0, start) + plain + value.slice(end), start, start + plain.length);
        requestAnimationFrame(() => {
            textarea.focus();
            textarea.setSelectionRange(start, start + plain.length);
        });
    };

    const toolbarToggle = (<button
                type="button"
                aria-label={toolbarExpanded ? 'พับแถบเครื่องมือ' : 'ขยายแถบเครื่องมือ'}
                title={toolbarExpanded ? 'พับแถบเครื่องมือ' : 'ขยายแถบเครื่องมือ'}
                aria-expanded={toolbarExpanded}
                aria-controls={toolbarId}
                onClick={() => {
                    setToolbarExpanded(expanded => !expanded);
                    setShowSizePicker(false);
                    setShowColorPicker(false);
                    setShowBoldColorPicker(false);
                }}
                className="text-[10px] text-(--primary) hover:underline cursor-pointer uppercase whitespace-nowrap"
            >
                [{toolbarExpanded ? 'Collapse' : 'Expand'}]
            </button>);

    return (
        <>
        {toolbarToggleTarget ? createPortal(toolbarToggle, toolbarToggleTarget) : <div className="flex justify-end">{toolbarToggle}</div>}
        <div className={`font-Google-Sans bg-black/40 border border-(--primary)/40 text-sm outline-none focus:border-(--primary) transition-all ${showColorPicker || showBoldColorPicker ? 'relative z-30 overflow-visible' : 'overflow-hidden'}`}>
            {/* Toolbar */}
            <div className="relative border-b border-(--primary)/40 transition-[height] duration-300 ease-in-out motion-reduce:transition-none" style={{ height: toolbarHeight }}>
            <div ref={toolbarRef} id={toolbarId} className="relative flex flex-wrap items-start content-start p-2 gap-2">
                {/* กลุ่มสไตล์ */}
                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="ตัวหนา" onClick={() => insertTag('[b]', '[/b]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M272-200v-560h221q65 0 120 40t55 111q0 51-23 78.5T602-491q25 11 55.5 41t30.5 90q0 89-65 124.5T501-200H272Zm121-112h104q48 0 58.5-24.5T566-372q0-11-10.5-35.5T494-432H393v120Zm0-228h93q33 0 48-17t15-38q0-24-17-39t-44-15h-95v109Z"/>
                        </svg>
                    </button>
                    <button type="button" title="ตัวเอียง" onClick={() => insertTag('[i]', '[/i]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M200-200v-100h160l120-360H320v-100h400v100H580L460-300h140v100H200Z"/>
                        </svg>
                    </button>
                    <button type="button" title="ขีดเส้นใต้" onClick={() => insertTag('[u]', '[/u]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M200-120v-80h560v80H200Zm123-223q-56-63-56-167v-330h103v336q0 56 28 91t82 35q54 0 82-35t28-91v-336h103v330q0 104-56 167t-157 63q-101 0-157-63Z"/>
                        </svg>
                    </button>
                    <button type="button" title="abbr" onClick={applyAbbr} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M323-343q-56-63-56-167v-330h103v336q0 56 28 91t82 35q54 0 82-35t28-91v-336h103v330q0 104-56 167t-157 63q-101 0-157-63Z"/>
                            <path d="M200-160h560" fill="none" stroke="currentColor" strokeWidth="72" strokeLinecap="butt" strokeDasharray="64 44"/>
                        </svg>
                    </button>
                    <button type="button" title="ขีดทับ" onClick={() => insertTag('[s]', '[/s]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M486-160q-76 0-135-45t-85-123l88-38q14 48 48.5 79t85.5 31q42 0 76-20t34-64q0-18-7-33t-19-27h112q5 14 7.5 28.5T694-340q0 86-61.5 133T486-160ZM80-480v-80h800v80H80Zm402-326q66 0 115.5 32.5T674-674l-88 39q-9-29-33.5-52T484-710q-41 0-68 18.5T386-640h-96q2-69 54.5-117.5T482-806Z"/>
                        </svg>
                    </button>                    
                </div>

                {/* กลุ่มจัดแนว */}
                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="ชิดซ้าย" onClick={() => insertTag('[align=left]', '[/align]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M120-120v-80h720v80H120Zm0-160v-80h480v80H120Zm0-160v-80h720v80H120Zm0-160v-80h480v80H120Zm0-160v-80h720v80H120Z"/>
                        </svg>
                    </button>
                    <button type="button" title="ตรงกลาง" onClick={() => insertTag('[align=center]', '[/align]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M120-120v-80h720v80H120Zm160-160v-80h400v80H280ZM120-440v-80h720v80H120Zm160-160v-80h400v80H280ZM120-760v-80h720v80H120Z"/>
                        </svg>
                    </button>
                    <button type="button" title="ชิดขวา" onClick={() => insertTag('[align=right]', '[/align]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M120-760v-80h720v80H120Zm240 160v-80h480v80H360ZM120-440v-80h720v80H120Zm240 160v-80h480v80H360ZM120-120v-80h720v80H120Z"/>
                        </svg>
                    </button>
                    <button type="button" title="จัดบรรทัดให้เสมอกัน" onClick={() => insertTag('[align=justify]', '[/align]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M120-120v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Z"/>
                        </svg>
                    </button>
                </div>

                {/* กลุ่มตกแต่ง */}
                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <div className="relative">
                        <button type="button" title="ตัวหนาพร้อมใส่สี (เลือกสีข้าง ๆ)" onClick={applyBoldColor} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                                <path d="M272-280V-840h221c43 0 83 13 120 40s55 64 55 111-8 60-23 79-30 32-43 40c17 7 35 21 56 41s31 50 31 90c0 59-22 101-65 125-43 24-84 36-122 36h-229ZM393-392h104c32 0 52-8 59-25s11-28 11-36-4-19-11-36-28-25-62-25h-101v120ZM393-620h93c22 0 38-6 48-17s15-24 15-38-6-29-17-39-26-15-44-15h-95v109ZM80 0v-160h800v160H80Z"/>
                            </svg>
                        </button>
                    </div>
                    <div ref={boldColorPickerRef} className="relative -my-0.5 -mr-0.5">
                        <button
                            title="เลือกสีของตัวหนา"
                            onClick={() => setShowBoldColorPicker(!showBoldColorPicker)}
                            className="flex h-full min-w-8 w-8 cursor-pointer items-center justify-center hover:bg-(--primary)/15 transition-color duration-300 ease-in-out"
                        >
                            <span
                                className="block h-full w-full border border-(--primary)/20 text-[7px] uppercase content-center text-center font-bold leading-none"
                                style={{ backgroundColor: boldColor }}
                            >
                                Pick Bold Color
                            </span>
                        </button>
                        {showBoldColorPicker && (
                            <div className="absolute top-full translate-y-[2px] -left-[3px] z-10 border border-(--primary)/25 bg-black p-3 flex flex-col gap-2 w-48">
                                <div className="text-xs text-(--foreground)/50 uppercase">เลือกสีตัวหนา</div>
                                <div className="custom-color-picker">
                                    <HexColorPicker
                                        color={formatColor(parseColor(boldColor) || { r: 255, g: 255, b: 255, a: 1 }, 'HEX')}
                                        onChange={(newColor) => setBoldColor(newColor.toUpperCase())}
                                    />
                                </div>
                                <ColorNameInput value={boldColor}
                                    onChange={value => setBoldColor(/^#[\da-f]*$/i.test(value) ? value.toUpperCase() : value)}
                                    onInputBlur={() => setBoldColor(normalizeColorInput(boldColor))} />
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <div ref={colorPickerRef} className="relative">
                        <button type="button" title="สีตัวอักษร" onClick={() => setShowColorPicker(!showColorPicker)} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                                <path d="M96 0v-192h768V0H96Zm161-336 180-480h86l180 480h-83l-43-123H384l-44 123h-83Zm151-192h144l-70-194h-4l-70 194Z"/>
                            </svg>
                        </button>
                        {showColorPicker && (
                            <div className="absolute top-full translate-y-[2px] -left-[3px] z-10 border border-(--primary)/25 bg-black p-3 flex flex-col gap-2 w-48">
                                <div className="text-xs text-(--foreground)/50 uppercase">เลือกสี (HEX / ชื่อสี)</div>
                                <div className="custom-color-picker">
                                    <HexColorPicker 
                                        color={formatColor(parseColor(currentColor) || { r: 255, g: 255, b: 255, a: 1 }, 'HEX')}
                                        onChange={(newColor) => setCurrentColor(newColor.toUpperCase())} 
                                    />
                                </div>
                                <ColorNameInput value={currentColor}
                                    onChange={value => setCurrentColor(/^#[\da-f]*$/i.test(value) ? value.toUpperCase() : value)}
                                    onInputBlur={() => setCurrentColor(normalizeColorInput(currentColor))} />
                                <button 
                                    onClick={applyColor}
                                    className="bg-(--primary) text-(--background) px-4 py-1 text-xs font-black uppercase hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer"
                                >
                                    use
                                </button>
                            </div>
                        )}
                    </div>
                    <div ref={sizePickerRef} className="relative flex">
                        <button
                            type="button"
                            title="ขนาดตัวอักษร"
                            aria-label="ขนาดตัวอักษร"
                            aria-expanded={showSizePicker}
                            onClick={() => setShowSizePicker(open => !open)}
                            className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" height="20px" viewBox="0 -960 960 960" width="20px" fill="currentColor" aria-hidden="true">
                                <path d="M560-160v-520H360v-120h520v120H680v520H560Zm-360 0v-320H80v-120h360v120H320v320H200Z"/>
                            </svg>
                        </button>
                        {showSizePicker && (
                            <div className="absolute top-full translate-y-[2px] -left-[3px] z-20 min-w-14 border border-(--primary)/25 bg-black p-1" role="group" aria-label="เลือกขนาดตัวอักษร">
                                {FONT_SIZES.map((size, index) => (
                                    <button
                                        key={size}
                                        type="button"
                                        title={`${index + 1}: ${size}`}
                                        aria-label={`ขนาด ${index + 1} (${size})`}
                                        style={{ fontSize: size }}
                                        className="block w-full px-3 py-1 text-left leading-normal cursor-pointer hover:bg-(--primary)/15 focus-visible:bg-(--primary)/15 focus-visible:outline focus-visible:outline-2 transition-colors duration-300 ease-in-out"
                                        onClick={() => {
                                            insertTag(`[size=${size}]`, '[/size]');
                                            setShowSizePicker(false);
                                        }}
                                    >
                                        {index + 1}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <button type="button" title="ลบการจัดรูปแบบเฉพาะข้อความที่เลือก" onMouseDown={(event) => event.preventDefault()} onClick={clearSelectedFormatting} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M768-90 576-282l-89 90H235L117-310q-21-22-21-51.5t21-50.5l165-164L90-768l51-51 678 678-51 51ZM265-264h192l69-69-193-193-165 165 97 97Zm413-120-51-50 165-165-193-193-165 165-50-51 164-165q22-20 52-20.5t50 20.5l193 193q21 22 21.5 52T843-548L678-384ZM530-530ZM430-428Z"/>
                        </svg>
                    </button>
                </div>

                {/* กลุ่มแทรกวัตถุ */}
                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="แทรกบรรทัดแนวนอน" onClick={() => insertTag('[hr]','')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M192-444v-72h576v72H192Z"/>
                        </svg>
                    </button>
                    <button type="button" title="แทรกรูปภาพ" onClick={() => setShowImgOption(true)} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M216-144q-29.7 0-50.85-21.5Q144-187 144-216v-528q0-29 21.15-50.5T216-816h528q29.7 0 50.85 21.5Q816-773 816-744v528q0 29-21.15 50.5T744-144H216Zm0-72h528v-528H216v528Zm48-72h432L552-480 444-336l-72-96-108 144Zm-48 72v-528 528Z"/>
                        </svg>
                    </button>
                    <button type="button" title="แทรกลิงก์" onClick={() => setShowUrlOption(true)} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M432-288H288q-79.68 0-135.84-56.23Q96-400.45 96-480.23 96-560 152.16-616q56.16-56 135.84-56h144v72H288q-50 0-85 35t-35 85q0 50 35 85t85 35h144v72Zm-96-156v-72h288v72H336Zm192 156v-72h144q50 0 85-35t35-85q0-50-35-85t-85-35H528v-72h144q79.68 0 135.84 56.23 56.16 56.22 56.16 136Q864-400 807.84-344 751.68-288 672-288H528Z"/>
                        </svg>
                    </button>
                    
                </div>

                {/* YouTube group */}
                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="YouTube" onClick={() => openYoutubeOption('yt')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <span className="block min-w-5 px-0.5 text-center text-[10px] font-black uppercase leading-5">yt</span>
                    </button>
                    <button type="button" title="YouTube autoplay" onClick={() => openYoutubeOption('ytauto')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <span className="block min-w-5 px-0.5 text-center text-[10px] font-black uppercase leading-5">ytauto</span>
                    </button>
                    <button type="button" title="Hidden YouTube autoplay" onClick={() => openYoutubeOption('hideyt')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <span className="block min-w-5 px-0.5 text-center text-[10px] font-black uppercase leading-5">hideyt</span>
                    </button>
                </div>

                {/* กลุ่มซ่อนเนื้อหา */}
                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="details summary" onClick={() => setShowDetailsOption(true)} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <span className="block min-w-5 px-0.5 text-center text-[10px] font-black uppercase leading-5">details</span>
                    </button>
                    <button type="button" title="spoiler" onClick={() => insertTag('[spoiler]', '[/spoiler]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <span className="block min-w-5 px-0.5 text-center text-[10px] font-black uppercase leading-5">spoiler</span>
                    </button>
                    <button type="button" title="hide" onClick={() => insertTag('[hide]', '[/hide]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <span className="block min-w-5 px-0.5 text-center text-[10px] font-black uppercase leading-5">hide</span>
                    </button>
                </div>

                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="Code" aria-label="Code" onClick={() => insertTag('[code]', '[/code]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-colors duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M320-240 80-480l240-240 57 57-184 184 183 183-56 56Zm320 0-57-57 184-184-183-183 56-56 240 240-240 240Z" /></svg>
                    </button>
                    <button type="button" title="Blockquote" aria-label="Blockquote" onClick={() => insertTag('<blockquote>', '</blockquote>')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-colors duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m228-240 92-160q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 23-5.5 42.5T458-480L320-240h-92Zm360 0 92-160q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 23-5.5 42.5T818-480L680-240h-92ZM362.5-517.5Q380-535 380-560t-17.5-42.5Q345-620 320-620t-42.5 17.5Q260-585 260-560t17.5 42.5Q295-500 320-500t42.5-17.5Zm360 0Q740-535 740-560t-17.5-42.5Q705-620 680-620t-42.5 17.5Q620-585 620-560t17.5 42.5Q655-500 680-500t42.5-17.5ZM680-560Zm-360 0Z" /></svg>
                    </button>
                </div>

                <div className="flex p-0.5 gap-0.5 border border-(--primary)/25 bg-(--primary)/5">
                    <button type="button" title="รายการจุด" onClick={() => insertTag('[list]', '[/list]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M360-240v-72h456v72H360Zm0-204v-72h456v72H360Zm0-204v-72h456v72H360ZM215.79-204Q186-204 165-225.21t-21-51Q144-306 165.21-327t51-21Q246-348 267-326.79t21 51Q288-246 266.79-225t-51 21Zm0-204Q186-408 165-429.21t-21-51Q144-510 165.21-531t51-21Q246-552 267-530.79t21 51Q288-450 266.79-429t-51 21ZM165-633.21q-21-21.21-21-51T165.21-735q21.21-21 51-21T267-734.79q21 21.21 21 51T266.79-633q-21.21 21-51 21T165-633.21Z"/>
                        </svg>
                    </button>
                    <button type="button" title="รายการตัวเลข" onClick={() => insertTag('[list=1]', '[/list]')} className="flex-1 p-0.5 px-1 cursor-pointer hover:bg-(--primary)/15 transition-color duration-300 ease-in-out">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M144-144v-48h96v-24h-48v-48h48v-24h-96v-48h120q10.2 0 17.1 6.9 6.9 6.9 6.9 17.1v48q0 10.2-6.9 17.1-6.9 6.9-17.1 6.9 10.2 0 17.1 6.9 6.9 6.9 6.9 17.1v48q0 10.2-6.9 17.1-6.9 6.9-17.1 6.9H144Zm0-240v-96q0-10.2 6.9-17.1 6.9-6.9 17.1-6.9h72v-24h-96v-48h120q10.2 0 17.1 6.9 6.9 6.9 6.9 17.1v72q0 10.2-6.9 17.1-6.9 6.9-17.1 6.9h-72v24h96v48H144Zm48-240v-144h-48v-48h96v192h-48Zm168 384v-72h456v72H360Zm0-204v-72h456v72H360Zm0-204v-72h456v72H360Z"/>
                        </svg>
                    </button>
                </div>
            </div>
            

            </div>
            <textarea
                ref={textareaRef}
                className="w-full p-3 min-h-[76px] resize-y focus:outline-none font-sans text-sm leading-relaxed"
                style={{ height: height ?? (compact ? 76 : 256) }}
                onKeyDown={handleKeyDown}
                onBeforeInput={rememberSelection}
                onSelect={rememberSelection}
                value={value}
                onChange={(e) => commitText(e.target.value, e.target.selectionStart, e.target.selectionEnd)}
                placeholder="พิมพ์ข้อความที่นี่..."
            />
        </div>
        <Modal
            isOpen={showImgOption}
            onClose={() => setShowImgOption(false)}
            title="INSERT_IMAGE"
        >
            <div className="space-y-4">
                <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase opacity-60">Image_URL</label>
                    <input
                        type="text"
                        value={imgData.url}
                        onChange={(e) => setImgData(prev => ({ ...prev, url: e.target.value }))}
                        className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                        placeholder="https://..."
                    />
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] uppercase opacity-60">Width</label>
                        <input
                            type="text"
                            value={imgData.w}
                            onChange={(e) => setImgData(prev => ({ ...prev, w: e.target.value }))}
                            className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                            placeholder="Optional"
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] uppercase opacity-60">Height</label>
                        <input
                            type="text"
                            value={imgData.h}
                            onChange={(e) => setImgData(prev => ({ ...prev, h: e.target.value }))}
                            className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                            placeholder="Optional"
                        />
                    </div>
                </div>
                <div className="flex gap-2 pt-2">
                    <button
                        type="button"
                        onClick={() => setShowImgOption(false)}
                        className="cursor-pointer flex-1 py-2 border border-(--primary)/20 uppercase text-xs hover:bg-(--primary)/5 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={applyImage}
                        className="cursor-pointer flex-1 py-2 bg-(--primary) text-(--background) font-bold uppercase text-xs hover:brightness-110 transition-all"
                    >
                        Insert
                    </button>
                </div>
            </div>
        </Modal>
        <Modal
            isOpen={showYoutubeOption}
            onClose={() => setShowYoutubeOption(false)}
            title={`INSERT_${youtubeTag.toUpperCase()}`}
        >
            <div className="space-y-4">
                <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase opacity-60">YouTube_URL_OR_ID</label>
                    <p className="text-[9px] opacity-80">เช่น https://youtu.be/gixs8ZYd-rs?si=Oxrjtr0OiIRd7IUP หรือ gixs8ZYd-rs</p>
                    <input
                        type="text"
                        value={youtubeData.url}
                        onChange={(e) => setYoutubeData({ url: e.target.value })}
                        className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                        placeholder="ใส่ลิงก์ youtube หรือ id หลังเครื่องหมาย ="
                    />
                </div>
                <div className="flex gap-2 pt-2">
                    <button
                        type="button"
                        onClick={() => setShowYoutubeOption(false)}
                        className="cursor-pointer flex-1 py-2 border border-(--primary)/20 uppercase text-xs hover:bg-(--primary)/5 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={applyYoutube}
                        className="cursor-pointer flex-1 py-2 bg-(--primary) text-(--background) font-bold uppercase text-xs hover:brightness-110 transition-all"
                    >
                        Insert
                    </button>
                </div>
            </div>
        </Modal>
        <Modal
            isOpen={showUrlOption}
            onClose={() => setShowUrlOption(false)}
            title="INSERT_LINK"
        >
            <div className="space-y-4">
                <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase opacity-60">URL</label>
                    <input
                        type="text"
                        value={urlData.url}
                        onChange={(e) => setUrlData(prev => ({ ...prev, url: e.target.value }))}
                        className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                        placeholder="https://..."
                    />
                </div>
                <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase opacity-60">Display_Text</label>
                    <input
                        type="text"
                        value={urlData.text}
                        onChange={(e) => setUrlData(prev => ({ ...prev, text: e.target.value }))}
                        className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                        placeholder="Optional"
                    />
                </div>
                <div className="flex gap-2 pt-2">
                    <button
                        type="button"
                        onClick={() => setShowUrlOption(false)}
                        className="cursor-pointer flex-1 py-2 border border-(--primary)/20 uppercase text-xs hover:bg-(--primary)/5 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={applyUrl}
                        className="cursor-pointer flex-1 py-2 bg-(--primary) text-(--background) font-bold uppercase text-xs hover:brightness-110 transition-all"
                    >
                        Insert
                    </button>
                </div>
            </div>
        </Modal>
        <Modal
            isOpen={showDetailsOption}
            onClose={() => setShowDetailsOption(false)}
            title="INSERT_DETAILS"
        >
            <div className="space-y-4">
                <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase opacity-60">Summary</label>
                    <input
                        type="text"
                        value={detailsData.summary}
                        onChange={(e) => setDetailsData(prev => ({ ...prev, summary: e.target.value }))}
                        className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300"
                        placeholder="หัวข้อ"
                    />
                </div>
                <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase opacity-60">Details</label>
                    <textarea
                        rows={5}
                        value={detailsData.details}
                        onChange={(e) => setDetailsData(prev => ({ ...prev, details: e.target.value }))}
                        className="font-Google-Sans bg-black/20 border border-(--primary)/50 p-2 outline-none text-sm focus:border-(--primary)/75 transition-all duration-300 resize-y"
                        placeholder="เนื้อหา"
                    />
                </div>
                <div className="flex gap-2 pt-2">
                    <button
                        type="button"
                        onClick={() => setShowDetailsOption(false)}
                        className="cursor-pointer flex-1 py-2 border border-(--primary)/20 uppercase text-xs hover:bg-(--primary)/5 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={applyDetails}
                        className="cursor-pointer flex-1 py-2 bg-(--primary) text-(--background) font-bold uppercase text-xs hover:brightness-110 transition-all"
                    >
                        Insert
                    </button>
                </div>
            </div>
        </Modal>
        </>
    );
}
