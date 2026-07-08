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
const OCR_RENDER_SCALE = 2;
const OCR_MAX_CANDIDATES_PER_PAGE = 24;
const OCR_MIN_CONFIDENCE = 22;
const OCR_MIN_TEXT_LENGTH = 2;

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
  ocrEnabled: document.getElementById("ocrEnabled"),
  ocrLanguage: document.getElementById("ocrLanguage"),
  ocrSensitivity: document.getElementById("ocrSensitivity"),
  ocrSensitivityValue: document.getElementById("ocrSensitivityValue"),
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

elements.ocrEnabled.checked = true;
elements.ocrSensitivity.value = elements.ocrSensitivity.max;
elements.ocrSensitivityValue.textContent = elements.ocrSensitivity.value;

elements.ocrSensitivity.addEventListener("input", () => {
  elements.ocrSensitivityValue.textContent = elements.ocrSensitivity.value;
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
  elements.ocrEnabled.checked = true;
  elements.ocrSensitivity.value = elements.ocrSensitivity.max;
  elements.ocrSensitivityValue.textContent = elements.ocrSensitivity.value;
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
  let ocrWorker = null;
  elements.inspectButton.disabled = true;
  elements.exportButton.disabled = true;
  elements.engineStatus.textContent = "検査中";
  elements.engineStatus.classList.remove("error");
  setProgress("PDFを読み込んでいます。", 4);

  const data = await file.arrayBuffer();
  if (runId !== inspectionRunId) {
    await terminateOcrWorker(ocrWorker);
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
  const ocrEnabled = Boolean(elements.ocrEnabled.checked);
  const ocrLanguage = normalizeOcrLanguage(elements.ocrLanguage.value);
  const ocrSensitivity = Number(elements.ocrSensitivity.value);
  let ocrStatus = ocrEnabled ? "enabled" : "disabled";
  let ocrError = null;

  if (ocrEnabled) {
    if (!isOcrRuntimeAvailable()) {
      ocrStatus = "unavailable";
      ocrError = "Tesseract.js was not loaded.";
    } else {
      try {
        setProgress("OCRエンジンを準備しています。", 6);
        ocrWorker = await createOcrWorker(ocrLanguage);
      } catch (error) {
        console.warn(error);
        ocrStatus = "unavailable";
        ocrError = error.message || String(error);
      }
    }
  }

  const report = {
    appName: "PDFRedactionInspector",
    fileName: file.name,
    inspectedAt: new Date().toISOString(),
    settings: {
      overlapThreshold,
      darknessThreshold,
      ocrEnabled,
      ocrLanguage,
      ocrSensitivity,
    },
    ocr: {
      enabled: ocrEnabled,
      status: ocrStatus,
      language: ocrLanguage,
      sensitivity: ocrSensitivity,
      error: ocrError,
    },
    pageCount: pdf.numPages,
    blackObjectCount: 0,
    ocrCandidateCount: 0,
    findings: [],
    pages: [],
  };

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    if (runId !== inspectionRunId) {
      await terminateOcrWorker(ocrWorker);
      return;
    }
    setProgress(`ページ ${pageNumber} / ${pdf.numPages} を解析しています。`, 8 + (pageNumber / pdf.numPages) * 72);
    const page = await pdf.getPage(pageNumber);
    const pageResult = await inspectPage(page, pageNumber, {
      overlapThreshold,
      darknessThreshold,
      ocrEnabled: Boolean(ocrWorker),
      ocrLanguage,
      ocrSensitivity,
      ocrWorker,
    });
    report.blackObjectCount += pageResult.blackObjects.length;
    report.ocrCandidateCount += pageResult.ocrCandidateCount || 0;
    report.findings.push(...pageResult.findings);
    report.pages.push({
      pageNumber,
      width: pageResult.viewport.width,
      height: pageResult.viewport.height,
      blackObjectCount: pageResult.blackObjects.length,
      ocrCandidateCount: pageResult.ocrCandidateCount || 0,
      findingCount: pageResult.findings.length,
    });
  }

  if (runId !== inspectionRunId) {
    await terminateOcrWorker(ocrWorker);
    return;
  }
  latestReport = report;
  renderReport(report);

  setProgress("ページプレビューを描画しています。", 88);
  await renderPreviews(pdf, report.findings);

  if (runId !== inspectionRunId) {
    await terminateOcrWorker(ocrWorker);
    return;
  }
  setProgress("検査が完了しました。", 100);
  elements.inspectButton.disabled = false;
  elements.exportButton.disabled = false;
  elements.engineStatus.textContent = "PDFエンジン準備完了";
  await terminateOcrWorker(ocrWorker);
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
  let ocrCandidateCount = 0;

  if (settings.ocrEnabled && settings.ocrWorker) {
    const ocrResult = await inspectRasterOcrRedactions(page, pageNumber, viewport, blackObjects, settings);
    ocrCandidateCount = ocrResult.candidateCount;
    findings.push(...ocrResult.findings);
  }

  return {
    viewport,
    textItems,
    blackObjects,
    ocrCandidateCount,
    findings,
  };
}

function normalizeOcrLanguage(value) {
  const normalized = String(value || "").trim().replace(/\s+/g, "");
  return normalized || "eng";
}

function isOcrRuntimeAvailable() {
  return Boolean(window.Tesseract && typeof window.Tesseract.createWorker === "function");
}

async function createOcrWorker(language) {
  const tesseract = window.Tesseract;
  let worker;

  try {
    worker = await tesseract.createWorker(language, 1, { logger: () => {} });
  } catch (error) {
    worker = tesseract.createWorker({ logger: () => {} });
    if (typeof worker.load === "function") {
      await worker.load();
    }
    if (typeof worker.loadLanguage === "function") {
      await worker.loadLanguage(language);
    }
    if (typeof worker.initialize === "function") {
      await worker.initialize(language);
    }
  }

  if (worker && typeof worker.setParameters === "function") {
    await worker.setParameters({
      preserve_interword_spaces: "1",
      tessedit_pageseg_mode: "6",
    });
  }

  return worker;
}

async function terminateOcrWorker(worker) {
  if (worker && typeof worker.terminate === "function") {
    await worker.terminate();
  }
}

async function inspectRasterOcrRedactions(page, pageNumber, viewport, blackObjects, settings) {
  const renderViewport = page.getViewport({ scale: OCR_RENDER_SCALE });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(renderViewport.width));
  canvas.height = Math.max(1, Math.floor(renderViewport.height));

  const context = canvas.getContext("2d", { willReadFrequently: true });
  await page.render({ canvasContext: context, viewport: renderViewport }).promise;

  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const candidates = buildOcrTargetCandidates(
    extractRasterRedactionCandidates(imageData, OCR_RENDER_SCALE, settings),
    blackObjects,
    canvas.width,
    canvas.height,
    OCR_RENDER_SCALE
  );
  const findings = [];

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const crop = createOcrCropCanvas(canvas, candidate, settings);
    let result;
    try {
      result = await settings.ocrWorker.recognize(crop.canvas);
    } catch (error) {
      console.warn("OCR failed for candidate", error);
      continue;
    }
    const data = result && result.data ? result.data : result;
    const text = normalizeRecognizedText(data && data.text);
    const confidence = getOcrConfidence(data);

    if (!isUsefulOcrText(text, confidence, settings.ocrSensitivity)) {
      continue;
    }

    const textRects = getOcrTextRects(data, crop, OCR_RENDER_SCALE);
    findings.push({
      id: `p${pageNumber}-ocr${findings.length + 1}`,
      pageNumber,
      type: "画像OCR透け検知",
      source: "ocr-raster",
      objectRect: candidate.rect,
      pdfRect: toPdfRect(candidate.rect, viewport),
      textRects: textRects.length ? textRects : [candidate.rect],
      overlapRatio: Math.max(0, Math.min(1, confidence / 100)),
      ocrConfidence: confidence,
      ocrTextureScore: candidate.textureScore,
      text,
      textItemCount: textRects.length || 1,
    });
  }

  return {
    candidateCount: candidates.length,
    findings,
  };
}

