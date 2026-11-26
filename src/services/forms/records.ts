import { DateTime } from "luxon";
import type { Deps } from "../../app/deps.js";
import type { Database } from "../../database/types.js";
import { cidrContains, ipv4ToInt } from "../../forms/checks.js";
import { birthdayValue, dateValue, idValue, tagsValue, textValue, type FormData } from "../../forms/definition.js";
import { matchCategory } from "../knowledge/categories.js";
import { MemoryService } from "../memory/service.js";
import { indexSavedText } from "../rag/ingest.js";
import { reminderDelivery } from "../reminders/delivery.js";
import { applyReminderButton } from "../reminders/buttons.js";
import { parseSchedule, reminderDedupeKey } from "../reminders/schedule.js";
import type { Book, Contact, Equipment, IpAddress, Location, User } from "../../types/models.js";
import { BOOK_CATEGORIES, BOOK_FORMATS, BOOK_STATUSES, EQUIPMENT_KINDS, EQUIPMENT_STATUSES, IP_KINDS, LINK_CATEGORIES, LOCATION_KINDS, type BookCategory, type BookFormat, type BookStatus, type EquipmentKind, type EquipmentStatus, type IpKind, type LinkCategory, type LocationKind } from "../../types/models.js";
import { FormFieldError } from "../../utils/errors.js";
import { cleanText, redactString } from "../../utils/text.js";
import { formatWhen, toIso } from "../../utils/time.js";
import { birthdayFields, birthdayEntries, syncBirthdayReminder } from "./birthdays.js";

export interface SavedFormRecord {
  number: number;
  /** The part after the number, such as "Dell Latitude 5440, Floor 2". */
  summary: string;
}

export interface FormRecordRow {
  id?: string;
  number: number;
  title: string;
  detail: string;
  createdAt: string;
  columns?: string[];
  depth?: number;
  legacy?: string;
  /** Home search: equipment, person, note, or memory. */
  kind?: string;
}

function oneOf<T extends string>(values: readonly T[], value: string, label: string): T {
  const found = values.find((item) => item === value);
  if (!found) throw new Error(`${label} was not one of the allowed values.`);
  return found;
}

function matches(query: string, parts: string[]): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return parts.join("\n").toLowerCase().includes(needle);
}

export async function saveFormRecord(deps: Deps, user: User, formId: string, data: FormData): Promise<SavedFormRecord> {
  const at = toIso(deps.clock.now());
  if (formId === "equipment") return saveEquipment(deps.db, user.id, data, at);
  if (formId === "contact") return saveContact(deps, user.id, data, at);
  if (formId === "link") return saveLink(deps.db, user.id, data, at);
  if (formId === "location") return saveLocation(deps.db, user.id, data, at);
  if (formId === "book") return saveBook(deps.db, user.id, data, at);
  if (formId === "ip") return saveIp(deps.db, user.id, data, at);
  if (formId === "birthday") return saveBirthday(deps, user.id, data, at);
  if (formId === "reminder") return saveReminder(deps, user, data, at);
  if (formId === "note") return saveNote(deps, user.id, data, at);
  if (formId === "remember") return saveRemember(deps, user.id, data);
  if (formId === "forget") return saveForget(deps, user.id, data);
  throw new Error(`Unknown form ${formId}.`);
}

async function saveEquipment(db: Database, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const name = textValue(data, "name");
  const kind = oneOf<EquipmentKind>(EQUIPMENT_KINDS, textValue(data, "kind"), "Type");
  const status = oneOf<EquipmentStatus>(EQUIPMENT_STATUSES, textValue(data, "status"), "Status");
  const locationId = idValue(data, "location_id");
  const saved = await db.saveEquipmentAndIp({
    userId,
    name,
    kind,
    location: "",
    ipAddress: textValue(data, "ip_address"),
    serialNumber: textValue(data, "serial_number"),
    status,
    purchaseDate: dateValue(data, "purchase_date"),
    warrantyEnd: dateValue(data, "warranty_end"),
    locationId,
    notes: textValue(data, "notes"),
    sourceNoteId: null,
    sourceDocumentId: null,
    createdAt: at,
  });
  const place = locationId ? (await db.listLocations(userId)).find((item) => item.id === locationId) : undefined;
  return { number: saved.equipmentNumber, summary: place ? `${name}, ${place.name}` : name };
}

