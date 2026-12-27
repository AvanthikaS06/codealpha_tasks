# How the project works
Browser (public/) calls the Express API (server/) with fetch(), which reads and writes SQLite (store.db).

## Files
| File | Purpose |
|---|---|
| server.js | Loads .env and starts the server |
| server/app.js | Express setup: security headers, routes, static pages, errors |
| server/db.js | Opens SQLite, creates tables and indexes, adds samples |
| server/seed.js | The 8 sample products |
| server/products.js | Product routes and logic |
| server/orders.js | Order validation, transaction, lookup |
| public/index.html, shop.html, product.html, cart.html, checkout.html, confirmation.html | One page each; all load app.js and style.css |
| public/js/app.js | All browser logic; `data-page` picks which page code runs |
| public/css/style.css | Colours, layout, mobile rules |
| public/assets/p1.svg to p8.svg | Placeholder product drawings |
| tests/api.test.js | Automated API and database test |
| package.json, package-lock.json | Scripts and dependency versions |
| .env.example, .gitignore | Sample settings; files Git should skip |

## API
Success returns `{data}`, failure returns `{error}`.
| Request | Input | Result |
|---|---|---|
| GET /api/products | search, category, min, max, sort (low, high, new, az) | Product list |
| GET /api/products/search | q | Matching products |
| GET /api/products/category/:category | name | Products in category |
| GET /api/products/:id | id | One product, or 404 |
| POST /api/orders | customer_name, email, phone, address, city, state, pincode, request_id, items [{id, qty}] | 201 with order; 400 invalid; 409 low stock |
| GET /api/orders/number/:orderNumber | order number | Order with items |
| GET /api/orders/:id | login session | Order with items |

## Database
`orders (1) -> (many) order_items (many) <- (1) products`
`users (1) -> (many) orders` through `orders.user_id`. Each table has an integer primary key `id`. `order_items` has foreign keys to both others and keeps a copy of the name and price, so old orders stay correct. Prices are whole rupees.

## Order processing
The cart in localStorage holds only product ids and quantities. On Place order, the server validates the form, starts a transaction, checks stock, takes prices from the database, saves the order and items, reduces stock and commits. Any failure rolls everything back. A repeated request_id does not create a second order.

## Security and limits
Parameterised queries, input validation, escaped page output, security headers, random order numbers. No login or admin page, no real payments. There is no password reset or email verification.

## Authentication
| File | Purpose |
|---|---|
| server/auth.js | Register, login, logout, current user |
| server/sessionStore.js | Keeps sessions in SQLite |
| public/login.html, signup.html, account.html | Login, sign-up and order history pages |

- users: id, full_name, username, email, password_hash, created_at. Username and email are unique, ignoring case.
- POST /api/auth/register (full_name, username, email, password, confirm): 201, 400 invalid, 409 duplicate.
- POST /api/auth/login (email, password): 200, 401 wrong details, 429 too many tries.
- POST /api/auth/logout destroys the session. GET /api/auth/me returns the user or null.
- All /api/orders requests need a login and only return that user's orders. The user id comes from the server session, never from the browser.
- Passwords are stored as bcrypt hashes (cost 12). The session cookie is HttpOnly and SameSite=Lax, and a new session is made at login.
