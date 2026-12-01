// The scheduled jobs, in a file of their own (see ecosystem.config.js).
module.exports = {
  apps: [
    {
      name: "jobs-watch",
      script: "scripts/watch.mjs",
      cron_restart: "7 * * * *",
      autorestart: false,
      env: { WATCH_DIR: "/srv/watch" },
    },
  ],
};
