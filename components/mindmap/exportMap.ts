import { getNodesBounds, getViewportForBounds, type Node } from "@xyflow/react";

export type ExportFormat = "png" | "svg" | "pdf";

/**
 * Save the whole map (not just what is on screen) as PNG, SVG or PDF.
 * html-to-image and jsPDF are only downloaded when someone exports.
 */
export async function exportMap(format: ExportFormat, nodes: Node[], container: HTMLElement, background: string, fileName: string) {
  const viewportEl = container.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewportEl || !nodes.length) throw new Error("There is nothing to export yet.");
  const bounds = getNodesBounds(nodes);
  const pad = 40;
  const scale = format === "svg" ? 1 : Math.min(2, 4000 / Math.max(bounds.width, bounds.height));
  const width = Math.round((bounds.width + pad * 2) * scale);
  const height = Math.round((bounds.height + pad * 2) * scale);
  const viewport = getViewportForBounds(bounds, width, height, 0.05, 4, `${pad * scale}px`);
  const options = {
    backgroundColor: background,
    width,
    height,
    pixelRatio: 1,
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` },
    // Skip the hidden connection points and editing controls.
    filter: (el: HTMLElement) => !(el.classList?.contains("mm-handle") || el.classList?.contains("mm-knob-open")),
  };
  const { toPng, toSvg } = await import("html-to-image");
  const base = fileName.replace(/[^\w .-]+/g, "_").slice(0, 80) || "mind map";

  if (format === "svg") {
    download(await toSvg(viewportEl, options), `${base}.svg`);
    return;
  }
  const png = await toPng(viewportEl, options);
  if (format === "png") {
    download(png, `${base}.png`);
    return;
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: width >= height ? "landscape" : "portrait", unit: "px", format: [width, height], hotfixes: ["px_scaling"] });
  // "FAST" compresses the embedded image; without it a large map makes a PDF of 10+ MB.
  pdf.addImage(png, "PNG", 0, 0, width, height, undefined, "FAST");
  pdf.save(`${base}.pdf`);
}

function download(dataUrl: string, name: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
