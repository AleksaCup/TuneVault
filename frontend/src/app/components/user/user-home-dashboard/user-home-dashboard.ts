import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContentService } from '../../../services/content.service';
import { ArtistService } from '../../../services/artists.service';
import {SubscriptionService} from '../../../services/subscriptions.service';

type TrackCard = { trackId: string; title: string; artistIds: string[]; imageUrl?: string };
type AlbumCard = { albumId: string; title: string; artistIds: string[]; imageUrl?: string };
type ArtistCard = { artistId: string; name: string; imageUrl?: string };

@Component({
  selector: 'app-user-home-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-home-dashboard.html',
  styleUrl: './user-home-dashboard.css',
})
export class UserHomeDashboard implements OnInit {
  tracks: TrackCard[] = [];
  albums: AlbumCard[] = [];
  artists: ArtistCard[] = [];

  private artistNameById: Record<string, string> = {};

  trackPage = 1;
  albumPage = 1;
  artistPage = 1;
  pageSize = 10;

  subscribedArtists: ArtistCard[] = [];
  subscribedGenres: string[] = [];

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
  }

  private normalizeArtistIds(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (value instanceof Set) return Array.from(value).map(String);
    if (typeof value === 'string') return [value];
    return [];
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

  get pagedTracks() {
    return this.tracks.slice((this.trackPage - 1) * this.pageSize, this.trackPage * this.pageSize);
  }

  get pagedAlbums() {
    return this.albums.slice((this.albumPage - 1) * this.pageSize, this.albumPage * this.pageSize);
  }

  get pagedArtists() {
    return this.artists.slice((this.artistPage - 1) * this.pageSize, this.artistPage * this.pageSize);
  }

  nextPage(section: string) {
    if (section === 'tracks' && this.trackPage * this.pageSize < this.tracks.length) this.trackPage++;
    if (section === 'albums' && this.albumPage * this.pageSize < this.albums.length) this.albumPage++;
    if (section === 'artists' && this.artistPage * this.pageSize < this.artists.length) this.artistPage++;
  }

  prevPage(section: string) {
    if (section === 'tracks' && this.trackPage > 1) this.trackPage--;
    if (section === 'albums' && this.albumPage > 1) this.albumPage--;
    if (section === 'artists' && this.artistPage > 1) this.artistPage--;
  }

  getArtistNames(artistIds: unknown) {
    const ids = this.normalizeArtistIds(artistIds);
    if (!ids.length) return 'Unknown Artist';
    return ids.map((id) => this.artistNameById[id] ?? id).join(', ');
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

          this.artists.push({
            artistId: id,
            name: name,
            imageUrl: imageUrl
          });
        }

        this.loadSubscriptions();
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

        this.subscribedArtists = this.artists.filter(a => subArtistIds.includes(a.artistId));

        this.cdr.detectChanges();
      }
    });
  }
}
