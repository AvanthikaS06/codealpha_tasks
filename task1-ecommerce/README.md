# Rosette & Sage: full-stack e-commerce store
HTML, CSS, vanilla JavaScript, Node.js, Express and SQLite. Features: product list, search, filters, sorting, product pages, cart, Cash on Delivery demo checkout, order confirmation, stock updates.

## Run it (Windows, VS Code terminal), in this order
1. Install Node.js 22.13 or newer (LTS) from nodejs.org, then reopen VS Code. Check with `node -v`.
2. Extract the ZIP and open the `ecommerce-store` folder in VS Code.
3. `npm.cmd install`
4. Optional: `copy .env.example .env` (to change the port or database file)
5. `npm.cmd start`, then open http://localhost:3000 (do not double-click the HTML files)
6. Tests: `npm.cmd test`

## Database
SQLite is built into Node (`node:sqlite`), so there is nothing else to install. An "experimental" warning is normal.
- `store.db` is created in the project folder on first start, with 3 tables and 8 sample products. It survives restarts.
- To view it: install DB Browser for SQLite, Open Database, choose `store.db`, then Browse Data. Check `orders`, then match `order_items.order_id` to `orders.id`.
- To reset: stop the server (Ctrl+C), run `del store.db`, start again.

## Troubleshooting
- `node:sqlite` not found: update Node.
- `EADDRINUSE`: set `PORT=3001` in `.env`.
- "Cannot reach the server": keep the `npm.cmd start` terminal running.

## Accounts
Sign up from the navigation bar, then log in with email and password. You must be logged in to place an order; your cart stays. My Account lists your orders.
Updating from the earlier version: stop the server, extract the new ZIP to a new folder, run `npm.cmd install`, then `npm.cmd start`. To keep old data, copy `store.db` across first (older guest orders are not attached to any account).
Set `SESSION_SECRET` in `.env` to stay logged in across restarts.
