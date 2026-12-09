#!/usr/bin/env node
import pg from "pg";
import Redis from "ioredis";
import Stripe from "stripe";
import OpenAI from "openai";
import axios from "axios";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { MongoClient } from "mongodb";
import nodemailer from "nodemailer";
import sgMail from "@sendgrid/mail";
import ledger from "acme-ledger";
import notify from "acme-notify";
import audit from "acme-audit";
import quota from "acme-quota";

async function main() {
  const db = new pg.Client();
  await db.query("SELECT id FROM accounts");
  const cache = new Redis();
  await cache.get("last-run");
  const stripe = new Stripe(process.env.STRIPE_KEY);
  await stripe.charges.list();
  const ai = new OpenAI();
  await ai.chat.completions.create({ model: "m", messages: [] });
  await axios.get("https://status.example.com/ping");
  const s3 = new S3Client({});
  await s3.send(new PutObjectCommand({ Bucket: "b", Key: "k" }));
  const mongo = new MongoClient("mongodb://localhost");
  await mongo.db("x").collection("y").findOne({});
  const mail = nodemailer.createTransport({});
  await mail.sendMail({ to: "ops@example.com" });
  await sgMail.send({ to: "ops@example.com" });
  await ledger.post({ amount: 1 });
  await notify.page({ team: "ops" });
  await audit.record({ event: "run" });
  await quota.take({ units: 1 });
}
main();
