import { getFontEmbedCSS, toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';

export type MemoPdfLayout = 'a4_four' | 'a4_two' | 'a4_one' | 'pos80' | 'pos58';

interface LayoutSpec {
  orientation: 'portrait' | 'landscape';
  pageSizeCss: string;
  marginMm: number;
  captureWidthPx: number;
  /** Fixed sheet height (in px at 96dpi) for exact multi-up A4 sheets so preview, print & PDF share identical proportions. */
  captureHeightPx?: number;
}

/**
 * Physical page specs (96 CSS px = 25.4 mm):
 * - a4_four: A4 landscape = 297mm x 210mm, 6mm margin -> 285mm x 198mm printable -> use 284mm x 197mm (1mm buffer prevents blank overflow page)
 * - a4_two: A4 portrait = 210mm x 297mm, 6mm margin -> 198mm x 285mm printable -> use 198mm x 284mm (1mm buffer)
 * - a4_one: A4 portrait = 210mm x 297mm, 10mm margin -> 190mm x 277mm printable (single memo modal)
 * - pos80: 80mm roll, 2mm margin -> 76mm printable width
 * - pos58: 58mm roll, 1.5mm margin -> 55mm printable width
 */
export const MEMO_LAYOUT_SPECS: Record<MemoPdfLayout, LayoutSpec> = {
  a4_four: {
    orientation: 'landscape',
    pageSizeCss: '297mm 210mm',
    marginMm: 6,
    captureWidthPx: 1073,
    captureHeightPx: 745,
  },
  a4_two: {
    orientation: 'portrait',
    pageSizeCss: '210mm 297mm',
    marginMm: 6,
    captureWidthPx: 748,
    captureHeightPx: 1073,
  },
  a4_one: {
    orientation: 'portrait',
    pageSizeCss: '210mm 297mm',
    marginMm: 10,
    captureWidthPx: 718,
  },
  pos80: {
    orientation: 'portrait',
    pageSizeCss: '80mm auto',
    marginMm: 2,
    captureWidthPx: 287,
  },
  pos58: {
    orientation: 'portrait',
    pageSizeCss: '58mm auto',
    marginMm: 1.5,
    captureWidthPx: 208,
  },
};

const DYNAMIC_PAGE_STYLE_ID = 'netbill-dynamic-page-style';

/**
 * Injects an unnamed global @page rule matching the active memo layout.
 * Browsers reliably honor the unnamed @page rule (both button click and Ctrl+P),
 * avoiding named-page blank-sheet bugs and Letter/A4 margin mismatches.
 */
export function applyDynamicPrintPageStyle(layout: MemoPdfLayout): void {
  const spec = MEMO_LAYOUT_SPECS[layout];
  let styleEl = document.getElementById(DYNAMIC_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = DYNAMIC_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${spec.pageSizeCss}; margin: ${spec.marginMm}mm; }`;
}

export function clearDynamicPrintPageStyle(): void {
  const styleEl = document.getElementById(DYNAMIC_PAGE_STYLE_ID);
  if (styleEl) {
    styleEl.remove();
  }
}

let cachedFontEmbedCSS: string | null = null;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function yieldTask(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Immediately frees the underlying CPU/GPU bitmap of an off-screen canvas. */
function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

async function resolveFontEmbedCSS(sampleNode: HTMLElement): Promise<string | undefined> {
  if (cachedFontEmbedCSS !== null) {
    return cachedFontEmbedCSS || undefined;
  }

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    const css = await getFontEmbedCSS(sampleNode, {
      preferredFontFormat: 'woff2',
    });
    cachedFontEmbedCSS = css || '';
    return css || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Renders an exact-size off-screen clone of the memo sheet so PDF output
 * always matches the desktop preview and physical print page dimensions.
 */
async function captureNodeAtCanonicalSize(
  sourceNode: HTMLElement,
  spec: LayoutSpec,
  pixelRatio: number,
  fontEmbedCSS: string | undefined
): Promise<HTMLCanvasElement> {
  const host = document.createElement('div');
  host.setAttribute('data-memo-pdf-host', 'true');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${spec.captureWidthPx}px`;
  if (spec.captureHeightPx) {
    host.style.height = `${spec.captureHeightPx}px`;
  }
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.background = '#ffffff';
  host.style.color = '#0f172a';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.style.overflow = 'visible';

  const clone = sourceNode.cloneNode(true) as HTMLElement;
  clone.style.width = `${spec.captureWidthPx}px`;
  clone.style.maxWidth = `${spec.captureWidthPx}px`;
  if (spec.captureHeightPx) {
    clone.style.height = `${spec.captureHeightPx}px`;
    clone.style.minHeight = `${spec.captureHeightPx}px`;
  }
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.boxSizing = 'border-box';
  clone.style.backgroundColor = '#ffffff';
  clone.style.color = '#0f172a';
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.aspectRatio = 'auto';

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await nextFrame();
    const rect = clone.getBoundingClientRect();
    const width = Math.max(1, Math.ceil(rect.width || spec.captureWidthPx));
    const height = Math.max(
      1,
      Math.ceil(spec.captureHeightPx ? Math.max(spec.captureHeightPx, clone.scrollHeight) : rect.height || clone.scrollHeight)
    );

    const baseOpts = {
      backgroundColor: '#ffffff',
      pixelRatio,
      width,
      height,
      skipAutoScale: true,
      style: {
        margin: '0',
        padding: '0',
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
      },
    };

    try {
      return await toCanvas(clone, {
        ...baseOpts,
        ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
      });
    } catch {
      return await toCanvas(clone, {
        ...baseOpts,
        skipFonts: true,
      });
    }
  } finally {
    clone.innerHTML = '';
    document.body.removeChild(host);
  }
}

