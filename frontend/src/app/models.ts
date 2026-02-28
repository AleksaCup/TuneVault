export interface Artist {
  artistId: string;     //UUID
  name: string;
  biography: string;
  genres: string[];
  createdAt: string;
  imageUrl?: string;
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

export interface TrackCard {
  trackId: string;
  title: string;
  artistIds: string[];
  imageUrl?: string;
}

export interface ArtistCard {
  artistId: string;
  name: string;
  imageUrl?: string;
}

export interface AlbumCard {
  albumId: string;
  title: string;
  artistIds: string[];
  imageUrl?: string;
}
