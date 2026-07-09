export interface Page {
  id: string;
  originalImage: string; // Base64 data URL
  processedImage: string; // Base64 data URL after crop & filter
  corners: Point[]; // 4 corner points in normalized coordinates [0, 1]
  filter: FilterType;
  extractedText?: string; // Optional OCR extracted text
  createdAt: number;
}

export interface Point {
  x: number; // 0 to 1 (normalized to image size)
  y: number; // 0 to 1 (normalized to image size)
}

export type FilterType = 'original' | 'magic' | 'grayscale' | 'bw';

export interface Document {
  id: string;
  name: string;
  pages: Page[];
  createdAt: number;
  updatedAt: number;
}
