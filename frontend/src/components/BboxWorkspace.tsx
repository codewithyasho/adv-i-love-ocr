import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { redactDocumentBlob, scrapePageFields, smartExtractPage } from "../api";
import type { FieldItem, OcrPage, OcrResponse } from "../types";
import {
  copyTextSafe,
  FIELD_PALETTE,
  fileStem,
  hexToRgba,
  triggerBlobDownload,
} from "../utils";

interface BboxWorkspaceProps {
  doc: OcrResponse;
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}

const PRESETS = [
  { key: "invoice_no", label: "Invoice No" },
  { key: "date", label: "Date" },
  { key: "gstin", label: "GSTIN" },
  { key: "vendor", label: "Vendor" },
  { key: "total_amount", label: "Total" },
];

const TEMPLATE_KEY = "iloveocr_field_template";

export function BboxWorkspace({ doc, onToast, onError }: BboxWorkspaceProps) {
  const [pageIdx, setPageIdx] = useState(0);
  const [mode, setMode] = useState<"draw" | "inspect">("draw");
  const [showDetected, setShowDetected] = useState(true);
  const [nextFieldName, setNextFieldName] = useState("invoice_no");
  const [fields, setFields] = useState<FieldItem[]>([]);
  const [selectedDetected, setSelectedDetected] = useState<{
    text: string;
    bbox: [number, number, number, number];
    confidence: number | null;
    idx: number;
    isQr?: boolean;
  } | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState(-1);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [scraping, setScraping] = useState(false);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [redacting, setRedacting] = useState(false);
  const [annotatedPreview, setAnnotatedPreview] = useState<{
    url: string;
    filename: string;
  } | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragCurrentRef = useRef<{ x: number; y: number } | null>(null);

  const currentPage: OcrPage | null = doc.pages?.[pageIdx] ?? null;

  // Reset state when a new document arrives
  useEffect(() => {
    setPageIdx(0);
    setFields([]);
    setSelectedDetected(null);
    setHoveredIdx(-1);
    setAnnotatedPreview(null);
  }, [doc]);

  // Clear per-page transient UI on page switch
  useEffect(() => {
    setSelectedDetected(null);
    setHoveredIdx(-1);
    setAnnotatedPreview(null);
  }, [pageIdx]);

  const drawOverlay = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !currentPage) return;

    const w = img.clientWidth;
    const h = img.clientHeight;
    if (!w || !h) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (showDetected && Array.isArray(currentPage.elements)) {
      currentPage.elements.forEach((el, idx) => {
        const [nx0, ny0, nx1, ny1] = el.bbox;
        const x = nx0 * w;
        const y = ny0 * h;
        const bw = Math.max((nx1 - nx0) * w, 2);
        const bh = Math.max((ny1 - ny0) * h, 2);
        const isHovered = idx === hoveredIdx;
        const isSelected = selectedDetected && !selectedDetected.isQr && selectedDetected.idx === idx;

        ctx.fillStyle = isSelected
          ? "rgba(15, 157, 88, 0.28)"
          : isHovered
          ? "rgba(15, 157, 88, 0.18)"
          : "rgba(15, 157, 88, 0.08)";
        ctx.fillRect(x, y, bw, bh);

        ctx.strokeStyle = isSelected || isHovered ? "#0B7A43" : "rgba(15, 157, 88, 0.68)";
        ctx.lineWidth = isSelected || isHovered ? 2 : 1;
        ctx.strokeRect(x, y, bw, bh);
      });
    }

    if (showDetected && Array.isArray(currentPage.qr_codes)) {
      currentPage.qr_codes.forEach((qr) => {
        const [nx0, ny0, nx1, ny1] = qr.bbox;
        const x = nx0 * w;
        const y = ny0 * h;
        const bw = Math.max((nx1 - nx0) * w, 8);
        const bh = Math.max((ny1 - ny0) * h, 8);
        ctx.fillStyle = "rgba(147, 51, 234, 0.14)";
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeStyle = "#9333EA";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, bw, bh);
        ctx.fillStyle = "#9333EA";
        ctx.fillRect(x, Math.max(0, y - 16), 28, 16);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 10px Inter, sans-serif";
        ctx.fillText("QR", x + 5, Math.max(0, y - 16) + 11.5);
      });
    }

    fields
      .filter((f) => f.page === currentPage.page)
      .forEach((f) => {
        const [nx0, ny0, nx1, ny1] = f.bbox;
        const x = nx0 * w;
        const y = ny0 * h;
        const bw = Math.max((nx1 - nx0) * w, 4);
        const bh = Math.max((ny1 - ny0) * h, 4);

        ctx.fillStyle = hexToRgba(f.color, 0.14);
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(x, y, bw, bh);

        ctx.font = "600 11px Inter, sans-serif";
        const tw = ctx.measureText(f.name).width;
        const pillW = tw + 12;
        const pillH = 18;
        const py = y - pillH >= 0 ? y - pillH : y;

        ctx.fillStyle = f.color;
        ctx.fillRect(x, py, pillW, pillH);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(f.name, x + 6, py + 12.5);
      });

    if (dragStartRef.current && dragCurrentRef.current) {
      const x0 = Math.min(dragStartRef.current.x, dragCurrentRef.current.x) * w;
      const y0 = Math.min(dragStartRef.current.y, dragCurrentRef.current.y) * h;
      const bw = Math.abs(dragCurrentRef.current.x - dragStartRef.current.x) * w;
      const bh = Math.abs(dragCurrentRef.current.y - dragStartRef.current.y) * h;

      ctx.fillStyle = "rgba(229, 50, 45, 0.16)";
      ctx.fillRect(x0, y0, bw, bh);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "#E5322D";
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, bw, bh);
      ctx.setLineDash([]);
    }
  }, [currentPage, fields, hoveredIdx, selectedDetected, showDetected]);

  useEffect(() => {
    drawOverlay();
  }, [drawOverlay]);

  useEffect(() => {
    const onResize = () => drawOverlay();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [drawOverlay]);

  const getNormPoint = (evt: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (evt.clientX - rect.left) / Math.max(rect.width, 1))),
      y: Math.max(0, Math.min(1, (evt.clientY - rect.top) / Math.max(rect.height, 1))),
    };
  };

  const findDetectedAt = (pt: { x: number; y: number }) => {
    if (!currentPage?.elements) return -1;
    for (let i = currentPage.elements.length - 1; i >= 0; i -= 1) {
      const [x0, y0, x1, y1] = currentPage.elements[i].bbox;
      if (pt.x >= x0 && pt.x <= x1 && pt.y >= y0 && pt.y <= y1) return i;
    }
    return -1;
  };

  const findQrAt = (pt: { x: number; y: number }) => {
    if (!currentPage?.qr_codes) return null;
    return (
      currentPage.qr_codes.find((qr) => {
        const [x0, y0, x1, y1] = qr.bbox;
        return pt.x >= x0 && pt.x <= x1 && pt.y >= y0 && pt.y <= y1;
      }) ?? null
    );
  };

  const makeUniqueField = (
    baseName: string,
    pageNo: number,
    bbox: [number, number, number, number],
    existingList: FieldItem[],
    text = "",
    confidence: number | null = null
  ): FieldItem => {
    const used = new Set(existingList.filter((f) => f.page === pageNo).map((f) => f.name));
    let finalName = baseName;
    if (used.has(finalName)) {
      let n = 2;
      while (used.has(`${baseName}_${n}`)) n += 1;
      finalName = `${baseName}_${n}`;
    }
    return {
      id: `field-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: finalName,
      page: pageNo,
      bbox: bbox.map((v) => Number(v.toFixed(5))) as [number, number, number, number],
      color: FIELD_PALETTE[existingList.length % FIELD_PALETTE.length],
      text,
      confidence,
      method: text ? "detected" : "pending",
    };
  };

  const runScrape = async (targetList: FieldItem[]) => {
    if (!targetList.length) {
      onToast("Draw or add at least one field first.");
      return;
    }
    setScraping(true);
    try {
      const grouped = new Map<number, FieldItem[]>();
      targetList.forEach((f) => {
        const arr = grouped.get(f.page) || [];
        arr.push(f);
        grouped.set(f.page, arr);
      });

      const updates = new Map<string, { text: string; confidence: number | null; method: string }>();
      for (const [pageNo, group] of grouped.entries()) {
        const pObj = doc.pages.find((p) => p.page === pageNo);
        if (!pObj) continue;
        const scraped = await scrapePageFields(pObj, group);
        scraped.forEach((item) => {
          updates.set(item.id, {
            text: item.text || "",
            confidence: item.confidence,
            method: item.method,
          });
        });
      }

      const nextFields = targetList.map((f) => {
        const u = updates.get(f.id);
        return u ? { ...f, ...u } : f;
      });
      setFields(nextFields);
      renderAnnotatedPreview(false, nextFields);
      onToast(`Scraped ${updates.size} field(s)`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to scrape fields.");
    } finally {
      setScraping(false);
    }
  };

  const renderAnnotatedPreview = (triggerDownload: boolean, fieldSource = fields) => {
    const img = imgRef.current;
    if (!currentPage || !img || !img.naturalWidth) return;

    const offscreen = document.createElement("canvas");
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, w, h);

    if (showDetected && Array.isArray(currentPage.elements)) {
      currentPage.elements.forEach((el) => {
        const [nx0, ny0, nx1, ny1] = el.bbox;
        ctx.fillStyle = "rgba(15, 157, 88, 0.08)";
        ctx.fillRect(nx0 * w, ny0 * h, (nx1 - nx0) * w, (ny1 - ny0) * h);
        ctx.strokeStyle = "rgba(15, 157, 88, 0.65)";
        ctx.lineWidth = Math.max(1, Math.round(w / 700));
        ctx.strokeRect(nx0 * w, ny0 * h, (nx1 - nx0) * w, (ny1 - ny0) * h);
      });
    }

    const fontSize = Math.max(13, Math.round(w / 68));
    ctx.font = `700 ${fontSize}px Inter, sans-serif`;

    fieldSource
      .filter((f) => f.page === currentPage.page)
      .forEach((f) => {
        const [nx0, ny0, nx1, ny1] = f.bbox;
        const x = nx0 * w;
        const y = ny0 * h;
        const bw = Math.max((nx1 - nx0) * w, 4);
        const bh = Math.max((ny1 - ny0) * h, 4);

        ctx.fillStyle = hexToRgba(f.color, 0.14);
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = Math.max(2.5, Math.round(w / 360));
        ctx.strokeRect(x, y, bw, bh);

        const previewVal = f.text ? `: ${f.text.replace(/\s+/g, " ").slice(0, 32)}` : "";
        const label = `${f.name}${previewVal}`;
        const tw = ctx.measureText(label).width;
        const pillH = fontSize + 10;
        const pillW = tw + 14;
        const py = y - pillH >= 0 ? y - pillH : y;

        ctx.fillStyle = f.color;
        ctx.fillRect(x, py, pillW, pillH);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(label, x + 7, py + fontSize + 2);
      });

    const dataUrl = offscreen.toDataURL("image/png");
    const outName = `${fileStem(doc.file_name)}_page${currentPage.page}_annotated.png`;
    setAnnotatedPreview({ url: dataUrl, filename: outName });

    if (triggerDownload) {
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = outName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onToast(`Downloaded ${outName}`);
    }
  };

  const onPointerDown = (evt: PointerEvent<HTMLCanvasElement>) => {
    if (!currentPage) return;
    const pt = getNormPoint(evt);

    if (mode === "inspect") {
      const qr = findQrAt(pt);
      if (qr) {
        setSelectedDetected({ text: `[QR] ${qr.data}`, bbox: qr.bbox, confidence: 1.0, idx: -1, isQr: true });
        return;
      }
      const idx = findDetectedAt(pt);
      if (idx >= 0) {
        const el = currentPage.elements[idx];
        setSelectedDetected({ text: el.text, bbox: el.bbox, confidence: el.confidence, idx });
      } else {
        setSelectedDetected(null);
      }
      return;
    }

    evt.currentTarget.setPointerCapture(evt.pointerId);
    dragStartRef.current = pt;
    dragCurrentRef.current = pt;
    drawOverlay();
  };

  const onPointerMove = (evt: PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormPoint(evt);
    setCoords(pt);

    if (mode === "draw" && dragStartRef.current) {
      dragCurrentRef.current = pt;
      drawOverlay();
      return;
    }

    if (showDetected) {
      const idx = findDetectedAt(pt);
      if (idx !== hoveredIdx) setHoveredIdx(idx);
    }
  };

  const onPointerUp = (evt: PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "draw" || !dragStartRef.current || !currentPage) return;
    const pt = getNormPoint(evt);
    const x0 = Math.min(dragStartRef.current.x, pt.x);
    const y0 = Math.min(dragStartRef.current.y, pt.y);
    const x1 = Math.max(dragStartRef.current.x, pt.x);
    const y1 = Math.max(dragStartRef.current.y, pt.y);

    dragStartRef.current = null;
    dragCurrentRef.current = null;

    if (x1 - x0 < 0.012 || y1 - y0 < 0.01) {
      const idx = findDetectedAt(pt);
      if (idx >= 0 && showDetected) {
        const el = currentPage.elements[idx];
        setSelectedDetected({ text: el.text, bbox: el.bbox, confidence: el.confidence, idx });
      }
      drawOverlay();
      return;
    }

    const baseName = nextFieldName.trim() || `field_${fields.length + 1}`;
    const created = makeUniqueField(baseName, currentPage.page, [x0, y0, x1, y1], fields);
    if (nextFieldName === baseName && /^field_\d+$/.test(baseName)) {
      setNextFieldName(`field_${fields.length + 2}`);
    }
    const nextList = [...fields, created];
    setFields(nextList);
    void runScrape(nextList);
  };

  const onPointerCancel = () => {
    if (dragStartRef.current) {
      dragStartRef.current = null;
      dragCurrentRef.current = null;
      drawOverlay();
    }
  };

  const handleAutoDetect = async () => {
    if (!currentPage) return;
    setAutoDetecting(true);
    try {
      const entities = await smartExtractPage(currentPage);
      let nextList = [...fields];
      let added = 0;

      entities.forEach((item) => {
        if (item.bbox && item.bbox.length === 4) {
          nextList.push(
            makeUniqueField(item.name, currentPage.page, item.bbox, nextList, item.value, 1.0)
          );
          added += 1;
        }
      });

      (currentPage.qr_codes || []).forEach((qr, i) => {
        nextList.push(
          makeUniqueField(i === 0 ? "qr_code" : `qr_code_${i + 1}`, currentPage.page, qr.bbox, nextList, qr.data, 1.0)
        );
        added += 1;
      });

      setFields(nextList);
      onToast(
        added > 0
          ? `Auto-detected ${added} field(s) on Page ${currentPage.page}`
          : "No structured entities matched — drag a box on the image."
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Auto-detect failed.");
    } finally {
      setAutoDetecting(false);
    }
  };

  const handleSaveTemplate = () => {
    if (!fields.length) return;
    const pageOnly = currentPage ? fields.filter((f) => f.page === currentPage.page) : fields;
    const tpl = (pageOnly.length ? pageOnly : fields).map((f) => ({ name: f.name, bbox: f.bbox }));
    try {
      localStorage.setItem(TEMPLATE_KEY, JSON.stringify(tpl));
      onToast(`Saved ${tpl.length}-field template`);
    } catch {
      onError("Could not save template to browser storage.");
    }
  };

  const handleApplyTemplate = async () => {
    if (!currentPage) return;
    try {
      const raw = localStorage.getItem(TEMPLATE_KEY);
      const tpl = raw ? JSON.parse(raw) : null;
      if (!Array.isArray(tpl) || !tpl.length) {
        onToast("No saved template yet. Draw boxes and click Save Template first.");
        return;
      }
      let nextList = [...fields];
      tpl.forEach((item: { name?: string; bbox?: [number, number, number, number] }) => {
        if (item?.name && Array.isArray(item.bbox) && item.bbox.length === 4) {
          nextList.push(makeUniqueField(item.name, currentPage.page, item.bbox, nextList));
        }
      });
      setFields(nextList);
      await runScrape(nextList);
    } catch {
      onError("Failed to apply saved template.");
    }
  };

  const handleRedactPdf = async () => {
    setRedacting(true);
    try {
      const { blob, filename } = await redactDocumentBlob(doc, fields);
      triggerBlobDownload(blob, filename);
      onToast(`Downloaded ${filename}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Redaction failed.");
    } finally {
      setRedacting(false);
    }
  };

  const buildFieldsExport = () => ({
    file_name: doc.file_name,
    engine: doc.engine,
    fields: fields.map((f) => ({
      name: f.name,
      page: f.page,
      bbox: f.bbox,
      text: f.text,
      confidence: f.confidence,
      method: f.method,
    })),
  });

  const handleCopyFieldsJson = async () => {
    const ok = await copyTextSafe(JSON.stringify(buildFieldsExport(), null, 2));
    if (ok) onToast("Fields JSON copied to clipboard");
    else onError("Clipboard copy failed.");
  };

  const handleDownloadFieldsJson = () => {
    const blob = new Blob([JSON.stringify(buildFieldsExport(), null, 2)], {
      type: "application/json;charset=utf-8",
    });
    triggerBlobDownload(blob, `${fileStem(doc.file_name)}_fields.json`);
  };

  const handleDownloadFieldsCsv = () => {
    const header = ["name", "page", "x0", "y0", "x1", "y1", "text", "confidence", "method"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = fields.map((f) =>
      [f.name, f.page, ...f.bbox, f.text, f.confidence ?? "", f.method ?? ""].map(esc).join(",")
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    triggerBlobDownload(blob, `${fileStem(doc.file_name)}_fields.csv`);
  };

  const totalPages = doc.pages.length;

  return (
    <section id="bbox-section" className="section-block">
      <div className="container">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="section-title">2. Field Scraper &amp; Redaction</h2>
              <p className="section-desc">
                Click <strong>Auto-Detect</strong> or drag boxes on the page to scrape or redact fields.
              </p>
            </div>
            <div className="page-pager" aria-label="Page navigation">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Previous page"
                disabled={pageIdx === 0}
                onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
              >
                &larr;
              </button>
              <span className="page-indicator">
                {currentPage ? `Page ${currentPage.page} / ${totalPages}` : "Page 0 / 0"}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Next page"
                disabled={pageIdx >= totalPages - 1}
                onClick={() => setPageIdx((i) => Math.min(totalPages - 1, i + 1))}
              >
                &rarr;
              </button>
            </div>
          </div>

          <div className="bbox-toolbar">
            <div className="bbox-mode-group">
              <div className="segmented" role="group" aria-label="Canvas interaction mode">
                <button
                  type="button"
                  className={`seg-btn ${mode === "draw" ? "active" : ""}`}
                  onClick={() => setMode("draw")}
                >
                  + Draw Box
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mode === "inspect" ? "active" : ""}`}
                  onClick={() => setMode("inspect")}
                >
                  Inspect Boxes
                </button>
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={showDetected}
                  onChange={(e) => setShowDetected(e.target.checked)}
                />
                <span>Detected boxes ({currentPage?.elements?.length || 0})</span>
              </label>
            </div>

            <div className="field-creator">
              <label htmlFor="next-field-name" className="sr-only">
                New field name
              </label>
              <input
                id="next-field-name"
                type="text"
                className="text-input"
                placeholder="Field name (e.g. invoice_no)"
                value={nextFieldName}
                onChange={(e) => setNextFieldName(e.target.value)}
              />
              <div className="preset-chips" aria-label="Quick field name presets">
                {PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setNextFieldName(p.key);
                      setMode("draw");
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bbox-workspace">
            <div className="canvas-panel">
              <div className="canvas-status-bar">
                <span className="canvas-hint">
                  {mode === "draw" ? (
                    <>
                      Drag on the page to extract <strong>{nextFieldName.trim() || "field"}</strong>.
                    </>
                  ) : (
                    "Tap any green OCR box or purple QR box to inspect and add it."
                  )}
                </span>
                <span className="coords-readout">
                  x: {coords.x.toFixed(2)}, y: {coords.y.toFixed(2)}
                </span>
              </div>

              <div className="canvas-stage-wrap">
                {currentPage && (
                  <div className="canvas-stage">
                    <img
                      ref={imgRef}
                      className="page-preview-img"
                      src={currentPage.preview_url}
                      alt={`Rendered page ${currentPage.page}`}
                      draggable={false}
                      onLoad={drawOverlay}
                    />
                    <canvas
                      ref={canvasRef}
                      className="bbox-overlay-canvas"
                      style={{
                        cursor:
                          mode === "draw" ? "crosshair" : hoveredIdx >= 0 ? "pointer" : "default",
                      }}
                      aria-label="Bounding box drawing overlay"
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerCancel}
                    />
                  </div>
                )}
              </div>

              {selectedDetected && currentPage && (
                <div className="detected-inspector">
                  <div className="inspector-info">
                    <span className="inspector-tag">
                      {selectedDetected.isQr ? "QR Code" : "Detected Box"}
                    </span>
                    <code>{selectedDetected.text}</code>
                    <span className="inspector-conf">
                      {selectedDetected.confidence != null
                        ? `(${Math.round(selectedDetected.confidence * 100)}% conf)`
                        : "(Digital text)"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const base =
                        nextFieldName.trim() ||
                        (selectedDetected.isQr ? "qr_code" : `field_${fields.length + 1}`);
                      const cleanVal = selectedDetected.text.replace(/^\[QR\]\s*/, "");
                      const added = makeUniqueField(
                        base,
                        currentPage.page,
                        selectedDetected.bbox,
                        fields,
                        cleanVal,
                        selectedDetected.confidence
                      );
                      setFields((prev) => [...prev, added]);
                      onToast(`Added "${added.name}"`);
                    }}
                  >
                    + Add as Field
                  </button>
                </div>
              )}
            </div>

            <aside className="fields-panel" aria-label="Defined fields and scraped results">
              <div className="fields-panel-head">
                <h3 className="panel-heading">Fields ({fields.length})</h3>
                <div className="fields-head-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={autoDetecting || !currentPage}
                    onClick={handleAutoDetect}
                  >
                    {autoDetecting ? "Detecting…" : "Auto-Detect"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setFields([]);
                      setAnnotatedPreview(null);
                    }}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!fields.length || scraping}
                    onClick={() => runScrape(fields)}
                  >
                    {scraping ? "Scraping…" : "Scrape Fields"}
                  </button>
                </div>
              </div>

              {fields.length === 0 ? (
                <div className="fields-empty">
                  <p className="empty-title">No fields yet</p>
                  <p className="empty-desc">
                    Click <strong>Auto-Detect</strong> above or drag a box on the document.
                  </p>
                </div>
              ) : (
                <ul className="fields-list">
                  {fields.map((f) => (
                    <li key={f.id} className="field-item">
                      <div className="field-item-top">
                        <div className="field-name-wrap">
                          <span className="color-swatch" style={{ background: f.color }} />
                          <input
                            type="text"
                            className="field-name-input"
                            aria-label="Field name"
                            value={f.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFields((prev) =>
                                prev.map((it) => (it.id === f.id ? { ...it, name: val } : it))
                              );
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Jump to page"
                          onClick={() => {
                            const idx = doc.pages.findIndex((p) => p.page === f.page);
                            if (idx >= 0) setPageIdx(idx);
                          }}
                        >
                          P{f.page}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Remove field"
                          aria-label={`Remove ${f.name}`}
                          onClick={() =>
                            setFields((prev) => prev.filter((it) => it.id !== f.id))
                          }
                        >
                          &times;
                        </button>
                      </div>
                      <div className="field-meta-row">
                        <span>[{f.bbox.map((v) => v.toFixed(2)).join(", ")}]</span>
                        <span>
                          {f.confidence != null
                            ? `conf ${Math.round(f.confidence * 100)}%`
                            : f.method || "pending"}
                        </span>
                      </div>
                      <textarea
                        className="field-value-input"
                        rows={2}
                        placeholder="Click 'Scrape Fields' to extract…"
                        aria-label={`Scraped value for ${f.name}`}
                        value={f.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFields((prev) =>
                            prev.map((it) => (it.id === f.id ? { ...it, text: val } : it))
                          );
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}

              <div className="fields-export-bar">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={!fields.length && !showDetected}
                  onClick={() => renderAnnotatedPreview(true)}
                >
                  Download Annotated .PNG
                </button>
                <div className="export-row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!fields.length}
                    onClick={handleCopyFieldsJson}
                  >
                    Copy JSON
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!fields.length}
                    onClick={handleDownloadFieldsJson}
                  >
                    Fields .JSON
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!fields.length}
                    onClick={handleDownloadFieldsCsv}
                  >
                    Fields .CSV
                  </button>
                </div>
                <div className="export-row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!fields.length}
                    onClick={handleSaveTemplate}
                  >
                    Save Template
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleApplyTemplate}
                  >
                    Apply Template
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={redacting}
                    onClick={handleRedactPdf}
                  >
                    {redacting ? "Redacting…" : "Redact .PDF"}
                  </button>
                </div>
              </div>

              {annotatedPreview && (
                <div className="annotated-preview-card">
                  <div className="annotated-preview-head">
                    <span>Annotated Preview</span>
                    <a
                      href={annotatedPreview.url}
                      download={annotatedPreview.filename}
                      className="inline-link"
                    >
                      Save PNG
                    </a>
                  </div>
                  <img
                    className="annotated-preview-img"
                    src={annotatedPreview.url}
                    alt="Document image with rendered bounding boxes"
                  />
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
