// The motion of the glass drop in the bar, as plain numbers (TabBar.tsx draws it).
//
// One damped spring moves the drop; it stretches with its speed and swells while lifted. A glide
// to a page is worked out in advance, one pose per frame, and handed to the browser as a finished
// animation: the graphics chip plays it even while the new page is being built and the page's
// own work holds everything else up. Only following a finger is worked out frame by frame.

/** Springs as stiffness and damping ratio (1 = no overshoot). */
export const GLIDE = { k: 340, zeta: 0.76 };
export const FOLLOW = { k: 900, zeta: 0.86 };
export const LIFT = { k: 420, zeta: 0.78 };
/** How far the drop stretches at most, and the speed (px/s) at which it gets there by ~63 %. */
const STRETCH_MAX = 0.36;
const STRETCH_SPEED = 1100;
/** The lifted drop is this much bigger. */
const LIFT_SCALE = { x: 0.14, y: 0.24 };
/** Poses per second of a worked-out glide. */
export const GLIDE_FPS = 60;
/** A glide never takes longer than this (it settles well before). */
const GLIDE_MAX_S = 3;

export type Spring = { k: number; zeta: number };

/** Where the drop is along the bar and how fast it moves (px, px/s), how lifted, how stretched. */
export interface Pose {
  x: number;
  v: number;
  /** 0 = resting, 1 = lifted under a finger. */
  lift: number;
  liftV: number;
  /** Smoothed stretch from the speed, so a shaky finger does not make the drop wobble. */
  stretch: number;
}

export function restingPose(x: number): Pose {
  return { x, v: 0, lift: 0, liftV: 0, stretch: 0 };
}

/** One step of a damped spring toward `target` (semi-implicit Euler, stable at small steps). */
function springStep(x: number, v: number, target: number, spring: Spring, dt: number): [number, number] {
  const c = 2 * Math.sqrt(spring.k) * spring.zeta;
  const a = spring.k * (target - x) - c * v;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

/** Moves `pose` on by `dt` seconds, in small steps, toward `target` and the lift `liftTarget`. */
export function advance(pose: Pose, target: number, liftTarget: number, spring: Spring, dt: number): void {
  let rest = dt;
  while (rest > 1e-9) {
    const h = Math.min(rest, 1 / 240);
    [pose.x, pose.v] = springStep(pose.x, pose.v, target, spring, h);
    [pose.lift, pose.liftV] = springStep(pose.lift, pose.liftV, liftTarget, LIFT, h);
    const goal = STRETCH_MAX * (1 - Math.exp(-Math.abs(pose.v) / STRETCH_SPEED));
    pose.stretch += (goal - pose.stretch) * Math.min(1, h / 0.06);
    rest -= h;
  }
}

function settled(pose: Pose, target: number): boolean {
  return (
    Math.abs(pose.x - target) < 0.25 &&
    Math.abs(pose.v) < 4 &&
    Math.abs(pose.lift) < 0.002 &&
    Math.abs(pose.liftV) < 0.02 &&
    pose.stretch < 0.002
  );
}

/**
 * The glide from `from` (which may be moving or lifted) to rest at `target`, one pose per frame.
 * The last pose is exactly at rest on the target, where CSS then holds the drop.
 */
export function glide(from: Pose, target: number): Pose[] {
  const pose = { ...from };
  const poses = [{ ...pose }];
  for (let n = 0; n < GLIDE_MAX_S * GLIDE_FPS && !settled(pose, target); n++) {
    advance(pose, target, 0, GLIDE, 1 / GLIDE_FPS);
    poses.push({ ...pose });
  }
  poses[poses.length - 1] = restingPose(target);
  return poses;
}

/** The styles of the three parts of the drop for a pose. */
export function lensStyles(pose: Pose): { lens: string; body: string; shine: string } {
  const sx = (1 + LIFT_SCALE.x * pose.lift) * (1 + pose.stretch);
  const sy = (1 + LIFT_SCALE.y * pose.lift) * (1 + pose.stretch * 0.45);
  return {
    lens: `translate3d(${pose.x.toFixed(2)}px, 0, 0)`,
    body: `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
    shine: Math.min(1, Math.max(pose.lift, pose.stretch * 3)).toFixed(3),
  };
}
