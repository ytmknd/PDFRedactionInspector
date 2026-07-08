const pdfjsLib = window.pdfjsLib;

if (!pdfjsLib) {
  const status = document.getElementById("engineStatus");
  status.textContent = "PDFエンジン読込失敗";
  status.classList.add("error");
  throw new Error("PDF.js was not loaded.");
}

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "./vendor/pdfjs/pdf.worker.min.js";

const OPS = pdfjsLib.OPS;

const elements = {
  engineStatus: document.getElementById("engineStatus"),
  fileInput: document.getElementById("fileInput"),
  dropZone: document.getElementById("dropZone"),
  inspectButton: document.getElementById("inspectButton"),
  clearButton: document.getElementById("clearButton"),
  exportButton: document.getElementById("exportButton"),
  overlapThreshold: document.getElementById("overlapThreshold"),
  overlapValue: document.getElementById("overlapValue"),
  darknessThreshold: document.getElementById("darknessThreshold"),
  darknessValue: document.getElementById("darknessValue"),
  progressLabel: document.getElementById("progressLabel"),
  progressBar: document.getElementById("progressBar"),
  pageCount: document.getElementById("pageCount"),
  findingCount: document.getElementById("findingCount"),
  objectCount: document.getElementById("objectCount"),
  resultMessage: document.getElementById("resultMessage"),
  findingsBody: document.getElementById("findingsBody"),
  fileNameLabel: document.getElementById("fileNameLabel"),
  previewList: document.getElementById("previewList"),
  previewTemplate: document.getElementById("previewTemplate"),
  prevPageButton: document.getElementById("prevPageButton"),
  nextPageButton: document.getElementById("nextPageButton"),
  previewPageIndicator: document.getElementById("previewPageIndicator"),
  previewZoom: document.getElementById("previewZoom"),
  previewZoomValue: document.getElementById("previewZoomValue"),
  zoomOutButton: document.getElementById("zoomOutButton"),
  zoomInButton: document.getElementById("zoomInButton"),
};

let selectedFile = null;
let latestReport = null;
let inspectionRunId = 0;
let previewState = {
  pdf: null,
  findingsByPage: new Map(),
  currentPage: 0,
  pageCount: 0,
  zoom: 135,
  renderToken: 0,
};

elements.engineStatus.textContent = "PDFエンジン準備完了";
elements.engineStatus.classList.add("ready");

elements.overlapThreshold.addEventListener("input", () => {
  elements.overlapValue.textContent = `${elements.overlapThreshold.value}%`;
});

elements.darknessThreshold.addEventListener("input", () => {
  elements.darknessValue.textContent = elements.darknessThreshold.value;
});

elements.prevPageButton.addEventListener("click", () => {
  if (previewState.currentPage > 1) {
    previewState.currentPage -= 1;
    renderCurrentPreviewPage();
  }
});

elements.nextPageButton.addEventListener("click", () => {
  if (previewState.currentPage < previewState.pageCount) {
    previewState.currentPage += 1;
    renderCurrentPreviewPage();
  }
});

elements.previewZoom.addEventListener("input", () => {
  setPreviewZoom(Number(elements.previewZoom.value));
});

elements.zoomOutButton.addEventListener("click", () => {
  changePreviewZoom(-25);
});

elements.zoomInButton.addEventListener("click", () => {
  changePreviewZoom(25);
});

elements.fileInput.addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) {
    selectFile(file);
  }
});

["dragenter", "dragover"].forEach((eventName) => {
  elements.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropZone.classList.add("dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  elements.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropZone.classList.remove("dragging");
  });
});

elements.dropZone.addEventListener("drop", (event) => {
  const [file] = event.dataTransfer.files;
  if (file && isPdf(file)) {
    selectFile(file);
  } else {
    setProgress("PDFファイルを選択してください。", 0);
  }
});

elements.inspectButton.addEventListener("click", () => {
  if (selectedFile) {
    startInspection(selectedFile);
  }
});

elements.clearButton.addEventListener("click", resetApp);

