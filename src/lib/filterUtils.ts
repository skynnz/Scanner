import { FilterType } from '../types';

/**
 * Performs flat-field correction to estimate the background lighting,
 * completely removing shadows, uneven illumination, and room gradients.
 * This makes the paper background perfectly white while keeping the ink and text dark.
 */
function flattenIllumination(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  // Dynamic block size based on image size to guarantee finding paper background
  // even in heavily textured documents and very large resolutions
  const blockSize = Math.max(64, Math.round(Math.max(width, height) / 14));
  const gridW = Math.ceil(width / blockSize);
  const gridH = Math.ceil(height / blockSize);

  // Initialize grids for R, G, B maximums (paper color estimation)
  const gridR = new Float32Array(gridW * gridH);
  const gridG = new Float32Array(gridW * gridH);
  const gridB = new Float32Array(gridW * gridH);

  // 1. Calculate local maximums for each block
  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      let maxR = 0;
      let maxG = 0;
      let maxB = 0;

      const startX = gx * blockSize;
      const startY = gy * blockSize;
      const endX = Math.min(width, startX + blockSize);
      const endY = Math.min(height, startY + blockSize);

      for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
          const idx = (y * width + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          if (r > maxR) maxR = r;
          if (g > maxG) maxG = g;
          if (b > maxB) maxB = b;
        }
      }

      const gridIdx = gy * gridW + gx;
      // Clamp block max to avoid extreme dark background estimation
      // We lower this from 100 to 45 to successfully estimate and flatten extremely dark shadow gradients (like phone shadows)
      gridR[gridIdx] = Math.max(45, maxR);
      gridG[gridIdx] = Math.max(45, maxG);
      gridB[gridIdx] = Math.max(45, maxB);
    }
  }

  // 2. Smooth the background grids using a box blur to avoid sharp blocky transitions
  const blurGrid = (grid: Float32Array) => {
    const temp = new Float32Array(grid.length);
    const radius = 2; // radius on the downsampled grid

    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        let sum = 0;
        let count = 0;

        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const ny = gy + dy;
            const nx = gx + dx;

            if (ny >= 0 && ny < gridH && nx >= 0 && nx < gridW) {
              sum += grid[ny * gridW + nx];
              count++;
            }
          }
        }
        temp[gy * gridW + gx] = sum / count;
      }
    }
    return temp;
  };

  // Perform three passes of smoothing for an extremely smooth, premium gradient estimation with zero halos
  let smoothR = blurGrid(gridR);
  let smoothG = blurGrid(gridG);
  let smoothB = blurGrid(gridB);
  
  smoothR = blurGrid(smoothR);
  smoothG = blurGrid(smoothG);
  smoothB = blurGrid(smoothB);

  smoothR = blurGrid(smoothR);
  smoothG = blurGrid(smoothG);
  smoothB = blurGrid(smoothB);

  // 3. Reconstruct flattened image
  const outData = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;

      // Map to fractional grid coordinates
      const gx = x / blockSize;
      const gy = y / blockSize;

      // Bilinear interpolation
      const x1 = Math.floor(gx);
      const y1 = Math.floor(gy);
      const x2 = Math.min(gridW - 1, x1 + 1);
      const y2 = Math.min(gridH - 1, y1 + 1);

      const dx = gx - x1;
      const dy = gy - y1;

      const idx11 = y1 * gridW + x1;
      const idx21 = y1 * gridW + x2;
      const idx12 = y2 * gridW + x1;
      const idx22 = y2 * gridW + x2;

      // Interpolate R, G, B background colors
      const bgR = (1 - dx) * (1 - dy) * smoothR[idx11] +
                  dx * (1 - dy) * smoothR[idx21] +
                  (1 - dx) * dy * smoothR[idx12] +
                  dx * dy * smoothR[idx22];

      const bgG = (1 - dx) * (1 - dy) * smoothG[idx11] +
                  dx * (1 - dy) * smoothG[idx21] +
                  (1 - dx) * dy * smoothG[idx12] +
                  dx * dy * smoothG[idx22];

      const bgB = (1 - dx) * (1 - dy) * smoothB[idx11] +
                  dx * (1 - dy) * smoothB[idx21] +
                  (1 - dx) * dy * smoothB[idx12] +
                  dx * dy * smoothB[idx22];

      // Divide and scale (flat-field correction)
      const origR = data[idx];
      const origG = data[idx + 1];
      const origB = data[idx + 2];

      // Clamp background to prevent division by zero or extreme noise
      const clampBgR = Math.max(30, bgR);
      const clampBgG = Math.max(30, bgG);
      const clampBgB = Math.max(30, bgB);

      outData[idx] = Math.min(255, (origR / clampBgR) * 255);
      outData[idx + 1] = Math.min(255, (origG / clampBgG) * 255);
      outData[idx + 2] = Math.min(255, (origB / clampBgB) * 255);
      outData[idx + 3] = data[idx + 3]; // Preserve alpha
    }
  }

  return outData;
}

