import { Point } from '../types';

// Solves a system of linear equations using Gaussian elimination
// Ax = B, where A is an 8x8 matrix and B is an 8-element vector
function solveLinearSystem(A: number[][], B: number[]): number[] {
  const n = 8;
  for (let i = 0; i < n; i++) {
    // Search for maximum in this column
    let maxEl = Math.abs(A[i][i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > maxEl) {
        maxEl = Math.abs(A[k][i]);
        maxRow = k;
      }
    }

    // Swap maximum row with current row
    const tempA = A[maxRow];
    A[maxRow] = A[i];
    A[i] = tempA;

    const tempB = B[maxRow];
    B[maxRow] = B[i];
    B[i] = tempB;

    // Make all rows below this one 0 in current column
    for (let k = i + 1; k < n; k++) {
      const c = -A[k][i] / A[i][i];
      for (let j = i; j < n; j++) {
        if (i === j) {
          A[k][j] = 0;
        } else {
          A[k][j] += c * A[i][j];
        }
      }
      B[k] += c * B[i];
    }
  }

  // Solve equation Ax=B for an upper triangular matrix A
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = B[i] / A[i][i];
    for (let k = i - 1; k >= 0; k--) {
      B[k] -= A[k][i] * x[i];
    }
  }
  return x;
}

/**
 * Computes the homography matrix mapping a rectangle (0,0) -> (w,h)
 * to an arbitrary quadrilateral with corners p0, p1, p2, p3.
 * We map backward: destination (rectangle) -> source (arbitrary quad)
 * so we can interpolate values for every destination pixel.
 */
export function getPerspectiveTransform(
  src: Point[], // Corners in original image coordinates [0, 1] (TL, TR, BR, BL)
  width: number,
  height: number
): number[] {
  // We want to map destination rectangle [0, 0, w, h] to source points (px, py)
  // Destination points:
  // dst[0] = (0, 0) -> src[0] = (u0, v0)
  // dst[1] = (w, 0) -> src[1] = (u1, v1)
  // dst[2] = (w, h) -> src[2] = (u2, v2)
  // dst[3] = (0, h) -> src[3] = (u3, v3)
  
  const dstPoints = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];

  const A: number[][] = [];
  const B: number[] = [];

  for (let i = 0; i < 4; i++) {
    const x = dstPoints[i].x;
    const y = dstPoints[i].y;
    const u = src[i].x;
    const v = src[i].y;

    // x*a + y*b + c - x*u*g - y*u*h = u
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    B.push(u);

    // x*d + y*e + f - x*v*g - y*v*h = v
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    B.push(v);
  }

  return solveLinearSystem(A, B);
}

/**
 * Warps an image using the perspective transformation
 */
