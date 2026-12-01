import type { Request, Response, NextFunction } from "express";

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (req.headers.authorization !== `Bearer ${process.env.API_SECRET}`) return res.status(401).end();
  next();
}

export function checkCaller(req: Request): boolean {
  return req.headers["x-caller"] === process.env.CALLER_ID;
}
