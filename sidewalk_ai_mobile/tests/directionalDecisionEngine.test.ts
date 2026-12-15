import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DirectionalDecisionEngine,
  GuidanceAnnouncementGate,
} from '../src/ai/directionalDecisionEngine';
import type { HazardDetection, HazardDirection } from '../src/types/detection';
import { getDirectionalGuidanceCopy } from '../src/voice/locales';

const WIDTH = 900;
const HEIGHT = 600;

function detection(
  id: string,
  zone: HazardDirection,
  options: { confidence?: number; bbox?: HazardDetection['bbox']; objectName?: string } = {}
): HazardDetection {
  const defaultBoxes: Record<HazardDirection, HazardDetection['bbox']> = {
    LEFT: [40, 100, 180, 300],
    CENTRE: [380, 100, 520, 300],
    RIGHT: [720, 100, 860, 300],
  };
  return {
    id,
    objectName: options.objectName ?? 'chair',
    hazardCategory: 'roadside_obstacle',
    confidence: options.confidence ?? 0.91,
    bbox: options.bbox ?? defaultBoxes[zone],
    direction: zone,
    proximity: 'FAR',
    warningStatus: 'CAUTION',
    warningMessage: 'Test fixture only',
    frameWidth: WIDTH,
    frameHeight: HEIGHT,
    detectedAtIso: new Date(0).toISOString(),
    isMockData: false,
  };
}

function stableDecision(items: HazardDetection[]) {
  const engine = new DirectionalDecisionEngine();
  engine.update(items, WIDTH, HEIGHT, true);
  return engine.update(items, WIDTH, HEIGHT, true);
}

test('left obstacle recommends the right only when centre and right camera zones are clear', () => {
  const guidance = stableDecision([detection('left', 'LEFT')]);
  assert.equal(guidance.kind, 'MOVE_RIGHT_IF_SAFE');
  assert.equal(guidance.recommendation, 'RIGHT');
  assert.equal(guidance.zones.RIGHT.status, 'CLEAR_IN_VIEW');
  assert.match(guidance.messageKey, /MOVE_RIGHT/);
});

test('right obstacle recommends the left only when centre and left camera zones are clear', () => {
  const guidance = stableDecision([detection('right', 'RIGHT')]);
  assert.equal(guidance.kind, 'MOVE_LEFT_IF_SAFE');
  assert.equal(guidance.recommendation, 'LEFT');
});

test('a centre obstacle without visual evidence favoring one side instructs the user to stop', () => {
  const guidance = stableDecision([detection('centre', 'CENTRE')]);
  assert.equal(guidance.kind, 'CENTRE_BLOCKED');
  assert.equal(guidance.recommendation, null);
  assert.equal(guidance.navigationStatus, 'STOP_DIRECTION_UNCLEAR');
});

test('a centre obstacle can recommend the side with clearer visual evidence, with qualification', () => {
  const items = [
    detection('centre', 'CENTRE'),
    detection('right-wide', 'RIGHT', { bbox: [600, 0, 900, 300] }),
  ];
  const guidance = stableDecision(items);
  assert.equal(guidance.kind, 'MOVE_LEFT_IF_SAFE');
  assert.equal(guidance.recommendation, 'LEFT');
  assert.equal(guidance.zones.LEFT.status, 'CLEAR_IN_VIEW');
  assert.equal(guidance.zones.RIGHT.status, 'BLOCKED');
});

test('a high-confidence central critical hazard receives an immediate stop decision', () => {
  const engine = new DirectionalDecisionEngine();
  const hazard = detection('manhole', 'CENTRE', {
    confidence: 0.92,
    objectName: 'open_manhole',
  });
  hazard.hazardCategory = 'open_manhole';
  hazard.warningStatus = 'CRITICAL';
  hazard.proximity = 'NEAR';
  const guidance = engine.update([hazard], WIDTH, HEIGHT, true);
  assert.equal(guidance.kind, 'CENTRE_BLOCKED');
  assert.equal(guidance.priority, 'CRITICAL');
  assert.equal(guidance.navigationStatus, 'STOP_DIRECTION_UNCLEAR');
});

