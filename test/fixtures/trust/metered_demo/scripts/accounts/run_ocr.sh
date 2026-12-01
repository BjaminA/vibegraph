#!/usr/bin/env bash
# Paid OCR over a company's filings.
set -euo pipefail
curl -s "https://ocr.example.org/jobs" -d "pages=all"
