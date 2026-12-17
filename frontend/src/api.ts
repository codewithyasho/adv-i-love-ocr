import type {
  ExportFormat,
  FieldItem,
  HealthResponse,
  OcrMode,
  OcrPage,
  OcrResponse,
  SmartEntity,
} from "./types";

async function parseError(resp: Response, fallback: string): Promise<string> {
  try {
    const data = await resp.json();
    if (typeof data?.error === "string" && data.error) return data.error;
    if (typeof data?.detail === "string" && data.detail) return data.detail;
  } catch {
    // ignore JSON parse failure
  }
  return `${fallback} (${resp.status})`;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const resp = await fetch("/api/health");
  if (!resp.ok) throw new Error(await parseError(resp, "Health check failed"));
  return resp.json();
}

export async function runOcrUpload(
  files: File[],
  options: { mode: OcrMode; deskew: boolean; merge: boolean }
): Promise<OcrResponse> {
  const formData = new FormData();
  if (files.length === 1) {
    formData.append("file", files[0]);
  } else {
    files.forEach((f) => formData.append("files", f));
  }
  formData.append("mode", options.mode);
  formData.append("deskew", options.deskew ? "true" : "false");
  formData.append("merge", options.merge ? "true" : "false");

  const resp = await fetch("/api/ocr", { method: "POST", body: formData });
  if (!resp.ok) throw new Error(await parseError(resp, "OCR processing failed"));
  return resp.json();
}

export async function scrapePageFields(
  page: OcrPage,
  fields: FieldItem[]
): Promise<Array<{ id: string; name: string; bbox: [number, number, number, number]; text: string; confidence: number | null; method: string }>> {
  const resp = await fetch("/api/scrape-fields", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      page_image: page.preview_url,
      page_method: page.method,
      elements: page.elements || [],
      fields: fields.map((f) => ({ id: f.id, name: f.name, bbox: f.bbox })),
    }),
  });
  if (!resp.ok) throw new Error(await parseError(resp, "Field scraping failed"));
  const data = await resp.json();
  return data.fields || [];
}

export async function smartExtractPage(page: OcrPage): Promise<SmartEntity[]> {
  const resp = await fetch("/api/smart-extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: page.text || "",
      elements: page.elements || [],
    }),
  });
  if (!resp.ok) throw new Error(await parseError(resp, "Auto-detect failed"));
  const data = await resp.json();
  return data.fields || [];
}

export async function exportDocumentBlob(
  doc: OcrResponse,
  format: ExportFormat
): Promise<{ blob: Blob; filename: string }> {
  const stem = (doc.file_name || "document").replace(/\.[^.]+$/, "");
  const isTablesOnly = format === "tables_xlsx";
  const endpoint = isTablesOnly ? "/api/extract-tables" : "/api/export";
  const payload = isTablesOnly
    ? { file_name: doc.file_name, format: "xlsx", pages: doc.pages }
    : {
        format,
        file_name: doc.file_name,
        engine: doc.engine,
        device: doc.device,
        full_text: doc.full_text,
        summary: doc.summary,
        pages: doc.pages,
      };

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) throw new Error(await parseError(resp, "Export failed"));

  const suffix =
    format === "pdf"
      ? "_searchable.pdf"
      : format === "tables_xlsx"
      ? "_tables.xlsx"
      : `.${format}`;
  return { blob: await resp.blob(), filename: `${stem}${suffix}` };
}

export async function redactDocumentBlob(
  doc: OcrResponse,
  fields: FieldItem[]
): Promise<{ blob: Blob; filename: string }> {
  const stem = (doc.file_name || "document").replace(/\.[^.]+$/, "");
  const resp = await fetch("/api/redact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      file_name: doc.file_name,
      pages: doc.pages,
      boxes: fields.map((f) => ({ page: f.page, bbox: f.bbox })),
      auto_pii: true,
    }),
  });
  if (!resp.ok) throw new Error(await parseError(resp, "Redaction failed"));
  return { blob: await resp.blob(), filename: `${stem}_redacted.pdf` };
}
