"""FastAPI ASGI application for iLoveOCR (Vercel entrypoint & local runner)."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import obliq_ocr
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field

from export_service import (
    EXPORT_MIME_TYPES,
    SUPPORTED_EXPORT_FORMATS,
    export_document,
    export_tables_xlsx,
    redact_pages_to_pdf,
)
from ocr_service import (
    SUPPORTED_EXTENSIONS,
    SUPPORTED_MODES,
    process_batch_documents,
    process_document_bytes,
    scrape_fields_from_page,
)
from smart_extract_service import extract_smart_fields, extract_tables_from_pages

ROOT_DIR = Path(__file__).resolve().parent
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"
logger = logging.getLogger("iloveocr")


class FieldBoxInput(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    bbox: List[float] = Field(..., min_length=4, max_length=4)


class ScrapeFieldsRequest(BaseModel):
    page_image: Optional[str] = None
    elements: List[Dict[str, Any]] = Field(default_factory=list)
    page_method: str = "ocr"
    fields: List[FieldBoxInput] = Field(..., min_length=1)


class ExportRequest(BaseModel):
    format: str
    file_name: str = "document"
    engine: str = f"obliq-ocr {getattr(obliq_ocr, '__version__', '0.1.3')}"
    device: str = "CPU"
    full_text: Optional[str] = None
    summary: Dict[str, Any] = Field(default_factory=dict)
    pages: List[Dict[str, Any]] = Field(default_factory=list)


class SmartExtractRequest(BaseModel):
    text: Optional[str] = None
    elements: List[Dict[str, Any]] = Field(default_factory=list)
    pages: List[Dict[str, Any]] = Field(default_factory=list)
    pii_only: bool = False


class TableExtractRequest(BaseModel):
    file_name: str = "document"
    format: str = "json"
    pages: List[Dict[str, Any]] = Field(default_factory=list)


class RedactBoxInput(BaseModel):
    page: int = 1
    bbox: List[float] = Field(..., min_length=4, max_length=4)


class RedactRequest(BaseModel):
    file_name: str = "document"
    pages: List[Dict[str, Any]] = Field(..., min_length=1)
    boxes: List[RedactBoxInput] = Field(default_factory=list)
    auto_pii: bool = False


def _get_max_upload_bytes() -> Tuple[float, int]:
    is_vercel = bool(os.environ.get("VERCEL"))
    default_mb = "4.5" if is_vercel else "100"
    max_mb = float(os.environ.get("MAX_UPLOAD_MB", default_mb))
    return max_mb, int(max_mb * 1024 * 1024)


def _too_large_message(max_mb: float) -> str:
    base = f"File exceeds the {max_mb:g} MB upload limit"
    if os.environ.get("VERCEL"):
        return f"{base} (Vercel serverless requests cap at 4.5 MB)."
    return f"{base}."


def _content_disposition(filename: str) -> str:
    ascii_safe = filename.encode("ascii", "ignore").decode("ascii").replace('"', "") or "export"
    return f"attachment; filename=\"{ascii_safe}\"; filename*=UTF-8''{quote(filename)}"


async def _read_uploads_within_limit(
    uploads: List[UploadFile], max_bytes: int, max_mb: float
) -> List[Tuple[bytes, str]]:
    items: List[Tuple[bytes, str]] = []
    total_size = 0

    for up in uploads:
        if not up or not up.filename:
            continue
        raw = await up.read()
        total_size += len(raw)
        if total_size > max_bytes:
            raise HTTPException(status_code=413, detail=_too_large_message(max_mb))
        items.append((raw, up.filename))

    return items


def create_app() -> FastAPI:
    fast_app = FastAPI(
        title="iLoveOCR",
        version="0.2.0",
        description="Free PDF & Image OCR, multi-format document converter, and bounding-box field scraper.",
    )

    if (FRONTEND_DIST_DIR / "assets").is_dir():
        fast_app.mount(
            "/assets",
            StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")),
            name="spa-assets",
        )
    fast_app.mount("/static", StaticFiles(directory=str(ROOT_DIR / "static")), name="static")
    templates = Jinja2Templates(directory=str(ROOT_DIR / "templates"))

    max_mb, max_bytes = _get_max_upload_bytes()

    @fast_app.middleware("http")
    async def enforce_content_length(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > max_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={"error": _too_large_message(max_mb)},
                    )
            except ValueError:
                pass
        return await call_next(request)

    @fast_app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException):
        return JSONResponse(status_code=exc.status_code, content={"error": exc.detail})

    @fast_app.get("/", response_class=HTMLResponse)
    async def index(request: Request):
        spa_index = FRONTEND_DIST_DIR / "index.html"
        if spa_index.is_file():
            return FileResponse(str(spa_index))
        return templates.TemplateResponse(
            request=request,
            name="index.html",
            context={
                "obliq_version": getattr(obliq_ocr, "__version__", "0.1.3"),
                "is_vercel": bool(os.environ.get("VERCEL")),
                "max_upload_mb": max_mb,
                "supported_extensions": sorted(SUPPORTED_EXTENSIONS),
            },
        )

    @fast_app.get("/how-to-use", response_class=HTMLResponse)
    async def how_to_use(request: Request):
        spa_index = FRONTEND_DIST_DIR / "index.html"
        if spa_index.is_file():
            return FileResponse(str(spa_index))
        return templates.TemplateResponse(
            request=request,
            name="how-to-use.html",
            context={
                "obliq_version": getattr(obliq_ocr, "__version__", "0.1.3"),
                "max_upload_mb": max_mb,
            },
        )

    @fast_app.get("/api/health")
    async def health():
        return {
            "status": "ok",
            "framework": "fastapi",
            "engine": "obliq-ocr",
            "version": getattr(obliq_ocr, "__version__", "0.1.3"),
            "vercel": bool(os.environ.get("VERCEL")),
            "max_upload_mb": max_mb,
            "supported_extensions": sorted(SUPPORTED_EXTENSIONS),
            "export_formats": sorted(SUPPORTED_EXPORT_FORMATS),
            "modes": sorted(SUPPORTED_MODES),
            "features": [
                "hybrid_ocr",
                "handwriting_enhance",
                "auto_deskew",
                "batch_merge",
                "smart_field_extract",
                "qr_code_detection",
                "table_extraction",
                "pii_redaction",
                "searchable_pdf",
            ],
            "paid_features_unlocked": True,
        }

    @fast_app.post("/api/ocr")
    async def api_ocr(
        file: Optional[List[UploadFile]] = File(default=None),
        files: Optional[List[UploadFile]] = File(default=None),
        mode: str = Form("standard"),
        deskew: bool = Form(False),
        merge: bool = Form(True),
    ):
        uploads = [*(file or []), *(files or [])]
        if not uploads:
            raise HTTPException(
                status_code=400,
                detail="No file uploaded. Attach a PDF or image under 'file' or 'files'.",
            )

        items = await _read_uploads_within_limit(uploads, max_bytes, max_mb)
        if not items:
            raise HTTPException(status_code=400, detail="Please select a PDF or image file.")

        try:
            if len(items) == 1:
                return process_document_bytes(items[0][0], items[0][1], mode=mode, deskew=deskew)
            return process_batch_documents(items, mode=mode, deskew=deskew, merge=merge)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("OCR processing failed")
            raise HTTPException(status_code=500, detail="OCR processing failed.") from exc

    @fast_app.post("/api/batch-ocr")
    async def api_batch_ocr(
        files: List[UploadFile] = File(...),
        mode: str = Form("standard"),
        deskew: bool = Form(False),
        merge: bool = Form(True),
    ):
        items = await _read_uploads_within_limit(files, max_bytes, max_mb)
        if not items:
            raise HTTPException(status_code=400, detail="Please select at least one PDF or image file.")

        try:
            return process_batch_documents(items, mode=mode, deskew=deskew, merge=merge)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Batch OCR processing failed")
            raise HTTPException(status_code=500, detail="Batch OCR processing failed.") from exc

    @fast_app.post("/api/scrape-fields")
    async def api_scrape_fields(payload: ScrapeFieldsRequest):
        try:
            scraped = scrape_fields_from_page(
                payload.page_image,
                [f.model_dump() for f in payload.fields],
                existing_elements=payload.elements,
                page_method=payload.page_method,
            )
            return {"fields": scraped}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Field bounding-box scraping failed")
            raise HTTPException(status_code=500, detail="Field scraping failed.") from exc

    @fast_app.post("/api/export")
    async def api_export(payload: ExportRequest):
        if not payload.pages and not payload.full_text:
            raise HTTPException(status_code=400, detail="No document pages or text provided to export.")

        try:
            content, download_name, media_type = export_document(
                payload.model_dump(), payload.format
            )
            return Response(
                content=content,
                media_type=media_type,
                headers={"Content-Disposition": _content_disposition(download_name)},
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Document export failed")
            raise HTTPException(status_code=500, detail="Document export failed.") from exc

    @fast_app.post("/api/searchable-pdf")
    async def api_searchable_pdf(
        file: Optional[List[UploadFile]] = File(default=None),
        files: Optional[List[UploadFile]] = File(default=None),
        mode: str = Form("standard"),
        deskew: bool = Form(False),
    ):
        uploads = [*(file or []), *(files or [])]
        items = await _read_uploads_within_limit(uploads, max_bytes, max_mb)
        if not items:
            raise HTTPException(status_code=400, detail="Please upload at least one PDF or image file.")

        try:
            doc_data = (
                process_document_bytes(items[0][0], items[0][1], mode=mode, deskew=deskew)
                if len(items) == 1
                else process_batch_documents(items, mode=mode, deskew=deskew, merge=True)
            )
            content, download_name, media_type = export_document(doc_data, "pdf")
            return Response(
                content=content,
                media_type=media_type,
                headers={"Content-Disposition": _content_disposition(download_name)},
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Searchable PDF generation failed")
            raise HTTPException(status_code=500, detail="Searchable PDF generation failed.") from exc

    @fast_app.post("/api/smart-extract")
    async def api_smart_extract(payload: SmartExtractRequest):
        try:
            if payload.pages:
                per_page = []
                all_fields = []
                for idx, p in enumerate(payload.pages):
                    page_no = int(p.get("page", idx + 1))
                    detected = extract_smart_fields(
                        p.get("text") or "",
                        p.get("elements") or [],
                        pii_only=payload.pii_only,
                    )
                    for item in detected:
                        item["page"] = page_no
                        all_fields.append(item)
                    per_page.append({"page": page_no, "fields": detected})
                return {"fields": all_fields, "pages": per_page}

            fields = extract_smart_fields(
                payload.text or "",
                payload.elements,
                pii_only=payload.pii_only,
            )
            return {"fields": fields}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Smart extraction failed")
            raise HTTPException(status_code=500, detail="Smart extraction failed.") from exc

    @fast_app.post("/api/extract-tables")
    async def api_extract_tables(payload: TableExtractRequest):
        try:
            tables = extract_tables_from_pages(payload.pages)
            fmt = (payload.format or "json").strip().lower()
            if fmt == "xlsx":
                content, download_name = export_tables_xlsx(tables, payload.file_name)
                return Response(
                    content=content,
                    media_type=EXPORT_MIME_TYPES["xlsx"],
                    headers={"Content-Disposition": _content_disposition(download_name)},
                )
            if fmt != "json":
                raise ValueError("Unsupported table export format. Use 'json' or 'xlsx'.")
            return {"table_count": len(tables), "tables": tables}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Table extraction failed")
            raise HTTPException(status_code=500, detail="Table extraction failed.") from exc

    @fast_app.post("/api/redact")
    async def api_redact(payload: RedactRequest):
        try:
            redactions: Dict[int, List[List[float]]] = {}
            for box in payload.boxes:
                redactions.setdefault(box.page, []).append(box.bbox)

            if payload.auto_pii:
                for idx, p in enumerate(payload.pages):
                    page_no = int(p.get("page", idx + 1))
                    pii_hits = extract_smart_fields(
                        p.get("text") or "",
                        p.get("elements") or [],
                        pii_only=True,
                    )
                    for hit in pii_hits:
                        if hit.get("bbox"):
                            redactions.setdefault(page_no, []).append(hit["bbox"])

            content, download_name = redact_pages_to_pdf(
                payload.pages,
                redactions,
                file_name=payload.file_name,
            )
            return Response(
                content=content,
                media_type="application/pdf",
                headers={"Content-Disposition": _content_disposition(download_name)},
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Redaction failed")
            raise HTTPException(status_code=500, detail="Document redaction failed.") from exc

    return fast_app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app:app",
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "5000")),
        reload=os.environ.get("UVICORN_RELOAD") == "1",
    )
