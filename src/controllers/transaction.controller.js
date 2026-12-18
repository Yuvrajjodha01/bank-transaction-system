const transactionModel = require("../models/transaction.model")
const ledgerModel = require("../models/ledger.model")
const accountModel = require("../models/account.model")
const emailService = require("../services/email.service")
const mongoose = require("mongoose")

/**
 * - Create a new transaction
 * THE 10-STEP TRANSFER FLOW:
     * 1. Validate request
     * 2. Validate idempotency key
     * 3. Check account status
     * 4. Derive sender balance from ledger
     * 5. Create transaction (PENDING)
     * 6. Create DEBIT ledger entry
     * 7. Create CREDIT ledger entry
     * 8. Mark transaction COMPLETED
     * 9. Commit MongoDB session
     * 10. Send email notification
 */

async function createTransaction(req, res) {

    /**
     * 1. Validate request
     */
    const { fromAccount, toAccount, amount, idempotencyKey } = req.body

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

    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return res.status(400).json({
        message: "Amount must be greater than zero"
    });
}

    // Prevent transferring money to the same account
    if (fromAccount === toAccount) {
        return res.status(400).json({
            message: "Cannot transfer money to the same account"
        })
    }

    // Validate transaction amount
    const transactionAmount = Number(amount);

    if (!Number.isFinite(transactionAmount) || transactionAmount <= 0) {
        return res.status(400).json({
            message: "Amount must be greater than zero"
        });
    }

    const fromUserAccount = await accountModel.findOne({
        _id: fromAccount,
    })

    const toUserAccount = await accountModel.findOne({
        _id: toAccount,
    })

    if (!fromUserAccount || !toUserAccount) {
        return res.status(400).json({
            message: "Invalid fromAccount or toAccount"
        })
    }

    /**
     * 2. Validate idempotency key
     */

    const isTransactionAlreadyExists = await transactionModel.findOne({
        idempotencyKey: idempotencyKey
    })

    if (isTransactionAlreadyExists) {
        if (isTransactionAlreadyExists.status === "COMPLETED") {
            return res.status(200).json({
                message: "Transaction already processed",
                transaction: isTransactionAlreadyExists
            })

        }

        if (isTransactionAlreadyExists.status === "PENDING") {
            return res.status(200).json({
                message: "Transaction is still processing",
            })
        }

        if (isTransactionAlreadyExists.status === "FAILED") {
            return res.status(500).json({
                message: "Transaction processing failed, please retry"
            })
        }

        if (isTransactionAlreadyExists.status === "REVERSED") {
            return res.status(500).json({
                message: "Transaction was reversed, please retry"
            })
        }
    }

    /**
     * 3. Check account status
     */

    if (fromUserAccount.status !== "ACTIVE" || toUserAccount.status !== "ACTIVE") {
        return res.status(400).json({
            message: "Both fromAccount and toAccount must be ACTIVE to process transaction"
        })
    }

    /**
     * 4. Derive sender balance from ledger
     */
    const balance = await fromUserAccount.getBalance()

    if (balance < amount) {
        return res.status(400).json({
            message: `Insufficient balance. Current balance is ${balance}. Requested amount is ${amount}`
        })
    }

    let transaction;
    try {


        /**
         * 5. Create transaction (PENDING)
         */
        const session = await mongoose.startSession()
        session.startTransaction()

        transaction = (await transactionModel.create([ {
            fromAccount,
            toAccount,
            amount,
            idempotencyKey,
            status: "PENDING"
        } ], { session }))[ 0 ]

        const debitLedgerEntry = await ledgerModel.create([ {
            account: fromAccount,
            amount: amount,
            transaction: transaction._id,
            type: "DEBIT"
        } ], { session })

        await (() => {
            return new Promise((resolve) => setTimeout(resolve, 15 * 1000));
        })()

        const creditLedgerEntry = await ledgerModel.create([ {
            account: toAccount,
            amount: amount,
            transaction: transaction._id,
            type: "CREDIT"
        } ], { session })

        await transactionModel.findOneAndUpdate(
            { _id: transaction._id },
            { status: "COMPLETED" },
            { session }
        )


        await session.commitTransaction()
        session.endSession()
    } catch (error) {

        return res.status(400).json({
            message: "Transaction is Pending due to some issue, please retry after sometime",
        })

    }
    /**
     * 10. Send email notification
     */
    await emailService.sendTransactionEmail(req.user.email, req.user.name, amount, toAccount)

    return res.status(201).json({
        message: "Transaction completed successfully",
        transaction: transaction
    })

}

async function createInitialFundsTransaction(req, res) {
    const { toAccount, amount, idempotencyKey } = req.body

    if (!toAccount || !amount || !idempotencyKey) {
        return res.status(400).json({
            message: "toAccount, amount and idempotencyKey are required"
        })
    }

    const toUserAccount = await accountModel.findOne({
        _id: toAccount,
    })

    if (!toUserAccount) {
        return res.status(400).json({
            message: "Invalid toAccount"
        })
    }

    const fromUserAccount = await accountModel.findOne({
        user: req.user._id
    })

    if (!fromUserAccount) {
        return res.status(400).json({
            message: "System user account not found"
        })
    }


    const session = await mongoose.startSession()
    session.startTransaction()

    const transaction = new transactionModel({
        fromAccount: fromUserAccount._id,
        toAccount,
        amount,
        idempotencyKey,
        status: "PENDING"
    })

    const debitLedgerEntry = await ledgerModel.create([ {
        account: fromUserAccount._id,
        amount: amount,
        transaction: transaction._id,
        type: "DEBIT"
    } ], { session })

    const creditLedgerEntry = await ledgerModel.create([ {
        account: toAccount,
        amount: amount,
        transaction: transaction._id,
        type: "CREDIT"
    } ], { session })

    transaction.status = "COMPLETED"
    await transaction.save({ session })

    await session.commitTransaction()
    session.endSession()

    return res.status(201).json({
        message: "Initial funds transaction completed successfully",
        transaction: transaction
    })


}


async function createDevelopmentFunds(req, res) {
    if (process.env.NODE_ENV !== "development") {
        return res.status(403).json({
            message: "Development funding is disabled"
        });
    }

    const { accountId, amount, idempotencyKey } = req.body || {};

    if (!accountId || !amount || !idempotencyKey) {
        return res.status(400).json({
            message: "accountId, amount and idempotencyKey are required"
        });
    }

    const numericAmount = Number(amount);

    if (!mongoose.isValidObjectId(accountId) ||
        !Number.isFinite(numericAmount) ||
        numericAmount <= 0 ||
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()) {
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

    const existingTransaction = await transactionModel.findOne({
        idempotencyKey: idempotencyKey.trim()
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
            const [newTransaction] = await transactionModel.create([{
                fromAccount: account._id,
                toAccount: account._id,
                amount: numericAmount,
                idempotencyKey: idempotencyKey.trim(),
                status: "COMPLETED"
            }], { session });

            transaction = newTransaction;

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
}