async function saveContact(deps: Deps, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const fullName = textValue(data, "full_name");
  const saved = await deps.db.insertContact({
    userId,
    fullName,
    email: textValue(data, "email"),
    phone: textValue(data, "phone"),
    department: textValue(data, "department"),
    jobTitle: textValue(data, "job_title"),
    location: "",
    telegramUsername: textValue(data, "telegram_username").replace(/^@/, ""),
    notes: textValue(data, "notes"),
    locationId: idValue(data, "location_id"),
    birthDay: null,
    birthMonth: null,
    birthYear: null,
    birthdayReminder: "none",
    createdAt: at,
  });
  return { number: saved.contactNumber, summary: fullName };
}

async function saveBirthday(deps: Deps, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const fullName = textValue(data, "full_name");
  const birthday = birthdayValue(data, "birthday");
  const reminderText = textValue(data, "birthday_reminder");
  const birthdayReminder = reminderText === "on_the_day" || reminderText === "none" || reminderText === "day_before" ? reminderText : "day_before";
  const saved = await deps.db.insertContact({
    userId,
    fullName,
    email: "",
    phone: "",
    department: "",
    jobTitle: "",
    location: "",
    telegramUsername: "",
    notes: "",
    birthDay: birthday.day,
    birthMonth: birthday.month,
    birthYear: birthday.year,
    birthdayReminder,
    createdAt: at,
  });
  await syncBirthdayReminder(deps, saved);
  return { number: saved.contactNumber, summary: fullName };
}

async function saveLink(db: Database, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const title = textValue(data, "title");
  const category = oneOf<LinkCategory>(LINK_CATEGORIES, textValue(data, "category"), "Category");
  const saved = await db.insertSavedLink({
    userId,
    url: textValue(data, "url"),
    title,
    category,
    tags: tagsValue(data, "tags"),
    description: textValue(data, "description"),
    createdAt: at,
  });
  return { number: saved.linkNumber, summary: title };
}

async function saveLocation(db: Database, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const name = textValue(data, "name");
  const saved = await db.insertLocation({
    userId,
    name,
    kind: oneOf<LocationKind>(LOCATION_KINDS, textValue(data, "kind"), "Kind"),
    parentLocationId: idValue(data, "parent_location_id"),
    streetAddress: textValue(data, "street_address"),
    city: textValue(data, "city"),
    country: textValue(data, "country"),
    postalCode: textValue(data, "postal_code"),
    mapUrl: textValue(data, "map_url"),
    siteContactId: idValue(data, "site_contact_id"),
    notes: textValue(data, "notes"),
    createdAt: at,
  });
  return { number: saved.locationNumber, summary: name };
}

async function saveBook(db: Database, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const title = textValue(data, "title");
  const yearText = textValue(data, "year");
  const saved = await db.insertBook({
    userId,
    title,
    author: textValue(data, "author"),
    isbn: textValue(data, "isbn"),
    publisher: textValue(data, "publisher"),
    year: yearText ? Number(yearText) : null,
    category: oneOf<BookCategory>(BOOK_CATEGORIES, textValue(data, "category"), "Category"),
    format: oneOf<BookFormat>(BOOK_FORMATS, textValue(data, "format"), "Format"),
    status: oneOf<BookStatus>(BOOK_STATUSES, textValue(data, "status"), "Status"),
    lentToContactId: idValue(data, "lent_to_contact_id"),
    lentOn: dateValue(data, "lent_on"),
    notes: textValue(data, "notes"),
    createdAt: at,
  });
  return { number: saved.bookNumber, summary: title };
}

