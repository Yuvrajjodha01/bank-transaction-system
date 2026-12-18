
const transactionModel = require("../models/transaction.model");
const ledgerModel = require("../models/ledger.model");
const accountModel = require("../models/account.model");
const emailService = require("../services/email.service");
const mongoose = require("mongoose");

/**
 * Create a new transaction
 */
async function createTransaction(req, res) {
    const { fromAccount, toAccount, amount, idempotencyKey } = req.body;

    // 1. Validate request
    if (
        !fromAccount ||
        !toAccount ||
        amount === undefined ||
        amount === null ||
        !idempotencyKey
    ) {
        return res.status(400).json({
            message: "FromAccount, toAccount, amount and idempotencyKey are required"
        });
    }

    const transactionAmount = Number(amount);

    if (!Number.isFinite(transactionAmount) || transactionAmount <= 0) {
        return res.status(400).json({
            message: "Amount must be greater than zero"
        });
    }

    if (
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()
    ) {
        return res.status(400).json({
            message: "Invalid idempotencyKey"
        });
    }

    if (fromAccount === toAccount) {
        return res.status(400).json({
            message: "Cannot transfer money to the same account"
        });
    }

    if (
        !mongoose.isValidObjectId(fromAccount) ||
        !mongoose.isValidObjectId(toAccount)
    ) {
        return res.status(400).json({
            message: "Invalid fromAccount or toAccount"
        });
    }

    // 2. Check sender ownership
    const fromUserAccount = await accountModel.findOne({
        _id: fromAccount,
        user: req.user._id
    });

    const toUserAccount = await accountModel.findOne({
        _id: toAccount
    });

    if (!fromUserAccount || !toUserAccount) {
        return res.status(400).json({
            message: "Invalid fromAccount or toAccount"
        });
    }

    // 3. Check idempotency key
    const normalizedKey = idempotencyKey.trim();

    const existingTransaction = await transactionModel.findOne({
        idempotencyKey: normalizedKey
    });

    if (existingTransaction) {
        if (existingTransaction.status === "COMPLETED") {
            return res.status(200).json({
                message: "Transaction already processed",
                transaction: existingTransaction
            });
        }

        if (existingTransaction.status === "PENDING") {
            return res.status(200).json({
                message: "Transaction is still processing"
            });
        }

        if (existingTransaction.status === "FAILED") {
            return res.status(500).json({
                message: "Transaction processing failed, please retry"
            });
        }

        if (existingTransaction.status === "REVERSED") {
            return res.status(500).json({
                message: "Transaction was reversed, please retry"
            });
        }
    }

    // 4. Check account status
    if (
        fromUserAccount.status !== "ACTIVE" ||
        toUserAccount.status !== "ACTIVE"
    ) {
        return res.status(400).json({
            message: "Both fromAccount and toAccount must be ACTIVE to process transaction"
        });
    }

    // 5. Check sender balance
    const balance = await fromUserAccount.getBalance();

    if (balance < transactionAmount) {
        return res.status(400).json({
            message: `Insufficient balance. Current balance is ${balance}. Requested amount is ${transactionAmount}`
        });
    }

    let transaction;
    const session = await mongoose.startSession();

    try {
        session.startTransaction();

        // 6. Create transaction
        [transaction] = await transactionModel.create([{
            fromAccount,
            toAccount,
            amount: transactionAmount,
            idempotencyKey: normalizedKey,
            status: "PENDING"
        }], { session });

        // 7. Create debit ledger entry
        await ledgerModel.create([{
            account: fromAccount,
            amount: transactionAmount,
            transaction: transaction._id,
            type: "DEBIT"
        }], { session });

        // 8. Create credit ledger entry
        await ledgerModel.create([{
            account: toAccount,
            amount: transactionAmount,
            transaction: transaction._id,
            type: "CREDIT"
        }], { session });

        // 9. Mark transaction completed
        transaction.status = "COMPLETED";
        await transaction.save({ session });

        await session.commitTransaction();

    } catch (error) {
        await session.abortTransaction();

        console.error("Transaction error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                message: "This idempotency key has already been used"
            });
        }

        return res.status(500).json({
            message: "Transaction processing failed"
        });

    } finally {
        await session.endSession();
    }

    // 10. Send email notification
    try {
        await emailService.sendTransactionEmail(
            req.user.email,
            req.user.name,
            transactionAmount,
            toAccount
        );
    } catch (emailError) {
        console.error("Transaction email failed:", emailError);
    }

    return res.status(201).json({
        message: "Transaction completed successfully",
        transaction
    });
}


/**
 * Create initial funds transaction
 * System-user protected route
 */
