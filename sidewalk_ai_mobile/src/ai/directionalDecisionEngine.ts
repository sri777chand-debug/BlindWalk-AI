import type {
  HazardDetection,
  HazardDirection,
  ProximityLevel,
  WarningStatus,
} from '../types/detection';

export const DIRECTION_ZONES: readonly HazardDirection[] = ['LEFT', 'CENTRE', 'RIGHT'];
export const MIN_GUIDANCE_CONFIDENCE = 0.55;
const REQUIRED_STABLE_FRAMES = 2;
const BLOCKED_OCCUPANCY_RATIO = 0.2;
const CLEARER_SIDE_MARGIN = 0.12;

export type ZoneEvidenceStatus =
  | 'ASSESSING'
  | 'CLEAR_IN_VIEW'
  | 'OBSTACLE_DETECTED'
  | 'BLOCKED'
  | 'UNCERTAIN';

export type GuidanceKind =
  | 'ASSESSING'
  | 'NO_OBSTACLES'
  | 'MOVE_LEFT_IF_SAFE'
  | 'MOVE_RIGHT_IF_SAFE'
  | 'CRITICAL_HAZARD_STOP'
  | 'CENTRE_BLOCKED'
  | 'PATH_BLOCKED'
  | 'DANGER_STOP'
  | 'UNCERTAIN_STOP';

export type GuidancePriority = WarningStatus | null;

export interface ZoneAssessment {
  zone: HazardDirection;
  status: ZoneEvidenceStatus;
  occupancyRatio: number;
  detectionCount: number;
  objectNames: string[];
  objects: SpatialObjectEvidence[];
  maxConfidence: number;
}

export interface SpatialObjectEvidence {
  id: string;
  objectName: string;
  confidence: number;
  proximity: ProximityLevel;
  bboxAreaRatio: number;
  direction: HazardDirection;
  isCritical: boolean;
}

export interface DirectionalGuidance {
  kind: GuidanceKind;
  priority: GuidancePriority;
  recommendation: 'LEFT' | 'RIGHT' | null;
  criticalHazardZone: HazardDirection | null;
  primaryObject: SpatialObjectEvidence | null;
  identifiedObjectCount: number;
  messageKey: GuidanceKind;
  navigationStatus:
    | 'DETECTION_INACTIVE'
    | 'ASSESSING_VISUAL_EVIDENCE'
    | 'CONTINUE_CAREFULLY'
    | 'MOVE_LEFT_ONLY_IF_SAFE'
    | 'MOVE_RIGHT_ONLY_IF_SAFE'
    | 'STOP_PATH_BLOCKED'
    | 'STOP_IMMEDIATELY'
    | 'STOP_DIRECTION_UNCLEAR';
  zones: Record<HazardDirection, ZoneAssessment>;
  announcementKey: string | null;
}

interface ZoneSample {
  state: ZoneEvidenceStatus;
  occupancyRatio: number;
  detectionCount: number;
  objectNames: string[];
  objects: SpatialObjectEvidence[];
  maxConfidence: number;
  immediateCritical: boolean;
}

interface StabilityTracker {
  state: ZoneEvidenceStatus;
  count: number;
}

const DANGEROUS_CLASSES = new Set([
  'open_manhole',
  'broken_sidewalk',
  'construction_barrier',
]);

function emptyAssessment(zone: HazardDirection, status: ZoneEvidenceStatus): ZoneAssessment {
  return {
    zone,
    status,
    occupancyRatio: 0,
    detectionCount: 0,
    objectNames: [],
    objects: [],
    maxConfidence: 0,
  };
}

export function createInactiveGuidance(): DirectionalGuidance {
  const zones = Object.fromEntries(
    DIRECTION_ZONES.map((zone) => [zone, emptyAssessment(zone, 'ASSESSING')])
  ) as Record<HazardDirection, ZoneAssessment>;
  return {
    kind: 'ASSESSING',
    priority: null,
    recommendation: null,
    criticalHazardZone: null,
    primaryObject: null,
    identifiedObjectCount: 0,
    messageKey: 'ASSESSING',
    navigationStatus: 'DETECTION_INACTIVE',
    zones,
    announcementKey: null,
  };
}

