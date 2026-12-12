import test from "node:test";
import assert from "node:assert/strict";
import { PASS_SCORE, VERDICT_TONES, WEAK_BELOW, doneWhenOnTen, scoreTone } from "../../src/components/interview/interview-score-bands.js";
import { formatNumber } from "../../src/components/interview/interview-format.js";

const viNum = (value) => formatNumber(value, "vi-VN", 1);

test("score bands follow ai-service's 1.5/4 and 2.75/4 thresholds on the 0-10 scale", () => {
  assert.equal(WEAK_BELOW, 1.5 * 2.5);
  assert.equal(PASS_SCORE, 2.75 * 2.5);
  assert.equal(scoreTone(3.3), "danger");
  assert.equal(scoreTone(3.75), "warning");
  assert.equal(scoreTone(5.2), "warning");
  assert.equal(scoreTone(6.875), "primary");
  assert.equal(scoreTone(9), "primary");
  assert.equal(scoreTone(null), null);
  assert.equal(scoreTone(undefined), null);
});

test("a failing verdict never gets the brand colour", () => {
  assert.equal(VERDICT_TONES.below, "danger");
  assert.equal(VERDICT_TONES.near, "warning");
});

test("done_when pass mark is shown on the 0-10 scale like the rest of the page", () => {
  assert.equal(
    doneWhenOnTen("Phỏng vấn lại topic OOP đạt mức tốt (trung bình ≥ 2.75/4 ở các lượt).", viNum),
    "Phỏng vấn lại topic OOP đạt mức tốt (trung bình ≥ 6,9/10 ở các lượt)."
  );
  assert.equal(doneWhenOnTen("average >= 3/4", viNum), "average >= 7,5/10");
  assert.equal(doneWhenOnTen("Hoàn thành checklist trình bày dự án.", viNum), "Hoàn thành checklist trình bày dự án.");
  assert.equal(doneWhenOnTen(undefined, viNum), "");
});
