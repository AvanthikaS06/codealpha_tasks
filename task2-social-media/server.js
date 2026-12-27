require('dotenv').config();
const open = require('./server/db');
const createApp = require('./server/app');
const db = open(process.env.DB_PATH || './data/social.db');
const port = process.env.PORT || 3000;
createApp(db, { uploadDir: process.env.UPLOAD_DIR || './uploads' }).listen(port, () => console.log(`Scarlet running at http://localhost:${port}`));
