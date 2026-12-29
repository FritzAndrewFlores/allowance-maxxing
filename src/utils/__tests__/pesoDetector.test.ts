import { describe, expect, it } from 'vitest'
import {
  computeLetterbox,
  decodeYolo11Output,
  MODEL_INPUT_SIZE,
  PESO_CLASSES,
  summarizeDetections,
} from '../pesoDetector'

describe('pesoDetector YOLOv11 ONNX decoder & summation', () => {
  it('computes aspect-preserving letterbox padding', () => {
    const lb = computeLetterbox(1280, 960, MODEL_INPUT_SIZE)
    expect(lb.resizedW).toBe(512)
    expect(lb.resizedH).toBe(384)
    expect(lb.padX).toBe(0)
    expect(lb.padY).toBe(64)
  })

  it('decodes YOLOv11 output tensor, applies NMS deduplication, and sums denominations', () => {
    const numAnchors = 4
    const numRows = 4 + PESO_CLASSES.length
    const tensor = new Float32Array(numRows * numAnchors)

    const setAnchor = (
      idx: number,
      cx: number,
      cy: number,
      w: number,
      h: number,
      classId: number,
      conf: number,
    ) => {
      tensor[idx] = cx
      tensor[numAnchors + idx] = cy
      tensor[2 * numAnchors + idx] = w
      tensor[3 * numAnchors + idx] = h
      tensor[(4 + classId) * numAnchors + idx] = conf
    }

    // Anchor 0: ₱100 Bill (class 6) at left side
    setAnchor(0, 128, 256, 120, 80, 6, 0.94)
    // Anchor 1: Duplicate overlapping box for same ₱100 Bill (should be suppressed by NMS)
    setAnchor(1, 132, 258, 118, 78, 6, 0.72)
    // Anchor 2: ₱1,000 Polymer (class 10) at right side
    setAnchor(2, 380, 256, 140, 80, 10, 0.98)
    // Anchor 3: Low confidence noise (below 0.45 threshold -> ignored)
    setAnchor(3, 256, 120, 40, 40, 2, 0.25)

    const lb = computeLetterbox(512, 512, 512)
    const detections = decodeYolo11Output(tensor, numAnchors, 512, 512, lb)

    expect(detections).toHaveLength(2)
    expect(detections[0].key).toBe('1000_polymer')
    expect(detections[1].key).toBe('100_bill')

    const summary = summarizeDetections(detections)
    expect(summary.total).toBe(1100)
    expect(summary.breakdown.map((b) => [b.key, b.count, b.subtotal])).toEqual([
      ['1000_polymer', 1, 1000],
      ['100_bill', 1, 100],
    ])
  })
})