function extractRasterRedactionCandidates(imageData, renderScale, settings) {
  const cellSize = 4;
  const width = imageData.width;
  const height = imageData.height;
  const gridWidth = Math.ceil(width / cellSize);
  const gridHeight = Math.ceil(height / cellSize);
  const dark = new Uint8Array(gridWidth * gridHeight);
  const visited = new Uint8Array(gridWidth * gridHeight);
  const threshold = getRasterDarknessThreshold(settings);

  for (let gy = 0; gy < gridHeight; gy += 1) {
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const sample = sampleCellDarkness(imageData, gx * cellSize, gy * cellSize, cellSize, threshold);
      if (sample.average <= threshold && sample.blackRatio >= 0.28) {
        dark[gy * gridWidth + gx] = 1;
      }
    }
  }

  const candidates = [];
  for (let gy = 0; gy < gridHeight; gy += 1) {
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const start = gy * gridWidth + gx;
      if (!dark[start] || visited[start]) {
        continue;
      }

      const component = collectDarkComponent(dark, visited, gridWidth, gridHeight, gx, gy);
      const candidate = componentToRasterCandidate(component, cellSize, width, height, renderScale, imageData, threshold);
      if (candidate) {
        candidates.push(candidate);
      }
    }
  }

  return mergeRasterCandidates(candidates)
    .sort((first, second) => area(second.rect) - area(first.rect))
    .slice(0, OCR_MAX_CANDIDATES_PER_PAGE);
}

