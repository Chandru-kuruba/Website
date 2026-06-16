// Helpers: file → base64; pdf → list of image base64 pages (using pdf.js).

export async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => resolve(fr.result);
    fr.readAsDataURL(file);
  });
}

export async function pdfToImages(file, scale = 2) {
  // dynamic import to avoid heavy bundle on pages that don't need it
  const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
  // worker via CDN fallback (avoids CRA worker bundling issues)
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.mjs`;

  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push({
      image_b64: canvas.toDataURL("image/jpeg", 0.85),
      width: canvas.width,
      height: canvas.height,
      fields: [],
    });
  }
  return pages;
}

export async function imageToPage(file) {
  const b64 = await fileToBase64(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        image_b64: b64,
        width: img.naturalWidth,
        height: img.naturalHeight,
        fields: [],
      });
    };
    img.src = b64;
  });
}
