"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { scoreLyricLink } = require("./lyric-link");

test("scoreLyricLink must not infer call-response from a Latin letter inside another word", () => {
  const result = scoreLyricLink({
    fromLines: [{ time: 0, text: "this rhythm moves", normalized: "this rhythm moves" }],
    toLines: [{ time: 10, text: "you know the way", normalized: "you know the way" }],
    exitTime: 5,
    climaxTime: 10,
  });
  assert.equal(result.reasons.includes("call-response"), false,
    "the Latin pronoun i must not match the letter i inside this rhythm moves");
});

test("scoreLyricLink still detects genuine call-response pronouns", () => {
  const result = scoreLyricLink({
    fromLines: [{ time: 0, text: "i am here", normalized: "i am here" }],
    toLines: [{ time: 10, text: "you are there", normalized: "you are there" }],
    exitTime: 5,
    climaxTime: 10,
  });
  assert.equal(result.reasons.includes("call-response"), true);
});
