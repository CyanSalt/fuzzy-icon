import { parse } from 'content-type'
import { fileTypeFromBlob } from 'file-type'
import type { Mask } from 'image-js'
import { decode, Image as RasterImage } from 'image-js'
import type { MatchQuery } from 'sketch-svg-match'

export interface MaskOptions {
  /** How to select foreground pixels in bitmaps. Defaults to 'alpha'. */
  mode?: 'alpha' | 'luminance',
}

function createOffscreenCanvas(width: number, height: number) {
  if (typeof OffscreenCanvas === 'function') {
    return new OffscreenCanvas(width, height)
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function getImageData(source: Extract<CanvasImageSource, { width: number, height: number }>) {
  const canvas = createOffscreenCanvas(source.width, source.height)
  const context = canvas.getContext('2d')! as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
  context.drawImage(source, 0, 0)
  return context.getImageData(0, 0, source.width, source.height)
}

async function getRasterImage(blob: Blob): Promise<RasterImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    try {
      const image = getImageData(bitmap)
      return new RasterImage(image.width, image.height, {
        data: image.data,
        colorModel: 'RGBA',
      })
    } finally {
      bitmap.close()
    }
  }
  let decoded = decode(new Uint8Array(await blob.arrayBuffer()))
  if (decoded.bitDepth !== 8) {
    decoded = decoded.convertBitDepth(8)
  }
  if (decoded.colorModel !== 'RGBA') {
    decoded = decoded.convertColor('RGBA')
  }
  return decoded
}

function createMask(image: RasterImage, { mode }: MaskOptions = {}): Mask {
  const threshold = 0.5
  if (mode === 'luminance') {
    const background = RasterImage.createFrom(image).fill(255)
    return image
      .copyTo(background, { out: background })
      .grey({ algorithm: 'luma709', mergeAlpha: false })
      .threshold({ threshold })
  }
  const alpha = image.split()[3]
  return alpha.threshold({ threshold }).invert()
}

type Point = [number, number]
type Rectangle = [Point, Point]

function getForegroundRectangles(mask: Mask) {
  const { width, height } = mask
  const rectangles: Rectangle[] = []
  for (let y = 0; y < height; y += 1) {
    let start = 0
    // A background pixel or the end of the row closes the current run.
    for (let end = 0; end <= width; end += 1) {
      if (end < width && mask.getBit(end, y) === 0) continue
      if (start < end) {
        rectangles.push([[start, y], [end, y + 1]])
      }
      start = end + 1
    }
  }
  return rectangles
}

function toSVGBody(rectangles: Rectangle[]) {
  return rectangles
    .map(([[x1, y1], [x2, y2]]) => `<rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" />`)
    .join('')
}

async function withDetectedType(blob: Blob): Promise<Blob> {
  if (blob.type) return blob
  const result = await fileTypeFromBlob(blob)
  return result?.mime ? blob.slice(0, blob.size, result.mime) : blob
}

function isTextType(blob: Blob): boolean {
  const { type } = parse(blob.type, { parameters: false })
  return !type || type === 'application/xml'
    || type.startsWith('text/')
    || type.endsWith('+xml')
}

export async function getMatchQuery(
  blob: Blob,
  { mode }: MaskOptions = {},
): Promise<MatchQuery> {
  const input = await withDetectedType(blob)
  if (isTextType(input)) {
    return input.text()
  }
  const image = await getRasterImage(input)
  const mask = createMask(image, { mode })
  const rectangles = getForegroundRectangles(mask)
  return {
    body: toSVGBody(rectangles),
    width: mask.width,
    height: mask.height,
  }
}
