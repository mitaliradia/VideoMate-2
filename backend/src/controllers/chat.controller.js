import { generateStreamToken, isStreamConfigured } from "../lib/stream.js";

export async function getStreamToken(req, res) {
    try {
        if (!isStreamConfigured()) {
            return res.status(503).json({
                message: "Stream Chat/Video is not configured on this server. Set STREAM_API_KEY and STREAM_API_SECRET to enable live chat and calls.",
            });
        }

        const token = generateStreamToken(req.user.id);
        if (!token) {
            return res.status(500).json({ message: "Failed to generate Stream token" });
        }

        res.status(200).json({ token });
    } catch (error) {
        console.log('Error in getStreamToken controller:', error.message);
        res.status(500).json({ message: "Internal Server Error" });
    }
}
