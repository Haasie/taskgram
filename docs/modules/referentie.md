# Referentie (pinned reference)

One place for cheat sheets and other reference material: every Postgram `document` with the pin tag (default
`vastpinnen`) shows up here, searchable and readable offline. Pinning the next reference item is just tagging it.

- **Route:** `#/referentie`
- **Default:** off · **Folder:** `modules/referentie/`
- **Read-only:** the module never changes Postgram; edit documents where you wrote them (pgm, Obsidian, …).

## What it shows

| | |
| --- | --- |
| Title | `metadata.title`, otherwise the first line of `content` (a leading `#` is stripped; that line is then not repeated in the text) |
| Text | the rest of `content`, rendered as a small safe Markdown subset: headings, paragraphs, lists and task lists, tables, code blocks (with a copy button), quotes, `code`, **bold**, *italic*, and `http(s)`/`mailto` links. HTML is shown as text, never rendered. |
| Order | `metadata.order` (low first), then title |
| Tags | the document's other tags, as filter chips |
| Search | every word must occur in title, tags or text; case and accents do not matter. A single match opens by itself. |

The list is kept in the offline cache (`meta: { persist: true }` on the query), so a cheat sheet is there without a
connection too; the screen says when it shows the last fetched copy.

## Settings (Settings → Modules → Referentie)

| Setting | Default | Notes |
| --- | --- | --- |
| Postgram tag for reference | `vastpinnen` | Documents with this tag appear |
| Line above the title | `Naslag` | |

## Pinning something

Give any Postgram `document` the pin tag (with `pgm`, the Postgram API or another client). Extra tags such as `dev` or
`thuis` become filter chips; set `metadata.order` to put an item at the top.