/**
 * Applies a selected filter to a canvas.
 * Returns a base64 encoded data URL of the filtered image.
 */
export function applyFilter(
  canvas: HTMLCanvasElement,
  filterType: FilterType
): string {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/jpeg', 0.95);

  const width = canvas.width;
  const height = canvas.height;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Create a working canvas to keep the original untouched
  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outCtx = outputCanvas.getContext('2d');
  if (!outCtx) return canvas.toDataURL('image/jpeg', 0.95);

  const outImgData = outCtx.createImageData(width, height);
  const outData = outImgData.data;

  switch (filterType) {
    case 'original':
      return canvas.toDataURL('image/jpeg', 0.95);

    case 'grayscale':
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        outData[i] = gray;
        outData[i + 1] = gray;
        outData[i + 2] = gray;
        outData[i + 3] = data[i + 3]; // A
      }
      break;

    case 'magic': {
      // 1. Flatten the illumination to remove all shadows
      const flatData = flattenIllumination(data, width, height);

      // 2. Enhance contrast using a professional white-point / black-point stretch,
      // followed by a gamma curve to make ink pop, and a saturation boost
      for (let i = 0; i < flatData.length; i += 4) {
        let r = flatData[i];
        let g = flatData[i + 1];
        let b = flatData[i + 2];

        // White-point contrast stretch to clean the background paper and map almost-white pixels to pure 255
        const whitePoint = 210;
        const blackPoint = 20;

        r = r > whitePoint ? 255 : r < blackPoint ? 0 : ((r - blackPoint) / (whitePoint - blackPoint)) * 255;
        g = g > whitePoint ? 255 : g < blackPoint ? 0 : ((g - blackPoint) / (whitePoint - blackPoint)) * 255;
        b = b > whitePoint ? 255 : b < blackPoint ? 0 : ((b - blackPoint) / (whitePoint - blackPoint)) * 255;

        // Gamma mapping (raising value to 1.25 darkens the ink/text while leaving paper 100% white)
        r = Math.min(255, Math.pow(r / 255, 1.25) * 255);
        g = Math.min(255, Math.pow(g / 255, 1.25) * 255);
        b = Math.min(255, Math.pow(b / 255, 1.25) * 255);

        // Saturation boost to make stamps, colored pens, and highlights beautiful and bright
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        const saturation = 1.45; // boost color components
        r = Math.min(255, Math.max(0, gray + (r - gray) * saturation));
        g = Math.min(255, Math.max(0, gray + (g - gray) * saturation));
        b = Math.min(255, Math.max(0, gray + (b - gray) * saturation));

        outData[i] = Math.round(r);
        outData[i + 1] = Math.round(g);
        outData[i + 2] = Math.round(b);
        outData[i + 3] = flatData[i + 3];
      }
      break;
    }

    case 'bw': {
      // 1. Flatten the illumination to remove all shadows
      const flatData = flattenIllumination(data, width, height);

      // 2. Perform a high-contrast anti-aliased thresholding.
      // If a pixel's luminance is high, it maps to pure white.
      // If it is low, it maps to black.
      // We set the transition band between 110 and 215. This guarantees that anything above 215 
      // (even with faint residual shadows) is 100% white, while anything below 110 is pure dark ink.
      for (let i = 0; i < flatData.length; i += 4) {
        const r = flatData[i];
        const g = flatData[i + 1];
        const b = flatData[i + 2];

        const luminance = 0.299 * r + 0.587 * g + 0.114 * b;

        let binary = 255;
        if (luminance < 215) {
          // Keep font edges anti-aliased and incredibly crisp instead of jagged blocky pixels
          binary = Math.max(0, (luminance - 110) / 105) * 255;
        }

        outData[i] = Math.round(binary);
        outData[i + 1] = Math.round(binary);
        outData[i + 2] = Math.round(binary);
        outData[i + 3] = flatData[i + 3];
      }
      break;
    }
  }

  outCtx.putImageData(outImgData, 0, 0);
  return outputCanvas.toDataURL('image/jpeg', 0.93); // High-quality output with minimal compression artifacts
}
