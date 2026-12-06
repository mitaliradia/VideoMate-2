import express from 'express';
import 'dotenv/config';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { createServer } from 'http';
import { initializeSocket } from './lib/socket.js';

import authRoutes from './routes/auth.route.js';
import userRoutes from './routes/user.route.js';
import chatRoutes from './routes/chat.route.js';
import translateRoutes from './routes/translate.route.js';
import { connectDB } from './lib/db.js';
import { seedDatabase } from './lib/seed.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
    origin: true, // Allow all origins in development
    credentials: true //allow frontend to send cookies
}));
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/translate', translateRoutes);

const httpServer = createServer(app);
initializeSocket(httpServer);

httpServer.listen(PORT, async () => {
    console.log(`Server started at port ${PORT}`);
    await connectDB();
    await seedDatabase();
});