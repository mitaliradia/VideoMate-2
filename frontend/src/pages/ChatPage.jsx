import { useEffect, useState } from "react";
import { useParams } from "react-router";
import useAuthUser from "../hooks/useAuthUser";
import { useQuery } from "@tanstack/react-query";
import { getStreamToken } from "../lib/api";
import SHA256 from 'crypto-js/sha256';

import {
  Channel,
  ChannelHeader,
  Chat,
  MessageInput,
  MessageList,
  Thread,
  Window,
} from "stream-chat-react";
import { StreamChat } from "stream-chat";
import toast from "react-hot-toast";

import ChatLoader from "../components/ChatLoader";
import CallButton from "../components/CallButton";
import CustomMessage from "../components/CustomMessage";

const STREAM_API_KEY = import.meta.env.VITE_STREAM_API_KEY;

const ChatPage = () => {
  const { id: targetUserId } = useParams();

  const [chatClient, setChatClient] = useState(null);
  const [channel, setChannel] = useState(null);
  const [loading, setLoading] = useState(true);

  const { authUser } = useAuthUser();

  const { data: tokenData, error: tokenError } = useQuery({
    queryKey: ["streamToken"],
    queryFn: getStreamToken,
    enabled: !!authUser && Boolean(STREAM_API_KEY),
    retry: false,
  });

  useEffect(() => {
    const initChat = async () => {
      if (!STREAM_API_KEY || tokenError) {
        setLoading(false);
        return;
      }
      if (!tokenData?.token || !authUser) return;

      try {
        console.log("Initializing stream chat client...");

        const client = StreamChat.getInstance(STREAM_API_KEY);

        await client.connectUser(
          {
            id: authUser._id,
            name: authUser.fullName,
            image: authUser.profilePic,
          },
          tokenData.token
        );

        //
        const sortedIds = [authUser._id, targetUserId].sort().join('-');
        const customUniqueKey = `chat-${sortedIds}`;

        // you and me
        // if i start the chat => channelId: [myId, yourId]
        // if you start the chat => channelId: [yourId, myId]  => [myId,yourId]

        // Use Stream's unique property to always get the same channel for these members
        const currChannel = client.channel('messaging', {
          members: [authUser._id, targetUserId],
          unique: true
        });

        await currChannel.watch();

        setChatClient(client);
        setChannel(currChannel);
      } catch (error) {
        console.error("Error initializing chat:", error);
        toast.error("Could not connect to chat. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    initChat();
  }, [tokenData, tokenError, authUser, targetUserId]);

  const handleVideoCall = () => {
    if (channel) {
      const callUrl = `${window.location.origin}/call/${channel.id}`;

      channel.sendMessage({
        text: `I've started a video call. Join me here: ${callUrl}`,
      });

      toast.success("Video call link sent successfully!");
    }
  };

  if (loading) return <ChatLoader />;

  if (!STREAM_API_KEY || tokenError || !chatClient || !channel) {
    return (
      <div className="h-[80vh] flex items-center justify-center p-6">
        <div className="card bg-base-200 max-w-md w-full p-6 text-center space-y-2">
          <h2 className="text-lg font-semibold">Live Chat Unavailable</h2>
          <p className="text-sm opacity-75">
            {tokenError?.response?.data?.message ||
              "Stream API credentials are not configured. Set STREAM_API_KEY, STREAM_API_SECRET, and VITE_STREAM_API_KEY to enable live chat."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[93vh]">
      <Chat client={chatClient}>
        <Channel channel={channel} Message={CustomMessage}>
          <div className="w-full relative">
            <CallButton handleVideoCall={handleVideoCall} />
            <Window>
              <ChannelHeader />
              <MessageList />
              <MessageInput focus />
            </Window>
          </div>
          <Thread />
        </Channel>
      </Chat>
    </div>
  );
};
export default ChatPage;