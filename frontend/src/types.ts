export type OcrMode = "standard" | "handwriting" | "force_ocr";

export type ExportFormat =
  | "pdf"
  | "docx"
  | "xlsx"
  | "tables_xlsx"
  | "pptx"
  | "md"
  | "html"
  | "epub"
  | "csv";

export interface OcrElement {
  text: string;
  bbox: [number, number, number, number];
  confidence: number | null;
}

export interface QrCodeBox {
  data: string;
  bbox: [number, number, number, number];
}

export interface PageLayout {
  line_count: number;
  table_row_count: number;
  has_tables: boolean;
  word_count: number;
}

export interface OcrPage {
  page: number;
  source_file?: string;
  source_page?: number;
  method: "text_layer" | "ocr" | "blank";
  reason: string;
  text: string;
  n_chars: number;
  confidence: number | null;
  seconds: number;
  width: number;
  height: number;
  preview_url: string;
  layout?: PageLayout;
  qr_codes?: QrCodeBox[];
  elements: OcrElement[];
}

export interface OcrSummary {
  total_pages: number;
  ocr_pages: number;
  text_layer_pages: number;
  blank_pages: number;
  total_chars: number;
  mean_confidence: number | null;
  tables_detected?: number;
  qr_codes_found?: number;
}

export interface OcrResponse {
  file_name: string;
  device: string;
  engine: string;
  mode?: string;
  batch_count?: number;
  merged?: boolean;
  total_seconds: number;
  summary: OcrSummary;
  full_text: string;
  pages: OcrPage[];
}

export interface HealthResponse {
  status: string;
  framework: string;
  engine: string;
  version: string;
  vercel: boolean;
  max_upload_mb: number;
  supported_extensions: string[];
  export_formats: string[];
  modes: string[];
  features: string[];
  paid_features_unlocked: boolean;
}

export interface FieldItem {
  id: string;
  name: string;
  page: number;
  bbox: [number, number, number, number];
  color: string;
  text: string;
  confidence: number | null;
  method: string;
}

export interface SmartEntity {
  name: string;
  category: string;
  value: string;
  bbox: [number, number, number, number] | null;
}
