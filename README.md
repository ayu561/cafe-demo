# Café website

## GitHub and Vercel

1. Extract the ZIP. Upload the **contents** to a new GitHub repository. Keep package.json, api and vercel.json at the repository root. Use a private repository if you want to keep your source, menu settings or table configuration private.
2. In Vercel, import that repository as **Other**, use Node 24.x and leave the build settings from vercel.json. Deploy. Home, menu, story and contact work immediately. The local Studio is excluded from the deployed pages.
3. In local Studio, open Accounts and set unique owner and staff logins. In Deployment Settings, enter your Turso URL and read/write database token and test the connection. On a new database select an owner and staff member and confirm initialization with the Studio password. On an existing café, review live logins and explicitly choose Add or Update for each account you want to publish. Only password hashes are copied. Close the dialog to clear the token. Set these two variables once for Vercel Production, then redeploy. Use separate databases for preview and production. Keep secrets out of Git.

| Variable | Value |
| --- | --- |
| TURSO_DATABASE_URL | Turso libsql database URL |
| TURSO_AUTH_TOKEN | Database token |

If any required value is missing the site runs in public portfolio mode. Optional CAFE_BASE_URL sets a canonical HTTPS origin for QR links. Otherwise the current host is used. Use the final production domain when printing QR codes.

4. Open the live /admin/login and generate a **new** QR code from the owner account. Test one visit, order and payment on that domain before sharing the code. Live staff queues poll every few seconds. Place the database near the Vercel function region.
5. Studio initializes accounts, menu, services and tables once. Existing databases retain these records on redeploy. Change live menu items through the live owner dashboard. Legacy installations can still initialize a fresh database with CAFE_OWNER_EMAIL, CAFE_OWNER_PASSWORD, CAFE_STAFF_EMAIL and CAFE_STAFF_PASSWORD. These four variables are optional for Studio setup. Design changes come from a new Studio export committed to GitHub. No local orders, customer history, account hashes, QR keys or Studio password are exported.

## Editing on this computer

Open /studio locally. Select a page, drag its section rows or use the arrows, and choose headings and body fonts. Each page retains at least one section. Sections reuse content across pages. System font availability varies by device. Select Save changes and Download ZIP. The archive also works locally with a fresh SQLite database.


Phase 1 is a working self-contained café template. It includes the public café website, shared QR entry, digital menu and cart, live staff dashboard, service requests and combined printable table bills with offline payment.

## Run the template

Use Node.js 24 or newer. Run `npm ci` once in an extracted project to enable Deployment Settings. The rest of Studio works without installing dependencies. The Vercel function uses the pinned Turso package.

On Windows, double-click **Start Cafe.cmd** to start the local server in the background and open the website. Run it again after restarting Windows. It reuses the server if it is already running. For a foreground server, run this command from this folder:

```powershell
node server.mjs
```

