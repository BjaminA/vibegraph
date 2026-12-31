import express from "express";
import { damageRoutes } from "./damage";
import { loadingRoutes } from "./loading";
import { scanRoutes } from "./scans";

const app = express();
app.use(express.json());
app.use(scanRoutes);
app.use(loadingRoutes);
app.use(damageRoutes);

app.listen(Number(process.env.PORT ?? 7001));
