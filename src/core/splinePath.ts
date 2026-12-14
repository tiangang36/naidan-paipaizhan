import { BINARY_FEEL_CONSTANTS } from '../config/feel';
import type { RawLevelPoint } from './types';

export interface SplineSample {
  x: number;
  y: number;
  angle: number;
  portalScale: number;
}

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  dx: number;
  dy: number;
  len: number;
  startDist: number;
  angle: number;
}

export class SplinePath {
  readonly points: Array<{ x: number; y: number }>;
  readonly segments: Segment[] = [];
  readonly totalLength: number;
  readonly isClosed: boolean;

  constructor(rawPoints: RawLevelPoint[], isClosed: boolean) {
    this.isClosed = isClosed;
    const sorted = [...rawPoints].sort((a, b) => a.pathIndex - b.pathIndex);
    // 网格单元 (gx, gy) 的世界中心位于 (gx + 0.5, gy + 0.5)
    this.points = sorted.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 }));

    let accum = 0;
    const count = this.points.length;
    if (count >= 2) {
      const segLimit = isClosed ? count : count - 1;
      for (let i = 0; i < segLimit; i++) {
        const a = this.points[i];
        const b = this.points[(i + 1) % count];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len > 1e-4) {
          this.segments.push({
            ax: a.x,
            ay: a.y,
            bx: b.x,
            by: b.y,
            dx,
            dy,
            len,
            startDist: accum,
            angle: Math.atan2(dy, dx),
          });
          accum += len;
        }
      }
    }
    this.totalLength = Math.max(1, accum);
  }

  wrapDist(dist: number): number {
    const m = dist % this.totalLength;
    return m < 0 ? m + this.totalLength : m;
  }

  wrappedForwardDist(fromDist: number, toDist: number): number {
    return this.wrapDist(toDist - fromDist);
  }

  wrappedSignedDist(fromDist: number, toDist: number): number {
    const fwd = this.wrappedForwardDist(fromDist, toDist);
    return fwd > this.totalLength * 0.5 ? fwd - this.totalLength : fwd;
  }

  wrappedMinDist(a: number, b: number): number {
    const fwd = this.wrappedForwardDist(a, b);
    return Math.min(fwd, this.totalLength - fwd);
  }

  sampleAtDist(rawDist: number): SplineSample {
    const dist = this.wrapDist(rawDist);
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (dist <= seg.startDist + seg.len || i === this.segments.length - 1) {
        const t = Math.max(0, Math.min(1, (dist - seg.startDist) / seg.len));
        const x = seg.ax + seg.dx * t;
        const y = seg.ay + seg.dy * t;

        let portalScale = 1;
        if (!this.isClosed) {
          const edgeDist = Math.min(dist, this.totalLength - dist);
          if (edgeDist < 1.2) {
            const ratio = Math.max(0, edgeDist / 1.2);
            portalScale =
              BINARY_FEEL_CONSTANTS.PORTAL_MIN_LENGTH_SCALE +
              (1 - BINARY_FEEL_CONSTANTS.PORTAL_MIN_LENGTH_SCALE) * ratio;
          }
        }

        return { x, y, angle: seg.angle, portalScale };
      }
    }
    const first = this.points[0] ?? { x: 0, y: 0 };
    return { x: first.x, y: first.y, angle: 0, portalScale: 1 };
  }

  /**
   * 车位朝向方向向量（Unity 角度：0=+Y, 90=+X, 180=-Y, 270=-X）
   */
  static directionVector(directionValue: number): { dx: number; dy: number } {
    const rad = (directionValue * Math.PI) / 180;
    return { dx: Math.round(Math.sin(rad)), dy: Math.round(Math.cos(rad)) };
  }

  /**
   * 严格横平竖直正交射线求交：从车位锚点沿朝向发射射线，求最近垂直轨道段交点
   */
  projectHolderAttachment(
    hx: number,
    hy: number,
    directionValue: number
  ): { attachDist: number; attachPoint: { x: number; y: number }; rayDist: number } {
    const dir = SplinePath.directionVector(directionValue);
    let bestRayDist = Infinity;
    let bestAttachDist = 0;
    let bestPt = { x: hx, y: hy };

    const tryIntersect = (tolerance: number) => {
      for (const seg of this.segments) {
        if (dir.dx !== 0) {
          // 水平射线（y = hy），求交垂直轨道段（ax == bx）
          if (Math.abs(seg.ax - seg.bx) < 1e-4) {
            const minY = Math.min(seg.ay, seg.by);
            const maxY = Math.max(seg.ay, seg.by);
            if (hy >= minY - tolerance && hy <= maxY + tolerance) {
              const tRay = (seg.ax - hx) / dir.dx;
              if (tRay > 0 && tRay < bestRayDist) {
                const segRatio =
                  seg.len > 1e-4
                    ? Math.max(0, Math.min(1, (hy - seg.ay) / seg.dy))
                    : 0;
                bestRayDist = tRay;
                bestAttachDist = seg.startDist + seg.len * segRatio;
                bestPt = { x: seg.ax, y: hy };
              }
            }
          }
        } else if (dir.dy !== 0) {
          // 垂直射线（x = hx），求交水平轨道段（ay == by）
          if (Math.abs(seg.ay - seg.by) < 1e-4) {
            const minX = Math.min(seg.ax, seg.bx);
            const maxX = Math.max(seg.ax, seg.bx);
            if (hx >= minX - tolerance && hx <= maxX + tolerance) {
              const tRay = (seg.ay - hy) / dir.dy;
              if (tRay > 0 && tRay < bestRayDist) {
                const segRatio =
                  seg.len > 1e-4
                    ? Math.max(0, Math.min(1, (hx - seg.ax) / seg.dx))
                    : 0;
                bestRayDist = tRay;
                bestAttachDist = seg.startDist + seg.len * segRatio;
                bestPt = { x: hx, y: seg.ay };
              }
            }
          }
        }
      }
    };

    tryIntersect(0.01);
    if (!Number.isFinite(bestRayDist)) {
      tryIntersect(0.75);
    }

    if (!Number.isFinite(bestRayDist)) {
      bestRayDist = 8.5;
      bestPt = { x: hx + dir.dx * bestRayDist, y: hy + dir.dy * bestRayDist };
    }

    return {
      attachDist: this.wrapDist(bestAttachDist),
      attachPoint: bestPt,
      rayDist: bestRayDist,
    };
  }
}