export async function exportMemoNodesToPdf(options: {
  nodes: HTMLElement[];
  layout: MemoPdfLayout;
  fileName: string;
  onProgress?: (current: number, total: number) => void;
}): Promise<void> {
  const { nodes, layout, fileName, onProgress } = options;
  if (nodes.length === 0) return;

  const spec = MEMO_LAYOUT_SPECS[layout];
  const isVeryLargeBatch = nodes.length > 80;
  const isLargeBatch = nodes.length > 10;
  const pixelRatio = isVeryLargeBatch ? 1.25 : nodes.length > 25 ? 1.5 : 2;
  const imageFormat = isLargeBatch ? 'JPEG' : 'PNG';
  const imageMime = imageFormat === 'JPEG' ? 'image/jpeg' : 'image/png';
  const imageQuality = isLargeBatch ? (isVeryLargeBatch ? 0.85 : 0.88) : undefined;

  const fontEmbedCSS = await resolveFontEmbedCSS(nodes[0]);
  let pdf: jsPDF | null = null;

  onProgress?.(0, nodes.length);

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    const canvas = await captureNodeAtCanonicalSize(node, spec, pixelRatio, fontEmbedCSS);
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    let imgData = '';

    try {
      imgData = canvas.toDataURL(imageMime, imageQuality);
    } finally {
      releaseCanvas(canvas);
    }

    if (layout === 'pos80' || layout === 'pos58') {
      const pageWidthMm = layout === 'pos58' ? 58 : 80;
      const contentWidthMm = pageWidthMm - spec.marginMm * 2;
      const contentHeightMm = (canvasHeight / Math.max(1, canvasWidth)) * contentWidthMm;
      const pageHeightMm = Math.max(layout === 'pos58' ? 70 : 90, contentHeightMm + spec.marginMm * 2);
      const orientation = pageHeightMm >= pageWidthMm ? 'portrait' : 'landscape';

      if (!pdf) {
        pdf = new jsPDF({
          orientation,
          unit: 'mm',
          format: [pageWidthMm, pageHeightMm],
        });
      } else {
        pdf.addPage([pageWidthMm, pageHeightMm], orientation);
      }

      pdf.addImage(
        imgData,
        imageFormat,
        spec.marginMm,
        spec.marginMm,
        contentWidthMm,
        contentHeightMm,
        undefined,
        'FAST'
      );
    } else {
      if (!pdf) {
        pdf = new jsPDF({
          orientation: spec.orientation,
          unit: 'mm',
          format: 'a4',
        });
      } else {
        pdf.addPage('a4', spec.orientation);
      }

      const pageWidthMm = pdf.internal.pageSize.getWidth();
      const pageHeightMm = pdf.internal.pageSize.getHeight();
      const printableWidthMm = pageWidthMm - spec.marginMm * 2;
      const printableHeightMm = pageHeightMm - spec.marginMm * 2;
      const naturalHeightMm = (canvasHeight / Math.max(1, canvasWidth)) * printableWidthMm;

      let drawWidthMm = printableWidthMm;
      let drawHeightMm = naturalHeightMm;
      if (drawHeightMm > printableHeightMm) {
        const scale = printableHeightMm / drawHeightMm;
        drawWidthMm *= scale;
        drawHeightMm = printableHeightMm;
      }

      const offsetX = spec.marginMm + (printableWidthMm - drawWidthMm) / 2;
      pdf.addImage(
        imgData,
        imageFormat,
        offsetX,
        spec.marginMm,
        drawWidthMm,
        drawHeightMm,
        undefined,
        'FAST'
      );
    }

    imgData = '';
    onProgress?.(i + 1, nodes.length);
    await yieldTask((i + 1) % 10 === 0 ? 16 : 0);
  }

  if (pdf) {
    pdf.save(fileName);
    pdf = null;
  }
}

export function getLayoutPreviewWidthClass(layout: MemoPdfLayout): string {
  switch (layout) {
    case 'pos58':
      return 'max-w-[208px]';
    case 'pos80':
      return 'max-w-[287px]';
    case 'a4_four':
      return 'max-w-[1073px]';
    case 'a4_two':
      return 'max-w-[748px]';
    case 'a4_one':
      return 'max-w-[718px]';
  }
}
