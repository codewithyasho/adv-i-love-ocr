"""Deterministic, zero-API smart field extraction, PII detection, and table parsing."""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from export_service import parse_page_blocks


# Pattern definitions: (field_name, category, compiled_regex, group_index)
_ENTITY_PATTERNS: List[Tuple[str, str, re.Pattern[str], int]] = [
    (
        "gstin",
        "tax_id",
        re.compile(r"\b(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d])\b"),
        1,
    ),
    (
        "pan",
        "tax_id",
        re.compile(r"\b([A-Z]{5}\d{4}[A-Z])\b"),
        1,
    ),
    (
        "invoice_no",
        "document",
        re.compile(
            r"(?i)\b(?:invoice\s*(?:no\.?|number|#)|inv\s*(?:no\.?|#)|bill\s*(?:no\.?|#)|challan\s*(?:no\.?|#))\s*[:\-|]?\s*([A-Z0-9][A-Z0-9\-/]{2,28})"
        ),
        1,
    ),
    (
        "po_number",
        "document",
        re.compile(
            r"(?i)\b(?:p\.?\s*o\.?\s*(?:no\.?|number|#)|purchase\s*order\s*(?:no\.?|#)?)\s*[:\-|]?\s*([A-Z0-9][A-Z0-9\-/]{2,24})"
        ),
        1,
    ),
    (
        "date",
        "date",
        re.compile(
            r"(?i)\b(?:\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4}|\d{4}[./\-]\d{1,2}[./\-]\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4})\b"
        ),
        0,
    ),
    (
        "total_amount",
        "amount",
        re.compile(
            r"(?i)\b(?:grand\s*total|net\s*total|invoice\s*total|total\s*amount|amount\s*payable|balance\s*due|total)\b\s*[:\-|]?\s*(?:INR|USD|EUR|GBP|Rs\.?|₹|\$|€|£)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)"
        ),
        1,
    ),
    (
        "ifsc",
        "banking",
        re.compile(r"\b([A-Z]{4}0[A-Z0-9]{6})\b"),
        1,
    ),
    (
        "email",
        "pii",
        re.compile(r"\b([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})\b"),
        1,
    ),
    (
        "phone",
        "pii",
        re.compile(r"(?<!\d)(\+?\d[\d\s\-().]{7,15}\d)(?!\d)"),
        1,
    ),
    (
        "card_number",
        "pii",
        re.compile(r"\b(\d{4}[\s\-]\d{4}[\s\-]\d{4}[\s\-]\d{4})\b"),
        1,
    ),
    (
        "ssn",
        "pii",
        re.compile(r"\b(\d{3}-\d{2}-\d{4})\b"),
        1,
    ),
    (
        "url",
        "contact",
        re.compile(r"\b(https?://[^\s<>\"']+|www\.[^\s<>\"']+\.[A-Za-z]{2,})\b", re.IGNORECASE),
        1,
    ),
]


def _normalize_token(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def _find_bbox_for_value(
    value: str, elements: List[Dict[str, Any]]
) -> Optional[List[float]]:
    """Locate the tightest normalized bounding box in *elements* matching *value*."""
    if not value or not elements:
        return None

    clean_val = value.strip()
    norm_val = _normalize_token(clean_val)
    if not norm_val:
        return None

    # 1. Single-element exact or substring match
    for el in elements:
        bbox = el.get("bbox")
        txt = str(el.get("text") or "").strip()
        if not isinstance(bbox, (list, tuple)) or len(bbox) != 4 or not txt:
            continue
        if clean_val.lower() in txt.lower() or norm_val in _normalize_token(txt):
            return [round(float(v), 5) for v in bbox]

    # 2. Sliding window across adjacent elements in reading order
    tokens = [t for t in re.split(r"\s+", clean_val) if _normalize_token(t)]
    if len(tokens) > 1:
        n_el = len(elements)
        for i in range(n_el):
            combined = ""
            matched_boxes: List[List[float]] = []
            for j in range(i, min(i + len(tokens) + 3, n_el)):
                el = elements[j]
                eb = el.get("bbox")
                et = str(el.get("text") or "").strip()
                if not isinstance(eb, (list, tuple)) or len(eb) != 4 or not et:
                    continue
                combined += _normalize_token(et)
                matched_boxes.append([float(v) for v in eb])
                if norm_val in combined:
                    return [
                        round(min(b[0] for b in matched_boxes), 5),
                        round(min(b[1] for b in matched_boxes), 5),
                        round(max(b[2] for b in matched_boxes), 5),
                        round(max(b[3] for b in matched_boxes), 5),
                    ]
                if len(combined) > len(norm_val) + 12:
                    break

    return None


def _guess_vendor_line(text: str) -> Optional[str]:
    """Guess issuer/vendor name from the first non-generic header lines."""
    skip_words = {"tax invoice", "invoice", "receipt", "bill", "page", "original", "copy"}
    for line in (text or "").splitlines()[:8]:
        clean = line.strip(" |:-")
        if len(clean) < 3 or len(clean) > 72:
            continue
        if clean.lower() in skip_words:
            continue
        if re.search(r"[A-Za-z]{3,}", clean) and not re.match(r"^\d[\d\s./\-]+$", clean):
            return clean
    return None


def extract_smart_fields(
    text: str,
    elements: Optional[List[Dict[str, Any]]] = None,
    *,
    pii_only: bool = False,
) -> List[Dict[str, Any]]:
    """Extract structured key-value fields & entities with matched bounding boxes."""
    els = elements or []
    found: List[Dict[str, Any]] = []
    seen_pairs = set()
    name_counts: Dict[str, int] = {}

    if not pii_only:
        vendor = _guess_vendor_line(text)
        if vendor:
            bbox = _find_bbox_for_value(vendor, els)
            found.append(
                {
                    "name": "vendor",
                    "category": "organization",
                    "value": vendor,
                    "bbox": bbox,
                }
            )
            seen_pairs.add(("vendor", vendor.lower()))

    for base_name, category, pattern, group_idx in _ENTITY_PATTERNS:
        if pii_only and category not in {"pii", "tax_id", "banking"}:
            continue

        for match in pattern.finditer(text or ""):
            val = match.group(group_idx).strip(" .,:;|")
            if not val or len(val) < 3:
                continue
            # Filter noisy numeric phone false-positives (too few digits)
            if base_name == "phone" and len(re.sub(r"\D", "", val)) < 8:
                continue
            key = (base_name, val.lower())
            if key in seen_pairs:
                continue
            seen_pairs.add(key)

            count = name_counts.get(base_name, 0) + 1
            name_counts[base_name] = count
            field_name = base_name if count == 1 else f"{base_name}_{count}"

            bbox = _find_bbox_for_value(val, els)
            found.append(
                {
                    "name": field_name,
                    "category": category,
                    "value": val,
                    "bbox": bbox,
                }
            )
            if count >= 6:
                break

    return found


def extract_tables_from_pages(pages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Extract structured tables across all pages using `parse_page_blocks`."""
    tables: List[Dict[str, Any]] = []
    for p in pages:
        page_no = p.get("page", 1)
        src = p.get("source_file")
        t_idx = 0
        for block in parse_page_blocks(p.get("text", "")):
            if block["type"] != "table":
                continue
            t_idx += 1
            rows = block["rows"]
            tables.append(
                {
                    "page": page_no,
                    "source_file": src,
                    "table_index": t_idx,
                    "headers": rows[0] if rows else [],
                    "rows": rows[1:] if len(rows) > 1 else [],
                    "row_count": len(rows),
                    "col_count": len(rows[0]) if rows else 0,
                }
            )
    return tables
