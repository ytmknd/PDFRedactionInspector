# PDFRedactionInspector

PDFRedactionInspector is a browser-only web app for detecting potentially unsafe PDF redactions. It checks whether readable text remains underneath black overlay objects and highlights the suspicious locations in a page preview.

## Features

- Runs entirely in the browser.
- Does not upload PDF files to a server.
- Detects black drawing objects and black redaction-like annotations.
- Warns when extractable text overlaps with black redaction candidates.
- Shows page number, PDF coordinates, overlap ratio, and the detected text.
- Displays a page preview with highlighted redaction candidates and underlying text.
- Supports page navigation, zoom in/out buttons, zoom slider, and scrollable zoomed previews.
- Exports inspection results as JSON.

## Usage

Use the GitHub Pages version:

```text
https://ytmknd.github.io/PDFRedactionInspector/
```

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

The page preview renders the PDF page, overlays extracted text, and marks:

- Orange: black redaction candidate
- Red: extractable text underneath the candidate

## Important Notes

This tool helps find common unsafe redaction mistakes, such as placing a black rectangle over text without actually removing the text from the PDF.

It is not a complete PDF security verifier. PDF internals are complex, and some documents may use unusual rendering, fonts, images, transparency, layers, or embedded content. Treat warnings as actionable findings, and treat a clean result as a useful check rather than a formal guarantee.

For sensitive documents, use a PDF editor that permanently removes redacted content, then verify the final PDF again.

## Project Files

- `index.html` - application markup
- `styles.css` - application styling
- `app.js` - PDF inspection and preview logic
- `vendor/pdfjs/` - local PDF.js runtime files

## License

MIT License. See `LICENSE`.
