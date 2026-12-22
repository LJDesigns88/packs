# Packs

Packs keeps track of the Pokémon products you buy and sell. Drop in an invoice and the order fills itself in. Drop in a screenshot of a sale and the sale fills itself in. Packs works out your real profit, what you have left, and when you can order more.

It is a website you host yourself on GitHub. It works on a computer and on a phone, and once you have opened it, it also opens without internet.


## Part 1. Put the site online

Time: about 5 minutes. Cost: free.

1. On this repository's page on GitHub, press Settings in the row at the top.
2. In the menu on the left, press Pages.
3. Under "Build and deployment", set Source to "Deploy from a branch".
4. Set Branch to main, leave the folder on / (root), and press Save.
5. Wait a few minutes and reload the page. The first time can take up to 10 minutes. The address of your site then shows at the top. It looks like https://your-name.github.io/packs/

This repository has to be public, because a free GitHub account can only host public ones. That means anyone can look at the code of the site. Nobody can see your orders, sales or receipts, because those are never saved here.


## Part 2. Turn on sync and backup

Time: about 3 minutes. Cost: free. You can skip this part, or do it later.

Without sync, your data lives only in the browser you use. With sync, it is also saved in a second repository that is private, so only you can open it. Your phone and computer then always show the same thing.

1. Open your site and press Settings.
2. Under "Sync and backup", press "Create repository". GitHub opens with everything filled in. Keep it on Private and press the green button.
3. Go back to Packs and press "Make a key". GitHub opens again.
4. Under "Repository access", pick "Only select repositories" and choose packs-data. Leave the rest as it is.
5. Press "Generate token" at the bottom and copy the key.
6. Go back to Packs, paste the key and press Connect.

The key works for one year. When it stops, Packs tells you, and you make a new one the same way. Nothing is lost.


## Part 3. Put it on your phone

Time: about 2 minutes. Cost: free.

Start on your computer. Open Packs, press Settings, then "Add your phone or another computer". A code shows up.

On an iPhone:

1. Open your site in Safari. Press the Page Menu button at the bottom, on the left side of the address bar, then press Share. If you have a Share button instead, press that one.
2. Scroll down and press "Add to Home Screen". Keep "Open as Web App" on and press Add.
3. On the computer, press "Copy code" and send the code to yourself in a private way, for example with the Notes app.
4. On the phone, open Packs from the Home Screen. Press More, then Settings.
5. Paste the code into the box under "Paste the key here" and press Connect.

Always open Packs from the Home Screen after that. The Home Screen version keeps its own data, separate from Safari.

On an Android phone:

1. Point the camera at the code on your computer screen and open the link.
2. Press Connect.
3. In Chrome, press the three dots next to the address bar, then "Install and create shortcut", then "Install".

The code opens your data, so treat it like a password. Delete the message once your phone is connected.


## Using it every day

To add an order, press "New order" and drop in the invoice. A PDF, a photo or a screenshot all work, and on a computer you can also just paste it. Packs fills in the products, how many, the prices, the shipping and the tax. Check it and press "Save order".

To log a sale, press "New sale" and pick what sold, where and for how much. Or drop in a screenshot of the sale from eBay, Facebook or anywhere else. Check it and press "Save sale".

On a phone, press the blue plus for both.

For the vending machine, open Stock and press Move to put packs in it. When you visit the machine, press "Count machine" and type how many packs are left. Packs logs the missing ones as sales.

To track when you can order more, open Restock and set a date, or a number of days between orders. Packs counts down and tells you when it is time.

Data has your graphs, every product, month by month reports and the full history. The Spreadsheet buttons save a file you can open in Excel, Numbers or Google Sheets.


## Good to know

Your profit is never a set number. It is the sale price, minus the fees and shipping, minus what you really paid. Shipping, tax and fees on an order are shared across its products, and the stock you bought first counts as sold first.

The fee on a new sale is an estimate. You can change it on any sale. To change what Packs fills in, open Settings and look under "Places you sell".

Receipts are read on your own device, for free. The very first one needs internet, because the reader has to download. PDFs and screenshots work best. A blurry photo may come out wrong or empty, so always check before you save. If you get a lot of those, you can turn on "Read with Claude" in Settings. It is much better at messy photos, uses your own key, and costs about 2 to 4 cents a receipt.

If you do not use sync, press "Save a backup file" in Settings now and then. Browsers can delete the data of websites you have not opened in a while.


## Changing the site

The files in this repository are the site. There is nothing to build. When you change a file here, your site updates a few minutes later.

These commands are only for working on the code on your own computer. They need Node.js.

Get what the tests need:

```bash
npm install
```

Open the site on your own computer:

```bash
npm start
```

Check the math, the receipt reading and the data:

```bash
npm test
```

Check the whole site in a real browser. This one also needs Playwright:

```bash
npm run test:browser
```

How the code is put together is in docs/design.md.


## Thanks

Packs uses a few free libraries. They are listed with their licenses in lib/LICENSES.txt.

Packs is a personal tool. It is not made or approved by The Pokémon Company, Nintendo, eBay or Meta.