async function saveIp(db: Database, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const ip = textValue(data, "ip");
  const vlan = textValue(data, "vlan");
  const saved = await db.saveIpAndEquipment({
    userId,
    ip,
    subnet: textValue(data, "subnet") || null,
    vlan: vlan ? Number(vlan) : null,
    hostname: textValue(data, "hostname"),
    macAddress: textValue(data, "mac_address"),
    kind: oneOf<IpKind>(IP_KINDS, textValue(data, "kind"), "Type"),
    equipmentId: idValue(data, "equipment_id"),
    locationId: idValue(data, "location_id"),
    notes: textValue(data, "notes"),
    createdAt: at,
  });
  return { number: saved.ipNumber, summary: saved.ip };
}

const HOME_SEARCH = [
  ["equipment", "equipment"],
  ["contact", "person"],
  ["note", "note"],
  ["memories", "memory"],
] as const;

export async function searchHome(deps: Deps, userId: string, query: string): Promise<FormRecordRow[]> {
  const needle = query.trim();
  if (!needle) return [];
  const groups = await Promise.all(
    HOME_SEARCH.map(async ([formId, kind]) => {
      const rows = await listFormRecords(deps, userId, formId, needle);
      return rows.slice(0, 5).map((row) => ({ ...row, kind }));
    }),
  );
  return groups.flat();
}

export async function listFormRecords(deps: Deps, userId: string, formId: string, query: string, subnet = "", due = ""): Promise<FormRecordRow[]> {
  const needle = query.replace(/[%_]/g, "").slice(0, 200);
  if (formId === "equipment") {
    const rows = (await deps.db.listEquipment(userId)).sort(newest);
    return rows
      .filter((item) => matches(needle, [item.name, item.location, item.ipAddress, item.serialNumber, item.kind, item.status, item.notes]))
      .slice(0, 50)
      .map((item) => ({
        id: item.id,
        number: item.equipmentNumber,
        title: item.name,
        detail: item.locationId ? item.serialNumber || item.status.replaceAll("_", " ") : item.location || item.serialNumber || item.status.replaceAll("_", " "),
        createdAt: item.createdAt,
        legacy: item.location && !item.locationId ? `Old location text: ${item.location}` : undefined,
      }));
  }
  if (formId === "contact") {
    const rows = await deps.db.listContacts(userId);
    return rows
      .filter((item) => !birthdayOnly(item))
      .filter((item) => matches(needle, [item.fullName, item.email, item.phone, item.department, item.jobTitle, item.location, item.telegramUsername, item.notes]))
      .slice(0, 50)
      .map((item) => ({
        id: item.id,
        number: item.contactNumber,
        title: item.fullName,
        detail: item.email || item.department || item.phone,
        createdAt: item.createdAt,
        legacy: item.location && !item.locationId ? `Old location text: ${item.location}` : undefined,
      }));
  }
  if (formId === "link") {
    const rows = await deps.db.listSavedLinks(userId);
    return rows
      .filter((item) => matches(needle, [item.title, item.url, item.category, item.description, item.tags.join(" ")]))
      .slice(0, 50)
      .map((item) => ({
        id: item.id,
        number: item.linkNumber,
        title: item.title,
        detail: item.url,
        createdAt: item.createdAt,
      }));
  }
  if (formId === "location") return locationRows(await deps.db.listLocations(userId), await deps.db.listEquipment(userId), await deps.db.listContacts(userId), needle);
  if (formId === "book") return bookRows(await deps.db.listBooks(userId), await deps.db.listContacts(userId), needle);
  if (formId === "birthday") return birthdayRows(deps, userId, needle);
  if (formId === "reminder") return reminderRows(deps, userId, needle, due);
  if (formId === "note") return noteRows(deps, userId, needle);
  if (formId === "remember" || formId === "forget" || formId === "memories") return memoryRows(deps, userId, needle);
  if (formId === "ip") return ipRows(await deps.db.listIpAddresses(userId), await deps.db.listEquipment(userId), await deps.db.listLocations(userId), needle, subnet);
  return [];
}

