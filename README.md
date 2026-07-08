# PDFRedactionInspector

PDFRedactionInspector is a browser-only web app for detecting potentially unsafe PDF redactions. It checks whether readable text remains underneath black overlay objects and highlights the suspicious locations in a page preview.

## Features

- Runs entirely in the browser.
- Does not upload PDF files to a server.
- Detects black drawing objects and black redaction-like annotations.
- Warns when extractable text overlaps with black redaction candidates.
- Optionally runs OCR-based raster image analysis for scanned pages where text may show through a dark redaction.
- Shows page number, PDF coordinates, overlap ratio, and the detected text.
- Displays a page preview with highlighted redaction candidates and underlying text.
- Supports page navigation, zoom in/out buttons, zoom slider, and scrollable zoomed previews.
- Exports inspection results as JSON.

## Usage

Use the GitHub Pages version:

https://ytmknd.github.io/PDFRedactionInspector/

Open `index.html` in a modern browser, then select or drag and drop a PDF file. Inspection starts automatically after the file is selected.

The app can also be served from any static file server:

```bash
python -m http.server 8765 --bind 127.0.0.1
```

Then open:

```text
http://127.0.0.1:8765/index.html
```

## How It Works

The app uses PDF.js locally from `vendor/pdfjs`. It extracts page text, inspects PDF drawing operations and annotations, finds dark filled objects, and checks whether text character boxes overlap with those objects.

OCR image analysis is enabled by default, and its default sensitivity is set to the maximum value. In this mode, the app renders each page in the browser, finds black redaction candidates from PDF objects and dark raster regions, preprocesses only those blacked-out rectangles, and runs Tesseract.js OCR only on those regions. This helps flag scanned pages where underlying text is faintly visible through a dark overlay without running OCR over the whole page.

The page preview renders the PDF page, overlays extracted text, and marks:

- Orange: black redaction candidate
- Blue: OCR-based scanned-image transparency suspicion
- Red: detected text region

## Important Notes

This tool helps find common unsafe redaction mistakes, such as placing a black rectangle over text without actually removing the text from the PDF.

It is not a complete PDF security verifier. PDF internals are complex, and some documents may use unusual rendering, fonts, images, transparency, layers, or embedded content. OCR findings are heuristic and can produce false positives or miss low-contrast text. Treat warnings as actionable findings, and treat a clean result as a useful check rather than a formal guarantee.

OCR mode loads Tesseract.js and language data in the browser from a CDN. The selected PDF is still processed locally in the browser and is not uploaded by this app, but OCR mode requires network access unless those assets are vendored locally.

For sensitive documents, use a PDF editor that permanently removes redacted content, then verify the final PDF again.

## Project Files

- `index.html` - application markup
- `styles.css` - application styling
- `app.js` - PDF inspection and preview logic
- `vendor/pdfjs/` - local PDF.js runtime files

## License

MIT License. See `LICENSE`.
