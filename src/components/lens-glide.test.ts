import { describe, expect, it } from "vitest";
import { glide, GLIDE_FPS, lensStyles, restingPose } from "./lens-glide";

describe("glide", () => {
  it("ends exactly at rest on the target and settles within a second", () => {
    const poses = glide(restingPose(0), 260);
    expect(poses[0]).toEqual(restingPose(0));
    expect(poses.at(-1)).toEqual(restingPose(260));
    expect(poses.length / GLIDE_FPS).toBeLessThan(1);
  });

  it("stretches the drop on the way and overshoots a little, like a spring", () => {
    const poses = glide(restingPose(0), 260);
    expect(Math.max(...poses.map((p) => p.stretch))).toBeGreaterThan(0.1);
    expect(Math.max(...poses.map((p) => p.x))).toBeGreaterThan(260);
  });

  it("keeps the speed and lift it starts with (letting go of a drag)", () => {
    const poses = glide({ x: 100, v: 800, lift: 1, liftV: 0, stretch: 0.2 }, 100);
    expect(poses[1]!.x).toBeGreaterThan(100);
    expect(poses[1]!.lift).toBeGreaterThan(0.5);
    expect(poses.at(-1)).toEqual(restingPose(100));
  });

  it("is empty motion when already there", () => {
    expect(glide(restingPose(50), 50)).toEqual([restingPose(50)]);
  });
});

describe("lensStyles", () => {
  it("draws a resting drop at its place, unscaled and without shine", () => {
    expect(lensStyles(restingPose(64))).toEqual({ lens: "translate3d(64.00px, 0, 0)", body: "scale(1.0000, 1.0000)", shine: "0.000" });
  });
});
