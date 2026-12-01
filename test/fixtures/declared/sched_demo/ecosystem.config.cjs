module.exports = {
  apps: [
    {
      name: "dash",
      script: "dashboard/serve.py",
      interpreter: "python3",
      cron_restart: "0 4 * * *",
    },
  ],
};
