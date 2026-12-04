import { createClient } from 'redis';

const DEFAULT_TTL_SECONDS = 300;
const MAX_MEMORY_ITEMS = 500;

// In-memory fallback cache so the app still runs cleanly without a Redis server
const memoryCache = new Map();

let redisClient = null;
let redisReady = false;
let initAttempted = false;

const getRedisClient = async () => {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) return null;

    if (!initAttempted) {
        initAttempted = true;
        redisClient = createClient({
            url: redisUrl,
            socket: {
                reconnectStrategy: (retries) => (retries > 3 ? false : Math.min(retries * 200, 1000)),
            },
        });

        redisClient.on('error', (err) => {
            redisReady = false;
            console.warn('Redis error (falling back to in-memory cache):', err.message);
        });

        redisClient.on('ready', () => {
            redisReady = true;
            console.log('Redis client connected');
        });

        try {
            await redisClient.connect();
            redisReady = true;
        } catch (err) {
            redisReady = false;
            console.warn('Could not connect to Redis, using in-memory cache:', err.message);
        }
    }

    return redisReady ? redisClient : null;
};

const getMemoryCache = (key) => {
    const entry = memoryCache.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
        memoryCache.delete(key);
        return null;
    }

    return JSON.parse(entry.payload);
};

const setMemoryCache = (key, payload, ttlSeconds) => {
    if (memoryCache.size >= MAX_MEMORY_ITEMS && !memoryCache.has(key)) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey) memoryCache.delete(oldestKey);
    }

    memoryCache.set(key, {
        payload,
        expiresAt: Date.now() + ttlSeconds * 1000,
    });
};

/**
 * Retrieve a cached JSON value by key from Redis or the in-memory fallback.
 */
export const getCache = async (key) => {
    try {
        const client = await getRedisClient();
        if (client) {
            const cached = await client.get(key);
            if (cached) return JSON.parse(cached);
        }
    } catch (err) {
        console.warn(`Redis getCache failed for ${key}:`, err.message);
    }

    return getMemoryCache(key);
};

/**
 * Store a JSON-serializable value in Redis (with TTL) and the in-memory fallback.
 */
export const setCache = async (key, value, ttlSeconds = DEFAULT_TTL_SECONDS) => {
    const payload = JSON.stringify(value);
    setMemoryCache(key, payload, ttlSeconds);

    try {
        const client = await getRedisClient();
        if (client) {
            await client.setEx(key, ttlSeconds, payload);
        }
    } catch (err) {
        console.warn(`Redis setCache failed for ${key}:`, err.message);
    }
};

/**
 * Delete a cached entry by key from Redis and the in-memory fallback.
 */
export const deleteCache = async (key) => {
    memoryCache.delete(key);

    try {
        const client = await getRedisClient();
        if (client) {
            await client.del(key);
        }
    } catch (err) {
        console.warn(`Redis deleteCache failed for ${key}:`, err.message);
    }
};
