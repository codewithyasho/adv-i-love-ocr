import { useState } from "react";
import { exportDocumentBlob } from "../api";
import type { ExportFormat, OcrResponse } from "../types";
import { copyTextSafe, fileStem, triggerBlobDownload } from "../utils";

interface TextExportCardProps {
  doc: OcrResponse;
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}

export function TextExportCard({ doc, onToast, onError }: TextExportCardProps) {
  const [viewMode, setViewMode] = useState<"combined" | "per_page">("combined");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("pdf");
  const [exporting, setExporting] = useState(false);

  const handleCopy = async () => {
    const ok = await copyTextSafe(doc.full_text || "");
    if (ok) {
      onToast("Full text copied to clipboard");
    } else {
      onError("Clipboard copy failed. Please copy the text manually.");
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([doc.full_text || ""], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, `${fileStem(doc.file_name)}.txt`);
  };

  const handleDownloadJson = () => {
    const exportObj = {
      source: doc.file_name,
      engine: doc.engine,
      device: doc.device,
      summary: doc.summary,
      pages: doc.pages.map((p) => ({
        page: p.page,
        source_file: p.source_file,
        method: p.method,
        reason: p.reason,
        text: p.text,
        n_chars: p.n_chars,
        confidence: p.confidence,
        seconds: p.seconds,
        layout: p.layout,
        qr_codes: p.qr_codes,
      })),
    };
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    triggerBlobDownload(blob, `${fileStem(doc.file_name)}.json`);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await exportDocumentBlob(doc, exportFormat);
      triggerBlobDownload(blob, filename);
      onToast(`Exported ${filename}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section id="full-text-section" className="section-block">
      <div className="container">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="section-title">1. Extracted Text &amp; Exports</h2>
              <p className="section-desc">
                Copy text or export to Searchable PDF, Word, Excel, PowerPoint, and more.
              </p>
            </div>
            <div className="toolbar-actions">
              <div className="segmented" role="tablist" aria-label="Text view mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "combined"}
                  className={`seg-btn ${viewMode === "combined" ? "active" : ""}`}
                  onClick={() => setViewMode("combined")}
                >
                  Combined
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "per_page"}
                  className={`seg-btn ${viewMode === "per_page" ? "active" : ""}`}
                  onClick={() => setViewMode("per_page")}
                >
                  Per Page
                </button>
              </div>

              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
                Copy
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadTxt}>
                .TXT
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadJson}>
                .JSON
              </button>

              <div className="export-combo">
                <select
                  className="compact-select"
                  aria-label="Export document format"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                >
                  <option value="pdf">Searchable PDF (.PDF)</option>
                  <option value="docx">Word (.DOCX)</option>
                  <option value="xlsx">Excel (.XLSX)</option>
                  <option value="tables_xlsx">Tables Only (.XLSX)</option>
                  <option value="pptx">PowerPoint (.PPTX)</option>
                  <option value="md">Markdown (.MD)</option>
                  <option value="html">HTML (.HTML)</option>
                  <option value="epub">ePub (.EPUB)</option>
                  <option value="csv">CSV (.CSV)</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={exporting}
                  onClick={handleExport}
                >
                  {exporting ? "Exporting…" : "Export"}
                </button>
              </div>
            </div>
          </div>

          <div className="card-body">
            {viewMode === "combined" ? (
              <div>
                <label htmlFor="full-text-output" className="sr-only">
                  Full extracted document text
                </label>
                <textarea
                  id="full-text-output"
                  className="code-textarea"
                  readOnly
                  rows={12}
                  spellCheck={false}
                  value={doc.full_text || "(No text detected)"}
                />
              </div>
            ) : (
              <div className="per-page-list">
                {doc.pages.map((p) => {
                  const confStr =
                    p.confidence != null ? ` • conf ${Math.round(p.confidence * 100)}%` : "";
                  return (
                    <div key={`${p.source_file || "doc"}-${p.page}`} className="page-text-card">
                      <div className="page-text-head">
                        <div>
                          <strong>Page {p.page}</strong>
                          {p.source_file && (
                            <span style={{ color: "var(--text-muted)" }}> ({p.source_file})</span>
                          )}
                          <span className={`method-badge method-${p.method}`}>
                            {p.method.replace("_", " ")}
                          </span>
                        </div>
                        <span style={{ color: "var(--text-muted)" }}>
                          {p.n_chars} chars{confStr} &bull; {Math.round(p.seconds * 1000)} ms ({p.reason})
                        </span>
                      </div>
                      <pre className="page-text-pre">
                        {p.text || "(Blank page or no text detected)"}
                      </pre>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
