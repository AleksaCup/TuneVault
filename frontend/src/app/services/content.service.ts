import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { OidcSecurityService } from 'angular-auth-oidc-client';

export type TrackDto = {
  trackId: string;
  contentId: string;
  title: string;
  artistIds: string[];
  genreIds?: string[];
  albumId?: string;
  imageUrl?: string;
  s3Key?: string;
  createdAt?: string;
};

export type AlbumDto = {
  albumId: string;
  title: string;
  artistIds: string[];
  genreIds?: string[];
  releaseDate?: string;
  imageUrl?: string;
  createdAt?: string;
};

export type ArtistDto = {
  artistId: string;
  name: string;
};

export type DiscoverArtistDTO = {
  artistId: string;
  name: string;
  imageUrl?: string;
};

export type DiscoverTrackDTO = {
  contentId: string;
  title: string;
  artistIds?: string[] | Set<string> | string;
  imageUrl?: string;
  s3Key?: string;
  createdAt?: string;
};

export type DiscoverAlbumDTO = {
  albumId: string;
  title: string;
  artistIds?: string[] | Set<string> | string;
  imageUrl?: string;
  createdAt?: string;
};


export type RatingSummaryDto = {
  dislikeCount: number;
  likeCount: number;
  loveCount: number;
  total: number;
  weightedScore: number;
};

export type RatingResponseDto = {
  summary: RatingSummaryDto;
  userRatingId: number | null;
};

export type LyricsResponseDto = {
  status: string;
  transcriptText: string;
  attempts: number;
  updatedAt: string | null;
  lastError: string | null;
};

export type FeedItemDto = {
  contentType: "TRACK" | "ALBUM";
  contentId: string;
  title: string;
  artistIds: string[];
  genreIds: string[];
  imageUrl?: string;
  createdAt?: string;
  score: number;
  reasons: string[];
};


@Injectable({ providedIn: 'root' })
export class ContentService {
  private readonly baseUrl = environment.apiUrl;

  constructor(private http: HttpClient,
    private oidc: OidcSecurityService
  ) {}

  // upload flow
  // getPresignedUrl(): Observable<{ uploadUrl: string; s3Key: string }> {
  //   return this.http.post<{ uploadUrl: string; s3Key: string }>(
  //     `${this.baseUrl}/content/presign`,
  //     {}
  //   );
  // }

  getPresignedUrl(extension: string, contentType: string, folder: string) {
    return this.http.post<{uploadUrl: string, s3Key: string}>(
      `${this.baseUrl}/content/presign`,
      { extension, contentType ,folder}
    );
  }

  completeUpload(payload: unknown): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.baseUrl}/content/complete`,
      payload
    );
  }

  // 1.5 view content
  getTracks(): Observable<{ items: TrackDto[] }> {
    return this.http.get<{ items: TrackDto[] }>(`${this.baseUrl}/content/tracks`);
  }

  getAlbums(): Observable<{ items: AlbumDto[] }> {
    return this.http.get<{ items: AlbumDto[] }>(`${this.baseUrl}/content/albums`);
  }

  getContentById(id: string): Observable<{ item: TrackDto }> {
    return this.http.get<{ item: TrackDto }>(`${this.baseUrl}/content/${id}`);
  }

  // 1.8 discover
  getDiscoverGenres(): Observable<{ genres: string[] }> {
    return this.http.get<{ genres: string[] }>(`${this.baseUrl}/discover/genres`);
  }

  getDiscoverArtistsByGenre(genre: string): Observable<{ artists: DiscoverArtistDTO[] }> {
    return this.http.get<{ artists: DiscoverArtistDTO[] }>(
      `${this.baseUrl}/discover/artists?genre=${encodeURIComponent(genre)}`
    );
  }

  getDiscoverTracksByArtist(artistId: string): Observable<{ tracks: DiscoverTrackDTO[] }> {
    return this.http.get<{ tracks: DiscoverTrackDTO[] }>(
      `${this.baseUrl}/discover/tracks?artistId=${encodeURIComponent(artistId)}`
    );
  }

  getDiscoverAlbumsByGenre(genre: string): Observable<{ albums: DiscoverAlbumDTO[] }> {
    return this.http.get<{ albums: DiscoverAlbumDTO[] }>(
      `${this.baseUrl}/discover/albums?genre=${encodeURIComponent(genre)}`
    );
  }

  getAlbumsByArtist(artistId: string): Observable<AlbumDto[]> {
    return this.http.get<AlbumDto[]>(`${this.baseUrl}/albums/artists/${artistId}`);
  }

  getAlbumById(id: string): Observable<{ item: AlbumDto }> {
    return this.http.get<{ item: AlbumDto }>(`${this.baseUrl}/albums/${id}`);
  }

  getTracksByAlbum(albumId: string): Observable<TrackDto[]> {
    return this.http.get<TrackDto[]>(`${this.baseUrl}/tracks/albums/${albumId}`);
  }

  getTracksByArtist(artistId: string): Observable<TrackDto[]> {
    return this.http.get<TrackDto[]>(`${this.baseUrl}/tracks/artists/${artistId}`);
  }

  getFeed(): Observable<{ items: FeedItemDto[] }> {
    return this.http.get<{ items: FeedItemDto[] }>(`${this.baseUrl}/feed`);
  }

  createAlbum(payload: {
    title: string;
    artistIds: string[];
    genreIds?: string[];
    releaseDate?: string;
    imageUrl?: string;
  }): Observable<{ success: boolean; albumId: string }> {
    return this.http.post<{ success: boolean; albumId: string }>(`${this.baseUrl}/admin/albums`, payload);
  }

  // 1.6 update
  updateTrack(id: string, payload: {
    title?: string;
    artistIds?: string[];
    genreIds?: string[];
    albumId?: string;
    imageUrl?: string;
  }): Observable<{ success: boolean }> {
    return this.http.put<{ success: boolean }>(`${this.baseUrl}/admin/tracks/${id}`, payload);
  }


  updateAlbum(id: string, payload: Partial<AlbumDto>): Observable<{ success: boolean }> {
    return this.http.put<{ success: boolean }>(`${this.baseUrl}/admin/albums/${id}`, payload);
  }

  updateArtist(id: string, payload: { name?: string; biography?: string; genres?: string[] }): Observable<{ success: boolean }> {
    return this.http.put<{ success: boolean }>(`${this.baseUrl}/admin/artists/${id}`, payload);
  }

  // 1.7 delete
  deleteTrack(id: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.baseUrl}/admin/tracks/${id}`);
  }


  deleteAlbum(id: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.baseUrl}/admin/albums/${id}`);
  }

  deleteArtist(id: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.baseUrl}/admin/artists/${id}`);
  }

  // stream
  getStreamUrl(id: string): Observable<{ streamUrl: string }> {
    return this.http.get<{ streamUrl: string }>(`${this.baseUrl}/content/${id}/stream`);
  }

  getRatings(id: string): Observable<RatingResponseDto> {
    return this.http.get<RatingResponseDto>(`${this.baseUrl}/content/${id}/rating`);
  }

  setRating(id: string, ratingId: number): Observable<{ success: boolean; ratingId: number }> {
    return this.http.put<{ success: boolean; ratingId: number }>(`${this.baseUrl}/content/${id}/rating`, { ratingId });
  }

  clearRating(id: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.baseUrl}/content/${id}/rating`);
  }

  getLyrics(id: string): Observable<LyricsResponseDto> {
    return this.http.get<LyricsResponseDto>(`${this.baseUrl}/content/${id}/lyrics`);
  }

  getIdTokenClaims() {
    return this.oidc.getPayloadFromIdToken();
  }
}
