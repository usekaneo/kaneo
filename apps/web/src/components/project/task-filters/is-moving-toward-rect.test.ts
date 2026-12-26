import { expect, it } from "vite-plus/test";
import { isMovingTowardRect } from "./is-moving-toward-rect";

const submenuOnLeft = { top: 0, bottom: 300, left: 0, right: 200 };
const submenuOnRight = { top: 0, bottom: 300, left: 400, right: 600 };

it("detects diagonal movement toward a submenu on the right", () => {
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 320, y: 40 }, submenuOnRight),
  ).toBe(true);
});

it("ignores movement away from the submenu", () => {
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 320, y: 40 }, submenuOnLeft),
  ).toBe(false);
});
