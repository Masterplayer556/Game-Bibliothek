import { describe, expect, it } from "vitest";
import { tokens } from "./client";

describe("PSN tokens", () => {
  it("refuses an answer without tokens (psn-api returns undefined fields for a refused refresh token)", () => {
    expect(() => tokens({ accessToken: undefined, refreshToken: undefined })).toThrow(/abgelehnt/);
    expect(() => tokens({ accessToken: "a", refreshToken: "" })).toThrow(/abgelehnt/);
  });
  it("passes valid tokens through", () => {
    expect(tokens({ accessToken: "a", refreshToken: "r", refreshTokenExpiresIn: 5183999 })).toEqual({
      accessToken: "a",
      refreshToken: "r",
      refreshTokenExpiresIn: 5183999,
    });
  });
});
