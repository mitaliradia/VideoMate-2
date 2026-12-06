import User from '../models/User.js';
import FriendRequest from '../models/FriendRequest.js';
import { upsertStreamUser } from './stream.js';
import { deleteCache } from './redis.js';

const SEED_USERS = [
    {
        fullName: 'Alex Rivera',
        email: 'demo@videomate.dev',
        password: 'password123',
        bio: 'Product engineer learning Spanish for an upcoming trip to Madrid. Happy to help with English conversation!',
        profilePic: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Alex&backgroundColor=bfdbfe',
        nativeLanguage: 'english',
        learningLanguage: 'spanish',
        location: 'London, UK',
        isOnboarded: true,
    },
    {
        fullName: 'Sofia Martinez',
        email: 'sofia@videomate.dev',
        password: 'password123',
        bio: 'Bilingual designer practicing English fluency. Love talking about books, travel, and tech.',
        profilePic: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Sofia&backgroundColor=fcd34d',
        nativeLanguage: 'spanish',
        learningLanguage: 'english',
        location: 'Madrid, Spain',
        isOnboarded: true,
    },
    {
        fullName: 'Mateo Silva',
        email: 'mateo@videomate.dev',
        password: 'password123',
        bio: 'Software developer from Buenos Aires learning French and looking for daily speaking practice.',
        profilePic: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Mateo&backgroundColor=6ee7b7',
        nativeLanguage: 'spanish',
        learningLanguage: 'french',
        location: 'Buenos Aires, Argentina',
        isOnboarded: true,
    },
    {
        fullName: 'Yuki Tanaka',
        email: 'yuki@videomate.dev',
        password: 'password123',
        bio: 'UI engineer in Tokyo practicing conversational English. Ask me anything about Japanese culture!',
        profilePic: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Yuki&backgroundColor=f9a8d4',
        nativeLanguage: 'japanese',
        learningLanguage: 'english',
        location: 'Tokyo, Japan',
        isOnboarded: true,
    },
    {
        fullName: 'Amelie Laurent',
        email: 'amelie@videomate.dev',
        password: 'password123',
        bio: 'Learning Japanese ahead of an exchange semester. Native French speaker glad to exchange languages.',
        profilePic: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Amelie&backgroundColor=a5b4fc',
        nativeLanguage: 'french',
        learningLanguage: 'japanese',
        location: 'Lyon, France',
        isOnboarded: true,
    },
    {
        fullName: 'Aarav Patel',
        email: 'aarav@videomate.dev',
        password: 'password123',
        bio: 'Backend developer learning German. Always up for quick 15-minute speaking sprints.',
        profilePic: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Aarav&backgroundColor=fca5a5',
        nativeLanguage: 'hindi',
        learningLanguage: 'german',
        location: 'Bengaluru, India',
        isOnboarded: true,
    },
];

export const seedDatabase = async () => {
    if (process.env.AUTO_SEED === 'false') return;

    try {
        const seedEmails = SEED_USERS.map((u) => u.email);
        const alreadySeeded = await User.exists({ email: { $in: seedEmails } });
        if (alreadySeeded) return;

        const createdUsers = [];
        for (const userData of SEED_USERS) {
            const user = await User.create(userData);
            createdUsers.push(user);

            await upsertStreamUser({
                id: user._id.toString(),
                name: user.fullName,
                image: user.profilePic || '',
            });
        }

        const [demoUser, , , yukiUser, amelieUser] = createdUsers;

        // Seed 1 accepted friendship (Alex <-> Yuki) and 1 pending incoming request (Amelie -> Alex)
        await FriendRequest.create({
            sender: demoUser._id,
            recipient: yukiUser._id,
            status: 'accepted',
        });

        await User.findByIdAndUpdate(demoUser._id, { $addToSet: { friends: yukiUser._id } });
        await User.findByIdAndUpdate(yukiUser._id, { $addToSet: { friends: demoUser._id } });

        await FriendRequest.create({
            sender: amelieUser._id,
            recipient: demoUser._id,
            status: 'pending',
        });

        // Clear any empty recommendation cache entries for existing users
        const allUsers = await User.find({}, '_id');
        await Promise.all(allUsers.map((u) => deleteCache(`recommendations:${u._id}`)));

        console.log(`Seeded ${createdUsers.length} demo language partners`);
    } catch (error) {
        console.error('Error seeding database:', error.message);
    }
};
