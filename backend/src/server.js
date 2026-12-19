require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const practiceRoutes = require("./routes/practices");

const app = express();
const PORT = Number(process.env.PORT) || 5000;

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (allowedOrigins.length === 0) {
  console.error("FRONTEND_ORIGIN is missing. Add the exact frontend origin(s) to backend/.env.");
  process.exit(1);
}

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    // Allow command-line health checks with no Origin header.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("This website origin is not allowed by CORS."));
  }
}));
app.use(express.json({ limit: "32kb" }));
app.use("/api/", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again later." }
}));

app.get("/", (_req, res) => res.send("Playfair Lab API is running."));
app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "Playfair Lab API is working",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
  });
});
app.use("/api/practices", practiceRoutes);

app.use((error, _req, res, _next) => {
  console.error(error.message);
  if (error.message.includes("not allowed by CORS")) {
    return res.status(403).json({ success: false, message: "Frontend origin is not allowed by CORS." });
  }
  const status = error.name === "ValidationError" || error.name === "CastError" ? 400 : 500;
  res.status(status).json({
    success: false,
    message: status === 400 ? error.message : "Server error. Please try again."
  });
});

async function start() {
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is missing. Copy .env.example to .env and add your MongoDB Atlas connection string.");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log("MongoDB connected.");
  app.listen(PORT, () => console.log(`Playfair Lab API listening on port ${PORT}`));
}

start().catch((error) => {
  console.error("Could not start Playfair Lab API:", error.message);
  process.exit(1);
});
