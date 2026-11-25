import { schemaFor, type FieldDefinition, type FormDefinition } from "./definition.js";

const REMINDER_OPTIONS = [
  { value: "day_before", label: "Day before" },
  { value: "on_the_day", label: "On the day" },
  { value: "none", label: "None" },
];

export const birthdayFields: FieldDefinition[] = [
  {
    name: "full_name",
    label: "Name",
    type: "text",
    required: true,
    placeholder: "Aung Min",
    maxLength: 200,
    requiredMessage: "Enter the person's name.",
  },
  {
    name: "birthday",
    label: "Birthday",
    type: "day_month",
    required: true,
    placeholder: "18 November",
    maxLength: 10,
    requiredMessage: "Enter the day and month.",
  },
  {
    name: "birthday_reminder",
    label: "Reminder",
    type: "select",
    required: true,
    placeholder: "Day before",
    maxLength: 20,
    default: "day_before",
    requiredMessage: "Choose when to be reminded.",
    options: REMINDER_OPTIONS,
  },
];

export const birthdayForm: FormDefinition = {
  id: "birthday",
  title: "Add birthday",
  submitLabel: "Save birthday",
  fields: birthdayFields,
};

export const birthdaySchema = schemaFor(birthdayFields);
