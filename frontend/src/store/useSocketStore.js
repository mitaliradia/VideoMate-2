import { create } from 'zustand';
import io from 'socket.io-client';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export const useSocketStore = create((set, get) => ({
    socket: null,
    connectSocket: (userId) => {
        if (!userId) return;
        const currentSocket = get().socket;
        if (currentSocket?.connected) return;

        const socket = io(BASE_URL, {
            query: {
                userId,
            },
        });

        socket.connect();
        set({ socket });

        socket.on('connect', () => {
            console.log('Connected to socket server:', socket.id);
        });

        socket.on('disconnect', () => {
            console.log('Disconnected from socket server');
        });
    },
    disconnectSocket: () => {
        const socket = get().socket;
        if (socket) {
            socket.disconnect();
            set({ socket: null });
        }
    },
}));
