// server/server.js
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { createServer } from "http";
import { Server } from "socket.io";

import authRoutes from "./routes/auth.js";
import groupRoutes from "./routes/group.js";
import messageRoutes from "./routes/messages.js";
import userRoutes from "./routes/user.js";
import Message from "./models/Message.js";
import auth from "./middleware/auth.js";

const app = express();
app.use(cors());
app.use(express.json());

mongoose
  .connect("mongodb://localhost:27017/chatapp")
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => console.log("❌ DB Error:", err));

app.use("/auth", authRoutes);
app.use("/group", auth, groupRoutes);
app.use("/messages", auth, messageRoutes);
app.use("/user", auth, userRoutes);

const server = createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// 🔥 store online users
let onlineUsers = new Map();

/**
 * Helper: make private room name
 */
const makeRoom = (a, b) => [a, b].sort().join("_");

io.on("connection", (socket) => {
  console.log("⚡ Socket connected:", socket.id);

  // 🔥 user comes online
  socket.on("user-online", (userId) => {
    onlineUsers.set(userId, socket.id);
    io.emit("online-users", Array.from(onlineUsers.keys()));
  });

  socket.on("joinRoom", (room) => {
    socket.join(room);
    console.log(`📌 joined ${room}`);
  });

  socket.on("leaveRoom", (room) => {
    socket.leave(room);
    console.log(`↩ left ${room}`);
  });

  socket.on("sendMessage", async (data) => {
    try {
      const {
        room,
        isPrivate,
        senderId,
        senderName,
        message,
        groupId,
        toUserId,
      } = data;

      if (isPrivate) {
        const privateRoom = makeRoom(senderId, toUserId);

        const saved = await Message.create({
          privateRoom,
          isPrivate: true,
          senderId,
          senderName,
          toUserId,
          message,
          timestamp: Date.now(),
        });

        io.to(privateRoom).emit("receiveMessage", saved);
        return;
      }

      const saved = await Message.create({
        groupId,
        isPrivate: false,
        senderId,
        senderName,
        message,
        timestamp: Date.now(),
      });

      io.to(groupId).emit("receiveMessage", saved);
    } catch (err) {
      console.error("sendMessage error:", err);
    }
  });

  socket.on("disconnect", () => {
    console.log("🔴 Socket disconnected:", socket.id);

    // remove user from online map
    for (let [uid, sid] of onlineUsers.entries()) {
      if (sid === socket.id) {
        onlineUsers.delete(uid);
      }
    }

    io.emit("online-users", Array.from(onlineUsers.keys()));
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`🚀 Server running on ${PORT}`));