function unionArea(rectangles: [number, number, number, number][]): number {
  const xEdges = [...new Set(rectangles.flatMap(([left, , right]) => [left, right]))]
    .sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xEdges.length - 1; i += 1) {
    const left = xEdges[i];
    const right = xEdges[i + 1];
    if (right <= left) continue;
    const intervals = rectangles
      .filter(([x1, , x2]) => x1 < right && x2 > left)
      .map(([, top, , bottom]) => [top, bottom] as const)
      .sort((a, b) => a[0] - b[0]);
    let coveredHeight = 0;
    let start: number | null = null;
    let end = 0;
    for (const [top, bottom] of intervals) {
      if (start === null) {
        start = top;
        end = bottom;
      } else if (top <= end) {
        end = Math.max(end, bottom);
      } else {
        coveredHeight += end - start;
        start = top;
        end = bottom;
      }
    }
    if (start !== null) coveredHeight += end - start;
    area += (right - left) * coveredHeight;
  }
  return area;
}

function buildZoneSamples(
  detections: readonly HazardDetection[],
  frameWidth: number,
  frameHeight: number
): Record<HazardDirection, ZoneSample> {
  let invalidDetectionEvidence = false;
  const evidence = Object.fromEntries(
    DIRECTION_ZONES.map((zone) => [zone, {
      rectangles: [] as [number, number, number, number][],
      reliable: [] as HazardDetection[],
      uncertain: [] as HazardDetection[],
      objects: [] as SpatialObjectEvidence[],
      immediateCritical: false,
    }])
  ) as Record<HazardDirection, {
    rectangles: [number, number, number, number][];
    reliable: HazardDetection[];
    uncertain: HazardDetection[];
    objects: SpatialObjectEvidence[];
    immediateCritical: boolean;
  }>;

  for (const detection of detections) {
    const sourceWidth = detection.frameWidth > 0 ? detection.frameWidth : frameWidth;
    const sourceHeight = detection.frameHeight > 0 ? detection.frameHeight : frameHeight;
    const [rawLeft, rawTop, rawRight, rawBottom] = detection.bbox;
    if (![rawLeft, rawTop, rawRight, rawBottom].every(Number.isFinite) ||
      rawRight <= rawLeft || rawBottom <= rawTop) {
      invalidDetectionEvidence = true;
      continue;
    }
    const left = Math.max(0, Math.min(frameWidth, rawLeft * frameWidth / sourceWidth));
    const top = Math.max(0, Math.min(frameHeight, rawTop * frameHeight / sourceHeight));
    const right = Math.max(0, Math.min(frameWidth, rawRight * frameWidth / sourceWidth));
    const bottom = Math.max(0, Math.min(frameHeight, rawBottom * frameHeight / sourceHeight));
    if (![left, top, right, bottom].every(Number.isFinite)) {
      invalidDetectionEvidence = true;
      continue;
    }
    if (right <= left || bottom <= top) {
      invalidDetectionEvidence = true;
      continue;
    }

    const confidence = Number.isFinite(detection.confidence)
      ? Math.max(0, Math.min(1, detection.confidence))
      : 0;
    const highConfidence = confidence >= MIN_GUIDANCE_CONFIDENCE;
    const normalizedClass = detection.hazardCategory.toLowerCase().replace(/[ -]+/g, '_');
    const criticalEvidence = highConfidence &&
      (DANGEROUS_CLASSES.has(normalizedClass) ||
        (detection.warningStatus === 'CRITICAL' && detection.proximity === 'NEAR'));
    const objectCentreX = (left + right) / 2;
    const objectDirection: HazardDirection = objectCentreX < frameWidth / 3
      ? 'LEFT'
      : objectCentreX >= 2 * frameWidth / 3
        ? 'RIGHT'
        : 'CENTRE';

    DIRECTION_ZONES.forEach((zone, index) => {
      const zoneLeft = index * frameWidth / 3;
      const zoneRight = (index + 1) * frameWidth / 3;
      const clippedLeft = Math.max(left, zoneLeft);
      const clippedRight = Math.min(right, zoneRight);
      if (clippedRight <= clippedLeft) return;
      const zoneEvidence = evidence[zone];
      zoneEvidence.rectangles.push([clippedLeft, top, clippedRight, bottom]);
      if (!zoneEvidence.objects.some((item) => item.id === detection.id)) {
        zoneEvidence.objects.push({
          id: detection.id,
          objectName: detection.objectName,
          confidence,
          proximity: detection.proximity,
          bboxAreaRatio: ((right - left) * (bottom - top)) / (frameWidth * frameHeight),
          direction: objectDirection,
          isCritical: criticalEvidence,
        });
      }
      if (highConfidence) {
        zoneEvidence.reliable.push(detection);
        zoneEvidence.immediateCritical ||= criticalEvidence;
      } else {
        zoneEvidence.uncertain.push(detection);
      }
    });
  }

  return Object.fromEntries(DIRECTION_ZONES.map((zone) => {
    const zoneEvidence = evidence[zone];
    const area = unionArea(zoneEvidence.rectangles);
    const occupancyRatio = Math.min(1, area / (frameWidth * frameHeight / 3));
    const detectionCount = zoneEvidence.reliable.length + zoneEvidence.uncertain.length +
      (invalidDetectionEvidence ? 1 : 0);
    const objectNames = [...new Set([
      ...zoneEvidence.reliable,
      ...zoneEvidence.uncertain,
    ].map((detection) => detection.objectName))];
    const maxConfidence = Math.max(0, ...zoneEvidence.objects.map((object) => object.confidence));

    let state: ZoneEvidenceStatus;
    if (invalidDetectionEvidence || zoneEvidence.uncertain.length > 0) state = 'UNCERTAIN';
    else if (zoneEvidence.reliable.length === 0) state = 'CLEAR_IN_VIEW';
    else if (occupancyRatio >= BLOCKED_OCCUPANCY_RATIO) state = 'BLOCKED';
    else state = 'OBSTACLE_DETECTED';

    return [zone, {
      state,
      occupancyRatio,
      detectionCount,
      objectNames,
      objects: zoneEvidence.objects,
      maxConfidence,
      immediateCritical: zoneEvidence.immediateCritical,
    }];
  })) as Record<HazardDirection, ZoneSample>;
}

