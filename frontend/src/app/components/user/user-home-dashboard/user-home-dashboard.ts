import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContentService, FeedItemDto } from '../../../services/content.service';
import { ArtistService } from '../../../services/artists.service';
import { SubscriptionService } from '../../../services/subscriptions.service';

type TrackCard = { trackId: string; title: string; artistIds: string[]; imageUrl?: string; createdAt?: string };
type AlbumCard = { albumId: string; title: string; artistIds: string[]; imageUrl?: string; createdAt?: string };
type ArtistCard = { artistId: string; name: string; imageUrl?: string };
type FeedArtistCard = { artistId: string; name: string; imageUrl?: string; score: number };

@Component({
  selector: 'app-user-home-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-home-dashboard.html',
  styleUrl: './user-home-dashboard.css',
})
export class UserHomeDashboard implements OnInit, OnDestroy {
  private readonly minRecommended = 4;

  tracks: TrackCard[] = [];
  albums: AlbumCard[] = [];
  artists: ArtistCard[] = [];

  private artistNameById: Record<string, string> = {};

  subscribedArtists: ArtistCard[] = [];
  subscribedGenres: string[] = [];

  feedItems: FeedItemDto[] = [];
  feedTracks: FeedItemDto[] = [];
  feedAlbums: FeedItemDto[] = [];
  feedArtists: FeedArtistCard[] = [];

  loadingFeed = false;
  feedError = '';
  private feedIntervalId: ReturnType<typeof setInterval> | null = null;

  constructor(
    private contentService: ContentService,
    private artistService: ArtistService,
    private subscriptionService: SubscriptionService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadArtistsMap();
    this.loadTracks();
    this.loadAlbums();
    this.loadFeed();
    this.feedIntervalId = setInterval(() => this.loadFeed(), 60000);
  }

  ngOnDestroy(): void {
    if (this.feedIntervalId) clearInterval(this.feedIntervalId);
  }

  private normalizeArtistIds(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (value instanceof Set) return Array.from(value).map(String);
    if (typeof value === 'string') return [value];
    return [];
  }

  getArtistNames(artistIds: unknown): string {
    const ids = this.normalizeArtistIds(artistIds);
    if (!ids.length) return 'Unknown Artist';
    return ids.map((id) => this.artistNameById[id] ?? id).join(', ');
  }

