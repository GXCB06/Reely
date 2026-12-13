import { expect, it } from "vitest";
import { cut } from "./utils";

it("never cuts an emoji in half", () => {
  expect(cut("ab😍cd", 3)).toBe("ab");
  expect(cut("ab😍cd", 4)).toBe("ab😍");
  expect(cut("ab", 9)).toBe("ab");
});
