// Opens, shrinks and prepares pictures.

export async function decode(blob) {
  if ('createImageBitmap' in self) {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Some formats only open through an <img> (HEIC on Apple devices, for example).
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const sizeOf = (picture) => ({
  width: picture.naturalWidth || picture.width,
  height: picture.naturalHeight || picture.height,
});

export function draw(picture, scale = 1) {
  const { width, height } = sizeOf(picture);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export const toBlob = (canvas, type = 'image/jpeg', quality = 0.85) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('This picture could not be saved.'))), type, quality),
  );

const STORED_PIXELS = 3e6; // a 2000 by 1500 photo; a long screenshot gets longer instead, so its text stays readable

/** Shrinks big photos before they are stored, so syncing stays quick. */
export async function shrink(blob) {
  if (!/^image\//.test(blob.type) || /svg|gif/.test(blob.type)) return blob;
  const picture = await decode(blob);
  const { width, height } = sizeOf(picture);
  const scale = Math.min(1, Math.sqrt(STORED_PIXELS / (width * height)));
  if (scale === 1 && blob.size < 700_000 && /jpe?g|png|webp/.test(blob.type)) return blob;
  const small = await toBlob(draw(picture, scale), 'image/jpeg', 0.84);
  return small.size < blob.size || !/jpe?g|png|webp/.test(blob.type) ? small : blob;
}

/**
 * Turns a picture into clean dark-on-light grey, which is what the text reader likes best.
 * Dark screenshots are flipped, and shadows on paper photos are evened out.
 */
export function prepare(canvas) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, width, height);
  const px = image.data;
  const n = width * height;
  const gray = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    gray[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
  }

  // The brightness around each spot, measured in blocks: paper, card or screen background.
  const block = Math.max(16, Math.round(Math.max(width, height) / 48));
  const cols = Math.ceil(width / block);
  const rows = Math.ceil(height / block);
  const ground = new Float32Array(cols * rows);
  const bins = new Uint32Array(32);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      bins.fill(0);
      const yEnd = Math.min(height, (by + 1) * block);
      const xEnd = Math.min(width, (bx + 1) * block);
      for (let y = by * block; y < yEnd; y += 2) {
        for (let x = bx * block; x < xEnd; x += 2) bins[gray[y * width + x] >> 3]++;
      }
      let top = 0;
      for (let b = 1; b < 32; b++) if (bins[b] > bins[top]) top = b;
      ground[by * cols + bx] = top * 8 + 4;
    }
  }
  const sorted = Float32Array.from(ground).sort();
  const typical = sorted[sorted.length >> 1];
  const dark = typical < 110;

  // Smooth the background map so its blocks don't leave edges.
  const smooth = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let total = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || xx < 0 || yy >= rows || xx >= cols) continue;
          total += ground[yy * cols + xx];
          count++;
        }
      }
      smooth[y * cols + x] = total / count;
    }
  }

  for (let y = 0; y < height; y++) {
    const fy = Math.min(rows - 1, Math.max(0, y / block - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(rows - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let v = gray[i];
      const fx = Math.min(cols - 1, Math.max(0, x / block - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(cols - 1, x0 + 1);
      const tx = fx - x0;
      const back =
        (smooth[y0 * cols + x0] * (1 - tx) + smooth[y0 * cols + x1] * tx) * (1 - ty) +
        (smooth[y1 * cols + x0] * (1 - tx) + smooth[y1 * cols + x1] * tx) * ty;
      if (dark) {
        v = 255 - Math.max(0, ((v - back) * 255) / Math.max(60, 255 - back));
      } else {
        v = (v * 245) / Math.max(70, back);
      }
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      const j = i * 4;
      px[j] = px[j + 1] = px[j + 2] = v;
      px[j + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
