const fs = require("fs");
const path = require("path");

const wrapperDir = path.resolve(__dirname, "..");
const sourceDir = path.resolve(wrapperDir, "..");
const outDir = path.join(wrapperDir, "www");

const filesToCopy = [
  "index.html",
  "app.js",
  "manifest.json",
  "sw.js",
  "icon-192.svg",
  "icon-512.svg"
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readText(file) {
  return fs.readFileSync(file, "utf8");
}

function writeText(file, value) {
  fs.writeFileSync(file, value, "utf8");
}

function prepareIndexHtml(value) {
  let next = value
    .replace(
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, viewport-fit=cover\">",
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover\">"
    )
    .replace("<!-- ── App (Firebase + logic) ── -->", "<!-- App logic -->")
    .replace("<script type=\"module\" src=\"./app.js?v=17\"></script>", "<script type=\"module\" src=\"./app.js\"></script>");

  const iosSizingCss = [
    "",
    "/* Capacitor iPhone sizing fix */",
    "html,",
    "body {",
    "  margin: 0;",
    "  padding: 0;",
    "  width: 100%;",
    "  min-width: 0;",
    "  max-width: 100%;",
    "  overflow-x: hidden;",
    "  -webkit-text-size-adjust: 100%;",
    "  touch-action: pan-y;",
    "}",
    "",
    "* {",
    "  max-width: 100%;",
    "}",
    "",
    "img,",
    "svg,",
    "canvas,",
    "video {",
    "  max-width: 100%;",
    "}",
    "",
    ".dashboard,",
    ".tracker-view,",
    "header,",
    ".chips-wrap,",
    ".stats,",
    "#boxGrid,",
    ".project-grid,",
    ".overlay,",
    ".sheet,",
    ".setup-card,",
    ".box-card,",
    ".project-card {",
    "  width: 100%;",
    "  min-width: 0;",
    "  max-width: 100%;",
    "  overflow-x: hidden;",
    "}",
    "",
    "@media (max-width: 640px) {",
    "  .dashboard {",
    "    padding-left: 12px;",
    "    padding-right: 12px;",
    "  }",
    "",
    "  .dashboard-hero {",
    "    flex-direction: column;",
    "    align-items: stretch;",
    "  }",
    "",
    "  .dashboard-new-btn {",
    "    width: 100%;",
    "  }",
    "",
    "  .project-grid,",
    "  #boxGrid {",
    "    grid-template-columns: 1fr;",
    "  }",
    "",
    "  .brand-block,",
    "  .card-main,",
    "  .project-card-body,",
    "  .box-title-text,",
    "  .preview-text {",
    "    min-width: 0;",
    "  }",
    "",
    "  .code-value {",
    "    font-size: clamp(20px, 8vw, 32px);",
    "    letter-spacing: 2px;",
    "  }",
    "}",
    ""
  ].join("\n");

  if (!next.includes("Capacitor iPhone sizing fix")) {
    next = next.replace("</style>", iosSizingCss + "\n</style>");
  }

  if (!next.includes("name=\"apple-itunes-app\"")) {
    next = next.replace(
      "<meta name=\"format-detection\" content=\"telephone=no\">",
      "<meta name=\"format-detection\" content=\"telephone=no\">\n<meta name=\"apple-itunes-app\" content=\"app-id=REPLACE_WITH_APP_STORE_ID_AFTER_APPROVAL\">"
    );
  }

  return next;
}

function prepareAppJs(value) {
  const oldServiceWorkerBlock = [
    "// ── Service Worker ────────────────────────────────────────────────────────────",
    "if ('serviceWorker' in navigator) {",
    "  window.addEventListener('load', () => {",
    "    navigator.serviceWorker.register('./sw.js').catch(() => {});",
    "  });",
    "}",
    ""
  ].join("\n");

  const newServiceWorkerBlock = [
    "// ── Service Worker ────────────────────────────────────────────────────────────",
    "const isCapacitorNative = Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());",
    "if (!isCapacitorNative && 'serviceWorker' in navigator) {",
    "  window.addEventListener('load', () => {",
    "    navigator.serviceWorker.register('./sw.js').catch(() => {});",
    "  });",
    "}",
    ""
  ].join("\n");

  return value.includes(oldServiceWorkerBlock)
    ? value.replace(oldServiceWorkerBlock, newServiceWorkerBlock)
    : value;
}

function prepareManifest(value) {
  const manifest = JSON.parse(value);
  manifest.description = "Track moving boxes, contents, and destination rooms. Saves privately on this device, with optional backup and sharing.";
  manifest.start_url = "./index.html";
  manifest.scope = "./";
  return JSON.stringify(manifest, null, 2) + "\n";
}

function copySourceFiles() {
  ensureDir(outDir);

  for (const file of filesToCopy) {
    const from = path.join(sourceDir, file);
    const to = path.join(outDir, file);

    if (!fs.existsSync(from)) {
      throw new Error("Missing source file: " + from);
    }

    fs.copyFileSync(from, to);
  }

  writeText(path.join(outDir, "index.html"), prepareIndexHtml(readText(path.join(outDir, "index.html"))));
  writeText(path.join(outDir, "app.js"), prepareAppJs(readText(path.join(outDir, "app.js"))));
  writeText(path.join(outDir, "manifest.json"), prepareManifest(readText(path.join(outDir, "manifest.json"))));
}

copySourceFiles();

console.log("Prepared iOS web bundle in " + path.relative(process.cwd(), outDir));
