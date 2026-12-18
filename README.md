# Bank Transaction System

A backend-focused transaction management system built with **Node.js, Express.js, and MongoDB**. It provides user authentication, account management, balance tracking, and transaction processing using a ledger-based architecture.

## Features

- **User Authentication** – Secure registration and login using JWT and password hashing with bcrypt.
- **Token Management** – Authentication through Bearer tokens or HTTP-only cookies, with token blacklist support.
- **Account Management** – Create and manage user accounts.
- **Balance Tracking** – Calculate account balances using credit and debit ledger entries.
- **Transaction Processing** – Transfer funds between accounts.
- **Transaction Validation** – Validate account ownership, account status, transaction amounts, and prevent self-transfers.
- **Idempotency** – Prevent duplicate transaction processing using idempotency keys.
- **Ledger System** – Maintain separate debit and credit records for transactions.
- **System User Support** – Dedicated authentication middleware for system-user operations.
- **Development Funding** – Development-only endpoint for adding test funds.

## Tech Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | Backend framework |
| MongoDB | Database |
| Mongoose | ODM |
| JWT | Authentication |
| bcryptjs | Password hashing |
| Nodemailer | Email service |
| Insomnia | API testing |

## Project Structure

```text
bank-transaction-system/
│
├── src/
│   ├── config/
│   │   └── db.js
│   │
│   ├── controllers/
│   │   ├── account.controller.js
│   │   ├── auth.controller.js
│   │   └── transaction.controller.js
│   │
│   ├── middleware/
│   │   └── auth.middleware.js
│   │
│   ├── models/
│   │   ├── account.model.js
│   │   ├── blackList.model.js
│   │   ├── ledger.model.js
│   │   ├── transaction.model.js
│   │   └── user.model.js
│   │
│   ├── routes/
│   │   ├── account.routes.js
│   │   ├── auth.routes.js
│   │   └── transaction.routes.js
│   │
│   ├── services/
│   │   └── email.service.js
│   │
│   └── app.js
│
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── server.js
└── README.md
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Yuvrajjodha01/bank-transaction-system.git
```

### 2. Navigate into the
