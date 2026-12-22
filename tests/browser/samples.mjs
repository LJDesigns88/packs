// Made-up receipts and sale screenshots, drawn by the browser, for testing the reader.
// Layouts copy the general shape of common documents. Every name and number is invented.

const css = (extra = '') => `<style>
  * { box-sizing: border-box; margin: 0 }
  body { font: 15px/1.45 Inter, Arial, sans-serif; color: #111; background: #fff }
  table { width: 100%; border-collapse: collapse } td, th { text-align: left; padding: 8px 6px; vertical-align: top }
  .r { text-align: right } .row { display: flex; justify-content: space-between; gap: 16px; padding: 5px 0 }
  .muted { color: #6b6b70 } h1 { font-size: 26px } h2 { font-size: 18px }
  ${extra}</style>`;

const row = (a, b, cls = '') => `<div class="row ${cls}"><span>${a}</span><span>${b}</span></div>`;

const P151 = '151 Booster Bundle';
const PPE = 'Prismatic Evolutions Booster Bundle';
const PAH = 'Ascended Heroes Booster Bundle';

export const samples = [
  {
    name: 'invoice-table',
    file: 'pdf',
    html: `${css('body{padding:48px;font-size:13px} th{border-bottom:1px solid #999} .tot{width:260px;margin-left:auto;margin-top:16px}')}
      <div class="row"><div><h1>Card Supply Co</h1><p>40 Warehouse Rd<br>Columbus, OH 43004</p></div>
      <div class="r"><h1>INVOICE</h1><p>Invoice #: INV-2048<br>Invoice date: December 14, 2026<br>Due date: January 13, 2027</p></div></div>
      <p style="margin:20px 0">Bill to: Sample Buyer<br>12 Main St</p>
      <table><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr>
      <tr><td>Pokémon TCG: Scarlet &amp; Violet 151 Booster Bundle (6 Packs)</td><td class="r">10</td><td class="r">$48.00</td><td class="r">$480.00</td></tr>
      <tr><td>Pokémon TCG: Mega Evolution Ascended Heroes Booster Bundle</td><td class="r">6</td><td class="r">$36.50</td><td class="r">$219.00</td></tr>
      <tr><td>Pokémon TCG: Prismatic Evolutions Booster Bundle</td><td class="r">4</td><td class="r">$41.25</td><td class="r">$165.00</td></tr></table>
      <div class="tot">${row('Subtotal', '$864.00')}${row('Shipping', '$18.50')}${row('Sales tax (7%)', '$60.48')}${row('<b>Total</b>', '<b>$942.98</b>')}${row('Amount paid', '$942.98')}${row('Balance due', '$0.00')}</div>`,
    want: { supplier: 'Card Supply Co', number: 'INV-2048', date: '2026-12-14', items: [[P151, 10, 480], [PAH, 6, 219], [PPE, 4, 165]], shipping: 18.5, tax: 60.48, total: 942.98 },
  },
  {
    name: 'invoice-narrow',
    file: 'pdf',
    html: `${css('body{padding:40px;font:12px/1.5 "Liberation Sans"} td:first-child,th:first-child{width:210px} td{border-bottom:1px solid #ddd}')}
      <h2>Northside Hobby Distributors LLC</h2><p>Order Confirmation</p><p>Order # 88213&nbsp;&nbsp;&nbsp;&nbsp;Order placed: 11/28/2026</p><br>
      <table><tr><th>Item</th><th>SKU</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr>
      <tr><td>Pokemon Prismatic Evolutions Booster Bundle Box</td><td>PKM-10025</td><td class="r">12</td><td class="r">39.99</td><td class="r">479.88</td></tr>
      <tr><td>Pokemon TCG Scarlet and Violet 151 Booster Bundle Box</td><td>PKM-85544</td><td class="r">5</td><td class="r">52.00</td><td class="r">260.00</td></tr></table>
      <table style="width:220px;margin:14px 0 0 auto"><tr><td>Subtotal</td><td class="r">739.88</td></tr><tr><td>Freight</td><td class="r">24.00</td></tr><tr><td>Discount</td><td class="r">-20.00</td></tr><tr><td><b>Order total</b></td><td class="r"><b>743.88</b></td></tr></table>`,
    want: { supplier: 'Northside Hobby Distributors LLC', number: '88213', date: '2026-11-28', items: [[PPE, 12, 479.88], [P151, 5, 260]], shipping: 24, discount: 20, total: 743.88 },
  },
  {
    name: 'receipt-photo',
    file: 'photo',
    width: 700,
    html: `${css('body{padding:60px 54px;font:21px/1.5 "Liberation Mono", monospace;width:700px} .c{text-align:center}')}
      <p class="c"><b>TRADING CARD WHOLESALE</b><br>500 Industrial Pkwy<br>Receipt #10077<br>12/09/2026 2:41 PM</p><br>
      ${row('151 Booster Bundle', '')}${row('&nbsp;&nbsp;8 x $47.00', '$376.00')}${row('Ascended Heroes Booster Bundle', '')}${row('&nbsp;&nbsp;10 x $35.00', '$350.00')}<br>
      ${row('Subtotal', '$726.00')}${row('Tax', '$0.00')}${row('<b>TOTAL</b>', '<b>$726.00</b>')}<br>${row('Visa ending 0000', '$726.00')}<p class="c"><br>Thank you!</p>`,
    want: { number: '10077', date: '2026-12-09', items: [[P151, 8, 376], [PAH, 10, 350]], total: 726 },
  },
  {
    name: 'invoice-scan',
    file: 'scan',
    width: 820,
    html: `${css('body{padding:56px;font:15px/1.5 "Liberation Serif", serif} th,td{border:1px solid #777}')}
      <h1>Keystone Card Company</h1><p>Invoice No: 5531 &nbsp;&nbsp; Date: 10/03/2026</p><br>
      <table><tr><th>Product</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr>
      <tr><td>Ascended Heroes Booster Bundle</td><td>24</td><td>$34.00</td><td>$816.00</td></tr></table><br>
      <div style="width:240px;margin-left:auto">${row('Subtotal', '$816.00')}${row('Shipping', '$0.00')}${row('Total', '$816.00')}</div>`,
    want: { supplier: 'Keystone Card Company', number: '5531', date: '2026-10-03', items: [[PAH, 24, 816]], total: 816 },
  },
  {
    name: 'order-email-phone',
    file: 'png',
    width: 390,
    scale: 3,
    html: `${css('body{padding:18px} .card{border:1px solid #ddd;border-radius:12px;padding:14px;margin:14px 0}')}
      <p class="muted">orders@example.com</p><h1>Thank you for your purchase!</h1><p class="muted">Order #PX-7741</p><p class="muted">Dec 18, 2026</p>
      <h2 style="margin-top:18px">Order summary</h2>
      <div class="card">${row('Pokémon 151 Booster Bundle × 3', '$156.00')}${row('Prismatic Evolutions Booster Bundle × 2', '$89.98')}</div>
      ${row('Subtotal', '$245.98')}${row('Shipping', 'Free')}${row('Taxes', '$17.22')}<hr>${row('<b>Total</b>', '<b>$263.20 USD</b>')}`,
    want: { number: 'PX-7741', date: '2026-12-18', items: [[P151, 3, 156], [PPE, 2, 89.98]], shipping: 0, tax: 17.22, total: 263.2 },
  },
  {
    name: 'order-dark-desktop',
    file: 'png',
    width: 1180,
    scale: 1,
    html: `${css('body{background:#0d0f12;color:#e9eaee;padding:36px;font-size:14px} .box{background:#171a20;border-radius:12px;padding:22px;margin-top:16px}')}
      <h2>Order #C10442</h2><p style="color:#9aa0aa">Placed on November 21, 2026</p>
      <div class="box"><table><tr><th>Product</th><th>Price</th><th>Quantity</th><th class="r">Total</th></tr>
      <tr><td>Ascended Heroes Booster Bundle</td><td>$37.00</td><td>15</td><td class="r">$555.00</td></tr>
      <tr><td>Prismatic Evolutions Elite Trainer Box</td><td>$71.50</td><td>2</td><td class="r">$143.00</td></tr></table></div>
      <div class="box" style="width:380px;margin-left:auto">${row('Subtotal', '$698.00')}${row('Shipping', '$22.10')}${row('Tax', '$0.00')}${row('<b>Total</b>', '<b>$720.10</b>')}</div>`,
    want: { number: 'C10442', date: '2026-11-21', items: [[PAH, 15, 555], ['Prismatic Evolutions Elite Trainer Box', 2, 143]], shipping: 22.1, total: 720.1 },
  },
  {
    name: 'sale-ebay-phone',
    file: 'png',
    kind: 'sale',
    width: 393,
    scale: 3,
    html: `${css('body{padding:16px;font-size:16px} h2{margin:20px 0 6px}')}
      <h1>Order details</h1><p class="muted">Order number: 12-34567-89012</p><p class="muted">Date sold: Dec 16, 2026</p>
      <h2>Item</h2><p>Pokemon TCG Scarlet &amp; Violet 151 Booster Bundle Factory Sealed</p><p class="muted">Qty 1</p><p><b>$154.99</b></p>
      <h2>What your buyer paid</h2>${row('Subtotal', '$154.99')}${row('Shipping', '$0.00')}${row('Sales tax*', '$10.85')}${row('<b>Order total</b>', '<b>$165.84</b>')}
      <h2>What you earned</h2>${row('Order total', '$165.84')}${row('eBay collected from buyer', '-$10.85')}${row('Transaction fees', '-$22.37')}${row('<b>Order earnings</b>', '<b>$132.62</b>')}`,
    want: { channelId: 'ebay', number: '12-34567-89012', date: '2026-12-16', items: [[P151, 1, 154.99]], fees: 22.37 },
  },
  {
    name: 'sale-ebay-dark',
    file: 'png',
    kind: 'sale',
    width: 412,
    scale: 2.625,
    html: `${css('body{padding:16px;font-size:16px;background:#121212;color:#f1f1f1} .muted{color:#a8a8a8} h2{margin:20px 0 6px} .b{color:#7aa7ff}')}
      <h1>Order details</h1><p class="muted">Sold on Dec 12, 2026</p><p class="b">12-90817-26354</p>
      <h2>Item info</h2><p class="b">Pokemon Prismatic Evolutions Booster Bundle NEW Sealed IN HAND</p><p class="muted">Quantity: 2</p><p>$129.98</p>
      <h2>What your buyer paid</h2>${row('Item subtotal', '$129.98')}${row('Shipping', '$8.45')}${row('Sales tax', '$9.69')}${row('Order total', '$148.12')}
      <h2>What you earned</h2>${row('Order total', '$148.12')}${row('Sales tax', '-$9.69')}${row('Transaction fees', '-$20.03')}${row('Shipping label', '-$7.80')}${row('Order earnings', '$110.60')}`,
    want: { channelId: 'ebay', date: '2026-12-12', items: [[PPE, 2, 129.98]], fees: 20.03, shipCharged: 8.45, shipping: 7.8 },
  },
  {
    name: 'sale-ebay-desktop',
    file: 'png',
    kind: 'sale',
    width: 1280,
    scale: 1,
    html: `${css('body{padding:28px;font-size:14px} .g{display:grid;grid-template-columns:1fr 360px;gap:40px}')}
      <h2>Order details</h2><div class="g"><div><p>Date sold &nbsp; Dec 3, 2026</p><p>Date buyer paid &nbsp; Dec 3, 2026</p><p>Order number &nbsp; 08-11223-44556</p><br>
      <table><tr><th>Item</th><th>Quantity</th><th>Sold price</th></tr><tr><td>Pokemon Ascended Heroes Booster Bundle Sealed</td><td>3</td><td>$209.97</td></tr></table></div>
      <div><h2>What your buyer paid</h2>${row('Subtotal', '$209.97')}${row('Shipping', '$12.00')}${row('Order total', '$221.97')}<br><h2>What you earned</h2>${row('Order total', '$221.97')}${row('Transaction fees', '-$29.81')}${row('Order earnings', '$192.16')}</div></div>`,
    want: { channelId: 'ebay', number: '08-11223-44556', date: '2026-12-03', items: [[PAH, 3, 209.97]], fees: 29.81, shipCharged: 12 },
  },
  {
    name: 'sale-facebook',
    file: 'png',
    kind: 'sale',
    width: 390,
    scale: 3,
    html: `${css('body{padding:16px;font-size:16px;background:#18191a;color:#e4e6eb} .muted{color:#b0b3b8}')}
      <h2>Marketplace</h2><br><h1>Pokemon 151 Booster Bundle</h1><p style="font-size:20px"><b>$140</b></p><p class="muted">Listed 3 days ago in Springfield</p>
      <p style="margin-top:14px"><b>Marked as sold</b></p><p class="muted">Dec 19, 2026</p><p class="muted" style="margin-top:14px">Condition: New</p>`,
    want: { channelId: 'facebook', date: '2026-12-19', items: [[P151, 1, 140]] },
  },
  {
    name: 'sale-site',
    file: 'png',
    kind: 'sale',
    width: 1100,
    scale: 2,
    html: `${css('body{padding:28px;background:#f1f1f1;font-size:14px} .b{background:#fff;border-radius:12px;padding:18px;margin-top:14px}')}
      <h2>#1043</h2><p class="muted">December 11, 2026 at 4:12 pm from Online Store</p>
      <div class="b"><p>Unfulfilled (4)</p>${row('151 Booster Bundle', '$149.00 × 3 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; $447.00')}${row('Ascended Heroes Booster Bundle', '$65.00 × 1 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; $65.00')}</div>
      <div class="b"><p>Paid</p>${row('Subtotal', '$512.00')}${row('Shipping', '$9.99')}${row('Total', '$521.99')}</div>`,
    want: { channelId: 'site', number: '1043', date: '2026-12-11', items: [[P151, 3, 447], [PAH, 1, 65]], shipCharged: 9.99 },
  },
  {
    name: 'sale-tcgplayer',
    file: 'png',
    kind: 'sale',
    width: 900,
    scale: 1.5,
    html: `${css('body{padding:26px;font-size:14px}')}
      <h2>TCGplayer Seller Portal</h2><p>Order Number: AB12CD34-EF5678-90AB1</p><p>Order Date: 12/7/2026</p><br>
      <table><tr><th>Description</th><th>Price</th><th>Quantity</th><th>Total</th></tr><tr><td>Pokemon - SV: Prismatic Evolutions - Prismatic Evolutions Booster Bundle - Unopened</td><td>$61.50</td><td>2</td><td>$123.00</td></tr></table><br>
      <div style="width:300px">${row('Product Amount', '$123.00')}${row('Shipping Amount', '$5.99')}${row('Order Amount', '$128.99')}${row('Fee Amount', '-$17.05')}${row('Net Amount', '$111.94')}</div>`,
    want: { channelName: 'TCGplayer', date: '2026-12-07', items: [[PPE, 2, 123]], shipCharged: 5.99, fees: 17.05 },
  },
];