function buildOcrTargetCandidates(rasterCandidates, blackObjects, imageWidth, imageHeight, renderScale) {
  const objectCandidates = blackObjects
    .map((object) => blackObjectToOcrCandidate(object, imageWidth, imageHeight, renderScale))
    .filter(Boolean);

  return mergeRasterCandidates([...rasterCandidates, ...objectCandidates])
    .sort((first, second) => area(second.rect) - area(first.rect))
    .slice(0, OCR_MAX_CANDIDATES_PER_PAGE);
}

function blackObjectToOcrCandidate(object, imageWidth, imageHeight, renderScale) {
  const rect = normalizeRect(object.rect);
  if (rect.width < 2 || rect.height < 2) {
    return null;
  }

  const x = Math.max(0, Math.floor(rect.x * renderScale));
  const y = Math.max(0, Math.floor(rect.y * renderScale));
  const width = Math.min(imageWidth, Math.ceil((rect.x + rect.width) * renderScale)) - x;
  const height = Math.min(imageHeight, Math.ceil((rect.y + rect.height) * renderScale)) - y;

  if (width <= 1 || height <= 1) {
    return null;
  }

  return {
    rect,
    canvasRect: { x, y, width, height },
    fillRatio: 1,
    textureScore: 1,
  };
}

function sampleCellDarkness(imageData, x, y, size, threshold) {
  const data = imageData.data;
  let total = 0;
  let count = 0;
  let blackCount = 0;
  const xLimit = Math.min(imageData.width, x + size);
  const yLimit = Math.min(imageData.height, y + size);

  for (let yy = y; yy < yLimit; yy += 2) {
    for (let xx = x; xx < xLimit; xx += 2) {
      const offset = (yy * imageData.width + xx) * 4;
      const luminance = rgbToLuminance(data[offset], data[offset + 1], data[offset + 2]);
      total += luminance;
      if (luminance <= threshold) {
        blackCount += 1;
      }
      count += 1;
    }
  }

  return {
    average: count ? total / count : 255,
    blackRatio: count ? blackCount / count : 0,
  };
}