elements.exportButton.addEventListener("click", () => {
  if (!latestReport) {
    return;
  }
  const blob = new Blob([JSON.stringify(latestReport, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${stripPdfExtension(latestReport.fileName)}-redaction-report.json`;
  link.click();
  URL.revokeObjectURL(url);
});

function isPdf(file) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function selectFile(file) {
  selectedFile = file;
  latestReport = null;
  elements.fileNameLabel.textContent = file.name;
  elements.inspectButton.disabled = false;
  elements.clearButton.disabled = false;
  elements.exportButton.disabled = true;
  resetResults();
  setProgress(`${file.name} を選択しました。`, 0);
  startInspection(file);
}

function resetApp() {
  inspectionRunId += 1;
  resetPreviewState();
  selectedFile = null;
  latestReport = null;
  elements.fileInput.value = "";
  elements.fileNameLabel.textContent = "未選択";
  elements.inspectButton.disabled = true;
  elements.clearButton.disabled = true;
  elements.exportButton.disabled = true;
  elements.engineStatus.textContent = "PDFエンジン準備完了";
  elements.engineStatus.classList.remove("error");
  elements.engineStatus.classList.add("ready");
  resetResults();
  setProgress("PDFを選択してください。", 0);
}

function startInspection(file) {
  const runId = inspectionRunId + 1;
  inspectionRunId = runId;
  inspectPdf(file, runId).catch((error) => {
    if (runId !== inspectionRunId) {
      return;
    }
    console.error(error);
    elements.inspectButton.disabled = false;
    elements.engineStatus.textContent = "検査エラー";
    elements.engineStatus.classList.add("error");
    setProgress("PDFの解析に失敗しました。ファイルが破損しているか、暗号化されている可能性があります。", 0);
  });
}

function resetResults() {
  resetPreviewState();
  elements.pageCount.textContent = "0";
  elements.findingCount.textContent = "0";
  elements.objectCount.textContent = "0";
  elements.resultMessage.textContent =
    "黒塗りされたPDFを読み込むと、ページ番号・座標・該当テキストをここに表示します。";
  elements.findingsBody.innerHTML =
    '<tr><td colspan="5" class="empty-cell">まだ検査結果はありません。</td></tr>';
  elements.previewList.innerHTML =
    '<div class="empty-preview">警告が検出されたページをここに表示します。</div>';
  resetPreviewControls();
}

function resetPreviewState() {
  previewState = {
    pdf: null,
    findingsByPage: new Map(),
    currentPage: 0,
    pageCount: 0,
    zoom: Number(elements.previewZoom.value),
    renderToken: previewState.renderToken + 1,
  };
}

function resetPreviewControls() {
  elements.prevPageButton.disabled = true;
  elements.nextPageButton.disabled = true;
  elements.previewZoom.disabled = true;
  elements.zoomOutButton.disabled = true;
  elements.zoomInButton.disabled = true;
  elements.previewPageIndicator.textContent = "ページ 0 / 0";
  elements.previewZoomValue.textContent = `${elements.previewZoom.value}%`;
}

async function inspectPdf(file, runId = inspectionRunId) {
  elements.inspectButton.disabled = true;
  elements.exportButton.disabled = true;
  elements.engineStatus.textContent = "検査中";
  elements.engineStatus.classList.remove("error");
  setProgress("PDFを読み込んでいます。", 4);

  const data = await file.arrayBuffer();
  if (runId !== inspectionRunId) {
    return;
  }
  const pdf = await pdfjsLib.getDocument({
    data,
    cMapUrl: "./vendor/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "./vendor/pdfjs/standard_fonts/",
  }).promise;
  const overlapThreshold = Number(elements.overlapThreshold.value) / 100;
  const darknessThreshold = Number(elements.darknessThreshold.value);

  const report = {
    appName: "PDFRedactionInspector",
    fileName: file.name,
    inspectedAt: new Date().toISOString(),
    settings: {
      overlapThreshold,
      darknessThreshold,
    },
    pageCount: pdf.numPages,
    blackObjectCount: 0,
    findings: [],
    pages: [],
  };

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    if (runId !== inspectionRunId) {
      return;
    }
    setProgress(`ページ ${pageNumber} / ${pdf.numPages} を解析しています。`, 8 + (pageNumber / pdf.numPages) * 72);
    const page = await pdf.getPage(pageNumber);
    const pageResult = await inspectPage(page, pageNumber, {
      overlapThreshold,
      darknessThreshold,
    });
    report.blackObjectCount += pageResult.blackObjects.length;
    report.findings.push(...pageResult.findings);
    report.pages.push({
      pageNumber,
      width: pageResult.viewport.width,
      height: pageResult.viewport.height,
      blackObjectCount: pageResult.blackObjects.length,
      findingCount: pageResult.findings.length,
    });
  }

  if (runId !== inspectionRunId) {
    return;
  }
  latestReport = report;
  renderReport(report);

  setProgress("ページプレビューを描画しています。", 88);
  await renderPreviews(pdf, report.findings);

  if (runId !== inspectionRunId) {
    return;
  }
  setProgress("検査が完了しました。", 100);
  elements.inspectButton.disabled = false;
  elements.exportButton.disabled = false;
  elements.engineStatus.textContent = "PDFエンジン準備完了";
}

async function inspectPage(page, pageNumber, settings) {
  const viewport = page.getViewport({ scale: 1 });
  const [textContent, operatorList, annotations] = await Promise.all([
    page.getTextContent({ includeMarkedContent: true }),
    page.getOperatorList(),
    page.getAnnotations({ intent: "display" }),
  ]);

  const textItems = extractTextItems(textContent, viewport);
  const blackObjects = [
    ...extractBlackObjects(operatorList, viewport, settings.darknessThreshold),
    ...extractBlackAnnotations(annotations, viewport, settings.darknessThreshold),
  ].filter((object) => object.rect.width > 2 && object.rect.height > 2);

  const findings = buildFindings(pageNumber, blackObjects, textItems, viewport, settings.overlapThreshold);

  return {
    viewport,
    textItems,
    blackObjects,
    findings,
  };
}

function extractTextItems(textContent, viewport) {
  return textContent.items
    .filter((item) => item.str && item.str.trim())
    .map((item, index) => {
      const text = item.str;
      const transform = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.max(Math.abs(transform[3]), Math.abs(item.height || 0), 1);
      const width = Math.max(Math.abs(item.width || 0) * viewport.scale, 1);
      const rect = normalizeRect({
        x: transform[4],
        y: transform[5] - fontHeight,
        width,
        height: fontHeight,
      });
      return {
        id: `t${index}`,
        index,
        text: text.trim(),
        rawText: text,
        rect,
        chars: splitTextItemIntoChars(text, rect, index),
      };
    })
    .filter((item) => item.rect.width > 0 && item.rect.height > 0);
}

function splitTextItemIntoChars(text, rect, itemIndex) {
  const chars = Array.from(text);
  if (chars.length === 0) {
    return [];
  }

  const charWidth = rect.width / chars.length;
  return chars.map((char, charIndex) => ({
    id: `t${itemIndex}c${charIndex}`,
    itemIndex,
    charIndex,
    text: char,
    rect: normalizeRect({
      x: rect.x + charWidth * charIndex,
      y: rect.y,
      width: charWidth,
      height: rect.height,
    }),
  }));
}

function extractBlackObjects(operatorList, viewport, darknessThreshold) {
  const objects = [];
  const stack = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  let fillColor = [0, 0, 0];
  let fillAlpha = 1;
  let pendingPath = null;

  for (let index = 0; index < operatorList.fnArray.length; index += 1) {
    const fn = operatorList.fnArray[index];
    const args = operatorList.argsArray[index] || [];

    if (fn === OPS.save) {
      stack.push({ ctm: [...ctm], fillColor: [...fillColor], fillAlpha });
    } else if (fn === OPS.restore) {
      const previous = stack.pop();
      if (previous) {
        ctm = previous.ctm;
        fillColor = previous.fillColor;
        fillAlpha = previous.fillAlpha;
      }
    } else if (fn === OPS.transform) {
      ctm = multiplyMatrix(ctm, args);
    } else if (fn === OPS.setFillRGBColor) {
      fillColor = normalizeRgb(args);
    } else if (fn === OPS.setFillGray) {
      const gray = normalizeColorValue(args[0]);
      fillColor = [gray, gray, gray];
    } else if (fn === OPS.setFillCMYKColor) {
      fillColor = cmykToRgb(args);
    } else if (fn === OPS.setFillColorN) {
      fillColor = colorNToRgb(args);
    } else if (fn === OPS.setGState) {
      const state = Array.isArray(args[0]) ? args[0] : args;
      for (const entry of state) {
        if (Array.isArray(entry) && entry[0] === "ca" && Number.isFinite(entry[1])) {
          fillAlpha = entry[1];
        }
      }
    } else if (fn === OPS.constructPath) {
      pendingPath = pathToRect(args, ctm, viewport);
    } else if (isFillOperation(fn)) {
      if (pendingPath && isDarkColor(fillColor, fillAlpha, darknessThreshold)) {
        objects.push({
          id: `o${objects.length + 1}`,
          type: "描画オブジェクト",
          source: "operator",
          rect: pendingPath.viewportRect,
          pdfRect: pendingPath.pdfRect,
          color: fillColor,
          alpha: fillAlpha,
        });
      }
      pendingPath = null;
    } else if (isPathEndingOperation(fn)) {
      pendingPath = null;
    }
  }

  return objects;
}

function extractBlackAnnotations(annotations, viewport, darknessThreshold) {
  return annotations
    .filter((annotation) => {
      const subtype = annotation.subtype || annotation.annotationType;
      const hasRedactionSubtype = String(subtype).toLowerCase().includes("redact");
      const colors = [annotation.color, annotation.interiorColor].filter(Boolean);
      return hasRedactionSubtype || colors.some((color) => isDarkColor(Array.from(color), 1, darknessThreshold));
    })
    .map((annotation, index) => {
      const rect = viewportRectFromPdfRect(annotation.rect, viewport);
      return {
        id: `a${index + 1}`,
        type: "注釈オブジェクト",
        source: "annotation",
        rect,
        pdfRect: toPdfRect(rect, viewport),
        color: annotation.interiorColor || annotation.color || [0, 0, 0],
        alpha: 1,
      };
    });
}

function buildFindings(pageNumber, blackObjects, textItems, viewport, overlapThreshold) {
  const findings = [];
  const textChars = textItems.flatMap((textItem) => textItem.chars);

  for (const object of blackObjects) {
    const overlappedChars = textChars
      .map((charItem) => {
        const intersection = intersectRects(object.rect, charItem.rect);
        const ratio = intersection ? area(intersection) / area(charItem.rect) : 0;
        return { ...charItem, overlapRatio: ratio };
      })
      .filter((charItem) => charItem.overlapRatio >= overlapThreshold)
      .sort(sortTextChars);

    const visibleChars = overlappedChars.filter((charItem) => charItem.text.trim());
    if (visibleChars.length === 0) {
      continue;
    }

    const maxOverlap = Math.max(...visibleChars.map((item) => item.overlapRatio));
    const text = compactText(joinTextChars(overlappedChars));
    findings.push({
      id: `p${pageNumber}-${object.id}`,
      pageNumber,
      type: object.type,
      objectRect: object.rect,
      pdfRect: object.pdfRect || toPdfRect(object.rect, viewport),
      textRects: visibleChars.map((item) => item.rect),
      overlapRatio: maxOverlap,
      text,
      textItemCount: visibleChars.length,
    });
  }

  return findings;
}

function sortTextChars(first, second) {
  const lineTolerance = Math.max(first.rect.height, second.rect.height) * 0.55;
  if (Math.abs(first.rect.y - second.rect.y) > lineTolerance) {
    return first.rect.y - second.rect.y;
  }
  return first.rect.x - second.rect.x;
}

function joinTextChars(chars) {
  const sorted = [...chars].sort((a, b) => a.itemIndex - b.itemIndex || a.charIndex - b.charIndex);
  return sorted.map((charItem) => charItem.text).join("");
}

function pathToRect(args, ctm, viewport) {
  const pathOps = args[0] || [];
  const pathArgs = args[1] || [];

  const points = [];
  let offset = 0;

  for (const op of pathOps) {
    if (op === OPS.rectangle) {
      const x = pathArgs[offset++];
      const y = pathArgs[offset++];
      const width = pathArgs[offset++];
      const height = pathArgs[offset++];
      addPoint(points, x, y);
      addPoint(points, x + width, y);
      addPoint(points, x + width, y + height);
      addPoint(points, x, y + height);
    } else if (op === OPS.moveTo || op === OPS.lineTo) {
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
    } else if (op === OPS.curveTo) {
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
    } else if (op === OPS.curveTo2) {
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
    } else if (op === OPS.curveTo3) {
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
      addPoint(points, pathArgs[offset++], pathArgs[offset++]);
    }
  }

  if (points.length === 0) {
    return null;
  }

  const transformed = points.map(([x, y]) => transformPoint(ctm, x, y));
  const pdfBounds = boundsFromPoints(transformed);
  return rectFromPdfBounds(pdfBounds, [1, 0, 0, 1, 0, 0], viewport);
}

function rectFromPdfBounds(bounds, ctm, viewport) {
  const [minX, minY, maxX, maxY] = bounds;
  const pdfPoints = [
    transformPoint(ctm, minX, minY),
    transformPoint(ctm, maxX, minY),
    transformPoint(ctm, maxX, maxY),
    transformPoint(ctm, minX, maxY),
  ];
  const viewportPoints = pdfPoints.map(([x, y]) => viewport.convertToViewportPoint(x, y));
  const viewportBounds = boundsFromPoints(viewportPoints);
  const viewportRect = rectFromBounds(viewportBounds);
  return {
    viewportRect,
    pdfRect: toPdfRect(viewportRect, viewport),
  };
}

function viewportRectFromPdfRect(pdfRect, viewport) {
  const viewportBounds = viewport.convertToViewportRectangle(pdfRect);
  return rectFromBounds(viewportBounds);
}

function toPdfRect(rect, viewport) {
  const topLeft = viewport.convertToPdfPoint(rect.x, rect.y);
  const bottomRight = viewport.convertToPdfPoint(rect.x + rect.width, rect.y + rect.height);
  const minX = Math.min(topLeft[0], bottomRight[0]);
  const minY = Math.min(topLeft[1], bottomRight[1]);
  const maxX = Math.max(topLeft[0], bottomRight[0]);
  const maxY = Math.max(topLeft[1], bottomRight[1]);
  return [minX, minY, maxX, maxY].map((value) => round(value, 2));
}

function addPoint(points, x, y) {
  if (Number.isFinite(x) && Number.isFinite(y)) {
    points.push([x, y]);
  }
}

function boundsFromPoints(points) {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function rectFromBounds(bounds) {
  const [x1, y1, x2, y2] = bounds;
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  return normalizeRect({
    x,
    y,
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  });
}

function normalizeRect(rect) {
  return {
    x: round(rect.x, 3),
    y: round(rect.y, 3),
    width: round(rect.width, 3),
    height: round(rect.height, 3),
  };
}

function multiplyMatrix(first, second) {
  return [
    first[0] * second[0] + first[2] * second[1],
    first[1] * second[0] + first[3] * second[1],
    first[0] * second[2] + first[2] * second[3],
    first[1] * second[2] + first[3] * second[3],
    first[0] * second[4] + first[2] * second[5] + first[4],
    first[1] * second[4] + first[3] * second[5] + first[5],
  ];
}

function transformPoint(matrix, x, y) {
  return [
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5],
  ];
}

function isFillOperation(fn) {
  return fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke || fn === OPS.eoFillStroke;
}

function isPathEndingOperation(fn) {
  return fn === OPS.endPath || fn === OPS.stroke || fn === OPS.closeStroke;
}

function normalizeRgb(values) {
  return [
    normalizeColorValue(values[0]),
    normalizeColorValue(values[1]),
    normalizeColorValue(values[2]),
  ];
}

function normalizeColorValue(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return numeric <= 1 ? numeric * 255 : numeric;
}

function cmykToRgb(values) {
  const [c, m, y, k] = values.map((value) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.min(1, numeric)) : 0;
  });
  return [
    255 * (1 - c) * (1 - k),
    255 * (1 - m) * (1 - k),
    255 * (1 - y) * (1 - k),
  ];
}

function colorNToRgb(values) {
  const numericValues = values.flat ? values.flat() : values;
  if (!numericValues.length) {
    return [0, 0, 0];
  }
  const normalized = numericValues.map(normalizeColorValue);
  if (normalized.length === 1) {
    return [normalized[0], normalized[0], normalized[0]];
  }
  return normalizeRgb(normalized);
}

function isDarkColor(color, alpha, darknessThreshold) {
  if (!color || alpha < 0.55) {
    return false;
  }
  const rgb = normalizeRgb(color);
  const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return luminance <= darknessThreshold;
}

function intersectRects(first, second) {
  const x1 = Math.max(first.x, second.x);
  const y1 = Math.max(first.y, second.y);
  const x2 = Math.min(first.x + first.width, second.x + second.width);
  const y2 = Math.min(first.y + first.height, second.y + second.height);
  if (x2 <= x1 || y2 <= y1) {
    return null;
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

function area(rect) {
  return Math.max(rect.width, 0) * Math.max(rect.height, 0);
}

function compactText(text) {
  const compacted = text.replace(/\s+/g, " ").trim();
  return compacted.length > 180 ? `${compacted.slice(0, 177)}...` : compacted;
}

function renderReport(report) {
  elements.pageCount.textContent = String(report.pageCount);
  elements.findingCount.textContent = String(report.findings.length);
  elements.objectCount.textContent = String(report.blackObjectCount);

  if (report.findings.length > 0) {
    elements.resultMessage.textContent =
      "黒塗り候補の下に抽出可能なテキストが残っています。該当箇所をPDF編集ツールで実体削除してください。";
  } else {
    elements.resultMessage.textContent =
      "設定された条件では、黒塗り候補の下に残った抽出可能テキストは見つかりませんでした。";
  }

  if (report.findings.length === 0) {
    elements.findingsBody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">警告はありません。</td></tr>';
    return;
  }

  elements.findingsBody.innerHTML = report.findings
    .map((finding) => {
      const [x1, y1, x2, y2] = finding.pdfRect;
      return `<tr>
        <td>${finding.pageNumber}</td>
        <td>x:${round(x1, 1)} y:${round(y1, 1)} w:${round(x2 - x1, 1)} h:${round(y2 - y1, 1)} pt</td>
        <td>${Math.round(finding.overlapRatio * 100)}%</td>
        <td class="text-excerpt">${escapeHtml(finding.text)}</td>
        <td><span class="tag">${finding.type}</span></td>
      </tr>`;
    })
    .join("");
}

async function renderPreviews(pdf, findings) {
  const firstFindingPage = findings.length > 0 ? findings[0].pageNumber : 1;
  previewState.pdf = pdf;
  previewState.findingsByPage = groupBy(findings, (finding) => finding.pageNumber);
  previewState.pageCount = pdf.numPages;
  previewState.currentPage = Math.min(Math.max(firstFindingPage, 1), pdf.numPages);
  previewState.zoom = Number(elements.previewZoom.value);
  elements.previewZoom.disabled = false;
  await renderCurrentPreviewPage();
}

async function renderCurrentPreviewPage() {
  if (!previewState.pdf || previewState.currentPage < 1) {
    elements.previewList.innerHTML =
      '<div class="empty-preview">PDFを読み込むとページプレビューを表示します。</div>';
    updatePreviewControls();
    return;
  }

  const token = previewState.renderToken + 1;
  previewState.renderToken = token;
  const pageNumber = previewState.currentPage;
  const pageFindings = previewState.findingsByPage.get(pageNumber) || [];

  updatePreviewControls();
  elements.previewList.innerHTML = '<div class="empty-preview">ページを描画しています。</div>';

  const page = await previewState.pdf.getPage(pageNumber);
  if (token !== previewState.renderToken) {
    return;
  }

  const viewport = page.getViewport({ scale: previewState.zoom / 100 });
  const fragment = elements.previewTemplate.content.cloneNode(true);
  const article = fragment.querySelector(".page-preview");
  const heading = fragment.querySelector("h3");
  const meta = fragment.querySelector(".page-preview-header span");
  const surface = fragment.querySelector(".page-surface");
  const canvas = fragment.querySelector("canvas");
  const textLayer = fragment.querySelector(".text-layer");
  const overlay = fragment.querySelector(".overlay");
  const context = canvas.getContext("2d");

  heading.textContent = `ページ ${pageNumber}`;
  meta.textContent = `${pageFindings.length} 件の警告`;
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  surface.style.width = `${viewport.width}px`;
  surface.style.height = `${viewport.height}px`;
  textLayer.style.width = `${viewport.width}px`;
  textLayer.style.height = `${viewport.height}px`;
  overlay.style.width = `${viewport.width}px`;
  overlay.style.height = `${viewport.height}px`;

  await page.render({ canvasContext: context, viewport }).promise;
  await renderPreviewTextLayer(page, viewport, textLayer);

  if (token !== previewState.renderToken) {
    return;
  }

  for (const finding of pageFindings) {
    overlay.appendChild(createHighlight(scaleRect(finding.objectRect, viewport.scale), "highlight-redaction"));
    for (const textRect of finding.textRects) {
      overlay.appendChild(createHighlight(scaleRect(textRect, viewport.scale), "highlight-text"));
    }
  }

  elements.previewList.innerHTML = "";
  elements.previewList.appendChild(article);
  updatePreviewControls();
}

function updatePreviewControls() {
  const hasPreview = Boolean(previewState.pdf) && previewState.pageCount > 0;
  const minZoom = Number(elements.previewZoom.min);
  const maxZoom = Number(elements.previewZoom.max);
  elements.prevPageButton.disabled = !hasPreview || previewState.currentPage <= 1;
  elements.nextPageButton.disabled = !hasPreview || previewState.currentPage >= previewState.pageCount;
  elements.previewZoom.disabled = !hasPreview;
  elements.zoomOutButton.disabled = !hasPreview || previewState.zoom <= minZoom;
  elements.zoomInButton.disabled = !hasPreview || previewState.zoom >= maxZoom;
  elements.previewPageIndicator.textContent = hasPreview
    ? `ページ ${previewState.currentPage} / ${previewState.pageCount}`
    : "ページ 0 / 0";
  elements.previewZoomValue.textContent = `${previewState.zoom}%`;
}

function changePreviewZoom(delta) {
  setPreviewZoom(previewState.zoom + delta);
}

function setPreviewZoom(value) {
  const minZoom = Number(elements.previewZoom.min);
  const maxZoom = Number(elements.previewZoom.max);
  const clamped = Math.max(minZoom, Math.min(maxZoom, value));
  previewState.zoom = Math.round(clamped);
  elements.previewZoom.value = String(previewState.zoom);
  elements.previewZoomValue.textContent = `${previewState.zoom}%`;
  updatePreviewControls();
  if (previewState.pdf) {
    renderCurrentPreviewPage();
  }
}

async function renderPreviewTextLayer(page, viewport, textLayer) {
  const textContent = await page.getTextContent({ includeMarkedContent: true });
  const textItems = extractTextItems(textContent, viewport);

  for (const textItem of textItems) {
    const element = document.createElement("span");
    element.className = "page-text-item";
    element.textContent = textItem.text;
    element.style.left = `${textItem.rect.x}px`;
    element.style.top = `${textItem.rect.y}px`;
    element.style.width = `${textItem.rect.width}px`;
    element.style.height = `${textItem.rect.height}px`;
    element.style.fontSize = `${Math.max(textItem.rect.height * 0.92, 4)}px`;
    textLayer.appendChild(element);
  }
}

function createHighlight(rect, className) {
  const element = document.createElement("div");
  element.className = className;
  element.style.left = `${rect.x}px`;
  element.style.top = `${rect.y}px`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
  return element;
}

function scaleRect(rect, scale) {
  return {
    x: rect.x * scale,
    y: rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

function groupBy(items, keyGetter) {
  const map = new Map();
  for (const item of items) {
    const key = keyGetter(item);
    if (!map.has(key)) {
      map.set(key, []);
    }
    map.get(key).push(item);
  }
  return map;
}

function setProgress(message, percent) {
  elements.progressLabel.textContent = message;
  elements.progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

function stripPdfExtension(fileName) {
  return fileName.replace(/\.pdf$/i, "");
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function round(value, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

window.PDFRedactionInspector = {
  inspectPdf,
  resetApp,
};