function asAssessment(zone: HazardDirection, sample: ZoneSample, status: ZoneEvidenceStatus): ZoneAssessment {
  return {
    zone,
    status,
    occupancyRatio: sample.occupancyRatio,
    detectionCount: sample.detectionCount,
    objectNames: sample.objectNames,
    objects: sample.objects,
    maxConfidence: sample.maxConfidence,
  };
}

const GENERIC_OBJECT_LABELS = new Set([
  '', 'object', 'obstacle', 'unknown', 'unknown item', 'unidentified object',
  'other obstacle', 'roadside obstacle', 'pedestrian path obstacle',
]);

function normalizeObjectLabel(objectName: string): string {
  return objectName.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').toLocaleLowerCase();
}

function hasUsableObjectLabel(objectName: string): boolean {
  return !GENERIC_OBJECT_LABELS.has(normalizeObjectLabel(objectName));
}

function getUniqueObjects(zones: Record<HazardDirection, ZoneAssessment>): SpatialObjectEvidence[] {
  const objects = new Map<string, SpatialObjectEvidence>();
  for (const zone of DIRECTION_ZONES) {
    for (const object of zones[zone].objects) {
      const identity = object.id || `${object.direction}:${normalizeObjectLabel(object.objectName)}`;
      if (!objects.has(identity)) objects.set(identity, object);
    }
  }
  return [...objects.values()];
}

function scoreObject(object: SpatialObjectEvidence): number {
  const proximityScore: Record<ProximityLevel, number> = {
    NEAR: 300,
    MEDIUM: 200,
    FAR: 100,
    UNKNOWN: 0,
  };
  return (object.isCritical ? 1000 : 0) + proximityScore[object.proximity] +
    (object.direction === 'CENTRE' ? 30 : 0) +
    Math.min(1, Math.max(0, object.bboxAreaRatio)) * 20 +
    Math.min(1, Math.max(0, object.confidence)) * 10;
}

