
const express = require("express");
const cookieParser = require("cookie-parser");

const app = express();

// Global middleware
app.use(express.json());
app.use(cookieParser());

// Routes
const authRouter = require("./routes/auth.routes");
const accountRouter = require("./routes/account.routes");
const transactionRoutes = require("./routes/transaction.routes");

// Health check
app.get("/", (req, res) => {
    res.status(200).json({
        message: "Ledger Service is up and running"
    });
});

// API routes
app.use("/api/auth", authRouter);
app.use("/api/accounts", accountRouter);
app.use("/api/transactions", transactionRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        message: "Route not found"
    });
});

module.exports = app;
