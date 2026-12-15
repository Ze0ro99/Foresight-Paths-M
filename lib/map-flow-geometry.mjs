function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function validCoordinate(point) {
  return point &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180;
}

function toVector(point) {
  const latitude = point.lat * Math.PI / 180;
  const longitude = point.lng * Math.PI / 180;
  const cosLatitude = Math.cos(latitude);
  return [
    cosLatitude * Math.cos(longitude),
    cosLatitude * Math.sin(longitude),
    Math.sin(latitude),
  ];
}

function normalizeLongitude(value) {
  const normalized = ((value + 540) % 360) - 180;
  return Math.abs(normalized) < 1e-10 ? 0 : normalized;
}

/**
 * Build display geometry for an observed parent -> child event relationship.
 * The returned coordinates are visual great-circle samples, not evidence that
 * one event caused the other or that traffic traversed this path.
 *
 * Dateline crossings are split at +/-180 degrees so MapLibre does not draw a
 * false line across the entire world map.
 */
export function buildGreatCircleSegments(from, to, requestedSteps = 40) {
  if (!validCoordinate(from) || !validCoordinate(to)) return [];

  const parsedSteps = Number.isFinite(Number(requestedSteps))
    ? Math.round(Number(requestedSteps))
    : 40;
  const steps = clamp(parsedSteps, 2, 128);
  const start = toVector(from);
  const end = toVector(to);
  const dot = clamp(
    start[0] * end[0] + start[1] * end[1] + start[2] * end[2],
    -1,
    1,
  );
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const samples = [];

  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    let vector;

    if (omega < 1e-8) {
      vector = start;
    } else if (Math.abs(sinOmega) < 1e-8 && dot < 0) {
      // Antipodal endpoints have infinitely many great circles. Select a stable
      // perpendicular tangent so every sample remains on the unit sphere.
      const basis = Math.abs(start[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
      const tangent = [
        start[1] * basis[2] - start[2] * basis[1],
        start[2] * basis[0] - start[0] * basis[2],
        start[0] * basis[1] - start[1] * basis[0],
      ];
      const tangentMagnitude = Math.hypot(tangent[0], tangent[1], tangent[2]) || 1;
      const unitTangent = tangent.map(value => value / tangentMagnitude);
      vector = start.map((value, axis) =>
        value * Math.cos(Math.PI * t) + unitTangent[axis] * Math.sin(Math.PI * t)
      );
    } else if (Math.abs(sinOmega) < 1e-8) {
      vector = start;
    } else {
      const startWeight = Math.sin((1 - t) * omega) / sinOmega;
      const endWeight = Math.sin(t * omega) / sinOmega;
      vector = start.map((value, axis) => value * startWeight + end[axis] * endWeight);
    }

    const magnitude = Math.hypot(vector[0], vector[1], vector[2]) || 1;
    const x = vector[0] / magnitude;
    const y = vector[1] / magnitude;
    const z = clamp(vector[2] / magnitude, -1, 1);
    const latitude = Math.asin(z) * 180 / Math.PI;
    const longitude = normalizeLongitude(Math.atan2(y, x) * 180 / Math.PI);
    samples.push([longitude, latitude]);
  }

  const segments = [];
  let current = [samples[0]];

  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const next = samples[index];
    const deltaLongitude = next[0] - previous[0];

    if (deltaLongitude > 180 || deltaLongitude < -180) {
      const crossesEast = deltaLongitude < -180;
      const unwrappedNextLongitude = next[0] + (crossesEast ? 360 : -360);
      const seamLongitude = crossesEast ? 180 : -180;
      const denominator = unwrappedNextLongitude - previous[0];
      const fraction = denominator === 0
        ? 0.5
        : clamp((seamLongitude - previous[0]) / denominator, 0, 1);
      const seamLatitude = previous[1] + (next[1] - previous[1]) * fraction;
      const oppositeSeamLongitude = seamLongitude === 180 ? -180 : 180;

      current.push([seamLongitude, seamLatitude]);
      if (current.length > 1) segments.push(current);
      current = [[oppositeSeamLongitude, seamLatitude], next];
    } else {
      current.push(next);
    }
  }

  if (current.length > 1) segments.push(current);
  return segments;
}
