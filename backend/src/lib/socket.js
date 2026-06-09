import { Server } from 'socket.io';

let io;
const userSocketMap = {}; // { userId: socketId }

export const initializeSocket = (server) => {
    io = new Server(server, {
        cors: {
            origin: true, // Allow all origins in development
            credentials: true
        }
    });

    io.on('connection', (socket) => {
        console.log('A user connected:', socket.id);

        const userId = socket.handshake.query.userId;
        if (userId && userId !== 'undefined') {
            userSocketMap[userId] = socket.id;
            console.log(`User mapped: ${userId} -> ${socket.id}`);
        }

        socket.on('disconnect', () => {
            console.log('User disconnected:', socket.id);
            if (userId) {
                delete userSocketMap[userId];
            }
        });
    });

    return io;
};

export const getReceiverSocketId = (receiverId) => {
    return userSocketMap[receiverId];
};

export const sendNotification = (receiverId, eventName, data) => {
    if (!io) {
        console.error("Socket.io is not initialized!");
        return false;
    }
    const socketId = getReceiverSocketId(receiverId);
    if (socketId) {
        io.to(socketId).emit(eventName, data);
        console.log(`Sent socket event ${eventName} to user ${receiverId} (socket: ${socketId})`);
        return true;
    }
    console.log(`User ${receiverId} is not online. Event: ${eventName}`);
    return false;
};