function selectPrimaryObject(objects: readonly SpatialObjectEvidence[]): SpatialObjectEvidence | null {
  return objects
    .filter((object) => object.confidence >= MIN_GUIDANCE_CONFIDENCE && hasUsableObjectLabel(object.objectName))
    .slice()
    .sort((left, right) => scoreObject(right) - scoreObject(left))[0] ?? null;
}

function makeGuidance(
  kind: GuidanceKind,
  zones: Record<HazardDirection, ZoneAssessment>,
  recommendation: 'LEFT' | 'RIGHT' | null = null,
  criticalHazardZone: HazardDirection | null = null
): DirectionalGuidance {
  const allObjects = getUniqueObjects(zones);
  const speakableObjects = allObjects.filter((object) =>
    object.confidence >= MIN_GUIDANCE_CONFIDENCE && hasUsableObjectLabel(object.objectName)
  );
  const primaryObject = selectPrimaryObject(speakableObjects);
  const navigationStatus: DirectionalGuidance['navigationStatus'] =
    kind === 'NO_OBSTACLES' ? 'CONTINUE_CAREFULLY' :
      kind === 'MOVE_LEFT_IF_SAFE' ? 'MOVE_LEFT_ONLY_IF_SAFE' :
        kind === 'MOVE_RIGHT_IF_SAFE' ? 'MOVE_RIGHT_ONLY_IF_SAFE' :
          kind === 'PATH_BLOCKED' ? 'STOP_PATH_BLOCKED' :
            kind === 'DANGER_STOP' ? 'STOP_IMMEDIATELY' :
              kind === 'CRITICAL_HAZARD_STOP' ? 'STOP_IMMEDIATELY' :
              kind === 'ASSESSING' ? 'ASSESSING_VISUAL_EVIDENCE' :
                kind === 'UNCERTAIN_STOP' || kind === 'CENTRE_BLOCKED'
                  ? 'STOP_DIRECTION_UNCLEAR'
                  : 'ASSESSING_VISUAL_EVIDENCE';
  const priority: GuidancePriority =
    kind === 'DANGER_STOP' || kind === 'PATH_BLOCKED' || kind === 'CENTRE_BLOCKED' || kind === 'CRITICAL_HAZARD_STOP'
      ? 'CRITICAL'
      : kind === 'MOVE_LEFT_IF_SAFE' || kind === 'MOVE_RIGHT_IF_SAFE'
        ? 'WARNING'
        : kind === 'UNCERTAIN_STOP'
          ? 'WARNING'
          : kind === 'NO_OBSTACLES'
            ? 'CAUTION'
            : null;
  const detectedObjectsKey = speakableObjects
    .map((object) => `${normalizeObjectLabel(object.objectName)}:${object.direction}:${object.isCritical ? 'CRITICAL' : 'NORMAL'}`)
    .sort()
    .join(',');
  const announcementKey = priority === null
    ? null
    : `${kind}:${recommendation ?? '-'}:${criticalHazardZone ?? '-'}:${detectedObjectsKey}:${DIRECTION_ZONES.map((zone) =>
      `${zone}=${zones[zone].status}`
    ).join('|')}`;
  return {
    kind,
    priority,
    recommendation,
    criticalHazardZone,
    primaryObject,
    identifiedObjectCount: speakableObjects.length,
    messageKey: kind,
    navigationStatus,
    zones,
    announcementKey,
  };
}

function recommendClearerSide(
  left: ZoneAssessment,
  right: ZoneAssessment
): 'LEFT' | 'RIGHT' | null {
  const leftClear = left.status === 'CLEAR_IN_VIEW';
  const rightClear = right.status === 'CLEAR_IN_VIEW';
  if (leftClear && !rightClear && right.status !== 'UNCERTAIN' && right.status !== 'ASSESSING') {
    return 'LEFT';
  }
  if (rightClear && !leftClear && left.status !== 'UNCERTAIN' && left.status !== 'ASSESSING') {
    return 'RIGHT';
  }
  const leftKnown = left.status === 'OBSTACLE_DETECTED' || left.status === 'BLOCKED';
  const rightKnown = right.status === 'OBSTACLE_DETECTED' || right.status === 'BLOCKED';
  if (leftKnown && rightKnown && Math.abs(left.occupancyRatio - right.occupancyRatio) >= CLEARER_SIDE_MARGIN) {
    return left.occupancyRatio < right.occupancyRatio ? 'LEFT' : 'RIGHT';
  }
  return null;
}

