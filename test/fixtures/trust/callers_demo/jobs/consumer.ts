// A queue consumer: whoever can publish to the queue wrote the message.
import amqp from "amqplib";
import { execSync } from "node:child_process";

export async function start() {
  const conn = await amqp.connect("amqp://localhost");
  const channel = await conn.createChannel();
  await channel.consume("resize", (msg) => {
    execSync("resize " + msg.content.toString());
  });
}
