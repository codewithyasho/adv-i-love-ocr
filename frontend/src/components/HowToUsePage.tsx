interface HowToUsePageProps {
  maxUploadMb: number;
  onStartOcr: () => void;
}

export function HowToUsePage({ maxUploadMb, onStartOcr }: HowToUsePageProps) {
  return (
    <>
      <section className="hero-section guide-hero">
        <div className="container hero-container">
          <h1 className="hero-title">How to Use iLoveOCR</h1>
          <p className="hero-subtitle">
            Extract text, tables, and structured fields in seconds &mdash; completely free, no sign-up required.
          </p>
          <div className="guide-cta-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={onStartOcr}>
              Open OCR Tool
            </button>
            <a
              href="/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              REST API Docs
            </a>
          </div>
        </div>
      </section>

      <section className="section-block">
        <div className="container">
          <div className="guide-steps-grid">
            <article className="guide-card">
              <div className="guide-step-badge">Step 1</div>
              <h2>Upload One or More Files</h2>
              <p className="guide-lead">
                Drop any PDF or image (PNG, JPG, HEIC, WebP, TIFF, BMP, GIF) up to {maxUploadMb} MB.
              </p>
              <ul className="guide-list">
                <li><strong>Standard (Auto):</strong> Reads digital PDFs instantly and runs RapidOCR on scans.</li>
                <li><strong>Handwriting Mode:</strong> Enhances faint ink &amp; low-contrast scans at higher DPI.</li>
                <li><strong>Auto-Deskew:</strong> Straightens tilted phone photos before reading.</li>
                <li><strong>Batch &amp; Merge:</strong> Select multiple files at once to combine them into one output.</li>
              </ul>
            </article>

            <article className="guide-card">
              <div className="guide-step-badge">Step 2</div>
              <h2>Copy or Export Any Format</h2>
              <p className="guide-lead">
                Review combined or per-page text, then export in one click &mdash; all formats unlocked free.
              </p>
              <ul className="guide-list">
                <li><strong>Searchable PDF:</strong> Keeps the scan look with selectable text underneath.</li>
                <li><strong>Word &amp; PowerPoint:</strong> Editable <code>.docx</code> documents &amp; <code>.pptx</code> slides.</li>
                <li><strong>Excel &amp; Tables Only:</strong> Turns detected columns into clean <code>.xlsx</code> sheets.</li>
                <li><strong>Dev &amp; Ebook:</strong> Download <code>.txt</code>, <code>.json</code>, <code>.md</code>, <code>.html</code>, <code>.csv</code>, or <code>.epub</code>.</li>
              </ul>
            </article>

            <article className="guide-card">
              <div className="guide-step-badge">Step 3</div>
              <h2>Scrape or Redact Fields</h2>
              <p className="guide-lead">
                Use the visual canvas below the text to grab exact values or hide sensitive details.
              </p>
              <ul className="guide-list">
                <li><strong>Auto-Detect:</strong> One click finds Invoice No, Date, GSTIN, Totals, Emails &amp; QR codes.</li>
                <li><strong>Draw Boxes:</strong> Pick a field name (or preset chip) and drag directly on the page.</li>
                <li><strong>Reusable Templates:</strong> Click <em>Save Template</em> once, then <em>Apply Template</em> on future files.</li>
                <li><strong>Redact .PDF:</strong> Permanently blacks out your boxes &amp; detected PII with no hidden text.</li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section className="section-block guide-tips-section">
        <div className="container">
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="section-title">Quick Tips</h2>
                <p className="section-desc">Handy shortcuts for desktop and mobile.</p>
              </div>
            </div>
            <div className="card-body guide-tips-grid">
              <div className="tip-item">
                <h3>On Mobile Phones</h3>
                <p>Tap <strong>Select PDF or Image</strong> to upload from your camera or gallery, then drag with one finger on the canvas to draw field boxes.</p>
              </div>
              <div className="tip-item">
                <h3>Inspect Green &amp; Purple Boxes</h3>
                <p>Switch to <strong>Inspect Boxes</strong> and tap any green OCR box or purple <code>QR</code> box to read its value and add it as a field.</p>
              </div>
              <div className="tip-item">
                <h3>100% Private &amp; Stateless</h3>
                <p>Files are processed in temp/memory and deleted right away &mdash; no accounts, credits, or database storage.</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
