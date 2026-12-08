"use client";
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { previewViewport } from '@/lib/preview-viewport';
import { bindPreviewZoom, createPreviewZoom } from '@/lib/preview-zoom';

const stylesheetLinkRegex = /<link\b(?=[^>]*\brel=(["'])stylesheet\1)(?=[^>]*\bhref=(["'])(.*?)\2)[^>]*>/gi;

function connectScriptPreview(bindZoom: typeof bindPreviewZoom) {
    const send = (type: string, payload: object = {}) => parent.postMessage({ type, ...payload }, '*');
    let scale = 1;
    let canPan = false;
    let layoutWidth = 0;
    let postWidth = 0;
    window.addEventListener('message', event => {
        if (event.source !== parent) return;
        const data = event.data;
        if (data?.type === 'preview-layout') {
            const layoutChanged = layoutWidth !== data.viewportWidth || postWidth !== data.postWidth;
            layoutWidth = data.viewportWidth;
            postWidth = data.postWidth;
            document.documentElement.style.setProperty('--preview-layout-width', data.viewportWidth + 'px');
            document.documentElement.style.setProperty('--preview-post-width', data.postWidth + 'px');
            scale = data.scale;
            canPan = data.canPan;
            if (layoutChanged) {
                window.dispatchEvent(new Event('resize'));
                reportBounds();
            }
        }
        if (data?.type === 'preview-scroll') window.scrollTo(0, data.top);
    });
    const reportBounds = () => {
        const post = document.querySelector('[data-preview-content]');
        if (!post) return;
        const boxes = Array.from(post.querySelectorAll('*'))
            .filter(element => !['BR', 'LINK', 'STYLE', 'SCRIPT'].includes(element.tagName))
            .map(element => element.getBoundingClientRect())
            .filter(rect => rect.width > 0 && rect.height > 0);
        if (!boxes.length) return send('preview-bounds', { width: 760, center: null });
        const left = Math.min(...boxes.map(rect => rect.left));
        const right = Math.max(...boxes.map(rect => rect.right));
        send('preview-bounds', { width: right - left, center: (left + right) / 2 });
    };
    document.addEventListener('DOMContentLoaded', () => {
        send('preview-ready');
        const post = document.querySelector('[data-preview-content]');
        if (post) new ResizeObserver(reportBounds).observe(post);
    });
    window.addEventListener('load', reportBounds);
    bindZoom(document, (ratio, anchorY, fine) => {
        send('preview-zoom', { ratio, anchorY, fine, scrollTop: window.scrollY });
    }, deltaX => {
        if (!canPan) return false;
        send('preview-pan', { deltaX });
        return true;
    }, () => scale);
    document.addEventListener('click', event => {
        const link = (event.target as Element | null)?.closest?.('a[href]');
        const href = link?.getAttribute('href')?.trim();
        if (link instanceof HTMLAnchorElement && href && !href.startsWith('#')
            && /^(https?:|mailto:|tel:)$/.test(link.protocol)) {
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', 'noopener noreferrer');
        }
    }, true);
}

const extractStylesheetLinks = (html: string) => {
    const hrefs: string[] = [];
    const bodyHtml = html.replace(stylesheetLinkRegex, (_, _relQuote, _hrefQuote, href) => {
        if (href && !hrefs.includes(href)) hrefs.push(href);
        return '';
    });

    return { bodyHtml, hrefs };
};

export default function LivePreview({ html, profile = 'roleplayth' }: { html: string; profile?: 'roleplayth' | 'hogthai' }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const latestHtmlRef = useRef(html);
    const [scale, setScale] = useState(1);
    const [iframeHeight, setIframeHeight] = useState(500);
    const [viewportWidth, setViewportWidth] = useState(1440);
    const [postBodyWidth, setPostBodyWidth] = useState(961);
    const [visibleWidth, setVisibleWidth] = useState(961);
    const [contentCenter, setContentCenter] = useState<number | null>(null);
    const [zoom, setZoom] = useState(1);
    const zoomAnchorRef = useRef<{ contentY: number; screenY: number; horizontal: number; width: number; zoom: number } | null>(null);
    const updateSizingRef = useRef<() => void>(() => {});
    const scripted = /<script(?=[\s/>])/i.test(html);
    const scriptBounds = useRef<{ width: number; center: number | null } | null>(null);
    const sendScriptLayout = () => {
        const iframe = iframeRef.current;
        const panel = containerRef.current;
        if (!scripted || !iframe || !panel) return;
        iframe.contentWindow?.postMessage({
            type: 'preview-layout', viewportWidth, postWidth: postBodyWidth, scale: scale * zoom,
            canPan: panel.scrollWidth > panel.clientWidth,
        }, '*');
    };

    useLayoutEffect(() => {
        const updateScale = () => {
            if (containerRef.current) {
                const availableWidth = containerRef.current.offsetWidth;
                const availableHeight = containerRef.current.clientHeight;
                if (availableWidth <= 0 || availableHeight <= 0) return;
                const doc = iframeRef.current?.contentDocument;
                if (profile === 'hogthai' && doc) {
                    const layout = previewViewport(window.innerWidth, window.innerHeight, availableWidth, availableHeight, profile);
                    doc.documentElement.style.setProperty('--preview-layout-width', layout.viewportWidth + 'px');
                    doc.documentElement.style.setProperty('--preview-post-width', layout.postBodyWidth + 'px');
                }
                const post = doc?.querySelector<HTMLElement>('[data-preview-content]');
                let contentWidth = scripted ? scriptBounds.current?.width ?? 760 : 760;
                let center = scripted ? scriptBounds.current?.center ?? null : null;
                if (profile === 'hogthai' && post) {
                    // Measure horizontal content only. The forum column remains
                    // unchanged; height must never grow the iframe viewport.
                    const boxes = Array.from(post.querySelectorAll<HTMLElement>('*'))
                        .filter(el => !['BR', 'LINK', 'STYLE', 'SCRIPT'].includes(el.tagName))
                        .map(el => el.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
                    if (boxes.length) {
                        const left = Math.min(...boxes.map(rect => rect.left));
                        const right = Math.max(...boxes.map(rect => rect.right));
                        contentWidth = right - left;
                        center = (left + right) / 2;
                    }
                }
                const next = previewViewport(window.innerWidth, window.innerHeight, availableWidth, availableHeight, profile, contentWidth);
                setViewportWidth(next.viewportWidth);
                setPostBodyWidth(next.postBodyWidth);
                setVisibleWidth(next.visibleWidth);
                setScale(next.scale);
                setIframeHeight(next.iframeHeight);
                setContentCenter(center);
            }
        };
        updateSizingRef.current = updateScale;

        const observer = new ResizeObserver(updateScale);
        if (containerRef.current) observer.observe(containerRef.current);
        
        window.addEventListener('resize', updateScale);
        window.visualViewport?.addEventListener('resize', updateScale);
        window.addEventListener('pageshow', updateScale);
        updateScale();

        return () => {
            observer.disconnect();
            window.removeEventListener('resize', updateScale);
            window.visualViewport?.removeEventListener('resize', updateScale);
            window.removeEventListener('pageshow', updateScale);
        };
    }, [profile, scripted]);

    // Keep srcDoc stable while resizing: reloading it races with mobile viewport changes.
    const postBodyWidthRef = useRef(postBodyWidth);
    useLayoutEffect(() => {
        postBodyWidthRef.current = postBodyWidth;
        iframeRef.current?.contentDocument?.documentElement.style.setProperty('--preview-post-width', postBodyWidth + 'px');
        if (profile === 'hogthai') updateSizingRef.current();
    }, [postBodyWidth]);

    const updatePreviewHtml = () => {
        if (scripted) return;
        const iframe = iframeRef.current;
        const doc = iframe?.contentDocument || iframe?.contentWindow?.document;
        const postBody = doc?.querySelector('[data-preview-content]');

        if (!doc || !postBody) return;
        doc.documentElement.style.setProperty('--preview-post-width', postBodyWidthRef.current + 'px');

        const { bodyHtml, hrefs } = extractStylesheetLinks(latestHtmlRef.current);
        const existingLinks = Array.from(doc.head.querySelectorAll<HTMLLinkElement>('link[data-live-preview-stylesheet="true"]'));

        existingLinks.forEach(link => {
            if (!hrefs.includes(link.href) && !hrefs.includes(link.getAttribute('href') || '')) {
                link.remove();
            }
        });

        hrefs.forEach(href => {
            const hasLink = existingLinks.some(link => link.href === href || link.getAttribute('href') === href);
            if (hasLink) return;

            const link = doc.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            link.dataset.livePreviewStylesheet = 'true';
            link.onload = () => updateSizingRef.current();
            doc.head.appendChild(link);
        });

        postBody.innerHTML = bodyHtml;
        postBody.querySelectorAll<HTMLAnchorElement>('a[href]').forEach(link => {
            const href = link.getAttribute('href')?.trim();
            // Keep in-preview anchors and template controls working as before.
            if (!href || href.startsWith('#')) return;
            try {
                const url = new URL(href, doc.baseURI);
                if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return;
            } catch { return; }
            link.target = '_blank';
            link.relList.add('noopener', 'noreferrer');
        });
        if (profile === 'hogthai') updateSizingRef.current();
    };

    useEffect(() => {
        const iframe = iframeRef.current;
        if (!iframe) return;

        let contentObserver: ResizeObserver | undefined;
        const handleIframeLoad = () => {
            if (scripted) return;
            const doc = iframe.contentDocument;
            if (profile === 'roleplayth' && doc?.URL === 'about:blank') return;
            if (profile === 'roleplayth' && doc && !doc.querySelector('[data-preview-content]')) {
                // Keep a real HTTP document URL so nested players receive a Referer.
                // document.write also preserves the forum's limited-quirks DOCTYPE.
                doc.open();
                doc.write(previewDocument);
                doc.close();
            }
            updatePreviewHtml();
            if (profile === 'hogthai') {
                contentObserver?.disconnect();
                contentObserver = new ResizeObserver(() => updateSizingRef.current());
                const post = iframe.contentDocument?.querySelector('[data-preview-content]');
                if (post) contentObserver.observe(post);
            }
        };
        iframe.addEventListener('load', handleIframeLoad);
        handleIframeLoad();
        return () => {
            iframe.removeEventListener('load', handleIframeLoad);
            contentObserver?.disconnect();
        };
    }, [scripted]);
    useEffect(() => {
        latestHtmlRef.current = html;
        updatePreviewHtml();
    }, [html]);

    useEffect(() => {
        const panel = containerRef.current;
        const iframe = iframeRef.current;
        if (!panel || !iframe) return;
        const nextZoom = createPreviewZoom();
        const zoomBy = (ratio: number, anchorY?: number, fine = false, scrollTop?: number) => {
            const next = nextZoom(ratio, fine);
            const doc = iframe.contentDocument;
            const scroller = doc?.scrollingElement;
            const frameScale = iframe.offsetWidth > 0
                ? iframe.getBoundingClientRect().width / iframe.offsetWidth : 1;
            const localY = Number.isFinite(anchorY) ? anchorY! : iframe.clientHeight / 2;
            zoomAnchorRef.current = {
                contentY: (scrollTop ?? scroller?.scrollTop ?? 0) + localY,
                screenY: localY * frameScale,
                horizontal: panel.scrollLeft + panel.clientWidth / 2,
                width: panel.firstElementChild?.getBoundingClientRect().width ?? 0,
                zoom: next,
            };
            setZoom(next);
        };
        const unbindPanel = bindPreviewZoom(panel, (ratio, _anchor, fine) => zoomBy(ratio, undefined, fine));
        let unbindDocument: (() => void) | undefined;
        const bindDocument = () => {
            unbindDocument?.();
            if (iframe.contentDocument) {
                unbindDocument = bindPreviewZoom(iframe.contentDocument, zoomBy, deltaX => {
                    if (panel.scrollWidth <= panel.clientWidth) return false;
                    panel.scrollLeft += deltaX;
                    return true;
                }, () => iframe.offsetWidth > 0
                    ? iframe.getBoundingClientRect().width / iframe.offsetWidth : 1);
            }
        };
        iframe.addEventListener('load', bindDocument);
        const handleScriptMessage = (event: MessageEvent) => {
            if (!scripted || event.source !== iframe.contentWindow || event.origin !== 'null') return;
            const data = event.data;
            if (data?.type === 'preview-bounds' && profile === 'hogthai'
                && Number.isFinite(data.width) && data.width >= 0
                && (data.center === null || Number.isFinite(data.center))) {
                scriptBounds.current = { width: data.width, center: data.center };
                updateSizingRef.current();
            }
            if (data?.type === 'preview-zoom' && Number.isFinite(data.anchorY) && Number.isFinite(data.scrollTop)) {
                zoomBy(data.ratio, data.anchorY, data.fine === true, data.scrollTop);
            }
            if (data?.type === 'preview-pan' && Number.isFinite(data.deltaX)) panel.scrollLeft += data.deltaX;
        };
        if (scripted) window.addEventListener('message', handleScriptMessage);
        bindDocument();
        return () => {
            unbindPanel();
            unbindDocument?.();
            iframe.removeEventListener('load', bindDocument);
            if (scripted) window.removeEventListener('message', handleScriptMessage);
        };
    }, [scripted, profile]);

    useEffect(() => {
        if (!scripted) return;
        const ready = (event: MessageEvent) => {
            if (event.origin === 'null' && event.source === iframeRef.current?.contentWindow
                && event.data?.type === 'preview-ready') sendScriptLayout();
        };
        window.addEventListener('message', ready);
        sendScriptLayout();
        return () => window.removeEventListener('message', ready);
    }, [scripted, viewportWidth, postBodyWidth, visibleWidth, scale, zoom]);

    useLayoutEffect(() => {
        const anchor = zoomAnchorRef.current;
        const iframe = iframeRef.current;
        const panel = containerRef.current;
        if (!anchor || !iframe || !panel || anchor.zoom !== zoom) return;
        const scroller = iframe.contentDocument?.scrollingElement;
        const nextScale = scale * zoom;
        const top = Math.max(0, anchor.contentY - anchor.screenY / nextScale);
        if (scroller) scroller.scrollTop = top;
        if (scripted) iframe.contentWindow?.postMessage({ type: 'preview-scroll', top }, '*');
        // Keep the horizontal centre in view instead of jumping to the left edge.
        const width = panel.firstElementChild?.getBoundingClientRect().width ?? 0;
        if (anchor.width > 0) panel.scrollLeft = zoom === 1 ? 0
            : Math.max(0, anchor.horizontal * width / anchor.width - panel.clientWidth / 2);
        zoomAnchorRef.current = null;
    }, [zoom, scale]);

    // Match RoleplayTH's limited-quirks mode: HTML5 standards mode changes
    // inline icon line boxes and can expand aspect-ratio badges beyond squares.
    const doctype = profile === 'roleplayth'
        ? '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">'
        : '<!DOCTYPE html>';
    const styles = profile === 'hogthai' ? `<style>
        html { margin:0; padding:0; width:var(--preview-layout-width,1440px); overflow-x:visible; }
        body { margin:0; padding:0; width:100%; overflow-x:visible; }
        body { background:#121212; color:#FFFFCC; font-family:Verdana,Tahoma,Arial,'Trebuchet MS',sans-serif,Georgia,Courier,'Times New Roman',serif; font-size:12px; line-height:normal; text-align:center; }
        .preview-post { display:table; width:var(--preview-post-width,760px); margin:0 auto; padding-top:8px; background:#121212; text-align:left; font-size:13px; line-height:135%; }
        .preview-post-cell { display:table-cell; padding:5px; }
        .postcolor { font-size:13px; line-height:160%; margin-top:8px; margin-left:8px; }
        #dohtml_span { display:block; }
        ::-webkit-scrollbar { display:none; }
    </style>` : `
        <link rel="stylesheet" href="https://cdn-uicons.flaticon.com/uicons-bold-rounded/css/uicons-bold-rounded.css">
        <link rel="stylesheet" href="https://cdn-uicons.flaticon.com/2.4.0/uicons-solid-rounded/css/uicons-solid-rounded.css">
        <link rel="stylesheet" href="https://cdn-uicons.flaticon.com/uicons-regular-rounded/css/uicons-regular-rounded.css">
        <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&family=Noto+Sans+Thai:wght@100..900&family=Sarabun:ital,wght@0,400;0,700;1,400;1,700&display=swap');
            
            html,
            body {
                width: 100%;
                min-width: 100%;
                margin: 0;
            }

            html { overflow-y: auto; overflow-x: hidden; }

            body { 
                background: #131313;
                color: #fff; 
                padding: 20px 0; 
                font-family: 'Inter', 'Noto Sans Thai', sans-serif;
                line-height: 1.4;
                box-sizing: border-box;
            }

            .post_body { 
                width: var(--preview-post-width, 605px);
                padding: 12px 0; 
                line-height: 1.8; 
                overflow: hidden;
                font-size: 17px; 
                word-break: break-word;
                margin: 0 auto;
            }

            .scaleimages img { max-width: 100%; }
            img {
                border: none;
                vertical-align: middle;
            }

            hr { color: #fff; background-color: #303030; height: 1px; border: 0px; }
            a { color: rgb(43, 120, 255); text-decoration: none; transition: .3s; }
            a:hover { text-decoration: none; }
            .codeblock {
                color: rgb(255, 255, 255);
                font-size: 12px;
                background: rgb(32, 32, 32);
                margin: 10px 0;
                padding: 20px;
                border-radius: 6px !important;
            }
            .codeblock .title { display: none; }
            [dir="ltr" i] { unicode-bidi: isolate; }
            .codeblock code {
                height: auto;
                max-height: 200px;
                font-size: 13px;
                font-style: italic;
                text-align: justify;
                word-break: break-all;
            }
            blockquote {
                color: rgb(255, 255, 255);
                background: rgb(32, 32, 32);
                margin: 10px 0;
                padding: 20px;
                border-left: 6px solid rgb(79, 79, 79);
                border-radius: 6px !important;
            }

            .paper,
            .bpaper {
                max-width: 1200px;
                font-family: 'Sarabun', sans-serif;
                box-sizing: border-box;
                margin: auto;
                padding: 100px;
                text-shadow: none;
                font-style: normal;
                line-height: 1.8;
                font-size: 17px;
                text-align: justify;
                border-radius: 5px;
            }
            .paper {
                background: #f0f0f0;
                color: #000;
            }
            .bpaper {
                background: #0d0d0d;
                color: #f0f0f0;
            }

            .hidden-content-title {
                margin-top: 10px;
                font-size: 22px;
                color: red;
                text-align: center;
            }
            .hidden-content-body {
                background: #000;
                padding: 15px;
                border-radius: 6px;
                color: white;
            }

            ::-webkit-scrollbar { display: none; }
        </style>
    `;

    const previewDocument = `${doctype}<html><head><meta name="viewport" content="width=device-width, initial-scale=1">${styles}</head><body>${profile === 'hogthai' ? '<div class="preview-post"><div class="preview-post-cell"><div class="postcolor" data-preview-content></div></div></div>' : '<div class="post_body scaleimages" data-preview-content></div>'}</body></html>`;
    const scriptDocument = scripted ? previewDocument
        .replace('</head>', () => `<script>(${connectScriptPreview.toString()})(${bindPreviewZoom.toString()});</script></head>`)
        .replace('data-preview-content></div>', () => `data-preview-content>${html}</div>`) : undefined;

    const cropOffset = profile === 'hogthai' && contentCenter !== null
        ? contentCenter - visibleWidth / 2
        : Math.max(0, (viewportWidth - visibleWidth) / 2) + (profile === 'hogthai' ? 8 : 0);
    const displayScale = scale * zoom;
    const scaledWidth = visibleWidth * displayScale;
    // The iframe itself must include overflowing fixed-width templates. Keeping
    // its CSS layout width separate prevents expansion from changing centering.
    const renderWidth = profile === 'hogthai'
        ? Math.max(viewportWidth, cropOffset + visibleWidth)
        : viewportWidth;
    const displayHeight = iframeHeight / zoom;
    const scaledHeight = displayHeight * displayScale;

    return (
        <div className="relative w-full h-full min-h-0 flex-1 overflow-hidden">
            <div ref={containerRef} className="w-full h-full min-h-0 overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div 
                style={{
                    width: `${scaledWidth}px`,
                    height: `${scaledHeight}px`,
                    margin: '0 auto',
                    position: 'relative',
                    overflow: 'hidden',
                }}
            >
                <iframe
                    key={scripted ? 'scripted' : 'static'}
                    title="Live preview"
                    ref={iframeRef}
                    onLoad={scripted ? sendScriptLayout : undefined}
                    src={!scripted && profile === 'roleplayth' ? '/preview/roleplayth' : undefined}
                    sandbox={scripted ? 'allow-scripts allow-popups allow-popups-to-escape-sandbox' : undefined}
                    referrerPolicy="strict-origin-when-cross-origin"
                    srcDoc={scripted ? scriptDocument : profile === 'hogthai' ? previewDocument : undefined}
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: profile === 'hogthai' ? `-${cropOffset * displayScale}px` : '50%',
                        width: `${renderWidth}px`,
                        minWidth: profile === 'hogthai' ? undefined : '980px',
                        height: `${displayHeight}px`,
                        border: 'none',
                        display: 'block',
                        transform: profile === 'hogthai' ? `scale(${displayScale})` : `scale(${displayScale}) translateX(-50%)`,
                        transformOrigin: 'top left',
                    }}
                />
            </div>
            </div>
            {zoom === 1 && <span
                className="pointer-events-none absolute right-2 top-2 z-10 bg-(--primary)/20 px-2 py-1 text-[11px] tabular-nums text-(--primary) animate-[preview-normal-hint_1.4s_ease-out_forwards]"
                aria-label="ซูมพรีวิว 100 เปอร์เซ็นต์ ขนาดปกติ"
            >
                100%
            </span>}
        </div>
    );
}