function collectDarkComponent(dark, visited, gridWidth, gridHeight, startX, startY) {
  const stack = [[startX, startY]];
  let minX = startX;
  let minY = startY;
  let maxX = startX;
  let maxY = startY;
  let count = 0;

  visited[startY * gridWidth + startX] = 1;

  while (stack.length) {
    const [x, y] = stack.pop();
    count += 1;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);

    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= gridWidth || ny >= gridHeight) {
        continue;
      }
      const offset = ny * gridWidth + nx;
      if (!dark[offset] || visited[offset]) {
        continue;
      }
      visited[offset] = 1;
      stack.push([nx, ny]);
    }
  }

  return { minX, minY, maxX, maxY, count };
}

function componentToRasterCandidate(component, cellSize, imageWidth, imageHeight, renderScale, imageData, threshold) {
  const x = component.minX * cellSize;
  const y = component.minY * cellSize;
  const width = Math.min(imageWidth, (component.maxX + 1) * cellSize) - x;
  const height = Math.min(imageHeight, (component.maxY + 1) * cellSize) - y;
  const fillRatio = component.count / ((component.maxX - component.minX + 1) * (component.maxY - component.minY + 1));
  const rect = normalizeRect({
    x: x / renderScale,
    y: y / renderScale,
    width: width / renderScale,
    height: height / renderScale,
  });
  const rectArea = area(rect);
  const aspectRatio = rect.width / Math.max(rect.height, 1);

  if (rect.width < 18 || rect.height < 7 || rectArea < 160 || fillRatio < 0.34) {
    return null;
  }
  if (aspectRatio < 1.15 && rectArea < 1400) {
    return null;
  }

  const stats = measureRasterRegionStats(imageData, { x, y, width, height }, threshold);
  if (stats.textureScore < 0.02 || stats.blackRatio < 0.42 || stats.averageLuminance > threshold + 12) {
    return null;
  }

  return {
    rect,
    canvasRect: { x, y, width, height },
    fillRatio,
    textureScore: stats.textureScore,
    blackRatio: stats.blackRatio,
    averageLuminance: stats.averageLuminance,
  };
}

function measureRasterRegionStats(imageData, rect, threshold) {
  const data = imageData.data;
  const x1 = Math.max(0, Math.floor(rect.x));
  const y1 = Math.max(0, Math.floor(rect.y));
  const x2 = Math.min(imageData.width - 1, Math.ceil(rect.x + rect.width));
  const y2 = Math.min(imageData.height - 1, Math.ceil(rect.y + rect.height));
  let total = 0;
  let totalSquares = 0;
  let edges = 0;
  let count = 0;
  let blackCount = 0;

  for (let y = y1; y < y2; y += 2) {
    for (let x = x1; x < x2; x += 2) {
      const offset = (y * imageData.width + x) * 4;
      const luminance = rgbToLuminance(data[offset], data[offset + 1], data[offset + 2]);
      total += luminance;
      totalSquares += luminance * luminance;
      if (luminance <= threshold) {
        blackCount += 1;
      }
      count += 1;

      if (x + 2 < x2) {
        const right = ((y * imageData.width) + x + 2) * 4;
        edges += Math.abs(luminance - rgbToLuminance(data[right], data[right + 1], data[right + 2]));
      }
      if (y + 2 < y2) {
        const down = (((y + 2) * imageData.width) + x) * 4;
        edges += Math.abs(luminance - rgbToLuminance(data[down], data[down + 1], data[down + 2]));
      }
    }
  }

  if (!count) {
    return {
      textureScore: 0,
      blackRatio: 0,
      averageLuminance: 255,
    };
  }

  const mean = total / count;
  const variance = Math.max(0, totalSquares / count - mean * mean);
  const deviation = Math.sqrt(variance);
  return {
    textureScore: Math.min(1, deviation / 45 + edges / Math.max(count * 255 * 2, 1)),
    blackRatio: blackCount / count,
    averageLuminance: mean,
  };
}

