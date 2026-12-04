# Shop pages extension

Reads the shops that refuse the scraper (Caseking, Mindfactory, Currys.ie, Currys UK, Box) in your own browser, and sends their pages to the tracker on this PC. The limits it keeps are in `docs/terms-review.md`.

## Setting up

1. Start the tracker's local server with `npm run ingest`. To start it at every logon, run `scripts/schedule-ingest.ps1` once instead. The server writes its log to `data/logs/ingest.log`.
2. In Chrome or Edge, open `chrome://extensions` (or `edge://extensions`), turn on Developer mode, choose **Load unpacked** and pick this `extension` folder.
3. Open the extension's popup, then **Connection**, and paste the token from `data/ingest-token`. The server creates that file the first time it starts.

## Using it

- **Send shop pages I open:** a category page you open is stored as one page. It never removes a listing. A product page adds its barcode and part number to a listing already stored.
- **Visit my list:** reads every category of every shop that has a reader, one page every 10 to 20 seconds, in a background tab. Leave the tab alone. Press Stop, or close the tab, to end the visit. Whatever was read so far is kept.
- **Save pages as samples:** keeps each page you open in `data/samples/<shop>/` and stores no prices. Use it to write a shop's reader. Open each category's first and second page and one product page.

Caseking, Mindfactory, Currys.ie and Currys UK have readers. Newegg UK was dropped (owner, 04 Dec: it ships from abroad, with shipping and VAT unclear). Box shows "No reader yet" until its sample pages are saved and its adapter is written (T-077).

A new shop is **held** (`held: true` in its adapter): what the extension reads is stored, but the site leaves it out until the owner has checked a visit's listings. Prices from these shops are greyed on the site after a day and left off after 7 days without a visit.
