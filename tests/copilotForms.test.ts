import request from "supertest";
import { describe, expect, it } from "vitest";
import { forgetSchema, noteSchema, rememberSchema, reminderSchema } from "../src/forms/copilot.js";
import { createHttpApp } from "../src/routes/http.js";
import { actOnRecord, listFormRecords, saveFormRecord, searchHome } from "../src/services/forms/records.js";
import { FormFieldError } from "../src/utils/errors.js";
import { owner, testDeps } from "./helpers.js";

describe("mini app home", () => {
  it("opens on today, then groups the actions", async () => {
    const { deps } = testDeps();
    const app = createHttpApp(deps);
    const home = await request(app).get("/miniapp");
    expect(home.status).toBe(200);
    expect(home.text).toContain("Equipment, a person, a note, or a memory");
    expect(home.text).toContain("Reminders due");
    expect(home.text).toContain("Birthdays coming up");
    expect(home.text).toContain("Recent notes");
    expect(home.text).toContain("People and places");
    expect(home.text).toContain(">Gear<");
    expect(home.text).toContain("/miniapp/reminder");
    expect(home.text).toContain("/miniapp/note");
    expect(home.text).toContain("/miniapp/remember");
    expect(home.text).toContain("/miniapp/contact");
    expect(home.text).toContain("/miniapp/birthday");
    expect(home.text).toContain("/miniapp/location");
    expect(home.text).toContain("/miniapp/equipment");
    expect(home.text).toContain("/miniapp/ip");
    expect(home.text).toContain("/miniapp/link");
    expect(home.text).toContain("/miniapp/book");
    expect(home.text).not.toContain("What do you want to add?");
    expect(home.text).not.toContain("/miniapp/forget");
    expect(home.text).not.toContain('class="back"');
    const reminder = await request(app).get("/miniapp/reminder");
    expect(reminder.text).toContain('class="back" href="/miniapp"');
    expect(reminder.text).toContain(">Back<");
    expect((await request(app).get("/miniapp/memories")).text).toContain('data-view="memories"');
    expect((await request(app).get("/miniapp/reminder")).text).toContain("<title>Reminders</title>");
    expect((await request(app).get("/miniapp/note")).text).toContain("<title>Notes</title>");
    expect((await request(app).get("/miniapp/birthday")).text).toContain("<title>Birthdays</title>");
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
    const soon = reminderSchema.safeParse({ title: "Due today", when: "in 30 minutes" });
    if (!soon.success) throw new Error("soon reminder did not parse");
    await saveFormRecord(deps, nay, "reminder", soon.data);
    const due = await listFormRecords(deps, nay.id, "reminder", "", "", "today");
    expect(due.map((item) => item.title)).toContain("Due today");
    expect(due.map((item) => item.title)).not.toContain("Check the backup");
    const dueRow = due.find((item) => item.title === "Due today");
    if (!dueRow) throw new Error("missing due reminder");
    await expect(actOnRecord(deps, nay, "reminder", dueRow.number, "cancel", "no")).rejects.toBeInstanceOf(FormFieldError);
    const snoozed = await actOnRecord(deps, nay, "reminder", dueRow.number, "snooze", "");
    expect(snoozed).toContain("Snoozed reminder");
    const cancelled = await actOnRecord(deps, nay, "reminder", dueRow.number, "cancel", "yes");
    expect(cancelled).toContain("Cancelled reminder");
    expect((await db.listReminders(nay.id)).find((item) => item.reminderNumber === dueRow.number)?.status).toBe("cancelled");

    const note = noteSchema.safeParse({ title: "Printer", content: "Tray 2 jams when the paper is curled." });
    if (!note.success) throw new Error("note did not parse");
    const savedNote = await saveFormRecord(deps, nay, "note", note.data);
    expect(savedNote.summary).toBe("Printer");
    const notes = await searchHome(deps, nay.id, "Printer");
    expect(notes.some((row) => row.kind === "note" && row.title === "Printer")).toBe(true);
    expect(notes.some((row) => row.kind === "memory")).toBe(false);
    expect(await searchHome(deps, nay.id, " ")).toEqual([]);

    const memory = rememberSchema.safeParse({ content: "Nay prefers short answers." });
    if (!memory.success) throw new Error("memory did not parse");
    const savedMemory = await saveFormRecord(deps, nay, "remember", memory.data);
    expect(savedMemory.number).toBeGreaterThan(0);
    const memories = await searchHome(deps, nay.id, "short answers");
    expect(memories.some((row) => row.kind === "memory")).toBe(true);
    expect(memories.some((row) => row.kind === "note")).toBe(false);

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
