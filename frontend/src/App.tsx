import { useEffect, useRef, useState } from "react";
import { fetchHealth, runOcrUpload } from "./api";
import { BboxWorkspace } from "./components/BboxWorkspace";
import { HowToUsePage } from "./components/HowToUsePage";
import { Navbar } from "./components/Navbar";
import { TextExportCard } from "./components/TextExportCard";
import { UploadHero } from "./components/UploadHero";
import type { OcrMode, OcrResponse } from "./types";

function getInitialRoute(): "home" | "guide" {
  return window.location.pathname === "/how-to-use" ? "guide" : "home";
}

export function App() {
  const [route, setRoute] = useState<"home" | "guide">(getInitialRoute);
  const [obliqVersion, setObliqVersion] = useState("0.1.3");
  const [maxUploadMb, setMaxUploadMb] = useState(100);
  const [doc, setDoc] = useState<OcrResponse | null>(null);
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchHealth()
      .then((h) => {
        if (h.version) setObliqVersion(h.version);
        if (h.max_upload_mb) setMaxUploadMb(h.max_upload_mb);
      })
      .catch(() => {
        // Keep defaults if offline or initial fetch fails
      });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(getInitialRoute());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  };

  const navigate = (target: "home" | "guide", hash?: string) => {
    const nextPath = target === "guide" ? "/how-to-use" : "/";
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
    setRoute(target);
    if (hash) {
      window.setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleUploadFiles = async (
    files: File[],
    options: { mode: OcrMode; deskew: boolean; merge: boolean }
  ) => {
    setError(null);
    const label =
      files.length === 1 ? files[0].name : `${files.length} files (${files[0].name}, …)`;
    setLoadingLabel(label);

    try {
      const result = await runOcrUpload(files, options);
      setDoc(result);
      const batchNote = result.batch_count && result.batch_count > 1 ? ` across ${result.batch_count} files` : "";
      showToast(`Extracted ${result.summary.total_pages} page(s)${batchNote} in ${result.total_seconds}s`);
      window.setTimeout(() => {
        workspaceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process file.");
    } finally {
      setLoadingLabel(null);
    }
  };

  const extBadge = doc
    ? (doc.file_name.split(".").pop() || "PDF").toUpperCase()
    : "PDF";

  return (
    <>
      <Navbar
        route={route}
        onNavigate={navigate}
        obliqVersion={obliqVersion}
        hasDoc={Boolean(doc)}
        onNewFile={() => {
          if (fileInputRef.current) {
            fileInputRef.current.value = "";
            fileInputRef.current.click();
          }
        }}
      />

      <main className="main-shell">
        {route === "guide" ? (
          <HowToUsePage
            maxUploadMb={maxUploadMb}
            onStartOcr={() => navigate("home", "upload-section")}
          />
        ) : (
          <>
            <UploadHero
              maxUploadMb={maxUploadMb}
              loadingLabel={loadingLabel}
              error={error}
              onDismissError={() => setError(null)}
              onUploadFiles={handleUploadFiles}
              onOpenGuide={() => navigate("guide")}
              fileInputRef={fileInputRef}
            />

            {doc && (
              <div ref={workspaceRef} className="workspace">
                <section className="summary-strip">
                  <div className="container summary-grid">
                    <div className="summary-file">
                      <span className="file-badge">{extBadge}</span>
                      <div>
                        <h2 className="summary-filename">{doc.file_name}</h2>
                        <p className="summary-sub">
                          {doc.engine} &bull; {doc.device}
                        </p>
                      </div>
                    </div>

                    <div className="summary-metrics">
                      <div className="metric-pill">
                        <span className="metric-label">Pages</span>
                        <span className="metric-value">{doc.summary.total_pages}</span>
                      </div>
                      <div className="metric-pill">
                        <span className="metric-label">OCR / Digital</span>
                        <span className="metric-value">
                          {doc.summary.ocr_pages} / {doc.summary.text_layer_pages}
                        </span>
                      </div>
                      <div className="metric-pill">
                        <span className="metric-label">Confidence</span>
                        <span className="metric-value">
                          {doc.summary.mean_confidence != null
                            ? `${Math.round(doc.summary.mean_confidence * 100)}%`
                            : "100% (Digital)"}
                        </span>
                      </div>
                      <div className="metric-pill">
                        <span className="metric-label">Time</span>
                        <span className="metric-value">{doc.total_seconds}s</span>
                      </div>
                    </div>

                    <div className="summary-cta">
                      <a href="#bbox-section" className="btn btn-outline btn-sm">
                        Jump to Field Scraper &darr;
                      </a>
                    </div>
                  </div>
                </section>

                <TextExportCard doc={doc} onToast={showToast} onError={setError} />
                <BboxWorkspace doc={doc} onToast={showToast} onError={setError} />
              </div>
            )}

            <section className="features-section">
              <div className="container">
                <div className="features-grid">
                  <article className="feature-card">
                    <div className="feature-icon" aria-hidden="true">01</div>
                    <h3>Hybrid &amp; Handwriting OCR</h3>
                    <p>
                      Reads digital PDFs instantly and routes scans, photos, and handwriting through RapidOCR.
                    </p>
                  </article>
                  <article className="feature-card">
                    <div className="feature-icon" aria-hidden="true">02</div>
                    <h3>Smart Fields &amp; 10+ Exports</h3>
                    <p>
                      Auto-detect invoice fields, QR codes, and tables &mdash; export Word, Excel, PPTX, or Searchable PDF.
                    </p>
                  </article>
                  <article className="feature-card">
                    <div className="feature-icon" aria-hidden="true">03</div>
                    <h3>100% Free &amp; Private</h3>
                    <p>
                      No accounts, credits, or stored files.{" "}
                      <button type="button" className="inline-link" onClick={() => navigate("guide")}>
                        Read the 3-step guide &rarr;
                      </button>
                    </p>
                  </article>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <p>
            <strong>iLoveOCR</strong> &mdash; Powered by{" "}
            <a
              href="https://pypi.org/project/obliq-ocr/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-link"
            >
              obliq-ocr
            </a>{" "}
            &bull; React + Vite + FastAPI
          </p>
          <p className="footer-note">
            Free &bull; No login &bull;{" "}
            <button type="button" className="inline-link" onClick={() => navigate("guide")}>
              How to Use
            </button>{" "}
            &bull;{" "}
            <a
              href="https://github.com/codewithyasho/adv-i-love-ocr"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-link"
            >
              GitHub
            </a>
          </p>
        </div>
      </footer>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}
export default App;
