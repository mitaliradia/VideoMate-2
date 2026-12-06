# VideoMate

> **Connect. Chat. Learn.**  
> A full-stack language exchange platform connecting learners with native speakers through language-matched discovery, real-time messaging, on-demand translation, and 1-on-1 WebRTC video calls.

---

## Architecture & Core Backend Features

- **Authentication & Session Security**: Email/password registration and login using `bcryptjs` (10 salt rounds) and stateless JWTs stored in `httpOnly`, `sameSite: 'strict'` cookies (`7d` expiry), enforced via `protectRoute` middleware with explicit `401` handling for missing/expired/invalid tokens.
- **Language-Partner Matching Engine**: MongoDB Aggregation Pipeline (`GET /api/users`) that filters out the current user, existing friends, and non-onboarded profiles, computes a weighted `matchScore` (`2` for mutual native/learning match, `1` for single-direction match, `0` otherwise) using case-insensitive `$strcasecmp`, and strips sensitive fields (`password`, `email`) via `$project`.
- **Caching & Graceful Degradation**:
  - **Recommendations Cache** (`backend/src/lib/redis.js`): Cache-aside pattern (`recommendations:<userId>`, 5-minute TTL) invalidated when a friend request is accepted. Uses Redis when `REDIS_URL` is configured and automatically falls back to a bounded in-memory TTL `Map` (500 entries) if Redis is unavailable.
  - **Translation Cache** (`backend/src/lib/translate.js`): Bounded in-memory cache (1-hour TTL, max 1,000 items) keyed by `messageId` or SHA-256 text hash to avoid duplicate external translation API calls and reduce latency/cost.
- **Real-Time Notifications & Media**:
  - **Socket.io** (`backend/src/lib/socket.js`) pushes real-time `friend_request_received` and `friend_request_accepted` events to online users mapped by `userId`.
  - **Stream.io Chat & Video SDKs** handle 1-on-1 messaging and WebRTC video calls using server-signed user tokens (`GET /api/chat/token`).

---

## Tech Stack

- **Backend**: Node.js (ESM), Express 5, MongoDB + Mongoose, JWT, `bcryptjs`, Socket.io, Redis (`redis`), Stream Chat Server SDK, `google-translate-api-x`
- **Frontend**: React 19, Vite, TanStack Query, Zustand, React Router v7, Tailwind CSS + DaisyUI, Axios, `socket.io-client`, Stream Chat & Video React SDKs

---

## Data Model & Schema

### `User` (`backend/src/models/User.js`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `fullName` | `String` | Required |
| `email` | `String` | Required, `unique: true` |
| `password` | `String` | Required, `minlength: 6`, hashed in `pre('save')` hook via `bcryptjs` |
| `bio`, `location` | `String` | Profile metadata |
| `profilePic` | `String` | DiceBear avatar URL generated on signup |
| `nativeLanguage`, `learningLanguage` | `String` | Used by the aggregation matching pipeline |
| `isOnboarded` | `Boolean` | Default `false`; gates discovery & app access |
| `friends` | `[ObjectId]` | References `User`; updated atomically with `$addToSet` |

### `FriendRequest` (`backend/src/models/FriendRequest.js`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `sender` | `ObjectId` | Ref `User`, required |
| `recipient` | `ObjectId` | Ref `User`, required |
| `pairKey` | `String` | Required, `unique: true`, indexed; deterministic `min(sender,recipient):max(sender,recipient)` set in `pre('validate')` |
| `status` | `String` | Enum: `'pending' \| 'accepted'`, default `'pending'` |

### Data Model Design Decision & What I Would Change Now
- **What worked**: Adding a deterministic `pairKey` (`minId:maxId`) with a unique index on `FriendRequest` enforces one request per user pair at the database layer—preventing race-condition duplicates when two users send requests to each other simultaneously (handled cleanly via `11000` duplicate-key error → `409 Conflict`).
- **What I would change now**: Storing accepted friendships as an unbounded `friends: [ObjectId]` array inside `User` creates document-growth and dual-write consistency risks (`User.findByIdAndUpdate` on both users plus `FriendRequest.save` are separate writes without a multi-document transaction). In a rebuild—especially on a relational database like PostgreSQL—I would normalize friendships into a dedicated join/edges table (or single `friendships` collection with a unique `(user_a, user_b)` pair constraint and status/timestamps) wrapped in a transaction, and add a compound index on `(isOnboarded, nativeLanguage, learningLanguage)` to keep partner discovery fast at scale.

---

## API Endpoints

