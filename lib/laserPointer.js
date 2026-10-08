// Excalidraw의 "pressure 끔(굵기 일정)" 펜 선 계산을 그대로 옮긴 코드입니다.
// 출처: Excalidraw 저장소 packages/laser-pointer (MIT License, Copyright (c) 2020 Excalidraw)
// https://github.com/excalidraw/excalidraw
//
// 펜 경로를 따라 굵기가 일정한 외곽선(다각형)을 만듭니다. 급하게 꺾이는 곳(75도보다 뾰족한 모서리)은
// 따로 찾아내 둥근 이음으로 채우기 때문에 ㅅ 같은 글자의 꼭짓점에 덩어리나 고리가 생기지 않습니다.

function add([ax, ay, ar], [bx, by, br]) {
  return [ax + bx, ay + by, ar + br];
}
function sub([ax, ay, ar], [bx, by, br]) {
  return [ax - bx, ay - by, ar - br];
}
function smul([x, y, r], s) {
  return [x * s, y * s, r * s];
}
function norm([x, y, r]) {
  return [x / Math.sqrt(x ** 2 + y ** 2), y / Math.sqrt(x ** 2 + y ** 2), r];
}
function rot([x, y, r], rad) {
  return [Math.cos(rad) * x - Math.sin(rad) * y, Math.sin(rad) * x + Math.cos(rad) * y, r];
}
function plerp(a, b, t) {
  return add(a, smul(sub(b, a), t));
}
function angle(p, p1, p2) {
  return Math.atan2(p2[1] - p[1], p2[0] - p[0]) - Math.atan2(p1[1] - p[1], p1[0] - p[0]);
}
function normAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
function mag([x, y]) {
  return Math.sqrt(x ** 2 + y ** 2);
}
function dist([ax, ay], [bx, by]) {
  return Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
}
function runLength(ps) {
  if (ps.length < 2) return 0;
  let len = 0;
  for (let i = 1; i <= ps.length - 1; i++) len += dist(ps[i - 1], ps[i]);
  len += dist(ps[ps.length - 2], ps[ps.length - 1]);
  return len;
}

const CORNER_DETECTION_MAX_ANGLE = 75;
const cornerDetectionVariance = (s) => (s > 35 ? 0.5 : 1);
const MAX_TAIL_LENGTH = 50;

export class LaserPointer {
  // size: 선 굵기의 절반(반지름), streamline: 펜을 따라가는 느슨함 (0이면 펜 위치 그대로)
  constructor({ size = 2, streamline = 0.45 } = {}) {
    this.size = size;
    this.streamline = streamline;
    this.originalPoints = [];
    this.stablePoints = [];
    this.tailPoints = [];
    this.isFresh = true;
  }

  get lastPoint() {
    return this.tailPoints[this.tailPoints.length - 1] ?? this.stablePoints[this.stablePoints.length - 1];
  }

  addPoint(point) {
    const lastPoint = this.originalPoints[this.originalPoints.length - 1];
    if (lastPoint && lastPoint[0] === point[0] && lastPoint[1] === point[1]) return;
    this.originalPoints.push(point);
    if (this.isFresh) {
      this.isFresh = false;
      this.stablePoints.push(point);
      return;
    }
    if (this.streamline > 0) point = plerp(this.lastPoint, point, 1 - this.streamline);
    this.tailPoints.push(point);
    if (runLength(this.tailPoints) > MAX_TAIL_LENGTH) {
      this.stablePoints.push(...this.tailPoints);
      this.tailPoints = [];
    }
  }

