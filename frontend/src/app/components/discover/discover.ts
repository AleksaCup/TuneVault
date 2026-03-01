import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  ContentService,
  DiscoverAlbumDTO,
  DiscoverArtistDTO,
} from '../../services/content.service';

type DiscoverState = {
  selectedGenre: string;
  appliedGenre: string;
  artists: DiscoverArtistDTO[];
  albumsByGenre: DiscoverAlbumDTO[];
  savedAt: string;
};

@Component({
  selector: 'app-discover',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './discover.html',
  styleUrl: './discover.css',
})
export class Discover implements OnInit {
  private readonly STORAGE_KEY = 'discover_state_v1';
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 min

  genres: string[] = [];
  artists: DiscoverArtistDTO[] = [];
  albumsByGenre: DiscoverAlbumDTO[] = [];

  selectedGenre = '';
  appliedGenre = '';

  loadingGenres = false;
  loadingResults = false;
  loadError = '';

  constructor(
    private contentService: ContentService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loadGenres();
    this.restoreState();
  }

  private loadGenres(): void {
    this.loadingGenres = true;
    this.contentService.getDiscoverGenres().subscribe({
      next: (res) => {
        this.genres = res.genres ?? [];
        this.loadingGenres = false;
      },
      error: (err) => {
        console.error('Failed to load genres', err);
        this.loadingGenres = false;
      },
    });
  }

  applyGenre(): void {
    this.loadError = '';
    const genre = this.selectedGenre.trim();

    this.appliedGenre = genre;
    this.artists = [];
    this.albumsByGenre = [];

    if (!genre) {
      this.clearState();
      return;
    }

    this.loadingResults = true;

    forkJoin({
      artistsRes: this.contentService.getDiscoverArtistsByGenre(genre),
      albumsRes: this.contentService.getDiscoverAlbumsByGenre(genre),
    }).subscribe({
      next: ({ artistsRes, albumsRes }) => {
        this.artists = artistsRes?.artists ?? [];
        this.albumsByGenre = albumsRes?.albums ?? [];
        this.loadingResults = false;
        this.saveState();
      },
      error: (err) => {
        console.error('Failed to load discover results', err);
        this.loadError = 'Could not load artists/albums for selected genre.';
        this.loadingResults = false;
      },
    });
  }

  openArtist(artistId: string): void {
    this.saveState();
    this.router.navigate(['/single-artist', artistId]);
  }

  openAlbum(albumId: string): void {
    this.saveState();
    this.router.navigate(['/single-album', albumId]);
  }

  getArtistNames(value: unknown): string {
    if (Array.isArray(value)) return value.map(String).join(', ');
    if (value instanceof Set) return Array.from(value).map(String).join(', ');
    if (typeof value === 'string') return value;
    return 'Unknown artist';
  }

  private saveState(): void {
    const state: DiscoverState = {
      selectedGenre: this.selectedGenre,
      appliedGenre: this.appliedGenre,
      artists: this.artists,
      albumsByGenre: this.albumsByGenre,
      savedAt: new Date().toISOString(),
    };
    sessionStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
  }

  private restoreState(): void {
    try {
      const raw = sessionStorage.getItem(this.STORAGE_KEY);
      if (!raw) return;

      const state = JSON.parse(raw) as DiscoverState;
      const age = Date.now() - new Date(state.savedAt).getTime();
      if (Number.isNaN(age) || age > this.CACHE_TTL_MS) {
        this.clearState();
        return;
      }

      this.selectedGenre = state.selectedGenre ?? '';
      this.appliedGenre = state.appliedGenre ?? '';
      this.artists = Array.isArray(state.artists) ? state.artists : [];
      this.albumsByGenre = Array.isArray(state.albumsByGenre) ? state.albumsByGenre : [];
    } catch {
      this.clearState();
    }
  }

  private clearState(): void {
    sessionStorage.removeItem(this.STORAGE_KEY);
    this.appliedGenre = '';
    this.artists = [];
    this.albumsByGenre = [];
  }
}
