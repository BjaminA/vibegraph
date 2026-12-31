import { createTransport } from "nodemailer";

const transport = createTransport(process.env.SMTP_URL ?? "smtp://localhost:1025");

export async function email(to: string, subject: string, text: string): Promise<void> {
  await transport.sendMail({ from: "parcels@example.org", to, subject, text });
}
