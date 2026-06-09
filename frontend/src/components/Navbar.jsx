import React, { useEffect } from 'react'
import useAuthUser from '../hooks/useAuthUser'
import { Link, useLocation } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellIcon, LogOutIcon, ShipWheelIcon } from 'lucide-react';
import { getFriendRequests, logout } from '../lib/api';
import ThemeSelector from './ThemeSelector';
import { useSocketStore } from '../store/useSocketStore.js';
import toast from 'react-hot-toast';

const Navbar = () => {
    const {authUser} = useAuthUser();
    const location = useLocation();
    const isChatPage = location.pathname?.startsWith('/chat');

    const queryClient = useQueryClient();
    const { socket } = useSocketStore();

    // Get friend requests for notification badge
    const {data: friendRequests} = useQuery({
        queryKey: ['friendRequests'],
        queryFn: getFriendRequests,
        enabled: !!authUser
    });

    useEffect(() => {
        if (!socket) return;

        const handleRequestReceived = (data) => {
            console.log("Friend request received via socket:", data);
            queryClient.invalidateQueries({ queryKey: ['friendRequests'] });
            toast.success(`${data.sender.fullName} sent you a friend request!`, {
                icon: '🔔',
                duration: 4000
            });
        };

        const handleRequestAccepted = (data) => {
            console.log("Friend request accepted via socket:", data);
            queryClient.invalidateQueries({ queryKey: ['friendRequests'] });
            queryClient.invalidateQueries({ queryKey: ['friends'] });
            queryClient.invalidateQueries({ queryKey: ['users'] });
            toast.success(`${data.recipient.fullName} accepted your friend request!`, {
                icon: '🎉',
                duration: 4000
            });
        };

        socket.on('friend_request_received', handleRequestReceived);
        socket.on('friend_request_accepted', handleRequestAccepted);

        return () => {
            socket.off('friend_request_received', handleRequestReceived);
            socket.off('friend_request_accepted', handleRequestAccepted);
        };
    }, [socket, queryClient]);

    const notificationCount = (friendRequests?.incomingReqs?.length || 0) + (friendRequests?.acceptedReqs?.length || 0);

    //logout is super quick that's why no isPending state
    const {mutate: logoutMutation} = useMutation({
        mutationFn: logout,
        onSuccess: () => queryClient.invalidateQueries({queryKey: ['authUser']})
    })

    return (
        <nav className='bg-base-200 border-b border-base-300 sticky top-0 z-30 h-16 flex items-center'>
            <div className='container mx-auto px-4 sm:px-6 lg:px-8'>
                <div className='flex items-center justify-end w-full'>
                    {/*LOGO - ONYL INT CHAT PAGE*/}
                    {isChatPage && (
                        <div className='pl-5'>
                            <Link to='/' className='flex items-center gap-2.5'>
                                <ShipWheelIcon className='size-9 text-primary' />
                                <span className='text-3xl font-bold font-mono bg-clip-text text-transparent bg-gradient-to-r from-primary to-secondary tracking-wider'>
                                    VideoMate
                                </span>
                            </Link>
                        </div>
                    )}

                    <div className='flex items-center gap-3 sm:gap-4 ml-auto'>
                        <Link to={'/notifications'} className='relative'>
                            <button className='btn btn-ghost btn-circle'>
                                <BellIcon className='h-6 w-6 text-base-content opacity-70' />
                                {notificationCount > 0 && (
                                    <span className='absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center'>
                                        {notificationCount > 9 ? '9+' : notificationCount}
                                    </span>
                                )}
                            </button>
                        </Link>
                    </div>

                    <ThemeSelector />

                    <div className='avatar'>
                        <div className='w-7 rounded-md'>
                            <img src={authUser?.profilePic} alt='Use Avatar' rel='noreferrer' />
                        </div>
                    </div>

                    {/*LOGOUT BUTTON*/}
                    <button className='btn btn-ghost btn-circle' onClick={logoutMutation}>
                        <LogOutIcon className='h-6 w-6 text-base-content opacity-70' />
                    </button>
                </div>
            </div>
        </nav>
    )
}

export default Navbar