export class DirectionalDecisionEngine {
  private readonly stability: Record<HazardDirection, StabilityTracker> = {
    LEFT: { state: 'ASSESSING', count: 0 },
    CENTRE: { state: 'ASSESSING', count: 0 },
    RIGHT: { state: 'ASSESSING', count: 0 },
  };

  reset(): void {
    DIRECTION_ZONES.forEach((zone) => {
      this.stability[zone] = { state: 'ASSESSING', count: 0 };
    });
  }

  update(
    detections: readonly HazardDetection[],
    frameWidth: number,
    frameHeight: number,
    engineConnected: boolean
  ): DirectionalGuidance {
    if (!engineConnected || !Number.isFinite(frameWidth) || !Number.isFinite(frameHeight) ||
      frameWidth <= 0 || frameHeight <= 0) {
      return makeGuidance('UNCERTAIN_STOP', {
        LEFT: emptyAssessment('LEFT', 'UNCERTAIN'),
        CENTRE: emptyAssessment('CENTRE', 'UNCERTAIN'),
        RIGHT: emptyAssessment('RIGHT', 'UNCERTAIN'),
      });
    }

    const samples = buildZoneSamples(detections, frameWidth, frameHeight);
    const zones = {} as Record<HazardDirection, ZoneAssessment>;
    const isOccupiedState = (state: ZoneEvidenceStatus) =>
      state === 'OBSTACLE_DETECTED' || state === 'BLOCKED';

    for (const zone of DIRECTION_ZONES) {
      const sample = samples[zone];
      const tracker = this.stability[zone];
      if (sample.state === tracker.state) {
        tracker.count += 1;
      } else if (
        isOccupiedState(sample.state) &&
        isOccupiedState(tracker.state) &&
        tracker.count >= REQUIRED_STABLE_FRAMES
      ) {
        tracker.state = sample.state;
        tracker.count = REQUIRED_STABLE_FRAMES;
      } else {
        tracker.state = sample.state;
        tracker.count = 1;
      }
      const status = sample.immediateCritical
        ? 'BLOCKED'
        : tracker.count >= REQUIRED_STABLE_FRAMES
          ? sample.state
          : 'ASSESSING';
      zones[zone] = asAssessment(zone, sample, status);
    }

    if (samples.CENTRE.immediateCritical) return makeGuidance('CENTRE_BLOCKED', zones, null, 'CENTRE');
    const criticalSide = DIRECTION_ZONES.find((zone) => zone !== 'CENTRE' && samples[zone].immediateCritical);
    if (criticalSide) return makeGuidance('CRITICAL_HAZARD_STOP', zones, null, criticalSide);

    const left = zones.LEFT;
    const centre = zones.CENTRE;
    const right = zones.RIGHT;
    if (left.status === 'BLOCKED' && centre.status === 'BLOCKED' && right.status === 'BLOCKED') {
      return makeGuidance('DANGER_STOP', zones);
    }
    if (left.status === 'BLOCKED' && right.status === 'BLOCKED') {
      return makeGuidance('PATH_BLOCKED', zones);
    }
    if (DIRECTION_ZONES.some((zone) => zones[zone].status === 'UNCERTAIN' || zones[zone].status === 'ASSESSING')) {
      return makeGuidance('UNCERTAIN_STOP', zones);
    }

    const leftOrRightObstacle = left.status === 'BLOCKED' || left.status === 'OBSTACLE_DETECTED' ||
      right.status === 'BLOCKED' || right.status === 'OBSTACLE_DETECTED';
    if (centre.status === 'BLOCKED' || centre.status === 'OBSTACLE_DETECTED') {
      const recommendation = recommendClearerSide(left, right);
      if (recommendation && zones[recommendation].status !== 'BLOCKED') {
        return makeGuidance(
          recommendation === 'LEFT' ? 'MOVE_LEFT_IF_SAFE' : 'MOVE_RIGHT_IF_SAFE',
          zones,
          recommendation
        );
      }
      return makeGuidance('CENTRE_BLOCKED', zones);
    }

    if (left.status === 'BLOCKED' && right.status !== 'CLEAR_IN_VIEW') {
      return makeGuidance('PATH_BLOCKED', zones);
    }
    if (right.status === 'BLOCKED' && left.status !== 'CLEAR_IN_VIEW') {
      return makeGuidance('PATH_BLOCKED', zones);
    }
    if (leftOrRightObstacle) {
      const recommended = left.status === 'BLOCKED' || left.status === 'OBSTACLE_DETECTED'
        ? right.status === 'CLEAR_IN_VIEW' && centre.status === 'CLEAR_IN_VIEW' ? 'RIGHT' : null
        : left.status === 'CLEAR_IN_VIEW' && centre.status === 'CLEAR_IN_VIEW' ? 'LEFT' : null;
      if (recommended) {
        return makeGuidance(
          recommended === 'LEFT' ? 'MOVE_LEFT_IF_SAFE' : 'MOVE_RIGHT_IF_SAFE',
          zones,
          recommended
        );
      }
      return makeGuidance('UNCERTAIN_STOP', zones);
    }

    if (DIRECTION_ZONES.every((zone) => zones[zone].status === 'CLEAR_IN_VIEW')) {
      return makeGuidance('NO_OBSTACLES', zones);
    }
    return makeGuidance('UNCERTAIN_STOP', zones);
  }
}