### Auth (`/api/auth`)
- `POST /api/auth/signup` — Register user, hash password, issue `httpOnly` JWT cookie (`201`)
- `POST /api/auth/login` — Verify credentials and issue JWT cookie (`200` / `401`)
- `POST /api/auth/logout` — Clear JWT cookie (`200`)
- `POST /api/auth/onboarding` *(Protected)* — Complete profile & sync Stream user (`200` / `400` / `404`)
- `GET /api/auth/me` *(Protected)* — Return authenticated user (`200` / `401`)

### Users & Matching (`/api/users`, Protected)
- `GET /api/users` — Get ranked language-partner recommendations (cached + aggregated)
- `GET /api/users/friends` — List accepted friends
- `POST /api/users/friend-request/:id` — Send friend request (`201` / `400` / `404` / `409`)
- `PUT /api/users/friend-request/:id/accept` — Accept incoming request, update both friend lists, invalidate cache (`200` / `403` / `404`)
- `GET /api/users/friend-requests` — Fetch incoming pending requests & accepted notifications
- `GET /api/users/outgoing-friend-requests` — Fetch outgoing pending requests

### Chat, Translation & Health
- `GET /api/chat/token` *(Protected)* — Generate Stream Chat/Video token for authenticated user (`503` if Stream keys are not set)
- `POST /api/translate/translate` *(Protected)* — Translate text to `targetLanguage` (with server-side cache)
- `GET /api/health` *(Public)* — API health check (`200 { status: "ok" }`)

---

## Local Setup

### Option 1: One-Command Full-Stack Setup (Docker Compose)
> **Requires only Docker Desktop.** No `.env` file or external API keys are needed to run the database, cache, API, and UI locally.

```bash
git clone https://github.com/mitaliradia/VideoMate-2.git
cd VideoMate-2
docker compose up --build
```

Once running:
- **Frontend UI**: `http://localhost:3000`
- **Backend API**: `http://localhost:5000` (`http://localhost:5000/api/health`)
- **MongoDB**: `localhost:27019` (container port `27017`)
- **Redis**: `localhost:6380` (container port `6379`)

#### Demo Account (Auto-Seeded on Startup)
On startup, the backend automatically seeds 6 onboarded language-exchange partners, 1 accepted friendship, and 1 pending friend request (idempotent). You can sign up as a new user or log in immediately with:
- **Email**: `demo@videomate.dev`
- **Password**: `password123`

| Feature | Works without `.env`? | Notes |
|---|---|---|
| Signup, Login, JWT Cookies, Onboarding | Yes | Persisted in MongoDB |
| Language-Partner Matching & Redis Cache | Yes | MongoDB Aggregation + Redis cache-aside |
| Friend Requests & Real-Time Socket.io Alerts | Yes | Open two browser tabs/users to test live |
| Message Translation (`/translation-demo`) | Yes | Cached server-side (`1-hr` TTL) |
| Live Stream Chat & WebRTC Video Calls | Optional | Copy `.env.example` to `.env` and add Stream keys |

#### Quick API & Auth Smoke Test
```bash
# 1. Health check -> 200 {"status":"ok"}
curl -i http://localhost:5000/api/health

# 2. Protected route without JWT cookie -> 401 Unauthorized
curl -i http://localhost:5000/api/users

# 3. Sign up (saves httpOnly cookie) & access protected /me -> 201, then 200
curl -i -c cookies.txt -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Test User","email":"test@example.com","password":"password123"}'
curl -i -b cookies.txt http://localhost:5000/api/auth/me
```

To stop containers (add `-v` to wipe the MongoDB volume):
```bash
docker compose down
```

### Option 2: Manual Local Setup

#### Prerequisites
- Node.js 18+
- MongoDB (local or MongoDB Atlas)
- Stream.io account (API Key & Secret)
- Redis *(optional — falls back to in-memory cache if `REDIS_URL` is omitted)*

#### 1. Configure Environment Variables

**`backend/.env`**
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/videomate_db
JWT_SECRET_KEY=your-super-secret-jwt-key
STREAM_API_KEY=your-stream-api-key
STREAM_API_SECRET=your-stream-api-secret
# Optional:
REDIS_URL=redis://localhost:6379
NODE_ENV=development
```

**`frontend/.env`**
```env
VITE_API_URL=http://localhost:5000
VITE_STREAM_API_KEY=your-stream-api-key
```

#### 2. Run Backend & Frontend

```bash
# Backend API (runs on http://localhost:5000)
cd backend && npm install && npm run dev

# Frontend (runs on http://localhost:5173)
cd frontend && npm install && npm run dev
```
