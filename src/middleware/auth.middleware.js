const userModel = require("../models/user.model");
const jwt = require("jsonwebtoken");
const tokenBlackListModel = require("../models/blackList.model");

// Authentication middleware
async function authMiddleware(req, res, next) {
    try {
        // Prefer the Bearer token when testing through Insomnia.
        // Fall back to the cookie if no Bearer token is provided.
        const bearerToken = req.headers.authorization?.startsWith("Bearer ")
            ? req.headers.authorization.split(" ")[1]
            : null;

        const token = bearerToken || req.cookies?.token;

        if (!token) {
            return res.status(401).json({
                message: "Unauthorized access, token is missing"
            });
        }

        // Check whether the token has been blacklisted
        const isBlacklisted = await tokenBlackListModel.findOne({ token });

        if (isBlacklisted) {
            return res.status(401).json({
                message: "Unauthorized access, token is invalid"
            });
        }

        // Diagnostic logs (do not log the actual token)
        console.log("SERVER TIME:", new Date().toISOString());

        const decodedToken = jwt.decode(token);

        console.log(
            "TOKEN EXPIRY:",
            decodedToken?.exp
                ? new Date(decodedToken.exp * 1000).toISOString()
                : "Invalid token"
        );

        // Verify JWT
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        console.log("JWT decoded successfully");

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
        const bearerToken = req.headers.authorization?.startsWith("Bearer ")
            ? req.headers.authorization.split(" ")[1]
            : null;

        const token = bearerToken || req.cookies?.token;

        if (!token) {
            return res.status(401).json({
                message: "Unauthorized access, token is missing"
            });
        }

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
