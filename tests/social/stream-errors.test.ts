import { expect, it } from "vitest";
import { splitError } from "@/lib/stream";

it("spots the error the server appends when the AI fails", () => {
  expect(splitError("[The Claude API key is missing or wrong.]")).toEqual({ text: "", error: "The Claude API key is missing or wrong." });
  expect(splitError("Half an answer\n\n[The AI service is busy. Try again.]")).toEqual({ text: "Half an answer", error: "The AI service is busy. Try again." });
  expect(splitError("A normal reply with [brackets] inside.")).toEqual({ text: "A normal reply with [brackets] inside.", error: "" });
  expect(splitError("See [1]")).toEqual({ text: "See [1]", error: "" });
});
