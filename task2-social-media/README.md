# scarlet. — mini social media platform

Profiles, posts, comments, likes and follows. **HTML/CSS/vanilla JS → Express → SQLite.**
Design: crimson + ivory editorial/collage look inspired by your reference poster.

## Prerequisites (Windows + VS Code)
1. Install Node.js LTS (18 or newer) from https://nodejs.org — check with `node -v`.
2. You do **not** install SQLite separately; the `better-sqlite3` npm package includes it.

## Run it
Open the folder in VS Code, then a terminal (Ctrl+`):
```
npm install
copy .env.example .env      (then edit .env and set SESSION_SECRET)
npm run seed        (optional: demo users mara/jo/ines, password Demo1234)
npm start
```
Open http://localhost:3000. Edit `.env` and set `SESSION_SECRET` to a long random string.

## New in this version
- **Image upload:** Create → *Choose image* (JPG/PNG/WEBP, up to 5 MB) → preview → caption → *Publish post*. Pictures are saved in the `uploads/` folder (created automatically; set by `UPLOAD_DIR` in `.env`). Back up `uploads/` together with `data/social.db`.
- **Follow system:** Follow/Unfollow on profiles and on the new **Explore** page (user cards with bio). Click *followers* / *following* on a profile to see the lists.
- **More decorative stars** across all pages.
- If you updated an old copy, run `npm install multer` once.

## Tests
```
npm test
```

## Database guide
1. **Software:** SQLite, a database stored in one file. No server to install.
2. **File location:** `data/social.db` (path set by `DB_PATH` in `.env`). Created automatically on first start.
3. **Tables:** created automatically from `server/schema.sql` (`CREATE TABLE IF NOT EXISTS`, so it is safe on every start): users, posts, comments, likes, follows.
4. **Connection:** `server/db.js` opens the file, turns on foreign keys and runs the schema; `server.js` passes it to the app.
5. **View data:** install **DB Browser for SQLite** (https://sqlitebrowser.org), choose *Open Database*, pick `data/social.db`, then *Browse Data*. Open it read-only while the server runs, and don't edit rows by hand.
6. **Sample data:** `npm run seed`, or just register and post in the app.
7. **Verify saves:** register a user → refresh the `users` table. Create a post → `posts`. Comment → `comments`. Like → `likes`. Follow → `follows`.
8. **Restart:** data stays, because it lives in the file. (Login sessions are in memory, so you must log in again after a restart.)
9. **Reset:** stop the server, then `del data\social.db*` (Windows) and start again.
10. **Don't modify manually:** `data/*.db`, `*.db-wal`, `*.db-shm`, and the files inside `uploads/`.
11. **Uploaded images:** the file lives in `uploads/`; the `posts.image_url` column stores only its path, e.g. `/uploads/3fa9....jpg`. Resetting the database does not delete `uploads/` (delete it too: `rmdir /s /q uploads`).

## Troubleshooting
- `npm` not recognized → reinstall Node.js and reopen VS Code.
- `better-sqlite3` install error → use Node LTS (18/20/22), then delete `node_modules` and run `npm install` again.
- Port in use → change `PORT` in `.env`.
- Redirected to login on every page → cookies are blocked, or the server restarted (log in again).
- Images blank → the image URL is unreachable; a placeholder is shown.
