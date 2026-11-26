import { schemaFor, type FieldDefinition, type FormDefinition } from "./definition.js";

const reminderFields: FieldDefinition[] = [
  {
    name: "title",
    label: "What",
    type: "text",
    required: true,
    placeholder: "Check the backup",
    maxLength: 160,
    requiredMessage: "What should I remind you about?",
  },
  {
    name: "when",
    label: "When",
    type: "text",
    required: true,
    placeholder: "tomorrow at 9 AM",
    maxLength: 80,
    requiredMessage: "When should I remind you? Try tomorrow at 9 AM, or in 30 minutes.",
  },
];

const noteFields: FieldDefinition[] = [
  {
    name: "title",
    label: "Title",
    type: "text",
    required: true,
    placeholder: "Printer on floor 2",
    maxLength: 80,
    requiredMessage: "Enter a title for the note.",
  },
  {
    name: "content",
    label: "Note",
    type: "textarea",
    required: true,
    placeholder: "Tray 2 jams when the paper is curled.",
    maxLength: 8000,
    wide: true,
    requiredMessage: "What should I save?",
  },
  { name: "tags", label: "Tags", type: "tags", required: false, placeholder: "printer, floor 2", maxLength: 400 },
];

const rememberFields: FieldDefinition[] = [
  {
    name: "content",
    label: "What should I remember?",
    type: "textarea",
    required: true,
    placeholder: "Nay prefers short answers.",
    maxLength: 2000,
    wide: true,
    requiredMessage: "What should I remember?",
  },
];

const forgetFields: FieldDefinition[] = [
  {
    name: "memory_number",
    label: "Memory number",
    type: "text",
    required: true,
    placeholder: "2",
    maxLength: 7,
    requiredMessage: "Which memory should I forget? Enter its number.",
  },
  {
    name: "confirm",
    label: "Forget it?",
    type: "select",
    required: true,
    placeholder: "No, keep it",
    maxLength: 3,
    default: "no",
    requiredMessage: "Choose Yes to forget this memory.",
    options: [
      { value: "no", label: "No, keep it" },
      { value: "yes", label: "Yes, forget it" },
    ],
  },
];

export const reminderForm: FormDefinition = {
  id: "reminder",
  title: "Add reminder",
  submitLabel: "Save reminder",
  fields: reminderFields,
};

export const noteForm: FormDefinition = {
  id: "note",
  title: "Add note",
  submitLabel: "Save note",
  fields: noteFields,
};

export const rememberForm: FormDefinition = {
  id: "remember",
  title: "Remember",
  submitLabel: "Remember this",
  fields: rememberFields,
};

export const forgetForm: FormDefinition = {
  id: "forget",
  title: "Forget",
  submitLabel: "Forget memory",
  fields: forgetFields,
};

export const reminderSchema = schemaFor(reminderFields);
export const noteSchema = schemaFor(noteFields);
export const rememberSchema = schemaFor(rememberFields);
export const forgetSchema = schemaFor(forgetFields);