function locationRows(locations: Location[], equipment: Equipment[], contacts: Contact[], query: string): FormRecordRow[] {
  const byParent = new Map<string, Location[]>();
  for (const location of locations) {
    const key = location.parentLocationId ?? "";
    byParent.set(key, [...(byParent.get(key) ?? []), location]);
  }
  for (const list of byParent.values()) list.sort((left, right) => left.name.localeCompare(right.name));
  const rows: FormRecordRow[] = [];
  const walk = (parentId: string, depth: number): void => {
    for (const location of byParent.get(parentId) ?? []) {
      const devices = equipment.filter((item) => item.locationId === location.id).length;
      const people = contacts.filter((item) => item.locationId === location.id).length;
      const columns = [location.name, location.kind.replaceAll("_", " "), `${devices} equipment`, `${people} users`];
      if (matches(query, columns)) {
        rows.push({
          id: location.id,
          number: location.locationNumber,
          title: location.name,
          detail: `${devices} equipment, ${people} users`,
          createdAt: location.createdAt,
          columns,
          depth,
        });
      }
      walk(location.id, depth + 1);
    }
  };
  walk("", 0);
  return rows.slice(0, 50);
}

function bookRows(books: Book[], contacts: Contact[], query: string): FormRecordRow[] {
  return books
    .map((book) => {
      const lent = book.lentToContactId ? contacts.find((contact) => contact.id === book.lentToContactId)?.fullName ?? "" : "";
      const columns = [book.title, book.author, book.status.replaceAll("_", " "), lent];
      return { book, columns, lent };
    })
    .filter((row) => matches(query, [...row.columns, row.book.isbn, row.book.notes]))
    .slice(0, 50)
    .map((row) => ({
      id: row.book.id,
      number: row.book.bookNumber,
      title: row.book.title,
      detail: row.lent ? `Lent to ${row.lent}` : row.book.author,
      createdAt: row.book.createdAt,
      columns: row.columns,
    }));
}

function ipRows(addresses: IpAddress[], equipment: Equipment[], locations: Location[], query: string, subnet: string): FormRecordRow[] {
  const filter = subnet.trim();
  return addresses
    .filter((item) => !filter || cidrContains(item.ip, filter))
    .sort((left, right) => (ipv4ToInt(left.ip) ?? 0) - (ipv4ToInt(right.ip) ?? 0))
    .map((item) => {
      const device = item.equipmentId ? equipment.find((entry) => entry.id === item.equipmentId) : undefined;
      const place = item.locationId ? locations.find((entry) => entry.id === item.locationId) : undefined;
      const columns = [item.ip, item.hostname, device?.name ?? "", item.vlan == null ? "" : String(item.vlan), place?.name ?? "", item.kind.replaceAll("_", " ")];
      return { item, columns };
    })
    .filter((row) => matches(query, [...row.columns, row.item.notes, row.item.macAddress]))
    .slice(0, 50)
    .map((row) => ({
      id: row.item.id,
      number: row.item.ipNumber,
      title: row.item.ip,
      detail: row.columns[2] || row.item.hostname,
      createdAt: row.item.createdAt,
      columns: row.columns,
    }));
}

async function saveReminder(deps: Deps, user: User, data: FormData, at: string): Promise<SavedFormRecord> {
  const title = cleanText(textValue(data, "title"), 160);
  const when = textValue(data, "when");
  const zone = user.timezone || "Asia/Dubai";
  const schedule = parseSchedule(when, deps.clock.now().setZone(zone));
  if (!schedule) {
    throw new FormFieldError("when", "I couldn't read that time. Try tomorrow at 9 AM, or in 30 minutes.");
  }
  const result = await deps.db.insertReminder({
    userId: user.id,
    title,
    message: title,
    kind: schedule.kind,
    timezone: zone,
    nextRunAt: toIso(schedule.at),
    weekdays: schedule.weekdays,
    intervalMinutes: schedule.intervalMinutes,
    status: "active",
    dedupeKey: reminderDedupeKey({ kind: schedule.kind, title, at: schedule.at, weekday: schedule.weekdays[0] ?? null }),
    ...reminderDelivery(schedule.kind),
    createdAt: at,
  });
  return { number: result.reminder.reminderNumber, summary: `${result.reminder.title}. Next: ${formatWhen(result.reminder.nextRunAt, zone)}` };
}