test('a high-confidence critical side hazard is announced immediately without recommending travel', () => {
  const engine = new DirectionalDecisionEngine();
  const hazard = detection('side-manhole', 'LEFT', {
    confidence: 0.9,
    objectName: 'open_manhole',
  });
  hazard.hazardCategory = 'open_manhole';
  hazard.warningStatus = 'CRITICAL';
  hazard.proximity = 'NEAR';
  const guidance = engine.update([hazard], WIDTH, HEIGHT, true);
  assert.equal(guidance.kind, 'CRITICAL_HAZARD_STOP');
  assert.equal(guidance.criticalHazardZone, 'LEFT');
  assert.equal(guidance.priority, 'CRITICAL');
  assert.equal(guidance.recommendation, null);
});

test('multiple objects contribute to zone occupancy and appear in evidence', () => {
  const items = [
    detection('left-a', 'LEFT', { bbox: [0, 0, 300, 180], objectName: 'chair' }),
    detection('left-b', 'LEFT', { bbox: [0, 240, 300, 420], objectName: 'bench' }),
  ];
  const guidance = stableDecision(items);
  assert.equal(guidance.kind, 'MOVE_RIGHT_IF_SAFE');
  assert.equal(guidance.zones.LEFT.status, 'BLOCKED');
  assert.ok(guidance.zones.LEFT.occupancyRatio >= 0.2);
  assert.deepEqual(guidance.zones.LEFT.objectNames.sort(), ['bench', 'chair']);
});

test('overlapping detections are unioned so the same pixels are not counted twice', () => {
  const items = [
    detection('left-a', 'LEFT', { bbox: [0, 100, 150, 300] }),
    detection('left-b', 'LEFT', { bbox: [0, 100, 150, 300], objectName: 'bench' }),
  ];
  const guidance = stableDecision(items);
  assert.equal(guidance.zones.LEFT.status, 'OBSTACLE_DETECTED');
  assert.ok(Math.abs(guidance.zones.LEFT.occupancyRatio - (150 * 200 / (WIDTH * HEIGHT / 3))) < 0.001);
});

test('one bounding box contributes evidence to every zone it overlaps', () => {
  const guidance = stableDecision([
    detection('edge-obstacle', 'CENTRE', { bbox: [240, 100, 360, 300] }),
  ]);
  assert.equal(guidance.zones.LEFT.objects[0]?.objectName, 'chair');
  assert.equal(guidance.zones.CENTRE.objects[0]?.objectName, 'chair');
  assert.equal(guidance.zones.RIGHT.objects.length, 0);
});

test('both side zones blocked means stop because neither side is a supported recommendation', () => {
  const items = [
    detection('left-wide', 'LEFT', { bbox: [0, 0, 300, 300] }),
    detection('right-wide', 'RIGHT', { bbox: [600, 0, 900, 300] }),
  ];
  const guidance = stableDecision(items);
  assert.equal(guidance.kind, 'PATH_BLOCKED');
  assert.equal(guidance.recommendation, null);
});

test('all three zones blocked produces an immediate-stop danger decision', () => {
  const items = [
    detection('left-wide', 'LEFT', { bbox: [0, 0, 300, 300] }),
    detection('centre-wide', 'CENTRE', { bbox: [300, 0, 600, 300] }),
    detection('right-wide', 'RIGHT', { bbox: [600, 0, 900, 300] }),
  ];
  const guidance = stableDecision(items);
  assert.equal(guidance.kind, 'DANGER_STOP');
  assert.equal(guidance.navigationStatus, 'STOP_IMMEDIATELY');
});

test('no detections are reported only after repeated empty camera observations', () => {
  const engine = new DirectionalDecisionEngine();
  assert.equal(engine.update([], WIDTH, HEIGHT, true).kind, 'UNCERTAIN_STOP');
  const guidance = engine.update([], WIDTH, HEIGHT, true);
  assert.equal(guidance.kind, 'NO_OBSTACLES');
  assert.equal(guidance.navigationStatus, 'CONTINUE_CAREFULLY');
});

test('low-confidence evidence stays uncertain and never creates a direction recommendation', () => {
  const guidance = stableDecision([detection('noise', 'LEFT', { confidence: 0.4 })]);
  assert.equal(guidance.kind, 'UNCERTAIN_STOP');
  assert.equal(guidance.zones.LEFT.status, 'UNCERTAIN');
  assert.equal(guidance.recommendation, null);
});

