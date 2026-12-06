import { describe, expect, it } from "vitest";
import {
  inboxLines,
  inboxTitle,
  INBOX_MAX,
  isMultiline,
  normalizeInboxText,
  plainToMd,
} from "../src/domain/inbox-text.js";

describe("inbox text", () => {
  it("normalises line endings, trailing spaces and blank runs", () => {
    expect(normalizeInboxText("\r\n  a  \r\nb\r\n\r\n\r\n\r\nc  \n\n")).toBe(
      "  a\nb\n\nc",
    );
    expect(normalizeInboxText("a\rb")).toBe("a\nb");
  });

  it("a single line is trimmed, a blank paste is empty", () => {
    expect(normalizeInboxText("  Ask Dana  ")).toBe("Ask Dana");
    expect(normalizeInboxText(" \n\r\n \t ")).toBe("");
  });

  it("title is the first non-blank line; lines skips blanks", () => {
    expect(inboxTitle("\n\nfirst\n\nsecond")).toBe("first");
    expect(inboxLines("a\n\n b\n")).toEqual(["a", " b"]);
    expect(isMultiline("one")).toBe(false);
    expect(isMultiline("one\n\ntwo")).toBe(true);
  });

  it("plainToMd gives one paragraph per line", () => {
    expect(plainToMd("a\nb\n\nc")).toBe("a\n\nb\n\nc");
  });

  it("the limit is 20000 characters", () => {
    expect(INBOX_MAX).toBe(20000);
  });
});
