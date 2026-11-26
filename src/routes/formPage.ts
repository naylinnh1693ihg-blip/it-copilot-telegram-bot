import type { Response } from "express";
import { findForm } from "../forms/index.js";

const PAGES: Record<string, string> = {
  equipment: "equipment",
  "ip-addresses": "ip",
  locations: "location",
  contacts: "contact",
  birthdays: "birthday",
  books: "book",
  links: "link",
};

const NAV: Array<{ href: string; formId: string; label: string }> = [
  { href: "/admin/equipment", formId: "equipment", label: "Equipment" },
  { href: "/admin/ip-addresses", formId: "ip", label: "IP addresses" },
  { href: "/admin/locations", formId: "location", label: "Locations" },
  { href: "/admin/contacts", formId: "contact", label: "User information" },
  { href: "/admin/birthdays", formId: "birthday", label: "Birthday" },
  { href: "/admin/books", formId: "book", label: "Books" },
  { href: "/admin/links", formId: "link", label: "Links" },
];

const HOME_GROUPS: Array<{ title: string; items: Array<{ href: string; title: string; description: string }> }> = [
  {
    title: "Today",
    items: [
      { href: "/miniapp/reminder", title: "Reminders", description: "A time and what to send" },
      { href: "/miniapp/note", title: "Notes", description: "Save a note" },
      { href: "/miniapp/remember", title: "Remember", description: "A fact to keep about you" },
    ],
  },
  {
    title: "People and places",
    items: [
      { href: "/miniapp/contact", title: "User information", description: "People you support" },
      { href: "/miniapp/birthday", title: "Birthday", description: "Name, date, and how many days are left" },
      { href: "/miniapp/location", title: "Location", description: "Sites, floors, and rooms" },
    ],
  },
  {
    title: "Gear",
    items: [
      { href: "/miniapp/equipment", title: "Equipment", description: "Devices you look after" },
      { href: "/miniapp/ip", title: "IP address", description: "Addresses, VLANs, and devices" },
      { href: "/miniapp/link", title: "Website link", description: "Guides and vendor pages" },
      { href: "/miniapp/book", title: "Book", description: "Books on the shelf or on loan" },
    ],
  },
];

export function formIdForAdminPage(page: string): string | null {
  return PAGES[page] ?? null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;";
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === '"') return "&quot;";
    return "&#39;";
  });
}

export const MINIAPP_CSP = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

export function renderFormDocument(options: { formId: string; surface: "admin" | "miniapp"; apiBase: string; title: string; view?: string }): string {
  const formId = escapeHtml(options.formId);
  const apiBase = escapeHtml(options.apiBase);
  const title = escapeHtml(options.title);
  const surface = options.surface;
  const telegram = surface === "miniapp" ? '<script src="https://telegram.org/js/telegram-web-app.js"></script>' : "";
  const nav =
    surface === "admin"
      ? `<header class="top">
      <a class="brand" href="/admin">IT Copilot</a>
      <nav aria-label="Records">
        ${NAV.map((item) => `<a href="${item.href}"${options.formId === item.formId ? ' aria-current="page"' : ""}>${item.label}</a>`).join("\n        ")}
      </nav>
    </header>`
      : `<header class="top"><a class="back" href="/miniapp">Back</a><p class="brand">${title}</p></header>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${title}</title>
    <link rel="stylesheet" href="/forms/forms.css" />
    ${telegram}
  </head>
  <body class="surface-${surface}">
    ${nav}
    <main id="app"></main>
    <script src="/forms/form.js" data-form="${formId}" data-api="${apiBase}" data-surface="${surface}"${options.view ? ` data-view="${escapeHtml(options.view)}"` : ""} defer></script>
  </body>
</html>`;
}

export function renderHomeDocument(): string {
  const groups = HOME_GROUPS.map((group) => {
    const items = group.items
      .map(
        (item) => `<a class="home-link" href="${item.href}"><span><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.description)}</span></span></a>`,
      )
      .join("");
    return `<section class="home-group"><h2>${escapeHtml(group.title)}</h2><nav class="home-list" aria-label="${escapeHtml(group.title)}">${items}</nav></section>`;
  }).join("");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Today</title>
    <link rel="stylesheet" href="/forms/forms.css" />
    <script src="https://telegram.org/js/telegram-web-app.js"></script>
  </head>
  <body class="surface-miniapp home">
    <header class="top"><p class="brand">Today</p></header>
    <main>
      <h1>Today</h1>
      <label class="home-search">Search
        <input id="home-search" type="search" enterkeyhint="search" placeholder="Equipment, a person, a note, or a memory" autocomplete="off" />
      </label>
      <div id="home-results" class="today-list" hidden></div>
      <section class="today-block" aria-labelledby="due-reminders"><h2 id="due-reminders">Reminders due</h2><div id="today-reminders" class="today-list"><p class="empty">Loading…</p></div></section>
      <section class="today-block" aria-labelledby="coming-birthdays"><h2 id="coming-birthdays">Birthdays coming up</h2><div id="today-birthdays" class="today-list"><p class="empty">Loading…</p></div></section>
      <section class="today-block" aria-labelledby="recent-notes"><h2 id="recent-notes">Recent notes</h2><div id="today-notes" class="today-list"><p class="empty">Loading…</p></div></section>
      ${groups}
    </main>
    <script src="/forms/form.js" data-form="" data-api="/api" data-surface="miniapp" data-view="home" defer></script>
  </body>
</html>`;
}

const VIEWS: Record<string, string> = { memories: "Memories" };

export function sendFormDocument(res: Response, options: { formId: string; surface: "admin" | "miniapp"; apiBase: string }): void {
  const viewTitle = VIEWS[options.formId];
  if (viewTitle) {
    if (options.surface === "miniapp") {
      res.setHeader("Content-Security-Policy", MINIAPP_CSP);
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Content-Type-Options", "nosniff");
    }
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(renderFormDocument({ ...options, title: viewTitle, view: options.formId }));
    return;
  }
  const formId = options.formId === "birthdays" ? "birthday" : options.formId;
  const form = findForm(formId);
  if (!form) {
    res.status(404).type("text/plain").send("That form does not exist.");
    return;
  }
  if (options.surface === "miniapp") {
    res.setHeader("Content-Security-Policy", MINIAPP_CSP);
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
  }
  res.setHeader("Cache-Control", "no-store");
  const listTitle = options.surface === "miniapp" ? { reminder: "Reminders", note: "Notes", birthday: "Birthdays" }[formId] : undefined;
  res.type("html").send(renderFormDocument({ ...options, formId, title: listTitle || form.title }));
}