const wrap = (s) =>
  `<!doctype html><meta charset="utf-8"><base href="about:blank">${s.html}`;

/** Draws every sample and returns { name, kind, type, bytes, want }. */
export async function drawSamples(browser, only) {
  const out = [];
  for (const s of samples.filter((x) => !only || x.name.includes(only))) {
    const context = await browser.newContext({
      viewport: { width: s.width || 816, height: 700 },
      deviceScaleFactor: s.file === 'photo' ? 3 : s.file === 'scan' ? 2 : s.scale || 1,
    });
    const page = await context.newPage();
    await page.setContent(wrap(s));
    let type = 'image/png';
    let bytes;
    if (s.file === 'pdf') {
      type = 'application/pdf';
      bytes = await page.pdf({ format: 'Letter' });
    } else if (s.file === 'photo') {
      // A sheet of paper on a table, tilted, with a shadow across it.
      await page.evaluate(() => {
        const paper = document.createElement('div');
        paper.append(...document.body.childNodes);
        paper.style.cssText = `background:#f6f3ec;width:700px;padding:60px 54px;position:relative;box-shadow:0 20px 50px #0008;transform:perspective(2200px) rotateX(7deg) rotateY(-4deg) rotateZ(1.6deg);filter:blur(.35px) contrast(.86)`;
        const shade = document.createElement('div');
        shade.style.cssText = 'position:absolute;inset:0;background:linear-gradient(115deg,#0000 20%,#0006 55%,#0000 75%),linear-gradient(200deg,#fff3,#0004)';
        paper.append(shade);
        document.body.style.cssText += ';padding:70px;width:auto;background:linear-gradient(140deg,#7a5b40,#4b3524)';
        document.body.append(paper);
      });
      await page.setViewportSize({ width: 860, height: 980 });
      type = 'image/jpeg';
      bytes = await page.screenshot({ type: 'jpeg', quality: 72, fullPage: true });
    } else {
      bytes = await page.screenshot({ fullPage: true });
      if (s.file === 'scan') {
        // A PDF that only holds a picture of the page.
        const src = `data:image/png;base64,${bytes.toString('base64')}`;
        await page.setContent(`<style>*{margin:0}img{width:100%}</style><img src="${src}">`);
        await page.waitForFunction(() => document.images[0].complete);
        bytes = await page.pdf({ format: 'Letter' });
        type = 'application/pdf';
      }
    }
    await context.close();
    out.push({ name: s.name, kind: s.kind || 'order', type, bytes, want: s.want });
  }
  return out;
}