Open [http://localhost:3000](http://localhost:3000). The staff login is at [http://localhost:3000/admin/login](http://localhost:3000/admin/login).

### Using the dashboard

1. Sign in as the owner and select **Café settings**.
2. Download the shared QR code or click **Open ordering**. Select a table and enter a guest name.
3. Add menu items, send an order, and open the staff dashboard in a different tab.
4. Accept the order, start preparation, mark it ready and mark it served. Complete any service requests.
5. Request the bill from the customer interface. Generate the itemized bill from the staff dashboard. To add more orders, reopen the unpaid bill first.
6. Record a cash, UPI or card payment and close the table visit.

## Adapt it to a café

- Edit `cafe.json` to set the café name, hero photo, headline, content, contact details and initial table count. The owner can maintain menus, tables and service options in the dashboard.
- Replace the image in `public/assets` with the client's photograph. The supplied hero photograph is an AI-generated example café.
- The first run creates a database, demo menu and service options. The local database is in `data/cafe.sqlite`. Set `CAFE_DB` to a separate file for each café. Back up the database using SQLite's backup procedure before copying or migrating live data.
- For a second café, copy the source with a fresh database, change `cafe.json`, initialize separate owner/staff accounts and set its own ordering URL. Do not copy the first café's populated database.

The shared QR points to the site address used by the owner. Set `CAFE_BASE_URL` to an externally reachable HTTPS deployment URL before printing codes for a live café. For a local network demonstration, use a trusted LAN, set `HOST=0.0.0.0` and `CAFE_BASE_URL=http://<computer-LAN-IP>:3000`, and configure the local firewall if necessary.

### Self-hosted production configuration

The included server is intended to run as a Node process with persistent SQLite storage. For a real client, use an HTTPS reverse proxy and a private persistent-data directory. On the first run of a fresh database, provide unique `CAFE_OWNER_EMAIL`, `CAFE_OWNER_PASSWORD`, `CAFE_STAFF_EMAIL` and `CAFE_STAFF_PASSWORD`, then set `NODE_ENV=production`. Production mode uses secure cookies. Each café needs independent credentials, database and domain.

Confirm the café's receipt and tax configuration before use in a live business. The current bill totals the stored menu and completed chargeable service lines. Tax configuration and discounts can be added to the next billing release.

## Owner reports

Open **Reports** in the owner dashboard to review today, the last 7 or 30 days, all time or an inclusive date range in the café time zone. Orders count each submission once, including canceled orders. Revenue counts each recorded payment once, including paid services. The report shows daily totals, average paid bill and Cash, UPI and Card amounts.

## Local super admin

Open http://127.0.0.1:3000/studio on the server computer. The first local visitor creates the editor password (10–200 characters). Set it up before sharing the computer. This login is independent of café staff and owner accounts. Sign out when finished.

Choose a palette or enter custom hex colors. Use the page selector and desktop/mobile preview to review each page. Click headings, copy, the logo or main photo to locate the matching field. Edit products and prices separately in the owner dashboard. Save changes publishes the design locally. Refresh already open website tabs to see it. Discard returns to the last saved design.

The database stores the editor password hash and design overrides. Back up both the database and public/assets, which includes uploaded images. Start each new café with the clean template and its own database.

## Future release

The next phase adds discounts and enhanced staff management.

## Hero image

Generated using the built-in image generation tool from the prompt: “Photorealistic editorial lifestyle photograph, wide 3:2 hero image for a sophisticated independent modern café website, a warm cozy sunlit cafe interior in India with terracotta brick walls, polished dark timber coffee bar, greenery, two natural woven stools, warm brass pendant lights and large windows, a ceramic cappuccino cup and croissant on warm wooden table in foreground, rich warm brown and deep muted green palette, genuine serene morning atmosphere, no people, no text, no logos, no watermarks.”


## Reducing database reads

Use the updated ZIP for new projects. For an existing deployment, update shared.mjs, database.mjs, routes.mjs, cloud.mjs, reports.mjs and public/app.js together. Keep the existing café design, assets, Vercel credentials and Turso database. Redeploy and reload open dashboard and guest tabs. The first connected request installs indexes and change tracking. On a large database, schedule the first launch outside peak hours so the indexes can build.

The cloud dashboard checks the session and change counters every 4.5 seconds while visible. Unchanged responses skip the queue, menu, settings, bill history and reports. Open-table joins use the active visits index. Cloud guest billing checks run every 3 seconds on the visit or bill screen and every 5 seconds while browsing, and pause when hidden or paid.

All-time cloud reports save daily totals for completed UTC days, grouped by café-local date. The initial report reads history in batches. A historical correction invalidates the saved totals. Indexes and counters trade some storage and writes for fewer repeated reads. Track real usage in the Turso dashboard.

## Menu photos

Sign in as the owner, open Menu and select Edit or New item. Choose Upload photo, check the preview and save. Replace photo and Remove take effect when you save. Staff cannot change menu items. Use JPG, PNG or WebP up to 12 MB. The browser converts photos to JPEG at up to 960 pixels on the longest edge and under 250 KB. Center the dish so it fits both phone thumbnails and wider desktop cards.

Studio exports local menu photos as public assets. A fresh deployment uses the exported catalog. On an existing connected deployment, edit the live menu in its owner dashboard. New uploads are stored in that site's database. Keep exported menu assets when updating an existing project. Images are public and may stay in browser caches for a day. The local and live databases are independent.

## Local dashboard accounts

In Café Studio, open Accounts and select Owner or Staff. Edit the email, enter a new password of 10 to 200 characters, or do both. Leave the new password empty to keep it. Confirm with your Café Studio password, then save the login. This signs out only the selected account. Orders and payments stay linked to the same account. Changes apply to the local database and are independent of design changes, ZIP exports and any separately deployed Turso database.
