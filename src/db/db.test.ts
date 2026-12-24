import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createUser, getUserIdByToken } from "./tokens";
import { getEvents, logSessionStart, logExerciseAttempt } from "./events";
import { getUserProgress } from "./progress";
import { closeUserDb } from "./index";
import { closeTokensDb } from "./tokens";

describe("Database", () => {
  let token: string;
  let userId: string;

  let previous: string | undefined;
  let scratch: string;
  beforeEach(() => {
    previous = process.env.RATFORGE_DATA_DIR;
    const base = join(process.cwd(), "tmp");
    mkdirSync(base, { recursive: true });
    scratch = mkdtempSync(join(base, "forge-test-"));
    process.env.RATFORGE_DATA_DIR = scratch;
    ({ token, userId } = createUser());
  });

  afterEach(() => {
    try {
      if (userId) closeUserDb(userId);
      closeTokensDb();
    } finally {
      if (previous === undefined) delete process.env.RATFORGE_DATA_DIR;
      else process.env.RATFORGE_DATA_DIR = previous;
      if (scratch) rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("creates user with token", () => {
    expect(token).toHaveLength(32);
    expect(userId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("looks up user by token", () => {
    const foundUserId = getUserIdByToken(token);
    expect(foundUserId).toBe(userId);
  });

  test("returns null for invalid token", () => {
    const result = getUserIdByToken("invalid-token");
    expect(result).toBeNull();
  });

  function logAttempts() {
    logSessionStart(userId, { userAgent: "test" });
    logExerciseAttempt(userId, { exerciseId: "counting-basket", answer: 4, correct: true });
    logExerciseAttempt(userId, { exerciseId: "counting-basket", answer: 3, correct: false });
    logExerciseAttempt(userId, { exerciseId: "counting-basket", answer: 4, correct: true });
  }

  test("logs and retrieves events", () => {
    logAttempts();
    const events = getEvents(userId);
    expect(events.length).toBe(4);
    expect(events[0]?.event_type).toBe("session_start");
    expect(events[1]?.event_type).toBe("exercise_attempt");
  });

  test("computes user progress", () => {
    logAttempts();
    const progress = getUserProgress(userId);

    expect(progress.totalAttempts).toBe(3);
    expect(progress.totalCorrect).toBe(2);
    expect(progress.overallAccuracy).toBeCloseTo(0.667, 2);
  });

  test("switching data roots isolates tokens and cached event databases", () => {
    logAttempts();
    process.env.RATFORGE_DATA_DIR = join(scratch, "other");
    try {
      expect(getUserIdByToken(token)).toBeNull();
      expect(getEvents(userId)).toHaveLength(0);
    } finally {
      closeUserDb(userId);
      process.env.RATFORGE_DATA_DIR = scratch;
    }
    expect(getUserIdByToken(token)).toBe(userId);
    expect(getEvents(userId)).toHaveLength(4);
  });
});