export function warpPerspective(
  sourceImg: HTMLImageElement | HTMLCanvasElement,
  corners: Point[], // Normalized coordinates [0, 1] in order: TL, TR, BR, BL
  destWidth: number,
  destHeight: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = destWidth;
  canvas.height = destHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Create temporary canvas to read source pixels
  const srcCanvas = document.createElement('canvas');
  const srcWidth = sourceImg instanceof HTMLImageElement ? sourceImg.naturalWidth : sourceImg.width;
  const srcHeight = sourceImg instanceof HTMLImageElement ? sourceImg.naturalHeight : sourceImg.height;
  srcCanvas.width = srcWidth;
  srcCanvas.height = srcHeight;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return canvas;
  srcCtx.drawImage(sourceImg, 0, 0);
  const srcData = srcCtx.getImageData(0, 0, srcWidth, srcHeight);
  const srcPixels = srcData.data;

  // Get transformation coefficients
  const h = getPerspectiveTransform(corners, destWidth, destHeight);
  const a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], h_coeff = h[7];

  const destData = ctx.createImageData(destWidth, destHeight);
  const destPixels = destData.data;

  for (let y = 0; y < destHeight; y++) {
    for (let x = 0; x < destWidth; x++) {
      const denom = g * x + h_coeff * y + 1;
      // Map to source image coordinates (normalized)
      const uNorm = (a * x + b * y + c) / denom;
      const vNorm = (d * x + e * y + f) / denom;

      // Convert to actual pixel coordinates in source
      const srcX = uNorm * srcWidth;
      const srcY = vNorm * srcHeight;

      const destIdx = (y * destWidth + x) * 4;

      // Bilinear interpolation for smooth, high-quality, non-pixelated results
      const px = Math.floor(srcX);
      const py = Math.floor(srcY);

      if (px >= 0 && px < srcWidth && py >= 0 && py < srcHeight) {
        const x1 = px;
        const y1 = py;
        const x2 = x1 + 1 < srcWidth ? x1 + 1 : x1;
        const y2 = y1 + 1 < srcHeight ? y1 + 1 : y1;

        const dx = srcX - x1;
        const dy = srcY - y1;

        const w11 = (1 - dx) * (1 - dy);
        const w21 = dx * (1 - dy);
        const w12 = (1 - dx) * dy;
        const w22 = dx * dy;

        const idx11 = (y1 * srcWidth + x1) * 4;
        const idx21 = (y1 * srcWidth + x2) * 4;
        const idx12 = (y2 * srcWidth + x1) * 4;
        const idx22 = (y2 * srcWidth + x2) * 4;

        destPixels[destIdx] = Math.round(
          w11 * srcPixels[idx11] +
          w21 * srcPixels[idx21] +
          w12 * srcPixels[idx12] +
          w22 * srcPixels[idx22]
        ); // R
        destPixels[destIdx + 1] = Math.round(
          w11 * srcPixels[idx11 + 1] +
          w21 * srcPixels[idx21 + 1] +
          w12 * srcPixels[idx12 + 1] +
          w22 * srcPixels[idx22 + 1]
        ); // G
        destPixels[destIdx + 2] = Math.round(
          w11 * srcPixels[idx11 + 2] +
          w21 * srcPixels[idx21 + 2] +
          w12 * srcPixels[idx12 + 2] +
          w22 * srcPixels[idx22 + 2]
        ); // B
        destPixels[destIdx + 3] = Math.round(
          w11 * srcPixels[idx11 + 3] +
          w21 * srcPixels[idx21 + 3] +
          w12 * srcPixels[idx12 + 3] +
          w22 * srcPixels[idx22 + 3]
        ); // A
      } else {
        // Transparent or white background for out of bounds
        destPixels[destIdx] = 255;
        destPixels[destIdx + 1] = 255;
        destPixels[destIdx + 2] = 255;
        destPixels[destIdx + 3] = 255;
      }
    }
  }

  ctx.putImageData(destData, 0, 0);
  return canvas;
}

/**
 * Automatically detects the document's 4 corners
 * Uses image brightness thresholding and poly contour corner extremas.
 */