function mergeRasterCandidates(candidates) {
  const merged = [];

  for (const candidate of candidates) {
    const existing = merged.find((item) => rectsAreNear(item.rect, candidate.rect, 3));
    if (!existing) {
      merged.push(candidate);
      continue;
    }

    const rect = unionRects(existing.rect, candidate.rect);
    existing.rect = normalizeRect(rect);
    existing.canvasRect = {
      x: Math.min(existing.canvasRect.x, candidate.canvasRect.x),
      y: Math.min(existing.canvasRect.y, candidate.canvasRect.y),
      width: Math.max(existing.canvasRect.x + existing.canvasRect.width, candidate.canvasRect.x + candidate.canvasRect.width) - Math.min(existing.canvasRect.x, candidate.canvasRect.x),
      height: Math.max(existing.canvasRect.y + existing.canvasRect.height, candidate.canvasRect.y + candidate.canvasRect.height) - Math.min(existing.canvasRect.y, candidate.canvasRect.y),
    };
    existing.textureScore = Math.max(existing.textureScore, candidate.textureScore);
    existing.fillRatio = Math.max(existing.fillRatio, candidate.fillRatio);
  }

  return merged;
}

function createOcrCropCanvas(sourceCanvas, candidate, settings) {
  const sourceRect = {
    x: Math.max(0, Math.floor(candidate.canvasRect.x)),
    y: Math.max(0, Math.floor(candidate.canvasRect.y)),
    width: Math.min(sourceCanvas.width, Math.ceil(candidate.canvasRect.x + candidate.canvasRect.width)) - Math.max(0, Math.floor(candidate.canvasRect.x)),
    height: Math.min(sourceCanvas.height, Math.ceil(candidate.canvasRect.y + candidate.canvasRect.height)) - Math.max(0, Math.floor(candidate.canvasRect.y)),
  };
  const upscale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(sourceRect.width * upscale));
  canvas.height = Math.max(1, Math.floor(sourceRect.height * upscale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingEnabled = false;
  context.drawImage(
    sourceCanvas,
    sourceRect.x,
    sourceRect.y,
    sourceRect.width,
    sourceRect.height,
    0,
    0,
    canvas.width,
    canvas.height
  );
  preprocessOcrCrop(context, canvas.width, canvas.height, settings.ocrSensitivity);
  return { canvas, sourceRect, targetRect: candidate.rect, upscale };
}

function preprocessOcrCrop(context, width, height, sensitivity) {
  const imageData = context.getImageData(0, 0, width, height);
  const data = imageData.data;
  let total = 0;
  let totalSquares = 0;
  const count = width * height;

  for (let offset = 0; offset < data.length; offset += 4) {
    const luminance = rgbToLuminance(data[offset], data[offset + 1], data[offset + 2]);
    total += luminance;
    totalSquares += luminance * luminance;
  }

  const mean = total / Math.max(count, 1);
  const variance = Math.max(0, totalSquares / Math.max(count, 1) - mean * mean);
  const deviation = Math.sqrt(variance);
  const contrastMargin = Math.max(3, Math.min(18, deviation * 0.45 + (95 - sensitivity) * 0.09));

  for (let offset = 0; offset < data.length; offset += 4) {
    const luminance = rgbToLuminance(data[offset], data[offset + 1], data[offset + 2]);
    const value = luminance < mean - contrastMargin ? 0 : 255;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  }

  context.putImageData(imageData, 0, 0);
}

function getOcrTextRects(data, crop, renderScale) {
  const words = data && Array.isArray(data.words) ? data.words : [];
  const lines = data && Array.isArray(data.lines) ? data.lines : [];
  const items = words.length ? words : lines;
  const rects = [];

  for (const item of items) {
    const text = normalizeRecognizedText(item.text);
    const bbox = item.bbox || item;
    if (!text || !Number.isFinite(bbox.x0) || !Number.isFinite(bbox.y0) || !Number.isFinite(bbox.x1) || !Number.isFinite(bbox.y1)) {
      continue;
    }
    const rect = normalizeRect({
      x: (crop.sourceRect.x + bbox.x0 / crop.upscale) / renderScale,
      y: (crop.sourceRect.y + bbox.y0 / crop.upscale) / renderScale,
      width: Math.max(1, (bbox.x1 - bbox.x0) / crop.upscale / renderScale),
      height: Math.max(1, (bbox.y1 - bbox.y0) / crop.upscale / renderScale),
    });
    const clipped = intersectRects(rect, crop.targetRect);
    if (clipped) {
      rects.push(normalizeRect(clipped));
    }
  }

  return rects;
}

function normalizeRecognizedText(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function getOcrConfidence(data) {
  if (data && Number.isFinite(data.confidence)) {
    return data.confidence;
  }
  const words = data && Array.isArray(data.words) ? data.words : [];
  const confidences = words.map((word) => word.confidence).filter(Number.isFinite);
  if (!confidences.length) {
    return 0;
  }
  return confidences.reduce((sum, value) => sum + value, 0) / confidences.length;
}

function isUsefulOcrText(text, confidence, sensitivity) {
  const compact = text.replace(/[^\p{L}\p{N}]/gu, "");
  const confidenceThreshold = Math.max(8, OCR_MIN_CONFIDENCE - Math.max(0, sensitivity - 65) * 0.25);
  return compact.length >= OCR_MIN_TEXT_LENGTH && confidence >= confidenceThreshold;
}

function getRasterDarknessThreshold(settings) {
  const darkness = Number(settings.darknessThreshold);
  const sensitivity = Number(settings.ocrSensitivity);
  const base = Number.isFinite(darkness) ? darkness : 55;
  const boost = Number.isFinite(sensitivity) ? sensitivity * 0.42 : 27;
  return Math.max(55, Math.min(115, base + boost));
}

function rgbToLuminance(red, green, blue) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function rectsAreNear(first, second, margin) {
  return !(
    first.x + first.width + margin < second.x ||
    second.x + second.width + margin < first.x ||
    first.y + first.height + margin < second.y ||
    second.y + second.height + margin < first.y
  );
}

function unionRects(first, second) {
  const x1 = Math.min(first.x, second.x);
  const y1 = Math.min(first.y, second.y);
  const x2 = Math.max(first.x + first.width, second.x + second.width);
  const y2 = Math.max(first.y + first.height, second.y + second.height);
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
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

  if (report.ocr && report.ocr.enabled && report.ocr.status !== "enabled") {
    elements.resultMessage.textContent += ` OCR画像解析は実行できませんでした: ${report.ocr.error || "OCRエンジンを利用できません。"}`;
  }

  if (report.findings.length === 0) {
    elements.findingsBody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">警告はありません。</td></tr>';
    return;
  }

  elements.findingsBody.innerHTML = report.findings
    .map((finding) => {
      const [x1, y1, x2, y2] = finding.pdfRect;
      const score = finding.source === "ocr-raster"
        ? `OCR ${Math.round(finding.ocrConfidence || finding.overlapRatio * 100)}%`
        : `${Math.round(finding.overlapRatio * 100)}%`;
      return `<tr>
        <td>${finding.pageNumber}</td>
        <td>x:${round(x1, 1)} y:${round(y1, 1)} w:${round(x2 - x1, 1)} h:${round(y2 - y1, 1)} pt</td>
        <td>${score}</td>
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
    const objectClass = finding.source === "ocr-raster" ? "highlight-ocr" : "highlight-redaction";
    overlay.appendChild(createHighlight(scaleRect(finding.objectRect, viewport.scale), objectClass));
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
