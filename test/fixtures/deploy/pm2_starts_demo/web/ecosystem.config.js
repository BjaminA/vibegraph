// pm2's default file: the web server only. Keep it to one app: reloading this
// file without --only once restarted every app it listed.
module.exports = {
  apps: [
    { name: "web", script: "server.js", env: { PORT: "3000" } },
  ],
};