export interface AnnouncementDecision {
  announce: boolean;
  reason: string;
}

export class GuidanceAnnouncementGate {
  private lastKey: string | null = null;
  private lastPriority: number = 0;
  private lastAt = 0;

  constructor(private readonly repeatCooldownMs = 8000) {}

  evaluate(
    guidance: DirectionalGuidance,
    speechEnabled: boolean,
    voiceAlertsEnabled: boolean,
    now = Date.now()
  ): AnnouncementDecision {
    if (!speechEnabled) return { announce: false, reason: 'speech-disabled' };
    if (!voiceAlertsEnabled) return { announce: false, reason: 'voice-alerts-disabled' };
    if (!guidance.announcementKey || !guidance.priority) {
      return { announce: false, reason: 'missing-guidance-key' };
    }
    const isInitialWarmupOnly =
      guidance.kind === 'UNCERTAIN_STOP' &&
      !guidance.primaryObject &&
      DIRECTION_ZONES.every(
        (zone) =>
          guidance.zones[zone].status === 'ASSESSING' ||
          guidance.zones[zone].status === 'CLEAR_IN_VIEW'
      );
    if (isInitialWarmupOnly) {
      return { announce: false, reason: 'stabilizing-assessing-warmup' };
    }
    const priority = guidance.priority === 'CRITICAL' ? 3 : guidance.priority === 'WARNING' ? 2 : 1;
    if (guidance.kind === 'NO_OBSTACLES' && guidance.announcementKey === this.lastKey) {
      return { announce: false, reason: 'no-obstacles-already-announced' };
    }
    if (guidance.announcementKey !== this.lastKey) {
      return { announce: true, reason: 'guidance-changed' };
    }
    if (priority > this.lastPriority) {
      return { announce: true, reason: 'priority-escalated' };
    }
    if (now - this.lastAt >= this.repeatCooldownMs) {
      return { announce: true, reason: 'repeat-cooldown-elapsed' };
    }
    return { announce: false, reason: 'duplicate-within-cooldown' };
  }

  shouldAnnounce(
    guidance: DirectionalGuidance,
    speechEnabled: boolean,
    voiceAlertsEnabled: boolean,
    now = Date.now()
  ): boolean {
    return this.evaluate(guidance, speechEnabled, voiceAlertsEnabled, now).announce;
  }

  markAnnounced(guidance: DirectionalGuidance, now = Date.now()): void {
    if (!guidance.announcementKey || !guidance.priority) return;
    this.lastKey = guidance.announcementKey;
    this.lastPriority = guidance.priority === 'CRITICAL' ? 3 : guidance.priority === 'WARNING' ? 2 : 1;
    this.lastAt = now;
  }

  reset(): void {
    this.lastKey = null;
    this.lastPriority = 0;
    this.lastAt = 0;
  }
}
