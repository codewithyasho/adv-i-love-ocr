import { Github, Heart } from "lucide-react";

interface NavbarProps {
  route: "home" | "guide";
  onNavigate: (target: "home" | "guide", hash?: string) => void;
  obliqVersion: string;
  hasDoc: boolean;
  onNewFile: () => void;
}

export function Navbar({
  route,
  onNavigate,
  obliqVersion,
  hasDoc,
  onNewFile,
}: NavbarProps) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <button
          type="button"
          className="brand"
          aria-label="iLoveOCR Home"
          onClick={() => onNavigate("home")}
        >
          <span className="brand-text">I</span>
          <span className="brand-heart" aria-hidden="true">
            <Heart size={20} fill="currentColor" strokeWidth={0} />
          </span>
          <span className="brand-text">OCR</span>
          <span className="engine-pill">obliq-ocr v{obliqVersion}</span>
        </button>

        <nav className="nav-links" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-link ${route === "home" ? "nav-link-active" : ""}`}
            onClick={() => onNavigate("home", "upload-section")}
          >
            Upload
          </button>
          {route === "home" && hasDoc && (
            <>
              <button
                type="button"
                className="nav-link"
                onClick={() => onNavigate("home", "full-text-section")}
              >
                Text
              </button>
              <button
                type="button"
                className="nav-link"
                onClick={() => onNavigate("home", "bbox-section")}
              >
                Fields
              </button>
            </>
          )}
          <button
            type="button"
            className={`nav-link ${route === "guide" ? "nav-link-active" : ""}`}
            onClick={() => onNavigate("guide")}
          >
            How to Use
          </button>
          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="nav-link"
          >
            API
          </a>
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            className="mobile-guide-pill"
            onClick={() => onNavigate(route === "guide" ? "home" : "guide")}
          >
            {route === "guide" ? "OCR Tool" : "Guide"}
          </button>
          <span className="free-badge">100% Free</span>
          <a
            href="https://github.com/codewithyasho/adv-i-love-ocr"
            target="_blank"
            rel="noopener noreferrer"
            className="github-pill"
            aria-label="Contribute on GitHub"
            title="Open source on GitHub"
          >
            <Github size={15} aria-hidden="true" />
            <span>GitHub</span>
          </a>
          {route === "home" && hasDoc && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onNewFile}
            >
              + New
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
