import { useRef, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import type { OcrMode } from "../types";

interface UploadHeroProps {
  maxUploadMb: number;
  loadingLabel: string | null;
  error: string | null;
  onDismissError: () => void;
  onUploadFiles: (
    files: File[],
    options: { mode: OcrMode; deskew: boolean; merge: boolean }
  ) => void;
  onOpenGuide: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const ACCEPTED_EXTENSIONS =
  ".pdf,.jpg,.jpeg,.png,.bmp,.tif,.tiff,.webp,.heic,.heif,.gif,.ico,.ppm,.pgm,.pbm,.tga";

export function UploadHero({
  maxUploadMb,
  loadingLabel,
  error,
  onDismissError,
  onUploadFiles,
  onOpenGuide,
  fileInputRef,
}: UploadHeroProps) {
  const [dragOver, setDragOver] = useState(false);
  const [mode, setMode] = useState<OcrMode>("standard");
  const [deskew, setDeskew] = useState(false);
  const [merge, setMerge] = useState(true);
  const dragDepth = useRef(0);

  const handleFiles = (fileList: FileList | null) => {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length > 0) {
      onUploadFiles(files, { mode, deskew, merge });
    }
  };

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current += 1;
    setDragOver(true);
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDragOver(false);
    handleFiles(e.dataTransfer?.files || null);
  };

  return (
    <section id="upload-section" className="hero-section">
      <div className="container hero-container">
        <h1 className="hero-title">OCR PDF &amp; Images</h1>
        <p className="hero-subtitle">
          Extract text, tables, and fields from PDFs or photos &mdash; 100% free, no login.{" "}
          <button type="button" className="inline-link" onClick={onOpenGuide}>
            How to use &rarr;
          </button>
        </p>

        <div
          className={`dropzone ${dragOver ? "drag-over" : ""}`}
          role="region"
          aria-label="Document upload area"
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_EXTENSIONS}
            multiple
            className="sr-only"
            onChange={(e) => handleFiles(e.target.files)}
          />

          {loadingLabel ? (
            <div className="dropzone-loading" role="status" aria-live="polite">
              <div className="spinner" aria-hidden="true" />
              <p className="loading-title">Processing &ldquo;{loadingLabel}&rdquo;&hellip;</p>
              <p className="loading-subtitle">
                Running obliq-ocr triage, text-layer extraction &amp; RapidOCR
              </p>
            </div>
          ) : (
            <div className="dropzone-content">
              <button
                type="button"
                className="btn btn-primary btn-xl"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp size={21} aria-hidden="true" />
                <span>Select PDF or Image</span>
              </button>
              <p className="dropzone-hint">Drop one or multiple PDFs &amp; images here</p>
              <p className="dropzone-meta">
                PDF, JPG, PNG, HEIC, TIFF, WebP &bull; Up to {maxUploadMb} MB
              </p>

              <details className="advanced-options">
                <summary>OCR Options (Handwriting, Deskew &amp; Batch Merge)</summary>
                <div className="dropzone-options">
                  <label className="dropzone-option-label">
                    <span>Mode:</span>
                    <select
                      className="compact-select"
                      aria-label="OCR Mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as OcrMode)}
                    >
                      <option value="standard">Standard (Auto)</option>
                      <option value="handwriting">Handwriting &amp; High-Accuracy</option>
                      <option value="force_ocr">Force Full OCR</option>
                    </select>
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={deskew}
                      onChange={(e) => setDeskew(e.target.checked)}
                    />
                    <span>Auto-deskew</span>
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={merge}
                      onChange={(e) => setMerge(e.target.checked)}
                    />
                    <span>Merge batch files</span>
                  </label>
                </div>
              </details>
            </div>
          )}
        </div>

        {error && (
          <div className="alert-error" role="alert">
            <div className="alert-error-body">
              <strong>Error:</strong> {error}
            </div>
            <button
              type="button"
              className="alert-close"
              aria-label="Dismiss error"
              onClick={onDismissError}
            >
              &times;
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
