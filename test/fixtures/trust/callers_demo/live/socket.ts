// A WebSocket server: any peer that opens a socket writes its messages.
import { WebSocketServer } from "ws";
import { exec } from "node:child_process";

const wss = new WebSocketServer({ port: 8081 });

wss.on("connection", (socket) => {
  socket.on("message", (data) => {
    exec(`convert ${String(data)} out.png`);
  });
});
