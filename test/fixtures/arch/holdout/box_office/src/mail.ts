import { createTransport } from "nodemailer";
import { settings } from "./settings";

const transport = createTransport(settings.smtpUrl);

export async function sendMail(to: string, subject: string, lines: string[]): Promise<void> {
  await transport.sendMail({ from: "tickets@example.org", to, subject, text: lines.join("\n") });
}