async function createInitialFundsTransaction(req, res) {
    const { toAccount, amount, idempotencyKey } = req.body;

    if (
        !toAccount ||
        amount === undefined ||
        amount === null ||
        !idempotencyKey
    ) {
        return res.status(400).json({
            message: "toAccount, amount and idempotencyKey are required"
        });
    }

    const numericAmount = Number(amount);

    if (
        !Number.isFinite(numericAmount) ||
        numericAmount <= 0 ||
        !mongoose.isValidObjectId(toAccount) ||
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()
    ) {
        return res.status(400).json({
            message: "Invalid toAccount, amount or idempotencyKey"
        });
    }

    const toUserAccount = await accountModel.findOne({
        _id: toAccount
    });

    if (!toUserAccount) {
        return res.status(400).json({
            message: "Invalid toAccount"
        });
    }

    const fromUserAccount = await accountModel.findOne({
        user: req.user._id
    });

    if (!fromUserAccount) {
        return res.status(400).json({
            message: "System user account not found"
        });
    }

    const normalizedKey = idempotencyKey.trim();

    const existingTransaction = await transactionModel.findOne({
        idempotencyKey: normalizedKey
    });

    if (existingTransaction) {
        return res.status(409).json({
            message: "Idempotency key has already been used"
        });
    }

    const session = await mongoose.startSession();

    try {
        let transaction;

        await session.withTransaction(async () => {
            [transaction] = await transactionModel.create([{
                fromAccount: fromUserAccount._id,
                toAccount,
                amount: numericAmount,
                idempotencyKey: normalizedKey,
                status: "COMPLETED"
            }], { session });

            await ledgerModel.create([{
                account: fromUserAccount._id,
                amount: numericAmount,
                transaction: transaction._id,
                type: "DEBIT"
            }], { session });

            await ledgerModel.create([{
                account: toAccount,
                amount: numericAmount,
                transaction: transaction._id,
                type: "CREDIT"
            }], { session });
        });

        return res.status(201).json({
            message: "Initial funds transaction completed successfully",
            transaction
        });

    } catch (error) {
        console.error("Initial funds transaction error:", error);

        return res.status(500).json({
            message: "Initial funds transaction failed"
        });

    } finally {
        await session.endSession();
    }
}


/**
 * Development-only funding route
 */
async function createDevelopmentFunds(req, res) {
    if (process.env.NODE_ENV !== "development") {
        return res.status(403).json({
            message: "Development funding is disabled"
        });
    }

    const { accountId, amount, idempotencyKey } = req.body || {};

    if (
        !accountId ||
        amount === undefined ||
        amount === null ||
        !idempotencyKey
    ) {
        return res.status(400).json({
            message: "accountId, amount and idempotencyKey are required"
        });
    }

    const numericAmount = Number(amount);

    if (
        !mongoose.isValidObjectId(accountId) ||
        !Number.isFinite(numericAmount) ||
        numericAmount <= 0 ||
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()
    ) {
        return res.status(400).json({
            message: "Invalid accountId, amount or idempotencyKey"
        });
    }

    const account = await accountModel.findOne({
        _id: accountId,
        user: req.user._id
    });

    if (!account) {
        return res.status(404).json({
            message: "Your account was not found"
        });
    }

    if (account.status !== "ACTIVE") {
        return res.status(400).json({
            message: "Account must be ACTIVE"
        });
    }

    const normalizedKey = idempotencyKey.trim();

    const existingTransaction = await transactionModel.findOne({
        idempotencyKey: normalizedKey
    });

    if (existingTransaction) {
        if (
            existingTransaction.toAccount.toString() === accountId &&
            existingTransaction.amount === numericAmount
        ) {
            return res.status(200).json({
                message: "Funding transaction already processed",
                transaction: existingTransaction
            });
        }

        return res.status(409).json({
            message: "Idempotency key has already been used"
        });
    }

    const session = await mongoose.startSession();

    try {
        let transaction;

        await session.withTransaction(async () => {
            [transaction] = await transactionModel.create([{
                fromAccount: account._id,
                toAccount: account._id,
                amount: numericAmount,
                idempotencyKey: normalizedKey,
                status: "COMPLETED"
            }], { session });

            await ledgerModel.create([{
                account: account._id,
                amount: numericAmount,
                transaction: transaction._id,
                type: "CREDIT"
            }], { session });
        });

        const balance = await account.getBalance();

        return res.status(201).json({
            message: "Development funds added successfully",
            transaction,
            balance
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "This idempotency key has already been used"
            });
        }

        console.error("Development funding error:", error);

        return res.status(500).json({
            message: "Unable to add development funds"
        });

    } finally {
        await session.endSession();
    }
}


module.exports = {
    createTransaction,
    createInitialFundsTransaction,
    createDevelopmentFunds
};
