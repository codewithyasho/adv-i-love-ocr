# iLoveOCR

[![CI](https://github.com/codewithyasho/adv-i-love-ocr/actions/workflows/ci.yml/badge.svg)](https://github.com/codewithyasho/adv-i-love-ocr/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Powered by obliq-ocr](https://img.shields.io/pypi/v/obliq-ocr?label=obliq-ocr)](https://pypi.org/project/obliq-ocr/)

Free, login-free PDF & Image OCR, multi-format document converter, smart field scraper, and PII redactor inspired by iLovePDF & iLoveOCR, built with **React 19 + Vite + TypeScript**, **FastAPI**, and **[obliq-ocr](https://pypi.org/project/obliq-ocr/)**, configured for **Vercel** deployment.

Repository: [github.com/codewithyasho/adv-i-love-ocr](https://github.com/codewithyasho/adv-i-love-ocr)

## Features

- **Full Document Scraping (`obliq-ocr`)**: Page-aware hybrid pipeline — extracts digital PDF text layers via PyMuPDF in milliseconds and automatically routes scanned pages & images (`PDF`, `JPG`, `PNG`, `HEIC`, `TIFF`, `BMP`, `WebP`, `GIF`) through RapidOCR (`PP-OCR`), with **Handwriting & High-Accuracy** enhancement and **Auto-Deskew** modes.
- **Unlimited Batch OCR & Merge**: Upload multiple PDFs and images at once and merge them into a single session for extraction and export.
- **All Export Formats Free**: Export to **Searchable Dual-Layer PDF**, **Word (`.docx`)**, **Excel (`.xlsx`)**, **Tables Only (`.xlsx`)**, **PowerPoint (`.pptx`)**, **Markdown (`.md`)**, **HTML**, **ePub**, **CSV**, **JSON**, and **TXT** with table/layout reconstruction.
- **Smart Auto-Detect, QR Scanner & Field Scraper**: 1-click **Auto-Detect** for invoices (`invoice_no`, `date`, `gstin`, `pan`, `vendor`, `total_amount`, `email`, `phone`, `ifsc`) and **QR codes**, custom bounding-box drawing, reusable **Save/Apply Templates**, and permanent **Redact .PDF** export.
- **Mobile-Responsive SPA + Guide**: React 19 + Vite + TypeScript UI with touch-friendly canvas drawing and a built-in `/how-to-use` guide.
- **Zero Login & Stateless**: Free to use, no database, credits, or persistent storage required.

## Project Structure

```text
app.py                  # FastAPI ASGI entrypoint (serves React SPA + REST API)
ocr_service.py          # obliq-ocr pipeline, handwriting, deskew, QR, batch/merge & field scraping
export_service.py       # Multi-format exporter (DOCX, XLSX, PPTX, Searchable/Redacted PDF, MD, HTML, ePub)
smart_extract_service.py # Deterministic auto-field, PII & structured table extractor
frontend/               # React 19 + Vite + TypeScript mobile-responsive SPA
  src/                  # Components, API client, types & styles
  dist/                 # Production Vite build served by FastAPI
tests/
  test_app.py           # Pytest suite covering FastAPI, exports, smart extract, QR & redaction
  fixtures/             # Sample test documents
vercel.json         # Vercel function duration & file exclusion config
pyproject.toml      # Python 3.12 + uv dependencies (uses opencv-python-headless)
uv.lock             # Locked dependency graph for Vercel's uv builder
requirements.txt    # Pip-compatible dependency list
```

## Run Locally

```bash
git clone https://github.com/codewithyasho/adv-i-love-ocr.git
cd adv-i-love-ocr
cd frontend && npm install && npm run build && cd ..
uv sync
uv run python app.py
```

Open `http://127.0.0.1:5000` (or `http://127.0.0.1:5000/docs` for Swagger API docs).
For frontend HMR during development, also run `npm run dev` inside `frontend/` and open `http://localhost:5173`.

Run tests:

```bash
uv run pytest -v
```

## Deploy to Vercel

1. Push this repository to GitHub (`.venv/` is gitignored).
2. Import `codewithyasho/adv-i-love-ocr` in the [Vercel Dashboard](https://vercel.com/) or run `vercel --prod`.
3. Vercel automatically detects `app.py`, `pyproject.toml`, `uv.lock`, `.python-version` (`3.12`), and `vercel.json`.

> **Note on Vercel Serverless Limits:** Standard Vercel serverless requests/responses cap at **4.5 MB** payload size. Keep uploaded files under 4.5 MB when hosted on Vercel. If the uncompressed Python bundle approaches 500 MB on your Vercel plan, set `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` in your Vercel Project Environment Variables.

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request.

## License

This project is licensed under the [MIT License](LICENSE). Note that `obliq-ocr` uses PyMuPDF, which is separately dual-licensed under AGPL-3.0 or an Artifex commercial license (see `obliq-ocr`'s [THIRD_PARTY_NOTICES](https://github.com/OBLIQ-in/obliq-OCR/blob/main/THIRD_PARTY_NOTICES)).
