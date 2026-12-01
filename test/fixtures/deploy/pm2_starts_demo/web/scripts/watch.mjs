// Runs once an hour (pm2 cron_restart) and exits.
const env = process.env;
const need = (name) => { const v = env[name]; if (!v) process.exit(2); return v; };

const dir = need("WATCH_DIR");
console.log("watching", dir);