  private loadTracks() {
    this.contentService.getTracks().subscribe({
      next: (res: any) => {
        const raw = Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res?.tracks)
          ? res.tracks
          : Array.isArray(res)
          ? res
          : [];

        this.tracks = raw.map((t: any, i: number) => ({
          trackId: String(t?.trackId ?? t?.contentId ?? `track-${i}`),
          title: String(t?.title ?? 'Untitled'),
          artistIds: this.normalizeArtistIds(t?.artistIds),
          imageUrl: t?.imageUrl,
          createdAt: t?.createdAt ? String(t.createdAt) : undefined,
        }));

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('getTracks error:', err);
        this.tracks = [];
        this.cdr.detectChanges();
      },
    });
  }

  private loadAlbums() {
    this.contentService.getAlbums().subscribe({
      next: (res: any) => {
        const raw = Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res?.albums)
          ? res.albums
          : Array.isArray(res)
          ? res
          : [];

        this.albums = raw.map((a: any, i: number) => ({
          albumId: String(a?.albumId ?? `album-${i}`),
          title: String(a?.title ?? 'Untitled album'),
          artistIds: this.normalizeArtistIds(a?.artistIds),
          imageUrl: a?.imageUrl,
          createdAt: a?.createdAt ? String(a.createdAt) : undefined,
        }));

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('getAlbums error:', err);
        this.albums = [];
        this.cdr.detectChanges();
      },
    });
  }

  private loadArtistsMap() {
    this.artistService.getArtists().subscribe({
      next: (res: any) => {
        const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];

        this.artistNameById = {};
        this.artists = [];

        for (const a of items) {
          const id = String(a.artistId);
          const name = String(a.name ?? 'Unknown artist');
          const imageUrl = a.imageUrl;

          this.artistNameById[id] = name;
          this.artists.push({ artistId: id, name, imageUrl });
        }

        this.loadSubscriptions();
        this.rebuildFeedArtists();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load artist map', err);
        this.artists = [];
        this.cdr.detectChanges();
      },
    });
  }

  private loadSubscriptions() {
    this.subscriptionService.getUsersSubscriptions().subscribe({
      next: (res: any) => {
        const items = res.items || [];

        this.subscribedGenres = items
          .filter((s: any) => s.subscriptionId.startsWith('GENRE#'))
          .map((s: any) => s.subscriptionId.split('#')[1]);

        const subArtistIds = items
          .filter((s: any) => s.subscriptionId.startsWith('ARTIST#'))
          .map((s: any) => s.subscriptionId.split('#')[1]);

        this.subscribedArtists = this.artists.filter((a) => subArtistIds.includes(a.artistId));

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('subscriptions error:', err);
      },
    });
  }

  private loadFeed() {
    this.loadingFeed = true;
    this.feedError = '';

    this.contentService.getFeed().subscribe({
      next: (res) => {
        const items = Array.isArray(res?.items) ? res.items : [];
        this.feedItems = items;
        this.feedTracks = items.filter((x) => x.contentType === 'TRACK');
        this.feedAlbums = items.filter((x) => x.contentType === 'ALBUM');
        this.rebuildFeedArtists();

        if (this.feedItems.length === 0) {
          const min = this.minRecommended;

          this.feedTracks = [...this.tracks]
            .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
            .slice(0, min)
            .map((t) => ({
              contentType: 'TRACK' as const,
              contentId: t.trackId,
              title: t.title,
              artistIds: t.artistIds ?? [],
              genreIds: [],
              imageUrl: t.imageUrl,
              createdAt: t.createdAt,
              score: 0,
              reasons: ['FALLBACK_NEWEST'],
            }));

          this.feedAlbums = [...this.albums]
            .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
            .slice(0, min)
            .map((a) => ({
              contentType: 'ALBUM' as const,
              contentId: a.albumId,
              title: a.title,
              artistIds: a.artistIds ?? [],
              genreIds: [],
              imageUrl: a.imageUrl,
              createdAt: a.createdAt,
              score: 0,
              reasons: ['FALLBACK_NEWEST'],
            }));

          this.feedArtists = [...this.artists].slice(0, min).map((a) => ({
            artistId: a.artistId,
            name: a.name,
            imageUrl: a.imageUrl,
            score: 0,
          }));

          while (this.feedTracks.length < min) {
            const i = this.feedTracks.length + 1;
            this.feedTracks.push({
              contentType: 'TRACK',
              contentId: `fallback-track-${i}`,
              title: `Recommended Track ${i}`,
              artistIds: [],
              genreIds: [],
              imageUrl: undefined,
              score: 0,
              reasons: ['FALLBACK_PLACEHOLDER'],
            });
          }

          while (this.feedAlbums.length < min) {
            const i = this.feedAlbums.length + 1;
            this.feedAlbums.push({
              contentType: 'ALBUM',
              contentId: `fallback-album-${i}`,
              title: `Recommended Album ${i}`,
              artistIds: [],
              genreIds: [],
              imageUrl: undefined,
              score: 0,
              reasons: ['FALLBACK_PLACEHOLDER'],
            });
          }

          while (this.feedArtists.length < min) {
            const i = this.feedArtists.length + 1;
            this.feedArtists.push({
              artistId: `fallback-artist-${i}`,
              name: `Recommended Artist ${i}`,
              imageUrl: undefined,
              score: 0,
            });
          }
        }

        this.loadingFeed = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('feed error:', err);
        const min = this.minRecommended;

        this.feedItems = [];
        this.feedTracks = [...this.tracks]
          .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
          .slice(0, min)
          .map((t) => ({
            contentType: 'TRACK' as const,
            contentId: t.trackId,
            title: t.title,
            artistIds: t.artistIds ?? [],
            genreIds: [],
            imageUrl: t.imageUrl,
            createdAt: t.createdAt,
            score: 0,
            reasons: ['FALLBACK_ON_ERROR'],
          }));

        this.feedAlbums = [...this.albums]
          .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
          .slice(0, min)
          .map((a) => ({
            contentType: 'ALBUM' as const,
            contentId: a.albumId,
            title: a.title,
            artistIds: a.artistIds ?? [],
            genreIds: [],
            imageUrl: a.imageUrl,
            createdAt: a.createdAt,
            score: 0,
            reasons: ['FALLBACK_ON_ERROR'],
          }));

        this.feedArtists = [...this.artists].slice(0, min).map((a) => ({
          artistId: a.artistId,
          name: a.name,
          imageUrl: a.imageUrl,
          score: 0,
        }));

        while (this.feedTracks.length < min) {
          const i = this.feedTracks.length + 1;
          this.feedTracks.push({
            contentType: 'TRACK',
            contentId: `fallback-track-${i}`,
            title: `Recommended Track ${i}`,
            artistIds: [],
            genreIds: [],
            imageUrl: undefined,
            score: 0,
            reasons: ['FALLBACK_PLACEHOLDER'],
          });
        }

        while (this.feedAlbums.length < min) {
          const i = this.feedAlbums.length + 1;
          this.feedAlbums.push({
            contentType: 'ALBUM',
            contentId: `fallback-album-${i}`,
            title: `Recommended Album ${i}`,
            artistIds: [],
            genreIds: [],
            imageUrl: undefined,
            score: 0,
            reasons: ['FALLBACK_PLACEHOLDER'],
          });
        }

        while (this.feedArtists.length < min) {
          const i = this.feedArtists.length + 1;
          this.feedArtists.push({
            artistId: `fallback-artist-${i}`,
            name: `Recommended Artist ${i}`,
            imageUrl: undefined,
            score: 0,
          });
        }

        this.feedError = '';
        this.loadingFeed = false;
        this.cdr.detectChanges();
      },
    });
  }

  private rebuildFeedArtists() {
    const scoreByArtistId = new Map<string, number>();

    for (const item of this.feedItems) {
      const artistIds = Array.isArray(item.artistIds) ? item.artistIds : [];
      for (const artistId of artistIds) {
        scoreByArtistId.set(artistId, (scoreByArtistId.get(artistId) ?? 0) + Number(item.score ?? 0));
      }
    }

    this.feedArtists = Array.from(scoreByArtistId.entries())
      .map(([artistId, score]) => {
        const artist = this.artists.find((a) => a.artistId === artistId);
        return {
          artistId,
          name: artist?.name ?? this.artistNameById[artistId] ?? artistId,
          imageUrl: artist?.imageUrl,
          score,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  }

  feedTrackLink(item: FeedItemDto): any[] {
    return ['/single-track', item.contentId];
  }

  feedAlbumLink(item: FeedItemDto): any[] {
    return ['/single-album', item.contentId];
  }
}
