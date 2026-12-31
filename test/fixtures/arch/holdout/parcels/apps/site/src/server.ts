import express from "express";
import { claimRoutes } from "./claims";
import { deliveryRoutes } from "./delivery-options";
import { trackRoutes } from "./track";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(trackRoutes);
app.use(deliveryRoutes);
app.use(claimRoutes);

app.listen(Number(process.env.PORT ?? 7002));
