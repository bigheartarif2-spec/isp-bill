import { getFontEmbedCSS, toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';

export type MemoPdfLayout = 'a4_four' | 'a4_two' | 'a4_one' | 'pos80';

const LAYOUT_CONFIG: Record<
  MemoPdfLayout,
  { captureWidthPx: number; marginMm: number }
> = {
  a4_four: { captureWidthPx: 794, marginMm: 6 },
  a4_two: { captureWidthPx: 734, marginMm: 8 },
  a4_one: { captureWidthPx: 700, marginMm: 12 },
  pos80: { captureWidthPx: 302, marginMm: 2 },
};

let cachedFontEmbedCSS: string | null = null;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function yieldTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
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
    // Do not poison cache permanently on transient network issues
    return undefined;
  }
}

/**
 * Renders an exact-width off-screen clone of the memo sheet so PDF output
 * always matches the desktop preview regardless of viewport width, scroll
 * position, or active UI theme (including Midnight Dark).
 */
async function captureNodeAtCanonicalWidth(
  sourceNode: HTMLElement,
  targetWidthPx: number,
  pixelRatio: number,
  fontEmbedCSS: string | undefined
): Promise<HTMLCanvasElement> {
  const host = document.createElement('div');
  host.setAttribute('data-memo-pdf-host', 'true');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${targetWidthPx}px`;
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.background = '#ffffff';
  host.style.color = '#0f172a';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.style.overflow = 'visible';

  const clone = sourceNode.cloneNode(true) as HTMLElement;
  clone.style.width = `${targetWidthPx}px`;
  clone.style.maxWidth = `${targetWidthPx}px`;
  clone.style.margin = '0';
  clone.style.boxSizing = 'border-box';
  clone.style.backgroundColor = '#ffffff';
  clone.style.color = '#0f172a';
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await nextFrame();
    const rect = clone.getBoundingClientRect();
    const width = Math.max(1, Math.ceil(rect.width || targetWidthPx));
    const height = Math.max(1, Math.ceil(rect.height || clone.scrollHeight));

    const baseOpts = {
      backgroundColor: '#ffffff',
      pixelRatio,
      width,
      height,
      skipAutoScale: true,
      style: {
        margin: '0',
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
      // Fallback without embedding font CSS (still uses loaded browser fonts where allowed)
      return await toCanvas(clone, {
        ...baseOpts,
        skipFonts: true,
      });
    }
  } finally {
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

  const { captureWidthPx, marginMm } = LAYOUT_CONFIG[layout];
  const isLargeBatch = nodes.length > 25;
  const pixelRatio = isLargeBatch ? 1.5 : 2;
  const imageFormat = isLargeBatch ? 'JPEG' : 'PNG';
  const imageMime = imageFormat === 'JPEG' ? 'image/jpeg' : 'image/png';
  const imageQuality = imageFormat === 'JPEG' ? 0.94 : undefined;

  const fontEmbedCSS = await resolveFontEmbedCSS(nodes[0]);
  let pdf: jsPDF | null = null;

  onProgress?.(0, nodes.length);

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    const canvas = await captureNodeAtCanonicalWidth(
      node,
      captureWidthPx,
      pixelRatio,
      fontEmbedCSS
    );
    const imgData = canvas.toDataURL(imageMime, imageQuality);

    if (layout === 'pos80') {
      const pageWidthMm = 80;
      const contentWidthMm = pageWidthMm - marginMm * 2;
      const contentHeightMm = (canvas.height / canvas.width) * contentWidthMm;
      const pageHeightMm = Math.max(90, contentHeightMm + marginMm * 2);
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

      pdf.addImage(imgData, imageFormat, marginMm, marginMm, contentWidthMm, contentHeightMm);
    } else {
      if (!pdf) {
        pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
      } else {
        pdf.addPage('a4', 'portrait');
      }

      const pageWidthMm = pdf.internal.pageSize.getWidth();
      const pageHeightMm = pdf.internal.pageSize.getHeight();
      const printableWidthMm = pageWidthMm - marginMm * 2;
      const printableHeightMm = pageHeightMm - marginMm * 2;
      const naturalHeightMm = (canvas.height / canvas.width) * printableWidthMm;

      let drawWidthMm = printableWidthMm;
      let drawHeightMm = naturalHeightMm;
      if (drawHeightMm > printableHeightMm) {
        const scale = printableHeightMm / drawHeightMm;
        drawWidthMm *= scale;
        drawHeightMm = printableHeightMm;
      }

      const offsetX = marginMm + (printableWidthMm - drawWidthMm) / 2;
      pdf.addImage(imgData, imageFormat, offsetX, marginMm, drawWidthMm, drawHeightMm);
    }

    onProgress?.(i + 1, nodes.length);
    await yieldTask();
  }

  if (pdf) {
    pdf.save(fileName);
  }
}

export function getLayoutPreviewWidthClass(layout: MemoPdfLayout): string {
  switch (layout) {
    case 'pos80':
      return 'max-w-[302px]';
    case 'a4_four':
      return 'max-w-[794px]';
    case 'a4_two':
      return 'max-w-[734px]';
    case 'a4_one':
      return 'max-w-[700px]';
  }
}
