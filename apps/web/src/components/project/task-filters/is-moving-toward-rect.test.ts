import { expect, it } from "vite-plus/test";
import { isMovingTowardRect } from "./is-moving-toward-rect";

const submenuOnLeft = { top: 0, bottom: 300, left: 0, right: 200 };
const submenuOnRight = { top: 0, bottom: 300, left: 400, right: 600 };

it("detects diagonal movement toward a submenu on the left", () => {
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 280, y: 40 }, submenuOnLeft),
  ).toBe(true);
});

it("detects diagonal movement toward a submenu on the right", () => {
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 320, y: 40 }, submenuOnRight),
  ).toBe(true);
});

it("ignores movement straight down or away from the submenu", () => {
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 300, y: 50 }, submenuOnLeft),
  ).toBe(false);
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 320, y: 40 }, submenuOnLeft),
  ).toBe(false);
});

it("ignores a pointer that has stopped", () => {
  expect(
    isMovingTowardRect({ x: 300, y: 20 }, { x: 300, y: 20 }, submenuOnLeft),
  ).toBe(false);
});

it("ignores a pointer that starts over the submenu", () => {
  expect(
    isMovingTowardRect({ x: 100, y: 20 }, { x: 90, y: 40 }, submenuOnLeft),
  ).toBe(false);
});