async function saveNote(deps: Deps, userId: string, data: FormData, at: string): Promise<SavedFormRecord> {
  const content = cleanText(textValue(data, "content"), 8000);
  const title = cleanText(textValue(data, "title"), 80);
  const note = await deps.db.insertNote({
    userId,
    title,
    content,
    category: matchCategory(content),
    tags: tagsValue(data, "tags"),
    createdAt: at,
  });
  await indexSavedText(deps, {
    userId,
    source: "note",
    sourceId: note.id,
    sourceNumber: note.noteNumber,
    title: note.title,
    text: `${note.title}\n${note.content}`,
  }).catch((error: unknown) => logFormFailure(deps, error));
  return { number: note.noteNumber, summary: title };
}

async function saveRemember(deps: Deps, userId: string, data: FormData): Promise<SavedFormRecord> {
  const saved = await new MemoryService(deps).storeMemory(userId, textValue(data, "content"), { sourceType: "admin" });
  if ("error" in saved) throw new FormFieldError("content", saved.error);
  return { number: saved.memory.memoryNumber, summary: saved.memory.content.slice(0, 80) };
}

async function saveForget(deps: Deps, userId: string, data: FormData): Promise<SavedFormRecord> {
  if (textValue(data, "confirm") !== "yes") {
    throw new FormFieldError("confirm", "Choose Yes to forget this memory.");
  }
  const number = Number(textValue(data, "memory_number"));
  if (!Number.isInteger(number) || number < 1) {
    throw new FormFieldError("memory_number", "Enter the memory number, such as 2.");
  }
  const memory = await deps.db.findMemory(userId, number);
  if (!memory || memory.deletedAt) throw new FormFieldError("memory_number", `I don't have memory ${number}.`);
  const expired = await new MemoryService(deps).expireMemory(userId, number);
  if (!expired) throw new FormFieldError("memory_number", `I don't have memory ${number}.`);
  return { number, summary: expired.content.slice(0, 80) };
}

async function reminderRows(deps: Deps, userId: string, query: string, due: string): Promise<FormRecordRow[]> {
  const user = await deps.db.findUserById(userId);
  const zone = user?.timezone || "Asia/Dubai";
  const endOfToday = deps.clock.now().setZone(zone).endOf("day");
  return (await deps.db.listReminders(userId))
    .filter((item) => item.status === "active" && matches(query, [item.title, item.message, item.kind]))
    .filter((item) => due !== "today" || DateTime.fromISO(item.nextRunAt).setZone(zone) <= endOfToday)
    .sort((left, right) => left.nextRunAt.localeCompare(right.nextRunAt))
    .slice(0, 50)
    .map((item) => ({
      id: item.id,
      number: item.reminderNumber,
      title: item.title,
      detail: `${item.kind}, next ${formatWhen(item.nextRunAt, zone)}`,
      createdAt: item.createdAt,
    }));
}

async function noteRows(deps: Deps, userId: string, query: string): Promise<FormRecordRow[]> {
  return (await deps.db.listNotes(userId))
    .filter((item) => matches(query, [item.title, item.content, item.category, item.tags.join(" ")]))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.noteNumber - left.noteNumber)
    .slice(0, 50)
    .map((item) => ({
      id: item.id,
      number: item.noteNumber,
      title: item.title,
      detail: item.category,
      createdAt: item.createdAt,
    }));
}

async function memoryRows(deps: Deps, userId: string, query: string): Promise<FormRecordRow[]> {
  const memories = await new MemoryService(deps).retrieveMemories(userId, 50);
  return memories
    .filter((item) => matches(query, [item.content, item.memoryType, String(item.memoryNumber)]))
    .map((item) => ({
      id: item.id,
      number: item.memoryNumber,
      title: item.content.slice(0, 120),
      detail: item.memoryType,
      createdAt: item.createdAt,
    }));
}

