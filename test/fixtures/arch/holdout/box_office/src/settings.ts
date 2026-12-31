export const settings = {
  port: Number(process.env.PORT ?? 3000),
  databaseFile: process.env.DATABASE_FILE ?? "box-office.db",
  cardUrl: process.env.CARD_URL ?? "http://localhost:4010",
  smtpUrl: process.env.SMTP_URL ?? "smtp://localhost:1025",
  staffPin: process.env.STAFF_PIN ?? "",
};