export function autoDetectCorners(imageEl: HTMLImageElement): Point[] {
  const defaultCorners: Point[] = [
    { x: 0.15, y: 0.15 }, // TL
    { x: 0.85, y: 0.15 }, // TR
    { x: 0.85, y: 0.85 }, // BR
    { x: 0.15, y: 0.85 }, // BL
  ];

  try {
    const canvas = document.createElement('canvas');
    // Resize to small resolution for fast processing
    const procWidth = 150;
    const procHeight = Math.round((imageEl.naturalHeight / imageEl.naturalWidth) * procWidth);
    canvas.width = procWidth;
    canvas.height = procHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return defaultCorners;

    ctx.drawImage(imageEl, 0, 0, procWidth, procHeight);
    const imgData = ctx.getImageData(0, 0, procWidth, procHeight);
    const data = imgData.data;

    // 1. Convert to grayscale and find optimal threshold using Otsu's method or basic average
    let sum = 0;
    const grayscale = new Uint8Array(procWidth * procHeight);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Standard grayscale conversion formula
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      grayscale[i / 4] = gray;
      sum += gray;
    }

    const avg = sum / (procWidth * procHeight);
    
    // 2. Simple Adaptive Thresholding / Binarization
    // Since document is usually lighter than the background table, we can set a threshold.
    // If average is high, table is light too. Let's do Otsu thresholding:
    let threshold = avg;
    const histogram = new Array(256).fill(0);
    for (let i = 0; i < grayscale.length; i++) {
      histogram[grayscale[i]]++;
    }

    let total = grayscale.length;
    let sumB = 0;
    let wB = 0;
    let maximum = 0.0;
    
    let sum1 = 0;
    for (let i = 0; i < 256; i++) {
      sum1 += i * histogram[i];
    }

    for (let i = 0; i < 256; i++) {
      wB += histogram[i];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += i * histogram[i];
      const mB = sumB / wB;
      const mF = (sum1 - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maximum) {
        maximum = between;
        threshold = i;
      }
    }

    // 3. Find candidate points (pixels that are likely document, i.e., paper > threshold)
    // We expect the paper to be lighter than the background table in most standard scenarios.
    // However, if the background is lighter, we'll look for contrast boundaries.
    // To be extremely robust, we will compute the "energy" or edge gradient map
    // and find the outer boundaries. Let's do a simple Sobel or contrast-based boundary scan.
    // A quick scan along diagonals is extremely effective!
    // We scan along rays from corners to center.
    const cx = procWidth / 2;
    const cy = procHeight / 2;
    
    // Corners we want to find: TL, TR, BR, BL
    // Let's find pixels with maximum and minimum (x + y) and (x - y)
    // of all pixels that are "document" (above threshold) OR we can scan gradients.
    // Let's use the pixel thresholding:
    // To handle both light-on-dark and dark-on-light, we check if the corners of the image
    // are darker or lighter. Usually, corners of the image are the background table.
    // Let's sample the corner brightness.
    const cornerBrightness = (grayscale[0] + grayscale[procWidth - 1] + grayscale[(procHeight - 1) * procWidth] + grayscale[procHeight * procWidth - 1]) / 4;
    const isPaperLighter = threshold > cornerBrightness;

    let points: {x: number, y: number}[] = [];
    for (let y = 1; y < procHeight - 1; y++) {
      for (let x = 1; x < procWidth - 1; x++) {
        const val = grayscale[y * procWidth + x];
        const isDoc = isPaperLighter ? (val > threshold) : (val < threshold);
        if (isDoc) {
          points.push({ x, y });
        }
      }
    }

    if (points.length < 100) {
      // Not enough document pixels detected, fallback
      return defaultCorners;
    }

    // Find the 4 extremas of the contour
    // TL: minimizes (x + y)
    // TR: maximizes (x - y)
    // BR: maximizes (x + y)
    // BL: minimizes (x - y)
    let tl = points[0];
    let tr = points[0];
    let br = points[0];
    let bl = points[0];

    let minSum = tl.x + tl.y;
    let maxDiff = tr.x - tr.y;
    let maxSum = br.x + br.y;
    let minDiff = bl.x - bl.y;

    for (const p of points) {
      const sumVal = p.x + p.y;
      const diffVal = p.x - p.y;

      if (sumVal < minSum) {
        minSum = sumVal;
        tl = p;
      }
      if (sumVal > maxSum) {
        maxSum = sumVal;
        br = p;
      }
      if (diffVal > maxDiff) {
        maxDiff = diffVal;
        tr = p;
      }
      if (diffVal < minDiff) {
        minDiff = diffVal;
        bl = p;
      }
    }

    // Convert back to normalized coordinates [0, 1]
    const detected: Point[] = [
      { x: tl.x / procWidth, y: tl.y / procHeight },
      { x: tr.x / procWidth, y: tr.y / procHeight },
      { x: br.x / procWidth, y: br.y / procHeight },
      { x: bl.x / procWidth, y: bl.y / procHeight },
    ];

    // Sanity check: Ensure points are reasonably spaced out. If the polygon area is too small, fallback
    const area = getPolygonArea(detected);
    if (area < 0.15) {
      return defaultCorners;
    }

    return detected;
  } catch (e) {
    console.error('Corner detection failed, using fallback:', e);
    return defaultCorners;
  }
}

// Shoelace formula to calculate the area of a polygon
function getPolygonArea(pts: Point[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(area / 2);
}
