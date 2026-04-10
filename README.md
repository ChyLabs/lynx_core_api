# lynx_core_api

The core API for Lynx Panel. Handles authentication, user management, node registration, server orchestration, and allocation management.

---

## Overview

`lynx_core_api` is the central backend consumed by the Lynx Panel frontend. It acts as the control plane between the frontend and each `lynx_agent_api` node, forwarding server lifecycle commands and serving aggregated data to authenticated clients.

Built with Express 5, TypeScript, and Prisma ORM. Supports MySQL, MariaDB, and PostgreSQL as the primary database.

---

## Requirements

| Requirement | Version |
|---|---|
| Node.js | 18+ |
| TypeScript | 5.8+ |
| Database | MySQL / MariaDB / PostgreSQL |
| Redis | Any recent version |

---

## Project Structure

```
src/
├── config/               Environment variable loader
├── db/
│   ├── prisma.ts         Prisma client instance
│   └── redis.ts          Redis client instance
├── gen/                  Key and token generators
├── lib/                  Shared helpers (response, error, token, cache, HTTP client)
├── middleware/
│   ├── auth.ts           Bearer token authentication
│   ├── apiKey.ts         API key authentication
│   ├── cors.ts           CORS configuration
│   ├── rateLimiter.ts    Rate limiting (Redis-backed)
│   ├── roleGuard.ts      Role-based access control
│   ├── securityHeaders.ts Helmet security headers
│   ├── compression.ts    Response compression
│   └── userAgent.ts      User-agent parsing
├── network/
│   ├── controllers/      Request handlers
│   └── routes/           Route definitions
├── types/                Global type declarations
└── utils/                Environment helpers and utilities
```

---

## Environment Variables

Copy `.env.dev` for local development or `.env` for production. All variables are required unless marked optional.

```env
# Server
PORT="5000"
VERSION="v1"
BASEROUTE="api"
API_BASE_URL="http://localhost:5000"
NODE_ENV="development"

# CORS — comma-separated list of allowed origins
WHITELIST="http://localhost:5173,http://localhost:3000"

# Database (MySQL / MariaDB / PostgreSQL)
DATABASE_URL="mysql://user:password@host:port/dbname"
DATABASE_HOST="localhost"
DATABASE_PORT="3306"
DATABASE_USER="root"
DATABASE_NAME="lynx_panel"
DATABASE_PASSWORD="password"

# Redis
REDIS_URL="redis://default:password@host:port"
REDIS_HOST="localhost"
REDIS_PORT="6379"
REDIS_USER="default"
REDIS_PASSWORD="password"

# Security
ENC_KEY_SECRET="hex-encoded-encryption-key"
CIPHER_KEY_SECRET="hex-encoded-cipher-key"
API_KEY_SECRET="hex-encoded-api-key-secret"
API_KEY="encrypted-api-key-value"
```

| Variable | Description |
|---|---|
| `ENC_KEY_SECRET` | AES encryption key used to encrypt/decrypt session tokens |
| `CIPHER_KEY_SECRET` | Secondary cipher key for token operations |
| `API_KEY_SECRET` | Secret used to generate and verify client API keys |
| `API_KEY` | The encrypted API key required by clients on auth routes |

---

## Development

```bash
# Install dependencies
npm install

# Generate Prisma client
npm run prisma:generate

# Push schema to database (no migration history)
npm run prisma:db-push

# Start development server (hot reload)
npm run dev
```

The dev server reads `.env.dev` and restarts automatically on file changes via `ts-node-dev`.

---

## Database Migrations

```bash
# Create and apply a migration
npm run prisma:migrate

# Open Prisma Studio (visual DB browser)
npm run prisma:studio
```

---

## Building for Production

```bash
# Compile TypeScript to build/
npm run build:production

# Run the compiled output
node ./build/src/server.js
```

The build reads `.env` for production environment variables.

---

## Authentication

Two authentication mechanisms are used depending on the route.

### Bearer Token

Required on all protected routes via the `Authorization` header:

```
Authorization: Bearer <encrypted-token>
```

Tokens are issued at login, encrypted with `ENC_KEY_SECRET` + `CIPHER_KEY_SECRET`, and decrypted by `authMiddleware` on every protected request.

### API Key

Required on auth routes (login, register, session check) via the `api-key` header:

```
api-key: <encrypted-api-key>
```

The key is validated against the decrypted value of `API_KEY` in the environment.

---

## API Reference

All routes are prefixed with `/api/v1` (configurable via `BASEROUTE` and `VERSION`).

---

### Auth — `/api/v1/auth`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/login` | API Key | Authenticate and receive a session token |
| POST | `/register` | API Key | Create a new user account |
| GET | `/session` | API Key + Bearer | Validate the current session token |

---

### Users — `/api/v1/user`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/list` | None | List all users |
| GET | `/:user_uuid` | Bearer | Get user by UUID |
| PATCH | `/update/:user_uuid` | Bearer | Update user details |

---

### Nodes — `/api/v1/node`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/list` | None | List all nodes |
| GET | `/:uuid` | None | Get node by UUID |
| GET | `/location/:location_code` | None | List nodes by location |
| POST | `/create` | None | Register a new node |
| PATCH | `/update/:uuid` | None | Update node details |
| DELETE | `/delete/:uuid` | None | Remove a node |
| PATCH | `/api-token/create/:uuid` | None | Generate a new API token for a node |

---

### Servers — `/api/v1/server`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/list` | Bearer | List all servers |
| GET | `/user/list` | Bearer | List servers owned by the authenticated user |
| GET | `/list/:node_uuid` | None | List servers on a specific node |
| GET | `/:server_uuid` | Bearer | Get server by UUID |
| POST | `/create` | Bearer | Provision a new server |
| PATCH | `/update/:node_uuid/:server_uuid` | Bearer | Update server CPU or memory |
| PATCH | `/start/:node_uuid/:server_uuid` | Bearer | Start server |
| PATCH | `/restart/:node_uuid/:server_uuid` | Bearer | Restart server |
| PATCH | `/stop/:node_uuid/:server_uuid` | Bearer | Stop server |
| DELETE | `/delete/:node_uuid/:server_uuid` | Bearer | Delete server and all data |
| GET | `/permissions/:server_uuid` | Bearer | List server permissions |
| POST | `/:server_uuid/permissions/create` | Bearer | Create a server permission |
| GET | `/:server_uuid/logs` | Bearer | Get server activity logs |

Server lifecycle routes (`start`, `stop`, `restart`, `update`, `delete`, `create`) proxy the request to the corresponding node's `lynx_agent_api` instance.

---

### Allocations — `/api/v1/allocation`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/list/:node_uuid` | None | List all allocations for a node |
| GET | `/:uuid` | None | Get allocation by UUID |
| POST | `/create` | None | Create a new IP allocation |
| PATCH | `/disconnect` | None | Disconnect allocation from its server |
| DELETE | `/delete/:uuid` | None | Delete an allocation |

---

## Middleware Stack

Every request passes through the following middleware in order:

| Middleware | Purpose |
|---|---|
| `helmet` | Sets HTTP security headers |
| `nocache` | Disables response caching |
| `cors` | Restricts origins to `WHITELIST` |
| `morgan` | HTTP request logging |
| `compression` | Gzip response compression |
| `cookieParser` | Parses cookie headers |
| `rateLimiter` | Redis-backed rate limiting per IP |
| `securityHeaders` | Additional security header hardening |
| `userAgent` | Parses and attaches user-agent data to requests |
