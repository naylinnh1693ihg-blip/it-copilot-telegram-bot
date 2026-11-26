import request from "supertest";
import { describe, expect, it } from "vitest";
import { forgetSchema, noteSchema, rememberSchema, reminderSchema } from "../src/forms/copilot.js";
import { createHttpApp } from "../src/routes/http.js";
import { saveFormRecord } from "../src/services/forms/records.js";
import { FormFieldError } from "../src/utils/errors.js";
import { owner, testDeps } from "./helpers.js";

describe("mini app home", () => {
  it("offers reminders, notes, remember, memories, and forget", async () => {
    const { deps } = testDeps();
    const app = createHttpApp(deps);
    const home = await request(app).get("/miniapp");
    expect(home.status).toBe(200);
    expect(home.text).toContain("Reminders");
    expect(home.text).toContain("/miniapp/reminder");
    expect(home.text).toContain("Notes");
    expect(home.text).toContain("/miniapp/note");
    expect(home.text).toContain("Remember");
    expect(home.text).toContain("/miniapp/remember");
    expect(home.text).toContain("Memories");
    expect(home.text).toContain("/miniapp/memories");
    expect(home.text).toContain("Forget");
    expect(home.text).toContain("/miniapp/forget");
    expect((await request(app).get("/miniapp/memories")).text).toContain('data-view="memories"');
  });
});

describe("copilot forms", () => {
  it("saves a reminder, a note, and a memory, and forgets only after yes", async () => {
    const { deps, db } = testDeps();
    const nay = await owner(db);
    const reminder = reminderSchema.safeParse({ title: "Check the backup", when: "tomorrow at 9 AM" });
    if (!reminder.success) throw new Error("reminder did not parse");
    const savedReminder = await saveFormRecord(deps, nay, "reminder", reminder.data);
    expect(savedReminder.summary).toContain("Check the backup");
    expect((await db.listReminders(nay.id)).some((item) => item.title === "Check the backup" && item.status === "active")).toBe(true);

    const note = noteSchema.safeParse({ title: "Printer", content: "Tray 2 jams when the paper is curled." });
    if (!note.success) throw new Error("note did not parse");
    const savedNote = await saveFormRecord(deps, nay, "note", note.data);
    expect(savedNote.summary).toBe("Printer");

    const memory = rememberSchema.safeParse({ content: "Nay prefers short answers." });
    if (!memory.success) throw new Error("memory did not parse");
    const savedMemory = await saveFormRecord(deps, nay, "remember", memory.data);
    expect(savedMemory.number).toBeGreaterThan(0);

    const keep = forgetSchema.safeParse({ memory_number: String(savedMemory.number), confirm: "no" });
    if (!keep.success) throw new Error("forget did not parse");
    await expect(saveFormRecord(deps, nay, "forget", keep.data)).rejects.toBeInstanceOf(FormFieldError);
    expect(await db.findMemory(nay.id, savedMemory.number)).toBeTruthy();

    const drop = forgetSchema.safeParse({ memory_number: String(savedMemory.number), confirm: "yes" });
    if (!drop.success) throw new Error("forget yes did not parse");
    await saveFormRecord(deps, nay, "forget", drop.data);
    expect(await db.findMemory(nay.id, savedMemory.number)).toBeNull();
  });
});
