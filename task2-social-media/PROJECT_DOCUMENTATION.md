# Project documentation

## 1. Overview
Scarlet lets people register, post images with captions, comment, like and follow. The browser (HTML/CSS/JS) calls REST endpoints under `/api` with `fetch()`; Express validates the request, reads the session cookie, and runs parameterized SQL on SQLite; JSON goes back and the page redraws. Chosen because it is the course stack, needs no database server, and has few moving parts.

## 2–3. Structure and files
| Path | Purpose |
|---|---|
| `server.js` | Loads `.env`, opens the DB, starts Express |
| `server/db.js` | Opens SQLite, enables foreign keys, runs `schema.sql` |
| `server/schema.sql` | Five tables, constraints, indexes |
| `server/app.js` | Security headers, sessions, **all API routes** (auth, users, posts, comments, likes, follows), error handler, static serving |
| `server/seed.js` | Optional demo data |
| `public/*.html` | Landing, login, register, home, **explore**, profile, post detail (each is a small shell with `data-page`) |
| `public/css/style.css` | Whole design: palette, grain, stars, collage grid, responsive rules |
| `public/js/app.js` | API helper, navigation, forms, rendering, click handling for every page |
| `uploads/` | Uploaded post images (auto-created, not in Git) |
| `tests/api.test.js` | Automated backend tests |
| `.env.example`, `.gitignore`, `package.json` | Config, ignored files, scripts |

## 6. API (JSON; all except register/login need a logged-in session → else 401)
| Method + URL | Purpose / body |
|---|---|
| POST `/api/auth/register` | `{username,email,password,confirm_password}` → 201 user |
| POST `/api/auth/login` | `{username (or email),password}` |
| POST `/api/auth/logout` · GET `/api/auth/me` | end session · current user |
| GET `/api/users?q=` | search people (never includes yourself) |
| GET `/api/users/:id` | profile + counts + `is_following` |
| PUT `/api/users/:id` | own profile only: `{display_name,bio,profile_picture}` (403 otherwise) |
| GET `/api/users/:id/posts` · `/followers` · `/following` | lists |
| GET `/api/users/:id/follow-status` | `{is_following, follower_count}` for the logged-in user |
| POST / DELETE `/api/users/:id/follow` | follow (400 self, 409 duplicate) / unfollow |
| GET / POST `/api/posts` | feed newest-first / **multipart/form-data** with fields `image` (file) and `caption` |
| GET / DELETE `/api/posts/:id` | detail / delete own (cascades comments, likes) |
| GET / POST `/api/posts/:id/comments` | list / `{content}` |
| DELETE `/api/comments/:id` | own comments only |
| POST / DELETE `/api/posts/:id/like` | like (409 duplicate) / unlike |

## 7. Database
`users(id, username UNIQUE, email UNIQUE, password_hash, display_name, bio, profile_picture, created_at)`; `posts`, `comments`, `likes`, `follows` each reference users/posts with `ON DELETE CASCADE`. `likes` is UNIQUE(post_id,user_id); `follows` is UNIQUE(follower_id,following_id) with `CHECK(follower_id<>following_id)`. Counts are computed with `COUNT(*)` subqueries, never stored.
```
users 1─∞ posts 1─∞ comments        users 1─∞ comments
users ∞─∞ posts (likes)             users ∞─∞ users (follows)
```

## 8. How features flow
Click → handler in `app.js` → `api()` → route in `app.js` → SQL → JSON → DOM update. Example, like: button → `POST /api/posts/5/like` → `INSERT OR IGNORE` into `likes` → returns `{liked,like_count}` → button updates in place.

## 9. Security
bcrypt hashes (`bcryptjs`, cost 10); server-side sessions with an HttpOnly, SameSite=Lax cookie (`Secure` in production), session ID regenerated at login; identity always from the session, never from the request; ownership checks on edit/delete; `?` parameters in all SQL; input validation; output escaped in the browser (`esc()`); CSP and other headers; secrets in `.env`.

## 10. Image upload (how it works)
1. In the Create dialog (`public/js/app.js`) a hidden `<input type=file accept="image/*">` is opened by the *Choose image* button. The browser shows a **temporary preview** (`URL.createObjectURL`); nothing is saved yet. *Remove* / *Choose another* just swap the preview.
2. *Publish post* sends a `FormData` (file + caption) to `POST /api/posts`.
3. **Multer** (in `server/app.js`) reads the multipart body, allows only JPG/PNG/WEBP, limits size to 5 MB, and saves the file in `uploads/` under a random name (`crypto.randomBytes`) so user filenames are never trusted.
4. The server then checks the first bytes of the file (a real JPG/PNG/WEBP signature). A fake image, missing caption or invalid input deletes the file and returns an error.
5. Only the path (`/uploads/<random>.jpg`) is stored in `posts.image_url`. `express.static` serves `/uploads`, so images survive refreshes, logouts and restarts. Deleting a post also deletes its file.

## 11. Follow system (how it works)
Table `follows(follower_id, following_id)` with UNIQUE(pair) and CHECK(follower_id <> following_id). The follower is always the logged-in user from the session. Counts are computed live: followers = rows where `following_id` = the user; following = rows where `follower_id` = the user. Buttons in `app.js` call POST/DELETE `/api/users/:id/follow`, the response gives the new state, and the profile header is reloaded so both counts update. Explore (`explore.html`) shows user cards (picture, name, username, bio, Follow button).

## 12. Decorative stars
`.star` in `style.css` is a four-point star drawn as an SVG with a small turbulence filter for a hand-drawn edge (`.star.o` = outline version). Stars sit in a `.deco` layer with `pointer-events:none` behind page content; below 900px only the small stars in the bottom margin remain, so they never touch text or buttons.
