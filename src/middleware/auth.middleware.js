
const userModel = require("../models/user.model");
const jwt = require("jsonwebtoken");
const tokenBlackListModel = require("../models/blackList.model");

// Extract token from request
function getToken(req) {
    const bearerToken = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.split(" ")[1]
        : null;

    return bearerToken || req.cookies?.token;
}

// Verify JWT configuration
function verifyJwtConfiguration() {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured");
    }
}

// Authentication middleware
async function authMiddleware(req, res, next) {
    try {
        const token = getToken(req);

        if (!token) {
            return res.status(401).json({
                message: "Unauthorized access, token is missing"
            });
        }

        verifyJwtConfiguration();

        // Check blacklist
        const isBlacklisted = await tokenBlackListModel.findOne({ token });

        if (isBlacklisted) {
            return res.status(401).json({
                message: "Unauthorized access, token is invalid"
            });
        }

        // Verify JWT
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Find user
        const user = await userModel.findById(decoded.userId);

        if (!user) {
            return res.status(401).json({
                message: "Unauthorized access, user not found"
            });
        }

        req.user = user;

        return next();

    } catch (err) {
        console.error("AUTH ERROR:", err.message);

        return res.status(401).json({
            message: "Unauthorized access, token is invalid"
        });
    }
}


// System user authentication middleware
async function authSystemUserMiddleware(req, res, next) {
    try {
        const token = getToken(req);

        if (!token) {
            return res.status(401).json({
                message: "Unauthorized access, token is missing"
            });
        }

        verifyJwtConfiguration();

        // Check blacklist
        const isBlacklisted = await tokenBlackListModel.findOne({ token });

        if (isBlacklisted) {
            return res.status(401).json({
                message: "Unauthorized access, token is invalid"
            });
        }

        // Verify JWT
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Find user and retrieve systemUser field
        const user = await userModel
            .findById(decoded.userId)
            .select("+systemUser");

        if (!user) {
            return res.status(401).json({
                message: "Unauthorized access, user not found"
            });
        }

        if (!user.systemUser) {
            return res.status(403).json({
                message: "Forbidden access, not a system user"
            });
        }

        req.user = user;

        return next();

    } catch (err) {
        console.error("SYSTEM AUTH ERROR:", err.message);

        return res.status(401).json({
            message: "Unauthorized access, token is invalid"
        });
    }
}


module.exports = {
    authMiddleware,
    authSystemUserMiddleware
};
