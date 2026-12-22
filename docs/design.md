# How Packs is put together

## What it has to do

- See every order: what, how many, the total, and the receipt.
- Fill in an order from an invoice, and a sale from a screenshot.
- See where, when and for how much each thing sold.
- Work out real profit from what was paid. Never a set amount.
- Put packs in a vending machine and sell the rest elsewhere.
- Show when more can be ordered.
- Work best on a computer, with a quick way to log things on a phone.
- Stay simple: black, one blue for buttons, green and red only for money.

## The main choices

**Plain files, no build step.** GitHub Pages serves the repository as it is. The libraries are copied into `lib/`, so nothing loads from other sites.

**Data stays in the browser.** Every change is saved in the browser's own database (IndexedDB). Sync is optional and uses a private GitHub repository, so there is no server to run or pay for.

**Stock is counted in packs.** A bundle can be sold whole or as single packs, so a pack is the smallest unit everywhere. A 151 Booster Bundle is 6 packs.

**Oldest stock sells first.** The cost of a sale comes from the oldest stock left. Shipping, tax and other fees on an order are shared across its products by price, and a discount is taken off the same way.

**No made-up numbers.** If something was sold but its order is not in yet, its cost is unknown. Packs shows "No cost yet" and leaves that sale out of the profit until the order is added. The receipt reader leaves a field empty when it cannot find it.

**Undo instead of "are you sure".** Only things that cannot be undone ask first.

## Where things are

- `js/core/` has the math and the rules. No screens in here, so it is easy to test.
  - `engine.js` works out cost, profit and stock from the records.
  - `parse.js` turns the text of a receipt into fields. `rows.js` puts scattered words back into lines. `catalog.js` knows the sets and box types.
  - `stats.js` has every number in Data. `merge.js` combines two devices. `export.js` makes spreadsheets and calendar files.
- `js/read/` gets the text out of PDFs, photos and screenshots.
- `js/db.js`, `store.js`, `files.js` and `sync.js` save the data and keep devices in step.
- `js/ui/` has the shared pieces: buttons, sheets, charts, the product search.
- `js/views/` has one file per screen or form.
- `css/` has the colors and type (`base.css`), the shared pieces (`parts.css`) and the screens (`views.css`).
- `lib/` has the libraries. `npm run vendor` puts them there.
- `sw.js` makes the site open without internet.

## The records

Everything is one object with a map for each kind of record. Every record has an `id`, `createdAt` and `updatedAt`. A deleted record stays as a small marker, so other devices learn about it.

- **products**: name, set, type, how many packs it holds.
- **channels**: the places you sell, with their usual fees. `holds` is on for a place with its own stock, like a vending machine.
- **orders**: date, supplier, number, items, shipping, tax, other fees, discount, arrived or not, files.
- **sales**: date, place, items (whole or packs), fees, shipping, files.
- **moves**: packs going from one place to another, kept or lost.
- **visits**: each time a machine was counted.
- **restocks**: when a product can be ordered again.

## Sync

The private repository holds `data.json` with every record and a `files/` folder with the receipts. A device reads the newest version, combines it with its own, and writes the result back. When two devices changed the same record, the newest edit wins. If another device wrote in between, GitHub refuses the write and Packs reads and combines again.

The key and the code for a new device are kept in the browser only. They are never written to the repository.