test('invalid frame dimensions produce an uncertainty stop instead of a clear-path result', () => {
  const engine = new DirectionalDecisionEngine();
  const guidance = engine.update([], Number.NaN, HEIGHT, true);
  assert.equal(guidance.kind, 'UNCERTAIN_STOP');
  assert.equal(guidance.recommendation, null);
  assert.ok(Object.values(guidance.zones).every((zone) => zone.status === 'UNCERTAIN'));
});

test('malformed bounding boxes cannot be interpreted as an empty camera view', () => {
  const engine = new DirectionalDecisionEngine();
  const malformed = detection('invalid-box', 'LEFT');
  malformed.bbox = [Number.NaN, 100, 180, 300];
  engine.update([malformed], WIDTH, HEIGHT, true);
  const guidance = engine.update([malformed], WIDTH, HEIGHT, true);
  assert.equal(guidance.kind, 'UNCERTAIN_STOP');
  assert.equal(guidance.recommendation, null);
  assert.ok(Object.values(guidance.zones).every((zone) => zone.status === 'UNCERTAIN'));
});

test('changing obstacle positions updates guidance after the new evidence persists', () => {
  const engine = new DirectionalDecisionEngine();
  engine.update([detection('left', 'LEFT')], WIDTH, HEIGHT, true);
  const leftStable = engine.update([detection('left', 'LEFT')], WIDTH, HEIGHT, true);
  assert.equal(leftStable.kind, 'MOVE_RIGHT_IF_SAFE');

  const transition = engine.update([detection('right', 'RIGHT')], WIDTH, HEIGHT, true);
  assert.equal(transition.kind, 'UNCERTAIN_STOP');
  const rightStable = engine.update([detection('right', 'RIGHT')], WIDTH, HEIGHT, true);
  assert.equal(rightStable.kind, 'MOVE_LEFT_IF_SAFE');
});

test('announcement gate suppresses identical repeats and allows changed guidance', () => {
  const engine = new DirectionalDecisionEngine();
  engine.update([detection('left', 'LEFT')], WIDTH, HEIGHT, true);
  const guidance = engine.update([detection('left', 'LEFT')], WIDTH, HEIGHT, true);
  const gate = new GuidanceAnnouncementGate(8000);
  assert.equal(gate.shouldAnnounce(guidance, true, true, 1000), true);
  gate.markAnnounced(guidance, 1000);
  assert.equal(gate.shouldAnnounce(guidance, true, true, 2000), false);
  assert.equal(gate.shouldAnnounce(guidance, true, true, 9000), true);

  const changed = stableDecision([detection('right', 'RIGHT')]);
  assert.equal(gate.shouldAnnounce(changed, true, true, 2500), true);
});

test('announcement deduplication ignores object-label changes when the guidance is unchanged', () => {
  const gate = new GuidanceAnnouncementGate();
  const chair = stableDecision([detection('left-chair', 'LEFT', { objectName: 'chair' })]);
  const bench = stableDecision([detection('left-bench', 'LEFT', { objectName: 'bench' })]);
  assert.equal(chair.kind, bench.kind);
  assert.equal(chair.announcementKey, bench.announcementKey);
  gate.markAnnounced(chair, 1000);
  assert.equal(gate.shouldAnnounce(bench, true, true, 2000), false);
});

test('muted speech output suppresses announcements without consuming the pending guidance', () => {
  const guidance = stableDecision([detection('left', 'LEFT')]);
  const gate = new GuidanceAnnouncementGate();
  assert.equal(gate.shouldAnnounce(guidance, false, true, 1000), false);
  assert.equal(gate.shouldAnnounce(guidance, true, true, 2000), true);
  assert.equal(gate.shouldAnnounce(guidance, true, false, 3000), false);
});

test('no-obstacle status is announced once instead of repeating as a periodic warning', () => {
  const guidance = stableDecision([]);
  const gate = new GuidanceAnnouncementGate(1000);
  assert.equal(gate.shouldAnnounce(guidance, true, true, 1000), true);
  gate.markAnnounced(guidance, 1000);
  assert.equal(gate.shouldAnnounce(guidance, true, true, 5000), false);
});

test('directional guidance is available in English and Tamil', () => {
  const guidance = stableDecision([detection('left', 'LEFT')]);
  assert.match(getDirectionalGuidanceCopy(guidance, 'en-IN'), /left.*right/i);
  assert.match(getDirectionalGuidanceCopy(guidance, 'ta-IN'), /இடது.*வலது/);
});