function birthdayOnly(item: Contact): boolean {
  return Boolean(item.birthDay && item.birthMonth && !item.email && !item.phone && !item.department && !item.jobTitle && !item.telegramUsername && !item.notes && !item.location && !item.locationId);
}

async function birthdayRows(deps: Deps, userId: string, query: string): Promise<FormRecordRow[]> {
  const user = await deps.db.findUserById(userId);
  const entries = birthdayEntries(await deps.db.listContacts(userId), deps.clock.now().setZone(user?.timezone || "Asia/Dubai"), "upcoming");
  return entries
    .filter((entry) => matches(query, [entry.name, entry.dateLabel, entry.age == null ? "" : String(entry.age)]))
    .map((entry) => ({
      id: entry.contactId,
      number: entry.number,
      title: entry.name,
      detail: entry.dateLabel,
      createdAt: entry.sortAt,
      columns: birthdayFields(entry),
    }));
}

function newest(left: { createdAt: string; equipmentNumber: number }, right: { createdAt: string; equipmentNumber: number }): number {
  return right.createdAt.localeCompare(left.createdAt) || right.equipmentNumber - left.equipmentNumber;
}

export async function actOnRecord(deps: Deps, user: User, formId: string, number: number, action: string, confirm: string): Promise<string> {
  if (!Number.isInteger(number) || number < 1) throw new FormFieldError("number", "That record was not found.");
  if (formId === "reminder" && action === "snooze") {
    const reminder = await deps.db.findReminder(user.id, number);
    if (!reminder || reminder.status !== "active") throw new FormFieldError("number", "That reminder is no longer available.");
    const result = await applyReminderButton(deps, user, "snooze", reminder.id);
    return result.text;
  }
  if (formId === "reminder" && action === "cancel") {
    if (confirm !== "yes") throw new FormFieldError("confirm", "Choose Yes to cancel this reminder.");
    const reminder = await deps.db.findReminder(user.id, number);
    if (!reminder || reminder.status !== "active") throw new FormFieldError("number", "That reminder is no longer available.");
    const saved = await deps.db.updateReminder({
      ...reminder,
      status: "cancelled",
      lockedUntil: null,
      lockToken: null,
      updatedAt: toIso(deps.clock.now()),
    });
    return `Cancelled reminder ${saved.reminderNumber}: ${saved.title}.`;
  }
  if ((formId === "memories" || formId === "remember" || formId === "forget") && action === "forget") {
    if (confirm !== "yes") throw new FormFieldError("confirm", "Choose Yes to forget this memory.");
    const memory = await deps.db.findMemory(user.id, number);
    if (!memory || memory.deletedAt) throw new FormFieldError("number", `I don't have memory ${number}.`);
    const expired = await new MemoryService(deps).expireMemory(user.id, number);
    if (!expired) throw new FormFieldError("number", `I don't have memory ${number}.`);
    return `Forgot memory ${number}.`;
  }
  throw new FormFieldError("action", "That action is not available.");
}

export function confirmationText(formId: string, saved: SavedFormRecord): string {
  if (formId === "reminder") return `Scheduled reminder #${saved.number}: ${saved.summary}.`;
  if (formId === "remember") return `Saved memory #${saved.number}: ${saved.summary}.`;
  if (formId === "forget") return `Forgot memory #${saved.number}.`;
  const noun = formId === "equipment" ? "equipment" : formId === "contact" ? "user" : formId === "location" ? "location" : formId === "book" ? "book" : formId === "ip" ? "IP address" : formId === "birthday" ? "birthday" : formId === "note" ? "note" : "link";
  return `Saved ${noun} #${saved.number}: ${saved.summary}.`;
}

export function logFormFailure(deps: Deps, error: unknown): void {
  deps.logger.warn(
    { event: "form_side_effect_failed", message: redactString(error instanceof Error ? error.message : "error") },
    "form save side effect failed",
  );
}
