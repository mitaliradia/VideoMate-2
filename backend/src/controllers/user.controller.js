import mongoose from "mongoose";
import User from "../models/User.js";
import FriendRequest from "../models/FriendRequest.js";
import { sendNotification } from "../lib/socket.js";
import { getCache, setCache, deleteCache } from "../lib/redis.js";

export async function getRecommendedUsers(req,res){
    try{
        const currentUserId = new mongoose.Types.ObjectId(req.user.id);
        const currentUser = req.user;
        const friendIds = (currentUser.friends || []).map(id => new mongoose.Types.ObjectId(id));

        const myNative = currentUser.nativeLanguage || "";
        const myLearning = currentUser.learningLanguage || "";

        // Check cache first
        const cacheKey = `recommendations:${currentUserId}`;
        const cachedUsers = await getCache(cacheKey);
        if (cachedUsers) {
            console.log(`Cache hit for ${cacheKey}`);
            return res.status(200).json(cachedUsers);
        }
        console.log(`Cache miss for ${cacheKey}`);

        // Get users and calculate match score using MongoDB Aggregation Pipeline
        const sortedUsers = await User.aggregate([
            {
                $match: {
                    _id: { $ne: currentUserId, $nin: friendIds },
                    isOnboarded: true
                }
            },
            {
                $addFields: {
                    matchScore: {
                        $cond: {
                            if: {
                                $and: [
                                    { $eq: [{ $strcasecmp: [{ $ifNull: ["$nativeLanguage", ""] }, myLearning] }, 0] },
                                    { $eq: [{ $strcasecmp: [{ $ifNull: ["$learningLanguage", ""] }, myNative] }, 0] }
                                ]
                            },
                            then: 2, // Perfect Match
                            else: {
                                $cond: {
                                    if: {
                                        $or: [
                                            { $eq: [{ $strcasecmp: [{ $ifNull: ["$nativeLanguage", ""] }, myLearning] }, 0] },
                                            { $eq: [{ $strcasecmp: [{ $ifNull: ["$learningLanguage", ""] }, myNative] }, 0] }
                                        ]
                                    },
                                    then: 1, // Partial Match
                                    else: 0
                                }
                            }
                        }
                    }
                }
            },
            {
                $sort: {
                    matchScore: -1,
                    createdAt: -1
                }
            },
            {
                $project: {
                    password: 0,
                    email: 0
                }
            }
        ]);

        // Save to cache (TTL: 5 minutes)
        await setCache(cacheKey, sortedUsers, 300);

        res.status(200).json(sortedUsers);
    } catch(error){
        console.error("Error in getRecommendedUsers controller", error.message);
        res.status(500).json({message: "Internal Server Error"});
    }
} 

export async function getMyFriends(req,res){
    try{
        const user = await User.findById(req.user.id)
        .select('friends')
        .populate('friends', 'fullName profilePic nativeLanguage learningLanguage');  //select- only gives the id but populate - gives whole info of friends
         
        res.status(200).json(user.friends);
    } catch(error){
        console.error("Error in getMyFriends controller", error.message);
        res.status(500).json({message: "Internal Server Error"});
    }
    
}

export async function sendFriendRequest(req,res){
    try{
        const myId = req.user.id;
        const {id: recipientId} = req.params

        //prevent sending requests to yourself
        if(myId == recipientId){
            return res.status(400).json({message: "You can't send friend request to yourself"});
        }
        
        const recipient = await User.findById(recipientId);
        if(!recipient){
            return res.status(404).json({message: "Recipient not found"});
        }

        if(recipient.friends.includes(myId)){
            return res.status(400).json({message: "You are already friends with this user"});
        }

        let friendRequest;

        try {
            friendRequest = await FriendRequest.create({
                sender: myId,
                recipient: recipientId,
            });
        } catch (dbError) {
            if (dbError?.code === 11000 && dbError?.keyPattern?.pairKey) {
                return res.status(409).json({
                    message: "A friend request already exists between you and this user",
                });
            }

            throw dbError;
        }

        // Populate sender details for real-time notification
        const populatedRequest = await FriendRequest.findById(friendRequest._id)
            .populate('sender', 'fullName profilePic nativeLanguage learningLanguage');
        
        sendNotification(recipientId, 'friend_request_received', populatedRequest);

        res.status(201).json(friendRequest)
    } catch(error){
        console.error("error in sendFriendRequest controller", error.message);
        res.status(500).json({message:'Internal server error'});
    }
}

export async function acceptFriendRequest(req,res){
    try{
        const {id: requestId} = req.params

        const friendRequest = await FriendRequest.findById(requestId);

        if(!friendRequest){
            return res.status(404).json({message: "Friend request not found"});
        }

        //Verify if the current user is the recipient
        if(friendRequest.recipient.toString()!=req.user.id){
            return res.status(403).json({message: "you are not authorized to accept this request"});
        }

        friendRequest.status='accepted';
        await friendRequest.save();

        //add each user to the other friend's array
        //$addToSet: adds elements to an array only if they do not already exists
        await User.findByIdAndUpdate(friendRequest.sender, {
            $addToSet: { friends: friendRequest.recipient},
        });

        await User.findByIdAndUpdate(friendRequest.recipient, {
            $addToSet: { friends: friendRequest.sender},
        });

        // Populate recipient details for real-time notification
        const populatedRequest = await FriendRequest.findById(requestId)
            .populate('recipient', 'fullName profilePic');

        sendNotification(friendRequest.sender, 'friend_request_accepted', populatedRequest);

        // Invalidate recommendations cache for both users
        await deleteCache(`recommendations:${friendRequest.sender}`);
        await deleteCache(`recommendations:${friendRequest.recipient}`);

        res.status(200).json({message: 'Friend request accepted'});
    } catch(error){
        console.log("error in acceptFriendRequest controller", error.message);
        res.status(500).json({message: "Internal server error"});

    }
}

export async function getFriendRequest(req,res){
    try{
        const incomingReqs = await FriendRequest.find({
            recipient: req.user.id,
            status: 'pending'
        }).populate('sender', 'fullName profilePic nativeLanguage learningLanguage');

        const acceptedReqs = await FriendRequest.find({
            sender: req.user.id,
            status: 'accepted'
        }).populate('recipient', 'fullName profilePic');

        res.status(200).json({incomingReqs, acceptedReqs});

    } catch(error){
        console.log('Error in getPendingRequests controller', error.message);
        res.status(500).json({message: "Internal Server Error"});
    }   
}

export async function getOutgoingFriendReqs(req,res){
    try{
        const outgoingRequests = await FriendRequest.find({
            sender: req.user.id,
            status: 'pending',
        }).populate('recipient','fullName profilePic nativeLanguage learningLanguage');

        res.status(200).json(outgoingRequests);
    } catch(error){
        console.log('Error in getOutgoingFriendReqs controller', error.message);
        res.status(500).json({message: 'Internal Server Error'});
    }
}