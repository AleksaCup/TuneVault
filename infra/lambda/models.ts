export interface Artist {
    artistId: string;     //UUID
    name: string;
    biography: string;
    genres: string[];
    createdAt: string;
}


export interface Album {
    albumId: string;
    title: string;
    artistIds: string[];
    releaseDate: string;
    genreIds: string[];
    imageUrl?: string;
    createdAt: string;
}

export interface ContentMetaData {
    filename: string;
    type: string;
    size: number;
    timeStamp: string;
    lastModified: string;
    audioS3Key: string;
}


export interface Track {
    trackId: string;
    albumId?: string;
    artistIds: string[];
    title: string;
    genreIds: string[];
    imageUrl?: string;
    contentId: string;
}

export interface Rating {
    contentId: string; //album/track
    ratingId: number;       //1-dislike 2-like  3-love
    userId: string;
    timestamp: string;
}

export type SubscriptionType = 'ARTIST' | 'ALBUM' | 'GENRE';

export interface Subscription {
    userId: string;
    subscriptionId: string;
    contentId: string;
    type: SubscriptionType;
    createdAt: string;
}

export interface CreateSubscriptionDTO {
    contentId: string;
    type: SubscriptionType;
}