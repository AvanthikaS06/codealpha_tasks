try { process.loadEnvFile(); } catch {}
const { createApp } = require('./server/app');
const port = process.env.PORT || 3000;
createApp(process.env.DB_PATH || 'store.db').listen(port, () => console.log(`Open http://localhost:${port}`));