  getStrokeOutline() {
    if (this.isFresh) return [];
    const points = [...this.stablePoints, ...this.tailPoints];
    const len = points.length;
    const size = this.size;
    if (len === 0) return [];

    if (len === 1) {
      const c = points[0];
      if (size < 0.5) return [];
      const ps = [];
      for (let theta = 0; theta <= Math.PI * 2; theta += Math.PI / 16) ps.push(add(c, smul(rot([1, 0, 0], theta), size)));
      ps.push(add(c, smul([1, 0, 0], size)));
      return ps;
    }

    if (len === 2) {
      const c = points[0];
      const n = points[1];
      if (size < 0.5) return [];
      const ps = [];
      const pAngle = angle(c, [c[0], c[1] - 100, c[2]], n);
      for (let theta = pAngle; theta <= Math.PI + pAngle; theta += Math.PI / 16) {
        ps.push(add(c, smul(rot([1, 0, 0], theta), size)));
      }
      for (let theta = Math.PI + pAngle; theta <= Math.PI * 2 + pAngle; theta += Math.PI / 16) {
        ps.push(add(n, smul(rot([1, 0, 0], theta), size)));
      }
      ps.push(ps[0]);
      return ps;
    }

    const forwardPoints = [];
    const backwardPoints = [];
    let speed = 0;
    let prevSpeed = 0;

    for (let i = 1; i < len - 1; i++) {
      const p = points[i - 1];
      const c = points[i];
      const n = points[i + 1];
      const d = dist(p, c);
      speed = prevSpeed + (d - prevSpeed) * 0.2;
      const cSize = size;

      const dirPC = norm(sub(p, c));
      const dirNC = norm(sub(n, c));
      const p1dirPC = rot(dirPC, Math.PI / 2);
      const p2dirPC = rot(dirPC, -Math.PI / 2);
      const p1dirNC = rot(dirNC, Math.PI / 2);
      const p2dirNC = rot(dirNC, -Math.PI / 2);
      const p1PC = add(c, smul(p1dirPC, cSize));
      const p2PC = add(c, smul(p2dirPC, cSize));
      const p1NC = add(c, smul(p1dirNC, cSize));
      const p2NC = add(c, smul(p2dirNC, cSize));
      const ftdir = add(p1dirPC, p2dirNC);
      const btdir = add(p2dirPC, p1dirNC);
      const paPC = add(c, smul(mag(ftdir) === 0 ? dirPC : norm(ftdir), cSize));
      const paNC = add(c, smul(mag(btdir) === 0 ? dirNC : norm(btdir), cSize));

      const cAngle = normAngle(angle(c, p, n));
      const D_ANGLE = (CORNER_DETECTION_MAX_ANGLE / 180) * Math.PI * cornerDetectionVariance(speed);

      if (Math.abs(cAngle) < D_ANGLE) {
        // 뾰족한 모서리: 바깥쪽을 둥근 이음으로 채웁니다.
        const tAngle = Math.abs(normAngle(Math.PI - cAngle));
        if (tAngle === 0) continue;
        if (cAngle < 0) {
          backwardPoints.push(p2PC, paNC);
          for (let theta = 0; theta <= tAngle; theta += tAngle / 4) {
            forwardPoints.push(add(c, rot(smul(p1dirPC, cSize), theta)));
          }
          for (let theta = tAngle; theta >= 0; theta -= tAngle / 4) {
            backwardPoints.push(add(c, rot(smul(p1dirPC, cSize), theta)));
          }
          backwardPoints.push(paNC, p1NC);
        } else {
          forwardPoints.push(p1PC, paPC);
          for (let theta = 0; theta <= tAngle; theta += tAngle / 4) {
            backwardPoints.push(add(c, rot(smul(p1dirPC, -cSize), -theta)));
          }
          for (let theta = tAngle; theta >= 0; theta -= tAngle / 4) {
            forwardPoints.push(add(c, rot(smul(p1dirPC, -cSize), -theta)));
          }
          forwardPoints.push(paPC, p2NC);
        }
      } else {
        forwardPoints.push(paPC);
        backwardPoints.push(paNC);
      }
      prevSpeed = speed;
    }

    const first = points[0];
    const second = points[1];
    const penultimate = points[len - 2];
    const ultimate = points[len - 1];
    const dirFS = norm(sub(second, first));
    const dirPU = norm(sub(penultimate, ultimate));
    const ppdirFS = rot(dirFS, -Math.PI / 2);
    const ppdirPU = rot(dirPU, Math.PI / 2);

    const startCap = [];
    const endCap = [];
    if (size > 0.1) {
      for (let theta = 0; theta <= Math.PI; theta += Math.PI / 16) {
        startCap.unshift(add(first, rot(smul(ppdirFS, size), -theta)));
      }
      startCap.unshift(add(first, smul(ppdirFS, -size)));
    } else {
      startCap.push(first);
    }
    for (let theta = 0; theta <= Math.PI * 3; theta += Math.PI / 16) {
      endCap.push(add(ultimate, rot(smul(ppdirPU, -size), -theta)));
    }

    const strokeOutline = [...startCap, ...forwardPoints, ...endCap.reverse(), ...backwardPoints.reverse()];
    if (startCap.length > 0) strokeOutline.push(startCap[0]);
    return strokeOutline;
  }
}
