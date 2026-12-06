import { StreamChat } from 'stream-chat';
import 'dotenv/config';

const apiKey = process.env.STREAM_API_KEY;
const apiSecret = process.env.STREAM_API_SECRET;

export const isStreamConfigured = () => Boolean(apiKey && apiSecret);

const streamClient = isStreamConfigured()
    ? StreamChat.getInstance(apiKey, apiSecret)
    : null;

if (!streamClient) {
    console.warn('Stream API key or secret not set; Stream Chat/Video features are disabled.');
}

export const upsertStreamUser = async (userData) => {
    if (!streamClient) return null;

    try {
        await streamClient.upsertUsers([userData]);
        return userData;
    } catch (error) {
        console.error('Error upserting Stream user', error);
    }
};

export const generateStreamToken = (userId) => {
    if (!streamClient) return null;

    try {
        const userIdStr = userId.toString();
        return streamClient.createToken(userIdStr);
    } catch (error) {
        console.error('Error generating Stream token:', error);
        return null;
    }
};
